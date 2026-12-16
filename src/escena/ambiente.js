import {
  Color3, Color4, ImageProcessingConfiguration, MeshBuilder, ReflectionProbe, RenderTargetTexture,
  SSAO2RenderingPipeline,
} from '@babylonjs/core';
import { SkyMaterial } from '@babylonjs/materials/sky/skyMaterial.js';

// Cielo, reflejos del entorno, tono de imagen y oclusión ambiental.
// En móviles y visores se omiten los efectos caros. Se puede forzar con ?calidad=alta|baja.

const forzada = new URLSearchParams(location.search).get('calidad');
const ligero = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|OculusBrowser|Quest/i.test(navigator.userAgent);
export const CALIDAD_ALTA = forzada ? forzada === 'alta' : !ligero;

/** Cielo físico (Preetham) con el sol donde está la luz direccional, usado también como entorno de reflejos. */
export function crearCielo(scene, sol) {
  const cielo = new SkyMaterial('mCielo', scene);
  cielo.backFaceCulling = false;
  cielo.useSunPosition = true;
  cielo.sunPosition = sol.direction.scale(-100);
  // Día de cierzo: aire seco y limpio, cielo azul intenso.
  cielo.turbidity = 3;
  cielo.rayleigh = 1.6;
  cielo.mieCoefficient = 0.004;
  cielo.mieDirectionalG = 0.85;
  cielo.luminance = 1;

  const boveda = MeshBuilder.CreateBox('boveda', { size: 1000 }, scene);
  boveda.material = cielo;
  boveda.infiniteDistance = true;
  boveda.applyFog = false;
  boveda.isPickable = false;

  // El cielo se captura una sola vez en un cubemap que sirve de entorno a los materiales PBR.
  const sonda = new ReflectionProbe('sondaCielo', 256, scene, true, true);
  sonda.renderList.push(boveda);
  sonda.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  sonda.cubeTexture.gammaSpace = true; // el material del cielo ya escribe color de pantalla
  scene.environmentTexture = sonda.cubeTexture;
  scene.environmentIntensity = 0.7;

  scene.clearColor = new Color4(0.72, 0.8, 0.88, 1);
  scene.fogColor = new Color3(0.74, 0.81, 0.89);

  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.0;
  ip.contrast = 1.1;

  return boveda;
}

/** Oclusión ambiental en pantalla para la cámara de escritorio. La cámara de RV no la usa. */
export function crearPostproceso(scene, camara) {
  if (!CALIDAD_ALTA || !SSAO2RenderingPipeline.IsSupported) return null;
  const ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camara], true);
  ssao.radius = 1.2;
  ssao.totalStrength = 1.1;
  ssao.base = 0.15;
  ssao.samples = 16;
  ssao.maxZ = 120;
  ssao.minZAspect = 0.5;
  ssao.expensiveBlur = true;
  ssao.textureSamples = 4; // MSAA: al haber postproceso se pierde el antialiasing del lienzo
  return ssao;
}
