/**
 * Android-only OAuth handler.
 *
 * The web application deliberately keeps its existing implicit Google OAuth flow.
 * In Capacitor, PKCE opens Chrome Custom Tabs and returns via a native deep link.
 * This keeps the browser verifier on the device and avoids copying credentials
 * through the URL hash. No Google client secret is needed in the APK.
 *
 * Required Supabase redirect allowlist entry:
 *   todolnik-dev://auth/callback (dev) or todolnik://auth/callback (release)
 */
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '../supabaseClient';
import { logger } from './logger';

export const isNativeTodolnik = Capacitor.isNativePlatform();
const androidOAuthScheme = import.meta.env.VITE_ANDROID_OAUTH_SCHEME || 'todolnik-dev';
export const ANDROID_OAUTH_REDIRECT = `${androidOAuthScheme}://auth/callback`;

let registered = false;
const handledCodes = new Set<string>();

export async function processNativeOAuthCallback(incomingUrl: string): Promise<void> {
  if (!isNativeTodolnik) return;

  let incoming: URL;
  try {
    incoming = new URL(incomingUrl);
  } catch {
    return;
  }

  // Strictly ignore unrelated app links; do not exchange codes from other URLs.
  if (incoming.protocol !== `${androidOAuthScheme}:` ||
      incoming.hostname !== 'auth' ||
      incoming.pathname !== '/callback') return;

  try {
    await Browser.close();
  } catch {
    // Android Chrome Custom Tabs can already be closed by the redirect.
  }

  const oauthError = incoming.searchParams.get('error_description')
    || incoming.searchParams.get('error');
  if (oauthError) {
    logger.warn('Android Google OAuth returned an error', { message: oauthError }, 'nativeOAuth');
    return;
  }

  const code = incoming.searchParams.get('code');
  if (!code) {
    logger.warn('Android OAuth callback is missing authorization code', undefined, 'nativeOAuth');
    return;
  }

  // Both appUrlOpen and getLaunchUrl may report the same callback.
  if (handledCodes.has(code)) return;
  handledCodes.add(code);

  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      logger.error('Android OAuth PKCE code exchange failed', error, 'nativeOAuth');
      return;
    }
    // Supabase emits SIGNED_IN; the existing useAuth hook loads current data.
    logger.info('Android OAuth session established', undefined, 'nativeOAuth');
  } catch (error) {
    logger.error('Android OAuth callback handling failed', error, 'nativeOAuth');
  }
}

/** Register before rendering React so even cold-start callbacks are captured. */
export function registerNativeOAuthCallbacks(): void {
  if (!isNativeTodolnik || registered) return;
  registered = true;

  void NativeApp.addListener('appUrlOpen', ({ url }) => {
    void processNativeOAuthCallback(url);
  }).catch(error => {
    logger.error('Unable to register Android OAuth deep link listener', error, 'nativeOAuth');
  });

  void NativeApp.getLaunchUrl().then(result => {
    if (result?.url) void processNativeOAuthCallback(result.url);
  }).catch(error => {
    logger.warn('Unable to inspect Android launch URL', error, 'nativeOAuth');
  });
}

/** The existing web Google login must NOT call this: browser behavior stays intact. */
export async function signInWithGoogleOnAndroid(): Promise<{ error: { message: string } | null }> {
  if (!isNativeTodolnik) {
    return { error: { message: 'Android Google login is unavailable in a web browser' } };
  }

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: ANDROID_OAUTH_REDIRECT,
        skipBrowserRedirect: true,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) return { error };
    if (!data.url) return { error: { message: 'Google OAuth did not return an authorization URL' } };

    await Browser.open({ url: data.url });
    return { error: null };
  } catch (error) {
    logger.error('Failed to open Android Google login', error, 'nativeOAuth');
    return { error: { message: error instanceof Error ? error.message : 'Google login failed' } };
  }
}
