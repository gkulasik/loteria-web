import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Base path is conditional on the deploy target so the same source can serve
// both the root-served Docker/LAN build and the GitHub Pages subpath build.
const base = process.env.DEPLOY_TARGET === "pages" ? "/loteria-web/" : "/";

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["cards/**/*.png", "audio/**/*.mp3"],
      manifest: {
        name: "Lotería",
        short_name: "Lotería",
        description: "Single-device lotería caller",
        theme_color: "#1a1410",
        background_color: "#1a1410",
        display: "fullscreen",
        orientation: "any",
        scope: base,
        start_url: base,
        icons: [
          { src: "cards/classic/6.png", sizes: "262x414", type: "image/png" }
        ]
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,mp3,json}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: base
      }
    })
  ]
});
