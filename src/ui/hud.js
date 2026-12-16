import { aKmh, beaufort, esCierzo, rumbo } from '../fisica/viento.js';

const $ = (id) => document.getElementById(id);

function formatearFecha(f) {
  // AEMET usa "2025-01-20T12:00:00+0000"; Date necesita los dos puntos en la zona.
  const d = new Date(String(f).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * Panel HTML. Los datos de la estación se pintan al recibirlos; las lecturas
 * de la plaza se refrescan 4 veces por segundo.
 */
export function crearHud({ viento, acciones }) {
  const velocidad = $('ctl-velocidad');
  const direccion = $('ctl-direccion');

  const pintarManual = () => {
    $('out-velocidad').value = `${velocidad.value} km/h`;
    $('out-direccion').value = `${direccion.value}° (${rumbo(+direccion.value)})`;
    const v = +velocidad.value / 3.6;
    viento.manual = { velocidad: v, racha: v * 1.55, direccion: +direccion.value };
  };
  velocidad.addEventListener('input', pintarManual);
  direccion.addEventListener('input', pintarManual);

  document.querySelectorAll('input[name="modo"]').forEach((r) => r.addEventListener('change', () => {
    viento.modo = r.value;
    velocidad.disabled = direccion.disabled = r.value !== 'manual';
    if (r.value === 'manual') pintarManual();
    else if (ultimo) setDatos(ultimo);
  }));
  let ultimo = null;

  $('btn-rafaga').addEventListener('click', acciones.rafaga);
  $('btn-reiniciar').addEventListener('click', acciones.reiniciar);
  $('btn-actualizar').addEventListener('click', acciones.actualizar);
  const btnSonido = $('btn-sonido');
  const sonido = async () => btnSonido.setAttribute('aria-pressed', String(await acciones.sonido()));
  btnSonido.addEventListener('click', sonido);

  window.addEventListener('keydown', (e) => {
    // Los deslizadores y radios no escriben letras: ahí los atajos siguen activos.
    if (e.target.closest?.('input:not([type="range"]):not([type="radio"]), textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' && !e.target.closest?.('button')) { e.preventDefault(); acciones.rafaga(); }
    else if (e.key === 'r' || e.key === 'R') acciones.reiniciar();
    else if (e.key === 's' || e.key === 'S') sonido();
  });

  function setDatos(d) {
    ultimo = d;
    $('fuente').textContent = d.fuente === 'aemet'
      ? `AEMET · ${d.nombre} (${d.estacion}) · ${formatearFecha(d.fecha)}`
      : `Simulado (${d.motivo}). Añade tu clave de AEMET en .env para usar datos reales.`;
    $('racha').textContent = `${Math.round(aKmh(d.racha))} km/h`;
    $('direccion').textContent = `${Math.round(d.direccion)}° ${rumbo(d.direccion)}`;
    $('temperatura').textContent = d.temperatura == null ? '–' : `${d.temperatura.toFixed(1)} °C`;
    $('aviso-cierzo').hidden = !esCierzo(d.direccion, d.velocidad);

    const serie = (d.serie || []).filter((s) => s.velocidad != null);
    $('serie').hidden = serie.length < 3;
    if (serie.length >= 3) {
      const max = Math.max(...serie.map((s) => s.racha ?? s.velocidad), 5);
      const pts = (k) => serie.map((s, i) => `${(i / (serie.length - 1)) * 240},${60 - ((s[k] ?? s.velocidad) / max) * 56}`).join(' ');
      $('serie-media').setAttribute('points', pts('velocidad'));
      $('serie-racha').setAttribute('points', pts('racha'));
    }
    $('estado').textContent = d.fuente === 'aemet'
      ? `Datos de AEMET: ${Math.round(aKmh(d.velocidad))} km/h del ${rumbo(d.direccion)}.`
      : 'Sin conexión con AEMET: se usa un cierzo simulado.';
  }

  let acumulado = 0;
  function actualizar(dt) {
    acumulado += dt;
    if (acumulado < 0.25) return;
    acumulado = 0;
    const kmh = aKmh(viento.modo === 'manual' ? viento.manual.velocidad : viento.objetivo.velocidad);
    $('velocidad').textContent = Math.round(kmh);
    const b = beaufort(kmh);
    $('beaufort').textContent = `Fuerza ${b.fuerza} · ${b.nombre}`;
    $('local').textContent = `${Math.round(aKmh(viento.velocidadCentro))} km/h`;
    // La flecha apunta hacia donde sopla el viento.
    $('flecha').setAttribute('transform', `rotate(${(viento.direccion + 180) % 360})`);
    if (viento.modo === 'manual') {
      $('racha').textContent = `${Math.round(aKmh(viento.manual.racha))} km/h`;
      $('direccion').textContent = `${Math.round(viento.manual.direccion)}° ${rumbo(viento.manual.direccion)}`;
      $('aviso-cierzo').hidden = !esCierzo(viento.manual.direccion, viento.manual.velocidad);
    }
  }

  return { setDatos, actualizar };
}
