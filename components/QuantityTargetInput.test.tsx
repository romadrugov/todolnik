import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import QuantityTargetInput from './QuantityTargetInput';

let host: HTMLDivElement;
let root: Root;
const input = () => host.querySelector<HTMLInputElement>('[aria-label="quantity target"]')!;
const button = (direction: 'increase' | 'decrease') => host.querySelector<HTMLButtonElement>(`[aria-label="${direction} quantity"]`)!;
const type = async (value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
};
function Harness({ initial = 1, max = 999999 }: { initial?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return <QuantityTargetInput value={value} max={max} onChange={setValue}/>;
}
describe('quantity target input', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  it('expands with digits and keeps fixed-sized step buttons', async () => {
    await act(async () => root.render(<Harness/>));
    expect(input().style.width).toContain('1ch');
    await type('123456');
    expect(input().value).toBe('123456');
    expect(input().style.width).toContain('6ch');
    expect(button('increase').classList.contains('shrink-0')).toBe(true);
    await act(async () => button('increase').click());
    expect(input().value).toBe('123457');
    await type('12');
    expect(input().style.width).toContain('2ch');
  });
  it('supports six-digit step goals and prevents values outside the bounds', async () => {
    await act(async () => root.render(<Harness initial={999998} max={999999}/>));
    await act(async () => button('increase').click());
    expect(input().value).toBe('999999');
    expect(button('increase').disabled).toBe(true);
    await type('1000000');
    expect(input().value).toBe('999999');
    await type('1');
    expect(button('decrease').disabled).toBe(true);
  });
  it('allows clearing and retyping without immediately inserting a 1', async () => {
    await act(async () => root.render(<Harness initial={10}/>));
    await type('');
    expect(input().value).toBe('');
    await type('34567');
    expect(input().value).toBe('34567');
  });
});
