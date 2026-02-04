import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface TimeGoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (minutes: number) => void;
  currentProgress: number; // in minutes
  goalTarget: number; // in minutes
  habitTitle: string;
  habitType?: 'do' | 'avoid'; // Add habit type to support Avoid habits
}

const TimeGoalModal: React.FC<TimeGoalModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentProgress,
  goalTarget,
  habitTitle,
  habitType = 'do', // Default to 'do' for backward compatibility
}) => {
  const [initialTimeRemaining, setInitialTimeRemaining] = useState(() => {
    // For Do habits: timer counts down from remaining time
    // For Avoid habits: timer counts up from 0 (currentProgress)
    if (habitType === 'do') {
      const remainingMinutes = Math.max(0, goalTarget - currentProgress);
      return remainingMinutes * 60; // in seconds
    } else {
      // For Avoid: start from currentProgress (count up)
      return currentProgress * 60; // in seconds
    }
  });
  const [isRunning, setIsRunning] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null); // Timestamp when timer started
  const [pausedTime, setPausedTime] = useState(0); // Time that has elapsed (in seconds)
  const [manualMinutes, setManualMinutes] = useState(0); // Manually added minutes
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualInputValue, setManualInputValue] = useState('');
  const manualInputRef = useRef<HTMLInputElement>(null);
  const [showEditProgress, setShowEditProgress] = useState(false);
  const [editProgressValue, setEditProgressValue] = useState('');
  const editProgressRef = useRef<HTMLInputElement>(null);
  const [editedProgress, setEditedProgress] = useState<number | null>(null); // Locally edited progress
  const [showConfetti, setShowConfetti] = useState(false);
  const hasCompletedRef = useRef(false);
  const confettiPiecesRef = useRef<JSX.Element[]>([]);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const [currentTime, setCurrentTime] = useState(Date.now()); // Current time for calculating elapsed time

  useEffect(() => {
    if (isOpen) {
      // Reset manual minutes to 0 when modal opens (they're already in currentProgress)
      setManualMinutes(0);
      // Reset edited progress when modal opens (use actual currentProgress from props)
      setEditedProgress(null);
      // Reset timer based on habit type
      if (habitType === 'do') {
        const remainingMinutes = Math.max(0, goalTarget - currentProgress);
        setInitialTimeRemaining(remainingMinutes * 60);
        setPausedTime(0);
      } else {
        // For Avoid: start from currentProgress (already elapsed time)
        // timeRemaining will show total elapsed time, starting from currentProgress
        setInitialTimeRemaining(0);
        setPausedTime(currentProgress * 60); // Set pausedTime to currentProgress so it counts from there
      }
      setIsRunning(false);
      setStartTime(null);
      setShowManualInput(false);
      setManualInputValue('');
      setShowEditProgress(false);
      setEditProgressValue('');
      setShowConfetti(false);
      // For Do habits: completed if progress >= goalTarget
      // For Avoid habits: completed if progress === goalTarget (exactly at limit, not exceeded)
      hasCompletedRef.current = habitType === 'do' 
        ? currentProgress >= goalTarget 
        : currentProgress === goalTarget;
    }
  }, [isOpen, goalTarget, currentProgress, habitType]);

  // Timer logic using system time (works even when screen is locked)
  useEffect(() => {
    if (isRunning) {
      // Set start time if not already set
      if (startTime === null) {
        setStartTime(Date.now());
      }
      
      // Update current time every 100ms for smooth updates
      intervalRef.current = setInterval(() => {
        setCurrentTime(Date.now());
      }, 100);
    } else {
      // When paused, save elapsed time
      if (startTime !== null) {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        setPausedTime((prev) => prev + elapsed);
        setStartTime(null);
      }
      
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isRunning, startTime]);
  
  // Calculate actual time based on system time
  // For Do habits: count down (remaining time)
  // For Avoid habits: count up (elapsed time)
  const timeRemaining = (() => {
    if (habitType === 'do') {
      // Do habits: count down from remaining time
      if (!isRunning) {
        return Math.max(0, initialTimeRemaining - pausedTime);
      }
      
      const elapsed = startTime !== null ? Math.floor((currentTime - startTime) / 1000) : 0;
      const totalElapsed = pausedTime + elapsed;
      const remaining = Math.max(0, initialTimeRemaining - totalElapsed);
      
      // Auto-stop when time runs out
      if (remaining === 0 && isRunning) {
        setIsRunning(false);
      }
      
      return remaining;
    } else {
      // Avoid habits: count up from currentProgress
      // pausedTime contains the base progress (currentProgress * 60)
      // elapsed is additional time in this session
      if (!isRunning) {
        return pausedTime; // Return base progress when paused
      }
      
      const elapsed = startTime !== null ? Math.floor((currentTime - startTime) / 1000) : 0;
      const totalElapsed = pausedTime + elapsed;
      
      // Auto-stop when limit is exceeded (optional - can continue tracking)
      const totalMinutes = Math.floor(totalElapsed / 60);
      // Don't auto-stop for Avoid habits - let user continue tracking
      
      return totalElapsed; // Return total elapsed time (counts up from currentProgress)
    }
  })();
  
  // Handle page visibility changes (when user returns to tab/unlocks screen)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden && isRunning) {
        // Force re-render when page becomes visible
        setCurrentTime(Date.now());
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isRunning]);

  const handlePlayPause = () => {
    setIsRunning(!isRunning);
  };

  const handleReset = () => {
    setIsRunning(false);
    const effectiveProgress = editedProgress !== null ? editedProgress : currentProgress;
    if (habitType === 'do') {
      const remainingMinutes = Math.max(0, goalTarget - effectiveProgress - manualMinutes);
      setInitialTimeRemaining(remainingMinutes * 60);
      setPausedTime(0);
    } else {
      // For Avoid: reset to currentProgress, set pausedTime to currentProgress
      setInitialTimeRemaining(0);
      setPausedTime((effectiveProgress + manualMinutes) * 60);
    }
    setStartTime(null);
  };

  const handleAddManualTime = () => {
    const minutes = parseInt(manualInputValue, 10);
    if (isNaN(minutes) || minutes < 0) {
      return;
    }
    
    if (habitType === 'do') {
      // For Do habits: cap manual minutes so total doesn't exceed goalTarget
      const newManualMinutes = manualMinutes + minutes;
      const maxManualMinutes = Math.max(0, goalTarget - currentProgress);
      const finalManualMinutes = Math.min(newManualMinutes, maxManualMinutes);
      setManualMinutes(finalManualMinutes);
      
      // Update remaining time
      const remainingMinutes = Math.max(0, goalTarget - currentProgress - finalManualMinutes);
      setInitialTimeRemaining(remainingMinutes * 60);
      setPausedTime(0);
    } else {
      // For Avoid habits: allow any value (can exceed limit)
      setManualMinutes(manualMinutes + minutes);
      // Update pausedTime to include new manual minutes
      setPausedTime((currentProgress + manualMinutes + minutes) * 60);
      setInitialTimeRemaining(0);
    }
    
    setManualInputValue('');
    setShowManualInput(false);
    
    // Focus back on timer if needed
    if (manualInputRef.current) {
      manualInputRef.current.blur();
    }
  };

  const handleRemoveManualTime = () => {
    setManualMinutes(0);
    // Update time based on habit type
    if (habitType === 'do') {
      const remainingMinutes = Math.max(0, goalTarget - currentProgress);
      setInitialTimeRemaining(remainingMinutes * 60);
      setPausedTime(0);
    } else {
      // For Avoid: reset to currentProgress
      setPausedTime(currentProgress * 60);
      setInitialTimeRemaining(0);
    }
    setShowManualInput(false);
    setManualInputValue('');
  };

  const handleSaveEditProgress = () => {
    const newProgress = parseInt(editProgressValue, 10);
    if (isNaN(newProgress) || newProgress < 0) {
      return;
    }
    
    // For Do habits: cap at goalTarget
    // For Avoid habits: allow any value (can exceed limit)
    if (habitType === 'do' && newProgress > goalTarget) {
      return;
    }
    
    // Store edited progress locally (will be saved when user clicks Save button)
    setEditedProgress(newProgress);
    
    // Update timer based on habit type
    if (habitType === 'do') {
      const remainingMinutes = Math.max(0, goalTarget - newProgress);
      setInitialTimeRemaining(remainingMinutes * 60);
      setPausedTime(0);
    } else {
      // For Avoid: set pausedTime to newProgress, initialTimeRemaining to 0
      setPausedTime(newProgress * 60);
      setInitialTimeRemaining(0);
    }
    
    setIsRunning(false);
    setStartTime(null);
    
    // Reset manual minutes since we're setting progress directly
    setManualMinutes(0);
    
    // Close edit mode - return to timer view
    setShowEditProgress(false);
    setEditProgressValue('');
  };

  const handleSave = () => {
    const baseProgress = editedProgress !== null ? editedProgress : currentProgress;
    
    if (habitType === 'do') {
      // Do habits: calculate completed minutes (count down)
      const initialRemaining = Math.max(0, goalTarget - baseProgress - manualMinutes) * 60;
      const completedSeconds = initialRemaining - timeRemaining;
      const completedMinutes = Math.round(completedSeconds / 60);
      const totalProgress = baseProgress + completedMinutes + manualMinutes;
      const finalProgress = Math.min(totalProgress, goalTarget);
      onSave(finalProgress);
    } else {
      // Avoid habits: calculate elapsed time (count up)
      // timeRemaining is total elapsed time (pausedTime + session elapsed)
      const totalElapsedMinutes = Math.floor(timeRemaining / 60);
      // For Avoid: total progress is just the elapsed time (no baseProgress needed)
      // Don't cap (can exceed limit to mark as slip)
      onSave(totalElapsedMinutes);
    }
    
    onClose();
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Use edited progress as base if it was edited, otherwise use currentProgress from props
  const effectiveProgress = editedProgress !== null ? editedProgress : currentProgress;
  
  // Calculate progress based on habit type
  let totalProgress: number;
  let isCompleted: boolean;
  let remaining: number;
  
  if (habitType === 'do') {
    // Do habits: count down, completed when progress >= goalTarget
    const initialRemaining = Math.max(0, goalTarget - effectiveProgress - manualMinutes) * 60;
    const completedSeconds = Math.max(0, initialRemaining - timeRemaining);
    const completedMinutes = Math.floor(completedSeconds / 60);
    totalProgress = Math.min(effectiveProgress + completedMinutes + manualMinutes, goalTarget);
    const isCompletedByTimer = timeRemaining === 0 && totalProgress >= goalTarget;
    const isCompletedByManualEdit = editedProgress !== null && editedProgress >= goalTarget;
    const isCompletedByManualTime = manualMinutes > 0 && (effectiveProgress + manualMinutes) >= goalTarget && !isRunning && timeRemaining > 0;
    isCompleted = isCompletedByTimer || isCompletedByManualEdit || isCompletedByManualTime;
    remaining = Math.max(0, goalTarget - totalProgress);
    } else {
      // Avoid habits: count up, success when progress === goalTarget (exactly at limit)
      // timeRemaining is total elapsed time (pausedTime + session elapsed)
      const totalElapsedMinutes = Math.floor(timeRemaining / 60);
      totalProgress = totalElapsedMinutes; // Total progress is just the elapsed time
      // For Avoid: show "Completed!" only if exactly at limit (not exceeded, not under)
      // This matches the behavior in HabitItem where reaching limit exactly is success
      isCompleted = totalProgress === goalTarget;
      remaining = Math.max(0, goalTarget - totalProgress);
    }
  
  // Generate confetti pieces when completion happens (only for Do habits)
  useEffect(() => {
    // For Avoid habits: no confetti, no celebration - just show timer
    if (habitType === 'avoid') {
      hasCompletedRef.current = false;
      setShowConfetti(false);
      confettiPiecesRef.current = [];
      return;
    }
    
    if (isCompleted && !hasCompletedRef.current) {
      hasCompletedRef.current = true;
      
      // Generate confetti pieces
      const colors = ['#6d28d9', '#a78bfa', '#c4b5fd', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316'];
      const pieces: JSX.Element[] = [];
      
      for (let i = 0; i < 100; i++) {
        const left = Math.random() * 100; // Random position from 0 to 100%
        const delay = Math.random() * 0.5; // Random delay up to 0.5s
        const duration = Math.random() * 2 + 2; // 2-4 seconds
        const size = Math.random() * 8 + 6; // 6-14px
        const rotation = Math.random() * 360;
        const color = colors[Math.floor(Math.random() * colors.length)];
        const shape = Math.random() > 0.5 ? 'circle' : 'square';
        
        pieces.push(
          <div
            key={i}
            className="absolute pointer-events-none"
            style={{
              left: `${left}%`,
              top: '-20px',
              width: `${size}px`,
              height: `${size}px`,
              backgroundColor: color,
              borderRadius: shape === 'circle' ? '50%' : '2px',
              transform: `rotate(${rotation}deg)`,
              animation: `confetti-fall ${duration}s ease-in ${delay}s forwards`,
              zIndex: 9999,
            }}
          />
        );
      }
      
      confettiPiecesRef.current = pieces;
      setShowConfetti(true);
      
      // Stop timer if it's running and set to 0 (only for Do habits)
      if (isRunning || timeRemaining > 0) {
        setIsRunning(false);
        setInitialTimeRemaining(0);
        setPausedTime(0);
      }
      
      // Hide confetti after animation
      setTimeout(() => {
        setShowConfetti(false);
      }, 5000);
    } else if (!isCompleted) {
      hasCompletedRef.current = false;
      setShowConfetti(false);
      confettiPiecesRef.current = [];
    }
  }, [isCompleted, isRunning, timeRemaining, habitType]);
  
  // Check if there were any changes (progress was edited, timer was used, or manual minutes were added)
  const hasChanges = (() => {
    if (habitType === 'do') {
      const initialRemaining = Math.max(0, goalTarget - effectiveProgress - manualMinutes) * 60;
      const completedSeconds = Math.max(0, initialRemaining - timeRemaining);
      const completedMinutes = Math.floor(completedSeconds / 60);
      return editedProgress !== null || completedMinutes > 0 || manualMinutes > 0;
    } else {
      // For Avoid: check if time has elapsed or manual minutes were added
      const initialElapsed = effectiveProgress * 60;
      const currentElapsed = timeRemaining;
      const elapsedInSession = currentElapsed - initialElapsed;
      return editedProgress !== null || elapsedInSession > 0 || manualMinutes > 0;
    }
  })();

  if (!isOpen) return null;

  return createPortal(
    <>
      {/* Confetti overlay - positioned above everything */}
      {showConfetti && isCompleted && (
        <div 
          className="fixed inset-0 pointer-events-none overflow-hidden"
          style={{ zIndex: 9999 }}
        >
          {confettiPiecesRef.current}
          <style>{`
            @keyframes confetti-fall {
              0% {
                transform: translateY(-20px) rotate(0deg);
                opacity: 1;
              }
              100% {
                transform: translateY(100vh) rotate(720deg);
                opacity: 0;
              }
            }
          `}</style>
        </div>
      )}
      
      <div 
        className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out"
        onClick={onClose}
      >
        <div 
          className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in relative"
          onClick={(e) => e.stopPropagation()}
        >
        <h2 className="text-headline-small font-semibold text-on-surface-light dark:text-on-surface-dark">
          {habitTitle}
        </h2>
        
        <div className="space-y-4">
          {/* Celebration Display when completed - only for Do habits */}
          {/* For Avoid habits: always show timer, no celebration */}
          {isCompleted && habitType === 'do' ? (
            <div className="relative flex flex-col items-center justify-center py-8">
              <div className="relative z-10 flex flex-col items-center">
                <div className="mb-4 animate-bounce">
                  <svg 
                    xmlns="http://www.w3.org/2000/svg" 
                    className="h-24 w-24 text-green-500 dark:text-green-400" 
                    fill="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path 
                      fillRule="evenodd" 
                      d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" 
                      clipRule="evenodd" 
                    />
                  </svg>
                </div>
                <div className="text-headline-large font-bold text-green-600 dark:text-green-400 mb-2 animate-pulse">
                  Completed! 🎉
                </div>
                <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                  Great job! You've reached your goal
                </div>
              </div>
            </div>
          ) : (
            /* Timer Display - always shown for Avoid habits */
            <div className="flex flex-col items-center justify-center py-6">
              <div className="text-[4.5rem] font-bold text-on-surface-light dark:text-on-surface-dark mb-2 leading-none">
                {habitType === 'do' 
                  ? formatTime(timeRemaining) // For Do: show remaining time
                  : formatTime(timeRemaining) // For Avoid: show elapsed time
                }
              </div>
              <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                {habitType === 'do' 
                  ? (isRunning ? 'Running...' : 'Paused')
                  : (isRunning ? 'Tracking...' : 'Paused')
                }
              </div>
              {habitType === 'avoid' && (
                <div className={`text-body-small font-medium mt-1 ${
                  totalProgress >= goalTarget
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'
                }`}>
                  {totalProgress >= goalTarget 
                    ? `⚠️ Over limit (${totalProgress}/${goalTarget} min)`
                    : `${totalProgress}/${goalTarget} min (${remaining} left)`
                  }
                </div>
              )}
            </div>
          )}

          {/* Progress Info */}
          <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-xl p-4 space-y-2">
            {showEditProgress ? (
              <div className="space-y-3">
                <label className="text-body-medium text-on-surface-light dark:text-on-surface-dark">
                  Set progress (minutes)
                </label>
                <input
                  ref={editProgressRef}
                  type="number"
                  min="0"
                  max={habitType === 'do' ? goalTarget : undefined}
                  value={editProgressValue}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '' || (!isNaN(parseInt(value, 10)) && parseInt(value, 10) >= 0)) {
                      if (habitType === 'do' && parseInt(value, 10) > goalTarget) {
                        return; // Don't allow values above goalTarget for Do habits
                      }
                      setEditProgressValue(value);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveEditProgress();
                    } else if (e.key === 'Escape') {
                      setShowEditProgress(false);
                      setEditProgressValue('');
                    }
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-surface-light dark:bg-surface-dark text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark"
                  placeholder="0"
                  autoFocus
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => {
                      setShowEditProgress(false);
                      setEditProgressValue('');
                    }}
                    className="px-4 py-2 rounded-xl text-body-medium font-medium bg-transparent text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEditProgress}
                    disabled={editProgressValue === '' || isNaN(parseInt(editProgressValue, 10)) || parseInt(editProgressValue, 10) < 0 || (habitType === 'do' && parseInt(editProgressValue, 10) > goalTarget)}
                    className="px-4 py-2 rounded-xl text-body-medium font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-body-medium text-on-surface-light dark:text-on-surface-dark">
                  <span>{habitType === 'do' ? "Today's progress:" : "Time spent:"}</span>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${
                      habitType === 'avoid' && totalProgress >= goalTarget
                        ? 'text-red-600 dark:text-red-400'
                        : ''
                    }`}>
                      {totalProgress} / {goalTarget} min
                    </span>
                    {!showManualInput && (
                      <button
                        onClick={() => {
                          setEditProgressValue(effectiveProgress.toString());
                          setShowEditProgress(true);
                          setTimeout(() => {
                            editProgressRef.current?.focus();
                            editProgressRef.current?.select();
                          }, 100);
                        }}
                        className="p-2 rounded-xl bg-surface-container-high-light dark:bg-surface-container-high-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 active:bg-primary-light/20 dark:active:bg-primary-dark/20 transition-colors text-primary-light dark:text-primary-dark hover:scale-105 active:scale-95"
                        title="Edit progress"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Manual Time Entry */}
          {showManualInput && (
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-xl p-4 space-y-3">
              <label className="text-body-medium text-on-surface-light dark:text-on-surface-dark">
                Add time manually (minutes)
              </label>
              <input
                ref={manualInputRef}
                type="number"
                min="0"
                max={habitType === 'do' ? remaining : undefined}
                value={manualInputValue}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === '' || (!isNaN(parseInt(value, 10)) && parseInt(value, 10) >= 0)) {
                    setManualInputValue(value);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddManualTime();
                  } else if (e.key === 'Escape') {
                    setShowManualInput(false);
                    setManualInputValue('');
                  }
                }}
                className="w-full px-4 py-3 rounded-xl bg-surface-light dark:bg-surface-dark text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark"
                placeholder="0"
                autoFocus
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() => {
                    setShowManualInput(false);
                    setManualInputValue('');
                  }}
                  className="px-4 py-2 rounded-xl text-body-medium font-medium bg-transparent text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddManualTime}
                  disabled={manualInputValue === '' || isNaN(parseInt(manualInputValue, 10)) || parseInt(manualInputValue, 10) < 0}
                  className="px-4 py-2 rounded-xl text-body-medium font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          {/* Manual Time Display */}
          {manualMinutes > 0 && !showManualInput && (
            <div className="bg-surface-container-light dark:bg-surface-container-dark rounded-xl p-3 flex items-center justify-between">
              <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                Manually added: <span className="font-medium text-on-surface-light dark:text-on-surface-dark">{manualMinutes} min</span>
              </div>
              <button
                onClick={handleRemoveManualTime}
                className="text-body-small text-primary-light dark:text-primary-dark hover:opacity-80 transition-opacity"
              >
                Remove
              </button>
            </div>
          )}

          {/* Timer Controls - only show when manual input and edit progress are not visible */}
          {/* For Do habits: hide when completed. For Avoid habits: show even when limit reached (timer can continue) */}
          {!showManualInput && !showEditProgress && (habitType === 'do' ? !isCompleted : true) && (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={handlePlayPause}
                  className="flex-1 px-6 py-3 rounded-xl font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity ripple flex items-center justify-center space-x-2"
                >
                  {isRunning ? (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>Play</span>
                    </>
                  )}
                </button>
                <button
                  onClick={handleReset}
                  disabled={
                    habitType === 'do'
                      ? timeRemaining === (goalTarget - currentProgress - manualMinutes) * 60 && !isRunning
                      : timeRemaining === (currentProgress + manualMinutes) * 60 && !isRunning
                  }
                  className="flex-1 px-6 py-3 rounded-xl font-medium bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed ripple flex items-center justify-center space-x-2"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  <span>Reset</span>
                </button>
              </div>
              <button
                onClick={() => {
                  setShowManualInput(true);
                  setTimeout(() => {
                    manualInputRef.current?.focus();
                  }, 100);
                }}
                className="w-full px-6 py-3 rounded-xl font-medium bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors ripple flex items-center justify-center space-x-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                <span>Add time</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-3 pt-4">
          <button 
            onClick={onClose} 
            className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple"
          >
            Cancel
          </button>
          <button 
            onClick={handleSave}
            disabled={!hasChanges}
            className="px-6 py-2 rounded-full font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed ripple"
          >
            Save
          </button>
        </div>
        </div>
      </div>
    </>,
    document.body
  );
};

export default TimeGoalModal;
