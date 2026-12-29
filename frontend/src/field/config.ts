/**
 * 一枚絵フィールドページ (#807) の設定 JSON まわりの純粋関数。ブラウザ API には触れない。
 * 画像は URL で指す（相対 URL は設定 JSON の URL を基準に解決。assetBaseUrl があれば RPG の画像と同じく
 * `${base}/images/...` に解決する (#746/#785)）。
 */
import { hasOwn, safeAssign } from '../game/ownProperty'
import { parseEncounterGroup } from '../game/enemyGroup'
import {
  formatEncounterGroupErrors,
  validateEncounterGroups,
  type EncounterGroupError,
} from '../game/encounterGroupValidation'
import {
  normalizeEnemyGrid,
  normalizeEnemyWindowOverlapSetting,
  normalizeEnemyWindowOverlapBottomSetting,
  type EnemyGridSize,
} from '../game/enemyGrid'
import { resolveAssetUrl, resolveRpgImagePath } from '../game/novelLayout'
import {
  parseCommandLabelsConfig,
  parseMenuList,
  parsePosesRecord,
  resolveUrl,
  type ParseResult,
} from '../battle/config'
import { pickWeaponKeys } from '../game/battleWeapon'
import { parseMarkScale, type UiImagesConfig } from '../game/uiImages'
import type { DiagonalFacing, Edge, FieldLink, Facing, Vec } from '../game/fieldWalk'
import { WARP_DEFAULTS, type WarpEffectKind, type WarpTiming } from '../game/fieldWarp'
import { ASSIST_DEFAULTS, type AssistConfig } from '../game/fieldAssist'
import { parseFieldMenuConfig, type FieldMenuConfig } from '../game/fieldMenu'
import { parseGearShopConfig, type GearShopConfig } from '../game/gearShop'
import { enforceMagiciteRule, type FieldMagicite } from '../game/gearStats'
import { parseBeasts, parseMagicites } from '../battle/configMagicite'
import { resolveSummonRefs } from '../game/summons'
import type { ShakeConfig } from '../game/fieldMotion'
import type { EncounterStepConfig, SceneEncounter } from '../game/fieldEncounter'
import type { MonsterDef } from '../types'
import { MAX_LEVEL, type BattleEntity } from '../game/spellDsl'
import type { LevelUpDef } from '../game/levelUp'
import type { BattleLayoutMode } from '../game/battleLayout'
import type { BattleTransitionMode } from '../game/battleTransition'
import type { SpriteStyle } from '../game/spriteStyle'
import {
  normalizePoses,
  normalizeWeakThreshold,
  posesField,
  type BattleMotionPreset,
  type BattlePresentation,
} from '../game/battleMotion'
import type { BattleEnemyListMode } from '../game/battleEnemyList'
import { hasBattleEffects, parseBattleEffects, type BattleEffects } from '../game/battleEffects'
import { hasEmotions, parseEmotions, type EmotionSheets } from '../game/fieldEmotion'
import type { WindowStyle } from '../game/windowStyle'
import {
  normalizeDialogFontSize,
  normalizeDialogNameStyle,
  normalizeDialogStyle,
  fieldDialogMinHeightRatio,
  normalizeDialogWindowHeight,
  normalizeMsPerChar,
  type DialogFontSize,
  type DialogNameStyle,
  type DialogStyle,
} from '../game/ffDialog'
import {
  parseCommandIds,
  type CommandId,
  type CommandLabels,
  type CommandLayout,
} from '../game/battleCommands'
import type { BattleAtbConfig } from '../game/battleAtb'
import {
  parseBattleLogicalSize,
  resolveBattleFrame,
  type BattleLogicalSize,
} from '../game/battleLogicalSize'
import { parseStatuses } from '../battle/config'
import type { StatusDef } from '../types'
import type { BattleItemEntry, BattleSkillEntry, BattleSpellEntry } from '../game/battleMenu'

export const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right']
export const FACINGS: readonly Facing[] = ['up', 'down', 'left', 'right']
export const DIAGONAL_FACINGS: readonly DiagonalFacing[] = [
  'upLeft',
  'upRight',
  'downLeft',
  'downRight',
]

/** 斜めの向きの左右の相方（mirrorOf の反転元にできるのはこれだけ） */
export const MIRROR_PARTNER: Record<DiagonalFacing, DiagonalFacing> = {
  upLeft: 'upRight',
  upRight: 'upLeft',
  downLeft: 'downRight',
  downRight: 'downLeft',
}

/** 窓の外の流れる景色 (#864)。背景より奥に、横へタイル敷きして流す */
export interface SceneScrollConfig {
  /** 景色の画像 URL（横にタイルされる。高さは画像のまま） */
  image: string
  /** 1 秒に流れる量（背景ピクセル）。正で右へ、負で左へ。0 なら止まった景色 */
  speed: number
  /** 景色の上端の y（背景ピクセル）。既定 0 */
  y: number
}

/** ワープ先 (#864)。`warps.<id>`。遷移先のシーン・出現位置・向き・演出を固定する */
export interface FieldWarp {
  id: string
  to: string
  /** 遷移先の足元（背景ピクセル）。歩けない点なら近い歩ける点へずらす */
  at: Vec
  /** 到着後の向き。省略 = 向きを変えない */
  facing?: Facing
  effect: WarpEffectKind
  timing: WarpTiming
}

/** 同行者 (#862)。条件付き通行で主人公の後ろに現れて押す。歩行絵は主人公と同じ 4 方向×3 コマ（見せ方は最上位の `spriteStyle`: 未指定は歩行絵そのまま、`"acrylic"` でアクスタ） */
export interface FieldCompanion {
  sprites: Record<Facing, [string, string, string]>
  /** 表示高さ（背景ピクセル）。省略 = 主人公と同じ高さ */
  height?: number
  /** 脚本の `[感情: <name>, …]` で同行者を指す話者名 (#946)。省略時は固定の対象名 `同行者` だけで指せる */
  name?: string
  /** 歩行周期（`player.cycle` と同じ書式）。未指定は undefined＝従来の [0, 1, 2]。主人公の周期は引き継がない */
  cycle?: number[]
  /** 止まっているときのコマ番号 (0..2)。未指定は undefined＝従来の 0 */
  idleFrame?: number
}

/** イベントで分かれて歩く味方の歩行絵 (#1269)。`party[].walk`（人物の形態があれば自動で入る） */
export interface FieldPartyWalk {
  sprites: Record<Facing, [string, string, string]>
  cycle?: number[]
  idleFrame?: number
}

/**
 * 一枚絵フィールドの NPC (#841 段階1)。`scenes.<id>.npcs[]`。位置は足元（背景ピクセル）。
 * 見た目は `sprites`（4 方向 × 3 コマの歩行絵。立ち止まりは 1 コマ目）か `sprite`（単一画像）のどちらか。台詞は固定の 1 行
 */
export interface FieldNpc {
  id: string
  name: string
  x: number
  y: number
  sprites?: Record<Facing, [string, string, string]>
  sprite?: string
  /** 表示する高さ（背景ピクセル）。省略 = そのシーンの主人公と同じ高さ */
  height?: number
  /** 最初に向く向き。省略 = down（`sprite` 単一画像のときは向きの見た目は変わらない） */
  facing: Facing
  /** 話しかけたとき DialogBox に出す 1 行（`scene` が無い・見つからないときの台詞） */
  line: string
  /** 脚本 `.md`（設定の `scriptUrl`）の `[イベント <name>]` の名前 (#841 段階2)。省略 = 固定の `line` だけ */
  scene?: string
}

export interface FieldSceneConfig {
  id: string
  /** 背景画像の URL */
  background: string
  /** 歩行マスク画像の URL（白=歩ける・黒=歩けない。背景と同じ大きさ） */
  mask: string
  /**
   * 前面レイヤー (#866)。背景と同じ大きさの透明 PNG の URL。主人公（と同行者）より手前に重ねて描く（天井から吊った物の下を歩くと隠れる）。
   * 見た目だけで、歩行マスク・リンク・エンカウントには関与しない。省略 = 従来どおり（前面なし）
   */
  foreground?: string
  /** 走行中の揺れ (#864)。描画だけを上下に揺らす（足元・マスク判定は動かない）。省略 = 揺れない */
  shake?: ShakeConfig
  /** 窓の外の流れる景色 (#864)。背景の透明な部分（窓）から見える。省略 = なし */
  scroll?: SceneScrollConfig
  links: FieldLink[]
  /** 脚本のトリガー (#1072)。`scenes.<id>.triggers`。省略 = なし */
  triggers?: FieldTrigger[]
  /** NPC (#841)。省略 = NPC なし（従来どおり） */
  npcs?: FieldNpc[]
  /** このシーンでの主人公の表示高さ（背景ピクセル）。省略 = 全体の `player.height` (#810) */
  playerHeight?: number
  /** ランダムエンカウント (#809)。省略 = エンカウントなし。`background` は手書き JSON 互換の戦闘背景（`battleBackground` があればそちらが優先、#1168） */
  encounter: (SceneEncounter & { background?: string }) | null
  /** この場面の戦闘背景 URL（エンカウントの有無に依存しない。劇戦闘でも使う）(#1168)。`scenes.<id>.battleBackground` */
  battleBackground?: string
}

/**
 * 戦闘背景の解決順 (#1168): `scenes.<id>.battleBackground` → `scenes.<id>.encounter.background`（手書き JSON 互換）→ 全体の `battle.background`
 */
export function resolveBattleBackground(
  scene: Pick<FieldSceneConfig, 'battleBackground' | 'encounter'>,
  battleDefault: string | undefined
): string | undefined {
  return scene.battleBackground ?? scene.encounter?.background ?? battleDefault
}

/** 踏み込みトリガーの半径の既定（背景ピクセル）。`半径=` / `radius` を省略したとき */
export const DEFAULT_TRIGGER_RADIUS = 32

/**
 * 脚本のトリガー (#1072)。`[トリガー auto scene=…]`（場面に入ったとき）と `[トリガー @x,y 半径=N scene=…]`（足元がその円に入ったとき）。
 * `event` は脚本の `[イベント <name>]` の名前（TopDown の `scene=` と同じ）。
 */
export type FieldTrigger =
  | { auto: true; event: string; once: boolean }
  | { auto: false; x: number; y: number; radius: number; event: string; once: boolean }

