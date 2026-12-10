// The cards /create-card prints. Claude writes them as JSON; `asCards` checks that file before rendering.

export interface SpellCard {
  kind: 'spell';
  name: string;
  /** 0 for a cantrip */
  level: number;
  school?: string;
  castingTime?: string;
  range?: string;
  components?: string;
  duration?: string;
  concentration?: boolean;
  ritual?: boolean;
  /** The rules, summarised to fit the card. */
  text: string;
  /** One short "At higher levels" line. */
  higher?: string;
  /** Where the spell comes from when it isn't the class list: "Magic Initiate", "Gnome". */
  source?: string;
  /** A sheet note, e.g. "Once per long rest without a slot". */
  note?: string;
}

export interface NoteCard {
  kind: 'note';
  /** npc, place, item, quest, faction, lore, player, session, note */
  noteKind: string;
  title: string;
  /** A short line under the title: role, attitude, quest status… */
  subtitle?: string;
  /** `note:<id>` for the note's own image, a path under public/ ("/fallbacks/npc.png"), or a data: URL. */
  image?: string | null;
  text: string;
}

export type Card = SpellCard | NoteCard;

const str = (v: unknown, where: string, optional = false): string | undefined => {
  if (v === undefined || v === null) {
    if (optional) return undefined;
    throw new Error(`${where} is missing`);
  }
  if (typeof v !== 'string') throw new Error(`${where} must be text`);
  return v;
};

const bool = (v: unknown, where: string): boolean | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') throw new Error(`${where} must be true or false`);
  return v;
};

/** Checks the card file: an array of cards, or `{ cards: [...] }`. Throws with the card and field that's wrong. */
export function asCards(data: unknown): Card[] {
  const list = Array.isArray(data) ? data : (data as { cards?: unknown })?.cards;
  if (!Array.isArray(list) || list.length === 0) throw new Error('expected a non-empty array of cards (or { "cards": [...] })');
  return list.map((raw, i): Card => {
    const c = raw as Record<string, unknown>;
    const at = `card ${i + 1}${typeof c?.name === 'string' ? ` (${c.name})` : typeof c?.title === 'string' ? ` (${c.title})` : ''}`;
    if (!c || typeof c !== 'object') throw new Error(`${at} is not an object`);
    if (c.kind === 'spell') {
      const level = c.level;
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 9) throw new Error(`${at}: level must be 0-9`);
      const text = str(c.text, `${at}: text`)!;
      if (!text.trim()) throw new Error(`${at}: text is empty`);
      return {
        kind: 'spell',
        name: str(c.name, `${at}: name`)!,
        level,
        school: str(c.school, `${at}: school`, true),
        castingTime: str(c.castingTime, `${at}: castingTime`, true),
        range: str(c.range, `${at}: range`, true),
        components: str(c.components, `${at}: components`, true),
        duration: str(c.duration, `${at}: duration`, true),
        concentration: bool(c.concentration, `${at}: concentration`),
        ritual: bool(c.ritual, `${at}: ritual`),
        text,
        higher: str(c.higher, `${at}: higher`, true),
        source: str(c.source, `${at}: source`, true),
        note: str(c.note, `${at}: note`, true),
      };
    }
    if (c.kind === 'note') {
      return {
        kind: 'note',
        noteKind: str(c.noteKind, `${at}: noteKind`)!,
        title: str(c.title, `${at}: title`)!,
        subtitle: str(c.subtitle, `${at}: subtitle`, true),
        image: str(c.image, `${at}: image`, true) ?? null,
        text: str(c.text, `${at}: text`)!,
      };
    }
    throw new Error(`${at}: kind must be "spell" or "note"`);
  });
}
