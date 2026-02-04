/**
 * Утилита для сохранения и восстановления позиции скролла между экранами
 */

import React from 'react';
import { logger } from './logger';

export interface ScrollPosition {
  scrollTop: number;
  scrollLeft?: number;
}

const SCROLL_POSITION_KEY = 'todolnik_scroll_positions';

/**
 * Сохраняет позицию скролла для конкретного view
 */
export const saveScrollPosition = (view: string, position: ScrollPosition): void => {
  try {
    const saved = sessionStorage.getItem(SCROLL_POSITION_KEY);
    const positions = saved ? JSON.parse(saved) : {};
    positions[view] = position;
    sessionStorage.setItem(SCROLL_POSITION_KEY, JSON.stringify(positions));
    // Log only non-zero positions to avoid spam
    if (position.scrollTop > 0) {
      logger.debug(`saveScrollPosition: Saved for ${view}`, position, 'scrollPosition');
    }
  } catch (e) {
    logger.error('Failed to save scroll position', e, 'scrollPosition');
  }
};

/**
 * Получает сохранённую позицию скролла для view
 */
export const getScrollPosition = (view: string): ScrollPosition | null => {
  try {
    const saved = sessionStorage.getItem(SCROLL_POSITION_KEY);
    if (!saved) {
      logger.debug(`getScrollPosition: No saved data for ${view}`, undefined, 'scrollPosition');
      return null;
    }
    const positions = JSON.parse(saved);
    const position = positions[view] || null;
    if (position) {
      logger.debug(`getScrollPosition: Found position for ${view}`, position, 'scrollPosition');
    } else {
      logger.debug(`getScrollPosition: No position found for ${view}`, Object.keys(positions), 'scrollPosition');
    }
    return position;
  } catch (e) {
    logger.error('Failed to get scroll position', e, 'scrollPosition');
    return null;
  }
};

/**
 * Очищает сохранённую позицию для view
 */
export const clearScrollPosition = (view: string): void => {
  try {
    const saved = sessionStorage.getItem(SCROLL_POSITION_KEY);
    if (!saved) return;
    const positions = JSON.parse(saved);
    delete positions[view];
    sessionStorage.setItem(SCROLL_POSITION_KEY, JSON.stringify(positions));
  } catch (e) {
    logger.error('Failed to clear scroll position', e, 'scrollPosition');
  }
};

/**
 * Хук для управления позицией скролла элемента
 */
export const useScrollPosition = (
  elementRef: React.RefObject<HTMLElement>,
  view: string,
  enabled: boolean = true
) => {
  React.useEffect(() => {
    if (!enabled || !elementRef.current) return;

    const element = elementRef.current;

    // Восстанавливаем позицию при монтировании
    const savedPosition = getScrollPosition(view);
    if (savedPosition) {
      // Небольшая задержка, чтобы контент успел отрендериться
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (elementRef.current) {
            elementRef.current.scrollTop = savedPosition.scrollTop;
            if (savedPosition.scrollLeft !== undefined) {
              elementRef.current.scrollLeft = savedPosition.scrollLeft;
            }
          }
        });
      });
    }

    // Сохраняем позицию при скролле (с debounce)
    let scrollTimeout: number | null = null;
    const handleScroll = () => {
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout);
      }
      scrollTimeout = window.setTimeout(() => {
        if (elementRef.current) {
          saveScrollPosition(view, {
            scrollTop: elementRef.current.scrollTop,
            scrollLeft: elementRef.current.scrollLeft || 0,
          });
        }
      }, 100); // Debounce 100ms
    };

    element.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      element.removeEventListener('scroll', handleScroll);
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout);
      }
    };
  }, [elementRef, view, enabled]);
};

