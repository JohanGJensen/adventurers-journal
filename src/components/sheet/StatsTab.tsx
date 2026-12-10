import { knownSpells, type Character } from '../../lib/character';
import { ABILITY_NAMES, fmt, type Ability } from '../../lib/rules';
import { linkTo } from '../../lib/router';
import type { PlayApi } from '../../hooks/usePlayState';
import type { InventoryApi } from '../../hooks/useInventory';
import { useEquipmentInfo, useSpellInfo } from '../../hooks/useSpellInfo';
import { cachedSpellLevel } from '../../lib/api';
import { SchoolIcon } from '../SchoolIcon';
import { Parchment, Why } from '../kit';
import * as why from '../../lib/breakdown';

/** "1d6 bludgeoning" → dice and the rest; null when it isn't dice. */
const parseDamage = (s: string | undefined) => {
  const m = /^(\d+)d(\d+)\s*(.*)$/.exec(s?.trim() ?? '');
  return m ? { count: Number(m[1]), sides: Number(m[2]), type: m[3] } : null;
};

/** What Constitution and Dexterity feed into, shown on their cards (Constitution has no skills of its own). */
const ABILITY_NOTE: Partial<Record<Ability, string>> = {
  CON: 'No skills. Added to each hit die you spend, and to concentration saves.',
};

/**
 * The Stats tab. Each ability is a card with its modifier, its save and the skills that use it, so "a Wisdom
 * (Perception) check" is found in one place; passive scores sit beside their skills. Then actions and today's spells.
 * Every number is what to add to your own d20: the app doesn't roll.
 */
export function StatsTab({ c, play, inventory, characterId }: { c: Character; play: PlayApi; inventory: InventoryApi; characterId: number }) {
  const PASSIVE = new Set(['Perception', 'Insight', 'Investigation']);
  return (
    <div className="k-stats">
      <Parchment as="section" gilt corners="top" className="k-card k-abilities" aria-labelledby="k-abilities-h">
        <h2 id="k-abilities-h" className="k-h2">
          Abilities, saves and skills
          <span className="k-h2-hint"><span className="k-gem on" aria-hidden="true" /> proficient · add these to your d20</span>
        </h2>
        <div className="k-ability-grid">
          {c.abilities.map((a) => {
            const name = ABILITY_NAMES[a.key];
            const parts = [a.fromBackground ? `${fmt(a.fromBackground)} background` : '', a.fromLevels ? `${fmt(a.fromLevels)} levels` : ''].filter(Boolean);
            const skills = c.skills.filter((s) => s.ability === a.key);
            const note = ABILITY_NOTE[a.key];
            return (
              <article className="k-ability-card" key={a.key} aria-label={name}>
                <div className="k-ability-head">
                  <Why breakdown={why.abilityMod(name, a)}>
                    <span className="k-medal" aria-label={`${name} modifier ${fmt(a.mod)}`}>
                      {fmt(a.mod)}
                    </span>
                  </Why>
                  <span className="k-ability-name">
                    <strong>{name}</strong>
                    <Why breakdown={why.abilityScore(name, a)}>
                      <small>score {a.score}{parts.length > 0 && <> · base {a.base}</>}</small>
                    </Why>
                  </span>
                  <Why className={`k-save ${a.saveProf ? 'pr' : ''}`} breakdown={why.save(c, name, a)}>
                    <span className={`k-gem ${a.saveProf ? 'on' : ''}`} aria-hidden="true" />
                    <span className="k-vl">Save</span>
                    <b aria-label={`${name} save ${fmt(a.save)}${a.saveProf ? ', proficient' : ''}`}>{fmt(a.save)}</b>
                  </Why>
                </div>
                {skills.length > 0 && (
                  <ul className="k-skill-list">
                    {skills.map((s) => (
                      <li key={s.name}>
                        <span className={`k-gem ${s.proficient ? 'on' : ''}`} aria-label={s.proficient ? 'proficient' : undefined} role={s.proficient ? 'img' : undefined} />
                        <span className="k-skill-name">
                          {s.name}
                          {PASSIVE.has(s.name) && <Why breakdown={why.passive(c, s)}><small className="k-passive">passive {10 + s.bonus}</small></Why>}
                        </span>
                        <Why breakdown={why.skill(c, s)}><b className={s.proficient ? 'pr' : ''}>{fmt(s.bonus)}</b></Why>
                      </li>
                    ))}
                  </ul>
                )}
                {note && <p className="k-ability-note">{note}</p>}
              </article>
            );
          })}
        </div>
        {c.features.some((f) => f.name === 'Gnome Cunning') && <p className="k-hint">Gnome Cunning: advantage on Intelligence, Wisdom and Charisma saves against magic.</p>}
      </Parchment>

      <div className="k-stack">
        <Actions c={c} inventory={inventory} />
        <TodaysSpells c={c} play={play} characterId={characterId} />
      </div>
    </div>
  );
}

