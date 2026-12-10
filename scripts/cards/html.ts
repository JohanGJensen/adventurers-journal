// Lays cards out as printable A4 sheets: poker-size cards (63×88 mm), 3×3 to a page, with crop marks.
// The look is a print version of the spell deck's cards (src/styles/spelltab.css .k-card-spell): parchment,
// a gilt frame, a level plaque, and an arched art window glowing in the spell's colour around its school sigil.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SchoolIcon } from '../../src/components/SchoolIcon';
import { kindName } from '../../src/components/notes/common';
import { spellColour } from '../../src/lib/spellColour';
import { NOTE_KIND_LABELS, type NoteKind } from '../../src/shared/types';
import { ORD, ROMAN } from '../../src/shared/spellLevels';
import type { Card, NoteCard, SpellCard } from './types';

export const CARD_MM = { w: 63, h: 88 } as const;
export const PAGE_MM = { w: 210, h: 297 } as const;
export const PER_PAGE = 9;
const MARGIN = { x: (PAGE_MM.w - 3 * CARD_MM.w) / 2, y: (PAGE_MM.h - 3 * CARD_MM.h) / 2 };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Card text as paragraphs: [[Target|label]] and [[Target]] links become plain words, list dashes bullets, **bold** stays bold. */
export function prose(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim().replace(/^#{1,6}\s+/, '').replace(/^[-*]\s+/, '• '))
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\s)_(.+?)_(?=\s|$|[.,;:!?])/g, '$1<i>$2</i>')}</p>`)
    .join('');
}

const sigil = (school?: string) => renderToStaticMarkup(createElement(SchoolIcon, { school, className: 'sigil' }));

const schoolLine = (c: SpellCard) => {
  const school = c.school?.trim() ?? '';
  if (c.level === 0) return school ? `${school} cantrip` : 'Cantrip';
  return `${ORD[c.level]}-level ${school}`.trim();
};

const stat = (label: string, value?: string) => (value ? `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>` : '');

function spellCard(c: SpellCard): string {
  const { glow, deep } = spellColour(c.name, c.school);
  const seals = [c.concentration ? '<span class="seal conc" title="Concentration">C</span>' : '', c.ritual ? '<span class="seal ritual" title="Ritual">R</span>' : ''].join('');
  const foot = [c.source && c.source !== 'Class' ? esc(c.source) : '', c.note ? esc(c.note) : ''].filter(Boolean).join(' · ');
  return `<article class="card spell" data-name="${esc(c.name)}" style="--c:${glow};--d:${deep}">
  <span class="lv">${ROMAN[c.level] ?? c.level}</span>
  <div class="art"><span class="stars"></span><span class="halo"></span>${sigil(c.school)}</div>
  <h2 class="name">${esc(c.name)}</h2>
  <p class="sub">${esc(schoolLine(c))}</p>
  <dl class="stats">${stat('Casting', c.castingTime)}${stat('Range', c.range)}${stat('Components', c.components)}${stat('Duration', c.duration)}</dl>
  <div class="card-text">${prose(c.text)}${c.higher ? `<p class="higher"><b>Higher levels.</b> ${esc(c.higher)}</p>` : ''}</div>
  ${seals || foot ? `<footer class="foot">${seals}${foot ? `<span>${foot}</span>` : ''}</footer>` : ''}
</article>`;
}

const kindLabel = (k: string) => (k in NOTE_KIND_LABELS ? kindName(k as NoteKind) : k.charAt(0).toUpperCase() + k.slice(1));

function noteCard(c: NoteCard, image: (src: string) => string | null): string {
  const src = c.image ? image(c.image) : null;
  const people = c.noteKind === 'npc' || c.noteKind === 'player';
  const art = src
    ? `<img src="${src}" alt="" style="object-position:${people ? '50% 20%' : '50% 50%'}">`
    : '<span class="stars"></span>';
  return `<article class="card note ${src ? '' : 'no-art'}" data-name="${esc(c.title)}" style="--c:#e0b456;--d:#4a3008">
  <span class="lv">${esc(kindLabel(c.noteKind))}</span>
  <div class="art">${art}</div>
  <h2 class="name">${esc(c.title)}</h2>
  ${c.subtitle ? `<p class="sub">${esc(c.subtitle)}</p>` : ''}
  <div class="card-text">${prose(c.text)}</div>
