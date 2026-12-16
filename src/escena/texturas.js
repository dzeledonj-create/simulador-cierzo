import { DynamicTexture, Texture } from '@babylonjs/core';
import { CALIDAD_ALTA } from './ambiente.js';

// Texturas generadas por código: el proyecto no descarga imágenes.
// Las de materiales con relieve devuelven tres mapas que enlosan sin costuras:
//   color      albedo (sRGB) con la oclusión de juntas y grietas ya oscurecida
//   relieve    mapa de normales (espacio tangente, convenio OpenGL) calculado de un mapa de alturas
//   rm         rugosidad en G y metalicidad en B, como espera PBRMaterial

const TAM = CALIDAD_ALTA ? 1024 : 512;

function aleatorio(semilla) {
  let s = semilla;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function hashP(x, y, p, s) {
  x = ((x % p) + p) % p; y = ((y % p) + p) % p;
  let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Ruido de valor que se repite cada `p` celdas (x, y en celdas). */
function ruidoP(x, y, p, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hashP(ix, iy, p, s), b = hashP(ix + 1, iy, p, s);
  const c = hashP(ix, iy + 1, p, s), d = hashP(ix + 1, iy + 1, p, s);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** Ruido fractal periódico en (u, v) ∈ [0,1)². `base` = celdas de la primera octava. */
function fbm(u, v, base, octavas = 4, s = 0) {
  let suma = 0, peso = 1, total = 0, p = base;
  for (let o = 0; o < octavas; o++) {
    suma += ruidoP(u * p, v * p, p, s + o * 17) * peso;
    total += peso; peso *= 0.5; p *= 2;
  }
  return suma / total;
}

const pasoSuave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mezcla = (a, b, t) => a + (b - a) * t;

function crearDinamica(scene, nombre, ancho, alto, datos, { gamma = true, alfa = false, repetir = true } = {}) {
  const t = new DynamicTexture(nombre, { width: ancho, height: alto }, scene, true);
  const ctx = t.getContext();
  const img = ctx.createImageData(ancho, alto);
  img.data.set(datos);
  ctx.putImageData(img, 0, 0);
  t.hasAlpha = alfa;
  t.gammaSpace = gamma;
  t.update();
  if (repetir) { t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.WRAP_ADDRESSMODE; }
  t.anisotropicFilteringLevel = 8;
  return t;
}

/** Desenfoque de caja periódico (separable), para estimar cavidades. */
function desenfocar(H, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += H[y * w + ((k + w) % w)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s += H[y * w + ((x + r + 1) % w)] - H[y * w + ((x - r + w) % w)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[((k + h) % h) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[((y + r + 1) % h) * w + x] - tmp[((y - r + h) % h) * w + x];
    }
  }
  return out;
}

/**
 * Convierte los campos de un material en texturas.
 * @param {object} c
 * @param {number} c.w @param {number} c.h  píxeles
 * @param {number} c.mx @param {number} c.my metros que cubre la textura en cada eje
 * @param {Float32Array} c.H     altura en metros
 * @param {Float32Array} c.C     color RGB 0..1 (3 por píxel)
 * @param {Float32Array} [c.R]   rugosidad 0..1
 * @param {number} [c.cavidad]   cuánto oscurecen las juntas (0..1)
 * @param {number} [c.exagerar]  multiplica la pendiente del relieve
 */
function materializar(scene, nombre, { w, h, mx, my, H, C, R, cavidad = 0.5, exagerar = 1 }) {
  const n = w * h;
  const ppmX = w / mx, ppmY = h / my;
  const blur = desenfocar(H, w, h, Math.max(2, Math.round(w / 128)));
  let rango = 0;
  for (let i = 0; i < n; i++) rango = Math.max(rango, blur[i] - H[i]);
  rango = rango || 1;

  const color = new Uint8ClampedArray(n * 4);
  const normal = new Uint8ClampedArray(n * 4);
  const rm = R ? new Uint8ClampedArray(n * 4) : null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const oc = 1 - cavidad * pasoSuave(0, rango, blur[i] - H[i]);
      color[i * 4] = C[i * 3] * oc * 255;
      color[i * 4 + 1] = C[i * 3 + 1] * oc * 255;
      color[i * 4 + 2] = C[i * 3 + 2] * oc * 255;
      color[i * 4 + 3] = 255;

      // Pendiente en metros por metro. La fila del lienzo crece hacia abajo y v hacia arriba.
      const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
      const u = H[((y - 1 + h) % h) * w + x], d = H[((y + 1) % h) * w + x];
      let nx = ((l - r) / 2) * ppmX * exagerar;
      let ny = ((d - u) / 2) * ppmY * exagerar;
      const nz = 1, inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv;
      normal[i * 4] = (nx * 0.5 + 0.5) * 255;
      normal[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      normal[i * 4 + 2] = (nz * inv * 0.5 + 0.5) * 255;
      normal[i * 4 + 3] = 255;

      if (rm) {
        rm[i * 4] = 255;
        rm[i * 4 + 1] = R[i] * 255;
        rm[i * 4 + 2] = 0;
        rm[i * 4 + 3] = 255;
      }
    }
  }
  return {
    color: crearDinamica(scene, `${nombre}-color`, w, h, color),
    relieve: crearDinamica(scene, `${nombre}-relieve`, w, h, normal, { gamma: false }),
    rm: rm ? crearDinamica(scene, `${nombre}-rm`, w, h, rm, { gamma: false }) : null,
  };
}

function campos(w, h) {
  return { H: new Float32Array(w * h), C: new Float32Array(w * h * 3), R: new Float32Array(w * h) };
}

// ---------------------------------------------------------------------------
// Suelos

/** Losas de granito de la plaza en hiladas a matacán. Cubre 4 × 4 m. */
export function texturaAdoquin(scene) {
  const w = TAM, h = TAM, M = 4;
  const { H, C, R } = campos(w, h);
  const r = aleatorio(7);
  const FILAS = 8, altoFila = M / FILAS;
  const filas = [];
  for (let f = 0; f < FILAS; f++) {
    const k = 4 + Math.floor(r() * 3);
    const pesos = Array.from({ length: k }, () => 0.7 + r() * 0.6);
    const suma = pesos.reduce((a, b) => a + b, 0);
    const bordes = [0];
    pesos.forEach((p) => bordes.push(bordes[bordes.length - 1] + (p / suma) * M));
    const losas = pesos.map(() => ({ tono: r(), calido: r(), px: (r() - 0.5) * 0.004, py: (r() - 0.5) * 0.004, sucia: r() }));
    filas.push({ desfase: r() * M, bordes, losas });
  }
  const junta = 0.005, bisel = 0.014;
  for (let y = 0; y < h; y++) {
    const Y = ((y + 0.5) / h) * M;
    const fi = Math.min(FILAS - 1, Math.floor(Y / altoFila));
    const fila = filas[fi];
    const dy = Math.min(Y - fi * altoFila, (fi + 1) * altoFila - Y);
    const ly = (Y - fi * altoFila) / altoFila - 0.5;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const u = (x + 0.5) / w, v = (y + 0.5) / h;
      const pos = ((((x + 0.5) / w) * M - fila.desfase) % M + M) % M;
      let j = 0;
      while (j < fila.bordes.length - 2 && pos >= fila.bordes[j + 1]) j++;
      const dx = Math.min(pos - fila.bordes[j], fila.bordes[j + 1] - pos);
      const lx = (pos - fila.bordes[j]) / (fila.bordes[j + 1] - fila.bordes[j]) - 0.5;
      const losa = fila.losas[j];
      const e = Math.min(dx, dy);
      const borde = pasoSuave(junta, junta + bisel, e);
      const grano = fbm(u, v, 64, 3, 3);
      H[i] = -0.009 * (1 - borde) + borde * (losa.px * lx + losa.py * ly + (grano - 0.5) * 0.0012);

      // Granito: moteado fino, granos oscuros y claros, manchas de uso.
      const motas = hashP(x, y, w, 11);
      const mancha = fbm(u, v, 3, 3, 5);
      let L = 0.64 + losa.tono * 0.12 + (fbm(u, v, 24, 3, 9) - 0.5) * 0.1;
      if (motas < 0.07) L *= 0.6; else if (motas > 0.94) L *= 1.12;
      L *= 1 - pasoSuave(0.55, 0.8, mancha) * (0.12 + losa.sucia * 0.1);
      const calido = 0.02 + losa.calido * 0.035;
      const jc = 1 - borde;
      // Junta de mortero con arena y suciedad: más oscura que la losa, pero no negra.
      C[i * 3] = mezcla(L * (1 + calido), 0.46, jc);
      C[i * 3 + 1] = mezcla(L, 0.43, jc);
      C[i * 3 + 2] = mezcla(L * (1 - calido * 1.6), 0.38, jc);
      R[i] = mezcla(0.72 + (grano - 0.5) * 0.15 - pasoSuave(0.6, 0.85, mancha) * 0.12, 0.95, jc);
    }
  }
  return materializar(scene, 'adoquin', { w, h, mx: M, my: M, H, C, R, cavidad: 0.35 });
}

/** Asfalto con árido visto. Cubre 4 × 4 m. */
export function texturaAsfalto(scene) {
  const w = 512, h = 512, M = 4;
  const { H, C, R } = campos(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const piedra = pasoSuave(0.58, 0.7, ruidoP(u * 160, v * 160, 160, 2));
      const fino = fbm(u, v, 96, 2, 4);
      const desgaste = fbm(u, v, 4, 3, 8);
      H[i] = piedra * 0.004 + fino * 0.0015;
      const L = 0.2 + fino * 0.06 + piedra * (0.18 + hashP(x, y, w, 5) * 0.1) + pasoSuave(0.5, 0.8, desgaste) * 0.05;
      C[i * 3] = L; C[i * 3 + 1] = L; C[i * 3 + 2] = L * 1.03;
      R[i] = 0.9 - piedra * 0.15;
    }
  }
  return materializar(scene, 'asfalto', { w, h, mx: M, my: M, H, C, R, cavidad: 0.4 });
}

// ---------------------------------------------------------------------------
// Fábricas

/** Ladrillo caravista a soga de la basílica. Cubre 2 × 2 m. */
export function texturaLadrillo(scene) {
  const w = TAM, h = TAM, M = 2;
  const { H, C, R } = campos(w, h);
  const HILADAS = 32, PIEZAS = 8;
  const altoH = M / HILADAS, largo = M / PIEZAS, junta = 0.0055, bisel = 0.004;
  const r = aleatorio(23);
  const piezas = Array.from({ length: HILADAS * PIEZAS }, () => ({ t: r(), c: r(), q: r() }));
  for (let y = 0; y < h; y++) {
    const Y = ((y + 0.5) / h) * M;
    const hi = Math.floor(Y / altoH);
    const dy = Math.min(Y - hi * altoH, (hi + 1) * altoH - Y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const X = (((x + 0.5) / w) * M + (hi % 2) * largo * 0.5) % M;
      const pi = Math.floor(X / largo);
      const dx = Math.min(X - pi * largo, (pi + 1) * largo - X);
      const p = piezas[hi * PIEZAS + (pi % PIEZAS)];
      const e = Math.min(dx, dy);
      const b = pasoSuave(junta, junta + bisel, e);
      const poro = fbm(u, v, 128, 2, 31);
      H[i] = -0.007 * (1 - b) + b * (poro - 0.5) * 0.0015 + b * (p.q - 0.5) * 0.0015;
      // Ladrillo aragonés: ocre anaranjado con piezas más tostadas y otras más pálidas.
      const tost = p.t < 0.18 ? 0.78 : p.t > 0.85 ? 1.08 : 1;
      const var_ = (fbm(u, v, 48, 2, 41) - 0.5) * 0.08;
      const lr = (0.78 + p.c * 0.08 + var_) * tost, lg = (0.55 + p.c * 0.06 + var_) * tost, lb = (0.4 + p.c * 0.05 + var_) * tost;
      const mortero = 0.72 + poro * 0.08;
      C[i * 3] = mezcla(mortero, lr, b);
      C[i * 3 + 1] = mezcla(mortero * 0.97, lg, b);
      C[i * 3 + 2] = mezcla(mortero * 0.9, lb, b);
      R[i] = mezcla(0.95, 0.82 + (poro - 0.5) * 0.1, b);
    }
  }
  return materializar(scene, 'ladrillo', { w, h, mx: M, my: M, H, C, R, cavidad: 0.45 });
}

/** Sillería de piedra caliza (zócalos, pilares, cornisas). Cubre 2 × 2 m. */
export function texturaSillar(scene) {
  const w = 512, h = 512, M = 2;
  const { H, C, R } = campos(w, h);
  const altoH = 0.5, largo = 1, junta = 0.004, bisel = 0.018;
  const r = aleatorio(5);
  const bloques = Array.from({ length: 16 }, () => ({ t: r(), q: r() }));
  for (let y = 0; y < h; y++) {
    const Y = ((y + 0.5) / h) * M;
    const hi = Math.floor(Y / altoH);
    const dy = Math.min(Y - hi * altoH, (hi + 1) * altoH - Y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const X = (((x + 0.5) / w) * M + (hi % 2) * 0.5) % M;
      const pi = Math.floor(X / largo);
      const dx = Math.min(X - pi * largo, (pi + 1) * largo - X);
      const bl = bloques[(hi * 2 + pi) % 16];
      const e = Math.min(dx, dy);
      const b = pasoSuave(junta, junta + bisel, e);
      const picado = fbm(u, v, 64, 3, 51);
      const vetas = fbm(u * 0.5, v * 2, 6, 3, 57);
      H[i] = -0.008 * (1 - b) + b * (picado - 0.5) * 0.003;
      const L = 0.76 + bl.t * 0.08 + (vetas - 0.5) * 0.08 - pasoSuave(0.6, 0.8, picado) * 0.05;
      C[i * 3] = mezcla(0.55, L * 1.04, b);
      C[i * 3 + 1] = mezcla(0.52, L * 0.98, b);
      C[i * 3 + 2] = mezcla(0.47, L * 0.86, b);
      R[i] = 0.85;
    }
  }
  return materializar(scene, 'sillar', { w, h, mx: M, my: M, H, C, R, cavidad: 0.5 });
}

/**
 * Fachada revocada con balconeras: 2 vanos × 2 plantas (8 × 6,4 m), cada vano distinto.
 * El vano mide 4 m y la planta 3,2 m. Los balcones son geometría aparte.
 */
export function texturaFachada(scene, pared, semilla) {
  const w = 512, h = 410, MX = 8, MY = 6.4;
  const { H, C, R } = campos(w, h);
  const r = aleatorio(semilla);
  const base = pared.match(/\w\w/g).map((x) => parseInt(x, 16) / 255);
  const vanos = Array.from({ length: 4 }, () => ({
    persiana: 0.15 + r() * 0.7,            // fracción bajada de la persiana
    postigos: r() < 0.25,                   // contraventanas cerradas
    colorPostigo: r() < 0.5 ? [0.18, 0.36, 0.24] : [0.42, 0.24, 0.16],
    cortina: r(),
  }));
  const ANCHO = 1.3, ALTO = 2.45, MARCO = 0.1, JAMBA = 0.16;
  for (let y = 0; y < h; y++) {
    const Yt = (1 - (y + 0.5) / h) * MY;
    const planta = Math.min(1, Math.floor(Yt / 3.2));
    const Y = Yt - planta * 3.2;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const Xt = ((x + 0.5) / w) * MX;
      const col = Math.min(1, Math.floor(Xt / 4));
      const X = Xt - col * 4 - 2; // centrado en el vano
      const vano = vanos[planta * 2 + col];

      const revoco = fbm(u, v, 48, 4, semilla);
      const manchas = fbm(u, v, 4, 4, semilla + 3);
      let alt = (revoco - 0.5) * 0.004;
      let c = base.map((k) => k * (0.93 + (revoco - 0.5) * 0.1) * (1 - pasoSuave(0.55, 0.85, manchas) * 0.1));
      let rug = 0.92;

      // Chorretones de suciedad bajo las esquinas del vano.
      const bajo = Y < 0.1 ? 3.2 + Y : Y; // los de la planta de arriba caen sobre esta
      const lateral = Math.min(Math.abs(X - ANCHO / 2 - JAMBA), Math.abs(X + ANCHO / 2 + JAMBA));
      const chorreo = Math.exp(-((lateral / 0.12) ** 2)) * pasoSuave(3.2, 2.2, bajo) * (0.5 + ruidoP(u * 200, 0, 200, semilla) * 0.5);
      c = c.map((k) => k * (1 - chorreo * 0.12));

      const ax = Math.abs(X);
      const enJamba = ax < ANCHO / 2 + JAMBA && Y > 0.02 && Y < ALTO + 0.05 + JAMBA;
      const enDintel = ax < ANCHO / 2 + JAMBA + 0.12 && Y > ALTO + 0.05 && Y < ALTO + 0.32;
      if (enDintel) {
        // Dintel de piedra moldurado
        alt = 0.03 - (Y > ALTO + 0.28 ? 0.01 : 0);
        c = [0.86, 0.82, 0.74].map((k) => k * (0.95 + (revoco - 0.5) * 0.1));
        rug = 0.8;
      } else if (enJamba) {
        alt = 0.018;
        c = [0.88, 0.85, 0.78].map((k) => k * (0.95 + (revoco - 0.5) * 0.1));
        rug = 0.8;
      }
      const enHueco = ax < ANCHO / 2 && Y > 0.05 && Y < ALTO + 0.05;
      if (enHueco) {
        const yh = (Y - 0.05) / ALTO;        // 0 abajo, 1 arriba
        const xh = X / (ANCHO / 2);          // -1..1
        alt = -0.12;
        if (vano.postigos) {
          // Contraventanas de lamas, cerradas
          const lama = (Y * 22) % 1;
          alt = -0.06 + (lama < 0.15 ? -0.008 : 0) + (Math.abs(xh) < 0.03 ? -0.01 : 0);
          c = vano.colorPostigo.map((k) => k * (0.9 + (lama < 0.15 ? -0.25 : 0) + (revoco - 0.5) * 0.15));
          rug = 0.55;
        } else if (yh > 1 - vano.persiana) {
          // Persiana enrollable bajada
          const lama = (Y * 30) % 1;
          alt = -0.1 + (lama < 0.2 ? -0.004 : 0);
          const l = 0.62 + (lama < 0.2 ? -0.14 : 0);
          c = [l, l * 0.97, l * 0.9];
          rug = 0.6;
        } else {
          const marco = Math.abs(xh) > 1 - MARCO / (ANCHO / 2) || Math.abs(xh) < 0.035 || yh < 0.04 || Math.abs(yh - 0.68) < 0.012;
          if (marco) {
            alt = -0.1;
            c = [0.9, 0.9, 0.88];
            rug = 0.45;
          } else {
            // Vidrio: oscuro y pulido, con la cortina insinuada detrás.
            const cortina = vano.cortina > 0.5 && Math.abs(xh) > 0.55 ? 0.12 : 0;
            c = [0.07 + cortina, 0.08 + cortina * 0.9, 0.1 + cortina * 0.7];
            alt = -0.11;
            rug = 0.06;
          }
        }
      }
      // Imposta entre plantas
      if (Math.abs(Y - 3.12) < 0.08 && !enHueco) { alt = 0.025; c = [0.84, 0.8, 0.72]; rug = 0.8; }

      H[i] = alt; R[i] = rug;
      C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2];
    }
  }
  return materializar(scene, `fachada-${semilla}`, { w, h, mx: MX, my: MY, H, C, R, cavidad: 0.6 });
}

