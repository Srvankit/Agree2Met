import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Isolated Public Demonstration build configuration (Netlify Free static SPA target).
 *
 * Strictly separate from client/vite.config.ts (real-mode production SSR build).
 * Output goes to client/dist-demo/client so real client/dist is never overwritten.
 * Real-mode production guards in vite-security.ts and ops/verify-client-prod-bundle.mjs
 * remain fully intact and reject any public-demo literal or flag.
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  define: {
    "import.meta.env.VITE_ALLOW_DOCKER_HOST": JSON.stringify("false"),
    "import.meta.env.VITE_APP_MODE": JSON.stringify("demo"),
    "import.meta.env.VITE_PUBLIC_DEMO_BUILD": JSON.stringify("true"),
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify(""),
    "import.meta.env.VITE_API_URL": JSON.stringify(""),
    "import.meta.env.VITE_REAL_SERVICES": JSON.stringify(""),
  },
  build: {
    outDir: "dist-demo",
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "lucide-icons",
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  plugins: [
    tanstackStart({
      spa: {
        enabled: true,
        prerender: {
          outputPath: "/index.html",
        },
      },
    }),
    viteReact(),
    tailwindcss(),
  ],
});
