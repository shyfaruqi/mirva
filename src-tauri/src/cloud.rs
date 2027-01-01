//! Public desktop clients. Only the system browser handles the user's credentials.
use reqwest::{Url, blocking::Client};
use serde_json::{Value, json};
use std::{
    fs,
    io::{Read, Write},
    net::TcpListener,
    path::PathBuf,
    time::{Duration, Instant},
};
use tauri::Manager;
use windows::{
    Foundation::Uri,
    Security::Cryptography::{
        BinaryStringEncoding, CryptographicBuffer as Buffer,
        DataProtection::DataProtectionProvider as Protector,
    },
    System::Launcher,
    core::HSTRING,
};

type Result<T> = std::result::Result<T, String>;
const MS: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/";
const SIGN_IN: &str = "Sign in again to continue syncing.";
const NETWORK: &str = "Drive unavailable. Check your internet connection.";
const VAULT: &str = "Windows could not access the protected sign-in.";

struct Registration {
    google: bool,
    client: String,
    secret: String,
    file: PathBuf,
}
fn base(app: &tauri::AppHandle) -> Result<PathBuf> {
    app.path().app_local_data_dir().map_err(|_| VAULT.into())
}
fn registration(app: &tauri::AppHandle, google: bool) -> Result<Registration> {
    let root = base(app)?;
    let (client, secret) = if google {
        let error = "Save the downloaded desktop client as google-desktop.json in Mirva’s local app folder.";
        let source = fs::read(root.join("google-desktop.json")).map_err(|_| error)?;
        let data: Value = serde_json::from_slice(&source).map_err(|_| error)?;
        let id = data["installed"]["client_id"].as_str().ok_or(error)?;
        if !id.ends_with(".apps.googleusercontent.com") {
            return Err(error.into());
        }
        (
            id.to_owned(),
            data["installed"]["client_secret"]
                .as_str()
                .ok_or(error)?
                .to_owned(),
        )
    } else {
        let error =
            "Save your Microsoft client ID in microsoft-client-id.txt in Mirva’s local app folder.";
        let client = fs::read_to_string(root.join("microsoft-client-id.txt")).map_err(|_| error)?;
        let id = client.trim_start_matches('\u{feff}').trim();
        if id.len() != 36 || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
            return Err(error.into());
        }
        (id.to_owned(), String::new())
    };
    Ok(Registration {
        google,
        client,
        secret,
        file: token_path(app, google)?,
    })
}
fn token_path(app: &tauri::AppHandle, google: bool) -> Result<PathBuf> {
    Ok(base(app)?.join(if google {
        "google.session"
    } else {
        "microsoft.session"
    }))
}
#[tauri::command]
pub fn drive_configured(app: tauri::AppHandle, google: bool) -> bool {
    registration(&app, google).is_ok()
}
#[tauri::command]
pub fn drive_forget(app: tauri::AppHandle, google: bool) -> Result<()> {
    let p = token_path(&app, google)?;
    if p.exists() {
        fs::remove_file(p).map_err(|_| VAULT)?;
    }
    Ok(())
}
pub(crate) fn seal(value: &str) -> windows::core::Result<String> {
    let raw = Buffer::ConvertStringToBinary(&HSTRING::from(value), BinaryStringEncoding::Utf8)?;
    let provider = Protector::CreateOverloadExplicit(&HSTRING::from("LOCAL=user"))?;
    let sealed = provider.ProtectAsync(&raw)?.join()?;
    Ok(Buffer::EncodeToBase64String(&sealed)?.to_string_lossy())
}
pub(crate) fn unseal(value: &str) -> windows::core::Result<String> {
    let data = Buffer::DecodeFromBase64String(&HSTRING::from(value))?;
    let raw = Protector::new()?.UnprotectAsync(&data)?.join()?;
    Ok(Buffer::ConvertBinaryToString(BinaryStringEncoding::Utf8, &raw)?.to_string_lossy())
}
fn token(reg: Registration, mut params: Vec<(&str, String)>) -> Result<Value> {
    params.push(("client_id", reg.client));
    if reg.google {
        params.push(("client_secret", reg.secret));
    }
    let url = if reg.google {
        "https://oauth2.googleapis.com/token".to_owned()
    } else {
        format!("{MS}token")
    };
    let response = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(35))
        .build()
        .map_err(|_| NETWORK)?
        .post(url)
        .form(&params)
        .send()
        .map_err(|_| NETWORK)?;
    if !response.status().is_success() {
        return Err(SIGN_IN.into());
    }
    let data: Value =
        serde_json::from_str(&response.text().map_err(|_| NETWORK)?).map_err(|_| SIGN_IN)?;
    let access = data["access_token"].as_str().ok_or(SIGN_IN)?;
    if let Some(refresh) = data["refresh_token"].as_str() {
        let tmp = reg.file.with_extension("tmp");
        fs::write(&tmp, seal(refresh).map_err(|_| VAULT)?).map_err(|_| VAULT)?;
        fs::rename(tmp, reg.file).map_err(|_| VAULT)?;
    } else if !params.iter().any(|(k, _)| *k == "refresh_token") {
        return Err(SIGN_IN.into());
    }
    Ok(json!({"access":access,"seconds":data["expires_in"].as_u64().unwrap_or(300)}))
}
async fn worker<F: FnOnce() -> Result<Value> + Send + 'static>(task: F) -> Result<Value> {
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|_| NETWORK)?
}
#[tauri::command]
pub async fn drive_refresh(app: tauri::AppHandle, google: bool) -> Result<Value> {
    worker(move || {
        let reg = registration(&app, google)?;
        let refresh =
            unseal(&fs::read_to_string(&reg.file).map_err(|_| SIGN_IN)?).map_err(|_| VAULT)?;
        token(
            reg,
            vec![
                ("grant_type", "refresh_token".into()),
                ("refresh_token", refresh),
            ],
        )
    })
    .await
}
#[tauri::command]
pub async fn drive_login(
    app: tauri::AppHandle,
    google: bool,
    state: String,
    challenge: String,
    verifier: String,
) -> Result<Value> {
    worker(move || login(app, google, state, challenge, verifier)).await
}
fn login(
    app: tauri::AppHandle,
    google: bool,
    state: String,
    challenge: String,
    verifier: String,
) -> Result<Value> {
    let reg = registration(&app, google)?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|_| NETWORK)?;
    listener.set_nonblocking(true).map_err(|_| NETWORK)?;
    let host = if google { "127.0.0.1" } else { "localhost" };
    let redirect = format!(
        "http://{}:{}/",
        host,
        listener.local_addr().map_err(|_| NETWORK)?.port()
    );
    let endpoint = if google {
        "https://accounts.google.com/o/oauth2/v2/auth".to_owned()
    } else {
        format!("{MS}authorize")
    };
    let scope = if google {
        "https://www.googleapis.com/auth/drive"
    } else {
        "offline_access Files.ReadWrite"
    };
    let mut url = Url::parse(&endpoint).map_err(|_| NETWORK)?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", reg.client.as_str()),
        ("response_type", "code"),
        ("redirect_uri", &redirect),
        ("state", &state),
        ("scope", scope),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
        (
            "prompt",
            if google {
                "consent select_account"
            } else {
                "select_account"
            },
        ),
    ]);
    if google {
        url.query_pairs_mut().append_pair("access_type", "offline");
    }
    let uri = Uri::CreateUri(&HSTRING::from(url.as_str())).map_err(|_| NETWORK)?;
    if !Launcher::LaunchUriAsync(&uri)
        .and_then(|op| op.join())
        .map_err(|_| NETWORK)?
    {
        return Err("Open your default browser and retry.".into());
    }
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(180) {
        let (mut stream, _) = match listener.accept() {
            Ok(pair) => pair,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(80));
                continue;
            }
            Err(_) => return Err(NETWORK.into()),
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let mut buf = [0; 16384];
        let mut len = 0;
        while len < buf.len() && !buf[..len].windows(4).any(|w| w == b"\r\n\r\n") {
            match stream.read(&mut buf[len..]) {
                Ok(0) | Err(_) => break,
                Ok(n) => len += n,
            }
        }
        let line = String::from_utf8_lossy(&buf[..len]);
        let Some(path) = line
            .strip_prefix("GET /?")
            .and_then(|r| r.split_once(' '))
            .map(|x| x.0)
        else {
            continue;
        };
        let Ok(callback) = Url::parse(&format!("{redirect}?{path}")) else {
            continue;
        };
        if !callback
            .query_pairs()
            .any(|(k, v)| k == "state" && v == state.as_str())
        {
            continue;
        }
        let _=stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\nReturn to Mirva to complete sign-in. You may close this tab.");
        drop(stream);
        let code = callback
            .query_pairs()
            .find(|(k, _)| k == "code")
            .ok_or("Sign-in cancelled.")?
            .1
            .into_owned();
        return token(
            reg,
            vec![
                ("grant_type", "authorization_code".into()),
                ("code", code),
                ("redirect_uri", redirect),
                ("code_verifier", verifier),
            ],
        );
    }
    Err("Sign-in expired. Please retry.".into())
}

