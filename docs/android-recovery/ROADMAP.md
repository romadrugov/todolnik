# Todolnik Android Recovery → Google Play 0.6.0

**Single source of truth for status.** Updated 2026-12-21. Edit checkboxes only after verifying actual outcomes.

## Product contract

Build a distributable Android app **without requiring Android Studio or local builds**, using GitHub Actions as the default build environment. Start from **web v0.5.0 (canonical)** and selectively recover native features from the **archived Android split APK v0.4.85** (AdMob, Premium, Google Sign-In, local notifications, Android UI). Protect **all changes made to web after the archived Android build**, including newer features and bug fixes. Final deliverables: CI-produced installable test APK and eventually Play-ready signed AAB + release documentation.

## Repository and rollback checkpoint

| Item | Value |
| --- | --- |
| Repository | `romadrugov/todolnik` (public) |
| Canonical baseline | `main` at `c45f635286269f6b0716c9bc0576b222f4d15e88` |
| Baseline web version | `package.json` 0.5.0 |
| Backup branch | `backup/web-0.5.0-2026-11-13` |
| Development branch | `android/recovery-0.6.0` |
| Legacy Android evidence | `Todolnik (0.4.85).apks` supplied in conversation; **not committed to Git** |
| Production Android ID, preliminary | `com.todolnik.app` — verify before release |
| Dev Android ID, proposed | `com.todolnik.app.dev` |
| Goal | Alpha APK → feature parity → ads/purchases → internal Play test → release |

**Rules:** never force-update/delete backup branch; no Android code on `main` until tested/reviewed; no production DB schema or deployment change without backup and explicit review; record unexpected web/Android differences instead of replacing current web behavior.

## Milestones and checklists

### M0 — Safeguard and establish traceability

