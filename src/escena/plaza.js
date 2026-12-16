import {
  Color3, Color4, DirectionalLight, HemisphericLight, Mesh, MeshBuilder, ParticleSystem, PBRMaterial,
  PhysicsAggregate, PhysicsShapeType, ShadowGenerator, TransformNode, Vector3, VertexData,
} from '@babylonjs/core';
import { CALIDAD_ALTA, crearCielo } from './ambiente.js';
import { anguloHacia, cajaUV, crearArcada, Geo, instanciar } from './geometria.js';
import { materialPBR } from './materiales.js';
import {
  texturaAdoquin, texturaAsfalto, texturaBanderaAragon, texturaCorteza, texturaFachada, texturaHojas,
  texturaLadrillo, texturaOndas, texturaPunto, texturaSillar, texturaTejas,
} from './texturas.js';

// Plaza inspirada en la del Pilar: basílica al norte, manzanas con soportales al
// este, oeste y sur, fuente en el centro y terraza en la mitad sur.
export const LIMITES = { x: 30, z: 24 };
export const FUENTE = new Vector3(5, 0, 7);

const PB = 4.4;      // altura de la planta baja porticada
const PLANTA = 3.2;  // altura de cada planta alzada
const VANO = 4;      // ancho de un vano de fachada
const FONDO_SOPORTAL = 3;

/** Manzanas: centro, tamaño, plantas alzadas y hacia dónde da la fachada porticada. */
const MANZANAS = [
  { x: -39, z: -14, w: 14, d: 20, plantas: 4, frente: new Vector3(1, 0, 0), color: 0 },
  { x: -39, z: 14, w: 14, d: 20, plantas: 5, frente: new Vector3(1, 0, 0), color: 1 },
  { x: 39, z: -14, w: 14, d: 20, plantas: 5, frente: new Vector3(-1, 0, 0), color: 2 },
  { x: 39, z: 14, w: 14, d: 20, plantas: 4, frente: new Vector3(-1, 0, 0), color: 3 },
  { x: -18, z: -33, w: 28, d: 14, plantas: 4, frente: new Vector3(0, 0, 1), color: 4 },
  { x: 18, z: -33, w: 28, d: 14, plantas: 5, frente: new Vector3(0, 0, 1), color: 5 },
];
const NAVE = { x: 0, z: 34, w: 54, d: 16, h: 17 };

/** Volúmenes que frenan el viento (planta: centro, tamaño, altura; porosidad 0 = macizo). */
export const OBSTACULOS = [
  ...MANZANAS.map((m) => ({ x: m.x, z: m.z, w: m.w, d: m.d, h: PB + m.plantas * PLANTA, porosidad: 0 })),
  { ...NAVE, porosidad: 0 },
  { x: -27, z: 0, w: 5, d: 40, h: 8, porosidad: 0.65 }, // hilera de plátanos
];

const material = (scene, nombre, color, opciones = {}) => materialPBR(scene, nombre, { color, ...opciones });

function estatico(mesh, tipo, scene, extra = {}) {
  mesh.isPickable = false;
  return new PhysicsAggregate(mesh, tipo, { mass: 0, friction: 0.7, restitution: 0.1, ...extra }, scene);
}

/** Colisionador invisible. */
function colisionador(scene, nombre, tipo, opciones, pos, rotY = 0) {
  const m = tipo === PhysicsShapeType.CYLINDER
    ? MeshBuilder.CreateCylinder(nombre, opciones, scene)
    : MeshBuilder.CreateBox(nombre, opciones, scene);
  m.position.copyFrom(pos);
  m.rotation.y = rotY;
  m.isVisible = false;
  estatico(m, tipo, scene);
  return m;
}

