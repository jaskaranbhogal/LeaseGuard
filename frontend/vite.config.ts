import svgr from 'vite-plugin-svgr';
import { publicShellWorker } from './web/pwaBuild';
import { defineConfig } from 'vite';
import path from 'node:path';
import firebaseConfig from './web/firebase.config.json';

const inspectionPreview =
  process.env.VERCEL_ENV === 'preview' &&
  process.env.VERCEL_GIT_COMMIT_REF === 'feature/inspection-reports-history';

if (inspectionPreview) {
  process.env.VITE_LEASEGUARD_REMOTE_PREVIEW = 'true';
  process.env.VITE_API_BASE_URL = 'https://messages-coming-demographic-happiness.trycloudflare.com/api';
}

if (process.env.VITE_LEASEGUARD_REMOTE_PREVIEW === 'true') {
  const project = process.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId;
  const authDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain;
  if (
    !inspectionPreview ||
    !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/api$/.test(process.env.VITE_API_BASE_URL || '') ||
    !/^[a-z][a-z0-9-]+$/.test(project) ||
    authDomain !== `${project}.firebaseapp.com` ||
    !(process.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey) ||
    !(process.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId)
  ) {
    throw new Error('The remote test preview requires its branch, HTTPS tunnel and Firebase client configuration.');
  }
}

export default defineConfig({
  root: 'web',
  plugins: [svgr({ include: '**/*.svg' }), publicShellWorker()],
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      {
        find: '@react-native/assets-registry/registry',
        replacement: 'react-native-web/dist/modules/AssetRegistry/index.js',
      },
      {
        find: /^react-native-image-picker$/,
        replacement: path.resolve(__dirname, 'web/imagePicker.ts'),
      },
    ],
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
      '.json',
    ],
    dedupe: ['react', 'react-dom'],
  },
  define: {
    global: 'globalThis',
    __DEV__: JSON.stringify(process.env.NODE_ENV !== 'production'),
    'process.env.NODE_ENV': JSON.stringify(
      process.env.NODE_ENV || 'development',
    ),
  },
  esbuild: { jsx: 'automatic' },
  optimizeDeps: {
    esbuildOptions: {
      jsx: 'automatic',
      resolveExtensions: ['.web.js', '.js', '.ts', '.tsx', '.json'],
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: { allow: [path.resolve(__dirname)] },
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true, sourcemap: false },
});