/** 戦闘画面の設定 (#809) */
export interface FieldBattleConfig {
  layout: BattleLayoutMode
  spriteStyle: SpriteStyle
  /** 戦闘のアクスタの台座の丸の奥側の縁 (#1187)。`"thin"` のとき奥側を薄い線にする。未指定・`"same"` は undefined＝従来 */
  spriteBaseBackEdge?: 'thin'
  /** 戦闘の既定の背景 URL（場面の `battleBackground` → `encounter.background` の順で上書き可、#1168） */
  background?: string
  /** 戦闘中の画面の大きさ（戦闘の 800x450 と同じ既定） */
  width: number
  height: number
  /**
   * 戦闘の論理キャンバス (sit-by-me#52)。`battle.logicalSize: "1920x1080"` で戦闘をフィールドと同じ 1920×1080（16:9）に固定する
   * （`width` / `height` は 1920 / 1080 になり、UI は高さ 450 基準の設計値を 2.4 倍する）。未指定は undefined＝従来の可変レイアウト（`width` / `height` のまま）
   */
  logicalSize?: BattleLogicalSize
  /** 敵の見えないグリッド (#839)。`battle.enemyGrid: "6x2"`。不正値・未指定は undefined＝従来の配置 */
  enemyGrid?: EnemyGridSize
  /** 敵の絵と窓の重なり許容量 (#838/#839)。`battle.enemyWindowOverlap`（0〜0.5 に丸める）。未指定は既定 */
  enemyWindowOverlap?: number
  /** 敵グリッドの縦位置 (#1178)。`battle.enemyGridAlign`: `bottom`（既定）/ `center`。未指定は undefined＝bottom。グリッドがあるときだけ効く */
  enemyGridAlign?: 'center' | 'bottom'
  /** 敵グリッドの水平の広がり (#1178)。`battle.enemyGridExtent`: `normal`（既定）/ `wide`。未指定は undefined＝normal。グリッドがあるときだけ効く */
  enemyGridExtent?: 'normal' | 'wide'
  /** 足元が下のパネルに隠れてよい量 (#1178)。`battle.enemyWindowOverlapBottom`（0〜0.5 に丸める）。未指定は 0 */
  enemyWindowOverlapBottom?: number
  /** 味方の斜め一列の並び (#1178)。`battle.partyLayout`: `default`（既定）/ `tall`。未指定は undefined＝default */
  partyLayout?: 'default' | 'tall'
  /** 戦闘の窓で入り切らない文字の扱い (#1183)。`battle.textOverflow`: `ellipsis`（既定）/ `scroll`。未指定は undefined＝ellipsis */
  textOverflow?: 'ellipsis' | 'scroll'
  /** ATB で満タンの味方が複数のとき、味方のタップで入力キャラを切り替える (#1195)。`battle.atbSwitch`: `off`（既定）/ `on`。未指定は undefined＝off */
  atbSwitch?: 'on' | 'off'
  /** 戦闘の対象選択・番の印の出し方 (#1189)。`battle.targetCursor`: `off`（既定）/ `ff`。未指定は undefined＝off */
  targetCursor?: 'off' | 'ff'
  /** 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。`battle.weakThreshold`（0〜1 の数値。1 超は 1 に丸め、0 以下は出さない）。未指定は undefined＝出さない */
  weakThreshold?: number
  /** 演出方式 (#883)。`battle.presentation`: `dq` / `ff`。未指定は undefined＝BattleScreen の既定（dq） */
  presentation?: BattlePresentation
  /** 戦闘モーションのプリセット (#956 / sit-by-me#62)。`battle.motion`: `default` / `snappy`。`presentation: "ff"` かつ `layout: "side"` のときだけ効く。未指定は undefined＝BattleScreen の既定（default＝桁バウンスなし） */
  motion?: BattleMotionPreset
  /** 敵名ウィンドウ (#954)。`battle.enemyList`: `off` / `window`。`presentation: "ff"` かつ `layout: "side"` のときだけ効く。未指定は undefined＝窓なし（従来の 2 枚構成・足元ラベル） */
  enemyList?: BattleEnemyListMode
  /** 窓の配色 (#883)。`battle.windowStyle`: `dark` / `ff-blue`。未指定は undefined＝既定（dark） */
  windowStyle?: WindowStyle
  /** コマンド窓の配置 (#883)。`battle.commandLayout`: `grid` / `cross`。未指定は undefined＝既定（grid） */
  commandLayout?: CommandLayout
  /** コマンドの構成と順序 (#873)。`battle.commands`: `["skill", "spell", "item", "escape"]`。未指定は undefined＝既定（attack / spell / item / escape） */
  commands?: CommandId[]
  /** コマンドの表示名の上書き (#1154)。`battle.commandLabels`: `{ "spell": "まほう" }`（id は attack / skill / summon / spell / item / escape。値は空でない文字列）。未指定は undefined＝既定の日本語 */
  commandLabels?: CommandLabels
  /** ATB (#883)。`battle.atb: "on"` のとき `{ mode: battle.atbMode ?? "wait" }`。未指定・"off" は undefined＝ターン制 */
  atb?: BattleAtbConfig
  /** 戦闘のエフェクト重ね (#936)。`battle.effects`（戦闘の `effects` と同じ書式）。不正な種類は警告して無視。`presentation: "ff"` のときだけ効く。未指定は undefined＝エフェクトなし */
  effects?: BattleEffects
  /** 戦闘の開始・終了の画面遷移 (sit-by-me#55)。`battle.transition`: `none` / `ff` / `ff-mosaic`（エンジンの `battle_transition` と同じ）。未指定は undefined＝`none`（従来どおり演出なしで即切替） */
  transition?: BattleTransitionMode
  /** 戦闘ログの通貨名 (#881)。`battle.currencyName`（空でない文字列。例 "円"）。空・非文字列は警告して無視。未指定は undefined＝エンジンの既定（ゴールド） */
  currencyName?: string
}

export interface FieldConfig {
  startScene: string
  /** 開始シーンでの足元の初期位置（背景のピクセル座標） */
  start: Vec
  /** 移動速度（背景ピクセル/秒） */
  speed: number
  /** 端のしきい値（背景ピクセル） */
  edgeThreshold: number
  /** 端リンクの接触判定。'body' = キャラの身体の外縁（top は頭、left/right は左右の縁、bottom は足元）、'foot' = 足元の 1 点（従来）。既定 'body' */
  edgeContact: 'body' | 'foot'
  player: {
    /** 向きごとに 3 コマの画像 URL。斜め 4 方向 (#811) は optional（`mirrorOf` で埋めた分は含まない） */
    sprites: Record<Facing, [string, string, string]> &
      Partial<Record<DiagonalFacing, [string, string, string]>>
    /**
     * 斜めの向きを、左右の相方（upLeft↔upRight、downLeft↔downRight）の画像の左右反転で済ませる指定 (#811)。例: `{ upLeft: 'upRight' }`。
     * 斜めの 4 方向がすべて（自前の画像か `mirrorOf` で）揃ったときだけ 8 方向で動く。揃っていなければ 4 方向
     */
    mirrorOf: Partial<Record<DiagonalFacing, DiagonalFacing>>
    /** 表示する高さ（背景ピクセル） */
    height: number
    /** 1 コマの長さ(ms) */
    frameMs: number
    /** 歩行周期（コマ番号 0..2 の並び）。未指定は undefined＝従来の [0, 1, 2]。立位は [0, 1, 2, 1]（接地→通過→接地→通過） */
    cycle?: number[]
    /** 止まっているときのコマ番号 (0..2)。未指定は undefined＝従来の 0。立位は 1（通過コマ） */
    idleFrame?: number
  }
  scenes: Record<string, FieldSceneConfig>
  /** ワープ先 (#864)。省略 = なし */
  warps: Record<string, FieldWarp>
  /** 名前つきの真偽値 (#862)。脚本が `window.field.setFlag` で変える。値は初期値。省略 = なし */
  flags: Record<string, boolean>
  /** 条件付き通行 (#862)。歩行マスクの橙（#FF9D00）を、フラグが成り立つ間だけ通れるようにする。省略 = 橙も黒と同じ */
  assist: AssistConfig | null
  /** 条件付き通行で現れる同行者 (#862)。省略 = 同行者は出さず、通れるだけ */
  companion: FieldCompanion | null
  /** 味方の id → 歩行絵 (#1269) */
  partyWalk?: Record<string, FieldPartyWalk>
  /** 操作キャラの味方の id (#1269)。`player.character` と同じ人物の味方、無ければ先頭 */
  leaderId?: string
  /** 感情吹き出し (#937)。`emotions`（種類名 → 絵の宣言）。見た目だけで歩行・戦闘には関与しない。不正な種類は警告して無視。未指定は undefined＝吹き出しなし */
  emotions?: EmotionSheets
  /**
   * 感情吹き出しの外部 JSON (#946)。`emotionsUrl`（`field_emotions` 相当）。解決済みの URL と、中の画像 URL を解決する関数（インライン `emotions` と同じ規則）。
   * 読み込み（fetch）は startFieldGame.ts の責務。未指定は undefined
   */
  emotionsSource?: { url: string; resolveImage: (u: string) => string | null }
  /**
   * NPC の会話を書いた脚本 `.md` の URL (#841 段階2)。`scriptUrl`。解決済みの URL。読み込み（fetch・パース）は startFieldGame.ts の責務。未指定は undefined
   */
  scriptUrl?: string
  /**
   * 会話窓のスタイル (#840)。`dialogStyle`: `ff` = 画面上部に固定・ff-blue・1 文字ずつ / `dq` = 従来の窓のまま話者名だけ出さない (#1288)。未指定は undefined＝従来の下部の窓。不正な値は警告して無視
   */
  dialogStyle?: DialogStyle
  /** `[選択]` の見た目（frontmatter `choice_style:`）。`[選択]` の完了アイコンを読むアセットのベース URL は `assetBaseUrl` (#1069) */
  choiceStyle?: string
  assetBaseUrl?: string
  /**
   * フィールドメニューでどうぐ・まほうを使って成功したときの文を出さない (#1185)。`menuUseMessage: "off"` のとき true。未指定・`"on"` は undefined＝従来どおり出す。
   * 失敗の文（MP 不足など）と HP/MP の数字更新・所持数の減少には影響しない。不正な値は警告して無視
   */
  menuUseMessageOff?: true
  /**
   * フィールドメニューのステータス画面の配置 (#1191)。`menuStatusLayout: "ff"` のとき `'ff'`（FF5・FF6 風に領域へ分ける）。未指定・`"line"` は undefined＝従来の 1 列。
   * 他のキーとは独立（メニューの他の画面・戦闘の見た目は変えない）。不正な値は警告して無視
   */
  menuStatusLayout?: 'ff'
  /**
   * フィールドメニューの経験値の表示 (#1186)。`menuExp: "on"` のとき true（左のパーティ枠に「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」）。
   * 未指定・`"off"` は undefined＝従来どおり何も足さない。経験値表を持たないキャラには出さない。他のキーとは独立。不正な値は警告して無視
   */
  menuExp?: true
  /**
   * 内部トレースログ (#1197)。`trace: "on"` のとき true。未指定・`"off"` は undefined＝何も記録しない（従来どおり）。不正な値は警告して無視。他のキーとは独立
   */
  traceOn?: true
  /**
   * 会話窓の文字サイズ (#1184)。`dialogFontSize`: `battle` = 戦闘のメッセージ窓と同じ大きさ。未指定・`normal` は undefined＝従来（キーが出ない）。不正な値は警告して無視。
   * `battle.windowStyle` を書いた作品の窓だけに効く。窓の高さ・話者名の見せ方とは独立
   */
  dialogFontSize?: DialogFontSize
  /** 会話窓の高さ (#1184)。`dialogWindowHeight`: 画面高さに対する比（上限 0.6・下限は文字サイズで決まる）。未指定は undefined＝従来の 0.28。不正な値は警告して無視。`battle.windowStyle` を書いた作品の窓だけに効く */
  dialogWindowHeight?: number
  /** 会話窓の話者名の見せ方 (#1184)。`dialogNameStyle`: `large` / `plate`。未指定・`inline` は undefined＝従来。不正な値は警告して無視。`battle.windowStyle` を書いた作品の窓だけに効く */
  dialogNameStyle?: DialogNameStyle
  /**
   * 主人公・同行者・NPC の歩行スプライトの見せ方 (sit-by-me#58 / #861)。`spriteStyle: "acrylic"` = 足元に透明アクリルの板・台座・影を付ける（戦闘の `battle.spriteStyle` と同じ見た目。戦闘側の設定とは独立）。
   * 未指定・`"none"` は undefined＝従来の歩行絵そのまま（キーが出ない）。不正な値は警告して無視。NPC にも効く（#861）
   */
  spriteStyle?: 'acrylic'
  /**
   * アクスタの台座の丸の奥側の縁 (#1187)。`spriteBaseBackEdge: "thin"` = 奥側の弧を手前より薄い線にして、透明な台座の向こう側が透けて見える表現にする。
   * 未指定・`"same"` は undefined＝手前と同じ濃さ（従来）。`spriteStyle` とは直交（台座の縁にだけ効く）。不正な値は警告して無視。歩行・NPC・フィールドメニューに効く（戦闘は `battle.spriteBaseBackEdge`）
   */
  spriteBaseBackEdge?: 'thin'
  /**
   * 最終合成（背景・キャラ・前景・感情吹き出しを描いた world）への上下チルトシフト (#885)。`tiltShift: "on"` = 画面中央は鮮明のまま、上端・下端ほど強くぼかす。
   * 未指定・`"off"` は undefined＝従来の描画（キーが出ない）。不正な値は警告して無視。会話窓・フェード・戦闘画面はぼかさない
   */
  tiltShift?: 'on'
  /**
   * 全画面メニュー (#880)。`menu`: `true` / `{}` = 既定の9項目、`{ items: [{ id, label, enabled?, disabledReason?, blockedWhileTimed?, timedReason? }] }` で項目を増減できる。
   * 未指定・`false` は undefined＝メニュー無し（従来どおり。≡ ボタンも出ない）
   */
  menu?: FieldMenuConfig
  /**
   * 刀・防具の売り物と値段 (#881)。`gearShop: { multiplier?, entries: [{ id, kind: "blade"|"armor", owner?, basePrice?, price?, unlockFlag? }] }`。
   * 未指定・不正は undefined＝キーなし（従来どおり）。UI（アプリストア）は #881 段階2
   */
  gearShop?: GearShopConfig
  /** 魔石 (#1235)。`magicites`（`[魔石]` と同じキーの配列）と `party[].magicites` / `magiciteSlots`。宣言しないゲームは無し */
  magicite?: FieldMagicite
  /**
   * UI 部品の画像 (#1067・#1087)。`ui: { handImage?, selectMarkImage?, markScale? }`（URL は他の画像と同じく assetBaseUrl 基準）。
   * `handImage` = 手のカーソル（右向きの絵。フィールドメニューと戦闘メニュー共通）、`selectMarkImage` = 「選択中」の円錐（頂点が下）、
   * `markScale` = 円錐の拡大率（既定 2。従来の三角の枠に収めた大きさへの倍率）。画像を 1 つも指定しないときはキーが出ない＝従来のドット手・白い三角。
   * 不正な値は警告して無視（その画像は従来の描画）。読み込み失敗は実行時に警告して従来の描画へ
   */
  ui?: UiImagesConfig
  /** 開始時の主人公の向き（`startFacing`。4 方向）。セーブ復帰が優先。不正な値は警告して無視。未指定は undefined＝下向き */
  startFacing?: Facing
  /** 会話窓の 1 文字あたり ms (#840)。`dialogMsPerChar`（0 = 即時表示）。未指定は undefined＝窓の既定（ff は戦闘ログと同じ 30）。不正な値は警告して無視 */
  dialogMsPerChar?: number
  /** 歩数の刻みと連続エンカウント抑制 (#809) */
  encounter: EncounterStepConfig
  /** エンカウントで使うモンスターのマスター (#809) */
  monsters: Record<string, MonsterDef>
  /** 戦闘に出す味方 (#809)。主人公のポーズ画像を sprite に指す */
  party: BattleEntity[]
  /** 味方ごとのレベルアップの定義 (#206。`party[].levelUp`)。味方 id → 経験値表・成長・初期 Lv・習得。経験値表を持つ味方だけが入る。無ければ空＝経験値は何も起きない */
  levelUp: Record<string, LevelUpDef>
  battle: FieldBattleConfig
  /**
   * 戦闘の候補窓 (#890)。`spells`: 味方全員が使える呪文（戦闘と同じ書式）。`items`: 試作用の所持品（`count` が所持数。
   * 本編の inventory とは無関係。初期値は設定の値で、戦闘が終わると残数を持ち越す（#1021）。`?resume=` で再開したときはセーブの値から始まる）。どちらも `layout: "side"` の候補窓に出る（`commandLayout` は `grid` でも `cross` でも可）。
   * 未指定は空＝じゅもん・どうぐの窓が開かない（従来どおり）
   */
  spells: BattleSpellEntry[]
  items: BattleItemEntry[]
  /** 「わざ」の候補 (#873)。味方全員共通（`id` / `name` / `target`〔特技の相対表現。既定 `相手単体`〕/ `effect` / `builtin`）。MP なし。`battle.commands` に `skill` があると `layout: "side"` の候補窓に出る（`commandLayout` は `grid` でも `cross` でも可）。未指定は空 */
  skills: BattleSkillEntry[]
  /** 敵の行動だけが使う特技 (#1152)。味方の「わざ」には出ない */
  monsterSkills?: BattleSkillEntry[]
  /** 状態の宣言 (#870)。戦闘と同じ `statuses`（`[{ id, name?, duration?, tickDamage?, action?, reverse?, cure?, expire? }]`）。戦闘の BattleEngine へ渡る。未指定は空＝状態異常の処理は走らない（従来どおり） */
  statuses: Record<string, StatusDef>
  /** 敵グリッドに収まらず無効化した群 (#839 段5)。`battle.enemyGrid` が有効で 1 件以上あるときだけ入る */
  groupErrors?: EncounterGroupError[]
  /** 設定は読めたが効かない組み合わせの警告 (#883)。`layout: "front"` と `presentation: "ff"`／`commandLayout: "cross"` など。無ければ省略 */
  warnings?: string[]
}