export function crearPlaza(scene) {
  scene.fogMode = 2; // FOGMODE_EXP2
  scene.fogDensity = 0.0045;

  // Relleno suave: el grueso de la luz ambiente sale del cielo (entorno PBR).
  const relleno = new HemisphericLight('relleno', new Vector3(0.2, 1, -0.1), scene);
  relleno.intensity = 0.35;
  relleno.diffuse = new Color3(0.8, 0.88, 1);
  relleno.groundColor = new Color3(0.5, 0.45, 0.4); // rebote del suelo de piedra
  relleno.specular = Color3.Black();

  const sol = new DirectionalLight('sol', new Vector3(-0.45, -1, 0.35), scene);
  sol.position = new Vector3(40, 60, -40);
  sol.intensity = 3.2;
  sol.diffuse = new Color3(1, 0.96, 0.88);
  sol.autoUpdateExtends = false;
  sol.orthoLeft = -55; sol.orthoRight = 55; sol.orthoTop = 55; sol.orthoBottom = -55;
  sol.shadowMinZ = 1; sol.shadowMaxZ = 200;

  crearCielo(scene, sol);

  const sombras = new ShadowGenerator(CALIDAD_ALTA ? 4096 : 2048, sol);
  sombras.usePercentageCloserFiltering = true;
  sombras.filteringQuality = CALIDAD_ALTA ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_MEDIUM;
  sombras.bias = 0.0006;
  sombras.normalBias = 0.02;
  const proyecta = (...mallas) => mallas.forEach((m) => { sombras.addShadowCaster(m); m.receiveShadows = true; });

  // ---- Materiales ----
  const mSillar = material(scene, 'mSillar', new Color3(1, 1, 1), { mapas: texturaSillar(scene) });
  const mLadrillo = material(scene, 'mLadrillo', new Color3(1, 1, 1), { mapas: texturaLadrillo(scene) });
  const mTejas = material(scene, 'mTejas', new Color3(1, 1, 1), { mapas: texturaTejas(scene), escala: [10, 5] });
  const mHierro = material(scene, 'mHierro', new Color3(0.1, 0.1, 0.11), { metal: 1, rugosidad: 0.5 });
  const mVidrio = material(scene, 'mVidrio', new Color3(0.05, 0.06, 0.07), { rugosidad: 0.05 });
  const mEscaparate = material(scene, 'mEscaparate', new Color3(0.06, 0.06, 0.06), { rugosidad: 0.04, emisivo: new Color3(0.16, 0.12, 0.08) });
  const mMadera = material(scene, 'mMadera', new Color3(0.28, 0.17, 0.1), { rugosidad: 0.6 });
  const mDorado = material(scene, 'mDorado', new Color3(0.95, 0.78, 0.4), { metal: 1, rugosidad: 0.3 });

  // ---- Suelos ----
  const asfalto = MeshBuilder.CreateGround('asfalto', { width: 180, height: 180 }, scene);
  asfalto.material = material(scene, 'mAsfalto', new Color3(1, 1, 1), { mapas: texturaAsfalto(scene), escala: [45, 45] });
  asfalto.receiveShadows = true;

  // El enlosado entra bajo los soportales.
  const ancho = 2 * (32 + FONDO_SOPORTAL), fondo = 26 + 26 + FONDO_SOPORTAL;
  const suelo = MeshBuilder.CreateGround('plaza', { width: ancho, height: fondo }, scene);
  suelo.position.set(0, 0.01, -FONDO_SOPORTAL / 2);
  suelo.material = material(scene, 'mPlaza', new Color3(1, 1, 1), { mapas: texturaAdoquin(scene), escala: [ancho / 4, fondo / 4], relieve: 1.2 });
  suelo.receiveShadows = true;

  // Un único colisionador plano para todo el suelo.
  const colSuelo = MeshBuilder.CreateBox('colSuelo', { width: 180, depth: 180, height: 1 }, scene);
  colSuelo.position.y = -0.5 + 0.01;
  colSuelo.isVisible = false;
  estatico(colSuelo, PhysicsShapeType.BOX, scene, { friction: 0.75 });

  // ---- Manzanas con soportales ----
  const colores = ['#c9a27a', '#d8c3a0', '#b88b6a', '#e0cfae', '#c4b49a', '#a97f62'];
  const mFachadas = colores.map((c, i) => material(scene, `mFachada${i}`, new Color3(1, 1, 1), { mapas: texturaFachada(scene, c, i + 11), relieve: 1.3 }));
  const balcones = [], escaparates = [];
  const mArcada = material(scene, 'mArcada', new Color3(1, 1, 1), { mapas: texturaSillar(scene) });
  mArcada.backFaceCulling = false; // la malla lleva normales propias en las dos caras

  MANZANAS.forEach((b, n) => {
    const alto = b.plantas * PLANTA;
    const frontal = Math.abs(b.frente.x) > 0 ? b.d : b.w;  // largo de la fachada porticada
    const fondoM = Math.abs(b.frente.x) > 0 ? b.w : b.d;
    const rot = anguloHacia(b.frente);
    const ejeX = new Vector3(Math.cos(rot), 0, -Math.sin(rot)); // a lo largo de la fachada
    const centroFrente = new Vector3(b.x, 0, b.z).addInPlace(b.frente.scale(fondoM / 2));
    const inicio = centroFrente.subtract(ejeX.scale(frontal / 2));

    // Plantas alzadas: un bloque que vuela sobre el soportal
    const alzado = cajaUV(scene, `edificio${n}`, b.w, alto, b.d, [VANO * 2, PLANTA * 2]);
    alzado.position.set(b.x, PB + alto / 2, b.z);
    alzado.material = mFachadas[b.color];
    alzado.checkCollisions = true;
    estatico(alzado, PhysicsShapeType.BOX, scene);
    proyecta(alzado);

    // Planta baja retranqueada
    const wB = b.w - Math.abs(b.frente.x) * FONDO_SOPORTAL, dB = b.d - Math.abs(b.frente.z) * FONDO_SOPORTAL;
    const baja = cajaUV(scene, `bajo${n}`, wB, PB, dB, 2);
    baja.position.set(b.x - b.frente.x * FONDO_SOPORTAL / 2, PB / 2, b.z - b.frente.z * FONDO_SOPORTAL / 2);
    baja.material = mSillar;
    baja.checkCollisions = true;
    estatico(baja, PhysicsShapeType.BOX, scene);
    proyecta(baja);

    // Arcada
    const vanos = Math.round(frontal / VANO);
    const arcada = crearArcada(scene, `arcada${n}`, { vanos, alto: PB });
    arcada.position.copyFrom(inicio);
    arcada.rotation.y = rot;
    arcada.material = mArcada;
    arcada.isPickable = false;
    proyecta(arcada);
    for (let k = 0; k <= vanos; k++) {
      const p = inicio.add(ejeX.scale(k * VANO)).subtract(b.frente.scale(0.3));
      p.y = PB / 2;
      colisionador(scene, `colPilar${n}-${k}`, PhysicsShapeType.BOX, { width: 0.7, height: PB, depth: 0.6 }, p, rot);
    }

    // Cornisa
    const cornisa = cajaUV(scene, `cornisa${n}`, b.w + 0.7, 0.4, b.d + 0.7, 2);
    cornisa.position.set(b.x, PB + alto + 0.2, b.z);
    cornisa.material = mSillar;
    cornisa.isPickable = false;
    proyecta(cornisa);

    // Balcones en cada vano de cada planta y escaparates al fondo del soportal
    for (let k = 0; k < vanos; k++) {
      const c = inicio.add(ejeX.scale((k + 0.5) * VANO));
      for (let f = 0; f < b.plantas; f++) {
        balcones.push({ pos: new Vector3(c.x, PB + f * PLANTA + 0.05, c.z), rotY: rot });
      }
      const e = c.subtract(b.frente.scale(FONDO_SOPORTAL - 0.02));
      escaparates.push({ pos: new Vector3(e.x, 1.6, e.z), rotY: rot });
    }
  });

  // Balcón: losa de piedra y barandilla de forja. Exterior = −Z local.
  {
    const losa = MeshBuilder.CreateBox('losaBalcon', { width: 1.8, height: 0.12, depth: 0.62 }, scene);
    losa.position.set(0, -0.06, -0.31);
    losa.material = mSillar;
    const piezas = [];
    const barra = (w, h, d, x, y, z) => {
      const p = MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, scene);
      p.position.set(x, y, z);
      piezas.push(p);
    };
    barra(1.76, 0.04, 0.05, 0, 0.98, -0.6);
    barra(1.76, 0.03, 0.03, 0, 0.08, -0.6);
    for (const s of [-1, 1]) {
      barra(0.04, 0.04, 0.6, s * 0.86, 0.98, -0.3);
      barra(0.03, 0.03, 0.6, s * 0.86, 0.08, -0.3);
    }
    for (let i = 0; i <= 16; i++) barra(0.018, 0.9, 0.018, -0.84 + (i / 16) * 1.68, 0.53, -0.6);
    for (const s of [-1, 1]) for (let i = 1; i < 5; i++) barra(0.018, 0.9, 0.018, s * 0.86, 0.53, -0.6 + i * 0.12);
    const reja = Mesh.MergeMeshes(piezas, true);
    reja.name = 'rejaBalcon';
    reja.material = mHierro;
    for (const m of [losa, reja]) { m.isPickable = false; instanciar(m, balcones); proyecta(m); }
  }
  {
    const vidrio = MeshBuilder.CreatePlane('escaparate', { width: 3.1, height: 2.9 }, scene);
    vidrio.material = mEscaparate;
    const marco = MeshBuilder.CreateBox('marcoEscaparate', { width: 3.3, height: 3.1, depth: 0.04 }, scene);
    marco.position.z = 0.03;
    marco.material = mMadera;
    for (const m of [vidrio, marco]) { m.isPickable = false; instanciar(m, escaparates); m.receiveShadows = true; }
  }

  // ---- Basílica del Pilar (simplificada) ----
  crearBasilica(scene, { mSillar, mLadrillo, mTejas, mVidrio, mMadera, mDorado, mHierro }, proyecta);

  // ---- Fuente ----
  const vaso = MeshBuilder.CreateCylinder('fuente', { diameter: 8.4, height: 0.7, tessellation: 48 }, scene);
  vaso.position.set(FUENTE.x, 0.35, FUENTE.z);
  vaso.material = mSillar;
  estatico(vaso, PhysicsShapeType.CYLINDER, scene);
  const borde = MeshBuilder.CreateTorus('bordeFuente', { diameter: 8.15, thickness: 0.34, tessellation: 64 }, scene);
  borde.position.set(FUENTE.x, 0.72, FUENTE.z);
  borde.scaling.y = 0.6;
  borde.material = material(scene, 'mPiedraLisa', new Color3(0.84, 0.8, 0.72), { rugosidad: 0.7 });
  borde.isPickable = false;
  const ondas = texturaOndas(scene);
  ondas.uScale = ondas.vScale = 4;
  const mAgua = material(scene, 'mAgua', new Color3(0.1, 0.24, 0.3), { alfa: 0.9, rugosidad: 0.03 });
  mAgua.bumpTexture = ondas;
  const agua = MeshBuilder.CreateDisc('agua', { radius: 3.95, tessellation: 48 }, scene);
  agua.rotation.x = Math.PI / 2;
  agua.position.set(FUENTE.x, 0.715, FUENTE.z); // justo sobre la tapa del vaso, dentro del bordillo
  agua.material = mAgua;
  agua.isPickable = false;
  agua.receiveShadows = true;
  const pie = MeshBuilder.CreateCylinder('pieFuente', { diameterTop: 0.8, diameterBottom: 1.3, height: 0.5, tessellation: 24 }, scene);
  pie.position.set(FUENTE.x, 0.85, FUENTE.z);
  const columna = MeshBuilder.CreateCylinder('columnaFuente', { diameterTop: 0.36, diameterBottom: 0.5, height: 0.8, tessellation: 24 }, scene);
  columna.position.set(FUENTE.x, 1.5, FUENTE.z);
  const taza = MeshBuilder.CreateCylinder('tazaFuente', { diameterTop: 1.7, diameterBottom: 0.45, height: 0.32, tessellation: 32 }, scene);
  taza.position.set(FUENTE.x, 1.98, FUENTE.z);
  [pie, columna, taza].forEach((m) => { m.material = mSillar; m.isPickable = false; });
  colisionador(scene, 'colColumnaFuente', PhysicsShapeType.CYLINDER, { diameter: 0.9, height: 2.2 }, new Vector3(FUENTE.x, 1.1, FUENTE.z));
  proyecta(vaso, borde, pie, columna, taza);

  const punto = texturaPunto(scene);
  const chorro = new ParticleSystem('chorro', 1500, scene);
  chorro.particleTexture = punto;
  chorro.emitter = new Vector3(FUENTE.x, 2.2, FUENTE.z);
  chorro.createConeEmitter(0.15, 0.25);
  chorro.minEmitPower = 5.5; chorro.maxEmitPower = 7;
  chorro.minLifeTime = 1.1; chorro.maxLifeTime = 1.6;
  chorro.minSize = 0.05; chorro.maxSize = 0.14;
  chorro.emitRate = 700;
  chorro.color1 = new Color4(0.85, 0.93, 1, 0.7);
  chorro.color2 = new Color4(0.7, 0.85, 1, 0.5);
  chorro.colorDead = new Color4(0.8, 0.9, 1, 0);
  chorro.gravity = new Vector3(0, -9.81, 0);
  chorro.start();

  // ---- Plátanos de sombra en el lado oeste ----
  const copas = crearArboles(scene, proyecta);

  // ---- Farolas fernandinas ----
  const mFarol = material(scene, 'mFarol', new Color3(1, 0.95, 0.85), { alfa: 0.75, rugosidad: 0.1, emisivo: new Color3(0.35, 0.3, 0.2) });
  [[-14, 4], [14, -4], [-4, 16], [20, 14], [-20, -6]].forEach(([x, z], i) => {
    const partes = [];
    const pieza = (m, y) => { m.position.y = y; partes.push(m); return m; };
    pieza(MeshBuilder.CreateCylinder('b', { diameterTop: 0.26, diameterBottom: 0.42, height: 0.55, tessellation: 8 }, scene), 0.275);
    pieza(MeshBuilder.CreateTorus('a', { diameter: 0.28, thickness: 0.06, tessellation: 16 }, scene), 0.6);
    pieza(MeshBuilder.CreateCylinder('f', { diameterTop: 0.09, diameterBottom: 0.15, height: 3.3, tessellation: 12 }, scene), 2.25);
    pieza(MeshBuilder.CreateTorus('a', { diameter: 0.16, thickness: 0.05, tessellation: 16 }, scene), 3.6);
    pieza(MeshBuilder.CreateCylinder('s', { diameterTop: 0.34, diameterBottom: 0.1, height: 0.25, tessellation: 4 }, scene), 3.95).rotation.y = Math.PI / 4;
    pieza(MeshBuilder.CreateCylinder('t', { diameterTop: 0.06, diameterBottom: 0.66, height: 0.28, tessellation: 4 }, scene), 4.72).rotation.y = Math.PI / 4;
    pieza(MeshBuilder.CreateSphere('r', { diameter: 0.1, segments: 8 }, scene), 4.92);
    const hierro = Mesh.MergeMeshes(partes, true);
    hierro.name = `farola${i}`;
    hierro.position.set(x, 0, z);
    hierro.material = mHierro;
    hierro.isPickable = false;
    const farol = MeshBuilder.CreateCylinder(`farol${i}`, { diameterTop: 0.58, diameterBottom: 0.34, height: 0.5, tessellation: 4 }, scene);
    farol.rotation.y = Math.PI / 4;
    farol.position.set(x, 4.33, z);
    farol.material = mFarol;
    farol.isPickable = false;
    proyecta(hierro);
    colisionador(scene, `colFarola${i}`, PhysicsShapeType.CYLINDER, { diameter: 0.2, height: 4.6 }, new Vector3(x, 2.3, z));
  });

  // ---- Bandera de Aragón (indica dirección y fuerza) ----
  const mastil = MeshBuilder.CreateCylinder('mastil', { diameterTop: 0.08, diameterBottom: 0.14, height: 9, tessellation: 16 }, scene);
  mastil.position.set(-14, 4.5, 14);
  mastil.material = material(scene, 'mMastil', new Color3(0.85, 0.85, 0.85), { metal: 1, rugosidad: 0.35 });
  estatico(mastil, PhysicsShapeType.CYLINDER, scene);
  proyecta(mastil);
  const bandera = crearBandera(scene, sombras);
  bandera.raiz.position.set(-14, 8.9, 14);

  // ---- Estelas de viento ----
  const estelas = new ParticleSystem('estelas', 900, scene);
  estelas.particleTexture = punto;
  estelas.emitter = new Vector3(0, 0, 0);
  const emisor = estelas.createBoxEmitter(new Vector3(1, 0, 0), new Vector3(1, 0, 0), new Vector3(-45, 0.3, -38), new Vector3(45, 9, 38));
  estelas.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
  estelas.minLifeTime = 0.6; estelas.maxLifeTime = 1.3;
  estelas.minSize = 0.04; estelas.maxSize = 0.08;
  estelas.minScaleX = 1; estelas.maxScaleX = 1;
  estelas.minScaleY = 12; estelas.maxScaleY = 22;
  estelas.color1 = new Color4(1, 1, 1, 0.3);
  estelas.color2 = new Color4(0.9, 0.95, 1, 0.18);
  estelas.colorDead = new Color4(1, 1, 1, 0);
  estelas.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  estelas.emitRate = 0;
  estelas.start();

  // Polvo a ras de suelo
  const polvo = new ParticleSystem('polvo', 600, scene);
  polvo.particleTexture = punto;
  polvo.emitter = new Vector3(0, 0, 0);
  const emisorPolvo = polvo.createBoxEmitter(new Vector3(1, 0.1, 0), new Vector3(1, 0.3, 0), new Vector3(-40, 0.05, -30), new Vector3(40, 0.6, 30));
  polvo.minLifeTime = 1; polvo.maxLifeTime = 2.4;
  polvo.minSize = 0.15; polvo.maxSize = 0.5;
  polvo.color1 = new Color4(0.78, 0.7, 0.58, 0.18);
  polvo.color2 = new Color4(0.7, 0.62, 0.5, 0.1);
  polvo.colorDead = new Color4(0.7, 0.62, 0.5, 0);
  polvo.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  polvo.emitRate = 0;
  polvo.start();

  const reducirMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function actualizar(dt, viento) {
    const v = viento.velocidadCentro;
    const d = viento.dir;

    copas.forEach((c) => {
      const vl = viento.velocidadEn(c.pivote.position.x, 5, c.pivote.position.z);
      // Inclinación media hacia sotavento más un cabeceo que sigue a las rachas.
      const ang = Math.min(0.12, 0.00045 * vl * vl) + Math.sin(viento.t * (1.6 + c.fase * 0.05) + c.fase) * 0.00018 * vl * vl;
      c.pivote.rotation.x = d.z * ang;
      c.pivote.rotation.z = -d.x * ang;
      // Las hojas tiemblan más deprisa que las ramas.
      const temblor = Math.min(0.06, 0.00012 * vl * vl);
      c.hojas.rotation.x = Math.sin(viento.t * 7.3 + c.fase) * temblor;
      c.hojas.rotation.z = Math.sin(viento.t * 6.1 + c.fase * 2) * temblor;
    });

    bandera.actualizar(dt, viento);

    // Rizos del agua: se desplazan con el viento y crecen con él.
    const vf = viento.velocidadEn(FUENTE.x, 1, FUENTE.z);
    ondas.uOffset -= d.x * vf * dt * 0.012;
    ondas.vOffset -= d.z * vf * dt * 0.012;
    ondas.level = 0.25 + Math.min(1.2, vf / 10);

    const vEstela = Math.max(v * 1.05, 0.1);
    emisor.direction1.set(d.x, 0.02, d.z);
    emisor.direction2.set(d.x + viento.perp.x * 0.08, -0.02, d.z + viento.perp.z * 0.08);
    estelas.minEmitPower = vEstela * 0.9; estelas.maxEmitPower = vEstela * 1.1;
    estelas.emitRate = reducirMovimiento ? 0 : Math.max(0, (v - 3) * 28);

    emisorPolvo.direction1.set(d.x, 0.05, d.z);
    emisorPolvo.direction2.set(d.x, 0.35, d.z);
    polvo.minEmitPower = v * 0.6; polvo.maxEmitPower = v * 0.9;
    polvo.emitRate = reducirMovimiento ? 0 : Math.max(0, (v - 7) * 18);

    // El chorro se deshace hacia sotavento.
    const vc = viento.velocidadEn(FUENTE.x, 2.5, FUENTE.z);
    chorro.gravity.set(d.x * vc * 0.9, -9.81, d.z * vc * 0.9);
  }

  return { suelos: [suelo, asfalto], sombras, actualizar, obstaculos: OBSTACULOS };
}

