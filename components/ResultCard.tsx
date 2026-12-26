import React, { useEffect, useRef, useState } from 'react';
import { GrapeResult } from '../types';

interface ResultCardProps {
  year: number;
  /** Resultado por campanada (1..12): qué tal se comió la uva de esa campanada */
  chimeResults: Record<number, GrapeResult>;
  /** Uvas comidas a destiempo (más de una en la misma campanada) */
  extraTaps: number;
  isRehearsal: boolean;
  /** Ensayo dejado a medias: sólo invita a compartir, sin puntuación */
  isInvite?: boolean;
  onRetry: () => void;
  /** En un ensayo, además vuelve a la cuenta atrás real */
  onClose: () => void;
}

const SITE = window.location.origin;

function verdict(score: number, perfect: number, isRehearsal: boolean): string {
  if (score === 12 && perfect === 12) return 'Doce de doce y sin pestañear. Este año es tuyo.';
  if (score === 12) return 'Las doce dentro. Suerte asegurada para todo el año.';
  if (score >= 9) return 'Casi. Alguna se ha quedado en el plato.';
  if (score >= 5) return 'Media suerte. Hay que ensayar un poco más.';
  if (score >= 1) return isRehearsal ? 'Te ha pillado el toro. Por suerte esto era un ensayo.' : 'Te ha pillado el toro, pero la suerte también cuenta por uvas.';
  return 'Ni una. ¿Estabas brindando?';
}

export function buildShareText(year: number, chimeResults: ResultCardProps['chimeResults'], isRehearsal: boolean) {
  const row = [...Array(12)].map((_, i) => {
    const r = chimeResults[i + 1];
    return r === 'perfect' ? '🟡' : r === 'good' ? '🟢' : '⚫';
  });
  const score = Object.keys(chimeResults).length;
  const head = isRehearsal ? `🔔 Ensayo de las Campanadas ${year}` : `🔔 Campanadas ${year}`;
  return `${head}\n🍇 ${score}/12 uvas a tiempo\n${row.slice(0, 6).join('')}\n${row.slice(6).join('')}\n¿Te atreves? ${SITE}`;
}

const ResultCard: React.FC<ResultCardProps> = ({ year, chimeResults, extraTaps, isRehearsal, isInvite = false, onRetry, onClose }) => {
  const [copied, setCopied] = useState(false);
  const score = Object.keys(chimeResults).length;
  const perfect = Object.values(chimeResults).filter((r) => r === 'perfect').length;
  const text = isInvite
    ? `🔔 Campanadas ${year}\n🍇 Esta Nochevieja recibe el año con las uvas virtuales, te traerán la suerte.\n${SITE}`
    : buildShareText(year, chimeResults, isRehearsal);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // ha cancelado
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* sin permiso para copiar */
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-noche/30 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog" aria-modal="true" aria-labelledby="resultado-titulo">
      <div ref={dialogRef} tabIndex={-1} className="subir relative max-h-full w-full max-w-sm overflow-y-auto outline-none rounded-[28px] bg-piedra p-5 text-tinta shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
        <button onClick={onClose} aria-label="Cerrar"
          className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full text-2xl font-bold text-tinta/70 hover:bg-tinta/10 focus-visible:outline-2 focus-visible:outline-tinta">
          ×
        </button>
        <h2 id="resultado-titulo" className="pr-10 font-display text-2xl font-bold">{isInvite ? 'Que no falte nadie' : isRehearsal ? 'Ensayo terminado' : `¡Feliz ${year}!`}</h2>

        {isInvite ? (
          <p className="mt-3 text-lg leading-snug">Invita a los tuyos a tomar las uvas virtuales esta Nochevieja.</p>
        ) : (
          <>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-6xl leading-none font-bold">{score}</span>
              <span className="text-lg font-bold text-tinta/70">de 12 uvas a tiempo</span>
            </p>

            <div className="mt-3 grid grid-cols-12 gap-1" aria-label="Resultado por campanada">
              {[...Array(12)].map((_, i) => {
                const r = chimeResults[i + 1];
                return (
                  <span key={i} title={`Campanada ${i + 1}`}
                    className={`aspect-square rounded-full ${r === 'perfect' ? 'bg-oro' : r === 'good' ? 'bg-uva' : 'bg-tinta/15'}`} />
                );
              })}
            </div>
            <p className="mt-2 text-sm text-tinta/60">
              <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-oro align-middle" /> justo en la campanada ({perfect})
              <span className="mr-1 ml-3 inline-block h-2.5 w-2.5 rounded-full bg-uva align-middle" /> a tiempo
            </p>

            <p className="mt-3 text-lg leading-snug font-bold">{verdict(score, perfect, isRehearsal)}</p>
            {extraTaps > 0 && (
              <p className="mt-1 text-tinta/70">Y {extraTaps === 1 ? 'una uva' : `${extraTaps} uvas`} de propina, por las prisas.</p>
            )}
          </>
        )}

        <div className="mt-4 flex flex-col gap-1">
          <button onClick={share}
            className="rounded-full bg-tinta px-4 py-3.5 text-base font-extrabold text-piedra transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oro">
            {copied ? 'Copiado, pégalo en el grupo' : 'Compartir con tus seres queridos'}
          </button>
          {isRehearsal && (
            <button onClick={onRetry}
              className="rounded-full px-5 py-3 text-lg font-bold text-tinta/80 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-tinta">
              Volver a ensayar
            </button>
          )}
          <button onClick={onClose}
            className="rounded-full px-5 py-2 font-bold text-tinta/80 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-tinta">
            {isRehearsal ? 'Volver a la cuenta atrás' : 'Seguir celebrando'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ResultCard;
