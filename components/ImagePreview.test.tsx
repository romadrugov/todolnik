import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ImagePreview from './ImagePreview';

let host: HTMLDivElement, root: Root;
const onClose = vi.fn();
const viewer = () => document.querySelector<HTMLElement>('[aria-label="photos"]')!;
const click = (label: string) => act(async () => viewer().querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    onClose.mockReset();
    window.history.replaceState({ view: 'tasks' }, '');
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const show = (images: unknown[]) => act(async () => root.render(<ImagePreview images={images as never} isOpen onClose={onClose} />));

it('reads photos in every form they were ever saved in and skips empty ones', async () => {
    await show(['https://x/1.jpg', '{"url":"https://x/2.jpg","caption":"two"}', { url: '{"url":"https://x/3.jpg"}', caption: 'three' }, { url: '' }, { url: 'https://x/4.jpg', caption: 'four' }]);
    expect([...viewer().querySelectorAll<HTMLImageElement>('.ph-slide img')].map(img => [img.src, img.alt])).toEqual([
        ['https://x/1.jpg', 'photo 1'], ['https://x/2.jpg', 'two'], ['https://x/3.jpg', 'three'], ['https://x/4.jpg', 'four']]);
});
it('goes through the photos and leaves no history entry behind', async () => {
    await show([{ url: 'https://x/1.jpg' }, { url: 'https://x/2.jpg', caption: 'two' }]);
    expect(window.history.state).toEqual({ view: 'tasks', imagePreviewOpen: true });
    await click('next photo');
    expect(viewer().textContent).toContain('2 of 2');
    expect(viewer().textContent).toContain('two');
    expect(viewer().querySelector('[aria-label="next photo"]')).toBeNull();
    await click('close');
    await act(async () => { await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce()); });
    expect(window.history.state).toEqual({ view: 'tasks' });
});