/** Nave de ladrillo con pilastras, ventanales y portadas; cúpulas sobre tambor y cuatro torres. */
function crearBasilica(scene, m, proyecta) {
  const { x: cx, z: cz, w, d, h } = NAVE;
  const sur = cz - d / 2; // fachada a la plaza

  const nave = cajaUV(scene, 'nave', w, h, d, 2);
  nave.position.set(cx, h / 2, cz);
  nave.material = m.mLadrillo;
  nave.checkCollisions = true;
  estatico(nave, PhysicsShapeType.BOX, scene);
  const zocalo = cajaUV(scene, 'zocaloNave', w + 0.4, 2.2, d + 0.4, 2);
  zocalo.position.set(cx, 1.1, cz);
  zocalo.material = m.mSillar;
  zocalo.isPickable = false;
  const cornisa1 = cajaUV(scene, 'cornisaNave', w + 0.8, 0.5, d + 0.8, 2);
  cornisa1.position.set(cx, h - 0.25, cz);
  const cornisa2 = cajaUV(scene, 'cornisaNave2', w + 1.3, 0.3, d + 1.3, 2);
  cornisa2.position.set(cx, h + 0.15, cz);
  [cornisa1, cornisa2].forEach((c) => { c.material = m.mSillar; c.isPickable = false; });
  proyecta(nave, zocalo, cornisa1, cornisa2);

  // Pilastras de orden gigante entre vanos (instancias)
  const pilastra = cajaUV(scene, 'pilastra', 0.9, h - 2.7, 0.35, 2);
  pilastra.material = m.mSillar;
  pilastra.isPickable = false;
  const posPil = [];
  for (let i = -5; i <= 5; i++) if (i !== 0) posPil.push({ pos: new Vector3(cx + i * 4.5, 2.2 + (h - 2.7) / 2, sur - 0.17) });
  instanciar(pilastra, posPil);
  proyecta(pilastra);

  // Ventanales con arco de medio punto y recercado de piedra
  const ventanal = (ancho, alto, nombre) => {
    const vidrio = MeshBuilder.CreatePlane(`${nombre}V`, { width: ancho, height: alto }, scene);
    const arco = MeshBuilder.CreateDisc(`${nombre}A`, { radius: ancho / 2, arc: 0.5, tessellation: 24 }, scene);
    arco.position.y = alto / 2;
    const cristal = Mesh.MergeMeshes([vidrio, arco], true);
    cristal.material = m.mVidrio;
    const piezas = [];
    for (const s of [-1, 1]) {
      const j = MeshBuilder.CreateBox('j', { width: 0.28, height: alto, depth: 0.16 }, scene);
      j.position.set(s * (ancho / 2 + 0.14), 0, -0.06);
      piezas.push(j);
    }
    const alfeizar = MeshBuilder.CreateBox('al', { width: ancho + 0.9, height: 0.18, depth: 0.3 }, scene);
    alfeizar.position.set(0, -alto / 2 - 0.09, -0.1);
    piezas.push(alfeizar);
    const camino = [];
    for (let k = 0; k <= 24; k++) {
      const a = Math.PI - (k / 24) * Math.PI;
      camino.push(new Vector3(Math.cos(a) * (ancho / 2 + 0.14), alto / 2 + Math.sin(a) * (ancho / 2 + 0.14), -0.06));
    }
    piezas.push(MeshBuilder.CreateTube('ar', { path: camino, radius: 0.13, tessellation: 8 }, scene));
    const recercado = Mesh.MergeMeshes(piezas, true);
    recercado.material = m.mSillar;
    [cristal, recercado].forEach((x) => { x.isPickable = false; });
    return [cristal, recercado];
  };
  const altos = [], bajos = [];
  for (let i = -5; i < 5; i++) {
    const x = cx + (i + 0.5) * 4.5;
    altos.push({ pos: new Vector3(x, 11.2, sur - 0.02) });
    if (Math.abs(i + 0.5) > 1.5) bajos.push({ pos: new Vector3(x, 5.2, sur - 0.02) });
  }
  for (const [lista, nombre, an, al] of [[altos, 'ventanalAlto', 1.9, 3.6], [bajos, 'ventanalBajo', 1.5, 2.4]]) {
    for (const pieza of ventanal(an, al, nombre)) { instanciar(pieza, lista); proyecta(pieza); }
  }

  // Portadas: puerta de madera, columnas, entablamento y frontón
  [-1.5, 0, 1.5].forEach((k, i) => {
    const x = cx + k * 4.5;
    const grande = k === 0;
    const an = grande ? 3.2 : 2.4, al = grande ? 5.4 : 4.2;
    const puerta = MeshBuilder.CreatePlane(`puerta${i}`, { width: an, height: al }, scene);
    puerta.position.set(x, al / 2, sur - 0.03);
    puerta.material = m.mMadera;
    const piezas = [];
    for (const s of [-1, 1]) {
      const c = MeshBuilder.CreateCylinder('c', { diameter: 0.5, height: al + 0.6, tessellation: 16 }, scene);
      c.position.set(x + s * (an / 2 + 0.45), (al + 0.6) / 2, sur - 0.4);
      piezas.push(c);
    }
    const ent = MeshBuilder.CreateBox('e', { width: an + 1.9, height: 0.7, depth: 0.7 }, scene);
    ent.position.set(x, al + 0.95, sur - 0.35);
    piezas.push(ent);
    const fronton = crearFronton(scene, an + 2.1, 0.9, 0.6);
    fronton.position.set(x, al + 1.3, sur - 0.65);
    piezas.push(fronton);
    const portada = Mesh.MergeMeshes(piezas, true);
    portada.name = `portada${i}`;
    portada.material = m.mSillar;
    [puerta, portada].forEach((x2) => { x2.isPickable = false; });
    proyecta(puerta, portada);
  });

  // Cúpulas sobre tambor, con linterna
  const cupulas = [[0, 7, cz], [-12, 4.2, cz], [12, 4.2, cz], [-21, 3.4, cz], [21, 3.4, cz], [-6, 3, sur + 2], [6, 3, sur + 2]];
  const ventanasTambor = [];
  cupulas.forEach(([x, r, z], i) => {
    const rt = r * 0.82, ht = r * 0.55;
    const tambor = MeshBuilder.CreateCylinder(`tambor${i}`, { diameter: rt * 2, height: ht, tessellation: 32 }, scene);
    tambor.position.set(x, h + ht / 2, z);
    tambor.material = m.mLadrillo;
    const anillo = MeshBuilder.CreateCylinder(`anillo${i}`, { diameter: rt * 2 + 0.5, height: 0.3, tessellation: 32 }, scene);
    anillo.position.set(x, h + ht + 0.15, z);
    anillo.material = m.mSillar;
    const c = MeshBuilder.CreateSphere(`cupula${i}`, { diameter: rt * 2, slice: 0.5, segments: 32 }, scene);
    c.position.set(x, h + ht + 0.3, z);
    c.scaling.y = 1.3;
    c.material = m.mTejas;
    const cima = h + ht + 0.3 + rt * 1.3;
    const linterna = MeshBuilder.CreateCylinder(`linterna${i}`, { diameter: r * 0.32, height: r * 0.4, tessellation: 12 }, scene);
    linterna.position.set(x, cima + r * 0.2 - 0.05, z);
    linterna.material = m.mSillar;
    const remate = MeshBuilder.CreateSphere(`remate${i}`, { diameter: r * 0.34, slice: 0.5, segments: 12 }, scene);
    remate.position.set(x, cima + r * 0.4 - 0.05, z);
    remate.material = m.mTejas;
    const bola = MeshBuilder.CreateSphere(`bola${i}`, { diameter: r * 0.09, segments: 8 }, scene);
    bola.position.set(x, cima + r * 0.6, z);
    bola.material = m.mDorado;
    [tambor, anillo, c, linterna, remate, bola].forEach((x2) => { x2.isPickable = false; });
    proyecta(tambor, anillo, c, linterna);
    const nV = r > 5 ? 12 : 8;
    for (let k = 0; k < nV; k++) {
      const a = (k / nV) * Math.PI * 2;
      ventanasTambor.push({
        pos: new Vector3(x + Math.sin(a) * (rt + 0.02), h + ht * 0.5, z + Math.cos(a) * (rt + 0.02)),
        rotY: a + Math.PI, escala: new Vector3(r / 4, r / 4, 1),
      });
    }
  });
  const vT = MeshBuilder.CreatePlane('ventanaTambor', { width: 0.8, height: 1.4 }, scene);
  vT.material = m.mVidrio;
  vT.isPickable = false;
  instanciar(vT, ventanasTambor);

  // Torres: caña de ladrillo, cuerpo de campanas octogonal y chapitel de tejas
  const huecos = [];
  [[-27, 27], [27, 27], [-27, 41], [27, 41]].forEach(([x, z], i) => {
    const cana = cajaUV(scene, `torre${i}`, 4.5, 24, 4.5, 2);
    cana.position.set(x, 12, z);
    cana.material = m.mLadrillo;
    cana.checkCollisions = true;
    estatico(cana, PhysicsShapeType.BOX, scene);
    const base = cajaUV(scene, `baseTorre${i}`, 4.9, 2.2, 4.9, 2);
    base.position.set(x, 1.1, z);
    base.material = m.mSillar;
    const piezas = [];
    for (const y of [12, 24]) {
      const c = MeshBuilder.CreateBox('c', { width: 5.1, height: 0.45, depth: 5.1 }, scene);
      c.position.set(x, y, z);
      piezas.push(c);
    }
    const imposta = MeshBuilder.CreateCylinder('i', { diameter: 4.8, height: 0.4, tessellation: 8 }, scene);
    imposta.position.set(x, 31.2, z);
    imposta.rotation.y = Math.PI / 8;
    piezas.push(imposta);
    const cornisas = Mesh.MergeMeshes(piezas, true);
    cornisas.name = `cornisasTorre${i}`;
    cornisas.material = m.mSillar;
    const campanas = MeshBuilder.CreateCylinder(`campanas${i}`, { diameter: 4.2, height: 6.8, tessellation: 8 }, scene);
    campanas.position.set(x, 27.6, z);
    campanas.rotation.y = Math.PI / 8;
    campanas.material = m.mLadrillo;
    const chapitel = MeshBuilder.CreateCylinder(`chapitel${i}`, { diameterTop: 0.25, diameterBottom: 3.8, height: 6.5, tessellation: 8 }, scene);
    chapitel.position.set(x, 34.65, z);
    chapitel.rotation.y = Math.PI / 8;
    chapitel.material = m.mTejas;
    const bola = MeshBuilder.CreateSphere(`bolaTorre${i}`, { diameter: 0.45, segments: 10 }, scene);
    bola.position.set(x, 38.1, z);
    bola.material = m.mDorado;
    const cruz = Mesh.MergeMeshes([
      MeshBuilder.CreateBox('v', { width: 0.07, height: 1.3, depth: 0.07 }, scene),
      MeshBuilder.CreateBox('h', { width: 0.6, height: 0.07, depth: 0.07 }, scene),
    ], true);
    cruz.position.set(x, 38.9, z);
    cruz.material = m.mHierro;
    [base, cornisas, campanas, chapitel, bola, cruz].forEach((x2) => { x2.isPickable = false; });
    proyecta(cana, base, cornisas, campanas, chapitel);
    // Huecos de campanas en las ocho caras y ventanas en la caña
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ap = 2.1 * Math.cos(Math.PI / 8) + 0.02;
      huecos.push({ pos: new Vector3(x + Math.sin(a) * ap, 27.6, z + Math.cos(a) * ap), rotY: a + Math.PI, escala: new Vector3(1, 1.9, 1) });
    }
    for (const y of [7, 17, 21]) {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        huecos.push({ pos: new Vector3(x + Math.sin(a) * 2.27, y, z + Math.cos(a) * 2.27), rotY: a + Math.PI, escala: new Vector3(0.7, 1, 1) });
      }
    }
  });
  const hueco = MeshBuilder.CreatePlane('hueco', { width: 1, height: 2 }, scene);
  hueco.material = m.mVidrio;
  hueco.isPickable = false;
  instanciar(hueco, huecos);
}