/** Equipped weapons (attack and damage) and an unarmed strike. Proficiency with the weapon is assumed. */
function Actions({ c, inventory }: { c: Character; inventory: InventoryApi }) {
  const equipped = inventory.inv.items.filter((i) => i.equipped && i.qty > 0);
  const info = useEquipmentInfo(equipped.map((i) => i.name));
  const weapons = equipped
    .map((i) => ({ item: i, stats: info.get(i.name) }))
    .filter((w) => !!parseDamage(w.stats?.damage ?? undefined));
  const unarmed = 1 + c.mods.STR;

  return (
    <Parchment as="section" gilt className="k-card" aria-labelledby="k-actions-h">
      <h2 id="k-actions-h" className="k-h2">Actions</h2>
      <div className="k-table-wrap">
        <table className="k-actions">
          <thead>
            <tr><th scope="col">Attack</th><th scope="col" className="num">To hit</th><th scope="col">Damage</th><th scope="col">Notes</th></tr>
          </thead>
          <tbody>
            {weapons.map(({ item, stats }) => {
              const props = stats?.properties ?? [];
              const ranged = props.some((p) => /ammunition/i.test(p));
              const finesse = props.some((p) => /finesse/i.test(p));
              const key = ranged ? 'DEX' : finesse && c.mods.DEX > c.mods.STR ? 'DEX' : 'STR';
              const abil = c.mods[key];
              const dmg = parseDamage(stats?.damage)!;
              return (
                <tr key={item.id}>
                  <th scope="row">{item.name}</th>
                  <td className="num hit"><Why breakdown={why.toHit(c, item.name, key, ranged ? 'ranged' : finesse ? 'finesse' : undefined)}>{fmt(abil + c.profBonus)}</Why></td>
                  <td className="dmg"><Why breakdown={why.damage(item.name, `${dmg.count}d${dmg.sides}`, key, abil)}>{dmg.count}d{dmg.sides}{abil ? ` ${fmt(abil)}` : ''}</Why></td>
                  <td className="note">{[dmg.type, ...props].filter(Boolean).join(' · ')}</td>
                </tr>
              );
            })}
            <tr>
              <th scope="row">Unarmed strike</th>
              <td className="num hit"><Why breakdown={why.toHit(c, 'Unarmed strike', 'STR')}>{fmt(c.mods.STR + c.profBonus)}</Why></td>
              <td className="dmg"><Why breakdown={why.unarmedDamage(c)}>{Math.max(1, unarmed)}</Why></td>
              <td className="note">bludgeoning</td>
            </tr>
          </tbody>
        </table>
      </div>
      {weapons.length === 0 && <p className="k-hint">Equip a weapon under Inventory to see its attack here.</p>}
    </Parchment>
  );
}

/** Spell save DC and spell attack, then the spells ready today as chips that open the Spells tab. */
function TodaysSpells({ c, play, characterId }: { c: Character; play: PlayApi; characterId: number }) {
  const names = knownSpells(c, play.state).map((s) => s.name);
  const info = useSpellInfo(names);
  const spells = knownSpells(c, play.state, (n) => info.get(n)?.level ?? cachedSpellLevel(c.classKey, n));
  const caster = c.spellAbility !== null;
  if (!spells.length && !caster) return null;
  const cantrips = spells.filter((s) => s.level === 0);
  const leveled = spells.filter((s) => s.level > 0);
  const chip = (name: string) => {
    const school = info.get(name)?.school;
    return (
      <li key={name}>
        <a className="k-spell-chip" {...linkTo(`/c/${characterId}/spells`)}>
          {school && <SchoolIcon school={school} />}
          {name}
        </a>
      </li>
    );
  };
  return (
    <Parchment as="section" gilt className="k-card" aria-labelledby="k-today-h">
      <h2 id="k-today-h" className="k-h2">Today’s spells</h2>
      {caster && (
        <div className="k-tiles k-today-numbers">
          <Why as="div" className="k-stat mine" breakdown={why.spellDC(c)}><span className="k-vl">Save DC</span><b>{c.spellSaveDC}</b></Why>
          <Why as="div" className="k-stat" breakdown={why.spellAttack(c)}><span className="k-vl">Spell attack</span><b>{fmt(c.spellAttack)}</b></Why>
          <div className="k-stat"><span className="k-vl">Ability</span><b>{c.spellAbility}</b></div>
        </div>
      )}
      {cantrips.length > 0 && (
        <>
          <h3 className="k-h3">Cantrips</h3>
          <ul className="k-spell-chips">{cantrips.map((s) => chip(s.name))}</ul>
        </>
      )}
      {leveled.length > 0 && (
        <>
          <h3 className="k-h3">Prepared</h3>
          <ul className="k-spell-chips">{leveled.map((s) => chip(s.name))}</ul>
        </>
      )}
    </Parchment>
  );
}
