/**
 * 一枚絵フィールドの NPC 会話を脚本 `.md` で書く (#841 段階2)。
 * 設定 JSON の `scriptUrl`（脚本）と NPC の `scene`（`[イベント <name>]` の名前）を結び付け、
 * 話しかけた NPC のイベントを `EventRunner` で実行する。ここは副作用の少ない純関数・薄い関数だけ（startFieldGame.ts から呼ぶ）。
 */
import { hasOwn, safeAssign } from './ownProperty'
import type { BattleScriptDef, EventCommand, EventDocument } from '../types'
import type { DialogBox } from './DialogBox'
import type { EventEmotionHost, EventRunner } from './eventRunner'
import { walkEventCommands } from './eventCommands'
import { resolveEmotion, type EmotionResolveContext } from './fieldEmotionScript'

/** 脚本から集めた `[イベント <name>]`（名前 → コマンド列。同名は先勝ち） */
export type FieldScriptEvents = Map<string, EventCommand[]>

/** field が実行できるコマンド（台詞・ナレーション・待機・感情 #946・場面移動 #1072・NPC 移動と戦闘 #1073・分岐 #1069） */
const SUPPORTED: readonly string[] = [
  'Dialog',
  'Narration',
  'Wait',
  'Emotion',
  'SceneMove',
  'NpcMove',
  'Battle',
  'Shop',
  'PartyMove',
  'PartyPlace',
  'PartyMerge',
  'Flag',
  'Condition',
  'Jump',
  'Choice',
]
/** NPC の会話として成り立つコマンド。どれも無いイベントは固定の `line` に戻す（`[待機:]` / `[感情:]` / `[NPC移動:]` だけでは会話にならない）。`[フラグ:]` だけでも実行する（他のホストと同じ） */
const NPC_MEANINGFUL: readonly string[] = [
  'Dialog',
  'Narration',
  'SceneMove',
  'Battle',
  'Shop',
  'Jump',
  'Choice',
  'Flag',
]
/** トリガーで起こす意味があるコマンド。NPC の会話と違い固定の `line` が無いので、`[NPC移動:]` だけの演出も起こす */
const TRIGGER_MEANINGFUL: readonly string[] = [
  ...NPC_MEANINGFUL,
  'NpcMove',
  'PartyMove',
  'PartyPlace',
  'PartyMerge',
]

/** パース済みドキュメントから `[戦闘 id]` の宣言を集める (#1073。同 id は先勝ち)。`[戦闘: id]` の行き先 */
export function collectFieldBattleScripts(doc: EventDocument): Record<string, BattleScriptDef> {
  const out: Record<string, BattleScriptDef> = {}
  for (const chapter of doc.chapters ?? []) {
    for (const scene of chapter.scenes ?? []) {
      for (const ev of scene.events ?? []) {
        if (typeof ev === 'string' || !('BattleScript' in ev)) continue
        if (!hasOwn(out, ev.BattleScript.id)) safeAssign(out, ev.BattleScript.id, ev.BattleScript)
      }
    }
  }
  return out
}

/** パース済みドキュメントから `[イベント]` を集める（全章・全シーン） */
export function collectFieldEvents(doc: EventDocument): FieldScriptEvents {
  const out: FieldScriptEvents = new Map()
  for (const chapter of doc.chapters ?? []) {
    for (const scene of chapter.scenes ?? []) {
      for (const ev of scene.events ?? []) {
        if (typeof ev === 'string' || !('RpgEvent' in ev)) continue
        if (!out.has(ev.RpgEvent.name))
          out.set(ev.RpgEvent.name, ev.RpgEvent.commands as EventCommand[])
      }
    }
  }
  return out
}

/**
 * 脚本 `.md` を取得して `[イベント]` を集める。取得・パースの失敗は警告して空（呼び出し側は固定 `line` で動く）。
 * fetch とパーサは差し替え可能（テスト用・wasm の遅延 import 用）
 */
export async function loadFieldScript(
  url: string,
  fetchText: (url: string) => Promise<string>,
  parse: (markdown: string) => Promise<EventDocument>,
  warn: (msg: string) => void = (m) => console.warn(m)
): Promise<FieldScriptEvents> {
  try {
    return collectFieldEvents(await parse(await fetchText(url)))
  } catch (e) {
    warn(
      `[field] scriptUrl を読めません（無視します）: ${url} ${e instanceof Error ? e.message : String(e)}`
    )
    return new Map()
  }
}

