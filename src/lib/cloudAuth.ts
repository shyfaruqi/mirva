import { Platform } from 'react-native';
import * as Auth from 'expo-auth-session';
import * as secure from 'expo-secure-store';
import type { Service } from '../core/household';
const storage = 'mirva.microsoft.refresh';
const endpoint = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/';
const discovery = { authorizationEndpoint: endpoint + 'authorize', tokenEndpoint: endpoint + 'token' };
const scopes = ['Files.ReadWrite.All', 'offline_access'];
const missing = 'Sign-in needs a client ID for this build. No data was shared.';
const expired = 'Sign in again to continue.';
let cached: Auth.TokenResponse | undefined;
async function google() {
  if (Platform.OS === 'ios' ? !process.env.EXPO_PUBLIC_GOOGLE_IOS_ID : !process.env.EXPO_PUBLIC_GOOGLE_ANDROID_ID)
    throw Error(missing);
  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_ID,
    scopes: ['https://www.googleapis.com/auth/drive'],
  });
  return GoogleSignin;
}
export async function access(service: Service, interactive = false) {
  if (service === 'Google Drive') {
    const g = await google();
    if (interactive) {
      await g.hasPlayServices();
      if ((await g.signIn()).type !== 'success') throw Error('Sign-in cancelled.');
    } else if (!g.getCurrentUser() && (await g.signInSilently()).type !== 'success') throw Error(expired);
    return { token: (await g.getTokens()).accessToken };
  }
  const clientId = process.env.EXPO_PUBLIC_MICROSOFT_NATIVE_ID;
  if (!clientId) throw Error(missing);
  if (!interactive && cached?.shouldRefresh() === false) return { token: cached.accessToken };
  let result: Auth.TokenResponse;
  if (interactive) {
    const redirectUri = 'mirva://oauth';
    const request = new Auth.AuthRequest({ clientId, redirectUri, scopes, usePKCE: true, prompt: Auth.Prompt.SelectAccount });
    const response = await request.promptAsync(discovery);
    if (response.type !== 'success' || !request.codeVerifier) throw Error('Sign-in cancelled.');
    result = await Auth.exchangeCodeAsync(
      { clientId, redirectUri, code: response.params.code, extraParams: { code_verifier: request.codeVerifier } },
      discovery,
    );
  } else {
    const refreshToken = await secure.getItemAsync(storage);
    if (!refreshToken) throw Error(expired);
    result = await Auth.refreshAsync({ clientId, refreshToken, scopes }, discovery);
  }
  if (result.refreshToken) await secure.setItemAsync(storage, result.refreshToken);
  else if (interactive) await secure.deleteItemAsync(storage);
  cached = result;
  return { token: result.accessToken };
}
export async function signOut(service: Service) {
  if (service === 'OneDrive') {
    cached = undefined;
    await secure.deleteItemAsync(storage);
  } else await (await google()).signOut();
}
