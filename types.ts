export enum AppPhase {
  COUNTDOWN,
  CARILLON,    // La bola baja (approx 35s before)
  QUARTERS,    // Los Cuartos (4 double chimes)
  GAP,         // Silence before midnight
  CHIMES,      // The 12 grapes
  CELEBRATION
}

export interface TimeState {
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds: number;
  totalSecondsLeft: number;
}

export interface FlyingGrapeState {
  id: number;
  startPos: { x: number; y: number };
  endPos: { x: number; y: number };
}

export type GrapeResult = 'perfect' | 'good' | 'miss';

/** Por dónde entra girando la cara; se elige al azar cada vez que sale */
export type FaceEntrance = 'abajo' | 'izquierda' | 'derecha';
