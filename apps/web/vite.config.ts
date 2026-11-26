import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the browser only talks to the Vite origin; API calls are proxied to the local API server,
// so no CORS is involved and the preview works behind any reverse proxy.
const apiTarget = process.env.VITE_DEV_API_TARGET ?? "http://localhost:8787";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/dev": { target: apiTarget, changeOrigin: true },
      "/health": { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    allowedHosts: true,
  },
  build: {
    sourcemap: false,
  },
});
