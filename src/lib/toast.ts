// A tiny global toast queue: call toast() from anywhere, render <Toasts /> once.
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastMsg {
  id: number;
  text: string;
  tone: 'info' | 'error';
  /** An optional button on the slip (e.g. Undo); pressing it dismisses the toast and runs the action. */
  action?: ToastAction;
}

let items: ToastMsg[] = [];
let next = 1;
/** Auto-dismiss timers, and each toast's time on screen so a paused one can restart it. */
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const lifetimes = new Map<number, number>();
const arm = (id: number, ms: number) => {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => dismissToast(id), ms));
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows a toast and returns its id, so the caller can dismiss it early. */
export function toast(text: string, tone: ToastMsg['tone'] = 'info', ms = 4000, action?: ToastAction): number {
  const id = next++;
  items = [...items, { id, text, tone, ...(action ? { action } : {}) }];
  emit();
  lifetimes.set(id, ms);
  arm(id, ms);
  return id;
}

/** Pauses a toast's auto-dismiss while the pointer or keyboard focus is on it. */
export function holdToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

/** Resumes a held toast, giving it its full time again so a slow reader isn't cut off. */
export function releaseToast(id: number) {
  if (items.some((t) => t.id === id)) arm(id, lifetimes.get(id) ?? 4000);
}

export function dismissToast(id: number) {
  if (!items.some((t) => t.id === id)) return;
  clearTimeout(timers.get(id));
  timers.delete(id);
  lifetimes.delete(id);
  items = items.filter((t) => t.id !== id);
  emit();
}

export const toastStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getSnapshot: () => items,
};
