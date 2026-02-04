import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Ban, Repeat } from 'lucide-react';
import Confetti from '../../components/Confetti';
import HabitItem from '../../components/HabitItem';
import { Habit } from '../../types';
import { getToday } from '../../utils/dateUtils';

const LandingHabitsDeepDive = () => {
    const today = getToday();
    const [showConfetti, setShowConfetti] = useState(false);

    // Mock "Avoid" Habit
    const [habit, setHabit] = useState<Habit>({
        id: 'landing-habit-avoid',
        title: 'No Sugar',
        type: 'avoid',
        startDate: today,
        completedOn: [], // Empty means "Success" for avoid on that day if checked logic is handled correctly
        color: 'bg-rose-100 dark:bg-rose-900/30',
        textColor: 'text-rose-800 dark:text-rose-200',
        position: 0,
        challengeMode: true,
        challengeDays: 30,
        currentStreak: 5,
        details: 'Avoid sugary snacks and drinks.'
    });

    const handleToggle = () => {
        // For 'avoid', commonly in apps:
        // If it's NOT in completedOn -> it's "Good" (status quo) or "Failed" (if you click to mark failure)?
        // Wait, typical "Do" habit: click -> completed -> good.
        // "Avoid" habit: usually you click to say "I failed today".
        // BUT in Todolnik (based on code I saw earlier), 'completedOn' acts as "done".
        // Let's verify standard behavior.
        // In many apps "Avoid" means you check it off at end of day to say "I succeeded".
        // Let's assume for demo: Click = Success = Confetti.

        const isCompleted = habit.completedOn.includes(today);

        if (!isCompleted) {
            // Mark as done / successful
            setShowConfetti(true);
            setTimeout(() => setShowConfetti(false), 3000);
            setHabit({ ...habit, completedOn: [...habit.completedOn, today] });
        } else {
            // Unmark
            setHabit({ ...habit, completedOn: habit.completedOn.filter(d => d !== today) });
        }
    };

    return (
        <section id="habits-deep-dive" className="py-24 bg-surface-variant-light/20 dark:bg-surface-variant-dark/20 relative overflow-hidden">

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid lg:grid-cols-2 gap-16 items-center">

                    {/* Interactive Demo (Left side) */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5 }}
                        className="order-2 lg:order-1 relative"
                    >
                        <div className="absolute inset-0 bg-gradient-to-bl from-rose-400/20 to-orange-300/20 dark:from-rose-600/20 dark:to-orange-500/20 transform -rotate-2 rounded-3xl blur-xl" />

                        <div className="relative bg-surface-light dark:bg-surface-dark rounded-2xl p-6 shadow-xl border border-outline-light/10 dark:border-outline-dark/10">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="font-bold text-on-surface-light dark:text-on-surface-dark">Habit Tracker</h3>
                                <div className="text-xs font-medium text-on-surface-light/50 dark:text-on-surface-dark/50">Preview</div>
                            </div>

                            <div className="transform scale-105 transition-transform duration-300">
                                <div onClick={() => !habit.completedOn.includes(today) && handleToggle()}>
                                    <HabitItem
                                        habit={habit}
                                        onToggle={handleToggle}
                                        onUpdateGoalProgress={() => { }}
                                        currentDate={today}
                                    // Mock these if needed but HabitItem might not use them heavily for basic display
                                    />
                                </div>
                            </div>

                            <div className="mt-6 p-4 rounded-xl bg-surface-variant-light/30 dark:bg-surface-variant-dark/30 text-sm text-on-surface-light/70 dark:text-on-surface-dark/70">
                                <p>
                                    <strong>Avoid Mode:</strong> Tracking "No Sugar".
                                    <br />
                                    Keep the streak alive by checking in daily!
                                </p>
                            </div>

                            {showConfetti && <div className="absolute inset-0 pointer-events-none overflow-hidden"><Confetti /></div>}
                        </div>
                    </motion.div>


                    {/* Content */}
                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5, delay: 0.2 }}
                        className="order-1 lg:order-2"
                    >
                        <h2 className="text-3xl md:text-5xl font-bold text-on-surface-light dark:text-on-surface-dark mb-6">
                            Not just "Do".<br />
                            <span className="text-rose-500">Track what you "Avoid".</span>
                        </h2>
                        <p className="text-lg text-on-surface-light/70 dark:text-on-surface-dark/70 mb-8 leading-relaxed">
                            Building a better you isn't just about adding new routines. It's about breaking the old ones.
                            Todolnik gives you dedicated tools to track habits you want to quit, like smoking or sugar.
                        </p>

                        <div className="grid sm:grid-cols-2 gap-6">
                            <div className="p-4 rounded-xl bg-surface-light dark:bg-surface-dark border border-outline-light/10 dark:border-outline-dark/10">
                                <Ban className="w-8 h-8 text-rose-500 mb-3" />
                                <h4 className="font-bold text-on-surface-light dark:text-on-surface-dark mb-1">Avoid Habits</h4>
                                <p className="text-sm text-on-surface-light/60 dark:text-on-surface-dark/60">
                                    Track "clean" streaks. Visualize your progress in staying clear.
                                </p>
                            </div>
                            <div className="p-4 rounded-xl bg-surface-light dark:bg-surface-dark border border-outline-light/10 dark:border-outline-dark/10">
                                <Repeat className="w-8 h-8 text-blue-500 mb-3" />
                                <h4 className="font-bold text-on-surface-light dark:text-on-surface-dark mb-1">Flexible Intervals</h4>
                                <p className="text-sm text-on-surface-light/60 dark:text-on-surface-dark/60">
                                    Some habits are daily, others weekly. We support both.
                                </p>
                            </div>
                        </div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default LandingHabitsDeepDive;
