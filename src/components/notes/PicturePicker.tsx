// Picks the picture an NPC without a portrait of its own stands in with: any race's (the ones characters get)
// or any creature's, with the ones matching its race first.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { matchingStandIns, STAND_INS, type StandIn } from '../../lib/races';

interface Props {
  race: string | undefined;
  /** the stored choice ('' for automatic) */
  picked: string;
  /** what automatic shows now, for its tile */
  automatic: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}

export function PicturePicker({ race, picked, automatic, onPick, onClose }: Props) {
  const dialog = useRef<HTMLDivElement>(null);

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
    dialog.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, []);

  const matches = matchingStandIns(race);
  const groups: [string, readonly StandIn[]][] = [
    ...(matches.length ? [[`Matches “${race!.trim()}”`, matches] as [string, StandIn[]]] : []),
    ['Races', STAND_INS.filter((s) => s.group === 'race')],
    ['Creatures', STAND_INS.filter((s) => s.group === 'creature')],
  ];

  const tile = (key: string, id: string, src: string | null, label: string) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={picked === id}
      className={`picture-choice ${picked === id ? 'sel' : ''}`}
      onClick={() => onPick(id)}
    >
      {src ? <img src={src} alt="" loading="lazy" /> : <span className="picture-none" aria-hidden />}
      <span>{label}</span>
    </button>
  );

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div ref={dialog} className="dialog tome picture-picker" role="dialog" aria-label="Choose a picture">
        <h2>Choose a picture</h2>
        <p className="muted">Shown until you add a portrait of your own.</p>
        <div className="picture-picker-body">
          <div className="picture-grid" role="radiogroup" aria-label="Automatic">
            {tile('auto', '', automatic, 'Automatic')}
          </div>
          {groups.map(([name, xs]) => (
            <section key={name}>
              <h3>{name}</h3>
              <div className="picture-grid" role="radiogroup" aria-label={name}>
                {xs.map((s) => tile(`${name}-${s.id}`, s.id, s.src, s.label))}
              </div>
            </section>
          ))}
        </div>
        <div className="row-form">
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </>,
    document.body,
  );
}
