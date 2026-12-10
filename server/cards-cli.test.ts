import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCards } from '../scripts/cards';
import { cardsHtml, prose } from '../scripts/cards/html';
import { asCards, type SpellCard } from '../scripts/cards/types';
import { spellColour } from '../src/lib/spellColour';
import { deriveCharacter } from './characters';
import { openDb } from './db';
import { seedIfEmpty } from './seed';
import { slugify } from './srd';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const detail = (name: string) => ({
  name,
  spell: { level: 1, school: 'Conjuration', concentration: true, ritual: false, castingTime: 'Action', range: 'Touch Component: V, S' },
  meta: [['Duration', 'Concentration, up to 1 minute']],
  paragraphs: [`${name} does a thing.`, '  It does another.'],
  source: '2024 SRD',
});

/** A journal on disk with Faelan, every spell of his cached (so nothing goes online) and Entangle a known SRD miss. */
function journal() {
  const dir = mkdtempSync(join(tmpdir(), 'cards-cli-'));
  dirs.push(dir);
  const path = join(dir, 'dnd.sqlite');
  const db = openDb(path);
  seedIfEmpty(db);
  for (const s of deriveCharacter(db, 1).spells)
    db.query('INSERT OR REPLACE INTO srd_cache (kind, slug, data_json) VALUES (?, ?, ?)').run(
      'spells',
      slugify(s.name),
      s.name === 'Entangle' ? null : JSON.stringify(detail(s.name)),
    );
  db.close();
  const run = async (...args: string[]) => {
    const r = await runCards([...args, '--db', path]);
    return { code: r.code, body: JSON.parse(r.out) };
  };
  return { dir, run };
}

const spell = (name: string, over: Partial<SpellCard> = {}): SpellCard => ({ kind: 'spell', name, level: 1, school: 'Evocation', text: `${name} text.`, ...over });

describe('cards CLI', () => {
  test('list and spells: every spell on the sheet, with SRD text or null', async () => {
    const { run } = journal();
    expect((await run('list')).body).toEqual([{ id: 1, name: 'Faelan Mosswalker', subtitle: expect.any(String) }]);
    const { code, body } = await run('spells', '1');
    expect(code).toBe(0);
    const names = body.spells.map((s: SpellCard) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['Goodberry', 'Entangle', 'Druidcraft']));
    expect(body.spells.find((s: SpellCard) => s.name === 'Entangle').text).toBeNull();
    const cached = body.spells.find((s: SpellCard) => s.name === 'Druidcraft');
    // the components the 2024 SRD folds into the range are split back out
    expect(cached).toMatchObject({ kind: 'spell', range: 'Touch', components: 'V, S', text: 'Druidcraft does a thing.\n\nIt does another.' });
    expect(body.spells.map((s: SpellCard) => s.level)).toEqual([...body.spells.map((s: SpellCard) => s.level)].sort());
  });

  test('spells --today: the hand from play state, not the sheet', async () => {
    const { dir, run } = journal();
    const db = openDb(join(dir, 'dnd.sqlite'));
    db.query('INSERT OR REPLACE INTO srd_cache (kind, slug, data_json) VALUES (?, ?, ?)').run('spells', 'cure-wounds', JSON.stringify(detail('Cure Wounds')));
    db.query('INSERT INTO play_state (character_id, state_json, version) VALUES (1, ?, 1)').run(JSON.stringify({ chosenCantrips: ['Resistance'], prepared: ['Cure Wounds'] }));
    db.close();
    const names = (await run('spells', '1', '--today')).body.spells.map((s: SpellCard) => s.name);
    expect(names).toContain('Cure Wounds'); // prepared today, not on the sheet
    expect(names).toContain('Goodberry'); // always known (Magic Initiate)
    expect(names).not.toContain('Entangle'); // on the sheet, not prepared today
  });

  test('bad input', async () => {
    const { dir, run } = journal();
    expect((await run('spells', 'x')).code).toBe(2);
    expect((await run('shuffle')).code).toBe(2);
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify([{ kind: 'spell', name: 'Oops', level: 12, text: 'x' }]));
    const r = await run('render', bad);
    expect(r.code).toBe(1);
    expect(r.body.error).toContain('level must be 0-9');
  });
});

describe('asCards', () => {
  test('accepts an array or { cards }, rejects what it cannot print', () => {
    expect(asCards({ cards: [spell('Fire Bolt', { level: 0 })] })[0]).toMatchObject({ name: 'Fire Bolt', level: 0 });
    expect(asCards([{ kind: 'note', noteKind: 'npc', title: 'Rennek', text: 'Elderman.' }])[0]).toMatchObject({ kind: 'note', image: null });
    expect(() => asCards([])).toThrow('non-empty');
    expect(() => asCards([{ kind: 'monster', name: 'Owlbear' }])).toThrow('kind must be');
    expect(() => asCards([{ kind: 'spell', level: 1, text: 'x' }])).toThrow('name is missing');
    expect(() => asCards([spell('Blank', { text: '  ' })])).toThrow('text is empty');
  });
});

describe('cardsHtml', () => {
  test('9 cards to an A4 sheet, coloured and sigilled like the deck', () => {
    const cards = Array.from({ length: 10 }, (_, i) => spell(`Spell ${i}`));
    cards[0] = spell('Fire Bolt', { level: 0, school: 'Evocation', concentration: true });
    const html = cardsHtml(cards);
    const sheets = html.split('<section class="sheet">').slice(1);
    expect(sheets.map((s) => s.split('<article').length - 1)).toEqual([9, 1]);
    expect(html).toContain(`--c:${spellColour('Fire Bolt', 'Evocation').glow}`);
    expect(html).toContain('<svg class="sigil"');
    expect(html).toContain('Evocation cantrip');
    expect(html).toContain('class="seal conc"');
    expect(html).toContain('size: A4');
  });

  test('note images go through the resolver; text is escaped', () => {
    const html = cardsHtml([{ kind: 'note', noteKind: 'npc', title: '<Rennek>', image: 'note:7', text: 'x' }], (src) => (src === 'note:7' ? 'data:image/png;base64,AA' : null));
    expect(html).toContain('<img src="data:image/png;base64,AA"');
    expect(html).toContain('&lt;Rennek&gt;');
  });

  test('prose: links become words, dashes bullets, bold stays', () => {
    expect(prose('Met [[Rennek]] in [[Asbravn|the town]].\n- **Brave**')).toBe('<p>Met Rennek in the town.</p><p>• <b>Brave</b></p>');
  });
});
