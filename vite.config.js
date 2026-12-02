import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Runs at http://localhost:5173 (npm run dev)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    // Forwards AI requests to the Python AI server (ai-server/), so the Foundry key never reaches the browser.
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: true } },
  },
});