#[tauri::command]
pub async fn drive_request(
    url: String,
    method: String,
    access: String,
    body: Option<String>,
    content: String,
) -> Result<Value> {
    worker(move || request(url, method, access, body, content)).await
}
fn request(
    url: String,
    method: String,
    access: String,
    body: Option<String>,
    content: String,
) -> Result<Value> {
    let target = Url::parse(&url).map_err(|_| NETWORK)?;
    if target.scheme() != "https"
        || target.port().is_some()
        || !target.username().is_empty()
        || target.password().is_some()
        || !matches!((target.host_str(),target.path()),(Some("graph.microsoft.com"),p) if p.starts_with("/v1.0/"))
            && !matches!((target.host_str(),target.path()),(Some("www.googleapis.com"),p) if p.starts_with("/drive/v3/")||p.starts_with("/upload/drive/v3/"))
    {
        return Err(NETWORK.into());
    }
    let verb = match method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err(NETWORK.into()),
    };
    // Graph content downloads redirect to signed URLs. Never forward bearer credentials.
    let client = Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|_| NETWORK)?;
    let mut req = client.request(verb, target).bearer_auth(access);
    if url.starts_with("https://graph.microsoft.com/v1.0/shares/") {
        req = req.header("Prefer", "redeemSharingLink");
    }
    if let Some(payload) = body {
        req = req.header("Content-Type", content).body(payload);
    }
    let mut res = req.send().map_err(|_| NETWORK)?;
    if method == "GET" && url.ends_with("/content") && res.status().is_redirection() {
        let dest = res
            .headers()
            .get("location")
            .ok_or(NETWORK)?
            .to_str()
            .map_err(|_| NETWORK)?
            .to_owned();
        res = client.get(dest).send().map_err(|_| NETWORK)?;
    }
    let status = res.status().as_u16();
    let mut text = String::new();
    if res.status().is_success() {
        res.take(16000001)
            .read_to_string(&mut text)
            .map_err(|_| NETWORK)?;
    }
    Ok(json!({"status":status,"text":text}))
}
