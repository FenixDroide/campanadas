import { BellSound, playBellLive, renderBell } from './bells';

class AudioService {
  private context: AudioContext | null = null;

  private getContext(): AudioContext {
    if (!this.context) {
      this.context = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return this.context;
  }

  /** Con el sonido bloqueado, lo programado se acumula y suena todo de golpe al desbloquearlo: mejor callar */
  private get muted() {
    return this.getContext().state !== 'running';
  }

  /** Al volver a la pestaña, reanuda el sonido si ya estaba permitido */
  public wake = () => {
    if (this.context && document.visibilityState === 'visible') this.context.resume().catch(() => {});
  };

  public init() {
    const ctx = this.getContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(console.error);
    }
    // Pre-warm the context
    try {
      const emptySource = ctx.createBufferSource();
      emptySource.start();
      emptySource.stop();
    } catch(e) {}
  }

  private bells: Partial<Record<BellSound, AudioBuffer>> = {};
  private bellBus: GainNode | null = null;

  /** Deja las campanas preparadas; no necesita permiso para sonar */
  public prepare = () => {
    (['chime', 'quarter', 'carillon'] as const).forEach((sound) => {
      renderBell(sound).then((buffer) => { this.bells[sound] = buffer; }).catch(console.error);
    });
  };

  private playBell(sound: BellSound) {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!this.bellBus) {
      // Las campanadas se solapan entre sí: el compresor evita que saturen
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.25;
      this.bellBus = ctx.createGain();
      this.bellBus.connect(limiter).connect(ctx.destination);
    }
    const buffer = this.bells[sound];
    if (!buffer) return playBellLive(ctx, this.bellBus, sound);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.bellBus);
    source.start();
  }

  /** Apaga las campanas que aún resuenan (al salir de un ensayo) */
  public hushBells() {
    const bus = this.bellBus;
    if (!bus || !this.context) return;
    this.bellBus = null;
    bus.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
    setTimeout(() => bus.disconnect(), 600);
  }

  /** Repique mientras baja la bola */
  public playCarillon() {
    this.playBell('carillon');
  }

  /** Un cuarto: dos campanas, aguda y grave */
  public playQuarter() {
    this.playBell('quarter');
  }

  public playChime() {
    this.playBell('chime');
  }

  public playFireworkExplosion() {
    if (this.muted) return;
    const ctx = this.getContext();
    const t = ctx.currentTime;
    
    const bufferSize = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1); 
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, t);
    filter.frequency.exponentialRampToValueAtTime(50, t + 0.4);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.4, t); 
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    
    noise.playbackRate.value = 0.8 + Math.random() * 0.4;
    noise.start(t);
  }

  public playCelebrationCrowd() {
    if (this.muted) return;
    const ctx = this.getContext();
    const t = ctx.currentTime;
    const duration = 15.0; 

    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1000;
    
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.3, t + 1); 
    
    for(let i = 1; i < duration - 1; i += 0.5) {
        gain.gain.linearRampToValueAtTime(0.2 + Math.random() * 0.2, t + i);
    }
    gain.gain.linearRampToValueAtTime(0, t + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(t);

    const numShouts = 40;
    for (let i = 0; i < numShouts; i++) {
        const start = t + Math.random() * (duration - 2);
        this.playHappyShout(start);
    }
  }

  public playGulp() {
    if (this.muted) return;
    const ctx = this.getContext();
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, t);
    osc.frequency.exponentialRampToValueAtTime(150, t + 0.15);

    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.8, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.25);
  }

  private playHappyShout(startTime: number) {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const type = Math.random();
      osc.type = type > 0.6 ? 'sawtooth' : (type > 0.3 ? 'triangle' : 'sine');

      const freqStart = 600 + Math.random() * 900;
      const freqEnd = freqStart + (Math.random() * 600 - 200); 
      const dur = 0.2 + Math.random() * 0.6; 

      osc.frequency.setValueAtTime(freqStart, startTime);
      osc.frequency.linearRampToValueAtTime(freqEnd, startTime + dur);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.05, startTime + 0.05); 
      gain.gain.linearRampToValueAtTime(0, startTime + dur);

      if (osc.type === 'sawtooth') {
          const lpf = ctx.createBiquadFilter();
          lpf.type = 'lowpass';
          lpf.frequency.value = 2000;
          osc.connect(lpf);
          lpf.connect(gain);
      } else {
          osc.connect(gain);
      }

      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + dur);
  }
}

export default new AudioService();