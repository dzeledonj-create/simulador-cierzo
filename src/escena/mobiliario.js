import {
  Color3, LockConstraint, Mesh, MeshBuilder, PhysicsAggregate, PhysicsBody, PhysicsMotionType,
  PhysicsShapeContainer, PhysicsShapeCylinder, PhysicsShapeType, Vector3,
} from '@babylonjs/core';
import { materialPBR } from './materiales.js';
import { texturaPeriodico, texturaPizarra } from './texturas.js';

// Terraza en la mitad sur de la plaza. Todo es dinámico y recibe viento.
// Masas y áreas aproximadas a objetos reales:
//   silla de plástico 3,5 kg · mesa de aluminio 9 kg · sombrilla 7 kg sobre base de 30 kg
//   vaso 30 g · periódico 15 g · pizarra de menú 5 kg

const MESAS = [];
for (let fila = 0; fila < 2; fila++) {
  for (let col = 0; col < 5; col++) {
    MESAS.push(new Vector3(-20 + col * 8 + (fila % 2) * 2, 0, -18 + fila * 6));
  }
}
const SOMBRILLAS = [new Vector3(-16, 0, -15), new Vector3(-6, 0, -15), new Vector3(4, 0, -15), new Vector3(14, 0, -15), new Vector3(-11, 0, -9.5), new Vector3(9, 0, -9.5)];
const PIZARRAS = [new Vector3(-24, 0, -10), new Vector3(0, 0, -7.5), new Vector3(22, 0, -11)];

const mat = (scene, nombre, color, opciones = {}) => materialPBR(scene, nombre, { color, rugosidad: 0.5, ...opciones });

function unir(nombre, partes) {
  const m = Mesh.MergeMeshes(partes, true, true, undefined, false, true);
  m.name = nombre;
  return m;
}

function crearPlantillas(scene) {
  const p = {};

  // Silla: origen en el suelo, respaldo hacia +Z.
  const sillaColores = [new Color3(0.93, 0.93, 0.9), new Color3(0.2, 0.45, 0.3), new Color3(0.72, 0.15, 0.12)];
  p.sillas = sillaColores.map((c, i) => {
    const m = mat(scene, `mSilla${i}`, c);
    const partes = [];
    const asiento = MeshBuilder.CreateBox('a', { width: 0.44, depth: 0.44, height: 0.04 }, scene);
    asiento.position.y = 0.45;
    partes.push(asiento);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => {
      const pata = MeshBuilder.CreateBox('p', { width: 0.035, depth: 0.035, height: 0.45 }, scene);
      pata.position.set(x * 0.19, 0.225, z * 0.19);
      partes.push(pata);
    });
    const respaldo = MeshBuilder.CreateBox('r', { width: 0.44, depth: 0.035, height: 0.42 }, scene);
    respaldo.position.set(0, 0.68, 0.205);
    partes.push(respaldo);
    partes.forEach((x) => { x.material = m; });
    const s = unir(`plantillaSilla${i}`, partes);
    s.setEnabled(false);
    return s;
  });

  const mAlu = mat(scene, 'mAluminio', new Color3(0.8, 0.81, 0.83), { metal: 1, rugosidad: 0.35 });
  {
    const tapa = MeshBuilder.CreateCylinder('t', { diameter: 0.7, height: 0.03, tessellation: 24 }, scene);
    tapa.position.y = 0.735;
    const pie = MeshBuilder.CreateCylinder('pie', { diameter: 0.05, height: 0.72 }, scene);
    pie.position.y = 0.36;
    const base = MeshBuilder.CreateCylinder('b', { diameter: 0.46, height: 0.03, tessellation: 20 }, scene);
    base.position.y = 0.015;
    [tapa, pie, base].forEach((x) => { x.material = mAlu; });
    p.mesa = unir('plantillaMesa', [tapa, pie, base]);
    p.mesa.setEnabled(false);
  }

  {
    const v = MeshBuilder.CreateCylinder('plantillaVaso', { diameterTop: 0.08, diameterBottom: 0.06, height: 0.11, tessellation: 12 }, scene);
    v.material = mat(scene, 'mVaso', new Color3(0.95, 0.75, 0.25), { alfa: 0.75, rugosidad: 0.08 });
    p.vaso = v;
    v.setEnabled(false);
  }

  // Sombrilla: origen en la punta inferior del mástil.
  const lonas = [new Color3(0.95, 0.92, 0.82), new Color3(0.78, 0.18, 0.14), new Color3(0.15, 0.38, 0.6)];
  p.sombrillas = lonas.map((c, i) => {
    const palo = MeshBuilder.CreateCylinder('palo', { diameter: 0.05, height: 2.35 }, scene);
    palo.position.y = 1.175;
    palo.material = mat(scene, `mPalo${i}`, new Color3(0.45, 0.33, 0.22), { rugosidad: 0.65 });
    const lona = MeshBuilder.CreateCylinder('lona', { diameterTop: 0.04, diameterBottom: 2.6, height: 0.45, tessellation: 8 }, scene);
    lona.position.y = 2.15;
    lona.material = mat(scene, `mLona${i}`, c, { rugosidad: 0.9, dobleCara: true });
    const s = unir(`plantillaSombrilla${i}`, [palo, lona]);
    s.setEnabled(false);
    return s;
  });
  {
    const b = MeshBuilder.CreateCylinder('plantillaBase', { diameter: 0.55, height: 0.12, tessellation: 20 }, scene);
    b.material = mat(scene, 'mBase', new Color3(0.2, 0.2, 0.22), { rugosidad: 0.8 });
    p.base = b;
    b.setEnabled(false);
  }

  // Pizarra de caballete: dos tableros inclinados (forma de A).
  {
    const m = mat(scene, 'mPizarra', new Color3(1, 1, 1), { textura: texturaPizarra(scene), rugosidad: 0.85 });
    const a = MeshBuilder.CreateBox('pa', { width: 0.6, height: 0.95, depth: 0.03 }, scene);
    a.position.set(0, 0.46, -0.1);
    a.rotation.x = -0.21;
    const b = a.clone('pb');
    b.position.z = 0.1;
    b.rotation.x = 0.21;
    a.material = m; b.material = m;
    p.pizarra = unir('plantillaPizarra', [a, b]);
    p.pizarra.setEnabled(false);
  }

  {
    const m = mat(scene, 'mPeriodico', new Color3(1, 1, 1), { textura: texturaPeriodico(scene), rugosidad: 0.95, dobleCara: true });
    const h = MeshBuilder.CreateBox('plantillaPapel', { width: 0.22, height: 0.008, depth: 0.3 }, scene);
    h.material = m;
    p.papel = h;
    h.setEnabled(false);
  }
  return p;
}

