import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, MoreVertical, Pencil, PanelTop, Trash2, X, Undo2, CircleAlert } from 'lucide-react';
import type { Habit } from '../types';
import { getAvoidStreak } from '../utils/avoidStreak';
import { migrateOldColorFormat } from '../utils/listColors';
import QuantityGoalModal from './QuantityGoalModal';
import TimeGoalModal from './TimeGoalModal';

interface Props {
    habit: Habit;
    date: string;
    onToggle?: () => void;
    onProgress?: (value:number) => void;
    onEdit?: () => void;
    onDisplay: () => void;
    onDelete?: () => void;
}

export default function AvoidStreakWidget({habit,date,onToggle,onProgress,onEdit,onDisplay,onDelete}:Props) {
    const [open,setOpen] = useState(false);
    const [actions,setActions] = useState(false);
    const [confirmDelete,setConfirmDelete] = useState(false);
    const [goalOpen,setGoalOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const closeButton = useRef<HTMLButtonElement>(null);
    const streak = getAvoidStreak(habit,date);
    const colors = migrateOldColorFormat(habit.color,habit.textColor);
    const isGoal = habit.approach === 'goal' && !!habit.goalTarget;
    const close = () => { setOpen(false); setActions(false); setConfirmDelete(false); trigger.current?.focus(); };
    useEffect(() => {
        if (!open) return;
        closeButton.current?.focus();
        const key = (e: KeyboardEvent) => { if(e.key === 'Escape') {e.stopPropagation();close();} };
        document.addEventListener('keydown',key);
        return () => document.removeEventListener('keydown',key);
    },[open]);
    const formattedDate = new Date(streak.asOf+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).toLowerCase();
    const popup = open && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-5" onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close();}}>
            <div role="dialog" aria-modal="true" aria-label={habit.title} className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface-light dark:bg-surface-dark p-5 shadow-xl text-on-surface-light dark:text-on-surface-dark">
                <div className="flex items-center gap-1">
                    <h2 className="flex-1 min-w-0 break-words text-title-large user-text">{habit.title}</h2>
                    <button type="button" aria-label="more actions" aria-expanded={actions} className="rounded-full h-10 w-10 flex items-center justify-center" onClick={()=>setActions(v=>!v)}><MoreVertical size={21}/></button>
                    <button ref={closeButton} type="button" aria-label="close" className="rounded-full h-10 w-10 flex items-center justify-center" onClick={close}><X size={22}/></button>
                </div>
                {actions && <div className="rounded-xl bg-surface-container-light dark:bg-surface-container-dark mt-2 py-1">
                    {onEdit && <button type="button" className="flex gap-2 items-center w-full px-3 py-2 text-body-large" onClick={()=>{close();onEdit();}}><Pencil size={20}/>edit</button>}
                    <button type="button" className="flex gap-2 items-center w-full px-3 py-2 text-body-large" onClick={()=>{close();onDisplay();}}><PanelTop size={20}/>display</button>
                    {onDelete && <button type="button" className="flex gap-2 items-center w-full px-3 py-2 text-body-large text-error-light dark:text-error-dark" onClick={()=>setConfirmDelete(true)}><Trash2 size={20}/>delete</button>}
                    {confirmDelete && <div className="px-3 pb-2 text-body-medium">delete this habit?
                        <div className="flex gap-2 justify-end mt-2"><button type="button" onClick={()=>setConfirmDelete(false)} className="px-3 py-2">cancel</button><button type="button" onClick={()=>{close();onDelete?.();}} className="rounded-full px-3 py-2 bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark">delete</button></div>
                    </div>}
                </div>}
                <div className="mt-4 rounded-2xl bg-surface-container-light dark:bg-surface-container-dark p-4">
                    <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">{formattedDate}</div>
                    <div className="flex gap-2 items-baseline mt-1"><span className="text-4xl font-medium tabular-nums">{streak.count}</span><span className="text-body-medium">{streak.count===1?'day':'days'} without slips</span></div>
                    {streak.slipped && <p className="text-body-medium mt-2 text-error-light dark:text-error-dark">slip recorded</p>}
                </div>
                {streak.editable && (isGoal && onProgress ? <button type="button" onClick={()=>{close();setGoalOpen(true);}} className="w-full rounded-full mt-4 py-3 bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark text-label-large">edit progress</button> : !isGoal && onToggle ? <button type="button" onClick={()=>{onToggle();close();}} className="w-full rounded-full mt-4 py-3 flex items-center justify-center gap-2 bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark text-label-large">
                    {streak.slipped?<Undo2 size={19}/>:<CircleAlert size={19}/>} {streak.slipped?'unmark slip':'mark slip'}
                </button> : null)}
            </div>
        </div>,document.body);
    return <>
        <button ref={trigger} type="button" data-home-drag-surface="true" data-avoid-streak-widget="true" onClick={()=>setOpen(true)} aria-label={`${habit.title}: ${streak.count} ${streak.count===1?'day':'days'} without slips`}
            className={`aspect-square w-full min-w-0 rounded-3xl p-3 sm:p-4 flex flex-col text-left overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.99] transition-transform ${colors.color} ${colors.textColor}`}>
            <div className="flex items-start justify-between gap-1 w-full">
                <h3 className="text-title-medium font-medium line-clamp-2 leading-tight break-words user-text">{habit.title}</h3>
                <ChevronRight size={20} className="shrink-0 opacity-65" aria-hidden="true"/>
            </div>
            <div className="flex-1 min-h-0 flex flex-col justify-center">
                <span data-streak-count className="font-medium leading-none tracking-tight tabular-nums text-[clamp(2rem,10vw,4.25rem)]">{streak.count}</span>
                <span className="text-body-small mt-1 leading-tight">{streak.slipped?'slip recorded':streak.count===1?'day without slips':'days without slips'}</span>
            </div>
            <div className="grid grid-cols-7 gap-1 w-full" aria-label="last 7 days">
                {streak.recent.map(d=><span key={d.date} title={d.date+': '+d.status} data-streak-day={d.status} className={`rounded-full h-2 ${d.status==='clean'?'bg-current':d.status==='slip'?'bg-error-light dark:bg-error-dark':d.status==='today'?'border border-current opacity-75':'bg-current opacity-15'}`}/>)}
            </div>
        </button>
        {popup}
        {goalOpen && habit.goalType === 'time' && <TimeGoalModal isOpen onClose={()=>setGoalOpen(false)} onSave={v=>onProgress?.(v)} currentProgress={habit.currentProgress?.[date]??0} goalTarget={habit.goalTarget??1} habitTitle={habit.title} habitType="avoid"/>}
        {goalOpen && habit.goalType !== 'time' && <QuantityGoalModal isOpen onClose={()=>setGoalOpen(false)} onSave={v=>onProgress?.(v)} currentProgress={habit.currentProgress?.[date]??0} goalTarget={habit.goalTarget??1} goalUnit={habit.goalUnit??''} habitTitle={habit.title} habitType="avoid"/>}
    </>;
}
