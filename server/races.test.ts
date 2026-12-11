import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { factLine, fallbackImage, portraitInfo } from '../src/components/notes/common';
import { CREATURES, creatureSlug, FIGURES, matchingStandIns, raceImage, raceSlug, STAND_INS } from '../src/lib/races';
import { CREATURE_NAMES, SPECIES_NAMES } from '../src/shared/types';

describe('race pictures', () => {
  test('every race the app names has both pictures', () => {
    for (const n of SPECIES_NAMES)
      for (const f of FIGURES) expect([n, f, existsSync(join(import.meta.dir, '../public', raceImage(n, f)!))]).toEqual([n, f, true]);
  });

  test('free text finds its race, whole words only', () => {
    const cases: [string | undefined, string | null][] = [
      ['Elf', 'elf'], ['Wood Elf', 'elf'], ['Drow', 'elf'], ['half elf', 'half-elf'], ['Half-elf', 'half-elf'], ['HALF-ORC', 'half-orc'],
      ['orc', 'orc'], ['Forest Gnome', 'gnome'], ['halfling', 'halfling'], ['Goliath (frost)', 'goliath'], [' human ', 'human'],
      ['Elfling', null], ['Bugbear', null], ['', null], [undefined, null],
    ];
    for (const [text, slug] of cases) expect([text, raceSlug(text)]).toEqual([text, slug]);
  });

  test('stand-ins: NPCs and players get their race, else the hooded figure or nothing', () => {
    expect(fallbackImage({ id: 1, kind: 'npc', fields: { race: 'Orc', figure: 'male' } })).toBe('/races/orc-male.webp');
    expect(fallbackImage({ id: 1, kind: 'player', fields: { race: 'Orc', figure: 'female' } })).toBe('/races/orc-female.webp');
    // no choice: one or the other by note, always the same for the same note
    expect(fallbackImage({ id: 2, kind: 'npc', fields: { race: 'Orc' } })).toBe('/races/orc-male.webp');
    expect(fallbackImage({ id: 3, kind: 'npc', fields: { race: 'Orc' } })).toBe('/races/orc-female.webp');
    for (const race of ['Owlbear', '']) {
      expect(fallbackImage({ id: 1, kind: 'npc', fields: { race } })).toBe('/fallbacks/npc.png');
      expect(fallbackImage({ id: 1, kind: 'player', fields: { race } })).toBeNull();
    }
    expect(fallbackImage({ kind: 'npc', fields: {} })).toBe('/fallbacks/npc.png');
    expect(fallbackImage({ kind: 'place', fields: { type: 'town', race: 'Orc' } })).toBe('/fallbacks/place-town.png');
  });

  test('portrait menu inputs: own picture, then the picked one, then automatic', () => {
    const npc = { id: 2, kind: 'npc' as const, title: 'Old Wren', fields: { race: 'Human', role: 'ferrywoman' } };
    expect(portraitInfo(npc, null)).toMatchObject({
      title: 'Old Wren', subtitle: 'NPC · Human ferrywoman', auto: '/races/human-male.webp', face: '/races/human-male.webp', faceSource: 'Automatic, from the race',
    });
    const picked = portraitInfo({ ...npc, fields: { ...npc.fields, picture: 'creatures/orc-chief' } }, null);
    expect([picked.face, picked.faceSource, picked.auto]).toEqual(['/creatures/orc-chief.webp', 'Orc chief', '/races/human-male.webp']);
    expect(portraitInfo({ ...npc, fields: { ...npc.fields, picture: 'creatures/orc-chief' } }, '/api/notes/2/image')).toMatchObject({ face: '/api/notes/2/image', faceSource: 'Your picture' });
    // a player of a race we have no pictures of has no face yet, and the menu still has a heading
    expect(portraitInfo({ id: 1, kind: 'player', title: ' ', fields: { race: 'Owlfolk', class: 'Bard' } }, null)).toMatchObject({
      title: 'This player', subtitle: 'Player · Owlfolk Bard', auto: null, face: null, faceSource: 'A journal picture or your own',
    });
  });

  test('the picture choice is not shown as a fact', () => {
    expect(factLine({ kind: 'npc', fields: { race: 'Orc', figure: 'male' } })).toBe('Orc');
    expect(factLine({ kind: 'npc', fields: { race: 'Orc', picture: 'creatures/orc-chief' } })).toBe('Orc');
  });
});

