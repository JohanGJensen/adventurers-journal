import { knownSpells, type Character } from '../../lib/character';
import { ABILITY_NAMES, fmt } from '../../lib/rules';
import { linkTo } from '../../lib/router';
import type { PlayApi } from '../../hooks/usePlayState';
import type { InventoryApi } from '../../hooks/useInventory';
import { useEquipmentInfo, useSpellInfo } from '../../hooks/useSpellInfo';
import { cachedSpellLevel } from '../../lib/api';
import { SchoolIcon } from '../SchoolIcon';
import { Coin, Parchment } from '../kit';

/** "1d6 bludgeoning" → dice and the rest; null when it isn't dice. */
const parseDamage = (s: string | undefined) => {
  const m = /^(\d+)d(\d+)\s*(.*)$/.exec(s?.trim() ?? '');
  return m ? { count: Number(m[1]), sides: Number(m[2]), type: m[3] } : null;
};

/** The Stats tab: ability tiles with their check and save, skills and senses, actions, and today's spells. */
export function StatsTab({ c, play, inventory, characterId }: { c: Character; play: PlayApi; inventory: InventoryApi; characterId: number }) {
  const skill = (name: string) => c.skills.find((s) => s.name === name)?.bonus ?? 0;

  return (
    <div className="k-stats">
      <Parchment as="section" gilt corners="top" className="k-card k-abilities" aria-labelledby="k-abilities-h">
        <h2 id="k-abilities-h" className="k-h2">Abilities <span className="k-h2-hint">add these to your d20</span></h2>
        <div className="k-coins">
          {c.abilities.map((a) => {
            const name = ABILITY_NAMES[a.key];
            const parts = [
              a.fromBackground ? `${fmt(a.fromBackground)} background` : '',
              a.fromLevels ? `${fmt(a.fromLevels)} levels` : '',
            ].filter(Boolean);
            return (
              <div className="k-ability" key={a.key}>
                <Coin
                  value={fmt(a.mod)}
                  score={a.score}
                  ribbon={name}
                  proficient={a.saveProf}
                  ariaLabel={`${name} ${fmt(a.mod)}`}
                  title={`${name} ${a.score} · base ${a.base}${parts.length ? ` ${parts.join(' ')}` : ''}`}
                />
                <span className="k-base" aria-label={`Base score ${a.base}${parts.length ? `, ${parts.join(', ')}` : ''}`}>
                  Base <b>{a.base}</b>
                  {parts.length > 0 && <small> {parts.join(' ')}</small>}
                </span>
                <span className="k-rolls">
                  <span className={a.saveProf ? 'pr' : ''} aria-label={`${name} save ${fmt(a.save)}${a.saveProf ? ', proficient' : ''}`}>
                    Save <b>{fmt(a.save)}</b>
                  </span>
                </span>
              </div>
            );
          })}
        </div>
        {c.features.some((f) => f.name === 'Gnome Cunning') && <p className="k-hint">Gnome Cunning: advantage on Intelligence, Wisdom and Charisma saves against magic.</p>}
      </Parchment>

      <Parchment as="section" gilt className="k-card" aria-labelledby="k-skills-h">
        <h2 id="k-skills-h" className="k-h2">Skills</h2>
        <ul className="k-rows">
          {c.skills.map((s) => (
            <li key={s.name}>
              <div className="k-row" title={s.source ? `Proficient (${s.source})` : undefined}>
                <span className={`k-gem ${s.proficient ? 'on' : ''}`} aria-label={s.proficient ? 'proficient' : undefined} role={s.proficient ? 'img' : undefined} />
                <span className="k-row-name">{s.name} <small>{s.ability}</small></span>
                <span className="k-row-val">{fmt(s.bonus)}</span>
              </div>
            </li>
          ))}
        </ul>
        <h3 className="k-h3">Senses</h3>
        <dl className="k-senses">
          <div><dt>Passive Perception</dt><dd>{10 + skill('Perception')}</dd></div>
          <div><dt>Passive Insight</dt><dd>{10 + skill('Insight')}</dd></div>
          <div><dt>Passive Investigation</dt><dd>{10 + skill('Investigation')}</dd></div>
        </dl>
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
      <ul className="k-rows">
        {weapons.map(({ item, stats }) => {
          const props = stats?.properties ?? [];
          const ranged = props.some((p) => /ammunition/i.test(p));
          const finesse = props.some((p) => /finesse/i.test(p));
          const abil = ranged ? c.mods.DEX : finesse ? Math.max(c.mods.STR, c.mods.DEX) : c.mods.STR;
          const attack = abil + c.profBonus;
          const dmg = parseDamage(stats?.damage)!;
          return (
            <li key={item.id} className="k-action">
              <span className="k-row-name">
                <strong>{item.name}</strong> <small>{dmg.type}{props.length ? ` · ${props.join(', ')}` : ''}</small>
              </span>
              <span className="k-action-hit" aria-label={`${item.name}: ${fmt(attack)} to hit`}>{fmt(attack)}</span>
              <span className="k-action-dmg">{dmg.count}d{dmg.sides}{abil ? fmt(abil) : ''}</span>
            </li>
          );
        })}
        <li className="k-action">
          <span className="k-row-name"><strong>Unarmed strike</strong> <small>bludgeoning</small></span>
          <span className="k-action-hit" aria-label={`Unarmed strike: ${fmt(c.mods.STR + c.profBonus)} to hit`}>{fmt(c.mods.STR + c.profBonus)}</span>
          <span className="k-action-dmg">{Math.max(1, unarmed)}</span>
        </li>
      </ul>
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
        <div className="k-casting-row k-today-numbers">
          <div className="k-box"><span className="k-vl">Save DC</span><span className="k-box-n">{c.spellSaveDC}</span></div>
          <div className="k-box"><span className="k-vl">Spell attack</span><span className="k-box-n">{fmt(c.spellAttack)}</span></div>
          <div className="k-box"><span className="k-vl">Ability</span><span className="k-box-n">{c.spellAbility}</span></div>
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
