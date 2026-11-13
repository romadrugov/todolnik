# GitHub Actions setup — no Android Studio

The Android bootstrap workflow is in [`.github/workflows/android-bootstrap.yml`](../../.github/workflows/android-bootstrap.yml).

## One-time repository setup by owner

In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.

Add two repository secrets:

| Secret name | Value | Where to find |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Todolnik's real Supabase **project URL** (`https://....supabase.co`) | Supabase project → Settings → API / Data API |
| `VITE_SUPABASE_ANON_KEY` | Todolnik's **publishable/anon client key** | Supabase project → API Keys |

**Never use `service_role` or any secret server key in Android/web bundles.** A browser/Android client key is intentionally public in compiled apps, but the repository Actions secret avoids copy/pasting it into code and logs. RLS rules must still protect data.

If the project uses new `sb_publishable_...` keys, check compatibility with the deployed `@supabase/supabase-js` version.

Both secrets are required for the existing React app initialization. The CI currently fails deliberately at `Validate CI configuration` if either is absent, so it does **not** release a non-functional APK that cannot access real Todolnik.

## Workflow behavior

1. Checkout `android/recovery-0.6.0`.
2. Install Node 22 and JDK 21.
3. Install Android SDK command-line tools using **android-actions/setup-android@v4** and API 36. V3 is broken on contemporary runners because it installs the discontinued `tools` package.
4. `npm ci` for canonical web dependencies.
5. Temporarily bootstrap aligned Capacitor 8.6.0 packages in CI (until persistent lockfile/native project can be committed).
6. `npm run build`, `npx cap add android`, `npx cap sync android`, and `./gradlew assembleDebug`.
7. Upload APK as `todolnik-dev-0.6.0-alpha.1-apk` in the Actions **Artifacts** section.

**Important:** this is a **bootstrap smoke-test pipeline**, not yet the production-quality Android source project. It creates the Android native scaffold on each build rather than committing and pinning all native files, and native Google Sign-In/notifications/ads/purchases have **not** been restored yet.

The resulting package ID is `com.todolnik.app.dev`, separate from production `com.todolnik.app`. The debug APK is signed by the Android debug key for testing; **not suitable for Play publication**.

## Current evidence

- [x] Web baseline build/test passed: [run #43489352926](https://github.com/romadrugov/todolnik/actions/runs/43489352926).
- [x] GitHub Actions runner can install Android SDK API 36: [run #43490121728](https://github.com/romadrugov/todolnik/actions/runs/43490121728), SDK steps succeeded.
- [ ] Required repository secrets configured; this run stopped at secret validation.
- [ ] Native Gradle build and APK artifact produced.
- [ ] Debug APK installed on physical Android device.

## Resume after setting secrets

Re-run the failed Android workflow, or push a commit to the recovery branch; then inspect its logs and artifact. Do not mark the build ready until Gradle succeeds and the downloadable APK exists.

User does **not** need Android Studio, local Android SDK or Gradle installed.
