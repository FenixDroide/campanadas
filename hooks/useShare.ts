import { useCallback, useState } from 'react';

/** Comparte un texto con el menú del móvil o, si no hay, lo copia */
export const useShare = (text: string) => {
  const [copied, setCopied] = useState(false);

  const share = useCallback(async () => {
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
  }, [text]);

  return { share, copied };
};
