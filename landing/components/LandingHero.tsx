import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import HabitItem from '../../components/HabitItem';
import { Habit } from '../../types';
import { getToday, toLocalISOString } from '../../utils/dateUtils';
import Confetti from '../../components/Confetti';

const LandingHero = () => {
    const today = getToday();
    const [showConfetti, setShowConfetti] = useState(false);

    // Create mock history for 21 days streak
    // We need dates from today backwards
    const generateHistory = () => {
        const dates: string[] = [];
        // Start from yesterday to ensure 21 days streak (today is pending)
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 1);

        for (let i = 0; i < 21; i++) {
            const d = new Date(startDate);
            d.setDate(d.getDate() - i);
            // We need to add the date multiple times equal to dailyCount (3) to count as fully completed
            // Since the habit target is 3, we add it 3 times for each day
            const dateStr = toLocalISOString(d);
            dates.push(dateStr, dateStr, dateStr);
        }
        return dates;
    };

    const [habit, setHabit] = useState<Habit>({
        id: 'demo-water',
        title: 'Drink Water',
        userId: 'demo',
        subUserId: 'main',
        startDate: toLocalISOString(new Date(new Date().setDate(new Date().getDate() - 25))), // Started 25 days ago
        frequency: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        type: 'do',
        createdAt: new Date().toISOString(),
        completedOn: generateHistory(), // Pre-fill with 21 days of completion
        color: 'bg-indigo-100 dark:bg-indigo-900/30',
        textColor: 'text-indigo-900 dark:text-indigo-100', // Deep purple text
        category: 'Health',
        dailyCount: 3, // Requires 3 glasses per day
        approach: 'goal',
        goalType: 'quantity',
        goalTarget: 3,
        goalUnit: 'glasses',
        challengeMode: true,
        challengeDays: 30, // 30 day challenge
        currentProgress: {
            [today]: 1 // Start with 1 glass today (so button shows "2 glasses more")
        }
    });

    const handleUpdateGoalProgress = (_: string, date: string, progress: number) => {
        setHabit(prev => {
            const newProgress = { ...prev.currentProgress, [date]: progress };

            // Update completedOn based on progress
            // If progress >= target, we ensure date is in completedOn (enough times for dailyCount logic if used, 
            // though for 'goal' approach HabitItem uses currentProgress primary, completedOn is for stats/streak)
            // For 'goal' approach, HabitItem uses currentProgress to determine "Completed" state UI button,
            // but uses completedOn to calculate Streak. 
            // So we need to sync completedOn if goal is reached.

            let newCompletedOn = [...prev.completedOn];
            const isGoalReached = progress >= (prev.goalTarget || 1);

            // Remove all instances of today just to be clean, then add back if reached
            newCompletedOn = newCompletedOn.filter(d => d !== date);

            if (isGoalReached) {
                // Add date n times where n is dailyCount (3) to satisfy "fully completed" logic for streak
                for (let i = 0; i < (prev.dailyCount || 1); i++) {
                    newCompletedOn.push(date);
                }
                setShowConfetti(true);
                setTimeout(() => setShowConfetti(false), 2000);
            }

            return {
                ...prev,
                currentProgress: newProgress,
                completedOn: newCompletedOn
            };
        });
    };

    return (
        <section className="pt-32 pb-16 md:pt-48 md:pb-32 bg-surface-light dark:bg-surface-dark relative overflow-hidden">
            {/* Background Gradients */}
            <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
                <div className="absolute -top-1/2 -left-1/4 w-[1000px] h-[1000px] bg-primary-light/10 dark:bg-primary-dark/20 rounded-full blur-3xl opacity-60" />
                <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-tertiary-light/10 dark:bg-tertiary-dark/20 rounded-full blur-3xl opacity-50" />
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="grid lg:grid-cols-2 gap-12 lg:gap-8 items-center">
                    <div className="max-w-2xl mx-auto lg:mx-0 text-center lg:text-left">
                        <motion.h1
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5 }}
                            className="text-5xl md:text-7xl font-bold tracking-tight text-on-surface-light dark:text-on-surface-dark mb-6"
                        >
                            Build habits.<br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-light to-tertiary-light dark:from-primary-dark dark:to-tertiary-dark">
                                Master your life.
                            </span>
                        </motion.h1>
                        <motion.p
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.1 }}
                            className="text-xl text-on-surface-light/70 dark:text-on-surface-dark/70 mb-8 leading-relaxed max-w-lg mx-auto lg:mx-0"
                        >
                            The all-in-one organizer for your tasks, habits, and goals.
                            Simple enough for daily to-dos, powerful enough for life ambitions.
                        </motion.p>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.2 }}
                            className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start"
                        >
                            <button className="px-8 py-4 rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-bold text-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 shadow-lg hover:shadow-xl active:scale-95 transform duration-200">
                                Get Started Free
                                <ArrowRight className="w-5 h-5" />
                            </button>
                            <button className="px-8 py-4 rounded-full bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-variant-light dark:text-on-surface-variant-dark font-medium text-lg hover:bg-opacity-80 transition-all flex items-center justify-center">
                                View Demo
                            </button>
                        </motion.div>
                    </div>

                    {/* Interactive Habit Card Demo */}
                    <motion.div
                        initial={{ opacity: 0, x: 40 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.7, delay: 0.3 }}
                        className="max-w-md mx-auto w-full relative lg:ml-auto"
                    >
                        <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/20 to-purple-500/20 dark:from-indigo-400/10 dark:to-purple-400/10 rounded-3xl blur-xl transform scale-110" />
                        <div className="relative shadow-2xl rounded-2xl overflow-hidden bg-surface-light dark:bg-surface-dark ring-1 ring-black/5 dark:ring-white/10">
                            <div className="p-1">
                                <HabitItem
                                    habit={habit}
                                    onUpdateGoalProgress={handleUpdateGoalProgress}
                                    currentDate={today}
                                    isExpanded={true}
                                // No onToggleExpanded -> hides collapse button
                                // No onEdit/onDelete -> hides menu button (after our previous refactor)
                                />
                            </div>
                            {/* Pass-through Confetti Container */}
                            <div className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden z-20">
                                {showConfetti && <Confetti />}
                            </div>
                        </div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default LandingHero;
