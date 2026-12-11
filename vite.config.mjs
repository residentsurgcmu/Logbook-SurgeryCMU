// The draft PR serves its synthetic rehearsal as a separate entry from the authenticated app.
import { defineConfig } from "vite";

export default defineConfig({
  build: { rolldownOptions: { input: ["index.html", "friday-rehearsal/index.html"] } },
});
