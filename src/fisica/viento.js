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
/** Ruido de media 0 y desviación ≈ 1, en tres escalas (grande, media, pequeña). */
function turbulencia(a, c, s) {
  const n = (ruido2(a / 38, c / 26 + s) - 0.5) * 0.55
    + (ruido2(a / 13, c / 9 + s + 31) - 0.5) * 0.3
    + (ruido2(a / 4.5, c / 3.5 + s + 57) - 0.5) * 0.15;
  return n / 0.12;
}
const pasoSuave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return suave(t); };

/**
 * Campo de viento sobre la plaza.
 * Ejes: +X = este, +Z = norte, +Y = arriba.
 * La dirección sigue el convenio meteorológico: grados desde donde VIENE el viento.
 *
 * Modelo:
 *  - Viento medio y racha máxima de AEMET (10 m de altura, campo abierto).
 *  - Turbulencia «congelada» (hipótesis de Taylor): un campo de ruido que viaja con el
 *    viento medio. Su intensidad I = (G − 1) / 3, con G = racha / media, que es la
 *    relación habitual entre factor de ráfaga e intensidad de turbulencia (pico ≈ 3σ).
 *  - Rachas discretas: frentes de 25–50 m que cruzan la plaza cada 15–40 s y llevan el
 *    viento hasta la racha medida.
 *  - Perfil vertical potencial (y/10)^0,22, propio de terreno urbano.
 *  - Edificios: estela a sotavento (abrigo y más turbulencia), remanso a barlovento y
 *    aceleración junto a los bordes de la estela. Es un modelo aproximado, no un cálculo de fluidos.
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
    this.avance = 0;                   // metros recorridos por el campo de turbulencia

    this.dir = new Vector3(1, 0, 0);   // hacia dónde sopla
    this.perp = new Vector3(0, 0, 1);
    this.frente = null;                // ráfaga lanzada a mano: posición del frente a lo largo del viento
    this.rachas = [];                  // rachas naturales en curso
    this.proximaRacha = 6;
    this.obstaculos = [];
    this.velocidadCentro = 0;
  }

  setDatos(d) { this.datos = d; }

  /** Volúmenes que frenan el viento: [{x, z, w, d, h, porosidad}]. */
  setObstaculos(lista) { this.obstaculos = lista; }

  get objetivo() {
    if (this.modo === 'manual') return this.manual;
    return this.datos ?? { velocidad: 0, racha: 0, direccion: 300 };
  }

  /** Intensidad de turbulencia longitudinal (σu / U). */
  get intensidad() {
    const g = this.velocidad > 0.5 ? this.racha / this.velocidad : 1.5;
    return Math.min(0.32, Math.max(0.1, (g - 1) / 3));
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
    this.avance += Math.max(this.velocidad, 1.5) * dt;

    // La dirección oscila a escala de decenas de segundos; las rachas además la rolan un poco.
    let rolada = 0;
    for (const r of this.rachas) rolada += r.rolada * this.envolvente(r);
    const oscilacion = (ruido2(this.t * 0.06, 7.3) - 0.5) * 16 + (ruido2(this.t * 0.25, 3.1) - 0.5) * 6 + rolada;
    const rad = ((this.direccion + oscilacion) * Math.PI) / 180;
    this.dir.set(-Math.sin(rad), 0, -Math.cos(rad));
    this.perp.set(-this.dir.z, 0, this.dir.x);

    if (this.frente !== null) {
      this.frente += Math.max(this.velocidad, 9) * 1.1 * dt;
      if (this.frente > 70) this.frente = null;
    }

    // Rachas naturales: llegada aleatoria (proceso de Poisson), viajan algo más rápido que la media.
    if ((this.proximaRacha -= dt) <= 0 && this.velocidad > 2) {
      this.rachas.push({
        pos: -70,
        largo: 25 + Math.random() * 25,
        ancho: 30 + Math.random() * 40,
        lateral: (Math.random() - 0.5) * 50,
        fuerza: 0.55 + Math.random() * 0.45,
        rolada: (Math.random() - 0.5) * 14,
      });
      this.proximaRacha = 15 + Math.random() * 25;
    }
    for (const r of this.rachas) r.pos += this.velocidad * 1.15 * dt;
    this.rachas = this.rachas.filter((r) => r.pos < 80);

    this.velocidadCentro = this.velocidadEn(0, 2, 0);
  }

  /** Peso global de una racha según lo cerca que esté su centro de la plaza (para la rolada). */
  envolvente(r) { return Math.exp(-((r.pos / 40) ** 2)); }

  /** Intensidad del frente de ráfaga manual en un punto (0..1). */
  factorFrente(x, z) {
    if (this.frente === null) return 0;
    const a = x * this.dir.x + z * this.dir.z;
    const d = (a - this.frente) / 9;
    return Math.exp(-d * d);
  }

  /** 0..1: cuánto empuja la racha natural más intensa en este punto. */
  factorRacha(a, c) {
    let f = 0;
    for (const r of this.rachas) {
      // Subida rápida en el frente y cola más larga detrás, como una racha real.
      const da = a - r.pos;
      const lon = da > 0 ? Math.exp(-((da / (r.largo * 0.35)) ** 2)) : Math.exp(-((da / r.largo) ** 2));
      const lat = Math.exp(-(((c - r.lateral) / r.ancho) ** 2));
      f = Math.max(f, lon * lat * r.fuerza);
    }
    return f;
  }

  /**
   * Efecto de los edificios en un punto: multiplicador de velocidad y aumento de turbulencia.
   * @returns {{factor:number, turb:number}}
   */
  abrigo(x, y, z, out = { factor: 1, turb: 0 }) {
    let factor = 1, acel = 0, turb = 0;
    const d = this.dir, p = this.perp;
    for (const o of this.obstaculos) {
      const rx = x - o.x, rz = z - o.z;
      const a = rx * d.x + rz * d.z;              // a lo largo del viento
      const c = rx * p.x + rz * p.z;              // de través
      const hd = Math.abs((o.w / 2) * d.x) + Math.abs((o.d / 2) * d.z);
      const hw = Math.abs((o.w / 2) * p.x) + Math.abs((o.d / 2) * p.z);
      const macizo = 1 - o.porosidad;
      const bajo = 1 - pasoSuave(o.h * 0.8, o.h * 1.4, y);
      if (bajo <= 0) continue;
      const s = a - hd;                           // > 0: a sotavento
      if (s > -hd) {
        const sd = Math.max(0, s);
        // Estela: casi calma pegada a la fachada de sotavento; a 2 alturas queda un déficit
        // del 20–30 % y a 5 alturas apenas se nota. Se ensancha poco a poco.
        const ancho = hw + sd * 0.1;
        const dentro = 1 - pasoSuave(ancho - 1.5, ancho + 2.5, Math.abs(c));
        const prof = Math.exp(-sd / (o.h * 1.5));
        const ab = 0.75 * macizo * dentro * prof * bajo;
        factor = Math.min(factor, 1 - ab);
        turb = Math.max(turb, ab * 0.8);
        // Aceleración junto al borde de la estela
        const borde = Math.exp(-(((Math.abs(c) - hw - 2) / 3) ** 2)) * Math.exp(-sd / (o.h * 2.5));
        acel += borde * 0.22 * macizo * bajo;
      } else {
        // Remanso delante de la fachada a barlovento
        const delante = -(a + hd);
        const dentro = 1 - pasoSuave(hw - 1, hw + 1.5, Math.abs(c));
        factor = Math.min(factor, 1 - 0.3 * macizo * dentro * Math.exp(-Math.max(0, delante) / (o.h * 0.8)) * bajo);
      }
    }
    out.factor = Math.min(1.4, factor + acel);
    out.turb = turb;
    return out;
  }

  /** Velocidad del viento (m/s) en un punto. */
  velocidadEn(x, y, z) {
    return this.muestrear(x, y, z, muestra).v;
  }

  /** Calcula velocidad longitudinal y componentes de turbulencia en un punto. */
  muestrear(x, y, z, out) {
    const a = x * this.dir.x + z * this.dir.z;
    const c = x * this.perp.x + z * this.perp.z;
    const U = this.velocidad;
    const ab = this.abrigo(x, y, z, tmpAbrigo);
    const I = this.intensidad * (1 + ab.turb);
    const al = a - this.avance;
    const lenta = this.t * 0.05; // el campo también evoluciona, no solo viaja
    const nu = turbulencia(al, c, lenta);
    const racha = this.factorRacha(a, c);
    const f = this.factorFrente(x, z);

    let v = U * (1 + I * nu) * ab.factor;
    // La racha lleva el viento hacia la racha máxima medida.
    v += Math.max(0, this.racha * ab.factor - v) * racha;
    v += f * (Math.max(this.racha, 14) * 0.9 + 4);
    v = Math.max(0, Math.min(v, this.racha * 1.25 + f * 30 + 2));

    // AEMET mide a 10 m; perfil potencial urbano, con un mínimo a ras de suelo.
    const perfil = Math.pow(Math.max(0.4, Math.min(y, 30)) / 10, 0.22);
    out.v = v * perfil;
    out.lat = I * 0.75 * turbulencia(al + 300, c * 1.3, lenta + 11);
    out.ver = I * 0.5 * turbulencia(al - 500, c, lenta + 23) + racha * 0.05;
    return out;
  }

  /** Vector de viento en `p`, escrito en `out`. Incluye turbulencia lateral y vertical. */
  vectorEn(p, out) {
    const m = this.muestrear(p.x, p.y, p.z, muestra);
    // Cerca del suelo la componente vertical se amortigua.
    const ver = m.ver * Math.min(1, Math.max(0, p.y) / 1.5);
    out.set(
      (this.dir.x + this.perp.x * m.lat) * m.v,
      ver * m.v,
      (this.dir.z + this.perp.z * m.lat) * m.v,
    );
    return out;
  }
}

const muestra = { v: 0, lat: 0, ver: 0 };
const tmpAbrigo = { factor: 1, turb: 0 };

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
