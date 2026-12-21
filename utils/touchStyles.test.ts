import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import tailwindConfig from '../tailwind.config';

describe('touch-safe button styles', () => {
  it('applies hover utilities only for real hover-capable fine pointers', async () => {
    const result = await postcss([tailwindcss({
      ...tailwindConfig,
      safelist: [],
      content: [{raw: '<button class="bg-primary-light text-on-primary-light hover:bg-black/5 dark:hover:text-white active:opacity-95 focus-visible:ring-2"></button>'}],
    })]).process('@tailwind utilities;', {from: undefined});
    let hoverRules = 0;
    result.root.walkRules(rule => {
      if (!rule.selector.includes(':hover')) return;
      hoverRules++;
      let parent = rule.parent;
      let fineHover = false;
      while (parent) {
        if (parent.type === 'atrule' && parent.name === 'media' &&
            parent.params.includes('(hover: hover)') && parent.params.includes('(pointer: fine)')) fineHover = true;
        parent = parent.parent;
      }
      expect(fineHover).toBe(true);
    });
    expect(hoverRules).toBeGreaterThanOrEqual(2);
    expect(result.css).toContain(':active');
    expect(result.css).toContain(':focus-visible');
  });
});