/**
 * 歩行周期 `cycle`（0〜2 の整数を 1〜16 個）と停止コマ `idleFrame`（0〜2）の検証 (sit-by-me#59)。
 * 主人公（player）と同行者（companion）で共通。不正な項目は警告して落とす（既定へ戻る）。
 * `cycle` だけ書いて `idleFrame` を省くと停止は 0 のまま（立位は 2 つを組で書く）ので、その旨も警告する
 */
export function parseGait(
  obj: Obj,
  path: string,
  warnings: string[]
): { cycle?: number[]; idleFrame?: number } {
  const out: { cycle?: number[]; idleFrame?: number } = {}
  if (obj.cycle !== undefined) {
    const c = obj.cycle
    if (
      Array.isArray(c) &&
      c.length >= 1 &&
      c.length <= 16 &&
      c.every((n) => Number.isInteger(n) && n >= 0 && n <= 2)
    )
      out.cycle = c as number[]
    else
      warnings.push(
        `${path}.cycle は 0〜2 の整数を 1〜16 個並べた配列が必要です（無視して既定の [0, 1, 2] を使います）`
      )
  }
  if (obj.idleFrame !== undefined) {
    const i = obj.idleFrame
    if (typeof i === 'number' && Number.isInteger(i) && i >= 0 && i <= 2) out.idleFrame = i
    else warnings.push(`${path}.idleFrame は 0〜2 の整数が必要です（無視して既定の 0 を使います）`)
  }
  if (out.cycle && out.idleFrame === undefined && obj.idleFrame === undefined)
    warnings.push(
      `${path}.cycle だけで ${path}.idleFrame がありません（止まっているときは 0 コマ目になります。立位は cycle と idleFrame を組で書いてください）`
    )
  return out
}

export const DEFAULTS = {
  speed: 260,
  edgeThreshold: 6,
  edgeContact: 'body' as 'body' | 'foot',
  height: 96,
  frameMs: 140,
  stepDistance: 80,
  minSteps: 3,
  battleWidth: 800,
  battleHeight: 450,
  shakePeriodMs: 600,
} as const

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export function parseConfigText(text: string, baseUrl: string): ParseResult<FieldConfig> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return fail(`JSON として読めません: ${e instanceof Error ? e.message : String(e)}`)
  }
  return parseConfig(raw, baseUrl)
}

/** `parseConfig` の追加指定 */
export interface ParseConfigOptions {
  /**
   * true = NPC の脚本（`scene` の行き先）を設定の外から渡す（`startFieldGame` の `scriptEvents`）。
   * `scriptUrl` が無くても「scriptUrl がありません」の警告を出さない。既定 false
   */
  scriptProvided?: boolean
}

