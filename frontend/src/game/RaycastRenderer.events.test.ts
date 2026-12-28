/**
 * RaycastRenderer のイベント実行 (#1080): `[イベント]`・`[トリガー]`・NPC scene を
 * TopDown と共有の EventRunner で実行することの単体テスト。
 *
 * Application の init（WebGL）は不要なので、コンストラクタ直後のインスタンスに最小限の
 * internals（`app.stage`・偽 DialogBox）を差し込み、`load()` / `tryTalk()` / `snapStep()` を駆動する。
 * EventRunner は本物を使い、DialogBox への表示と inputLocked の遷移を観測する。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Container } from 'pixi.js'
import { RaycastRenderer } from './RaycastRenderer'
import type { EventRunner } from './eventRunner'
import type { BattleResult } from './loot'
import type { RPGProject, UiNpcData } from '../types/rpg'

/** EventRunner が要求する最小限の DialogBox 互換フェイク。表示した台詞を記録する */
class FakeDialogBox {
  shown: { name: string; text: string }[] = []
  private showing = false
  show(name: string, text: string): void {
    this.shown.push({ name, text })
    this.showing = true
  }
  hide(): void {
    this.showing = false
  }
  get isShowing(): boolean {
    return this.showing
  }
  isTyping(): boolean {
    return false
  }
  skipTypewriter(): void {}
  nextPage(): boolean {
    return false
  }
  isJustShown(): boolean {
    return false
  }
  setMsPerChar(): void {}
}

interface Internals {
  app: { stage: Container; renderer?: object }
  initialized: boolean
  screenWidth: number
  screenHeight: number
  dialogBox: FakeDialogBox | null
  eventRunner: EventRunner | null
  inputLocked: boolean
  playerX: number
  playerY: number
  playerAngle: number
  keys: Set<string>
  npcs: { data: UiNpcData; x: number; y: number }[]
  battleScreen: {
    engine: {
      getState(): { phase: string }
      getResult(): BattleResult | null
      selectAttack(): void
    }
    opts: { onClose: (o: string, r: BattleResult) => void }
  } | null
  tryTalk(): void
  snapStep(forward: number): void
  updateMovement(dt: number): void
  handleKeyDown(e: KeyboardEvent): void
  startScriptedBattle(id: string): Promise<BattleResult | null>
}

function npcData(over: Partial<UiNpcData> = {}): UiNpcData {
  return {
    id: 'n1',
    name: 'ガイド',
    x: 1,
    y: 0,
    color: 0x88ccff,
    message: 'やあ',
    ...over,
  } as UiNpcData
}

function project(over: Partial<RPGProject> = {}): RPGProject {
  return {
    name: 't',
    version: '1.0.0',
    map: {
      width: 3,
      height: 3,
      tileSize: 32,
      tiles: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    },
    player: { x: 0, y: 0, direction: 'right' },
    npcs: [],
    view: 'raycast',
    ...over,
  }
}

function makeRenderer(over: Partial<RPGProject> = {}): { r: RaycastRenderer; i: Internals } {
  const r = new RaycastRenderer()
  const i = r as unknown as Internals
  i.app = { stage: new Container(), renderer: {} }
  i.screenWidth = 800
  i.screenHeight = 600
  i.dialogBox = new FakeDialogBox()
  i.initialized = true
  r.load(project(over))
  return { r, i }
}

