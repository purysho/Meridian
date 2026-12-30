import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: false,
  define: {
    // The standalone build never ships or registers a service worker.
    "import.meta.env.PROD": "false"
  },
  build: {
    outDir: "dist-standalone",
    emptyOutDir: true,
    target: "es2020",
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    rollupOptions: {
      input: "src/standalone.ts",
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "student.js",
        assetFileNames: (assetInfo) =>
          assetInfo.name?.endsWith(".css") ? "student.css" : "asset-[name][extname]"
      }
    }
  }
});
