// `bun scripts/cards.ts <list | spells <id> [--today] | notes <id> | render <cards.json> [--out <file.pdf>] [--allow-overflow]> [--db <path>]`
// Gathers what a character's cards are made of (spells with their SRD rules, campaign notes with their art)
// and prints card files as A4 PDFs of poker-size cards, 9 to a page. Used by the /create-card skill. Output is JSON.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { deriveCharacter, getCharacter, listCharacters } from '../server/characters';
import { openDb } from '../server/db';
import { readPlay } from '../server/play';
import type { Db } from '../server/sqlite';
import { getDetail, slugify } from '../server/srd';
import { fallbackImage } from '../src/components/notes/common';
import { knownSpells } from '../src/lib/character';
import { NOTE_FIELDS, NOTE_KINDS, type NoteKind } from '../src/shared/types';
import { cardsHtml } from './cards/html';
import { asCards, type SpellCard } from './cards/types';
import { defaultDbPath } from './lore';

const USAGE = 'usage: bun scripts/cards.ts <list | spells <id> [--today] | notes <id> | render <cards.json> [--out <file.pdf>] [--allow-overflow]> [--db <path>]';
const ROOT = resolve(import.meta.dir, '..');
const PUBLIC = join(ROOT, 'public');

/** Where PDFs go unless --out says otherwise. */
export const defaultOutDir = (home = homedir()) => join(home, 'Documents', 'Adventurers Journal', 'cards');

type SpellOut = Omit<SpellCard, 'text'> & { text: string | null; srd: string | null };

/**
 * Spells as cards, with the SRD rules as `text`, or `text: null` when the SRD has none. By default every spell
 * on the sheet; with `today`, the hand the Spells tab shows: chosen cantrips, prepared spells and always-known ones.
 */
async function spells(db: Db, id: number, today = false): Promise<{ character: string; spells: SpellOut[] }> {
  const c = deriveCharacter(db, id);
  const seen = new Set<string>();
  const out: SpellOut[] = [];
  for (const s of today ? knownSpells(c, readPlay(db, id).state) : c.spells) {
    if (seen.has(s.name)) continue;
    seen.add(s.name);
    let d = null;
    try {
      d = await getDetail(db, 'spells', slugify(s.name));
    } catch {
      // offline and not cached: treat as unknown, the skill asks the user
    }
    const meta = Object.fromEntries(d?.meta ?? []);
    const text = d?.paragraphs.map((p) => p.trim()).filter(Boolean).join('\n\n') || null;
    // Some 2024 SRD entries fold the components into the range: "Touch Component: V, S".
    const rawRange = d?.spell?.range || meta.Range || '';
    const folded = /^(.*?)\s*Components?:\s*(.+)$/i.exec(rawRange);
    out.push({
      kind: 'spell',
      name: s.name,
      level: d?.spell?.level ?? s.level,
      school: d?.spell?.school || undefined,
      castingTime: d?.spell?.castingTime || meta['Casting time'],
      range: (folded ? folded[1] : rawRange) || undefined,
      components: meta.Components || folded?.[2],
      duration: meta.Duration,
      concentration: d?.spell?.concentration ?? false,
      ritual: d?.spell?.ritual ?? false,
      source: s.source,
      ...(s.note ? { note: s.note } : {}),
      text,
      srd: d?.source ?? null,
    });
  }
  return { character: c.name, spells: out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)) };
}

interface NoteRow {
  id: number;
  kind: string;
  title: string;
  body: string;
  fields_json: string;
  has_image: number;
}

/** The character's campaign notes as cards: the note's own image, else the picture the Notes tab stands in with. */
function notes(db: Db, id: number) {
  const dto = getCharacter(db, id);
  const rows = dto.campaignId
    ? (db
        .query('SELECT id, kind, title, body, fields_json, image IS NOT NULL AS has_image FROM notes WHERE campaign_id = ? ORDER BY kind, title COLLATE NOCASE')
        .all(dto.campaignId) as NoteRow[])
    : [];
  return {
    character: dto.name,
    notes: rows.map((r) => {
      const kind = (NOTE_KINDS as readonly string[]).includes(r.kind) ? (r.kind as NoteKind) : 'note';
      const fields = JSON.parse(r.fields_json || '{}') as Record<string, string>;
      const labelled = NOTE_FIELDS[kind].filter((f) => f.key !== 'figure' && fields[f.key]?.trim()).map((f) => ({ label: f.label, value: fields[f.key] }));
      return {
        kind: 'note' as const,
        noteId: r.id,
        noteKind: kind,
        title: r.title,
        subtitle: labelled.slice(0, 3).map((f) => f.value).join(' · ') || undefined,
        fields: labelled,
        image: r.has_image ? `note:${r.id}` : fallbackImage({ id: r.id, kind, fields }),
        text: r.body,
      };
    }),
  };
}

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const fileUrl = (path: string) => {
  const type = MIME[extname(path).toLowerCase()];
  return type && existsSync(path) ? `data:${type};base64,${readFileSync(path).toString('base64')}` : null;
};

