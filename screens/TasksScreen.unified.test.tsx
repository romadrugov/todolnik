import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TasksScreen from './TasksScreen';
import HabitsScreen from './HabitsScreen';
import { getToday, getTomorrow } from '../utils/dateUtils';
import type { Habit, List, Task } from '../types';
const today = getToday();
const list: List = {id:'list',name:'work',color:'bg-purple-100',textColor:'text-purple-800',position:0};
const task: Task = {id:'task',title:'task',listId:list.id,dueDate:today,completedOn:[],position:0,repeat:null};
const habit: Habit = {id:'water',title:'water',type:'do',startDate:today,completedOn:[],dailyCount:2,approach:'yes_no',color:'bg-purple-100',textColor:'text-purple-800',challengeMode:false,position:0};
const store = {
    lists:[list], tasks:[task], habits:[habit], user:{id:'test'}, initialDataStatus:'ready',
    uiState:{expandedLists:{},hiddenCompletedLists:{}}, toggleTaskCompletion:vi.fn(),deleteTask:vi.fn(),skipTask:vi.fn(),updateListOrder:vi.fn(),updateTask:vi.fn(),updateSubtask:vi.fn(),toggleListExpanded:vi.fn(),setAllListsExpanded:vi.fn(),toggleHiddenCompleted:vi.fn()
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
const render = () => <TasksScreen onEditTask={vi.fn()} currentDate={today} setCurrentDate={vi.fn()} onAddTask={vi.fn()} onAddHabit={vi.fn()} navigateTo={vi.fn()} renderHabits={mix=><HabitsScreen embedded currentDate={today} habits={store.habits} renderMixedItems={mix}/>}/>;
it('counts tasks and habits equally, excludes future habits and moves finished list cards below open habits',async()=>{
    store.habits=[{...habit,completedOn:[today]}, {...habit,id:'future',startDate:getTomorrow()}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('0 / 1 tasks · 0 / 1 habits');
    expect(host.textContent).toContain('25%');
    store.tasks=[{...task,completedOn:[today]}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('1 / 1 tasks · 0 / 1 habits');
    expect(host.textContent).toContain('75%');
    expect(host.querySelector('[data-home-id="list:list"]')?.getAttribute('data-completed')).toBe('true');
    store.habits=[{...habit,completedOn:[today,today]}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('all done!');
});
it('shows habit progress with no task lists',async()=>{
    store.lists=[];store.tasks=[];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain("today's progress");
    expect(host.textContent).toContain('0 / 1 habits');
    expect(host.textContent).not.toContain('0 / 0 tasks');
});

it('counts a current avoid habit until a slip is registered, without closing the habit', async()=>{
    const avoid: Habit = {...habit,id:'avoid',type:'avoid',dailyCount:undefined};
    store.tasks=[];store.lists=[];store.habits=[avoid];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('all done!');
    expect(host.querySelector('[data-home-id="habit:avoid"]')?.getAttribute('data-completed')).toBeNull();
    expect(host.querySelector('[aria-label="collapse habit details"]')).not.toBeNull();
    store.habits=[{...avoid,completedOn:[today]}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('0 / 1 habits');
    expect(host.textContent).toContain('0%');
    store.habits=[avoid];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('all done!');
});
it('counts a partial quantity goal and never displays 100% until actually completed',async()=>{
    store.tasks=[];store.lists=[];
    store.habits=[{...habit,approach:'goal',goalType:'quantity',goalTarget:10000,currentProgress:{[today]:9999}}];
    await act(async()=>root.render(render()));
    expect(host.textContent).toContain('99%');
    expect(host.textContent).not.toContain('all done!');
});
