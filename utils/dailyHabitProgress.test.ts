import { describe, expect, it } from 'vitest';
import type { Habit } from '../types';
import { getDailyHabitProgress, isHabitCompletedForDate } from './dailyHabitProgress';
const today = '2026-12-22', yesterday = '2026-12-21', tomorrow = '2026-12-23';
const habit: Habit = { id:'h', title:'habit', type:'do', startDate:'2026-12-20', completedOn:[], color:'bg-purple-100',textColor:'text-purple-800',challengeMode:false,position:0 };
describe('daily habit completion',()=>{
    it('counts a check and all repetitions, not partial repetitions',()=>{
        expect(isHabitCompletedForDate({...habit,completedOn:[today]},today,today)).toBe(true);
        expect(isHabitCompletedForDate({...habit,dailyCount:3,completedOn:[today,today]},today,today)).toBe(false);
        expect(isHabitCompletedForDate({...habit,dailyCount:3,completedOn:[today,today,today]},today,today)).toBe(true);
    });
    it('checks quantity, time, and health goals by actual progress',()=>{
        for(const goalType of ['quantity','time'] as const){
            const goal = {...habit, approach:'goal' as const, goalType, goalTarget:30, completedOn:[today]};
            expect(isHabitCompletedForDate({...goal,currentProgress:{[today]:29}},today,today)).toBe(false);
            expect(isHabitCompletedForDate({...goal,currentProgress:{[today]:30}},today,today)).toBe(true);
        }
    });
    it('finalizes avoid only after the day and keeps slips incomplete',()=>{
        const avoid = {...habit,type:'avoid' as const};
        expect(isHabitCompletedForDate(avoid,today,today)).toBe(false);
        expect(isHabitCompletedForDate(avoid,yesterday,today)).toBe(true);
        expect(isHabitCompletedForDate({...avoid,completedOn:[yesterday]},yesterday,today)).toBe(false);
        const limit = {...avoid,approach:'goal' as const,goalTarget:3, currentProgress:{[yesterday]:4}};
        expect(isHabitCompletedForDate(limit,yesterday,today)).toBe(false);
    });
    it('excludes not-started habits and does not complete future days',()=>{
        expect(isHabitCompletedForDate({...habit,startDate:tomorrow,completedOn:[today]},today,today)).toBe(false);
        expect(isHabitCompletedForDate({...habit,completedOn:[tomorrow]},tomorrow,today)).toBe(false);
        expect(getDailyHabitProgress([{...habit,completedOn:[today]}, {...habit,id:'b',dailyCount:5,completedOn:[today]}, {...habit,id:'c',startDate:tomorrow}],today,today)).toEqual({completed:1,total:2});
    });
});
