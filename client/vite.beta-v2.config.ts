import { defineConfig } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Full-app Public Beta v2.0 real-mode static SPA build configuration.
 *
 * Builds the COMPLETE original Agree2Met React/TanStack frontend (Dashboard, Analytics,
 * Agreements, Wizard, Detail, Documents, Templates, Deadlines, Notifications, Archive,
 * Team, AI Assistant, Signing, Settings, Account, Google OAuth) into
 * client/dist-beta-v2/client for same-origin serving by server/src/beta-app.ts.
 *
 * ZERO mock data, ZERO demo mode, ZERO Node SSR process required on Render Free.
 * Uses relative VITE_API_URL="/api/v1" so HttpOnly cookies + CSRF remain strictly same-origin.
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  define: {
    'import.meta.env.VITE_ALLOW_DOCKER_HOST': JSON.stringify('false'),
    'import.meta.env.VITE_APP_MODE': JSON.stringify('real'),
    'import.meta.env.VITE_PUBLIC_DEMO_BUILD': JSON.stringify('false'),
    'import.meta.env.VITE_API_URL': JSON.stringify('/api/v1'),
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1'),
    'import.meta.env.VITE_REAL_SERVICES': JSON.stringify(''),
    'import.meta.env.VITE_BETA_V2': JSON.stringify('true'),
  },
  build: {
    outDir: 'dist-beta-v2',
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'lucide-icons',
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
          outputPath: '/index.html',
        },
      },
    }),
    viteReact(),
    tailwindcss(),
  ],
});
