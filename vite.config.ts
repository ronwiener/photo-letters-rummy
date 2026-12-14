import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        minify: {
          compress: {
            dropConsole: mode === "production",
            dropDebugger: mode === "production",
          },
        },
      },
    },
  },
}));
