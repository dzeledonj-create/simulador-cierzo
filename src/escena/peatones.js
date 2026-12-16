import {
  Color3, Mesh, MeshBuilder, PhysicsAggregate, PhysicsMotionType, PhysicsShapeType, Quaternion,
  StandardMaterial, TransformNode, Vector3,
} from '@babylonjs/core';
import { FUENTE } from './plaza.js';

// Peatones animados por código. Se inclinan contra el viento, caminan más lento
// de cara al cierzo, se sujetan el sombrero y corren detrás de él si se les vuela.

const ZONA = { xMin: -24, xMax: 24, zMin: -6, zMax: 21 };
const ARRIBA = new Vector3(0, 1, 0);
const tmp = { v: new Vector3(), q: new Quaternion(), objetivo: new Vector3() };

function mat(scene, nombre, color) {
  const m = new StandardMaterial(nombre, scene);
  m.diffuseColor = color;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  return m;
}

const ROPA = [[0.2, 0.25, 0.45], [0.55, 0.15, 0.15], [0.25, 0.4, 0.25], [0.35, 0.3, 0.25], [0.6, 0.5, 0.2], [0.15, 0.15, 0.17], [0.5, 0.45, 0.55]];
const PIEL = [[0.93, 0.78, 0.65], [0.8, 0.6, 0.45], [0.55, 0.38, 0.26], [0.98, 0.85, 0.74]];
const SOMBREROS = [[0.15, 0.12, 0.1], [0.55, 0.42, 0.25], [0.6, 0.12, 0.12], [0.2, 0.25, 0.4]];

function puntoAleatorio(out) {
  do {
    out.set(ZONA.xMin + Math.random() * (ZONA.xMax - ZONA.xMin), 0, ZONA.zMin + Math.random() * (ZONA.zMax - ZONA.zMin));
  } while (Math.hypot(out.x - FUENTE.x, out.z - FUENTE.z) < 6);
  return out;
}

