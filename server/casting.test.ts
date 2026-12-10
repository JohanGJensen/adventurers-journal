import { describe, expect, test } from 'bun:test';
import { concentrationEnded, planCast, slotLevelsFor } from '../src/lib/casting';

// A 5th-level wizard: 4/3/2 slots, one 1st-level slot spent.
const ctx = { slots: [4, 3, 2], used: [1, 0, 0], freeUsed: false };
const detectMagic = { level: 1, source: 'Class', ritual: true };
const shield = { level: 1, source: 'Class', ritual: false };

describe('casting', () => {
  test('a ritual cast spends no slot, even with none left', () => {
    expect(planCast(detectMagic, { ritual: true }, ctx)).toEqual({ kind: 'ritual' });
    expect(planCast(detectMagic, { ritual: true }, { slots: [2], used: [2], freeUsed: true })).toEqual({ kind: 'ritual' });
  });

  test('only ritual spells can be cast as rituals', () => {
    expect(planCast(shield, { ritual: true }, ctx)).toBeNull();
  });

  test('an upcast spends the chosen level', () => {
    expect(planCast(shield, { slotLevel: 3 }, ctx)).toEqual({ kind: 'slot', level: 3 });
    expect(planCast({ level: 2, source: 'Class', ritual: false }, { slotLevel: 2 }, ctx)).toEqual({ kind: 'slot', level: 2 });
  });

  test('with no level chosen, the lowest free slot is spent', () => {
    expect(planCast(shield, {}, ctx)).toEqual({ kind: 'slot', level: 1 });
    expect(planCast(shield, {}, { ...ctx, used: [4, 3, 0] })).toEqual({ kind: 'slot', level: 3 });
  });

  test('a chosen level must be free and at least the spell level', () => {
    expect(planCast(shield, { slotLevel: 2 }, { ...ctx, used: [0, 3, 0] })).toBeNull();
    expect(planCast({ level: 2, source: 'Class', ritual: false }, { slotLevel: 1 }, ctx)).toBeNull();
    expect(planCast(shield, {}, { ...ctx, used: [4, 3, 2] })).toBeNull();
  });

  test('cantrips are always free; Magic Initiate once', () => {
    expect(planCast({ level: 0, source: 'Class', ritual: false }, {}, ctx)).toEqual({ kind: 'cantrip' });
    const mi = { level: 1, source: 'Magic Initiate', ritual: false };
    expect(planCast(mi, { free: true }, ctx)).toEqual({ kind: 'free' });
    expect(planCast(mi, { free: true }, { ...ctx, freeUsed: true })).toBeNull();
  });

  test('slot levels offered start at the spell level and skip spent ones', () => {
    expect(slotLevelsFor(ctx, 1)).toEqual([1, 2, 3]);
    expect(slotLevelsFor({ ...ctx, used: [1, 3, 0] }, 2)).toEqual([3]);
  });

  test('a concentration spell ends a different one held', () => {
    expect(concentrationEnded('Bless', true, 'Hex')).toBe('Hex');
    expect(concentrationEnded('Bless', true, 'Bless')).toBeNull();
    expect(concentrationEnded('Bless', true, null)).toBeNull();
    expect(concentrationEnded('Shield', false, 'Hex')).toBeNull();
  });
});
