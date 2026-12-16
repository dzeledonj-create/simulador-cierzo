import {
  Color3, Color4, DirectionalLight, HemisphericLight, Mesh, MeshBuilder, ParticleSystem,
  PhysicsAggregate, PhysicsShapeType, ShadowGenerator, StandardMaterial, TransformNode,
  Vector3, VertexData,
} from '@babylonjs/core';
import {
  texturaAdoquin, texturaAsfalto, texturaBanderaAragon, texturaFachada, texturaPunto, texturaTejas,
} from './texturas.js';

// Plaza inspirada en la del Pilar: basílica al norte, edificios con soportales al
// este, oeste y sur, fuente en el centro y terraza en la mitad sur.
export const LIMITES = { x: 30, z: 24 };
export const FUENTE = new Vector3(5, 0, 7);

function material(scene, nombre, color, opciones = {}) {
  const m = new StandardMaterial(nombre, scene);
  m.diffuseColor = color;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  Object.assign(m, opciones);
  return m;
}

function estatico(mesh, tipo, scene, extra = {}) {
  mesh.isPickable = false;
  return new PhysicsAggregate(mesh, tipo, { mass: 0, friction: 0.7, restitution: 0.1, ...extra }, scene);
}

export function crearPlaza(scene) {
  scene.clearColor = new Color4(0.62, 0.76, 0.88, 1);
  scene.ambientColor = new Color3(0.3, 0.3, 0.32);
  scene.fogMode = 2; // FOGMODE_EXP2
  scene.fogDensity = 0.0045;
  scene.fogColor = new Color3(0.68, 0.78, 0.87);

  const cielo = new HemisphericLight('cielo', new Vector3(0.2, 1, -0.1), scene);
  cielo.intensity = 0.65;
  cielo.groundColor = new Color3(0.45, 0.42, 0.38);

  const sol = new DirectionalLight('sol', new Vector3(-0.45, -1, 0.35), scene);
  sol.position = new Vector3(40, 60, -40);
  sol.intensity = 1.6;
  sol.autoUpdateExtends = false;
  sol.orthoLeft = -50; sol.orthoRight = 50; sol.orthoTop = 50; sol.orthoBottom = -50;
  sol.shadowMinZ = 1; sol.shadowMaxZ = 180;

  const sombras = new ShadowGenerator(2048, sol);
  sombras.usePercentageCloserFiltering = true;
  sombras.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  sombras.bias = 0.0006;
  sombras.normalBias = 0.02;

  // ---- Suelos ----
  const asfalto = MeshBuilder.CreateGround('asfalto', { width: 180, height: 180 }, scene);
  const mAsfalto = material(scene, 'mAsfalto', new Color3(1, 1, 1));
  mAsfalto.diffuseTexture = texturaAsfalto(scene);
  mAsfalto.diffuseTexture.uScale = mAsfalto.diffuseTexture.vScale = 45;
  asfalto.material = mAsfalto;
  asfalto.receiveShadows = true;

  const suelo = MeshBuilder.CreateGround('plaza', { width: LIMITES.x * 2 + 4, height: LIMITES.z * 2 + 4 }, scene);
  suelo.position.y = 0.01;
  const mSuelo = material(scene, 'mPlaza', new Color3(1, 1, 1));
  mSuelo.diffuseTexture = texturaAdoquin(scene);
  mSuelo.diffuseTexture.uScale = (LIMITES.x * 2 + 4) / 4;
  mSuelo.diffuseTexture.vScale = (LIMITES.z * 2 + 4) / 4;
  suelo.material = mSuelo;
  suelo.receiveShadows = true;

  // Un único colisionador plano para todo el suelo.
  const colSuelo = MeshBuilder.CreateBox('colSuelo', { width: 180, depth: 180, height: 1 }, scene);
  colSuelo.position.y = -0.5 + 0.01;
  colSuelo.isVisible = false;
  estatico(colSuelo, PhysicsShapeType.BOX, scene, { friction: 0.75 });

  // ---- Edificios ----
  const colores = ['#c9a27a', '#d8c3a0', '#b88b6a', '#e0cfae', '#c4b49a', '#a97f62'];
  const mats = colores.map((c, i) => {
    const m = material(scene, `mFachada${i}`, new Color3(1, 1, 1));
    m.diffuseTexture = texturaFachada(scene, c, i + 11);
    return m;
  });

  const edificios = [];
  const bloque = (x, z, w, d, h, i) => {
    const b = MeshBuilder.CreateBox(`edificio${edificios.length}`, { width: w, depth: d, height: h, wrap: true }, scene);
    b.position.set(x, h / 2, z);
    const m = mats[i % mats.length].clone(`mFach-${edificios.length}`);
    m.diffuseTexture = mats[i % mats.length].diffuseTexture.clone();
    m.diffuseTexture.uScale = Math.max(w, d) / 4;
    m.diffuseTexture.vScale = h / 3.2;
    b.material = m;
    b.receiveShadows = true;
    estatico(b, PhysicsShapeType.BOX, scene);
    edificios.push(b);
    return b;
  };
  // Oeste y este: dos manzanas a cada lado con una calle en z ≈ 0.
  [-1, 1].forEach((lado, k) => {
    bloque(lado * 39, -14, 14, 20, 16 + k * 3, k * 2);
    bloque(lado * 39, 15, 14, 22, 18 - k * 2, k * 2 + 1);
  });
  // Sur: dos manzanas con calle en x ≈ 0.
  bloque(-18, -33, 30, 14, 15, 4);
  bloque(19, -33, 28, 14, 17, 5);

  // ---- Basílica del Pilar (simplificada) ----
  const mPiedra = material(scene, 'mPiedra', new Color3(0.82, 0.68, 0.52));
  const mTejas = material(scene, 'mTejas', new Color3(1, 1, 1));
  mTejas.diffuseTexture = texturaTejas(scene);
  mTejas.diffuseTexture.uScale = 4; mTejas.diffuseTexture.vScale = 3;
  mTejas.specularColor = new Color3(0.35, 0.35, 0.35);

  const nave = MeshBuilder.CreateBox('nave', { width: 54, depth: 16, height: 17 }, scene);
  nave.position.set(0, 8.5, 34);
  nave.material = mPiedra;
  nave.receiveShadows = true;
  estatico(nave, PhysicsShapeType.BOX, scene);

  const cupulas = [[0, 7], [-12, 4.2], [12, 4.2], [-21, 3.4], [21, 3.4], [-6, 3], [6, 3]];
  cupulas.forEach(([x, r], i) => {
    const c = MeshBuilder.CreateSphere(`cupula${i}`, { diameter: r * 2, slice: 0.5, segments: 24 }, scene);
    c.position.set(x, 17, i > 4 ? 28 : 34);
    c.scaling.y = 1.25;
    c.material = mTejas;
    const linterna = MeshBuilder.CreateCylinder(`linterna${i}`, { diameterTop: 0.3, diameterBottom: r * 0.35, height: r * 0.8 }, scene);
    linterna.position.set(x, 17 + r * 1.25 + r * 0.35, c.position.z);
    linterna.material = mPiedra;
    sombras.addShadowCaster(c);
  });
  [[-27, 27], [27, 27], [-27, 41], [27, 41]].forEach(([x, z], i) => {
    const t = MeshBuilder.CreateBox(`torre${i}`, { width: 4.5, depth: 4.5, height: 34 }, scene);
    t.position.set(x, 17, z);
    t.material = mPiedra;
    t.receiveShadows = true;
    estatico(t, PhysicsShapeType.BOX, scene);
    const chapitel = MeshBuilder.CreateCylinder(`chapitel${i}`, { diameterTop: 0, diameterBottom: 3.6, height: 7, tessellation: 8 }, scene);
    chapitel.position.set(x, 37.5, z);
    chapitel.material = mTejas;
    sombras.addShadowCaster(t);
    sombras.addShadowCaster(chapitel);
  });
  edificios.forEach((b) => sombras.addShadowCaster(b));
  sombras.addShadowCaster(nave);

  // ---- Fuente ----
  const mPiedraClara = material(scene, 'mPiedraClara', new Color3(0.86, 0.84, 0.8));
  const vaso = MeshBuilder.CreateCylinder('fuente', { diameter: 8.4, height: 0.7, tessellation: 40 }, scene);
  vaso.position.set(FUENTE.x, 0.35, FUENTE.z);
  vaso.material = mPiedraClara;
  vaso.receiveShadows = true;
  estatico(vaso, PhysicsShapeType.CYLINDER, scene);
  const agua = MeshBuilder.CreateDisc('agua', { radius: 3.9, tessellation: 40 }, scene);
  agua.rotation.x = Math.PI / 2;
  agua.position.set(FUENTE.x, 0.72, FUENTE.z);
  agua.material = material(scene, 'mAgua', new Color3(0.25, 0.5, 0.65), { alpha: 0.85, specularColor: new Color3(0.8, 0.8, 0.8), specularPower: 64 });
  agua.isPickable = false;
  const columna = MeshBuilder.CreateCylinder('columnaFuente', { diameterTop: 0.5, diameterBottom: 0.9, height: 1.4 }, scene);
  columna.position.set(FUENTE.x, 1.1, FUENTE.z);
  columna.material = mPiedraClara;
  estatico(columna, PhysicsShapeType.CYLINDER, scene);
  sombras.addShadowCaster(vaso);
  sombras.addShadowCaster(columna);

  const punto = texturaPunto(scene);
  const chorro = new ParticleSystem('chorro', 1500, scene);
  chorro.particleTexture = punto;
  chorro.emitter = new Vector3(FUENTE.x, 1.85, FUENTE.z);
  chorro.createConeEmitter(0.15, 0.25);
  chorro.minEmitPower = 5.5; chorro.maxEmitPower = 7;
  chorro.minLifeTime = 1.1; chorro.maxLifeTime = 1.6;
  chorro.minSize = 0.06; chorro.maxSize = 0.16;
  chorro.emitRate = 700;
  chorro.color1 = new Color4(0.85, 0.93, 1, 0.7);
  chorro.color2 = new Color4(0.7, 0.85, 1, 0.5);
  chorro.colorDead = new Color4(0.8, 0.9, 1, 0);
  chorro.gravity = new Vector3(0, -9.81, 0);
  chorro.start();

  // ---- Árboles (plátanos de sombra) en el lado oeste ----
  const mTronco = material(scene, 'mTronco', new Color3(0.42, 0.33, 0.24));
  const mHoja = material(scene, 'mHoja', new Color3(0.33, 0.52, 0.24));
  const copas = [];
  for (let z = -18; z <= 18; z += 6) {
    const x = -27 + (Math.abs(z) % 4) * 0.3;
    const tronco = MeshBuilder.CreateCylinder('tronco', { diameterTop: 0.3, diameterBottom: 0.45, height: 4.2 }, scene);
    tronco.position.set(x, 2.1, z);
    tronco.material = mTronco;
    estatico(tronco, PhysicsShapeType.CYLINDER, scene);
    sombras.addShadowCaster(tronco);

    const pivote = new TransformNode('pivoteCopa', scene);
    pivote.position.set(x, 4, z);
    const fase = Math.random() * 10;
    for (let i = 0; i < 4; i++) {
      const s = MeshBuilder.CreateIcoSphere('copa', { radius: 1.4 + Math.random() * 0.6, subdivisions: 2, flat: true }, scene);
      s.parent = pivote;
      s.position.set((Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2);
      s.material = mHoja;
      s.isPickable = false;
      sombras.addShadowCaster(s);
    }
    copas.push({ pivote, fase });
  }

  // ---- Farolas ----
  const mHierro = material(scene, 'mHierro', new Color3(0.12, 0.13, 0.14));
  [[-14, 4], [14, -4], [-4, 16], [20, 14], [-20, -6]].forEach(([x, z], i) => {
    const f = MeshBuilder.CreateCylinder(`farola${i}`, { diameter: 0.14, height: 4.5 }, scene);
    f.position.set(x, 2.25, z);
    f.material = mHierro;
    estatico(f, PhysicsShapeType.CYLINDER, scene);
    const l = MeshBuilder.CreateSphere(`farolaLuz${i}`, { diameter: 0.5 }, scene);
    l.position.set(x, 4.6, z);
    l.material = material(scene, `mLuz${i}`, new Color3(1, 0.95, 0.8), { emissiveColor: new Color3(0.5, 0.45, 0.3) });
    sombras.addShadowCaster(f);
  });

  // ---- Bandera de Aragón (indica dirección y fuerza) ----
  const mastil = MeshBuilder.CreateCylinder('mastil', { diameter: 0.12, height: 9 }, scene);
  mastil.position.set(-14, 4.5, 14);
  mastil.material = mPiedraClara;
  estatico(mastil, PhysicsShapeType.CYLINDER, scene);
  sombras.addShadowCaster(mastil);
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
  estelas.color1 = new Color4(1, 1, 1, 0.35);
  estelas.color2 = new Color4(0.9, 0.95, 1, 0.2);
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

    copas.forEach(({ pivote, fase }) => {
      const vl = viento.velocidadEn(pivote.position.x, 5, pivote.position.z);
      const ang = Math.min(0.25, 0.0009 * vl * vl) + Math.sin(viento.t * 2.2 + fase) * 0.0004 * vl * vl;
      // Inclina la copa hacia sotavento: eje = arriba × dirección.
      pivote.rotation.x = d.z * ang;
      pivote.rotation.z = -d.x * ang;
    });

    bandera.actualizar(dt, viento);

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
    const vf = viento.velocidadEn(FUENTE.x, 2.5, FUENTE.z);
    chorro.gravity.set(d.x * vf * 0.9, -9.81, d.z * vf * 0.9);
  }

  return { suelos: [suelo, asfalto], sombras, actualizar };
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
  const m = new StandardMaterial('mBandera', scene);
  m.diffuseTexture = texturaBanderaAragon(scene);
  m.backFaceCulling = false;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  malla.material = m;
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
