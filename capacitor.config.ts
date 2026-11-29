import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.businessplan.workspace',
  appName: 'Business Plan',
  webDir: 'www',
  server: {
    url: 'https://business-plan.higgsfield.app',
    cleartext: false,
    allowNavigation: ['business-plan.higgsfield.app'],
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
