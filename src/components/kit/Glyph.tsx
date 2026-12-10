/** Drawn glyphs for the small round icon buttons (.k-x, .k-step, .icon-btn, .close), in place of typed characters,
    so every medallion carries the same line weight. Decorative: the button carries the aria-label. */
const PATHS = {
  close: 'M7.5 7.5l9 9M16.5 7.5l-9 9',
  plus: 'M12 6.5v11M6.5 12h11',
  minus: 'M6.5 12h11',
  quill: 'M19 4c-6 1-10 6-12 13l-1.5 3M8.5 13.5c3 .2 5.5-1.2 7-4',
  recentre: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg className="k-glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
