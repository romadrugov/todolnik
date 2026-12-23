import React from 'react';
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from '../../utils/appInfo';

const LandingFooter = () => {
    return (
        <footer className="bg-surface-variant-light/20 dark:bg-surface-variant-dark/20 border-t border-outline-light/10 dark:border-outline-dark/10 py-12">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-8">

                <div className="flex items-center gap-2 opacity-50 hover:opacity-100 transition-opacity">
                    <div className="w-8 h-8 rounded-lg bg-on-surface-light dark:bg-on-surface-dark text-surface-light dark:text-surface-dark flex items-center justify-center font-bold">
                        t
                    </div>
                    <span className="font-medium text-on-surface-light dark:text-on-surface-dark">todolnik</span>
                </div>

                <div className="flex items-center gap-8 text-sm text-on-surface-light/60 dark:text-on-surface-dark/60">
                    <a href="#" className="hover:text-primary-light dark:hover:text-primary-dark transition-colors">Twitter</a>
                    <a href={PRIVACY_URL} className="hover:text-primary-light dark:hover:text-primary-dark transition-colors">Privacy</a>
                    <a href={TERMS_URL} className="hover:text-primary-light dark:hover:text-primary-dark transition-colors">Terms</a>
                    <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-primary-light dark:hover:text-primary-dark transition-colors">Contact</a>
                </div>

                <div className="text-sm text-on-surface-light/40 dark:text-on-surface-dark/40">
                    © {new Date().getFullYear()} Todolnik App.
                </div>
            </div>
        </footer>
    );
};

export default LandingFooter;
