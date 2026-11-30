import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// base "./" so the build works from any sub-path (GitHub Pages, Vercel, a local file server)
export default defineConfig({
  base: "./",
  plugins: [react()],
  // example bundles are lazy-loaded PR snapshots, not app code
  build: { chunkSizeWarningLimit: 1500 },
});
