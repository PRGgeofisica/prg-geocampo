import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.prg.geocampo',
  appName: 'P&RG GeoCampo',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#F6F4EF',
  },
  plugins: {
    Geolocation: {
      enableHighAccuracy: true,
    },
  },
};

export default config;
