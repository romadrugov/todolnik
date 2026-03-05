import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

const CHALLENGE_DAY_PRESETS = [7, 14, 21, 30, 60, 90, 100, 180, 365] as const;

const getPresetsWithCurrentFirst = (current: number): number[] => {
  const currentValid = current >= 1 && current <= 365 ? current : 30;
  const rest = CHALLENGE_DAY_PRESETS.filter((d) => d !== currentValid);
  return [currentValid, ...rest];
};

interface RepeatChallengeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (days: number) => void;
  currentChallengeDays: number;
  habitTitle: string;
}

const DEFAULT_CHALLENGE_DAYS = 30;

const RepeatChallengeModal: React.FC<RepeatChallengeModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  currentChallengeDays,
  habitTitle,
}) => {
  const effectiveCurrent = currentChallengeDays && currentChallengeDays >= 1 ? currentChallengeDays : DEFAULT_CHALLENGE_DAYS;
  const presets = getPresetsWithCurrentFirst(effectiveCurrent);
  const [selectedDays, setSelectedDays] = useState(effectiveCurrent);

  useEffect(() => {
    if (isOpen) {
      setSelectedDays(effectiveCurrent);
    }
  }, [isOpen, effectiveCurrent]);

  const handleConfirm = () => {
    onConfirm(selectedDays);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      handleConfirm();
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out"
      onClick={onClose}
    >
      <div
        className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-5 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="repeat-challenge-title"
      >
        <div className="text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
            <span className="text-3xl" aria-hidden>🔄</span>
          </div>
          <h2
            id="repeat-challenge-title"
            className="text-title-large font-bold text-on-surface-light dark:text-on-surface-dark mb-1"
          >
            Repeat challenge
          </h2>
          <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
            Choose duration for your next challenge
          </p>
        </div>

        <div className="flex flex-wrap gap-2 justify-center">
          {presets.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setSelectedDays(days)}
              className={`px-4 py-2 rounded-xl text-body-medium font-medium transition-colors ${
                selectedDays === days
                  ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                  : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {days} {days === 1 ? 'day' : 'days'}
            </button>
          ))}
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-3 rounded-xl text-body-large font-medium bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 px-4 py-3 rounded-xl text-body-large font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity"
          >
            Start
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default RepeatChallengeModal;