/** Tejas vidriadas de las cúpulas del Pilar: verde, amarillo, azul y blanco, en rombos. */
export function texturaTejas(scene) {
  const w = 512, h = 512;
  const { H, C, R } = campos(w, h);
  const colores = [[0.18, 0.49, 0.29], [0.91, 0.76, 0.23], [0.17, 0.36, 0.61], [0.94, 0.93, 0.9]];
  const N = 16, t = w / N;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      // Coordenadas giradas 45°: cada rombo es una celda.
      const a = (x + y) / t, b = (x - y) / t;
      const ia = Math.floor(a), ib = Math.floor(b);
      const fa = a - ia - 0.5, fb = b - ib - 0.5;
      const e = 0.5 - Math.max(Math.abs(fa), Math.abs(fb));
      const b2 = pasoSuave(0.02, 0.12, e);
      H[i] = -0.004 * (1 - b2) + b2 * 0.006 * Math.sqrt(Math.max(0, 1 - (fa * fa + fb * fb) * 3));
      const k = ((ia % 4) + 4 + ((ib % 2) + 2) * 2) % 4;
      const col = colores[k];
      const brillo = 0.92 + fbm(u, v, 32, 2, 71) * 0.12;
      for (let j = 0; j < 3; j++) C[i * 3 + j] = mezcla(0.55, col[j] * brillo, b2);
      R[i] = mezcla(0.9, 0.16, b2);
    }
  }
  return materializar(scene, 'tejas', { w, h, mx: 1, my: 1, H, C, R, cavidad: 0.4, exagerar: 2 });
}

