import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppPhase, FaceEntrance, FlyingGrapeState, GrapeResult } from './types';
import type { TowerSceneHandle } from './scene/towerScene';
import Stage from './components/Stage';
import Tower from './components/Tower';
import GrapeGrid from './components/GrapeGrid';
import ZoneCard from './components/ZoneCard';
import CheekyFace from './components/CheekyFace';
import FlyingGrape from './components/FlyingGrape';
import MessageOverlay from './components/MessageOverlay';
import ResultCard, { buildInviteText } from './components/ResultCard';
import { useCampanadasTimer } from './hooks/useCampanadasTimer';
import { useAudioController } from './hooks/useAudioController';
import { useFireworks } from './hooks/useFireworks';
import { useWakeLock } from './hooks/useWakeLock';
import { useShare } from './hooks/useShare';
import {
  TARGET_DATE,
  NEW_YEAR,
  CHIME_INTERVAL,
  MOUTH_OPEN_DURATION,
  FACE_DURATION,
  CHOKE_START,
  CHOKE_FULL,
  CHOKE_RELIEF_MS,
  PERFECT_WINDOW_MS,
  REHEARSAL_LEAD_MS,
  REHEARSAL_CLOSE_MS,
  REHEARSAL_CUTOFF_MS,
  WAKE_LOCK_WINDOW_MS,
  RESULT_DELAY_MS,
  T_CARILLON_START,
  T_BALL_DOWN,
  T_CELEBRATION_START,
  MESSAGE_AUTO_CLOSE_MS,
} from './config/constants';
import { loadZone, saveZone, Zone, zoneName, zoneShift } from './config/timezones';
import audioService from './services/audioService';

declare const __APP_VERSION__: string;

/** Lo que falta para la medianoche de verdad, en la zona elegida y sin contar el ensayo */
const realLeft = (shift: number) => TARGET_DATE.getTime() - Date.now() - shift;

/** Con las campanadas de verdad cerca (o sonando) ya no se ensaya */
const rehearsalsOpen = (shift: number) => {
  const left = realLeft(shift);
  return left > REHEARSAL_CLOSE_MS || left <= -T_CELEBRATION_START;
};

const YEAR = NEW_YEAR;
document.title = `Campanadas ${YEAR} · Cómete las 12 uvas`;

/** Engranaje de 8 dientes en un viewBox de 24 */
const GEAR = `M${[...Array(8)].flatMap((_, i) => [[-15, 7.4], [-9, 10], [9, 10], [15, 7.4]].map(([deg, r]) => {
  const a = ((i * 45 + deg) * Math.PI) / 180;
  return `${(12 + r * Math.sin(a)).toFixed(2)} ${(12 - r * Math.cos(a)).toFixed(2)}`;
})).join('L')}Z`;

const ENTRANCES: FaceEntrance[] = ['abajo', 'izquierda', 'derecha'];
/** Una entrada al azar, distinta de la anterior */
const nextEntrance = (last: FaceEntrance) => {
  const others = ENTRANCES.filter((e) => e !== last);
  return others[Math.floor(Math.random() * others.length)];
};

const pad = (n: number) => n.toString().padStart(2, '0');

function splitCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hms: `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` };
}

