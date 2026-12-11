# Winamp-style player for Spotify

A standalone web app (Vite + TypeScript, vanilla DOM) that looks like a classic Winamp main window + playlist and plays music through the Spotify Web Playback SDK. Login uses Authorization Code + PKCE in the browser — no backend, no client secret. See `PLAN.md` for the design.

## Running it locally with your own Spotify Client ID

Each person runs the app with their **own** Spotify developer app (Client ID). Requirements: Node.js 20+, and a **Spotify Premium** account (needed both for in-browser playback and to own a developer app).

### 1. Create a Spotify developer app
1. Go to https://developer.spotify.com/dashboard and log in with your Spotify account (accept the Developer Terms / verify your email if asked).
2. Click **Create app** and fill in:
   - **App name / description**: anything (e.g. `Winamp Skin`).
   - **Redirect URI**: `http://127.0.0.1:5173/callback` — exactly this, then click **Add**. Spotify rejects `localhost`; use `127.0.0.1`. No trailing slash.
   - **APIs used**: tick **Web API** and **Web Playback SDK**.
3. Save, open the app's **Settings**, and copy the **Client ID** (32 characters). The Client secret is not needed — never put it in this project.

### 2. Configure the project
```sh
git clone https://github.com/sis0k0/winamp-skin-spotify.git
cd winamp-skin-spotify
npm install
cp .env.example .env.local
```
Edit `.env.local`:
```
VITE_SPOTIFY_CLIENT_ID=<your client id>
VITE_REDIRECT_URI=http://127.0.0.1:5173/callback
```
`.env.local` is git-ignored; don't commit it.

### 3. Run
```sh
npm run dev
```
Open **http://127.0.0.1:5173** (not `localhost`), press **Play** (or click the LCD) to log in, and accept. The LCD shows **READY** and "Winamp" appears as a Spotify Connect device. Pick a playlist in the playlist window and double-click a track.

### Letting other people use your Client ID
Apps are in **Development Mode**: only allowlisted accounts can log in, max **5 users per app** (as of 2026; may include the owner). Add people in the dashboard → your app → **Settings → User Management** using the email **on their Spotify account**. Everyone needs Premium. Beyond 5 users requires Spotify's Extended Quota Mode (generally not granted to personal projects) — simpler for each person to create their own Client ID as above.

### Troubleshooting
| Symptom | Fix |
|---|---|
| LCD: "SET VITE_SPOTIFY_CLIENT_ID…" | `.env.local` missing/empty; fix it (Vite restarts automatically, else restart `npm run dev`). |
| Spotify page: "INVALID_CLIENT: Invalid redirect URI" | Redirect URI in the dashboard must exactly match `http://127.0.0.1:5173/callback`, and you must open the app via `127.0.0.1`. |
| "User not registered in the Developer Dashboard" / 403 | Add the account's Spotify email under User Management, then log out (title bar **x**) and log in again. |
| LCD: "SPOTIFY PREMIUM IS REQUIRED" | The logged-in account isn't Premium. |
| LCD: "RATE LIMITED" | Spotify quota hit (shared across all your apps); wait and retry. |
| Port 5173 busy | The server uses a strict port (`vite.config.ts`) because the redirect URI depends on it; free the port. |

## Development notes
- `npm run dev` — dev server on `127.0.0.1:5173`. `npm run build` — type-check (`tsc`) + production build into `dist/`.
- Layout: `src/auth.ts` (PKCE + token refresh), `src/spotify/api.ts` (Web API wrapper: 401 refresh, 429 backoff), `src/spotify/player.ts` (SDK + transport controls + error→LCD mapping), `src/state.ts` (store), `src/ui/*` (main window, playlist, visualizer, LCD digits), `src/styles/skin.css`.
- All artwork is original CSS/SVG; do not add copyrighted Winamp skin assets.
- Equalizer (`src/ui/equalizer.ts`): the PREAMP is real — it scales SDK volume (`outputVolume` in `src/spotify/player.ts`; can't exceed 100%). The 10 bands are visual only (response curve + visualizer) because the SDK's DRM-protected audio lives in a cross-origin iframe and can't be routed through Web Audio.
- Search (playlist window): typing filters the loaded playlist client-side; Enter/SPOTIFY runs a catalog track search (`searchTracks` in `src/spotify/api.ts`, 10 results per page — the Dev Mode cap — with a MORE row). Results play via `uris` so next/prev walk them. `J` focuses the search box, Esc clears it.
- Deploying elsewhere requires an `https` redirect URI registered in the dashboard, `VITE_*` env vars set at build time, and the host serving `index.html` for `/callback` (SPA fallback). The app assumes it is served from the domain root.
