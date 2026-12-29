/**
 * `[イベント]` の分岐 (#1069) を RPG の各ホストにつなぐ部品。選択肢の画面はノベルと同じ `ChoiceOverlay`。
 */
import type { Container } from 'pixi.js'
import { ChoiceOverlay, type ChoiceChromeColors } from './ChoiceOverlay'
import { GAME_HEIGHT } from './constants'
import { toFlagValue } from './eventCommands'
import type { EventBranchHost, EventChoiceRequest } from './eventRunner'
import { AudioManager } from './AudioManager'
import { GameState } from './GameState'
import type { BattleResult } from './loot'
import type { FlagValue } from '../types'
import { DIALOG_JUST_SHOWN_GUARD_MS, suppressNextTouchTap } from './touchInput'

/** 選択肢を重ねる先。`scaled` は画面の大きさが固定の一枚絵（ノベルの高さ 450 と同じ比率に拡大する） */
export interface EventChoiceView {
  parent: Container
  width: number
  height: number
  scaled?: boolean
  resolution?: number
}

/**
 * RPG の選択肢の画面。`ChoiceOverlay` は 1 つを使い回す（完了アイコンの読み込みは非同期なので、
 * 表示のたびに作ると間に合わない）。閉じるときは中身を捨てて親から外すので、前の選択肢は残らない
 */
export class EventChoiceLayer {
  private overlay: ChoiceOverlay | null = null
  private request: EventChoiceRequest | null = null
  private audio: AudioManager | null = null
  private style: string | null = null
  private colors: ChoiceChromeColors | undefined = undefined
  private assetBaseUrl = ''
  private seVolume: number | null = null

  constructor(
    private readonly view: () => EventChoiceView | null,
    /** 表示のたびに読む音量 (0..1)。渡さないホストは `setSeVolume` で与える */
    private readonly volume?: () => number
  ) {}

  get active(): boolean {
    return this.request !== null
  }

  /** frontmatter `choice_style:` */
  setStyle(style: string | null | undefined): void {
    this.style = style ?? null
  }

  /** 作品の色（Raycast の `raycast_palette`） */
  setChromeColors(colors: ChoiceChromeColors | undefined): void {
    this.colors = colors
  }

  setAssetBaseUrl(url: string | undefined): void {
    this.assetBaseUrl = url ?? ''
    if (this.assetBaseUrl) this.ensureOverlay().setAssetBaseUrl(this.assetBaseUrl)
  }

  setSeVolume(volume: number): void {
    this.seVolume = volume
    this.audio?.setSeVolume(volume)
  }

  private ensureOverlay(): ChoiceOverlay {
    if (this.overlay && !this.overlay.destroyed) return this.overlay
    const overlay = new ChoiceOverlay(0, 0)
    this.overlay = overlay
    if (this.assetBaseUrl) overlay.setAssetBaseUrl(this.assetBaseUrl)
    return overlay
  }

  private ensureAudio(): AudioManager {
    if (!this.audio) {
      this.audio = new AudioManager()
      if (this.seVolume !== null) this.audio.setSeVolume(this.seVolume)
    }
    return this.audio
  }

  show(request: EventChoiceRequest): void {
    this.hide()
    const view = this.view()
    if (!view) return
    const scale = view.scaled ? Math.max(1, view.height / GAME_HEIGHT) : 1
    const width = view.width / scale
    const height = view.height / scale
    const overlay = this.ensureOverlay()
    overlay.scale.set(scale)
    overlay.setRenderResolution((view.resolution ?? 1) * scale)
    // 画面の大きさを渡し、狭いときはボタンを画面幅へ収める
    overlay.setSplitLayoutRegion({ x: 0, y: 0, width, height })
    if (this.volume) this.setSeVolume(this.volume())
    overlay.setAudioManager(this.ensureAudio())
    overlay.setChromeColors(this.colors)
    view.parent.addChild(overlay)
    this.request = request
    overlay.show(
      request.options,
      (jump) => {
        // 選んだ指が、続けて画面タップ（会話送り・メニュー）にならないようにする
        suppressNextTouchTap(DIALOG_JUST_SHOWN_GUARD_MS)
        return request.onSelect(jump)
      },
      this.style,
      undefined,
      request.columns,
      request.locked,
      request.cleared
    )
  }

  hide(): void {
    this.request = null
    const overlay = this.overlay
    // ホストの破棄で先に壊れていることがある
    if (!overlay || overlay.destroyed) return
    overlay.hide()
    overlay.parent?.removeChild(overlay)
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
    if (this.request && this.overlay?.handleKeyDown(key, e.shiftKey)) e.preventDefault()
  }

  destroy(): void {
    this.hide()
    if (this.overlay && !this.overlay.destroyed) this.overlay.destroy()
    this.overlay = null
    this.audio?.destroy()
    this.audio = null
  }
}

/** `[イベント]` のフラグの保存キーの頭。once の記録 (`name-name-trigger-done-…`) と同じく作品で分けず、消す操作も無い */
export const EVENT_FLAG_KEY_PREFIX = 'name-name-event-flag-'

function isFlagValue(v: unknown): v is FlagValue {
  if (typeof v !== 'object' || v === null) return false
  const [entry, ...rest] = Object.entries(v)
  if (!entry || rest.length > 0) return false
  const [kind, value] = entry
  return (
    (kind === 'Bool' && typeof value === 'boolean') ||
    (kind === 'String' && typeof value === 'string') ||
    (kind === 'Number' && typeof value === 'number')
  )
}

/**
 * 見下ろし型・レイキャストのイベントのフラグ。once の記録と同じく localStorage に残す
 * （once だけ残ってフラグが消えると進行できなくなる）。`fromJSON` で渡された値（ノベルからの引き継ぎ）は保存値より優先する
 */
export class EventFlags extends GameState {
  override setFlag(name: string, value: FlagValue): void {
    super.setFlag(name, value)
    try {
      localStorage.setItem(EVENT_FLAG_KEY_PREFIX + name, JSON.stringify(value))
    } catch {
      // 保存できない環境ではメモリだけで持つ
    }
  }

  override checkFlag(name: string): boolean {
    if (this.getFlag(name) === undefined) this.restore(name)
    return super.checkFlag(name)
  }

  private restore(name: string): void {
    try {
      const text = localStorage.getItem(EVENT_FLAG_KEY_PREFIX + name)
      const value: unknown = text === null ? null : JSON.parse(text)
      if (isFlagValue(value)) super.setFlag(name, value)
    } catch {
      // 壊れた保存値は無いものとする
    }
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
