import { ArcRotateCamera, Engine, HavokPlugin, Scene, Vector3 } from '@babylonjs/core';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';

import { SonidoViento } from './audio.js';
import { obtenerViento } from './datos/aemet.js';
import { crearPostproceso } from './escena/ambiente.js';
import { crearMobiliario } from './escena/mobiliario.js';
import { crearPeatones } from './escena/peatones.js';
import { crearPlaza } from './escena/plaza.js';
import { SistemaArrastre } from './fisica/arrastre.js';
import { CampoViento } from './fisica/viento.js';
import { Interaccion, Registro } from './interaccion.js';
import { crearHud } from './ui/hud.js';
import { crearPanel3D } from './ui/panel3d.js';
import { iniciarXR } from './xr.js';
import './estilos.css';

const REFRESCO_AEMET = 10 * 60 * 1000;

async function arrancar() {
  const lienzo = document.getElementById('lienzo');
  const motor = new Engine(lienzo, true, { stencil: true }, true);
  const scene = new Scene(motor);

  const havok = await HavokPhysics({ locateFile: () => havokWasm });
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, havok));

  const camara = new ArcRotateCamera('camara', -Math.PI / 2 - 0.35, 0.95, 28, new Vector3(0, 1, -2), scene);
  // La cámara choca con los edificios en vez de atravesarlos.
  camara.checkCollisions = true;
  camara.collisionRadius = new Vector3(0.8, 0.8, 0.8);
  camara.lowerRadiusLimit = 4;
  camara.upperRadiusLimit = 75;
  camara.upperBetaLimit = 1.48;
  camara.wheelDeltaPercentage = 0.02;
  camara.panningSensibility = 120;
  camara.minZ = 0.1;
  camara.attachControl(lienzo, true);

  const viento = new CampoViento();
  const arrastre = new SistemaArrastre(scene, viento);
  const registro = new Registro();
  const plaza = crearPlaza(scene);
  viento.setObstaculos(plaza.obstaculos);
  const ctx = { scene, sombras: plaza.sombras, arrastre, registro };
  const mobiliario = crearMobiliario(ctx);
  const peatones = crearPeatones(ctx);
  crearPostproceso(scene, camara);
  const interaccion = new Interaccion(scene, camara, lienzo, registro);
  const sonido = new SonidoViento();

  const control = (id) => document.getElementById(id);
  const acciones = {
    rafaga: () => viento.lanzarRafaga(),
    reiniciar: () => { mobiliario.reiniciar(); peatones.reiniciarSombreros(); },
    sonido: () => sonido.alternar(),
    actualizar: () => cargarDatos(),
    alternarModo: () => {
      const r = document.querySelector(`input[name="modo"][value="${viento.modo === 'manual' ? 'real' : 'manual'}"]`);
      r.checked = true;
      r.dispatchEvent(new Event('change'));
    },
    /** Sube o baja la velocidad (m/s) desde el panel 3D; pasa a modo manual. */
    ajustar: (delta) => {
      const actual = viento.objetivo;
      if (viento.modo !== 'manual') {
        control('ctl-direccion').value = Math.round(actual.direccion);
        acciones.alternarModo();
      }
      const s = control('ctl-velocidad');
      s.value = Math.round(Math.min(120, Math.max(0, (actual.velocidad + delta) * 3.6)));
      s.dispatchEvent(new Event('input'));
    },
  };

  const hud = crearHud({ viento, acciones });
  const panel = crearPanel3D({ scene, sombras: plaza.sombras, viento, acciones });

  async function cargarDatos() {
    control('estado').textContent = 'Consultando AEMET…';
    const d = await obtenerViento();
    viento.setDatos(d);
    hud.setDatos(d);
    // Valores manuales de partida = última lectura real.
    control('ctl-velocidad').value = Math.round(d.velocidad * 3.6);
    control('ctl-direccion').value = Math.round(d.direccion);
  }
  await cargarDatos();
  setInterval(cargarDatos, REFRESCO_AEMET);

  // Arranca ya con el viento de la lectura, sin rampa desde cero.
  viento.velocidad = viento.objetivo.velocidad;
  viento.racha = viento.objetivo.racha;
  viento.direccion = viento.objetivo.direccion;

  try {
    const xr = await iniciarXR(scene, plaza.suelos);
    if (xr) interaccion.setXR(xr);
  } catch (e) {
    console.warn('WebXR no disponible:', e);
  }

  let limpieza = 0;
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.05, motor.getDeltaTime() / 1000);
    viento.update(dt);
    plaza.actualizar(dt, viento);
    peatones.actualizar(dt, viento);
    panel.actualizar(dt);
    hud.actualizar(dt);
    const cam = scene.activeCamera.globalPosition;
    sonido.actualizar(viento.velocidadEn(cam.x, Math.min(cam.y, 10), cam.z));
    if ((limpieza += dt) > 2) { limpieza = 0; mobiliario.limpiar(); }
  });

  // Acceso desde la consola para depurar (solo en `npm run dev`).
  if (import.meta.env.DEV) window.cierzo = { scene, viento, mobiliario, peatones, interaccion };

  motor.runRenderLoop(() => scene.render());
  window.addEventListener('resize', () => motor.resize());
  document.getElementById('carga').classList.add('carga--fuera');
}

arrancar().catch((e) => {
  console.error(e);
  const carga = document.getElementById('carga');
  carga.classList.remove('carga--fuera');
  carga.querySelector('p').textContent = `No se pudo iniciar el simulador: ${e.message}. Necesitas un navegador con WebGL2 y WebAssembly.`;
});
