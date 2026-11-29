import { defineConfig } from 'vitest/config';
import path from 'path';

// Mirrors the "@/*" import alias from tsconfig.json so tests can import the same
// way the app does. `server-only` is stubbed so server modules can be tested.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'server-only': path.resolve(__dirname, './tests/server-only-stub.ts'),
    },
  },
});
