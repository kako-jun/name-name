/**
 * friday-1930 の実 script.md を「本番の init / 入力経路」で駆動する統合回帰テスト (#1295)。
 *
 * 背景: 本番で「(5,6) の踏み込みトリガーは発火するのに、ガイド NPC の scene= 会話が
 * 始まらない」という申告があった。変換チェーン（実 WASM パーサ → rpgProjectFromDoc →
 * RaycastRenderer）を追うと scene の欠落は無く、既存の統合テスト
 * (RaycastRenderer.fridayChain.test.ts) も緑だった。ただし既存テストはすべて
 * internals を差し込んで RaycastRenderer.init() を迂回しており、本番でしか通らない
 * 「実 init() での DialogBox / EventRunner 生成と window keydown リスナー登録」
 * 「RPGPlayer の init 後シーケンス (setRaycastPalette → init → applySettings →
 * setInputSuspended → load)」が無検証だった。本テストはその継ぎ目を通す:
 * Pixi の Application (WebGL) と canvas 2d 計測だけをスタブし、init()・
 * ハンドラ登録・実 DialogBox / 実 EventRunner・実 window KeyboardEvent 配送は
 * すべて実物で、ガイド密着 → Enter で scene イベントが実行されることを固定する。
 *
 * fixture は friday-1930 main `de7c257` の scripts/ja/script.md とバイト一致
 * （raycast_palette: gb を含む現行形）。
 *
 * 境界: ticker はスタブのため onTick のフレームループ（ダイアログ/戦闘/停止の
 * ゲーティング含む）は通らない。移動は updateMovement を直接駆動しており、
 * onTick 側の退行は本テストの対象外。
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest'

vi.mock('pixi.js', async (importOriginal) => {
  const orig = await importOriginal<typeof import('pixi.js')>()
  class FakeApplication {
    stage = new orig.Container()
    canvas = document.createElement('canvas')
    renderer = { resize: vi.fn() }
    ticker = { add: vi.fn(), remove: vi.fn() }
    async init(): Promise<void> {}
    destroy(): void {}
  }
  return { ...orig, Application: FakeApplication }
})
vi.mock('./npcSpriteSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./npcSpriteSheet')>()),
  loadNpcSpriteSheet: vi.fn().mockResolvedValue(null),
}))
vi.mock('./wallTextureSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./wallTextureSheet')>()),
  loadWallTexture: vi.fn().mockResolvedValue(null),
}))

import { parseMarkdown } from '../wasm/parser'
import { rpgProjectFromDoc } from './rpgProjectFromDoc'
import { RaycastRenderer } from './RaycastRenderer'
import { DialogBox } from './DialogBox'
import type { RPGProject } from '../types/rpg'

// jsdom には canvas 2d context が無いため、Pixi の Text 計測に必要な最小限を差す。
class FakeCtx {
  font = ''
  fillStyle = ''
  measureText(t: string): { width: number } {
    return { width: t.length * 10 }
  }
  fillText(): void {}
  save(): void {}
  restore(): void {}
  scale(): void {}
}
const originalCtxCtor = (globalThis as Record<string, unknown>).CanvasRenderingContext2D
const originalGetContext = HTMLCanvasElement.prototype.getContext
;(globalThis as Record<string, unknown>).CanvasRenderingContext2D = FakeCtx
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  value: () => new FakeCtx(),
  configurable: true,
})

/** friday-1930 scripts/ja/script.md（main de7c257 と同一内容） */
const FRIDAY_SCRIPT = `---
engine: name-name
chapter: 1
title: "Friday 19:30 — プロローグ"
raycast_palette: gb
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

> ……つづく。`

interface Internals {
  dialogBox: { isShowing: boolean } | null
  eventRunner: { isRunning: boolean } | null
  inputLocked: boolean
  playerX: number
  playerY: number
  updateMovement(dt: number): void
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function key(type: 'keydown' | 'keyup', keyName: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { key: keyName, bubbles: true, cancelable: true }))
}

