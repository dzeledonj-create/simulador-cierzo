import {
  Color3, Mesh, MeshBuilder, PhysicsAggregate, PhysicsMotionType, PhysicsShapeType, Quaternion,
  TransformNode, Vector3,
} from '@babylonjs/core';
import { materialPBR } from './materiales.js';
import { FUENTE } from './plaza.js';

// Peatones animados por código, con esqueleto simple (cadera, rodilla, tobillo, hombro, codo, cuello).
// Caminan con un ciclo de marcha real, se inclinan contra el viento, acortan el paso y abren
// las piernas cuando sopla fuerte, se tapan la cara de cara al cierzo, dan la espalda a las
// rachas más duras, trastabillan cuando una racha les pilla de golpe, se sujetan el sombrero
// y corren detrás de él si se les vuela.

const ZONA = { xMin: -24, xMax: 24, zMin: -6, zMax: 21 };
const ARRIBA = new Vector3(0, 1, 0);
const tmp = { v: new Vector3(), objetivo: new Vector3() };
// Empuje del viento sobre una persona: ½·ρ·Cd·A / (m·g), con Cd·A ≈ 0,85 m² y 70 kg.
const K_INCLINACION = (0.5 * 1.225 * 0.85) / (70 * 9.81);

const mat = (scene, nombre, color, rugosidad = 0.9) => materialPBR(scene, nombre, { color, rugosidad });

const ROPA = [[0.2, 0.25, 0.45], [0.55, 0.15, 0.15], [0.25, 0.4, 0.25], [0.35, 0.3, 0.25], [0.6, 0.5, 0.2], [0.15, 0.15, 0.17], [0.5, 0.45, 0.55]];
const PANTALON = [[0.18, 0.22, 0.34], [0.15, 0.15, 0.16], [0.45, 0.4, 0.32], [0.28, 0.3, 0.33]];
const PIEL = [[0.93, 0.78, 0.65], [0.8, 0.6, 0.45], [0.55, 0.38, 0.26], [0.98, 0.85, 0.74]];
const PELO = [[0.12, 0.09, 0.07], [0.35, 0.24, 0.14], [0.6, 0.6, 0.58], [0.7, 0.55, 0.3]];
const SOMBREROS = [[0.15, 0.12, 0.1], [0.55, 0.42, 0.25], [0.6, 0.12, 0.12], [0.2, 0.25, 0.4]];

function puntoAleatorio(out) {
  do {
    out.set(ZONA.xMin + Math.random() * (ZONA.xMax - ZONA.xMin), 0, ZONA.zMin + Math.random() * (ZONA.zMax - ZONA.zMin));
  } while (Math.hypot(out.x - FUENTE.x, out.z - FUENTE.z) < 6);
  return out;
}

const mezclar = (a, b, t) => a + (b - a) * t;
const acercar = (actual, objetivo, dt, rapidez) => actual + (objetivo - actual) * Math.min(1, dt * rapidez);

