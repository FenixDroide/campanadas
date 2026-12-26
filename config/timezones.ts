import { TARGET_DATE } from './constants';

/** Zona IANA elegida, o null para usar la hora del dispositivo */
export type Zone = string | null;

const STORAGE_KEY = 'uso-horario';

/** Las más probables, con su nombre en español */
export const COMMON_ZONES: [zone: string, name: string][] = [
  ['Europe/Madrid', 'Madrid'],
  ['Atlantic/Canary', 'Canarias'],
  ['America/Bogota', 'Bogotá'],
  ['America/Argentina/Buenos_Aires', 'Buenos Aires'],
  ['America/Caracas', 'Caracas'],
  ['America/Mexico_City', 'Ciudad de México'],
  ['America/Havana', 'La Habana'],
  ['America/Lima', 'Lima'],
  ['Europe/London', 'Londres'],
  ['America/Los_Angeles', 'Los Ángeles'],
  ['America/Montevideo', 'Montevideo'],
  ['America/New_York', 'Nueva York'],
  ['America/Guayaquil', 'Quito'],
  ['America/Santiago', 'Santiago de Chile'],
  ['America/Santo_Domingo', 'Santo Domingo'],
  ['Asia/Tokyo', 'Tokio'],
];

const REGIONS: Record<string, string> = {
  Africa: 'África', America: 'América', Antarctica: 'Antártida', Arctic: 'Ártico', Asia: 'Asia',
  Atlantic: 'Atlántico', Australia: 'Australia', Europe: 'Europa', Indian: 'Índico', Pacific: 'Pacífico',
};

const cityOf = (zone: string) => zone.slice(zone.indexOf('/') + 1).replace(/_/g, ' ').split('/').reverse().join(', ');
export const zoneName = (zone: string) => COMMON_ZONES.find(([z]) => z === zone)?.[1] ?? cityOf(zone);

/** El resto de zonas del navegador, agrupadas por región */
export function otherZones(): [region: string, zones: [zone: string, name: string][]][] {
  const common = new Set(COMMON_ZONES.map(([z]) => z));
  // Los navegadores antiguos no dan la lista: se quedan con las habituales
  const all = Intl.supportedValuesOf?.('timeZone') ?? [];
  return Object.entries(REGIONS)
    .map(([key, region]): [string, [string, string][]] => [
      region,
      all.filter((z) => z.startsWith(`${key}/`) && !common.has(z)).map((z): [string, string] => [z, cityOf(z)]),
    ])
    .filter(([, zones]) => zones.length > 0);
}

/** Lo que marca el reloj de la zona en ese instante, menos la hora UTC */
function utcOffset(zone: string, instant: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wall - Math.floor(instant / 1000) * 1000;
}

/**
 * Milisegundos que hay que sumar a la hora real para que la medianoche de TARGET_DATE caiga en la de la zona.
 * Así el resto de la app (agujas, sonido, puntuación) no necesita saber nada de usos horarios.
 */
export function zoneShift(zone: Zone): number {
  if (!zone) return 0;
  const d = TARGET_DATE;
  const wall = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  const guess = wall - utcOffset(zone, wall);
  return d.getTime() - (wall - utcOffset(zone, guess));
}

export function loadZone(): Zone {
  try {
    const zone = localStorage.getItem(STORAGE_KEY);
    if (zone) utcOffset(zone, Date.now()); // lanza un error si el navegador no la conoce
    return zone;
  } catch {
    return null;
  }
}

export function saveZone(zone: Zone) {
  try {
    if (zone) localStorage.setItem(STORAGE_KEY, zone);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
}
