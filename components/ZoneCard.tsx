import React, { useEffect, useRef, useState } from 'react';
import { COMMON_ZONES, otherZones, Zone } from '../config/timezones';

interface ZoneCardProps {
  zone: Zone;
  /** Hora que marca ahora el reloj, ya en la zona elegida */
  time: string;
  onChange: (zone: Zone) => void;
  onClose: () => void;
}

/** Elegir en qué lugar se reciben las campanadas. Cada cambio se ve al momento en el reloj. */
const ZoneCard: React.FC<ZoneCardProps> = ({ zone, time, onChange, onClose }) => {
  const [others] = useState(otherZones);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const options = (zones: [string, string][]) => zones.map(([id, name]) => <option key={id} value={id}>{name}</option>);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-noche/30 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog" aria-modal="true" aria-labelledby="zona-titulo">
      <div ref={dialogRef} tabIndex={-1} className="subir max-h-full w-full max-w-sm overflow-y-auto rounded-[28px] bg-piedra p-5 text-tinta shadow-[0_20px_60px_rgba(0,0,0,0.5)] outline-none">
        <h2 id="zona-titulo" className="font-display text-2xl font-bold">Uso horario</h2>
        <label htmlFor="zona" className="mt-2 block text-lg leading-snug">¿Dónde recibes el año?</label>
        <select id="zona" value={zone ?? ''} onChange={(e) => onChange(e.target.value || null)}
          className="mt-3 h-13 w-full rounded-2xl border-2 border-tinta/25 bg-white px-3 text-lg font-bold focus-visible:outline-2 focus-visible:outline-tinta">
          <option value="">La hora de este dispositivo</option>
          <optgroup label="Más habituales">{options(COMMON_ZONES)}</optgroup>
          {others.map(([region, zones]) => <optgroup key={region} label={region}>{options(zones)}</optgroup>)}
        </select>
        <p className="mt-3 text-lg">{zone ? 'Hora actual allí' : 'Hora actual'}: <b className="tabular-nums">{time}</b></p>
        <button onClick={onClose}
          className="mt-4 w-full rounded-full bg-tinta px-4 py-3.5 text-base font-extrabold text-piedra transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oro">
          Listo
        </button>
      </div>
    </div>
  );
};

export default ZoneCard;
