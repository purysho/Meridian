import { defineConfig, type Plugin } from "vite";

const productionCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");

function cspPlugin(): Plugin {
  return {
    name: "meridian-production-csp",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "</title>",
        `</title>\n    <meta http-equiv="Content-Security-Policy" content="${productionCsp}" />`
      );
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [cspPlugin()],
  build: {
    target: "es2020",
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: "index.html"
    }
  },
  server: {
    host: "0.0.0.0"
  }
});
