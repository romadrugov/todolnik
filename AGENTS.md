# Todolnik — instructions for future coding agents

**Active project:** Recover and ship the Android app from the current web code, using evidence from a working archived Android APK. Read [the living roadmap](docs/android-recovery/ROADMAP.md) before making any changes.

## Ground truth and safety

- The **authoritative product implementation** is the existing React/TypeScript web application (0.5.0 when work started).
- The archived Android **0.4.85** split-APK set is an **evidence source** for lost native integrations, *not* a replacement for web source code.
- Preserve **all features and behavior added to web after 0.4.85**. Do not overwrite `App.tsx`, screens, models, or synchronization with reverse-engineered old JS.
- Original baseline commit: `c45f635286269f6b0716c9bc0576b222f4d15e88` (web v0.5.0).
- Immutable-by-policy backup reference: `backup/web-0.5.0-2026-11-13`. **Never push changes to, delete, or reset the backup branch.**
- Working branch: `android/recovery-0.6.0`. Do not merge into `main` until the web regression gate passes and the owner approves.
- Avoid destructive Supabase changes, mass DB migrations, production deployments, or release signing without explicit review.
- Do not commit credentials, signing keys, access tokens, AdMob/Google Play secrets or user data. Google Play and billing validation must be tested with approved test accounts.
- No Android Studio or user-local development is expected. Use GitHub Actions with command-line Android tooling to build downloadable APK (testing) and AAB (Play release).
- Development/test builds should use a different application ID (`com.todolnik.app.dev`) from the production ID (`com.todolnik.app`) to prevent accidental replacement. Verify the actual production ID / Google Play signing history before shipping.
- Keep the web build operational and independent of Android-specific integrations. Implement platform adapters where needed.
- Treat existing code as possibly fragile: offline changes, sync queue, auth, list collaboration and local IndexedDB data must not regress.
- Never equate a successful CI compile with a verified install, auth, sync, notifications or billing flow. Record what is tested, by which method, and what remains unverified.

## Workflow for each agent / session

1. Confirm active repository + branch; check HEAD and read this file, [ROADMAP](docs/android-recovery/ROADMAP.md), and [evidence log](docs/android-recovery/APK_EVIDENCE.md).
2. Select the first incomplete roadmap milestone with no unresolved prerequisites. Prefer small reviewable commits and preserve the checkpoint.
3. Before changing source, list impacted web features and Android-specific behavior.
4. Implement and validate with `npm ci`, `npm run build`, `npm run test:run` where environment allows; run GitHub Actions for native builds when configured.
5. Update the roadmap checklist and the **Last verified / Next action** section in the same commit as any meaningful milestone. Never mark a task complete without evidence.
6. Explain changes, links to commits/CI runs and any user actions required. Work should be resumable by the next agent.
7. For user testing, attach or link the exact GitHub Actions artifact, identify Android package ID and build variant, and enumerate device tests.

## Architecture target

- Shared existing web UI/domain: tasks, lists, habits, collaboration, sync and Supabase remain canonical.
- Thin Android shell: Capacitor + native plugins for Google sign-in, notifications, ads, consent and Play purchases.
- All Android changes in Git with CI-generated test APK; signed AAB only from deliberate release pipeline.
- Premium is based on verified purchase entitlement, not a local-only flag. Provide purchase restoration; do not bypass Play Billing.
- AdMob: initial testing with test ad units; production ads only after privacy/consent checks.
- Login: correctly return to the app using verified deep links / OAuth callback. Preserve web OAuth.

## Current progress

Canonical progress is in [docs/android-recovery/ROADMAP.md](docs/android-recovery/ROADMAP.md). Update that file, **not just chat memory**. Treat the archived APK results as unverified until the evidence log is populated with checked filenames, IDs, configurations, and limitations.
