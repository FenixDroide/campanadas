import React from 'react';
import { FaceEntrance } from '../types';

/**
 * Torre del reloj de la Casa de Correos (Puerta del Sol), simplificada.
 * Coordenadas en un viewBox de 240 x 330. La esfera está centrada en (120, 232).
 */

export const DIAL = { cx: 120, cy: 232, r: 66, vbW: 240, vbH: 330 };

interface TowerProps {
  hours: number;
  minutes: number;
  seconds: number;
  /** 0 = bola arriba, 1 = bola abajo */
  ballProgress: number;
  /** Número de campanada (0 si no está sonando) — cada cambio lanza una onda */
  chime: number;
  /** Contenido que se superpone exactamente sobre la esfera (la cara) */
  overlay?: React.ReactNode;
  overlayVisible?: boolean;
  /** Lado por el que entra girando */
  entrance: FaceEntrance;
}

const ROMANS = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

const Tower: React.FC<TowerProps> = ({
  hours, minutes, seconds, ballProgress, chime, overlay, overlayVisible, entrance,
}) => {
  const { cx, cy, r } = DIAL;
  const sDeg = (seconds / 60) * 360;
  const mDeg = ((minutes + seconds / 60) / 60) * 360;
  const hDeg = (((hours % 12) + minutes / 60) / 12) * 360;

  // La bola cuelga dentro del templete
  const BALL_TOP = 86;
  const BALL_BOTTOM = 108;
  const ballY = BALL_TOP + (BALL_BOTTOM - BALL_TOP) * Math.min(Math.max(ballProgress, 0), 1);
  const ballMoving = ballProgress > 0 && ballProgress < 1;

  return (
    <div className="relative w-full" style={{ aspectRatio: `${DIAL.vbW} / ${DIAL.vbH}` }}>
      <svg viewBox={`0 0 ${DIAL.vbW} ${DIAL.vbH}`} className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="piedra" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#f6efdf" />
            <stop offset="1" stopColor="#d9ccb0" />
          </linearGradient>
          <linearGradient id="fundido" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0.72" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id="fundir">
            <rect width="240" height="330" fill="url(#fundido)" />
          </mask>
          <radialGradient id="oro" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset="0.45" stopColor="#f2b632" />
            <stop offset="1" stopColor="#a8700f" />
          </radialGradient>
          <linearGradient id="hierro" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#3b3d57" />
            <stop offset="0.45" stopColor="#767a9c" />
            <stop offset="1" stopColor="#34364e" />
          </linearGradient>
          <pattern id="ladrillo" width="14" height="8" patternUnits="userSpaceOnUse">
            <rect width="14" height="8" fill="#7a2f20" />
            <path d="M0.5 0.5h12v3h-12z M-6.5 4.5h12v3h-12z M7.5 4.5h12v3h-12z" fill="#9a412d" />
          </pattern>
          <radialGradient id="esfera" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#fffdf6" />
            <stop offset="1" stopColor="#efe4c8" />
          </radialGradient>
          <filter id="halo" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>

        {/* Veleta y cúpula */}
        <g stroke="#6a6d8e" fill="none" strokeWidth="1.5" strokeLinecap="round">
          <path d="M120 6 V34 M113 13 H127" />
          <ellipse cx="120" cy="24" rx="8" ry="2.5" />
        </g>
        <circle cx="120" cy="33" r="3.5" fill="#6a6d8e" />
        <path d="M83 70 C83 48 98 36 120 36 C142 36 157 48 157 70 Z" fill="url(#hierro)" />
        <path d="M106 70 C107 52 112 40 120 36 C128 40 133 52 134 70 M83 70 C83 48 98 36 120 36 C142 36 157 48 157 70" stroke="#2f314a" strokeWidth="1.5" fill="none" />
        <path d="M78 70 H162 L158 77 H82 Z" fill="#4b4d68" />

        {/* Templete: columnas del fondo, bola y columnas de delante */}
        <rect x="84" y="77" width="72" height="52" fill="#ffb950" opacity="0.1" />
        <g fill="#34364e">
          <rect x="99" y="77" width="3" height="52" />
          <rect x="138" y="77" width="3" height="52" />
        </g>
        <circle cx={cx} cy={ballY} r="16" fill="#f2b632" opacity={ballMoving ? 0.55 : 0.3} filter="url(#halo)" />
        <circle cx={cx} cy={ballY} r="8" fill="url(#oro)" stroke="#a8700f" strokeWidth="0.8" />
        <g fill="#5d6080">
          <rect x="83" y="77" width="4" height="58" />
          <rect x="106" y="77" width="4" height="58" />
          <rect x="130" y="77" width="4" height="58" />
          <rect x="153" y="77" width="4" height="58" />
        </g>
        <path d="M85 116 H108 M132 116 H155" stroke="#5d6080" strokeWidth="1.5" />

        {/* Campanas en las esquinas */}
        {[[60, 0.85], [180, 1.05]].map(([x, k]) => (
          <g key={x} transform={`translate(${x} 136) scale(${k})`}>
            <path d="M-13 2 V-33 M13 2 V-33 M-16 -28 H16" stroke="#5d6080" strokeWidth="2" strokeLinecap="round" />
            <path d="M-4 -27 H4 C7 -20 6 -12 11 -5 H-11 C-6 -12 -7 -20 -4 -27 Z" fill="#8a7a5c" stroke="#4a4030" strokeWidth="0.8" />
            <circle cy="-4" r="2.2" fill="#2b2840" />
          </g>
        ))}

        {/* Torre de piedra con paño de ladrillo y frontón */}
        <path d="M78 138 L120 118 L162 138 Z" fill="#e9dfc8" />
        <path d="M96 135.5 L120 124 L144 135.5 Z" fill="url(#ladrillo)" />
        <g mask="url(#fundir)">
          <rect x="30" y="150" width="180" height="180" fill="url(#piedra)" />
          {[...Array(9)].map((_, i) => (
            <path key={i} d={`M30 ${168 + i * 18} H44 M196 ${168 + i * 18} H210`} stroke="#a89672" strokeWidth="1.2" />
          ))}
          <rect x="44" y="153" width="152" height="158" fill="url(#ladrillo)" />
        </g>
        <rect x="18" y="138" width="204" height="6" rx="1" fill="#f3ead6" />
        <rect x="25" y="144" width="190" height="7" fill="#d9ccb0" />

        {/* Esfera */}
        <circle cx={cx} cy={cy} r={r + 8} fill="#4b4d68" />
        <circle cx={cx} cy={cy} r={r + 2} fill="#2b2840" />
        <circle cx={cx} cy={cy} r={r} fill="url(#esfera)" />

        {[...Array(60)].map((_, i) => {
          const a = (i * 6 * Math.PI) / 180;
          const long = i % 5 === 0;
          const r1 = r - (long ? 7 : 4);
          return (
            <line
              key={i}
              x1={cx + Math.sin(a) * r1} y1={cy - Math.cos(a) * r1}
              x2={cx + Math.sin(a) * (r - 1.5)} y2={cy - Math.cos(a) * (r - 1.5)}
              stroke="#2b2840" strokeWidth={long ? 1.6 : 0.6}
            />
          );
        })}

        {ROMANS.map((n, i) => {
          const a = (i * 30 * Math.PI) / 180;
          const rr = r - 17;
          return (
            <text
              key={n}
              x={cx + Math.sin(a) * rr} y={cy - Math.cos(a) * rr}
              textAnchor="middle" dominantBaseline="central"
              fontFamily="Cinzel, Georgia, serif" fontWeight="700" fontSize="11" fill="#2b2840"
            >
              {n}
            </text>
          );
        })}

        {/* Agujas */}
        <g strokeLinecap="round">
          <line x1={cx} y1={cy + 6} x2={cx} y2={cy - 34} stroke="#1d1a2e" strokeWidth="4.5" transform={`rotate(${hDeg} ${cx} ${cy})`} />
          <line x1={cx} y1={cy + 8} x2={cx} y2={cy - 52} stroke="#1d1a2e" strokeWidth="3" transform={`rotate(${mDeg} ${cx} ${cy})`} />
          <line x1={cx} y1={cy + 12} x2={cx} y2={cy - 56} stroke="#9e3b2a" strokeWidth="1.3" transform={`rotate(${sDeg} ${cx} ${cy})`} />
        </g>
        <circle cx={cx} cy={cy} r="4" fill="#f2b632" stroke="#1d1a2e" strokeWidth="1.2" />
      </svg>

      {/* Onda dorada en cada campanada */}
      {chime > 0 && (
        <div
          key={chime}
          className="onda pointer-events-none absolute rounded-full border-4 border-oro"
          style={dialBox(8)}
        />
      )}

      {/* La cara, encajada sobre la esfera */}
      <div
        className={`absolute transition-all duration-300 ${overlayVisible ? `cara-${entrance} scale-100 opacity-100` : 'pointer-events-none scale-90 opacity-0'}`}
        style={dialBox(8)}
      >
        {overlay}
      </div>
    </div>
  );
};

/** Caja (en %) que ocupa la esfera dentro de la torre, con margen extra opcional en unidades del viewBox */
function dialBox(extra = 0): React.CSSProperties {
  const { cx, cy, r, vbW, vbH } = DIAL;
  const rr = r + extra;
  return {
    left: `${((cx - rr) / vbW) * 100}%`,
    top: `${((cy - rr) / vbH) * 100}%`,
    width: `${((2 * rr) / vbW) * 100}%`,
    height: `${((2 * rr) / vbH) * 100}%`,
  };
}

export default React.memo(Tower);
