import type { CapacitorConfig } from '@capacitor/cli';

// Die App enthält den fertigen Cinny-Bau (KICONNECT_TARGET=app npm run build).
// KICONNECT_APP_ENV=prod nimmt den Produktiv-Bau, sonst Dev.
const deployment = process.env.KICONNECT_APP_ENV === 'prod' ? 'prod' : 'dev';

const config: CapacitorConfig = {
  appId: 'at.kiconnect.app',
  appName: 'KI-Connect',
  webDir: `dist-app-${deployment}`,
};

export default config;
