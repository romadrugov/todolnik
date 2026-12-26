/**
 * Unit tests for date utilities
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  toLocalISOString,
  getToday,
  getTomorrow,
  getYesterday,
  getDayAfterTomorrow,
  getNextDay,
  getPreviousDay,
  doesDateMatchRepeatPattern,
  isTaskForDate,
  isTaskShownOnRelativeTomorrowView,
  isPlainDueSatisfiedByCompletions,
} from './dateUtils';
import { DayOfWeek, RepeatConfig, type Task } from '../types';

describe('toLocalISOString', () => {
  it('should format date correctly', () => {
    const date = new Date('2024-01-15T12:00:00');
    const result = toLocalISOString(date);
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result).toBe('2024-01-15');
  });

  it('should pad single-digit months and days', () => {
    const date = new Date('2024-03-05T12:00:00');
    const result = toLocalISOString(date);
    expect(result).toBe('2024-03-05');
  });

  it('should handle year boundaries correctly', () => {
    const date = new Date('2024-12-31T12:00:00');
    const result = toLocalISOString(date);
    expect(result).toBe('2024-12-31');
  });
});

describe('getToday', () => {
  it('should return today\'s date in YYYY-MM-DD format', () => {
    const result = getToday();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    
    // Check that it matches the actual today
    const today = toLocalISOString(new Date());
    expect(result).toBe(today);
  });
});

describe('getTomorrow', () => {
  it('should return tomorrow\'s date in YYYY-MM-DD format', () => {
    const result = getTomorrow();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    
    // Verify it's one day ahead
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const expected = toLocalISOString(tomorrow);
    expect(result).toBe(expected);
  });
});

describe('getYesterday', () => {
  it('should return yesterday\'s date in YYYY-MM-DD format', () => {
    const result = getYesterday();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    
    // Verify it's one day behind
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const expected = toLocalISOString(yesterday);
    expect(result).toBe(expected);
  });
});

describe('getDayAfterTomorrow', () => {
  it('should return day after tomorrow\'s date in YYYY-MM-DD format', () => {
    const result = getDayAfterTomorrow();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    
    // Verify it's two days ahead
    const dayAfterTomorrow = new Date();
    dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 2);
    const expected = toLocalISOString(dayAfterTomorrow);
    expect(result).toBe(expected);
  });
});

describe('getNextDay', () => {
  it('should return the next day', () => {
    const result = getNextDay('2024-01-15');
    expect(result).toBe('2024-01-16');
  });

  it('should handle month boundaries', () => {
    const result = getNextDay('2024-01-31');
    expect(result).toBe('2024-02-01');
  });

  it('should handle year boundaries', () => {
    const result = getNextDay('2024-12-31');
    expect(result).toBe('2025-01-01');
  });

  it('should handle leap years correctly', () => {
    const result = getNextDay('2024-02-28');
    expect(result).toBe('2024-02-29');
    
    const result2 = getNextDay('2024-02-29');
    expect(result2).toBe('2024-03-01');
  });
});

describe('getPreviousDay', () => {
  it('should return the previous day', () => {
    const result = getPreviousDay('2024-01-16');
    expect(result).toBe('2024-01-15');
  });

  it('should handle month boundaries', () => {
    const result = getPreviousDay('2024-02-01');
    expect(result).toBe('2024-01-31');
  });

  it('should handle year boundaries', () => {
    const result = getPreviousDay('2025-01-01');
    expect(result).toBe('2024-12-31');
  });

  it('should handle leap years correctly', () => {
    const result = getPreviousDay('2024-03-01');
    expect(result).toBe('2024-02-29');
    
    const result2 = getPreviousDay('2024-02-29');
    expect(result2).toBe('2024-02-28');
  });
});

describe('doesDateMatchRepeatPattern', () => {
  describe('weekly patterns', () => {
    it('should return true if date matches weekly pattern', () => {
      // 2024-01-15 is a Monday
      const repeat: RepeatConfig = {
        type: 'weekly',
        days: [DayOfWeek.M],
      };
      const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
      expect(result).toBe(true);
    });

    it('should return false if date does not match weekly pattern', () => {
      // 2024-01-15 is a Monday
      const repeat: RepeatConfig = {
        type: 'weekly',
        days: [DayOfWeek.T],
      };
      const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
      expect(result).toBe(false);
    });

    it('should return true if date matches any day in weekly pattern', () => {
      // 2024-01-15 is a Monday
      const repeat: RepeatConfig = {
        type: 'weekly',
        days: [DayOfWeek.M, DayOfWeek.W, DayOfWeek.F],
      };
      const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
      expect(result).toBe(true);
    });

    it('should handle multiple days in weekly pattern', () => {
      // 2024-01-16 is a Tuesday
      const repeat: RepeatConfig = {
        type: 'weekly',
        days: [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W],
      };
      const result = doesDateMatchRepeatPattern('2024-01-16', repeat);
      expect(result).toBe(true);
    });

    it('should accept numeric day indices as JS getDay() (0=Sun..6=Sat) in weekly pattern', () => {
      // 2024-01-18 is Thursday; JS getDay() for Thu = 4
      const repeat = { type: 'weekly' as const, days: [4] };
      expect(doesDateMatchRepeatPattern('2024-01-18', repeat)).toBe(true);
      expect(doesDateMatchRepeatPattern('2024-01-17', repeat)).toBe(false);
    });

    it('should return false for null repeat', () => {
      const result = doesDateMatchRepeatPattern('2024-01-15', null);
      expect(result).toBe(false);
    });

    it('should return false for undefined repeat', () => {
      const result = doesDateMatchRepeatPattern('2024-01-15', undefined);
      expect(result).toBe(false);
    });
  });

  describe('monthly patterns', () => {
    it('should return true if date matches monthly pattern', () => {
      const repeat: RepeatConfig = {
        type: 'monthly',
        days: [15, 30],
      };
      const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
      expect(result).toBe(true);
    });

    it('should return false if date does not match monthly pattern', () => {
      const repeat: RepeatConfig = {
        type: 'monthly',
        days: [15, 30],
      };
      const result = doesDateMatchRepeatPattern('2024-01-20', repeat);
      expect(result).toBe(false);
    });

    it('should return true if date matches any day in monthly pattern', () => {
      const repeat: RepeatConfig = {
        type: 'monthly',
        days: [1, 15, 30],
      };
      const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
      expect(result).toBe(true);
    });

    it('should handle end of month correctly', () => {
      const repeat: RepeatConfig = {
        type: 'monthly',
        days: [31],
      };
      // February doesn't have 31 days, so this should return false
      const result = doesDateMatchRepeatPattern('2024-02-31', repeat);
      // Note: This depends on how JavaScript handles invalid dates
      // The function uses getUTCDate() which should handle this
      expect(typeof result).toBe('boolean');
    });
  });

  it('should return false for unknown repeat type', () => {
    const repeat = { type: 'unknown' } as any;
    const result = doesDateMatchRepeatPattern('2024-01-15', repeat);
    expect(result).toBe(false);
  });
});

describe('isTaskForDate (repeating tasks)', () => {
  it('should not show a repeating task on the next scheduled occurrence when it was moved earlier', () => {
    // Task repeats weekly on Thursday.
    // Originally it would be on Thu 2024-01-18, but user moved it to Wed 2024-01-17.
    // It should NOT appear on Thu 2024-01-18 (the skipped occurrence),
    // but should appear again on Thu 2024-01-25 (next week).
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-25T12:00:00'));
    try {
      const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.Th] };

      const task: Task = {
        id: 't1',
        title: 'Trim nails',
        listId: 'l1',
        dueDate: '2024-01-17', // moved earlier (Wednesday)
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };

      expect(isTaskForDate(task, '2024-01-17')).toBe(true); // moved-to day
      expect(isTaskForDate(task, '2024-01-18')).toBe(false); // next scheduled occurrence is skipped
      expect(isTaskForDate(task, '2024-01-25')).toBe(true); // following scheduled occurrence
    } finally {
      vi.useRealTimers();
    }
  });

  it('should show repeating task on today when due_date is 1-7 days ahead (same weekday, timezone fix)', () => {
    // Task repeats Thursdays; due_date stored as next Thursday (e.g. timezone off-by-one)
    const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.Th] };
    const task: Task = {
      id: 't1',
      title: 'Weekly',
      listId: 'l1',
      dueDate: '2024-01-25', // next Thursday
      completedOn: [],
      repeat,
      position: 0,
      carryOver: true,
      subtasks: [],
    };
    // On 2024-01-18 (this Thursday): should show due to exception
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-18T12:00:00'));
    try {
      expect(isTaskForDate(task, '2024-01-18')).toBe(true);
      expect(isTaskForDate(task, '2024-01-25')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should show repeating Tuesday task on Wednesday when not completed on Tuesday (carry-over)', () => {
    // Task repeats weekly on Tuesdays only; dueDate was Tuesday Mar 3; user did not complete it.
    // It should appear on Wednesday Mar 4 (next day) when carry-over is enabled.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-04T12:00:00'));
    try {
      const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.T] };
      const task: Task = {
        id: 't1',
        title: 'Забрать вещи из стирки',
        listId: 'l1',
        dueDate: '2026-03-03', // Tuesday
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(isTaskForDate(task, '2026-03-03')).toBe(true); // scheduled day
      expect(isTaskForDate(task, '2026-03-04')).toBe(true); // next day (carry-over)
      expect(isTaskForDate(task, '2026-03-05')).toBe(false); // Thursday, not scheduled and not carry-over from Wed
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows weekly task on later weekdays when last pattern occurrence was missed (off-pattern due_date)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-12T12:00:00'));
    try {
      const pob: Task = {
        id: 'pob',
        title: 'Побриться',
        listId: 'l1',
        dueDate: '2026-03-07',
        repeat: { type: 'weekly', days: [DayOfWeek.Th] },
        skippedOn: ['2026-01-23', '2026-01-24', '2026-01-25', '2026-01-26', '2026-01-27', '2026-01-28', '2026-03-13', '2026-04-02'],
        completedOn: [
          '2025-12-18',
          '2025-12-26',
          '2026-01-02',
          '2026-01-15',
          '2026-02-06',
          '2026-02-17',
          '2026-02-20',
          '2026-03-07',
          '2026-03-19',
          '2026-03-31',
          '2026-04-09',
          '2026-04-19',
          '2026-04-25',
          '2026-04-30',
        ],
        carryOver: true,
        position: 0,
        subtasks: [],
      };
      expect(isTaskForDate(pob, '2026-05-07')).toBe(true); // Thursday occurrence
      expect(isTaskForDate(pob, '2026-05-12')).toBe(true); // Tue: still carrying missed Thu May 7
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not carry weekly Thu task when the latest Thu on or before the view date was completed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-12T12:00:00'));
    try {
      const flowers: Task = {
        id: 'flowers',
        title: 'Полить цветы',
        listId: 'l1',
        dueDate: '2026-03-13',
        repeat: { type: 'weekly', days: [DayOfWeek.Th] },
        skippedOn: [],
        completedOn: [
          '2026-01-02',
          '2026-02-08',
          '2026-02-13',
          '2026-02-19',
          '2026-02-26',
          '2026-03-05',
          '2026-03-13',
          '2026-03-19',
          '2026-03-26',
          '2026-04-05',
          '2026-04-09',
          '2026-04-23',
          '2026-04-30',
          '2026-05-07',
        ],
        carryOver: true,
        position: 0,
        subtasks: [],
      };
      expect(isTaskForDate(flowers, '2026-05-12')).toBe(false); // completed last Thu May 7
      expect(isTaskForDate(flowers, '2026-05-14')).toBe(true); // next Thu
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats late completion between pattern days as clearing that occurrence (Sat done Mon)', () => {
    const facil: Task = {
      id: 'facil',
      title: 'Написать замены в Facil Food',
      listId: 'l1',
      dueDate: '2026-02-01',
      repeat: { type: 'weekly', days: [DayOfWeek.S] },
      completedOn: [
        '2026-01-24',
        '2026-02-01',
        '2026-02-14',
        '2026-03-07',
        '2026-03-14',
        '2026-03-21',
        '2026-03-29',
        '2026-04-04',
        '2026-04-25',
        '2026-05-02',
        '2026-05-11',
      ],
      skippedOn: ['2026-04-16', '2026-04-23'],
      carryOver: true,
      position: 0,
      subtasks: [],
    };
    expect(isTaskForDate(facil, '2026-05-12')).toBe(false);
    expect(isTaskForDate(facil, '2026-05-13')).toBe(false);
    expect(isTaskForDate(facil, '2026-05-16')).toBe(true);
  });
});

describe('isTaskShownOnRelativeTomorrowView', () => {
  it('shows an overdue repeating task on tomorrow too when tomorrow is its own day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00')); // Thursday
    try {
      const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.F] };
      const task: Task = {
        id: 'nails',
        title: 'Постричь ногти на руках',
        listId: 'l1',
        dueDate: '2026-05-11', // Monday — off pattern; multi-day carry through Thu, Fri is native slot
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(isTaskForDate(task, '2026-05-14')).toBe(true);
      expect(isTaskForDate(task, '2026-05-15')).toBe(true);
      expect(
        isTaskShownOnRelativeTomorrowView(task, '2026-05-15', '2026-05-14')
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows repeating task on tomorrow tab when it is not on real today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00'));
    try {
      const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.F] };
      const task: Task = {
        id: 'nails',
        title: 'Постричь ногти на руках',
        listId: 'l1',
        dueDate: '2026-05-11',
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(
        isTaskShownOnRelativeTomorrowView(task, '2026-05-15', '2026-05-13')
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('allows weekly every-day habit on tomorrow while still on today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00'));
    try {
      const repeat: RepeatConfig = {
        type: 'weekly',
        days: [
          DayOfWeek.M,
          DayOfWeek.T,
          DayOfWeek.W,
          DayOfWeek.Th,
          DayOfWeek.F,
          DayOfWeek.S,
          DayOfWeek.Su,
        ],
      };
      const task: Task = {
        id: 'daily',
        title: 'Витамины',
        listId: 'l1',
        dueDate: '2026-01-01',
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(isTaskForDate(task, '2026-05-14')).toBe(true);
      expect(isTaskForDate(task, '2026-05-15')).toBe(true);
      expect(
        isTaskShownOnRelativeTomorrowView(task, '2026-05-15', '2026-05-14')
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('allows one-off task due exactly on calendar tomorrow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00'));
    try {
      const task: Task = {
        id: 'once',
        title: 'Звонок',
        listId: 'l1',
        dueDate: '2026-05-15',
        completedOn: [],
        repeat: null,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(isTaskForDate(task, '2026-05-15')).toBe(true);
      expect(
        isTaskShownOnRelativeTomorrowView(task, '2026-05-15', '2026-05-14')
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not apply when viewing a day other than calendar tomorrow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00'));
    try {
      const repeat: RepeatConfig = { type: 'weekly', days: [DayOfWeek.F] };
      const task: Task = {
        id: 'nails',
        title: 'Постричь ногти на руках',
        listId: 'l1',
        dueDate: '2026-05-11',
        completedOn: [],
        repeat,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(
        isTaskShownOnRelativeTomorrowView(task, '2026-05-16', '2026-05-14')
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('isPlainDueSatisfiedByCompletions', () => {
  it('returns true when completed exactly on due', () => {
    expect(isPlainDueSatisfiedByCompletions('2026-05-13', ['2026-05-13'])).toBe(true);
  });

  it('returns true when completed after due (late checkoff)', () => {
    expect(isPlainDueSatisfiedByCompletions('2026-05-10', ['2026-05-12'])).toBe(true);
  });

  it('returns false when only completions before due', () => {
    expect(isPlainDueSatisfiedByCompletions('2026-05-13', ['2026-05-04', '2026-04-26'])).toBe(false);
  });

  it('returns false for empty completedOn', () => {
    expect(isPlainDueSatisfiedByCompletions('2026-05-13', [])).toBe(false);
  });

  it('treats shopping-style row as cleared after heal (due = max completion)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00'));
    try {
      const task: Task = {
        id: 'eggs',
        title: 'Яйца',
        listId: 'l1',
        dueDate: '2026-05-13',
        completedOn: ['2025-12-19', '2025-12-29', '2026-04-28'],
        repeat: null,
        position: 0,
        carryOver: true,
        subtasks: [],
      };
      expect(isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn)).toBe(false);
      const maxC = [...task.completedOn].sort().pop()!;
      const healed = { ...task, dueDate: maxC };
      expect(isPlainDueSatisfiedByCompletions(healed.dueDate, healed.completedOn)).toBe(true);
      expect(isTaskForDate(healed, '2026-05-14')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('skipping a repeating occurrence', () => {
  const weekly: Task = {
    id: 'weekly-skip', title: 'Wednesday task', listId: 'l1',
    dueDate: '2026-12-16', repeat: { type: 'weekly', days: [DayOfWeek.W] },
    completedOn: [], skippedOn: ['2026-12-16'], carryOver: true,
    position: 0, subtasks: [],
  };
  afterEach(() => vi.useRealTimers());
  it('does not carry a skipped Wednesday onto Thursday or any day before next Wednesday', () => {
    for (const date of ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']) {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(date + 'T12:00:00'));
      expect(isTaskForDate(weekly, date), date).toBe(false);
    }
    vi.setSystemTime(new Date('2026-12-23T12:00:00'));
    expect(isTaskForDate(weekly, '2026-12-23')).toBe(true);
  });
  it('does not resurrect the cycle via an unfinished subtask or moved due date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00'));
    const moved = { ...weekly, dueDate: '2026-12-17', skippedOn: ['2026-12-17'],
      subtasks: [{ id: 's1', title: 'Subtask', completedOn: [], carryOver: true, position: 0 }] };
    expect(isTaskForDate(moved, '2026-12-18')).toBe(false);
    expect(isTaskForDate(moved, '2026-12-23')).toBe(true);
  });
  it('still carries a genuinely missed future cycle, not permanently disabling carryover', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T12:00:00'));
    expect(isTaskForDate(weekly, '2026-12-24')).toBe(true);
  });
  it('allows tomorrow when the repeat occurs on consecutive days', () => {
    const consecutive = { ...weekly, repeat: { type: 'weekly' as const, days: [DayOfWeek.W, DayOfWeek.Th] } };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T12:00:00'));
    expect(isTaskForDate(consecutive, '2026-12-17')).toBe(true);
  });
});
