// Consulta a AEMET OpenData. Se ejecuta solo en el servidor para que la
// clave nunca llegue al navegador. La respuesta se cachea 10 minutos:
// AEMET actualiza las observaciones cada hora y limita las peticiones.

const BASE = 'https://opendata.aemet.es/opendata/api';
const TTL_OK = 10 * 60 * 1000;
const TTL_ERROR = 60 * 1000;

let cache = { hasta: 0, cuerpo: null, estado: 200 };

async function leerJson(url, clave) {
  const r = await fetch(url, {
    headers: { api_key: clave, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`AEMET respondió ${r.status}`);
  // AEMET sirve los datos en ISO-8859-15 aunque no siempre lo declare.
  const texto = new TextDecoder('iso-8859-15').decode(await r.arrayBuffer());
  return JSON.parse(texto);
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function obtenerViento() {
  const clave = process.env.AEMET_API_KEY;
  const estacion = process.env.AEMET_ESTACION || '9434'; // Zaragoza Aeropuerto
  if (!clave) {
    const e = new Error('Falta AEMET_API_KEY en el archivo .env');
    e.codigo = 'SIN_CLAVE';
    throw e;
  }

  const meta = await leerJson(
    `${BASE}/observacion/convencional/datos/estacion/${encodeURIComponent(estacion)}`,
    clave,
  );
  if (meta.estado !== 200 || !meta.datos) {
    throw new Error(meta.descripcion || 'AEMET no devolvió datos');
  }

  const filas = (await leerJson(meta.datos, clave))
    .filter((f) => num(f.vv) !== null)
    .sort((a, b) => String(a.fint).localeCompare(String(b.fint)));
  if (!filas.length) throw new Error('La estación no tiene lecturas de viento recientes');

  const u = filas.at(-1);
  const velocidad = num(u.vv);
  return {
    fuente: 'aemet',
    estacion: u.idema,
    nombre: u.ubi,
    fecha: u.fint,
    velocidad, // m/s, media de 10 min a 10 m de altura
    racha: num(u.vmax) ?? velocidad * 1.5, // m/s
    direccion: num(u.dv) ?? 300, // grados, de dónde viene el viento
    temperatura: num(u.ta),
    humedad: num(u.hr),
    presion: num(u.pres),
    serie: filas.slice(-24).map((f) => ({
      fecha: f.fint,
      velocidad: num(f.vv),
      racha: num(f.vmax),
      direccion: num(f.dv),
    })),
  };
}

// Middleware compatible con Vite (connect) y con http de Node.
export async function manejarViento(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end();
  }
  if (Date.now() > cache.hasta) {
    try {
      cache = { hasta: Date.now() + TTL_OK, cuerpo: await obtenerViento(), estado: 200 };
    } catch (e) {
      console.warn('[aemet]', e.message);
      cache = {
        hasta: Date.now() + TTL_ERROR,
        cuerpo: { error: e.message, codigo: e.codigo || 'ERROR_AEMET' },
        estado: 503,
      };
    }
  }
  res.statusCode = cache.estado;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(cache.cuerpo));
}
