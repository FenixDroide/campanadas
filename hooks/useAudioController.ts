import { useEffect, useRef } from 'react';
import { AppPhase } from '../types';
import audioService from '../services/audioService';
import { T_QUARTERS_START, QUARTER_INTERVAL, CHIME_INTERVAL } from '../config/constants';

interface UseAudioControllerProps {
  phase: AppPhase;
  timeDiff: number;
}

export const useAudioController = ({ phase, timeDiff }: UseAudioControllerProps) => {
  const prevPhaseRef = useRef<AppPhase>(AppPhase.COUNTDOWN);
  const prevChimeIndexRef = useRef<number>(-1);
  const prevQuarterIndexRef = useRef<number>(-1);
  const carillonPlayedRef = useRef<boolean>(false);

  // Effect for resuming Audio Context on user interaction
  useEffect(() => {
    audioService.prepare();
    const resumeAudio = () => {
      audioService.init();
    };
    window.addEventListener('click', resumeAudio);
    window.addEventListener('touchstart', resumeAudio);
    document.addEventListener('visibilitychange', audioService.wake);
    return () => {
      window.removeEventListener('click', resumeAudio);
      window.removeEventListener('touchstart', resumeAudio);
      document.removeEventListener('visibilitychange', audioService.wake);
    };
  }, []);

  // Effect for handling audio events based on phase and time changes
  useEffect(() => {
    // 1. Phase Transitions
    if (prevPhaseRef.current !== phase) {
      // Al volver atrás (salir de un ensayo o repetirlo) todo tiene que poder sonar otra vez
      if (phase < prevPhaseRef.current) {
        audioService.hushBells();
        carillonPlayedRef.current = false;
        prevQuarterIndexRef.current = -1;
        prevChimeIndexRef.current = -1;
      }
      if (phase === AppPhase.CELEBRATION) {
        audioService.playCelebrationCrowd();
      }
      if (phase === AppPhase.CARILLON) {
        if (!carillonPlayedRef.current) {
          audioService.playCarillon();
          carillonPlayedRef.current = true;
        }
      }
      prevPhaseRef.current = phase;
    }

    // 2. Quarters Logic
    if (phase === AppPhase.QUARTERS) {
      const progress = Math.abs(T_QUARTERS_START) - timeDiff;
      const quarterIdx = Math.ceil(progress / QUARTER_INTERVAL) - 1; // timeDiff llega redondeado hacia la medianoche

      if (quarterIdx >= 0 && quarterIdx < 4 && quarterIdx !== prevQuarterIndexRef.current) {
        audioService.playQuarter();
        prevQuarterIndexRef.current = quarterIdx;
      }
    }

    // 3. Chimes Logic
    if (phase === AppPhase.CHIMES) {
      const msSinceMidnight = Math.abs(timeDiff);
      const currentChimeIndex = Math.floor(msSinceMidnight / CHIME_INTERVAL);

      if (currentChimeIndex !== prevChimeIndexRef.current && currentChimeIndex < 12) {
        audioService.playChime();
        navigator.vibrate?.(60);
        prevChimeIndexRef.current = currentChimeIndex;
      }
    }
  }, [phase, timeDiff]);
};
