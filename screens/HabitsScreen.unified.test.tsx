import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HabitsScreen from './HabitsScreen';
import HabitCard from '../components/feed/HabitCard';
import CreateItemMenu from '../components/CreateItemMenu';
import MixedHomeList from '../components/MixedHomeList';
import { getToday, getTomorrow, getYesterday } from '../utils/dateUtils';
import { readHabitDisplays, saveHabitDisplays, setUnifiedHomeEnabled, unifiedHomeEnabled } from '../utils/unifiedHome';
import { DayOfWeek, type Habit } from '../types';
vi.mock('../context/AppContext', () => ({ useStore: () => ({ user: { id: 'test' }, initialDataStatus: 'ready' }) }));
const habits: Habit[] = ['daily','weekly','overall'].map((id, position) => ({
  id, title: id + ' habit', type: 'do', startDate: '2025-01-01', completedOn: [],
  approach: 'yes_no', dailyCount: 1, color: 'bg-purple-100', textColor: 'text-purple-800', challengeMode: false, position
}));
let host: HTMLDivElement, root: Root;
const open = async (id: string, from: ParentNode = host) => act(async () => from.querySelector<HTMLButtonElement>('[data-habit-id="' + id + '"] .fd-cover')!.click());
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (text: string, parent: ParentNode = document) => [...parent.querySelectorAll('button')].find(b => b.textContent?.trim() === text)!;
const slipButton = (parent: ParentNode) => parent.querySelector<HTMLButtonElement>('.fd-slip, .fd-way-day > button');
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
    expect(card('overall').querySelectorAll('[title]')).toHaveLength(31);
    expect(card('weekly').querySelectorAll('button').length).toBeGreaterThan(8);
    await act(async () => card('daily').querySelector<HTMLButtonElement>('[aria-label^="mark as completed"]')!.click());
    expect(toggle.mock.calls[0].slice(0,2)).toEqual(['daily','2026-01-02']);
    await open('daily');
    await act(async () => button('week', sheet()).click());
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
    expect(dates()).toEqual(['2026-01-05','2026-01-07','2026-01-09','2026-01-11']);
  });
  it('keeps a monthly habit editable when no scheduled day falls in the displayed week', async () => {
    saveHabitDisplays('test', { weekly: { view: 'Weekly', weeks: 1 } });
    const sample: Habit = { ...habits[1], schedule:[{from:'2025-01-01',repeat:{type:'monthly',days:[31]}}] };
    await act(async () => root.render(<HabitsScreen embedded habits={[sample]} currentDate="2026-01-07"/>));
    expect(card('weekly').querySelectorAll('[data-weekly-date]')).toHaveLength(0);
    expect(card('weekly').textContent).toContain('no scheduled days');
    expect(card('weekly').querySelector('.fd-cover')).not.toBeNull();
  });
  it('interleaves list cards with habits, persists the order and keeps the edit action', async () => {
    const ids = ['habit:daily','habit:weekly','habit:overall','list:work'];
    const render = () => <HabitsScreen embedded habits={habits} currentDate="2026-01-02" renderMixedItems={items =>
      <MixedHomeList items={[...items,{id:'list:work',node:<div>work tasks</div>}]} allIds={ids} userId="test"/>}/>;
    await act(async () => root.render(render()));
    const order = () => [...host.querySelectorAll<HTMLElement>('[data-home-id]')].map(el => el.dataset.homeId);
    expect(order()).toEqual(ids);
    const work = host.querySelector('[data-home-id="list:work"]')!;
    await act(async () => work.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true})));
    expect(order()).toEqual(['habit:daily','habit:weekly','list:work','habit:overall']);
    await act(async () => root.render(null)); await act(async () => root.render(render()));
    expect(order()).toEqual(['habit:daily','habit:weekly','list:work','habit:overall']);
  });
  it('collapses completed habits in every display mode but today, moves them below open lists, and restores order when undone', async () => {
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
    expect(card('daily').querySelector('[data-habit-completed]')).not.toBeNull();
    // "Today" does not fold: the same card, only lower
    expect(card('daily').querySelector('[aria-label$="habit details"]')).toBeNull();
    expect(card('daily').querySelector('.fd-drop.is-mini')).toBeNull();
    await act(async () => root.render(render(habits)));
    expect(order()).toEqual(ids);
    expect(card('daily').querySelector('[data-habit-completed]')).toBeNull();
    const allDone = habits.map(h => ({...h,completedOn:[day]}));
    await act(async () => root.render(render(allDone)));
    expect(order()).toEqual(['list:work','habit:daily','habit:weekly','habit:overall']);
    const expand = card('weekly').querySelector<HTMLButtonElement>('[aria-label="expand habit details"]')!;
    expect(expand).not.toBeNull();
    await act(async () => expand.click());
    expect(card('weekly').querySelector('[aria-label="collapse habit details"]')).not.toBeNull();
    expect(card('overall').querySelector('[aria-label="expand habit details"]')).not.toBeNull();
    await act(async () => root.render(render(allDone, getYesterday())));
    expect(order()).toEqual(ids);
    expect(card('overall').querySelector('[aria-label="collapse habit details"]')).not.toBeNull();
  });
  it('opens the same sheet from every view and deletes only after a second tap', async () => {
    const remove = vi.fn();
    await act(async () => root.render(<HabitsScreen embedded habits={habits} currentDate={getToday()} onDeleteHabit={remove}/>));
    for(const id of ['daily','weekly','overall']){
      await open(id);
      expect([...sheet().querySelectorAll('.fd-views button')].map(b => b.textContent)).toEqual(['today','tile','week','month','streak']);
      await act(async () => button('delete', sheet()).click());
      expect(remove).not.toHaveBeenCalled();
      await act(async () => button('delete for good?', sheet()).click());
      expect(remove).toHaveBeenLastCalledWith(id);
      expect(sheet()).toBeNull();
      remove.mockClear();
    }
  });
  it('adds one to a small goal by a tap, even faster than the store answers', async () => {
    const progress = vi.fn(), day = getToday();
    const glasses: Habit = {...habits[0], approach:'goal', goalType:'quantity', goalTarget:8, goalUnit:'glasses', currentProgress:{[day]:2}};
    await act(async () => root.render(<HabitsScreen embedded habits={[glasses]} currentDate={day} onUpdateGoalProgress={progress}/>));
    const drop = card('daily').querySelector<HTMLButtonElement>('.fd-drop')!;
    expect(card('daily').textContent).toContain('6 glasses to go');
    await act(async () => { drop.click(); drop.click(); });
    expect(progress.mock.calls).toEqual([['daily',day,3],['daily',day,4]]);
  });
  it('asks for a number when the goal is too big for taps', async () => {
    const progress = vi.fn(), day = getToday();
    const steps: Habit = {...habits[0], approach:'goal', goalType:'quantity', goalTarget:8000, currentProgress:{[day]:2000}};
    await act(async () => root.render(<HabitsScreen embedded habits={[steps]} currentDate={day} onUpdateGoalProgress={progress}/>));
    await act(async () => card('daily').querySelector<HTMLButtonElement>('.fd-drop')!.click());
    expect(progress).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.value).toBe('2000');
  });
  it('cannot mark future days, rest days and automatic habits', async () => {
    const day = getToday();
    const steps: Habit = {...habits[0], id:'steps', approach:'goal', goalType:'quantity', goalTarget:10, healthConnect:{metric:'steps',sinceDate:day}};
    const rest: Habit = {...habits[0], id:'rest', schedule:[{from:'2025-01-01',repeat:{type:'monthly',days:[Number(day.slice(8)) === 1 ? 2 : 1]}}]};
    const isLocked = (id: string) => card(id).querySelector<HTMLButtonElement>('.fd-drop')!.disabled;
    const screen = (date: string) => <HabitsScreen embedded habits={[habits[0],steps,rest]} currentDate={date} onToggleHabit={vi.fn()} onUpdateGoalProgress={vi.fn()}/>;
    await act(async () => root.render(screen(day)));
    expect(['daily','rest'].map(isLocked)).toEqual([false,true]);
    expect(card('steps').querySelector('.fd-walk')?.getAttribute('aria-label')).toBe(`${steps.title}: 0 of 10`);
    expect(card('steps').querySelector('.fd-drop')).toBeNull();
    expect(card('steps').textContent).toContain('waiting for data');
    expect(card('rest').textContent).toContain('rest day');
    await act(async () => root.render(screen(getTomorrow())));
    expect(isLocked('daily')).toBe(true);
  });
  it('puts the days of a challenge into the corner of the walk and leaves out the steps to go', async () => {
    const day = getToday();
    const walk: Habit = {...habits[0], startDate:getYesterday(), approach:'goal', goalType:'quantity', goalTarget:10000, goalUnit:'steps',
      completedOn:[getYesterday()], currentProgress:{[getYesterday()]:12000,[day]:6342}, challengeMode:true, challengeDays:30, healthConnect:{metric:'steps',sinceDate:getYesterday()}};
    await act(async () => root.render(<HabitsScreen embedded habits={[walk]} currentDate={day}/>));
    expect(card('daily').querySelector('.fd-flame')?.textContent).toBe('🔥 day 2/30');
    expect(card('daily').textContent).toContain('6,342 of 10,000 steps');
    expect(card('daily').textContent).not.toContain('to go');
    await act(async () => root.render(<HabitsScreen embedded habits={[{...walk, currentProgress:{[day]:0}}]} currentDate={day}/>));
    expect(card('daily').textContent).not.toContain('to go');
    await act(async () => root.render(<HabitsScreen embedded habits={[{...walk, currentProgress:{}}]} currentDate={day}/>));
    expect(card('daily').textContent).toContain('waiting for data');
  });
  it('draws the way of a challenge and offers to go on after it', async () => {
    const update = vi.fn(async () => {}), day = getToday();
    saveHabitDisplays('test', { daily: { view: 'Challenge', weeks: 1 } });
    const run: Habit = {...habits[0], startDate:getYesterday(), completedOn:[getYesterday()], challengeMode:true, challengeDays:2};
    const screen = (habit: Habit) => <HabitsScreen embedded habits={[habit]} currentDate={day} onToggleHabit={vi.fn()} onUpdateHabit={update}/>;
    await act(async () => root.render(screen(run)));
    expect(card('daily').querySelector('.fd-path')?.getAttribute('aria-label')).toBe('1 of 2 days, today still open');
    expect(card('daily').querySelector('.fd-way-day.is-open button')?.getAttribute('aria-label')).toContain('mark as completed');
    expect(card('daily').querySelector('[aria-expanded]')).toBeNull();
    expect(card('daily').querySelector('.fd-path .is-goal')?.textContent).toBe('2');
    await act(async () => root.render(screen({...run, completedOn:[getYesterday(),day]})));
    expect(card('daily').textContent).toContain('2-day challenge completed!');
    expect(button('extend', card('daily'))).toBeDefined();
    await act(async () => root.render(screen({...run, challengeMode:false})));
    expect(card('daily').querySelector('[data-habit-view]')?.getAttribute('data-habit-view')).toBe('Today');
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
    expect(card('daily').textContent).toContain('🔥 day 1/30');
    expect(card('avoid').textContent).toContain('no worries');
    expect(card('avoid').textContent).toContain('🔥 day 2/30');
    expect(host.textContent).not.toContain('of 30 days');
    expect(card('avoid-yesterday').textContent).not.toContain('no worries');
    saveHabitDisplays('test', { avoid: { view: 'Challenge', weeks: 1 } });
    await act(async () => root.render(<HabitsScreen key="challenge" embedded habits={sample} currentDate={getToday()}/>));
    expect(card('avoid').querySelector('.fd-path')?.getAttribute('aria-label')).toBe('1 of 30 days, slip today');
    expect(card('avoid').textContent).not.toContain('no worries');
  });
  it('keeps legacy global view and the saved layout independent', async () => {
    setUnifiedHomeEnabled(false);
    expect(unifiedHomeEnabled()).toBe(false);
    expect(readHabitDisplays('other')).toEqual({});
    localStorage.setItem('habitsView','Overall');
    await act(async () => root.render(<HabitsScreen habits={habits}/>));
    expect(card('daily').querySelectorAll('[title]').length).toBeGreaterThan(27);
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
    it('keeps the sheet open while correcting this or a previous week',async()=>{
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
            await open('avoid',container);
            expect(dialog().querySelectorAll('[data-weekly-date]')).toHaveLength(7);
            expect(slipButton(dialog())?.title).toBe('mark slip');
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
            await open('avoid',container);
            await act(async()=>document.querySelector<HTMLButtonElement>('[data-weekly-date="2026-01-06"] button')!.click());
            expect(document.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.value).toBe('3');
            await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()==='save')!.click());
            expect(progress).toHaveBeenCalledWith('avoid',history,3);
            expect(document.querySelector('[role="dialog"][aria-label="avoid goal"]')).not.toBeNull();
            expect(readHabitDisplays('test').avoid.view).toBe('Streak');
        }finally{act(()=>app.unmount());container.remove();localStorage.clear();}
    });
    it('has a slip button and a flame with the streak on a challenge and on today',async()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        const container=document.createElement('div');document.body.append(container);const app=createRoot(container);
        const date=getToday();
        const avoid:Habit={...habits[0],id:'avoid',title:'avoid habit',type:'avoid',startDate:getYesterday(),challengeMode:true,challengeDays:30};
        const toggle=vi.fn();
        const render=(habit:Habit,view:'Challenge'|'Today'='Challenge')=>act(async()=>app.render(<HabitCard habit={habit} display={{view,weeks:1}} date={date} isExpanded={false} onToggleExpanded={vi.fn()} onToggle={toggle}/>));
        const slip=()=>slipButton(container)!;
        try{
            await render(avoid);
            expect(container.querySelector('.fd-flame')?.getAttribute('aria-label')).toBe('day 2 of 30');
            expect(container.querySelector('.fd-drop')).toBeNull();
            expect(slip().getAttribute('aria-pressed')).toBe('false');
            expect(slip().title).toBe('mark slip');
            // The button is today on the way, there is no other one and nothing to fold.
            expect(slip().closest('.fd-way-day')).not.toBeNull();
            expect(container.querySelector('.fd-slip, .fd-pill, [aria-expanded]')).toBeNull();
            const calm=slip().innerHTML;
            expect(slip().textContent).toBe('');
            await act(async()=>slip().click());
            expect(toggle).toHaveBeenCalledWith('avoid',date);
            await render({...avoid,completedOn:[date]});
            expect(slip().getAttribute('aria-pressed')).toBe('true');
            expect(slip().title).toBe('unmark slip');
            // The mark on the button is another one.
            expect(slip().innerHTML).not.toBe(calm);
            // The run goes on until the end of the day of the slip.
            expect(container.querySelector('.fd-flame')?.textContent).toContain('2');
            // Tomorrow starts over and has nothing to mark yet.
            await act(async()=>app.render(<HabitCard habit={{...avoid,resetChallengeOnFailure:true,completedOn:[date]}} display={{view:'Challenge',weeks:1}} date={getTomorrow()} onToggle={toggle}/>));
            expect(container.querySelector('.fd-flame')?.getAttribute('aria-label')).toBe('day 1 of 30');
            expect(container.querySelector('.fd-path .is-walked')).toBeNull();
            expect(container.querySelector('.fd-way-day.is-ahead')).not.toBeNull();
            expect(container.querySelector('.fd-way button')).toBeNull();
            await render(avoid,'Today');
            expect(slip().title).toBe('mark slip');
            expect(container.querySelector('.fd-flame')).not.toBeNull();
            expect(container.querySelector('.fd-drop')).toBeNull();
            for (const view of ['Tile','Weekly','Overall','Streak'] as const) {
                await act(async()=>app.render(<HabitCard habit={{...avoid,completedOn:[date]}} display={{view,weeks:1}} date={date} onToggleExpanded={vi.fn()} onToggle={toggle}/>));
                if (view!=='Streak') expect(slip().title).toBe('unmark slip');
                expect(container.textContent).toContain({Tile:'🔥 day2/30',Streak:'day2/30'}[view as string]??'🔥 day 2/30');
                expect(container.textContent?.includes('🔥')).toBe(view!=='Streak');
            }
        }finally{act(()=>app.unmount());container.remove();}
    });
    it('shows the streak as a square, marks and unmarks a slip and changes back',async()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        localStorage.clear();
        const container=document.createElement('div');document.body.append(container);const app=createRoot(container);
        const date=getToday();
        const avoid:Habit={...habits[0],id:'avoid',title:'avoid habit',type:'avoid',startDate:getYesterday()};
        const doHabit={...habits[0],id:'do'};
        const toggle=vi.fn();
        const render=(h:Habit)=> <HabitsScreen embedded habits={[h,doHabit]} currentDate={date} onToggleHabit={toggle} renderMixedItems={items=><MixedHomeList items={items} allIds={['habit:avoid','habit:do']} userId="test"/>}/>;
        const home=(id:string)=>container.querySelector<HTMLElement>('[data-home-id="habit:'+id+'"]')!;
        const count=()=>container.querySelector('[data-streak-count]')?.textContent;
        try{
            await act(async()=>app.render(render(avoid)));
            await open('avoid',container);
            await act(async()=>button('streak',sheet()).click());
            expect(readHabitDisplays('test').avoid.view).toBe('Streak');
            expect(count()).toBe('2');
            // A square without a neighbour takes the whole row.
            expect(home('avoid').dataset.homeSize).toBe('full');
            await act(async()=>slipButton(sheet())!.click());
            expect(toggle).toHaveBeenCalledWith('avoid',date);
            await act(async()=>app.render(render({...avoid,completedOn:[date]})));
            expect(count()).toBe('2');
            expect(slipButton(sheet())?.title).toBe('unmark slip');
            await act(async()=>button('today',sheet()).click());
            expect(count()).toBeUndefined();
            await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
            expect(sheet()).toBeNull();
            await open('do',container);
            await act(async()=>button('tile',sheet()).click());
            await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
            await open('avoid',container);
            await act(async()=>button('tile',sheet()).click());
            expect([home('avoid'),home('do')].map(el=>el.dataset.homeSize)).toEqual(['square','square']);
        }finally{act(()=>app.unmount());container.remove();localStorage.clear();}
    });
});
