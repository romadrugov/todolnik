import React, { useState } from 'react';

interface DayData {
  date: string;
  value: number; // 0-1 intensity
  label?: string;
}

interface HeatmapCalendarProps {
  data: DayData[];
  color?: string;
  emptyColor?: string;
  todayDate?: string;
  onDayClick?: (date: string) => void;
}

const HeatmapCalendar: React.FC<HeatmapCalendarProps> = ({
  data,
  color = 'rgb(103, 80, 164)',
  emptyColor = 'var(--color-heatmap-empty)',
  todayDate,
  onDayClick,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayData | null>(null);

  // Group days by week
  const weeks: DayData[][] = [];
  let currentWeek: DayData[] = [];
  
  data.forEach((day, index) => {
    const dayOfWeek = new Date(day.date).getDay();
    
    if (index === 0 && dayOfWeek !== 0) {
      // Fill empty days at the start
      for (let i = 0; i < dayOfWeek; i++) {
        currentWeek.push({ date: '', value: 0 });
      }
    }
    
    currentWeek.push(day);
    
    if (dayOfWeek === 6 || index === data.length - 1) {
      // End of week or last day
      if (index === data.length - 1 && dayOfWeek !== 6) {
        // Fill empty days at the end
        for (let i = dayOfWeek + 1; i <= 6; i++) {
          currentWeek.push({ date: '', value: 0 });
        }
      }
      weeks.push([...currentWeek]);
      currentWeek = [];
    }
  });

  const getColor = (value: number) => {
    if (value === 0) return emptyColor;
    
    // Convert color string to RGB
    const match = color.match(/\d+/g);
    if (!match) return color;
    
    const [r, g, b] = match.map(Number);
    const alpha = Math.max(0.2, value); // Minimum 20% opacity
    
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const handleDayClick = (day: DayData) => {
    if (!day.date) return;
    setSelectedDay(day);
    onDayClick?.(day.date);
  };

  // Show last 12 weeks maximum
  const displayWeeks = weeks.slice(-12);

  return (
    <div className="w-full">
      {/* Calendar grid */}
      <div className="overflow-x-auto -mx-4 px-4">
        <div className="inline-flex flex-col gap-1 min-w-max">
          {/* Day labels */}
          <div className="flex gap-1">
            <div className="w-6" /> {/* Spacer for week labels */}
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, idx) => (
              <div
                key={`label-${idx}`}
                className="w-8 h-6 flex items-center justify-center text-xs text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium"
              >
                {day}
              </div>
            ))}
          </div>
          
          {/* Weeks */}
          {displayWeeks.map((week, weekIndex) => (
            <div key={weekIndex} className="flex gap-1">
              {/* Week number or month label */}
              <div className="w-6 flex items-center justify-start text-xs text-on-surface-variant-light dark:text-on-surface-variant-dark">
                {weekIndex % 4 === 0 && week[0]?.date ? (
                  new Date(week[0].date).toLocaleDateString('en-US', { month: 'short' })
                ) : ''}
              </div>
              
              {/* Days */}
              {week.map((day, dayIndex) => {
                const isToday = day.date === todayDate;
                const isEmpty = !day.date;
                const isSelected = selectedDay?.date === day.date;
                const level = day.value === 0 ? 0 : Math.min(4, Math.ceil(day.value * 4));
                
                return (
                  <button
                    key={`${weekIndex}-${dayIndex}`}
                    data-heatmap-level={level}
                    onClick={() => handleDayClick(day)}
                    disabled={isEmpty}
                    className={`
                      w-8 h-8 rounded-lg transition-all duration-200
                      ${isEmpty ? 'invisible' : 'hover:scale-110 hover:shadow-md'}
                      ${isToday ? 'ring-2 ring-primary-light dark:ring-primary-dark ring-offset-1 dark:ring-offset-surface-container-dark' : ''}
                      ${isSelected ? 'ring-2 ring-secondary-light dark:ring-secondary-dark' : ''}
                      disabled:cursor-default
                    `}
                    style={{
                      backgroundColor: isEmpty ? 'transparent' : `var(--heatmap-cell-fill, ${getColor(day.value)})`,
                    }}
                    title={day.label || `${day.date}: ${Math.round(day.value * 100)}%`}
                  >
                    {!isEmpty && (
                      <span className="text-xs font-medium" style={{
                        color: `var(--heatmap-cell-ink, ${day.value > 0.5 ? 'white' : 'currentColor'})`
                      }}>
                        {new Date(day.date).getDate()}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between mt-4 text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
        <span>Less</span>
        <div className="flex gap-1">
          {[0, 0.25, 0.5, 0.75, 1].map((value, i) => (
            <div
              key={i}
              className="w-4 h-4 rounded"
              data-heatmap-level={i}
              style={{ backgroundColor: `var(--heatmap-cell-fill, ${getColor(value)})` }}
            />
          ))}
        </div>
        <span>More</span>
      </div>

      {/* Selected day info */}
      {selectedDay && selectedDay.date && (
        <div className="mt-4 p-3 bg-surface-container-light dark:bg-surface-container-dark rounded-xl">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-body-medium font-semibold text-on-surface-light dark:text-on-surface-dark">
                {new Date(selectedDay.date).toLocaleDateString('en-US', { 
                  weekday: 'long', 
                  year: 'numeric', 
                  month: 'long', 
                  day: 'numeric' 
                })}
              </div>
              {selectedDay.label && (
                <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
                  {selectedDay.label}
                </div>
              )}
            </div>
            <button
              onClick={() => setSelectedDay(null)}
              className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default HeatmapCalendar;
