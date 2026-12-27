import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {
  isProductionBuildContext,
  resolveDockerHostOptions,
  resolveProductionAppModeGuard,
} from "./src/lib/vite-security";

export default defineConfig(({ command, mode }) => {
  const ctx = {
    command,
    mode,
    nodeEnv: process.env["NODE_ENV"],
    allowDockerHostEnv: process.env["VITE_ALLOW_DOCKER_HOST"],
    appModeEnv: process.env["VITE_APP_MODE"],
    publicDemoBuildEnv: process.env["VITE_PUBLIC_DEMO_BUILD"],
  };
  const isProd = isProductionBuildContext(ctx);
  const resolvedAppMode = resolveProductionAppModeGuard(ctx);
  const dockerHostOptions = resolveDockerHostOptions(ctx);

  return {
    resolve: {
      tsconfigPaths: true,
    },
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
            "import.meta.env.VITE_APP_MODE": JSON.stringify(resolvedAppMode),
            "import.meta.env.VITE_PUBLIC_DEMO_BUILD": JSON.stringify("false"),
          },
          build: {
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
    ],
  };
});