export function parseConfig(
  raw: unknown,
  baseUrl: string,
  opts?: ParseConfigOptions
): ParseResult<FieldConfig> {
  if (!isObj(raw)) return fail('設定はオブジェクトである必要があります')
  const assetBase =
    typeof raw.assetBaseUrl === 'string' && raw.assetBaseUrl.trim()
      ? raw.assetBaseUrl.trim()
      : undefined
  const url = (v: unknown, path: string): ParseResult<string> => {
    if (typeof v !== 'string' || !v.trim()) return fail(`${path} は URL 文字列である必要があります`)
    const u = resolveUrl(resolveRpgImagePath(assetBase, v.trim()), baseUrl)
    return u ? { ok: true, value: u } : fail(`${path} の URL を解決できません: ${v}`)
  }
  const positive = (v: unknown, def: number, path: string): ParseResult<number> => {
    if (v === undefined) return { ok: true, value: def }
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)
      return fail(`${path} は 0 より大きい数値: ${JSON.stringify(v)}`)
    return { ok: true, value: v }
  }

  if (!isObj(raw.scenes) || Object.keys(raw.scenes).length === 0)
    return fail('scenes は 1 件以上のオブジェクトが必要です')
  if (typeof raw.startScene !== 'string' || !hasOwn(raw.scenes, raw.startScene))
    return fail(`startScene は scenes のキーのどれか: ${JSON.stringify(raw.startScene)}`)
  const s = raw.start
  if (
    !isObj(s) ||
    typeof s.x !== 'number' ||
    typeof s.y !== 'number' ||
    !Number.isFinite(s.x) ||
    !Number.isFinite(s.y)
  )
    return fail('start は { x, y }（数値）が必要です')

  const speed = positive(raw.speed, DEFAULTS.speed, 'speed')
  if (!speed.ok) return speed
  const edgeThreshold = positive(raw.edgeThreshold, DEFAULTS.edgeThreshold, 'edgeThreshold')
  if (!edgeThreshold.ok) return edgeThreshold
  if (raw.edgeContact !== undefined && raw.edgeContact !== 'body' && raw.edgeContact !== 'foot')
    return fail(`edgeContact は "body" か "foot": ${JSON.stringify(raw.edgeContact)}`)
  const edgeContact: 'body' | 'foot' = raw.edgeContact ?? DEFAULTS.edgeContact

  if (!isObj(raw.player) || !isObj(raw.player.sprites)) return fail('player.sprites が必要です')
  const parseFrames = (v: unknown, path: string): ParseResult<[string, string, string]> => {
    if (!Array.isArray(v) || v.length !== 3) return fail(`${path} は 3 コマ分の URL 配列が必要です`)
    const urls: string[] = []
    for (let i = 0; i < 3; i++) {
      const u = url(v[i], `${path}[${i}]`)
      if (!u.ok) return u
      urls.push(u.value)
    }
    return { ok: true, value: urls as [string, string, string] }
  }
  const sprites = {} as FieldConfig['player']['sprites']
  for (const f of FACINGS) {
    const r = parseFrames(raw.player.sprites[f], `player.sprites.${f}`)
    if (!r.ok) return r
    sprites[f] = r.value
  }
  // 斜め 4 方向 (#811)。未指定は 4 方向のまま（後方互換）
  for (const f of DIAGONAL_FACINGS) {
    if (raw.player.sprites[f] === undefined) continue
    const r = parseFrames(raw.player.sprites[f], `player.sprites.${f}`)
    if (!r.ok) return r
    sprites[f] = r.value
  }
  const mirrorOf: FieldConfig['player']['mirrorOf'] = {}
  const mirrorRaw = raw.player.sprites.mirrorOf
  if (mirrorRaw !== undefined) {
    if (!isObj(mirrorRaw)) return fail('player.sprites.mirrorOf はオブジェクトが必要です')
    for (const [k, v] of Object.entries(mirrorRaw)) {
      if (!(DIAGONAL_FACINGS as readonly string[]).includes(k))
        return fail(
          `player.sprites.mirrorOf.${k} は斜めの向き（${DIAGONAL_FACINGS.join(' / ')}）のどれかにしてください`
        )
      // 左右反転は x だけを入れ替えるので、反転元は左右の相方（upLeft↔upRight / downLeft↔downRight）だけ
      const partner = MIRROR_PARTNER[k as DiagonalFacing]
      if (v !== partner)
        return fail(
          `player.sprites.mirrorOf.${k} は左右の相方 ${partner} だけを指せます（左右反転なので上下は変えられません）`
        )
      const to = partner
      if (sprites[k as DiagonalFacing])
        return fail(`player.sprites.${k} と player.sprites.mirrorOf.${k} は同時に指定できません`)
      mirrorOf[k as DiagonalFacing] = to
    }
    for (const [k, to] of Object.entries(mirrorOf)) {
      if (!sprites[to as DiagonalFacing])
        return fail(
          `player.sprites.mirrorOf.${k} の反転元 ${to} には、mirrorOf ではなく自前の画像（player.sprites.${to}）が必要です`
        )
    }
  }
  const diagCount = DIAGONAL_FACINGS.filter((f) => sprites[f] || mirrorOf[f]).length
  if (diagCount !== 0 && diagCount !== DIAGONAL_FACINGS.length)
    return fail(
      `斜めの向きは 4 方向（${DIAGONAL_FACINGS.join(' / ')}）すべてを、画像か mirrorOf で揃えてください（いまは ${diagCount} 方向）`
    )
  const height = positive(raw.player.height, DEFAULTS.height, 'player.height')
  if (!height.ok) return height
  const frameMs = positive(raw.player.frameMs, DEFAULTS.frameMs, 'player.frameMs')
  if (!frameMs.ok) return frameMs
  // 歩行周期（任意）。不正なら設定を落とさず警告して既定へ戻す
  const walkWarnings: string[] = []
  const playerGait = parseGait(raw.player, 'player', walkWarnings)

  const scenes: Record<string, FieldSceneConfig> = {}
  /** NPC の不正（その NPC だけ読み飛ばす）の警告 (#841)。後で warnings へ合流する */
  const npcWarnings: string[] = []
  for (const [id, sc] of Object.entries(raw.scenes)) {
    if (!isObj(sc)) return fail(`scenes.${id} はオブジェクトが必要です`)
    const background = url(sc.background, `scenes.${id}.background`)
    if (!background.ok) return background
    const mask = url(sc.mask, `scenes.${id}.mask`)
    if (!mask.ok) return mask
    let battleBackground: string | undefined
    if (sc.battleBackground !== undefined) {
      const u = url(sc.battleBackground, `scenes.${id}.battleBackground`)
      if (!u.ok) return u
      battleBackground = u.value
    }
    const links: FieldLink[] = []
    if (sc.links !== undefined) {
      if (!Array.isArray(sc.links)) return fail(`scenes.${id}.links は配列が必要です`)
      for (let i = 0; i < sc.links.length; i++) {
        const l: unknown = sc.links[i]
        const p = `scenes.${id}.links[${i}]`
        if (!isObj(l)) return fail(`${p} はオブジェクトが必要です`)
        if (!EDGES.includes(l.edge as Edge)) return fail(`${p}.edge は top/bottom/left/right`)
        const r = l.range
        if (
          !Array.isArray(r) ||
          r.length !== 2 ||
          typeof r[0] !== 'number' ||
          typeof r[1] !== 'number' ||
          !Number.isFinite(r[0]) ||
          !Number.isFinite(r[1]) ||
          r[0] > r[1]
        )
          return fail(`${p}.range は [小, 大] の数値 2 つが必要です`)
        if (typeof l.to !== 'string' || !hasOwn(raw.scenes, l.to))
          return fail(`${p}.to は scenes のキーのどれか: ${JSON.stringify(l.to)}`)
        links.push({ edge: l.edge as Edge, range: [r[0], r[1]], to: l.to })
      }
    }
    let foreground: string | undefined
    if (sc.foreground !== undefined) {
      const fg = url(sc.foreground, `scenes.${id}.foreground`)
      if (!fg.ok) return fg
      foreground = fg.value
    }
    let shake: ShakeConfig | undefined
    if (sc.shake !== undefined) {
      const p = `scenes.${id}.shake`
      if (!isObj(sc.shake)) return fail(`${p} はオブジェクトが必要です`)
      const amplitudeY = positive(sc.shake.amplitudeY, 0, `${p}.amplitudeY`)
      if (!amplitudeY.ok) return amplitudeY
      if (sc.shake.amplitudeY === undefined) return fail(`${p}.amplitudeY が必要です`)
      const periodMs = positive(sc.shake.periodMs, DEFAULTS.shakePeriodMs, `${p}.periodMs`)
      if (!periodMs.ok) return periodMs
      shake = { amplitudeY: amplitudeY.value, periodMs: periodMs.value }
    }
    let scroll: SceneScrollConfig | undefined
    if (sc.scroll !== undefined) {
      const p = `scenes.${id}.scroll`
      if (!isObj(sc.scroll)) return fail(`${p} はオブジェクトが必要です`)
      const image = url(sc.scroll.image, `${p}.image`)
      if (!image.ok) return image
      const speed = sc.scroll.speed
      if (typeof speed !== 'number' || !Number.isFinite(speed))
        return fail(
          `${p}.speed は数値（背景ピクセル/秒。正=右へ・負=左へ）: ${JSON.stringify(speed)}`
        )
      const sy = sc.scroll.y === undefined ? 0 : sc.scroll.y
      if (typeof sy !== 'number' || !Number.isFinite(sy))
        return fail(`${p}.y は数値: ${JSON.stringify(sy)}`)
      scroll = { image: image.value, speed, y: sy }
    }
    let playerHeight: number | undefined
    if (sc.playerHeight !== undefined) {
      const ph = positive(sc.playerHeight, 0, `scenes.${id}.playerHeight`)
      if (!ph.ok) return ph
      playerHeight = ph.value
    }
    let encounter: FieldSceneConfig['encounter'] = null
    if (sc.encounter !== undefined) {
      const e = sc.encounter
      const p = `scenes.${id}.encounter`
      if (!isObj(e)) return fail(`${p} はオブジェクトが必要です`)
      if (typeof e.rate !== 'number' || !Number.isFinite(e.rate) || e.rate < 0)
        return fail(`${p}.rate は 0 以上の数値（0=なし・N=1/N・1=毎回）: ${JSON.stringify(e.rate)}`)
      if (!Array.isArray(e.groups) || !e.groups.every((g) => typeof g === 'string'))
        return fail(`${p}.groups は文字列の配列が必要です`)
      let bg: string | undefined
      if (e.background !== undefined) {
        const u = url(e.background, `${p}.background`)
        if (!u.ok) return u
        bg = u.value
      }
      encounter = { rate: e.rate, groups: e.groups as string[], ...(bg ? { background: bg } : {}) }
    }
    const npcs = parseNpcs(sc.npcs, `scenes.${id}.npcs`, url, parseFrames, npcWarnings)
    const triggers = parseTriggers(sc.triggers, `scenes.${id}.triggers`, npcWarnings)
    scenes[id] = {
      id,
      background: background.value,
      mask: mask.value,
      ...(npcs.length > 0 ? { npcs } : {}),
      ...(triggers.length > 0 ? { triggers } : {}),
      ...(foreground !== undefined ? { foreground } : {}),
      ...(shake ? { shake } : {}),
      ...(scroll ? { scroll } : {}),
      links,
      ...(playerHeight !== undefined ? { playerHeight } : {}),
      encounter,
      ...(battleBackground ? { battleBackground } : {}),
    }
  }

  // ---- フラグと条件付き通行 (#862) ----
  const flags: Record<string, boolean> = {}
  if (raw.flags !== undefined) {
    if (!isObj(raw.flags)) return fail('flags はオブジェクトが必要です')
    for (const [name, v] of Object.entries(raw.flags)) {
      if (typeof v !== 'boolean') return fail(`flags.${name} は true / false: ${JSON.stringify(v)}`)
      flags[name] = v
    }
  }
  const flagName = (v: unknown, path: string): ParseResult<string> => {
    if (typeof v !== 'string' || !hasOwn(flags, v))
      return fail(`${path} は flags に宣言したフラグ名のどれか: ${JSON.stringify(v)}`)
    return { ok: true, value: v }
  }
  let companion: FieldCompanion | null = null
  if (raw.companion !== undefined) {
    const c = raw.companion
    if (!isObj(c) || !isObj(c.sprites)) return fail('companion.sprites が必要です')
    const cs = {} as FieldCompanion['sprites']
    for (const f of FACINGS) {
      const r = parseFrames(c.sprites[f], `companion.sprites.${f}`)
      if (!r.ok) return r
      cs[f] = r.value
    }
    let ch: number | undefined
    if (c.height !== undefined) {
      const h = positive(c.height, 0, 'companion.height')
      if (!h.ok) return h
      ch = h.value
    }
    let cn: string | undefined
    if (c.name !== undefined) {
      if (typeof c.name !== 'string' || !c.name.trim())
        return fail(`companion.name は空でない文字列が必要です: ${JSON.stringify(c.name)}`)
      cn = c.name.trim()
    }
    companion = {
      sprites: cs,
      ...(ch !== undefined ? { height: ch } : {}),
      ...(cn !== undefined ? { name: cn } : {}),
      ...parseGait(c, 'companion', walkWarnings),
    }
  }
  let assist: AssistConfig | null = null
  if (raw.assist !== undefined) {
    const a = raw.assist
    if (!isObj(a)) return fail('assist はオブジェクトが必要です')
    const reqRaw = Array.isArray(a.requires) ? a.requires : [a.requires]
    if (a.requires === undefined || reqRaw.length === 0)
      return fail('assist.requires（フラグ名か、その配列）が必要です')
    const requires: string[] = []
    for (let i = 0; i < reqRaw.length; i++) {
      const r = flagName(
        reqRaw[i],
        Array.isArray(a.requires) ? `assist.requires[${i}]` : 'assist.requires'
      )
      if (!r.ok) return r
      requires.push(r.value)
    }
    let unless: string | undefined
    if (a.unless !== undefined) {
      const r = flagName(a.unless, 'assist.unless')
      if (!r.ok) return r
      unless = r.value
    }
    let ghostWhen: string | undefined
    if (a.ghostWhen !== undefined) {
      const r = flagName(a.ghostWhen, 'assist.ghostWhen')
      if (!r.ok) return r
      ghostWhen = r.value
    }
    const speedFactor = positive(a.speedFactor, ASSIST_DEFAULTS.speedFactor, 'assist.speedFactor')
    if (!speedFactor.ok) return speedFactor
    const offset = positive(a.offset, ASSIST_DEFAULTS.offset, 'assist.offset')
    if (!offset.ok) return offset
    let ghostAlpha: number = ASSIST_DEFAULTS.ghostAlpha
    if (a.ghostAlpha !== undefined) {
      if (typeof a.ghostAlpha !== 'number' || !(a.ghostAlpha >= 0 && a.ghostAlpha <= 1))
        return fail(`assist.ghostAlpha は 0〜1 の数値: ${JSON.stringify(a.ghostAlpha)}`)
      ghostAlpha = a.ghostAlpha
    }
    let fadeMs: number = ASSIST_DEFAULTS.fadeMs
    if (a.fadeMs !== undefined) {
      if (typeof a.fadeMs !== 'number' || !Number.isFinite(a.fadeMs) || a.fadeMs < 0)
        return fail(`assist.fadeMs は 0 以上の数値(ms): ${JSON.stringify(a.fadeMs)}`)
      fadeMs = a.fadeMs
    }
    assist = {
      requires,
      ...(unless !== undefined ? { unless } : {}),
      ...(ghostWhen !== undefined ? { ghostWhen } : {}),
      speedFactor: speedFactor.value,
      ghostAlpha,
      offset: offset.value,
      fadeMs,
    }
  }
  if (companion && !assist)
    return fail('companion は assist（条件付き通行）と一緒に指定してください')

  // ---- ワープ (#864) ----
  const warps: Record<string, FieldWarp> = {}
  if (raw.warps !== undefined) {
    if (!isObj(raw.warps)) return fail('warps はオブジェクトが必要です')
    for (const [wid, w] of Object.entries(raw.warps)) {
      const p = `warps.${wid}`
      if (!isObj(w)) return fail(`${p} はオブジェクトが必要です`)
      if (typeof w.to !== 'string' || !hasOwn(scenes, w.to))
        return fail(`${p}.to は scenes のキーのどれか: ${JSON.stringify(w.to)}`)
      const at = w.at
      if (
        !isObj(at) ||
        typeof at.x !== 'number' ||
        typeof at.y !== 'number' ||
        !Number.isFinite(at.x) ||
        !Number.isFinite(at.y)
      )
        return fail(`${p}.at は { x, y }（数値）が必要です`)
      if (w.facing !== undefined && !FACINGS.includes(w.facing as Facing))
        return fail(`${p}.facing は ${FACINGS.join(' / ')} のどれか: ${JSON.stringify(w.facing)}`)
      const effect = w.effect === undefined ? 'fade' : w.effect
      if (effect !== 'fade' && effect !== 'flash')
        return fail(`${p}.effect は "fade" か "flash": ${JSON.stringify(effect)}`)
      const timing: WarpTiming = { ...WARP_DEFAULTS[effect] }
      for (const k of ['outMs', 'holdMs', 'inMs'] as const) {
        const v = w[k]
        if (v === undefined) continue
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0)
          return fail(`${p}.${k} は 0 以上の数値(ms): ${JSON.stringify(v)}`)
        timing[k] = v
      }
      warps[wid] = {
        id: wid,
        to: w.to,
        at: { x: at.x, y: at.y },
        ...(w.facing !== undefined ? { facing: w.facing as Facing } : {}),
        effect,
        timing,
      }
    }
  }

  // ---- ランダムエンカウント・戦闘 (#809) ----
  const stepRaw = raw.encounter === undefined ? {} : raw.encounter
  if (!isObj(stepRaw)) return fail('encounter はオブジェクトが必要です')
  const stepDistance = positive(
    stepRaw.stepDistance,
    DEFAULTS.stepDistance,
    'encounter.stepDistance'
  )
  if (!stepDistance.ok) return stepDistance
  const minSteps = stepRaw.minSteps === undefined ? DEFAULTS.minSteps : stepRaw.minSteps
  if (typeof minSteps !== 'number' || !Number.isInteger(minSteps) || minSteps < 0)
    return fail(`encounter.minSteps は 0 以上の整数: ${JSON.stringify(minSteps)}`)

  const monsters: Record<string, MonsterDef> = {}
  const monsterWarnings: string[] = []
  if (raw.monsters !== undefined) {
    if (!isObj(raw.monsters)) return fail('monsters はオブジェクトが必要です')
    for (const [mid, m] of Object.entries(raw.monsters)) {
      const e = parseEntity(m, mid, `monsters.${mid}`, url)
      if (!e.ok) return e
      const size = parseMonsterSize((m as Obj).size, `monsters.${mid}.size`)
      if (!size.ok) return size
      const scale = parseMonsterScale((m as Obj).scale, `monsters.${mid}.scale`)
      if (!scale.ok) return scale
      monsters[mid] = {
        id: mid,
        name: e.value.name,
        hp: e.value.hp,
        mp: e.value.mp,
        atk: e.value.atk,
        def: e.value.def,
        agi: e.value.agi,
        exp: e.value.exp ?? 0,
        gold: e.value.gold ?? 0,
        ...(e.value.sprite ? { sprite: e.value.sprite } : {}),
        ...(e.value.poses ? { poses: e.value.poses } : {}),
        ...(size.value ? { size: size.value } : {}),
        ...(scale.value !== undefined ? { scale: scale.value } : {}),
        // 敵のレベル (#898)。parseEntity が 1〜99 にそろえ済み。未指定はキー自体を出さない
        ...(e.value.level !== undefined ? { level: e.value.level } : {}),
        ...monsterPassthrough(m as Obj, `monsters.${mid}`, monsterWarnings),
      }
    }
  }
  for (const sc of Object.values(scenes)) {
    for (const g of sc.encounter?.groups ?? []) {
      const parsed = parseEncounterGroup(g)
      if (parsed.warnings.length > 0)
        return fail(`scenes.${sc.id}.encounter.groups の "${g}": ${parsed.warnings[0]}`)
      for (const { id: mid } of parsed.items) {
        if (!hasOwn(monsters, mid))
          return fail(`scenes.${sc.id}.encounter.groups の "${mid}" が monsters にありません`)
      }
    }
  }

  const party: BattleEntity[] = []
  if (raw.party !== undefined) {
    if (!Array.isArray(raw.party)) return fail('party は配列が必要です')
    for (let i = 0; i < raw.party.length; i++) {
      const pid = partyIdAt(raw.party[i], i)
      // id はセーブ・人物の形態・刀の owner のキーなので、重複（明示 id 同士、または既定の party{N} との衝突）は読み込みエラー
      const dup = party.findIndex((m) => m.id === pid)
      if (dup >= 0) return fail(`party[${i}].id "${pid}" が party[${dup}] と重複しています`)
      const e = parseEntity(raw.party[i], pid, `party[${i}]`, url)
      if (!e.ok) return e
      // 味方は BattleEntity そのもの: poses に同居する刀の予約キー (#1027) をここで刀の指定（weapon）へ分ける（残すと絵として読みに行く #1035）
      // 型の注意: parseEntity は poses を BattlePoseSprites 型で返すが、実体は絵のキー + 刀の予約キー（pickWeaponKeys で同居させた生の record）。
      // 型を分けると parseEntity（モンスターのマスターと共用）と戦闘への組み立て全体に波及するため、ここだけ Record<string, string> として読む
      const { poses, ...rest } = e.value
      party.push(
        poses ? { ...rest, ...posesField(poses as unknown as Record<string, string>) } : e.value
      )
    }
  }
  const levelUp: Record<string, LevelUpDef> = {}
  if (Array.isArray(raw.party)) {
    for (let i = 0; i < raw.party.length; i++) {
      const m = raw.party[i]
      if (!isObj(m) || m.levelUp === undefined) continue
      const lu = parseLevelUp(m.levelUp, `party[${i}].levelUp`)
      if (!lu.ok) return lu
      if (lu.value) levelUp[partyIdAt(m, i)] = lu.value
    }
  }
  const partyWalk: Record<string, FieldPartyWalk> = {}
  const rawParty = Array.isArray(raw.party) ? raw.party : []
  for (let i = 0; i < rawParty.length; i++) {
    const m = rawParty[i]
    if (!isObj(m) || m.walk === undefined) continue
    const w = m.walk
    if (!isObj(w) || !isObj(w.sprites)) return fail(`party[${i}].walk.sprites が必要です`)
    const sprites = {} as FieldPartyWalk['sprites']
    for (const f of FACINGS) {
      const r = parseFrames(w.sprites[f], `party[${i}].walk.sprites.${f}`)
      if (!r.ok) return r
      sprites[f] = r.value
    }
    safeAssign(partyWalk, partyIdAt(m, i), {
      sprites,
      ...parseGait(w, `party[${i}].walk`, walkWarnings),
    })
  }
  const playerCharacter = isObj(raw.player) ? raw.player.character : undefined
  const leaderAt = rawParty.findIndex(
    (m) => isObj(m) && typeof playerCharacter === 'string' && m.character === playerCharacter
  )
  const leaderId = leaderAt >= 0 ? partyIdAt(rawParty[leaderAt], leaderAt) : party[0]?.id

  const stonesParsed = parseMagicites(raw.magicites)
  if (!stonesParsed.ok) return fail(stonesParsed.error)
  const magiciteWarnings: string[] = []
  // 召喚獣 (#1239)。魔石の `summonId` を戦闘設定 JSON と同じ `resolveSummonRefs` で引き当てる（画像は images/、効果音は sounds/ 配下）
  const beastsParsed = parseBeasts(
    raw.beasts,
    (u) => resolveUrl(resolveRpgImagePath(assetBase, u), baseUrl),
    (u) =>
      resolveUrl(
        assetBase && !/^(?:\/|[a-z][a-z0-9+.-]*:)/i.test(u)
          ? resolveAssetUrl(assetBase.replace(/\/+$/, ''), 'sounds', u)
          : u,
        baseUrl
      )
  )
  if (!beastsParsed.ok) return fail(beastsParsed.error)
  const refs = resolveSummonRefs({ magicites: stonesParsed.value, summons: beastsParsed.value })
  magiciteWarnings.push(...refs.warnings.map((w) => `召喚獣: ${w}`))
  const stones = refs.magicites ?? {}
  let magicite: FieldMagicite | undefined
  if (Object.keys(stones).length > 0) {
    magicite = { stones, slots: {}, initial: {} }
    const members = Array.isArray(raw.party) ? raw.party : []
    for (let i = 0; i < members.length; i++) {
      const m = members[i]
      if (!isObj(m)) continue
      const pid = partyIdAt(m, i)
      const slots = m.magiciteSlots
      if (slots !== undefined) {
        if (slots !== 0 && slots !== 1)
          return fail(`party[${i}].magiciteSlots は 0 か 1 が必要です（魔石は 1 人 1 つ）`)
        safeAssign(magicite.slots, pid, slots)
      }
      const ids = m.magicites
      if (ids === undefined) continue
      if (!Array.isArray(ids) || !ids.every((x): x is string => typeof x === 'string'))
        return fail(`party[${i}].magicites は文字列の配列が必要です`)
      safeAssign(magicite.initial, pid, [...ids])
    }
    // 1 人 1 つ・同じ石は 1 人だけ。先の人物を優先する
    const order = members.map((m, i) => partyIdAt(m, i))
    magiciteWarnings.push(...enforceMagiciteRule(magicite.initial, magicite, order, true))
    for (const [pid, ids] of Object.entries(magicite.initial))
      if (ids.length === 0) delete magicite.initial[pid]
  }
  if (party.length === 0) {
    party.push({
      id: 'hero',
      name: '主人公',
      hp: 30,
      maxHp: 30,
      mp: 8,
      maxMp: 8,
      atk: 8,
      def: 4,
      agi: 5,
    })
  }

  // 戦闘の候補窓 (#890)。戦闘と同じ parser（spells は味方全員共通）
  const spells = parseMenuList<BattleSpellEntry>(raw.spells, [], 'spells')
  if (!spells.ok) return spells
  const items = parseMenuList<BattleItemEntry>(raw.items, [], 'items')
  if (!items.ok) return items
  const skills = parseMenuList<BattleSkillEntry>(raw.skills, [], 'skills')
  if (!skills.ok) return skills
  // 敵の行動が使う特技 (#1152)。`skills` と同じ検査に、敵の演出文・予兆の文言を足す
  const monsterSkills = parseMenuList<BattleSkillEntry>(raw.monsterSkills, [], 'skills')
  if (!monsterSkills.ok) return fail(`monsterSkills: ${monsterSkills.error}`)
  monsterSkills.value.forEach((s, i) => {
    const src = (raw.monsterSkills as Record<string, unknown>[])[i]
    if (typeof src.message === 'string') s.message = src.message
    if (typeof src.telegraph === 'string') s.telegraph = src.telegraph
  })
  const statuses = parseStatuses(raw.statuses)
  if (!statuses.ok) return statuses

  const b = raw.battle === undefined ? {} : raw.battle
  if (!isObj(b)) return fail('battle はオブジェクトが必要です')
  if (b.layout !== undefined && b.layout !== 'front' && b.layout !== 'side')
    return fail(`battle.layout は "front" か "side": ${JSON.stringify(b.layout)}`)
  if (b.spriteStyle !== undefined && b.spriteStyle !== 'none' && b.spriteStyle !== 'acrylic')
    return fail(`battle.spriteStyle は "none" か "acrylic": ${JSON.stringify(b.spriteStyle)}`)
  if (
    b.spriteBaseBackEdge !== undefined &&
    b.spriteBaseBackEdge !== 'same' &&
    b.spriteBaseBackEdge !== 'thin'
  )
    return fail(
      `battle.spriteBaseBackEdge は "same" か "thin": ${JSON.stringify(b.spriteBaseBackEdge)}`
    )
  if (b.presentation !== undefined && b.presentation !== 'dq' && b.presentation !== 'ff')
    return fail(`battle.presentation は "dq" か "ff": ${JSON.stringify(b.presentation)}`)
  if (b.windowStyle !== undefined && b.windowStyle !== 'dark' && b.windowStyle !== 'ff-blue')
    return fail(`battle.windowStyle は "dark" か "ff-blue": ${JSON.stringify(b.windowStyle)}`)
  if (b.commandLayout !== undefined && b.commandLayout !== 'grid' && b.commandLayout !== 'cross')
    return fail(`battle.commandLayout は "grid" か "cross": ${JSON.stringify(b.commandLayout)}`)
  let commands: CommandId[] | undefined
  if (b.commands !== undefined) {
    if (!Array.isArray(b.commands) || b.commands.some((c) => typeof c !== 'string'))
      return fail(`battle.commands は文字列の配列が必要です: ${JSON.stringify(b.commands)}`)
    commands = parseCommandIds((b.commands as string[]).join(','))
    if (!commands || commands.length !== (b.commands as string[]).length)
      return fail(
        `battle.commands は attack / skill / summon / spell / item / escape を重複なく並べてください: ${JSON.stringify(b.commands)}`
      )
  }
  let commandLabels: CommandLabels | undefined
  if (b.commandLabels !== undefined) {
    const r = parseCommandLabelsConfig(b.commandLabels)
    if (!r.ok) return fail(`battle.${r.error}`)
    if (Object.keys(r.value).length > 0) commandLabels = r.value
  }
  if (b.motion !== undefined && b.motion !== 'default' && b.motion !== 'snappy')
    return fail(`battle.motion は "default" か "snappy": ${JSON.stringify(b.motion)}`)
  if (
    b.enemyGridAlign !== undefined &&
    b.enemyGridAlign !== 'center' &&
    b.enemyGridAlign !== 'bottom'
  )
    return fail(
      `battle.enemyGridAlign は "center" か "bottom": ${JSON.stringify(b.enemyGridAlign)}`
    )
  if (
    b.enemyGridExtent !== undefined &&
    b.enemyGridExtent !== 'normal' &&
    b.enemyGridExtent !== 'wide'
  )
    return fail(
      `battle.enemyGridExtent は "normal" か "wide": ${JSON.stringify(b.enemyGridExtent)}`
    )
  if (b.partyLayout !== undefined && b.partyLayout !== 'default' && b.partyLayout !== 'tall')
    return fail(`battle.partyLayout は "default" か "tall": ${JSON.stringify(b.partyLayout)}`)
  if (b.textOverflow !== undefined && b.textOverflow !== 'ellipsis' && b.textOverflow !== 'scroll')
    return fail(`battle.textOverflow は "ellipsis" か "scroll": ${JSON.stringify(b.textOverflow)}`)
  if (b.atbSwitch !== undefined && b.atbSwitch !== 'on' && b.atbSwitch !== 'off')
    return fail(`battle.atbSwitch は "on" か "off": ${JSON.stringify(b.atbSwitch)}`)
  if (b.targetCursor !== undefined && b.targetCursor !== 'off' && b.targetCursor !== 'ff')
    return fail(`battle.targetCursor は "off" か "ff": ${JSON.stringify(b.targetCursor)}`)
  if (b.enemyList !== undefined && b.enemyList !== 'off' && b.enemyList !== 'window')
    return fail(`battle.enemyList は "off" か "window": ${JSON.stringify(b.enemyList)}`)
  if (
    b.transition !== undefined &&
    b.transition !== 'none' &&
    b.transition !== 'ff' &&
    b.transition !== 'ff-mosaic'
  )
    return fail(
      `battle.transition は "none" か "ff" か "ff-mosaic": ${JSON.stringify(b.transition)}`
    )
  if (b.atb !== undefined && b.atb !== 'on' && b.atb !== 'off')
    return fail(`battle.atb は "on" か "off": ${JSON.stringify(b.atb)}`)
  if (b.atbMode !== undefined && b.atbMode !== 'wait' && b.atbMode !== 'active')
    return fail(`battle.atbMode は "wait" か "active": ${JSON.stringify(b.atbMode)}`)
  // front では効かない設定の組（静かに無視されるので警告する。読み込みは成功のまま）
  const warnings: string[] = [...monsterWarnings, ...magiciteWarnings]
  // 召喚は `summon` の窓か、`spell`（まほう）の一覧から呼ぶ (#1239)。どちらも無いと呼ぶ手段が無い
  if (
    commands &&
    !commands.includes('spell') &&
    !commands.includes('summon') &&
    Object.values(stones).some((s) => s.effect || s.builtin)
  ) {
    warnings.push('battle.commands に spell も summon も無いため、魔石の召喚獣は召喚できません')
  }
  let currencyName: string | undefined
  if (b.currencyName !== undefined) {
    if (typeof b.currencyName === 'string' && b.currencyName.trim() !== '')
      currencyName = b.currencyName.trim()
    else
      warnings.push(
        `battle.currencyName は空でない文字列が必要です（無視して既定の「ゴールド」を使います）: ${JSON.stringify(b.currencyName)}`
      )
  }
  if (b.layout === 'front') {
    if (b.presentation === 'ff')
      warnings.push(
        'battle.presentation "ff" は layout "side" のときだけ効きます（"front" では無視されます）'
      )
    if (b.commandLayout === 'cross')
      warnings.push(
        'battle.commandLayout "cross" は layout "side" のときだけ効きます（"front" では無視されます）'
      )
  }
  // motion は ff かつ side のときだけ効く。layout 未指定は side 扱い
  if (b.motion !== undefined && (b.presentation !== 'ff' || b.layout === 'front'))
    warnings.push(
      'battle.motion は presentation "ff" かつ layout "side" のときだけ効きます（それ以外では無視されます）'
    )
  // enemyList も ff かつ side のときだけ効く（"off" は何もしないので警告しない）
  if (b.enemyList === 'window' && (b.presentation !== 'ff' || b.layout === 'front'))
    warnings.push(
      'battle.enemyList は presentation "ff" かつ layout "side" のときだけ効きます（それ以外では無視されます）'
    )
  warnings.push(...walkWarnings)
  warnings.push(...npcWarnings)
  // エフェクト重ね (#936)。不正な種類は読み込みを止めず警告にする（画像 URL は他の画像と同じく assetBaseUrl 基準）
  const fx = parseBattleEffects(b.effects, (u) =>
    resolveUrl(resolveRpgImagePath(assetBase, u), baseUrl)
  )
  warnings.push(...fx.warnings.map((w) => `battle.${w}`))
  if (hasBattleEffects(fx.effects) && b.presentation !== 'ff')
    warnings.push('battle.effects は presentation "ff" のときだけ効きます（"dq" では無視されます）')
  // 感情吹き出し (#937)。不正な種類は読み込みを止めず警告にする（画像 URL は他の画像と同じく assetBaseUrl 基準）
  const em = parseEmotions(raw.emotions, (u) =>
    resolveUrl(resolveRpgImagePath(assetBase, u), baseUrl)
  )
  warnings.push(...em.warnings)
  // 外部 JSON (#946)。URL は他のアセットと同じ規則で解決する。不正な値・解決できない URL は警告して無視（読み込みは成功のまま）
  let emotionsSource: FieldConfig['emotionsSource']
  if (raw.emotionsUrl !== undefined) {
    const eu =
      typeof raw.emotionsUrl === 'string' && raw.emotionsUrl.trim()
        ? resolveUrl(resolveRpgImagePath(assetBase, raw.emotionsUrl.trim()), baseUrl)
        : null
    if (eu)
      emotionsSource = {
        url: eu,
        resolveImage: (u) => resolveUrl(resolveRpgImagePath(assetBase, u), baseUrl),
      }
    else
      warnings.push(
        `emotionsUrl は URL 文字列である必要があります: ${JSON.stringify(raw.emotionsUrl)}（無視します）`
      )
  }
  // NPC の脚本 (#841 段階2)。emotionsUrl と同じ規則。不正は警告して無視（固定の line で動く）
  let scriptUrl: string | undefined
  if (raw.scriptUrl !== undefined) {
    const su =
      typeof raw.scriptUrl === 'string' && raw.scriptUrl.trim()
        ? resolveUrl(resolveRpgImagePath(assetBase, raw.scriptUrl.trim()), baseUrl)
        : null
    if (su) scriptUrl = su
    else
      warnings.push(
        `scriptUrl は URL 文字列である必要があります: ${JSON.stringify(raw.scriptUrl)}（無視します）`
      )
  }
  // 会話窓のスタイル・速度 (#840)。不正は警告して無視（従来の窓・既定の速度で動く）
  let dialogStyle: DialogStyle | undefined
  if (raw.dialogStyle !== undefined) {
    dialogStyle = normalizeDialogStyle(raw.dialogStyle)
    if (!dialogStyle)
      warnings.push(
        `dialogStyle は "ff" か "dq" のみ指定できます: ${JSON.stringify(raw.dialogStyle)}（無視します）`
      )
  }
  let menuUseMessageOff: true | undefined
  if (raw.menuUseMessage !== undefined) {
    if (raw.menuUseMessage === 'off') menuUseMessageOff = true
    else if (raw.menuUseMessage !== 'on')
      warnings.push(
        `menuUseMessage は "on" か "off": ${JSON.stringify(raw.menuUseMessage)}（無視します）`
      )
  }
  let menuStatusLayout: 'ff' | undefined
  if (raw.menuStatusLayout !== undefined) {
    if (raw.menuStatusLayout === 'ff') menuStatusLayout = 'ff'
    else if (raw.menuStatusLayout !== 'line')
      warnings.push(
        `menuStatusLayout は "line" か "ff": ${JSON.stringify(raw.menuStatusLayout)}（無視します）`
      )
  }
  let menuExp: true | undefined
  if (raw.menuExp !== undefined) {
    if (raw.menuExp === 'on') menuExp = true
    else if (raw.menuExp !== 'off')
      warnings.push(`menuExp は "on" か "off": ${JSON.stringify(raw.menuExp)}（無視します）`)
  }
  let traceOn: true | undefined
  if (raw.trace !== undefined) {
    if (raw.trace === 'on') traceOn = true
    else if (raw.trace !== 'off')
      warnings.push(`trace は "on" か "off": ${JSON.stringify(raw.trace)}（無視します）`)
  }
  // 会話窓の文字サイズ・高さ・話者名の見せ方 (#1184)。互いに独立。不正は警告して無視（従来の見た目）
  let dialogFontSize: DialogFontSize | undefined
  if (raw.dialogFontSize !== undefined) {
    const v = normalizeDialogFontSize(raw.dialogFontSize)
    if (v === undefined)
      warnings.push(
        `dialogFontSize は "normal" か "battle": ${JSON.stringify(raw.dialogFontSize)}（無視します）`
      )
    else if (v === 'battle') dialogFontSize = v
  }
  let dialogWindowHeight: number | undefined
  if (raw.dialogWindowHeight !== undefined) {
    dialogWindowHeight = normalizeDialogWindowHeight(raw.dialogWindowHeight, dialogFontSize)
    if (dialogWindowHeight === undefined)
      warnings.push(
        `dialogWindowHeight は ${fieldDialogMinHeightRatio(dialogFontSize)} 以上 0.6 以下の数値（画面高さ比。文字サイズで下限が変わります）である必要があります: ${JSON.stringify(raw.dialogWindowHeight)}（無視します）`
      )
  }
  let dialogNameStyle: DialogNameStyle | undefined
  if (raw.dialogNameStyle !== undefined) {
    const v = normalizeDialogNameStyle(raw.dialogNameStyle)
    if (v === undefined)
      warnings.push(
        `dialogNameStyle は "inline" / "large" / "plate" のどれか: ${JSON.stringify(raw.dialogNameStyle)}（無視します）`
      )
    else if (v !== 'inline') dialogNameStyle = v
  }
  let fieldSpriteStyle: 'acrylic' | undefined
  if (raw.spriteStyle !== undefined) {
    if (raw.spriteStyle === 'acrylic') fieldSpriteStyle = 'acrylic'
    else if (raw.spriteStyle !== 'none')
      warnings.push(
        `spriteStyle は "none" か "acrylic" のみ指定できます: ${JSON.stringify(raw.spriteStyle)}（無視します）`
      )
  }
  let fieldSpriteBaseBackEdge: 'thin' | undefined
  if (raw.spriteBaseBackEdge !== undefined) {
    if (raw.spriteBaseBackEdge === 'thin') fieldSpriteBaseBackEdge = 'thin'
    else if (raw.spriteBaseBackEdge !== 'same')
      warnings.push(
        `spriteBaseBackEdge は "same" か "thin" のみ指定できます: ${JSON.stringify(raw.spriteBaseBackEdge)}（無視します）`
      )
  }
  let ui: UiImagesConfig | undefined
  if (raw.ui !== undefined) {
    if (!isObj(raw.ui)) warnings.push(`ui はオブジェクトである必要があります（無視します）`)
    else {
      const img = (key: 'handImage' | 'selectMarkImage'): string | undefined => {
        if (raw.ui === undefined || !isObj(raw.ui) || raw.ui[key] === undefined) return undefined
        const r = url(raw.ui[key], `ui.${key}`)
        if (r.ok) return r.value
        warnings.push(`${r.error}（無視します）`)
        return undefined
      }
      const handImage = img('handImage')
      const selectMarkImage = img('selectMarkImage')
      const markScale = parseMarkScale(raw.ui.markScale, warnings)
      if (handImage || selectMarkImage)
        ui = {
          ...(handImage ? { handImage } : {}),
          ...(selectMarkImage ? { selectMarkImage } : {}),
          markScale,
        }
    }
  }
  const menuParsed = parseFieldMenuConfig(raw.menu)
  warnings.push(...menuParsed.warnings)
  const gearShopParsed = parseGearShopConfig(raw.gearShop)
  warnings.push(...gearShopParsed.warnings)
  // 装備列は魔石と店の品で共通なので、同じ id は魔石として扱われて店の品が装備できない
  for (const e of gearShopParsed.value?.entries ?? [])
    if (magicite && hasOwn(magicite.stones, e.id))
      warnings.push(
        `id "${e.id}" は魔石と gearShop の品の両方にあります（装備列では魔石として扱います。どちらかの id を変えてください）`
      )
  // 刀のアビリティの突き合わせ: `skills` に無い特技を指していたら、また刀のアビリティがあるのにどの刀にも挙がっていない `skills` があれば知らせる（書き漏れ）
  const bladeEntries = (gearShopParsed.value?.entries ?? []).filter((e) => e.kind === 'blade')
  const gated = new Set<string>()
  for (const e of bladeEntries)
    for (const a of e.abilities ?? []) {
      gated.add(a)
      if (!skills.value.some((s) => s.id === a))
        warnings.push(
          `gearShop の刀 "${e.id}" の abilities "${a}" は skills に無い特技です（戦闘のわざには出ません）`
        )
    }
  if (gated.size > 0)
    for (const s of skills.value)
      if (!gated.has(s.id))
        warnings.push(
          `skills の "${s.id}" は gearShop のどの刀の abilities にも挙がっていません（刀のアビリティを使うゲームでは、全員に常に出る固定のわざになります。意図でなければ刀に割り当ててください）`
        )
  let tiltShift: 'on' | undefined
  if (raw.tiltShift !== undefined) {
    if (raw.tiltShift === 'on') tiltShift = 'on'
    else if (raw.tiltShift !== 'off')
      warnings.push(
        `tiltShift は "on" か "off" のみ指定できます: ${JSON.stringify(raw.tiltShift)}（無視します）`
      )
  }
  let dialogMsPerChar: number | undefined
  if (raw.dialogMsPerChar !== undefined) {
    dialogMsPerChar = normalizeMsPerChar(raw.dialogMsPerChar)
    if (dialogMsPerChar === undefined)
      warnings.push(
        `dialogMsPerChar は 0 以上 1000 以下の数値（ミリ秒/文字）である必要があります: ${JSON.stringify(raw.dialogMsPerChar)}（無視します）`
      )
  }
  // scriptUrl が無いのに scene を書いた NPC は、固定の line で話す（読み込み時に気づけるよう警告）
  if (!scriptUrl && !opts?.scriptProvided)
    for (const [sid, sc] of Object.entries(scenes))
      for (const n of sc.npcs ?? [])
        if (n.scene !== undefined)
          warnings.push(
            `scenes.${sid}.npcs の ${n.id} は scene "${n.scene}" を指していますが scriptUrl がありません（固定の line で話します）`
          )
  let startFacing: Facing | undefined
  if (raw.startFacing !== undefined) {
    if (typeof raw.startFacing === 'string' && FACINGS.includes(raw.startFacing as Facing))
      startFacing = raw.startFacing as Facing
    else
      warnings.push(
        `startFacing は ${FACINGS.join(' / ')} のどれか: ${JSON.stringify(raw.startFacing)}（無視します）`
      )
  }
  let bw = positive(b.width, DEFAULTS.battleWidth, 'battle.width')
  if (!bw.ok) return bw
  let bh = positive(b.height, DEFAULTS.battleHeight, 'battle.height')
  if (!bh.ok) return bh
  const logicalSize = parseBattleLogicalSize(b.logicalSize)
  if (b.logicalSize !== undefined && logicalSize === undefined)
    return fail(`battle.logicalSize は "1920x1080": ${JSON.stringify(b.logicalSize)}`)
  const frame = resolveBattleFrame(logicalSize)
  if (frame) {
    if (
      (b.width !== undefined && b.width !== frame.width) ||
      (b.height !== undefined && b.height !== frame.height)
    )
      warnings.push(
        `battle.logicalSize "1920x1080" のため battle.width / battle.height は無視して ${frame.width}x${frame.height} にします`
      )
    bw = { ok: true, value: frame.width }
    bh = { ok: true, value: frame.height }
  }
  let battleBg: string | undefined
  if (b.background !== undefined) {
    const u = url(b.background, 'battle.background')
    if (!u.ok) return u
    battleBg = u.value
  }

  // 敵グリッド (#839)。不正値はエラーにせず無効（従来の配置）
  const enemyGrid = normalizeEnemyGrid(typeof b.enemyGrid === 'string' ? b.enemyGrid : undefined)
  const enemyWindowOverlap =
    typeof b.enemyWindowOverlap === 'number' && Number.isFinite(b.enemyWindowOverlap)
      ? normalizeEnemyWindowOverlapSetting(String(b.enemyWindowOverlap))
      : undefined
  const weakThreshold =
    typeof b.weakThreshold === 'number' ? normalizeWeakThreshold(b.weakThreshold, false) : undefined
  // 指定があるのに使えない値（数値でない・0 以下・非有限）は警告して無視＝出さない (#1194)
  if (b.weakThreshold !== undefined && weakThreshold === undefined)
    warnings.push(
      `battle.weakThreshold は 0 より大きい数値にしてください: ${JSON.stringify(b.weakThreshold)}（無視します）`
    )
  const enemyWindowOverlapBottom =
    typeof b.enemyWindowOverlapBottom === 'number' && Number.isFinite(b.enemyWindowOverlapBottom)
      ? normalizeEnemyWindowOverlapBottomSetting(String(b.enemyWindowOverlapBottom))
      : undefined

  // 収まらない群の検証 (#839 段5)。グリッドが有効なときだけ全シーンの群を検証し、収まらない群を除外する
  let groupErrors: EncounterGroupError[] | undefined
  if (enemyGrid) {
    const inputs = Object.values(scenes).flatMap((sc) =>
      (sc.encounter?.groups ?? []).map((spec) => ({ mapId: sc.id, spec }))
    )
    const result = validateEncounterGroups({ grid: enemyGrid, masters: monsters, groups: inputs })
    if (result.errors.length > 0) {
      groupErrors = result.errors
      console.error(`[name-name] ${formatEncounterGroupErrors(result.errors)}`)
      const bad = new Set(
        inputs.filter((_, i) => !result.valid[i]).map((g) => `${g.mapId}\u0000${g.spec}`)
      )
      for (const sc of Object.values(scenes)) {
        const enc = sc.encounter
        if (!enc) continue
        sc.encounter = {
          ...enc,
          groups: enc.groups.filter((spec) => !bad.has(`${sc.id}\u0000${spec}`)),
        }
      }
    }
  }

  return {
    ok: true,
    value: {
      startScene: raw.startScene,
      start: { x: s.x, y: s.y },
      speed: speed.value,
      edgeThreshold: edgeThreshold.value,
      edgeContact,
      player: {
        sprites,
        mirrorOf,
        height: height.value,
        frameMs: frameMs.value,
        ...playerGait,
      },
      scenes,
      warps,
      flags,
      assist,
      companion,
      partyWalk,
      leaderId,
      ...(hasEmotions(em.emotions) ? { emotions: em.emotions } : {}),
      ...(emotionsSource ? { emotionsSource } : {}),
      ...(scriptUrl ? { scriptUrl } : {}),
      ...(dialogStyle ? { dialogStyle } : {}),
      ...(typeof raw.choiceStyle === 'string' ? { choiceStyle: raw.choiceStyle } : {}),
      ...(assetBase ? { assetBaseUrl: resolveUrl(assetBase, baseUrl) ?? assetBase } : {}),
      ...(menuUseMessageOff ? { menuUseMessageOff } : {}),
      ...(menuStatusLayout ? { menuStatusLayout } : {}),
      ...(menuExp ? { menuExp } : {}),
      ...(traceOn ? { traceOn } : {}),
      ...(dialogFontSize ? { dialogFontSize } : {}),
      ...(dialogWindowHeight !== undefined ? { dialogWindowHeight } : {}),
      ...(dialogNameStyle ? { dialogNameStyle } : {}),
      ...(fieldSpriteStyle ? { spriteStyle: fieldSpriteStyle } : {}),
      ...(fieldSpriteBaseBackEdge ? { spriteBaseBackEdge: fieldSpriteBaseBackEdge } : {}),
      ...(tiltShift ? { tiltShift } : {}),
      ...(ui ? { ui } : {}),
      ...(menuParsed.value ? { menu: menuParsed.value } : {}),
      ...(magicite ? { magicite } : {}),
      ...(gearShopParsed.value
        ? {
            // 一覧の画像のパスは他の画像と同じ規則で URL にする（アプリストアの品。派生画像は未作成で、無ければ文字だけ）
            gearShop: {
              ...gearShopParsed.value,
              entries: gearShopParsed.value.entries.map((e) => {
                if (e.image === undefined) return e
                const url = resolveUrl(resolveRpgImagePath(assetBase, e.image), baseUrl)
                if (url !== null) return { ...e, image: url }
                warnings.push(
                  `gearShop の品 '${e.id}' の image '${e.image}' を URL にできません（画像なしにします）`
                )
                const { image: _drop, ...rest } = e
                void _drop
                return rest
              }),
            },
          }
        : {}),
      ...(dialogMsPerChar !== undefined ? { dialogMsPerChar } : {}),
      ...(startFacing ? { startFacing } : {}),
      encounter: { stepDistance: stepDistance.value, minSteps },
      monsters,
      party,
      levelUp,
      spells: spells.value,
      items: items.value,
      skills: skills.value,
      ...(monsterSkills.value.length > 0 ? { monsterSkills: monsterSkills.value } : {}),
      statuses: statuses.value,
      battle: {
        layout: b.layout ?? 'side',
        spriteStyle: b.spriteStyle ?? 'none',
        ...(b.spriteBaseBackEdge === 'thin' ? { spriteBaseBackEdge: 'thin' as const } : {}),
        ...(battleBg ? { background: battleBg } : {}),
        width: bw.value,
        height: bh.value,
        ...(logicalSize ? { logicalSize } : {}),
        ...(enemyGrid ? { enemyGrid } : {}),
        ...(enemyWindowOverlap !== undefined ? { enemyWindowOverlap } : {}),
        ...(b.enemyGridAlign ? { enemyGridAlign: b.enemyGridAlign } : {}),
        ...(b.enemyGridExtent ? { enemyGridExtent: b.enemyGridExtent } : {}),
        ...(enemyWindowOverlapBottom !== undefined ? { enemyWindowOverlapBottom } : {}),
        ...(b.partyLayout ? { partyLayout: b.partyLayout } : {}),
        ...(b.textOverflow ? { textOverflow: b.textOverflow } : {}),
        ...(b.atbSwitch ? { atbSwitch: b.atbSwitch } : {}),
        ...(b.targetCursor ? { targetCursor: b.targetCursor } : {}),
        ...(weakThreshold !== undefined ? { weakThreshold } : {}),
        ...(b.presentation ? { presentation: b.presentation } : {}),
        ...(b.windowStyle ? { windowStyle: b.windowStyle } : {}),
        ...(b.motion ? { motion: b.motion } : {}),
        ...(b.enemyList ? { enemyList: b.enemyList } : {}),
        ...(b.transition ? { transition: b.transition } : {}),
        ...(currencyName ? { currencyName } : {}),
        ...(b.commandLayout ? { commandLayout: b.commandLayout } : {}),
        ...(commands ? { commands } : {}),
        ...(commandLabels ? { commandLabels } : {}),
        ...(b.atb === 'on' ? { atb: { mode: b.atbMode ?? 'wait' } } : {}),
        ...(hasBattleEffects(fx.effects) ? { effects: fx.effects } : {}),
      },
      ...(groupErrors ? { groupErrors } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    },
  }
}

