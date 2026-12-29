/**
 * friday-1930 の実 script.md を実チェーンで駆動する統合回帰テスト (#1291)。
 *
 * 背景: #1080 (PR #1282) で Raycast の `[イベント]`・`[トリガー]`・NPC scene 実行を
 * 共有 EventRunner に配線したが、本番 (2026-12-29) では (5,6) の踏み込みトリガーも
 * ガイドの scene 会話も発火しなかった。切り分けの結果、コードの経路
 * （実 WASM パーサ → rpgProjectFromDoc → PlayerScreen/RPGPlayer → RaycastRenderer）に
 * データの欠落は無く、本番症状は「#1282 を含まないビルドが配信されていた」挙動と
 * 完全に一致するため、本番 Pages デプロイの未追随が原因と判断した（#1291。
 * 最終確認は再デプロイ後の本番再実測で行う）。
 * レンダラー単体テストは手組みの RPGProject を注入するため、この種の「チェーンのどこかで
 * 落ちる／本番だけ古い」事故を検出できない。本テストは friday の実脚本（全文 verbatim、
 * 2026-12-29 時点の friday-1930 main `9cff02a` の scripts/ja/script.md とバイト一致）を
 * 実パーサで読み、本番の init/load 順序（EventRunner を init で生成 → load）・実 DialogBox
 * で駆動して、チェーン全体が triggers / rpgEvents / Npc.scene を保持し実行することを固定する。
 * なお init() そのもの（Pixi Application の初期化）と PlayerScreen/RPGPlayer のマウントは
 * jsdom で再現できないため本テストの対象外で、その間の project の受け渡しはコード調査で
 * 欠落が無いことを確認済み（#1291）。
 *
 * 検証する本番症状:
 *  1. 開始位置 (5,7) から北へ 1 タイル進むと (5,6) の踏み込みトリガー「町の合図」が発火する
 *  2. once=true のトリガーは 2 回目以降発火しない
 *  3. ガイド (5,4) に密着して Enter で scene=「ガイドの話」が EventRunner で実行される
 *  4. load() はプレイヤーを PlayerStart に初期化する（位置の永続化が無いことはコード調査結果。
 *     ここでは load 時初期化の不変条件だけを固定する）
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { Container } from 'pixi.js'
import { parseMarkdown } from '../wasm/parser'
import { rpgProjectFromDoc } from './rpgProjectFromDoc'
import { RaycastRenderer } from './RaycastRenderer'
import { DialogBox } from './DialogBox'
import type { EventRunner } from './eventRunner'
import type { EventDocument } from '../types'
import type { RPGProject } from '../types/rpg'

vi.mock('./npcSpriteSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./npcSpriteSheet')>()),
  loadNpcSpriteSheet: vi.fn().mockResolvedValue(null),
}))
vi.mock('./wallTextureSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./wallTextureSheet')>()),
  loadWallTexture: vi.fn().mockResolvedValue(null),
}))

/** friday-1930 scripts/ja/script.md（2026-12-29 時点の main と同一内容） */
const FRIDAY_SCRIPT = `---
engine: name-name
chapter: 1
title: "Friday 19:30 — プロローグ"
---

## data: マスター

[パーティ hero]
名前: ゆうしゃ
レベル: 1
HP: 20
MP: 4
ATK: 5
DEF: 3
AGI: 4
[/パーティ]

[モンスター slime]
名前: スライム
HP: 10
ATK: 3
DEF: 1
AGI: 2
EXP: 2
GOLD: 1
[/モンスター]

[モンスター ghost]
名前: ゴースト
HP: 14
ATK: 5
DEF: 2
AGI: 6
EXP: 4
GOLD: 3
[/モンスター]

## opening: 19:30 の合図

[BGM: silence.ogg]

> 1930年代、とある町。
> 金曜日の夕方 19:30、いつもの音が鳴る。

> これは Friday 19:30 の動作確認サンプルです。
> ノベルパートと RPG (raycast) パートが切り替わります。

> では、町を歩いてみましょう。

[場面転換]

## abel-town: 静かな町 [view=raycast]

[マップ 12x10 タイル=32]
TTTTTTTTTTTT
T..........T
T..RRRRRR..T
T..R....R..T
T..R....R..T
T..RRRRRR..T
T..........T
T..........T
T..........T
TTTTTTTTTTTT
[/マップ]

[エンカウント率: 1/8]
[エンカウント群: slime, ghost, slime+ghost]

[プレイヤー @5,7 向き=上]

[トリガー @5,6 scene=町の合図 once=true]

[NPC ガイド @5,4 色=#88ccff scene=ガイドの話]
[/NPC]

[イベント ガイドの話]
やあ、ようこそ Friday 19:30 へ。
ここはまだ動作確認用の小さな町だ。
[/イベント]

[イベント 町の合図]
> 19:30 の合図が、町のどこかで鳴った。
[/イベント]

[NPC 旅人 @8,7 色=#ffcc88]
シナリオはまだこれからだよ。
[/NPC]

## ending: つづく

> ……つづく。
`

