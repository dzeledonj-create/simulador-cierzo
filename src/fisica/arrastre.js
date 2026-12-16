import { Matrix, Vector3 } from '@babylonjs/core';

const RHO = 1.225; // densidad del aire, kg/m³

const tmp = {
  centro: new Vector3(), viento: new Vector3(), vel: new Vector3(), ang: new Vector3(), rel: new Vector3(),
  u: new Vector3(), n: new Vector3(), fuerza: new Vector3(), punto: new Vector3(), imp: new Vector3(),
  brazo: new Vector3(), giro: new Vector3(), uLocal: new Vector3(), tang: new Vector3(), inv: new Matrix(),
};

/**
 * Aplica el viento como fuerza aerodinámica a cada cuerpo registrado, en cada paso de Havok.
 *
 * La velocidad relativa se toma en el centro de presión: v = viento − (v_cuerpo + ω × r).
 * Así un objeto que gira nota el aire en contra y su giro se amortigua de forma natural.
 *
 * Tipos de cuerpo:
 *  - 'romo'  (sillas, mesas, vasos): F = ½·ρ·Cd·A·|v|·v. Si se da `areaLocal` (área frontal
 *            vista desde cada eje del objeto), A depende de la orientación: una silla tumbada
 *            ofrece otra superficie que una de pie.
 *  - 'placa' (sombrillas, papeles, sombreros, carteles): fuerza normal ½·ρ·Cn·A·(n·û)·|v|²·n
 *            más rozamiento ½·ρ·Cf·A·|v|²·û. Con `cuerda`, el centro de presión se adelanta
 *            hacia el borde de ataque cuando la placa va casi de canto (¼ de cuerda), lo que
 *            la hace cabecear, aletear y dar vueltas como un papel de verdad.
 */
export class SistemaArrastre {
  constructor(scene, viento) {
    this.scene = scene;
    this.viento = viento;
    this.cuerpos = new Set();
    this.multiplicador = 1;
    scene.onBeforePhysicsObservable.add(() => this.paso());
  }

  /**
   * @param {object} c
   * @param {import('@babylonjs/core').PhysicsBody} c.body
   * @param {import('@babylonjs/core').AbstractMesh} c.mesh
   * @param {number} c.masa  kg
   * @param {number} c.area  m²
   * @param {'romo'|'placa'} [c.tipo]
   * @param {number} [c.cd]  coef. de arrastre (romo)
   * @param {Vector3} [c.areaLocal] área frontal (m²) vista a lo largo de X, Y y Z locales (romo)
   * @param {number} [c.cn]  coef. normal (placa)
   * @param {number} [c.cf]  coef. tangencial (placa)
   * @param {number} [c.cuerda] longitud de la placa en metros; activa el desplazamiento del centro de presión
   * @param {Vector3} [c.normalLocal] normal de la placa en ejes del objeto
   * @param {Vector3} [c.puntoLocal]  punto de aplicación en ejes del objeto (centro de presión)
   * @param {number} [c.aleteo] impulso angular aleatorio (papeles)
   * @param {(f:number)=>void} [c.alFuerza]
   */
  registrar(c) {
    c.tipo ??= 'romo';
    c.cd ??= 1.1;
    c.cn ??= 1.2;
    c.cf ??= 0.1;
    this.cuerpos.add(c);
    return c;
  }

  quitar(c) { this.cuerpos.delete(c); }

  paso() {
    const dt = Math.min(1 / 20, Math.max(1 / 240, this.scene.getEngine().getDeltaTime() / 1000));
    const { centro, viento, vel, ang, rel, u, n, fuerza, punto, imp, brazo, giro, uLocal, tang, inv } = tmp;

    for (const c of this.cuerpos) {
      const body = c.body;
      if (!body || c.mesh.isDisposed()) { this.cuerpos.delete(c); continue; }

      const m = c.mesh.getWorldMatrix();
      body.getObjectCenterWorldToRef(centro);
      if (c.puntoLocal) Vector3.TransformCoordinatesToRef(c.puntoLocal, m, punto);
      else punto.copyFrom(centro);

      this.viento.vectorEn(punto, viento);
      body.getLinearVelocityToRef(vel);
      body.getAngularVelocityToRef(ang);
      punto.subtractToRef(centro, brazo);
      Vector3.CrossToRef(ang, brazo, giro);
      vel.addInPlace(giro);
      viento.subtractToRef(vel, rel);
      const vr = rel.length();
      if (vr < 0.4) { c.fuerzaActual = 0; continue; }

      rel.scaleToRef(1 / vr, u);
      const q = 0.5 * RHO * vr * vr * this.multiplicador;

      if (c.tipo === 'placa') {
        Vector3.TransformNormalToRef(c.normalLocal, m, n);
        n.normalize();
        const d = Vector3.Dot(n, u);
        n.scaleToRef(q * c.area * c.cn * d, fuerza);
        fuerza.addInPlace(u.scale(q * c.area * c.cf));
        if (c.cuerda) {
          // Componente del viento en el plano de la placa: apunta al borde de salida.
          u.subtractToRef(n.scale(d), tang);
          const lt = tang.length();
          if (lt > 1e-3) {
            const adelanto = c.cuerda * 0.25 * (1 - Math.abs(d));
            punto.subtractInPlace(tang.scaleInPlace(adelanto / lt));
          }
        }
      } else {
        let area = c.area;
        if (c.areaLocal) {
          m.invertToRef(inv);
          Vector3.TransformNormalToRef(u, inv, uLocal);
          uLocal.normalize();
          area = c.areaLocal.x * Math.abs(uLocal.x) + c.areaLocal.y * Math.abs(uLocal.y) + c.areaLocal.z * Math.abs(uLocal.z);
        }
        u.scaleToRef(q * area * c.cd, fuerza);
      }

      // Con objetos muy ligeros la fuerza explícita puede superar a la velocidad relativa
      // en un solo paso y oscilar. Se limita al cambio que la anularía.
      let f = fuerza.length();
      const fMax = (c.masa * vr) / dt * 0.6;
      if (f > fMax) { fuerza.scaleInPlace(fMax / f); f = fMax; }
      c.fuerzaActual = f;

      body.applyForce(fuerza, punto);

      if (c.aleteo && Math.random() < 0.15) {
        const a = c.aleteo * Math.min(1, vr / 10);
        imp.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
        body.applyAngularImpulse(imp);
      }
      c.alFuerza?.(f);
    }
  }
}