describe('friday 実脚本 → 実 init / 実キー入力チェーン (#1295)', () => {
  let showSpy: MockInstance<(name: string, message: string, portrait?: string) => void>
  let renderer: RaycastRenderer | null = null

  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    // エンカウント抽選を止めて移動を決定的にする（イベント実行の検証が目的）
    vi.spyOn(Math, 'random').mockReturnValue(0.999999)
    showSpy = vi.spyOn(DialogBox.prototype, 'show')
  })

  afterEach(() => {
    // 失敗時にも window リスナーを残さない（destroy は冪等でないため握りつぶす）
    try {
      renderer?.destroy()
    } catch {
      // 後片付け自体の失敗でテスト結果を上書きしない
    }
    renderer = null
    vi.restoreAllMocks()
  })

  afterAll(() => {
    // モジュール scope で差した canvas スタブを元に戻す
    ;(globalThis as Record<string, unknown>).CanvasRenderingContext2D = originalCtxCtor
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: originalGetContext,
      configurable: true,
    })
  })

  it('実 init + window keydown で (5,6) トリガーが発火し、ガイドの scene= 会話が実行される', async () => {
    const doc = await parseMarkdown(FRIDAY_SCRIPT)
    const project: RPGProject | null = rpgProjectFromDoc(doc, undefined, 'friday-1930')
    if (!project) throw new Error('rpgProjectFromDoc returned null for friday script')
    const guide = project.npcs.find((n) => n.name === 'ガイド')
    expect(guide?.scene).toBe('ガイドの話')
    expect(guide?.message).toBe('')

    const r = new RaycastRenderer()
    renderer = r
    const i = r as unknown as Internals
    const container = document.createElement('div')
    document.body.appendChild(container)
    // RPGPlayer のマウント順序 (RPGPlayer.tsx): setDialogStyle → setRaycastPalette
    // → init → applySettings → setInputSuspended → setAssetBaseUrl →
    // setBattleEndHandler → load。パレットは脚本 frontmatter の実値を渡す
    r.setDialogStyle(doc.dialog_style ?? null)
    r.setRaycastPalette(doc.raycast_palette ?? null)
    await r.init(container)
    r.applySettings({ msPerChar: 30, bgmVolume: 1, seVolume: 1 })
    r.setInputSuspended(false)
    r.setAssetBaseUrl(undefined)
    r.setBattleEndHandler(() => {})
    r.load(project)

    // 北へ歩く: (5,6) の踏み込みトリガーが発火してナレーションが出る
    key('keydown', 'ArrowUp')
    for (let n = 0; n < 200 && !i.dialogBox!.isShowing; n++) i.updateMovement(1 / 30)
    key('keyup', 'ArrowUp')
    expect(i.dialogBox!.isShowing).toBe(true)
    expect(i.eventRunner?.isRunning).toBe(true)
    // 別イベントへの解決違いも検出できるよう、表示された本文まで固定する
    expect(showSpy.mock.calls[showSpy.mock.calls.length - 1]).toEqual([
      '',
      '19:30 の合図が、町のどこかで鳴った。',
      undefined,
    ])

    // 実 Enter (window keydown) で送り切る: イベント完了でロックが解ける
    for (let n = 0; n < 30 && i.eventRunner?.isRunning; n++) {
      key('keydown', 'Enter')
      key('keyup', 'Enter')
      await sleep(40)
    }
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(i.inputLocked).toBe(false)
    expect(i.dialogBox!.isShowing).toBe(false)

    // ガイド (5,4) に密着するまで北上する
    key('keydown', 'ArrowUp')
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
    key('keyup', 'ArrowUp')
    expect(Math.floor(i.playerY)).toBe(5) // ガイドの 1 タイル南で停止

    // 実 Enter (window keydown) で scene= のイベントが EventRunner で実行される
    key('keydown', 'Enter')
    key('keyup', 'Enter')
    expect(i.eventRunner?.isRunning).toBe(true)
    expect(i.inputLocked).toBe(true)
    expect(i.dialogBox!.isShowing).toBe(true)
    // ガイドのイベント本文 (2 行) が出ていることまで固定する
    expect(showSpy.mock.calls[showSpy.mock.calls.length - 1]).toEqual([
      '',
      'やあ、ようこそ Friday 19:30 へ。\nここはまだ動作確認用の小さな町だ。',
      undefined,
    ])

    // 送り切るとイベントが終わり、ロックが解ける
    for (let n = 0; n < 30 && i.eventRunner?.isRunning; n++) {
      key('keydown', 'Enter')
      key('keyup', 'Enter')
      await sleep(40)
    }
    expect(i.eventRunner?.isRunning).toBe(false)
    expect(i.inputLocked).toBe(false)
    // 後片付けは afterEach (renderer.destroy) に寄せる
  })
})