interface Internals {
  app: { stage: Container; renderer?: object }
  initialized: boolean
  screenWidth: number
  screenHeight: number
  dialogBox: DialogBox | null
  eventRunner: EventRunner | null
  inputLocked: boolean
  playerX: number
  playerY: number
  playerAngle: number
  keys: Set<string>
  createEventRunner(db: DialogBox, mover: unknown): EventRunner
  updateMovement(dt: number): void
  handleKeyDown(e: KeyboardEvent): void
  load(p: RPGProject): void
}

let cachedDoc: EventDocument | null = null
async function fridayDoc(): Promise<EventDocument> {
  if (!cachedDoc) cachedDoc = await parseMarkdown(FRIDAY_SCRIPT)
  return cachedDoc
}

async function fridayProject(): Promise<RPGProject> {
  const project = rpgProjectFromDoc(await fridayDoc(), undefined, 'friday-1930')
  if (!project) throw new Error('rpgProjectFromDoc returned null for friday script')
  return project
}

/**
 * 本番の init/load 順序を再現する: 実 DialogBox と EventRunner を load() の前に用意し
 * （init() 相当。Application の WebGL 初期化だけは jsdom で再現できないため差し替える）、
 * その後 load() する。EventRunner は load() 内の destroy() を跨いで再利用される点も本番どおり。
 */
async function makeProductionRenderer(): Promise<{ r: RaycastRenderer; i: Internals }> {
  const project = await fridayProject()
  const r = new RaycastRenderer()
  const i = r as unknown as Internals
  i.app = { stage: new Container(), renderer: {} }
  i.screenWidth = 800
  i.screenHeight = 600
  i.dialogBox = new DialogBox({
    screenWidth: 800,
    screenHeight: 600,
    boxHeight: 120,
    fontSize: 18,
    bgColor: 0x000033,
    nameColor: 0xffe066,
    nameSeparateBox: false,
  })
  i.eventRunner = i.createEventRunner(i.dialogBox, { moveNpcTo: () => Promise.resolve() })
  i.initialized = true
  r.load(project)
  return { r, i }
}

/** キーを押し続けたまま updateMovement を回し、stop() が真になるか上限で止める */
function walk(i: Internals, key: string, stop: () => boolean, max = 300): void {
  i.keys.add(key)
  for (let n = 0; n < max && !stop(); n++) i.updateMovement(1 / 30)
  i.keys.delete(key)
}

/** イベントが終わるまで Enter で送る（本番のキー入力経路） */
function advanceUntilDone(i: Internals, max = 20): void {
  for (let n = 0; n < max && i.eventRunner?.isRunning; n++) {
    i.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
  }
}

