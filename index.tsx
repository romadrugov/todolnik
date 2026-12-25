import './index.css';
import './components/feed/generated.css';
import './components/feed/feed.css';
import './components/editor/editor.css';
import './components/start/start.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { StoreProvider } from './context/AppContext';
import { ErrorProvider } from './context/ErrorContext';
import ErrorBoundary from './components/ErrorBoundary';
import { watchAppearance } from './utils/appearance';
import { showPageAfterSplash } from './utils/systemSplash';
import { registerNativeOAuthCallbacks, isNativeTodolnik } from './utils/nativeOAuth';

// Capture Android OAuth deep links before the React auth store initializes.
registerNativeOAuthCallbacks();

// Debug logs removed - use logger.ts for logging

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

watchAppearance();

const root = ReactDOM.createRoot(rootElement);
showPageAfterSplash(rootElement);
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
