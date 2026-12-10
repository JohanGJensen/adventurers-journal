import { describe, expect, test } from 'bun:test';
import { applyDamage, concentrationDc, freshPlayState } from '../src/shared/state';
import type { PlayState } from '../src/shared/types';

const base = (over: Partial<PlayState> = {}): PlayState => ({
  ...freshPlayState({ hitPoints: 30, slots: [], spells: [], equipment: [], gold: 0 }),
  ...over,
});

describe('applyDamage', () => {
  test('concentration DC is half the damage, at least 10 and at most 30', () => {
    expect(concentrationDc(1)).toBe(10);
    expect(concentrationDc(21)).toBe(10);
    expect(concentrationDc(24)).toBe(12);
    expect(concentrationDc(25)).toBe(12);
    expect(concentrationDc(100)).toBe(30);
  });

  test('a hit while concentrating asks for a CON save on the damage taken', () => {
    const r = applyDamage(base({ concentration: 'Bless' }), 24, 30);
    expect(r.patch.hp).toBe(6);
    expect(r.patch.concentration).toBe('Bless');
    expect(r.saveDc).toBe(12);
  });

  test('temp HP is soaked first, but the DC counts the whole hit', () => {
    const r = applyDamage(base({ concentration: 'Bless', tempHp: 6 }), 28, 30);
    expect(r.patch.tempHp).toBe(0);
    expect(r.patch.hp).toBe(8);
    expect(r.taken).toBe(22);
    expect(r.saveDc).toBe(14);
  });

  test('a hit soaked entirely by temp HP still calls for a save; none when not concentrating', () => {
    const r = applyDamage(base({ concentration: 'Bless', tempHp: 10 }), 8, 30);
    expect(r.patch.hp).toBe(30);
    expect(r.saveDc).toBe(10);
    expect(applyDamage(base(), 24, 30).saveDc).toBeNull();
  });

  test('dropping to 0 HP adds Unconscious and ends concentration', () => {
    const r = applyDamage(base({ hp: 5, concentration: 'Bless' }), 9, 30);
    expect(r.patch.hp).toBe(0);
    expect(r.patch.conditions).toEqual(['Unconscious']);
    expect(r.patch.concentration).toBeNull();
    expect(r.saveDc).toBeNull();
    expect(r.patch.deathSaves).toEqual({ success: 0, fail: 0 });
  });

  test('damage while already at 0 HP adds one death-save failure', () => {
    const r = applyDamage(base({ hp: 0, conditions: ['Unconscious'], deathSaves: { success: 1, fail: 1 } }), 3, 30);
    expect(r.patch.deathSaves).toEqual({ success: 1, fail: 2 });
    expect(r.patch.conditions).toEqual(['Unconscious']);
  });

  test('death-save failures cap at 3', () => {
    const r = applyDamage(base({ hp: 0, conditions: ['Unconscious'], deathSaves: { success: 0, fail: 3 } }), 3, 30);
    expect(r.patch.deathSaves.fail).toBe(3);
  });

  test('at 0 HP, damage soaked entirely by temp HP is still a failure', () => {
    const r = applyDamage(base({ hp: 0, tempHp: 5, deathSaves: { success: 0, fail: 1 } }), 4, 30);
    expect(r.patch.deathSaves.fail).toBe(2);
    expect(r.patch.tempHp).toBe(1);
  });

  test('a stable character who is hit starts making death saves again', () => {
    const r = applyDamage(base({ hp: 0, conditions: ['Unconscious'], deathSaves: { success: 3, fail: 0 } }), 2, 30);
    expect(r.patch.deathSaves).toEqual({ success: 0, fail: 1 });
  });

  test('massive damage: what is left after 0 HP reaching the maximum kills outright', () => {
    const r = applyDamage(base({ hp: 5, concentration: 'Bless' }), 35, 30);
    expect(r.killed).toBe(true);
    expect(r.patch.deathSaves).toEqual({ success: 0, fail: 3 });
    expect(applyDamage(base({ hp: 5 }), 34, 30).killed).toBe(false);
    expect(applyDamage(base({ hp: 0, deathSaves: { success: 2, fail: 0 } }), 30, 30).patch.deathSaves.fail).toBe(3);
  });
});
