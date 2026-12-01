import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { factLine, fallbackImage } from '../src/components/notes/common';
import { FIGURES, raceImage, raceSlug } from '../src/lib/races';
import { SPECIES_NAMES } from '../src/shared/types';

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
    for (const race of ['Bugbear', '']) {
      expect(fallbackImage({ id: 1, kind: 'npc', fields: { race } })).toBe('/fallbacks/npc.png');
      expect(fallbackImage({ id: 1, kind: 'player', fields: { race } })).toBeNull();
    }
    expect(fallbackImage({ kind: 'npc', fields: {} })).toBe('/fallbacks/npc.png');
    expect(fallbackImage({ kind: 'place', fields: { type: 'town', race: 'Orc' } })).toBe('/fallbacks/place-town.png');
  });

  test('the picture choice is not shown as a fact', () => {
    expect(factLine({ kind: 'npc', fields: { race: 'Orc', figure: 'male' } })).toBe('Orc');
  });
});