const enter = () => new KeyboardEvent('keydown', { key: 'Enter' })
const flush = () => new Promise((res) => setTimeout(res, 0))

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('RaycastRenderer: NPC scene のイベント実行 (#1080)', () => {
  it('scene= 指定の NPC に話すと EventRunner でイベントが進み、完了でロックが解ける', () => {
    const { i } = makeRenderer({
      npcs: [npcData({ scene: 'greet', message: 'inline は出ない' })],
      rpgEvents: [
        {
          name: 'greet',
          commands: [
            { type: 'Dialog', character: 'ガイド', text: ['ようこそ'] },
            { type: 'Narration', text: ['つづき'] },
          ],
        },
      ],
    })
    i.tryTalk()
    // inline message でなくイベントの Dialog が出る
    expect(i.dialogBox!.shown).toEqual([{ name: 'ガイド', text: 'ようこそ' }])
    expect(i.inputLocked).toBe(true)
    expect(i.eventRunner?.isRunning).toBe(true)

    // Enter で送ると次のコマンド（Narration）へ
    i.handleKeyDown(enter())
    expect(i.dialogBox!.shown).toEqual([
      { name: 'ガイド', text: 'ようこそ' },
      { name: '', text: 'つづき' },
    ])
    expect(i.inputLocked).toBe(true)

    // 最後まで送るとイベント完了 → ロック解除
    i.handleKeyDown(enter())
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(i.inputLocked).toBe(false)
  })

  it('scene= の無い NPC は従来どおり inline message を出す（friday-1930 の退行ガード）', () => {
    const { i } = makeRenderer({
      npcs: [npcData({ message: 'やあ、ようこそ Friday 19:30 へ。' })],
    })
    i.tryTalk()
    expect(i.dialogBox!.shown).toEqual([
      { name: 'ガイド', text: 'やあ、ようこそ Friday 19:30 へ。' },
    ])
    expect(i.inputLocked).toBe(false)
    expect(i.eventRunner?.isRunning ?? false).toBe(false)
  })

  it('イベント実行中は移動・会話がブロックされる (#197 と同じ)', () => {
    const { i } = makeRenderer({
      npcs: [npcData({ scene: 'greet' })],
      rpgEvents: [
        {
          name: 'greet',
          commands: [
            { type: 'Dialog', character: 'ガイド', text: ['ようこそ'] },
            { type: 'Narration', text: ['つづき'] },
          ],
        },
      ],
    })
    i.tryTalk()
    expect(i.inputLocked).toBe(true)
    const x0 = i.playerX
    const y0 = i.playerY

    // 連続移動（キー押しっぱなし相当）でも動かない
    i.keys.add('forward')
    i.updateMovement(0.5)
    expect(i.playerX).toBe(x0)
    expect(i.playerY).toBe(y0)
    i.keys.clear()

    // スナップ移動でも動かない
    i.snapStep(1)
    expect(i.playerX).toBe(x0)

    // 再度の会話試行も無反応（イベントは二重に始まらない）
    i.tryTalk()
    expect(i.dialogBox!.shown).toHaveLength(1)

    // イベントを終わらせると移動できるようになる（正面は NPC が塞ぐので下向きで確認）
    i.handleKeyDown(enter())
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
    i.playerAngle = Math.PI / 2
    i.snapStep(1)
    expect(i.playerY).toBe(y0 + 1)
  })

  it('NpcMove コマンドで NPC の論理座標が目標タイルへ動く', async () => {
    const { i } = makeRenderer({
      npcs: [npcData({ scene: 'walk' })],
      rpgEvents: [
        {
          name: 'walk',
          commands: [
            { type: 'NpcMove', npc: 'ガイド', x: 1, y: 2, speed: 100 },
            { type: 'Narration', text: ['うごいた'] },
          ],
        },
      ],
    })
    i.tryTalk()
    // 移動完了まで待つ（rAF 駆動。speed=100 なので 2 タイルでも短時間）
    const deadline = Date.now() + 3000
    while (i.npcs[0].y !== 2.5 && Date.now() < deadline) {
      await new Promise((res) => setTimeout(res, 20))
    }
    expect(i.npcs[0].x).toBe(1.5)
    expect(i.npcs[0].y).toBe(2.5)
    // 移動が終わるとイベントが次へ進む
    expect(i.dialogBox!.shown).toEqual([{ name: '', text: 'うごいた' }])
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
  })
})