const App: React.FC = () => {
  const [zone, setZone] = useState<Zone>(loadZone);
  const shift = useMemo(() => zoneShift(zone), [zone]);
  // En un ensayo la hora es la del ensayo, sea cual sea la zona
  const [rehearsalOffset, setRehearsalOffset] = useState<number | null>(null);
  const offsetTime = rehearsalOffset ?? shift;
  const { phase, timeState, chimeCount, timeDiff } = useCampanadasTimer({ offsetTime });
  useAudioController({ phase, timeDiff });
  useFireworks({ phase });

  const [isRehearsal, setIsRehearsal] = useState(false);
  const [soundReady, setSoundReady] = useState(false);
  const [isMouthOpen, setIsMouthOpen] = useState(false);
  const [justAte, setJustAte] = useState(false);
  const [entrance, setEntrance] = useState<FaceEntrance>('izquierda');
  const [choke, setChoke] = useState(0);
  const [flyingGrapes, setFlyingGrapes] = useState<FlyingGrapeState[]>([]);
  const [message, setMessage] = useState('');
  const [grapeStatus, setGrapeStatus] = useState<Record<number, GrapeResult>>({});
  const [chimeResults, setChimeResults] = useState<Record<number, GrapeResult>>({});
  const [showResult, setShowResult] = useState(false);
  // Al salir de un ensayo a medias: invitación a compartir, sin puntuación
  const [showInvite, setShowInvite] = useState(false);
  const [showZones, setShowZones] = useState(false);
  const [grapeImage, setGrapeImage] = useState<string | null>(null);

  const mouthTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const faceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const faceVisibleRef = useRef(false);
  const mouthRef = useRef<SVGGElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<TowerSceneHandle | null>(null);
  const eatenChimesRef = useRef(new Set<number>());
  const playedRef = useRef(false);
  const flyingIdRef = useRef(0);

  useWakeLock(isRehearsal || (timeDiff < WAKE_LOCK_WINDOW_MS && timeDiff > -WAKE_LOCK_WINDOW_MS));

  // El sonido sólo puede arrancar tras un gesto del usuario
  useEffect(() => {
    const unlock = () => setSoundReady(true);
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const resetGame = useCallback(() => {
    eatenChimesRef.current.clear();
    playedRef.current = false;
    setGrapeStatus({});
    setChimeResults({});
    setShowResult(false);
    setJustAte(false);
    setChoke(0);
  }, []);

  // Se le pasa poco a poco en cuanto deja de comer
  useEffect(() => {
    if (!choke) return;
    const t = setTimeout(() => setChoke(choke - 1), CHOKE_RELIEF_MS);
    return () => clearTimeout(t);
  }, [choke, grapeStatus]);

  useEffect(() => {
    if (phase === AppPhase.COUNTDOWN || phase === AppPhase.CARILLON) resetGame();
    if (phase === AppPhase.CHIMES) playedRef.current = true;
    // Que nada tape las campanadas
    if (phase !== AppPhase.COUNTDOWN) setShowInvite(false);
    // Quien abre la página con el año ya empezado no ha jugado: no hay resultado que enseñar
    if (phase === AppPhase.CELEBRATION && playedRef.current) {
      const t = setTimeout(() => playedRef.current && setShowResult(true), RESULT_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [phase, resetGame]);

  const startRehearsal = useCallback(() => {
    if (!rehearsalsOpen(shift)) return;
    audioService.init();
    resetGame();
    setShowInvite(false);
    setIsRehearsal(true);
    setRehearsalOffset(TARGET_DATE.getTime() - REHEARSAL_LEAD_MS - Date.now());
  }, [resetGame, shift]);

  const endRehearsal = useCallback(() => {
    resetGame();
    setMessage('');
    setIsRehearsal(false);
    setRehearsalOffset(null);
  }, [resetGame]);

  const leaveRehearsal = useCallback(() => {
    // Si ya había terminado, se enseña el resultado sin esperar
    if (phase === AppPhase.CELEBRATION) return setShowResult(true);
    endRehearsal();
    setShowInvite(true);
  }, [phase, endRehearsal]);

  // Si llegan las campanadas de verdad en mitad de un ensayo, mandan las de verdad
  useEffect(() => {
    if (!isRehearsal) return;
    const check = () => {
      const left = realLeft(shift);
      if (left <= REHEARSAL_CUTOFF_MS && left > -T_CELEBRATION_START) endRehearsal();
    };
    const id = setInterval(check, 250);
    return () => clearInterval(id);
  }, [isRehearsal, endRehearsal, shift]);

  const changeZone = useCallback((next: Zone) => {
    resetGame();
    setZone(next);
    saveZone(next);
  }, [resetGame]);

  /** Come una uva. Sin número (al tocar el reloj) se come la iluminada o, si ya no está, la primera que quede. */
  const eat = useCallback((wanted?: number) => {
    const since = Date.now() + offsetTime - TARGET_DATE.getTime();
    const chime = Math.floor(since / CHIME_INTERVAL) + 1;
    if (since < 0) {
      setMessage(phase === AppPhase.QUARTERS ? '¡Quieto, que son los cuartos!' : 'Todavía no. Espera a la primera campanada.');
      return;
    }
    if (since >= T_CELEBRATION_START) return;
    // Puntúa una uva por campanada; las demás se pueden comer igual, pero van a destiempo
    const early = eatenChimesRef.current.has(chime);
    if (early && !wanted) return; // al tocar el reloj no se comen uvas de más sin querer
    const n = wanted ?? [chime, ...Array.from({ length: 12 }, (_, i) => i + 1)].find((i) => !grapeStatus[i]);
    if (!n || grapeStatus[n]) return;

    let result: GrapeResult = 'miss';
    if (!early) {
      eatenChimesRef.current.add(chime);
      result = since - (chime - 1) * CHIME_INTERVAL < PERFECT_WINDOW_MS ? 'perfect' : 'good';
      setChimeResults((prev) => ({ ...prev, [chime]: result }));
    }
    setGrapeStatus((prev) => ({ ...prev, [n]: result }));
    setMessage('');

    audioService.playGulp();
    setIsMouthOpen(true);
    if (mouthTimeoutRef.current) clearTimeout(mouthTimeoutRef.current);
    mouthTimeoutRef.current = setTimeout(() => setIsMouthOpen(false), MOUTH_OPEN_DURATION);
    if (!faceVisibleRef.current) setEntrance(nextEntrance);
    setJustAte(true);
    setChoke((c) => Math.min(c + 1, CHOKE_FULL));
    if (faceTimeoutRef.current) clearTimeout(faceTimeoutRef.current);
    faceTimeoutRef.current = setTimeout(() => setJustAte(false), FACE_DURATION);

    const g = document.querySelector(`[data-grape-id="${n}"]`)?.getBoundingClientRect();
    const flat = mouthRef.current?.getBoundingClientRect();
    const mouth = sceneRef.current?.mouthPosition() ?? (flat && { x: flat.left + flat.width / 2, y: flat.top + flat.height / 2 });
    if (g && mouth) {
      setFlyingGrapes((prev) => [...prev, {
        id: ++flyingIdRef.current,
        startPos: { x: g.left + g.width / 2, y: g.top + g.height / 2 },
        endPos: mouth,
      }]);
    }
  }, [offsetTime, phase, grapeStatus]);

  const invite = useShare(buildInviteText(YEAR));
  const closeMessage = useCallback(() => setMessage(''), []);
  const removeGrape = useCallback((id: number) => setFlyingGrapes((p) => p.filter((g) => g.id !== id)), []);

  // Progreso de la bola en la torre plana; la de 3D lo calcula sola
  const ballProgress =
    phase === AppPhase.COUNTDOWN ? 0
      : phase === AppPhase.CARILLON ? (-T_CARILLON_START - timeDiff) / (T_BALL_DOWN - T_CARILLON_START)
        : 1;

  const isChimes = phase === AppPhase.CHIMES;
  const isCelebrating = phase === AppPhase.CELEBRATION;
  const choking = isChimes ? (Math.max(0, choke - CHOKE_START) / (CHOKE_FULL - CHOKE_START)) ** 0.7 : 0; // se nota desde el principio
  // No se va hasta que recupera el color
  const showFace = (isChimes && (justAte || choking > 0)) || isCelebrating;
  faceVisibleRef.current = showFace;
  const eatenCount = Object.keys(grapeStatus).length;
  // Va más rápido que las campanadas: la cara suda hasta que lo alcanzan
  const isRushing = isChimes && eatenCount > chimeCount;
  const canEat = isChimes && chimeCount > 0 && eatenCount < 12 && !chimeResults[chimeCount];
  // Si la uva iluminada sigue ahí, no se dice «espera»
  const mustWait = !canEat && chimeCount < 12 && eatenCount < 12 && !!grapeStatus[chimeCount];
  const { days, hms } = splitCountdown(timeDiff);
  const canRehearse = rehearsalsOpen(shift);
  const showButton = !isRehearsal && phase === AppPhase.COUNTDOWN && timeDiff > REHEARSAL_CUTOFF_MS;
  // Ni en los ensayos ni con las campanadas encima, para no cambiar la hora sin querer
  const canChangeZone = showButton || (!isRehearsal && phase === AppPhase.CELEBRATION);

  let title: React.ReactNode;
  let subtitle: React.ReactNode;
  switch (phase) {
    case AppPhase.COUNTDOWN:
      title = <span className="tabular-nums">{days > 0 && <>{days} {days === 1 ? 'día' : 'días'} </>}{hms}</span>;
      subtitle = zone ? `Medianoche en ${zoneName(zone)}` : 'Con cada campanada, toca una uva';
      break;
    case AppPhase.CARILLON:
      title = 'Baja la bola';
      subtitle = 'Prepara las uvas';
      break;
    case AppPhase.QUARTERS:
      title = 'Los cuartos';
      subtitle = 'Todavía no comas';
      break;
    case AppPhase.GAP:
      title = 'Atentos…';
      subtitle = 'La próxima ya es la primera campanada';
      break;
    case AppPhase.CHIMES:
      title = canEat ? '¡Come una uva!' : eatenCount === 12 ? '¡Todas dentro!' : '¡Bien!';
      subtitle = <>{mustWait && 'Espera a la siguiente. '}Campanada <b className="tabular-nums">{chimeCount}</b> de 12</>;
      break;
    case AppPhase.CELEBRATION:
      title = `¡Feliz ${YEAR}!`;
      subtitle = playedRef.current ? `${Object.keys(chimeResults).length} de 12 uvas a tiempo` : zone ? `En ${zoneName(zone)} ya es ${YEAR}` : '';
      break;
  }

  return (
    <div className="cielo relative h-dvh overflow-hidden">
      <div className="estrellas pointer-events-none absolute inset-0" aria-hidden="true" />
      <Stage
        focusRef={stageRef}
        sceneRef={sceneRef}
        onReady={setGrapeImage}
        offsetTime={offsetTime}
        chime={isChimes ? chimeCount : 0}
        showFace={showFace}
        entrance={entrance}
        choking={choking}
        isEating={isMouthOpen}
        isCelebrating={isCelebrating}
        eaten={eatenCount}
        isRushing={isRushing}
      />

      {flyingGrapes.map((g) => (
        <FlyingGrape key={g.id} id={g.id} startPos={g.startPos} endPos={g.endPos} image={grapeImage} onEnd={removeGrape} />
      ))}

      <div className="juego relative z-10 h-full px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <header className="zona-cabecera flex h-10 items-center justify-between">
          <h1 className="font-display text-lg font-bold tracking-[0.12em] text-oro-claro">Campanadas {YEAR}</h1>
          {isRehearsal && !showResult && (
            <button
              onClick={leaveRehearsal}
              className="h-10 rounded-full border border-piedra/40 bg-noche/70 px-4 font-bold text-piedra focus-visible:outline-2 focus-visible:outline-oro"
            >
              Salir del ensayo
            </button>
          )}
        </header>

        {/* Tocar el reloj también vale: se come la uva iluminada */}
        <div ref={stageRef} className="zona-torre min-h-0" onClick={isChimes ? () => eat() : undefined}>
          {!grapeImage && (
            <div className="mx-auto h-full max-w-full" style={{ aspectRatio: '240 / 330' }}>
              <Tower
                hours={timeState.hours}
                minutes={timeState.minutes}
                seconds={timeState.seconds}
                ballProgress={ballProgress}
                chime={isChimes ? chimeCount : 0}
                overlayVisible={showFace}
                entrance={entrance}
                overlay={<CheekyFace grapeCount={eatenCount} isRushing={isRushing} choking={choking} isEating={isMouthOpen} isCelebrating={isCelebrating} mouthRef={mouthRef} />}
              />
            </div>
          )}
        </div>

        <div className="zona-texto relative flex flex-col justify-center text-center" aria-live={phase === AppPhase.COUNTDOWN ? 'off' : 'polite'}>
          <p className={`font-display leading-tight font-bold ${canEat ? 'text-oro-claro' : 'text-piedra'} ${phase === AppPhase.COUNTDOWN && days > 0 ? 'text-[clamp(1.5rem,8vw,1.875rem)]' : 'text-[clamp(1.75rem,9vw,2.25rem)]'}`}>{title}</p>
          <p className="mt-1 min-h-7 text-lg text-piedra/85">{subtitle}</p>
          {canChangeZone && (
            <button
              onClick={() => setShowZones(true)}
              aria-label="Elegir uso horario"
              className="engranaje absolute right-0 flex h-11 w-11 items-center justify-center rounded-full text-piedra/80 hover:text-oro-claro focus-visible:outline-2 focus-visible:outline-oro active:scale-90"
            >
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                <path d={GEAR} />
                <circle cx="12" cy="12" r="3.2" />
              </svg>
            </button>
          )}
          <MessageOverlay message={message} duration={MESSAGE_AUTO_CLOSE_MS} onClose={closeMessage} />
        </div>

        <div className={`zona-uvas transition-opacity duration-700 ${phase >= AppPhase.GAP ? 'opacity-100' : 'opacity-60'}`}>
          <GrapeGrid current={isChimes ? chimeCount : 0} grapeStatus={grapeStatus} image={grapeImage} onEat={eat} />
        </div>

        <footer className="zona-pie flex flex-col items-center justify-end gap-2">
          {showButton && (
            <button
              onClick={canRehearse ? startRehearsal : invite.share}
              className="rounded-full bg-oro px-8 py-3 text-lg font-extrabold text-tinta shadow-[0_8px_30px_rgba(242,182,50,0.35)] transition hover:bg-oro-claro active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oro-claro"
            >
              {canRehearse ? 'Ensayar y Compartir' : invite.copied ? 'Copiado, pégalo en el grupo' : 'Compartir'}
            </button>
          )}
          {!showButton && !soundReady && phase < AppPhase.CELEBRATION && (
            <p className="rounded-full bg-oro px-5 py-2.5 font-extrabold text-tinta">Toca para activar el sonido</p>
          )}
          <p className="text-xs text-piedra/50">v{__APP_VERSION__}</p>
        </footer>
      </div>

      {showZones && canChangeZone && !showResult && (
        <ZoneCard
          zone={zone}
          time={`${pad(timeState.hours)}:${pad(timeState.minutes)}`}
          onChange={changeZone}
          onClose={() => setShowZones(false)}
        />
      )}

      {showInvite && !showResult && (
        <ResultCard year={YEAR} chimeResults={{}} extraTaps={0} isRehearsal isInvite onRetry={canRehearse ? startRehearsal : undefined} onClose={() => setShowInvite(false)} />
      )}

      {showResult && (
        <ResultCard
          year={YEAR}
          chimeResults={chimeResults}
          extraTaps={Object.values(grapeStatus).filter((s) => s === 'miss').length}
          isRehearsal={isRehearsal}
          onRetry={canRehearse ? startRehearsal : undefined}
          onClose={isRehearsal ? endRehearsal : () => setShowResult(false)}
        />
      )}
    </div>
  );
};

export default App;
