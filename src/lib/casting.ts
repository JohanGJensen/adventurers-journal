/** How a cast is asked for: at a chosen slot level (upcasting if higher), free via Magic Initiate, or as a ritual. */
export type CastOpts = { slotLevel?: number; free?: boolean; ritual?: boolean };

/** What a cast spends: nothing for a cantrip or a ritual, the once-per-rest free cast, or one slot of a level. */
export type CastPlan = { kind: 'cantrip' } | { kind: 'ritual' } | { kind: 'free' } | { kind: 'slot'; level: number };

export type SlotTable = { slots: number[]; used: number[] };

export const slotsLeftAt = ({ slots, used }: SlotTable, lvl: number) => (slots[lvl - 1] ?? 0) - (used[lvl - 1] ?? 0);

/** Slot levels a spell of `spellLevel` can be cast with right now, lowest first. */
export function slotLevelsFor(t: SlotTable, spellLevel: number): number[] {
  const out: number[] = [];
  for (let l = Math.max(1, spellLevel); l <= t.slots.length; l++) if (slotsLeftAt(t, l) > 0) out.push(l);
  return out;
}

/**
 * Works out what casting a spell spends, or null if it can't be cast that way. A ritual takes ten extra minutes and
 * no slot, so it's only offered for spells tagged ritual; a chosen slot must be free and at least the spell's level.
 */
export function planCast(
  spell: { level: number; source: string; ritual: boolean },
  opts: CastOpts,
  ctx: SlotTable & { freeUsed: boolean },
): CastPlan | null {
  if (spell.level === 0) return { kind: 'cantrip' };
  if (opts.ritual) return spell.ritual ? { kind: 'ritual' } : null;
  if (opts.free) return spell.source === 'Magic Initiate' && !ctx.freeUsed ? { kind: 'free' } : null;
  const level = opts.slotLevel ?? slotLevelsFor(ctx, spell.level)[0];
  if (level === undefined || level < spell.level || slotsLeftAt(ctx, level) <= 0) return null;
  return { kind: 'slot', level };
}

/** The concentration a cast would end, if any: casting a concentration spell drops whatever else is held. */
export const concentrationEnded = (spell: string, concentrates: boolean, current: string | null) =>
  concentrates && current && current !== spell ? current : null;
