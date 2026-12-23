import {describe,it,expect} from 'vitest';
import {DayOfWeek, type Habit} from '../types';
import {dailyRepeat,isHabitScheduled,repeatForDate,scheduledDates,updateHabitSchedule} from './habitSchedule';
import {getDailyHabitProgress,getHabitStreak} from './dailyHabitProgress';
import {getAvoidStreak} from './avoidStreak';
const base:Habit={id:'h',title:'sport',type:'do',startDate:'2026-12-21',completedOn:[],color:'',textColor:'',challengeMode:false,position:0};
const repeat={type:'weekly' as const,days:[DayOfWeek.M,DayOfWeek.W,DayOfWeek.F]};
const habit={...base,schedule:updateHabitSchedule(undefined,repeat,base.startDate)};
describe('habit schedules',()=>{
 it('legacy habits are daily; history remains unchanged when editing',()=>{
   expect(isHabitScheduled(base,'2026-12-22')).toBe(true);
   const schedule=updateHabitSchedule(undefined,repeat,'2026-12-23');
   expect(isHabitScheduled({...base,schedule},'2026-12-22')).toBe(true);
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
 it('uses actual calendar month days and skips nonexistent dates',()=>{
   const monthly={...base,schedule:updateHabitSchedule(undefined,{type:'monthly',days:[31]},base.startDate)};
   expect(scheduledDates(monthly,'2027-03-31')).toEqual(['2026-12-31','2027-01-31','2027-03-31']);
 });
});
