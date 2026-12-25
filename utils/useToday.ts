import { useEffect, useState } from 'react';
import { getToday } from './dateUtils';

/** The current day. It changes at midnight, and when the app is opened again after a sleep that passed over it. */
export function useToday(): string {
    const [today, setToday] = useState(getToday);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const update = () => {
            setToday(getToday());
            clearTimeout(timer);
            const midnight = new Date();
            midnight.setHours(24, 0, 1, 0);
            timer = setTimeout(update, midnight.getTime() - Date.now());
        };
        update();
        document.addEventListener('visibilitychange', update);
        window.addEventListener('focus', update);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', update);
            window.removeEventListener('focus', update);
        };
    }, []);
    return today;
}
