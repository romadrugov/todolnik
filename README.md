# Todolnik

Todolnik is a local-first PWA for tasks, lists, and habits. It is built with React 19 + TypeScript + Vite, uses IndexedDB (Dexie) for offline storage, and syncs with Supabase (including realtime updates). The app works offline, then syncs changes when the network is available.

## Features
- Tasks with subtasks, repeats, reminders, urgency, images, and carry-over
- Lists with ordering, collapse/expand, and hide completed
- Habits with yes/no or goal tracking, streaks, and stats
- Offline-first storage with background sync queue
- PWA + service worker for offline use and notifications

## Tech Stack
- React 19, TypeScript, Vite
- Supabase (auth, data, realtime)
- Dexie (IndexedDB)
- Vitest

## Project Structure
```
components/       reusable UI components
context/          AppContext + hooks + services
screens/          app screens
utils/            shared utilities
public/           service worker, manifest, icons
supabase/         database migrations
```

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env.local`:
   ```
   VITE_SUPABASE_URL=<your-supabase-project-url>
   VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
   GEMINI_API_KEY=<your-gemini-api-key>
   ```
3. Run the app:
   ```bash
   npm run dev
   ```

## Scripts
- `npm run dev` - start dev server
- `npm run build` - build production bundle
- `npm run preview` - preview production build
- `npm run test` - run tests

## Documentation
See [`docs/README.md`](docs/README.md) and `instructions/` for architecture, sync, UX, PWA, auth, and deployment notes.

## Notes
- `dist/` contains a built bundle and can be regenerated with `npm run build`.
- For local-first and sync behavior details, see `instructions/sync-offline.md` and `context/ARCHITECTURE.md`.
