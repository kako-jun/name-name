/** 一枚絵フィールドの魔石 (#1235): 読み込み → 能力値 → 戦闘 → セーブの通し */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BattleEngine } from '../game/battleEngine'
import { DEFAULT_FIELD_MENU_ITEMS } from '../game/fieldMenu'
import { FieldMenuRuntime } from '../game/fieldMenuRuntime'
import { DEFAULT_MENU_TRANSITION } from '../game/fieldMenuTransition'
import {
  applyGearStats,
  clampToGear,
  enforceMagiciteRule,
  fillInitialMagicite,
  growWithGear,
  removeGearStats,
  restoreMagicite,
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

const input = (equipment: Record<string, string[]>) => ({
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
    restoreMagicite(resumed.party, input(resumed.equipment), ['p1'])
    return {
      equipment: resumed.equipment,
      entity: applyGearStats(resumed.party, input(resumed.equipment)).party[0],
    }
  }

  it('新規開始は初期装備ぶんまで HP / MP が満ちる', () => {
    const equipment: Record<string, string[]> = {}
    restoreMagicite([member()], input(equipment), ['p1'])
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

describe('読み込み: magiciteSlots と重複', () => {
  const parse = (party: Record<string, unknown>[]) =>
    parseConfig(
      {
        ...minimalWorld,
        magicites: ['s0', 's1'].map((id) => ({ id, name: id })),
        party: party.map((p, i) => ({ ...minimalWorld.party[0], id: `p${i + 1}`, ...p })),
      },
      'https://x.test/field.html'
    )
  const ok = (party: Record<string, unknown>[]) => {
    const r = parse(party)
    if (!r.ok) throw new Error(r.error)
    return r.value
  }

  it.each([-1, 1.5, 2, '1'])('magiciteSlots %s はエラー', (magiciteSlots) => {
    const r = parse([{ magiciteSlots }])
    expect(r.ok ? '' : r.error).toContain('magiciteSlots')
  })

  it('0 は通り、初期装備は無い', () => {
    const c = ok([{ magiciteSlots: 0, magicites: ['s0'] }])
    expect(c.magicite?.initial).toEqual({})
  })

  it('1 人に 2 つ指定すると、先の 1 つだけになり警告する', () => {
    const c = ok([{ magicites: ['s0', 's1'] }])
    expect(c.magicite?.initial).toEqual({ p1: ['s0'] })
    expect(c.warnings?.filter((w) => w.includes("'s1'"))).toHaveLength(1)
  })

  it('同じ石を 2 人に指定すると、先の人物だけが持ち警告する', () => {
    const c = ok([{ magicites: ['s0'] }, { magicites: ['s0'] }])
    expect(c.magicite?.initial).toEqual({ p1: ['s0'] })
    expect(c.warnings?.filter((w) => w.startsWith('p2:'))).toHaveLength(1)
  })
})

describe('enforceMagiciteRule: セーブの重複と超過', () => {
  const apply = (lists: Record<string, string[]>) => {
    const warnings = enforceMagiciteRule(lists, magicite, ['p1', 'p2'])
    return { lists, warnings }
  }

  it('同じ石は、列の順ではなく人物の順で先の人が持つ', () => {
    const r = apply({ p2: ['big'], p1: ['big'] })
    expect(r.lists).toEqual({ p1: ['big'], p2: [] })
    expect(r.warnings).toEqual(["p2: 魔石 'big' は p1 が装備しているため外した"])
  })

  it('1 人で 2 つ持っていれば後を外し、刀・防具の id は残す', () => {
    const r = apply({ p1: ['vest', 'big', 'drain'] })
    expect(r.lists).toEqual({ p1: ['vest', 'big'] })
    expect(r.warnings).toHaveLength(1)
  })

  it('先の人に取られた石の後ろに空いた石があれば、それは残る', () => {
    expect(apply({ p1: ['big'], p2: ['big', 'drain'] }).lists.p2).toEqual(['drain'])
  })

  it('規則どおりの列は変えず、警告しない', () => {
    const r = apply({ p1: ['big'], p2: ['drain'] })
    expect(r).toEqual({ lists: { p1: ['big'], p2: ['drain'] }, warnings: [] })
  })
})

describe('partyRaw: 装備: に書いた魔石', () => {
  const def = (over: Record<string, unknown>) => ({
    p1: { id: 'p1', name: 'ぼく', hp: 1, atk: 1, def: 1, agi: 1, ...over },
  })

  it('装備: に書いた魔石が初期装備になり、警告しない', () => {
    const warnings: string[] = []
    const r = partyRaw(def({ equipment: ['big'] }), ['p1'], warnings, {}, magicite.stones)
    expect(r[0].magicites).toEqual(['big'])
    expect(warnings).toEqual([])
  })

  it('魔石: と 装備: の両方にあれば、魔石: の 1 つだけになる', () => {
    const warnings: string[] = []
    const r = partyRaw(
      def({ magicites: ['drain'], equipment: ['big'] }),
      ['p1'],
      warnings,
      {},
      magicite.stones
    )
    expect(r[0].magicites).toEqual(['drain'])
    expect(warnings).toEqual(["[パーティ] p1: 魔石枠 1 を超えるため 'big' は装備できない"])
  })

  it('魔石枠: 2 は 1 にして知らせる', () => {
    const warnings: string[] = []
    const r = partyRaw(def({ magiciteSlots: 2 }), ['p1'], warnings, {}, magicite.stones)
    expect(r[0].magiciteSlots).toBe(1)
    expect(warnings).toEqual(['[パーティ p1] の 魔石の枠は 1 までです（魔石は 1 人 1 つ）'])
  })

  it('同じ石を 2 人が指定すると、先の人物だけが持つ', () => {
    const two = {
      ...def({ magicites: ['big'] }),
      p2: { id: 'p2', name: 'きみ', hp: 1, atk: 1, def: 1, agi: 1, magicites: ['big'] },
    }
    const warnings: string[] = []
    const r = partyRaw(two, ['p1', 'p2'], warnings, {}, magicite.stones)
    expect(r.map((m) => m.magicites)).toEqual([['big'], undefined])
    expect(warnings).toEqual(["[パーティ] p2: 魔石 'big' は p1 が装備しているため外した"])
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

describe('restoreMagicite: セーブ再開', () => {
  const two = (over: Partial<BattleEntity> = {}) => [member(over), member({ id: 'p2', ...over })]

  it('セーブで他の人が持つ石は初期装備として入れず、持ち主のまま', () => {
    const equipment: Record<string, string[]> = { p2: ['big'] }
    const r = restoreMagicite(two(), input(equipment), ['p1', 'p2'])
    expect(equipment).toEqual({ p1: [], p2: ['big'] })
    expect(r.warnings).toEqual([])
  })

  it('石を外した人物の現在 HP / MP は最大値まで切り詰め、付け直しても戻らない', () => {
    const equipment = { p1: ['big'], p2: ['big'] }
    const r = restoreMagicite(two({ hp: 120, mp: 16 }), input(equipment), ['p1', 'p2'])
    expect(r.party[1]).toMatchObject({ hp: 100, mp: 10 })
    expect(applyGearStats([r.party[1]], input({ p2: ['big'] })).party[0]).toMatchObject({
      hp: 100,
      mp: 10,
    })
  })

  it('石を残した人物の現在 HP / MP は変えない', () => {
    const equipment = { p1: ['big'], p2: ['big'] }
    const r = restoreMagicite(two({ hp: 120, mp: 16 }), input(equipment), ['p1', 'p2'])
    expect(r.party[0]).toMatchObject({ hp: 120, mp: 16 })
  })

  it('重複は、セーブの並びが逆でも設定の [パーティ] の先の人物が持つ', () => {
    const equipment = { p2: ['big'], p1: ['big'] }
    restoreMagicite([...two()].reverse(), input(equipment), ['p1', 'p2'])
    expect(equipment).toEqual({ p1: ['big'], p2: [] })
  })
})
