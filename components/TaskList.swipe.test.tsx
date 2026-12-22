import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import TaskList from './TaskList';
import type { List, Task } from '../types';
const mockGetListRole = () => Promise.resolve(null);
vi.mock('../context/AppContext',()=>({useStore:()=>({user:{id:'test'},getListRole:mockGetListRole})}));
vi.mock('./TaskItem',()=>({default:({task}:{task:Task})=><div data-test-task={task.id}>{task.title}</div>}));
it('keeps the original touch target mounted when swipe animations start and end',async()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    const host=document.createElement('div');document.body.append(host);
    const root=createRoot(host);
    const list:List={id:'list',name:'list',color:'bg-purple-100',textColor:'text-purple-800',position:0};
    const task:Task={id:'task',title:'task',listId:list.id,dueDate:'2026-12-22',completedOn:[],position:0,repeat:null};
    const tasks=[task];
    const render=(isSwipeAnimating:boolean)=><TaskList list={list} tasks={tasks} currentDate="2026-12-22" isExpanded showCompleted onEditTask={vi.fn()} onToggleCompletion={vi.fn()} onDeleteTask={vi.fn()} onToggleExpanded={vi.fn()} onToggleShowCompleted={vi.fn()} isSwipeAnimating={isSwipeAnimating}/>;
    try {
        await act(async()=>root.render(render(false)));
        const original=host.querySelector('[data-test-task]');
        expect(original).not.toBeNull();
        await act(async()=>root.render(render(true)));
        expect(host.querySelector('[data-test-task]')).toBe(original);
        await act(async()=>root.render(render(false)));
        expect(host.querySelector('[data-test-task]')).toBe(original);
    } finally {act(()=>root.unmount());host.remove();}
});
