import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect } from 'vitest';
import InitialDataState from './InitialDataState';

describe('initial data feedback', () => {
    it('shows accessible loading and then a recoverable error rather than a false empty state', () => {
        (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const host = document.createElement('div');
        const root = createRoot(host);
        act(() => root.render(<InitialDataState status="loading"/>));
        expect(host.querySelector('[role="status"]')?.textContent).toContain('loading');
        expect(host.textContent).not.toContain('no habits');
        act(() => root.render(<InitialDataState status="error"/>));
        expect(host.querySelector('[role="alert"]')?.textContent).toContain('couldn’t load your data');
        expect(host.querySelector('button')?.textContent).toContain('try again');
        act(() => root.unmount());
    });
});
