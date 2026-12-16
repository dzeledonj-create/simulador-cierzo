// Sonido de viento sintetizado con Web Audio: ruido filtrado (rumor) más una banda
// estrecha que silba con las rachas. No usa archivos de audio.

export class SonidoViento {
  constructor() {
    this.ctx = null;
    this.activo = false;
  }

  iniciar() {
    const ctx = new AudioContext();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    // Ruido rosa aproximado (filtro de Paul Kellet, versión corta).
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < datos.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      datos[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer;
    fuente.loop = true;

    this.rumor = ctx.createBiquadFilter();
    this.rumor.type = 'lowpass';
    this.silbido = ctx.createBiquadFilter();
    this.silbido.type = 'bandpass';
    this.silbido.Q.value = 9;

    this.gRumor = ctx.createGain();
    this.gSilbido = ctx.createGain();
    this.maestro = ctx.createGain();
    this.maestro.gain.value = 0;

    fuente.connect(this.rumor).connect(this.gRumor).connect(this.maestro);
    fuente.connect(this.silbido).connect(this.gSilbido).connect(this.maestro);
    this.maestro.connect(ctx.destination);
    fuente.start();
    this.ctx = ctx;
  }

  async alternar() {
    if (!this.ctx) this.iniciar();
    this.activo = !this.activo;
    if (this.activo) await this.ctx.resume();
    this.maestro.gain.setTargetAtTime(this.activo ? 1 : 0, this.ctx.currentTime, 0.3);
    return this.activo;
  }

  /** @param {number} v velocidad del viento (m/s) en la posición de la cámara */
  actualizar(v) {
    if (!this.ctx || !this.activo) return;
    const t = this.ctx.currentTime;
    const x = Math.min(1, v / 25);
    this.rumor.frequency.setTargetAtTime(180 + x * 900, t, 0.25);
    this.gRumor.gain.setTargetAtTime(0.05 + x * 0.9, t, 0.25);
    this.silbido.frequency.setTargetAtTime(500 + x * 1300, t, 0.4);
    this.gSilbido.gain.setTargetAtTime(Math.max(0, x - 0.35) * 0.9, t, 0.4);
  }
}
