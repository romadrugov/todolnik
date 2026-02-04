import React from 'react';
import { Check, Star } from 'lucide-react';
import { motion } from 'framer-motion';

const PricingCard = ({ tier, price, features, recommended = false, buttonText, onButtonClick }: any) => (
    <div className={`relative p-8 rounded-3xl border ${recommended ? 'border-primary-light/50 dark:border-primary-dark/50 bg-gradient-to-b from-primary-light/5 to-surface-light dark:from-primary-dark/5 dark:to-surface-dark' : 'border-outline-light/10 dark:border-outline-dark/10 bg-surface-light dark:bg-surface-dark'} flex flex-col h-full hover:shadow-2xl transition-all duration-300`}>

        {recommended && (
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-primary-light to-secondary-light dark:from-primary-dark dark:to-secondary-dark text-white text-xs font-bold uppercase tracking-wider rounded-full shadow-lg flex items-center gap-1">
                <Star className="w-3 h-3 fill-current" /> Most Popular
            </div>
        )}

        <div className="mb-6">
            <h3 className="text-xl font-bold text-on-surface-light dark:text-on-surface-dark mb-2">{tier}</h3>
            <div className="flex items-baseline gap-1">
                <span className="text-4xl font-extrabold text-on-surface-light dark:text-on-surface-dark">{price}</span>
                {price !== 'Free' && <span className="text-on-surface-light/60 dark:text-on-surface-dark/60">/month</span>}
            </div>
        </div>

        <ul className="space-y-4 mb-8 flex-1">
            {features.map((feature: string, idx: number) => (
                <li key={idx} className="flex items-start gap-3">
                    <div className={`mt-0.5 min-w-[20px] h-5 rounded-full flex items-center justify-center ${recommended ? 'bg-primary-light dark:bg-primary-dark text-white' : 'bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>
                        <Check className="w-3 h-3" />
                    </div>
                    <span className="text-on-surface-light/80 dark:text-on-surface-dark/80 text-sm leading-relaxed">{feature}</span>
                </li>
            ))}
        </ul>

        <button
            onClick={onButtonClick}
            className={`w-full py-4 rounded-xl font-bold transition-all ${recommended
                    ? 'bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark shadow-xl shadow-primary-light/20 hover:shadow-primary-light/40 hover:scale-[1.02]'
                    : 'bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-opacity-80'
                }`}
        >
            {buttonText}
        </button>
    </div>
);

const LandingPricing = ({ navigateTo }: { navigateTo: (v: any) => void }) => {
    return (
        <section id="pricing" className="py-24 relative overflow-hidden">
            {/* Background blobs */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary-light/5 dark:bg-primary-dark/5 rounded-full blur-[100px] pointer-events-none" />

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-16">
                    <h2 className="text-3xl md:text-5xl font-bold text-on-surface-light dark:text-on-surface-dark mb-6">
                        Simple, transparent pricing.
                    </h2>
                    <p className="text-lg text-on-surface-light/70 dark:text-on-surface-dark/70">
                        Start for free. Upgrade to unlock powerful customizations and insights.
                    </p>
                </div>

                <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5 }}
                    >
                        <PricingCard
                            tier="Starter"
                            price="Free"
                            features={[
                                "Unlimited Tasks & Subtasks",
                                "3 Active Habits",
                                "Basic Stats & History",
                                "Local-First Sync (1 Device)",
                                "Image Attachments (up to 50MB)"
                            ]}
                            buttonText="Get Started Now"
                            onButtonClick={() => navigateTo('login')}
                        />
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5, delay: 0.1 }}
                    >
                        <PricingCard
                            tier="Pro"
                            price="$4.99"
                            recommended={true}
                            features={[
                                "Everything in Starter",
                                "Unlimited Habits",
                                "Advanced 'Avoid' & 'Quit' Habits",
                                "Multi-Device Cloud Sync",
                                "Advanced Analytics & Heatmaps",
                                "Custom App Icons & Themes",
                                "Data Export (CSV/JSON)",
                                "AI Habit Insights (Coming Soon)"
                            ]}
                            buttonText="Join Waitlist"
                            onButtonClick={() => navigateTo('login')}
                        />
                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default LandingPricing;
