# Winamp-style player for Spotify

A nostalgic, Winamp-inspired player for Spotify that runs in your browser: a pixel-LCD main window, playlist
editor with search, a 10-band equalizer, 14 visualizations (including MilkDrop presets) and switchable skins.

![Screenshot](docs/screenshot.png)

**Live:** `https://<project>.web.app` <!-- replace with the deployed URL -->

## Use it

**You need:**
- **Spotify Premium**. Spotify only allows in-browser playback for Premium accounts.
- **A desktop browser**. The real equalizer engine works in **Chrome or Edge** only. Spotify's browser player doesn't run on phones.

**One-time setup (about 2 minutes).** Spotify limits each developer app to 5 users, so everyone plays through
their own free Spotify app. The player walks you through it; click **O** in the main window to reopen setup.

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Under **Redirect URIs**, add the address shown in the setup window: `https://<this site>/callback`.
3. Tick **Web API** and **Web Playback SDK**, then save.
4. In the app's **Settings**, copy the **Client ID** and paste it into the setup window. Then log in.

To let friends use *your* app, add their Spotify account email under the app's **Settings → User Management**.
That's up to 5 people, including you.

**Tips:**
- **EQ engine:** click **ENGINE** in the equalizer and follow the prompt (share the player tab with audio). The
  bands then really change the sound, and the visualizations follow the real music.
- **Visualizations:** press **V** or Ctrl+Shift+K for the visualization window. Pick a style, or leave it on AUTO
  to follow the skin.
- **Shortcuts:** Z X C V B = previous / play / pause / stop / next. J = search. Ctrl+D = double size.

## Privacy
There is no server. Everything runs in your browser. Spotify login uses PKCE, so there is no client secret. Your
tokens and settings stay in your browser's local storage. When it's on, the EQ engine processes audio live and
never records or stores it.

## Run locally
```sh
npm install
cp .env.example .env.local   # put your Client ID in VITE_SPOTIFY_CLIENT_ID
npm run dev                  # http://127.0.0.1:5173 (add http://127.0.0.1:5173/callback to your app)
```

## Deploy (Firebase Hosting)
`.github/workflows/deploy.yml` builds every push and deploys `main` to Firebase Hosting. One-time setup:
1. Create a Firebase project and enable Hosting. Put its ID in `.firebaserc`.
2. Run `npx firebase-tools init hosting:github`, or add a service-account key as the repo secret
   `FIREBASE_SERVICE_ACCOUNT`.
3. Add repo **variables** `FIREBASE_PROJECT_ID` and, optionally, `SPOTIFY_CLIENT_ID`. The Client ID is the site's
   default app (public by design, invite-only); visitors can use their own instead.
4. In that Spotify app, add the redirect URIs `https://<project>.web.app/callback` and
   `https://<project>.firebaseapp.com/callback`.

## Credits
- MilkDrop rendering by [butterchurn](https://github.com/jberg/butterchurn) and
  [butterchurn-presets](https://github.com/jberg/butterchurn-presets) (MIT). The presets were made by the
  MilkDrop community.
- All other artwork, skins and visualizations are original.

Not affiliated with, endorsed by, or sponsored by Spotify or Winamp. Spotify is a trademark of Spotify AB.
