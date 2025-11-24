import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  // Set the third parameter to '' to load all env regardless of the `VITE_` prefix.
  const env = loadEnv(mode, '../', '');

  const apiTarget = (env.API_BASE_URL || 'http://localhost:31880').replace(/\/api\/?$/, '');

  return {
    plugins: [react()],
    define: {
      // Explicitly define env variables for client-side code
      // Use relative path to allow proxying
      'import.meta.env.VITE_API_BASE': JSON.stringify('/api/v1'),
    },
    server: {
      port: 5175,
      host: '0.0.0.0',
      strictPort: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          secure: false, // Handle self-signed certs if any
        },
      }
    }
  };
});
