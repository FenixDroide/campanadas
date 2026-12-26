import React from 'react';
import { GrapeResult } from '../types';
import { CHIME_INTERVAL, T_CELEBRATION_START } from '../config/constants';

interface GrapeGridProps {
  /** Uva que toca: la de la campanada que suena, se hayan comido las que se hayan comido. 0 si no suena ninguna */
  current: number;
  grapeStatus: Record<number, GrapeResult>;
  /** Uva renderizada en 3D; null en la versión plana */
  image: string | null;
  onEat: (grapeNumber: number) => void;
}

const BADGE: Record<GrapeResult, { glyph: string; cls: string; label: string }> = {
  perfect: { glyph: '★', cls: 'bg-oro text-tinta', label: 'justo a tiempo' },
  good: { glyph: '✓', cls: 'bg-uva text-tinta', label: 'a tiempo' },
  miss: { glyph: '✕', cls: 'bg-ladrillo text-piedra', label: 'fuera de tiempo' },
};

/** Lo que dura la luz de una uva: hasta la siguiente campanada o, en la última, hasta la celebración */
const lightMs = (n: number) => Math.min(CHIME_INTERVAL, T_CELEBRATION_START - (n - 1) * CHIME_INTERVAL);

const FlatGrape: React.FC = () => (
  <svg viewBox="0 0 48 52" className="h-full w-full" aria-hidden="true">
    <path d="M24 9 Q25 3 31 1" stroke="#5a4a2a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <ellipse cx="24" cy="30" rx="17" ry="21" fill="#a3cc45" />
    <ellipse cx="24" cy="30" rx="17" ry="21" fill="url(#sombraUva)" />
    <ellipse cx="17" cy="22" rx="6" ry="4" fill="#fff" opacity="0.55" transform="rotate(-30 17 22)" />
  </svg>
);

const GrapeGrid: React.FC<GrapeGridProps> = ({ current, grapeStatus, image, onEat }) => {
  const eatenCount = Object.keys(grapeStatus).length;

  return (
    <div className="mx-auto w-full max-w-md">
      <svg width="0" height="0" className="absolute">
        <defs>
          <radialGradient id="sombraUva" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#1f3a05" stopOpacity="0.55" />
          </radialGradient>
        </defs>
      </svg>

      <ul className="grid grid-cols-6 gap-1" aria-label={`Uvas: ${eatenCount} de 12 comidas`}
        style={{ '--luz': `${lightMs(current)}ms` } as React.CSSProperties}>
        {[...Array(12)].map((_, i) => {
          const n = i + 1;
          const status = grapeStatus[n];
          return (
            <li key={n} className="relative">
              <button
                data-grape-id={n}
                onClick={() => onEat(n)}
                disabled={!!status}
                aria-label={status ? `Uva ${n}, ${BADGE[status].label}` : `Comer uva ${n}`}
                className="relative flex h-15 w-full touch-manipulation items-center justify-center rounded-2xl transition-transform focus-visible:outline-2 focus-visible:outline-oro active:scale-90"
              >
                {/* Es solo una guía: se puede tocar cualquiera */}
                {n === current && <span aria-hidden="true" className="uva-luz absolute inset-0 -m-3" />}
                <span className={`relative h-14 w-13 transition-all duration-300 ${status ? 'scale-75 opacity-20' : n === current ? 'uva-objetivo' : ''}`}>
                  {image ? <img src={image} alt="" draggable={false} className="h-full w-full object-contain" /> : <FlatGrape />}
                  <span aria-hidden="true" className="absolute inset-x-0 top-[59%] -translate-y-1/2 text-center text-base font-black text-[#1f3505]">{n}</span>
                </span>
              </button>
              {status && (
                <span aria-hidden="true"
                  className={`subir pointer-events-none absolute inset-0 m-auto flex h-8 w-8 items-center justify-center rounded-full text-base font-black ${BADGE[status].cls}`}>
                  {BADGE[status].glyph}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default React.memo(GrapeGrid);