export function crearPeatones({ scene, sombras, arrastre, registro, cantidad = 14 }) {
  const mRopa = ROPA.map((c, i) => mat(scene, `mRopa${i}`, new Color3(...c)));
  const mPiel = PIEL.map((c, i) => mat(scene, `mPiel${i}`, new Color3(...c)));
  const mPantalon = mat(scene, 'mPantalon', new Color3(0.18, 0.2, 0.26));
  const mSombrero = SOMBREROS.map((c, i) => mat(scene, `mSombrero${i}`, new Color3(...c)));
  const peatones = [];

  function crearSombrero(i) {
    const ala = MeshBuilder.CreateCylinder('ala', { diameter: 0.38, height: 0.015, tessellation: 20 }, scene);
    const copa = MeshBuilder.CreateCylinder('copa', { diameterTop: 0.17, diameterBottom: 0.21, height: 0.12, tessellation: 16 }, scene);
    copa.position.y = 0.065;
    const s = Mesh.MergeMeshes([ala, copa], true);
    s.name = `Sombrero-${i}`;
    s.material = mSombrero[i % mSombrero.length];
    return s;
  }

  for (let i = 0; i < cantidad; i++) {
    const raiz = new TransformNode(`peaton${i}`, scene);
    const inclinacion = new TransformNode('inclinacion', scene);
    inclinacion.parent = raiz;
    inclinacion.rotationQuaternion = Quaternion.Identity();
    const cuerpo = new TransformNode('cuerpo', scene);
    cuerpo.parent = inclinacion;

    const escala = 0.9 + Math.random() * 0.2;
    cuerpo.scaling.setAll(escala);
    const ropa = mRopa[i % mRopa.length];
    const piel = mPiel[i % mPiel.length];
    const mallas = [];
    const parte = (m, padre, material) => { m.parent = padre; m.material = material; m.isPickable = false; mallas.push(m); return m; };

    const torso = parte(MeshBuilder.CreateCapsule('torso', { height: 0.68, radius: 0.17 }, scene), cuerpo, ropa);
    torso.position.y = 1.22;
    torso.scaling.set(1.15, 1, 0.8);
    const cabeza = parte(MeshBuilder.CreateSphere('cabeza', { diameter: 0.24, segments: 12 }, scene), cuerpo, piel);
    cabeza.position.y = 1.68;

    const pierna = (lado) => {
      const pivote = new TransformNode('cadera', scene);
      pivote.parent = cuerpo;
      pivote.position.set(lado * 0.09, 0.92, 0);
      const p = parte(MeshBuilder.CreateCapsule('pierna', { height: 0.9, radius: 0.065 }, scene), pivote, mPantalon);
      p.position.y = -0.45;
      return pivote;
    };
    const brazo = (lado) => {
      const pivote = new TransformNode('hombro', scene);
      pivote.parent = cuerpo;
      pivote.position.set(lado * 0.23, 1.47, 0);
      const b = parte(MeshBuilder.CreateCapsule('brazo', { height: 0.62, radius: 0.05 }, scene), pivote, ropa);
      b.position.y = -0.29;
      return pivote;
    };
    const piernas = [pierna(-1), pierna(1)];
    const brazos = [brazo(-1), brazo(1)];
    mallas.forEach((m) => sombras.addShadowCaster(m));

    // Colisionador cinemático: empuja sillas y mesas al pasar.
    const colision = MeshBuilder.CreateCapsule(`colPeaton${i}`, { height: 1.75 * escala, radius: 0.25 }, scene);
    colision.isVisible = false;
    colision.isPickable = false;
    const agg = new PhysicsAggregate(colision, PhysicsShapeType.CAPSULE, { mass: 70, friction: 0.5 }, scene);
    agg.body.setMotionType(PhysicsMotionType.ANIMATED);
    agg.body.disablePreStep = false;

    const p = {
      raiz, inclinacion, cuerpo, cabeza, piernas, brazos, colision,
      objetivo: puntoAleatorio(new Vector3()),
      rumbo: Math.random() * Math.PI * 2,
      fase: Math.random() * 10,
      ritmo: 1.15 + Math.random() * 0.35,
      inclinado: 0,
      estado: 'paseo',
      tiempoPersecucion: 0,
      sombrero: null,
    };
    puntoAleatorio(raiz.position);
    if (i % 3 !== 2) ponerSombrero(p, crearSombrero(i));
    peatones.push(p);
  }

  function ponerSombrero(p, malla) {
    const s = p.sombrero ?? { malla, umbral: 8 + Math.random() * 5 };
    s.malla = malla;
    s.estado = 'puesto';
    malla.parent = p.cabeza;
    malla.rotationQuaternion = null;
    malla.position.set(0, 0.1, 0);
    malla.rotation.set(-0.08, 0, 0);
    malla.isPickable = true;
    sombras.addShadowCaster(malla);
    s.entrada = { mesh: malla, alPulsar: () => soltarSombrero(p, 4) };
    registro.alta(malla, s.entrada);
    p.sombrero = s;
  }

  function soltarSombrero(p, empujon = 0) {
    const s = p.sombrero;
    if (!s || s.estado !== 'puesto') return;
    registro.baja(s.malla);
    s.malla.setParent(null);
    s.agg = new PhysicsAggregate(s.malla, PhysicsShapeType.CYLINDER, { mass: 0.12, friction: 0.6, restitution: 0.2 }, scene);
    s.agg.body.setAngularDamping(0.6);
    s.agg.body.setLinearVelocity(new Vector3(Math.sin(p.rumbo) * 1.2, 1.8 + empujon * 0.4, Math.cos(p.rumbo) * 1.2));
    s.cfg = arrastre.registrar({
      body: s.agg.body, mesh: s.malla, masa: 0.12, tipo: 'placa', area: 0.09, cn: 1.1, cf: 0.55,
      normalLocal: new Vector3(0, 1, 0), aleteo: 0.0004,
    });
    s.entrada = { mesh: s.malla, body: s.agg.body, masa: 0.12 };
    registro.alta(s.malla, s.entrada);
    s.estado = 'volando';
    p.estado = 'persigue';
    p.tiempoPersecucion = 0;
  }

  function recogerSombrero(p) {
    const s = p.sombrero;
    arrastre.quitar(s.cfg);
    registro.baja(s.malla);
    s.agg.dispose();
    s.agg = null;
    ponerSombrero(p, s.malla);
    p.estado = 'paseo';
  }

  function actualizar(dt, viento) {
    for (const p of peatones) {
      const pos = p.raiz.position;
      const vCabeza = viento.velocidadEn(pos.x, 1.7, pos.z);
      const vCuerpo = vCabeza * 0.92;
      const d = viento.dir;
      const s = p.sombrero;

      // ¿Se vuela el sombrero?
      if (s?.estado === 'puesto' && vCabeza > s.umbral && Math.random() < dt * 0.9) soltarSombrero(p);

      // Destino
      let velocidadBase = p.ritmo;
      if (p.estado === 'persigue') {
        const sp = s.malla.getAbsolutePosition();
        p.objetivo.set(sp.x, 0, sp.z);
        velocidadBase = 2.6;
        p.tiempoPersecucion += dt;
        s.agg.body.getLinearVelocityToRef(tmp.v);
        const lejos = Math.abs(sp.x) > 60 || Math.abs(sp.z) > 60 || sp.y < -2;
        if (Math.hypot(sp.x - pos.x, sp.z - pos.z) < 0.7 && sp.y < 1.2 && tmp.v.length() < 2.5) {
          recogerSombrero(p);
        } else if (p.tiempoPersecucion > 25 || lejos) {
          // Se rinde; el sombrero aparece de nuevo en la cabeza al rato (se compra otro).
          arrastre.quitar(s.cfg);
          registro.baja(s.malla);
          sombras.removeShadowCaster(s.malla);
          s.agg.dispose();
          s.malla.dispose();
          s.estado = 'perdido';
          s.reponer = 20;
          p.estado = 'paseo';
        }
      } else if (Math.hypot(p.objetivo.x - pos.x, p.objetivo.z - pos.z) < 0.8) {
        puntoAleatorio(p.objetivo);
      }
      if (s?.estado === 'perdido' && (s.reponer -= dt) <= 0) ponerSombrero(p, crearSombrero(peatones.indexOf(p)));

      // Rumbo suavizado hacia el destino, rodeando la fuente.
      let dx = p.objetivo.x - pos.x, dz = p.objetivo.z - pos.z;
      const fx = pos.x - FUENTE.x, fz = pos.z - FUENTE.z, df = Math.hypot(fx, fz);
      if (df < 6) { dx += (fx / df) * (6 - df) * 3; dz += (fz / df) * (6 - df) * 3; }
      const deseado = Math.atan2(dx, dz);
      let giro = deseado - p.rumbo;
      giro = Math.atan2(Math.sin(giro), Math.cos(giro));
      p.rumbo += giro * Math.min(1, dt * 3);
      const hx = Math.sin(p.rumbo), hz = Math.cos(p.rumbo);

      // De cara al viento se avanza menos; con viento de espalda, algo más.
      const aFavor = hx * d.x + hz * d.z;
      const velocidad = Math.max(0.25, velocidadBase * (1 + aFavor * Math.min(vCuerpo, 24) / 34));
      pos.x += hx * velocidad * dt;
      pos.z += hz * velocidad * dt;
      // Las rachas fuertes desplazan a la gente hacia sotavento.
      const empuje = Math.max(0, vCuerpo - 13) * 0.06;
      pos.x += d.x * empuje * dt;
      pos.z += d.z * empuje * dt;
      pos.x = Math.min(29, Math.max(-25, pos.x));
      pos.z = Math.min(23, Math.max(-23, pos.z));

      p.cuerpo.rotation.y = p.rumbo;

      // Inclinación contra el viento, con tambaleo en las rachas.
      const objetivo = Math.min(0.42, 0.0011 * vCuerpo * vCuerpo) * (p.estado === 'persigue' ? 0.6 : 1);
      p.inclinado += (objetivo - p.inclinado) * Math.min(1, dt * 2.5);
      const tambaleo = Math.sin(viento.t * 7 + p.fase) * Math.max(0, vCuerpo - 9) * 0.004;
      const a = p.inclinado + tambaleo;
      tmp.objetivo.set(-d.x * Math.sin(a), Math.cos(a), -d.z * Math.sin(a));
      Quaternion.FromUnitVectorsToRef(ARRIBA, tmp.objetivo, p.inclinacion.rotationQuaternion);

      // Pasos y brazos
      p.fase += dt * velocidad * 5.2;
      const paso = Math.sin(p.fase) * Math.min(0.6, 0.25 + velocidad * 0.2);
      p.piernas[0].rotation.x = paso;
      p.piernas[1].rotation.x = -paso;
      p.brazos[0].rotation.x = -paso * 0.8;
      const sujeta = s?.estado === 'puesto' && vCabeza > s.umbral * 0.7;
      const brazoDer = sujeta ? -2.75 : paso * 0.8;
      p.brazos[1].rotation.x += (brazoDer - p.brazos[1].rotation.x) * Math.min(1, dt * 8);
      p.brazos[1].rotation.z = sujeta ? 0.35 : 0;

      p.colision.position.set(pos.x, 0.9, pos.z);
    }
  }

  function reiniciarSombreros() {
    peatones.forEach((p, i) => {
      const s = p.sombrero;
      if (!s || s.estado === 'puesto') return;
      if (s.estado === 'volando') {
        arrastre.quitar(s.cfg);
        registro.baja(s.malla);
        s.agg.dispose();
        s.agg = null;
        ponerSombrero(p, s.malla);
      } else {
        ponerSombrero(p, crearSombrero(i));
      }
      p.estado = 'paseo';
    });
  }

  return { actualizar, reiniciarSombreros, peatones };
}
