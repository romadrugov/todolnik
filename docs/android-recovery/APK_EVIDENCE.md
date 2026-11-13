# Archived Android APK 0.4.85 — evidence log

**Purpose:** recover missing Android integrations without downgrading current web implementation. The uploaded artifact is **`Todolnik (0.4.85).apks`**, a SAI split-APK archive. The binary is not committed to this repository.

## Verified archive structure (2026-11-13)

Inspected uploaded ZIP container and `base.apk` entries directly.

- SAI metadata `meta.sai_v2.json`: package `com.todolnik.app`, label `Todolnik`, `version_name=0.4.85`, `version_code=4085`, `min_sdk=32`, `target_sdk=36`, split APK = true.
- Archive contains `base.apk`, `split_config.en.apk`, `split_config.es.apk`, `split_config.xxhdpi.apk`, metadata and icon.
- `base.apk` contains `AndroidManifest.xml`, `classes.dex`, `classes2.dex`, `assets/capacitor.config.json`, `assets/capacitor.plugins.json`, `assets/native-bridge.js`, `assets/public/index.html`, bundled JS, service worker and image/icon assets.
- Embedded Capacitor configuration: `appId=com.todolnik.app`, `appName=Todolnik`, `webDir=dist`, `server.androidScheme=https`.
- Explicit embedded Capacitor plugin registry:
  - `@capacitor/app`
  - `@capacitor/browser`
  - `@capacitor/local-notifications`
  - `@capacitor/status-bar`
  - `@capgo/capacitor-social-login`
  - `@capgo/native-purchases`
- Capacitor LocalNotifications config contains `smallIcon=ic_notification` and `iconColor=#6750A4`.
- SocialLogin configuration enables Google; Facebook, Apple, Twitter are false.
- DEX bytecode contains Google Mobile Ads (`com.google.android.gms.ads`) and Google Play Billing (`com.android.billingclient`) class references. This proves SDK inclusion, **not** successful production payment/ads flows.
- Bundled JS contains literal `todolnik_premium_lifetime`; verify it against the actual configured Play product before shipping.
- Android artifact embeds production-style web bundle: minified/compiled JS rather than original TypeScript source.

## Preliminary earlier-conversation findings — must re-check before implementation

Earlier discussion reported native AdMob banner management in Android Activity, production/test ad unit identifiers, sign-in token passed into Supabase and a Premium local toggle. These details are not yet documented here with executable evidence. They are **hypotheses**, not validated architectural specifications.

## What we can and cannot reuse

**Recoverable:** package and version metadata; plugin registry; relevant native implementation patterns from bytecode; Android resources; client-side JS behavior; icons; candidate existing integration IDs; some settings.

**Not recoverable as source:** original clean TypeScript files, Gradle project source, unminified app source, signing private key, Play Console account configuration, Supabase server state, original per-device user data.

## Security and compliance

Do not paste arbitrary secrets, credentials, signed upload bundles, keystores, or full APK binary into Git. Public SDK config and ads unit IDs may be recorded only after validation; prefer masked values in logs. Do not adopt historic dependencies unchanged if they are insecure/outdated; use current compatible plugins.

## Next forensic steps

- [ ] Analyze AndroidManifest permissions, OAuth/deep link intent filters and exported components.
- [ ] Inspect class/DEX patterns for ads and native code behavior; record code-path reconstruction and confidence.
- [ ] Inspect minified JS for `todolnik_premium_lifetime`, consent, ad visibility and Google Sign-In bindings.
- [ ] Inspect package signature and compare with Play Console signing details; do not assume same signing lineage.
- [ ] Document feature-by-feature differences versus current `main` v0.5.0.
- [ ] Include reproducible commands/findings but omit user data and secrets.

See [ROADMAP.md](ROADMAP.md) for milestone status and [FEATURE_MATRIX.md](FEATURE_MATRIX.md) for web-to-Android compatibility.