</article>`;
}

/** Crop marks in the page margin, on every cut line, so the stacked cards can be cut apart with a ruler. */
function cropMarks(): string {
  const xs = [0, 1, 2, 3].map((i) => MARGIN.x + i * CARD_MM.w);
  const ys = [0, 1, 2, 3].map((i) => MARGIN.y + i * CARD_MM.h);
  const gap = 1.5;
  const v = xs.flatMap((x) => [
    `<i class="cut v" style="left:${x}mm;top:0;height:${MARGIN.y - gap}mm"></i>`,
    `<i class="cut v" style="left:${x}mm;bottom:0;height:${MARGIN.y - gap}mm"></i>`,
  ]);
  const h = ys.flatMap((y) => [
    `<i class="cut h" style="top:${y}mm;left:0;width:${MARGIN.x - gap}mm"></i>`,
    `<i class="cut h" style="top:${y}mm;right:0;width:${MARGIN.x - gap}mm"></i>`,
  ]);
  return [...v, ...h].join('');
}

const CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { position: relative; width: ${PAGE_MM.w}mm; height: ${PAGE_MM.h}mm; overflow: hidden; break-after: page; }
.sheet:last-child { break-after: auto; }
.grid { position: absolute; left: ${MARGIN.x}mm; top: ${MARGIN.y}mm; display: grid;
  grid-template-columns: repeat(3, ${CARD_MM.w}mm); grid-template-rows: repeat(3, ${CARD_MM.h}mm); }
.cut { position: absolute; background: #9a8a70; }
.cut.v { width: .15mm; margin-left: -.075mm; }
.cut.h { height: .15mm; margin-top: -.075mm; }

.card { position: relative; width: ${CARD_MM.w}mm; height: ${CARD_MM.h}mm; overflow: hidden;
  display: flex; flex-direction: column; padding: 3.2mm 3.4mm 2.6mm; text-align: center;
  color: #2e2214; font: 7pt/1.22 'EB Garamond', Garamond, Georgia, serif;
  background:
    radial-gradient(circle at 50% 22%, color-mix(in srgb, var(--c) 34%, transparent), transparent 52%),
    linear-gradient(180deg, rgb(255 255 255 / 70%), transparent 55%), linear-gradient(180deg, #fffcf5, #efe5cf);
  outline: .1mm solid rgb(110 74 18 / 25%); }
/* the gilt frame: a thick and a hairline rule just inside the edge */
.card::before { content: ''; position: absolute; inset: 1.3mm; border: .45mm solid #b48a32; border-radius: 2mm; pointer-events: none; }
.card::after { content: ''; position: absolute; inset: 2mm; border: .15mm solid rgb(140 102 28 / 60%); border-radius: 1.4mm; pointer-events: none; }

.lv { position: absolute; top: 2.3mm; left: 50%; z-index: 2; transform: translateX(-50%); min-width: 8mm; height: 4.6mm; padding: 0 1.8mm;
  display: grid; place-items: center; font: 700 7pt Cinzel, Georgia, serif; letter-spacing: .03em; color: #3a2405; white-space: nowrap;
  background: linear-gradient(135deg, #f2d27a, #c89a3c 50%, #8a6418); clip-path: polygon(10% 0, 90% 0, 100% 50%, 90% 100%, 10% 100%, 0 50%); }

.art { position: relative; flex: none; height: 23mm; margin: 2.6mm .6mm 0; border-radius: 12mm 12mm 1.2mm 1.2mm; overflow: hidden;
  background: radial-gradient(circle at 50% 55%, color-mix(in srgb, var(--c) 85%, white) 0, var(--c) 18%, var(--d) 62%, #120b04 100%);
  box-shadow: inset 0 0 0 .25mm #8c661c, inset 0 0 4mm rgb(0 0 0 / 60%); }
.note .art { height: 30mm; background: #f4ecd9; }
.note.no-art .art { background: radial-gradient(circle at 50% 55%, color-mix(in srgb, var(--c) 85%, white) 0, var(--c) 18%, var(--d) 62%, #120b04 100%); }
.note.no-art .art { height: 14mm; }
.art img { width: 100%; height: 100%; object-fit: cover; display: block; }
.stars { position: absolute; inset: 0; opacity: .8; background-image:
  radial-gradient(.5mm .5mm at 20% 30%, #fff, transparent), radial-gradient(.35mm .35mm at 70% 20%, #fff, transparent),
  radial-gradient(.5mm .5mm at 80% 70%, #fff, transparent), radial-gradient(.35mm .35mm at 30% 78%, #fff, transparent),
  radial-gradient(.3mm .3mm at 55% 12%, #fff, transparent), radial-gradient(.3mm .3mm at 12% 60%, #fff, transparent); }
.sigil { position: absolute; left: 50%; top: 55%; width: 12mm; height: 12mm; margin: -6mm 0 0 -6mm; color: #fffaf0;
  stroke-width: 1.7; }
/* the sigil's glow: a vector halo rather than a blur filter, which prints as a raster with seams */
.halo { position: absolute; left: 50%; top: 55%; width: 22mm; height: 22mm; margin: -11mm 0 0 -11mm; border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--c) 90%, white) 0, color-mix(in srgb, var(--c) 55%, transparent) 30%, transparent 68%); }

.name { flex: none; margin: 1.6mm 0 0; font: 400 10pt/1.05 'IM Fell English SC', Cinzel, Georgia, serif; letter-spacing: .02em; color: #2e2214; }
.sub { flex: none; margin: .5mm 0 0; font-style: italic; font-size: 6.6pt; color: #5c4528; }

.stats { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: .4mm 1.6mm; margin: 1.3mm 0 0; padding: 1mm 0;
  border-top: .2mm solid rgb(140 102 28 / 55%); border-bottom: .2mm solid rgb(140 102 28 / 55%); text-align: left; }
.stats div { min-width: 0; }
.stats dt { font: 700 4.8pt/1.1 Cinzel, Georgia, serif; letter-spacing: .06em; text-transform: uppercase; color: #8c661c; }
.stats dd { margin: 0; font-size: 6.3pt; line-height: 1.12; }

.card-text { flex: 1 1 auto; min-height: 0; overflow: hidden; margin-top: 1.3mm; text-align: left; hyphens: auto; }
.card-text p { margin: 0 0 .9mm; }
.card-text p:last-child { margin-bottom: 0; }
.card-text .higher { font-size: 6.4pt; font-style: italic; }
.card-text .higher b { font-style: normal; }

.foot { flex: none; display: flex; align-items: center; justify-content: center; gap: 1mm; min-height: 3.2mm; margin-top: .8mm;
  font-style: italic; font-size: 5.8pt; color: #5c4528; }
.seal { display: inline-grid; place-items: center; width: 3.4mm; height: 3.4mm; border-radius: 50%;
  font: 700 5pt Cinzel, Georgia, serif; font-style: normal; color: #fff6e0; }
.seal.conc { background: radial-gradient(circle at 35% 30%, #5f7fb8, #23396b); }
.seal.ritual { background: radial-gradient(circle at 35% 30%, #b8703f, #6b3314); }
`;

/** One self-contained HTML document: every card, 9 to an A4 page. `image` turns a card's image reference into a src. */
export function cardsHtml(cards: Card[], image: (src: string) => string | null = () => null): string {
  const pages: Card[][] = [];
  for (let i = 0; i < cards.length; i += PER_PAGE) pages.push(cards.slice(i, i + PER_PAGE));
  const sheets = pages
    .map((page) => `<section class="sheet">${cropMarks()}<div class="grid">${page.map((c) => (c.kind === 'spell' ? spellCard(c) : noteCard(c, image))).join('\n')}</div></section>`)
    .join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Cards</title><style>${CSS}</style></head><body>${sheets}</body></html>`;
}
