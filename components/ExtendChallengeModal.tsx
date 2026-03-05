import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

const EXTEND_PRESETS = [7, 14, 21, 30] as const;

const getExtendPresetsWithCurrentFirst = (current: number): number[] => {
  const currentValid = current >= 1 ? current : 7;
  const rest = EXTEND_PRESETS.filter((d) => d !== currentValid);
  return [currentValid, ...rest];
};

interface ExtendChallengeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (newTotalDays: number) => void;
  currentChallengeDays: number;
  habitTitle: string;
}

const ExtendChallengeModal: React.FC<ExtendChallengeModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  currentChallengeDays,
}) => {
  const presets = getExtendPresetsWithCurrentFirst(currentChallengeDays);
  const [selectedAddDays, setSelectedAddDays] = useState<number>(presets[0] ?? 7);

  useEffect(() => {
    if (isOpen) {
      setSelectedAddDays(getExtendPresetsWithCurrentFirst(currentChallengeDays)[0] ?? 7);
    }
  }, [isOpen, currentChallengeDays]);

  const newTotal = currentChallengeDays + selectedAddDays;
  const cappedTotal = Math.min(newTotal, 365);

  const handleConfirm = () => {
    onConfirm(cappedTotal);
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
        aria-labelledby="extend-challenge-title"
      >
        <div className="text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
            <span className="text-3xl" aria-hidden>➕</span>
          </div>
          <h2
            id="extend-challenge-title"
            className="text-title-large font-bold text-on-surface-light dark:text-on-surface-dark mb-1"
          >
            Extend challenge
          </h2>
          <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
            Add more days to your current challenge ({currentChallengeDays} → {cappedTotal})
          </p>
        </div>

        <div className="flex flex-wrap gap-2 justify-center">
          {presets.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setSelectedAddDays(days)}
              className={`px-4 py-2 rounded-xl text-body-medium font-medium transition-colors ${
                selectedAddDays === days
                  ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                  : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              +{days} {days === 1 ? 'day' : 'days'}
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
            Extend
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ExtendChallengeModal;
