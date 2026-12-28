/** 一枚絵フィールドのメニュー「ませき」(#1235 / magiciteMenu.ts) のテスト */
import { describe, expect, it } from 'vitest'
import { buildStatusRows, type LiveRpg } from './fieldMenuLive'
import { changeGear, type GearMenuContext } from './gearMenu'
import { emptyGearState, type GearShopConfig } from './gearShop'
import type { FieldMagicite } from './gearStats'
import { buildMagiciteContent, changeMagicite, type MagiciteMenuContext } from './magiciteMenu'
import type { MagiciteDef } from '../types'

const stones: Record<string, MagiciteDef> = {
  a: { id: 'a', name: 'A石', target: '相手単体', equipBonus: 'atk+1' },
  b: { id: 'b', name: 'B石', target: '相手単体', equipBonus: 'atk+2' },
  c: { id: 'c', name: 'C石', target: '相手単体', equipBonus: 'atk+3' },
  fire: { id: 'fire', name: '火石', target: '相手単体', elements: ['fire'] },
  only: { id: 'only', name: '専用石', target: '相手単体', equippableBy: ['q'] },
}

const ctx = (
  equipment: Record<string, string[]>,
  slots: FieldMagicite['slots'] = {}
): MagiciteMenuContext => ({
  magicite: { stones, slots, initial: {} },
  equipment,
  members: ['p', 'q'],
})

const statusOf = (
  c: MagiciteMenuContext,
  items: { id: string; name: string }[] = [],
  gear?: GearMenuContext
) =>
  buildStatusRows({
    party: [{ id: 'p' }],
    items,
    skills: [],
    equipment: c.equipment,
    magicite: c,
    ...(gear ? { gear } : {}),
  } as unknown as LiveRpg).p

describe('changeMagicite', () => {
  it('枠1: 別の石を選ぶと入れ替える', () => {
    expect(changeMagicite(ctx({ p: ['a'] }), 'p', 'b').equipment).toEqual(['b'])
  })

  it('枠2: 埋まっていれば末尾の石と入れ替える', () => {
    const r = changeMagicite(ctx({ p: ['a', 'b'] }, { p: 2 }), 'p', 'c')
    expect(r.equipment).toEqual(['a', 'c'])
  })

  it('枠0: 失敗して列は変わらない', () => {
    const r = changeMagicite(ctx({ p: [] }, { p: 0 }), 'p', 'a')
    expect(r).toMatchObject({ ok: false, equipment: [], notice: 'ませきの枠がありません' })
  })

  it('装備中の石を選び直すと外れる', () => {
    expect(changeMagicite(ctx({ p: ['a'] }), 'p', 'a').equipment).toEqual([])
  })

  it('枠超過で効いていない石が列にあっても、一回で別の石に替えられる', () => {
    expect(changeMagicite(ctx({ p: ['a', 'b'] }), 'p', 'c')).toMatchObject({
      ok: true,
      equipment: ['c'],
    })
  })

  it('装備中を外しても、隠れていた枠超過の石は現れない', () => {
    expect(changeMagicite(ctx({ p: ['a', 'b'] }), 'p', 'a').equipment).toEqual([])
  })

  it('刀・防具の id は消さない', () => {
    expect(changeMagicite(ctx({ p: ['vest', 'a'] }), 'p', 'b').equipment).toEqual(['vest', 'b'])
  })

  it('2 人が同じ石を装備でき、片方を外してももう片方は残る', () => {
    const equipment: Record<string, string[]> = { p: ['a'] }
    equipment.q = changeMagicite(ctx(equipment), 'q', 'a').equipment
    equipment.p = changeMagicite(ctx(equipment), 'p', 'a').equipment
    expect(equipment).toEqual({ p: [], q: ['a'] })
  })
})

describe('そうび（刀・防具）との共存', () => {
  const shop: GearShopConfig = {
    multiplier: 2,
    entries: [{ id: 'vest', kind: 'armor', name: 'ベスト', price: 1 }],
  }
  const gear = (equipment: Record<string, string[]>): GearMenuContext => {
    const state = emptyGearState()
    state.owned = { p: ['vest'] }
    return { cfg: shop, state, gold: 0, flags: {}, names: {}, equipment, members: ['p'] }
  }

  it('防具を付けても魔石の id は残る', () => {
    expect(changeGear(gear({ p: ['a'] }), 'p', 'vest').equipment).toEqual(['a', 'vest'])
  })

  it('防具を外しても魔石の id は残る', () => {
    expect(changeGear(gear({ p: ['a', 'vest'] }), 'p', 'vest').equipment).toEqual(['a'])
  })
})

describe('buildMagiciteContent', () => {
  const rowsOf = (c: MagiciteMenuContext, member = 'p') =>
    buildMagiciteContent(c).entriesByParty[member]

  it('装備可に入っていない石は一覧に出さない', () => {
    expect(rowsOf(ctx({})).map((r) => r.id)).not.toContain('only')
    expect(rowsOf(ctx({}), 'q').map((r) => r.id)).toContain('only')
  })

  it('枠0の人物の行は選べず、理由を出す', () => {
    const row = rowsOf(ctx({}, { p: 0 }))[0]
    expect(row).toMatchObject({ enabled: false, description: 'A石  ませきの枠がありません' })
  })

  it('属性だけの石は、属性が変わると説明する', () => {
    const row = rowsOf(ctx({})).find((r) => r.id === 'fire')
    expect(row?.description).toBe('火石  そうびすると ぞくせいが かわります')
  })
})

describe('ステータス画面の行', () => {
  it('枠超過の石は「ませき」に出さない', () => {
    expect(statusOf(ctx({ p: ['a', 'b'] }))).toEqual([{ label: 'ませき', value: 'A石' }])
  })

  it('装備可外の石は「ませき」に出さない', () => {
    expect(statusOf(ctx({ p: ['only'] }))).toEqual([])
  })

  it('定義から消えた石の id は「そうび」に出さない', () => {
    expect(statusOf(ctx({ p: ['gone'] }))).toEqual([])
  })

  it('名前のある装備品は「そうび」に出る', () => {
    expect(statusOf(ctx({ p: ['vest', 'a'] }), [{ id: 'vest', name: 'ベスト' }])).toEqual([
      { label: 'そうび', value: 'ベスト' },
      { label: 'ませき', value: 'A石' },
    ])
  })
})

describe('1 枠 1 行', () => {
  const headerOf = (c: MagiciteMenuContext) => buildMagiciteContent(c).headerByParty.p

  it('見出しは枠の数だけ行を出し、空き枠も示す', () => {
    expect(headerOf(ctx({ p: ['a'] }, { p: 3 }))).toEqual([
      { label: 'ませき1', value: 'A石' },
      { label: 'ませき2', value: 'なし' },
      { label: 'ませき3', value: 'なし' },
    ])
  })

  it('ステータスの行は装備している石ごとに分ける', () => {
    expect(statusOf(ctx({ p: ['a', 'b'] }, { p: 2 }))).toEqual([
      { label: 'ませき1', value: 'A石' },
      { label: 'ませき2', value: 'B石' },
    ])
  })
})