/** Frontón triangular macizo: base `ancho`, altura `alto`, fondo `fondo` (de z = 0 a z = fondo). */
function crearFronton(scene, ancho, alto, fondo) {
  const g = new Geo();
  const V = (x, y, z) => new Vector3(x, y, z);
  const uv = (p) => [(p.x + p.z) / 2, p.y / 2];
  const a = V(-ancho / 2, 0, 0), b = V(ancho / 2, 0, 0), c = V(0, alto, 0);
  const a2 = V(-ancho / 2, 0, fondo), b2 = V(ancho / 2, 0, fondo), c2 = V(0, alto, fondo);
  g.quad(a, b, c, c, V(0, 0, -1), uv);
  g.quad(a2, b2, c2, c2, V(0, 0, 1), uv);
  const pendiente = Math.atan2(alto, ancho / 2);
  g.quad(a, c, c2, a2, V(-Math.sin(pendiente), Math.cos(pendiente), 0), uv);
  g.quad(c, b, b2, c2, V(Math.sin(pendiente), Math.cos(pendiente), 0), uv);
  g.quad(a, b, b2, a2, V(0, -1, 0), uv);
  return g.malla('fronton', scene);
}

/** Plátanos de sombra: tronco con corteza a placas, ramas y copa de ramilletes de hojas. */
function crearArboles(scene, proyecta) {
  const mCorteza = materialPBR(scene, 'mCorteza', { mapas: texturaCorteza(scene), escala: [1.3, 2], relieve: 1 });
  const mHojas = new PBRMaterial('mHojas', scene);
  mHojas.albedoTexture = texturaHojas(scene);
  mHojas.useAlphaFromAlbedoTexture = true;
  mHojas.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  mHojas.alphaCutOff = 0.45;
  mHojas.backFaceCulling = false;
  mHojas.twoSidedLighting = true;
  mHojas.metallic = 0;
  mHojas.roughness = 0.6;
  if (CALIDAD_ALTA) {
    // La luz atraviesa las hojas a contraluz.
    mHojas.subSurface.isTranslucencyEnabled = true;
    mHojas.subSurface.translucencyIntensity = 0.5;
    mHojas.subSurface.tintColor = new Color3(0.6, 0.85, 0.3);
  }

  const copas = [];
  let semilla = 3;
  const rnd = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
  for (let z = -18; z <= 18; z += 6) {
    const x = -27 + (Math.abs(z) % 4) * 0.3;
    const alto = 3.4 + rnd() * 0.6;
    const tronco = MeshBuilder.CreateCylinder('tronco', { diameterTop: 0.32, diameterBottom: 0.5, height: alto, tessellation: 14 }, scene);
    tronco.position.set(x, alto / 2, z);
    tronco.material = mCorteza;
    estatico(tronco, PhysicsShapeType.CYLINDER, scene);
    proyecta(tronco);

    const pivote = new TransformNode('pivoteCopa', scene);
    pivote.position.set(x, alto - 0.1, z);
    const ramas = [], hojas = [];
    const nRamas = 4 + Math.floor(rnd() * 2);
    for (let k = 0; k < nRamas; k++) {
      const az = (k / nRamas) * Math.PI * 2 + rnd() * 0.6;
      const elev = 0.5 + rnd() * 0.4; // rad desde la vertical
      const largo = 2.4 + rnd() * 1.2;
      const dir = new Vector3(Math.sin(az) * Math.sin(elev), Math.cos(elev), Math.cos(az) * Math.sin(elev));
      const rama = MeshBuilder.CreateCylinder('rama', { diameterTop: 0.07, diameterBottom: 0.2, height: largo, tessellation: 8 }, scene);
      rama.position.copyFrom(dir.scale(largo / 2));
      rama.rotation.set(Math.acos(dir.y), Math.atan2(dir.x, dir.z), 0);
      ramas.push(rama);
      // Ramilletes alrededor del extremo y a lo largo de la rama
      const punta = dir.scale(largo);
      for (let j = 0; j < 11; j++) {
        const t = 0.45 + rnd() * 0.75;
        const c = dir.scale(largo * t).addInPlace(new Vector3((rnd() - 0.5) * 2.2, (rnd() - 0.2) * 1.6, (rnd() - 0.5) * 2.2));
        if (j === 0) c.copyFrom(punta);
        const s = 1.3 + rnd() * 0.8;
        const p = MeshBuilder.CreatePlane('ramillete', { size: s }, scene);
        p.position.copyFrom(c);
        p.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
        hojas.push(p);
      }
    }
    const madera = Mesh.MergeMeshes(ramas, true);
    madera.name = 'ramas';
    madera.material = mCorteza;
    madera.parent = pivote;
    madera.isPickable = false;
    proyecta(madera);
    const nodoHojas = new TransformNode('nodoHojas', scene);
    nodoHojas.parent = pivote;
    const copa = Mesh.MergeMeshes(hojas, true);
    copa.name = 'hojas';
    copa.material = mHojas;
    copa.parent = nodoHojas;
    copa.isPickable = false;
    proyecta(copa);
    copas.push({ pivote, hojas: nodoHojas, fase: rnd() * 10 });
  }
  return copas;
}

