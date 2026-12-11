import { defineConfig } from 'vite';

// GitHub Pages serves the site from /<repo>/; the deploy workflow sets BASE_PATH.
const base = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BASE_PATH || '/';

export default defineConfig({
  base,
  // Pre-bundle the CommonJS MilkDrop packages (incl. lazily imported preset packs) so dev
  // doesn't reload the page the first time they're requested.
  optimizeDeps: {
    include: [
      'butterchurn',
      'butterchurn-presets',
      'butterchurn-presets/lib/butterchurnPresetsExtra.min.js',
      'butterchurn-presets/lib/butterchurnPresetsExtra2.min.js',
      'butterchurn-presets/lib/butterchurnPresetsMD1.min.js',
      'butterchurn/lib/isSupported.min.js',
    ],
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    // Two pages: the player and the EQ engine window.
    rollupOptions: { input: { main: 'index.html', engine: 'eq-engine.html' } },
    // MilkDrop (butterchurn + presets) is a big, lazily loaded chunk by design.
    chunkSizeWarningLimit: 1000,
  },
});
