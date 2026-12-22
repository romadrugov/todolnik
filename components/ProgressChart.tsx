import React from 'react';

interface DataPoint {
  label: string;
  value: number;
  max?: number;
}

interface ProgressChartProps {
  data: DataPoint[];
  color?: string;
  height?: number;
  showValues?: boolean;
  type?: 'bar' | 'line';
}

const ProgressChart: React.FC<ProgressChartProps> = ({ 
  data, 
  color = 'var(--color-chart-primary)', 
  height = 200,
  showValues = true,
  type = 'bar'
}) => {
  if (data.length === 0) return null;

  const maxValue = Math.max(...data.map(d => d.max || d.value), 1);
  const chartWidth = 300; // Fixed width for consistent rendering
  const labelHeight = 30;
  const actualChartHeight = height - labelHeight;
  
  // Calculate bar width based on number of data points
  const sectionWidth = chartWidth / data.length;
  const barWidth = Math.min(sectionWidth * 0.6, 40); // 60% of section width, max 40px

  return (
    <div className="w-full overflow-x-auto">
      <svg 
        width="100%" 
        height={height} 
        viewBox={`0 0 ${chartWidth} ${height}`} 
        preserveAspectRatio="xMidYMid meet"
        className="min-w-full"
      >
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((fraction, i) => (
          <line
            key={i}
            x1="0"
            y1={actualChartHeight * (1 - fraction)}
            x2={chartWidth}
            y2={actualChartHeight * (1 - fraction)}
            stroke="currentColor"
            strokeWidth="0.5"
            className="text-on-surface-variant-light/20 dark:text-on-surface-variant-dark/20"
          />
        ))}

        {type === 'bar' ? (
          // Bar chart
          data.map((point, index) => {
            const sectionWidth = chartWidth / data.length;
            const x = index * sectionWidth + (sectionWidth - barWidth) / 2;
            const barHeight = (point.value / maxValue) * actualChartHeight;
            const y = actualChartHeight - barHeight;

            return (
              <g key={index}>
                {/* Background bar (for max value) */}
                {point.max && (
                  <rect
                    x={x}
                    y={actualChartHeight - (point.max / maxValue) * actualChartHeight}
                    width={barWidth}
                    height={(point.max / maxValue) * actualChartHeight}
                    fill="currentColor"
                    className="text-surface-variant-light/30 dark:text-surface-variant-dark/30"
                    rx="3"
                  />
                )}
                {/* Actual bar */}
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(barHeight, 2)}
                  fill={color}
                  rx="3"
                  className="transition-all duration-300"
                >
                  <animate
                    attributeName="height"
                    from="0"
                    to={Math.max(barHeight, 2)}
                    dur="0.5s"
                    fill="freeze"
                  />
                  <animate
                    attributeName="y"
                    from={actualChartHeight}
                    to={y}
                    dur="0.5s"
                    fill="freeze"
                  />
                </rect>
                {/* Value label */}
                {showValues && point.value > 0 && (
                  <text
                    x={x + barWidth / 2}
                    y={Math.max(y - 5, 12)}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill="currentColor"
                    className="text-on-surface-light dark:text-on-surface-dark"
                  >
                    {point.value}
                  </text>
                )}
              </g>
            );
          })
        ) : (
          // Line chart
          <>
            {data.length > 1 ? (
              <>
                {/* Area fill */}
                <path
                  d={`
                    M ${data.map((point, i) => {
                      const x = i * (chartWidth / (data.length - 1));
                      const y = actualChartHeight - (point.value / maxValue) * actualChartHeight;
                      return `${x} ${y}`;
                    }).join(' L ')}
                    L ${chartWidth} ${actualChartHeight}
                    L 0 ${actualChartHeight}
                    Z
                  `}
                  fill={color}
                  fillOpacity="0.15"
                />
                {/* Line */}
                <polyline
                  points={data.map((point, i) => {
                    const x = i * (chartWidth / (data.length - 1));
                    const y = actualChartHeight - (point.value / maxValue) * actualChartHeight;
                    return `${x},${y}`;
                  }).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all duration-300"
                />
              </>
            ) : null}
            {/* Data points */}
            {data.map((point, index) => {
              const x = data.length > 1 
                ? index * (chartWidth / (data.length - 1))
                : chartWidth / 2; // Center single point
              const y = actualChartHeight - (point.value / maxValue) * actualChartHeight;
              return (
                <circle
                  key={index}
                  cx={x}
                  cy={y}
                  r="4"
                  fill={color}
                  className="transition-all duration-300"
                />
              );
            })}
          </>
        )}

        {/* X-axis labels */}
        {data.map((point, index) => {
          let x: number;
          if (type === 'bar') {
            x = index * (chartWidth / data.length) + (chartWidth / data.length) / 2;
          } else {
            x = data.length > 1 
              ? index * (chartWidth / (data.length - 1))
              : chartWidth / 2; // Center single point
          }
          
          return (
            <text
              key={index}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fontSize="11"
              fontWeight="500"
              fill="currentColor"
              className="text-on-surface-variant-light dark:text-on-surface-variant-dark"
            >
              {point.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export default ProgressChart;
