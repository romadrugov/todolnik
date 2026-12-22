import React from 'react';

interface RadialProgressProps {
  progress: number; // 0-100
  size?: number;
  strokeWidth?: number;
  color?: string;
  backgroundColor?: string;
  showPercentage?: boolean;
  label?: string;
  icon?: React.ReactNode;
}

const RadialProgress: React.FC<RadialProgressProps> = ({
  progress,
  size = 120,
  strokeWidth = 8,
  color = 'var(--color-chart-primary)',
  backgroundColor = 'var(--color-chart-track)',
  showPercentage = true,
  label,
  icon,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;
  const center = size / 2;

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width={size} height={size} className="transform -rotate-90">
        {/* Background circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          stroke={backgroundColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Progress circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {icon && <div className="mb-1">{icon}</div>}
        {showPercentage && (
          <div className="text-2xl font-bold text-on-surface-light dark:text-on-surface-dark">
            {Math.round(progress)}%
          </div>
        )}
        {label && (
          <div className="text-xs text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
            {label}
          </div>
        )}
      </div>
    </div>
  );
};

export default RadialProgress;
