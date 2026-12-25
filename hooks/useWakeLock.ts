import { useEffect } from 'react';

/** Evita que el móvil apague la pantalla en mitad de las campanadas (si el navegador lo permite). */
export const useWakeLock = (active: boolean) => {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) next.release();
        else lock = next;
      } catch { /* batería baja o permiso denegado */ }
    };
    request();
    // El navegador lo suelta al cambiar de pestaña: hay que volver a pedirlo
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, [active]);
};
