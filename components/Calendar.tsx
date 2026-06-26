import React, { useState, useEffect, useRef } from 'react';

interface CalendarProps {
  selectedDate: string; // 'YYYY-MM-DD'
  onDateChange: (date: string) => void;
  embedded?: boolean; // If true, removes border, shadow, and background for embedding in dialogs
}

const toLocalDateString = (date: Date) => {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getMonthStartFromISODate = (isoDate: string | undefined) => {
  if (!isoDate) return new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [year, month] = isoDate.split('-').map(Number);
  if (!year || !month) return new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  return new Date(year, month - 1, 1);
};

type ViewMode = 'calendar' | 'month';

const Calendar: React.FC<CalendarProps> = ({ selectedDate, onDateChange, embedded = false }) => {
  const [displayDate, setDisplayDate] = useState(() => getMonthStartFromISODate(selectedDate));
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [selectedYear, setSelectedYear] = useState(() => {
    const date = getMonthStartFromISODate(selectedDate);
    return date.getFullYear();
  });
  const previousSelectedDateRef = useRef<string | undefined>(selectedDate);
  const touchHandledRef = useRef<boolean>(false);
  
  // Update displayDate when selectedDate changes from outside (e.g., prop change)
  // But don't reset when user navigates months (displayDate changes independently)
  useEffect(() => {
    if (selectedDate && selectedDate !== previousSelectedDateRef.current) {
      // selectedDate changed from outside - update displayDate to show that month
      const newDisplayDate = getMonthStartFromISODate(selectedDate);
      setDisplayDate(newDisplayDate);
      setSelectedYear(newDisplayDate.getFullYear());
      previousSelectedDateRef.current = selectedDate;
    }
    
    // Set inline styles with !important for selected date to prevent browser from overriding
    if (viewMode === 'calendar') {
      requestAnimationFrame(() => {
        const allButtons = document.querySelectorAll('[data-calendar-date]');
        allButtons.forEach(btn => {
          const btnEl = btn as HTMLButtonElement;
          const btnDate = btnEl.getAttribute('data-calendar-date');
          if (btnDate === selectedDate) {
            btnEl.style.setProperty('background-color', 'var(--color-primary)', 'important');
            btnEl.style.setProperty('color', 'var(--color-on-primary)', 'important');
          } else {
            btnEl.style.removeProperty('background-color');
            btnEl.style.removeProperty('color');
          }
        });
      });
    }
  }, [selectedDate, viewMode]);


  const handlePrevMonth = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setDisplayDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() - 1);
      return newDate;
    });
  };

  const handleNextMonth = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setDisplayDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() + 1);
      return newDate;
    });
  };

  const handlePrevMonthTouch = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    touchHandledRef.current = true;
    handlePrevMonth(e);
    // Reset flag after a short delay to allow click event to be ignored
    setTimeout(() => {
      touchHandledRef.current = false;
    }, 300);
  };

  const handleNextMonthTouch = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    touchHandledRef.current = true;
    handleNextMonth(e);
    // Reset flag after a short delay to allow click event to be ignored
    setTimeout(() => {
      touchHandledRef.current = false;
    }, 300);
  };

  const handlePrevMonthClick = (e: React.MouseEvent) => {
    // Ignore click if touch was already handled
    if (touchHandledRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handlePrevMonth(e);
  };

  const handleNextMonthClick = (e: React.MouseEvent) => {
    // Ignore click if touch was already handled
    if (touchHandledRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handleNextMonth(e);
  };

  const handleMonthYearClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Set selectedYear to current display year when opening month selection
    setSelectedYear(displayDate.getFullYear());
    setViewMode('month');
  };

  const handleMonthSelect = (monthIndex: number) => {
    setDisplayDate(new Date(selectedYear, monthIndex, 1));
    setViewMode('calendar');
  };

  // const handleBackToCalendar = () => {
  //   setViewMode('calendar');
  // }; // Зарезервировано на будущее

  const handlePrevYear = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setSelectedYear(prev => prev - 1);
  };

  const handleNextYear = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setSelectedYear(prev => prev + 1);
  };

  const handlePrevYearTouch = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    touchHandledRef.current = true;
    handlePrevYear(e);
    setTimeout(() => {
      touchHandledRef.current = false;
    }, 300);
  };

  const handleNextYearTouch = (e: React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    touchHandledRef.current = true;
    handleNextYear(e);
    setTimeout(() => {
      touchHandledRef.current = false;
    }, 300);
  };

  const handlePrevYearClick = (e: React.MouseEvent) => {
    if (touchHandledRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handlePrevYear(e);
  };

  const handleNextYearClick = (e: React.MouseEvent) => {
    if (touchHandledRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handleNextYear(e);
  };

  const year = displayDate.getFullYear();
  const month = displayDate.getMonth();

  const monthName = displayDate.toLocaleString('default', { month: 'long' }).toLowerCase();

  // Month names (short labels, lowercase)
  const monthNames = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ];

  // Calendar view - days
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  // Adjust to make Monday the first day (0)
  const startDay = (firstDayOfMonth === 0) ? 6 : firstDayOfMonth - 1; 

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  
  const days: React.ReactElement[] = [];
  for (let i = 0; i < startDay; i++) {
    days.push(<div key={`empty-start-${i}`} className="w-10 h-10"></div>);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const dateString = toLocalDateString(date);

    const isSelected = dateString === selectedDate;

    let dayClasses = "w-10 h-10 flex items-center justify-center rounded-full font-medium ";
    if (isSelected) {
      dayClasses += "!bg-primary-light dark:!bg-primary-dark !text-on-primary-light dark:!text-on-primary-dark";
    } else {
      dayClasses += "text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5";
    }

    days.push(
      <button 
        key={day} 
        data-calendar-date={dateString}
        onClick={() => onDateChange(dateString)} 
        onMouseDown={(e) => {
          e.preventDefault();
        }}
        className={dayClasses}
        style={{
          WebkitTapHighlightColor: 'transparent'
        }}
      >
        {day}
      </button>
    );
  }

  const daysOfWeek = ['m', 't', 'w', 'th', 'f', 's', 'su'];

  // Month selection view
  if (viewMode === 'month') {
    return (
      <div className={embedded 
        ? "p-2" 
        : "bg-surface-light dark:bg-surface-dark rounded-3xl p-4 shadow-xl border border-outline-light/20 dark:border-outline-dark/20"
      }>
        <div className="flex items-center justify-center mb-4">
          <div className="flex items-center gap-2">
            <button 
              onClick={handlePrevYearClick}
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={handlePrevYearTouch}
              className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-light dark:text-on-surface-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
            </button>
            <div className="font-bold text-on-surface-light dark:text-on-surface-dark text-lg min-w-[60px] text-center">
              {selectedYear}
            </div>
            <button 
              onClick={handleNextYearClick}
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={handleNextYearTouch}
              className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-light dark:text-on-surface-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {monthNames.map((monthName, index) => {
            const isCurrentMonth = selectedYear === year && index === month;
            return (
              <button
                key={index}
                onClick={() => handleMonthSelect(index)}
                onMouseDown={(e) => e.preventDefault()}
                className={`p-3 rounded-xl font-medium transition-colors ${
                  isCurrentMonth
                    ? 'bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark'
                    : 'bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-variant-light/80 dark:hover:bg-surface-variant-dark/80'
                }`}
                style={{ WebkitTapHighlightColor: 'transparent' }}
              >
                {monthName.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Calendar view (default)
  return (
    <div className={embedded 
      ? "p-2" 
      : "bg-surface-light dark:bg-surface-dark rounded-3xl p-4 shadow-xl border border-outline-light/20 dark:border-outline-dark/20"
    }>
      <div className="flex items-center justify-between mb-4">
        <button 
          onClick={handlePrevMonthClick}
          onMouseDown={(e) => e.preventDefault()}
          onTouchStart={handlePrevMonthTouch}
          className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple"
          style={{ WebkitTapHighlightColor: 'transparent' }}
        >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-light dark:text-on-surface-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <button
          onClick={handleMonthYearClick}
          className="font-bold text-on-surface-light dark:text-on-surface-dark text-lg hover:bg-black/5 dark:hover:bg-white/5 rounded-lg px-2 py-1 transition-colors cursor-pointer"
          style={{ WebkitTapHighlightColor: 'transparent' }}
        >
          {monthName} {year}
        </button>
        <button 
          onClick={handleNextMonthClick}
          onMouseDown={(e) => e.preventDefault()}
          onTouchStart={handleNextMonthTouch}
          className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple"
          style={{ WebkitTapHighlightColor: 'transparent' }}
        >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-light dark:text-on-surface-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-2 justify-items-center">
        {daysOfWeek.map(day => (
            <div key={day} className="w-10 text-center font-medium text-sm text-on-surface-variant-light dark:text-on-surface-variant-dark">{day}</div>
        ))}
        {days}
      </div>
    </div>
  );
};

export default Calendar;