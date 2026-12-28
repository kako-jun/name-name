/** 一枚絵フィールドの召喚 (#1239): [召喚獣] の取り込み → まほうの候補 → 戦闘 → セーブ */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BattleEngine } from '../game/battleEngine'
import {
  buildMenuRows,
  parseSkillTarget,
  targetSpecOf,
  type SummonRowEntry,
} from '../game/battleMenu'
import { diffEntity } from '../game/rpgSave'
import type { BattleEntity } from '../game/spellDsl'
import { parseMarkdown } from '../wasm/parser'
import { buildBattleMenu } from './battleMenu'
import { CORE_POSES, expandCharacterForms, type CharacterFormsManifest } from './characterForms'
import { parseConfig } from './config'
import { collectFieldNotation } from './fieldNotation'
import { buildFieldRaw } from './fieldRaw'
import { snapshotParty } from './fieldResume'
import { createFieldSoundPlayer } from './fieldSounds'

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
  '[召喚獣 tiger]',
  '名前: とら',
  '画像: summons/tiger.webp',
  '効果音: se/roar.ogg',
  '対象: 相手全体',
  '効果: damage 5..5',
  '[/召喚獣]',
  '[魔石 stone]',
  '名前: とらの石',
  '召喚獣id: tiger',
  'MP: 2',
  '[/魔石]',
  '[パーティ p1]',
  '名前: ぼく',
  'HP: 10',
  'MP: 8',
  'ATK: 3',
  'DEF: 2',
  'AGI: 4',
  '魔石: stone',
  '[/パーティ]',
  '',
].join('\n')

const manifest: CharacterFormsManifest = {
  characters: { C001: { forms: { adult: { poses: { plain: [...CORE_POSES] }, walk: true } } } },
}

const load = async () => {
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
  return config.value
}

const member = (): BattleEntity => ({
  id: 'p1',
  name: 'ぼく',
  hp: 10,
  maxHp: 10,
  mp: 8,
  maxMp: 8,
  atk: 3,
  def: 2,
  agi: 4,
})

const menuFor = async (equipment: Record<string, string[]>, commands?: ['summon']) => {
  const config = await load()
  return buildBattleMenu({
    ...config,
    party: [member()],
    ...(config.magicite ? { summoners: { magicite: config.magicite, equipment } } : {}),
    commands,
  })
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}))
afterEach(() => vi.restoreAllMocks())

describe('[召喚獣] の取り込み', () => {
  it('演出の元と召喚の中身を継ぎ、絵は images/、効果音は sounds/ の URL になる', async () => {
    const stone = (await load()).magicite!.stones.stone
    expect(stone).toMatchObject({ effect: 'damage 5..5', target: '相手全体' })
    expect(stone.cue).toEqual({
      id: 'tiger',
      name: 'とら',
      image: 'https://x.test/assets/images/summons/tiger.webp',
      se: 'https://x.test/assets/sounds/se/roar.ogg',
    })
  })
})

describe('候補窓', () => {
  it('summon コマンドが無ければ、装備中の召喚獣が呪文の一覧に並ぶ (#1239)', async () => {
    const menu = (await menuFor({ p1: ['stone'] }))!
    expect(menu.summonsInSpells).toBe(true)
    const row: SummonRowEntry = { ...menu.summons!.p1[0], summonRow: true }
    expect(buildMenuRows('spell', [row], { mp: 8 })).toEqual([
      { label: '◆とら', cost: '2', disabled: false },
    ])
    expect(buildMenuRows('spell', [row], { mp: 1 })[0].disabled).toBe(true)
    expect(buildMenuRows('spell', [row], { mp: 8, summoned: true })[0].disabled).toBe(true)
    expect(targetSpecOf('spell', row)).toEqual(parseSkillTarget('相手全体'))
  })
  it('summon コマンドがあるゲームは別の窓のまま', async () => {
    const menu = (await menuFor({ p1: ['stone'] }, ['summon']))!
    expect(menu.summons!.p1).toHaveLength(1)
    expect(menu.summonsInSpells).toBeUndefined()
  })
  it('魔石を外していれば出ない。装備の列の刀・防具の id は無視する', async () => {
    expect(await menuFor({ p1: [] })).toBeUndefined()
    expect((await menuFor({ p1: ['blade', 'stone'] }))!.summons!.p1).toHaveLength(1)
  })
})

describe('呼び済みの印とセーブ (#1222)', () => {
  it('戦闘中のセーブは保ち、次の戦闘へは持ち越さない', async () => {
    const menu = (await menuFor({ p1: ['stone'] }))!
    const foe = { ...member(), id: 'slime', hp: 99, maxHp: 99, atk: 0, agi: 1 }
    const engine = new BattleEngine([member()], [foe], { rng: () => 0.5 })
    expect(engine.selectSummon(menu.summons!.p1[0])).toBe(true)
    const after = engine.getState().party
    expect(after[0].summoned).toBe(true)
    expect(diffEntity(snapshotParty([member()], after, true)[0], member())).toMatchObject({
      summoned: true,
    })
    expect('summoned' in snapshotParty([member()], after, false)[0]).toBe(false)
  })
})

describe('召喚できないコマンド構成の警告', () => {
  const warningsFor = async (commands?: string[], source = md) => {
    const doc = await parseMarkdown(source)
    const { notation } = collectFieldNotation({
      docs: [{ path: 'a.md', doc }],
      entryPath: 'a.md',
      entry: { sceneId: 'scene-a' },
    })
    const built = buildFieldRaw(notation, { assetBaseUrl: 'https://x.test/assets' })
    if (!built.ok) throw new Error(JSON.stringify(built))
    const raw = expandCharacterForms(built.raw, manifest)
    const config = parseConfig(
      { ...(raw.raw as object), battle: commands ? { commands } : {} },
      'https://x.test/field.html',
      { scriptProvided: true }
    )
    if (!config.ok) throw new Error(JSON.stringify(config))
    return (config.value.warnings ?? []).filter((w) => w.includes('召喚できません'))
  }
  it('commands に spell も summon も無いと警告する', async () => {
    expect(await warningsFor(['attack', 'item'])).toHaveLength(1)
    expect(await warningsFor(['attack', 'spell'])).toEqual([])
    expect(await warningsFor(['summon'])).toEqual([])
    expect(await warningsFor()).toEqual([])
  })
  it('効果でなく builtin の召喚獣でも警告する', async () => {
    const source = md.replace('効果: damage 5..5', 'builtin: steal')
    expect(source).not.toBe(md)
    expect(await warningsFor(['attack'], source)).toHaveLength(1)
  })
})

describe('召喚獣の効果音', () => {
  it('設定の SE 音量で URL を鳴らす。音量 0・未指定は鳴らさない', () => {
    const played: [string, number][] = []
    vi.stubGlobal(
      'Audio',
      class {
        volume = 1
        constructor(private url: string) {}
        play() {
          played.push([this.url, this.volume])
          return Promise.resolve()
        }
      }
    )
    let level = 5
    const p = createFieldSoundPlayer({}, () => level)
    p.playUrl('https://x.test/roar.ogg')
    p.playUrl(undefined)
    level = 0
    p.playUrl('https://x.test/roar.ogg')
    expect(played).toEqual([['https://x.test/roar.ogg', 1]])
    vi.unstubAllGlobals()
  })
})
