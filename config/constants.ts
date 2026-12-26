// TIME CONFIGURATION
const isNewYearsDay = (d: Date) => d.getMonth() === 0 && d.getDate() === 1;
/** El año que empieza en la próxima Nochevieja. Durante el 1 de enero sigue siendo el que acaba de empezar. */
const startingYear = (d: Date) => (isNewYearsDay(d) ? d.getFullYear() : d.getFullYear() + 1);

// Medianoche del próximo 1 de enero, según el reloj del dispositivo.
// Para probar se puede poner otra fecha: new Date(2026, 11, 26, 13, 30, 0)
export const TARGET_DATE = new Date(startingYear(new Date()), 0, 1, 0, 0, 0);
/** Año que se felicita; correcto también con una fecha de prueba de diciembre */
export const NEW_YEAR = startingYear(TARGET_DATE);
export const CHIME_INTERVAL = 3500; // 3.5 seconds per chime

// Time thresholds (relative to target time 0, in milliseconds)
// Como en el reloj real: la bola se suelta 28 s antes, tarda unos 7 s en bajar y luego dan los cuartos
export const T_CARILLON_START = -28000;
export const T_BALL_DOWN = -21000;
export const T_QUARTERS_START = -18000;
// La cámara empieza a acercarse despacio poco antes de que la bola llegue abajo y se para justo en el primer cuarto
export const T_ZOOM_START = T_BALL_DOWN - 2000;
export const T_ZOOM_END = T_QUARTERS_START;
export const QUARTER_INTERVAL = 4000;
export const T_GAP_START = -3000;
export const T_CELEBRATION_START = 12 * CHIME_INTERVAL - (CHIME_INTERVAL / 2); // Start of celebration phase

// MOUTH ANIMATION
export const MOUTH_OPEN_DURATION = 1000; // ms
// En las campanadas se ve el reloj; la cara sale al comer una uva y se va este rato después de la última
export const FACE_DURATION = 1800; // ms

// ATRAGANTARSE
// Cada uva suma uno y cada CHOKE_RELIEF_MS sin comer resta uno. A partir de CHOKE_START la cara
// se va poniendo morada, del todo en CHOKE_FULL. Comiendo una por campanada no se llega nunca.
export const CHOKE_START = 2;
export const CHOKE_FULL = 5;
export const CHOKE_RELIEF_MS = 800;

// FIREWORKS CONFIGURATION
export const FIREWORKS_DURATION = 15 * 1000; // 15 seconds
export const FIREWORKS_COLORS = ['#f2b632', '#ffe08a', '#ffffff', '#a3cc45', '#c2304a'];

// MESSAGE OVERLAY
export const MESSAGE_AUTO_CLOSE_MS = 2200;

// ENSAYO
export const REHEARSAL_LEAD_MS = 29500; // empieza justo antes de que baje la bola
export const REHEARSAL_CLOSE_MS = 10 * 60 * 1000; // desde aquí no se empiezan ensayos: solo se puede compartir
export const REHEARSAL_CUTOFF_MS = 40000; // y a esta distancia se corta el que siga en marcha

// La pantalla no se apaga desde 10 minutos antes hasta 10 después
export const WAKE_LOCK_WINDOW_MS = 10 * 60 * 1000;

// Tiempo para disfrutar de la celebración antes de enseñar el resultado
export const RESULT_DELAY_MS = 5000;

// SCORING
// Una uva cuenta si se come durante su campanada; si es en el primer segundo, es "justo a tiempo".
export const PERFECT_WINDOW_MS = 1000;
