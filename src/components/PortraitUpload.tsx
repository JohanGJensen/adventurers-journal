// Opens the portrait menu for a hero: a picture from the computer (framed first), or one of the race and creature
// pictures to stand in. Saves through PATCH /characters/:id. 'overlay' wraps the portrait itself; 'badge' is a
// small quill button, so the portrait can do something else (open the hero).
import { useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/client';
import { toast } from '../lib/toast';
import type { CharacterDto } from '../shared/types';
import { usePortraitPicker } from './PortraitCropper';
import { PortraitMenu, type PortraitChoice } from './PortraitMenu';

export const Quill = () => (
  <svg className="portrait-upload-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 4c-6 1-11 5-13 12l-2 4" />
    <path d="M20 4c-1 5-4 9-9 11" />
    <path d="M9 13l3 3" />
  </svg>
);

export function PortraitUpload({
  characterId,
  name,
  subtitle = '',
  portrait,
  race,
  picture,
  automatic,
  onSaved,
  variant = 'overlay',
  children,
}: {
  characterId: number;
  name: string;
  /** a line under the name in the menu, e.g. "Elf · Druid 3" */
  subtitle?: string;
  /** the hero's own picture, if any */
  portrait: string | null;
  race: string;
  /** the stand-in picked in the menu (a STAND_INS id), if any */
  picture: string | null;
  /** what stands in without a picked one */
  automatic: string | null;
  onSaved: (dto: CharacterDto) => void;
  variant?: 'overlay' | 'badge';
  /** the portrait image or initials; not used by the badge */
  children?: ReactNode;
}) {
  const hasPortrait = !!portrait;
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const picker = usePortraitPicker();

  const save = async (patch: { portrait?: string | null; picture?: string | null }, done: string) => {
    setBusy(true);
    try {
      const r = await api<CharacterDto>('PATCH', `/characters/${characterId}`, patch);
      if (r.error !== undefined) return toast(`Could not save the portrait: ${r.error}`, 'error');
      onSaved(r.data);
      toast(done);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };

  const use = async (c: PortraitChoice) => {
    close();
    if ('file' in c) {
      let url: string | null;
      try {
        url = await picker.pick(c.file);
      } catch (e) {
        return toast(e instanceof Error ? e.message : String(e), 'error');
      }
      if (url) await save({ portrait: url }, `New portrait for ${name}`);
      return;
    }
    // A stand-in only shows without a portrait of their own, so picking one removes that.
    await save({ portrait: null, picture: c.standIn || null }, `New picture for ${name}`);
  };

  const label = hasPortrait ? `Change ${name}’s portrait` : `Add a portrait for ${name}`;
  const badge = variant === 'badge';
  return (
    <div className={`portrait-upload ${badge ? 'badge' : ''} ${busy ? 'busy' : ''}`}>
      <button
        ref={opener}
        type="button"
        className={badge ? 'portrait-upload-badge' : 'portrait-upload-label'}
        title={label}
        aria-label={label}
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        {badge ? (
          <Quill />
        ) : (
          <>
            {children}
            <span className="portrait-upload-overlay" aria-hidden="true">
              <Quill />
              <span>{busy ? 'Inking…' : hasPortrait ? 'Change portrait' : 'Add portrait'}</span>
            </span>
          </>
        )}
      </button>
      {hasPortrait && !busy && (
        <button
          type="button"
          className="portrait-remove"
          aria-label={`Remove ${name}’s portrait`}
          title="Remove portrait"
          onClick={() => confirm(`Remove ${name}’s portrait?`) && void save({ portrait: null }, `Portrait removed from ${name}`)}
        >
          ×
        </button>
      )}
      {open && (
        <PortraitMenu
          title={name}
          subtitle={subtitle}
          race={race}
          image={portrait}
          picked={picture ?? ''}
          automatic={automatic}
          onUse={(c) => void use(c)}
          onClose={close}
        />
      )}
      {picker.dialog}
    </div>
  );
}
