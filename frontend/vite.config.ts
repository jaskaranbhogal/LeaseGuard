import svgr from 'vite-plugin-svgr';
import { publicShellWorker } from './web/pwaBuild';
import { defineConfig } from 'vite';
import path from 'node:path';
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
