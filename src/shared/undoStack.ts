// A small bounded undo stack: pure functions over arrays, so the play-state hook can keep it in a ref.

export const UNDO_CAP = 20;

/** Adds an entry on top, dropping the oldest once the stack holds `cap` entries. */
export function pushUndo<T>(stack: readonly T[], entry: T, cap = UNDO_CAP): T[] {
  const next = [...stack, entry];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/** Takes the newest entry off the stack; `entry` is undefined when there is nothing to undo. */
export function popUndo<T>(stack: readonly T[]): { entry: T | undefined; rest: T[] } {
  return { entry: stack[stack.length - 1], rest: stack.slice(0, -1) };
}

/** True when a merge changed some value, so a no-op (a heal at full HP, a capped counter) isn't worth an undo step.
    Fields are compared by value: a patch often rebuilds an object or list with the same contents. */
export function changedValues<T extends object>(before: T, after: T): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>;
  for (const k of keys) if (before[k] !== after[k] && JSON.stringify(before[k]) !== JSON.stringify(after[k])) return true;
  return false;
}
