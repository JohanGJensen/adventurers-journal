import { describe, expect, test } from 'bun:test';
import faelan from '../src/data/faelan.json';
import { buildCharacter, type Character } from '../src/lib/character';
import * as why from '../src/lib/breakdown';
import { sumTerms } from '../src/lib/breakdown';
import type { LevelChoice } from '../src/shared/types';

// Faelan at level 1: Druid, DEX 13 (+1), CON 14 (+2), 10 HP, AC 11, initiative +1, speed 30.
const level = (n: number, extra: Partial<LevelChoice> = {}): LevelChoice => ({ level: n, hp: { method: 'fixed', die: 5 }, features: [], ...extra });
const withAttrs = (patch: Record<string, unknown>) => {
  const clone = structuredClone(faelan) as any;
  const sheet = Array.isArray(clone) ? clone[0] : clone;
  const attrs = sheet.userChoices.find((c: any) => c.type === 'attributes');
  Object.assign(attrs, patch);
  return sheet;
};
/** The breakdown's terms sum to the number, and its total shows that number. */
const adds = (b: why.Breakdown | null, n: number) => {
  expect(b).not.toBeNull();
  expect(sumTerms(b!.terms)).toBe(n);
  expect(b!.total.replace('−', '-').replace(/ ft$/, '')).toBe(n >= 0 && !b!.plain ? `+${n}` : String(n));
};

describe('breakdowns add up to the sheet', () => {
  // Level 4 with CON +2 from an ASI: CON 16, so every level's HP moves by one.
  const c: Character = buildCharacter(faelan, {}, [level(2), level(3), level(4, { asi: { kind: 'scores', plus: { CON: 2 } } })]);

  test('hit points after level-ups and a CON increase', () => {
    expect(c.abilities[2].score).toBe(16);
    adds(why.hitPoints(c), c.hitPoints);
    expect(c.hitPoints).toBe(10 + 1 + 3 * (5 + 3));
    expect(c.sources.hitPoints.map((t) => t.label)).toEqual(['Level 1', 'CON change × 1', 'Level 2: 5 +3 CON', 'Level 3: 5 +3 CON', 'Level 4: 5 +3 CON']);
  });

  test('ability scores, modifiers, saves, skills and passives', () => {
    for (const a of c.abilities) {
      adds(why.abilityScore(a.key, a), a.score);
      adds(why.abilityMod(a.key, a), a.mod);
      adds(why.save(c, a.key, a), a.save);
    }
    for (const s of c.skills) {
      adds(why.skill(c, s), s.bonus);
      adds(why.passive(c, s), 10 + s.bonus);
    }
    expect(why.abilityScore('CON', c.abilities[2]).terms.at(-1)).toEqual({ label: 'Levels and boons', value: 2 });
  });

  test('proficiency, spell DC and attack, initiative, speed, tools', () => {
    adds(why.proficiency(c), c.profBonus);
    adds(why.spellDC(c), c.spellSaveDC);
    adds(why.spellAttack(c), c.spellAttack);
    adds(why.initiative(c), c.initiative);
    adds(why.speed(c), c.speed);
    adds(why.toolCheck(c, 'Herbalism Kit', 'WIS'), c.mods.WIS + c.profBonus);
    adds(why.hitDie(c), c.mods.CON);
  });

  test('initiative keeps what the sheet adds beyond DEX (Alert)', () => {
    const alert = buildCharacter(withAttrs({ initiative: 1 + 2 }));
    expect(alert.initiative).toBe(3);
    expect(alert.sources.initiative).toEqual([{ label: 'DEX', value: 1 }, { label: 'Other (feats, traits)', value: 2 }]);
  });

  test('armour class: unarmoured, light, medium with a shield, heavy', () => {
    adds(why.armorClass(c, []), 11);
    expect(why.armorClass(c, []).terms).toEqual([{ label: 'Base', value: 10 }, { label: 'DEX', value: 1 }]);
    adds(why.armorClass(c, [{ name: 'Leather Armor', equipped: true }]), 12);
    adds(why.armorClass(c, [{ name: 'Hide Armor', equipped: true }, { name: 'Shield', equipped: true }]), 15);
    adds(why.armorClass(c, [{ name: 'Chain Mail', equipped: true }]), 16);
    // An unarmored AC above 10 + DEX (a trait, say) shows the rest as "Other".
    const tough = buildCharacter(withAttrs({ armorClass: 13 }));
    expect(why.armorClass(tough, []).terms.at(-1)).toEqual({ label: 'Other', value: 2 });
    adds(why.armorClass(tough, []), 13);
  });

  test('attacks', () => {
    adds(why.toHit(c, 'Quarterstaff', 'STR'), c.mods.STR + c.profBonus);
    // STR 8: 1 − 1 = 0, but an unarmed strike always deals at least 1.
    expect(sumTerms(why.unarmedDamage(c).terms)).toBe(0);
    expect(why.unarmedDamage(c).total).toBe('1');
  });
});
