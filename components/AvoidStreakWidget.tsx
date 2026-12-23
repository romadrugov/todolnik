import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, Pencil, Trash2, X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Habit } from '../types';
import { getAvoidStreak } from '../utils/avoidStreak';
import { getMultipleWeeks, getToday } from '../utils/dateUtils';
import { weeklyHabitDates } from '../utils/habitSchedule';
import { migrateOldColorFormat, listTone } from '../utils/listColors';
import QuantityGoalModal from './QuantityGoalModal';
import TimeGoalModal from './TimeGoalModal';
import HabitWeekRow from './HabitWeekRow';
import HabitSlipIcon from './HabitSlipIcon';
import { HabitDisplayMenuItem } from './HabitDisplayMenu';

interface Props {
    habit: Habit;
    date: string;
    onToggle?: (date:string) => void;
    onProgress?: (date:string,value:number) => void;
    onEdit?: () => void;
    onDisplay: () => void;
    onDelete?: () => void;
}

const formatDate = (date:string) => new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).toLowerCase();
const shiftWeek = (date:string,delta:number) => {
    const d=new Date(date+'T12:00:00Z');
    d.setUTCDate(d.getUTCDate()+delta*7);
    return d.toISOString().slice(0,10);
};
const menuButtonClass = 'flex gap-2 items-center w-full text-left px-3 py-2 text-body-large hover:bg-black/5 dark:hover:bg-white/5';