- [x] Read current default branch and verify `package.json` version = `0.5.0`.
- [x] Record exact baseline Git commit `c45f635286269f6b0716c9bc0576b222f4d15e88`.
- [x] Create untouched rollback reference `backup/web-0.5.0-2026-11-13` at that commit.
- [x] Create working `android/recovery-0.6.0` from the same commit.
- [x] Create `AGENTS.md` guiding future coding agents.
- [x] Create this living roadmap and an APK-evidence note.
- [x] Establish green baseline `npm ci && npm run build && npm run test:run` in CI: [successful Actions run #43489352926](https://github.com/romadrugov/todolnik/actions/runs/43489352926).
- [ ] Inventory current web features (screens, tasks, habits, collaboration, login, sync) to serve as regression checklist.
- [ ] Confirm backup and working branch commit ancestry; protect rollback branch from accidental updates (branch rules if owner permits).

### M1 — Recover archived Android behavior, do not overwrite web

- [x] Record split APK contents and original APK versionName/versionCode/package ID in [APK_EVIDENCE.md](APK_EVIDENCE.md).
- [ ] Extract and inventory AndroidManifest, resources, native assets, Capacitor configuration, plugins, activity code, ABI splits.
- [ ] Confirm AdMob app/ad unit IDs and implementation; distinguish test IDs from production IDs.
- [ ] Confirm Premium SKU (`todolnik_premium_lifetime` reported in earlier inspection), purchase/restore/entitlement behavior.
- [ ] Confirm Google native sign-in token handling and Supabase OAuth/deep-link flow.
- [ ] Confirm local notification, exact-alarm and reboot behavior.
- [ ] Map Android-only features and differences against canonical web v0.5.0 in `FEATURE_MATRIX.md`.
- [ ] Document what cannot be recovered (source Gradle files, original signing keys, private data).

### M2 — CI and first real Android APK (0.6.0-alpha.1)

- [x] Add Capacitor and Android build tooling to tracked project dependencies with aligned lockfile (exact versions).
- [ ] Commit complete generated `android/` project, application IDs, versioning, icons, splash assets.
- [x] Add Android bootstrap GitHub Actions workflow and tracked dev Capacitor config; first APK built successfully.
- [x] Verify GitHub runner can set up Android SDK API 36 (SDK steps green in [run #43490121728](https://github.com/romadrugov/todolnik/actions/runs/43490121728)).
- [x] Configure Actions secrets for Supabase client project settings; validation passed in [run #43490357375, attempt 2](https://github.com/romadrugov/todolnik/actions/runs/43490357375).
- [x] Add GitHub Actions workflows: web tests/build and Android Gradle debug build with artifact upload. Tests run in the separate web job.
- [x] Use GitHub Actions hosted command-line Android SDK/JDK; **no local Android Studio**.
- [x] Provide build configuration via GitHub Actions secrets/variables without committing credentials.
- [x] Produce [first test APK artifact #14070955441](https://github.com/romadrugov/todolnik/actions/runs/43490357375/artifacts/14070955441), from commit `5494759e244e018a74743fb0b4747f039c259474`; artifact SHA-256 digest `778860040342d56663eaad006fa8381469a3ea69f563ce77125d183d648031ba`, GitHub expiry 2026-11-27. **Install/functionality unverified.**
- [x] Alpha.1 APK installed/launched on user's Android phone; login UI appeared. Actual login did NOT return to app (M3 blocker).

### M3 — Android auth, offline data and navigation (0.6.0-alpha.2 → alpha.3)

- [x] Implement Android browser Google OAuth with custom scheme + PKCE code exchange, isolated from current web OAuth; [implementation and setup](AUTH_DEEPLINK.md).
- [x] Verify Capacitor native App/Browser plugins, Android callback manifest and debug APK compile in [Actions run #43496761210](https://github.com/romadrugov/todolnik/actions/runs/43496761210).
- [x] User device test: Google callback returns to `Todolnik Dev` and profile loads; persisted session and tasks are available after restart. **First-login data hydration failed and needs alpha.3 verification.**

- [ ] Restore native Google Sign-In with correct OAuth ID token exchange and app redirect.
- [ ] Verify web Google OAuth still works on a physical browser after alpha.3; the native-only changes leave its source flow intact.
- [ ] Verify initial Android login loads lists/tasks/habits **without reopening app** (alpha.3); auth and session persistence already reported in alpha.2.
- [ ] Verify new/edit/complete/delete tasks and subtasks, lists, habits, collaboration.
- [ ] Verify bidirectional web↔Android Supabase realtime sync and offline queue without data loss.
- [ ] Verify IndexedDB persists after app restart/upgrade.
- [ ] Verify Android back behavior, keyboard/input, system bars, light/dark mode and image operations.

### M4 — Ads, premium and billing (0.6.0-beta.1)

- [ ] Rebuild native AdMob integration using supported SDK/plugin and test ad units first.
- [ ] Reproduce banner placement and lifecycle without obscuring controls.
- [ ] Add Google UMP consent flow, privacy controls, and policy disclosures where applicable.
- [ ] Restore lifetime Premium product `todolnik_premium_lifetime` if it matches the Play Console product.
- [ ] Integrate current Google Play Billing and purchase restore, handling retries/cancel/pending state.
- [ ] Validate purchases / entitlements on a trusted backend (e.g., verified server-side Play transaction), and ensure Premium persists across devices.
- [ ] Hide ads for verified Premium; handle offline / expired / refunded entitlements safely.
- [ ] Test license testers with Google Play internal test track.

### M5 — Native notifications and device hardening

- [x] Replace web Service Worker-only scheduling on Android with native local notifications.
- [x] Handle permission prompts, future reminders, repeats, exact alarms if justified, boot/restart.
- [ ] Test app background/killed, device reboot, timezone/date changes, notification taps.
- [x] Avoid duplicate notifications between native and PWA implementations.
- [ ] Add regression tests for critical offline sync, auth, and platform guards.

### M6 — Play release readiness (0.6.0-rc.1 → 0.6.0)

- [ ] Review Google Play policy requirements current at release time: target SDK, 16KB pages, billing SDK, ads/consent, Data safety.
- [ ] `USE_EXACT_ALARM` (reminders to the minute) needs a declaration in Google Play. If it is refused, `SCHEDULE_EXACT_ALARM` alone works, but the user has to allow it in the settings of the phone.
- [ ] Confirm original Google Play app entry, correct production app ID, Play App Signing and versionCode continuity.
- [ ] Configure **deliberate** release workflow for signing and AAB artifact (no signing keys in Git).
- [ ] Prepare privacy policy, account deletion path if required, Data safety questionnaire, screenshots/listing.
- [ ] Internal Play test: install, login, offline, sync, alerts, test ads, billing, restore/refund.
- [ ] Release candidate accepted by owner; open PR to merge tested code back to `main`.
- [ ] Tag release only after tests and final approval.
- [ ] Upload signed release AAB to Google Play.

## Release gates

**Alpha.1:** not just an Actions green check. GitHub artifact must be downloadable and *installed* on a test Android phone; current web features present.  
**Alpha.2:** login/offline/sync tested across devices.  
**Beta.1:** ads, purchase and restore verified with Play test accounts; no real production purchases during testing.  
**Release candidate:** regression checklist green, Play requirements met, signing/versionCode verified.

## Recent verified actions

- **2026-11-13:** inspected `main`: version `0.5.0`, HEAD `c45f635286269f6b0716c9bc0576b222f4d15e88`.
- **2026-11-13:** created `backup/web-0.5.0-2026-11-13` from exact baseline commit.
- **2026-11-13:** created `android/recovery-0.6.0` from exact baseline commit.
- **2026-11-13:** added repo-resident agent instructions and living roadmap.
- **2026-11-13:** Web baseline Actions [run #43489352926](https://github.com/romadrugov/todolnik/actions/runs/43489352926) completed successfully (`npm ci`, `npm run test:run`, `npm run build`).
- **2026-11-13:** Added temporary Android debug APK bootstrap workflow and isolated `com.todolnik.app.dev` Capacitor configuration. **No successful Android build or install is verified yet.**
- **2026-11-13:** Fixed legacy Android SDK setup; [run #43490121728](https://github.com/romadrugov/todolnik/actions/runs/43490121728) passed JDK and Android SDK setup and stopped deliberately at absent GitHub Actions Supabase secrets. See [CI_SETUP](CI_SETUP.md).
- **2026-11-13:** User provided Supabase CI secrets. [Android bootstrap run #43490357375 (attempt 2)](https://github.com/romadrugov/todolnik/actions/runs/43490357375) succeeded, producing the 4,976,471-byte ZIP artifact [#14070955441](https://github.com/romadrugov/todolnik/actions/runs/43490357375/artifacts/14070955441) containing `app-debug.apk`. The native project was generated in the CI runner and **is not yet tracked in Git**.
- **Still pending:** confirm physical install and app behavior, then commit native Android files and pin Capacitor dependencies in lockfile; restore native auth, notifications, Ads, Premium and billing.

- **2026-11-13:** Browser Google login from alpha.1 returned to web, not the installed app (device report). Native PKCE deep-link callback implemented; initial alpha.2 compiled but missed native Capacitor plugins. Fixed registration check. [Android run #43496761210](https://github.com/romadrugov/todolnik/actions/runs/43496761210) and [web run #43496761229](https://github.com/romadrugov/todolnik/actions/runs/43496761229) both passed; [new APK artifact #14073145726](https://github.com/romadrugov/todolnik/actions/runs/43496761210/artifacts/14073145726) exists. Phone login remains unverified. See [AUTH_DEEPLINK](AUTH_DEEPLINK.md).

- **2026-11-13:** Android alpha.2 Google OAuth returns to app and user profile renders, but first login shows no lists/tasks/habits until app restart. Root cause: native `SIGNED_IN` skipped `loadData()` assuming `initialize()` would do it. Native-only deferred hydration implemented in [commit e80ced9](https://github.com/romadrugov/todolnik/commit/e80ced9037e79de60b340e1bd06bf70296b0f10c); [diagnostic details](FIRST_LOGIN_DATA.md). **Unverified on device.**
- **2026-11-13:** alpha.3 CI requested by [commit ca24bb8](https://github.com/romadrugov/todolnik/commit/ca24bb880def9ab5ba9b01d97ad4d5fe2e8f20c2), but both web and Android Actions failed before runner allocation (no steps/logs); one Android rerun failed similarly. No alpha.3 APK exists yet.

- **2026-11-13:** Owner shared screenshot of failed Actions job annotation. **Confirmed billing/spending-limit blocker** — GitHub could not start a runner because of failed payments or a spending limit. No alpha.3 artifact exists yet. Owner account action needed before further CI validation.

## 2026-12-21 — branded Android release build

- Owner made the repository public and resumed Android CI. Owner approved a new permanent signing key for direct APK distribution because the original key is unknown/lost. Old signed installs cannot be updated with this new key; sync data before removing an incompatible installation. Google Play signing recovery remains a separate gate.
- Fixed sticky touch colors globally: removed inherited `!important` hover resets and touchend blur hacks; Tailwind hover variants apply only to fine hover pointers. Tasks and Habits tabs derive colors from React state rather than touch-event timers.
- Local web build passed; 87/87 tests passed including the hover regression test. Device UI and new production OAuth callback remain unverified.
- Pinned Capacitor dependencies and added reproducible brand generation (launcher/adaptive icons and launch splash from repository logo). Native scaffold is still generated rather than tracked.
- New workflow builds a non-debuggable production-ID APK, signs with a permanent GitHub Secrets key and verifies its public fingerprint, APK package, label, version and alignment before publication. No fallback to debug signing. Releases remain marked prerelease until the device regression gates are met.
- Production OAuth callback: `todolnik://auth/callback`. Add this exact URL to Supabase Authentication redirect URLs; keep the dev callback.
- Ads, billing/premium, native notifications and native Google Sign-In have not been restored.

## 2026-12-21 — recurring skips and habit completion reliability (unreleased)

- [Signed 0.6.0 Android release run #50919867384](https://github.com/romadrugov/todolnik/actions/runs/50919867384) published the previous APK successfully.
- A skipped repeating occurrence now stays hidden (including unfinished subtasks and late skips) until the next pattern date. Daily carry-over also checks whether the relevant occurrence was skipped or otherwise cleared.
- Counted habits accept incremental tap intents immediately using a ref-backed optimistic state; one atomic IndexedDB completion snapshot per habit supersedes earlier snapshots. Queue writes are serialized, stale acknowledgements/retries cannot delete or restore the latest operation, and realtime/focus refresh merges preserve pending progress. The actual device and live cross-device flow remain unverified.
- Local regression tests: 97 passed (including burst, stale update, and durable queue tests). Local Vite build passed. No APK build or deploy requested.
- Android Actions is now manual-only to avoid producing a release for every working-branch edit. Build only when the owner requests it; bump Android version code for the next distributable release.

## Next action

1. Verify the signed APK workflow and Releases asset. Install on a device only after backing up/syncing any incompatible old installation.
2. Verify fresh Google login (including data hydration), tasks/habits tabs and completion colors in both themes, offline persistence and sync.
3. Recover remaining native integrations and Google Play signing setup; do not publish to Play or merge into main without owner review.
4. Securely retain an offline backup of the signing key; the repository Actions secrets are not a substitute for a separately controlled backup.

## Handoff notes

A previous conversation examined `Todolnik (0.4.85).apks` and reportedly detected Capacitor, native Google Sign-In, `@capacitor/local-notifications`, `@capgo/native-purchases`, Google Mobile Ads, and lifetime Premium. Treat these as **preliminary, requiring reproducible re-verification** before porting exact implementation details. Obtain archive from conversation attachment when available; if not, ask for re-upload only when needed. Do not commit third-party API secrets or the APK binary to the repository by default.

### Health Connect connection preview (0.6.1)
- [x] Settings UI and platform adapter implemented; web reports Android-only access.
- [x] Native bridge uses official Health Connect SDK 1.1.0, a system permission contract, and daily aggregated step count. Requests only read steps; no hydration permissions or cloud health-data retention.
- [x] Signed build CI verified: [run #50929633836](https://github.com/romadrugov/todolnik/actions/runs/50929633836), all 104 tests passed, Gradle release succeeded, permanent signing certificate matched, production package versionCode 6005 verified, [0.6.1 build 28.1](https://github.com/romadrugov/todolnik/releases/tag/v0.6.1-build.28.1) published. Physical-device Health Connect permission/steps test remains pending.
- [x] Owner confirmed Health Connect connection on Pixel with signed 0.6.1.
- [ ] Device: deny, grant, compare step count, revoke/disconnect, return from Android Settings.
- [ ] Next: link automatic step habits and export hydration with explicit permissions and idempotent record IDs. Review privacy/data safety and Health Apps declaration before public Play distribution.
- Android minSdk raised to 26 for the SDK; Health Connect functionality starts on Android 9. Native sources are tracked under native/android/health-connect and patched into the generated shell by scripts/patch-android-health-connect.mjs.

- Web 0.5.3 published and verified by [web deploy #50929629541](https://github.com/romadrugov/todolnik/actions/runs/50929629541). Next action: owner installs APK, connects and compares step total; no cloud health data sync or hydration export yet.


### Health Connect habits (0.6.2)
- Added optional habit links for hydration (manual marks, configurable ml per unit, capped at goal), daily steps and distance (automatic, read-only progress). Existing habits may be linked without exporting old marks. No exercise duration or excess hydration.
- Android requests separate permissions per metric. Daily aggregate sync is foreground-only; web prepares habit links and displays synced progress. Hydration uses stable client record IDs and revisioned undo; no backfill of historic marks. Initial support targets one primary Android device.
- Owner applied additive nullable JSONB habit columns in Supabase. Local web and Android Vite builds and 109 tests passed per branch. Native signed build verified; physical-device end-to-end verification pending.
- Before public Play distribution, review privacy disclosures, Health Apps declaration and data safety for the new stored progress and hydration intents.


- Signed Android 0.6.2 build #30.1 succeeded after correcting the SDK metadata factory to `Metadata.manualEntry`. [CI run](https://github.com/romadrugov/todolnik/actions/runs/50967452000) passed 109 tests, Gradle release, permanent-key verification, package/label/versionCode 6006 checks and published the [release](https://github.com/romadrugov/todolnik/releases/tag/v0.6.2-build.30.1).
- Web 0.5.4 deployed and live-site verification passed in [run #50967011796](https://github.com/romadrugov/todolnik/actions/runs/50967011796).


### Android 0.6.3 — habit navigation and web theme parity
- Ported the web 0.5.5 habit editor design and 0.5.6 Material 3 dark theme, preserving the Android native bridge and excluding web-only ads/redirect.
- Fixed cold-start and back/forward restoration of stale habit editor routes; persist the Habits tab instead of transient form state. Saving/cancelling returns to Habits explicitly. In-session backgrounding does not reset the editor.
- Web 0.5.7 and Android local Vite builds passed, 123 automated tests each (including 7 navigation regressions). Signed Android versionCode 6007 requested by owner; CI and physical-device verification pending.
- Next: verify release signing/package and device cold-launch with previous stale editor, normal create/edit/save/cancel, system back, background/resume, Health Connect and dark theme.

- Verified signed production APK: [Android CI #51071881646](https://github.com/romadrugov/todolnik/actions/runs/51071881646), 123 tests passed, Gradle success, permanent certificate/package/name/versionCode 6007 checks passed, [release 0.6.3 build 31.1](https://github.com/romadrugov/todolnik/releases/tag/v0.6.3-build.31.1) published. [Web 0.5.7 deployment](https://github.com/romadrugov/todolnik/actions/runs/51071728820) passed live production verification. Device regression remains pending.


### Android 0.6.4 — web 0.6.3 parity
- Port the canonical web 0.6.3 source (`d5d4454c5a826dc5906500b51a1970e4949dc425`): cached startup, six-digit goals, mixed Today screen with reversible legacy layout, card ordering/display and completion, fractional daily progress and current-day avoidance.
- Keep native Capacitor OAuth (PKCE callback and deferred post-login hydration), native Health Connect adapter/permissions, production package and established signing certificate. Browser-only Health Connect status is hidden; Android still shows native status. Web-only ChGK/AdSense metadata is not included.
- Android versionName 0.6.4/versionCode 6008. Signed APK workflow requested by owner; device checks pending (install/update, cold and fresh login, mixed cards, rapid habit taps, step/distance/water synchronization).

- Local validation: all 165 shared regression tests passed; Android-specific fresh native OAuth hydration added and all 5 cold-start/auth tests passed. Local Capacitor-aware Vite production bundle built successfully (native Gradle, signature and device checks remain CI/owner tasks).

- Verified signed Android 0.6.4 (build 33.1): [CI run](https://github.com/romadrugov/todolnik/actions/runs/51105688219) passed all 166 tests, Gradle release, permanent signing key and package/name/versionCode 6008 validation. [Release](https://github.com/romadrugov/todolnik/releases/tag/v0.6.4-build.33.1) published. Next: owner installs over 0.6.3 and verifies startup, navigation, mixed dashboard, fractional/avoid progress and Health Connect on physical Android. No Play publication.

### Android 0.6.7 — web 0.6.7 parity
- Port canonical web source `bf127475accab4d7fdb76999a3172507b4b39bdd`: first-touch day swipe, live touch reorder, clean home URL and legacy routes, optional avoid streak square widgets, centered typography and unified spacing.
- Retain native PKCE sign-in and post-login hydration, Health Connect bridge, pinned Capacitor tooling and production signing configuration. VersionName 0.6.7, versionCode 6009. No web deployment or Play publication requested.
- Next: run automated regression and signed release CI, then verify physical Android update, touch day navigation and mixed layout, avoid display/slip/undo, Health Connect and fresh Google login.
- Local verification: 195 tests in 27 files passed, including the fresh native OAuth hydration regression; Capacitor-aware Vite build succeeded. Physical Android checks and Gradle signing are pending CI.

- Verified signed Android 0.6.7 build 35.1: [CI run](https://github.com/romadrugov/todolnik/actions/runs/51118983945) passed all 195 tests, Gradle release, permanent certificate, production package/name/versionCode 6009 checks. [Release](https://github.com/romadrugov/todolnik/releases/tag/v0.6.7-build.35.1) includes the APK and SHA256. Device test remains pending (update over 0.6.4, day swipe, mixed square card reorder, mark/unmark slip, Google login and Health Connect); no Play publication.


### Shared dashboard preferences — staged for next Android release
- Port canonical web 0.6.8 (`6a4893e5cbb775b385b3ed9d7b8950cbcf2fe243`): unified list/habit/widget order and per-habit display mode synchronized via account-owned `home_preferences` rows. Local legacy settings seed only missing server rows; queued explicit changes survive offline/restart. Native OAuth and Health Connect unchanged.
- Required before cross-device verification: apply `supabase/migrations/20261222000000_home_preferences.sql` in Todolnik production Supabase (connector does not expose that project); owner to confirm. Verify web-to-Android and Android-to-web reorder, habit display, and offline reconnect. No new signed APK triggered until migration/owner confirmation.

- Local verification: 199 tests in 28 files passed; Capacitor-aware Vite bundle built successfully. No physical-device or production database test yet.

### Android 0.6.8 — dashboard preference sync
- Owner confirmed applying the additive Supabase migration. Prepare signed production APK, versionName 0.6.8/code 6010. Actual cross-device synchronization remains pending testing on owner devices; no Google Play publication.

- Signed production 0.6.8 build 38.1: [CI #51147984473](https://github.com/romadrugov/todolnik/actions/runs/51147984473) succeeded (regression suite, native release assembly, permanent signing verification, versionCode 6010 and Releases upload). [APK release](https://github.com/romadrugov/todolnik/releases/tag/v0.6.8-build.38.1). Owner device and live cross-device verification remain pending.


### Android 0.6.12 — habit schedules (staged)
- Shared weekly/monthly schedule editor, effective-date history, neutral rest days, scheduled progress, streaks and challenge behavior. Retain native OAuth, Health Connect, Capacitor dependencies, package and signing configuration.
- 203 Android-branch tests passed locally; signed APK not triggered until owner confirms the additive `schedule` JSONB migration and requests the release. VersionCode 6011 prepared. Physical-device and live cross-device tests remain pending.


### Android 0.6.13 — weekly habit display (staged)
- Weekly cards show only selected recurrence days, preserving historical activity and keeping monthly cards editable in weeks without occurrences. No migration or native integration change; versionCode 6011 is still reserved for the next signed release.


### Android 0.6.14 — streak dialog (staged)
- Shared weekly calendar in streak dialog, navigation to prior weeks, historical slip and goal editing, centered title/counter/action, anchored action menu and original slip icon. No native code or schema changes. VersionCode 6011 remains reserved for the next signed release.

- Owner requested the signed 0.6.14 APK (versionCode 6011). Trigger release CI for the staged branch; verify regression tests, production package, certificate, alignment and release asset before reporting success. Device and database synchronization tests remain pending.

- Signed production 0.6.14 build 43.1: [CI #51352128023](https://github.com/romadrugov/todolnik/actions/runs/51352128023) succeeded (regression tests, Gradle assembly, certificate and alignment checks, production package/name/versionCode 6011, release asset upload). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.6.14-build.43.1). Physical-device regression and Supabase schedule synchronization remain unverified.


### Android 0.8.1 — web 0.8.1 parity
- Merged `main` (`a74a16a`) into the Android branch: offline fixes, desktop editor window, new profile and settings, new lists/tasks/habits design. From here on the branches share history, so later web changes come in with `git merge origin/main` instead of a manual port. `main` itself is unchanged.
- Kept Android-only: PKCE sign-in and post-login hydration, Health Connect bridge, release signing and package. Still left out of the APK: AdSense tag and the ChGK page.
- Adapted for the APK: export goes through the system share sheet (`@capacitor/filesystem`, `@capacitor/share`), privacy and terms open on todolnik.com, notification settings say that the app cannot show them yet.
- 267 tests and the Vite build passed locally. versionName 0.8.1, versionCode 6012. Signed build requested by the owner.
- Not verified: anything on a physical device; `delete_account` and `invite_to_list` from the APK (their default allowed origins do not include the app origin `https://localhost`).

- Signed production 0.8.1 build 45.1: [CI #51438529929](https://github.com/romadrugov/todolnik/actions/runs/51438529929) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6012). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.8.1-build.45.1). Physical-device check by the owner remains pending.

### Android 0.9.0 — web 0.9.0 parity
- Merged `main` (`9a06f77`): walking "today" card for Health Connect steps and distance, streaks that ignore days left out by a changed schedule, animations switch, pinned edit and delete.
- Tests and the Vite build passed locally. versionName 0.9.0, versionCode 6013. Signed build requested by the owner.
- Not verified: anything on a physical device, including the new card with real Health Connect data.

- Signed production 0.9.0 build 47.1: [CI #51445454702](https://github.com/romadrugov/todolnik/actions/runs/51445454702) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6013). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.9.0-build.47.1). Physical-device check by the owner remains pending.

### Android 0.11.0 — web 0.11.0 parity
- Merged `main` (`1c431cd`): tidier walking card, calm slip button and marks, streak flame, new forms for tasks, habits, subtasks and lists.
- 299 tests and the Vite build passed locally. versionName 0.11.0, versionCode 6014. Signed build requested by the owner.
- Not verified: anything on a physical device, including system back inside the new forms and photo picking.

- Signed production 0.11.0 build 49.1: [CI #51462181280](https://github.com/romadrugov/todolnik/actions/runs/51462181280) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6014). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.11.0-build.49.1). Physical-device check by the owner remains pending.

### Android 0.16.1 — web 0.16.1 parity, system bars in the color of the app
- The bars showed the window background of the device theme (`Theme.AppCompat.DayNight`): since targetSdk 35 they are transparent, and the archived app colored them with `@capacitor/status-bar`, which was not carried over.
- `native/android/system-bars` paints the window behind the bars with the colors that `utils/barColor.ts` sends, and picks dark or light icons for them. `scripts/patch-android-system-bars.mjs` registers it in the generated project.
- 324 tests and the Vite build passed locally; the Kotlin file compiles against the Android 16 classes with stubs of Capacitor and AndroidX. versionName 0.16.1, versionCode 6015.
- Not verified: anything on a physical device, including the bars themselves.

- Signed production 0.16.1 build 51.1: [CI #51599393281](https://github.com/romadrugov/todolnik/actions/runs/51599393281) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6015). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.16.1-build.51.1). Physical-device check by the owner remains pending.

### Android 0.17.0 — web 0.17.0 parity
- Merged `main` (`eadfdb0`): editors in the accent color, slip icon button, cherry at the end of the day progress, the walker faces the viewer and waves the flag.
- 325 tests and the Vite build passed locally. versionName 0.17.0, versionCode 6016. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.17.0 build 53.1: [CI #51614774008](https://github.com/romadrugov/todolnik/actions/runs/51614774008) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6016). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.17.0-build.53.1). Physical-device check by the owner remains pending.

### Android 0.17.1 — web 0.17.1 parity
- Merged `main` (`6148aa4`): signing out ends the session on this device only; it used to end the user's sessions on every device.
- The regression tests and the Vite build passed locally. versionName 0.17.1, versionCode 6017. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.17.1: [CI #51671814619](https://github.com/romadrugov/todolnik/actions/runs/51671814619) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6017). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.17.1-build.55.1). Physical-device check by the owner remains pending.

### Android 0.17.3 — web 0.17.3 parity
- Merged `main` (`1c12293`): the way of a challenge keeps the progress on the day of a slip and marks today; slips and challenge days are shown in every habit view; the streak of an avoid habit counts the current day.
- The regression tests and the Vite build passed locally. versionName 0.17.3, versionCode 6018. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.17.3: [CI #51679856768](https://github.com/romadrugov/todolnik/actions/runs/51679856768) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6018). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.17.3-build.57.1). Physical-device check by the owner remains pending.

### Android 0.17.7 — web 0.17.7 parity

- Merged `main` (`d1c438e`): one streak with the day of the challenge; avoid habits are out of the progress of the day; today on the way of a challenge is its button and the card does not fold; no flame in the streak view.
- The regression tests and the Vite build passed locally. versionName 0.17.7, versionCode 6019. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.17.7: [CI #51690811919](https://github.com/romadrugov/todolnik/actions/runs/51690811919) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6019). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.17.7-build.59.1). Physical-device check by the owner remains pending.

### Android 0.18.0 — web 0.18.0 parity, new icon and splash

- Merged `main` (`2bcc1bb`): the approved logo as vectors, the new icon and the splash screen.
- Launcher icon: the logo on violet, with a monochrome layer for themed icons (`scripts/generate-android-brand.mjs`, `scripts/brand-android.mjs`). System splash: the logo unrolls on Android 12 and later and stands still on older versions; it stays until the page has drawn its first screen (`native/android/splash/`).
- The regression tests and the Vite build passed locally. versionName 0.18.0, versionCode 6020. Signed build requested by the owner.
- A debug build was filmed on an Android 14 emulator: icon, unrolling logo and the light start up to sign-in. The first dark start showed a blank frame when the splash left, on an overloaded emulator.
- Not verified: anything on a physical device.

- Signed production 0.18.0: [CI #51702293323](https://github.com/romadrugov/todolnik/actions/runs/51702293323) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6020). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.18.0-build.61.1). Physical-device check by the owner remains pending.

### Android 0.18.1 — the splash plays to the end

- The owner saw on a phone that a fast start cut the logo short: the splash now stays at least 1.5 s on Android 12 and later, until the logo (1 s) is complete.
- The system takes the splash away itself. The exit animation of 0.18.0 could bring the splash back over the page on a slow device.
- The web part is still 0.18.0, whose regression tests and build passed. versionName 0.18.1, versionCode 6021. Signed build requested by the owner.
- Four cold starts filmed on an Android 14 emulator (light and dark): the logo is complete, the splash leaves once, sign-in opens. The emulator is slow and shows an empty background for a moment before the page.
- Not verified: a fast start, which the emulator cannot show, and anything on a physical device.

- Signed production 0.18.1: [CI #51705110244](https://github.com/romadrugov/todolnik/actions/runs/51705110244) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6021). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.18.1-build.63.1). Physical-device check by the owner remains pending.

### Android 0.18.2 — the shapes and the name on the splash

- The system splash can show only a logo on one color, and on a fast start the page had no time to show the rest. Now the logo unrolls, the same logo covers the window until the page has drawn itself (`TodolnikSplash.kt`), then the shapes and the name come in and the app opens (`components/SplashScreen.tsx`, `utils/systemSplash.ts`).
- A new color of the system bars no longer moves the page for a moment (`TodolnikSystemBarsPlugin.kt`).
- The web part is `main` 0.18.0 with the splash of the app above, which is only on this branch. The regression tests and the Vite build passed locally. versionName 0.18.2, versionCode 6022. Signed build requested by the owner.
- Five starts filmed on an Android 14 emulator (light and dark, cold and warm): ribbon, shapes, name, then sign-in, without a gap. The last small change, the place of the logo in the first frame of the page, came after that.
- Not verified: anything on a physical device.

- Signed production 0.18.2: [CI #51711069406](https://github.com/romadrugov/todolnik/actions/runs/51711069406) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6022). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.18.2-build.65.1). Physical-device check by the owner remains pending.

### Android 0.19.0 — web 0.19.0 parity, finished tasks are offered again

- Merged `main` (`fbaee16`): while a title is typed, finished tasks and subtasks are offered and can be brought back; no more numbers in titles. The splash of the app stays as in 0.18.2.
- The regression tests and the Vite build passed locally. versionName 0.19.0, versionCode 6023. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.19.0: [CI #51806674165](https://github.com/romadrugov/todolnik/actions/runs/51806674165) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6023). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.19.0-build.67.1). Physical-device check by the owner remains pending.

### Android 0.19.3 — web 0.19.3 parity, tasks and habits keep their days

- Merged `main` (`1772247`): fixes of web 0.19.1 to 0.19.3. Subtasks stay with a moved task, repeating tasks done late come back on their next day, "mark all" touches one day and can be undone, lost and refused changes are handled, a repeated challenge keeps its history. The splash of the app stays as in 0.18.2.
- The regression tests and the Vite build passed locally. versionName 0.19.3, versionCode 6024. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.19.3: [CI #51864730530](https://github.com/romadrugov/todolnik/actions/runs/51864730530) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6024). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.19.3-build.69.1). Physical-device check by the owner remains pending.

### Android 0.19.4 — web 0.19.4 parity, reminders

- Merged `main` (`e75b495`): reminders of web 0.19.4. The app still cannot show notifications (M5), so the task form now says under a reminder that it will not come here and works in the browser.
- The regression tests and the Vite build passed locally. versionName 0.19.4, versionCode 6025. Signed build requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.19.4: [CI #51868548212](https://github.com/romadrugov/todolnik/actions/runs/51868548212) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6025). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.19.4-build.71.1). Physical-device check by the owner remains pending.

### Android 0.19.5 — reminders of its own

- The phone shows task reminders and evening check-ins by itself (`native/android/reminders`): also with the app closed and after a restart. "Done" works without opening the app; the tick is saved to the server at once if the page is alive, otherwise when the app is opened.
- Only the nearest reminder has an alarm. The page plans 90 days ahead (`utils/nativeReminders.ts`) each time tasks load or change, so a change made on another device counts here once the app is opened.
- The web part is 0.19.4 plus the adapter. versionName 0.19.5, versionCode 6026. Requested by the owner.
- Checked on an Android 14 emulator with a made-up server: the permission question, a reminder in the background, after a restart without opening the app, both buttons, a task ticked before its time.
- Not verified: anything on a physical device, phones that stop background work to save power.

- Signed production 0.19.5: [CI #51874761571](https://github.com/romadrugov/todolnik/actions/runs/51874761571) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6026). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.19.5-build.73.1). Physical-device check by the owner remains pending.

### Android 0.20.0 — time and deadline of a task

- Web 0.20.0 is merged: a task has a time, a reminder on time, 10 minutes or 1 hour before it, and a deadline. Also the dark theme fix of web 0.19.6.
- The phone gets the moment of the reminder from `reminderMoment` (`utils/taskTime.ts`): one before midnight belongs to a task of the next day. An early reminder says the time of the task.
- The native code is unchanged, so the emulator check of 0.19.5 was not repeated. versionName 0.20.0, versionCode 6027. Requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.20.0: [CI #51892879614](https://github.com/romadrugov/todolnik/actions/runs/51892879614) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6027). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.20.0-build.75.1). Physical-device check by the owner remains pending.

### Android 0.21.1 — habits over their goal, moves and subtasks

- Web 0.21.1 is merged: a habit can record more than its goal; moves of repeating tasks, the last subtask of a day, a new day that starts with today, tomorrow's page and edits of habits are fixed.
- The native code is unchanged, so the emulator check of 0.19.5 was not repeated. versionName 0.21.1, versionCode 6028. Requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.21.1: [CI #51948072635](https://github.com/romadrugov/todolnik/actions/runs/51948072635) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6028). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.21.1-build.77.1). Physical-device check by the owner remains pending.

### Android 0.22.0 — any occurrence of a repeating task can be moved

- Web 0.22.0 is merged: an occurrence moved to a day off the pattern is kept in `tasks.moved_days`, so a far move no longer hides the ones before it. Earlier APKs show such an occurrence on its usual day.
- Reminders follow the move through `isReminderDay`. The native code is unchanged, so the emulator check of 0.19.5 was not repeated. versionName 0.22.0, versionCode 6029. Requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.22.0: [CI #51950112340](https://github.com/romadrugov/todolnik/actions/runs/51950112340) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6029). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.22.0-build.79.1). Physical-device check by the owner remains pending.

### Android 0.23.2 — overall statistics, new tasks not on yesterday

- Web 0.23.2 is merged: a tap on the progress card opens the statistics of a week, a month or a year; new tasks no longer show as missed on the days before. Carrying a one-off task over marks the day it was missed on in `tasks.moved_days`, which earlier APKs do not do.
- The native code is unchanged, so the emulator check of 0.19.5 was not repeated. versionName 0.23.2, versionCode 6030. Requested by the owner.
- Not verified: anything on a physical device.

- Signed production 0.23.2: [CI #51960120914](https://github.com/romadrugov/todolnik/actions/runs/51960120914) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6030). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.23.2-build.81.1). Physical-device check by the owner remains pending.

### Android 0.24.0 — home screen widgets

- Four widgets in `native/android/widgets`, added by `scripts/patch-android-widgets.mjs`: the whole day (4×4), the current part of the day (4×2), one habit (2×2) and the way of a challenge (4×2). The page gives them the next 14 days (`utils/widgetData.ts`), so they work with the app closed. Colors and the way of a challenge come from the files of the page.
- A mark made in a widget waits on the phone until the page saves it: tasks go the way of the ticks in notifications (`useNotedCompletions`), habits through `utils/useWidgets.ts`. A task ticked in a widget no longer reminds.
- Touched web features: saving of ticks made in notifications (now after the first answer of the server, which could put the old tasks back on the screen), and sheets of a task and a habit, which can be opened without their card. Outside Android nothing else changes.
- Checked: the regression suite with new tests; the phone's own count of streaks, challenges and the day against the code of the page on 3000 random cases; the debug APK on an Android 14 emulator with a made-up server and a test home screen (all four widgets light and dark, ticks with the app closed and their saving, what each tap opens, 12:00 by the alarm, the next day, sign-out).
- Not verified: anything on a physical device or in a real launcher, Android versions other than 14, fonts of a larger size. The phone learns of changes made elsewhere only when the app is opened. versionName 0.24.0, versionCode 6031. Requested by the owner.

- Signed production 0.24.0: [CI #51978462015](https://github.com/romadrugov/todolnik/actions/runs/51978462015) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6031). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.24.0-build.83.1). Physical-device check by the owner remains pending.

### Android 0.24.1 — the finished day and the walk

- Fixed: on newer Android versions the system reads the rows of a list by itself instead of asking `WidgetListService`. On Android 17 it then mixed up the pictures of the rows and kept the old progress, and the owner saw no rows at all. From Android 12 on the rows are now a part of the widget (`RemoteCollectionItems`) and have no pictures of their own. About 40 rows, then "more in todolnik".
- The whole day says when all tasks are done, how many habits are left and what is planned for tomorrow, and keeps the done tasks to untick. Days and parts of a day with nothing planned have a view of their own.
- A fifth widget, walk (4×2, down to 2×2): somebody walking to the goal of steps or kilometers. With the app closed `WidgetWalk.kt` reads the totals from Health Connect about every 15 minutes while the phone is awake. That needs the permission READ_HEALTH_DATA_IN_BACKGROUND, asked for only when this widget is put on the home screen; without it the widget shows what the app saw last. Nothing goes to the server from there. For Google Play this permission needs a declaration.
- A tap on a mark is no longer lost while the widget is drawn again. A tap on a task or a habit opens it also without the network.
- Checked: the regression suite; the debug APK on emulators with Android 14, 16 and 17 with a made-up server and a test home screen (ticks with the app open and closed and their saving, a finished day, days without tasks, 45 tasks, light and dark, sizes, what each tap opens). On Android 17 also the walk: the questions of Health Connect, steps written there and counted with the app closed, and the goal.
- Not verified: anything on a physical device or in a real launcher, the background count on Android 14 and 16 (the emulator of 14 has no such feature, that of 16 failed), a scheduled count without a push from the test. versionName 0.24.1, versionCode 6032. Requested by the owner.

- Signed production 0.24.1: [CI #51990898030](https://github.com/romadrugov/todolnik/actions/runs/51990898030) succeeded (regression tests, Gradle assembly, certificate, alignment, production package/name/versionCode 6032). [APK](https://github.com/romadrugov/todolnik/releases/tag/v0.24.1-build.85.1). Physical-device check by the owner remains pending.
