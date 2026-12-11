// The portrait menu, for heroes, players and NPCs: the chosen picture large on the left, and on the right a tile
// for a picture from the computer, Automatic, and every race picture (the ones characters get) and creature
// picture. Nothing changes until "Use portrait".
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { findStandIn, matchingStandIns, STAND_INS, type StandIn } from '../lib/races';

/** What "Use portrait" hands back: a file to frame and save, or a stand-in id ('' = automatic). */
export type PortraitChoice = { file: File } | { standIn: string };

interface Props {
  title: string;
  /** a line under the title, e.g. "NPC · Human ferrywoman" */
  subtitle: string;
  race: string | undefined;
  /** the note's own picture, if it has one */
  image: string | null | undefined;
  /** the stored stand-in choice ('' for automatic) */
  picked: string;
  /** what automatic shows now */
  automatic: string | null;
  onUse: (c: PortraitChoice) => void;
  onClose: () => void;
}

type Filter = 'all' | 'match' | 'race' | 'creature';
/** The selected tile: the note's own picture, a new file, or a stand-in id ('' = automatic). */
type Sel = { own: true } | { file: true } | { id: string };

const OWN = 'own';
const FILE = 'file';
const keyOf = (s: Sel) => ('own' in s ? OWN : 'file' in s ? FILE : `id:${s.id}`);

export function PortraitMenu({ title, subtitle, race, image, picked, automatic, onUse, onClose }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Sel>(image ? { own: true } : { id: findStandIn(picked) ? picked : '' });
  const [file, setFile] = useState<{ file: File; url: string } | null>(null);
  const matches = useMemo(() => matchingStandIns(race), [race]);
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // Start on the chosen tile, so the keyboard and the eye land on it.
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, []);

  useEffect(() => () => {
    if (file) URL.revokeObjectURL(file.url);
  }, [file]);

  const byGroup = (g: StandIn['group']) => STAND_INS.filter((s) => s.group === g);
  const filters: [Filter, string, number][] = [
    ['all', 'All', STAND_INS.length],
    ...(matches.length ? [['match', race!.trim(), matches.length] as [Filter, string, number]] : []),
    ['race', 'Races', byGroup('race').length],
    ['creature', 'Creatures', byGroup('creature').length],
  ];
  // "All" puts the pictures matching the race first.
  const shown =
    filter === 'all' ? [...matches, ...STAND_INS.filter((s) => !matches.includes(s))]
    : filter === 'match' ? matches
    : byGroup(filter);

  const preview =
    'own' in sel ? { src: image ?? null, label: title, source: 'Your picture' }
    : 'file' in sel ? { src: file?.url ?? null, label: file?.file.name ?? '', source: 'From your computer' }
    : sel.id ? { src: findStandIn(sel.id)!.src, label: findStandIn(sel.id)!.label, source: findStandIn(sel.id)!.group === 'race' ? 'Race picture' : 'Creature picture' }
    : { src: automatic, label: 'Automatic', source: automatic ? 'Follows the race' : 'No picture' };

  const use = () => {
    if ('own' in sel) return onClose(); // unchanged
    if ('file' in sel) return file ? onUse({ file: file.file }) : onClose();
    onUse({ standIn: sel.id });
  };

  const selKey = keyOf(sel);
  const tile = (key: string, s: Sel, src: string | null, label: string) => {
    const on = selKey === keyOf(s);
    return (
      <button key={key} type="button" role="radio" aria-checked={on} className={`portrait-tile ${on ? 'sel' : ''}`} onClick={() => setSel(s)}>
        {src ? <img src={src} alt="" loading="lazy" /> : <span className="portrait-tile-none" aria-hidden />}
        <span>{label}</span>
      </button>
    );
  };

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div ref={dialog} className="dialog portrait-menu" role="dialog" aria-labelledby="portrait-menu-title">
        <aside className="portrait-menu-side">
          <p className="portrait-menu-for">Portrait for</p>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
          <div className="portrait-menu-preview">{preview.src && <img src={preview.src} alt={preview.label} />}</div>
          <div className="portrait-menu-caption">
            <strong>{preview.label}</strong>
            <span className="muted">{preview.source}</span>
          </div>
          <div className="portrait-menu-actions">
            <button type="button" className="portrait-menu-use" onClick={use} disabled={'file' in sel && !file}>Use portrait</button>
            <button type="button" className="portrait-menu-cancel" onClick={onClose}>Cancel</button>
          </div>
        </aside>

        <div className="portrait-menu-main">
          <header>
            <div>
              <h2 id="portrait-menu-title">Choose a portrait</h2>
              <p className="muted">Pick one of the journal’s pictures, or use your own.</p>
            </div>
            <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M3 3l12 12M15 3L3 15" />
              </svg>
            </button>
          </header>

          <div className="portrait-menu-filters" role="radiogroup" aria-label="Show">
            {filters.map(([k, label, n]) => (
              <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}>
                {label}
                <span className="portrait-menu-count">{n}</span>
              </button>
            ))}
          </div>

          <div className="portrait-grid" role="radiogroup" aria-label="Portraits">
            <label className={`portrait-tile portrait-tile-upload ${selKey === FILE || selKey === OWN ? 'sel' : ''}`}>
              <span className="portrait-tile-ring">
                {file ? <img src={file.url} alt="" /> : image ? <img src={image} alt="" /> : (
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                  </svg>
                )}
              </span>
              <span>{file || image ? 'Your picture' : 'From your computer…'}</span>
              <input
                type="file"
                accept="image/*"
                className="visually-hidden"
                aria-label="Choose a picture from your computer"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setFile({ file: f, url: URL.createObjectURL(f) });
                  setSel({ file: true });
                }}
              />
            </label>
            {tile('auto', { id: '' }, automatic, 'Automatic')}
            {shown.map((s) => tile(s.id, { id: s.id }, s.src, s.label))}
          </div>
          <p className="muted portrait-menu-hint">A picture of your own is framed in the round crop next.</p>
        </div>
      </div>
    </>,
    document.body,
  );
}
