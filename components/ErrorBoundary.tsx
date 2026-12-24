import React, { Component, ReactNode } from 'react';
import { logger } from '../utils/logger';
import { Ghost } from './feed/DotEater';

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

      // No store and no portal here: they may be what has failed.
      return (
        <main className="fd-oops">
          <span className="fd-shape shape-sunny"><Ghost /></span>
          <h1 className="fd-title">something went wrong</h1>
          <p>the screen could not be shown. your tasks and habits are not touched by this.</p>
          {((import.meta as { env?: { DEV?: boolean } }).env?.DEV) && this.state.error && (
            <details>
              <summary>details (only in development)</summary>
              <pre className="user-text">{this.state.error.toString()}{this.state.errorInfo?.componentStack}</pre>
            </details>
          )}
          <button type="button" className="fd-main" onClick={this.handleReload}>reload the app</button>
          <button type="button" className="fd-pill" onClick={this.handleReset}>try again without reloading</button>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