/** Corteza del plátano de sombra: placas que se desprenden en verde oliva, crema y gris. */
export function texturaCorteza(scene) {
  const w = 256, h = 512;
  const { H, C, R } = campos(w, h);
  const tonos = [[0.82, 0.79, 0.64], [0.55, 0.55, 0.4], [0.44, 0.4, 0.31], [0.68, 0.66, 0.52]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const n = fbm(u, v * 0.5, 6, 4, 81);
      const n2 = fbm(u, v * 0.5, 12, 3, 83);
      const s = Math.max(0, n * 4.4 + n2 * 0.6 - 0.8);
      const k = Math.min(3, Math.floor(s));
      const borde = Math.abs((s % 1) - 0.5);
      H[i] = k * 0.0015 - (borde > 0.46 ? 0.002 : 0) + (n2 - 0.5) * 0.002;
      const c = tonos[k];
      const f = 0.9 + fbm(u, v, 32, 2, 85) * 0.2;
      C[i * 3] = c[0] * f; C[i * 3 + 1] = c[1] * f; C[i * 3 + 2] = c[2] * f;
      R[i] = 0.9;
    }
  }
  return materializar(scene, 'corteza', { w, h, mx: 1, my: 2, H, C, R, cavidad: 0.4, exagerar: 3 });
}