/** field で実行できないコマンドを警告して取り除く（`[条件:]` の中も） */
export function filterSupported(
  name: string,
  commands: readonly EventCommand[],
  warn: (msg: string) => void = (m) => console.warn(m)
): EventCommand[] {
  return commands.flatMap<EventCommand>((c) => {
    if (!SUPPORTED.includes(c.type)) {
      warn(`[field] [イベント ${name}] の ${c.type} はフィールドでは未対応です（読み飛ばします）`)
      return []
    }
    if (c.type === 'Condition') return [{ ...c, commands: filterSupported(name, c.commands, warn) }]
    return [c]
  })
}

/**
 * field で実行できないコマンド（ワープ・フィールド終了など）を警告して取り除く。
 * `meaningful` のコマンド（既定は NPC の会話として成り立つもの）が 1 つも残らなければ undefined（呼び出し側は固定 `line` に戻る）
 */
export function supportedCommands(
  name: string,
  commands: readonly EventCommand[],
  warn: (msg: string) => void = (m) => console.warn(m),
  meaningful: readonly string[] = NPC_MEANINGFUL
): EventCommand[] | undefined {
  const out = filterSupported(name, commands, warn)
  // 台詞・場面移動・戦闘の無いイベントは会話にならない（Wait だけで閉じてしまう）ので固定 line に戻す
  return [...walkEventCommands(out)].some((c) => meaningful.includes(c.type)) ? out : undefined
}

/** 開けない `[買い物:]` を取り除いたイベント (#1085)。空になっても `次=` の分岐先としては残す */
export const strippedShopEvents = new WeakSet<EventCommand[]>()

/**
 * 戦闘結果の `次=<イベント名>` (#1077) の行き先のコマンド列を選ぶ（EventRunner の `EventBattleHost.findEvent`）。
 * 未対応のコマンドは警告して取り除く。台詞・場面移動・戦闘・NPC移動・買い物が 1 つも残らないとき、およびイベントが無いときは undefined
 * （開けない買い物を取り除いたイベントは空の列。元のイベントの残りへ進ませない）
 * （この関数は「イベントが無い」警告を出さない。実行器が「次= のイベントが無い」として警告し、現在のイベントの残りを続ける）
 */
export function resolveBattleNextCommands(
  name: string,
  events: FieldScriptEvents | undefined,
  warn: (msg: string) => void = (m) => console.warn(m)
): EventCommand[] | undefined {
  const commands = events?.get(name)
  if (!commands) return undefined
  const ok = supportedCommands(name, commands, warn, TRIGGER_MEANINGFUL)
  return ok ?? (strippedShopEvents.has(commands) ? [] : undefined)
}

/**
 * トリガー (#1072) から実行するコマンド列を選ぶ。NPC と違い固定の `line` が無いので、実行できるコマンド（台詞・ナレーション・
 * 場面移動・戦闘・NPC移動）が 1 つも残らない／イベントが無いときは警告して undefined（そのトリガーは何も起こさない）。
 * 未対応のコマンドは警告して取り除く
 */
export function resolveTriggerCommands(
  name: string,
  events: FieldScriptEvents | undefined,
  warn: (msg: string) => void = (m) => console.warn(m)
): EventCommand[] | undefined {
  const commands = events?.get(name)
  if (!commands) {
    warn(`[field] トリガーの [イベント ${name}] が見つかりません（何も起こしません）`)
    return undefined
  }
  const ok = supportedCommands(name, commands, warn, TRIGGER_MEANINGFUL)
  if (!ok)
    warn(
      `[field] [イベント ${name}] に実行できる台詞・場面移動・戦闘・NPC移動・仲間の命令・買い物がありません（何も起こしません）`
    )
  return ok
}

/**
 * NPC の `scene` から実行するコマンド列を選ぶ。
 * scene 未指定 → undefined（警告なし）。脚本・イベントが無い、または実行できる台詞が無い → 警告して undefined（固定 `line` に戻る）
 */
export function resolveNpcCommands(
  scene: string | undefined,
  events: FieldScriptEvents | undefined,
  warn: (msg: string) => void = (m) => console.warn(m)
): EventCommand[] | undefined {
  if (scene === undefined) return undefined
  const commands = events?.get(scene)
  if (!commands) {
    warn(`[field] NPC の scene "${scene}" の [イベント] が見つかりません（固定の line で話します）`)
    return undefined
  }
  const ok = supportedCommands(scene, commands, warn)
  if (!ok)
    warn(
      `[field] [イベント ${scene}] に実行できる台詞・場面移動・戦闘・買い物がありません（固定の line で話します）`
    )
  return ok
}

