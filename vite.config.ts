import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [react(), devvit({ client: { build: { sourcemap: false } } })],
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
});
