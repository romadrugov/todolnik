import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';

const mockStore = vi.hoisted(() => ({
    user: {id:'test'} as {id:string} | null,
    isFetching:false, tasks:[], habits:[],
    toggleHabitCompletion:vi.fn(), updateGoalProgress:vi.fn(), deleteHabit:vi.fn(), updateHabitOrder:vi.fn(), updateHabit:vi.fn()
}));
vi.mock('./context/AppContext',()=>({useStore:()=>mockStore}));
vi.mock('./utils/logger',()=>({logger:{debug:vi.fn(),warn:vi.fn(),error:vi.fn(),info:vi.fn()}}));
vi.mock('./components/Header',()=>({default:()=>null}));
vi.mock('./components/BottomNav',()=>({default:()=>null}));
vi.mock('./screens/TasksScreen',()=>({default:({navigateTo,onAddHabit}:any)=><div data-screen="home"><button onClick={()=>navigateTo('lists')}>lists</button><button onClick={()=>navigateTo('profile')}>profile</button>{onAddHabit && <button onClick={onAddHabit}>habit</button>}</div>}));
vi.mock('./screens/ListsScreen',()=>({default:({onBack}:any)=><div data-screen="lists"><button onClick={onBack}>home</button></div>}));
vi.mock('./screens/HabitsScreen',()=>({default:()=> <div data-screen="habits"/>}));
vi.mock('./screens/AddTaskScreen',()=>({default:()=> <div data-screen="task-editor"/>}));
vi.mock('./screens/AddHabitScreen',()=>({default:({onDone}:any)=><div data-screen="habit-editor"><button onClick={onDone}>done</button></div>}));
vi.mock('./screens/ProfileScreen',()=>({default:()=> <div data-screen="profile"/>}));
vi.mock('./screens/ListDetailScreen',()=>({default:()=>null}));
vi.mock('./screens/EditSubtaskScreen',()=>({default:()=>null}));
vi.mock('./screens/WelcomeScreen',()=>({default:()=> <div data-screen="login"/>}));
vi.mock('./landing/LandingScreen',()=>({default:()=>null}));

let host:HTMLDivElement, root:Root;
beforeEach(()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    localStorage.clear();sessionStorage.clear();
    window.history.replaceState(null,'','/');
    mockStore.user={id:'test'};mockStore.isFetching=false;
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.useRealTimers();});
const screen=()=>host.querySelector<HTMLElement>('[data-screen]')?.dataset.screen;
const start=async (path:string,state:any=null)=>{
    window.history.replaceState(state,'',path);
    await act(async()=>root.render(<App/>));
};
const click=async(text:string)=>{
    const button=[...host.querySelectorAll('button')].find(b=>b.textContent===text)!;
    await act(async()=>button.click());
};
const pop=async(path:string,state:any=null)=>{
    window.history.replaceState(state,'',path);
    await act(async()=>window.dispatchEvent(new PopStateEvent('popstate',{state})));
};
it.each(['/', '/#tasks','/#habits','/#today','/#addHabit','/#habitStats'])('canonicalizes %s on startup',async(path)=>{
    localStorage.setItem('lastView','profile');
    await start(path,{view:'habits'});
    expect(screen()).toBe('home');
    expect(window.location.hash).toBe('');
    expect(window.history.state.view).toBe('tasks');
    expect(localStorage.getItem('lastView')).toBe('tasks');
});
it('uses clean home URL when closing lists or habit editor',async()=>{
    await start('/');
    await click('lists');
    expect(screen()).toBe('lists');
    expect(window.location.hash).toBe('#lists');
    await click('home');
    expect(screen()).toBe('home');
    expect(window.location.hash).toBe('');
    await click('habit');
    expect(screen()).toBe('habit-editor');
    expect(window.location.hash).toBe('#addHabit');
    await click('done');
    expect(screen()).toBe('home');
    expect(window.location.hash).toBe('');
});
it('normalizes previous history entries and hash changes even on the same screen',async()=>{
    await start('/');
    await pop('/#profile',{view:'profile'});
    expect(screen()).toBe('profile');
    await pop('/#habits',{view:'habits'});
    expect(screen()).toBe('home');
    expect(window.location.hash).toBe('');
    expect(window.history.state.view).toBe('tasks');
    await pop('/#tasks',{view:'tasks'});
    expect(window.location.hash).toBe('');
    window.history.replaceState(null,'','/#habits');
    await act(async()=>window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(window.location.hash).toBe('');
    expect(screen()).toBe('home');
    await pop('/',{view:'profile'});
    expect(screen()).toBe('home');
    expect(window.history.state.view).toBe('tasks');
});
it('preserves split layout routes when explicitly enabled',async()=>{
    localStorage.setItem('todolnik.unifiedHome','false');
    await start('/#habits');
    expect(screen()).toBe('habits');
    expect(window.location.hash).toBe('#habits');
    await pop('/#tasks',{view:'tasks'});
    expect(screen()).toBe('home');
    expect(window.location.hash).toBe('#tasks');
});
it('does not strip OAuth credentials before the auth hook has processed them',async()=>{
    vi.useFakeTimers();
    mockStore.isFetching=true;mockStore.user=null;
    await start('/#tasks#access_token=example');
    expect(window.location.hash).toContain('access_token=example');
    await act(async()=>vi.advanceTimersByTime(100));
    expect(window.location.hash).toContain('access_token=example');
    window.history.replaceState({},'','/');
    mockStore.user={id:'test'};mockStore.isFetching=false;
    await act(async()=>vi.advanceTimersByTime(250));
    await act(async()=>root.render(<App/>));
    expect(window.location.hash).toBe('');
    expect(window.history.state.view).toBe('tasks');
    expect(screen()).toBe('home');
});
it('keeps the current screen mounted behind the editor window on desktop only',async()=>{
    await start('/');
    await click('habit');
    expect(host.querySelector('[data-screen="home"]')).toBeNull();
    await click('done');
    const listeners=new Set<()=>void>();
    const media={matches:true,addEventListener:(_:string,f:()=>void)=>listeners.add(f),removeEventListener:(_:string,f:()=>void)=>listeners.delete(f)};
    vi.stubGlobal('matchMedia',()=>media);
    try {
        await act(async()=>root.unmount());root=createRoot(host);
        await start('/');
        const home=host.querySelector('[data-screen="home"]');
        await click('habit');
        const editor=host.querySelector('[data-screen="habit-editor"]');
        expect(editor).not.toBeNull();
        expect(host.querySelector('[data-screen="home"]')).toBe(home);
        expect(home!.closest('[inert]')).not.toBeNull();
        media.matches=false;
        await act(async()=>listeners.forEach(f=>f()));
        expect(host.querySelector('[data-screen="home"]')).toBeNull();
        expect(host.querySelector('[data-screen="habit-editor"]')).toBe(editor);
        await click('done');
        expect(host.querySelector('[inert]')).toBeNull();
    } finally { await act(async()=>root.unmount());root=createRoot(host);vi.unstubAllGlobals(); }
});
it('keeps settings open after a reload',async()=>{
    const state={view:'profile',editorBase:'tasks',settingsSection:'about'};
    mockStore.user=null;mockStore.isFetching=true;
    await start('/#profile',state);
    mockStore.user={id:'test'};mockStore.isFetching=false;
    await act(async()=>root.render(<App/>));
    expect(host.querySelector('[data-screen="profile"]')).not.toBeNull();
    expect(window.history.state.settingsSection).toBe('about');
});
