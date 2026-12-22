import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MixedHomeList from './MixedHomeList';
import { mergeHomeOrder, moveHomeItem, readHomeOrder } from '../utils/unifiedHome';
let host: HTMLDivElement, root: Root;
const ids = ['habit:a','list:b','habit:c','list:d'];
const render = (visible = ids) => <MixedHomeList items={visible.map(id => ({id,node:<div>{id}</div>}))} allIds={ids} userId="test"/>;
const card = (id: string) => host.querySelector<HTMLElement>('[data-home-id="'+id+'"]')!;
const order = () => [...host.querySelectorAll<HTMLElement>('[data-home-id]')].map(el=>el.dataset.homeId);
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); host=document.createElement('div'); document.body.append(host); root=createRoot(host);
});
afterEach(() => {act(()=>root.unmount());host.remove();vi.useRealTimers();vi.restoreAllMocks();});
it('keeps hidden cards in their slots and appends new ones', () => {
    expect(moveHomeItem(ids, ['habit:a','habit:c','list:d'], 'list:d','habit:a')).toEqual(['list:d','list:b','habit:a','habit:c']);
    expect(mergeHomeOrder(['list:d','habit:a','deleted'],ids)).toEqual(['list:d','habit:a','list:b','habit:c']);
});
it('supports desktop drag and preserves order across different dates', async () => {
    await act(async()=>root.render(render()));
    const event = (type:string) => { const e = new Event(type,{bubbles:true,cancelable:true}); Object.defineProperty(e,'dataTransfer',{value:{setData:vi.fn(),effectAllowed:'',dropEffect:''}});return e; };
    await act(async()=>card('list:d').dispatchEvent(event('dragstart')));
    await act(async()=>card('habit:a').dispatchEvent(event('dragover')));
    await act(async()=>card('habit:a').dispatchEvent(event('drop')));
    expect(order()).toEqual(['list:d','habit:a','list:b','habit:c']);
    await act(async()=>root.render(render(['habit:a','list:d'])));
    expect(order()).toEqual(['list:d','habit:a']);
    expect(readHomeOrder('test')).toEqual(['list:d','habit:a','list:b','habit:c']);
});
it('long press moves cards on touch, whereas normal scrolling does not', async () => {
    vi.useFakeTimers();
    await act(async()=>root.render(render()));
    const event = (type:string,x:number,y:number) => {
        const e = new Event(type, {bubbles:true,cancelable:true});
        Object.defineProperty(e,'touches',{value:type==='touchend'?[]:[{clientX:x,clientY:y}]}); return e;
    };
    const original = document.elementFromPoint;
    Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>card('list:b')});
    try{
        await act(async()=>card('habit:a').dispatchEvent(event('touchstart',10,10)));
        await act(async()=>card('habit:a').dispatchEvent(event('touchmove',10,40)));
        await act(async()=>vi.advanceTimersByTime(450));
        await act(async()=>card('habit:a').dispatchEvent(event('touchend',10,40)));
        expect(order()).toEqual(ids);
        await act(async()=>card('habit:a').dispatchEvent(event('touchstart',10,10)));
        await act(async()=>vi.advanceTimersByTime(450));
        expect(host.querySelector('[data-reordering=true]')).not.toBeNull();
        await act(async()=>card('habit:a').dispatchEvent(event('touchmove',10,50)));
        await act(async()=>card('habit:a').dispatchEvent(event('touchend',10,50)));
        expect(order()).toEqual(['list:b','habit:a','habit:c','list:d']);
    } finally { Object.defineProperty(document,'elementFromPoint',{configurable:true,value:original}); }
});

it('sorts completed cards after pending cards without rewriting saved order and prevents cross-group drags', async () => {
    const view = (completed: string[]) => <MixedHomeList items={ids.map(id=>({id, node:<div>{id}</div>,completed:completed.includes(id)}))} allIds={ids} userId="test"/>;
    await act(async()=>root.render(view(['habit:a','list:b'])));
    expect(order()).toEqual(['habit:c','list:d','habit:a','list:b']);
    await act(async()=>card('list:d').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true})));
    expect(order()).toEqual(['habit:c','list:d','habit:a','list:b']);
    expect(readHomeOrder('test')).toEqual([]);
    await act(async()=>card('list:d').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true})));
    expect(order()).toEqual(['list:d','habit:c','habit:a','list:b']);
    await act(async()=>root.render(view([])));
    expect(order()).toEqual(['habit:a','list:b','list:d','habit:c']);
});
