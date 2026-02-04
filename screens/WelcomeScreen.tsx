import React, { useState } from 'react';
import { useStore } from '../context/AppContext';
import type { View } from '../types';

interface WelcomeScreenProps {
    navigateTo: (view: View) => void;
}

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ navigateTo: _navigateTo }) => {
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
        // Если успешно, AppContext обновит user и App.tsx покажет основной интерфейс
    };


    return (
        <div className="h-full w-full flex flex-col justify-center items-center bg-background-light dark:bg-background-dark overflow-hidden relative">
            {/* Animated background gradient */}
            <div className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05] pointer-events-none">
                <div 
                    className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-primary-light dark:bg-primary-dark blur-3xl"
                    style={{ 
                        animation: 'float 6s ease-in-out infinite'
                    }}
                ></div>
                <div 
                    className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-secondary-light dark:bg-secondary-dark blur-3xl"
                    style={{ 
                        animation: 'float 8s ease-in-out infinite',
                        animationDelay: '2s'
                    }}
                ></div>
            </div>

            <div className="relative z-10 flex flex-col justify-center items-center px-6 py-8 w-full max-w-md mx-auto">
                {/* Hero Section */}
                <div className="text-center mb-8">
                    {/* Logo */}
                    <div className="relative mb-6 flex justify-center">
                        <div 
                            className="relative flex items-center justify-center w-20 h-20 rounded-3xl bg-primary-light dark:bg-primary-dark shadow-lg"
                            style={{
                                animation: 'logo-float 3s ease-in-out infinite'
                            }}
                        >
                            <svg 
                                className="w-10 h-10 text-on-primary-light dark:text-on-primary-dark" 
                                fill="none" 
                                viewBox="0 0 24 24" 
                                stroke="currentColor"
                                strokeWidth="2.5"
                            >
                                <path 
                                    strokeLinecap="round" 
                                    strokeLinejoin="round" 
                                    d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                                />
                            </svg>
                        </div>
                    </div>

                    {/* Title */}
                    <h1 className="text-display-small font-bold text-on-background-light dark:text-on-background-dark mb-2">
                        todolnik
                    </h1>
                    <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark">
                        Your life, organized
                    </p>
                </div>

                {/* Features Section */}
                <div className="mb-8 w-full">
                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-3xl p-4">
                        <div className="grid grid-cols-2 gap-3">
                            {/* Feature 1 */}
                            <div className="flex items-start space-x-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-primary-container-light dark:text-on-primary-container-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                    </svg>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-0.5">
                                        Smart Lists
                                    </h3>
                                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        Color-coded organization
                                    </p>
                                </div>
                            </div>

                            {/* Feature 2 */}
                            <div className="flex items-start space-x-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-primary-container-light dark:text-on-primary-container-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                    </svg>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-0.5">
                                        Subtasks
                                    </h3>
                                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        Break it down, step by step
                                    </p>
                                </div>
                            </div>

                            {/* Feature 3 */}
                            <div className="flex items-start space-x-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-primary-container-light dark:text-on-primary-container-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                    </svg>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-0.5">
                                        Recurring
                                    </h3>
                                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        Set it once, forget it never
                                    </p>
                                </div>
                            </div>

                            {/* Feature 4 */}
                            <div className="flex items-start space-x-3">
                                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-primary-container-light dark:text-on-primary-container-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                                    </svg>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-0.5">
                                        Sync
                                    </h3>
                                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        Everywhere you go
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* CTA Section */}
                <div className="space-y-3 w-full">
                    {/* Primary CTA - Google Sign In */}
                    <button
                        onClick={handleGoogleSignIn}
                        disabled={loading}
                        className="w-full p-4 bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark rounded-3xl font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center space-x-3 shadow-lg ripple"
                    >
                        {loading ? (
                            <>
                                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <span>Signing you in...</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-5 h-5" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                </svg>
                                <span>Get started with Google</span>
                            </>
                        )}
                    </button>

                    {error && (
                        <div className="p-3 rounded-2xl bg-error-container-light dark:bg-error-container-dark">
                            <p className="text-body-small text-error-light dark:text-error-dark text-center">
                                {error}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Custom animations */}
            <style>{`
                @keyframes float {
                    0%, 100% { 
                        transform: translate(0, 0) scale(1);
                        opacity: 0.03;
                    }
                    50% { 
                        transform: translate(20px, -20px) scale(1.1);
                        opacity: 0.05;
                    }
                }
                
                @keyframes logo-float {
                    0%, 100% { 
                        transform: translateY(0) rotate(0deg);
                    }
                    50% { 
                        transform: translateY(-8px) rotate(2deg);
                    }
                }
            `}</style>
        </div>
    );
};

export default WelcomeScreen;


