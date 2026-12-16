import { Matrix, PhysicsActivationControl, PointerEventTypes, Ray, Vector3 } from '@babylonjs/core';

/** Relaciona cada malla interactiva con su cuerpo físico. */
export class Registro {
  constructor() { this.mapa = new Map(); }
  alta(mesh, entrada) { this.mapa.set(mesh, entrada); }
  baja(mesh) { this.mapa.delete(mesh); }
  buscar(mesh) {
    for (let m = mesh; m; m = m.parent) {
      const e = this.mapa.get(m);
      if (e) return e;
    }
    return null;
  }
}

const tmp = { rayo: new Ray(Vector3.Zero(), Vector3.Forward(), 1), destino: new Vector3(), centro: new Vector3(), vel: new Vector3(), ang: new Vector3() };

/**
 * Coger y lanzar objetos con ratón, táctil o mandos WebXR.
 * El objeto sigue siendo dinámico: se le impone una velocidad hacia el punto del rayo,
 * así choca con lo demás y al soltarlo conserva la inercia del lanzamiento.
 */
export class Interaccion {
  constructor(scene, camara, lienzo, registro) {
    this.scene = scene;
    this.camara = camara;
    this.lienzo = lienzo;
    this.registro = registro;
    this.xr = null;
    this.agarres = new Map(); // pointerId → { entrada, distancia }

    scene.onPointerObservable.add((pi) => {
      const id = pi.event.pointerId ?? 0;
      if (pi.type === PointerEventTypes.POINTERDOWN) {
        if (pi.event.button !== undefined && pi.event.button > 0) return;
        const pick = pi.pickInfo;
        if (!pick?.hit) return;
        const entrada = registro.buscar(pick.pickedMesh);
        if (!entrada) return;
        if (entrada.alPulsar) { entrada.alPulsar(); return; }
        if (!entrada.body) return;
        // Havok ignora setLinearVelocity en cuerpos dormidos: se mantiene despierto mientras se sujeta.
        this.activacion(entrada.body, PhysicsActivationControl.ALWAYS_ACTIVE);
        this.agarres.set(id, { entrada, distancia: pick.distance });
        if (!this.enXR) this.camara.detachControl();
      } else if (pi.type === PointerEventTypes.POINTERUP) {
        const a = this.agarres.get(id);
        if (!a) return;
        this.agarres.delete(id);
        if (!a.entrada.mesh.isDisposed()) this.activacion(a.entrada.body, PhysicsActivationControl.SIMULATION_CONTROLLED);
        if (!this.enXR && this.agarres.size === 0) this.camara.attachControl(this.lienzo, true);
      } else if (pi.type === PointerEventTypes.POINTERWHEEL) {
        const a = this.agarres.get(id) ?? this.agarres.values().next().value;
        if (a) a.distancia = Math.min(40, Math.max(1, a.distancia - Math.sign(pi.event.deltaY) * 0.8));
      }
    });

    scene.onBeforePhysicsObservable.add(() => this.paso());
  }

  get enXR() { return this.xr?.baseExperience.state === 2; } // WebXRState.IN_XR

  setXR(xr) { this.xr = xr; }

  activacion(body, modo) {
    this.scene.getPhysicsEngine()?.getPhysicsPlugin().setActivationControl?.(body, modo);
  }

  rayo(id) {
    if (this.enXR) {
      const mando = this.xr.pointerSelection.getXRControllerByPointerId(id);
      if (!mando) return null;
      mando.getWorldPointerRayToRef(tmp.rayo);
      return tmp.rayo;
    }
    this.scene.createPickingRayToRef(this.scene.pointerX, this.scene.pointerY, Matrix.Identity(), tmp.rayo, this.camara);
    return tmp.rayo;
  }

  paso() {
    for (const [id, a] of this.agarres) {
      const { body, mesh } = a.entrada;
      if (!body || mesh.isDisposed()) { this.agarres.delete(id); continue; }
      const r = this.rayo(id);
      if (!r) continue;
      r.direction.scaleToRef(a.distancia, tmp.destino).addInPlace(r.origin);
      tmp.destino.y = Math.max(0.15, tmp.destino.y);
      body.getObjectCenterWorldToRef(tmp.centro);
      tmp.destino.subtractToRef(tmp.centro, tmp.vel).scaleInPlace(14);
      const v = tmp.vel.length();
      if (v > 22) tmp.vel.scaleInPlace(22 / v);
      body.setLinearVelocity(tmp.vel);
      body.getAngularVelocityToRef(tmp.ang);
      body.setAngularVelocity(tmp.ang.scaleInPlace(0.85));
    }
  }

  get agarrando() { return this.agarres.size > 0; }
}