describe('friday 実脚本 → 実チェーン統合 (#1291)', () => {
  let showSpy: MockInstance<(name: string, message: string, portrait?: string) => void>

  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    // エンカウント抽選を止めて移動を決定的にする（イベント実行の検証が目的）
    vi.spyOn(Math, 'random').mockReturnValue(0.999999)
    showSpy = vi.spyOn(DialogBox.prototype, 'show')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rpgProjectFromDoc が triggers / rpgEvents / Npc.scene を欠落なく運ぶ', async () => {
    const project = await fridayProject()
    expect(project.view).toBe('raycast')
    expect(project.triggers).toEqual([{ x: 5, y: 6, auto: false, scene: '町の合図', once: true }])
    expect(project.rpgEvents?.map((e) => e.name)).toEqual(['ガイドの話', '町の合図'])
    const guide = project.npcs.find((n) => n.name === 'ガイド')
    expect(guide?.scene).toBe('ガイドの話')
    expect(guide?.message).toBe('')
  })

  it('(5,6) の踏み込みトリガーが連続移動で発火し、once で 2 回目は発火しない', async () => {
    const { i } = await makeProductionRenderer()
    // 開始 (5,7) 北向き。北へ進むと (5,6) を踏んでトリガーのナレーションが出る
    walk(i, 'forward', () => i.dialogBox!.isShowing)
    expect(i.dialogBox!.isShowing).toBe(true)
    expect(i.eventRunner?.isRunning).toBe(true)
    expect(i.inputLocked).toBe(true)
    expect(showSpy.mock.calls[showSpy.mock.calls.length - 1]).toEqual([
      '',
      '19:30 の合図が、町のどこかで鳴った。',
      undefined,
    ])

    advanceUntilDone(i)
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(i.inputLocked).toBe(false)
    expect(i.dialogBox!.isShowing).toBe(false)

    // 南へ戻ってから再度 (5,6) を踏んでも once フラグで発火しない
    walk(i, 'back', () => Math.floor(i.playerY) === 7)
    showSpy.mockClear()
    walk(i, 'forward', () => Math.floor(i.playerY) === 6)
    expect(Math.floor(i.playerY)).toBe(6)
    expect(i.dialogBox!.isShowing).toBe(false)
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(showSpy).not.toHaveBeenCalled()
  })

  it('ガイドに密着して Enter で scene= のイベントが実行される', async () => {
    const { i } = await makeProductionRenderer()
    // まず (5,6) のトリガーを踏んで片付ける
    walk(i, 'forward', () => i.dialogBox!.isShowing)
    advanceUntilDone(i)
    // ガイド (5,4) のタイルにぶつかるまで北上する（位置が 3 フレーム連続で変わらなければ停止）
    i.keys.add('forward')
    {
      let still = 0
      let prevY = i.playerY
      for (let n = 0; n < 300 && still < 3; n++) {
        i.updateMovement(1 / 30)
        if (i.playerY === prevY) still++
        else {
          still = 0
          prevY = i.playerY
        }
      }
    }
    i.keys.delete('forward')
    expect(Math.floor(i.playerY)).toBe(5) // ガイドの 1 タイル南で停止

    i.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(i.eventRunner?.isRunning).toBe(true)
    expect(i.inputLocked).toBe(true)
    // イベントの Dialog（2 行が 1 つの Dialog コマンド）が表示される。inline の空メッセージではない
    expect(showSpy.mock.calls[showSpy.mock.calls.length - 1]).toEqual([
      '',
      'やあ、ようこそ Friday 19:30 へ。\nここはまだ動作確認用の小さな町だ。',
      undefined,
    ])

    advanceUntilDone(i)
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(i.inputLocked).toBe(false)
  })

  it('load() はプレイヤーを PlayerStart に初期化する（load 時初期化の不変条件）', async () => {
    const { r, i } = await makeProductionRenderer()
    const project = await fridayProject()
    walk(i, 'forward', () => Math.floor(i.playerY) === 6)
    expect(Math.floor(i.playerY)).toBe(6)
    r.load(project)
    expect(i.playerX).toBe(5.5)
    expect(i.playerY).toBe(7.5)
    expect(i.playerAngle).toBeCloseTo(-Math.PI / 2)
  })
})
