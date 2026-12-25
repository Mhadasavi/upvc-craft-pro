import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { defineConfig } from 'vite';

const pkgJson = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'));
const appVersion = String(pkgJson.version || '0.0.0');
const appRelease = process.env.VITE_APP_RELEASE || `upvc-craft-pro@${appVersion}`;

export default defineConfig(() => {
  const hasSentryUploadCreds = Boolean(
    process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
  );
  const enableHiddenSourcemaps = hasSentryUploadCreds || process.env.GENERATE_SOURCEMAPS === 'true';

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(hasSentryUploadCreds
        ? [
            sentryVitePlugin({
              org: process.env.SENTRY_ORG,
              project: process.env.SENTRY_PROJECT,
              authToken: process.env.SENTRY_AUTH_TOKEN,
              release: {
                name: appRelease,
              },
              sourcemaps: {
                filesToDeleteAfterUpload: ['./dist/**/*.map'],
              },
              telemetry: false,
            }),
          ]
        : []),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_RELEASE__: JSON.stringify(appRelease),
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      sourcemap: enableHiddenSourcemaps ? 'hidden' : false,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-pdf';
              if (id.includes('@supabase')) return 'vendor-supabase';
              if (id.includes('@sentry')) return 'vendor-monitoring';
              if (id.includes('lucide-react') || id.includes('motion')) return 'vendor-ui';
              return 'vendor-core';
            }
            if (id.includes('src/components/views/ReportsView')) return 'feature-reports';
            if (id.includes('src/components/views/WorkshopView')) return 'feature-workshop';
            if (id.includes('src/components/views/SettingsView')) return 'feature-settings';
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