/** NPC 1 件で解釈するキー（これ以外は未知として警告） */
const NPC_KEYS: readonly string[] = [
  'id',
  'name',
  'x',
  'y',
  'sprite',
  'sprites',
  'height',
  'facing',
  'line',
  'scene',
]

/**
 * `scenes.<id>.triggers` を解釈する (#1072)。配列でなければ警告して無視、1 件ずつ不正なら警告してそのトリガーだけ読み飛ばす
 * （フィールドは止めない）。`{ auto: true, event }` か `{ x, y, radius?, event }`。`once` 省略 = false
 */
function parseTriggers(raw: unknown, path: string, warnings: string[]): FieldTrigger[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    warnings.push(`${path} は配列が必要です（無視します）: ${JSON.stringify(raw)}`)
    return []
  }
  const out: FieldTrigger[] = []
  for (let i = 0; i < raw.length; i++) {
    const p = `${path}[${i}]`
    const skip = (why: string): void => {
      warnings.push(`${p} ${why}（このトリガーは無視します）`)
    }
    const t: unknown = raw[i]
    if (!isObj(t)) {
      skip('はオブジェクトが必要です')
      continue
    }
    if (typeof t.event !== 'string' || !t.event.trim()) {
      skip('.event（脚本の [イベント] の名前）は空でない文字列が必要です')
      continue
    }
    if (t.once !== undefined && typeof t.once !== 'boolean') {
      skip(`.once は true / false: ${JSON.stringify(t.once)}`)
      continue
    }
    const event = t.event.trim()
    const once = t.once === true
    if (t.auto === true) {
      out.push({ auto: true, event, once })
      continue
    }
    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    if (!num(t.x) || !num(t.y)) {
      skip('.x / .y は数値が必要です（場面に入ったときに起こすなら .auto: true）')
      continue
    }
    let radius = DEFAULT_TRIGGER_RADIUS
    if (t.radius !== undefined) {
      if (!num(t.radius) || !Number.isInteger(t.radius) || t.radius < 1) {
        skip(`.radius は 1 以上の整数: ${JSON.stringify(t.radius)}`)
        continue
      }
      radius = t.radius
    }
    out.push({ auto: false, x: t.x, y: t.y, radius, event, once })
  }
  return out
}

