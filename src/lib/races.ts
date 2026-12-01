// The race pictures (public/races): a male and a female one for each race the app names.
import { SPECIES_NAMES } from '../shared/types';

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
