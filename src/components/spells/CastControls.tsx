import { useEffect, useRef, useState } from 'react';
import type { SpellEntry } from '../../data/supplement';
import type { Spellbook } from '../../hooks/useSpellbook';
import type { CastOpts } from '../../lib/casting';

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const RITUAL_TIP = 'Takes 10 extra minutes, no slot';
const FREE_TIP = 'Magic Initiate: once per long rest without a slot';

/**
 * The ways to cast one spell, shared by the list and the deck: a slot level (upcasting above the spell's own), a
 * ritual cast for ritual spells, and the Magic Initiate free cast. Casting a concentration spell while holding another
 * asks first, inline, since it would end the other.
 *
 * `compact` (the list) is a small select of free slot levels and one Cast button; otherwise (the deck) a button per
 * level. `askFirst` opens with the question already asked, for a cast started elsewhere (a card's second click);
 * `onSettle` reports that question answered either way, so the caller can forget it.
 */
export function CastControls({
  s,
  book,
  freeUsed,
  onCast,
  compact = false,
  showSlots = true,
  askFirst,
  onSettle,
}: {
  s: SpellEntry;
  book: Spellbook;
  freeUsed: boolean;
  onCast: (s: SpellEntry, opts?: CastOpts) => void;
  compact?: boolean;
  /** False for a character without spell slots: only ritual and free casts are offered. */
  showSlots?: boolean;
  askFirst?: CastOpts;
  onSettle?: () => void;
}) {
  const [ask, setAsk] = useState<CastOpts | null>(askFirst ?? null);
  /** Whether the question was opened from these controls (focus moves into it, and back out after). */
  const askedHere = useRef(false);
  const refocus = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  const slots = s.level > 0 ? book.slotsFor(s.level) : [];
  const [chosen, setChosen] = useState<number | null>(null);
  const level = chosen !== null && slots.includes(chosen) ? chosen : (slots[0] ?? null);
  const ritual = s.level > 0 && book.isRitual(s.name);
  const mi = s.level > 0 && s.source === 'Magic Initiate';
  const ends = book.wouldEnd(s);
  // Concentration ended some other way (the banner, a rest): the question is moot, so don't let it pop up later.
  useEffect(() => {
    if (!ends && ask) {
      setAsk(null);
      onSettle?.();
    }
  }, [ends, ask, onSettle]);
  // After the question closes, put keyboard focus back on these controls instead of losing it to the page.
  useEffect(() => {
    if (ask || !refocus.current) return;
    refocus.current = false;
    root.current?.querySelector<HTMLElement>('button:not(:disabled), select')?.focus();
  });
  const settle = () => {
    if (askedHere.current) refocus.current = true;
    askedHere.current = false;
    setAsk(null);
    onSettle?.();
  };
  const btn = (primary: boolean) => `btn${primary ? '' : ' ghost'}${compact ? ' small' : ''}`;

  const run = (opts: CastOpts = {}) => {
    if (ends) {
      askedHere.current = true;
      setAsk(opts);
    } else onCast(s, opts);
  };

  if (ask && ends) {
    return (
      <span className="k-cast-ask" role="group" aria-label={`Confirm casting ${s.name}`}>
        <span className="k-cast-ask-q">Casting {s.name} ends {ends}.</span>
        <button className="btn ghost small" autoFocus={askedHere.current} onClick={settle}>Keep {ends}</button>
        <button
          className="btn small"
          onClick={() => {
            settle();
            onCast(s, ask);
          }}
        >
          Cast anyway
        </button>
      </span>
    );
  }

  const slotCast =
    s.level === 0 ? (
      compact ? (
        // In the list a cantrip only needs a button when casting it changes something: concentration.
        book.isConc(s.name) && <button className={btn(false)} onClick={() => run()}>Cast</button>
      ) : (
        <button className="btn" onClick={() => run()}>Cast {s.name}</button>
      )
    ) : !showSlots ? null : compact ? (
      <>
        {slots.length > 1 && (
          <select className="k-slot-pick" aria-label={`Slot level for ${s.name}`} value={level ?? ''} onChange={(e) => setChosen(Number(e.target.value))}>
            {slots.map((l) => (
              <option key={l} value={l}>
                {ORD[l]}{l > s.level ? ' (upcast)' : ''}
              </option>
            ))}
          </select>
        )}
        <button className="btn small" disabled={level === null} onClick={() => level !== null && run({ slotLevel: level })}>
          {level !== null && level > s.level && slots.length === 1 ? `Cast (${ORD[level]} slot)` : 'Cast'}
        </button>
      </>
    ) : (
      slots.map((l, i) => (
        <button key={l} className={btn(i === 0)} onClick={() => run({ slotLevel: l })}>
          {i === 0 && l === s.level ? 'Cast' : 'Upcast'} at {ORD[l]}
        </button>
      ))
    );

  return (
    <span className="k-cast-controls" ref={root}>
      {slotCast}
      {ritual && (
        <button className={btn(false)} onClick={() => run({ ritual: true })} title={RITUAL_TIP} aria-label={`Cast ${s.name} as a ritual. ${RITUAL_TIP}`}>
          Ritual
        </button>
      )}
      {mi && (
        <button className={btn(false)} disabled={freeUsed} onClick={() => run({ free: true })} title={FREE_TIP}>
          {freeUsed ? 'Free cast used' : 'Free cast'}
        </button>
      )}
    </span>
  );
}
