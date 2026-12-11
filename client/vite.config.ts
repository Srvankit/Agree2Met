import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";

const dockerScanHosts =
  process.env["VITE_ALLOW_DOCKER_HOST"] === "true"
    ? ["localhost", "127.0.0.1", "host.docker.internal"]
    : undefined;
const dockerHostOptions = dockerScanHosts ? { allowedHosts: dockerScanHosts } : {};

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    ...dockerHostOptions,
  },
  preview: {
    port: 5173,
    strictPort: true,
    ...dockerHostOptions,
  },
  plugins: [
    tanstackStart({
      server: { entry: "server" },
    }),
    viteReact(),
    tailwindcss(),
    tsconfigPaths(),
  ],
});
