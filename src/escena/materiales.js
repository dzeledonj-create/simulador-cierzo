import { Color3, PBRMaterial } from '@babylonjs/core';

/**
 * Material físico (PBR) común a toda la escena.
 * Los colores se escriben como en un editor (sRGB) y se pasan a espacio lineal.
 * @param {object} o
 * @param {Color3} [o.color] color base (multiplica la textura)
 * @param {import('@babylonjs/core').BaseTexture} [o.textura] textura de color
 * @param {{color, relieve, rm}} [o.mapas] juego de texturas de `texturas.js` (color, normales, rugosidad)
 * @param {number} [o.relieve] intensidad del mapa de normales
 * @param {[number, number]} [o.escala] repeticiones de las texturas en u y v
 * @param {number} [o.rugosidad] 0 = espejo, 1 = mate (multiplica el mapa si lo hay)
 * @param {number} [o.metal] 0 = dieléctrico, 1 = metal
 * @param {number} [o.alfa] opacidad; por debajo de 1 se mezcla con el fondo
 * @param {Color3} [o.emisivo] luz propia
 * @param {boolean} [o.dobleCara] se ve por las dos caras (lonas, papel)
 */
export function materialPBR(scene, nombre, {
  color = Color3.White(), textura, mapas, relieve = 1, escala, rugosidad, metal = 0, alfa = 1, emisivo, dobleCara = false,
} = {}) {
  const m = new PBRMaterial(nombre, scene);
  m.albedoColor = color.toLinearSpace();
  m.albedoTexture = textura ?? mapas?.color ?? null;
  if (mapas?.relieve) {
    m.bumpTexture = mapas.relieve;
    m.bumpTexture.level = relieve;
  }
  if (mapas?.rm) {
    m.metallicTexture = mapas.rm;
    m.useRoughnessFromMetallicTextureGreen = true;
    m.useMetallnessFromMetallicTextureBlue = true;
    m.useAmbientOcclusionFromMetallicTextureRed = false;
  }
  m.metallic = metal;
  m.roughness = rugosidad ?? (mapas?.rm ? 1 : 0.8);
  m.alpha = alfa;
  if (emisivo) m.emissiveColor = emisivo.toLinearSpace();
  if (dobleCara) {
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
  }
  if (escala) {
    for (const t of [m.albedoTexture, m.bumpTexture, m.metallicTexture]) {
      if (t) { t.uScale = escala[0]; t.vScale = escala[1]; }
    }
  }
  return m;
}
