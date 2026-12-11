# Winamp-style player for Spotify

A nostalgic, Winamp-inspired player for Spotify that runs in your browser: a pixel-LCD main window, playlist
editor with search, a 10-band equalizer, 14 visualizations (including MilkDrop presets) and a free **skin
marketplace** with 100,000+ classic Winamp skins from the 2000s.

![Screenshot](docs/screenshot.png)

**Live:** https://sis0k0.github.io/winamp-skin-spotify/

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
  equalizer's controls unlock once it's connected; they then really change the sound, and the visualizations
  follow the real music.
- **Visualizations:** click **VISUALIZER** under the player, the **V** button, or press Ctrl+Shift+K (Cmd+Shift+K on a Mac). Pick a style, or leave it on AUTO
  to follow the skin.
- **Skins:** click **SKIN MARKETPLACE** under the player (or **SKINS…** / **A**), or press **M** (or Alt+S), to open the marketplace. It browses the Winamp Skin Museum's
  100,000+ classic skins: **TRY** previews one, **GET** keeps it. You can also drop any classic `.wsz` file onto
  the page. Classic Winamp 2.x skins are supported; Winamp 3/5 "modern" skins aren't.
- **Shortcuts:** Z X C V B = previous / play / pause / stop / next. J = search. M = skins. Ctrl+D = double size.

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

## Deploy (GitHub Pages)
`.github/workflows/deploy.yml` builds every push and pull request, and deploys `main` to GitHub Pages
(Settings → Pages → Source: GitHub Actions). The site is served from `/<repo>/`, set through `BASE_PATH`. `404.html`
is a copy of the app, so Spotify's `/callback` redirect works without server rewrites. The deployed site has no
built-in Spotify app: every visitor sets up their own, which adds `https://<user>.github.io/<repo>/callback` as its
Redirect URI.

## Credits
- MilkDrop rendering by [butterchurn](https://github.com/jberg/butterchurn) and
  [butterchurn-presets](https://github.com/jberg/butterchurn-presets) (MIT). The presets were made by the
  MilkDrop community.
- Classic skins are browsed from the [Winamp Skin Museum](https://skins.webamp.org/) by the Webamp project and
  downloaded on demand; they aren't hosted here, and each skin is © its author. The sprite map for classic skins
  comes from [Webamp](https://github.com/captbaritone/webamp) (MIT).
- The built-in skins, all other artwork and the visualizations are original.

Not affiliated with, endorsed by, or sponsored by Spotify or Winamp. Spotify is a trademark of Spotify AB.
