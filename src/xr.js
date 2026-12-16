import { Quaternion, Vector3, WebXRState } from '@babylonjs/core';

/**
 * Realidad virtual inmersiva con teletransporte por la plaza.
 * Babylon añade el botón de entrada solo si el navegador soporta immersive-vr
 * (Quest Browser, Chrome con visor, Wolvic…). WebXR exige HTTPS o localhost.
 */
export async function iniciarXR(scene, suelos) {
  if (!navigator.xr) return null;
  const soportado = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  if (!soportado) return null;

  const xr = await scene.createDefaultXRExperienceAsync({
    floorMeshes: suelos,
    optionalFeatures: true, // seguimiento de manos y capas si el visor lo permite
  });

  // Aparece en el borde sur de la terraza, mirando a la basílica.
  xr.baseExperience.onInitialXRPoseSetObservable.add((camara) => {
    camara.position.set(0, camara.realWorldHeight || 1.7, -24.5);
    camara.rotationQuaternion = Quaternion.FromEulerVector(new Vector3(0, 0, 0));
  });

  xr.baseExperience.onStateChangedObservable.add((estado) => {
    document.body.classList.toggle('en-xr', estado === WebXRState.IN_XR);
  });
  return xr;
}
