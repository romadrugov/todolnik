import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HabitsScreen from './HabitsScreen';
import CreateItemMenu from '../components/CreateItemMenu';
import MixedHomeList from '../components/MixedHomeList';
import { getToday, getYesterday } from '../utils/dateUtils';
import { readHabitDisplays, saveHabitDisplays, setUnifiedHomeEnabled, unifiedHomeEnabled } from '../utils/unifiedHome';
import { DayOfWeek, type Habit } from '../types';
vi.mock('../context/AppContext', () => ({ useStore: () => ({ user: { id: 'test' }, initialDataStatus: 'ready' }) }));
const habits: Habit[] = ['daily','weekly','overall'].map((id, position) => ({
  id, title: id + ' habit', type: 'do', startDate: '2025-01-01', completedOn: [],
  approach: 'yes_no', dailyCount: 1, color: 'bg-purple-100', textColor: 'text-purple-800', challengeMode: false, position
}));
let host: HTMLDivElement, root: Root;
const card = (id: string) => host.querySelector<HTMLElement>('[data-habit-id="' + id + '"]')!;
describe('unified home', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    saveHabitDisplays('test', { weekly: { view: 'Weekly', weeks: 2 }, overall: { view: 'Overall', weeks: 1 } });
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.clear(); });
  it('renders mixed habit views and edits a past day without changing the legacy preference', async () => {
    localStorage.setItem('habitsView','Overall');
    const toggle = vi.fn();
    await act(async () => root.render(<HabitsScreen embedded habits={habits} currentDate="2026-01-02" onToggleHabit={toggle}/>));
    expect(card('daily').textContent).toContain('daily habit');
    expect(card('weekly').textContent).toContain('weekly habit');
    expect(card('overall').querySelectorAll('[title]').length).toBeGreaterThan(50);
    expect(card('weekly').querySelectorAll('button').length).toBeGreaterThan(8);
    await act(async () => card('daily').querySelector<HTMLButtonElement>('[aria-label="mark as completed"]')!.click());
    expect(toggle.mock.calls[0].slice(0,2)).toEqual(['daily','2026-01-02']);
    await act(async () => card('daily').querySelector<HTMLButtonElement>('[aria-label="more actions"]')!.click());
    const entry = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === 'display')!;
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => entry.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    const choice = Array.from(dialog.querySelectorAll('button')).find(b => b.textContent?.trim() === 'weekly')!;
    await act(async () => choice.click());
    expect(readHabitDisplays('test').daily).toBeUndefined();
    await act(async () => Array.from(dialog.querySelectorAll('button')).find(b => b.textContent?.trim() === 'save')!.click());
    expect(readHabitDisplays('test').daily.view).toBe('Weekly');
    expect(card('daily').querySelectorAll('button').length).toBeGreaterThan(7);
    expect(localStorage.getItem('habitsView')).toBe('Overall');
  });
  it('shows only the selected weekdays after an existing daily habit is rescheduled', async () => {
    saveHabitDisplays('test', { weekly: { view: 'Weekly', weeks: 1 } });
    const sample: Habit = { ...habits[1], completedOn: ['2026-01-05'],
      schedule: [{from:'2026-01-07',repeat:{type:'weekly',days:[DayOfWeek.M,DayOfWeek.W,DayOfWeek.F,DayOfWeek.Su]}}] };
    await act(async () => root.render(<HabitsScreen embedded habits={[sample]} currentDate="2026-01-07"/>));
    const dates = () => [...card('weekly').querySelectorAll<HTMLElement>('[data-weekly-date]')].map(el=>el.dataset.weeklyDate);
    expect(dates()).toEqual(['2026-01-05','2026-01-07','2026-01-09','2026-01-11']);
    await act(async () => root.render(<HabitsScreen embedded habits={[sample]} currentDate="2026-01-06"/>));
    expect(dates()).toEqual(['2026-01-05','2026-01-06','2026-01-07','2026-01-09','2026-01-11']);
  });
  it('keeps a monthly habit editable when no scheduled day falls in the displayed week', async () => {
    saveHabitDisplays('test', { weekly: { view: 'Weekly', weeks: 1 } });
    const sample: Habit = { ...habits[1], schedule:[{from:'2025-01-01',repeat:{type:'monthly',days:[31]}}] };
    await act(async () => root.render(<HabitsScreen embedded habits={[sample]} currentDate="2026-01-07"/>));
    expect(card('weekly').querySelectorAll('[data-weekly-date]')).toHaveLength(0);
    expect(card('weekly').textContent).toContain('no scheduled days');
    expect(card('weekly').querySelector('[aria-label="more actions" i]')).not.toBeNull();
  });
  it('interleaves list cards with habits, persists the order and keeps the edit action', async () => {
    const ids = ['habit:daily','habit:weekly','habit:overall','list:work'];
    const render = () => <HabitsScreen embedded habits={habits} currentDate="2026-01-02" renderMixedItems={items =>
      <MixedHomeList items={[...items,{id:'list:work',node:<div>work tasks</div>}]} allIds={ids} userId="test"/>}/>;
    await act(async () => root.render(render()));
    const order = () => [...host.querySelectorAll<HTMLElement>('[data-home-id]')].map(el => el.dataset.homeId);
    expect(order()).toEqual(ids);
    // The outer mixed list/grid owns the gap, not the full-width habit cards.
    for (const id of ['daily','weekly','overall']) {
      expect(card(id).querySelector(':scope > .rounded-2xl')?.classList.contains('mb-3')).toBe(false);
    }
    const work = host.querySelector('[data-home-id="list:work"]')!;
    await act(async () => work.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true})));
    expect(order()).toEqual(['habit:daily','habit:weekly','list:work','habit:overall']);
    await act(async () => root.render(null)); await act(async () => root.render(render()));
    expect(order()).toEqual(['habit:daily','habit:weekly','list:work','habit:overall']);
  });
  it('collapses completed habits in every display mode, moves them below open lists, and restores order when undone', async () => {
    const day = getToday();
    const ids = ['habit:daily','habit:weekly','list:work','habit:overall'];
    const render = (sample: Habit[], date = day, listCompleted = false) => <HabitsScreen embedded habits={sample} currentDate={date} onDeleteHabit={vi.fn()} onToggleHabit={vi.fn()} renderMixedItems={items =>
      <MixedHomeList items={[...items,{id:'list:work',node:<div>work tasks</div>,completed:listCompleted}]} allIds={ids} userId="test"/>}/>;
    const order = () => [...host.querySelectorAll<HTMLElement>('[data-home-id]')].map(el => el.dataset.homeId);
    await act(async () => root.render(render(habits)));
    expect(order()).toEqual(ids);
    const finished = habits.map(h => h.id === 'daily' ? {...h,completedOn:[day]} : h);
    await act(async () => root.render(render(finished)));
    expect(order()).toEqual(['habit:weekly','list:work','habit:overall','habit:daily']);
    expect(card('daily').querySelector('[aria-label="habit completed"]')).not.toBeNull();
    const expand = card('daily').querySelector<HTMLButtonElement>('[aria-label="expand habit details"]')!;
    expect(expand).not.toBeNull();
    await act(async () => expand.click());
    expect(card('daily').querySelector('[aria-label="collapse habit details"]')).not.toBeNull();
    await act(async () => root.render(render(habits)));
    expect(order()).toEqual(ids);
    expect(card('daily').querySelector('[aria-label="habit completed"]')).toBeNull();
    const allDone = habits.map(h => ({...h,completedOn:[day]}));
    await act(async () => root.render(render(allDone)));
    expect(order()).toEqual(['list:work','habit:daily','habit:weekly','habit:overall']);
    expect(card('weekly').querySelector('[aria-label="Expand"]')).not.toBeNull();
    expect(card('overall').querySelector('[aria-label="Expand"]')).not.toBeNull();
    await act(async () => root.render(render(allDone, getYesterday())));
    expect(order()).toEqual(ids);
    expect(card('daily').querySelector('[aria-label="collapse habit details"]')).not.toBeNull();
  });
  it('puts display before delete in all three card menus', async () => {
    await act(async () => root.render(<HabitsScreen embedded habits={habits} currentDate={getToday()} onDeleteHabit={vi.fn()}/>));
    for(const id of ['daily','weekly','overall']){
      const trigger = card(id).querySelector<HTMLButtonElement>('[aria-label="more actions" i]')!;
      await act(async () => trigger.click());
      const buttons = [...document.querySelectorAll('button')].map(b=>b.textContent?.trim().toLowerCase());
      expect(buttons.indexOf('display')).toBeGreaterThanOrEqual(0);
      expect(buttons.indexOf('delete')).toBeGreaterThan(buttons.indexOf('display'));
      await act(async () => trigger.click());
    }
  });
  it('shows the reset message only for an avoid habit with a slip today', async () => {
    const challenge = {challengeMode:true, challengeDays:30, resetChallengeOnFailure:true, startDate:getYesterday()};
    const sample: Habit[] = [
      {...habits[0], ...challenge, approach:'goal', goalType:'time', goalTarget:30},
      {...habits[0], ...challenge, id:'avoid', type:'avoid', completedOn:[getToday()]},
      {...habits[0], ...challenge, id:'avoid-yesterday', type:'avoid', completedOn:[getYesterday()]}
    ];
    await act(async () => root.render(<HabitsScreen embedded habits={sample} currentDate={getToday()}/>));
    expect(card('daily').textContent).not.toContain('no worries');
    expect(card('daily').textContent).toContain('challenge:');
    expect(card('avoid').textContent).toContain('no worries');
    expect(card('avoid-yesterday').textContent).not.toContain('no worries');
  });
  it('keeps legacy global view and the saved layout independent', async () => {
    setUnifiedHomeEnabled(false);
    expect(unifiedHomeEnabled()).toBe(false);
    expect(readHabitDisplays('other')).toEqual({});
    localStorage.setItem('habitsView','Overall');
    await act(async () => root.render(<HabitsScreen habits={habits}/>));
    expect(card('daily').querySelectorAll('[title]').length).toBeGreaterThan(50);
    setUnifiedHomeEnabled(true);
    expect(unifiedHomeEnabled()).toBe(true);
    expect(readHabitDisplays('test').weekly.weeks).toBe(2);
  });
  it('offers both creation choices and closes after selecting', async () => {
    const task = vi.fn(), habit = vi.fn();
    await act(async () => root.render(<CreateItemMenu onAddTask={task} onAddHabit={habit}/>));
    const open = () => host.querySelector<HTMLButtonElement>('[aria-label="create task or habit"]')!.click();
    await act(async () => open());
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'habit')!.click());
    expect(habit).toHaveBeenCalledOnce(); expect(task).not.toHaveBeenCalled();
    expect(host.querySelector('[role="group"]')).toBeNull();
    await act(async () => open());
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'task')!.click());
    expect(task).toHaveBeenCalledOnce();
  });
});

