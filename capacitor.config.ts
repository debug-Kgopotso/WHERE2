import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.where2.app',
  appName: 'WHERE2',
  webDir: 'frontend/public',
  server: {
    url: 'https://where-2-liard.vercel.app',
    androidScheme: 'https',
  },
};

export default config;
