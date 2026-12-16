import { Color3, MeshBuilder, TransformNode, Vector3 } from '@babylonjs/core';
import { AdvancedDynamicTexture, Button, Control, Grid, Rectangle, StackPanel, TextBlock } from '@babylonjs/gui';
import { materialPBR } from '../escena/materiales.js';
import { aKmh, beaufort, rumbo } from '../fisica/viento.js';

// Panel informativo dentro de la plaza, con anemómetro y veleta encima.
// Es la interfaz que se usa en realidad virtual; también se puede pulsar con el ratón.

export function crearPanel3D({ scene, sombras, viento, acciones, posicion = new Vector3(-3.5, 0, -21.5) }) {
  const raiz = new TransformNode('panel3d', scene);
  raiz.position.copyFrom(posicion);
  raiz.rotation.y = -0.35;

  const mMetal = materialPBR(scene, 'mPanelMetal', { color: new Color3(0.15, 0.16, 0.18), metal: 1, rugosidad: 0.45 });
  const poste = MeshBuilder.CreateCylinder('postePanel', { diameter: 0.12, height: 4.2 }, scene);
  poste.position.set(1.4, 2.1, 0.05);
  poste.parent = raiz;
  poste.material = mMetal;
  sombras.addShadowCaster(poste);

  const pantalla = MeshBuilder.CreatePlane('pantallaPanel', { width: 2.6, height: 1.6 }, scene);
  pantalla.parent = raiz;
  pantalla.position.set(0, 1.75, 0);

  const marco = MeshBuilder.CreateBox('marcoPanel', { width: 2.7, height: 1.7, depth: 0.06 }, scene);
  marco.parent = raiz;
  marco.position.set(0, 1.75, 0.04);
  marco.material = mMetal;
  marco.isPickable = false;

  const ui = AdvancedDynamicTexture.CreateForMesh(pantalla, 1300, 800, false);
  const fondo = new Rectangle();
  fondo.background = '#101824ee';
  fondo.thickness = 0;
  ui.addControl(fondo);

  const grid = new Grid();
  grid.addColumnDefinition(0.58);
  grid.addColumnDefinition(0.42);
  grid.paddingLeft = grid.paddingRight = grid.paddingTop = grid.paddingBottom = '36px';
  fondo.addControl(grid);

  const info = new StackPanel();
  info.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
  grid.addControl(info, 0, 0);
  const texto = (tam, color = '#f3f5f8', alto = tam * 1.35) => {
    const t = new TextBlock();
    t.fontSize = tam;
    t.color = color;
    t.height = `${alto}px`;
    t.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    info.addControl(t);
    return t;
  };
  const titulo = texto(52, '#ffd23f');
  titulo.text = 'CIERZO · ZARAGOZA';
  const tVel = texto(150, '#ffffff', 180);
  const tBeaufort = texto(46, '#b9c3d0');
  const tRacha = texto(46);
  const tDir = texto(46);
  const tFuente = texto(32, '#b9c3d0', 90);
  tFuente.textWrapping = true;

  const botones = new StackPanel();
  grid.addControl(botones, 0, 1);
  const boton = (etiqueta, accion, color = '#2a3a50') => {
    const b = Button.CreateSimpleButton(etiqueta, etiqueta);
    b.height = '120px';
    b.paddingBottom = '18px';
    b.color = '#ffffff';
    b.background = color;
    b.cornerRadius = 18;
    b.thickness = 3;
    b.fontSize = 42;
    b.onPointerUpObservable.add(accion);
    botones.addControl(b);
    return b;
  };
  boton('¡Ráfaga!', acciones.rafaga, '#b8432a');
  boton('Más viento', () => acciones.ajustar(+2.5));
  boton('Menos viento', () => acciones.ajustar(-2.5));
  boton('Recolocar terraza', acciones.reiniciar);
  const bModo = boton('', acciones.alternarModo);

  // ---- Anemómetro de cazoletas y veleta ----
  const mBlanco = materialPBR(scene, 'mAnemometro', { color: new Color3(0.92, 0.92, 0.9), rugosidad: 0.4 });
  const rotor = new TransformNode('rotorAnemometro', scene);
  rotor.parent = raiz;
  rotor.position.set(1.4, 4.3, 0.05);
  for (let i = 0; i < 3; i++) {
    const brazo = MeshBuilder.CreateCylinder('brazoAnem', { diameter: 0.025, height: 0.5 }, scene);
    brazo.rotation.z = Math.PI / 2;
    brazo.position.x = 0.25;
    const cazoleta = MeshBuilder.CreateSphere('cazoleta', { diameter: 0.16, slice: 0.5 }, scene);
    cazoleta.rotation.z = Math.PI / 2;
    cazoleta.position.x = 0.5;
    const eje = new TransformNode('ejeAnem', scene);
    eje.parent = rotor;
    eje.rotation.y = (i * Math.PI * 2) / 3;
    [brazo, cazoleta].forEach((m) => { m.parent = eje; m.material = mBlanco; sombras.addShadowCaster(m); });
  }
  // La veleta va en coordenadas del mundo (sin padre) para que su giro sea absoluto.
  const veleta = new TransformNode('veleta', scene);
  veleta.position = Vector3.TransformCoordinates(new Vector3(1.4, 4.75, 0.05), raiz.computeWorldMatrix(true));
  const cola = MeshBuilder.CreateBox('colaVeleta', { width: 0.02, height: 0.25, depth: 0.35 }, scene);
  cola.position.z = -0.35;
  const flechaV = MeshBuilder.CreateCylinder('flechaVeleta', { diameterTop: 0, diameterBottom: 0.1, height: 0.25, tessellation: 8 }, scene);
  flechaV.rotation.x = Math.PI / 2;
  flechaV.position.z = 0.3;
  const varilla = MeshBuilder.CreateCylinder('varillaVeleta', { diameter: 0.02, height: 0.7 }, scene);
  varilla.rotation.x = Math.PI / 2;
  [cola, flechaV, varilla].forEach((m) => { m.parent = veleta; m.material = mMetal; sombras.addShadowCaster(m); });

  let acumulado = 0;
  function actualizar(dt) {
    const v = viento.velocidadEn(veleta.position.x, veleta.position.y, veleta.position.z);
    rotor.rotation.y += v * dt * 1.6;
    // La flecha de la veleta señala de dónde viene el viento.
    const objetivo = Math.atan2(-viento.dir.x, -viento.dir.z);
    let d = objetivo - veleta.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    veleta.rotation.y += d * Math.min(1, dt * 3);

    acumulado += dt;
    if (acumulado < 0.25) return;
    acumulado = 0;
    const o = viento.objetivo;
    const kmh = aKmh(o.velocidad);
    tVel.text = `${Math.round(kmh)} km/h`;
    tBeaufort.text = `Fuerza ${beaufort(kmh).fuerza} · ${beaufort(kmh).nombre}`;
    tRacha.text = `Rachas: ${Math.round(aKmh(o.racha))} km/h`;
    tDir.text = `Viene del ${rumbo(o.direccion)} (${Math.round(o.direccion)}°)`;
    tFuente.text = viento.modo === 'manual' ? 'Modo manual'
      : viento.datos?.fuente === 'aemet' ? `AEMET · ${viento.datos.nombre}` : 'Cierzo simulado (sin clave AEMET)';
    bModo.textBlock.text = viento.modo === 'manual' ? 'Usar datos AEMET' : 'Pasar a manual';
  }

  return { actualizar };
}
