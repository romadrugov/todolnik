import React, { useEffect, useRef, useState } from 'react';
import { Activity, Droplet } from 'lucide-react';
import type { HealthHabitMetric } from '../types';
import FormSwitch from './FormSwitch';

const options: { value: HealthHabitMetric; label: string }[] = [
  { value: 'water', label: 'hydration' },
  { value: 'steps', label: 'steps' },
  { value: 'distance', label: 'distance' },
];
const iconClass = 'h-5 w-5 shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark';
const textClass = 'text-body-large text-on-surface-light dark:text-on-surface-dark';

interface Props {
  metric: HealthHabitMetric | '';
  allowedMetrics: readonly HealthHabitMetric[];
  onMetricChange: (metric: HealthHabitMetric | '') => void;
  volumeMl: string;
  onVolumeChange: (volume: string) => void;
}

export default function HabitHealthFields({ metric, allowedMetrics, onMetricChange, volumeMl, onVolumeChange }: Props) {
  const [open, setOpen] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const availableOptions = options.filter(option => allowedMetrics.includes(option.value));
  const selected = availableOptions.find(option => option.value === metric);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!sectionRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        if (metric) triggerRef.current?.focus();
        else sectionRef.current?.querySelector<HTMLButtonElement>('[role="switch"]')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, metric]);

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"], button')?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div ref={sectionRef} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Activity className={iconClass} aria-hidden="true" />
          <span className={textClass}>health connect</span>
        </div>
        <FormSwitch label="health connect" checked={!!metric || open} onChange={checked => {
          if (checked) setOpen(true);
          else { setOpen(false); onMetricChange(''); }
        }} />
      </div>
      {(metric || open) && (
        <div className="pl-8">
          <div className="relative">
            <button ref={triggerRef} type="button" aria-label="health connect metric" aria-expanded={open}
              onClick={() => setOpen(prev => !prev)}
              className={`w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl bg-surface-container-light dark:bg-surface-container-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark ${textClass} font-medium`}>
              <span>{selected?.label ?? 'select metric'}</span>
              <svg className={`${iconClass} transition-transform duration-200 ${open ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 011.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
            {open && (
              <div ref={menuRef} data-editor-layer role="group" aria-label="health connect metrics" className="absolute top-full left-0 right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-30 p-4 space-y-2 animate-scale-in">
                {availableOptions.map(option => (
                  <button key={option.value} type="button" aria-pressed={metric === option.value}
                    onClick={() => { onMetricChange(option.value); setOpen(false); triggerRef.current?.focus({ preventScroll: true }); }}
                    className={`w-full text-left flex items-center justify-between px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${metric === option.value
                      ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                      : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'}`}>
                    {option.label}
                    {metric === option.value && <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {metric === 'water' && (
        <div className="flex items-center gap-3">
          <Droplet className={iconClass} aria-hidden="true"/>
          <label htmlFor="water-volume" className={`flex-1 min-w-0 ${textClass}`}>volume per unit</label>
          <div className="flex shrink-0 items-center gap-2">
            <input id="water-volume" type="number" inputMode="decimal" min="1" max="5000" value={volumeMl}
              onChange={event => onVolumeChange(event.target.value)}
              className={`w-20 px-2 py-2 rounded-xl bg-surface-container-light dark:bg-surface-container-dark text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${textClass}`} />
            <span className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark">ml</span>
          </div>
        </div>
      )}
    </div>
  );
}
