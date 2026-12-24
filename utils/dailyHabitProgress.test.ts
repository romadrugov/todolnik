import { describe, expect, it } from 'vitest';
import type { Habit } from '../types';
import { getDailyHabitProgress, getHabitDailyFraction, isHabitCompletedForDate } from './dailyHabitProgress';
const today = '2026-12-22', yesterday = '2026-12-21', tomorrow = '2026-12-23';
const habit: Habit = { id:'h', title:'habit', type:'do', startDate:'2026-12-20', completedOn:[], color:'bg-purple-100',textColor:'text-purple-800',challengeMode:false,position:0 };
describe('daily habit completion',()=>{
    it('only collapses a habit when all repetitions are complete, but includes fractional progress',()=>{
        expect(isHabitCompletedForDate({...habit,completedOn:[today]},today,today)).toBe(true);
        expect(isHabitCompletedForDate({...habit,dailyCount:3,completedOn:[today,today]},today,today)).toBe(false);
        expect(getHabitDailyFraction({...habit,dailyCount:5,completedOn:Array(4).fill(today)},today,today)).toBe(0.8);
        expect(isHabitCompletedForDate({...habit,dailyCount:3,completedOn:[today,today,today]},today,today)).toBe(true);
    });
    it('checks quantity, time, and health goals by actual progress',()=>{
        for(const goalType of ['quantity','time'] as const){
            const goal = {...habit, approach:'goal' as const, goalType, goalTarget:30, completedOn:[today]};
            expect(isHabitCompletedForDate({...goal,currentProgress:{[today]:29}},today,today)).toBe(false);
            expect(getHabitDailyFraction({...goal,currentProgress:{[today]:15}},today,today)).toBe(0.5);
            expect(getHabitDailyFraction({...goal,currentProgress:{[today]:60}},today,today)).toBe(1);
            expect(isHabitCompletedForDate({...goal,currentProgress:{[today]:30}},today,today)).toBe(true);
        }
    });
    it('counts avoid as successful so far today, with no auto-collapse, and removes progress on a slip',()=>{
        const avoid = {...habit,type:'avoid' as const};
        expect(isHabitCompletedForDate(avoid,today,today)).toBe(false);
        expect(getHabitDailyFraction(avoid,today,today)).toBe(1);
        expect(getHabitDailyFraction({...avoid,completedOn:[today]},today,today)).toBe(0);
        expect(getHabitDailyFraction(avoid,tomorrow,today)).toBe(0);
        expect(isHabitCompletedForDate(avoid,yesterday,today)).toBe(true);
        expect(isHabitCompletedForDate({...avoid,completedOn:[yesterday]},yesterday,today)).toBe(false);
        const limit = {...avoid,approach:'goal' as const,goalTarget:3, currentProgress:{[yesterday]:4}};
        expect(isHabitCompletedForDate(limit,yesterday,today)).toBe(false);
        expect(getHabitDailyFraction({...limit,currentProgress:{[today]:3}},today,today)).toBe(1);
        expect(getHabitDailyFraction({...limit,currentProgress:{[today]:4}},today,today)).toBe(0);
    });
    it('leaves avoid habits out of the day, with or without a slip',()=>{
        const done = {...habit,completedOn:[today]}, avoid = {...habit,id:'a',type:'avoid' as const};
        const limit = {...avoid,id:'l',approach:'goal' as const,goalTarget:3,currentProgress:{[today]:4}};
        expect(getDailyHabitProgress([done,avoid,{...avoid,id:'s',completedOn:[today]},limit],today,today)).toEqual({completed:1,total:1,progress:1});
        expect(getDailyHabitProgress([avoid],today,today)).toEqual({completed:0,total:0,progress:0});
    });
    it('excludes not-started habits and does not complete future days',()=>{
        expect(isHabitCompletedForDate({...habit,startDate:tomorrow,completedOn:[today]},today,today)).toBe(false);
        expect(isHabitCompletedForDate({...habit,completedOn:[tomorrow]},tomorrow,today)).toBe(false);
        expect(getDailyHabitProgress([{...habit,completedOn:[today]}, {...habit,id:'b',dailyCount:5,completedOn:[today]}, {...habit,id:'c',startDate:tomorrow}],today,today)).toEqual({completed:1,total:2,progress:1.2});
    });
});
