/** 一枚絵フィールドの魔石 (#1235): 読み込み → 能力値 → 戦闘 → セーブの通し */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BattleEngine } from '../game/battleEngine'
import { DEFAULT_FIELD_MENU_ITEMS } from '../game/fieldMenu'
import { FieldMenuRuntime } from '../game/fieldMenuRuntime'
import { DEFAULT_MENU_TRANSITION } from '../game/fieldMenuTransition'
import {
  applyGearStats,
  clampToGear,
  fillInitialMagicite,
  growWithGear,
  removeGearStats,
  seedInitialMagicite,
  type GearStatsInput,
} from '../game/gearStats'
import { growPartyByExp } from '../game/levelUp'
import { parseRpgSave, resolveRpg, snapshotRpg, type RpgBaseConfig } from '../game/rpgSave'
import type { BattleEntity } from '../game/spellDsl'
import { parseMarkdown } from '../wasm/parser'
import { parseConfig } from './config'
import { collectFieldNotation } from './fieldNotation'
import { buildFieldRaw } from './fieldRaw'
import { partyRaw } from './fieldRawMaster'
import { snapshotParty } from './fieldResume'
import { CORE_POSES, expandCharacterForms, type CharacterFormsManifest } from './characterForms'

const member = (over: Partial<BattleEntity> = {}): BattleEntity => ({
  id: 'p1',
  name: 'ぼく',
  hp: 100,
  maxHp: 100,
  mp: 10,
  maxMp: 10,
  atk: 10,
  def: 5,
  agi: 5,
  ...over,
})

const magicite: NonNullable<GearStatsInput['magicite']> = {
  stones: {
    big: {
      target: '相手単体',
      id: 'big',
      name: '大石',
      equipBonus: 'hp+20, mp+6, atk+3, def+2, agi+1',
      elements: ['fire'],
    },
    drain: { id: 'drain', name: '吸石', target: '相手単体', equipBonus: 'hp-999' },
  },
  slots: {},
  initial: { p1: ['big'] },
}

const input = (equipment: Record<string, string[]>): GearStatsInput => ({
  shop: undefined,
  magicite,
  equipment,
})
const worn = () => input({ p1: ['big'] })
const boosted = { maxHp: 120, maxMp: 16, atk: 13, def: 7, agi: 6 }

const foe: BattleEntity = member({ id: 'slime', name: 'スライム', atk: 0 })

const base: RpgBaseConfig = {
  party: [member()],
  items: [],
  flags: {},
  enemy: () => undefined,
}
/** セーブを書いて読み直す */
const reload = (party: BattleEntity[], equipment: Record<string, string[]>) => {
  const save = snapshotRpg({ party, inventory: {}, equipment, gold: 0 }, base)
  const parsed = parseRpgSave(JSON.parse(JSON.stringify(save)))
  if (!parsed.ok) throw new Error(parsed.error)
  return resolveRpg(parsed.value, base)
}

