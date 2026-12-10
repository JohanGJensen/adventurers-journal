import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './client';

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export interface Roll {
  id: number;
  label: string;
  expr: string;
  sides: number;
  dice: number[];
  kept: number[];
  modifier: number;
  total: number;
  /** set for d20 rolls only */
  natural?: number;
  mode: RollMode;
}

export const rollDie = (sides: number) => 1 + Math.floor(Math.random() * sides);

let nextId = 1;

/** Rolls `count`d`sides` + modifier. For a single d20, advantage/disadvantage rolls two and keeps one. */
export function makeRoll(label: string, sides: number, count = 1, modifier = 0, mode: RollMode = 'normal'): Roll {
  const isD20 = sides === 20 && count === 1;
  const effectiveMode = isD20 ? mode : 'normal';
  let dice: number[];
  let kept: number[];
  if (effectiveMode === 'normal') {
    dice = Array.from({ length: count }, () => rollDie(sides));
    kept = dice;
  } else {
    dice = [rollDie(20), rollDie(20)];
    kept = [effectiveMode === 'advantage' ? Math.max(...dice) : Math.min(...dice)];
  }
  const sum = kept.reduce((a, b) => a + b, 0);
  const modStr = modifier ? (modifier > 0 ? ` + ${modifier}` : ` − ${-modifier}`) : '';
  return {
    id: nextId++,
    label,
    expr: `${count}d${sides}${modStr}`,
    sides,
    dice,
    kept,
    modifier,
    total: sum + modifier,
    natural: isD20 ? kept[0] : undefined,
    mode: effectiveMode,
  };
}

/** "Perception: 17 (1d20 + 3, advantage: 14, 9)" */
export function rollSummary(r: Roll): string {
  const mode = r.mode === 'normal' ? '' : `, ${r.mode}`;
  const crit = r.natural === 20 ? ' — natural 20' : r.natural === 1 ? ' — natural 1' : '';
  return `${r.label}: ${r.total} (${r.expr}${mode}: ${r.dice.join(', ')})${crit}`;
}

export const modeFromEvent = (e: { shiftKey: boolean; altKey: boolean }): RollMode =>
  e.shiftKey ? 'advantage' : e.altKey ? 'disadvantage' : 'normal';

interface DiceApi {
  log: Roll[];
  roll: (label: string, sides: number, count?: number, modifier?: number, mode?: RollMode) => Roll;
  clear: () => void;
  /** the roll currently shown on the cinematic stage */
  active: Roll | null;
  dismiss: () => void;
  cinematic: boolean;
  setCinematic: (on: boolean) => void;
}

const CINEMATIC_KEY = 'dice-cinematic';

function readCinematic(): boolean {
  try {
    return localStorage.getItem(CINEMATIC_KEY) !== 'off';
  } catch {
    return true;
  }
}

const DiceContext = createContext<DiceApi | null>(null);

/** Writes a roll to the character's history log. */
function recordRoll(characterId: number, r: Roll) {
  const { id: _, ...data } = r;
  void api('POST', `/characters/${characterId}/events`, { type: 'roll', summary: rollSummary(r), data });
}

/** The mounted DiceProvider, for code outside its tree (the command palette). */
let mounted: { characterId?: number; roll: DiceApi['roll']; cinematic: boolean } | null = null;

/**
 * Rolls from outside a DiceProvider's tree, as the dice tray would: through the provider for `characterId`
 * when one is mounted (tray log, dice stage, history), else straight to that character's history.
 * `staged` says the roll is showing on the dice stage.
 */
export function rollFor(
  characterId: number | null,
  label: string,
  sides: number,
  count = 1,
  modifier = 0,
  mode: RollMode = 'normal',
): { roll: Roll; staged: boolean } {
  if (mounted && mounted.characterId === (characterId ?? undefined))
    return { roll: mounted.roll(label, sides, count, modifier, mode), staged: mounted.cinematic };
  const r = makeRoll(label, sides, count, modifier, mode);
  if (characterId !== null) recordRoll(characterId, r);
  return { roll: r, staged: false };
}

/** `characterId` (when set) gets every roll written to its history log. */
export function DiceProvider({ children, characterId }: { children: ReactNode; characterId?: number }) {
  const [log, setLog] = useState<Roll[]>([]);
  const [active, setActive] = useState<Roll | null>(null);
  const [cinematic, setCinematicState] = useState(readCinematic);

  // The result is decided here, synchronously; the stage only presents it.
  const roll = useCallback<DiceApi['roll']>(
    (label, sides, count = 1, modifier = 0, mode = 'normal') => {
      const r = makeRoll(label, sides, count, modifier, mode);
      setLog((l) => [r, ...l].slice(0, 20));
      if (cinematic) setActive(r);
      if (characterId !== undefined) recordRoll(characterId, r);
      return r;
    },
    [cinematic, characterId],
  );
  useEffect(() => {
    const me = { characterId, roll, cinematic };
    mounted = me;
    return () => {
      if (mounted === me) mounted = null;
    };
  }, [characterId, roll, cinematic]);
  const clear = useCallback(() => setLog([]), []);
  const dismiss = useCallback(() => setActive(null), []);
  const setCinematic = useCallback((on: boolean) => {
    setCinematicState(on);
    if (!on) setActive(null);
    try {
      localStorage.setItem(CINEMATIC_KEY, on ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
  }, []);

  return (
    <DiceContext.Provider value={{ log, roll, clear, active, dismiss, cinematic, setCinematic }}>
      {children}
    </DiceContext.Provider>
  );
}

export function useDice() {
  const ctx = useContext(DiceContext);
  if (!ctx) throw new Error('useDice must be used inside DiceProvider');
  return ctx;
}
