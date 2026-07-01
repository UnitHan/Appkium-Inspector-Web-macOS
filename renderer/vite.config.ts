import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@groundview/core': fileURLToPath(
        new URL('../packages/core/src/index.ts', import.meta.url)
      ),
    },
  },
  // Electron renderer: file:// 프로토콜 대응
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
