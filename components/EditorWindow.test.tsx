import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EditorWindow from './EditorWindow';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = async (windowed: boolean, nested = false, layer = false) => {
    const close = vi.fn(); const closeNested = vi.fn(() => nested);
    await act(async () => root.render(
        <EditorWindow windowed={windowed} label="new task" onRequestClose={close} closeNestedLayer={closeNested}>
            <input/>{layer && <div data-editor-layer/>}
        </EditorWindow>));
    return { close, closeNested };
};
const escape = () => act(async () => { host.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
const mouse = (target: Element, type: string) => act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true })); });

it('closes on Escape, but closes nested layers first', async () => {
    let calls = await render(true);
    await escape(); expect(calls.close).toHaveBeenCalledOnce();
    calls = await render(true, true);
    await escape(); expect(calls.closeNested).toHaveBeenCalledOnce(); expect(calls.close).not.toHaveBeenCalled();
    calls = await render(true, false, true);
    await escape(); expect(calls.close).not.toHaveBeenCalled();
});
it('closes on a backdrop click, but not when a selection drag ends there', async () => {
    const { close } = await render(true);
    const backdrop = host.firstElementChild!;
    await mouse(host.querySelector('input')!, 'mousedown'); await mouse(backdrop, 'click');
    expect(close).not.toHaveBeenCalled();
    await mouse(backdrop, 'mousedown'); await mouse(backdrop, 'click');
    expect(close).toHaveBeenCalledOnce();
});
it('stays a plain full screen on mobile', async () => {
    const { close } = await render(false);
    await escape();
    expect(close).not.toHaveBeenCalled();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
});
