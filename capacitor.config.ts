import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.upvccraftpro.app',
  appName: 'uPVC Craft Pro',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'DEFAULT',
    },
  },
};

export default config;
