/**
 * 戦闘の共通部分でも魔石は 1 人 1 つ・同じ魔石は 1 人だけ (#1264)
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildBattleMenuData,
  buildPartyBattleEntities,
  buildScriptedBattle,
  type FieldBattleRoster,
} from './fieldBattle'
import { resolveMemberEquipment, slotPlan } from './equipment'
import type { MagiciteDef, PartyMemberDef } from '../types'

const stone = (id: string): MagiciteDef => ({
  id,
  name: id,
  target: '相手単体',
  equipBonus: 'atk+10',
})
const member = (id: string, over: Partial<PartyMemberDef> = {}): PartyMemberDef => ({
  id,
  name: id,
  hp: 20,
  atk: 4,
  def: 2,
  agi: 3,
  ...over,
})
const roster = (...members: PartyMemberDef[]): FieldBattleRoster => ({
  party: Object.fromEntries(members.map((m) => [m.id, m])),
  order: members.map((m) => m.id),
  magicites: { sea: stone('sea'), tiger: stone('tiger') },
})

afterEach(() => vi.restoreAllMocks())

describe('魔石の枠 (#1264)', () => {
  it('魔石枠 2 以上は 1 にして警告し、2 個目は装備しない', () => {
    const def = member('a', { magicites: ['sea', 'tiger'], magiciteSlots: 2 })
    expect(slotPlan(def).stones).toBe(1)
    const r = resolveMemberEquipment(def, roster(def))
    expect(r.stones.map((s) => s.id)).toEqual(['sea'])
    expect(r.warnings.join()).toContain('魔石は 1 人 1 つ')
  })

  it('装備枠 に 魔石 を 2 つ書いても 1 つ', () => {
    expect(slotPlan({ id: 'a', equipmentSlots: ['魔石', '魔石'] }).stones).toBe(1)
  })
})

describe('同じ魔石は 1 人だけ (#1264)', () => {
  const r = roster(member('a', { magicites: ['sea'] }), member('b', { magicites: ['sea'] }))

  it('定義順で先の味方だけが装備し、能力値も召喚もそちらだけ', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const party = buildPartyBattleEntities(r, 'side')
    expect(party.map((p) => p.atk)).toEqual([14, 4])
    expect(Object.keys(buildBattleMenuData(r, party)?.summons ?? {})).toEqual(['a'])
    expect(r.equipment).toBeUndefined()
  })

  it('脚本戦闘の途中参戦も同じ', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setup = buildScriptedBattle(
      { id: 's', enemies: 'slime', party: ['a'], rules: [] },
      { slime: { id: 'slime', name: 'slime', hp: 1, atk: 1, def: 1, agi: 1, exp: 0, gold: 0 } },
      r,
      'side',
      () => 0
    )!
    expect(setup.script.joiners?.b.atk).toBe(4)
  })
})

describe('装備の列の上書き (roster.equipment) の重複 (#1264)', () => {
  it('上書きで同じ石を指定しても、定義順で先の味方だけ。渡した列は書き換えない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const equipment = { a: ['tiger'], b: ['tiger'] }
    const r = { ...roster(member('a', { magicites: ['sea'] }), member('b')), equipment }
    const party = buildPartyBattleEntities(r, 'side')
    expect(party.map((p) => p.atk)).toEqual([14, 4])
    expect(Object.keys(buildBattleMenuData(r, party)?.summons ?? {})).toEqual(['a'])
    expect(equipment).toEqual({ a: ['tiger'], b: ['tiger'] })
  })
})
