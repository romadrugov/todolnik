import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { StoreProvider } from './context/AppContext';
import { ErrorProvider } from './context/ErrorContext';
import ErrorBoundary from './components/ErrorBoundary';
import { registerNativeOAuthCallbacks, isNativeTodolnik } from './utils/nativeOAuth';

// Capture Android OAuth deep links before the React auth store initializes.
registerNativeOAuthCallbacks();

// Debug logs removed - use logger.ts for logging

// Fix for hover states sticking on touch devices
// Remove hover state after touch events to prevent hover from "sticking"
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  document.addEventListener('touchend', (e) => {
    const target = e.target as HTMLElement;
    if (target) {
      // Force blur to remove any lingering hover/focus states
      target.blur();
      // Small delay to ensure hover state is cleared
      setTimeout(() => {
        if (document.activeElement === target) {
          (document.activeElement as HTMLElement)?.blur();
        }
      }, 0);
    }
  }, { passive: true });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// Global error handlers
window.addEventListener('error', (event) => {
  console.error('Global error caught:', {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    error: event.error,
  });
  
  // Prevent default browser error handling
  // ErrorBoundary will handle React errors
  // This is mainly for non-React errors (script loading, etc.)
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', {
    reason: event.reason,
    promise: event.promise,
  });
  
  // Prevent default browser console error
  // You could also show a user-friendly notification here
  event.preventDefault();
});

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <ErrorProvider>
        <StoreProvider>
          <App />
        </StoreProvider>
      </ErrorProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

// Register service worker for PWA/offline support and notifications
// Register in both dev and prod to support notifications
if (!isNativeTodolnik && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/service-worker.js')
      .then((registration) => {
        // Force update check immediately
        registration.update();
        
        console.log('✅ Service worker registered:', registration.scope);
        console.log('✅ Service worker state:', {
          active: !!registration.active,
          installing: !!registration.installing,
          waiting: !!registration.waiting
        });
      })
      .catch((err) => {
        console.error('❌ Service worker registration failed:', err);
      });
  });
} else {
  console.warn('⚠️ Service Worker API not available in this browser');
}
