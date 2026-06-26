import React, { Component, ReactNode } from 'react';
import { logger } from '../utils/logger';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State;
  declare public props: Readonly<Props> & Readonly<{ children?: ReactNode }>;
  
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    (this as Component<Props, State>).setState({
      error,
      errorInfo,
    });

    // Отправляем ошибку в систему логирования
    logger.error(
      error.message || 'React ErrorBoundary caught an error',
      {
        error: error.toString(),
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        errorInfo: errorInfo.componentStack,
      },
      'ErrorBoundary'
    );
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    (this as Component<Props, State>).setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default fallback UI
      return (
        <div className="flex flex-col items-center justify-center h-screen bg-background-light dark:bg-background-dark p-4">
          <div className="max-w-md w-full bg-surface-container-high-light dark:bg-surface-container-high-dark rounded-3xl p-6 shadow-lg">
            <h1 className="text-headline-medium font-bold text-error-light dark:text-error-dark mb-4">
              Что-то пошло не так
            </h1>
            <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark mb-6">
              Произошла непредвиденная ошибка. Пожалуйста, попробуйте перезагрузить страницу.
            </p>
            
            {((import.meta as { env?: { DEV?: boolean } }).env?.DEV) && this.state.error && (
              <details className="mb-6 p-4 bg-error-container-light dark:bg-error-container-dark rounded-2xl">
                <summary className="text-body-small font-medium text-on-error-container-light dark:text-on-error-container-dark cursor-pointer mb-2">
                  Детали ошибки (только в режиме разработки)
                </summary>
                <pre className="user-text text-body-small text-on-error-container-light dark:text-on-error-container-dark whitespace-pre-wrap break-words mt-2">
                  {this.state.error.toString()}
                  {this.state.errorInfo?.componentStack}
                </pre>
              </details>
            )}

            <div className="flex gap-3">
              <button
                onClick={this.handleReload}
                className="flex-1 px-4 py-3 bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark rounded-2xl font-medium hover:opacity-90 transition-opacity ripple"
              >
                Перезагрузить страницу
              </button>
              <button
                onClick={this.handleReset}
                className="flex-1 px-4 py-3 bg-surface-container-high-light dark:bg-surface-container-high-dark text-on-surface-light dark:text-on-surface-dark rounded-2xl font-medium hover:bg-surface-container-light dark:hover:bg-surface-container-dark transition-colors ripple"
              >
                Попробовать снова
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

