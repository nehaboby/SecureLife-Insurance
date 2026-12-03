import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Security headers for the web app: no framing (clickjacking), no MIME sniffing, no referrer leaks,
// no camera/microphone/location access.
const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// Content Security Policy for the built app (npm run build + npm run preview, or copy it to your web host).
// Not used by "npm run dev", whose hot reload needs inline scripts.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.blob.core.windows.net",
  "connect-src 'self'",
  "frame-src 'self' blob: data: https://*.blob.core.windows.net",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// Runs at http://localhost:5173 (npm run dev)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    headers: SECURITY_HEADERS,
    // Forwards AI requests to the Python AI server (ai-server/), so the Foundry key never reaches the browser.
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: true } },
  },
  preview: {
    port: 4173,
    headers: { ...SECURITY_HEADERS, 'Content-Security-Policy': CSP },
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: true } },
  },
  build: { sourcemap: false },
});
