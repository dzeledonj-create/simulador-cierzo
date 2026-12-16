// Servidor de producción: sirve la carpeta dist/ y la ruta /api/viento.
// Uso: npm run build && npm start
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manejarViento } from './aemet.js';

const RAIZ = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const PUERTO = Number(process.env.PORT) || 3000;
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  const ruta = new URL(req.url, 'http://localhost').pathname;
  if (ruta === '/api/viento') return manejarViento(req, res);

  // normalize + comprobación de prefijo para impedir salir de dist/.
  const archivo = normalize(join(RAIZ, ruta === '/' ? 'index.html' : decodeURIComponent(ruta)));
  if (!archivo.startsWith(RAIZ)) {
    res.statusCode = 403;
    return res.end();
  }
  try {
    if (!(await stat(archivo)).isFile()) throw new Error();
    res.setHeader('Content-Type', TIPOS[extname(archivo)] || 'application/octet-stream');
    res.end(await readFile(archivo));
  } catch {
    res.statusCode = 404;
    res.end('No encontrado');
  }
}).listen(PUERTO, () => console.log(`Simulador de cierzo en http://localhost:${PUERTO}`));