/**
 * `scenes.<id>.npcs` を解釈する (#841)。配列でなければ警告して無視、1 件ずつ不正なら警告してその NPC だけ読み飛ばす
 * （フィールドは止めない）。未指定は空配列。id 重複は後のほうを警告して捨てる
 */
function parseNpcs(
  raw: unknown,
  path: string,
  url: (v: unknown, path: string) => ParseResult<string>,
  parseFrames: (v: unknown, path: string) => ParseResult<[string, string, string]>,
  warnings: string[]
): FieldNpc[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    warnings.push(`${path} は配列が必要です（無視します）: ${JSON.stringify(raw)}`)
    return []
  }
  const out: FieldNpc[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.length; i++) {
    const p = `${path}[${i}]`
    const skip = (why: string): void => {
      warnings.push(`${p} ${why}（この NPC は無視します）`)
    }
    const n: unknown = raw[i]
    if (!isObj(n)) {
      skip('はオブジェクトが必要です')
      continue
    }
    // スペルミス（例: `heigth`）が黙って無視されないよう、未知のキーは警告する（NPC は残す）
    for (const k of Object.keys(n))
      if (!NPC_KEYS.includes(k))
        warnings.push(`${p}.${k} は未知のキーです（無視します。スペルを確認してください）`)
    if (typeof n.id !== 'string' || !n.id.trim()) {
      skip('.id は空でない文字列が必要です')
      continue
    }
    if (seen.has(n.id)) {
      skip(`.id "${n.id}" が重複しています`)
      continue
    }
    if (typeof n.name !== 'string' || !n.name.trim()) {
      skip('.name は空でない文字列が必要です')
      continue
    }
    if (
      typeof n.x !== 'number' ||
      typeof n.y !== 'number' ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y)
    ) {
      skip('.x / .y は数値が必要です')
      continue
    }
    if (typeof n.line !== 'string' || !n.line.trim()) {
      skip('.line（台詞 1 行）は空でない文字列が必要です')
      continue
    }
    // scene は任意。不正（空・文字列でない）は警告してその項目だけ無視する（NPC は固定の line で残す）
    let scene: string | undefined
    if (n.scene !== undefined) {
      if (typeof n.scene === 'string' && n.scene.trim()) scene = n.scene.trim()
      else
        warnings.push(
          `${p}.scene は空でない文字列が必要です（無視します。固定の line で話します）: ${JSON.stringify(n.scene)}`
        )
    }
    let facing: Facing = 'down'
    if (n.facing !== undefined) {
      if (!FACINGS.includes(n.facing as Facing)) {
        skip(`.facing は up/down/left/right: ${JSON.stringify(n.facing)}`)
        continue
      }
      facing = n.facing as Facing
    }
    let height: number | undefined
    if (n.height !== undefined) {
      if (typeof n.height !== 'number' || !Number.isFinite(n.height) || n.height <= 0) {
        skip(`.height は 0 より大きい数値: ${JSON.stringify(n.height)}`)
        continue
      }
      height = n.height
    }
    if ((n.sprite === undefined) === (n.sprites === undefined)) {
      skip('は .sprite（単一画像）か .sprites（4 方向 × 3 コマ）のどちらか 1 つが必要です')
      continue
    }
    let sprite: string | undefined
    let sprites: FieldNpc['sprites']
    if (n.sprite !== undefined) {
      const u = url(n.sprite, `${p}.sprite`)
      if (!u.ok) {
        skip(`: ${u.error}`)
        continue
      }
      sprite = u.value
    } else {
      if (!isObj(n.sprites)) {
        skip('.sprites はオブジェクトが必要です')
        continue
      }
      const ss = {} as NonNullable<FieldNpc['sprites']>
      let bad: string | null = null
      for (const f of FACINGS) {
        const r = parseFrames(n.sprites[f], `${p}.sprites.${f}`)
        if (!r.ok) {
          bad = r.error
          break
        }
        ss[f] = r.value
      }
      if (bad) {
        skip(`: ${bad}`)
        continue
      }
      sprites = ss
    }
    seen.add(n.id)
    out.push({
      id: n.id,
      name: n.name,
      x: n.x,
      y: n.y,
      ...(sprites ? { sprites } : {}),
      ...(sprite ? { sprite } : {}),
      ...(height !== undefined ? { height } : {}),
      facing,
      line: n.line,
      ...(scene !== undefined ? { scene } : {}),
    })
  }
  return out
}

