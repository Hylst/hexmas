// Tous les sons sont générés procéduralement avec la Web Audio API (aucun fichier audio).
export class AudioSynthesizer {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private windFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  private droneGain!: GainNode;
  private paused = false;
  muted = false;

  /** À appeler depuis un geste utilisateur (clic sur ENVOLER). */
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.75;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      // buffer de bruit blanc (2 s, bouclé)
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // sifflement du vent : bruit filtré continu
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = "bandpass";
      this.windFilter.Q.value = 0.9;
      this.windFilter.frequency.value = 400;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.0;
      src.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      src.start();

      // nappe sombre très discrète (accord mineur)
      this.droneGain = ctx.createGain();
      this.droneGain.gain.value = 0.0;
      this.droneGain.connect(this.master);
      [55, 82.4, 98, 130.8].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i % 2 ? "triangle" : "sine";
        o.frequency.value = f;
        o.detune.value = (i - 1.5) * 6;
        const g = ctx.createGain();
        g.gain.value = 0.25;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.07 + i * 0.03;
        const lg = ctx.createGain();
        lg.gain.value = 0.12;
        lfo.connect(lg);
        lg.connect(g.gain);
        o.connect(g);
        g.connect(this.droneGain);
        o.start();
        lfo.start();
      });
      this.droneGain.gain.setTargetAtTime(0.16, ctx.currentTime, 2);
    }
    if (this.ctx.state === "suspended" && !this.paused) void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.75, this.ctx.currentTime, 0.05);
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** Vent : la fréquence du filtre monte avec la vitesse. */
  setWind(speedRatio: number, boosting: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windFilter.frequency.setTargetAtTime(260 + speedRatio * 780 + (boosting ? 700 : 0), t, 0.12);
    this.windGain.gain.setTargetAtTime(0.045 + speedRatio * 0.085 + (boosting ? 0.06 : 0), t, 0.2);
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
    lowpass = 0,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = lowpass;
      g.connect(f);
      f.connect(this.master);
    } else g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loopStart = Math.random();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t, Math.random(), dur + 0.05);
  }

  /** "Pew" descendant */
  playShoot() {
    this.tone(1250, 170, 0.2, "sawtooth", 0.13, 0, 2800);
    this.tone(1900, 420, 0.1, "sine", 0.1);
    this.noiseBurst(0.07, 0.05, "highpass", 3000, 6000);
  }

  /** Accord dissonant aigu : le sort touche le traîneau. */
  playImpact() {
    [987.8, 1046.5, 1568, 1661.2].forEach((f, i) => this.tone(f, f * 0.985, 0.5, i % 2 ? "triangle" : "square", 0.045, i * 0.006, 5000));
    this.noiseBurst(0.12, 0.12, "bandpass", 2500, 700);
  }

  /** Dégâts subis par la sorcière. */
  playDamage() {
    this.tone(150, 38, 0.5, "sine", 0.35);
    this.tone(233, 220, 0.45, "sawtooth", 0.09, 0, 900);
    this.tone(246.9, 233, 0.45, "sawtooth", 0.09, 0, 900);
    this.noiseBurst(0.4, 0.28, "lowpass", 2400, 120);
  }

  /** Carillon cristallin : anneau d'ombre. */
  playChime() {
    [1318.5, 1568, 1975.5, 2637, 3136].forEach((f, i) => {
      this.tone(f, f, 1.0, "sine", 0.07, i * 0.065);
      this.tone(f * 2.76, f * 2.76, 0.45, "sine", 0.018, i * 0.065);
    });
  }

  playPotion() {
    this.tone(320, 760, 0.18, "sine", 0.14);
    this.tone(480, 1100, 0.2, "sine", 0.12, 0.12);
    this.tone(700, 1500, 0.25, "triangle", 0.08, 0.24);
  }

  playBoost() {
    this.noiseBurst(0.7, 0.2, "bandpass", 250, 2800);
    this.tone(180, 520, 0.5, "sawtooth", 0.05, 0, 1200);
  }

  playExplosion() {
    this.noiseBurst(0.7, 0.4, "lowpass", 1800, 70);
    this.tone(110, 28, 0.6, "sine", 0.3);
    this.tone(1318, 1244, 0.25, "square", 0.03, 0, 3000);
  }

  playWarning() {
    for (let i = 0; i < 4; i++) this.noiseBurst(0.04, 0.09, "highpass", 5000, 8000, i * 0.09);
    this.tone(880, 880, 0.12, "sine", 0.05);
  }

  playThrow() {
    this.tone(520, 300, 0.25, "triangle", 0.07, 0, 1600);
    this.tone(660, 330, 0.25, "triangle", 0.06, 0.1, 1600);
  }

  playIceRing() {
    [2093, 2349, 2637, 3136].forEach((f, i) => this.tone(f, f, 0.5, "triangle", 0.04, i * 0.04));
    this.noiseBurst(0.35, 0.1, "highpass", 3500, 7000);
  }

  playVictory() {
    [261.6, 311.1, 392, 523.3, 622.3, 784].forEach((f, i) => this.tone(f, f, 0.7, "triangle", 0.11, i * 0.13, 3000));
    this.noiseBurst(1.2, 0.2, "lowpass", 3000, 100);
  }

  playDefeat() {
    [392, 349.2, 311.1, 261.6, 196].forEach((f, i) => this.tone(f, f * 0.97, 0.7, "sawtooth", 0.08, i * 0.28, 900));
  }

  playClick() {
    this.tone(660, 990, 0.09, "triangle", 0.08);
  }

  dispose() {
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
  }
}
