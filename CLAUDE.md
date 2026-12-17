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
- Equalizer (`src/ui/equalizer.ts`): the SDK's DRM-protected audio lives in a cross-origin iframe, so the player page can't filter it. **ENGINE** opens `eq-engine.html` (`src/engine/`), a second window that captures the player *tab* via `getDisplayMedia` with `suppressLocalAudioPlayback` (original muted), runs it through real Web Audio filters (preamp, 10 bands, limiter) and plays the result; it streams the real spectrum/waveform back over `BroadcastChannel` (`src/eqBus.ts`, player side `src/eqEngineLink.ts`). A tab can't capture its own audio without feeding back, hence the separate window. Chrome/Edge desktop only; one share prompt per session; the engine window must stay open. **All EQ controls (sliders, ON, presets) are locked until the engine is live** (`.eq-locked` plus a click-to-connect overlay); the EQ never changes SDK volume (`outputVolume` is just the volume slider). Audio is processed live and never recorded — personal use; check Spotify's developer terms before distributing.
- Visualization window (`src/vis/`): big resizable/full-screen visualizer, opened with the **V** clutter button, Ctrl+Shift+K or a double-click on the LCD visualizer. Styles in `src/vis/modes/` (MilkDrop via [butterchurn](https://github.com/jberg/butterchurn) + `butterchurn-presets`, MIT, lazy-loaded; the 3 extra preset packs load in the background for ~395 presets; Waves, Spectrum, Tunnel, Plasma, Scope, Lissajous, Radial, Fire, Ridges, Spectrogram, plus the WebGL2 shader styles Hyperspace and Fractal (`src/vis/gl.ts` helpers) are original). "MilkDrop 2 (insane)" is the same butterchurn mode with `MILKDROP2` options: only presets with MD2 warp/comp shaders (~305), 12 s cycling, and hard cuts on big beats. Adding a style = a class implementing `VisMode` (`src/vis/palette.ts`) plus entries in `MODE_NAMES`/`LOADERS` (`src/vis/visWindow.ts`) and the `VisModeId` union (`src/skins.ts`). Each skin's `visualizer` field in `src/skins.ts` is the AUTO default. Audio comes from `src/vis/audioFrame.ts`: real waveform/spectrum from the EQ engine when live, otherwise synthesised (badge says SIMULATED). The window lives outside `#stage` so full screen isn't affected by the stage's CSS zoom; `--scale` is on `:root`.
- Under the player, `src/ui/underBar.ts` adds always-visible SKIN MARKETPLACE (**M**), VISUALIZER (Ctrl/Cmd+Shift+K) and INVITE FRIENDS buttons. It's outside the skinned windows so classic skins can't hide it.
- Invites (`src/ui/invite.ts`): Spotify Dev Mode = 5 users per app (owner + 4) and only the owner can allowlist them by email in the dashboard (no API). The INVITE FRIENDS window links to the app's dashboard settings and gives an invite link `<origin><base>?join=<clientId>`; `acceptInvite()` in `src/main.ts` confirms, then `joinInvitedApp()` (`src/auth.ts`) sets that Client ID and the `wa.clientIdInvited` flag (`clientIdSource()` → `'invited'`). The friend list in the window is only a local reminder (`wa.invites.<clientId>`).
- Mobile: `fitScale()` in `src/main.ts` shrinks the pixel scale to fit narrow screens (the chosen 1×/2× is the maximum; `--scale` is set on `:root`), `.vis-screen` is capped to the viewport, and the marketplace goes full-screen under 600px. Phones get `html.mobile` and a note under the bar: the Spotify Web Playback SDK is desktop-only, so phones can browse but not play. The viewport meta uses `maximum-scale=1` so iOS doesn't zoom into the tiny text fields.
- Skin marketplace (`src/market/`, `src/wsz/`): classic Winamp 2.x `.wsz` skins. `src/wsz/load.ts` unzips (fflate), finds files case-insensitively (shallowest path, last duplicate wins, like Webamp), decodes BMPs with `createImageBitmap`, cuts every sprite from `src/wsz/sprites.ts` (vendored from Webamp, MIT) into data: URLs, and parses viscolor/pledit/region. `src/wsz/apply.ts` generates one `<style>` mapping sprites onto our elements under `html.wsz` (only for sprites the skin has; missing parts keep the CSS look); `region.txt` → `clip-path: path()`. `src/wsz/render.ts` draws TEXT.BMP/NUMBERS fonts (marquee, kbps/khz, clock) and the EQ graph. `src/wsz/palette.ts` derives a regular `Skin` palette, registered via `registerSkin` so CSS-variable and canvas parts match. Installed skins live in IndexedDB (`wa-skins`); `store.skin` is a built-in id or `wsz:<md5>`. Museum API: `https://api.webamp.org/graphql` (`skins(sort: MUSEUM)`, `search_classic_skins(nsfw:false)`); files and screenshots come from `r2.webampskins.org` (CORS `*`). Our element positions must stay on Winamp's 275×116 grid for sprites to line up.
- Original skins: the marketplace's Featured tab always starts with the 5 built-ins (previews in `public/skins/<id>.png`), then the bundled classic skins in `BUNDLED` (`src/market/marketplace.ts`). LeafAmp (`public/skins/LeafAmp.wsz` + `leafamp.png`) is generated by `tools/skins/make_leafamp.py` (Pillow; draws every Winamp 2 bitmap at the sprite-map coordinates). After changing the generator, re-run it, copy the .wsz to `public/skins/`, and refresh the 275×348 preview.
- Liked Songs: a pseudo-playlist (`LIKED_ID = 'liked'` in `src/state.ts`) prepended to `store.playlists` by `reloadPlaylists()` with `uri = spotify:user:<id>:collection`; tracks from `GET /me/tracks`. Needs the `user-library-read` scope; tokens record their granted `scope` (`hasScope()` in `src/auth.ts`), and older sessions get a "log in again" LCD message. Playback tries the collection as a context and falls back to a `uris` window of 100 tracks if Spotify rejects it.
- Search picks jump to a playlist: double-clicking a catalog result calls `controls.playSearchResult`, which starts the song from the results immediately, then uses `findPlaylistFor()` (`src/spotify/playlistIndex.ts`: selected playlist → Liked Songs → other playlists in picker order, exact URI first, then the same song from another release via `songKey()`: title without bracketed/" - " version suffixes + first artist) in the background, and waits for the SDK to report the pick as playing (a cached lookup finishes first); if found and the song is still playing, it switches the picker to that playlist and restarts the song inside it at the same `position_ms` (a brief blip). Playlist tracks are cached by `snapshot_id` in memory and IndexedDB (`wa-playlists`); `warmIndex()` refreshes new/changed playlists after a search runs (one `background` request every 1.5 s, stopping at the first 429), and lookups fetch uncached ones 2 at a time. `api()` shares one rate-limit block across all calls: after a 429 nothing is sent until `Retry-After` passes (user actions wait if it's ≤30 s; background requests fail immediately). The block is persisted (`wa.rateLimitedUntil`) so reloads during a long block send nothing. Foreground pagination spaces pages after the first 4 by 300 ms; search-pick lookups also use paced background requests. Liked Songs is cached like playlists, keyed by count + newest `added_at` (`getLikedSummary`). `getMe()` is memoized. The playlist picker's change is debounced 400 ms. Dev Mode quotas are small, so never add eager bulk fetching at login. The playlist window scrolls to and selects the playing row.
- Search (playlist window): typing filters the loaded playlist client-side; Enter/SPOTIFY runs a catalog track search (`searchTracks` in `src/spotify/api.ts`, 10 results per page — the Dev Mode cap — with a MORE row). Results play via `uris` so next/prev walk them. `J` focuses the search box, Esc clears it.
- Deployment: GitHub Pages via `.github/workflows/deploy.yml` (builds every push/PR; deploys `main` with `actions/deploy-pages`). Site: https://sis0k0.github.io/winamp-skin-spotify/. The build sets `BASE_PATH=/<repo>/` (→ Vite `base`, read in code as `import.meta.env.BASE_URL` — never hard-code `/` paths), and copies `index.html` to `404.html` so `/callback` works without rewrites. The deployed build deliberately has **no default Client ID** (`VITE_SPOTIFY_CLIENT_ID: ''` in the workflow): every visitor uses their own Spotify app, whose Redirect URIs must include `https://sis0k0.github.io/winamp-skin-spotify/callback`.
- Logins for more people ("bring your own Client ID"): Spotify Dev Mode allows only 5 users per app, so visitors can enter their own Client ID in the SPOTIFY SETUP window (`src/ui/setup.ts`, opened with the **O** clutter button). `getClientId()` in `src/auth.ts` prefers `localStorage['wa.clientId']` over the build-time `VITE_SPOTIFY_CLIENT_ID` (only set locally via `.env.local`, never in the deployed build); tokens store the `client_id` that issued them, and switching apps clears the session. A 403 "user not registered" from `GET /me` after login opens setup.
