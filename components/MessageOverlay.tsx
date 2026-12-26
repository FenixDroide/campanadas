import React, { useEffect } from 'react';

interface MessageOverlayProps {
  message: string;
  duration?: number;
  onClose: () => void;
}

/** Aviso justo encima de las uvas, donde está mirando quien las toca. */
const MessageOverlay: React.FC<MessageOverlayProps> = ({ message, duration = 0, onClose }) => {
  useEffect(() => {
    if (!message || duration <= 0) return;
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [message, duration, onClose]);

  const visible = !!message;

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-1 z-20 flex justify-center transition-all duration-300
        ${visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`}
      role="status"
      aria-live="assertive"
    >
      {visible && (
        <button
          onClick={onClose}
          className="pointer-events-auto relative rounded-2xl bg-piedra px-4 py-2.5 text-center text-base leading-snug font-bold text-tinta shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
        >
          {message}
          <span aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-piedra" />
        </button>
      )}
    </div>
  );
};

export default MessageOverlay;
