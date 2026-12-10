# Plan: Winamp-style player for Spotify (standalone web app)

## Context
You want Spotify with a classic Winamp look. Instead of restyling Spotify's own app, we'll build a small **standalone web app** that looks like a 1990s Winamp main window and playlist. It plays music through Spotify's **Web Playback SDK** and controls it with the **Web API**. All artwork will be original Winamp-inspired CSS/SVG pixel art: beveled grey chrome, a green-on-black LCD, and chunky buttons. We won't use any copyrighted skin assets. The project folder `/Users/stanimira.vlaeva/winamp-skin` is empty, so this is a greenfield build.

**Hard requirements and limits (from Spotify's platform):**
- **Spotify Premium is required** for in-browser playback with the Web Playback SDK.
- You need a Spotify Developer app (dashboard.spotify.com). New apps start in Development Mode, which only allows a small allow-list of users. That's fine for personal use.
- Use the redirect URI `http://127.0.0.1:5173/callback`. Spotify no longer accepts `localhost`.
- The SDK's audio is DRM-protected and audio-features/analysis are deprecated for new apps. That means **a real spectrum analyzer isn't possible**. The visualizer will be a procedural animation that only runs while music is playing.

## Stack
- **Vite + TypeScript, vanilla DOM + CSS.** No framework, because the UI is a fixed-size pixel layout and a few state updates.
- Auth: **Authorization Code + PKCE** in the browser, so there's no client secret and no backend.
- Optional later step: wrap it in **Tauri** to get a real frameless macOS window.

## Project layout
```
winamp-skin/
  index.html
  .env.example            VITE_SPOTIFY_CLIENT_ID=, VITE_REDIRECT_URI=http://127.0.0.1:5173/callback
  vite.config.ts          server.host = '127.0.0.1', port 5173
  src/
    main.ts               boot: auth check → load SDK → mount UI
    auth.ts               PKCE: verifier/challenge, login redirect, token exchange, refresh, storage
    spotify/api.ts        fetch wrapper (Bearer token, 401→refresh, 429 retry-after)
    spotify/player.ts     Web Playback SDK load, device id, transfer playback, state events
    state.ts              tiny store: track, position, duration, paused, volume, shuffle, repeat, queue
    ui/mainWindow.ts      title bar, LCD (time, scrolling title, kbps/khz), seek, volume, buttons
    ui/playlist.ts        playlist window: user playlists picker + track list, double-click to play
    ui/visualizer.ts      canvas bars/oscilloscope (procedural; animates only while playing)
    ui/lcdFont.ts         7-segment / pixel digit renderer (SVG or canvas)
    styles/skin.css       CSS variables for the palette, bevels (box-shadow), pixel font, image-rendering: pixelated
    assets/               original SVG icons for buttons (prev/play/pause/stop/next/eject)
```

## Implementation steps
0. **Store this plan in the repo and push it.**
   - Run `git init` with branch `main` in `/Users/stanimira.vlaeva/winamp-skin`.
   - Copy this plan to `PLAN.md` and add a `.gitignore` covering `node_modules`, `dist`, `.env.local`.
   - Commit both files.
   - Run `git remote add origin <URL you provide>` and `git push -u origin main`.
   - If the remote already has commits, pull/rebase first. Never force-push.
1. **Scaffold.** Run `npm create vite@latest . -- --template vanilla-ts`, add `.env.example`, and pin the dev server to `127.0.0.1:5173`.
2. **Auth (`auth.ts`).**
   - Generate the PKCE verifier and challenge, then redirect to `accounts.spotify.com/authorize`.
   - Request these scopes: `streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private`.
   - On `/callback`, exchange the code at `/api/token`, store the tokens in `localStorage`, and refresh them automatically before they expire.
3. **Player (`spotify/player.ts`).**
   - Inject `https://sdk.scdn.co/spotify-player.js` and create the `Spotify.Player` with the name "Winamp".
   - On `ready`, transfer playback to its `device_id` with `PUT /me/player`.
   - Subscribe to `player_state_changed` and push each update into `state.ts`.
   - While playing, tick the position locally every 250ms so the time display moves smoothly.
4. **Main window UI.** Build a 275×116 logical px window rendered at 2× scale (CSS `transform`/zoom toggle).
   - Title bar.
   - LCD: elapsed time in pixel digits, scrolling "Artist - Title" marquee, mono/stereo indicators.
   - Seek bar (drag → `player.seek`) and volume slider (`player.setVolume`).
   - Balance slider: decorative only.
   - Transport buttons: prev, play, pause, stop (= pause + seek 0), next, eject (opens the playlist).
   - Shuffle and repeat toggles via the Web API.
5. **Playlist window.**
   - List playlists with `GET /me/playlists`.
   - On select, show the tracks from `GET /playlists/{id}/items` in a green-on-black list with numbers and durations.
   - Double-clicking a track sends `PUT /me/player/play` with `context_uri` + `offset`.
   - Highlight the current track.
6. **Visualizer.** Canvas with ~19 bars driven by smoothed noise. It freezes when paused, and clicking it toggles between bars and an oscilloscope.
7. **Skin polish.**
   - Palette in CSS variables: window grey, dark bevels, LCD `#000` with `#00e000` text.
   - Bitmap-style font (open-licensed, e.g. a pixel font from Google Fonts, or the custom digit renderer).
   - Hover and pressed states for the buttons.
   - Keyboard shortcuts in Winamp style: Z X C V B = prev / play / pause / stop / next.
8. **Error states.** Show the message in the LCD for:
   - a non-Premium account (`account_error`)
   - an expired token
   - no active device
   - rate limiting
9. **(Optional) Tauri wrapper.** Frameless, non-resizable window with a draggable title bar region. Do this only after the web version works.

## Setup you'll do once
1. Create an app at developer.spotify.com/dashboard and enable **Web API + Web Playback SDK**.
2. Add the redirect URI `http://127.0.0.1:5173/callback`.
3. Copy the Client ID into `.env.local`.

## Verification
- `npm run dev`, open `http://127.0.0.1:5173`, log in. The LCD should show "Ready", and "Winamp" should appear as a device in Spotify Connect.
- Pick a playlist and double-click a track. Check that audio plays, the marquee scrolls the right title, time advances, and the seek and volume controls work.
- Check that prev/next/shuffle/repeat and the keyboard shortcuts work. Changing tracks from your phone should update the UI.
- Leave it running for more than 1 hour to confirm the token refresh works.
- Run `npm run build` with no TypeScript errors.