/** Ondas del agua (solo normales). Se desplaza con el viento. */
export function texturaOndas(scene) {
  const w = 512, h = 512;
  const H = new Float32Array(w * h);
  const r = aleatorio(91);
  const ondas = Array.from({ length: 10 }, () => ({
    kx: Math.round((r() - 0.5) * 16), ky: Math.round((r() - 0.5) * 16) || 1, f: r() * 6.28, a: 0.3 + r() * 0.7,
  }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      let s = 0;
      for (const o of ondas) s += Math.sin((o.kx * u + o.ky * v) * 6.2832 + o.f) * o.a / Math.hypot(o.kx, o.ky);
      H[y * w + x] = s * 0.01 + (fbm(u, v, 16, 3, 93) - 0.5) * 0.004;
    }
  }
  const C = new Float32Array(w * h * 3).fill(1);
  return materializar(scene, 'ondas', { w, h, mx: 2, my: 2, H, C, cavidad: 0 }).relieve;
}

// ---------------------------------------------------------------------------
// Texturas planas dibujadas en canvas

function lienzo(scene, nombre, ancho, alto, dibujar, { alfa = false, repetir = true } = {}) {
  const t = new DynamicTexture(nombre, { width: ancho, height: alto }, scene, true);
  const ctx = t.getContext();
  dibujar(ctx, ancho, alto);
  t.hasAlpha = alfa;
  t.update();
  if (repetir) { t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.WRAP_ADDRESSMODE; }
  t.anisotropicFilteringLevel = 8;
  return t;
}

