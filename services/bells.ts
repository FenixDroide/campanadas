/**
 * Las campanas del reloj de la Puerta del Sol, sintetizadas (no hay ninguna grabación).
 *
 * Diámetros según el inventario de campaners.com: horas 100 cm, cuartos 70 y 60 cm, más el
 * timbre hemisférico que suena mientras baja la bola. Una campana de 1 m da más o menos un la
 * (440 Hz) y el tono sube en proporción inversa al diámetro; las notas exactas no están publicadas.
 */
const RATE = 44100;
const HOUR_HZ = 440;

export type BellSound = 'carillon' | 'quarter' | 'chime';

/** [proporción respecto a la nota, volumen, segundos que tarda en apagarse] en una campana de 1 m */
type Partial = readonly [ratio: number, gain: number, decay: number];

// Parciales de campana de torre: zumbido grave, nota, tercera menor, quinta, octava y brillo del golpe
const TOWER: Partial[] = [
  [0.5, 0.42, 11], [1, 0.5, 6], [1.19, 0.4, 5], [1.5, 0.12, 2.6], [2, 0.6, 3.6], [2.52, 0.16, 1.6],
  [3.01, 0.34, 1.9], [4.17, 0.22, 1.1], [5.43, 0.13, 0.7], [6.8, 0.08, 0.45], [8.2, 0.05, 0.3],
];

// Timbre hemisférico: sin zumbido, más metálico y corto
const GONG: Partial[] = [[1, 0.5, 1.5], [2.71, 0.38, 0.9], [5.02, 0.2, 0.5], [7.9, 0.1, 0.25]];

function strike(ctx: BaseAudioContext, out: AudioNode, at: number, hz: number, partials: Partial[], size: number, volume: number) {
  partials.forEach(([ratio, gain, decay]) => {
    const length = decay * size;
    // Ninguna campana es perfectamente redonda: cada parcial son dos tonos casi iguales que laten
    [-1, 1].forEach((side) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.value = hz * ratio + side * (0.25 + ratio * 0.12);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(gain * volume * (side < 0 ? 0.6 : 0.4), at + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, at + 0.003 + length);
      osc.connect(env).connect(out);
      osc.start(at);
      osc.stop(at + length + 0.05);
    });
  });

  // El golpe del martillo
  const noise = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
  noise.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = hz * 5;
  band.Q.value = 0.8;
  const level = ctx.createGain();
  level.gain.value = 0.5 * volume;
  noise.connect(band).connect(level).connect(out);
  noise.start(at);
}

const RECIPES: Record<BellSound, { seconds: number; play: (ctx: BaseAudioContext, out: AudioNode, at: number) => void }> = {
  // Repique mecánico rápido mientras cae la bola: unos 7 segundos
  carillon: {
    seconds: 9.5,
    play: (ctx, out, at) => {
      const step = 0.16;
      for (let i = 0; i * step < 7; i++) {
        // El mecanismo no es un metrónomo: pequeñas diferencias de tiempo y de fuerza
        const jitter = Math.sin(i * 12.9898) * 0.012;
        strike(ctx, out, at + i * step + Math.max(0, jitter), 1050, GONG, 1, i % 2 ? 0.26 : 0.36);
      }
    },
  },
  // Cada cuarto: aguda y grave
  quarter: {
    seconds: 7,
    play: (ctx, out, at) => {
      strike(ctx, out, at, HOUR_HZ / 0.6, TOWER, 0.6, 0.5);
      strike(ctx, out, at + 0.9, HOUR_HZ / 0.7, TOWER, 0.7, 0.55);
    },
  },
  chime: { seconds: 12, play: (ctx, out, at) => strike(ctx, out, at, HOUR_HZ, TOWER, 1, 0.8) },
};

/** Respuesta de la plaza: rebotes en las fachadas y una cola que se apaga */
function plaza(ctx: BaseAudioContext) {
  const length = Math.floor(ctx.sampleRate * 2.4);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate;
      // El aire se come los agudos: filtro paso bajo cada vez más cerrado
      smooth += (Math.random() * 2 - 1 - smooth) * (0.5 * Math.exp(-t * 1.6) + 0.06);
      data[i] = t < 0.03 ? 0 : smooth * Math.exp(-t * 2.6);
    }
    [0.071, 0.128, 0.193, 0.287].forEach((t, i) => {
      data[Math.floor((t + channel * 0.009) * ctx.sampleRate)] += 0.9 / (i + 1);
    });
  }
  return impulse;
}

/** Prepara un sonido entero, eco incluido, para que al tocarlo no cueste nada */
export async function renderBell(sound: BellSound): Promise<AudioBuffer> {
  const { seconds, play } = RECIPES[sound];
  const ctx = new OfflineAudioContext(2, Math.floor(RATE * seconds), RATE);
  const dry = ctx.createGain();
  dry.gain.value = 0.8;
  const reverb = ctx.createConvolver();
  reverb.buffer = plaza(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.4;
  const bus = ctx.createGain();
  bus.connect(dry).connect(ctx.destination);
  bus.connect(reverb).connect(wet).connect(ctx.destination);
  play(ctx, bus, 0);
  const buffer = await ctx.startRendering();

  // Mismo volumen máximo para todos, y final sin chasquido
  let peak = 0;
  const channels = [0, 1].map((c) => buffer.getChannelData(c));
  channels.forEach((d) => { for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); });
  const level = { carillon: 0.5, quarter: 0.7, chime: 0.85 }[sound] / (peak || 1);
  const fade = RATE * 0.8;
  channels.forEach((d) => { for (let i = 0; i < d.length; i++) d[i] *= level * Math.min(1, (d.length - i) / fade); });
  return buffer;
}

/** Sin preparar y sin eco, por si hay que tocarlo antes de que esté listo */
export function playBellLive(ctx: AudioContext, out: AudioNode, sound: BellSound) {
  RECIPES[sound].play(ctx, out, ctx.currentTime);
}