/** 全角の数字・x を半角へ（parser/src/master.rs の `to_halfwidth` と同じ範囲。`×` はそのまま） */
function toHalfwidth(raw: string): string {
  return raw
    .trim()
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xff10 + 0x30))
    .replace(/[ｘＸ]/g, 'x')
}

/**
 * `monsters.<id>.size`（"2x1" など。幅x高さ、整数 1 以上）を解釈する。Rust parser の `サイズ:`（master.rs `parse_size_pair`）と同じ書式:
 * x / X / × 区切り・全角数字可・符号や小数は不可・u32 の範囲。未指定は undefined。不正はエラー
 */
export function parseMonsterSize(
  raw: unknown,
  path: string
): ParseResult<{ w: number; h: number } | undefined> {
  if (raw === undefined) return { ok: true, value: undefined }
  const bad = fail(`${path} は "2x1" のような 幅x高さ（整数 1 以上）: ${JSON.stringify(raw)}`)
  if (typeof raw !== 'string') return bad
  const parts = toHalfwidth(raw).split(/[xX×]/)
  if (parts.length < 2) return bad
  // Rust の split_once は最初の区切りで 2 つに割る。残りに区切りが含まれると数字だけの検査で落ちる
  if (parts.length > 2) return bad
  const [a, b] = parts.map((t) => t.trim())
  if (!/^[0-9]+$/.test(a) || !/^[0-9]+$/.test(b)) return bad
  const w = Number(a)
  const h = Number(b)
  const U32_MAX = 4294967295
  if (w < 1 || h < 1 || w > U32_MAX || h > U32_MAX) return bad
  return { ok: true, value: { w, h } }
}

