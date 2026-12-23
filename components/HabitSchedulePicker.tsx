import React, { useState } from 'react';
import { Repeat, ChevronDown } from 'lucide-react';
import type { RepeatConfig } from '../types';
import { orderWeekdays } from '../utils/dateUtils';
import { dailyRepeat, WEEKDAYS } from '../utils/habitSchedule';
const names = ['mon','tue','wed','thu','fri','sat','sun'];
const cls = (selected:boolean) => 'rounded-xl py-2.5 text-label-large transition-colors '+(selected?'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark':'bg-surface-container-high-light dark:bg-surface-container-high-dark text-on-surface-light dark:text-on-surface-dark');
export default function HabitSchedulePicker({value,onChange}:{value:RepeatConfig;onChange:(v:RepeatConfig)=>void}) {
    const [open,setOpen]=useState(false);
    const summary = value.type==='weekly' ? value.days.length===7?'every day':WEEKDAYS.filter(d=>value.days.includes(d)).map(d=>names[WEEKDAYS.indexOf(d)]).join(', ') : value.days.join(', ')+' / month';
    return <div className="flex items-start gap-3">
        <Repeat size={20} className="shrink-0 mt-3 text-on-surface-variant-light dark:text-on-surface-variant-dark"/>
        <div className="flex-1 min-w-0">
            <button type="button" aria-label="repeat" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="w-full flex items-center gap-3 justify-between rounded-xl px-4 py-3 bg-surface-container-light dark:bg-surface-container-dark text-body-large text-on-surface-light dark:text-on-surface-dark">
                <span>repeat</span><span className="flex-1 text-right text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark truncate">{summary}</span><ChevronDown size={18} className={'shrink-0 '+(open?'rotate-180':'')}/>
            </button>
            {open && <div className="mt-2 rounded-xl p-3 bg-surface-container-light dark:bg-surface-container-dark space-y-3">
                <div className="grid grid-cols-2 gap-2">
                    <button type="button" aria-pressed={value.type==='weekly'} className={cls(value.type==='weekly')} onClick={()=>value.type!=='weekly'&&onChange(dailyRepeat())}>weekly</button>
                    <button type="button" aria-pressed={value.type==='monthly'} className={cls(value.type==='monthly')} onClick={()=>value.type!=='monthly'&&onChange({type:'monthly',days:[1]})}>monthly</button>
                </div>
                {value.type==='weekly'?<>
                    <div className="grid grid-cols-7 gap-1">
                        {orderWeekdays(WEEKDAYS).map(day=>[day,names[WEEKDAYS.indexOf(day)]] as const).map(([day,name])=><button type="button" key={day} aria-label={name} aria-pressed={value.days.includes(day)} className={cls(value.days.includes(day))+' min-w-0 text-xs'} onClick={()=>{const days=value.days.includes(day)?value.days.filter(d=>d!==day):[...value.days,day];if(days.length)onChange({type:'weekly',days:WEEKDAYS.filter(d=>days.includes(d))});}}>{name}</button>)}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                        {([['every day',WEEKDAYS],['weekdays',WEEKDAYS.slice(0,5)],['weekend',WEEKDAYS.slice(5)]] as [string,typeof WEEKDAYS][]).map(([label,days])=><button key={String(label)} type="button" className={cls(JSON.stringify(days)===JSON.stringify(value.days))} onClick={()=>onChange({type:'weekly',days:[...days] as typeof WEEKDAYS})}>{label}</button>)}
                    </div>
                </>:<div className="grid grid-cols-7 gap-1">{Array.from({length:31},(_,i)=>i+1).map(day=><button key={day} type="button" aria-pressed={value.days.includes(day)} aria-label={'day '+day} className={cls(value.days.includes(day))} onClick={()=>{const days=value.days.includes(day)?value.days.filter(d=>d!==day):[...value.days,day].sort((a,b)=>a-b);if(days.length)onChange({type:'monthly',days});}}>{day}</button>)}</div>}
            </div>}
        </div>
    </div>;
}
