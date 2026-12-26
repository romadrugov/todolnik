import { getToday } from './dateUtils';

/** Pages that remember their day over a reload. */
type DayPage = 'tasksCurrentDate' | 'habitsCurrentDate';
const SAVED_ON = 'currentDateSavedOn';

/** Remembers the day on the screen until the end of the current day. */
export const saveOpenDay = (page: DayPage, date: string) => {
    // What the other page kept from an earlier day must not become fresh together with this one.
    if (localStorage.getItem(SAVED_ON) !== getToday()) forgetOpenDays();
    localStorage.setItem(page, date);
    localStorage.setItem(SAVED_ON, getToday());
};

/** The day to start with: a reload keeps the open one, a start on another day begins with today. */
export const readOpenDay = (page: DayPage): string =>
    (localStorage.getItem(SAVED_ON) === getToday() && localStorage.getItem(page)) || getToday();

const forgetOpenDays = () => {
    for (const key of ['tasksCurrentDate', 'habitsCurrentDate', SAVED_ON]) localStorage.removeItem(key);
};

/** Midnight passed in front of the user, who may be planning some other day, and not while the app was in the background. */
export const isSeenMidnight = (now = new Date()) =>
    document.visibilityState === 'visible' && now.getHours() === 0 && now.getMinutes() === 0;
