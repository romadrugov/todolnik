# Android OAuth callback (0.6.0-alpha.2)

## What changed

Original first Android alpha (0.6.0-alpha.1) showed login UI, but web Google OAuth returned to the **web site** instead of the installed Android app.

Fix in development branch:
- `utils/nativeOAuth.ts`: on native Android, `signInWithOAuth({skipBrowserRedirect:true,redirectTo:'todolnik-dev://auth/callback'})` launches Capacitor Browser (Chrome Custom Tabs); `App.appUrlOpen` and `App.getLaunchUrl` receive callback, `supabase.auth.exchangeCodeForSession(code)` obtains an authenticated session.
- `supabaseClient.ts`: Android uses PKCE and disables in-WebView URL callback detection; **web preserves original implicit/hash callback behavior**.
- `context/hooks/useAuth.ts`: only native path uses new Android helper. Web branch remains unchanged.
- `index.tsx`: registers app deep-link handler before React, and avoids registering the PWA Service Worker inside native app (prevents plugin bridge issues).
- `scripts/patch-android-oauth.mjs`: injects Android intent filter into generated dev Activity for `todolnik-dev://auth/callback`.
- GitHub Actions: installs Capacitor 8 App/Browser plugins, stages dependency declarations for Capacitor plugin scanner **in runner only**, validates generated `capacitor.plugins.json`, then builds debug APK.

### Why the old JavaScript alone was not sufficient

Initial alpha.2 [run #43496117975](https://github.com/romadrugov/todolnik/actions/runs/43496117975) compiled, but logs showed no native App/Browser Gradle projects. The Capacitor plugin scanner requires package entries; installing via `npm --no-save` alone omitted them. Fixed in [commit 6c3504a](https://github.com/romadrugov/todolnik/commit/6c3504a76443afcaf4b8fba7a3ce9970ab3331a9), adding a native registry validation gate.

## Verified CI

- [x] Web regression tests/build passed: [#43496761229](https://github.com/romadrugov/todolnik/actions/runs/43496761229).
- [x] Android setup, native plugin registry, manifest patch, Gradle debug assemble, artifact upload passed: [#43496761210](https://github.com/romadrugov/todolnik/actions/runs/43496761210).
- [x] Artifact: [todolnik-dev-0.6.0-alpha.2-apk #14073145726](https://github.com/romadrugov/todolnik/actions/runs/43496761210/artifacts/14073145726), from commit `6c3504a76443afcaf4b8fba7a3ce9970ab3331a9`; ZIP SHA-256: `dfc0d299fd58217042b0461ded65fb375402df9361d38744974d9c1d0855b69d`.
- [ ] Physical device install and end-to-end sign in **not yet verified**.
- [ ] Native Google Credential Manager sign-in (separate future feature; browser + deep link is the current functional design).
- [ ] Pin Capacitor packages in tracked `package.json` and lockfile, and commit permanent native `android/` scaffold. Current Android workflow still bootstraps native files in runner.

## Required one-time owner setup (Supabase)

Open Todolnik's Supabase project → **Authentication → URL Configuration → Redirect URLs**.
Add **exactly**:

```
todolnik-dev://auth/callback
```

**Keep all existing URLs.** This new development callback is distinct from the legacy APK's reported `app.todolnik://` (preventing package conflicts). No Google Android SHA-1 is needed for this browser/PKCE method; native Google Sign-In later will require Android OAuth client with correct package and signing certificate.

## Test procedure on Pixel

1. **Uninstall the earlier `Todolnik Dev` alpha.1** before installing alpha.2. GitHub runners currently generate a fresh debug signing key on each run, so installing one build as an update over another can fail with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`. Do **not** uninstall any real production `Todolnik` app.
2. Download `todolnik-dev-0.6.0-alpha.2-apk` from the successful Actions run and extract `app-debug.apk`.
3. Install and launch `Todolnik Dev`.
4. Press Google login; Chrome Custom Tabs opens Google account chooser.
5. Finish Google login. Expected: Android opens `Todolnik Dev`, Supabase session is saved, and Todolnik loads tasks/lists/habits.
6. Close and reopen the app. Check session persists.
7. If browser opens web site again: first verify the exact redirect URL in Supabase allowlist. If app opens but remains on login: obtain screenshot/logs to diagnose PKCE exchange and callback event; **do not report this as solved until phone test passes**.

## Production follow-up

For production `com.todolnik.app`, select a separate production deep-link scheme and validate Play App Signing, OAuth and package identity. Restore native Google Sign-In from archived v0.4.85 only after stable signing and Android OAuth client setup. Never reuse stale/minified web bundle: current web v0.5.0 is the source of truth.


## Branded 0.6.0 direct APK

Release CI uses production package `com.todolnik.app`, sets `VITE_ANDROID_OAUTH_SCHEME=todolnik` for both Vite and the Android manifest, and requires the exact Supabase redirect allowlist entry `todolnik://auth/callback`. The dev fallback still uses `todolnik-dev://auth/callback`. Device login remains to be verified.