/** `monsters.<id>.scale`（数値。0.25〜1 に丸める。`倍率:` と同じ範囲）。未指定は undefined。数値でなければエラー */
export function parseMonsterScale(raw: unknown, path: string): ParseResult<number | undefined> {
  if (raw === undefined) return { ok: true, value: undefined }
  if (typeof raw !== 'number' || !Number.isFinite(raw))
    return fail(`${path} は数値（0.25〜1 に丸めます）: ${JSON.stringify(raw)}`)
  return { ok: true, value: Math.min(1, Math.max(0.25, raw)) }
}

/**
 * 味方のレベルアップの定義 (#206)。`{ level?, expTable, growth?, learns? }`。経験値表が空・無いときは undefined（その味方は経験値で何も起きない）。
 * 経験値表は 0 以上の整数の配列。成長は魔石の `成長` と同じ書式の文字列（読めない項目は戦闘時に無視される）
 */
function parseLevelUp(raw: unknown, path: string): ParseResult<LevelUpDef | undefined> {
  if (!isObj(raw)) return fail(`${path} はオブジェクトが必要です`)
  const table = raw.expTable
  if (
    !Array.isArray(table) ||
    table.some((n) => typeof n !== 'number' || !Number.isInteger(n) || n < 0)
  )
    return fail(`${path}.expTable は 0 以上の整数の配列が必要です`)
  if (raw.growth !== undefined && typeof raw.growth !== 'string')
    return fail(`${path}.growth は文字列が必要です`)
  if (raw.level !== undefined && (typeof raw.level !== 'number' || !Number.isInteger(raw.level)))
    return fail(`${path}.level は整数が必要です`)
  const learns: NonNullable<LevelUpDef['learns']>[number][] = []
  if (raw.learns !== undefined) {
    if (!Array.isArray(raw.learns)) return fail(`${path}.learns は配列が必要です`)
    for (const l of raw.learns) {
      if (
        !isObj(l) ||
        typeof l.level !== 'number' ||
        !Number.isInteger(l.level) ||
        typeof l.spell !== 'string' ||
        l.spell === ''
      )
        return fail(`${path}.learns は { level, spell } の配列が必要です`)
      learns.push({
        level: l.level,
        spell: l.spell,
        ...(typeof l.name === 'string' ? { name: l.name } : {}),
      })
    }
  }
  if (table.length === 0) return { ok: true, value: undefined }
  return {
    ok: true,
    value: {
      ...(raw.level !== undefined ? { level: Math.min(MAX_LEVEL, Math.max(1, raw.level)) } : {}),
      expTable: [...table],
      ...(raw.growth !== undefined ? { growth: raw.growth } : {}),
      ...(learns.length > 0 ? { learns } : {}),
    },
  }
}

/** 味方 `party[i]` の id。`id`（非空文字列）があればそれ、無ければ `party{i+1}`（`expandCharacterForms` と同じ規則） */
function partyIdAt(m: unknown, i: number): string {
  return isObj(m) && typeof m.id === 'string' && m.id ? m.id : `party${i + 1}`
}

/**
 * `monsters.<id>` の `actions` / `counters` / `onDeath` / `affinity` / `loot` を、形を検査してそのまま通す。
 * 文面の解釈は runtime 側（enemyAi.ts / affinity.ts / loot.ts）。型が合わないキーは警告して落とす（無いキーは出さない）
 */
function monsterPassthrough(m: Obj, path: string, warnings: string[]): Partial<MonsterDef> {
  const out: Partial<MonsterDef> = {}
  const strs = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((x) => typeof x === 'string')
  const bad = (key: string, need: string): void => {
    warnings.push(`${path}.${key} は${need}である必要があります（無視します）`)
  }
  if (m.actions !== undefined) {
    if (strs(m.actions)) out.actions = m.actions
    else bad('actions', '文字列の配列')
  }
  if (m.counters !== undefined) {
    if (strs(m.counters)) out.counters = m.counters
    else bad('counters', '文字列の配列')
  }
  if (m.onDeath !== undefined) {
    if (typeof m.onDeath === 'string') out.onDeath = m.onDeath
    else bad('onDeath', '文字列')
  }
  if (m.affinity !== undefined) {
    const a = m.affinity
    if (
      isObj(a) &&
      ['weak', 'halve', 'nullify', 'absorb'].every((k) => a[k] === undefined || strs(a[k]))
    )
      out.affinity = a as NonNullable<MonsterDef['affinity']>
    else bad('affinity', 'weak / halve / nullify / absorb が文字列の配列のオブジェクト')
  }
  if (m.loot !== undefined) {
    const l = m.loot
    if (
      isObj(l) &&
      ['drops', 'steal', 'stealRare'].every((k) => l[k] === undefined || strs(l[k])) &&
      (l.stealLimit === undefined || typeof l.stealLimit === 'string')
    )
      out.loot = l as NonNullable<MonsterDef['loot']>
    else bad('loot', 'drops / steal / stealRare が文字列の配列・stealLimit が文字列のオブジェクト')
  }
  return out
}

/** 味方・モンスターの 1 件分の検証（ステータスは数値、sprite は URL に解決） */
function parseEntity(
  raw: unknown,
  id: string,
  path: string,
  url: (v: unknown, path: string) => ParseResult<string>
): ParseResult<BattleEntity> {
  if (!isObj(raw)) return fail(`${path} はオブジェクトが必要です`)
  if (typeof raw.name !== 'string' || !raw.name.trim()) return fail(`${path}.name が必要です`)
  const num = (k: string, def?: number, min = 0): ParseResult<number> => {
    const v = raw[k] === undefined ? def : raw[k]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min)
      return fail(`${path}.${k} は ${min} 以上の数値が必要です`)
    return { ok: true, value: v }
  }
  // hp 0 だと戦闘が即時終了して進行不能になるので 1 以上
  const hp = num('hp', undefined, 1)
  if (!hp.ok) return hp
  const mp = num('mp', 0)
  if (!mp.ok) return mp
  const atk = num('atk', 5)
  if (!atk.ok) return atk
  const def = num('def', 3)
  if (!def.ok) return def
  const agi = num('agi', 5)
  if (!agi.ok) return agi
  const exp = num('exp', 0)
  if (!exp.ok) return exp
  const gold = num('gold', 0)
  if (!gold.ok) return gold
  const e: BattleEntity = {
    id,
    name: raw.name,
    hp: hp.value,
    maxHp: hp.value,
    mp: mp.value,
    maxMp: mp.value,
    atk: atk.value,
    def: def.value,
    agi: agi.value,
    exp: exp.value,
    gold: gold.value,
  }
  if (raw.sprite !== undefined) {
    const u = url(raw.sprite, `${path}.sprite`)
    if (!u.ok) return u
    e.sprite = u.value
  }
  if (raw.poses !== undefined) {
    const rec = parsePosesRecord(raw.poses, `${path}.poses`, (v) => {
      const r = url(v, `${path}.poses`)
      return r.ok ? r.value : null
    })
    if (!rec.ok) return rec
    // ポーズ（正規化済み）と、武器レイヤー (#1027) の予約キー（生）を同じ poses に持ち回る。解釈は戦闘への組み立て時（posesField）
    const merged = { ...(normalizePoses(rec.value) ?? {}), ...pickWeaponKeys(rec.value) }
    if (Object.keys(merged).length > 0) e.poses = merged
  }
  if (raw.level !== undefined) {
    // 敵のレベル (#898)。整数。1〜99 に丸める
    if (path.startsWith('party[')) return fail(`${path}.level: レベルは敵だけに書けます`)
    if (typeof raw.level !== 'number' || !Number.isInteger(raw.level)) {
      return fail(`${path}.level は整数: ${JSON.stringify(raw.level)}`)
    }
    e.level = Math.min(MAX_LEVEL, Math.max(1, raw.level))
  }
  return { ok: true, value: e }
}

/**
 * 「今すぐエンカウント（確認用）」の抽選候補（群の文字列の配列）。
 * シーンに群があればそれ。群が空（最初から無い・全群が敵グリッドに収まらず無効化された）なら全モンスターを 1 体ずつの群として使うが、
 * 敵グリッドが有効なときは、1 体でも収まらない（サイズ超過など）モンスターは候補から外す (#839 段5)。
 */
export function forceBattleCandidates(config: FieldConfig, sceneId: string): string[] {
  const groups = hasOwn(config.scenes, sceneId)
    ? (config.scenes[sceneId].encounter?.groups ?? [])
    : []
  if (groups.length > 0) return groups
  const ids = Object.keys(config.monsters)
  const grid = config.battle.enemyGrid
  if (!grid) return ids
  return ids.filter(
    (id) =>
      validateEncounterGroups({
        grid,
        masters: config.monsters,
        groups: [{ mapId: sceneId, spec: id }],
      }).errors.length === 0
  )
}

/**
 * srcId のシーンから link で出たとき、遷移先シーンで対応する（srcId へ戻る）リンクを返す。
 * 遷移先に複数あれば、辺が反対側のものを優先し、なければ最初のもの。無ければ null。
 */
export function findReturnLink(
  config: FieldConfig,
  srcId: string,
  link: FieldLink
): FieldLink | null {
  const back =
    (hasOwn(config.scenes, link.to) ? config.scenes[link.to] : undefined)?.links.filter(
      (l) => l.to === srcId
    ) ?? []
  if (back.length === 0) return null
  return back.find((l) => l.edge === OPPOSITE[link.edge]) ?? back[0]
}

const OPPOSITE: Record<Edge, Edge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** 読み込み成功時に画面へ出す通知（群エラーの一覧＋警告）。無ければ null。showError は置換なので 1 つにまとめる */
export function configNotice(config: FieldConfig): string | null {
  const parts: string[] = []
  if (config.groupErrors && config.groupErrors.length > 0)
    parts.push(formatEncounterGroupErrors(config.groupErrors))
  if (config.warnings) parts.push(...config.warnings)
  return parts.length > 0 ? parts.join('\n') : null
}

/** URL の検索文字列から `?config=` の値を取る（空白だけは無指定扱い）。`?fixture=dummy` の入口は #1051 で廃止 */
export function pickConfigSource(search: string): string | undefined {
  return new URLSearchParams(search).get('config')?.trim() || undefined
}
