import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { createBackendProxy } from './src/proxy.ts';

// `.env` files live in the frontend workspace root (see frontend/.env.example).
const envDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  // Empty prefix: read API_PROXY_TARGET without exposing it to browser code.
  const env = { ...loadEnv(mode, envDir, ''), ...process.env };
  const proxy = createBackendProxy(env['API_PROXY_TARGET']);

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
  };
});
