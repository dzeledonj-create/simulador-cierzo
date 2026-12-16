import { defineConfig, loadEnv } from 'vite';
import { manejarViento } from './server/aemet.js';

export default defineConfig(({ mode }) => {
  // Las variables sin prefijo VITE_ no se exponen al cliente; solo las usa el middleware.
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of ['AEMET_API_KEY', 'AEMET_ESTACION']) {
    if (env[k] && !process.env[k]) process.env[k] = env[k];
  }

  // Con llaves: si el hook devuelve una función, Vite la ejecuta como post-hook.
  const api = (servidor) => { servidor.middlewares.use('/api/viento', manejarViento); };

  return {
    plugins: [{ name: 'api-aemet', configureServer: api, configurePreviewServer: api }],
    // Havok carga su .wasm por URL; el prebundling de Vite rompe esa ruta.
    optimizeDeps: { exclude: ['@babylonjs/havok'] },
    build: { target: 'es2022', chunkSizeWarningLimit: 8000 },
  };
});
