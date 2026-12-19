import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-pdf';
              if (id.includes('@supabase')) return 'vendor-supabase';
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
