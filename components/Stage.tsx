import React, { useEffect, useRef, useState } from 'react';
import type { SceneState, TowerSceneHandle } from '../scene/towerScene';

interface StageProps extends SceneState {
  /** Hueco de la pantalla que ocupa la torre */
  focusRef: React.RefObject<HTMLElement | null>;
  sceneRef: React.MutableRefObject<TowerSceneHandle | null>;
  /** Uva en 3D si la escena está en marcha; null si toca la versión plana */
  onReady: (grapeImage: string | null) => void;
}

/** ?3d=no fuerza la versión plana y ?3d=si impide que se cambie sola a ella */
const mode = new URLSearchParams(window.location.search).get('3d');

/** Fondo 3D a pantalla completa. Se carga aparte: hasta que está listo (o si falla) se ve la torre plana. */
const Stage: React.FC<StageProps> = ({ focusRef, sceneRef, onReady, ...state }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<SceneState>(state);
  const [status, setStatus] = useState<'loading' | 'ready' | 'off'>(mode === 'no' ? 'off' : 'loading');

  stateRef.current = state;
  useEffect(() => sceneRef.current?.update(stateRef.current));

  useEffect(() => {
    const host = canvasRef.current;
    if (!host || mode === 'no') return;
    let cancelled = false;
    let scene: TowerSceneHandle | null = null;
    // Lienzo nuevo en cada montaje: un contexto WebGL ya cerrado no se puede reutilizar
    const canvas = host.cloneNode() as HTMLCanvasElement;
    host.after(canvas);

    const stop = () => {
      scene?.dispose();
      scene = null;
      sceneRef.current = null;
      canvas.remove();
    };
    const fail = () => {
      if (cancelled) return;
      cancelled = true;
      stop();
      setStatus('off');
      onReady(null);
    };
    const measure = () => {
      const r = focusRef.current?.getBoundingClientRect();
      if (r) scene?.setFocus({ x: r.x, y: r.y, width: r.width, height: r.height });
    };
    const observer = new ResizeObserver(measure);
    window.addEventListener('resize', measure);

    import('../scene/towerScene')
      .then((m) => (cancelled ? null : m.createTowerScene(canvas, { onFail: fail, force: mode === 'si' })))
      .then((created) => {
        if (!created) return;
        if (cancelled) return created.dispose();
        scene = sceneRef.current = created;
        created.update(stateRef.current);
        measure();
        if (focusRef.current) observer.observe(focusRef.current);
        setStatus('ready');
        onReady(created.grapeImage);
      })
      .catch(fail);

    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener('resize', measure);
      stop();
    };
  }, [focusRef, sceneRef, onReady]);

  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="velo absolute inset-0" />
    </div>
  );
};

export default Stage;
