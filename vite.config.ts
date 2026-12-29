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
            dropConsole: false,
            dropDebugger: mode === "production",
            ...(mode === "production"
              ? {
                  treeshake: {
                    manualPureFunctions: [
                      "console.log",
                      "console.debug",
                      "console.info",
                    ],
                  },
                }
              : {}),
          },
        },
      },
    },
  },
}));
