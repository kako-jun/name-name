/**
 * `[イベント]` の分岐 (#1069) を RPG の各ホストにつなぐ部品。選択肢の画面はノベルと同じ `ChoiceOverlay`。
 */
import type { Container } from 'pixi.js'
import { ChoiceOverlay } from './ChoiceOverlay'
import { GAME_HEIGHT } from './constants'
import { toFlagValue } from './eventCommands'
import type { EventBranchHost, EventChoiceRequest } from './eventRunner'
import type { GameState } from './GameState'
import type { BattleResult } from './loot'
import { DIALOG_JUST_SHOWN_GUARD_MS, suppressNextTouchTap } from './touchInput'

/** 選択肢を重ねる先。`scaled` は画面の大きさが固定の一枚絵（ノベルの高さ 450 と同じ比率に拡大する） */
export interface EventChoiceView {
  parent: Container
  width: number
  height: number
  scaled?: boolean
  resolution?: number
}

/** 表示のたびに作り、閉じるたびに捨てる（前の選択肢が残らない） */
export class EventChoiceLayer {
  private overlay: ChoiceOverlay | null = null
  private request: EventChoiceRequest | null = null

  constructor(private readonly view: () => EventChoiceView | null) {}

  get active(): boolean {
    return this.request !== null
  }

  show(request: EventChoiceRequest): void {
    this.hide()
    const view = this.view()
    if (!view) return
    const scale = view.scaled ? Math.max(1, view.height / GAME_HEIGHT) : 1
    const width = view.width / scale
    const height = view.height / scale
    const overlay = new ChoiceOverlay(width, height)
    overlay.scale.set(scale)
    overlay.setRenderResolution((view.resolution ?? 1) * scale)
    // 画面が狭いときにボタンを画面幅へ収める
    overlay.setSplitLayoutRegion({ x: 0, y: 0, width, height })
    view.parent.addChild(overlay)
    this.overlay = overlay
    this.request = request
    overlay.show(
      request.options,
      (jump) => {
        // 選んだ指が、続けて画面タップ（会話送り・メニュー）にならないようにする
        suppressNextTouchTap(DIALOG_JUST_SHOWN_GUARD_MS)
        return request.onSelect(jump)
      },
      null,
      undefined,
      request.columns,
      request.locked,
      request.cleared
    )
  }

  hide(): void {
    this.request = null
    const overlay = this.overlay
    this.overlay = null
    // ホストの破棄で先に壊れていることがある
    if (!overlay || overlay.destroyed) return
    overlay.hide()
    overlay.parent?.removeChild(overlay)
    overlay.destroy()
  }

  /** 画面の大きさが変わったら作り直す */
  redraw(): void {
    if (this.request) this.show(this.request)
  }

  handleKey(e: KeyboardEvent, key: string = e.key): void {
    // 直前の会話送りで押しっぱなしのキーでは確定しない
    if (e.repeat && (key === 'Enter' || key === ' ')) {
      e.preventDefault()
      return
    }
    if (this.overlay?.handleKeyDown(key, e.shiftKey)) e.preventDefault()
  }
}

/** 脚本制御の戦闘の結果の `フラグ=` を反映して、結果をそのまま返す */
export function applyBattleFlags<T extends BattleResult | null>(flags: GameState, result: T): T {
  for (const [name, v] of Object.entries(result?.script?.flags ?? {}))
    flags.setFlag(name, toFlagValue(v))
  return result
}

/** 見下ろし型・レイキャストの分岐の口。フラグはノベルと同じ `GameState` に持つ */
export function createGameStateBranchHost(args: {
  flags: GameState
  findEvent: EventBranchHost['findEvent']
  choice: EventChoiceLayer
}): EventBranchHost {
  const { flags, findEvent, choice } = args
  return {
    checkFlag: (name) => flags.checkFlag(name),
    setFlag: (name, value) => flags.setFlag(name, value),
    findEvent,
    showChoice: (request) => choice.show(request),
    hideChoice: () => choice.hide(),
  }
}
