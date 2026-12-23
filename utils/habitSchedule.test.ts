import {describe,it,expect} from 'vitest';
import {DayOfWeek, type Habit} from '../types';
import {dailyRepeat,isHabitScheduled,repeatForDate,scheduledDates,updateHabitSchedule} from './habitSchedule';
import {getDailyHabitProgress,getHabitStreak} from './dailyHabitProgress';
import {getAvoidStreak} from './avoidStreak';
import {getBestStreak} from './habitChallenge';
const base:Habit={id:'h',title:'sport',type:'do',startDate:'2026-12-21',completedOn:[],color:'',textColor:'',challengeMode:false,position:0};
const repeat={type:'weekly' as const,days:[DayOfWeek.M,DayOfWeek.W,DayOfWeek.F]};
const habit={...base,schedule:updateHabitSchedule(undefined,repeat,base.startDate)};
describe('habit schedules',()=>{
 it('legacy habits are daily; what was done stays when the schedule changes',()=>{
   expect(isHabitScheduled(base,'2026-12-22')).toBe(true);
   const schedule=updateHabitSchedule(undefined,repeat,'2026-12-23');
   expect(isHabitScheduled({...base,schedule,completedOn:['2026-12-22']},'2026-12-22')).toBe(true);
   expect(isHabitScheduled({...base,schedule},'2026-12-22')).toBe(false);
   expect(isHabitScheduled({...base,schedule,type:'avoid'},'2026-12-22')).toBe(true);
   expect(isHabitScheduled({...base,schedule},'2026-12-24')).toBe(false);
   expect(updateHabitSchedule(schedule,repeat,'2026-12-23')).toBe(schedule);
   expect(repeatForDate({...base,schedule:updateHabitSchedule(schedule,dailyRepeat(),'2026-12-25')},'2026-12-26')).toEqual(dailyRepeat());
 });
 it('counts only scheduled occurrences in progress and streaks',()=>{
   expect(scheduledDates(habit,'2026-12-27')).toEqual(['2026-12-21','2026-12-23','2026-12-25']);
   expect(getDailyHabitProgress([habit],'2026-12-22','2026-12-22').total).toBe(0);
   expect(getDailyHabitProgress([habit],'2026-12-23','2026-12-23').total).toBe(1);
   expect(getHabitStreak({...habit,completedOn:['2026-12-21','2026-12-23']},'2026-12-24')).toBe(2);
   expect(getHabitStreak({...habit,completedOn:['2026-12-21']},'2026-12-24')).toBe(0);
   expect(getAvoidStreak({...habit,type:'avoid'},'2026-12-24','2026-12-24')).toMatchObject({count:2,editable:false});
 });
 it('does not count days that a new schedule leaves out as misses',()=>{
   // Daily at first, then Mon, Wed, Fri from Wednesday 23
   const sport:Habit={...base,startDate:'2026-12-14',completedOn:['2026-12-14','2026-12-16','2026-12-18','2026-12-21'],
     schedule:updateHabitSchedule(undefined,repeat,'2026-12-23')};
   expect(getHabitStreak(sport,'2026-12-23')).toBe(4);
   expect(getBestStreak(sport,'2026-12-23')).toBe(4);
   expect(getHabitStreak({...sport,completedOn:[...sport.completedOn,'2026-12-15']},'2026-12-23')).toBe(5);
   expect(getHabitStreak({...sport,completedOn:sport.completedOn.filter(d=>d!=='2026-12-18')},'2026-12-23')).toBe(1);
   expect(getDailyHabitProgress([sport],'2026-12-22','2026-12-23').total).toBe(0);
   const steps:Habit={...sport,approach:'goal',goalType:'quantity',goalTarget:100,completedOn:[],
     currentProgress:{'2026-12-18':120,'2026-12-19':40,'2026-12-21':100,'2026-12-22':99}};
   expect(getHabitStreak(steps,'2026-12-23')).toBe(2);
 });
 it('uses actual calendar month days and skips nonexistent dates',()=>{
   const monthly={...base,schedule:updateHabitSchedule(undefined,{type:'monthly',days:[31]},base.startDate)};
   expect(scheduledDates(monthly,'2027-03-31')).toEqual(['2026-12-31','2027-01-31','2027-03-31']);
 });
});
