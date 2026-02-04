import React from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Image, Award, WifiOff, Lock, Moon, RefreshCw, BarChart3 } from 'lucide-react';

const features = [
    {
        icon: <ShieldAlert className="w-8 h-8 text-rose-500" />,
        title: "Break Bad Habits",
        description: "Most apps only track what you do. Todolnik tracks what you avoid. Set 'Avoid' habits like smoking or sugar.",
        color: "bg-rose-50 dark:bg-rose-900/10",
    },
    {
        icon: <Image className="w-8 h-8 text-blue-500" />,
        title: "Rich Tasks",
        description: "Tasks speak louder with pictures. Attach images to your todos—perfect for shopping lists or inspiration.",
        color: "bg-blue-50 dark:bg-blue-900/10",
    },
    {
        icon: <Award className="w-8 h-8 text-amber-500" />,
        title: "Gamified Challenges",
        description: "Turn discipline into a game. Set 30-day challenges, track progress bars, and earn confetti for every win.",
        color: "bg-amber-50 dark:bg-amber-900/10",
    },
    {
        icon: <WifiOff className="w-8 h-8 text-green-500" />,
        title: "Offline Intelligence",
        description: "No signal? No problem. Todolnik is Local-First. Your data lives on your device and syncs silently later.",
        color: "bg-green-50 dark:bg-green-900/10",
    },
    {
        icon: <Lock className="w-8 h-8 text-purple-500" />,
        title: "Privacy First",
        description: "Your habits are personal. We prioritize local storage and end-to-end encryption principles for your peace of mind.",
        color: "bg-purple-50 dark:bg-purple-900/10",
    },
    {
        icon: <Moon className="w-8 h-8 text-slate-500" />,
        title: "Dark Mode",
        description: "Beautifully designed for any lighting. Our theme automatically adapts to your system preferences.",
        color: "bg-slate-50 dark:bg-slate-900/10",
    },
    {
        icon: <RefreshCw className="w-8 h-8 text-cyan-500" />,
        title: "Seamless Sync",
        description: "Start on your phone, finish on your laptop. Your data stays consistent across all your devices.",
        color: "bg-cyan-50 dark:bg-cyan-900/10",
    },
    {
        icon: <BarChart3 className="w-8 h-8 text-indigo-500" />,
        title: "Insightful Analytics",
        description: "Understand your patterns with detailed charts and heatmaps. See your growth over time.",
        color: "bg-indigo-50 dark:bg-indigo-900/10",
    },
];

const LandingFeatures = () => {
    return (
        <section id="features" className="py-24 bg-surface-variant-light/30 dark:bg-surface-variant-dark/30 backdrop-blur-3xl relative">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="text-center max-w-3xl mx-auto mb-16">
                    <h2 className="text-3xl md:text-5xl font-bold text-on-surface-light dark:text-on-surface-dark mb-6">
                        More than just a checklist.
                    </h2>
                    <p className="text-lg text-on-surface-light/70 dark:text-on-surface-dark/70">
                        We redesigned the productivity stack to help you focus on what really matters: consistency.
                    </p>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {features.map((feature, index) => (
                        <motion.div
                            key={index}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.4, delay: index * 0.05 }}
                            whileHover={{ y: -5 }}
                            className="bg-surface-light dark:bg-surface-dark p-6 rounded-3xl border border-outline-light/5 dark:border-outline-dark/5 shadow-lg hover:shadow-xl transition-all"
                        >
                            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-5 text-3xl ${feature.color}`}>
                                {feature.icon}
                            </div>
                            <h3 className="text-lg font-bold text-on-surface-light dark:text-on-surface-dark mb-2">
                                {feature.title}
                            </h3>
                            <p className="text-sm text-on-surface-light/60 dark:text-on-surface-dark/60 leading-relaxed">
                                {feature.description}
                            </p>
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    );
};

export default LandingFeatures;
