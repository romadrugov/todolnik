import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TasksScreen from './TasksScreen';
import HabitsScreen from './HabitsScreen';
import { getToday, getTomorrow } from '../utils/dateUtils';
import { saveLocalSetting } from '../utils/appSettings';
import type { Habit, List, Task } from '../types';
const today = getToday();
const list: List = {id:'list',name:'work',color:'bg-purple-100',textColor:'text-purple-800',position:0};
const task: Task = {id:'task',title:'task',listId:list.id,dueDate:today,completedOn:[],position:0,repeat:null};
const habit: Habit = {id:'water',title:'water',type:'do',startDate:today,completedOn:[],dailyCount:2,approach:'yes_no',color:'bg-purple-100',textColor:'text-purple-800',challengeMode:false,position:0};
const store = {
    lists:[list], tasks:[task], habits:[habit], user:{id:'test'}, initialDataStatus:'ready',
    uiState:{hiddenSubtasks:{},expandedLists:{},hiddenCompletedLists:{}}, toggleTaskCompletion:vi.fn(),deleteTask:vi.fn(),skipTask:vi.fn(),updateListOrder:vi.fn(),updateTask:vi.fn(),updateSubtask:vi.fn(),toggleListExpanded:vi.fn(),setAllListsExpanded:vi.fn(),toggleHiddenCompleted:vi.fn(),
    getListRole:vi.fn(async()=>null),toggleSubtaskCompletion:vi.fn(),deleteSubtask:vi.fn(),updateSubtaskOrder:vi.fn(),addSubtask:vi.fn(),setSubtasksHidden:vi.fn()
};
vi.mock('../context/AppContext',()=>({useStore:()=>store}));
vi.mock('../components/TaskList',()=>({default:({list}: {list:List})=><div>{list.name}</div>}));
let host: HTMLDivElement, root:Root;
beforeEach(()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true; localStorage.clear();
    store.lists=[list];store.tasks=[task];store.habits=[habit];
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();localStorage.clear();});
const progress = () => host.querySelector('.fd-progress [role="progressbar"]')!;
const render = () => <TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={vi.fn()} onAddTask={vi.fn()} onAddHabit={vi.fn()} navigateTo={vi.fn()} renderHabits={mix=><HabitsScreen embedded currentDate={today} habits={store.habits} renderMixedItems={mix}/>}/>;
it('counts tasks and habits equally, excludes future habits and moves finished list cards below open habits',async()=>{
    store.habits=[{...habit,completedOn:[today]}, {...habit,id:'future',startDate:getTomorrow()}];
    await act(async()=>root.render(render()));
    expect(progress().getAttribute('aria-label')).toContain('0 / 1 tasks · 0 / 1 habits');
    expect(progress().getAttribute('aria-valuenow')).toBe('25');
    store.tasks=[{...task,completedOn:[today]}];
    await act(async()=>root.render(render()));
    expect(progress().getAttribute('aria-label')).toContain('1 / 1 tasks · 0 / 1 habits');
    expect(progress().getAttribute('aria-valuenow')).toBe('75');
    expect(host.querySelector('[data-home-id="list:list"]')?.getAttribute('data-completed')).toBe('true');
    store.habits=[{...habit,completedOn:[today,today]}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('all done!');
});
it('shows habit progress with no task lists',async()=>{
    store.lists=[];store.tasks=[];
    await act(async()=>root.render(render()));
    expect(progress().getAttribute('aria-label')).toContain("today's progress");
    expect(progress().getAttribute('aria-label')).toContain('0 / 1 habits');
    expect(progress().getAttribute('aria-label')).not.toContain('0 / 0 tasks');
});

it('leaves an avoid habit out of the progress of the day, also after a slip, and keeps its card open', async()=>{
    const avoid: Habit = {...habit,id:'avoid',type:'avoid',dailyCount:undefined};
    store.tasks=[{...task,completedOn:[today]}];
    for (const completedOn of [[], [today]]) {
        store.habits=[{...avoid,completedOn}];
        await act(async()=>root.render(render()));
        expect(host.textContent).toContain('all done!');
        expect(progress().getAttribute('aria-label')).not.toContain('habits');
        expect(host.querySelector('[data-home-id="habit:avoid"]')?.getAttribute('data-completed')).toBeNull();
    }
    store.tasks=[];store.lists=[];
    await act(async()=>root.render(render()));
    // Nothing to do on such a day: the card stays only as the way to the statistics.
    expect(host.querySelector('.fd-progress')?.textContent).toBe('free day');
    expect(host.querySelector('[data-home-id="habit:avoid"]')).not.toBeNull();
});
it('counts a partial quantity goal and never displays 100% until actually completed',async()=>{
    store.tasks=[];store.lists=[];
    store.habits=[{...habit,approach:'goal',goalType:'quantity',goalTarget:10000,currentProgress:{[today]:9999}}];
    await act(async()=>root.render(render()));
    expect(progress().getAttribute('aria-valuenow')).toBe('99');
    expect(host.textContent).not.toContain('all done!');
});

function gesture(type: string, x: number, y: number, touches = 1) {
    const e = new Event(type, {bubbles:true,cancelable:true});
    const t = {clientX:x,clientY:y};
    Object.defineProperties(e,{touches:{value:type==='touchend'||type==='touchcancel'?[]:Array(touches).fill(t)},changedTouches:{value:[t]}});
    return e;
}
it('changes day on the first deliberate swipe, including a slow swipe, and supports both directions', async()=>{
    vi.useFakeTimers();
    try {
        const change = vi.fn();
        const Screen = () => {
            const [date,setDate] = React.useState(today);
            return <TasksScreen onEditTask={vi.fn()} currentDate={date} setCurrentDate={d=>{change(d);setDate(d);}} onAddTask={vi.fn()} onAddHabit={vi.fn()} navigateTo={vi.fn()} renderHabits={mix=><HabitsScreen embedded currentDate={date} habits={store.habits} renderMixedItems={mix}/>}/>;
        };
        await act(async()=>root.render(<Screen/>));
        const scroll=host.querySelector<HTMLElement>('[data-home-scroll]')!;
        const swipe = async (from:number,to:number) => {
            await act(async()=>scroll.dispatchEvent(gesture('touchstart',from,100)));
            await act(async()=>scroll.dispatchEvent(gesture('touchmove',from+(to-from)*0.2,100)));
            await act(async()=>vi.advanceTimersByTime(650));
            await act(async()=>scroll.dispatchEvent(gesture('touchmove',to,100)));
            await act(async()=>scroll.dispatchEvent(gesture('touchend',to,100)));
            await act(async()=>vi.advanceTimersByTime(650));
        };
        await swipe(250,100);
        expect(change).toHaveBeenCalledTimes(1);
        expect(change).toHaveBeenLastCalledWith(getTomorrow());
        await swipe(100,250);
        expect(change).toHaveBeenCalledTimes(2);
        expect(change).toHaveBeenLastCalledWith(today);
        expect(scroll.style.transform).toBe('');
    } finally { vi.useRealTimers(); }
});
it('cancels partial swipe on touchcancel, vertical scroll, pinch, or an active reorder',async()=>{
    vi.useFakeTimers();
    try {
        const change=vi.fn();
        await act(async()=>root.render(<TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={change} onAddTask={vi.fn()} onAddHabit={vi.fn()} navigateTo={vi.fn()} renderHabits={mix=><HabitsScreen embedded currentDate={today} habits={store.habits} renderMixedItems={mix}/>}/>));
        const scroll=host.querySelector<HTMLElement>('[data-home-scroll]')!;
        await act(async()=>scroll.dispatchEvent(gesture('touchstart',250,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchmove',110,100)));
        expect(scroll.style.transform).not.toBe('');
        await act(async()=>scroll.dispatchEvent(gesture('touchcancel',110,100)));
        expect(scroll.style.transform).toBe('');
        await act(async()=>scroll.dispatchEvent(gesture('touchstart',250,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchmove',245,150)));
        await act(async()=>scroll.dispatchEvent(gesture('touchend',90,150)));
        await act(async()=>scroll.dispatchEvent(gesture('touchstart',250,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchmove',110,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchstart',110,100,2)));
        expect(scroll.style.transform).toBe('');
        await act(async()=>scroll.dispatchEvent(gesture('touchend',110,100)));
        const list=host.querySelector<HTMLElement>('[aria-label="today items"]')!;
        list.dataset.reordering='true';
        await act(async()=>scroll.dispatchEvent(gesture('touchstart',250,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchmove',100,100)));
        await act(async()=>scroll.dispatchEvent(gesture('touchend',100,100)));
        await act(async()=>vi.advanceTimersByTime(1000));
        expect(change).not.toHaveBeenCalled();
        expect(scroll.style.transform).toBe('');
    } finally { vi.useRealTimers(); }
});

it('desktop day navigation uses the same selected date and create actions', async()=>{
    const change=vi.fn(), addTask=vi.fn(), addHabit=vi.fn();
    await act(async()=>root.render(<TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={change} onAddTask={addTask} onAddHabit={addHabit} navigateTo={vi.fn()} renderHabits={mix=><HabitsScreen embedded currentDate={today} habits={store.habits} renderMixedItems={mix}/>}/>));
    await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="next day"]')!.click());
    expect(change).toHaveBeenCalledWith(getTomorrow());
    await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="create task or habit"]')!.click());
    const menu=host.querySelector('[aria-label="create item"]')!;
    await act(async()=>[...menu.querySelectorAll('button')].find(b=>b.textContent?.trim()==='habit')!.click());
    expect(addHabit).toHaveBeenCalledOnce();
    expect(addTask).not.toHaveBeenCalled();
});

it('opens the calendar in a sheet and keeps labeled lists action separate from the daily progress',async()=>{
    const navigate=vi.fn(), change=vi.fn();
    await act(async()=>root.render(<TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={change} onAddTask={vi.fn()} onAddHabit={vi.fn()} navigateTo={navigate} renderHabits={mix=><HabitsScreen embedded currentDate={today} habits={store.habits} renderMixedItems={mix}/>}/>));
    const lists=host.querySelector<HTMLButtonElement>('.desktop-lists-button')!;
    const dates=host.querySelector('.dashboard-date-options')!;
    expect(lists.textContent?.trim()).toBe('lists');
    expect(dates.contains(lists)).toBe(false);
    expect(host.querySelector('.dashboard-controls-panel')?.contains(lists)).toBe(false);
    expect(lists.previousElementSibling?.querySelector('.dashboard-create')).not.toBeNull();
    const other=Array.from(dates.querySelectorAll('button')).find(b=>b.textContent==='other')!;
    await act(async()=>other.click());
    const sheet=document.querySelector<HTMLElement>('[role=dialog][aria-label="choose a day"]')!;
    await act(async()=>sheet.querySelector<HTMLButtonElement>('.ed-calendar button:not([aria-pressed="true"])')!.click());
    expect(change).toHaveBeenCalledOnce();
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(progress()).not.toBeNull();
    await act(async()=>lists.click());
    expect(navigate).toHaveBeenCalledWith('lists');
});

it('groups the tasks of the day by the time of their reminder',async()=>{
    localStorage.setItem('todolnik.settings',JSON.stringify({values:{group:'time'}}));
    store.tasks=[{...task,reminder:'09:30'},{...task,id:'late',title:'late task',reminder:'19:00'},{...task,id:'any',title:'any task'}];
    await act(async()=>root.render(render()));
    expect([...host.querySelectorAll<HTMLElement>('[data-home-id]')].map(el=>el.dataset.homeId)).toEqual(['habit:water','time:morning','time:evening','time:any']);
    expect(host.querySelector('[data-home-id="time:evening"]')?.textContent).toContain('late task');
    await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="mark task as complete: late task"]')!.click());
    expect(store.toggleTaskCompletion.mock.calls.at(-1)?.slice(0,2)).toEqual(['late',today]);
});

it.each([true, false])('separate tabs: a finished list goes under the open one only while the move is on (%s)',async(doneLast)=>{
    saveLocalSetting('unified', false);
    saveLocalSetting('doneLast', doneLast);
    store.lists=[{...list,id:'done',name:'finished'},{...list,id:'open',name:'unfinished',position:1}];
    store.tasks=[{...task,id:'a',listId:'done',completedOn:[today]},{...task,id:'b',listId:'open'}];
    await act(async()=>root.render(<TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={vi.fn()} onAddTask={vi.fn()} navigateTo={vi.fn()}/>));
    expect([...host.querySelectorAll('[data-list-id]')].map(el=>el.getAttribute('data-list-id'))).toEqual(doneLast ? ['open','done'] : ['done','open']);
});

it('moves a task and a subtask to another day from the sheet',async()=>{
    localStorage.setItem('todolnik.settings',JSON.stringify({values:{group:'time'}}));
    store.updateTask=vi.fn().mockResolvedValue(undefined);
    store.updateSubtask=vi.fn().mockResolvedValue(undefined);
    store.tasks=[{...task,subtasks:[{id:'sub',title:'small step',completedOn:[],position:0}]}];
    const press=(root:ParentNode,name:string)=>act(async()=>[...root.querySelectorAll('button')].find(b=>b.textContent?.trim().startsWith(name))!.click());
    const open=(name:string)=>act(async()=>[...host.querySelectorAll<HTMLElement>('.fd-text')].find(el=>el.textContent?.includes(name))!.click());
    await act(async()=>root.render(render()));
    await open(task.title);
    await press(document.querySelector('[role=dialog]')!,'move');
    await press(document.querySelector('[role=dialog][aria-label="move task"]')!,'tomorrow');
    expect(store.updateTask).toHaveBeenCalledWith(expect.objectContaining({id:task.id,dueDate:getTomorrow()}));
    await open('small step');
    await press(document.querySelector('[role=dialog]')!,'move');
    await press(document.querySelector('[role=dialog][aria-label="move subtask"]')!,'tomorrow');
    expect(store.updateSubtask).toHaveBeenCalledWith(task.id,expect.objectContaining({id:'sub',dueDate:getTomorrow()}));
});
