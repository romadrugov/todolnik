import React from 'react';
import { PRIVACY_URL, TERMS_URL } from '../utils/appInfo';

const link = 'underline underline-offset-2 hover:text-primary-light dark:hover:text-primary-dark';

/** Shown under the sign-in button. */
export default function LegalNote() {
    return <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark text-center pt-4">
        By signing in, you agree to our <a className={link} href={TERMS_URL} target="_blank" rel="noopener">Terms of Service</a> and <a className={link} href={PRIVACY_URL} target="_blank" rel="noopener">Privacy Policy</a>
    </p>;
}