describe('creature pictures and the NPC picture choice', () => {
  test('every stand-in picture exists, and ids are unique', () => {
    for (const s of STAND_INS) expect([s.id, existsSync(join(import.meta.dir, '../public', s.src))]).toEqual([s.id, true]);
    expect(new Set(STAND_INS.map((s) => s.id)).size).toBe(STAND_INS.length);
    expect(STAND_INS.filter((s) => s.group === 'race').length).toBe(SPECIES_NAMES.length * FIGURES.length);
  });

  test('every creature the Race field suggests has pictures', () => {
    for (const n of CREATURE_NAMES) expect([n, CREATURES[creatureSlug(n)!]?.length > 0]).toEqual([n, true]);
  });

  test('free text finds its creature, whole words only', () => {
    const cases: [string | undefined, string | null][] = [
      ['Goblin', 'goblin'], ['goblin boss', 'goblin'], ['Hobgoblin', 'hobgoblin'], ['Bugbear', 'bugbear'], ['Gnoll', 'gnoll'],
      ['Orc', 'orc'], ['Goblins', null], ['Elf', null], ['', null], [undefined, null],
    ];
    for (const [text, slug] of cases) expect([text, creatureSlug(text)]).toEqual([text, slug]);
  });

  test('a picked picture wins, for NPCs and players; an unknown one is ignored', () => {
    expect(fallbackImage({ id: 1, kind: 'npc', fields: { race: 'Elf', picture: 'creatures/goblin-shaman' } })).toBe('/creatures/goblin-shaman.webp');
    expect(fallbackImage({ id: 1, kind: 'npc', fields: { picture: 'races/dwarf-female' } })).toBe('/races/dwarf-female.webp');
    expect(fallbackImage({ id: 1, kind: 'npc', fields: { race: 'Orc', figure: 'male', picture: 'creatures/../x' } })).toBe('/races/orc-male.webp');
    expect(fallbackImage({ id: 1, kind: 'player', fields: { race: 'Orc', figure: 'male', picture: 'creatures/orc-chief' } })).toBe('/creatures/orc-chief.webp');
    // places and the rest never wear a person's picture
    expect(fallbackImage({ id: 1, kind: 'place', fields: { type: 'town', picture: 'creatures/orc-chief' } })).toBe('/fallbacks/place-town.png');
  });

  test('a creature NPC gets one of its roles, the same one for the same note', () => {
    const goblins = CREATURES.goblin.map((r) => `/creatures/goblin-${r}.webp`);
    const seen = [0, 1, 2].map((id) => fallbackImage({ id, kind: 'npc', fields: { race: 'Goblin' } }));
    expect(new Set(seen)).toEqual(new Set(goblins));
    expect(fallbackImage({ id: 1, kind: 'npc', fields: { race: 'Goblin' } })).toBe(seen[1]);
    // an orc keeps its race pictures until the chief is picked
    expect(fallbackImage({ id: 0, kind: 'npc', fields: { race: 'Orc' } })).toBe('/races/orc-male.webp');
  });

  test('the matching pictures come from the race and the creature', () => {
    expect(matchingStandIns('Orc').map((s) => s.id)).toEqual(['races/orc-male', 'races/orc-female', 'creatures/orc-chief']);
    expect(matchingStandIns('Wood Elf').map((s) => s.id)).toEqual(['races/elf-male', 'races/elf-female']);
    expect(matchingStandIns('Goblin').length).toBe(CREATURES.goblin.length);
    expect(matchingStandIns('Owlbear')).toEqual([]);
  });
});
