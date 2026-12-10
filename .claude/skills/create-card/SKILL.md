---
name: create-card
description: Make printable playing cards from the journal (a character's spells, or their campaign's NPCs, places, items, quests and other notes) as an A4 PDF with nine poker-size cards to a page, in the app's spell-card look. Use when asked to make, print or export cards, spell cards, "cards of all my spells", NPC or item cards, or for "/create-card [what you want]".
---

# Create cards

Turns what the user asks for ("all of Faelan's spells", "cards for the NPCs in our campaign") into cards to
print, cut out and play with. Each card is poker size (63×88 mm). Nine go on an A4 page with crop marks, so
one PDF holds the whole deck. Spell cards look like the app's spell deck: parchment, a gilt frame, the level
plaque, and the school sigil glowing in the spell's colour (`spellColour`). Note cards show the note's image,
or the stand-in picture the Notes tab uses.

## Tool: `bun scripts/cards.ts`

The app's API is only reachable from inside the app, so this CLI reads the journal database directly, using
the same server code. By default it uses the app's database. `DND_DB=<path>` or `--db <path>` points it at
another file. Output is JSON. It only reads the journal. The one exception is that looking up a spell not
cached yet fills the SRD cache, as the app does.

| Command | What it does |
|---|---|
| `list` | id, name and subtitle for every character |
| `spells <id>` | Every spell on the sheet as a ready-made spell card: name, level, school, casting time, range, components, duration, concentration, ritual, `source` (Class, Magic Initiate, Gnome…), an optional sheet `note`, and `text`, which is the **full** SRD rules or `null` when the SRD has none |
| `spells <id> --today` | The same, but for today's hand as the Spells tab shows it: the chosen cantrips, the prepared spells and the always-known ones (race, feat, subclass). Use it for "active", "prepared", "today's" or "current" spells |
| `notes <id>` | The character's campaign notes as note cards: `noteKind`, `title`, a suggested `subtitle` built from the note's fields, `fields` (labelled, for writing a better subtitle), `image` (`note:<id>` for its own picture, else a `/fallbacks/…` or `/races/…` stand-in, or null) and the full body as `text` |
| `render <cards.json> [--out <file.pdf>]` | Checks the card file and prints the PDF. If any card's text doesn't fit, it prints nothing and exits 3 with `{"overflow": [names]}` |
| `render … --allow-overflow` | Prints anyway, with clipped text. Only for a quick preview, never for the user's deck |

`render` builds a small Electron printer (`scripts/cards/pdf.ts`) and runs it hidden. It needs no new
packages. If it says Electron isn't installed, run `bun install`, then `bun node_modules/electron/install.js`.

### The card file

A JSON array (or `{ "cards": [...] }`) of these. Fields marked `?` are optional.

```jsonc
{ "kind": "spell", "name": "Entangle", "level": 1, "school": "Conjuration",
  "castingTime": "Action", "range": "90 feet", "components": "V, S",
  "duration": "Concentration, up to 1 minute", "concentration": true, "ritual": false,
  "text": "Grasping plants fill a 20-ft square…",       // the rules, summarised to fit
  "higher?": "+1d6 damage per slot level above 1st.",      // one short line
  "source?": "Magic Initiate", "note?": "Once per long rest without a slot" }

{ "kind": "note", "noteKind": "npc", "title": "Rennek", "subtitle?": "Elderman · neutral",
  "image?": "note:12", "text": "Questgiver in Asbravn…" }
```

`image` can also be an absolute path to a PNG, JPEG or WebP file, such as a picture from `/campaign-image`. Card text
supports `**bold**`, one paragraph per line, and `- ` lines as bullets. `[[links]]` print as plain words.

## Process

