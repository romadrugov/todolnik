import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import ErrorNotification from '../components/ErrorNotification';

interface ErrorContextType {
  showError: (message: string) => void;
}

const ErrorContext = createContext<ErrorContextType | undefined>(undefined);

interface Error {
  id: string;
  message: string;
}

export const ErrorProvider = ({ children }: { children: ReactNode }) => {
  const [errors, setErrors] = useState<Error[]>([]);

  const showError = useCallback((message: string) => {
    const id = Math.random().toString(36).substring(7);
    setErrors(prev => [...prev, { id, message }]);
  }, []);

  const removeError = useCallback((id: string) => {
    setErrors(prev => prev.filter(error => error.id !== id));
  }, []);

  return (
    <ErrorContext.Provider value={{ showError }}>
      {children}
      {errors.map((error, index) => (
        <div key={error.id} style={{ top: `${4 + index * 80}px` }} className="fixed left-1/2 transform -translate-x-1/2 z-50">
          <ErrorNotification
            message={error.message}
            onClose={() => removeError(error.id)}
          />
        </div>
      ))}
    </ErrorContext.Provider>
  );
};

export const useError = () => {
  const context = useContext(ErrorContext);
  if (context === undefined) {
    throw new Error('useError must be used within an ErrorProvider');
  }
  return context;
};