describe('能力値と戦闘', () => {
  it('ステータスに出る値と戦闘の実値が一致する', () => {
    const state = { party: [member()], equipment: {} as Record<string, string[]> }
    const rt = new FieldMenuRuntime({
      menu: { items: [...DEFAULT_FIELD_MENU_ITEMS], transition: { ...DEFAULT_MENU_TRANSITION } },
      items: [],
      spells: [],
      skills: [],
      bgm: false,
      se: false,
      getParty: () => state.party,
      setParty: (p) => (state.party = p),
      getInventory: () => ({}),
      setInventory: () => {},
      getEquipment: () => state.equipment,
      gearStats: () => input(state.equipment),
      magicite: {
        def: magicite,
        setEquipment: (id, list) => (state.equipment[id] = list),
      },
    })
    const shown = rt.use({ screen: 'magicite', entryId: 'big', casterId: 'p1' })?.party?.[0]
    const engine = new BattleEngine(applyGearStats(state.party, input(state.equipment)).party, [
      foe,
    ])
    expect(shown).toMatchObject(boosted)
    expect(engine.getState().party[0]).toMatchObject(boosted)
  })

  it('戦闘を 2 往復しても素の値に積み上がらない', () => {
    let party = [member()]
    for (let i = 0; i < 2; i++) {
      const run = applyGearStats(party, worn())
      party = removeGearStats(run.party, run.deltas)
    }
    expect(party).toEqual([member()])
  })

  it('属性と耐性は戦闘で乗り、戦闘後に消える', () => {
    const run = applyGearStats([member()], worn())
    const engine = new BattleEngine(run.party, [foe])
    expect(engine.getState().party[0]).toMatchObject({
      attackElements: ['fire'],
      affinity: { halve: ['fire'] },
    })
    const after = removeGearStats(engine.getState().party, run.deltas)[0]
    expect(after.attackElements).toBeUndefined()
    expect(after.affinity).toBeUndefined()
  })

  it('戦闘中のセーブから再開しても二重に足さない', () => {
    const before = [member()]
    const run = applyGearStats(before, worn())
    const saved = snapshotParty(before, removeGearStats(run.party, run.deltas), true)
    const resumed = reload(saved, { p1: ['big'] })
    expect(applyGearStats(resumed.party, input(resumed.equipment)).party[0]).toMatchObject(boosted)
  })

  it('レベルアップの成長は素の値に足され、魔石の分は混ざらない', () => {
    const grow = growWithGear(
      growPartyByExp({ p1: { expTable: [10], growth: 'hp+3, atk+1' } }),
      worn()
    )
    expect(grow([member()], 10)[0]).toMatchObject({ level: 2, maxHp: 103, atk: 11, def: 5 })
  })

  it('外すと現在値は新しい最大値まで下がる', () => {
    const party = [member({ hp: 120, mp: 16 })]
    expect(clampToGear(party, input({ p1: [] }))[0]).toMatchObject({ hp: 100, mp: 10 })
  })

  it('付けても回復しない', () => {
    const party = [member({ hp: 40, mp: 3 })]
    expect(clampToGear(party, worn())[0]).toMatchObject({ hp: 40, mp: 3 })
  })

  it('最大 HP を大きく下げる石でも HP は 0 にならない', () => {
    const run = applyGearStats([member()], input({ p1: ['drain'] }))
    expect(run.party[0]).toMatchObject({ hp: 1, maxHp: 1 })
  })
})

describe('開始と再開', () => {
  const resumeWith = (equipment: Record<string, string[]>) => {
    const resumed = reload([member()], equipment)
    seedInitialMagicite(resumed.equipment, magicite)
    return {
      equipment: resumed.equipment,
      entity: applyGearStats(resumed.party, input(resumed.equipment)).party[0],
    }
  }

  it('新規開始は初期装備ぶんまで HP / MP が満ちる', () => {
    const equipment: Record<string, string[]> = {}
    seedInitialMagicite(equipment, magicite)
    const [p] = fillInitialMagicite([member()], input(equipment))
    expect(p).toMatchObject({ hp: 120, mp: 16 })
  })

  it('全部外した空の列は、再開しても空のまま', () => {
    expect(resumeWith({ p1: [] }).equipment).toEqual({ p1: [] })
  })

  it('人物のキーが無い旧セーブは初期装備が入り、HP は増えない', () => {
    const r = resumeWith({})
    expect(r.equipment).toEqual({ p1: ['big'] })
    expect(r.entity).toMatchObject({ hp: 100, maxHp: 120 })
  })

  it('防具だけのキーがある旧セーブには初期装備が入らない', () => {
    expect(resumeWith({ p1: ['vest'] }).equipment).toEqual({ p1: ['vest'] })
  })
})

const minimalWorld = {
  startScene: 'a',
  start: { x: 1, y: 1 },
  player: {
    sprites: {
      up: ['u1.png', 'u2.png', 'u3.png'],
      down: ['d1.png', 'd2.png', 'd3.png'],
      left: ['l1.png', 'l2.png', 'l3.png'],
      right: ['r1.png', 'r2.png', 'r3.png'],
    },
  },
  scenes: { a: { background: 'bg.webp', mask: 'm.webp' } },
  party: [{ id: 'p1', name: 'ぼく', hp: 10, atk: 1, def: 1, agi: 1 }],
}

describe('読み込み: magiciteSlots と警告', () => {
  const ids = Array.from({ length: 9 }, (_, i) => `s${i}`)
  const parse = (magiciteSlots: unknown) =>
    parseConfig(
      {
        ...minimalWorld,
        magicites: ids.map((id) => ({ id, name: id })),
        party: [{ ...minimalWorld.party[0], magiciteSlots, magicites: ids }],
      },
      'https://x.test/field.html'
    )
  it.each([-1, 1.5, '2'])('%s はエラー', (slots) => {
    const r = parse(slots)
    expect(r.ok ? '' : r.error).toContain('magiciteSlots')
  })

  it('0 は通り、初期装備は無い', () => {
    const r = parse(0)
    expect(r.ok && r.value.magicite?.initial).toEqual({})
  })

  it('9 は 8 に丸める', () => {
    const r = parse(9)
    expect(r.ok && r.value.magicite?.initial.p1).toHaveLength(8)
  })
})

