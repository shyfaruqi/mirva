import { driveClient, type Service } from '../core/drive';

type Bridge = { invoke: <T>(command: string, args: Record<string, unknown>) => Promise<T> };
const bridge = (window as Window & { __TAURI_INTERNALS__?: Bridge }).__TAURI_INTERNALS__;
export const supported = !!bridge && navigator.userAgent.includes('Windows');
type Token = { access: string; seconds: number };
const sessions = new Map<Service, { expires: number; token: Promise<Token> }>();
async function call<T>(service: Service, cmd: string, params: Record<string, unknown> = {}) {
  if (!bridge) throw Error('Use the installed Windows app.');
  try {
    return await bridge.invoke<T>('drive_' + cmd, { google: service === 'Google Drive', ...params });
  } catch (e) {
    throw Error(typeof e === 'string' ? e : 'Windows sign-in failed.');
  }
}
export function configured(service: Service) {
  return call<boolean>(service, 'configured');
}
function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
async function authorize(service: Service, interactive: boolean) {
  if (!interactive) return call<Token>(service, 'refresh');
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return call<Token>(service, 'login', { verifier, state, challenge });
}
async function token(service: Service, login = false) {
  const cached = sessions.get(service);
  if (!login && cached && cached.expires > Date.now()) return cached.token;
  const entry = { token: authorize(service, login), expires: Infinity };
  sessions.set(service, entry);
  try {
    const result = await entry.token;
    entry.expires = Date.now() + 1000 * (result.seconds - 90);
    return result;
  } catch (e) {
    if (sessions.get(service) === entry) sessions.delete(service);
    throw e;
  }
}
export async function cloud(service: Service, interactive = false) {
  if (interactive) await token(service, true);
  return driveClient(service, async (url, method, body, content) => {
    const { access } = await token(service);
    const result = await call<{ status: number; text: string }>(service, 'request', {
      url,
      method,
      body: body ?? null,
      content,
      access,
    });
    if (result.status === 401) sessions.delete(service);
    return result;
  });
}
export async function forgetCloud(service: Service) {
  sessions.delete(service);
  await call(service, 'forget');
}
