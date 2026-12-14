import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { isProductionBuildContext, resolveDockerHostOptions } from "./src/lib/vite-security";

export default defineConfig(({ command, mode }) => {
  const ctx = {
    command,
    mode,
    nodeEnv: process.env["NODE_ENV"],
    allowDockerHostEnv: process.env["VITE_ALLOW_DOCKER_HOST"],
  };
  const isProd = isProductionBuildContext(ctx);
  const dockerHostOptions = resolveDockerHostOptions(ctx);

  return {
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
    ...(isProd
      ? {
          define: {
            "import.meta.env.VITE_ALLOW_DOCKER_HOST": JSON.stringify("false"),
          },
          ssr: {
            noExternal: ["lucide-react", "clsx", "tailwind-merge"],
          },
        }
      : {}),
    plugins: [
      tanstackStart({
        server: { entry: "server" },
      }),
      viteReact(),
      tailwindcss(),
      tsconfigPaths(),
    ],
  };
});
