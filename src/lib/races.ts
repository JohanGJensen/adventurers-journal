// The race pictures (public/races): a male and a female one for each race the app names. And the creature pictures
// (public/creatures): a few roles for each monstrous people, for NPCs.
import { CREATURE_NAMES, SPECIES_NAMES } from '../shared/types';

export const FIGURES = ['male', 'female'] as const;
export type Figure = (typeof FIGURES)[number];

const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean).join(' ');

/** Names that don't contain the race's own. */
const ALSO: Record<string, string> = { drow: 'elf' };

/** [words to look for, slug], longest first so "half elf" wins over "elf". */
const NAMES: [string, string][] = [
  ...SPECIES_NAMES.map((n): [string, string] => [words(n), words(n).replace(/ /g, '-')]),
  ...Object.entries(ALSO),
].sort((a, b) => b[0].length - a[0].length);

/** The race a free-text value names, as a picture slug: "Wood Elf" -> "elf", "half elf" -> "half-elf"; null if it's none of ours. */
export function raceSlug(text: string | undefined): string | null {
  const t = ` ${words(text ?? '')} `;
  return NAMES.find(([n]) => t.includes(` ${n} `))?.[1] ?? null;
}

export function raceImage(text: string | undefined, figure: Figure): string | null {
  const slug = raceSlug(text);
  return slug && `/races/${slug}-${figure}.webp`;
}

/** The roles each creature has a picture of; orcs have their race pictures as well. */
export const CREATURES: Record<string, readonly string[]> = {
  goblin: ['cutthroat', 'shaman', 'boss'],
  hobgoblin: ['legionary', 'captain', 'warcaster'],
  bugbear: ['ambusher', 'brute', 'chieftain'],
  gnoll: ['stalker', 'pack-lord'],
  orc: ['chief'],
};

const CREATURE_WORDS = [...new Set([...CREATURE_NAMES.map(words), ...Object.keys(CREATURES)])];

/** The creature a free-text value names, as a picture slug: "Goblin boss" -> "goblin"; null if it's none we have pictures of. */
export function creatureSlug(text: string | undefined): string | null {
  const t = ` ${words(text ?? '')} `;
  return CREATURE_WORDS.find((n) => t.includes(` ${n} `) && CREATURES[n]) ?? null;
}

export const creatureImage = (creature: string, role: string) => `/creatures/${creature}-${role}.webp`;

/** A picture an NPC can stand in with. `id` is what the note's `picture` field stores. */
export interface StandIn {
  id: string;
  src: string;
  label: string;
  group: 'race' | 'creature';
  /** the race or creature slug, to find the ones matching an NPC's race */
  slug: string;
}

const title = (s: string) => s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Every stand-in picture: the races' (the same ones characters get), then the creatures'. */
export const STAND_INS: readonly StandIn[] = [
  ...SPECIES_NAMES.flatMap((n) => {
    const slug = raceSlug(n)!;
    return FIGURES.map((f): StandIn => ({ id: `races/${slug}-${f}`, src: `/races/${slug}-${f}.webp`, label: `${n}, ${f}`, group: 'race', slug }));
  }),
  ...Object.entries(CREATURES).flatMap(([slug, roles]) =>
    roles.map((r): StandIn => ({ id: `creatures/${slug}-${r}`, src: creatureImage(slug, r), label: `${title(slug)} ${r.replace(/-/g, ' ')}`, group: 'creature', slug })),
  ),
];

export const findStandIn = (id: string | undefined): StandIn | undefined => (id ? STAND_INS.find((s) => s.id === id) : undefined);

/** The pictures of the race or creature a free-text race names ("Goblin" -> the goblin roles, "Orc" -> both). */
export const matchingStandIns = (race: string | undefined): StandIn[] => {
  const r = raceSlug(race);
  const c = creatureSlug(race);
  return STAND_INS.filter((s) => (s.group === 'race' ? s.slug === r : s.slug === c));
};
