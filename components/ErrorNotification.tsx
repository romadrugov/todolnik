import React, { useEffect, useState } from 'react';

interface ErrorNotificationProps {
  message: string;
  onClose: () => void;
  duration?: number;
}

const ErrorNotification: React.FC<ErrorNotificationProps> = ({ 
  message, 
  onClose, 
  duration = 5000 
}) => {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onClose, 300); // Wait for fade out animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onClose]);

  if (!isVisible) return null;

  return (
    <div 
      className={`fixed top-4 left-1/2 transform -translate-x-1/2 z-50 bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark px-4 py-3 rounded-2xl shadow-lg max-w-md w-full mx-4 animate-scale-in ${
        isVisible ? 'opacity-100' : 'opacity-0'
      } transition-opacity duration-300`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <p className="text-body-medium font-medium">{message}</p>
        </div>
        <button
          onClick={() => {
            setIsVisible(false);
            setTimeout(onClose, 300);
          }}
          className="text-on-error-container-light dark:text-on-error-container-dark hover:opacity-70 transition-opacity"
          aria-label="Close"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export default ErrorNotification;

