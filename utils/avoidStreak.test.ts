import { describe, expect, it } from 'vitest';
import type { Habit } from '../types';
import { getAvoidStreak } from './avoidStreak';
const habit = {id:'avoid',title:'avoid',type:'avoid',startDate:'2026-12-01',completedOn:[],color:'',textColor:'',position:0,challengeMode:false} as Habit;
const today='2026-12-22';
describe('avoid streak',()=>{
    it('counts the day of the run and keeps it on the day of a slip',()=>{
        expect(getAvoidStreak(habit,today,today).count).toBe(22);
        expect(getAvoidStreak({...habit,startDate:today},today,today).count).toBe(1);
        expect(getAvoidStreak({...habit,completedOn:[today]},today,today)).toMatchObject({count:22,slipped:true});
        expect(getAvoidStreak({...habit,completedOn:[today]},'2026-12-23','2026-12-23').count).toBe(1);
        expect(getAvoidStreak({...habit,completedOn:['2026-12-21',today]},today,today)).toMatchObject({count:1,slipped:true});
        expect(getAvoidStreak({...habit,completedOn:['2026-12-18']},today,today).count).toBe(4);
    });
    it('supports previous dates, ignores future slips and never counts future days',()=>{
        const h={...habit,completedOn:['2026-12-05','2026-12-20','2027-01-01']};
        expect(getAvoidStreak(h,'2026-12-10',today).count).toBe(5);
        expect(getAvoidStreak(h,'2027-01-01',today)).toMatchObject({count:2,asOf:today,editable:false});
    });
    it('uses actual excess for avoid goals, even if the completion marker is stale',()=>{
        const h={...habit,approach:'goal' as const,goalTarget:3,currentProgress:{'2026-12-20':4,'2026-12-21':3}};
        expect(getAvoidStreak(h,today,today).count).toBe(2);
        expect(getAvoidStreak(h,today,today).recent.map(d=>d.status).slice(-3)).toEqual(['slip','clean','today']);
    });
    it('ignores history from before a challenge restart and handles month boundaries',()=>{
        const h={...habit,startDate:'2026-11-30',completedOn:['2026-11-29']};
        expect(getAvoidStreak(h,'2026-12-01',today).count).toBe(2);
        expect(getAvoidStreak(h,'2026-11-29',today)).toMatchObject({count:0,editable:false});
    });
});
