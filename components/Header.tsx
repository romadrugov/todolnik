import React from 'react';
import type { View } from '../types';
import { useStore } from '../context/AppContext';

interface HeaderProps {
    navigateTo: (view: View) => void;
}

const Header: React.FC<HeaderProps> = ({ navigateTo }) => {
    const { user } = useStore();
    
    return (
        <header className="flex-shrink-0 flex items-center justify-between p-4 bg-surface-light dark:bg-surface-dark">
            <div className="flex items-center">
                <h1 className="text-title-large font-medium text-on-surface-light dark:text-on-surface-dark">
                    todolnik
                </h1>
            </div>
            <button 
                onClick={() => navigateTo('profile')} 
                className="relative w-10 h-10 rounded-full bg-surface-variant-light dark:bg-surface-variant-dark flex items-center justify-center text-on-surface-light dark:text-on-surface-dark overflow-visible ripple"
            >
                {user?.picture ? (
                    <img src={user.picture} alt="Profile" className="w-full h-full object-cover rounded-full relative z-10" />
                ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                )}
            </button>
        </header>
    );
};

export default Header;