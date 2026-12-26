# Feature parity matrix — canonical web 0.5.0 vs archived Android 0.4.85

**Policy:** the current web repository is the source of truth. An archived Android implementation is historical evidence, never a basis for rolling back product logic. `unknown` means **not tested or not compared**, not missing.

| Feature | Web v0.5.0 (current code) | APK v0.4.85 | Target Android v0.6.0 | Verification / guardrail |
| --- | --- | --- | --- | --- |
| Tasks, subtasks, completion history, repeats | Implemented in shared React/domain | Contains older compiled web bundle | Use current web code | Create/edit/complete + regressions |
| Lists, ordering, colors, hide complete | Implemented in current React | Older bundled implementation | Use current web code | Visual parity + persistence |
| Shared list collaboration and permissions | Supabase hooks and migrations in repo | Exact parity unknown | Use current web code | Owner/admin/edit/view, invites |
| Habits, streaks, goals and stats | Current code in `screens/HabitsScreen.tsx` etc. | Older bundled implementation | Use current web code | Date/timezone/weekly stats |
| Offline local-first storage | Dexie/IndexedDB and sync queue | Older embedded web bundle | Use current data layer | Offline create, reconnect and conflict |
| Supabase authentication | Current web OAuth handler | Native Google Sign-In plugin present | Platform-specific auth adapter | Web OAuth unchanged; Android native login |
| Reminder notifications | PWA Service Worker notifications | Capacitor Local Notifications plugin present | Own plugin, `native/android/reminders` and `utils/nativeReminders.ts` (0.19.5) | Emulator: closed app, restart, buttons. Phone: pending |
| AdMob banners | Not found in reviewed current web integration | Google Mobile Ads classes present in APK | Native Android only | Test unit first, UMP/consent, layout |
| Premium purchase | Not in current package dependencies / checked core screens | Play Billing classes + lifetime SKU in APK | Native Play Billing with backend entitlement | Test track, restore, refund |
| Premium controls ad visibility | No native banner in current web | Historic code reportedly available | Native ad state from verified entitlement | Web remains stable |
| Android back, keyboard, status bars | Browser semantics | App/StatusBar plugins present | Android shell | Navigate and visual tests |
| PWA offline/service worker | Existing | Bundled copy | Retain Web/PWA implementation | No SW duplication in Android |
| Images, assets, theming | Existing web components | Extractable APK resources | Use current web + native assets | UI parity with screenshots |
| Versioning and releases | `package.json` 0.5.0 | APK `versionName=0.4.85`, `versionCode=4085` | Separate Android versionCode > existing Play value | Verify Play Console before release |

## Mandatory regression checklist (fill in when testable)

- [ ] Web build/tests remain green.
- [ ] Existing web login and OAuth redirects still work.
- [ ] App can list, add, edit, repeat, complete and delete tasks/subtasks.
- [ ] Lists retain order, colors and collaboration permissions.
- [ ] Habits preserve goals, streaks, date semantics and stats.
- [ ] Offline data survives close, reconnect and Android upgrade.
- [ ] Web↔Android cross-device sync correctly reconciles edits.
- [ ] Image attachments and previews still work.
- [ ] New Android-only features do not appear as broken controls on web.
- [ ] No data migration or old JS bundle overwrote existing web behavior.

## Maintaining this matrix

Every feature recovered from APK must have: originating APK evidence; new tracked source-file path; tested Android behavior; confirmation that current web behavior is unchanged. New web features added after today also belong here. This matrix deliberately lists known classes of features, **not** a claim of exhaustive end-to-end audit.