/**
 * @param {object} ctx
 * @param {import('@babylonjs/core').Scene} ctx.scene
 * @param {import('@babylonjs/core').ShadowGenerator} ctx.sombras
 * @param {import('../fisica/arrastre.js').SistemaArrastre} ctx.arrastre
 * @param {import('../interaccion.js').Registro} ctx.registro
 */
export function crearMobiliario({ scene, sombras, arrastre, registro }) {
  const plantillas = crearPlantillas(scene);
  let objetos = [];
  let n = 0;

  function alta(plantilla, posicion, rotY, fisica, viento) {
    const m = plantilla.clone(`${plantilla.name.replace('plantilla', '')}-${n++}`);
    m.setEnabled(true);
    m.position.copyFrom(posicion);
    m.rotation.set(0, rotY, 0);
    m.receiveShadows = true;
    m.computeWorldMatrix(true);
    sombras.addShadowCaster(m);
    const agg = new PhysicsAggregate(m, fisica.forma, { mass: fisica.masa, friction: fisica.friccion ?? 0.55, restitution: fisica.rebote ?? 0.15 }, scene);
    agg.body.setAngularDamping(fisica.amortAngular ?? 0.3);
    agg.body.setLinearDamping(0.02);
    const cfg = arrastre.registrar({ body: agg.body, mesh: m, masa: fisica.masa, ...viento });
    const obj = { mesh: m, agg, cfg, body: agg.body, masa: fisica.masa };
    registro.alta(m, obj);
    objetos.push(obj);
    return obj;
  }

  function crearSombrilla(pos, i) {
    const base = alta(plantillas.base, pos.add(new Vector3(0, 0.06, 0)), 0,
      { forma: PhysicsShapeType.CYLINDER, masa: 30, friccion: 0.9 },
      { area: 0.06, cd: 1 });

    const m = plantillas.sombrillas[i % plantillas.sombrillas.length].clone(`Sombrilla-${n++}`);
    m.setEnabled(true);
    m.position.copyFrom(pos.add(new Vector3(0, 0.12, 0)));
    m.rotation.set(0, Math.random() * Math.PI, 0);
    m.computeWorldMatrix(true);
    sombras.addShadowCaster(m);

    // Forma compuesta: mástil fino + disco de lona. Un casco convexo cubriría
    // todo el cono bajo la lona y empujaría las sillas que hay debajo.
    const forma = new PhysicsShapeContainer(scene);
    forma.addChild(new PhysicsShapeCylinder(new Vector3(0, 0, 0), new Vector3(0, 1.95, 0), 0.03, scene));
    forma.addChild(new PhysicsShapeCylinder(new Vector3(0, 1.95, 0), new Vector3(0, 2.3, 0), 1.25, scene));
    forma.material = { friction: 0.5, restitution: 0.1 };
    const body = new PhysicsBody(m, PhysicsMotionType.DYNAMIC, false, scene);
    body.shape = forma;
    body.setMassProperties({ mass: 7 });
    body.setAngularDamping(0.4);

    const sujecion = new LockConstraint(new Vector3(0, 0.06, 0), new Vector3(0, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 1, 0), scene);
    base.body.addConstraint(body, sujecion);
    sujecion.isCollisionsEnabled = false;

    const obj = { mesh: m, body, masa: 7, forma, sujecion, suelta: false };
    const umbral = 380 + Math.random() * 200; // N; a partir de ahí la lona arranca el mástil
    obj.cfg = arrastre.registrar({
      body, mesh: m, masa: 7, tipo: 'placa', area: Math.PI * 1.25 * 1.25, cn: 1.15, cf: 0.18,
      normalLocal: new Vector3(0, 1, 0), puntoLocal: new Vector3(0, 2.12, 0),
      alFuerza: (f) => {
        if (!obj.suelta && f > umbral) {
          obj.suelta = true;
          sujecion.dispose();
        }
      },
    });
    registro.alta(m, obj);
    objetos.push(obj);
  }

  function montar() {
    MESAS.forEach((p, i) => {
      const rot = (i * 0.37) % 0.6;
      // Mesa: de canto apenas ofrece el tablero y el pie; desde arriba, el tablero entero.
      alta(plantillas.mesa, p, rot, { forma: PhysicsShapeType.CONVEX_HULL, masa: 9, friccion: 0.55, rebote: 0.1 },
        { area: 0.15, areaLocal: new Vector3(0.14, 0.38, 0.14), cd: 1.2, puntoLocal: new Vector3(0, 0.6, 0) });
      for (let k = 0; k < 4; k++) {
        const a = rot + (k * Math.PI) / 2;
        const sp = p.add(new Vector3(Math.sin(a) * 0.62, 0.005, Math.cos(a) * 0.62));
        // Silla de plástico sobre granito: μ ≈ 0,45. El respaldo (+Z) es lo que más recibe.
        alta(plantillas.sillas[(i + k) % 3], sp, a, { forma: PhysicsShapeType.CONVEX_HULL, masa: 3.5, friccion: 0.45, rebote: 0.2 },
          { area: 0.3, areaLocal: new Vector3(0.22, 0.24, 0.36), cd: 1.2, puntoLocal: new Vector3(0, 0.6, 0.1) });
      }
      const vasos = 1 + (i % 3);
      for (let k = 0; k < vasos; k++) {
        const vp = p.add(new Vector3((Math.random() - 0.5) * 0.35, 0.81, (Math.random() - 0.5) * 0.35));
        alta(plantillas.vaso, vp, 0, { forma: PhysicsShapeType.CYLINDER, masa: 0.03, friccion: 0.4 }, { area: 0.009, cd: 1 });
      }
    });
    SOMBRILLAS.forEach(crearSombrilla);
    PIZARRAS.forEach((p, i) => alta(plantillas.pizarra, p.add(new Vector3(0, 0.03, 0)), i * 1.1, { forma: PhysicsShapeType.CONVEX_HULL, masa: 5, friccion: 0.6 },
      { tipo: 'placa', area: 0.55, cn: 1.2, cf: 0.1, normalLocal: new Vector3(0, 0, 1), puntoLocal: new Vector3(0, 0.55, 0) }));
    for (let i = 0; i < 36; i++) {
      const sobreMesa = i < MESAS.length;
      const base = sobreMesa ? MESAS[i] : new Vector3(-24 + Math.random() * 48, 0, -20 + Math.random() * 40);
      const pp = base.add(new Vector3((Math.random() - 0.5) * 0.3, sobreMesa ? 0.76 : 0.02, (Math.random() - 0.5) * 0.3));
      alta(plantillas.papel, pp, Math.random() * 6, { forma: PhysicsShapeType.BOX, masa: 0.015, friccion: 0.5, rebote: 0, amortAngular: 1.5 },
        { tipo: 'placa', area: 0.066, cn: 1.25, cf: 0.08, cuerda: 0.3, normalLocal: new Vector3(0, 1, 0), aleteo: 0.00003 });
    }
  }

  function soltarSujecion(o) {
    if (o.sujecion && !o.suelta) { o.suelta = true; o.sujecion.dispose(); }
  }

  function desmontar() {
    // Primero las uniones; después los cuerpos que unían.
    objetos.forEach(soltarSujecion);
    for (const o of objetos) {
      arrastre.quitar(o.cfg);
      registro.baja(o.mesh);
      sombras.removeShadowCaster(o.mesh);
      if (o.agg) o.agg.dispose();
      else { o.body.dispose(); o.forma.dispose(); }
      o.mesh.dispose();
    }
    objetos = [];
  }

  // Los objetos que salen volando más allá de las calles se eliminan.
  function limpiar() {
    objetos = objetos.filter((o) => {
      const p = o.mesh.position;
      if (p.y > -5 && Math.abs(p.x) < 85 && Math.abs(p.z) < 85) return true;
      soltarSujecion(o);
      arrastre.quitar(o.cfg);
      registro.baja(o.mesh);
      sombras.removeShadowCaster(o.mesh);
      (o.agg ?? o.body).dispose();
      o.mesh.dispose();
      return false;
    });
  }

  montar();
  return {
    reiniciar() { desmontar(); montar(); },
    limpiar,
    get objetos() { return objetos; },
  };
}
