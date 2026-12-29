/** 一枚絵フィールドの防具の属性防御 (#1240): 記法 → 売り物 → 装備 → 戦闘の耐性 → セーブの通し */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BattleEngine } from '../game/battleEngine'
import { parseGearShopConfig } from '../game/gearShop'
import { applyGearStats, removeGearStats, type GearStatsInput } from '../game/gearStats'
import { parseRpgSave, resolveRpg, snapshotRpg, type RpgBaseConfig } from '../game/rpgSave'
import type { BattleEntity } from '../game/spellDsl'
import { parseMarkdown } from '../wasm/parser'
import { CORE_POSES, expandCharacterForms, type CharacterFormsManifest } from './characterForms'
import { parseConfig } from './config'
import { collectFieldNotation } from './fieldNotation'
import { buildFieldRaw } from './fieldRaw'

const gear = (id: string, shop: string, attr: string) => [
  `[アイテム ${id}]`,
  `名前: ${id}`,
  `種別: ${shop === '刀' ? '武器' : '防具'}`,
  `売り物: ${shop}`,
  ...(shop === '刀' ? ['持ち主: p1', '基準額: 1'] : ['価格: 1']),
  `属性: ${attr}`,
  '[/アイテム]',
]

const md = [
  '---',
  'engine: name-name',
  'chapter: 1',
  'title: t',
  '---',
  '',
  '## scene-a: 野原',
  '',
  '[フィールドマップ 背景=bg.webp マスク=m.webp]',
  '[プレイヤー @100,200 向き=右]',
  '[人物の形態 目録=forms.json 素材=chars]',
  '[歩行絵 主人公 人物=C001 形態=adult 高さ=96]',
  '[魔石 sea]',
  '名前: うみの石',
  '属性: water',
  '[/魔石]',
  '[魔石 dual]',
  '名前: ふたつの石',
  '属性: water, fire',
  '[/魔石]',
  ...gear('coat', '防具', 'water'),
  ...gear('frost', '防具', 'ice'),
  ...gear('edge', '刀', 'water'),
  '[パーティ p1]',
  '名前: ぼく',
  'HP: 100',
  'ATK: 3',
  'DEF: 0',
  'AGI: 4',
  '[/パーティ]',
  '',
].join('\n')

const manifest: CharacterFormsManifest = {
  characters: { C001: { forms: { adult: { poses: { plain: [...CORE_POSES] }, walk: true } } } },
}

const build = async () => {
  const doc = await parseMarkdown(md)
  const { notation } = collectFieldNotation({
    docs: [{ path: 'a.md', doc }],
    entryPath: 'a.md',
    entry: { sceneId: 'scene-a' },
  })
  const built = buildFieldRaw(notation, { assetBaseUrl: 'https://x.test/assets' })
  if (!built.ok) throw new Error(JSON.stringify(built))
  const expanded = expandCharacterForms(built.raw, manifest)
  const config = parseConfig(expanded.raw, 'https://x.test/field.html', { scriptProvided: true })
  if (!config.ok) throw new Error(JSON.stringify(config))
  return config.value
}

const p1 = (): BattleEntity => ({
  id: 'p1',
  name: 'ぼく',
  hp: 100,
  maxHp: 100,
  mp: 0,
  maxMp: 0,
  atk: 3,
  def: 0,
  agi: 4,
})

/** 敵の属性攻撃 40 を 1 回受けた後の HP（装備は `equipment`） */
async function hpAfter(equipment: string[], attr: string, hp = 100) {
  const config = await build()
  const input: GearStatsInput = {
    shop: config.gearShop,
    magicite: config.magicite,
    equipment: { p1: equipment },
  }
  const [member] = applyGearStats([{ ...p1(), hp }], input).party
  const enemy = { ...p1(), id: 's', name: 'てき', hp: 999, maxHp: 999, agi: 99 }
  const engine = new BattleEngine([member], [enemy], { rng: () => 0 })
  engine.performSkill(
    { side: 'enemy', index: 0 },
    { name: 'とくぎ', target: '相手単体', effect: `damage 40..40 type=${attr}` }
  )
  return engine.getState().party[0].hp
}

describe('防具の属性防御 (#1240)', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  it('防具なしは等倍、防具を付けると半減、外すと元に戻る', async () => {
    expect(await hpAfter([], 'water')).toBe(60)
    expect(await hpAfter(['coat'], 'water')).toBe(80)
    expect(await hpAfter(['coat'], 'fire')).toBe(60)
  })

  it('魔石と同じ属性なら吸収する', async () => {
    expect(await hpAfter(['sea', 'coat'], 'water', 50)).toBe(90)
  })

  it('魔石と防具を合わせて 2 つまで（3 つ目は警告して捨てる）', async () => {
    expect(await hpAfter(['dual', 'frost'], 'ice')).toBe(60)
    expect(vi.mocked(console.warn).mock.calls.flat().join('\n')).toContain("'ice' は無視した")
  })

  it('刀の属性は耐性にしない', async () => {
    expect(await hpAfter(['edge'], 'water')).toBe(60)
  })

  it('セーブ・再開の後も効き、戦闘後の素の値には耐性が残らない', async () => {
    const config = await build()
    const base: RpgBaseConfig = { party: [p1()], items: [], flags: {}, enemy: () => undefined }
    const save = snapshotRpg(
      { party: [p1()], inventory: {}, equipment: { p1: ['coat'] }, gold: 0 },
      base
    )
    const parsed = parseRpgSave(JSON.parse(JSON.stringify(save)))
    if (!parsed.ok) throw new Error(parsed.error)
    const resumed = resolveRpg(parsed.value, base)
    const run = applyGearStats(resumed.party, {
      shop: config.gearShop,
      equipment: resumed.equipment,
    })
    expect(run.party[0].affinity).toEqual({ halve: ['water'] })
    expect(removeGearStats(run.party, run.deltas)[0].affinity).toBeUndefined()
  })

  it('設定 JSON の elements は正規化し、配列でなければ警告して捨てる', () => {
    const r = parseGearShopConfig({
      entries: [
        { id: 'a', kind: 'armor', elements: ['Water', 'water'] },
        { id: 'b', kind: 'armor', elements: 'fire' },
      ],
    })
    expect(r.value?.entries[0].elements).toEqual(['water'])
    expect(r.value?.entries[1]).not.toHaveProperty('elements')
    expect(r.warnings).toEqual([
      'gearShop.entries[1].elements は属性 id（文字列）の配列にしてください（属性なしにします）',
    ])
  })
})
