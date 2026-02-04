import React, { useEffect, useState, useRef } from 'react';
import { View } from '../types';
import LandingHeader from './components/LandingHeader';
import LandingHero from './components/LandingHero';
import LandingTasks from './components/LandingTasks';
import LandingHabitsDeepDive from './components/LandingHabitsDeepDive';
import LandingFeatures from './components/LandingFeatures';
import LandingPricing from './components/LandingPricing';
import LandingFooter from './components/LandingFooter';

interface LandingScreenProps {
    navigateTo: (view: View) => void;
}

const LandingScreen: React.FC<LandingScreenProps> = ({ navigateTo }) => {
    const [isScrolled, setIsScrolled] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleScroll = () => {
            if (scrollRef.current) {
                setIsScrolled(scrollRef.current.scrollTop > 20);
            }
        };

        const element = scrollRef.current;
        if (element) {
            element.addEventListener('scroll', handleScroll);
            // Initial check
            handleScroll();
        }

        return () => {
            if (element) {
                element.removeEventListener('scroll', handleScroll);
            }
        };
    }, []);

    const scrollToSection = (id: string) => {
        if (id === 'top') {
            scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        const element = document.getElementById(id);
        if (element && scrollRef.current) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    return (
        <div
            ref={scrollRef}
            className="h-full overflow-y-auto overflow-x-hidden bg-background-light dark:bg-background-dark font-sans text-on-surface-light dark:text-on-surface-dark selection:bg-primary-light/30 dark:selection:bg-primary-dark/30 scroll-smooth"
        >
            <LandingHeader navigateTo={navigateTo} isScrolled={isScrolled} scrollToSection={scrollToSection} />

            <main>
                <LandingHero navigateTo={navigateTo} />
                <LandingTasks />
                <LandingHabitsDeepDive />
                <LandingFeatures />
                <LandingPricing navigateTo={navigateTo} />
            </main>

            <LandingFooter />
        </div>
    );
};

export default LandingScreen;
