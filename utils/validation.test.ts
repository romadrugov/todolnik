/**
 * Unit tests for validation utilities
 */

import { describe, it, expect } from 'vitest';
import { validateTask, validateList, validateTaskListId } from './validation';
import type { Task, List } from '../types';

describe('validateTask', () => {
  const validTask: Partial<Task> = {
    id: 'task-1',
    title: 'Test Task',
    listId: 'list-1',
    dueDate: '2024-01-15',
    position: 0,
    completedOn: [],
  };

  it('should validate a valid task', () => {
    const result = validateTask(validTask, false);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should validate a valid new task (without id and position)', () => {
    const newTask = { ...validTask };
    delete newTask.id;
    delete newTask.position;
    
    const result = validateTask(newTask, true);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject task without id (when isNewTask is false)', () => {
    const taskWithoutId = { ...validTask };
    delete taskWithoutId.id;
    
    const result = validateTask(taskWithoutId, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task ID is required');
  });

  it('should reject task without title', () => {
    const taskWithoutTitle = { ...validTask };
    delete taskWithoutTitle.title;
    
    const result = validateTask(taskWithoutTitle, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task title is required');
  });

  it('should reject task with empty title', () => {
    const taskWithEmptyTitle = { ...validTask, title: '   ' };
    
    const result = validateTask(taskWithEmptyTitle, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task title is required');
  });

  it('should reject task without listId', () => {
    const taskWithoutListId = { ...validTask };
    delete taskWithoutListId.listId;
    
    const result = validateTask(taskWithoutListId, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task listId is required');
  });

  it('should reject task without dueDate', () => {
    const taskWithoutDueDate = { ...validTask };
    delete taskWithoutDueDate.dueDate;
    
    const result = validateTask(taskWithoutDueDate, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task dueDate is required');
  });

  it('should reject task with invalid date format', () => {
    const taskWithInvalidDate = { ...validTask, dueDate: '2024/01/15' };
    
    const result = validateTask(taskWithInvalidDate, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task dueDate must be in YYYY-MM-DD format');
  });

  it('should reject task with invalid date format (short)', () => {
    const taskWithInvalidDate = { ...validTask, dueDate: '2024-1-15' };
    
    const result = validateTask(taskWithInvalidDate, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task dueDate must be in YYYY-MM-DD format');
  });

  it('should reject task without position (when isNewTask is false)', () => {
    const taskWithoutPosition = { ...validTask };
    delete taskWithoutPosition.position;
    
    const result = validateTask(taskWithoutPosition, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task position is required');
  });

  it('should reject task with invalid completedOn (not an array)', () => {
    const taskWithInvalidCompletedOn = { ...validTask, completedOn: 'not-an-array' as any };
    
    const result = validateTask(taskWithInvalidCompletedOn, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Task completedOn must be an array');
  });

  it('should accept task with valid completedOn array', () => {
    const taskWithCompletedOn = { ...validTask, completedOn: ['2024-01-14'] };
    
    const result = validateTask(taskWithCompletedOn, false);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should accept task with position 0', () => {
    const taskWithZeroPosition = { ...validTask, position: 0 };
    
    const result = validateTask(taskWithZeroPosition, false);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should accumulate multiple errors', () => {
    const invalidTask = {
      title: '',
      dueDate: 'invalid',
    };
    
    const result = validateTask(invalidTask, true);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
    expect(result.errors).toContain('Task title is required');
    expect(result.errors).toContain('Task listId is required');
  });
});

describe('validateList', () => {
  const validList: Partial<List> = {
    id: 'list-1',
    name: 'Test List',
    position: 0,
    color: '#FF5733',
    textColor: 'text-gray-800',
  };

  it('should validate a valid list', () => {
    const result = validateList(validList, false);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should validate a valid new list (without id and position)', () => {
    const newList = { ...validList };
    delete newList.id;
    delete newList.position;
    
    const result = validateList(newList, true);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject list without id (when isNewList is false)', () => {
    const listWithoutId = { ...validList };
    delete listWithoutId.id;
    
    const result = validateList(listWithoutId, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('List ID is required');
  });

  it('should reject list without name', () => {
    const listWithoutName = { ...validList };
    delete listWithoutName.name;
    
    const result = validateList(listWithoutName, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('List name is required');
  });

  it('should reject list with empty name', () => {
    const listWithEmptyName = { ...validList, name: '   ' };
    
    const result = validateList(listWithEmptyName, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('List name is required');
  });

  it('should reject list without position (when isNewList is false)', () => {
    const listWithoutPosition = { ...validList };
    delete listWithoutPosition.position;
    
    const result = validateList(listWithoutPosition, false);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('List position is required');
  });

  it('should accept list with position 0', () => {
    const listWithZeroPosition = { ...validList, position: 0 };
    
    const result = validateList(listWithZeroPosition, false);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

describe('validateTaskListId', () => {
  const availableLists: List[] = [
    { id: 'list-1', name: 'List 1', color: '#FF5733', textColor: 'text-gray-800', position: 0, userId: 'user-1' },
    { id: 'list-2', name: 'List 2', color: '#33FF57', textColor: 'text-gray-800', position: 1, userId: 'user-1' },
    { id: 'list-3', name: 'List 3', color: '#5733FF', textColor: 'text-gray-800', position: 2, userId: 'user-1' },
  ];

  it('should return true for valid listId', () => {
    expect(validateTaskListId('list-1', availableLists)).toBe(true);
    expect(validateTaskListId('list-2', availableLists)).toBe(true);
    expect(validateTaskListId('list-3', availableLists)).toBe(true);
  });

  it('should return false for invalid listId', () => {
    expect(validateTaskListId('list-nonexistent', availableLists)).toBe(false);
    expect(validateTaskListId('', availableLists)).toBe(false);
  });

  it('should return false for empty lists array', () => {
    expect(validateTaskListId('list-1', [])).toBe(false);
  });
});

