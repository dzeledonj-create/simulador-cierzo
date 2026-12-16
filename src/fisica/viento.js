import { Vector3 } from '@babylonjs/core';

// Ruido de valor determinista (0..1). Suficiente para rachas creíbles sin dependencias.
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function suave(t) { return t * t * (3 - 2 * t); }
function ruido2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = suave(x - ix), fy = suave(y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
const pasoSuave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return suave(t); };

/**
 * Campo de viento sobre la plaza.
 * Ejes: +X = este, +Z = norte, +Y = arriba.
 * La dirección sigue el convenio meteorológico: grados desde donde VIENE el viento.
 */
export class CampoViento {
  constructor() {
    this.modo = 'real';
    this.datos = null;
    this.manual = { velocidad: 12, racha: 18, direccion: 300 };

    // Valores suavizados que usa la simulación.
    this.velocidad = 0;
    this.racha = 0;
    this.direccion = 300;
    this.t = 0;

    this.dir = new Vector3(1, 0, 0);   // hacia dónde sopla
    this.perp = new Vector3(0, 0, 1);
    this.frente = null;                // ráfaga lanzada a mano: posición del frente a lo largo del viento
    this.velocidadCentro = 0;
  }

  setDatos(d) { this.datos = d; }

  get objetivo() {
    if (this.modo === 'manual') return this.manual;
    return this.datos ?? { velocidad: 0, racha: 0, direccion: 300 };
  }

  lanzarRafaga() { this.frente = -55; }

  update(dt) {
    this.t += dt;
    const o = this.objetivo;
    const k = 1 - Math.exp(-dt * 0.7);
    this.velocidad += (o.velocidad - this.velocidad) * k;
    this.racha += (Math.max(o.racha, o.velocidad) - this.racha) * k;
    const giro = ((o.direccion - this.direccion + 540) % 360) - 180;
    this.direccion = (this.direccion + giro * k + 360) % 360;

    // El cierzo real oscila unos grados alrededor de su dirección media.
    const oscilacion = (ruido2(this.t * 0.12, 7.3) - 0.5) * 18;
    const rad = ((this.direccion + oscilacion) * Math.PI) / 180;
    this.dir.set(-Math.sin(rad), 0, -Math.cos(rad));
    this.perp.set(-this.dir.z, 0, this.dir.x);

    if (this.frente !== null) {
      this.frente += Math.max(this.velocidad, 9) * 1.1 * dt;
      if (this.frente > 70) this.frente = null;
    }
    this.velocidadCentro = this.velocidadEn(0, 2, 0);
  }

  /** 0..1: intensidad de racha en un punto. Las manchas de racha viajan con el viento. */
  factorRafaga(x, z) {
    const a = x * this.dir.x + z * this.dir.z;
    const c = x * this.perp.x + z * this.perp.z;
    const avance = this.t * Math.max(this.velocidad, 2);
    const n = ruido2((a - avance) / 22, c / 16) * 0.7 + ruido2((a - avance) / 7, c / 6 + 40) * 0.3;
    return pasoSuave(0.42, 0.82, n);
  }

  /** Intensidad del frente de ráfaga manual en un punto (0..1). */
  factorFrente(x, z) {
    if (this.frente === null) return 0;
    const a = x * this.dir.x + z * this.dir.z;
    const d = (a - this.frente) / 9;
    return Math.exp(-d * d);
  }

  /** Velocidad del viento (m/s) en un punto. */
  velocidadEn(x, y, z) {
    const g = this.factorRafaga(x, z);
    const f = this.factorFrente(x, z);
    const base = this.velocidad + (this.racha - this.velocidad) * g;
    const conFrente = base + f * (Math.max(this.racha, 14) * 0.9 + 4);
    // AEMET mide a 10 m; a ras de suelo sopla algo menos (perfil suavizado).
    const perfil = 0.62 + 0.38 * Math.min(1, Math.max(0, y) / 6);
    return conFrente * perfil;
  }

  /** Vector de viento en `p`, escrito en `out`. Incluye turbulencia lateral y vertical. */
  vectorEn(p, out) {
    const v = this.velocidadEn(p.x, p.y, p.z);
    const tx = this.t * 1.7;
    const lat = (ruido2(p.x * 0.3 + tx, p.z * 0.3) - 0.5) * 0.35;
    const ver = (ruido2(p.z * 0.4 - tx, p.x * 0.4 + 9) - 0.5) * 0.3;
    out.set(
      (this.dir.x + this.perp.x * lat) * v,
      ver * v,
      (this.dir.z + this.perp.z * lat) * v,
    );
    return out;
  }
}

// ---- Utilidades de presentación ----
const ESCALA = [
  [1, 'Calma'], [6, 'Ventolina'], [12, 'Flojito'], [20, 'Flojo'], [29, 'Bonancible'],
  [39, 'Fresquito'], [50, 'Fresco'], [62, 'Frescachón'], [75, 'Temporal'],
  [89, 'Temporal fuerte'], [103, 'Temporal duro'], [118, 'Temporal muy duro'],
];
export function beaufort(kmh) {
  for (let i = 0; i < ESCALA.length; i++) if (kmh < ESCALA[i][0]) return { fuerza: i, nombre: ESCALA[i][1] };
  return { fuerza: 12, nombre: 'Temporal huracanado' };
}

const RUMBOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
export const rumbo = (g) => RUMBOS[Math.round((((g % 360) + 360) % 360) / 22.5) % 16];

/** El cierzo es el viento del noroeste/oeste-noroeste en el valle del Ebro. */
export const esCierzo = (direccion, velocidad) => direccion >= 270 && direccion <= 345 && velocidad >= 5;

export const aKmh = (ms) => ms * 3.6;
