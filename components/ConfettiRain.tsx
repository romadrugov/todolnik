import React, { useMemo, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const CONFETTI_COUNT = 80;
const COLORS = [
  '#6d28d9', '#a78bfa', '#c4b5fd', '#10b981', '#34d399', '#f59e0b', '#ef4444',
  '#ec4899', '#8b5cf6', '#06b6d4', '#f97316', '#eab308', '#22c55e', '#3b82f6'
];

interface ConfettiRainProps {
  active: boolean;
  onComplete?: () => void;
}

const ConfettiRain: React.FC<ConfettiRainProps> = ({ active, onComplete }) => {
  const [pieces, setPieces] = useState<JSX.Element[]>([]);

  useEffect(() => {
    if (!active) {
      setPieces([]);
      return;
    }

    const newPieces = Array.from({ length: CONFETTI_COUNT }).map((_, i) => {
      const left = Math.random() * 100;
      const delay = Math.random() * 0.8;
      const duration = 2.5 + Math.random() * 1.5;
      const size = 6 + Math.random() * 10;
      const rotation = Math.random() * 720 - 360;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const shape = Math.random() > 0.5 ? 'circle' : 'square';
      const drift = (Math.random() - 0.5) * 80;

      return (
        <div
          key={i}
          className="absolute pointer-events-none"
          style={{
            left: `${left}%`,
            top: '-30px',
            width: `${size}px`,
            height: `${size}px`,
            backgroundColor: color,
            borderRadius: shape === 'circle' ? '50%' : '2px',
            transform: `rotate(${Math.random() * 360}deg)`,
            animation: `confetti-rain-fall ${duration}s ease-in ${delay}s forwards`,
            ['--drift' as string]: `${drift}px`,
            zIndex: 9999,
          }}
        />
      );
    });

    setPieces(newPieces);

    const timer = setTimeout(() => {
      setPieces([]);
      onComplete?.();
    }, 5000);

    return () => clearTimeout(timer);
  }, [active, onComplete]);

  if (!active && pieces.length === 0) return null;

  return createPortal(
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden"
      style={{ zIndex: 9999 }}
    >
      {pieces}
      <style>{`
        @keyframes confetti-rain-fall {
          0% {
            transform: translateY(0) translateX(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(calc(100vh + 50px)) translateX(var(--drift, 0)) rotate(720deg);
            opacity: 0.3;
          }
        }
      `}</style>
    </div>,
    document.body
  );
};

export default ConfettiRain;
