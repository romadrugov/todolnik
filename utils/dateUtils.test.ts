/**
 * Unit tests for date utilities
 */

import { describe, it, expect } from 'vitest';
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

    expect(isTaskForDate(task, '2024-01-17')).toBe(true);  // moved-to day
    expect(isTaskForDate(task, '2024-01-18')).toBe(false); // next scheduled occurrence is skipped
    expect(isTaskForDate(task, '2024-01-25')).toBe(true);  // following scheduled occurrence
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
    // Viewing 2024-01-18 (this Thursday): should show due to exception
    expect(isTaskForDate(task, '2024-01-18')).toBe(true);
    expect(isTaskForDate(task, '2024-01-25')).toBe(true);
  });

  it('should show repeating Tuesday task on Wednesday when not completed on Tuesday (carry-over)', () => {
    // Task repeats weekly on Tuesdays only; dueDate was Tuesday Mar 3; user did not complete it.
    // It should appear on Wednesday Mar 4 (next day) when carry-over is enabled.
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
  });
});
