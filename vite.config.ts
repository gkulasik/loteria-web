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
      includeAssets: ["cards/**/*.webp", "cards/**/*.png", "audio/**/*.mp3"],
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
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,webp,mp3,json}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: base
      }
    })
  ]
});