/**
 * 起動時（脚本の読み込み後）に 1 回だけ、各 NPC の `scene` を脚本と照合して警告する。
 * 話しかけるたびに同じ警告が出ないよう、実行時の `resolveNpcCommands` には警告を渡さない。
 * `scriptLoaded` が false（`scriptUrl` なし／読めなかった）のときは、scene 付き NPC ごとに「固定 line で話す」警告を返す
 */
export function checkNpcScripts(
  npcs: ReadonlyArray<{ where: string; scene?: string }>,
  events: FieldScriptEvents | undefined
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const n of npcs) {
    if (n.scene === undefined) continue
    if (!events || events.size === 0) {
      out.push(
        `[field] ${n.where} の scene "${n.scene}" は脚本を読めていません（固定の line で話します）`
      )
      continue
    }
    if (seen.has(n.scene)) continue
    seen.add(n.scene)
    resolveNpcCommands(n.scene, events, (m) => out.push(m))
  }
  return out
}

/**
 * EventRunner の `emotionHost` (#946)。脚本の `[感情:]` を `resolveEmotion` で解決し、`show`（= `showEmotion` 相当）へ渡す。
 * 解決できない対象・未宣言の種類は警告して無視（フィールドも会話も止めない）。`getContext` は呼ぶたびに最新の
 * シーン・同行者の状態を返す（シーンをまたいで NPC の一覧が変わるため）
 */
export function createFieldEmotionHost(
  getContext: () => EmotionResolveContext,
  show: (target: string, kind: string, durationMs?: number) => boolean,
  warn: (msg: string) => void = (m) => console.warn(m),
  tag = '[field]'
): EventEmotionHost {
  return {
    showEmotion(target, kind, durationMs) {
      const { command, warnings } = resolveEmotion(
        { target, kind, duration_ms: durationMs },
        getContext()
      )
      for (const w of warnings) warn(`${tag} ${w}`)
      if (command && !show(command.target, command.kind, command.durationMs))
        warn(
          `${tag} [感情: ${target}, ${kind}] を出せませんでした（戦闘中・同行者が出ていない・別シーンの NPC・絵が読めない種類のいずれか）`
        )
    },
  }
}

/** 会話窓。DialogBox のうち会話に使う口だけ（テストでは偽物を渡す） */
export type TalkDialog = Pick<
  DialogBox,
  'show' | 'hide' | 'isTyping' | 'skipTypewriter' | 'nextPage'
>

/**
 * 1 回の会話。脚本のイベント（EventRunner）か、固定の 1 行（`line`）のどちらか。
 * `active` の間は呼び出し側が歩行入力などを止める。最後の台詞を送り終えたら窓を閉じて `onEnd` を呼ぶ
 */
export class FieldConversation {
  private lineActive = false
  private onEnd: (() => void) | undefined

  constructor(
    private readonly dialog: TalkDialog,
    private readonly runner: Pick<EventRunner, 'run' | 'advance' | 'isRunning' | 'destroy'>
  ) {}

  /** 会話中か（固定行の表示中、または脚本の実行中。Wait の待ち中も含む） */
  get active(): boolean {
    return this.lineActive || this.runner.isRunning
  }

  /** 脚本のイベントがあればそれを、無ければ固定の `line` を出す */
  start(name: string, line: string, commands: EventCommand[] | undefined, onEnd: () => void): void {
    if (this.active) return
    this.onEnd = onEnd
    if (commands && commands.length > 0) {
      this.runner.run(commands, () => this.finish())
      return
    }
    this.lineActive = true
    this.dialog.show(name, line)
  }

  /** 実行中の脚本を捨てる（ページ破棄時） */
  destroy(): void {
    this.runner.destroy()
    this.lineActive = false
    this.onEnd = undefined
  }

  /** 送り: 表示中なら全文表示、済んでいて続きのページがあれば次のページ、最終ページなら次の台詞（最後なら閉じる） */
  advance(): void {
    if (this.runner.isRunning) {
      this.runner.advance()
      return
    }
    if (!this.lineActive) return
    if (this.dialog.isTyping()) this.dialog.skipTypewriter()
    else if (this.dialog.nextPage()) {
      // FF 風の窓の改ページ (#840): 続きのページがあれば次のページへ（会話は閉じない）
    } else {
      this.dialog.hide()
      this.lineActive = false
      this.finish()
    }
  }

  private finish(): void {
    const cb = this.onEnd
    this.onEnd = undefined
    cb?.()
  }
}
