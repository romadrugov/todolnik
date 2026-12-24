// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import DotEater from './DotEater';

it('has a dot for every item, eats one for each done and chases the ghost only after the last', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
    const render = (done: number) => act(async () => root.render(<DotEater done={done} total={14} value={done / 14} label="today" />));
    const count = (selector: string) => host.querySelectorAll(selector).length;
    await render(3);
    expect([count('.is-cherry'), count('.is-cherry.is-eaten')]).toEqual([1, 0]);
    expect([count('.fd-dots > i'), count('.is-eaten')]).toEqual([14, 3]);
    await render(14);
    expect([count('.is-eaten'), count('.fd-ghost')]).toEqual([14, 0]);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect([count('.fd-dots > i'), count('.fd-ghost')]).toEqual([0, 1]);
    await render(13);
    expect([count('.is-eaten'), count('.fd-ghost')]).toEqual([13, 0]);
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
});
