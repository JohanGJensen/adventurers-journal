import { Fragment, useRef, useState, type ReactNode } from 'react';
import { parseBlocks, parseInline, type Inline } from '../../lib/markdown';
import { resolveName, segmentText, type LinkIndex } from '../../shared/noteLinks';
import { NOTE_FIELDS, type Note, type NoteKind } from '../../shared/types';
import { PortraitMenu, type PortraitChoice } from '../PortraitMenu';
import { Quill } from '../PortraitUpload';
import { fallbackImage, isPortraitKind, kindName, parseAt, portraitInfo } from './common';

export interface LinkHandlers {
  /** The page URL of note `id`, for new-tab opens. */
  href: (id: number) => string;
  /** Open note `id`. */
  onLink: (id: number) => void;
  /** Create a note for a [[target]] that doesn't exist yet. */
  onMissing: (title: string, kind?: NoteKind) => void;
  /** Show (id + anchor) or hide (null) the hover preview. */
  onPreview: (id: number | null, anchor?: HTMLElement) => void;
}

export function NoteLink({ id, children, auto, h }: { id: number; children: ReactNode; auto?: boolean; h: LinkHandlers }) {
  return (
    <a
      href={h.href(id)}
      className={`note-link${auto ? ' auto' : ''}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        h.onPreview(null);
        h.onLink(id);
      }}
      onMouseEnter={(e) => h.onPreview(id, e.currentTarget)}
      onMouseLeave={() => h.onPreview(null)}
      onFocus={(e) => h.onPreview(id, e.currentTarget)}
      onBlur={() => h.onPreview(null)}
    >
      {children}
    </a>
  );
}

function MissingLink({ title, kind, children, h }: { title: string; kind?: NoteKind; children: ReactNode; h: LinkHandlers }) {
  return (
    <button type="button" className="note-link missing" title={`No note “${title}” yet — click to create it`} onClick={() => h.onMissing(title, kind)}>
      {children}
    </button>
  );
}

/** Renders plain text with its links; `seen` spans one block so a name auto-links once per paragraph. */
function LinkedText({ text, index, seen, h }: { text: string; index: LinkIndex; seen: Set<number>; h: LinkHandlers }) {
  return (
    <>
      {segmentText(text, index, seen).map((s, i) =>
        s.t === 'text' ? (
          <Fragment key={i}>{s.text}</Fragment>
        ) : s.t === 'link' ? (
          <NoteLink key={i} id={s.id} auto={s.auto} h={h}>{s.text}</NoteLink>
        ) : (
          <MissingLink key={i} title={s.target} h={h}>{s.text}</MissingLink>
        ),
      )}
    </>
  );
}

function Inlines({ nodes, index, seen, h }: { nodes: Inline[]; index: LinkIndex; seen: Set<number>; h: LinkHandlers }) {
  return (
    <>
      {nodes.map((n, i) =>
        n.t === 'text' ? (
          <LinkedText key={i} text={n.text} index={index} seen={seen} h={h} />
        ) : n.t === 'code' ? (
          <code key={i}>{n.text}</code>
        ) : n.t === 'strong' ? (
          <strong key={i}><Inlines nodes={n.children} index={index} seen={seen} h={h} /></strong>
        ) : (
          <em key={i}><Inlines nodes={n.children} index={index} seen={seen} h={h} /></em>
        ),
      )}
    </>
  );
}

export function NoteBody({ text, index, h }: { text: string; index: LinkIndex; h: LinkHandlers }) {
  const line = (s: string, seen: Set<number>) => <Inlines nodes={parseInline(s)} index={index} seen={seen} h={h} />;
  const lines = (ls: string[]) => {
    const seen = new Set<number>();
    return ls.map((l, i) => (
      <Fragment key={i}>
        {i > 0 && <br />}
        {line(l, seen)}
      </Fragment>
    ));
  };
  return (
    <div className="note-body prose">
      {parseBlocks(text).map((b, i) => {
        switch (b.t) {
          case 'h': {
            const H = `h${b.level + 2}` as 'h3' | 'h4' | 'h5';
            return <H key={i}>{line(b.text, new Set())}</H>;
          }
          case 'p':
            return <p key={i}>{lines(b.lines)}</p>;
          case 'quote':
            return <blockquote key={i}>{lines(b.lines)}</blockquote>;
          case 'hr':
            return <hr key={i} />;
          default: {
            const L = b.t;
            const seen = new Set<number>();
            return <L key={i}>{b.items.map((it, j) => <li key={j}>{line(it, seen)}</li>)}</L>;
          }
        }
      })}
    </div>
  );
}

interface ViewProps {
  note: Note;
  index: LinkIndex;
  backlinks: Pick<Note, 'id' | 'title' | 'kind'>[] | null;
  h: LinkHandlers;
  onTag: (tag: string) => void;
  onEdit: () => void;
  /** For players and NPCs: the portrait opens the portrait menu, and a choice saves at once. */
  portrait?: { busy: boolean; onChoose: (c: PortraitChoice) => void };
}

export function NoteView({ note, index, backlinks, h, onTag, onEdit, portrait }: ViewProps) {
  const facts = NOTE_FIELDS[note.kind].filter((f) => note.fields[f.key] && !f.editorOnly);
  const image = note.image ?? fallbackImage(note);
  const [choosing, setChoosing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const info = portrait ? portraitInfo(note, note.image) : null;
  const close = () => {
    setChoosing(false);
    opener.current?.focus();
  };
  const img = image ? <img src={image} alt={note.image ? note.title : ''} /> : null;
  return (
    <div className="k-note-spread">
      <article className={`note-read kind-${note.kind} ${image || portrait ? 'has-image' : ''}`}>
        {(image || portrait) && (
          // Beside the title (and the facts, when there are any). Without an image of its own the note shows its kind's stand-in.
          <figure
            // A stand-in keeps is-picture (it's not an uploaded portrait); its round frame comes from .is-fallback.
            className={`note-image ${note.image && isPortraitKind(note.kind) ? 'is-portrait' : 'is-picture'} ${note.image ? '' : 'is-fallback'}`}
            style={{ gridRowEnd: facts.length ? 'span 2' : 'span 1' }}
          >
            {portrait && info ? (
              <>
                <button
                  ref={opener}
                  type="button"
                  className={`note-portrait-btn ${portrait.busy ? 'busy' : ''}`}
                  aria-label={info.face ? `Change ${info.title}’s portrait` : `Choose a portrait for ${info.title}`}
                  title={info.face ? 'Change portrait' : 'Choose a portrait'}
                  // aria-disabled, not disabled: a disabled button drops focus, and focus should stay on the portrait while it saves
                  aria-disabled={portrait.busy}
                  onClick={() => !portrait.busy && setChoosing(true)}
                >
                  {img ?? <span className="note-portrait-none" aria-hidden />}
                  <span className="note-portrait-over" aria-hidden>
                    <Quill />
                    <span>{portrait.busy ? 'Saving…' : info.face ? 'Change portrait' : 'Choose a portrait'}</span>
                  </span>
                  <span className="note-portrait-quill" aria-hidden><Quill /></span>
                </button>
                <figcaption>{info.faceSource}</figcaption>
              </>
            ) : (
              img
            )}
          </figure>
        )}
        {portrait && info && choosing && (
          <PortraitMenu
            title={info.title}
            subtitle={info.subtitle}
            race={note.fields.race}
            image={note.image}
            picked={note.fields.picture ?? ''}
            automatic={info.auto}
            onUse={(c) => {
              close();
              portrait.onChoose(c);
            }}
            onClose={close}
          />
        )}
        <header className="note-read-head">
          <div>
            <span className={`kind-badge kind-${note.kind}`}>{kindName(note.kind)}</span>
            <h2>{note.title}</h2>
            {note.aliases.length > 0 && <p className="note-aka">Also known as {note.aliases.join(', ')}</p>}
          </div>
          <button className="btn ghost small" onClick={onEdit} title="Edit (Ctrl+E)">Edit</button>
        </header>

        {facts.length > 0 && (
          <dl className="note-facts">
            {facts.map((f) => {
              const v = note.fields[f.key];
              const target = f.ref ? resolveName(index, v) : undefined;
              return (
                <div key={f.key} className={`fact fact-${f.key} ${f.key === 'status' ? `status-${v.replace(' ', '-')}` : ''}`}>
                  <dt>{f.label}</dt>
                  <dd>
                    {target ? (
                      <NoteLink id={target.id} h={h}>{v}</NoteLink>
                    ) : f.ref && !f.loose ? (
                      <MissingLink title={v} kind={f.ref} h={h}>{v}</MissingLink>
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        {note.body.trim() ? (
          <NoteBody text={note.body} index={index} h={h} />
        ) : (
          <p className="hint">
            Nothing written yet. <button className="linkish" onClick={onEdit}>Start writing</button>
          </p>
        )}

        <footer className="note-read-foot">
          {note.tags.length > 0 && (
            <div className="chips">
              {note.tags.map((t) => (
                <button key={t} className="chip note-tag" onClick={() => onTag(t)} title={`Show notes tagged “${t}”`}>#{t}</button>
              ))}
            </div>
          )}
          <p className="hint">Updated {parseAt(note.updatedAt).toLocaleString()}</p>
        </footer>
      </article>
      {/* Under the page, so the note's text keeps the panel's full width. */}
      <aside className="k-mentions backlinks" aria-labelledby="k-mentions-h">
        <h3 id="k-mentions-h">Mentioned in</h3>
        {backlinks === null ? (
          <p className="hint">…</p>
        ) : backlinks.length ? (
          <ul>
            {backlinks.map((b) => (
              <li key={b.id}>
                <span className={`kind-dot kind-${b.kind}`} aria-hidden /> <NoteLink id={b.id} h={h}>{b.title}</NoteLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">No other note mentions this one yet.</p>
        )}
      </aside>
    </div>
  );
}
