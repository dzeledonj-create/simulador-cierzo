import { Vector3 } from '@babylonjs/core';

const RHO = 1.225; // densidad del aire, kg/m³

const tmp = {
  centro: new Vector3(), viento: new Vector3(), vel: new Vector3(), rel: new Vector3(),
  u: new Vector3(), n: new Vector3(), fuerza: new Vector3(), punto: new Vector3(), imp: new Vector3(),
};

/**
 * Aplica el viento como fuerza aerodinámica a cada cuerpo registrado, en cada paso de Havok.
 *
 * Tipos de cuerpo:
 *  - 'romo'  (sillas, mesas, vasos): F = ½·ρ·Cd·A·|v|·v, con v = viento − velocidad del cuerpo.
 *  - 'placa' (sombrillas, papeles, sombreros, carteles): fuerza normal ½·ρ·Cn·A·(n·û)·|v|²·n
 *            más rozamiento ½·ρ·Cf·A·|v|²·û. Genera sustentación cuando la placa se inclina.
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
   * @param {number} [c.cn]  coef. normal (placa)
   * @param {number} [c.cf]  coef. tangencial (placa)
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
    const { centro, viento, vel, rel, u, n, fuerza, punto, imp } = tmp;

    for (const c of this.cuerpos) {
      const body = c.body;
      if (!body || c.mesh.isDisposed()) { this.cuerpos.delete(c); continue; }

      body.getObjectCenterWorldToRef(centro);
      this.viento.vectorEn(centro, viento);
      body.getLinearVelocityToRef(vel);
      viento.subtractToRef(vel, rel);
      const vr = rel.length();
      if (vr < 0.4) { c.fuerzaActual = 0; continue; }

      rel.scaleToRef(1 / vr, u);
      const q = 0.5 * RHO * vr * vr * this.multiplicador;
      const m = c.mesh.getWorldMatrix();

      if (c.tipo === 'placa') {
        Vector3.TransformNormalToRef(c.normalLocal, m, n);
        n.normalize();
        const d = Vector3.Dot(n, u);
        n.scaleToRef(q * c.area * c.cn * d, fuerza);
        fuerza.addInPlace(u.scale(q * c.area * c.cf));
      } else {
        u.scaleToRef(q * c.area * c.cd, fuerza);
      }

      // Con objetos muy ligeros la fuerza explícita puede superar a la velocidad relativa
      // en un solo paso y oscilar. Se limita al cambio que la anularía.
      let f = fuerza.length();
      const fMax = (c.masa * vr) / dt * 0.6;
      if (f > fMax) { fuerza.scaleInPlace(fMax / f); f = fMax; }
      c.fuerzaActual = f;

      if (c.puntoLocal) Vector3.TransformCoordinatesToRef(c.puntoLocal, m, punto);
      else punto.copyFrom(centro);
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
