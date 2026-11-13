# Android: first-login hydration after Google PKCE

## User-reported reproduction (2026-11-13)

On **0.6.0-alpha.2**, Android Google sign-in returned correctly into Todolnik Dev. Profile name/avatar were visible, but tasks, lists and habits were empty. Force closing and opening the application loaded all data normally.

This **is not evidence of data deletion**. It points to a missing initial fetch on the new-session event.

## Root cause identified from source

In `context/hooks/useAuth.ts`:
- `initialize()` executes at mount and exits early when there is no stored session.
- The native PKCE callback in `utils/nativeOAuth.ts` later calls `supabase.auth.exchangeCodeForSession(code)` which emits `SIGNED_IN`.
- The `SIGNED_IN` branch previously **only set the user / avatar, displayed existing cache if present and did not call `loadData()`**. The comment explicitly relied on `initialize()` to perform loading after `setSession()`, which was true of certain web flows but not of late native PKCE callbacks.
- Restart fixes this because `initialize()` sees the now-persisted session and uses the canonical data-fetch flow.

See [Supabase onAuthStateChange docs](https://supabase.com/docs/reference/javascript/auth-onauthstatechange): avoid awaiting Supabase Auth calls directly inside the auth change callback.

## Targeted fix

Commit [e80ced9](https://github.com/romadrugov/todolnik/commit/e80ced9037e79de60b340e1bd06bf70296b0f10c) adds a **native-only deferred hydration** in `useAuth.ts`:
- `SIGNED_IN` schedules a `setTimeout(..., 0)` callback so Supabase Auth has finished processing and persisting the PKCE session before calling `getSession()`.
- Confirm the currently authenticated user; do not load another user's data.
- Avoid a duplicate load while `isLoadingDataRef` is true.
- Call existing `loadData(userId)`, then update UI state, `defaultListId`, `dataLoadedRef`, realtime subscription and fetching indicator.
- Log native hydration start/success/error with counts (not raw task content).
- Cancel pending deferred work when the auth hook unmounts. Check `mounted` / auth user before applying results.
- Leave browser OAuth `SIGNED_IN` behavior untouched. Canonical data loading, sync and database schemas were not changed.

## Verification

- [x] Source inspection supports the race described above.
- [x] Fix committed to `android/recovery-0.6.0` only.
- [ ] Web tests/build passed **after** fix.
- [ ] Android Gradle build passed **after** fix.
- [ ] Downloadable `0.6.0-alpha.3` APK exists.
- [ ] Physical device: log out, log back in and observe tasks, lists, habits **without restarting**.
- [ ] Verify web OAuth still works; verify cache + offline and data persistence.

### Current CI blocker

After commit [ca24bb8](https://github.com/romadrugov/todolnik/commit/ca24bb880def9ab5ba9b01d97ad4d5fe2e8f20c2), the GitHub Actions runs [Android #43499509103](https://github.com/romadrugov/todolnik/actions/runs/43499509103) and [Web #43499509068](https://github.com/romadrugov/todolnik/actions/runs/43499509068) failed *before any runner was assigned* (jobs report `runner_id=0`, `steps=[]`, no job log). A retry of Android run also failed before runner allocation. This is **not** evidence of a compiler or test failure; root cause is now **confirmed from the owner's Actions annotation screenshot**: `The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings`. This is a GitHub account billing/spending-limit block, not an application or compiler failure. The owner must resolve billing/payment settings, after which the web and Android Actions jobs should be retried. No alpha.3 APK has been verified. Do not claim a tested APK until the runner executes and uploads it.

## Diagnostics and future agents

GitHub Actions logs are build logs, **not live Android WebView logs**. The conversation did not include a device logcat export. The available Supabase connector project could not be confidently matched with Todolnik's production project, so no app-specific Supabase request logs were inspected. The source-level explanation is strong but phone validation is still required.

Next:
1. Owner: resolve GitHub Billing & Licensing failed payment or Actions spending limit (confirmed in screenshot), then retry workflows.
2. Run web baseline and Android alpha.3 pipeline; verify artifact and signatures.
3. User installs new debug APK (uninstall previous Todolnik Dev if debug signature differs) and tests a **fresh sign-in**; since already signed in, user must log out of the Dev app first.
4. If issue persists, capture device logcat filtered to Capacitor/Chromium and `useAuth`/native hydration messages; do not ask user to share tokens/callback URLs with credentials.
