import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

interface QuantityGoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (quantity: number) => void;
  currentProgress: number;
  goalTarget: number;
  goalUnit: string;
  habitTitle: string;
  habitType?: 'do' | 'avoid'; // Add habit type to support Avoid habits
}

const QuantityGoalModal: React.FC<QuantityGoalModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentProgress,
  goalTarget,
  goalUnit,
  habitTitle,
  habitType = 'do', // Default to 'do' for backward compatibility
}) => {
  const [quantity, setQuantity] = useState(currentProgress.toString());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuantity(currentProgress.toString());
      // Focus input when modal opens
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 100);
    }
  }, [isOpen, currentProgress]);

  const handleSave = () => {
    const numQuantity = parseInt(quantity, 10);
    if (isNaN(numQuantity) || numQuantity < 0) {
      return;
    }
    if (habitType === 'do') {
      // For Do habits: cap at goalTarget
      if (numQuantity > goalTarget) {
        onSave(goalTarget);
      } else {
        onSave(numQuantity);
      }
    } else {
      // For Avoid habits: allow any value (can exceed limit to mark as slip)
      onSave(numQuantity);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    }
  };

  if (!isOpen) return null;

  const numQuantity = parseInt(quantity, 10) || 0;
  const remaining = Math.max(0, goalTarget - numQuantity);
  const isCompleted = habitType === 'do'
    ? numQuantity >= goalTarget
    : numQuantity < goalTarget; // For Avoid: success if under limit
  const isExceeded = habitType === 'avoid' && numQuantity >= goalTarget;

  return createPortal(
    <div 
      className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out"
      onClick={onClose}
    >
      <div 
        className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-headline-small font-semibold text-on-surface-light dark:text-on-surface-dark user-text">
          {habitTitle}
        </h2>
        
        <div className="space-y-2">
          <label className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
            {habitType === 'do' ? 'Completed' : 'Count'}{' '}
            {goalUnit ? <span className="user-text">{goalUnit}</span> : 'units'}
          </label>
          <input
            ref={inputRef}
            type="number"
            min="0"
            max={habitType === 'do' ? goalTarget : undefined}
            value={quantity}
            onChange={(e) => {
              const value = e.target.value;
              if (value === '' || (!isNaN(parseInt(value, 10)) && parseInt(value, 10) >= 0)) {
                setQuantity(value);
              }
            }}
            onKeyDown={handleKeyDown}
            className="w-full px-4 py-3 rounded-xl bg-surface-container-light dark:bg-surface-container-dark text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark"
            placeholder="0"
          />
          <div className="flex items-center justify-between text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
            <span>
              {habitType === 'do' ? 'Target' : 'Limit'}: {goalTarget}{' '}
              {goalUnit ? <span className="user-text">{goalUnit}</span> : 'units'}
            </span>
            {habitType === 'do' ? (
              <>
                {remaining > 0 && !isCompleted && (
                  <span>
                    Remaining: {remaining}{' '}
                    {goalUnit ? <span className="user-text">{goalUnit}</span> : 'units'}
                  </span>
                )}
                {isCompleted && (
                  <span className="text-green-600 dark:text-green-400 font-medium">Goal achieved! 🎉</span>
                )}
              </>
            ) : (
              <>
                {isExceeded && (
                  <span className="text-red-600 dark:text-red-400 font-medium">Limit exceeded! ⚠️</span>
                )}
                {!isExceeded && remaining > 0 && (
                  <span>
                    Remaining: {remaining}{' '}
                    {goalUnit ? <span className="user-text">{goalUnit}</span> : 'units'}
                  </span>
                )}
                {!isExceeded && remaining === 0 && (
                  <span className="text-green-600 dark:text-green-400 font-medium">At limit</span>
                )}
              </>
            )}
          </div>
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
            disabled={quantity === '' || isNaN(parseInt(quantity, 10)) || parseInt(quantity, 10) < 0}
            className="px-6 py-2 rounded-full font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed ripple"
          >
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default QuantityGoalModal;
