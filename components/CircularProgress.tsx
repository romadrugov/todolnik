import React from 'react';

interface CircularProgressProps {
  percentage: number;
}

const CircularProgress: React.FC<CircularProgressProps> = ({ percentage }) => {
  const size = 56;
  const strokeWidth = 5;
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;

  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className="dashboard-progress-ring relative flex items-center justify-center" style={{ width: 'var(--daily-progress-size, 56px)', height: 'var(--daily-progress-size, 56px)' }}>
      <svg className="absolute w-full h-full" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          className="text-primary-light/30 dark:text-primary-dark/30"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          fill="transparent"
          r={radius}
          cx={center}
          cy={center}
        />
        <circle
          className="text-primary-light dark:text-primary-dark"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="transparent"
          r={radius}
          cx={center}
          cy={center}
          style={{
            strokeDasharray: circumference,
            strokeDashoffset: offset,
            transform: 'rotate(-90deg)',
            transformOrigin: '50% 50%',
            transition: 'stroke-dashoffset 0.5s ease-out',
          }}
        />
      </svg>
      <span className="dashboard-progress-number text-sm font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
        {`${percentage >= 100 ? 100 : Math.min(99, Math.round(percentage))}%`}
      </span>
    </div>
  );
};

export default CircularProgress;