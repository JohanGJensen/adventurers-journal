import { describe, expect, test } from 'bun:test';
import { changedValues, popUndo, pushUndo, UNDO_CAP } from '../src/shared/undoStack';

describe('undo stack', () => {
  test('push adds on top and pop returns the newest first', () => {
    let s = pushUndo<number>([], 1);
    s = pushUndo(s, 2);
    expect(s).toEqual([1, 2]);
    const a = popUndo(s);
    expect(a.entry).toBe(2);
    expect(a.rest).toEqual([1]);
    const b = popUndo(a.rest);
    expect(b.entry).toBe(1);
    expect(b.rest).toEqual([]);
  });

  test('pop on an empty stack has nothing to undo', () => {
    expect(popUndo([])).toEqual({ entry: undefined, rest: [] });
  });

  test('drops the oldest entries past the cap', () => {
    let s: number[] = [];
    for (let i = 1; i <= UNDO_CAP + 5; i++) s = pushUndo(s, i);
    expect(s.length).toBe(UNDO_CAP);
    expect(s[0]).toBe(6);
    expect(s[s.length - 1]).toBe(UNDO_CAP + 5);
    expect(pushUndo([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
  });

  test('does not mutate the stack it was given', () => {
    const s = [1, 2];
    pushUndo(s, 3);
    popUndo(s);
    expect(s).toEqual([1, 2]);
  });

  test('changedValues spots real changes only', () => {
    const list = ['Prone'];
    const a = { hp: 10, conditions: list };
    expect(changedValues(a, { ...a })).toBe(false);
    expect(changedValues(a, { ...a, hp: 9 })).toBe(true);
    expect(changedValues(a, { ...a, conditions: [...list] })).toBe(false);
    expect(changedValues(a, { ...a, conditions: [...list, 'Prone'] })).toBe(true);
  });
});