describe('partyRaw: 装備: に書いた魔石', () => {
  const def = (over: Record<string, unknown>) => ({
    p1: { id: 'p1', name: 'ぼく', hp: 1, atk: 1, def: 1, agi: 1, ...over },
  })

  it('魔石: の後ろに続けて初期装備になり、警告しない', () => {
    const warnings: string[] = []
    const r = partyRaw(
      def({ magicites: ['drain'], equipment: ['big'], magiciteSlots: 2 }),
      ['p1'],
      warnings,
      {},
      magicite.stones
    )
    expect(r[0].magicites).toEqual(['drain', 'big'])
    expect(warnings).toEqual([])
  })

  it('魔石でない id は使えないと知らせる', () => {
    const warnings: string[] = []
    partyRaw(def({ equipment: ['big', 'vest'] }), ['p1'], warnings, {}, magicite.stones)
    expect(warnings).toEqual([
      "[パーティ p1] の 装備 の 'vest' は一枚絵フィールドでは使えません（無視します）",
    ])
  })
})

describe('parser → buildFieldRaw → parseConfig の通し', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '']
  const md = [
    ...head,
    '## scene-a: 野原',
    '',
    '[フィールドマップ 背景=bg.webp マスク=m.webp]',
    '[プレイヤー @100,200 向き=右]',
    '[人物の形態 目録=forms.json 素材=chars]',
    '[歩行絵 主人公 人物=C001 形態=adult 高さ=96]',
    '[召喚獣 tiger]',
    '名前: とら',
    '属性: fire',
    '[/召喚獣]',
    '[魔石 stone]',
    '名前: とらの石',
    '召喚獣id: tiger',
    '[/魔石]',
    '[パーティ p1]',
    '名前: ぼく',
    'HP: 10',
    'ATK: 3',
    'DEF: 2',
    'AGI: 4',
    '魔石: stone, gone',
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
    const raw = expandCharacterForms(built.raw, manifest)
    const config = parseConfig(raw.raw, 'https://x.test/field.html', { scriptProvided: true })
    if (!config.ok) throw new Error(JSON.stringify(config))
    return { built, config }
  }

  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  it('召喚獣id の石は召喚獣の属性を継ぐ', async () => {
    const { config } = await build()
    expect(config.value.magicite?.stones.stone.elements).toEqual(['fire'])
  })

  it('装備できない指定の警告は 1 回だけ', async () => {
    const { built, config } = await build()
    const all = [...built.warnings, ...(config.value.warnings ?? [])]
    expect(all.filter((w) => w.includes("'gone'"))).toHaveLength(1)
  })

  it('魔石を宣言しないゲームには magicite を持たせない', () => {
    const r = parseConfig(minimalWorld, 'https://x.test/field.html')
    expect(r.ok && 'magicite' in r.value).toBe(false)
  })
})

describe('定義側が中身を書いた「ませき」', () => {
  it('選んでもエンジンは装備を変えない', () => {
    const setEquipment = vi.fn()
    const rt = new FieldMenuRuntime({
      menu: {
        items: [{ id: 'magicite', label: 'ませき', content: { entries: [{ label: 'x' }] } }],
        transition: { ...DEFAULT_MENU_TRANSITION },
      },
      items: [],
      spells: [],
      skills: [],
      bgm: false,
      se: false,
      getParty: () => [member()],
      setParty: () => {},
      getInventory: () => ({}),
      setInventory: () => {},
      getEquipment: () => ({}),
      magicite: { def: magicite, setEquipment },
    })
    expect(rt.use({ screen: 'magicite', entryId: 'big', casterId: 'p1' })).toBeNull()
    expect(setEquipment).not.toHaveBeenCalled()
  })
})

describe('魔石と gearShop の品の id の衝突', () => {
  it('読み込みで警告する', () => {
    const r = parseConfig(
      {
        ...minimalWorld,
        magicites: [{ id: 'vest', name: '石' }],
        gearShop: { entries: [{ id: 'vest', kind: 'armor', price: 1 }] },
      },
      'https://x.test/field.html'
    )
    expect(r.ok && r.value.warnings?.filter((w) => w.includes('"vest"'))).toHaveLength(1)
  })
})
