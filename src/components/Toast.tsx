import { useSyncExternalStore } from 'react';
import { dismissToast, holdToast, releaseToast, toastStore } from '../lib/toast';

export function Toasts() {
  const items = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot);
  if (!items.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => {
        const action = t.action;
        if (!action) {
          return (
            <button key={t.id} className={`toast k-slip ${t.tone}`} onClick={() => dismissToast(t.id)}>
              <span className="k-slip-wax" aria-hidden="true" />
              {t.text}
            </button>
          );
        }
        // A slip with a button can't itself be a button: its text dismisses it, the action button acts.
        return (
          <div
            key={t.id}
            className={`toast k-slip has-action ${t.tone}`}
            onMouseEnter={() => holdToast(t.id)}
            onMouseLeave={() => releaseToast(t.id)}
            onFocus={() => holdToast(t.id)}
            onBlur={() => releaseToast(t.id)}
          >
            <span className="k-slip-wax" aria-hidden="true" />
            <span className="k-slip-text" onClick={() => dismissToast(t.id)}>{t.text}</span>
            <button
              type="button"
              className="btn ghost small k-slip-action"
              onClick={() => {
                dismissToast(t.id);
                action.run();
              }}
            >
              {action.label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