/** Turns a card's image reference into a data: URL, so the sheet HTML stands alone. */
function imageResolver(db: () => Db) {
  return (src: string): string | null => {
    if (src.startsWith('data:image/')) return src;
    const note = /^note:(\d+)$/.exec(src);
    if (note) return (db().query('SELECT image FROM notes WHERE id = ?').get(Number(note[1])) as { image: string | null } | null)?.image ?? null;
    if (src.startsWith('/')) {
      const inPublic = resolve(PUBLIC, `.${src}`);
      if (inPublic.startsWith(PUBLIC) && existsSync(inPublic)) return fileUrl(inPublic);
      return fileUrl(src); // an absolute file path, e.g. a /campaign-image PNG
    }
    return null;
  };
}

/** A path that doesn't overwrite an earlier PDF: cards.pdf, cards-2.pdf, … */
function freshPath(path: string) {
  if (!existsSync(path)) return path;
  const ext = extname(path);
  for (let i = 2; ; i++) {
    const p = `${path.slice(0, -ext.length)}-${i}${ext}`;
    if (!existsSync(p)) return p;
  }
}

/** Builds the Electron printer and runs it on the sheet HTML. */
async function printPdf(html: string, out: string, allowOverflow = false): Promise<{ code: number; result: Record<string, unknown> }> {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, 'cards', 'pdf.ts')],
    target: 'node',
    format: 'esm',
    outdir: join(ROOT, 'dist-electron'),
    naming: 'cards-pdf.js',
    external: ['electron'],
  });
  if (!built.success) return { code: 1, result: { error: built.logs.map(String).join('\n') } };
  const electron = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
  if (!existsSync(electron)) return { code: 1, result: { error: 'Electron is not installed. Run `bun install`, then `bun node_modules/electron/install.js` if its binary is still missing.' } };
  const work = mkdtempSync(join(tmpdir(), 'cards-'));
  try {
    const page = join(work, 'cards.html');
    const result = join(work, 'result.json');
    writeFileSync(page, html);
    const run = Bun.spawnSync([electron, join(ROOT, 'dist-electron', 'cards-pdf.js'), page, out, result, ...(allowOverflow ? ['allow-overflow'] : [])], { stdout: 'pipe', stderr: 'pipe' });
    if (!existsSync(result)) return { code: 1, result: { error: `Electron exited with ${run.exitCode}: ${run.stderr.toString().slice(-800)}` } };
    return { code: run.exitCode ?? 1, result: JSON.parse(readFileSync(result, 'utf8')) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Runs one command; returns the exit code and what to print. Exported for tests. */
export async function runCards(argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ code: number; out: string }> {
  const args = [...argv];
  const option = (name: string) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
  const dbPath = option('--db') ?? defaultDbPath(env);
  const outArg = option('--out');
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 && !!args.splice(i, 1);
  };
  const allowOverflow = flag('--allow-overflow');
  const today = flag('--today');
  const [cmd, arg] = args;
  const fail = (msg: string, code = 1) => ({ code, out: JSON.stringify({ error: msg }) });
  const ok = (body: unknown) => ({ code: 0, out: JSON.stringify(body, null, 2) });

  if (!['list', 'spells', 'notes', 'render'].includes(cmd ?? '')) return fail(USAGE, 2);
  const id = Number(arg);
  if ((cmd === 'spells' || cmd === 'notes') && !(Number.isInteger(id) && id > 0)) return fail(`${USAGE}\n(character id must be a positive integer)`, 2);
  if (cmd === 'render' && !arg) return fail(USAGE, 2);
  const hasDb = dbPath === ':memory:' || existsSync(dbPath);
  if (cmd !== 'render' && !hasDb) return fail(`No journal database at ${dbPath}. Open the app once, or pass --db / DND_DB.`);

  let db: Db | null = null;
  const getDb = () => {
    if (!hasDb) throw new Error(`No journal database at ${dbPath} to read note images from.`);
    return (db ??= openDb(dbPath));
  };
  try {
    if (cmd === 'list') return ok(listCharacters(getDb()).map((c) => ({ id: c.id, name: c.name, subtitle: c.subtitle })));
    if (cmd === 'spells') return ok(await spells(getDb(), id, today));
    if (cmd === 'notes') return ok(notes(getDb(), id));

    let cards;
    try {
      cards = asCards(JSON.parse(readFileSync(arg!, 'utf8')));
    } catch (e) {
      return fail(`Invalid card file ${arg}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const html = cardsHtml(cards, imageResolver(getDb));
    const out = resolve(outArg ?? join(defaultOutDir(), `cards-${new Date().toISOString().slice(0, 10)}.pdf`));
    mkdirSync(resolve(out, '..'), { recursive: true });
    const { code, result } = await printPdf(html, freshPath(out), allowOverflow);
    return code === 0 ? ok({ ...result, cards: cards.length }) : { code, out: JSON.stringify(result, null, 2) };
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  } finally {
    (db as Db | null)?.close();
  }
}

if (import.meta.main) {
  const { code, out } = await runCards(process.argv.slice(2));
  (code ? console.error : console.log)(out);
  process.exit(code);
}
