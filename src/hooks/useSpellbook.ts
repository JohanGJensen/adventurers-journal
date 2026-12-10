import { knownSpells, type Character } from '../lib/character';
import type { SpellEntry } from '../data/supplement';
import { cachedSpellLevel } from '../lib/api';
import { concentrationEnded, planCast, slotLevelsFor, slotsLeftAt, type CastOpts } from '../lib/casting';
import type { SpellInfo } from '../shared/types';
import type { PlayApi } from './usePlayState';
import { useSpellInfo } from './useSpellInfo';

/** Used until the spell's SRD details have loaded. */
const CONCENTRATION_FALLBACK = new Set(['Entangle', 'Guidance', 'Resistance']);

/**
 * The character's spells for today and how casting spends slots, shared by the list and the deck so both cast the
 * same way: a levelled spell uses a slot (the lowest that's free, or one chosen to upcast), Magic Initiate spells
 * can go once per long rest without one, a ritual spell can be cast as a ritual without one, and a concentration
 * spell takes over concentration.
 */
export function useSpellbook(c: Character, play: PlayApi) {
  const { state } = play;
  // Names don't depend on levels, so load details first and take levels from them.
  const info = useSpellInfo(knownSpells(c, state).map((s) => s.name));
  const spells = knownSpells(c, state, (n) => info.get(n)?.level ?? cachedSpellLevel(c.classKey, n));
  const details = (name: string): SpellInfo | undefined => info.get(name) ?? undefined;
  const isConc = (name: string) => details(name)?.concentration ?? CONCENTRATION_FALLBACK.has(name);
  const isRitual = (name: string) => details(name)?.ritual ?? false;

  const table = { slots: c.slots, used: state.slotsUsed };
  const slotsLeft = (lvl: number) => slotsLeftAt(table, lvl);
  /** Slot levels a spell can be cast with right now, lowest first (Pact Magic slots are all one level). */
  const slotsFor = (spellLevel: number) => slotLevelsFor(table, spellLevel);
  const slotFor = (spellLevel: number) => slotsFor(spellLevel)[0] ?? null;
  /** Whether it can be cast at all right now. */
  const castable = (s: SpellEntry) =>
    s.level === 0 || slotFor(s.level) !== null || isRitual(s.name) || (s.source === 'Magic Initiate' && !state.goodberryUsed);
  /** The spell whose concentration casting `s` would end, if any, so the UI can ask first. */
  const wouldEnd = (s: SpellEntry) => concentrationEnded(s.name, isConc(s.name), state.concentration);

  /**
   * Casts `s`: at `slotLevel` (defaults to the lowest free), free via Magic Initiate, or as a ritual (no slot).
   * Returns the slot used, 0 for a cantrip, free or ritual cast, null if it couldn't.
   */
  const cast = (s: SpellEntry, opts: CastOpts = {}): number | null => play.batch(() => castNow(s, opts));
  const castNow = (s: SpellEntry, opts: CastOpts): number | null => {
    const plan = planCast({ level: s.level, source: s.source, ritual: isRitual(s.name) }, opts, { ...table, freeUsed: state.goodberryUsed });
    if (!plan) return null;
    if (plan.kind === 'free') play.update(() => ({ goodberryUsed: true }), { type: 'slot', summary: `Cast ${s.name} without a slot (Magic Initiate)` });
    else if (plan.kind === 'ritual') play.update(() => ({}), { type: 'spells', summary: `Cast ${s.name} as a ritual (no slot)` });
    else if (plan.kind === 'slot') play.useSlot(plan.level);
    if (isConc(s.name)) play.update(() => ({ concentration: s.name }), { type: 'spells', summary: `Concentrating on ${s.name}` });
    return plan.kind === 'slot' ? plan.level : 0;
  };

  return {
    spells,
    cantrips: spells.filter((s) => s.level === 0),
    levels: [...new Set(spells.filter((s) => s.level > 0).map((s) => s.level))].sort((a, b) => a - b),
    details,
    isConc,
    isRitual,
    wouldEnd,
    slotsLeft,
    slotsFor,
    slotFor,
    castable,
    cast,
    caster: c.spellAbility !== null,
  };
}

export type Spellbook = ReturnType<typeof useSpellbook>;
