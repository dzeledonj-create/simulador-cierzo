import { Matrix, Mesh, MeshBuilder, Quaternion, Vector3, Vector4, VertexData } from '@babylonjs/core';

/**
 * Caja cuyas UV van en metros / `metros`, así la textura conserva su tamaño real
 * sea cual sea la caja. Caras de Babylon: 0-1 = ±Z (w×h), 2-3 = ±X (d×h), 4-5 = ±Y (w×d).
 */
export function cajaUV(scene, nombre, w, h, d, metros = [4, 4]) {
  const [mu, mv] = Array.isArray(metros) ? metros : [metros, metros];
  const faceUV = [
    new Vector4(0, 0, w / mu, h / mv), new Vector4(0, 0, w / mu, h / mv),
    new Vector4(0, 0, d / mu, h / mv), new Vector4(0, 0, d / mu, h / mv),
    new Vector4(0, 0, w / mu, d / mu), new Vector4(0, 0, w / mu, d / mu),
  ];
  return MeshBuilder.CreateBox(nombre, { width: w, height: h, depth: d, faceUV, wrap: true }, scene);
}

/** Acumula quads con normal explícita y UV planas en metros. */
export class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }

  /** Quad a-b-c-d (en orden alrededor del borde) con normal `n`; `uv(p)` da la coordenada de textura. */
  quad(a, b, c, d, n, uv) {
    const k = this.p.length / 3;
    for (const v of [a, b, c, d]) {
      this.p.push(v.x, v.y, v.z);
      this.n.push(n.x, n.y, n.z);
      const t = uv(v);
      this.uv.push(t[0], t[1]);
    }
    // Orden de vértices tal que la cara mire hacia `n` (Babylon: sentido horario visto de frente).
    const caraN = Vector3.Cross(b.subtract(a), c.subtract(a));
    if (Vector3.Dot(caraN, n) < 0) this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    else this.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }

  malla(nombre, scene) {
    const m = new Mesh(nombre, scene);
    const vd = new VertexData();
    vd.positions = this.p; vd.normals = this.n; vd.uvs = this.uv; vd.indices = this.i;
    vd.applyToMesh(m);
    return m;
  }
}

/**
 * Frente de soportales: muro con arcos de medio punto entre pilares.
 * Ejes locales: X a lo largo de la fachada (0..vanos·ancho), Y arriba, Z hacia dentro.
 * La cara exterior está en Z = 0 y mira a −Z.
 */
export function crearArcada(scene, nombre, { vanos, ancho = 4, alto = 4.4, grosor = 0.6, imposta = 2.6, pilar = 0.7, segmentos = 14 }) {
  const g = new Geo();
  const r = ancho / 2 - pilar / 2;
  const uvFrente = (p) => [p.x / 2, p.y / 2];
  const uvLado = (p) => [(p.x + p.z) / 2, p.y / 2];
  const uvTecho = (p) => [p.x / 2, p.z / 2];
  const V = (x, y, z) => new Vector3(x, y, z);
  const FUERA = V(0, 0, -1), DENTRO = V(0, 0, 1);

  for (let k = 0; k < vanos; k++) {
    const x0 = k * ancho, xc = x0 + ancho / 2;
    const xa = x0 + pilar / 2, xb = x0 + ancho - pilar / 2; // luz del arco
    // Medio pilar a cada lado del vano (dos medios = un pilar entero entre vanos)
    for (const [p0, p1] of [[x0, xa], [xb, x0 + ancho]]) {
      for (const [z, n] of [[0, FUERA], [grosor, DENTRO]]) g.quad(V(p0, 0, z), V(p1, 0, z), V(p1, alto, z), V(p0, alto, z), n, uvFrente);
    }
    // Caras interiores de los pilares (hasta la imposta)
    g.quad(V(xa, 0, 0), V(xa, 0, grosor), V(xa, imposta, grosor), V(xa, imposta, 0), V(1, 0, 0), uvLado);
    g.quad(V(xb, 0, 0), V(xb, 0, grosor), V(xb, imposta, grosor), V(xb, imposta, 0), V(-1, 0, 0), uvLado);
    // Enjutas sobre el arco y rosca (intradós)
    for (let s = 0; s < segmentos; s++) {
      const a0 = Math.PI - (s / segmentos) * Math.PI, a1 = Math.PI - ((s + 1) / segmentos) * Math.PI;
      const p0 = V(xc + Math.cos(a0) * r, imposta + Math.sin(a0) * r, 0);
      const p1 = V(xc + Math.cos(a1) * r, imposta + Math.sin(a1) * r, 0);
      for (const [z, n] of [[0, FUERA], [grosor, DENTRO]]) {
        g.quad(V(p0.x, p0.y, z), V(p1.x, p1.y, z), V(p1.x, alto, z), V(p0.x, alto, z), n, uvFrente);
      }
      const am = (a0 + a1) / 2;
      const ni = V(-Math.cos(am), -Math.sin(am), 0);
      g.quad(p0, p1, V(p1.x, p1.y, grosor), V(p0.x, p0.y, grosor), ni, uvTecho);
    }
  }
  // Testeros
  const L = vanos * ancho;
  g.quad(V(0, 0, 0), V(0, 0, grosor), V(0, alto, grosor), V(0, alto, 0), V(-1, 0, 0), uvLado);
  g.quad(V(L, 0, 0), V(L, 0, grosor), V(L, alto, grosor), V(L, alto, 0), V(1, 0, 0), uvLado);
  return g.malla(nombre, scene);
}

/** Ángulo Y que orienta la cara exterior local (−Z) hacia `normal` (vector horizontal unitario). */
export const anguloHacia = (normal) => Math.atan2(-normal.x, -normal.z);

/** Añade instancias finas a `malla` a partir de [{pos, rotY, escala?}]. */
export function instanciar(malla, lista) {
  // La transformación propia de la malla pasa a los vértices: cada instancia la gira con ella.
  malla.bakeCurrentTransformIntoVertices();
  const buf = new Float32Array(lista.length * 16);
  const m = new Matrix(), q = new Quaternion(), s = new Vector3();
  lista.forEach((it, i) => {
    Quaternion.RotationYawPitchRollToRef(it.rotY ?? 0, it.rotX ?? 0, it.rotZ ?? 0, q);
    s.copyFrom(it.escala ?? Vector3.OneReadOnly);
    Matrix.ComposeToRef(s, q, it.pos, m);
    m.copyToArray(buf, i * 16);
  });
  malla.thinInstanceSetBuffer('matrix', buf, 16);
  return malla;
}