describe('avoid streak widget',()=>{
    it('keeps the streak dialog open while correcting this or a previous week and overlays the action menu',async()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        localStorage.clear();
        const container=document.createElement('div');document.body.append(container);const app=createRoot(container);
        const date='2026-01-05'; // Monday: yesterday is in the preceding calendar week.
        const avoid:Habit={...habits[0],id:'avoid',title:'avoid habit',type:'avoid',startDate:'2025-12-01'};
        const toggle=vi.fn();
        saveHabitDisplays('test',{avoid:{view:'Streak',weeks:1}});
        const dialog=()=>document.querySelector<HTMLElement>('[role="dialog"][aria-label="avoid habit"]')!;
        try{
            await act(async()=>app.render(<HabitsScreen embedded habits={[avoid]} currentDate={date} onToggleHabit={toggle}/>));
            await act(async()=>container.querySelector<HTMLButtonElement>('[data-avoid-streak-widget]')!.click());
            expect(dialog().classList.contains('text-center')).toBe(true);
            expect(dialog().querySelectorAll('[data-weekly-date]')).toHaveLength(7);
            const mainAction=[...dialog().querySelectorAll('button')].find(b=>b.textContent?.trim()==='mark slip')!;
            expect(mainAction.querySelector('svg')?.getAttribute('viewBox')).toBe('0 -960 960 960');
            await act(async()=>dialog().querySelector<HTMLButtonElement>('[aria-label="more actions"]')!.click());
            const menu=dialog().querySelector('[role="menu"]')!;
            expect(menu.classList.contains('absolute')).toBe(true);
            expect(menu.textContent).toContain('display');
            await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
            expect(dialog().querySelector('[role="menu"]')).toBeNull();
            await act(async()=>dialog().querySelector<HTMLButtonElement>('[aria-label="previous week"]')!.click());
            const yesterday=dialog().querySelector<HTMLButtonElement>('[data-weekly-date="2026-01-04"] button')!;
            expect(yesterday.disabled).toBe(false);
            await act(async()=>yesterday.click());
            expect(toggle).toHaveBeenCalledWith('avoid','2026-01-04');
            expect(dialog()).not.toBeNull();
            await act(async()=>dialog().querySelector<HTMLButtonElement>('[aria-label="next week"]')!.click());
            expect(dialog().querySelector('[data-weekly-date="2026-01-05"]')).not.toBeNull();
            expect(readHabitDisplays('test').avoid.view).toBe('Streak');
        }finally{act(()=>app.unmount());container.remove();localStorage.clear();}
    });

    it('opens a goal editor for the clicked historical day and returns to streak',async()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        localStorage.clear();
        const container=document.createElement('div');document.body.append(container);const app=createRoot(container);
        const date='2026-01-07', history='2026-01-06';
        const avoid:Habit={...habits[0],id:'avoid',title:'avoid goal',type:'avoid',startDate:'2026-01-01',
            approach:'goal', goalType:'quantity', goalTarget:5,currentProgress:{[history]:3}};
        const progress=vi.fn();
        saveHabitDisplays('test',{avoid:{view:'Streak',weeks:1}});
        try{
            await act(async()=>app.render(<HabitsScreen embedded habits={[avoid]} currentDate={date} onUpdateGoalProgress={progress}/>));
            await act(async()=>container.querySelector<HTMLButtonElement>('[data-avoid-streak-widget]')!.click());
            await act(async()=>document.querySelector<HTMLButtonElement>('[data-weekly-date="2026-01-06"] button')!.click());
            expect(document.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe('3');
            await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Save')!.click());
            expect(progress).toHaveBeenCalledWith('avoid',history,3);
            expect(document.querySelector('[role="dialog"][aria-label="avoid goal"]')).not.toBeNull();
            expect(readHabitDisplays('test').avoid.view).toBe('Streak');
        }finally{act(()=>app.unmount());container.remove();localStorage.clear();}
    });
    it('offers streak only for avoid, supports change back, and marks/unmarks from the popup',async()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        localStorage.clear();
        const container=document.createElement('div');document.body.append(container);const app=createRoot(container);
        const date=getToday();
        const avoid:Habit={...habits[0],id:'avoid',title:'avoid habit',type:'avoid',startDate:getYesterday()};
        const doHabit={...habits[0],id:'do'};
        const toggle=vi.fn();
        const render=(h:Habit)=> <HabitsScreen embedded habits={[h,doHabit]} currentDate={date} onToggleHabit={toggle} onEditHabit={vi.fn()} onDeleteHabit={vi.fn()} renderMixedItems={items=><MixedHomeList items={items} allIds={['habit:avoid','habit:do']} userId="test"/>}/>;
        const button=(text:string, parent:ParentNode=document)=>[...parent.querySelectorAll('button')].find(b=>b.textContent?.trim()===text)!;
        try{
            await act(async()=>app.render(render(avoid)));
            const doCard=container.querySelector('[data-habit-id="do"]')!;
            await act(async()=>doCard.querySelector<HTMLButtonElement>('[aria-label="more actions"]')!.click());
            await act(async()=>button('display').click());
            expect(button('streak',document.querySelector('[role="dialog"]')!)).toBeUndefined();
            await act(async()=>button('cancel').click());
            await act(async()=>container.querySelector<HTMLButtonElement>('[data-habit-id="avoid"] [aria-label="more actions"]')!.click());
            await act(async()=>button('display').click());
            await act(async()=>button('streak').click());
            await act(async()=>button('save').click());
            expect(readHabitDisplays('test').avoid.view).toBe('Streak');
            const widget=()=>container.querySelector<HTMLButtonElement>('[data-avoid-streak-widget]')!;
            expect(widget().querySelector('[data-streak-count]')?.textContent).toBe('1');
            expect(widget().classList.contains('text-center')).toBe(true);
            expect(widget().classList.contains('p-4')).toBe(true);
            expect(widget().querySelector('svg')).toBeNull();
            expect(widget().textContent).toBe('avoid habit1day');
            expect(container.querySelector('[data-home-id="habit:avoid"]')?.getAttribute('data-home-size')).toBe('square');
            expect(container.querySelector('[data-home-id="habit:do"]')?.classList.contains('col-span-2')).toBe(true);
            await act(async()=>widget().click());
            expect(document.querySelector('[role="dialog"]')).not.toBeNull();
            await act(async()=>button('mark slip').click());
            expect(toggle).toHaveBeenCalledWith('avoid',date);
            await act(async()=>app.render(render({...avoid,completedOn:[date]})));
            expect(widget().querySelector('[data-streak-count]')?.textContent).toBe('0');
            expect(widget().textContent).toBe('avoid habit0days');
            await act(async()=>widget().click());
            await act(async()=>button('unmark slip').click());
            expect(toggle).toHaveBeenCalledTimes(2);
            await act(async()=>widget().click());
            await act(async()=>document.querySelector<HTMLButtonElement>('[role="dialog"] [aria-label="more actions"]')!.click());
            await act(async()=>button('display',document.querySelector('[role="dialog"]')!).click());
            await act(async()=>button('today').click());
            await act(async()=>button('save').click());
            expect(container.querySelector('[data-avoid-streak-widget]')).toBeNull();
            expect(readHabitDisplays('test').avoid.view).toBe('Today');
        }finally{act(()=>app.unmount());container.remove();localStorage.clear();}
    });
});