function crearBandera(scene, sombras) {
  const nx = 18, ny = 10, L = 2.7, H = 1.8;
  const posiciones = [], indices = [], uvs = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      posiciones.push((i / nx) * L, -(j / ny) * H, 0);
      uvs.push(i / nx, 1 - j / ny);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const malla = new Mesh('bandera', scene);
  const vd = new VertexData();
  vd.positions = posiciones; vd.indices = indices; vd.uvs = uvs;
  vd.normals = [];
  VertexData.ComputeNormals(posiciones, indices, vd.normals);
  vd.applyToMesh(malla, true);
  malla.material = materialPBR(scene, 'mBandera', { textura: texturaBanderaAragon(scene), rugosidad: 0.9, dobleCara: true });
  malla.isPickable = false;
  sombras.addShadowCaster(malla);

  const raiz = new TransformNode('raizBandera', scene);
  malla.parent = raiz;
  const pos = new Float32Array(posiciones);
  const normales = new Float32Array(vd.normals);

  function actualizar(dt, viento) {
    const v = viento.velocidadEn(raiz.position.x, raiz.position.y, raiz.position.z);
    const d = viento.dir;
    raiz.rotation.y = Math.atan2(-d.z, d.x);
    const tension = Math.min(1, Math.max(0.12, v / 10));
    const caida = (1 - tension) * 1.35;
    const amp = 0.08 + 0.22 * (1 - tension) + 0.06 * tension;
    const t = viento.t * (3 + v * 0.9);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, w = j / ny, k = (j * (nx + 1) + i) * 3;
        const a = u * L;
        pos[k] = a * Math.cos(caida);
        pos[k + 1] = -w * H - a * Math.sin(caida);
        pos[k + 2] = Math.sin(u * 7 - t + w * 0.8) * amp * u;
      }
    }
    malla.updateVerticesData('position', pos);
    VertexData.ComputeNormals(pos, indices, normales);
    malla.updateVerticesData('normal', normales);
  }

  return { raiz, actualizar };
}
