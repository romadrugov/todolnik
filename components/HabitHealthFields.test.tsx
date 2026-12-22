import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import HabitHealthFields from './HabitHealthFields';
import type { HealthHabitMetric } from '../types';

let host: HTMLDivElement;
let root: Root;
const query = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
async function click(button: HTMLButtonElement) { await act(async () => { button.click(); }); }
function Harness({ initial = '', allowedMetrics = ['water', 'steps', 'distance'] }: { initial?: HealthHabitMetric | ''; allowedMetrics?: HealthHabitMetric[] }) {
  const [metric, setMetric] = useState<HealthHabitMetric | ''>(initial);
  const [volume, setVolume] = useState('250');
  return <HabitHealthFields metric={metric} allowedMetrics={allowedMetrics} onMetricChange={setMetric} volumeMl={volume} onVolumeChange={setVolume}/>;
}
describe('habit health picker', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  it('shows a compact switch, opens the themed options and selects hydration', async () => {
    await act(async () => root.render(<Harness/>));
    expect(query('[role="switch"]').getAttribute('aria-checked')).toBe('false');
    expect(host.querySelector('select')).toBeNull();
    expect(host.querySelector('#water-volume')).toBeNull();
    await click(query('[role="switch"]'));
    expect(host.querySelector('[role="group"]')?.textContent).toBe('hydrationstepsdistance');
    await click(query('[role="group"] button'));
    expect(query('[role="switch"]').getAttribute('aria-checked')).toBe('true');
    expect(host.querySelector<HTMLInputElement>('#water-volume')?.value).toBe('250');
    expect(host.querySelector('#water-volume')?.classList.contains('text-center')).toBe(true);
    expect(host.querySelector('[role="group"]')).toBeNull();
    await click(query('[role="switch"]'));
    expect(host.querySelector('#water-volume')).toBeNull();
    expect(query('[role="switch"]').getAttribute('aria-checked')).toBe('false');
  });
  it('offers only hydration to a check habit', async () => {
    await act(async () => root.render(<Harness allowedMetrics={['water']}/>));
    await click(query('[role="switch"]'));
    expect(host.querySelector('[role="group"]')?.textContent).toBe('hydration');
  });
  it('retains the existing selected metric and dismisses options on Escape', async () => {
    await act(async () => root.render(<Harness initial="steps"/>));
    await click(query('[aria-label="health connect metric"]'));
    expect(query('[aria-pressed="true"]').textContent).toBe('steps');
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(host.querySelector('[role="group"]')).toBeNull();
    expect(query('[aria-label="health connect metric"]').textContent).toBe('steps');
  });
  it('cancels enabling when dismissed without a choice', async () => {
    await act(async () => root.render(<Harness/>));
    await click(query('[role="switch"]'));
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(query('[role="switch"]').getAttribute('aria-checked')).toBe('false');
    expect(host.querySelector('[role="group"]')).toBeNull();
  });
});
