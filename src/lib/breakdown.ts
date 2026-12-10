// What each number on the sheet is made of, for the hover tooltips (kit/Why). Every breakdown's terms add up to
// the number shown; server/breakdown.test.ts holds it to that.
import type { AbilityScore, Character, Skill, Term } from './character';
import { armorClassFrom, type Ability } from './rules';

export type { Term };

export interface Breakdown {
  /** what the number is, e.g. "Initiative" */
  title: string;
  terms: Term[];
  /** the number as the sheet shows it, e.g. "+5" or "15" */
  total: string;
  /** a line under the sum, e.g. "Roll a d20 and add this" */
  note?: string;
  /** the number is a value (a score, AC, a DC) rather than a bonus: its first term shows unsigned */
  plain?: boolean;
}

export const sumTerms = (terms: Term[]) => terms.reduce((n, t) => n + t.value, 0);
const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const prof = (c: Character): Term => ({ label: 'Proficiency', value: c.profBonus });

export function abilityScore(name: string, a: AbilityScore): Breakdown {
  const terms = [
    { label: 'Base', value: a.base },
    { label: 'Background', value: a.fromBackground },
    { label: 'Levels and boons', value: a.fromLevels },
  ].filter((t, i) => i === 0 || t.value !== 0);
  return { title: `${name} score`, terms, total: String(a.score), plain: true };
}

export function abilityMod(name: string, a: AbilityScore): Breakdown {
  return {
    title: `${name} modifier`,
    terms: [{ label: `Score ${a.score}`, value: a.mod }],
    total: signed(a.mod),
    note: '(score − 10) ÷ 2, rounded down',
  };
}

export function save(c: Character, name: string, a: AbilityScore): Breakdown {
  const terms = [{ label: a.key, value: a.mod }, ...(a.saveProf ? [prof(c)] : [])];
  return { title: `${name} save`, terms, total: signed(a.save), note: a.saveProf ? undefined : 'Not proficient' };
}

export function skill(c: Character, s: Skill): Breakdown {
  const terms = [{ label: s.ability, value: c.mods[s.ability] }, ...(s.proficient ? [{ ...prof(c), label: `Proficiency (${s.source})` }] : [])];
  return { title: s.name, terms, total: signed(s.bonus) };
}

export function passive(c: Character, s: Skill): Breakdown {
  const terms = [{ label: 'Base', value: 10 }, { label: s.ability, value: c.mods[s.ability] }, ...(s.proficient ? [prof(c)] : [])];
  return { title: `Passive ${s.name}`, terms, total: String(10 + s.bonus), plain: true, note: 'Advantage +5, disadvantage −5' };
}

export function armorClass(c: Character, items: { name: string; equipped: boolean }[]): Breakdown {
  const a = armorClassFrom(items, c.mods.DEX, c.armorClass);
  const terms = [...a.terms];
  if (a.unarmored) {
    // The sheet's unarmored AC: 10 + DEX, plus CON for a Barbarian or WIS for a Monk, and whatever else it carries.
    const extra: Ability | null = c.classKey === 'barbarian' ? 'CON' : c.classKey === 'monk' ? 'WIS' : null;
    terms.splice(0, 1, { label: 'Base', value: 10 }, { label: 'DEX', value: c.mods.DEX });
    if (extra) terms.splice(2, 0, { label: extra, value: c.mods[extra] });
    const other = c.armorClass - 10 - c.mods.DEX - (extra ? c.mods[extra] : 0);
    if (other) terms.splice(extra ? 3 : 2, 0, { label: 'Other', value: other });
  }
  if (c.acBonus) terms.push({ label: c.subclass?.name ?? 'Subclass', value: c.acBonus });
  return { title: 'Armour class', terms, total: String(sumTerms(terms)), plain: true, note: 'Make armour or a shield active under Inventory to change it' };
}

export const initiative = (c: Character): Breakdown => ({ title: 'Initiative', terms: c.sources.initiative, total: signed(c.initiative) });
export const speed = (c: Character): Breakdown => ({ title: 'Speed', terms: c.sources.speed, total: `${c.speed} ft`, plain: true });
export const hitPoints = (c: Character): Breakdown => ({ title: 'Hit point maximum', terms: c.sources.hitPoints, total: String(c.hitPoints), plain: true });

export function proficiency(c: Character): Breakdown {
  return { title: 'Proficiency bonus', terms: [{ label: `Level ${c.level}`, value: c.profBonus }], total: signed(c.profBonus), note: '+2 at level 1, one more every four levels' };
}

export function spellDC(c: Character): Breakdown | null {
  if (!c.spellAbility) return null;
  const terms = [{ label: 'Base', value: 8 }, prof(c), { label: c.spellAbility, value: c.mods[c.spellAbility] }];
  return { title: 'Spell save DC', terms, total: String(c.spellSaveDC), plain: true };
}

export function spellAttack(c: Character): Breakdown | null {
  if (!c.spellAbility) return null;
  const terms = [prof(c), { label: c.spellAbility, value: c.mods[c.spellAbility] }];
  return { title: 'Spell attack', terms, total: signed(c.spellAttack) };
}

/** A weapon attack: the ability it uses plus proficiency (assumed, as the Actions table does). */
export function toHit(c: Character, weapon: string, ability: Ability, why?: string): Breakdown {
  const terms = [{ label: why ? `${ability} (${why})` : ability, value: c.mods[ability] }, prof(c)];
  return { title: `${weapon} to hit`, terms, total: signed(sumTerms(terms)) };
}

export function damage(weapon: string, dice: string, ability: Ability, mod: number): Breakdown {
  return { title: `${weapon} damage`, terms: [{ label: ability, value: mod }], total: mod ? `${dice} ${signed(mod)}` : dice, note: `Roll ${dice} and add this` };
}

export function unarmedDamage(c: Character): Breakdown {
  const terms = [{ label: 'Base', value: 1 }, { label: 'STR', value: c.mods.STR }];
  return { title: 'Unarmed strike damage', terms, total: String(Math.max(1, sumTerms(terms))), plain: true, note: 'Never less than 1' };
}

export function hitDie(c: Character): Breakdown {
  return { title: 'Spending a hit die', terms: [{ label: 'CON', value: c.mods.CON }], total: signed(c.mods.CON), note: `Heals your d${c.rules.hitDie} roll plus this (at least 0)` };
}

export function toolCheck(c: Character, tool: string, ability: Ability): Breakdown {
  const terms = [{ label: ability, value: c.mods[ability] }, prof(c)];
  return { title: tool, terms, total: signed(sumTerms(terms)) };
}
