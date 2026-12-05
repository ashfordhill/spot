import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The desk the dev server passes the API on to: SPOT_PORT, as the desk itself reads it. */
const desk = `http://127.0.0.1:${process.env.SPOT_PORT || 4510}`;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 4520,
    strictPort: true,
    proxy: {
      "/api": desk,
      "/extensions": desk,
      "/spot-client.js": desk,
      "/spot-tokens.css": desk,
    },
  },
});
