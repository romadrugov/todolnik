import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MixedHomeList from './MixedHomeList';
import { saveLocalSetting } from '../utils/appSettings';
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
    ids.forEach((id,i) => {
        Object.defineProperties(card(id), {offsetTop:{value:i*60},offsetHeight:{value:48},offsetLeft:{value:0}});
        card(id).getBoundingClientRect = () => ({left:0,top:i*60,width:300,height:48,right:300,bottom:i*60+48,x:0,y:i*60,toJSON(){}} as DOMRect);
    });
    await act(async()=>card('habit:a').dispatchEvent(event('touchstart',10,10)));
    await act(async()=>card('habit:a').dispatchEvent(event('touchmove',10,40)));
    await act(async()=>vi.advanceTimersByTime(450));
    await act(async()=>card('habit:a').dispatchEvent(event('touchend',10,40)));
    expect(order()).toEqual(ids);
    expect(card('habit:a').draggable).toBe(true);
    await act(async()=>card('habit:a').dispatchEvent(event('touchstart',10,10)));
    await act(async()=>vi.advanceTimersByTime(450));
    expect(card('habit:a').dataset.touchLifted).toBe('true');
    expect(card('habit:a').draggable).toBe(false);
    await act(async()=>card('habit:a').dispatchEvent(event('touchmove',20,100)));
    expect(card('habit:a').style.transform).toContain('translate3d(10px, 90px');
    expect(card('list:b').style.transform).toContain('-60px');
    expect(readHomeOrder('test')).toEqual([]);
    await act(async()=>card('habit:a').dispatchEvent(event('touchmove',20,170)));
    expect(card('habit:c').style.transform).toContain('-60px');
    await act(async()=>card('habit:a').dispatchEvent(event('touchmove',20,100)));
    expect(card('habit:c').style.transform).toBe('');
    await act(async()=>card('habit:a').dispatchEvent(event('touchend',20,100)));
    expect(order()).toEqual(['list:b','habit:a','habit:c','list:d']);
    expect(card('habit:a').style.transform).toBe('');
    expect(card('habit:a').draggable).toBe(true);
    expect(host.querySelector('[data-reordering]')).toBeNull();
    // Cancelled touch must never persist the preview.
    await act(async()=>card('habit:a').dispatchEvent(event('touchstart',10,10)));
    await act(async()=>vi.advanceTimersByTime(450));
    await act(async()=>card('habit:a').dispatchEvent(event('touchmove',10,230)));
    await act(async()=>card('habit:a').dispatchEvent(event('touchcancel',10,230)));
    expect(order()).toEqual(['list:b','habit:a','habit:c','list:d']);
    expect(host.querySelector('[data-touch-lifted]')).toBeNull();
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

it('keeps completed cards in place and lets them be reordered when the move is turned off', async () => {
    const view = (completed: string[]) => <MixedHomeList items={ids.map(id=>({id, node:<div>{id}</div>,completed:completed.includes(id)}))} allIds={ids} userId="test"/>;
    await act(async()=>root.render(view(['habit:a'])));
    expect(order()).toEqual(['list:b','habit:c','list:d','habit:a']);
    await act(async()=>saveLocalSetting('doneLast', false));
    expect(order()).toEqual(ids);
    await act(async()=>card('habit:a').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true})));
    expect(order()).toEqual(['list:b','habit:a','habit:c','list:d']);
    await act(async()=>saveLocalSetting('doneLast', true));
    expect(order()).toEqual(['list:b','habit:c','list:d','habit:a']);
});

it('previews a horizontal swap between square touch widgets and leaves full cards in their row',async()=>{
    vi.useFakeTimers();
    const sample=[{id:'habit:a',size:'square' as const,node:<button data-home-drag-surface="true">a</button>},{id:'habit:c',size:'square' as const,node:<button data-home-drag-surface="true">c</button>},{id:'list:b',node:<div>b</div>}];
    await act(async()=>root.render(<MixedHomeList items={sample} allIds={sample.map(i=>i.id)} userId="test"/>));
    const list=host.querySelector<HTMLElement>('[data-home-grid]')!;
    Object.defineProperty(list,'clientWidth',{value:312});
    const rects=[{id:'habit:a',x:0,y:0,w:150,h:150},{id:'habit:c',x:162,y:0,w:150,h:150},{id:'list:b',x:0,y:162,w:312,h:100}];
    for(const {id,x,y,w,h} of rects){
        Object.defineProperties(card(id),{offsetTop:{value:y},offsetLeft:{value:x},offsetWidth:{value:w},offsetHeight:{value:h}});
        card(id).getBoundingClientRect=()=>({left:x,top:y,right:x+w,bottom:y+h,width:w,height:h,x,y,toJSON(){}} as DOMRect);
    }
    const event=(type:string,x:number,y:number)=>{
        const e=new Event(type,{bubbles:true,cancelable:true});
        Object.defineProperty(e,'touches',{value:type==='touchend'?[]:[{clientX:x,clientY:y}]});return e;
    };
    const trigger=card('habit:a').querySelector('button')!;
    await act(async()=>trigger.dispatchEvent(event('touchstart',70,70)));
    await act(async()=>vi.advanceTimersByTime(450));
    expect(card('habit:a').dataset.touchLifted).toBe('true');
    await act(async()=>trigger.dispatchEvent(event('touchmove',220,70)));
    expect(card('habit:c').style.transform).toContain('-162px, 0px');
    expect(card('list:b').style.transform).toBe('');
    expect(readHomeOrder('test')).toEqual([]);
    await act(async()=>trigger.dispatchEvent(event('touchend',220,70)));
    expect(order()).toEqual(['habit:c','habit:a','list:b']);
});
