import { describe, expect, it } from 'vitest';
import { DayOfWeek, type Habit } from '../types';
import { getBestStreak, getChallenge, getChallengeOn } from './habitChallenge';

const today = '2026-12-24', yesterday = '2026-12-23', tomorrow = '2026-12-25';
const avoid: Habit = { id: 'h', title: 'avoid', type: 'avoid', startDate: '2026-12-20', completedOn: [], color: '', textColor: '', position: 0,
    challengeMode: true, challengeDays: 30, resetChallengeOnFailure: true };

describe('today in a challenge', () => {
    it('keeps the way after a slip of today and starts over tomorrow', () => {
        expect(getChallenge(avoid, today)).toMatchObject({ completed: 5, today: { number: 5, state: 'counted' }, restartsTomorrow: false });
        const slipped = { ...avoid, completedOn: [today] };
        expect(getChallenge(slipped, today)).toMatchObject({ completed: 4, today: { number: 5, state: 'slip' }, restartsTomorrow: true });
        expect(getChallenge(slipped, tomorrow)).toMatchObject({ completed: 1, today: { number: 1, state: 'counted' }, restartsTomorrow: false });
    });
    it('shows on another day how it stood then or what comes next', () => {
        const slipped = { ...avoid, completedOn: [today] };
        expect(getChallengeOn(slipped, today, today)).toMatchObject({ day: 5, isAhead: false });
        expect(getChallengeOn(slipped, tomorrow, today)).toMatchObject({ completed: 0, day: 1, today: { number: 1 }, isAhead: true });
        expect(getChallengeOn({ ...slipped, resetChallengeOnFailure: false }, tomorrow, today)).toMatchObject({ completed: 4, day: 5 });
        expect(getChallengeOn(avoid, tomorrow, today)).toMatchObject({ completed: 5, day: 6, today: { number: 6 }, isAhead: true });
        expect(getChallengeOn(slipped, yesterday, today)).toMatchObject({ completed: 4, day: 4, today: { number: 4, state: 'counted' }, isAhead: false });
        expect(getChallengeOn({ ...avoid, challengeDays: 3 }, tomorrow, today)).toMatchObject({ isCompleted: true });
    });
    it('marks a slip on the first and on the last day', () => {
        expect(getChallenge({ ...avoid, completedOn: [yesterday, today] }, today)).toMatchObject({ completed: 0, day: 1, today: { number: 1, state: 'slip' } });
        expect(getChallenge({ ...avoid, challengeDays: 5, completedOn: [today] }, today)).toMatchObject({ completed: 4, isCompleted: false, today: { number: 5, state: 'slip' } });
    });
    it('shows the day of the slip and never a longer run than the best one', () => {
        const slipped = { ...avoid, completedOn: [today] };
        expect(getChallenge(slipped, today)).toMatchObject({ completed: 4, day: 5 });
        expect(getChallenge(slipped, tomorrow)).toMatchObject({ day: 1 });
        expect([avoid, slipped, { ...avoid, completedOn: ['2026-12-21'] }].map(habit => getBestStreak(habit, today))).toEqual([5, 5, 3]);
    });
    it('goes on after a slip when the challenge does not start over', () => {
        const slipped = { ...avoid, resetChallengeOnFailure: false, completedOn: [today] };
        expect(getChallenge(slipped, today)).toMatchObject({ completed: 4, today: { number: 5, state: 'slip' }, restartsTomorrow: false });
        expect(getChallenge(slipped, tomorrow)).toMatchObject({ completed: 5, today: { number: 5, state: 'counted' } });
    });
    it('takes going over the limit for a slip', () => {
        const over: Habit = { ...avoid, approach: 'goal', goalTarget: 3, currentProgress: { [today]: 4 } };
        expect(getChallenge(over, today)).toMatchObject({ completed: 4, today: { number: 5, state: 'slip' }, restartsTomorrow: true });
    });
    it('leaves today open in a habit to do until it is done', () => {
        const run: Habit = { ...avoid, type: 'do', startDate: yesterday, completedOn: [yesterday] };
        expect(getChallenge(run, today)).toMatchObject({ completed: 1, day: 2, today: { number: 2, state: 'open' }, restartsTomorrow: false });
        expect(getChallenge({ ...run, completedOn: [yesterday, today] }, today)).toMatchObject({ completed: 2, today: { number: 2, state: 'counted' } });
    });
    it('has no today on a rest day or after the end', () => {
        // 2026-12-24 is a Thursday.
        const mondays: Habit = { ...avoid, schedule: [{ from: '2026-12-01', repeat: { type: 'weekly', days: [DayOfWeek.M] } }] };
        expect(getChallenge(mondays, today)).toMatchObject({ completed: 1, day: 1, today: null });
        expect(getChallenge({ ...avoid, challengeDays: 3 }, today)).toMatchObject({ isCompleted: true, today: null });
    });
});
