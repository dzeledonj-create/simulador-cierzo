# Simulador de cierzo · Zaragoza

Plaza 3D inspirada en la del Pilar donde sopla el viento **real** de Zaragoza (AEMET OpenData, estación 9434 Zaragoza Aeropuerto). La velocidad, las rachas y la dirección se convierten en fuerzas aerodinámicas que Havok aplica a cada objeto: sillas, mesas, vasos, sombrillas, pizarras de menú, periódicos y sombreros. Los peatones se inclinan contra el viento, caminan más despacio de cara al cierzo, se sujetan el sombrero y corren detrás de él cuando se les vuela.

Funciona en escritorio, en móvil y en realidad virtual (WebXR).

## Puesta en marcha

```bash
npm install
cp .env.example .env      # en Windows: copy .env.example .env
# pega tu clave en AEMET_API_KEY (gratis en https://opendata.aemet.es/centrodedescargas/altaUsuario)
npm run dev               # http://localhost:5173
```

Sin clave, el simulador arranca con un cierzo típico simulado (45 km/h, rachas de 72 km/h, del ONO) y lo indica en el panel.

Producción:

```bash
npm run build
npm start                 # http://localhost:3000 (sirve dist/ y /api/viento)
```

## Controles

| Acción | Escritorio | Realidad virtual |
| --- | --- | --- |
| Mover la cámara | Arrastrar / rueda / flechas | Teletransporte con el joystick |
| Coger y lanzar un objeto | Arrastrar y soltar (la rueda acerca o aleja) | Apuntar y mantener el gatillo |
| Quitar un sombrero | Clic sobre él | Gatillo sobre él |
| Ráfaga | `Espacio` o botón | Botón «¡Ráfaga!» del panel 3D |
| Recolocar la terraza | `R` | Botón del panel 3D |
| Sonido del viento | `S` | — |
| Viento manual | Panel «Controles» | «Más / Menos viento» |

## Cómo funciona

- **`server/aemet.js`**: pide `observacion/convencional/datos/estacion/{idema}` a AEMET, sigue la URL de `datos`, decodifica ISO-8859-15 y devuelve la última lectura y la serie de las últimas 24 horas. Cachea 10 minutos. La clave solo existe en el servidor.
- **`src/fisica/viento.js`**: es el campo de viento. Parte de la lectura de AEMET y le añade:
  - manchas de racha que avanzan con el viento medio (ruido 2D);
  - oscilación de dirección de ±9°;
  - turbulencia lateral y vertical;
  - perfil vertical, porque AEMET mide a 10 m;
  - frentes de ráfaga manuales que cruzan la plaza.
- **`src/fisica/arrastre.js`**: en cada paso de Havok calcula la velocidad relativa aire-objeto y aplica la fuerza en el centro de presión:
  - objetos romos: `½·ρ·Cd·A·|v|·v`;
  - placas como lonas, papeles o sombreros: fuerza normal `½·ρ·Cn·A·(n·û)·|v|²`, que da sustentación al inclinarse. Por eso las sombrillas cabecean y salen volando.
  
  La fuerza se limita en objetos muy ligeros para que la integración no oscile.
- **Sombrillas**: van unidas a su base de 30 kg con una `LockConstraint`. Cuando la fuerza sobre la lona supera entre 380 y 580 N, la unión se rompe.
- **Peatones**: el modelo y la animación son procedurales. Llevan un colisionador cinemático que empuja el mobiliario.
- **Otros efectos**: la bandera de Aragón, el anemómetro, la veleta, las estelas de viento, el polvo y el chorro de la fuente también responden al viento local.

## Realismo
- **Texturas con relieve** (`src/escena/texturas.js`): losas de granito, asfalto, ladrillo, sillería, revoco con balconeras, tejas vidriadas y corteza de plátano. Se generan por código con mapa de color, de normales y de rugosidad, sin descargar imágenes.
- **Geometría** (`src/escena/plaza.js`, `geometria.js`): soportales con arcos de medio punto, balcones de forja, escaparates, basílica con pilastras, ventanales, portadas, cúpulas sobre tambor y torres con cuerpo de campanas, fuente con taza, farolas fernandinas y plátanos con ramas y hojas.
- **Viento** (`src/fisica/viento.js`): turbulencia que viaja con el viento, con intensidad deducida de la relación racha/media de AEMET; rachas que cruzan la plaza cada 15–40 s; perfil vertical urbano; abrigo a sotavento de los edificios.
- **Objetos** (`src/fisica/arrastre.js`): el área frontal depende de la orientación, la velocidad relativa incluye el giro del objeto y el centro de presión de papeles y sombreros se desplaza, por eso aletean y dan vueltas.
- **Peatones** (`src/escena/peatones.js`): ciclo de marcha con rodillas y tobillos, braceo, faldón del abrigo que ondea, paso más corto y piernas abiertas con viento fuerte, brazo delante de la cara, giro de espaldas a las rachas y traspiés.
## Calidad gráfica
Materiales físicos (PBR), cielo físico que se refleja en los materiales, tone mapping ACES y sombras suaves (`src/escena/ambiente.js` y `src/escena/materiales.js`). En escritorio se añade oclusión ambiental (SSAO) y sombras de 4096 px. En móviles y visores se desactivan. Para forzar un modo: `http://localhost:5173/?calidad=alta` o `?calidad=baja`.
## Realidad virtual

WebXR exige HTTPS o `localhost`. Para probar en unas Meta Quest conectadas por USB:

```bash
adb reverse tcp:5173 tcp:5173
```

Después abre `http://localhost:5173` en el navegador del visor y pulsa el icono de las gafas.

## Tecnologías

Babylon.js 9, Havok Physics (WebAssembly), WebXR, Babylon GUI, Web Audio API y Vite.
