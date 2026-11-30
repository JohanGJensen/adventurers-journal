// A few lines of routing on location.pathname + popstate; no dependency.
import { useSyncExternalStore, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
window.addEventListener('popstate', emit);

const store = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getSnapshot: () => location.pathname + location.search,
};

export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  emit();
  scrollToTop();
}

/** Back to the top of the page: the shell's content pane scrolls inside the window, other pages scroll the window. */
export function scrollToTop() {
  const pane = document.querySelector('.k-shell-main');
  if (pane) pane.scrollTop = 0;
  window.scrollTo(0, 0);
}

/** onClick for <a href>: client-side navigation unless modified (new tab etc.). */
export function linkTo(to: string) {
  return {
    href: to,
    onClick(e: MouseEvent<HTMLAnchorElement>) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(to);
    },
  };
}

/** The character sheet's ribbon tabs; Stats lives at /c/:id itself. */
export const SHEET_TABS = ['stats', 'spells', 'inventory', 'features'] as const;
export type SheetTab = (typeof SHEET_TABS)[number];

export type Route =
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'sheet'; id: number; tab: SheetTab }
  | { name: 'log'; id: number }
  | { name: 'map'; id: number }
  | { name: 'lore'; id: number }
  | { name: 'notes'; id: number; query: URLSearchParams }
  /** The old /notes?campaign=|character=|note= links; redirected to a character's Notes tab. */
  | { name: 'legacyNotes'; query: URLSearchParams }
  | { name: 'homebrew' }
  | { name: 'homebrewEdit'; id: number | 'new'; query: URLSearchParams }
  /** Dev builds only: the redesign kit, every piece in every state. */
  | { name: 'kit' }
  | { name: 'missing' };

export function parseRoute(path: string): Route {
  const [pathname, search = ''] = path.split('?');
  if (pathname === '/' || pathname === '') return { name: 'list' };
  if (/^\/new\/?$/.test(pathname)) return { name: 'create' };
  let m = /^\/c\/(\d+)\/?$/.exec(pathname);
  if (m) return { name: 'sheet', id: Number(m[1]), tab: 'stats' };
  m = /^\/c\/(\d+)\/(spells|inventory|features)\/?$/.exec(pathname);
  if (m) return { name: 'sheet', id: Number(m[1]), tab: m[2] as SheetTab };
  m = /^\/c\/(\d+)\/log\/?$/.exec(pathname);
  if (m) return { name: 'log', id: Number(m[1]) };
  m = /^\/c\/(\d+)\/map\/?$/.exec(pathname);
  if (m) return { name: 'map', id: Number(m[1]) };
  m = /^\/c\/(\d+)\/lore\/?$/.exec(pathname);
  if (m) return { name: 'lore', id: Number(m[1]) };
  m = /^\/c\/(\d+)\/notes\/?$/.exec(pathname);
  if (m) return { name: 'notes', id: Number(m[1]), query: new URLSearchParams(search) };
  if (/^\/notes\/?$/.test(pathname)) return { name: 'legacyNotes', query: new URLSearchParams(search) };
  if (/^\/homebrew\/?$/.test(pathname)) return { name: 'homebrew' };
  if (/^\/kit\/?$/.test(pathname)) return { name: 'kit' };
  m = /^\/homebrew\/(new|\d+)\/?$/.exec(pathname);
  if (m) return { name: 'homebrewEdit', id: m[1] === 'new' ? 'new' : Number(m[1]), query: new URLSearchParams(search) };
  return { name: 'missing' };
}

export const useRoute = (): Route => parseRoute(useSyncExternalStore(store.subscribe, store.getSnapshot));
