import { DynamicTexture, Texture } from '@babylonjs/core';

// Texturas dibujadas en canvas: el proyecto no necesita descargar imágenes.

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

function aleatorio(semilla) {
  let s = semilla;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export function texturaAdoquin(scene) {
  return lienzo(scene, 'adoquin', 512, 512, (c, w, h) => {
    const r = aleatorio(7);
    c.fillStyle = '#9d9284';
    c.fillRect(0, 0, w, h);
    const n = 8, t = w / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const l = 175 + Math.floor(r() * 30);
        c.fillStyle = `rgb(${l} ${l - 8} ${l - 22})`;
        c.fillRect(x * t + 3, y * t + 3, t - 6, t - 6);
      }
    }
  });
}

export function texturaAsfalto(scene) {
  return lienzo(scene, 'asfalto', 256, 256, (c, w, h) => {
    const r = aleatorio(3);
    c.fillStyle = '#55585c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      const l = 70 + Math.floor(r() * 40);
      c.fillStyle = `rgb(${l} ${l} ${l})`;
      c.fillRect(r() * w, r() * h, 2, 2);
    }
  });
}

/** Fachada con ventanas y balcones; una celda = una planta y un vano. */
export function texturaFachada(scene, pared, semilla) {
  return lienzo(scene, `fachada-${semilla}`, 256, 256, (c, w, h) => {
    const r = aleatorio(semilla);
    c.fillStyle = pared;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgb(255 255 255 / 0.08)';
    c.fillRect(0, h - 14, w, 6);
    const abierta = r() > 0.5;
    c.fillStyle = abierta ? '#2c3440' : '#3d4b5c';
    c.fillRect(78, 50, 100, 150);
    c.fillStyle = '#d9d2c3';
    c.fillRect(70, 42, 116, 10);
    c.strokeStyle = '#1f242b';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(60, 200); c.lineTo(196, 200);
    for (let x = 64; x <= 192; x += 16) { c.moveTo(x, 200); c.lineTo(x, 168); }
    c.moveTo(60, 168); c.lineTo(196, 168);
    c.stroke();
    if (!abierta) {
      c.fillStyle = r() > 0.5 ? '#2f6b3f' : '#7b3b2a';
      c.fillRect(82, 54, 44, 140);
      c.fillRect(130, 54, 44, 140);
    }
  });
}

/** Tejas vidriadas de las cúpulas del Pilar: verde, amarillo, azul y blanco. */
export function texturaTejas(scene) {
  return lienzo(scene, 'tejas', 256, 256, (c, w, h) => {
    const colores = ['#2f7d4b', '#e8c13a', '#2b5d9c', '#f1efe8'];
    const t = 32;
    for (let y = 0; y < h / t; y++) {
      for (let x = 0; x < w / t; x++) {
        c.fillStyle = colores[(x + y * 2) % 4];
        c.beginPath();
        c.moveTo(x * t + t / 2, y * t);
        c.lineTo(x * t + t, y * t + t / 2);
        c.lineTo(x * t + t / 2, y * t + t);
        c.lineTo(x * t, y * t + t / 2);
        c.fill();
      }
    }
  });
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
