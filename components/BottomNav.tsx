import React from 'react';
import type { View } from '../types';
import { useStore } from '../context/AppContext';

interface BottomNavProps {
    activeView: View;
    unified?: boolean;
    navigateTo: (view: View) => void;
}

const NavItem: React.FC<{
    label: string;
    activeIcon: React.ReactNode;
    inactiveIcon: React.ReactNode;
    isActive: boolean;
    onClick: () => void;
}> = ({ label, activeIcon, inactiveIcon, isActive, onClick }) => {
    return (
        <button onClick={onClick} className="flex flex-col items-center justify-center space-y-1 transition-colors duration-200 w-24 h-full pt-2 group">
            <div className={`flex items-center justify-center h-8 w-16 rounded-full transition-colors duration-300 ease-in-out ${isActive ? 'bg-secondary-container-light dark:bg-secondary-container-dark' : 'bg-transparent group-hover:bg-surface-variant-light/30 dark:group-hover:bg-surface-variant-dark/30'}`}>
                <span className={isActive ? 'text-on-secondary-container-light dark:text-on-secondary-container-dark' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}>
                    {isActive ? activeIcon : inactiveIcon}
                </span>
            </div>
            <span className={`text-label-medium transition-colors duration-300 ease-in-out ${isActive ? 'font-bold text-on-surface-light dark:text-on-surface-dark' : 'font-medium text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>{label}</span>
        </button>
    );
};


const BottomNav: React.FC<BottomNavProps> = ({ activeView, navigateTo, unified = false }) => {
    const { user } = useStore();

    const handleTasksClick = () => {
        if (!user) {
            // Redirect to login if not authenticated
            navigateTo('login');
        } else {
            navigateTo('tasks');
        }
    };

    const handleHabitsClick = () => {
        if (!user) {
            // Redirect to login if not authenticated
            navigateTo('login');
        } else {
            navigateTo('habits');
        }
    };

    return (
        <div className="absolute bottom-0 left-0 right-0 w-full mx-auto h-20 bg-surface-light/80 dark:bg-surface-dark/80 backdrop-blur-lg border-t border-outline-light/20 dark:border-outline-dark/20 shadow-lg dark:shadow-black/20 z-40">
            <div className="relative w-full h-full flex justify-around items-center">
                 <NavItem
                    label={unified ? "today" : "tasks"}
                    isActive={activeView === 'tasks' || activeView === 'login' || (unified && activeView === 'habits')}
                    onClick={handleTasksClick}
                    activeIcon={
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor">
                           <path d="M222-200 80-342l56-56 85 85 170-170 56 57-225 226Zm0-320L80-662l56-56 85 85 170-170 56 57-225 226Zm298 240v-80h360v80H520Zm0-320v-80h360v80H520Z" />
                        </svg>
                    }
                    inactiveIcon={
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor">
                           <path d="M222-200 80-342l56-56 85 85 170-170 56 57-225 226Zm0-320L80-662l56-56 85 85 170-170 56 57-225 226Zm298 240v-80h360v80H520Zm0-320v-80h360v80H520Z" />
                        </svg>
                    }
                />

                 {unified ? <NavItem
                    label="lists"
                    isActive={activeView === 'lists'}
                    onClick={() => navigateTo(user ? 'lists' : 'login')}
                    activeIcon={<svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor"><path d="M280-600v-80h560v80H280Zm0 160v-80h560v80H280Zm0 160v-80h560v80H280ZM160-600q-17 0-28.5-11.5T120-640q0-17 11.5-28.5T160-680q17 0 28.5 11.5T200-640q0 17-11.5 28.5T160-600Zm0 160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520q17 0 28.5 11.5T200-480q0 17-11.5 28.5T160-440Zm0 160q-17 0-28.5-11.5T120-320q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320q0 17-11.5 28.5T160-280Z"/></svg>}
                    inactiveIcon={<svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor"><path d="M280-600v-80h560v80H280Zm0 160v-80h560v80H280Zm0 160v-80h560v80H280ZM160-600q-17 0-28.5-11.5T120-640q0-17 11.5-28.5T160-680q17 0 28.5 11.5T200-640q0 17-11.5 28.5T160-600Zm0 160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520q17 0 28.5 11.5T200-480q0 17-11.5 28.5T160-440Zm0 160q-17 0-28.5-11.5T120-320q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320q0 17-11.5 28.5T160-280Z"/></svg>}
                /> : <NavItem
                    label="habits"
                    isActive={activeView === 'habits'}
                    onClick={handleHabitsClick}
                    activeIcon={
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M480.16-373.33q44.51 0 75.51-31.16 31-31.16 31-75.67 0-44.51-31.16-75.51-31.16-31-75.67-31-44.51 0-75.51 31.16-31 31.16-31 75.67 0 44.51 31.16 75.51 31.16 31 75.67 31ZM480.18-80q-82.83 0-155.67-31.5-72.84-31.5-127.18-85.83Q143-251.67 111.5-324.56T80-480.33q0-82.88 31.5-155.78Q143-709 197.33-763q54.34-54 127.23-85.5T480.33-880q82.88 0 155.78 31.5Q709-817 763-763t85.5 127Q880-563 880-480.18q0 82.83-31.5 155.67Q817-251.67 763-197.46q-54 54.21-127 85.84Q563-80 480.18-80Zm.15-66.67q139 0 236-97.33t97-236.33q0-139-96.87-236-96.88-97-236.46-97-138.67 0-236 96.87-97.33 96.88-97.33 236.46 0 138.67 97.33 236 97.33 97.33 236.33 97.33ZM480-480Z"/>
                        </svg>
                    }
                    inactiveIcon={
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M480.16-373.33q44.51 0 75.51-31.16 31-31.16 31-75.67 0-44.51-31.16-75.51-31.16-31-75.67-31-44.51 0-75.51 31.16-31 31.16-31 75.67 0 44.51 31.16 75.51 31.16 31 75.67 31ZM480.18-80q-82.83 0-155.67-31.5-72.84-31.5-127.18-85.83Q143-251.67 111.5-324.56T80-480.33q0-82.88 31.5-155.78Q143-709 197.33-763q54.34-54 127.23-85.5T480.33-880q82.88 0 155.78 31.5Q709-817 763-763t85.5 127Q880-563 880-480.18q0 82.83-31.5 155.67Q817-251.67 763-197.46q-54 54.21-127 85.84Q563-80 480.18-80Zm.15-66.67q139 0 236-97.33t97-236.33q0-139-96.87-236-96.88-97-236.46-97-138.67 0-236 96.87-97.33 96.88-97.33 236.46 0 138.67 97.33 236 97.33 97.33 236.33 97.33ZM480-480Z"/>
                        </svg>
                    }
                />}
            </div>
        </div>
    );
};

export default BottomNav;