/** Ramillete de hojas palmeadas de plátano con transparencia. */
export function texturaHojas(scene) {
  return lienzo(scene, 'hojas', 512, 512, (c, w, h) => {
    const r = aleatorio(101);
    c.clearRect(0, 0, w, h);
    const hoja = (x, y, s, ang, tono) => {
      c.save();
      c.translate(x, y);
      c.rotate(ang);
      c.scale(s, s);
      c.beginPath();
      // Hoja de cinco lóbulos
      for (let k = 0; k <= 10; k++) {
        const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
        const rad = k % 2 === 0 ? 1 : 0.45;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad * 0.95;
        if (k === 0) c.moveTo(px, py); else c.quadraticCurveTo(Math.cos(a - 0.3) * rad * 0.9, Math.sin(a - 0.3) * rad * 0.9, px, py);
      }
      c.closePath();
      const g = c.createLinearGradient(0, -1, 0, 1);
      g.addColorStop(0, `hsl(${tono} 45% 42%)`);
      g.addColorStop(1, `hsl(${tono - 8} 50% 28%)`);
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = `hsl(${tono} 30% 55% / 0.5)`;
      c.lineWidth = 0.03;
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k / 5) * Math.PI * 2;
        c.beginPath(); c.moveTo(0, 0.2); c.lineTo(Math.cos(a) * 0.85, Math.sin(a) * 0.85); c.stroke();
      }
      c.restore();
    };
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.38;
      hoja(w / 2 + Math.cos(a) * d * w, h / 2 + Math.sin(a) * d * h, 22 + r() * 22, r() * 6.28, 78 + r() * 30);
    }
  }, { alfa: true, repetir: false });
}

