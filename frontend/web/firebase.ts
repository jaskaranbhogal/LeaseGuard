import publicConfig from './firebase.config.json';
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
// Public client configuration only. Never use Admin credentials here.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || publicConfig.apiKey,
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || publicConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || publicConfig.projectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || publicConfig.appId,
};
export const firebaseConfigured = Object.values(config).every(Boolean);
export const webAuth = getAuth(
  initializeApp(
    firebaseConfigured
      ? config
      : {
          apiKey: 'unconfigured',
          authDomain: 'leaseguard-9141a.firebaseapp.com',
          projectId: 'leaseguard-9141a',
          appId: 'unconfigured',
        },
  ),
);
