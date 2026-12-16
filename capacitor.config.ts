import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kingzada.openworld',
  appName: 'KINGZADA: Open World',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#000000'
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
