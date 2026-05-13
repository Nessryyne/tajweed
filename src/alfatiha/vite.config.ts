import { defineConfig } from "vite";
import mkcert from "vite-plugin-mkcert";

export default defineConfig({
  plugins: [mkcert()],
  server: {
    host: "0.0.0.0",
    port: 8080,
    allowedHosts: "all",
  },
});