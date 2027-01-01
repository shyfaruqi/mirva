use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use oauth2::{
    basic::BasicClient, reqwest, url::Url, AuthType, AuthUrl, AuthorizationCode, ClientId,
    ClientSecret, CsrfToken, PkceCodeChallenge, RedirectUrl, RefreshToken, Scope, TokenResponse, TokenUrl,
};
use windows::{core::HSTRING, Foundation::Uri, System::Launcher};

const SIGN_IN: &str = "Sign in again to continue.";
const CONFIG: &str = "Desktop sign-in is not configured in this build.";
const VAULT: &str = "Cannot access Windows Credential Manager.";

#[tauri::command]
pub async fn drive_auth(google: bool, interactive: bool, forget: bool) -> Result<serde_json::Value, &'static str> {
    tauri::async_runtime::spawn_blocking(move || session(google, interactive, forget))
        .await.map_err(|_| SIGN_IN)?
}

fn session(google: bool, interactive: bool, forget: bool) -> Result<serde_json::Value, &'static str> {
    let entry = keyring::Entry::new("Mirva.household", if google { "google" } else { "microsoft" })
        .map_err(|_| VAULT)?;
    if forget {
        match entry.delete_credential() {
            Ok(_) | Err(keyring::Error::NoEntry) => return Ok(serde_json::Value::Null),
            Err(_) => return Err(VAULT),
        }
    }
    let (id, auth, token, scope) = if google {
        (option_env!("MIRVA_GOOGLE_DESKTOP_ID"), "https://accounts.google.com/o/oauth2/v2/auth",
         "https://oauth2.googleapis.com/token", "https://www.googleapis.com/auth/drive")
    } else {
        (option_env!("MIRVA_MICROSOFT_DESKTOP_ID"), "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
         "https://login.microsoftonline.com/consumers/oauth2/v2.0/token", "Files.ReadWrite.All")
    };
    let mut client = BasicClient::new(ClientId::new(id.ok_or(CONFIG)?.into()))
        .set_auth_uri(AuthUrl::new(auth.into()).map_err(|_| CONFIG)?)
        .set_token_uri(TokenUrl::new(token.into()).map_err(|_| CONFIG)?)
        .set_auth_type(AuthType::RequestBody);
    if google {
        client = client.set_client_secret(ClientSecret::new(
            option_env!("MIRVA_GOOGLE_DESKTOP_SECRET").ok_or(CONFIG)?.into()));
    }
    let http = reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(30))
        .build().map_err(|_| SIGN_IN)?;
    let result = if interactive {
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|_| SIGN_IN)?;
        let port = listener.local_addr().map_err(|_| SIGN_IN)?.port();
        let host = if google { "127.0.0.1" } else { "localhost" };
        let redirect = format!("http://{host}:{port}/");
        let client = client.set_redirect_uri(RedirectUrl::new(redirect.clone()).map_err(|_| CONFIG)?);
        let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
        let request = client.authorize_url(CsrfToken::new_random)
            .add_scope(Scope::new(scope.into())).set_pkce_challenge(challenge);
        let (url, state) = if google {
            request.add_extra_param("access_type", "offline").add_extra_param("prompt", "consent select_account").url()
        } else {
            request.add_scope(Scope::new("offline_access".into())).add_extra_param("prompt", "select_account").url()
        };
        let uri = Uri::CreateUri(&HSTRING::from(url.as_str())).map_err(|_| SIGN_IN)?;
        if !Launcher::LaunchUriAsync(&uri).and_then(|op| op.get()).map_err(|_| SIGN_IN)? {
            return Err(SIGN_IN);
        }
        let code = callback(listener, &redirect, state)?;
        client.exchange_code(code).set_pkce_verifier(verifier).request(&http).map_err(|_| SIGN_IN)?
    } else {
        let refresh = RefreshToken::new(entry.get_password().map_err(|_| SIGN_IN)?);
        client.exchange_refresh_token(&refresh).request(&http).map_err(|_| SIGN_IN)?
    };
    if let Some(refresh) = result.refresh_token() {
        entry.set_password(refresh.secret()).map_err(|_| VAULT)?;
    } else if interactive {
        return Err(SIGN_IN);
    }
    let expires = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| SIGN_IN)?
        + result.expires_in().unwrap_or(Duration::from_secs(300));
    Ok(serde_json::json!({"token":result.access_token().secret(),"expires":expires.as_millis() as u64}))
}

fn callback(listener: TcpListener, redirect: &str, state: CsrfToken) -> Result<AuthorizationCode, &'static str> {
    listener.set_nonblocking(true).map_err(|_| SIGN_IN)?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(180) {
        let Ok((mut socket, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(80));
            continue;
        };
        socket.set_read_timeout(Some(Duration::from_secs(2))).map_err(|_| SIGN_IN)?;
        let mut line = String::new();
        if BufReader::new((&socket).take(8192)).read_line(&mut line).is_err() { continue; }
        let Some(query) = line.strip_prefix("GET /?").and_then(|s| s.split_once(' ')).map(|v| v.0) else { continue; };
        let Ok(url) = Url::parse(&format!("{redirect}?{query}")) else { continue; };
        let get = |key: &str| url.query_pairs().find(|(k, _)| k == key).map(|(_,v)| v.into_owned());
        if get("state").as_ref() != Some(state.secret()) { continue; }
        let _ = socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\nReturn to Mirva to continue. You can close this window.");
        return get("code").map(AuthorizationCode::new).ok_or(SIGN_IN);
    }
    Err("Sign-in timed out. Please try again.")
}