describe('RaycastRenderer: トリガー発火 (#1080 / #198)', () => {
  it('step トリガー: snapStep で踏んだタイルのイベントが発火する', () => {
    const { i } = makeRenderer({
      player: { x: 1, y: 0, direction: 'right' },
      triggers: [{ x: 2, y: 0, auto: false, scene: 'trap', once: false }],
      rpgEvents: [{ name: 'trap', commands: [{ type: 'Narration', text: ['踏んだ'] }] }],
    })
    i.snapStep(1)
    expect(i.dialogBox!.shown).toEqual([{ name: '', text: '踏んだ' }])
    expect(i.inputLocked).toBe(true)
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
  })

  it('step トリガー: 連続移動のタイルまたぎでも発火する', () => {
    const { i } = makeRenderer({
      player: { x: 1, y: 0, direction: 'right' },
      triggers: [{ x: 2, y: 0, auto: false, scene: 'trap', once: false }],
      rpgEvents: [{ name: 'trap', commands: [{ type: 'Narration', text: ['踏んだ'] }] }],
    })
    i.updateMovement(0) // prevTile 初期化
    i.playerX = 2.5 // タイルをまたいだ状態にする
    i.updateMovement(0)
    expect(i.dialogBox!.shown).toEqual([{ name: '', text: '踏んだ' }])
    expect(i.inputLocked).toBe(true)
  })

  it('auto トリガー: load() のマップ進入時に発火する', () => {
    const { i } = makeRenderer({
      triggers: [{ auto: true, scene: 'intro', once: false }],
      rpgEvents: [{ name: 'intro', commands: [{ type: 'Narration', text: ['はじまり'] }] }],
    })
    expect(i.dialogBox!.shown).toEqual([{ name: '', text: 'はじまり' }])
    expect(i.inputLocked).toBe(true)
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
  })

  it('once=true の step トリガーは 2 回目以降発火しない', () => {
    const { i } = makeRenderer({
      player: { x: 1, y: 0, direction: 'right' },
      triggers: [{ x: 2, y: 0, auto: false, scene: 'trap', once: true }],
      rpgEvents: [{ name: 'trap', commands: [{ type: 'Narration', text: ['踏んだ'] }] }],
    })
    i.snapStep(1)
    expect(i.dialogBox!.shown).toHaveLength(1)
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
    // 戻って踏み直しても発火しない
    i.playerX = 1.5
    i.snapStep(1)
    expect(i.dialogBox!.shown).toHaveLength(1)
    expect(localStorage.getItem('name-name-trigger-done-trap')).toBe('1')
  })

  it('once=true で紐づく NPC scene は 2 回目の会話で発火しない', () => {
    const { i } = makeRenderer({
      npcs: [npcData({ scene: 'onceTalk' })],
      triggers: [{ auto: false, scene: 'onceTalk', once: true }],
      rpgEvents: [{ name: 'onceTalk', commands: [{ type: 'Narration', text: ['一度きり'] }] }],
    })
    i.tryTalk()
    expect(i.dialogBox!.shown).toHaveLength(1)
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
    i.tryTalk()
    expect(i.dialogBox!.shown).toHaveLength(1)
  })
})

describe('RaycastRenderer: 脚本制御の戦闘 (#1080 / #741)', () => {
  const battleProject = (): Partial<RPGProject> => ({
    npcs: [npcData({ scene: 'fight' })],
    monsters: {
      boss: { id: 'boss', name: 'ボス', hp: 5, atk: 0, def: 0, agi: 1, exp: 3, gold: 2 },
    } as RPGProject['monsters'],
    party: {
      hero: { id: 'hero', name: 'ぼく', level: 1, hp: 30, mp: 0, atk: 99, def_value: 0, agi: 5 },
    } as RPGProject['party'],
    partyOrder: ['hero'],
    battleLayout: 'side',
    battleScripts: {
      duel: {
        id: 'duel',
        enemies: 'boss',
        party: ['hero'],
        rules: ['勝利時: フラグ=won=true 次=after'],
      },
    },
    rpgEvents: [
      {
        name: 'fight',
        commands: [
          { type: 'Battle', id: 'duel' },
          { type: 'Narration', text: ['捨てられる'] },
        ],
      },
      { name: 'after', commands: [{ type: 'Narration', text: ['おわり'] }] },
    ],
  })

  it('[戦闘: id] を含むイベントは戦闘の終了を待ち、`次=` のイベントへ分岐して再開する', async () => {
    const { i } = makeRenderer(battleProject())
    i.tryTalk()
    // 戦闘画面が開き、イベントは戦闘の終了待ちでロックされたまま
    expect(i.battleScreen).not.toBeNull()
    expect(i.inputLocked).toBe(true)
    expect(i.dialogBox!.shown).toHaveLength(0)

    i.battleScreen!.engine.selectAttack() // atk 99 で一撃
    expect(i.battleScreen!.engine.getState().phase).toBe('victory')
    const result = i.battleScreen!.engine.getResult()!
    i.battleScreen!.opts.onClose('victory', result)
    await flush()

    // `次=after` へ分岐し、元のイベントの残り（「捨てられる」）は再生されない
    expect(i.dialogBox!.shown).toEqual([{ name: '', text: 'おわり' }])
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
    expect(i.eventRunner?.isRunning).toBe(false)
  })

  it('宣言の無い戦闘 id は null で解決し、戦闘は始まらない', async () => {
    const { i } = makeRenderer(battleProject())
    expect(await i.startScriptedBattle('missing')).toBeNull()
    expect(i.battleScreen).toBeNull()
  })
})
