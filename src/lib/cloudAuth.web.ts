import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Service } from '../core/household';
type Session = { token: string; expires: number };
const sessions = new Map<Service, Session>();
const missing = 'Sign-in needs a client ID for this build. No data was shared.';
const expired = 'Sign in again to continue.';
let msal: Promise<import('@azure/msal-browser').PublicClientApplication> | undefined;
async function microsoft() {
  const clientId = process.env.EXPO_PUBLIC_MICROSOFT_WEB_ID;
  if (!clientId) throw Error(missing);
  const { PublicClientApplication } = await import('@azure/msal-browser');
  const app = new PublicClientApplication({
    auth: { clientId, authority: 'https://login.microsoftonline.com/consumers', redirectUri: location.origin + '/auth.html' },
  });
  await app.initialize();
  return app;
}
type Google = { accounts: { oauth2: { initTokenClient: (settings: object) => { requestAccessToken: () => void } } } };
async function googleAccess() {
  const client_id = process.env.EXPO_PUBLIC_GOOGLE_WEB_ID;
  if (!client_id) throw Error(missing);
  const google = () => (window as Window & { google?: Google }).google;
  if (!google())
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = () => resolve();
      script.onerror = () => reject(Error('Google sign-in unavailable.'));
      document.head.appendChild(script);
    });
  return new Promise<Session>((resolve, reject) => {
    const fail = () => reject(Error('Google sign-in cancelled or unavailable.'));
    google()!
      .accounts.oauth2.initTokenClient({
        client_id,
        scope: 'https://www.googleapis.com/auth/drive',
        prompt: 'select_account',
        error_callback: fail,
        callback: (r: { access_token?: string; expires_in: number }) =>
          r.access_token ? resolve({ token: r.access_token, expires: Date.now() + Number(r.expires_in) * 1000 }) : fail(),
      })
      .requestAccessToken();
  });
}
export async function access(service: Service, interactive = false): Promise<Session> {
  const old = sessions.get(service);
  if (!interactive && old && old.expires > Date.now() + 60000) return old;
  let session: Session;
  if (isTauri()) {
    try {
      session = await invoke<Session>('drive_auth', { google: service === 'Google Drive', interactive, forget: false });
    } catch (e) {
      throw Error(typeof e === 'string' ? e : expired);
    }
  } else if (service === 'OneDrive') {
    const app = await (msal ??= microsoft());
    const scopes = ['Files.ReadWrite.All'];
    const account = app.getActiveAccount();
    if (!interactive && !account) throw Error(expired);
    const result = interactive
      ? await app.loginPopup({ scopes, prompt: 'select_account' })
      : await app.acquireTokenSilent({ scopes, account: account! });
    app.setActiveAccount(result.account);
    session = { token: result.accessToken, expires: result.expiresOn?.getTime() ?? 0 };
  } else {
    if (!interactive) throw Error(expired);
    session = await googleAccess();
  }
  sessions.set(service, session);
  return session;
}
export async function signOut(service: Service) {
  sessions.delete(service);
  if (isTauri()) await invoke('drive_auth', { google: service === 'Google Drive', interactive: false, forget: true });
  else if (service === 'OneDrive') await (await (msal ??= microsoft())).clearCache();
}
