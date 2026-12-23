import React, { useState } from 'react';
import { useStore } from '../context/AppContext';
import LegalNote from '../components/LegalNote';
import SettingsScreen from './settings/SettingsScreen';

const appLogoUrl = new URL('../icons/Logo.png', import.meta.url).href;

interface ProfileScreenProps {
  onBack: () => void;
  /** Desktop: settings open as a window over the home screen. */
  windowed?: boolean;
}

const LoggedOutView: React.FC = () => {
  const { signInWithGoogle } = useStore();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleGoogleSignIn = async () => {
        setLoading(true);
        setError(null);
        const { error } = await signInWithGoogle();
        if (error) {
            setError(error.message);
            setLoading(false);
        }
    };

    return (
      <div className="flex-grow flex flex-col justify-center items-center px-6 py-12 bg-background-light dark:bg-background-dark">
        {/* Logo/Icon Section */}
        <div className="mb-12 flex flex-col items-center space-y-4">
          <div className="mb-12 flex h-24 w-24 shrink-0 items-center justify-center">
            <img src={appLogoUrl} alt="" className="h-full w-full object-contain drop-shadow-md dark:drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]" />
          </div>
          <div className="text-center space-y-2">
            <h1 className="text-display-small text-on-background-light dark:text-on-background-dark font-bold">
              todolnik
            </h1>
            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark">
              Your life, organized
            </p>
          </div>
        </div>

        {/* Sign In Section */}
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-2 text-center">
            <h2 className="text-headline-medium text-on-background-light dark:text-on-background-dark">
              Welcome back
            </h2>
            <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
              Sign in to continue
            </p>
          </div>

          {/* Google Sign In */}
          <button
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full p-4 bg-surface-container-low-light dark:bg-surface-container-low-dark text-on-surface-light dark:text-on-surface-dark rounded-3xl font-medium hover:bg-surface-container-light dark:hover:bg-surface-container-dark transition-all duration-200 disabled:opacity-50 flex items-center justify-center space-x-3 shadow-sm hover:shadow-md ripple"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {error && (
            <div className="p-4 rounded-2xl bg-error-container-light dark:bg-error-container-dark">
              <p className="text-body-medium text-error-light dark:text-error-dark text-center">
                {error}
              </p>
            </div>
          )}

          <LegalNote />
        </div>
      </div>
    );
};

const ProfileScreen: React.FC<ProfileScreenProps> = ({ onBack, windowed = false }) => {
  const { user } = useStore();
  if (user) return <SettingsScreen onBack={onBack} windowed={windowed} />;

  return (
    <div className="desktop-panel desktop-profile flex flex-col h-full bg-background-light dark:bg-background-dark">
      <header className="flex items-center px-4 py-3 flex-shrink-0 bg-surface-light dark:bg-surface-dark border-b border-outline-light/10 dark:border-outline-dark/10">
        <button
          onClick={onBack}
          className="p-2 -ml-2 rounded-full hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors ripple"
          aria-label="Back"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6 text-on-surface-light dark:text-on-surface-dark"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
          </svg>
        </button>
        <h2 className="text-title-large font-medium text-on-surface-light dark:text-on-surface-dark ml-2">
          Account
        </h2>
      </header>

      <LoggedOutView />
    </div>
  );
};

export default ProfileScreen;
