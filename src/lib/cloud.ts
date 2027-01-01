import { Platform } from 'react-native';
import { AuthRequest, exchangeCodeAsync, refreshAsync, Prompt } from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import { driveClient, graph, type Service } from '../core/drive';

export const supported = Platform.OS === 'android' || Platform.OS === 'ios';
const clientId = process.env.EXPO_PUBLIC_MICROSOFT_ID ?? '';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_ID;
const scope = 'https://www.googleapis.com/auth/drive';
const key = 'mirva.microsoft.refresh';
const ms = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/';
const discovery = { authorizationEndpoint: ms + 'authorize', tokenEndpoint: ms + 'token' };
export async function configured(service: Service) {
  return service === 'OneDrive'
    ? !!clientId
    : Platform.OS === 'ios'
      ? !!iosClientId
      : process.env.EXPO_PUBLIC_GOOGLE_ANDROID === '1';
}
let cached: { access: string; expires: number } | undefined;
let pending: Promise<string> | undefined;
async function microsoft(interactive: boolean) {
  const scopes = ['offline_access', 'Files.ReadWrite'];
  const redirectUri = 'app.mirva://oauth';
  let refreshToken: string | undefined;
  if (!interactive) {
    if (cached && cached.expires > Date.now()) return cached.access;
    refreshToken = (await SecureStore.getItemAsync(key)) ?? undefined;
    if (!refreshToken) throw Error('Sign in again to resume sync.');
  }
  const auth = async () => {
    const request = new AuthRequest({ clientId, redirectUri, scopes, prompt: Prompt.SelectAccount, usePKCE: true });
    const result = await request.promptAsync(discovery);
    if (result.type !== 'success' || !result.params.code || !request.codeVerifier) throw Error('Sign-in did not complete.');
    return exchangeCodeAsync(
      { clientId, redirectUri, code: result.params.code, extraParams: { code_verifier: request.codeVerifier } },
      discovery,
    );
  };
  const response = refreshToken ? await refreshAsync({ clientId, refreshToken, scopes }, discovery) : await auth();
  if (response.refreshToken)
    await SecureStore.setItemAsync(key, response.refreshToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  else if (!refreshToken) throw Error('Grant offline access to continue.');
  cached = { access: response.accessToken, expires: Date.now() + 1000 * ((response.expiresIn ?? 300) - 90) };
  return cached.access;
}
async function loadGoogle() {
  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ iosClientId, scopes: [scope] });
  return GoogleSignin;
}
let loading: ReturnType<typeof loadGoogle> | undefined;
function google() {
  return (loading ??= loadGoogle());
}
async function signIn(service: Service, interactive: boolean) {
  if (!(await configured(service))) throw Error('This build needs a registered client.');
  try {
    if (service === 'OneDrive') {
      pending ??= microsoft(interactive).finally(() => {
        pending = undefined;
      });
      return await pending;
    }
    const sdk = await google();
    if (interactive) {
      if (Platform.OS === 'android') await sdk.hasPlayServices();
      if (sdk.getCurrentUser()) await sdk.signOut();
      const result = await sdk.signIn();
      if (result.type !== 'success' || !result.data.scopes.includes(scope)) throw Error();
    } else if (!sdk.getCurrentUser() && (await sdk.signInSilently()).type !== 'success') throw Error();
    return (await sdk.getTokens()).accessToken;
  } catch {
    throw Error('Could not sign in to ' + service + '. Check access and sign in again.');
  }
}
export async function cloud(service: Service, interactive = false) {
  if (interactive) await signIn(service, true);
  return driveClient(service, async (url, method, body, content) => {
    const access = await signIn(service, false);
    const headers: Record<string, string> = { Authorization: 'Bearer ' + access };
    if (body !== undefined && content) headers['Content-Type'] = content;
    if (url.startsWith(graph + '/shares/')) headers.Prefer = 'redeemSharingLink';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const download = service === 'OneDrive' && method === 'GET' && url.endsWith('/content');
      const target = download ? url.slice(0, -8) + '?$select=id,@microsoft.graph.downloadUrl' : url;
      let res = await fetch(target, { method, headers, body, signal: controller.signal });
      if (download && res.ok) {
        const address = (await res.json())['@microsoft.graph.downloadUrl'];
        if (typeof address !== 'string' || !address.startsWith('https://')) throw Error();
        // Never forward the Graph bearer token to the temporary download host.
        res = await fetch(address, { signal: controller.signal, credentials: 'omit' });
      }
      if (res.status === 401) {
        if (service === 'OneDrive') cached = undefined;
        else if (Platform.OS === 'android') await (await google()).clearCachedAccessToken(access);
      }
      return { status: res.status, text: res.ok ? await res.text() : '' };
    } catch {
      throw Error('Drive unavailable. Check your connection.');
    } finally {
      clearTimeout(timeout);
    }
  });
}
export async function forgetCloud(service: Service) {
  if (service === 'OneDrive') {
    cached = undefined;
    await SecureStore.deleteItemAsync(key);
  } else await (await google()).signOut();
}
