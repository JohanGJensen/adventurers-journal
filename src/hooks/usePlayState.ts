import { useCallback, useEffect, useRef, useState } from 'react';
import type { Character } from '../lib/character';
import { api } from '../lib/client';
import { dismissToast, toast } from '../lib/toast';
import { applyDamage, freshPlayState } from '../shared/state';
import { changedValues, popUndo, pushUndo } from '../shared/undoStack';
import type { EventIn, PlayState } from '../shared/types';

export type { PlayState } from '../shared/types';
export { CONDITIONS } from '../shared/state';

const SAVE_DELAY = 300;
const RETRY_DELAY = 3000;
const MAX_RETRY_DELAY = 30000;
const UNDO_TOAST_MS = 6000;

type Patch = Partial<PlayState>;
type Describe = EventIn | ((before: PlayState, after: PlayState) => EventIn | null) | null;
/** One undo step: the state before a user action, and the events that described its changes (a batch has several). */
interface UndoStep {
  state: PlayState;
  events: EventIn[];
}

/**
 * Play state for one character, loaded from and saved to the server.
 * Changes apply locally at once; saves are debounced and carry the version they were based on,
 * so a stale write (another tab) is rejected with 409 and the server copy is adopted.
 */
export function usePlayState(c: Character, characterId: number) {
  const [state, setState] = useState<PlayState>(() => freshPlayState(c));
  const [ready, setReady] = useState(false);
  const [rev, setRev] = useState(0);
  const cur = useRef(state);
  const version = useRef(0);
  const pending = useRef<EventIn[]>([]);
  const dirty = useRef(false);
  const saving = useRef(false);
  const again = useRef(false);
  /** Failed saves in a row; the retry waits longer each time and the error toast shows only on the first. */
  const failures = useRef(0);
  /** CON save DCs that hits called for while concentrating, oldest first (one save per hit). Not saved: a roll,
      a dismiss, a reload or concentration ending clears them. */
  const [concentrationSaves, setConcentrationSaves] = useState<number[]>([]);
  /** Prior states, newest last, for undo. In memory only; cleared whenever the server's copy is adopted. */
  const undoStack = useRef<UndoStep[]>([]);
  /** The event of the latest change, so a wrapper can announce it in a toast. */
  const lastEvent = useRef<EventIn | null>(null);
  /** The open "… Undo" toast; any newer change or an undo dismisses it, so its button always means the latest step. */
  const undoToast = useRef<number | null>(null);
  /** Set while batch() runs, so the changes of one action (heal + hit die, slot + concentration) undo as one step. */
  const group = useRef<{ pushed: boolean } | null>(null);

  const setUndo = (stack: UndoStep[]) => {
    undoStack.current = stack;
  };

  const dropUndoToast = () => {
    if (undoToast.current !== null) dismissToast(undoToast.current);
    undoToast.current = null;
  };

  // Leaving the sheet (or switching character) ends undo: the open toast's button would have nothing left to save with.
  useEffect(() => () => {
    dropUndoToast();
    undoStack.current = [];
  }, []);

  const adopt = useCallback((s: PlayState, v: number) => {
    setConcentrationSaves([]);
    cur.current = s;
    version.current = v;
    setState(s);
    // The steps were taken against another state; undoing them now would overwrite this one.
    setUndo([]);
    dropUndoToast();
  }, []);

  useEffect(() => {
    let live = true;
    setReady(false);
    dirty.current = false;
    pending.current = [];
    api<{ state: PlayState; version: number }>('GET', `/characters/${characterId}/play`).then((r) => {
      if (!live) return;
      if (r.data) {
        adopt(r.data.state, r.data.version);
        setReady(true);
      } else if (r.status !== 0) toast(`Could not load play state: ${r.error}`, 'error');
    });
    return () => {
      live = false;
    };
  }, [characterId, adopt]);

  const flush = useCallback(async () => {
    if (saving.current) {
      again.current = true;
      return;
    }
    if (!dirty.current) return;
    dirty.current = false;
    saving.current = true;
    const events = pending.current.splice(0);
    const sent = cur.current;
    const r = await api<{ version: number }>('PUT', `/characters/${characterId}/play`, {
      state: sent,
      version: version.current,
      events,
    });
    saving.current = false;
    if (r.data) {
      version.current = r.data.version;
      if (failures.current) toast('Saved');
      failures.current = 0;
    } else if (r.status === 409 && r.body?.state) {
      // Another tab saved first. Its state wins; our unsaved changes are dropped.
      pending.current = [];
      dirty.current = false;
      again.current = false;
      failures.current = 0;
      adopt(r.body.state, r.body.version);
      toast('Changed in another tab — reloaded the latest play state');
      return;
    } else if (r.status === 0 || r.status >= 500) {
      // Offline or a server fault: keep the change and its history, and try again later.
      pending.current.unshift(...events);
      dirty.current = true;
      if (!failures.current) toast(`Could not save: ${r.error}. Trying again…`, 'error');
      setTimeout(() => void flush(), Math.min(MAX_RETRY_DELAY, RETRY_DELAY * 2 ** failures.current));
      failures.current++;
      return;
    } else {
      // The server refused this state, so sending it again won't help: go back to the last saved copy.
      failures.current = 0;
      saving.current = true;
      const saved = await api<{ state: PlayState; version: number }>('GET', `/characters/${characterId}/play`);
      saving.current = false;
      if (saved.data && !dirty.current) {
        adopt(saved.data.state, saved.data.version);
        toast(`Could not save: ${r.error}. Went back to the last saved state.`, 'error');
      } else {
        toast(`Could not save: ${r.error}`, 'error');
      }
    }
    if (again.current) {
      again.current = false;
      void flush();
    }
  }, [characterId, adopt]);

  // Debounced save after each change.
  useEffect(() => {
    if (!rev || !dirty.current) return;
    const t = setTimeout(() => void flush(), SAVE_DELAY);
    return () => clearTimeout(t);
  }, [rev, flush]);

  // Don't lose the last change when the tab closes.
  useEffect(() => {
    const onHide = () => {
      if (!dirty.current) return;
      dirty.current = false;
      void fetch(`/api/characters/${characterId}/play`, {
        method: 'PUT',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: cur.current, version: version.current, events: pending.current.splice(0) }),
      });
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [characterId]);

  /** Applies a change and queues an event describing it. Computed outside setState so StrictMode can't double it. */
  const update = useCallback((fn: (s: PlayState) => Patch, describe: Describe = null) => {
    const before = cur.current;
    const after = { ...before, ...fn(before) };
    cur.current = after;
    setState(after);
    const e = typeof describe === 'function' ? describe(before, after) : describe;
    if (e) pending.current.push(e);
    if (!after.concentration || after.concentration !== before.concentration) setConcentrationSaves([]);
    const changed = changedValues(before, after);
    lastEvent.current = changed ? e : null;
    if (changed && group.current?.pushed && e) undoStack.current[undoStack.current.length - 1]?.events.push(e);
    if (changed && !group.current?.pushed) {
      setUndo(pushUndo(undoStack.current, { state: before, events: e ? [e] : [] }));
      dropUndoToast();
      if (group.current) group.current.pushed = true;
    }
    dirty.current = true;
    setRev((r) => r + 1);
  }, []);

  /** Runs several changes as one user action: they form a single undo step. */
  const batch = useCallback(<T,>(fn: () => T): T => {
    if (group.current) return fn();
    group.current = { pushed: false };
    try {
      return fn();
    } finally {
      group.current = null;
    }
  }, []);

  /** Steps back to the state before the latest change. It is saved like any other change (same version check). */
  const undo = useCallback(() => {
    const { entry, rest } = popUndo(undoStack.current);
    if (!entry) return;
    setUndo(rest);
    dropUndoToast();
    cur.current = entry.state;
    setState(entry.state);
    if (entry.events.length) {
      const what = entry.events.map((x) => x.summary).join('; ');
      pending.current.push({ type: entry.events[0].type, summary: `Undid: ${what}`.slice(0, 480) });
    }
    dirty.current = true;
    setConcentrationSaves([]);
    setRev((r) => r + 1);
  }, []);

  /** Wraps a change so it shows a short toast with an Undo button, when it changed something. */
  const announced = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    lastEvent.current = null;
    fn(...a);
    const e = lastEvent.current as EventIn | null;
    if (e) undoToast.current = toast(e.summary, 'info', UNDO_TOAST_MS, { label: 'Undo', run: undo });
  };

  const damage = (n: number) => {
    let dc: number | null = null;
    let killed = false;
    update(
      (s) => {
        const r = applyDamage(s, n, c.hitPoints);
        dc = r.saveDc;
        killed = r.killed;
        return r.patch;
      },
      (a, b) => ({
        type: 'damage',
        summary: `Took ${n} damage (${a.hp} → ${b.hp}${a.tempHp !== b.tempHp ? `, temp ${a.tempHp} → ${b.tempHp}` : ''})${
          a.concentration && !b.concentration ? `, lost concentration on ${a.concentration}` : ''
        }${killed ? ', massive damage: killed outright' : b.deathSaves.fail > a.deathSaves.fail ? `, death save failure ${b.deathSaves.fail}/3` : ''}${dc ? `, CON save DC ${dc}` : ''}`,
        data: { amount: n, before: { hp: a.hp, tempHp: a.tempHp }, after: { hp: b.hp, tempHp: b.tempHp } },
      }),
    );
    if (dc !== null) setConcentrationSaves((q) => [...q, dc as number]);
  };

  const heal = (n: number) =>
    update(
      (s) => ({
        hp: Math.min(c.hitPoints, s.hp + n),
        deathSaves: { success: 0, fail: 0 },
        conditions: s.hp === 0 ? s.conditions.filter((x) => x !== 'Unconscious') : s.conditions,
      }),
      (a, b) => ({ type: 'heal', summary: `Healed ${n} (${a.hp} → ${b.hp})`, data: { amount: n, before: a.hp, after: b.hp } }),
    );

  const setTemp = (n: number) =>
    update(
      () => ({ tempHp: Math.max(0, n) }),
      (a, b) => (a.tempHp === b.tempHp ? null : { type: 'temp_hp', summary: `Temp HP ${a.tempHp} → ${b.tempHp}` }),
    );

  const slotSummary = (verb: string, level: number) => (_: PlayState, b: PlayState): EventIn => ({
    type: 'slot',
    summary: `${verb} a level ${level} slot (${(c.slots[level - 1] ?? 0) - (b.slotsUsed[level - 1] ?? 0)}/${c.slots[level - 1] ?? 0} left)`,
  });

  const useSlot = (level: number) =>
    update((s) => {
      const used = [...s.slotsUsed];
      used[level - 1] = Math.min(c.slots[level - 1], (used[level - 1] ?? 0) + 1);
      return { slotsUsed: used };
    }, slotSummary('Used', level));

  const restoreSlot = (level: number) =>
    update((s) => {
      const used = [...s.slotsUsed];
      used[level - 1] = Math.max(0, (used[level - 1] ?? 0) - 1);
      return { slotsUsed: used };
    }, slotSummary('Restored', level));

  const toggleInspiration = () =>
    update(
      (s) => ({ inspiration: !s.inspiration }),
      (_, b) => ({ type: 'condition', summary: b.inspiration ? 'Gained Heroic Inspiration' : 'Spent Heroic Inspiration' }),
    );

  const toggleCondition = (name: string) =>
    update(
      (s) => ({
        conditions: s.conditions.includes(name) ? s.conditions.filter((x) => x !== name) : [...s.conditions, name],
      }),
      (a) => ({ type: 'condition', summary: `${a.conditions.includes(name) ? 'No longer' : 'Now'} ${name}` }),
    );

  const longRest = () =>
    update(
      (s) => ({
        ...freshPlayState(c),
        conditions: s.conditions.filter((x) => x !== 'Unconscious'),
        chosenCantrips: s.chosenCantrips,
        prepared: s.prepared,
        variant: s.variant,
        inspiration: s.inspiration,
      }),
      (a, b) => ({ type: 'rest', summary: `Long rest (HP ${a.hp} → ${b.hp}, slots restored)` }),
    );

  const reset = async () => {
    const r = await api<{ state: PlayState; version: number }>('POST', `/characters/${characterId}/play/reset`);
    if (r.data) {
      pending.current = [];
      dirty.current = false;
      adopt(r.data.state, r.data.version);
    } else toast(`Could not reset: ${r.error}`, 'error');
  };

  const toggleIn = (key: 'chosenCantrips' | 'prepared', name: string, cap: number) =>
    update(
      (s) => {
        const list = s[key];
        if (list.includes(name)) return { [key]: list.filter((x) => x !== name) };
        if (list.length >= cap) return {};
        return { [key]: [...list, name] };
      },
      (a, b) =>
        a[key] === b[key]
          ? null
          : { type: 'spells', summary: `${b[key].includes(name) ? (key === 'prepared' ? 'Prepared' : 'Learned') : key === 'prepared' ? 'Unprepared' : 'Dropped'} ${name}` },
    );

  const toggleCantrip = (name: string) => toggleIn('chosenCantrips', name, c.cantripCap);
  const togglePrepared = (name: string) => toggleIn('prepared', name, c.preparedCap);

  const wildShape = (delta: 1 | -1) =>
    update(
      (s) => ({ wildShapeUsed: Math.max(0, Math.min(c.wildShapeUses, s.wildShapeUsed + delta)) }),
      (a, b) =>
        a.wildShapeUsed === b.wildShapeUsed
          ? null
          : { type: 'rest', summary: `${delta > 0 ? 'Used' : 'Regained'} a Wild Shape use (${c.wildShapeUses - b.wildShapeUsed}/${c.wildShapeUses} left)` },
    );

  const setVariant = (variant: string) =>
    update(
      () => ({ variant }),
      (a, b) => (a.variant === b.variant ? null : { type: 'rest', summary: `${c.variants?.label ?? 'Variant'}: ${b.variant}` }),
    );

  const resource = (key: string, delta: 1 | -1) => {
    const r = c.resources.find((x) => x.key === key);
    if (!r) return;
    update(
      (s) => ({ resourcesUsed: { ...s.resourcesUsed, [key]: Math.max(0, Math.min(r.max, (s.resourcesUsed[key] ?? 0) + delta)) } }),
      (a, b) =>
        (a.resourcesUsed[key] ?? 0) === (b.resourcesUsed[key] ?? 0)
          ? null
          : { type: 'rest', summary: `${delta > 0 ? 'Used' : 'Regained'} ${r.name} (${r.max - (b.resourcesUsed[key] ?? 0)}/${r.max} left)` },
    );
  };

  /**
   * Short rest: short-recharge resources come back, one Wild Shape use (2024 rule), and a warlock's Pact Magic slots.
   * Hit dice are spent separately.
   */
  const pact = c.rules.caster === 'pact';
  const shortRest = () =>
    update(
      (s) => ({
        wildShapeUsed: Math.max(0, s.wildShapeUsed - 1),
        resourcesUsed: Object.fromEntries(
          Object.entries(s.resourcesUsed).filter(([k]) => c.resources.find((r) => r.key === k)?.recharge !== 'short'),
        ),
        ...(pact ? { slotsUsed: c.slots.map(() => 0) } : {}),
      }),
      { type: 'rest', summary: pact ? 'Short rest (short-rest resources and Pact Magic slots restored)' : 'Short rest (short-rest resources restored)' },
    );

  /** Waits until every local change is saved, so a server-side change (level-up) builds on it. */
  const settle = async () => {
    for (let i = 0; i < 50 && (saving.current || dirty.current); i++) {
      if (!saving.current) await flush();
      else await new Promise((r) => setTimeout(r, 50));
    }
  };

  /** Takes over a state the server wrote (level-up, undo). */
  const replace = (s: PlayState, v: number) => {
    pending.current = [];
    dirty.current = false;
    adopt(s, v);
  };

  return {
    state, ready, concentrationSave: concentrationSaves[0] ?? null, concentrationSavesPending: concentrationSaves.length,
    resolveConcentrationSave: () => setConcentrationSaves((q) => q.slice(1)), update, toggleCondition, toggleInspiration, reset,
    damage: announced(damage), heal: announced(heal), setTemp: announced(setTemp),
    useSlot: announced(useSlot), restoreSlot: announced(restoreSlot), longRest: announced(longRest), shortRest: announced(shortRest),
    toggleCantrip, togglePrepared, useWildShape: () => wildShape(1), restoreWildShape: () => wildShape(-1),
    setVariant, useResource: (key: string) => resource(key, 1), restoreResource: (key: string) => resource(key, -1),
    settle, replace, undo, batch,
  };
}

export type PlayApi = ReturnType<typeof usePlayState>;