export default function AvoidStreakWidget({habit,date,onToggle,onProgress,onEdit,onDisplay,onDelete}:Props) {
    const [open,setOpen] = useState(false);
    const [actions,setActions] = useState(false);
    const [confirmDelete,setConfirmDelete] = useState(false);
    const [goalDate,setGoalDate] = useState<string|null>(null);
    const [weekAnchor,setWeekAnchor] = useState(date);
    const trigger = useRef<HTMLButtonElement>(null);
    const closeButton = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuTrigger = useRef<HTMLButtonElement>(null);
    const streak = getAvoidStreak(habit,date);
    const colors = migrateOldColorFormat(habit.color,habit.textColor);
    const isGoal = habit.approach === 'goal' && !!habit.goalTarget;
    const week = getMultipleWeeks(1,weekAnchor)[0];
    const visibleDays = weeklyHabitDates(habit,week,weekAnchor);
    const todayWeek = getMultipleWeeks(1,getToday())[0][0];
    // Keep selected future week viewable if it was opened from the home calendar.
    const lastWeek = getMultipleWeeks(1,date > getToday() ? date : getToday())[0][0];
    const close = () => { setOpen(false); setActions(false); setConfirmDelete(false); trigger.current?.focus(); };
    useEffect(() => {
        if (!open || goalDate) return;
        closeButton.current?.focus();
    },[open,goalDate]);
    useEffect(() => {
        if (!open || goalDate) return;
        const key = (e: KeyboardEvent) => {
            if(e.key !== 'Escape') return;
            e.stopPropagation();
            if(confirmDelete) {setConfirmDelete(false); return;}
            if(actions) {setActions(false);menuTrigger.current?.focus();return;}
            close();
        };
        const outside = (e: PointerEvent) => {
            if(actions && !menuRef.current?.contains(e.target as Node)) setActions(false);
        };
        document.addEventListener('keydown',key);
        document.addEventListener('pointerdown',outside);
        return () => {document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside);};
    },[open,actions,goalDate,confirmDelete]);
    const popup = open && !goalDate && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-5" onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close();}}>
            <div role="dialog" aria-modal="true" aria-label={habit.title} className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface-light dark:bg-surface-dark p-5 shadow-xl text-on-surface-light dark:text-on-surface-dark text-center">
                <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-2">
                    <div className="relative" ref={menuRef}>
                        <button ref={menuTrigger} type="button" aria-label="more actions" aria-haspopup="menu" aria-expanded={actions} className="rounded-full h-10 w-10 flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5" onClick={()=>setActions(v=>!v)}><MoreVertical size={21}/></button>
                        {actions && <div role="menu" aria-label="habit actions" className="absolute z-20 top-full left-0 mt-1 w-40 rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 bg-surface-light dark:bg-surface-dark py-1">
                            {onEdit && <button type="button" className={menuButtonClass} onClick={()=>{close();onEdit();}}><Pencil size={20}/>edit</button>}
                            <HabitDisplayMenuItem onOpen={()=>{close();onDisplay();}}/>
                            {onDelete && <button type="button" className={menuButtonClass+' text-error-light dark:text-error-dark'} onClick={()=>{setActions(false);setConfirmDelete(true);}}><Trash2 size={20}/>delete</button>}
                        </div>}
                    </div>
                    <h2 className="min-w-0 break-words text-title-large text-center user-text">{habit.title}</h2>
                    <button ref={closeButton} type="button" aria-label="close" className="rounded-full h-10 w-10 flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5" onClick={close}><X size={22}/></button>
                </div>
                <div className="mt-4 rounded-2xl bg-surface-container-light dark:bg-surface-container-dark p-4 text-center">
                    <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">{formatDate(streak.asOf)}</div>
                    <div className="flex flex-col items-center justify-center gap-1 mt-3">
                        <span className="text-4xl font-medium leading-none tabular-nums">{streak.count}</span>
                        <span className="text-body-medium">{streak.count===1?'day':'days'}</span>
                    </div>
                    {streak.slipped && <p className="text-body-medium mt-2 text-error-light dark:text-error-dark">slip recorded</p>}
                </div>
                <div className="mt-3 rounded-2xl bg-surface-container-light dark:bg-surface-container-dark p-3">
                    <div className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-center gap-1 mb-2">
                        <button type="button" aria-label="previous week" disabled={week[0]<=habit.startDate} onClick={()=>setWeekAnchor(v=>shiftWeek(v,-1))} className="w-8 h-8 rounded-full grid place-items-center hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-25"><ChevronLeft size={18}/></button>
                        <span className="text-body-small text-center text-on-surface-variant-light dark:text-on-surface-variant-dark">{week[0]===todayWeek?'this week':formatDate(week[0])+' – '+formatDate(week[6])}</span>
                        <button type="button" aria-label="next week" disabled={week[0]>=lastWeek} onClick={()=>setWeekAnchor(v=>shiftWeek(v,1))} className="w-8 h-8 rounded-full grid place-items-center hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-25"><ChevronRight size={18}/></button>
                    </div>
                    {visibleDays.length ? <HabitWeekRow habit={{...habit,textColor:'text-on-surface-light dark:text-on-surface-dark'}} visibleDays={visibleDays} currentDate={date}
                        onToggleHabit={onToggle ? (_,day)=>onToggle(day):undefined} onGoal={onProgress ? day=>setGoalDate(day):undefined}/>
                        : <p className="text-body-medium opacity-70 py-2">no scheduled days</p>}
                </div>
                {streak.editable && (isGoal && onProgress ? <button type="button" onClick={()=>setGoalDate(date)} className="w-full rounded-full mt-4 min-h-12 px-4 py-3 bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark text-label-large">edit progress</button> : !isGoal && onToggle ? <button type="button" onClick={()=>{onToggle(date);close();}} className="w-full rounded-full mt-4 min-h-12 px-4 py-3 flex items-center justify-center gap-2 bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark text-label-large">
                    {streak.slipped?<X size={24} className="shrink-0" aria-hidden="true"/>:<HabitSlipIcon/>}<span className="leading-tight">{streak.slipped?'unmark slip':'mark slip'}</span>
                </button> : null)}
                {confirmDelete && <div className="fixed inset-0 z-[10001] grid place-items-center bg-black/40 p-5" onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)setConfirmDelete(false);}}>
                    <div role="alertdialog" aria-label="delete this habit?" className="w-full max-w-xs rounded-3xl bg-surface-light dark:bg-surface-dark p-5 shadow-xl text-center">
                        <p className="text-title-medium">delete this habit?</p>
                        <div className="flex justify-center gap-2 mt-4">
                            <button type="button" onClick={()=>setConfirmDelete(false)} className="px-4 py-2 text-label-large text-primary-light dark:text-primary-dark">cancel</button>
                            <button type="button" onClick={()=>{close();onDelete?.();}} className="rounded-full px-4 py-2 text-label-large bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark">delete</button>
                        </div>
                    </div>
                </div>}
            </div>
        </div>,document.body);
    return <>
        <button ref={trigger} type="button" data-home-drag-surface="true" data-avoid-streak-widget="true" onClick={()=>{setWeekAnchor(date);setOpen(true);}} aria-label={`${habit.title}: ${streak.count} ${streak.count===1?'day':'days'} without slips`}
            className={`aspect-square w-full min-w-0 rounded-3xl p-4 sm:p-5 flex flex-col items-center text-center overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.99] transition-transform ${listTone(colors.color)} ${colors.textColor}`}>
            <h3 className="w-full text-title-medium font-medium line-clamp-2 leading-tight break-words text-center user-text">{habit.title}</h3>
            <div className="w-full flex-1 min-h-0 flex flex-col items-center justify-center text-center">
                <span data-streak-count className="font-medium leading-none tracking-tight tabular-nums text-[clamp(2rem,10vw,4.25rem)]">{streak.count}</span>
                <span className="text-body-small mt-1 leading-tight">{streak.count===1?'day':'days'}</span>
            </div>
            <div className="grid grid-cols-7 gap-1 w-full shrink-0" aria-label="last 7 days">
                {streak.recent.map(d=><span key={d.date} title={d.date+': '+d.status} data-streak-day={d.status} className={`rounded-full h-2 ${d.status==='clean'?'bg-current':d.status==='slip'?'bg-error-light dark:bg-error-dark':d.status==='today'?'border border-current opacity-75':'bg-current opacity-15'}`}/>)}
            </div>
        </button>
        {popup}
        {goalDate && habit.goalType === 'time' && <TimeGoalModal isOpen onClose={()=>setGoalDate(null)} onSave={v=>onProgress?.(goalDate,v)} currentProgress={habit.currentProgress?.[goalDate]??0} goalTarget={habit.goalTarget??1} habitTitle={habit.title} habitType="avoid"/>}
        {goalDate && habit.goalType !== 'time' && <QuantityGoalModal isOpen onClose={()=>setGoalDate(null)} onSave={v=>onProgress?.(goalDate,v)} currentProgress={habit.currentProgress?.[goalDate]??0} goalTarget={habit.goalTarget??1} goalUnit={habit.goalUnit??''} habitTitle={habit.title} habitType="avoid"/>}
    </>;
}