export function texturaBanderaAragon(scene) {
  return lienzo(scene, 'aragon', 256, 170, (c, w, h) => {
    const franja = h / 9;
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i % 2 ? '#d52b1e' : '#fcdd09';
      c.fillRect(0, i * franja, w, franja + 1);
    }
  }, { repetir: false });
}

export function texturaPizarra(scene) {
  return lienzo(scene, 'pizarra', 256, 384, (c, w, h) => {
    c.fillStyle = '#6b4a2f';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1f2a24';
    c.fillRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#f4f1e8';
    c.textAlign = 'center';
    c.font = 'bold 34px sans-serif';
    c.fillText('MENÚ', w / 2, 74);
    c.font = '24px sans-serif';
    c.fillText('del día', w / 2, 106);
    c.font = '20px sans-serif';
    ['Migas', 'Ternasco', 'Borrajas', 'Adoquín'].forEach((p, i) => c.fillText(p, w / 2, 170 + i * 40));
    c.font = 'bold 30px sans-serif';
    c.fillText('14 €', w / 2, 340);
  }, { repetir: false });
}

export function texturaPeriodico(scene) {
  return lienzo(scene, 'periodico', 128, 176, (c, w, h) => {
    c.fillStyle = '#ece8de';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#222';
    c.font = 'bold 15px serif';
    c.fillText('HERALDO', 10, 22);
    c.fillStyle = '#8a8a8a';
    for (let y = 36; y < h - 8; y += 7) c.fillRect(10, y, y % 21 ? w - 20 : 60, 3);
  }, { repetir: false });
}

export function texturaPunto(scene) {
  return lienzo(scene, 'punto', 64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }, { alfa: true, repetir: false });
}
