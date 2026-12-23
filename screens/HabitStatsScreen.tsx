import { listTone } from '../utils/listColors';
import React, { useMemo, useState } from 'react';
import type { Habit } from '../types';
import { isHabitScheduled } from '../utils/habitSchedule';
import { getToday, toLocalISOString } from '../utils/dateUtils';
import ProgressChart from '../components/ProgressChart';
import RadialProgress from '../components/RadialProgress';
import HeatmapCalendar from '../components/HeatmapCalendar';

interface HabitStatsScreenProps {
  habit: Habit;
  onBack: () => void;
}

type TimeRange = 'week' | 'month' | 'all';
type InsightTab = 'overview' | 'patterns' | 'progress';

const HabitStatsScreen: React.FC<HabitStatsScreenProps> = ({ habit, onBack }) => {
  const [timeRange, setTimeRange] = useState<TimeRange>('month');
  const [selectedInsight, setSelectedInsight] = useState<InsightTab>('overview');
  const today = getToday();

  // Get all fully completed dates
  const getFullyCompletedDates = (): string[] => {
    if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
      const dateCounts = new Map<string, number>();
      habit.completedOn.forEach(date => {
        dateCounts.set(date, (dateCounts.get(date) || 0) + 1);
      });
      return Array.from(dateCounts.entries())
        .filter(([_, count]) => count >= habit.dailyCount!)
        .map(([date, _]) => date);
    } else {
      return Array.from(new Set(habit.completedOn));
    }
  };

  const fullyCompletedDates = getFullyCompletedDates();

  // Calculate comprehensive statistics
  const stats = useMemo(() => {
    const startDate = new Date(habit.startDate + "T00:00:00");
    const todayDate = new Date(today + "T00:00:00");
    
    // Determine date range
    let rangeStart: Date;
    if (timeRange === 'week') {
      rangeStart = new Date(todayDate);
      rangeStart.setDate(rangeStart.getDate() - 7);
    } else if (timeRange === 'month') {
      rangeStart = new Date(todayDate);
      rangeStart.setMonth(rangeStart.getMonth() - 1);
    } else {
      rangeStart = startDate;
    }

    // Get all dates in range
    const allDates: string[] = [];
    const currentDate = new Date(Math.max(rangeStart.getTime(), startDate.getTime()));
    while (currentDate <= todayDate) {
      if (isHabitScheduled(habit,toLocalISOString(currentDate))) allDates.push(toLocalISOString(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }

    // Filter completed dates within range
    const completedInRange = fullyCompletedDates.filter(date => {
      const dateObj = new Date(date + "T00:00:00");
      return isHabitScheduled(habit,date) && dateObj >= rangeStart && dateObj <= todayDate;
    });

    // Calculate completion rate
    const totalDays = allDates.length;
    const completedDays = completedInRange.length;
    const completionRate = habit.type === 'avoid'
      ? totalDays > 0 ? ((totalDays - completedDays) / totalDays) * 100 : 0
      : totalDays > 0 ? (completedDays / totalDays) * 100 : 0;

    // Calculate streaks
    let currentStreak = 0;
    let checkDate = new Date(todayDate);
    checkDate.setDate(checkDate.getDate() - 1);
    
    while (checkDate >= rangeStart && checkDate >= startDate) {
      const dateStr = toLocalISOString(checkDate);
      if (!isHabitScheduled(habit,dateStr)) { checkDate.setDate(checkDate.getDate()-1); continue; }
      const isCompleted = completedInRange.includes(dateStr);
      
      if ((habit.type === 'do' && isCompleted) || (habit.type === 'avoid' && !isCompleted)) {
        currentStreak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }

    // Calculate best streak
    let bestStreak = 0;
    let tempStreak = 0;
    const sortedDates = [...allDates].sort();
    
    for (const dateStr of sortedDates) {
      const isCompleted = completedInRange.includes(dateStr);
      
      if ((habit.type === 'do' && isCompleted) || (habit.type === 'avoid' && !isCompleted)) {
        tempStreak++;
        bestStreak = Math.max(bestStreak, tempStreak);
      } else {
        tempStreak = 0;
      }
    }
    
    if (habit.type === 'avoid' && !habit.challengeMode && !habit.schedule?.length) {
      if (habit.currentStreak !== undefined && timeRange === 'all') {
        currentStreak = habit.currentStreak;
      }
      if (habit.bestStreak !== undefined && timeRange === 'all') {
        bestStreak = Math.max(bestStreak, habit.bestStreak);
      }
    }

    // Calculate weekly stats (last 4 weeks)
    const weeklyStats = [];
    const weekNames = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
    
    for (let i = 3; i >= 0; i--) {
      const weekStart = new Date(todayDate);
      weekStart.setDate(weekStart.getDate() - (i * 7 + 7));
      const weekEnd = new Date(todayDate);
      weekEnd.setDate(weekEnd.getDate() - (i * 7));
      
      const weekCompleted = completedInRange.filter(date => {
        const dateObj = new Date(date + "T00:00:00");
        return dateObj >= weekStart && dateObj < weekEnd;
      }).length;
      
      // Use short month abbreviation for better readability
      const weekLabel = i === 0 ? 'This' : weekNames[3 - i];
      
      weeklyStats.push({
        label: weekLabel,
        value: weekCompleted,
        max: allDates.filter(date=>{const d=new Date(date + "T00:00:00"); return d>=weekStart && d<weekEnd;}).length || 1,
      });
    }

    // Calculate day of week patterns
    const dayOfWeekStats = Array(7).fill(0).map(() => ({ completed: 0, total: 0 }));
    allDates.forEach(dateStr => {
      const dayOfWeek = new Date(dateStr+"T00:00:00").getDay();
      dayOfWeekStats[dayOfWeek].total++;
      if (completedInRange.includes(dateStr)) {
        dayOfWeekStats[dayOfWeek].completed++;
      }
    });

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const bestDayOfWeek = dayOfWeekStats.reduce((best, current, index) => {
      const rate = current.total > 0 ? current.completed / current.total : 0;
      const bestRate = dayOfWeekStats[best.index].total > 0 
        ? dayOfWeekStats[best.index].completed / dayOfWeekStats[best.index].total 
        : 0;
      return rate > bestRate ? { index, rate } : best;
    }, { index: 0, rate: 0 });

    // Goal-based statistics
    let goalStats = null;
    if (habit.approach === 'goal' && habit.currentProgress) {
      const progressValues = Object.entries(habit.currentProgress)
        .filter(([date]) => {
          const dateObj = new Date(date + "T00:00:00");
          return isHabitScheduled(habit,date) && dateObj >= rangeStart && dateObj <= todayDate;
        })
        .map(([_, value]) => value);

      const totalProgress = progressValues.reduce((sum, val) => sum + val, 0);
      const avgProgress = progressValues.length > 0 ? totalProgress / progressValues.length : 0;
      const maxProgress = Math.max(...progressValues, 0);
      const daysWithProgress = progressValues.filter(v => v > 0).length;
      const goalAchievedDays = habit.goalTarget 
        ? progressValues.filter(v => v >= habit.goalTarget).length 
        : 0;

      // Daily progress for charts (last 7 days)
      const last7Days = allDates.slice(-7);
      const dailyProgress = last7Days.map(date => {
        const dayName = new Date(date).toLocaleDateString('en-US', { weekday: 'short' });
        return {
          label: dayName.substring(0, 2), // Use 2-letter abbreviations
          value: habit.currentProgress?.[date] || 0,
          max: habit.goalTarget || undefined,
        };
      });

      goalStats = {
        totalProgress,
        avgProgress,
        maxProgress,
        daysWithProgress,
        goalAchievedDays,
        goalAchievementRate: daysWithProgress > 0 ? (goalAchievedDays / daysWithProgress) * 100 : 0,
        dailyProgress,
      };
    }

    // Consistency score
    let consistencyStreak = 0;
    const sortedDatesDesc = [...allDates].sort().reverse();
    
    for (const dateStr of sortedDatesDesc) {
      const hasActivity = habit.approach === 'goal' && habit.currentProgress?.[dateStr] 
        ? habit.currentProgress[dateStr] > 0
        : completedInRange.includes(dateStr);
      
      if (hasActivity) {
        consistencyStreak++;
      } else {
        break;
      }
    }
    const consistencyScore = allDates.length > 0 ? (consistencyStreak / allDates.length) * 100 : 0;

    return {
      totalDays,
      completedDays,
      completionRate,
      currentStreak,
      bestStreak,
      weeklyStats,
      allDates,
      completedInRange,
      dayOfWeekStats: dayOfWeekStats.map((stat, i) => ({
        label: dayNames[i].substring(0, 2), // Use 2-letter abbreviations for clarity
        value: stat.completed,
        max: stat.total,
      })),
      bestDayOfWeek: { name: dayNames[bestDayOfWeek.index], rate: bestDayOfWeek.rate },
      goalStats,
      consistencyScore,
      consistencyStreak,
    };
  }, [habit, timeRange, today, fullyCompletedDates]);

  // Heatmap data
  const heatmapData = useMemo(() => {
    const days: Array<{ date: string; value: number; label?: string }> = [];
    const startDate = new Date(habit.startDate + "T00:00:00");
    const todayDate = new Date(today + "T00:00:00");
    
    const currentDate = new Date(startDate);
    while (currentDate <= todayDate) {
      const dateStr = toLocalISOString(new Date(currentDate));
      let value = 0;
      let label = '';

      if (!isHabitScheduled(habit,dateStr)) {
        label = 'Rest day';
      } else if (habit.approach === 'goal' && habit.currentProgress?.[dateStr] && habit.goalTarget) {
        // For goal-based habits
        value = Math.min(habit.currentProgress[dateStr] / habit.goalTarget, 1);
        label = `${habit.currentProgress[dateStr]} ${habit.goalType === 'time' ? 'min' : habit.goalUnit || 'units'}`;
        if (habit.goalTarget) {
          label += ` / ${habit.goalTarget}`;
        }
      } else {
        // For yes/no habits
        const isCompleted = stats.completedInRange.includes(dateStr);
        value = habit.type === 'avoid' ? (isCompleted ? 0 : 1) : (isCompleted ? 1 : 0);
        label = isCompleted 
          ? (habit.type === 'avoid' ? 'Failed' : 'Completed')
          : (habit.type === 'avoid' ? 'Success' : 'Not completed');
      }
      
      days.push({ date: dateStr, value, label });
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    return days;
  }, [habit, today, stats.completedInRange]);

  return (
    <div className="desktop-panel desktop-stats fixed inset-0 flex flex-col bg-background-light dark:bg-background-dark overflow-hidden">
      {/* Header */}
      <header className="flex-shrink-0 bg-surface-light dark:bg-surface-dark border-b border-outline-light/10 dark:border-outline-dark/10">
        <div className="flex items-center justify-between px-4 py-3">
          <button 
            onClick={onBack} 
            className="p-2 -ml-2 rounded-full hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
          >
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-6 w-6 text-on-surface-light dark:text-on-surface-dark" 
              fill="none" 
              viewBox="0 0 24 24" 
              stroke="currentColor" 
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
            </svg>
          </button>
          <h1 className="text-title-large font-bold text-on-surface-light dark:text-on-surface-dark">
            Statistics
          </h1>
          <div className="w-10" />
        </div>

        {/* Habit Info Banner */}
        <div className={`mx-4 mb-3 rounded-2xl ${listTone(habit.color)} p-4 shadow-sm`}>
          <div className="flex items-center justify-between">
            <div className="flex-1 min-w-0">
              <h2 className={`text-headline-small font-bold ${habit.textColor} truncate user-text`}>
                {habit.title}
              </h2>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                  habit.type === 'do'
                    ? 'bg-green-500/30 text-green-900 dark:text-green-100'
                    : 'bg-red-500/30 text-red-900 dark:text-red-100'
                }`}>
                  {habit.type === 'do' ? '✓ DO' : '✗ AVOID'}
                </span>
                {habit.approach === 'goal' && (
                  <span className="px-2 py-1 rounded-full text-xs font-bold bg-blue-500/30 text-blue-900 dark:text-blue-100">
                    🎯 {habit.goalType === 'time' ? 'TIME' : 'QUANTITY'} GOAL
                  </span>
                )}
                {habit.challengeMode && (
                  <span className="px-2 py-1 rounded-full text-xs font-bold bg-orange-500/30 text-orange-900 dark:text-orange-100">
                    🏆 CHALLENGE
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Insight Tabs */}
        <div className="px-4 pb-3">
          <div className="flex gap-2 bg-surface-container-light dark:bg-surface-container-dark rounded-xl p-1">
            {(['overview', 'patterns', 'progress'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setSelectedInsight(tab)}
                className={`flex-1 px-3 py-2 rounded-lg text-body-small font-semibold transition-all ${
                  selectedInsight === tab
                    ? 'bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark shadow-sm scale-105'
                    : 'text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {tab === 'overview' ? '📊 Overview' : tab === 'patterns' ? '🎨 Patterns' : '📈 Progress'}
              </button>
            ))}
          </div>
        </div>

        {/* Time Range Selector */}
        <div className="px-4 pb-3">
          <div className="flex gap-2">
            {(['week', 'month', 'all'] as TimeRange[]).map((range) => (
              <button
                key={range}
                onClick={() => setTimeRange(range)}
                className={`flex-1 px-4 py-2 rounded-xl text-body-medium font-semibold transition-all ${
                  timeRange === range
                    ? 'bg-secondary-container-light dark:bg-secondary-container-dark text-on-secondary-container-light dark:text-on-secondary-container-dark shadow-sm'
                    : 'bg-surface-container-low-light dark:bg-surface-container-low-dark text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark'
                }`}
              >
                {range === 'week' ? '7 Days' : range === 'month' ? '30 Days' : 'All Time'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto pb-6">
        {/* Overview Tab */}
        {selectedInsight === 'overview' && (
          <div className="p-4 space-y-4">
            {/* Key Metrics Grid */}
            <div className="grid grid-cols-2 gap-3">
              {/* Completion Rate with Radial Progress */}
              <div className="col-span-2 bg-gradient-to-br from-primary-container-light to-primary-light/20 dark:from-primary-container-dark dark:to-primary-dark/20 rounded-3xl p-6 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="text-body-medium text-on-primary-container-light/80 dark:text-on-primary-container-dark/80 mb-2">
                      {habit.type === 'do' ? 'Completion Rate' : 'Avoidance Rate'}
                    </div>
                    <div className="text-display-small font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
                      {Math.round(stats.completionRate)}%
                    </div>
                    <div className="text-body-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70 mt-2">
                      {habit.type === 'do' 
                        ? `${stats.completedDays} of ${stats.totalDays} days completed`
                        : `${stats.totalDays - stats.completedDays} of ${stats.totalDays} days avoided`
                      }
                    </div>
                  </div>
                  <RadialProgress
                    progress={stats.completionRate}
                    size={100}
                    strokeWidth={10}
                    showPercentage={false}
                    icon={habit.type === 'do' ? <span className="text-2xl">✓</span> : <span className="text-2xl">✗</span>}
                  />
                </div>
              </div>

              {/* Current Streak */}
              <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-10 h-10 rounded-full bg-orange-500/20 flex items-center justify-center">
                    <span className="text-xl">🔥</span>
                  </div>
                  <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium">
                    Current Streak
                  </div>
                </div>
                <div className="text-display-small font-bold text-on-surface-light dark:text-on-surface-dark mt-2">
                  {stats.currentStreak}
                </div>
                <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
                  {stats.currentStreak === 1 ? 'day' : 'days'}
                </div>
              </div>

              {/* Best Streak */}
              <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center">
                    <span className="text-xl">🏆</span>
                  </div>
                  <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium">
                    Best Streak
                  </div>
                </div>
                <div className="text-display-small font-bold text-on-surface-light dark:text-on-surface-dark mt-2">
                  {stats.bestStreak}
                </div>
                <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
                  {stats.bestStreak === 1 ? 'day' : 'days'}
                </div>
              </div>

              {/* Consistency Score */}
              <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <span className="text-xl">📊</span>
                  </div>
                  <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium">
                    Consistency
                  </div>
                </div>
                <div className="text-display-small font-bold text-on-surface-light dark:text-on-surface-dark mt-2">
                  {Math.round(stats.consistencyScore)}%
                </div>
                <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
                  {stats.consistencyStreak} day streak
                </div>
              </div>

              {/* Total Activity */}
              <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <span className="text-xl">📅</span>
                  </div>
                  <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium">
                    Total Days
                  </div>
                </div>
                <div className="text-display-small font-bold text-on-surface-light dark:text-on-surface-dark mt-2">
                  {stats.completedDays}
                </div>
                <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-1">
                  of {stats.totalDays} days
                </div>
              </div>
            </div>

            {/* Goal Progress Section */}
            {stats.goalStats && (
              <div className="bg-gradient-to-br from-tertiary-container-light to-tertiary-light/20 dark:from-tertiary-container-dark dark:to-tertiary-dark/20 rounded-3xl p-6 shadow-lg">
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-2xl">🎯</span>
                  <h3 className="text-title-large font-bold text-on-tertiary-container-light dark:text-on-tertiary-container-dark">
                    Goal Progress
                  </h3>
                </div>
                
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <div className="text-body-small text-on-tertiary-container-light/70 dark:text-on-tertiary-container-dark/70 mb-1">
                      Total {habit.goalType === 'time' ? 'Time' : 'Amount'}
                    </div>
                    <div className="text-headline-large font-bold text-on-tertiary-container-light dark:text-on-tertiary-container-dark">
                      {habit.goalType === 'time' 
                        ? `${Math.floor(stats.goalStats.totalProgress / 60)}h ${Math.round(stats.goalStats.totalProgress % 60)}m`
                        : `${stats.goalStats.totalProgress.toFixed(1)} ${habit.goalUnit || ''}`
                      }
                    </div>
                  </div>
                  
                  <div>
                    <div className="text-body-small text-on-tertiary-container-light/70 dark:text-on-tertiary-container-dark/70 mb-1">
                      Daily Average
                    </div>
                    <div className="text-headline-large font-bold text-on-tertiary-container-light dark:text-on-tertiary-container-dark">
                      {habit.goalType === 'time'
                        ? `${Math.round(stats.goalStats.avgProgress)}m`
                        : `${stats.goalStats.avgProgress.toFixed(1)} ${habit.goalUnit || ''}`
                      }
                    </div>
                  </div>
                  
                  <div>
                    <div className="text-body-small text-on-tertiary-container-light/70 dark:text-on-tertiary-container-dark/70 mb-1">
                      Goal Achieved
                    </div>
                    <div className="text-headline-large font-bold text-on-tertiary-container-light dark:text-on-tertiary-container-dark">
                      {stats.goalStats.goalAchievedDays} days
                    </div>
                  </div>
                  
                  <div>
                    <div className="text-body-small text-on-tertiary-container-light/70 dark:text-on-tertiary-container-dark/70 mb-1">
                      Success Rate
                    </div>
                    <div className="text-headline-large font-bold text-on-tertiary-container-light dark:text-on-tertiary-container-dark">
                      {Math.round(stats.goalStats.goalAchievementRate)}%
                    </div>
                  </div>
                </div>

                {/* Last 7 Days Chart */}
                <div className="mt-4">
                  <div className="text-body-medium text-on-tertiary-container-light/80 dark:text-on-tertiary-container-dark/80 mb-3">
                    Last 7 Days
                  </div>
                  <ProgressChart 
                    data={stats.goalStats.dailyProgress}
                    color="var(--color-chart-strong)"
                    height={150}
                    type="bar"
                  />
                </div>
              </div>
            )}

            {/* Challenge Progress */}
            {habit.challengeMode && habit.challengeDays && (
              <div className="bg-gradient-to-br from-orange-100 to-amber-100 dark:from-orange-900/30 dark:to-amber-900/30 rounded-3xl p-6 shadow-lg">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">🏆</span>
                    <h3 className="text-title-large font-bold text-orange-900 dark:text-orange-100">
                      Challenge Mode
                    </h3>
                  </div>
                  <div className="text-headline-medium font-bold text-orange-900 dark:text-orange-100">
                    {stats.completedDays} / {habit.challengeDays}
                  </div>
                </div>
                
                <div className="relative">
                  <div className="w-full h-4 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min((stats.completedDays / habit.challengeDays) * 100, 100)}%`,
                      }}
                    />
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-xs font-bold text-white drop-shadow">
                      {Math.round((stats.completedDays / habit.challengeDays) * 100)}%
                    </span>
                  </div>
                </div>
                
                <div className="mt-3 text-body-small text-orange-900/70 dark:text-orange-100/70 text-center">
                  {habit.challengeDays - stats.completedDays > 0 
                    ? `${habit.challengeDays - stats.completedDays} days left!`
                    : 'Challenge completed! 🎉'
                  }
                </div>
              </div>
            )}

            {/* Weekly Trend */}
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-3xl p-6 shadow-sm">
              <h3 className="text-title-medium font-bold text-on-surface-light dark:text-on-surface-dark mb-4">
                📈 Weekly Trend
              </h3>
              <ProgressChart 
                data={stats.weeklyStats}
                color="var(--color-chart-primary)"
                height={180}
                type="bar"
              />
            </div>
          </div>
        )}

        {/* Patterns Tab */}
        {selectedInsight === 'patterns' && (
          <div className="p-4 space-y-4">
            {/* Heatmap Calendar */}
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-3xl p-6 shadow-sm">
              <h3 className="text-title-medium font-bold text-on-surface-light dark:text-on-surface-dark mb-4">
                🗓️ Activity Heatmap
              </h3>
              <HeatmapCalendar
                data={heatmapData}
                todayDate={today}
              />
            </div>

            {/* Best Day of Week */}
            <div className="bg-gradient-to-br from-secondary-container-light to-secondary-light/20 dark:from-secondary-container-dark dark:to-secondary-dark/20 rounded-3xl p-6 shadow-lg">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-2xl">⭐</span>
                <h3 className="text-title-large font-bold text-on-secondary-container-light dark:text-on-secondary-container-dark">
                  Best Day: {stats.bestDayOfWeek.name}
                </h3>
              </div>
              <div className="text-display-small font-bold text-on-secondary-container-light dark:text-on-secondary-container-dark">
                {Math.round(stats.bestDayOfWeek.rate * 100)}%
              </div>
              <div className="text-body-medium text-on-secondary-container-light/70 dark:text-on-secondary-container-dark/70 mt-1">
                completion rate on {stats.bestDayOfWeek.name}s
              </div>
            </div>

            {/* Day of Week Chart */}
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-3xl p-6 shadow-sm">
              <h3 className="text-title-medium font-bold text-on-surface-light dark:text-on-surface-dark mb-4">
                📊 By Day of Week
              </h3>
              <ProgressChart 
                data={stats.dayOfWeekStats}
                color="var(--color-chart-primary)"
                height={180}
                type="bar"
              />
              <div className="mt-4 text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark text-center">
                Identify your most productive days
              </div>
            </div>
          </div>
        )}

        {/* Progress Tab */}
        {selectedInsight === 'progress' && (
          <div className="p-4 space-y-4">
            {/* Progress Over Time */}
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-3xl p-6 shadow-sm">
              <h3 className="text-title-medium font-bold text-on-surface-light dark:text-on-surface-dark mb-4">
                📈 Progress Over Time
              </h3>
              <ProgressChart 
                data={stats.weeklyStats}
                color="var(--color-chart-primary)"
                height={200}
                type="line"
              />
            </div>

            {/* Insights Card */}
            <div className="bg-gradient-to-br from-primary-container-light to-primary-light/10 dark:from-primary-container-dark dark:to-primary-dark/10 rounded-3xl p-6 shadow-lg space-y-4">
              <div className="flex items-center gap-2">
                <span className="text-2xl">💡</span>
                <h3 className="text-title-large font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
                  Insights
                </h3>
              </div>

              {/* Insight items */}
              <div className="space-y-3">
                <div className="flex items-start gap-3 bg-white/50 dark:bg-black/20 rounded-xl p-3">
                  <span className="text-xl">🎯</span>
                  <div>
                    <div className="font-semibold text-on-primary-container-light dark:text-on-primary-container-dark">
                      Completion Rate
                    </div>
                    <div className="text-body-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70">
                      {Math.round(stats.completionRate) > 75 
                        ? 'Excellent! Keep it up!'
                        : Math.round(stats.completionRate) > 50 
                        ? 'Good progress, aim higher!'
                        : 'Room for improvement. Stay consistent!'}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/50 dark:bg-black/20 rounded-xl p-3">
                  <span className="text-xl">🔥</span>
                  <div>
                    <div className="font-semibold text-on-primary-container-light dark:text-on-primary-container-dark">
                      Current Streak
                    </div>
                    <div className="text-body-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70">
                      {stats.currentStreak >= stats.bestStreak / 2 
                        ? `You're on fire! ${stats.bestStreak - stats.currentStreak} days to beat your record!`
                        : `Build momentum! Your best is ${stats.bestStreak} days.`}
                    </div>
                  </div>
                </div>

                {stats.goalStats && (
                  <div className="flex items-start gap-3 bg-white/50 dark:bg-black/20 rounded-xl p-3">
                    <span className="text-xl">📊</span>
                    <div>
                      <div className="font-semibold text-on-primary-container-light dark:text-on-primary-container-dark">
                        Goal Progress
                      </div>
                      <div className="text-body-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70">
                        {stats.goalStats.goalAchievementRate > 75
                          ? 'Amazing dedication!'
                          : stats.goalStats.goalAchievementRate > 50
                          ? 'Keep pushing towards your goal!'
                          : 'Small steps lead to big changes!'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default HabitStatsScreen;
