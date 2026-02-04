import React, { useMemo } from 'react';

const CONFETTI_COUNT = 150;
const CONFETTI_COLORS = ['#6d28d9', '#a78bfa', '#c4b5fd', '#10b981', '#f59e0b', '#ef4444'];

const Confetti: React.FC = () => {
  const confettiPieces = useMemo(() => {
    if (typeof window === 'undefined') {
      return [];
    }

    return Array.from({ length: CONFETTI_COUNT }).map((_, index) => {
      const angle = Math.random() * 120 + 210; // Upwards cone (from 210 to 330 degrees)
      const angleInRadians = (angle * Math.PI) / 180;
      const velocity = Math.random() * 250 + 200; // Power of the burst

      // End coordinates for the peak of the arc
      const endX = Math.cos(angleInRadians) * velocity * (window.innerWidth / 1000); // Scale spread with screen width
      const endY = Math.sin(angleInRadians) * velocity; // Negative, so it goes up

      const duration = Math.random() * 2 + 3; // 3 to 5 seconds

      const style: React.CSSProperties & { [key: string]: string | number } = {
        top: '90%', // Start from bottom-center
        left: '50%',
        backgroundColor: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        '--end-x': `${endX}px`,
        '--end-y': `${endY}px`,
        animation: `confetti-pop ${duration}s ease-out forwards`,
        width: `${Math.random() * 6 + 4}px`,
        height: `${Math.random() * 10 + 6}px`,
        transform: `rotate(${Math.random() * 360}deg)`,
      };
      return <div key={index} className="confetti-piece" style={style} />;
    });
  }, []);

  return <div className="confetti-container">{confettiPieces}</div>;
};

export default Confetti;