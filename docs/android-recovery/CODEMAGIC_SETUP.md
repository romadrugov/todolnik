# Free Android builds while GitHub Actions quota is exhausted

**Codemagic personal Free fallback.** Current repository stays private and all source changes stay in GitHub. Codemagic only clones the approved private repository and performs the APK build in its own cloud environment.

## Why

The repository owner's GitHub Actions compute allowance is shared across **all** private repositories. Xbox port build jobs already consumed the allowance, so even small Todolnik workflows can fail before executing. Do **not** buy extra GitHub Actions minutes or make the repository public solely to work around this.

[Codemagic personal pricing](https://docs.codemagic.io/billing/pricing/) offers **500 free macOS M2 build minutes per month** on a **personal** (not team) account, resetting on the first of each month. Linux and Windows instance minutes are not included. Do **not** enable postpaid billing. The fallback workflow explicitly uses `mac_mini_m2` and is **manual-only**.

## One-time setup by repository owner

1. Sign up for [Codemagic](https://codemagic.io/) using an **individual/personal** account (do not create a Team).
2. Add application → **GitHub**. Authorize the **Codemagic CI/CD GitHub App**, choosing **Select repositories only** and select **romadrugov/todolnik**. This does not make the code public. [Official GitHub integration guide](https://docs.codemagic.io/partials/github/).
3. Select repository `romadrugov/todolnik` and configure via YAML file **`codemagic.yaml`** at the repository root. Choose branch **`android/recovery-0.6.0`**.
4. In Codemagic application settings → **Environment variables**, create a group named exactly `todolnik_supabase`. Add:
   - `VITE_SUPABASE_URL`: existing Todolnik Supabase project URL.
   - `VITE_SUPABASE_ANON_KEY`: publishable/anon client key — **NEVER** the service-role/secret server key.
   
   Mark values secret. The variables already saved in GitHub Actions Secrets **are not automatically available in Codemagic**; they must be entered once in Codemagic. [Environment variable groups guide](https://docs.codemagic.io/yaml-basic-configuration/configuring-environment-variables/).
5. Click **Start new build**, choose the Android recovery branch and workflow **Todolnik Android debug APK (manual, private)**.
6. If the build succeeds, download **`app-debug.apk`** in Codemagic's Artifacts section. It is a debug build with package `com.todolnik.app.dev`, intentionally distinct from the installed production package.
7. Return build log URL and Android screenshots to the coding agent; **do not** consider native auth, sync, billing or notifications tested based on a green compile.

## Workflows, costs and retention

- Config: [`codemagic.yaml`](../../codemagic.yaml).
- **No automatic Codemagic triggers**, so GitHub commits do not consume its 500 free minutes. A build starts only when selected in Codemagic UI.
- Codemagic personal build artifacts are retained **30 days**. Download important test builds if needed.
- The existing GitHub Actions workflows remain checked in for future use, but their automatic `push` and `pull_request` triggers were temporarily removed in favor of manual dispatch, so they do not waste unavailable GitHub Actions credits after each commit.
- Never add credentials to tracked YAML or log values; never upload release signing keys to source control.
- The first Codemagic run and installation are **not yet verified**. Confirm actual result before updating milestone checkboxes.
- Current fallback only builds an alpha debug APK; native Play Billing, Premium, AdMob and production release-signing still need implementation and testing.

## Future updates

If GitHub Actions quota later resets, the owner can choose to re-enable selected GitHub workflows. Do not re-enable automatic Android builds without an explicit budget decision: the shared GitHub allowance may also be needed for Xbox builds.

Codemagic is independent from GitHub Actions' usage pool, but its own 500-minute personal quota and separate billing controls still apply.
