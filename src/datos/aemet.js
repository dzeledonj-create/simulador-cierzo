// Cliente del endpoint propio /api/viento. Si no hay clave o AEMET falla,
// devuelve un cierzo típico de invierno para que la plaza siga funcionando.

export async function obtenerViento() {
  try {
    const r = await fetch('/api/viento', { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { codigo: j.codigo });
    return j;
  } catch (e) {
    return {
      fuente: 'simulado',
      motivo: e.codigo === 'SIN_CLAVE' ? 'sin clave de AEMET' : e.message,
      nombre: 'Cierzo típico',
      fecha: new Date().toISOString(),
      velocidad: 12.5,
      racha: 20,
      direccion: 300,
      temperatura: 8,
      serie: [],
    };
  }
}
