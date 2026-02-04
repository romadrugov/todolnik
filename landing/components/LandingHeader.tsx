import React from 'react';
import { View } from '../../types';
import { motion } from 'framer-motion';

interface LandingHeaderProps {
    navigateTo: (view: View) => void;
    isScrolled: boolean;
    scrollToSection: (id: string) => void;
}

const LandingHeader: React.FC<LandingHeaderProps> = ({ navigateTo, isScrolled, scrollToSection }) => {

    return (
        <motion.header
            initial={{ y: -100 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.5 }}
            className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${isScrolled
                ? 'bg-background-light/80 dark:bg-background-dark/80 backdrop-blur-md shadow-sm border-b border-black/5 dark:border-white/5 py-3'
                : 'bg-transparent py-5'
                }`}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
                {/* Logo */}
                <div
                    onClick={() => scrollToSection('top')}
                    className="flex items-center gap-2 cursor-pointer group"
                >
                    <div className="w-10 h-10 rounded-xl bg-primary-light dark:bg-primary-dark flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                        <svg
                            className="w-6 h-6 text-on-primary-light dark:text-on-primary-dark"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth="2.5"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                    <span className="text-xl font-bold text-on-surface-light dark:text-on-surface-dark tracking-tight">
                        todolnik
                    </span>
                </div>

                {/* Desktop Nav */}
                <nav className="hidden md:flex items-center gap-8">
                    <button
                        onClick={() => scrollToSection('tasks-demo')}
                        className="text-sm font-medium text-on-surface-light/70 dark:text-on-surface-dark/70 hover:text-primary-light dark:hover:text-primary-dark transition-colors"
                    >
                        Tasks
                    </button>
                    <button
                        onClick={() => scrollToSection('habits-deep-dive')}
                        className="text-sm font-medium text-on-surface-light/70 dark:text-on-surface-dark/70 hover:text-primary-light dark:hover:text-primary-dark transition-colors"
                    >
                        Habits
                    </button>
                    <button
                        onClick={() => scrollToSection('features')}
                        className="text-sm font-medium text-on-surface-light/70 dark:text-on-surface-dark/70 hover:text-primary-light dark:hover:text-primary-dark transition-colors"
                    >
                        Features
                    </button>
                    <button
                        onClick={() => scrollToSection('pricing')}
                        className="text-sm font-medium text-on-surface-light/70 dark:text-on-surface-dark/70 hover:text-primary-light dark:hover:text-primary-dark transition-colors"
                    >
                        Pricing
                    </button>
                </nav>

                {/* Actions */}
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => navigateTo('login')}
                        className="hidden sm:block px-4 py-2 text-sm font-medium text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors"
                    >
                        Log in
                    </button>
                    <button
                        onClick={() => navigateTo('login')}
                        className="px-5 py-2.5 text-sm font-bold text-on-primary-light dark:text-on-primary-dark bg-primary-light dark:bg-primary-dark rounded-full shadow-lg shadow-primary-light/30 dark:shadow-primary-dark/30 hover:scale-[1.02] active:scale-[0.98] transition-all"
                    >
                        Get Started
                    </button>
                </div>
            </div>
        </motion.header>
    );
};

export default LandingHeader;