export function crearPeatones({ scene, sombras, arrastre, registro, cantidad = 14 }) {
  const mRopa = ROPA.map((c, i) => mat(scene, `mRopa${i}`, new Color3(...c)));
  const mPantalon = PANTALON.map((c, i) => mat(scene, `mPantalon${i}`, new Color3(...c)));
  const mPiel = PIEL.map((c, i) => mat(scene, `mPiel${i}`, new Color3(...c), 0.55));
  const mPelo = PELO.map((c, i) => mat(scene, `mPelo${i}`, new Color3(...c), 0.6));
  const mZapato = mat(scene, 'mZapato', new Color3(0.08, 0.07, 0.07), 0.4);
  const mSombrero = SOMBREROS.map((c, i) => mat(scene, `mSombrero${i}`, new Color3(...c)));
  const peatones = [];

  function crearSombrero(i) {
    const ala = MeshBuilder.CreateCylinder('ala', { diameter: 0.38, height: 0.015, tessellation: 24 }, scene);
    const copa = MeshBuilder.CreateCylinder('copa', { diameterTop: 0.17, diameterBottom: 0.21, height: 0.12, tessellation: 20 }, scene);
    copa.position.y = 0.065;
    const cinta = MeshBuilder.CreateCylinder('cinta', { diameter: 0.212, height: 0.025, tessellation: 20 }, scene);
    cinta.position.y = 0.02;
    const s = Mesh.MergeMeshes([ala, copa, cinta], true);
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
    const pantalon = mPantalon[(i * 3) % mPantalon.length];
    const piel = mPiel[i % mPiel.length];
    const pelo = mPelo[(i * 5) % mPelo.length];
    const conAbrigo = i % 2 === 0;
    const mallas = [];
    const nodo = (nombre, padre, x, y, z) => {
      const n = new TransformNode(nombre, scene);
      n.parent = padre;
      n.position.set(x, y, z);
      return n;
    };
    const parte = (m, padre, material, x = 0, y = 0, z = 0) => {
      m.parent = padre; m.material = material; m.isPickable = false; m.receiveShadows = true;
      m.position.set(x, y, z);
      mallas.push(m);
      return m;
    };
    const capsula = (h, r) => MeshBuilder.CreateCapsule('c', { height: h, radius: r, tessellation: 10, subdivisions: 1 }, scene);

    // Pelvis y tronco
    const pelvis = nodo('pelvis', cuerpo, 0, 0.94, 0);
    const caderas = parte(capsula(0.36, 0.125), pelvis, pantalon, 0, 0.02, 0);
    caderas.rotation.z = Math.PI / 2;
    caderas.scaling.set(1, 1, 0.72);
    const tronco = nodo('tronco', pelvis, 0, 0.05, 0);
    const torso = parte(capsula(0.6, 0.17), tronco, ropa, 0, 0.27, 0);
    torso.scaling.set(1.12, 1, 0.7);
    parte(MeshBuilder.CreateCylinder('cuello', { diameter: 0.09, height: 0.12, tessellation: 10 }, scene), tronco, piel, 0, 0.6, 0);
    const cuello = nodo('nucaNodo', tronco, 0, 0.64, 0);
    const cabeza = parte(MeshBuilder.CreateSphere('cabeza', { diameter: 0.22, segments: 14 }, scene), cuello, piel, 0, 0.1, 0.01);
    cabeza.scaling.set(0.9, 1.06, 1);
    const melena = parte(MeshBuilder.CreateSphere('pelo', { diameter: 0.235, segments: 12, slice: 0.55 }, scene), cabeza, pelo, 0, 0.012, -0.008);
    melena.rotation.x = -0.35;

    let faldon = null;
    if (conAbrigo) {
      // Faldón del abrigo: cuelga de la cintura y ondea con el viento.
      faldon = nodo('faldon', pelvis, 0, 0.06, 0);
      const f = parte(MeshBuilder.CreateCylinder('faldon', { diameterTop: 0.36, diameterBottom: 0.48, height: 0.42, tessellation: 16, cap: Mesh.NO_CAP }, scene), faldon, ropa, 0, -0.21, 0);
      f.scaling.z = 0.72;
    }

    const pierna = (lado) => {
      const cadera = nodo('cadera', pelvis, lado * 0.09, 0, 0);
      parte(capsula(0.48, 0.072), cadera, pantalon, 0, -0.22, 0);
      const rodilla = nodo('rodilla', cadera, 0, -0.45, 0);
      parte(capsula(0.46, 0.058), rodilla, pantalon, 0, -0.21, 0);
      const tobillo = nodo('tobillo', rodilla, 0, -0.43, 0);
      parte(MeshBuilder.CreateBox('pie', { width: 0.095, height: 0.07, depth: 0.25 }, scene), tobillo, mZapato, 0, -0.03, 0.055);
      return { cadera, rodilla, tobillo };
    };
    const brazo = (lado) => {
      const hombro = nodo('hombro', tronco, lado * 0.21, 0.5, 0);
      parte(capsula(0.32, 0.048), hombro, ropa, 0, -0.14, 0);
      const codo = nodo('codo', hombro, 0, -0.28, 0);
      parte(capsula(0.28, 0.04), codo, conAbrigo ? ropa : piel, 0, -0.12, 0);
      parte(MeshBuilder.CreateSphere('mano', { diameter: 0.085, segments: 8 }, scene), codo, piel, 0, -0.27, 0.005);
      return { hombro, codo };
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
      raiz, inclinacion, cuerpo, pelvis, tronco, cuello, cabeza, faldon, piernas, brazos, colision, escala,
      objetivo: puntoAleatorio(new Vector3()),
      rumbo: Math.random() * Math.PI * 2,
      fase: Math.random() * 10,
      ritmo: 1.1 + Math.random() * 0.4,
      inclinado: 0,
      estado: 'paseo',
      tiempoPersecucion: 0,
      espalda: 0,         // segundos que le quedan de espaldas a una racha
      tropiezo: 0,        // segundos de traspié
      ladoTropiezo: 1,
      vPrevia: 0,
      pesos: { sujeta: 0, escudo: 0, espalda: 0, tropiezo: 0, firme: 0 },
      velocidadActual: 0,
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
    malla.position.set(0, 0.085, -0.005);
    malla.rotation.set(-0.08, 0, 0);
    malla.scaling.set(1 / 0.9, 1 / 1.06, 1);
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
    s.malla.scaling.setAll(1);
    s.agg = new PhysicsAggregate(s.malla, PhysicsShapeType.CYLINDER, { mass: 0.12, friction: 0.6, restitution: 0.2 }, scene);
    s.agg.body.setAngularDamping(0.6);
    s.agg.body.setLinearVelocity(new Vector3(Math.sin(p.rumbo) * 1.2, 1.8 + empujon * 0.4, Math.cos(p.rumbo) * 1.2));
    s.cfg = arrastre.registrar({
      body: s.agg.body, mesh: s.malla, masa: 0.12, tipo: 'placa', area: 0.09, cn: 1.1, cf: 0.55, cuerda: 0.38,
      normalLocal: new Vector3(0, 1, 0), aleteo: 0.0003,
    });
    s.entrada = { mesh: s.malla, body: s.agg.body, masa: 0.12 };
    registro.alta(s.malla, s.entrada);
    s.estado = 'volando';
    p.estado = 'persigue';
    p.tiempoPersecucion = 0;
    p.espalda = 0;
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
    if (dt <= 0) return;
    const d = viento.dir;

    // Separación entre peatones para que no se atraviesen.
    for (let a = 0; a < peatones.length; a++) {
      for (let b = a + 1; b < peatones.length; b++) {
        const pa = peatones[a].raiz.position, pb = peatones[b].raiz.position;
        const dx = pb.x - pa.x, dz = pb.z - pa.z, dist = Math.hypot(dx, dz);
        if (dist < 0.85 && dist > 1e-4) {
          const k = ((0.85 - dist) * Math.min(1, dt * 4)) / dist / 2;
          pa.x -= dx * k; pa.z -= dz * k; pb.x += dx * k; pb.z += dz * k;
        }
      }
    }

    for (const p of peatones) {
      const pos = p.raiz.position;
      const vCabeza = viento.velocidadEn(pos.x, 1.7, pos.z);
      const vCuerpo = viento.velocidadEn(pos.x, 1.1, pos.z);
      const s = p.sombrero;
      const fuerte = Math.min(1, Math.max(0, (vCabeza - 8) / 8));

      // ¿Se vuela el sombrero?
      if (s?.estado === 'puesto' && vCabeza > s.umbral && Math.random() < dt * 0.9) soltarSombrero(p);

      // Destino
      let velocidadBase = p.ritmo;
      if (p.estado === 'persigue') {
        const sp = s.malla.getAbsolutePosition();
        p.objetivo.set(sp.x, 0, sp.z);
        velocidadBase = 2.7;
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

      // Rumbo hacia el destino, rodeando la fuente.
      let dx = p.objetivo.x - pos.x, dz = p.objetivo.z - pos.z;
      const fx = pos.x - FUENTE.x, fz = pos.z - FUENTE.z, df = Math.hypot(fx, fz);
      if (df < 6) { dx += (fx / df) * (6 - df) * 3; dz += (fz / df) * (6 - df) * 3; }
      let deseado = Math.atan2(dx, dz);
      const hx0 = Math.sin(p.rumbo), hz0 = Math.cos(p.rumbo);
      const contra = Math.max(0, -(hx0 * d.x + hz0 * d.z)); // 1 = de cara al viento

      // Rachas muy fuertes de cara: se paran y dan la espalda unos segundos.
      if (p.estado === 'paseo' && p.espalda <= 0 && vCabeza > 15 && contra > 0.5 && Math.random() < dt * 0.6) {
        p.espalda = 1.5 + Math.random() * 2;
      }
      if (p.espalda > 0) {
        p.espalda -= dt;
        deseado = Math.atan2(d.x, d.z) + 0.5;
        if (vCabeza < 11) p.espalda = Math.min(p.espalda, 0.4);
      }

      // Traspié cuando la racha llega de golpe.
      const subida = (vCuerpo - p.vPrevia) / dt;
      p.vPrevia = mezclar(p.vPrevia, vCuerpo, Math.min(1, dt * 3));
      if (p.tropiezo <= 0 && vCuerpo > 10 && subida > 3 && Math.random() < dt * 4) {
        p.tropiezo = 0.7;
        p.ladoTropiezo = Math.sign(d.x * Math.cos(p.rumbo) - d.z * Math.sin(p.rumbo)) || 1;
      }
      if (p.tropiezo > 0) p.tropiezo -= dt;

      let giro = deseado - p.rumbo;
      giro = Math.atan2(Math.sin(giro), Math.cos(giro));
      p.rumbo += giro * Math.min(1, dt * (p.espalda > 0 ? 4 : 3));
      const hx = Math.sin(p.rumbo), hz = Math.cos(p.rumbo);

      // De cara al viento se avanza menos; con viento de espalda, algo más.
      const aFavor = hx * d.x + hz * d.z;
      let velocidad = Math.max(0.25, velocidadBase * (1 + aFavor * Math.min(vCuerpo, 24) / 34));
      if (p.espalda > 0) velocidad = 0;
      p.velocidadActual = acercar(p.velocidadActual, velocidad, dt, 4);
      const v = p.velocidadActual;
      pos.x += hx * v * dt;
      pos.z += hz * v * dt;
      // Las rachas fuertes desplazan a la gente hacia sotavento; en un traspié, más.
      const empuje = Math.max(0, vCuerpo - 12) * 0.06 + (p.tropiezo > 0 ? 0.9 * Math.sin((p.tropiezo / 0.7) * Math.PI) : 0);
      pos.x += d.x * empuje * dt;
      pos.z += d.z * empuje * dt;
      pos.x = Math.min(29, Math.max(-25, pos.x));
      pos.z = Math.min(23, Math.max(-23, pos.z));

      p.cuerpo.rotation.y = p.rumbo;

      // Inclinación contra el viento: la que equilibra el empuje del aire con el peso.
      const objetivo = Math.min(0.4, Math.atan(K_INCLINACION * vCuerpo * vCuerpo) * 1.2) * (p.estado === 'persigue' ? 0.6 : 1);
      p.inclinado = acercar(p.inclinado, objetivo, dt, 2.5);
      const tambaleo = Math.sin(viento.t * 7 + p.fase) * Math.max(0, vCuerpo - 9) * 0.003;
      const a = p.inclinado + tambaleo;
      tmp.objetivo.set(-d.x * Math.sin(a), Math.cos(a), -d.z * Math.sin(a));
      Quaternion.FromUnitVectorsToRef(ARRIBA, tmp.objetivo, p.inclinacion.rotationQuaternion);

      // ---- Pesos de las posturas ----
      const w = p.pesos;
      const sujetando = s?.estado === 'puesto' && vCabeza > s.umbral * 0.7;
      w.sujeta = acercar(w.sujeta, sujetando ? 1 : 0, dt, 6);
      w.escudo = acercar(w.escudo, !sujetando && fuerte > 0.5 && contra > 0.6 && p.espalda <= 0 ? 1 : 0, dt, 4);
      w.espalda = acercar(w.espalda, p.espalda > 0 ? 1 : 0, dt, 5);
      w.tropiezo = acercar(w.tropiezo, p.tropiezo > 0 ? 1 : 0, dt, 10);
      w.firme = acercar(w.firme, fuerte, dt, 2);

      // ---- Ciclo de marcha ----
      const paso = 0.68 * p.escala * (1 - 0.3 * w.firme * contra);
      p.fase += dt * (v / (2 * paso)) * Math.PI * 2;
      const A = Math.min(1.3, v / 1.3);
      const f = p.fase;
      const piernas = [f, f + Math.PI];
      piernas.forEach((fi, k) => {
        const leg = p.piernas[k];
        const adelante = 0.42 * A * Math.sin(fi);
        const vuelo = Math.max(0, Math.cos(fi));
        const rodilla = 0.05 + A * (1.05 * vuelo * vuelo + 0.12 * Math.max(0, Math.sin(fi)) * Math.max(0, -Math.cos(fi)));
        const punta = A * (0.35 * Math.max(0, -Math.sin(fi - 0.4)) ** 3 - 0.2 * Math.max(0, Math.sin(fi)) ** 4);
        const lado = k === 0 ? -1 : 1;
        leg.cadera.rotation.x = -adelante + w.firme * 0.05;
        leg.cadera.rotation.z = lado * (0.03 + 0.07 * w.firme) + (lado === p.ladoTropiezo ? 0.25 : 0) * w.tropiezo;
        leg.rodilla.rotation.x = rodilla + w.firme * 0.12;
        leg.tobillo.rotation.x = -(leg.cadera.rotation.x + leg.rodilla.rotation.x) + punta;
      });
      p.pelvis.position.y = 0.94 + 0.022 * A * Math.cos(2 * f) - 0.025 * w.firme;
      p.pelvis.position.x = 0.02 * A * Math.cos(f);
      p.pelvis.rotation.y = 0.1 * A * Math.sin(f);
      p.tronco.rotation.y = -0.13 * A * Math.sin(f);
      p.tronco.rotation.x = 0.04 + 0.06 * A + 0.1 * w.espalda;
      p.cuello.rotation.x = 0.04 * Math.sin(2 * f) + 0.28 * w.firme * contra + 0.3 * w.espalda;

      // Brazos: balanceo opuesto a las piernas, luego las posturas por encima.
      p.brazos.forEach((arm, k) => {
        const lado = k === 0 ? -1 : 1;
        const adelante = -0.35 * A * Math.sin(piernas[k]);
        let hx2 = -adelante, hz2 = lado * 0.07, cx2 = -(0.2 + 0.25 * Math.max(0, adelante));
        // Recoge los brazos al pecho de espaldas a la racha
        hx2 = mezclar(hx2, -0.5, w.espalda); hz2 = mezclar(hz2, -lado * 0.2, w.espalda); cx2 = mezclar(cx2, -1.9, w.espalda);
        // Abre los brazos para no caerse
        hz2 = mezclar(hz2, lado * 0.8, w.tropiezo); cx2 = mezclar(cx2, -0.4, w.tropiezo);
        if (k === 0) {
          // Izquierdo: se tapa la cara con el antebrazo
          hx2 = mezclar(hx2, -1.6, w.escudo); hz2 = mezclar(hz2, 0.35, w.escudo); cx2 = mezclar(cx2, -1.9, w.escudo);
        } else {
          // Derecho: mano en el sombrero
          hx2 = mezclar(hx2, -2.7, w.sujeta); hz2 = mezclar(hz2, -0.3, w.sujeta); cx2 = mezclar(cx2, -1.25, w.sujeta);
        }
        arm.hombro.rotation.x = hx2;
        arm.hombro.rotation.z = hz2;
        arm.codo.rotation.x = cx2;
      });

      // Faldón del abrigo hacia sotavento, con aleteo
      if (p.faldon) {
        const r = p.rumbo;
        const wx = d.x * Math.cos(r) - d.z * Math.sin(r), wz = d.x * Math.sin(r) + d.z * Math.cos(r);
        const amp = Math.min(0.55, 0.0022 * vCuerpo * vCuerpo);
        const aleteo = Math.sin(viento.t * 11 + p.fase * 3) * 0.05 * fuerte;
        p.faldon.rotation.x = -wz * amp + aleteo + 0.12 * A * Math.sin(2 * f) * 0.3;
        p.faldon.rotation.z = wx * amp + aleteo * 0.6;
      }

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