1. **Read the request.** Work out which character (run `list` and match the name; ask if it's ambiguous)
   and which cards: spells, notes or both, and any filter ("only cantrips", "1st level and up", "just the
   NPCs", "quests that are still active").

2. **Fetch.** Run `spells <id>` and/or `notes <id>`, then apply the filter. "All spells" means every spell on
   the sheet, including race and feat spells. "Active", "prepared", "current" or "today's" spells mean
   today's hand: use `spells <id> --today`. A druid or cleric prepares from the whole class list, so this hand
   can hold spells that aren't on the sheet.

3. **Missing rules: ask, don't invent.** If any spell has `text: null`, list those spells and ask the user
   with AskUserQuestion, one question for all of them. The options are: paste the rules for me / skip these
   cards / print them with stats only (use `"text": "—"` to leave the text box empty for writing in by hand).
   Never fill in rules from memory: the user plays from these cards at the table.

4. **Write the cards** to the scratchpad as `cards.json`.
   - **Spells: summarise to fit.** A card holds about **380 characters** of rules text, or less when the
     stat block wraps (long durations or material components). Keep everything you need at the table:
     damage dice, the save and ability, the area, targets, the duration and what ends it, the key
     conditions. Drop the flavour ("Whispering to the spirits of nature…") and repeats of the header
     (range, duration). Use short forms: `ft`, `Str`/`Dex`/`Con`/`Int`/`Wis`/`Cha`, "vs your spell save DC".
     If the full text already fits, keep it as it is.
   - Put the scaling in `higher` as one line ("+1d8 per slot level above 1st"), and take it out of `text`
     (the 2024 SRD's "Cantrip Upgrade." and "Using a Higher-Level Spell Slot." paragraphs). For cantrip
     scaling, use "5th level: 2d10; 11th: 3d10; 17th: 4d10".
   - Keep `source` (except Class, which isn't shown) and the sheet's `note`. They print in the footer.
   - **Notes:** write a better `subtitle` from `fields` (role, attitude, status, location) and summarise
     the body into what's useful at the table, at about 380 characters. Leave out notes with an empty body,
     and session logs unless the user asked for them.
   - Order: spells by level, then name (as `spells` returns them). Notes by kind, then title.

5. **Render** to `~/Documents/Adventurers Journal/cards/<character>-<what>-<YYYY-MM-DD>.pdf`, e.g.
   `faelan-mosswalker-spells-2026-12-10.pdf`. Use a lowercase, dashed character name. `render` never
   overwrites: it adds `-2`, `-3`, … to the name.
   If it reports `overflow`, shorten exactly those cards and render again. Don't use `--allow-overflow` for
   the final PDF.

6. **Look at it before you hand it over.** Make a PNG of page 1 and read it:
   `qlmanage -t -s 1400 -o <scratchpad> <file.pdf>` on macOS, or `pdftoppm -png -r 80 -f 1 -l 1 <file.pdf> <out>` on
   Linux. Check for clipped or awkward text and for the art.

7. **Report** the PDF's full path, how many cards and pages it has, any spells skipped or printed without
   text, and the printing tip: *print at 100% / "Actual size", not "Fit to page", or the cards won't be
   63×88 mm. Then cut along the crop marks.* Offer to open it (`open <file.pdf>`).

## Worked example: "all of Faelan's spells"

`spells 1` gives 7 cards: Druidcraft, Guidance, Gust (a local summary, not SRD), Minor Illusion, Resistance,
Entangle and Goodberry. Guidance, Resistance and Goodberry fit as they are. Druidcraft, Minor Illusion and
Entangle need summaries. For example, Druidcraft:

> One effect within range:
> **Weather Sensor.** A Tiny effect predicts the weather here for 24 hours; lasts 1 round.
> **Bloom.** A flower, seed pod or leaf bud blooms.
> **Sensory Effect.** A harmless effect (falling leaves, a breeze, an animal sound) in a 5-ft Cube.
> **Fire Play.** Light or snuff a candle, torch or campfire.

The result is one A4 page with 7 cards and 2 empty slots.
