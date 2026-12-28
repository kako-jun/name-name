import type { FieldSound } from '../field/fieldSounds'
/**
 * RPG 戦闘画面 (#173)。
 *
 * Undertale 風レイアウト + DQ1/DQ5 風の「フィールド背景を残す」方針:
 *
 *   +-----------------------+
 *   |                       |  ← フィールドのフレーム（暗くする）
 *   |    [敵スプライト]       |
 *   |                       |
 *   +---+-------+-----------+
 *   |HP/MP|たたかう|じゅもん|どうぐ|にげる|
 *   +-----+-------+----------------------+
 *   |  > スライムがあらわれた！          |  ← 戦闘ログ（最新数行）
 *   |  > ゆうしゃのこうげき！...          |
 *   +-----+-------+----------------------+
 *
 * `layout: 'side'`（#736・FF 系サイドビュー）では配置が変わる。座標は battleLayout.ts が正本:
 *
 *   +-----------------------------------+
 *   | ログ帯（敵の数で 2〜4 行）          |
 *   |  [敵群 + 名前/HP ラベル]  [味方全員] |  ← 敵が左・味方が右。背景画像があれば cover で敷く
 *   +----------+------------------------+
 *   |たたかう … | ゆうしゃ HP 20/20 MP …  |  ← コマンド 2x2 / 味方全員分の HP パネル
 *   +----------+------------------------+
 *
 * BattleEngine（状態機械）を観測して描画する責務だけ持つ。コマンド入力は
 * 4 つのボタン (たたかう/じゅもん/どうぐ/にげる) を直接タップで決定。
 * `side` で commandLayout が `cross` のときは十字配置（上・左・右・下）にし、矢印キー 1 押しでも決定できる (#204)。
 *
 * 呪文 / アイテムは、`side` + `cross` で `menu`（候補）が渡されたときだけ、一覧の窓が重なって開く（窓のスタック・MP・
 * 手のカーソルによる対象選択 #204。状態は battleMenu.ts、座標は battleMenuLayout.ts、描画は BattleMenuLayer.ts）。
 * それ以外では何も起きない（従来どおり）。
 */

import {
  Assets,
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Graphics,
  Mesh,
  MeshGeometry,
  Rectangle,
  Sprite,
  Text as PixiText,
  CanvasTextMetrics,
  TextStyle,
  Texture,
  Ticker,
} from 'pixi.js'
import { ATB_GAUGE_MAX, BattleEngine } from './battleEngine'
import type { SummonCue } from '../types'
import {
  effectAnchorPoint,
  effectDrawSize,
  effectFrameAt,
  effectFrameRect,
  hasBattleEffects,
  planEventEffects,
  planHitEffects,
  summonAttackTargets,
  type BattleEffectKind,
  type BattleEffectSheet,
  type BattleEffects,
  type EffectPlan,
} from './battleEffects'
import {
  advanceResultElapsed,
  canSkipResultHold,
  isResultHoldDone,
  resultHoldMs,
  buildResultMessages,
  resultMessageIndex,
  isVictoryFlipOn,
  resultMessageText,
  resultOutcomeOf,
  windowWord,
} from './battleResult'
import {
  crossKeyToCommandId,
  resolveCommandSpecs,
  type CommandId,
  type CommandLabels,
  type CommandLayout,
} from './battleCommands'
import type { BattleEntity } from './spellDsl'
import {
  alphaBoundsFraction,
  buildWeaponRig,
  computeWeaponPlacement,
  firstCatalogImage,
  resolveWeaponForPose,
  type BattleWeaponSpec,
  type WeaponRig,
} from './battleWeapon'
import { resolveRpgDataPath } from './battleEffectsLoader'
import {
  EMPTY_STACK,
  buildMenuRows,
  cancel as cancelMenuWindow,
  confirm as confirmMenuWindow,
  menuHint,
  menuKeyAction,
  moveCursor as moveMenuCursor,
  cursorMemoryKey,
  cursorMemoryValue,
  openList,
  refitList,
  scrollList,
  setListCursor,
  setTargetAll,
  setTargetCursor,
  selectMarkTargets,
  type BattleItemEntry,
  type BattleMenuData,
  type BattleMenuEntry,
  type BattleSkillEntry,
  type BattleSpellEntry,
  type BattleSummonEntry,
  entryKind,
  type SummonRowEntry,
  type MenuAction,
  type MenuContext,
  type MenuKind,
  type MenuStack,
  type TargetSide,
} from './battleMenu'
import {
  aggregateEnemyList,
  ENEMY_LIST_MAX_FONT,
  ENEMY_LIST_PADDING,
  fitEnemyListFont,
  enemyListLines,
  enemyListTextTop,
  type BattleEnemyListMode,
} from './battleEnemyList'
import { buildMenuView, listMaxRows, type MenuGeometry } from './battleMenuLayout'
import { computeSelectMarkImageRect, loadUiTexture, type UiImagesConfig } from './uiImages'
import {
  showsStatusTurnMarker,
  showsTargetSelectMark,
  type BattleTargetCursorMode,
} from './battleTargetCursor'
import { MESSAGE_WINDOW_FONT_SIZE, normalizeUiScale } from './battleLogicalSize'
import { syncTextResolution } from './textResolution'
import { BattleMenuLayer, HINT_FONT_SIZE, HINT_LINE_HEIGHT, placeHint } from './BattleMenuLayer'
import {
  sampleSummonCue,
  summonAppearAtMs,
  summonTotalMs,
  type SummonCueSample,
  motionTimingFor,
  entranceTotalMs,
  sampleEntrance,
  normalizeBattleMotion,
  type BattleMotionPreset,
  type MotionTiming,
  MOTION_EXTENT_PAD,
  MOTION_SCREEN_MARGIN,
  clampMotionDx,
  POPUP_COLORS,
  POPUP_STACK_STEP,
  hitRound,
  hitTimeOf,
  popupStackIndex,
  eventTimeline,
  SINK_DISTANCE,
  advancePlayback,
  emptyPlayback,
  enqueueEvents,
  fitPopupFontSize,
  groupHitsByRound,
  isPlaybackBackedUp,
  isPlaybackBusy,
  isWeakHp,
  messageWindowText,
  normalizeWeakThreshold,
  popupCenterOffset,
  popupFontSize,
  popupText,
  resolvePose,
  restingSample,
  sampleActor,
  sampleDamagePopup,
  sampleDigitPopup,
  popupDigitPitch,
  sampleTarget,
  type HitFire,
  type BattlePose,
  type BattlePresentation,
  type PlaybackState,
  type TargetSample,
} from './battleMotion'
import {
  MarqueeClock,
  effectiveTextOverflow,
  marqueeOverflowPx,
  marqueeAppliesTo,
  marqueeTimingOf,
  normalizeBattleTextOverflow,
  sampleMarquee,
  type BattleTextOverflow,
} from './battleMarquee'
import { attachBattleTrace, type BattleTracer } from './battleTrace'
import { traceOn } from '../trace/trace'
import { prefersReducedMotion } from './boardFaceFlip'
import { samplePixelatePulse } from './pixelateTransition'
import { PixelateFilter } from 'pixi-filters'
import type { BattleActionEvent, BattleHit } from './battleEngine'
import type { BattleOutcome, BattleResult } from './loot'
import {
  SIDE_GAP,
  SIDE_LABEL_LINE_HEIGHT,
  SIDE_LOG_LINE_HEIGHT,
  computeContainFitRect,
  estimateTextWidth,
  computeFallbackRect,
  computeSideBattleLayout,
  computeAcrylicBoxSize,
  SIDE_COMMAND_TEXT_PADDING,
  fitCommandFontSize,
  SIDE_LABEL_FONT_SIZE,
  SIDE_LABEL_STROKE_WIDTH,
  fitHpLabel,
  fitLabel,
  fitEnemyLabelWithStatus,
  computeStatusColumns,
  SIDE_STATUS_FONT_SIZE,
  SIDE_STATUS_GAUGE_HEIGHT,
  SIDE_STATUS_MARKER_FONT_SIZE,
  statusTagRoomWidth,
  frontStatsLeftPadding,
  effectiveCommandLayout,
  SELECT_MARK_LOG_GAP,
  sideStatusMarkerX,
  computeSelectMarkTriangle,
  type StatusColumns,
  type BattleDepth,
  type BattleLayoutMode,
  type SpriteSlot,
} from './battleLayout'
import {
  enemyDrawOrder,
  isEnemyGridSlot,
  placeEnemies,
  type EnemyFootprint,
  type GridCell,
} from './enemyGrid'
import { getSharedDofMask, quantizeDofRamp } from './dofMaskCache'
import type { AcrylicPlate } from './acrylicPlateTexture'
import type { AcrylicBaseTexture } from './acrylicBaseTexture'
import {
  AcrylicPlateCache,
  attachAcrylicLayers,
  emptyAcrylicParts,
  layoutAcrylicParts,
  makeAcrylicBase,
  makeAcrylicPlate,
  type AcrylicParts,
} from './acrylicParts'
import {
  computeAcrylicGeometry,
  resolveAcrylicParams,
  type AcrylicParams,
  type SpriteStyle,
} from './spriteStyle'
import { computeCoverFit, resolveRpgImagePath } from './novelLayout'
import { isEditableTarget, isHeldKeyBlocked } from './inputGuards'
import {
  computeBands,
  FF_BLUE_PANEL_ALPHA,
  FF_BLUE_TEXT_SHADOW,
  PANEL_BG,
  PANEL_BG_ALPHA,
  PANEL_STROKE,
  type WindowStyle,
} from './windowStyle'
import { applyVictoryExp, type LevelUpDef } from './levelUp'
import {
  PANEL_CORNER_RADIUS,
  placeWindowTitle,
  titleTextWidth,
  WINDOW_TITLE_FONT_SIZE,
  type PanelGap,
  type WindowTitlePlacement,
} from './windowTitle'
import {
  BACKGROUND_TONE_BRIGHTNESS,
  BACKGROUND_TONE_SATURATION,
  saturationToPixiAmount,
  type BackgroundTone,
} from './backgroundTone'
import {
  DOF_MASK_TEXTURE_HEIGHT,
  DOF_DEFAULT_PARAMS,
  DOF_LEVEL_COUNT,
  computeDofFilterArea,
  computeDofLevels,
  computeDofQuad,
  dofMaskStops,
  type BackgroundDof,
} from './depthOfField'
import {
  BATTLE_LOG_MS_PER_CHAR,
  isBattleLogTyping,
  makeBattleLogTracker,
  skipBattleLog,
  syncBattleLog,
  tickBattleLog,
  visibleBattleLogTail,
  type BattleLogTracker,
  type BattleLogTypewriterMode,
} from './battleLogTypewriter'

/**
 * 登場スライド (#1037): 絵の読み込みが終わらなくても、tick の積算がこの ms に達したら見切って開始する。
 * 読み込み中の敵・味方は色の四角（fallback）で描かれるので、見切りが短いと低速回線で「赤い矩形のまま登場して戦闘が進む」(#1241)。
 * 絵がそろうまで画面外で待たせる（背景・窓は先に出る。待つ間は入力・ATB も止まる）ほうを取り、見切りは止まった通信から抜けるための上限にする。
 * 読み込みの失敗は即 settled になるので、この長さを待つのは通信が終わらないときだけ
 */
export const ENTRANCE_LOAD_TIMEOUT_MS = 10000
const BG_DIM_ALPHA = 0.55
/** パネルの角丸半径（dark / ff-blue 共通） */
const PANEL_RADIUS = PANEL_CORNER_RADIUS
const TEXT_COLOR = 0xffffff
const HP_COLOR = 0x88ee88
/** ATB (#205): 行動する番の味方の名前色 / ゲージの色（溜まり中・満タン）/ ゲージの下地 */
const ACTOR_COLOR = 0xffee66
/** タップで番を移せる味方の ▷ の色 (#1195)。番の ▶（黄）と区別でき、暗い窓の上で読める明るい水色 */
const SWITCHABLE_MARK_COLOR = 0x8ee8ff
const ATB_BAR_FILLING_COLOR = 0x66aaff
const ATB_BAR_READY_COLOR = 0xffdd55
const ATB_BAR_BG_COLOR = 0x000000
/** front の ATB ゲージ（パネル下端に引く細い横棒）の高さ (#205)。side は名前・HP/MP の列を除いた行の残り幅いっぱいに置く (#1173, SIDE_STATUS_GAUGE_HEIGHT) */
const ATB_BAR_HEIGHT = 3
/** 想像の層 (#750) のかぶせの色（暗い寒色）と、最も濃いときの不透明度 */
const SUMMON_VEIL_COLOR = 0x0a1230
const SUMMON_VEIL_ALPHA = 0.62
/** 召喚の攻撃の段のうち、代替の閃光を出す割合 (#1268) */
const SUMMON_FLASH_PORTION = 0.5
/** 召喚獣の絵・札を画面の端から離す幅 (#1268) */
const SUMMON_MARGIN = 8
/** 「選択中」の印 ▼（アクスタ頭上の白い下向き三角）の塗りと縁。形・大きさは computeSelectMarkTriangle (#805) */
const SELECT_MARK_FILL = 0xffffff
const SELECT_MARK_OUTLINE = 0x000000
// MP_COLOR は HP/MP バー UI 実装時（戦闘 Phase 2、#175 と同時想定）に追加する

export const STAGE_PADDING = 16
const STATS_HEIGHT = 32
const COMMAND_HEIGHT = 56
const LOG_HEIGHT = 96
const LOG_VISIBLE_LINES = 4
const PANEL_GAP = 6

/** 画像が無い（未指定・読み込み失敗）ときの色四角 (#736)。敵=赤系 / 味方=青系 */
const FALLBACK_ENEMY_COLOR = 0xcc5555
const FALLBACK_PARTY_COLOR = 0x5588cc
const DEAD_ALPHA = 0.3
/** 敵ラベルの縁取り。写真背景（dim なし）でも読めるよう、背景指定の有無にかかわらず付ける (#736) */
export const SIDE_LABEL_STROKE_COLOR = 0x000000

const NAME_FONT_SIZE = 18
const COMMAND_FONT_SIZE = 18
const LOG_FONT_SIZE = 16
// FF 式メッセージ窓の文字サイズ (#1148) は battleLogicalSize.ts に置く（フィールドの会話窓 #1184 も参照するため）
export { MESSAGE_WINDOW_FONT_SIZE }
const HP_FONT_SIZE = 16

const TEXT_STYLE_NAME = new TextStyle({
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: NAME_FONT_SIZE,
  fill: TEXT_COLOR,
  fontWeight: 'bold',
})
const TEXT_STYLE_COMMAND = new TextStyle({
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: COMMAND_FONT_SIZE,
  fill: TEXT_COLOR,
  fontWeight: 'bold',
})
const TEXT_STYLE_LOG = new TextStyle({
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: LOG_FONT_SIZE,
  fill: TEXT_COLOR,
})
const TEXT_STYLE_MESSAGE = new TextStyle({
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: MESSAGE_WINDOW_FONT_SIZE,
  fill: TEXT_COLOR,
})
const TEXT_STYLE_HP = new TextStyle({
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: HP_FONT_SIZE,
  fill: TEXT_COLOR,
})

/** 被写界深度の 1 段（ぼかしコピーとそのマスク）(#753) */
interface DofLevelView {
  /** 背景を四方へ広げた矩形メッシュ（端ピクセルを繰り返す）。ぼかしが画面端で欠けないようにする */
  sprite: Mesh
  mask: Sprite
  blur: BlurFilter
  /** 自前生成なので自分で破棄する */
  maskTexture: Texture | null
  /** マスクテクスチャを作ったときの立ち上がり割合 */
  maskRamp: number
}

interface CommandButton {
  id: CommandId
  hit: Container
  text: PixiText
}

/**
 * 戦闘で使うテクスチャの縮小・拡大フィルタを設定する (#760)。
 * 本編の RPG の Pixi は antialias:false・resolution 1（field は DPR 対応だが縮小の事情は同じ）で、400px 級の画像をミップマップ無しで小さく縮小するとギザギザになる。
 * 既定は mipmap 生成＋linear で縮小をなめらかにする。`pixelArt`（frontmatter `pixel_art`・#466）なら nearest のまま
 * （ドット絵を保つ。mipmap も作らない）。GPU へ初回アップロードされる前（Assets.load 直後）に呼ぶこと。
 * フィールドのレイキャストのテクスチャには触れない。
 *
 * 注意: テクスチャが既に GPU へアップロード済み（他の画面・先に描画された）なら、`autoGenerateMipmaps` を後から立てても
 * mipmap は作られない（効くのは初回アップロード前）。また `Assets` のキャッシュは画面をまたいで共有されるので、
 * ここで書いた scaleMode / mipmap の設定は同じ画像を使う他の画面にも波及する。
 */
export function applyBattleTextureFilter(tex: Texture, pixelArt: boolean): void {
  const source = tex.source
  if (!source) return
  if (pixelArt) {
    source.scaleMode = 'nearest'
    return
  }
  source.autoGenerateMipmaps = true
  source.scaleMode = 'linear'
}

export interface BattleScreenOptions {
  /**
   * 勝利リザルトにレベルアップ・習得を出す入力 (#206。味方 id → 経験値表など)。持ち越し側（`carryOverBattleResult`）と同じ `applyVictoryExp` で
   * 求めるので、表示と確定は一致する。省略は何も出さない（従来どおり）
   */
  levelUp?: Readonly<Record<string, LevelUpDef>>
  /**
   * バトル終了（victory / defeat / escaped）時に呼ばれる。victory / defeat は決着後に読ませる待機（battleResult.ts）を置いてから (#745)。
   * 第 2 引数 `result` は戦闘の結果（経験値・ゴールド・獲得した戦利品、#831）。ホストが所持品への反映や戦利品の画面に使う
   */
  onClose?: (outcome: BattleOutcome, result: BattleResult) => void
  /**
   * 戦闘レイアウト (#736)。`front`（既定）= 従来の Undertale 風正面配置（先頭 1 人のみ表示）、
   * `side` = FF 系サイドビュー（敵群が左・味方全員が右・下にコマンドと HP パネル）。
   */
  layout?: BattleLayoutMode
  /**
   * 背景画像パス (#736)。指定して読み込みに成功したら、フィールドを暗くする半透明黒の代わりに
   * 画像を cover で敷く。未指定・読み込み失敗時は従来どおり半透明黒。
   */
  background?: string
  /**
   * スプライト表示スタイル (#737)。`none`（既定）= 素材そのまま、`acrylic` = アクリルスタンド風
   * （透明な余白・その外周の枠線・黒い円形台座・接地影）。画像のある枠（`side` のスプライト）にだけかけ、
   * 色四角のフォールバックにはかけない。`front` は敵・味方の画像を描かないので影響しない。
   */
  spriteStyle?: SpriteStyle
  /**
   * ウィンドウ配色テーマ (#744)。`dark`（既定）= 現行の半透明黒、`ff-blue` = FF 風の青い帯状グラデーション
   * （白枠は維持）＋文字に黒い影。色だけがテーマで、寸法は変えない。
   */
  windowStyle?: WindowStyle
  /**
   * 背景画像の彩度・明度を表示時のフィルタで落とすか (#753)。`on`（既定）= 落とす、`off` = 素材そのまま。
   * 背景スプライトにだけかかり、キャラ・敵・パネル・テキストには影響しない。背景なしのときは無関係。
   */
  backgroundTone?: BackgroundTone
  /**
   * 背景画像の被写界深度（DoF）風の手前ぼかし (#753)。`on` = 画面の下側ほど強くぼかす、`off`（既定）= ぼかさない。
   * 背景スプライトにだけかかり、キャラ・敵・パネル・テキストには影響しない。背景なしのときは無関係。
   */
  backgroundDof?: BackgroundDof
  /**
   * 戦闘ログの新しい行を 1 文字ずつ表示するか (#755)。`on` = 新しく積まれた行だけをタイプ表示（表示済みの行は即時）、
   * `off`（既定）= 従来どおり即時表示。`on` のときタイプ中にコマンド／ログをタップすると、まず全文を即時表示する
   * （その 1 タップではコマンドは実行しない。DialogBox の「タップで全文表示→もう一度で進む」と同じ流儀）。
   */
  logTypewriter?: BattleLogTypewriterMode
  /**
   * 演出方式 (#745)。`dq`（既定）= 現行の見た目・挙動、`ff` = 攻撃モーション・被ダメージののけぞり・倒れ・ダメージ数字の
   * ポップアップ・技名だけの中央寄せメッセージ窓。`ff` は `side` のときだけ効く（`front` は敵・味方の絵を動かさないので無視）。
   * `ff` では `logTypewriter` は使わない。
   */
  presentation?: BattlePresentation
  /**
   * 戦闘モーションの時間・距離のプリセット (#956)。`default`（現行）/ `snappy`（キビキビ）。`presentation: ff` のときだけ効く。
   * 未指定・不正値は `default`。
   */
  motion?: BattleMotionPreset
  /**
   * 敵名ウィンドウ (#954)。`window` なら、`presentation: ff` かつ `side` のとき、コマンド窓と status 窓の間に敵名の窓を出し、
   * 同名の敵を「名前 ×N」にまとめて並べる（足元ラベルは出さない）。未指定・不正値は `off`（従来どおり足元ラベル）。
   */
  enemyList?: BattleEnemyListMode
  /**
   * 奥行き (#747)。指定して perspective が 0 超なら、`side` で行ごとの縮尺・床の高さを付け、奥→手前の順に描く。
   * 未指定・null は平面（現行どおり）。`front` は敵・味方の画像を描かないので影響しない。
   */
  depth?: BattleDepth | null
  /**
   * 前景レイヤー画像パス (#747)。`side` でスプライトより手前（パネル・テキストより奥）に cover で敷く。
   * 透過 PNG を想定。未指定・読み込み失敗は何も描かない。
   */
  foreground?: string
  /**
   * 画像パス（スプライト・背景・前景）を解決するプロジェクトのアセットのベース URL (#746)。
   * 相対パスは `resolveRpgImagePath` で `${base}/images/...` に解決する。未指定・絶対 URL は従来どおりそのまま読み込む。
   */
  assetBaseUrl?: string
  /**
   * UI 部品の画像 (#1067・#1087)。`handImage` = 手のカーソル、`selectMarkImage` = 「選択中」の円錐（`markScale` 倍）。
   * 未指定・読み込み失敗は従来のドット手・白い三角。読み込み完了後に差し替わる
   */
  uiImages?: UiImagesConfig
  /**
   * ドット絵モード (#466 / #760)。`true` なら戦闘のテクスチャ（スプライト・敵・背景・前景）を nearest のまま使う。
   * 未指定・false は mipmap＋linear で縮小をなめらかにする。
   */
  pixelArt?: boolean
  /**
   * コマンド窓の配置 (#204)。`grid`（既定・2x2）/ `cross`（FF6「短縮」風の十字。上=たたかう・左=じゅもん・右=どうぐ・下=にげる。`commands` で並びを変えたときはその位置）。
   * `cross` は `side` のときだけ効き、矢印キー 1 押しでその方向のコマンドを決定する（タップも従来どおり）。
   * `front` では無視する（キー操作も付けない）。
   */
  commandLayout?: CommandLayout
  /**
   * UI スケール (sit-by-me#52)。1920×1080 の論理キャンバスに置くとき、設計値（高さ 450 基準の px・文字・窓）を `uiScale` 倍する（既定 1 = 従来）。
   * コンストラクタ / `redraw` に渡す `screenWidth/Height` は論理キャンバス（1920×1080）の値で、内部のレイアウトは `/ uiScale` した設計座標で計算し、根の scale で拡大する
   */
  uiScale?: number
  /** ホストの `renderer.resolution`。`uiScale` > 1 のとき文字の解像度を `renderResolution × uiScale` に揃えてぼやけを防ぐ（既定 1） */
  renderResolution?: number
  /**
   * 戦闘開始の時点で押されていたキー（`KeyboardEvent.key`）。`cross` の矢印キーは、これらが一度 keyup されるまで無視する
   * （エンカウント直後に歩行で押しっぱなしだった矢印キーで、いきなりコマンドが決定されるのを防ぐ）(#204)
   */
  initialHeldKeys?: readonly string[]
  /** true を返している間（設定オーバーレイが開いているなど）は、戦闘のキー操作を無視する (#204) */
  isInputSuspended?: () => boolean
  /** コマンドの表示名の上書き (#204)。id（attack / spell / item / escape）は変えず label だけ差し替える。部分指定可 */
  commandLabels?: CommandLabels
  /**
   * コマンドの構成と順序 (#873)。frontmatter `battle_commands` 由来。未指定・空は既定の attack / spell / item / escape。
   * `cross` は 4 つのときだけ有効（配置は並びの位置: 1 番目=上・2 番目=左・3 番目=右・4 番目=下）
   */
  commands?: readonly CommandId[]
  /**
   * 敵の見えないグリッド (#839)。frontmatter `battle_enemy_grid` 由来（`side` のときだけ効く）。undefined = 従来の敵配置。
   * 指定があるとき、敵は戦闘開始時に `placeEnemies` で 1 回配置し（`enemyFootprints`）、`computeSideBattleLayout` のグリッド配置で描く（#839 段4で配線済み）
   */
  enemyGrid?: { cols: number; rows: number }
  /** 敵の絵とメッセージ窓の重なり許容量 (#838 / #839)。frontmatter `battle_enemy_window_overlap` 由来。undefined = 既定（0.25）。グリッドの有無と無関係に効く (#1178)。グリッドなしではアクスタの窓フィットが読む */
  enemyWindowOverlap?: number
  /** 敵グリッドの縦位置 (#1178)。frontmatter `battle_enemy_grid_align` 由来。undefined = `bottom`（領域の下端そろえ）。`center` は縦中央。グリッドがあるときだけ効き、他の設定とは独立 */
  enemyGridAlign?: 'center' | 'bottom'
  /** 敵グリッドの水平の広がり (#1178)。frontmatter `battle_enemy_grid_extent` 由来。undefined = `normal`。`wide` は左端を画面の左端・右端を味方の踏み出しの手前まで。グリッドがあるときだけ効き、他の設定とは独立 */
  enemyGridExtent?: 'normal' | 'wide'
  /** 足元が下のパネルに隠れてよい量 (#1178)。frontmatter `battle_enemy_window_overlap_bottom` 由来（0〜0.5）。undefined = 0（従来）。グリッドがあるときだけ効く */
  enemyWindowOverlapBottom?: number
  /** 味方の斜め一列の並び (#1178)。frontmatter `battle_party_layout` 由来。undefined = `default`。味方の大きさは変えない */
  partyLayout?: 'default' | 'tall'
  /**
   * 戦闘の窓で入り切らない文字の扱い (#1183)。frontmatter `battle_text_overflow` 由来。undefined = `ellipsis`（末尾を「…」で省略＝従来）。
   * `scroll` は省略せず、窓の幅でクリップしてゆっくり横スクロール（`side` の候補窓の名前・敵名窓。対象は battleMarquee.ts の MARQUEE_TARGETS）。窓の寸法は変えない
   */
  textOverflow?: 'ellipsis' | 'scroll'
  /**
   * ATB で満タンの味方が複数のとき、味方（アクスタ・ステータス行の名前・ゲージ）のタップで入力キャラを切り替える (#1195)。
   * frontmatter `battle_atb_switch: on` 由来。undefined/false = 切り替えなし（従来）。ATB でない戦闘では何もしない。
   * 切り替えると開いている窓は閉じ（選択途中は捨てる）、元の番の人は満タンのまま待機の順に残る
   */
  atbSwitch?: boolean
  /**
   * 対象選択・番の印の出し方 (#1189)。frontmatter `battle_target_cursor` 由来。undefined / `off` = 従来（対象に手と ▼、番の味方に ▼ と名前の左の ▶）。
   * `ff` = 対象は手のカーソルだけで指し（▼ を出さない。手は敵の左から右向き）、敵名ウィンドウ（#954）の対象の行は明るい帯で強調する（行に手は出さない）。
   * 番の味方は頭上の ▼ と名前の左の ▶（対象選択の間も出したまま。切り替え可能な味方の ▷ は出さない）。ff の敵の絵のタップ範囲は、マスでなく見えている絵の矩形（`targetGeometry`）。
   * 窓の寸法・配置は変えない（他の設定と直交）
   */
  targetCursor?: BattleTargetCursorMode
  /**
   * 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。frontmatter `battle_weak_threshold` 由来（0〜1）。
   * 味方の表示上の HP 割合がこの値未満で、待機（idle）の姿のときだけ weak の絵にする（weak の絵が無ければ idle のまま）。
   * undefined = 出さない（従来）。`presentation: 'ff'` かつ `layout: 'side'` のときだけ効く
   */
  weakThreshold?: number
  /** 動きを減らす設定 (prefers-reduced-motion) か。undefined = ブラウザの設定を読む。true だと `scroll` でもスクロールせず省略にする (#1183) */
  reducedMotion?: boolean
  /**
   * 候補窓に出す呪文・わざ・アイテム (#204 / #873)。`side` のとき（かつ 1 件以上あるとき）だけ有効で（配置は `grid` でも `cross` でもよい。#806）、
   * 「わざ」「じゅもん」「どうぐ」を選ぶと一覧の窓が重なって開く（FF5/6 風の窓の階層。わざは #873）。MP が足りない呪文はグレー。
   * 未指定・空は従来どおり（じゅもん・どうぐは何も起きない）。有効なとき、ATB の wait は候補窓を開いている間だけ止まる
   */
  menu?: BattleMenuData
  /**
   * 候補窓のカーソル記憶 (#880。全画面メニュー「せってい」のカーソル = メモリ)。渡すと、窓を開くとき同じ味方・同じ種類で前回選んだ行にカーソルを合わせ、
   * 選ぶたびに書き戻す。キーは `cursorMemoryKey`（味方の id と窓の種類）、値は選んだ行の `cursorMemoryValue`（品の id。行の番号で覚えると、品が詰まったとき別の品に合う #1266）。戦闘をまたいで持ち越すためホストが持つ（セッション内のみ。セーブしない）。
   * 未指定は従来どおり（毎回最初に選べる行から）
   */
  cursorMemory?: Map<string, string>
  /** 戦闘操作・命中の効果音をホストに通知する。未指定なら無音。 */
  onSound?: (name: FieldSound) => void
  /**
   * 召喚獣の登場 (#750。味方が消えて現れ始めるとき) のたびに 1 回呼ぶ（効果音を鳴らすのはホストの領分。画面は音を鳴らさない）。`ff` の演出のときだけ。
   * 未指定は何もしない
   */
  onSummonCue?: (cue: SummonCue) => void
  /**
   * 戦闘のエフェクト重ね (#936)。種類ごとのコマ割りシート（詠唱・召喚詠唱・打撃・斬撃・魔法ヒット）を、行動の記録に応じて対象の位置へ重ねる。
   * `ff` の演出のときだけ。未指定・空は何もしない（従来と同じ）。読めない画像はその種類だけ省く（警告を出し、戦闘は止めない）
   */
  effects?: BattleEffects
  /** `acrylic` のパラメータ上書き (#737)。省略した項目は既定値。値はスプライト枠一辺に対する比率 */
  spriteStyleParams?: Partial<AcrylicParams>
}

/** サイドビューの 1 体ぶんの表示物 */
/** acrylic の部品（acrylicBack ほか）は AcrylicParts から継承する。acrylicBack は fallback の直上に積む */
interface EntityView extends AcrylicParts {
  container: Container
  fallback: Graphics
  color: number
  sprite: Sprite | null
  /** 敵のみ: 名前 + HP ラベル */
  label: PixiText | null
  /** 「選択中」の印 ▼ (#805)。container の子なので板・台座ごと動く（踏み出し演出にも追従）。出し入れは updateSelectMarks */
  selectMark: Graphics
  /** 「選択中」の印の円錐の画像 (#1087)。画像を読めたときだけ作る（三角の selectMark は空にして、こちらを出す） */
  selectMarkImage: Sprite | null
  /** 演出 (#745): 最後に placeEntityView が置いた枠。ポーズ差し替え時の再配置に使う */
  slotRef: SpriteSlot | null
  /** 演出 (#745): placeEntityView が置いた container の基準位置（モーションのずれを足す前）と、枠の一辺（距離の単位） */
  baseX: number
  baseY: number
  unit: number
  /** 演出 (#745): ダメージ数字の出る位置（画面絶対。枠の中央・上半身の高さ） */
  anchorX: number
  anchorY: number
  /** 演出 (#745): 敵ラベルの基準位置（中央 x と上端 y。モーションのずれを足す前） */
  labelBaseX: number
  labelBaseY: number
  /** 演出 (#745): 地面の影の基準位置（モーションのずれを足す前。shadowLayer 基準＝画面絶対） */
  shadowBaseX: number
  shadowBaseY: number
  /** 演出 (#745): 1 枚絵（entity.sprite）の見た目と、いま出している見た目、ポーズ別に読み込めた見た目 */
  baseVisual: PoseVisual | null
  shownVisual: PoseVisual | null
  poseVisuals: Partial<Record<BattlePose, PoseVisual>>
  /** 表示中の絵のポーズ（`resolvePose` で代替した後。武器レイヤーの変換はこのポーズで引く） (#1027) */
  shownPose: BattlePose
  /** 武器レイヤー (#1027): 人物の絵の上に重ねる刀。`entity.weapon` があり ff のときだけ。container の子（板・台座ごと動き、傾き・倒れにも追従） */
  weapon: WeaponView | null
  /** 自己モザイク (#953/sit-by-me #64): 付けている間だけ持つ PixelateFilter（container.filters に入っている）。終わる・破棄で外して destroy */
  selfMosaic?: PixelateFilter | null
}

/** 武器レイヤー 1 体ぶん (#1027) */
interface WeaponView {
  sprite: Sprite
  rig: WeaponRig
  /** いま人物の前に積んでいるか（ポーズごとの重ね順で入れ替える） */
  front: boolean
}

/** 再生中のエフェクト 1 つ (#936)。画面が持つ演出の途中状態（エンジンには持たない） */
interface EffectInstance {
  sprite: Sprite
  kind: BattleEffectKind
  sheet: BattleEffectSheet
  /** 位置の基準にする対象 */
  side: 'party' | 'enemy'
  index: number
  elapsed: number
  /** 出した直後の 1 回は経過時間を進めない（出す時点で `sinceStart` を入れているため） */
  justSpawned: boolean
}

/** ポーズ 1 つ分の見た目: スプライトのテクスチャと、acrylic のときの板・影 (#745) */
interface PoseVisual {
  texture: Texture
  plate: AcrylicPlate | null
  /** 読み込んだ絵のパス（指定されたまま）。内部トレース (#1197) が「どの絵に解決されたか」を書くための印で、描画には使わない */
  path?: string
}

/** 浮いているダメージ数字 1 つ (#745)。画面が持つ演出の途中状態（GameState には持たない） */
interface DamagePopup {
  /** 従来は数字全体の Text。桁ごとの跳ね (#955) のときは桁の Text を束ねた Container */
  text: PixiText | Container
  /** 桁ごとの跳ね (#955) のときだけ: 桁の Text（左から順）。undefined なら従来の 1 個 */
  digits?: PixiText[]
  elapsed: number
  /** 対象。画面の作り直し（redraw）で枠が動いても追従するよう、位置は毎回この枠から読む */
  side: 'party' | 'enemy'
  index: number
  x: number
  y: number
  unit: number
  /** 実際に描いている数字のフォントサイズ（px。5 文字以上は縮小後 #877）。縮んだ数字を基本サイズの段の中で中央に置くのに使う */
  fontSize: number
  /** 同じ対象への連続ヒット (#879) で何段目か。数字の高さぶん縦にずらす（単発は 0） */
  stack: number
}

const opaqueBoundsCache = new WeakMap<Texture, { x: number; y: number; w: number; h: number }>()
const FULL_BOUNDS = { x: 0, y: 0, w: 1, h: 1 }

/**
 * 人物の絵の不透明部分の範囲（比） (#1027)。武器の変換の座標は透過を切り詰めた人物の絵が基準なので、
 * 切り詰められていない絵（大きな一枚絵の swing 系など）も同じ基準にそろえる。画素が読めなければ全体（切り詰め済みとみなす）。
 */
export function opaqueBounds(tex: Texture): { x: number; y: number; w: number; h: number } {
  const cached = opaqueBoundsCache.get(tex)
  if (cached) return cached
  let out = FULL_BOUNDS
  try {
    const res = tex.source?.resource as CanvasImageSource | undefined
    const w0 = tex.width
    const h0 = tex.height
    if (res && w0 > 0 && h0 > 0 && typeof document !== 'undefined') {
      const k = Math.min(1, 256 / Math.max(w0, h0))
      const w = Math.max(1, Math.round(w0 * k))
      const h = Math.max(1, Math.round(h0 * k))
      const cv = document.createElement('canvas')
      cv.width = w
      cv.height = h
      const ctx = cv.getContext('2d', { willReadFrequently: true })
      if (ctx) {
        ctx.drawImage(res, 0, 0, w, h)
        out = alphaBoundsFraction(ctx.getImageData(0, 0, w, h).data, w, h)
      }
    }
  } catch {
    out = FULL_BOUNDS
  }
  opaqueBoundsCache.set(tex, out)
  return out
}

export class BattleScreen extends Container {
  private engine: BattleEngine
  private screenWidth: number
  private screenHeight: number
  /** UI スケール (sit-by-me#52)。1 = 従来。screenWidth/Height は設計座標（論理サイズ / uiScale） */
  private readonly uiScale: number
  private opts: BattleScreenOptions

  private layoutMode: BattleLayoutMode
  /** 表示スタイル (#737)。`acrylic` のときだけ params が入る */
  private spriteStyle: SpriteStyle
  /** ウィンドウ配色テーマ (#744) */
  private windowStyle: WindowStyle
  /** 背景トーン調整 (#753) */
  private backgroundTone: BackgroundTone
  /** 背景スプライトにかけるフィルタ（1 個を使い回す。destroy で解放） */
  private backgroundToneFilter: ColorMatrixFilter | null = null
  /** 背景の被写界深度風ぼかし (#753) */
  private backgroundDof: BackgroundDof
  /** 背景と同じテクスチャのぼかしコピー（テクスチャは共有）を強さ別に重ねた段。各段に縦グラデーションのアルファマスクを持つ */
  private dofLevels: DofLevelView[] = []
  private acrylicParams: AcrylicParams | null
  private destroyedFlag = false
  /** 登場スライド (#1037) が有効で、まだ終わっていない間 true（開始待ちを含む）。ff かつ side かつ entranceTotalMs>0 のときだけ true から始まる */
  private entranceActive = false
  /** 登場の経過 ms。null は開始待ち（絵の読み込み待ち。この間は出発位置に置く） */
  private entranceElapsed: number | null = null
  /** 開始待ちで積算した ms。ENTRANCE_LOAD_TIMEOUT_MS で見切って開始する */
  private entranceWaitedMs = 0
  /** 絵の読み込みが全部 settled したか */
  private entranceLoadsSettled = false
  /** 登場の開始待ちに使う、敵・味方の絵の読み込みの Promise */
  private entranceLoads: Promise<unknown>[] = []
  /** 板・影のテクスチャを tex.source ごとに共有するキャッシュ (#760)。destroy で解放 */
  private plateCache = new AcrylicPlateCache((tex, baseTex) => this.makeAcrylicPlate(tex, baseTex))
  /** 戦闘ログのタイプ表示 (#755)。`off` のとき tracker / ticker は使わない */
  private logTypewriter: BattleLogTypewriterMode
  private logTracker: BattleLogTracker = makeBattleLogTracker()
  private logTicker: Ticker | null = null
  /** 演出方式 (#745)。`ff` は `side` のときだけ。ff の間の再生状態・浮いている数字・窓の言葉は画面が持つ（GameState には持たない） */
  private presentation: BattlePresentation
  /** `motion` (#956) から引いた時間・距離の組。ff の再生・サンプリングはすべてこれを通す */
  private motionTiming: MotionTiming
  /** 入り切らない文字の扱い (#1183)。`scroll` 指定でも reduced-motion のときは `ellipsis` */
  private textOverflow: BattleTextOverflow
  /** 瀕死ポーズ（weak）の閾値 (#1194)。undefined = 出さない */
  private weakThreshold: number | undefined
  /** 横スクロールの表示専用の時計 (#1183)。ゲームのティック（ATB・演出）と独立に tick の経過を積む */
  private marqueeClock = new MarqueeClock()
  /** 横スクロール中の Text（候補窓の名前は BattleMenuLayer が持つ）。マスクは Text と同じ親の子 */
  private marquees = new Map<
    PixiText,
    {
      text: PixiText
      mask: Graphics
      key: string
      left: number
      overflow: number
    }
  >()
  /** 敵名ウィンドウ (#954) を使う設定か（ff かつ side のときだけ true）。実際に置けたかは enemyListRect */
  private enemyListEnabled: boolean
  /** 対象選択・番の印の出し方 (#1189)。`off`（既定）/ `ff` */
  private targetCursor: BattleTargetCursorMode
  private enemyListPanel: Container
  /** 行の Text。必要な数だけ作り、余りは visible=false で残す（破棄は Container.destroy に任せる） */
  private enemyListTexts: PixiText[] = []
  /** layoutSide が決めた窓の矩形。null は未配置（無効・狭すぎ。そのときは足元ラベルを出す） */
  private enemyListRect: { x: number; y: number; w: number; h: number } | null = null
  private playback: PlaybackState = emptyPlayback()
  /** 取り込み済みの行動の累計数（`BattleState.eventTotal`）。作り直した画面は過去の行動を再生しない */
  private seenEventTotal = 0
  /** 再生が追いつくまで画面に出す HP（key=`party:0` 等）。命中の瞬間に確定値へ進める。再生が空になれば捨てる */
  private hpOverride = new Map<string, number>()
  /** 内部トレース (#1197)。`trace: on` のときだけ持つ（off は null で、記録点は何もしない） */
  private bt: BattleTracer | null = null
  /** 演出が追いつくまで画面に出す状態名 (#870)。HP（hpOverride）と同じく、再生位置で切り替える。再生が空になったら捨てる */
  private statusOverride = new Map<string, string[]>()
  /** 直近に画面へ出した状態名。演出の取り込み時に「変わる前の表示」として使う */
  private shownStatusLabels = new Map<string, string[]>()
  private popups: DamagePopup[] = []
  /** ダメージ数字の層（敵ラベル層の手前・パネルの奥） */
  private popupLayer: Container | null = null
  /** 召喚獣の登場 (#750) の層（敵ラベル層の手前・ダメージ数字層の奥・パネルの奥）。`ff` のときだけ作る。登場の間だけ visible */
  private summonLayer: Container | null = null
  /** 想像の層のかぶせ（暗い寒色の全面）。想像の召喚獣のときだけ濃くなる */
  private summonVeil: Graphics | null = null
  private summonSprite: Sprite | null = null
  private summonPlate: PixiText | null = null
  /** 召喚獣の攻撃を、エフェクトのシートが無いときに描画だけで見せる閃光 (#1268) */
  private summonFlash: Graphics | null = null
  /** 絵の画像の読み込み結果（パス → 読めたテクスチャ / 読めなかった null）。読み込み中は持たない */
  private summonTextures = new Map<string, Texture | null>()
  private summonLoading = new Set<string>()
  /** いま画面に出している登場の絵のパス・かぶせを描いた大きさ・最後に `onSummonCue` を呼んだ行動の通し番号 */
  private summonShownPath: string | null = null
  private summonVeilSize = ''
  private summonCuedSeq = -1
  /** エフェクト重ね (#936) の層（召喚獣の層の手前・ダメージ数字の奥・パネルの奥）。`ff` で宣言があるときだけ作る */
  private effectLayer: Container | null = null
  /** シート画像の読み込み結果（パス → 読めたテクスチャ / 読めなかった null）。読み込み中は持たない */
  private effectTextures = new Map<string, Texture | null>()
  private effectLoading = new Set<string>()
  /** シートごとに切り出したコマ（キー = 画像パス + 割り方）。destroy で解放（source は Assets のものなので壊さない） */
  private effectFrames = new Map<string, Texture[]>()
  private effectInstances: EffectInstance[] = []
  /** いま再生中の行動（通し番号）のエフェクトの予定のうち、まだ出していないもの */
  private effectPlanSeq = -1
  private effectPending: EffectPlan[] = []
  /** 画像の読み込み中に出す時刻になったエフェクト（読み込みが終わったら、待った時間ぶん進めて出す。終わる長さを過ぎたら捨てる） (#941) */
  private effectDeferred: { plan: EffectPlan; sinceStart: number }[] = []
  /** FF 式メッセージ窓の言葉と、窓（ログ帯）の矩形。layoutSide が更新 */
  private messageText: PixiText | null = null
  private messageRect = { x: 0, y: 0, w: 0, h: 0 }
  /** 召喚獣の絵と名前の札の下端の限度 y (#750)。下パネル（コマンド・味方の窓）の上端。層は窓の奥なので、これより下へは置かない */
  private summonFloorY = Number.POSITIVE_INFINITY
  /** いま召喚獣が出ている位置 (#1268。踏み込み・浮き上がりを足す前)。`summon` の詠唱エフェクトも同じ位置に出す */
  private summonSpot: { x: number; y: number } | null = null
  private backgroundSprite: Sprite | null = null
  /** side: 敵・味方スプライトの親（奥行き有効時は zIndex で奥→手前に並べる） (#747) */
  private sideStage: Container | null = null
  /** acrylic のとき: 全キャラの影をまとめる層（sideStage の直下・全スプライトより下）(#760) */
  private shadowLayer: Container | null = null
  /** side: 敵の名前・HP ラベルの親 (#747)。前景より手前・パネルより奥（spec どおり、文字（敵ラベル）は前景より手前に置く） */
  private labelLayer: Container | null = null
  /** 前景レイヤー (#747)。スプライトより手前・パネルより奥 */
  private foregroundSprite: Sprite | null = null
  private enemyViews: EntityView[] = []
  /** 敵グリッド (#839 段4): 戦闘開始時に `placeEnemies` で 1 回決めた配置と、敵ごとの占有（enemyViews と同じ index。置けなかった敵は null）。グリッドなしは null */
  private enemyFootprints: (EnemyFootprint | null)[] | null = null
  private partyViews: EntityView[] = []
  /** アクスタ表示（spriteStyle acrylic）か (#953)。被弾の傾き・倒れ・敵のモザイク消滅はこのときだけ（従来表示は不変） */
  private isAcrylicStand(): boolean {
    return this.acrylicParams !== null
  }

  /** アクスタ表示で敵が倒れる行動は、倒れ切ったあとのモザイク消滅ぶん長くする (#953)。それ以外は 0（従来と同じ） */
  private extraDownMsFor(ev: BattleActionEvent): number {
    return this.isAcrylicStand() &&
      ev.hits.some((h) => h.kind === 'damage' && h.hpAfter <= 0 && h.target.side === 'enemy')
      ? this.motionTiming.vanishMs
      : 0
  }

  /** 行動の時間割の使い回し（timelineOf） */
  private timelineCache: {
    event: BattleActionEvent
    timing: MotionTiming
    tl: ReturnType<typeof eventTimeline>
  } | null = null
  /** side の status 行 (#745): 名前 / HP / MP を列ごとの Text に分け、列の左端（数値は右端）を味方全員でそろえる。同じ index が同じ味方 */
  private statusTexts: PixiText[] = []
  /** HP・MP は「見出し | 現在値 | / | 最大値」の 4 つの Text (#1173)。`*Labels` が見出し（左寄せ）、`*Texts` が現在値（右寄せ）、`*Slashes` が「/」（現在値の右端から左寄せ）、`*Maxes` が最大値（列の右端に右寄せ）。見出し・「/」の x と数字の一の位が全員そろう */
  private statusHpTexts: PixiText[] = []
  private statusMpTexts: PixiText[] = []
  private statusHpLabels: PixiText[] = []
  private statusMpLabels: PixiText[] = []
  /** 最大値の数字（「/」は含まない。列の右端に右寄せ）(#1173) */
  private statusHpMaxes: PixiText[] = []
  private statusMpMaxes: PixiText[] = []
  /** 現在値と最大値の間の「/」（現在値の右端から左寄せ）(#1173) */
  private statusHpSlashes: PixiText[] = []
  private statusMpSlashes: PixiText[] = []
  /** ATB ゲージの棒 (#205)。味方ごとに 1 本（side は statusTexts と同じ index、front は 1 本）。ATB でなければ空 */
  private atbBars: Graphics[] = []
  /** 番の味方の印 ▶ (#205, #805)。名前の文字列には混ぜず、行の左余白に別の Text で置く（枠から離す）。bars と同じ index */
  private atbMarkers: PixiText[] = []
  /** 各ゲージ棒の矩形（画面絶対）。layout が更新 */
  private atbBarRects: Array<{ x: number; y: number; w: number; h: number }> = []
  /** onClose を 1 回だけ呼ぶためのフラグ（ATB は tick でも戦闘が終わる） */
  private closedFlag = false
  /** 勝敗が決まって演出・ダメージ数字・ログのタイプ表示が終わったあと、閉じるまでに読ませている経過時間 (ms)。null = まだ待機を始めていない (#745) */
  private resultElapsed: number | null = null
  /** ff の勝利リザルトのメッセージ (#1039)。待機の開始時に決める。それ以外（dq・全滅）は空 */
  private resultMessages: string[] = []
  /** 待機中に最後に描いたメッセージ index・勝利コマ（変わったときだけ描き直す） */
  private resultShownIndex = -2
  private resultShownFlip = true
  /** 勝敗の待機中だけ画面全体のタップを受けているか (#745) */
  private resultTapArmed = false
  /** 待機に入る前の eventMode（閉じる時に戻す） */
  private eventModeBeforeResult: Container['eventMode'] | undefined
  private resultTapHandler = (): void => this.skipResultHold()
  /** 勝敗の待機を決定キーで飛ばすリスナー (#745)。destroy で必ず外す */
  private resultKeyListener: ((e: KeyboardEvent) => void) | null = null
  /** tick で表示の全更新（refresh）が要るかを見る前回の署名 (#205) */
  private atbSignature = ''
  private visibleLogLines = LOG_VISIBLE_LINES
  /** side: status 欄の列（layoutSide が更新）。null は未計算 */
  private sideStatusColumns: StatusColumns | null = null
  /** side: 敵ラベルに使える幅(px)（layoutSide が更新。enemyViews と同じ index） */
  private sideLabelWidths: number[] = []

  private dim: Graphics // フィールドを暗くする半透明黒
  private enemyNameText: PixiText
  private enemyHpText: PixiText
  private heroStatsText: PixiText
  /** dark = Graphics（従来どおり）、ff-blue = 子 [帯, mask, 枠] を持つ Container（Pixi 8 の Graphics は子を持てないため） */
  private statsPanel: Container
  private commandPanel: Container
  /** コマンド窓の題名 (#1226。いま指示を出している味方の名前)。窓の上辺の線を切って載せる */
  private commandTitle: PixiText | null = null
  private commandRect: { x: number; y: number; w: number; h: number } | null = null
  private commandTitleKey = ''
  /** 候補窓（一覧・全体化の窓）がコマンド窓の上に出ている間 true。題名が窓の上辺からはみ出して透けないよう隠す */
  private commandCovered = false
  private logPanel: Container
  /** ff-blue パネルの子 Graphics（帯・mask・枠）。makePanel が 1 組だけ作り、drawPanel が使い回す */
  private ffBlueParts = new WeakMap<
    Container,
    { bands: Graphics; mask: Graphics; frame: Graphics }
  >()
  private logLines: PixiText[] = []
  private commands: CommandButton[] = []
  /** 実際に使うコマンド窓の配置 (#204)。`cross` は `side` のときだけ */
  private commandLayout: CommandLayout
  /** `cross` の矢印キーのリスナー (#204)。destroy で必ず外す */
  private keyListener: ((e: KeyboardEvent) => void) | null = null
  /** 開始時に押されていて、まだ離されていないキー (#204)。keyup で外れる */
  private heldKeys = new Set<string>()
  private keyUpListener: ((e: KeyboardEvent) => void) | null = null
  private blurListener: (() => void) | null = null
  /** 候補窓 (#204)。開いている窓のスタック・開いたときの味方・描画。画面の一時的な状態なので BattleState には持たない */
  private menuEnabled = false
  private menuStack: MenuStack = EMPTY_STACK
  private menuActorIndex = -1
  private menuLayer: BattleMenuLayer | null = null
  /** UI 画像 (#1067・#1087)。読み込めたものだけ入る（null = 従来のドット手・三角） */
  private handTexture: Texture | null = null
  private markTexture: Texture | null = null
  private menuGeometry: MenuGeometry | null = null

  constructor(
    engine: BattleEngine,
    screenWidth: number,
    screenHeight: number,
    opts: BattleScreenOptions = {}
  ) {
    super()
    this.engine = engine
    this.uiScale = normalizeUiScale(opts.uiScale)
    if (this.uiScale !== 1) this.scale.set(this.uiScale)
    this.screenWidth = screenWidth / this.uiScale
    this.screenHeight = screenHeight / this.uiScale
    this.opts = opts
    this.layoutMode = opts.layout === 'side' ? 'side' : 'front'
    this.spriteStyle = opts.spriteStyle === 'acrylic' ? 'acrylic' : 'none'
    this.windowStyle = opts.windowStyle === 'ff-blue' ? 'ff-blue' : 'dark'
    this.backgroundTone = opts.backgroundTone === 'off' ? 'off' : 'on'
    this.backgroundDof = opts.backgroundDof === 'on' ? 'on' : 'off'
    this.presentation = opts.presentation === 'ff' && this.layoutMode === 'side' ? 'ff' : 'dq'
    if (traceOn())
      this.bt = attachBattleTrace(engine, { layout: this.layoutMode, pres: this.presentation })
    this.motionTiming = motionTimingFor(normalizeBattleMotion(opts.motion))
    this.textOverflow = effectiveTextOverflow(
      normalizeBattleTextOverflow(opts.textOverflow, false),
      opts.reducedMotion ?? prefersReducedMotion()
    )
    this.weakThreshold = normalizeWeakThreshold(opts.weakThreshold, false)
    this.entranceActive = this.presentation === 'ff' && entranceTotalMs(this.motionTiming) > 0
    this.enemyListEnabled =
      opts.enemyList === 'window' && this.presentation === 'ff' && this.layoutMode === 'side'
    this.targetCursor = opts.targetCursor === 'ff' ? 'ff' : 'off'
    // FF 式の窓は一度に全文を出す。1 文字ずつ表示 (#755) は DQ 式のログ用で、ff では使わない
    this.logTypewriter = opts.logTypewriter === 'on' && this.presentation === 'dq' ? 'on' : 'off'
    // 描画（battleLayout の effectiveCommandLayout）と同じ判定にそろえる: cross は side かつ 4 コマンドのときだけ
    this.commandLayout =
      this.layoutMode === 'side'
        ? effectiveCommandLayout(
            opts.commandLayout,
            resolveCommandSpecs(opts.commandLabels, opts.commands).length
          )
        : 'grid'
    this.acrylicParams =
      this.spriteStyle === 'acrylic' ? resolveAcrylicParams(opts.spriteStyleParams) : null

    this.dim = new Graphics()
    this.statsPanel = this.makePanel()
    this.commandPanel = this.makePanel()
    this.enemyListPanel = this.makePanel()
    this.logPanel = this.makePanel()
    this.enemyNameText = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_NAME) })
    this.enemyHpText = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_HP) })
    this.heroStatsText = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_HP) })

    this.addChild(this.dim)
    this.addChild(this.enemyNameText)
    this.addChild(this.enemyHpText)
    this.addChild(this.statsPanel)
    this.addChild(this.heroStatsText)
    this.addChild(this.commandPanel)
    this.addChild(this.enemyListPanel)
    this.addChild(this.logPanel)
    if (this.logTypewriter === 'on') {
      // ログ帯のタップでもタイプ中の行を即時表示できる (#755)
      this.logPanel.eventMode = 'static'
      this.logPanel.on('pointertap', () => this.skipLogTyping())
    }
    this.buildCommandButtons()
    this.buildCommandTitle()
    this.attachCrossKeys()
    // front のログは固定 4 行。side は layoutSide が必要な行数だけ作る
    if (this.layoutMode === 'front') this.buildLogLines()
    else this.buildSideViews()
    this.buildAtbBars()
    this.buildMenu()
    // 作り直した画面は過去の行動を再生しない（確定した状態から始める）。
    // ただし脚本制御の戦闘 (#741) の開始の台詞（戦闘の開始と同時に積まれた `line` だけの記録）は、この画面で読ませる
    const initial = this.engine.getState()
    const introOnly =
      initial.script !== undefined &&
      initial.script.turn === 0 &&
      initial.events.length === initial.eventTotal &&
      initial.events.every((e) => e.line)
    this.seenEventTotal = introOnly ? 0 : initial.eventTotal
    if (this.entranceActive) {
      // 絵の読み込みが全部 settled してから登場の時計を回す (#1037)。それまでは画面外に置く（ポップインさせない）
      void Promise.allSettled(this.entranceLoads).then(() => {
        this.entranceLoadsSettled = true
      })
      this.entranceLoads = []
    }
    if (opts.background) void this.loadBackground(opts.background)
    if (opts.uiImages) void this.loadUiImages(opts.uiImages)
    if (opts.foreground && this.layoutMode === 'side') void this.loadForeground(opts.foreground)
    this.layout()
    this.refresh()
  }

  /** 透明アクリルの台座テクスチャ (#760)。共有キャッシュ。canvas が使えないときは null（Graphics へフォールバック） */
  protected makeAcrylicBase(): AcrylicBaseTexture | null {
    return this.acrylicParams ? makeAcrylicBase(this.acrylicParams) : null
  }

  /** アクリル板テクスチャを作る (#760)。canvas が使えない・読み出せないときは null（テストで差し替えられるよう分けてある） */
  protected makeAcrylicPlate(tex: Texture, baseTex?: Texture): AcrylicPlate | null {
    return this.acrylicParams ? makeAcrylicPlate(tex, this.acrylicParams, baseTex) : null
  }

  /** 同じ画像の板・影は 1 回だけ作って共有する (#760)（AcrylicPlateCache） */
  private getAcrylicPlate(tex: Texture, baseTex?: Texture): AcrylicPlate | null {
    return this.plateCache.get(tex, baseTex)
  }

  /**
   * 破棄する。板・影のテクスチャは画面が自前で作ったものなので、TextureSource ごと（GPU・canvas）ここで解放する
   * （Sprite.destroy({texture:true}) は v8 で source を解放しない）。`options` に `texture` は付けないこと:
   * 台座は全画面で共有するキャッシュ、スプライト・背景・前景は Assets のキャッシュのテクスチャで、壊すと他で使えなくなる。
   */
  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    this.destroyedFlag = true
    this.detachCrossKeys()
    this.engine.setAtbHold(false)
    if (this.menuEnabled) this.engine.setAtbWaitScope('command')
    // 勝敗が決まらず破棄された戦闘のトレースフックを外す（end を伴わない。端数は書いてから外す #1215）
    this.bt?.detach()
    this.detachResultSkip()
    for (const v of [...this.enemyViews, ...this.partyViews]) {
      this.clearSelfMosaic(v)
      v.acrylicPlate?.destroy()
      v.acrylicShadow?.destroy()
      v.acrylicShadow = null
      v.acrylicPlate = null
    }
    this.plateCache.destroy()
    this.backgroundToneFilter?.destroy()
    this.backgroundToneFilter = null
    this.disposeBackgroundDof()
    this.disposeLogTicker()
    this.popups = []
    this.effectInstances = []
    this.effectDeferred = []
    for (const frames of this.effectFrames.values()) for (const t of frames) t.destroy(false)
    this.effectFrames.clear()
    this.playback = emptyPlayback()
    super.destroy(options)
  }

  /** 前景画像を読み込み、敵・味方スプライトの直上（パネルより奥）に cover で敷く (#747)。失敗時は何も描かない */
  private async loadForeground(path: string): Promise<void> {
    try {
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, path))) as Texture
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      if (this.destroyedFlag || !this.sideStage) return
      const sprite = new Sprite(tex)
      this.foregroundSprite = sprite
      this.addChildAt(sprite, this.getChildIndex(this.sideStage) + 1)
      this.layout()
    } catch (e) {
      console.warn(`[BattleScreen] failed to load foreground "${path}":`, e)
    }
  }

  /** 手のカーソル・選択中の印の画像を読み、読めたものだけ反映する (#1067・#1087)。失敗は警告して従来の描画のまま */
  private async loadUiImages(ui: UiImagesConfig): Promise<void> {
    const [hand, mark] = await Promise.all([
      loadUiTexture(ui.handImage, '手のカーソル'),
      loadUiTexture(ui.selectMarkImage, '選択中の印'),
    ])
    if (this.destroyedFlag) return
    this.handTexture = hand
    this.markTexture = mark
    if (hand) this.syncMenu()
    if (mark) this.layout()
  }

  /** 背景画像を読み込んで cover で敷く (#736)。失敗時は半透明黒のまま */
  private async loadBackground(path: string): Promise<void> {
    try {
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, path))) as Texture
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      if (this.destroyedFlag) return
      const sprite = new Sprite(tex)
      this.backgroundSprite = sprite
      this.applyBackgroundTone(sprite)
      this.addChildAt(sprite, 0)
      this.applyBackgroundDof(sprite)
      this.layout()
    } catch (e) {
      console.warn(`[BattleScreen] failed to load background "${path}":`, e)
    }
  }

  /** 背景スプライトにだけ彩度・明度を落とすフィルタをかける (#753)。`off` のときはフィルタ無し。フィルタは 1 個を使い回す */
  private applyBackgroundTone(sprite: Sprite): void {
    if (this.backgroundTone === 'off') {
      sprite.filters = null
      return
    }
    if (!this.backgroundToneFilter) {
      const f = new ColorMatrixFilter()
      f.saturate(saturationToPixiAmount(BACKGROUND_TONE_SATURATION), false)
      f.brightness(BACKGROUND_TONE_BRIGHTNESS, true)
      this.backgroundToneFilter = f
    }
    sprite.filters = [this.backgroundToneFilter]
  }

  /**
   * 背景の手前ぼかし (#753)。背景と同じテクスチャのぼかしコピーを、強さを段階的に変えて DOF_LEVEL_COUNT 枚、
   * 背景の直上へ重ねる（可変半径ガウスの近似）。各段は縦グラデーションのアルファマスク（alpha チャンネル）で
   * 受け持つ帯だけ見せる。背景が差し替わっても積み増さないよう、先に前回分を破棄する。`off` のときは何も作らない。
   * マスクの絵が作れない環境（canvas 不可）では、作った段も含めて 1 段も残さない（ぼかし無しで続行。layout で再試行しない）。
   */
  private applyBackgroundDof(bg: Sprite): void {
    this.disposeBackgroundDof()
    if (this.backgroundDof === 'off') return
    const gs = computeDofLevels(this.screenHeight, DOF_DEFAULT_PARAMS, DOF_LEVEL_COUNT)
    let index = 1
    for (let i = 0; i < DOF_LEVEL_COUNT; i++) {
      const tex = this.createDofMaskTexture(gs[i].rampFraction)
      if (!tex) {
        this.disposeBackgroundDof()
        return
      }
      const q = computeDofQuad(bg.width, bg.height)
      const copy = new Mesh({
        geometry: new MeshGeometry({ positions: q.positions, uvs: q.uvs, indices: q.indices }),
        texture: bg.texture,
      })
      // repeatEdgePixels は padding を 0 にするだけ（端を繰り返す処理ではない）ので使わない。
      // clipToViewport で フィルタ領域が画面端で切れてカーネルが欠けるので、padding を残し viewport クリップも切る
      const blur = new BlurFilter({ strength: 0 })
      blur.clipToViewport = false
      copy.filters = this.backgroundToneFilter ? [this.backgroundToneFilter, blur] : [blur]
      const mask = new Sprite(tex)
      this.addChildAt(copy, index++)
      this.addChildAt(mask, index++)
      copy.setMask({ mask, channel: 'alpha' })
      this.dofLevels.push({
        sprite: copy,
        mask,
        blur,
        maskTexture: tex,
        maskRamp: gs[i].rampFraction,
      })
    }
  }

  /** ぼかしコピー・マスク・フィルタ・マスクのテクスチャを解放する（共有している背景テクスチャは壊さない） */
  private disposeBackgroundDof(): void {
    for (const lv of this.dofLevels) {
      lv.sprite.filters = null
      // Mesh.destroy は geometry を破棄しない（段ごとに作った MeshGeometry の GPU バッファが残る）ので自分で破棄する
      const geo = lv.sprite.geometry
      lv.sprite.destroy()
      geo.destroy()
      lv.mask.destroy()
      lv.blur.destroy()
      // マスクのテクスチャは共有キャッシュ（dofMaskCache.ts）のものなので壊さない
    }
    this.dofLevels = []
  }

  /** 画面サイズに合わせて各段の位置・強さ・フィルタ領域を更新する。立ち上がり割合が変わった段だけマスクの絵を作り直す */
  private layoutBackgroundDof(bg: Sprite, W: number, H: number): void {
    if (this.dofLevels.length === 0) return
    const gs = computeDofLevels(H, DOF_DEFAULT_PARAMS, this.dofLevels.length)
    this.dofLevels.forEach((lv, i) => {
      const g = gs[i]
      lv.sprite.position.copyFrom(bg.position)
      const q = computeDofQuad(bg.width, bg.height)
      lv.sprite.geometry.positions = q.positions
      lv.sprite.geometry.uvs = q.uvs
      lv.blur.strength = g.blurStrength
      // フィルタ領域をその段のマスクが見える帯に絞る（ローカル座標＝背景左上原点。マスクの上端は画面座標 startY）
      const fa = computeDofFilterArea(bg.width, bg.height, g.startY - bg.position.y)
      const area = lv.sprite.filterArea
      if (area instanceof Rectangle) {
        area.x = fa.x
        area.y = fa.y
        area.width = fa.width
        area.height = fa.height
      } else {
        lv.sprite.filterArea = new Rectangle(fa.x, fa.y, fa.width, fa.height)
      }
      if (quantizeDofRamp(g.rampFraction) !== quantizeDofRamp(lv.maskRamp)) {
        const tex = this.createDofMaskTexture(g.rampFraction)
        if (tex) {
          lv.maskTexture = tex
          lv.maskRamp = g.rampFraction
          lv.mask.texture = tex
        }
      }
      lv.mask.position.set(0, g.startY)
      lv.mask.width = W
      lv.mask.height = g.maskHeight
    })
  }

  /** 縦にアルファが 0 → 1 に立ち上がる 1 x N の canvas テクスチャを作る。canvas が使えない環境では null（ぼかし無しで続行） */
  private createDofMaskTexture(rampFraction: number): Texture | null {
    return getSharedDofMask(rampFraction, (ramp) => this.buildDofMaskTexture(ramp))
  }

  private buildDofMaskTexture(rampFraction: number): Texture | null {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = DOF_MASK_TEXTURE_HEIGHT
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      const grad = ctx.createLinearGradient(0, 0, 0, DOF_MASK_TEXTURE_HEIGHT)
      for (const s of dofMaskStops(rampFraction)) {
        grad.addColorStop(s.offset, `rgba(255,255,255,${s.alpha})`)
      }
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 1, DOF_MASK_TEXTURE_HEIGHT)
      return Texture.from(canvas)
    } catch (e) {
      console.warn('[BattleScreen] failed to build DoF mask texture:', e)
      return null
    }
  }

  /** サイドビュー用の敵・味方スプライトとステータス行を作る (#736) */
  private buildSideViews(): void {
    const s = this.engine.getState()
    // 前面用（正面配置）の表示物は使わない
    this.enemyNameText.visible = false
    this.enemyHpText.visible = false
    this.heroStatsText.visible = false
    const stage = new Container()
    this.sideStage = stage
    // dim の直後（パネル・テキストより下）に差し込む
    this.addChildAt(stage, this.getChildIndex(this.dim) + 1)
    if (this.acrylicParams) {
      // 影は全キャラのスプライトより下の層にまとめる（手前のキャラの影が奥のキャラの上に乗らない）(#760)
      const shadowLayer = new Container()
      this.shadowLayer = shadowLayer
      this.addChildAt(shadowLayer, this.getChildIndex(stage))
    }
    // 敵ラベルは sideStage の直後（前景は loadForeground が sideStage の直後=ラベル層の手前に差し込む）
    const labelLayer = new Container()
    this.labelLayer = labelLayer
    this.addChildAt(labelLayer, this.getChildIndex(stage) + 1)
    if (this.presentation === 'ff') {
      // ダメージ数字は敵ラベルの手前・パネルの奥 (#745)
      const popupLayer = new Container()
      this.popupLayer = popupLayer
      this.addChildAt(popupLayer, this.getChildIndex(labelLayer) + 1)
      // 召喚獣の登場 (#750): ダメージ数字の奥（絵の上に数字が出る）・敵ラベルの手前・パネルの奥
      const summonLayer = new Container()
      summonLayer.visible = false
      const veil = new Graphics()
      const plate = new PixiText({
        text: '',
        style: new TextStyle({
          fontFamily: "'Noto Sans JP', sans-serif",
          fontSize: 24,
          fontWeight: 'bold',
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 5 },
        }),
      })
      plate.anchor.set(0.5, 0)
      const flash = new Graphics()
      summonLayer.addChild(veil, plate, flash)
      this.summonFlash = flash
      this.summonLayer = summonLayer
      this.summonVeil = veil
      this.summonPlate = plate
      this.addChildAt(summonLayer, this.getChildIndex(popupLayer))
      this.prefetchSummonImages()
      // エフェクト重ね (#936): 召喚獣の層の手前・ダメージ数字の奥。宣言が無ければ層も作らない（従来と同一）
      if (hasBattleEffects(this.opts.effects)) {
        const effectLayer = new Container()
        this.effectLayer = effectLayer
        this.addChildAt(effectLayer, this.getChildIndex(popupLayer))
        this.prefetchEffectSheets()
      }
    }
    for (const e of s.enemies) {
      const view = this.createEntityView(e, FALLBACK_ENEMY_COLOR, true)
      stage.addChild(view.container)
      this.enemyViews.push(view)
    }
    this.enemyFootprints = this.opts.enemyGrid ? this.placeEnemyFootprints(s.enemies) : null
    for (const p of s.party) {
      const view = this.createEntityView(p, FALLBACK_PARTY_COLOR, false)
      stage.addChild(view.container)
      this.partyViews.push(view)
      this.makeSwitchTarget(view.container, this.partyViews.length - 1)
    }
    for (let i = 0; i < s.party.length; i++) this.addStatusRow()
    if (this.presentation === 'ff') {
      // FF 式メッセージ窓の言葉 (#745)。ログ帯の上に中央寄せで置く。ログ行は ff では使わない
      const m = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_MESSAGE) })
      m.anchor.set(0.5, 0.5)
      m.visible = false
      this.messageText = m
      this.addChild(m)
      this.logPanel.visible = false
    }
  }

  /** 味方 1 人ぶんの HP/MP の表示行（名前・HP・MP の文字）を作って足す。戦闘開始時と、途中参戦 (#741) のときに使う */
  private addStatusRow(): void {
    const t = new PixiText({
      text: '',
      style: this.themedStyle(
        new TextStyle({
          fontFamily: "'Noto Sans JP', sans-serif",
          fontSize: SIDE_STATUS_FONT_SIZE,
          fill: TEXT_COLOR,
        })
      ),
    })
    this.statusTexts.push(t)
    this.addChild(t)
    this.makeSwitchTarget(t, this.statusTexts.length - 1)
    const parts: Array<[PixiText[], boolean]> = [
      [this.statusHpLabels, false],
      [this.statusHpTexts, true],
      [this.statusHpSlashes, false],
      [this.statusHpMaxes, true],
      [this.statusMpLabels, false],
      [this.statusMpTexts, true],
      [this.statusMpSlashes, false],
      [this.statusMpMaxes, true],
    ]
    for (const [list, alignRight] of parts) {
      const n = new PixiText({
        text: '',
        style: this.themedStyle(
          new TextStyle({
            fontFamily: "'Noto Sans JP', sans-serif",
            fontSize: SIDE_STATUS_FONT_SIZE,
            fill: TEXT_COLOR,
          })
        ),
      })
      // 数値（現在値・最大値）は列の基準 x に右寄せ（桁数が違っても一の位がそろう）。見出しと「/」は左寄せ
      n.anchor.set(alignRight ? 1 : 0, 0)
      list.push(n)
      this.addChild(n)
    }
  }

  private createEntityView(entity: BattleEntity, color: number, withLabel: boolean): EntityView {
    const container = new Container()
    const fallback = new Graphics()
    container.addChild(fallback)
    // acrylic: 台座・影は画像が読み込めるまで出さない（色四角にはかけない）
    // ff では、1 枚絵が無くても idle のポーズがあればそれを基本の絵にする (#745)
    const spritePath =
      entity.sprite ?? (this.presentation === 'ff' ? entity.poses?.idle : undefined)
    let acrylicBack: Graphics | null = null
    if (this.acrylicParams && spritePath) {
      acrylicBack = new Graphics()
      acrylicBack.visible = false
      container.addChild(acrylicBack)
    }
    const label = withLabel
      ? new PixiText({
          text: '',
          style: new TextStyle({
            fontFamily: "'Noto Sans JP', sans-serif",
            fontSize: SIDE_LABEL_FONT_SIZE,
            fill: TEXT_COLOR,
            align: 'center',
            lineHeight: SIDE_LABEL_LINE_HEIGHT,
            stroke: { color: SIDE_LABEL_STROKE_COLOR, width: SIDE_LABEL_STROKE_WIDTH },
            ...(this.windowStyle === 'ff-blue' ? { dropShadow: { ...FF_BLUE_TEXT_SHADOW } } : {}),
          }),
        })
      : null
    if (label) {
      label.anchor.set(0.5, 0)
      // sideStage の外（前景より上の層）へ置く。座標は画面絶対（placeEntityView が更新）
      this.labelLayer?.addChild(label)
    }
    const selectMark = new Graphics()
    selectMark.visible = false
    container.addChild(selectMark)
    const view: EntityView = {
      container,
      fallback,
      color,
      sprite: null,
      ...emptyAcrylicParts(acrylicBack),
      label,
      selectMark,
      selectMarkImage: null,
      slotRef: null,
      baseX: 0,
      baseY: 0,
      unit: 0,
      anchorX: 0,
      anchorY: 0,
      labelBaseX: 0,
      labelBaseY: 0,
      shadowBaseX: 0,
      shadowBaseY: 0,
      baseVisual: null,
      shownVisual: null,
      poseVisuals: {},
      shownPose: 'idle',
      weapon: null,
    }
    if (spritePath) {
      const loading = this.loadEntitySprite(view, spritePath).then(async () => {
        if (this.presentation === 'ff' && entity.poses)
          await this.loadPoseVisuals(view, entity.poses)
        if (this.presentation === 'ff' && entity.weapon) await this.loadWeapon(view, entity.weapon)
      })
      // 登場中に作られるビュー（途中参戦）は entranceLoads を戻した後なので誰にも待たれない。待たれなくても害はない（entranceDx が毎回 slotRef から計算するので、他のビューと同じ dx で動く）
      if (this.entranceActive) this.entranceLoads.push(loading)
    }
    return view
  }

  private async loadEntitySprite(view: EntityView, path: string): Promise<void> {
    try {
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, path))) as Texture
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      if (this.destroyedFlag || view.container.destroyed) return
      const sprite = new Sprite(tex)
      view.sprite = sprite
      if (view.acrylicBack) {
        // 台座・板・板の mask・影を積む (#760)。作れない環境では板なし
        const att = attachAcrylicLayers({
          container: view.container,
          parts: view,
          tex,
          startIndex: 2,
          makeBase: () => this.makeAcrylicBase(),
          plateFor: (t) => this.getAcrylicPlate(t),
          shadowLayer: this.shadowLayer,
        })
        const idx = att.nextIndex
        const basePlate = att.plate
        view.container.addChildAt(sprite, idx)
        view.acrylicBack.visible = true
        view.baseVisual = { texture: tex, plate: basePlate, path }
      } else {
        view.container.addChildAt(sprite, 1)
        view.baseVisual = { texture: tex, plate: null, path }
      }
      view.shownVisual = view.baseVisual
      this.traceLoad(view, 'base', true, path)
      this.layout()
      this.refresh()
    } catch (e) {
      // 失敗時は色四角のまま
      this.traceLoad(view, 'base', false, path)
      console.warn(`[BattleScreen] failed to load sprite "${path}":`, e)
    }
  }

  redraw(screenWidth: number, screenHeight: number): void {
    this.screenWidth = screenWidth / this.uiScale
    this.screenHeight = screenHeight / this.uiScale
    // 全画面のタップ領域は勝敗の待機中だけ（通常時に持つと子のコマンドボタンへのタップを奪う）
    if (this.resultTapArmed) this.hitArea = new Rectangle(0, 0, this.screenWidth, this.screenHeight)
    this.layout()
    this.refresh()
  }

  /** UI からコマンドが選ばれたとき呼ばれる。エンジン側を進めて refresh */
  private handleCommand(id: CommandId): void {
    // ff（従来ターン制）: 演出が終わるまで次のコマンドは受けない。ATB は時間が流れ続けるので、演出中でも入力でき、
    // 入力した行動は演出キューの末尾に積まれる (#745)
    if (this.isInputBlockedByPresentation()) {
      this.bt?.screenInput('cmd', `${id}:blocked`)
      return
    }
    // タイプ中の 1 タップ目は全文表示だけ（コマンドは実行しない）(#755)。
    // ATB (#205) ではコマンドのタップを skip に使わない（時間が流れていて空振りさせない）。全文表示はログ帯のタップだけ
    if (!this.engine.getState().atb && this.skipLogTyping()) return
    if (this.engine.isOver()) return
    this.bt?.screenInput('cmd', id)
    this.opts.onSound?.('confirm')
    switch (id) {
      case 'attack':
        this.engine.selectAttack()
        break
      case 'escape':
        this.engine.selectEscape()
        break
      case 'skill':
      case 'summon':
      case 'spell':
      case 'item':
        // 候補窓 (#204, #806): 呪文・わざ・召喚 (#889)・アイテムが渡されている side なら（grid でも cross でも）一覧の窓を開く。
        // 候補が 0 件でも中身が空の窓を開く (#1171)。候補窓機能が無効なゲーム（メニュー用データが無い）は従来どおり識別ログのみ（戦闘エンジン側の log には積まない）
        if (this.openMenu(id)) return
        console.info(`[BattleScreen] command '${id}' は #175 で実装`)
        break
    }
    this.refresh()
    this.closeIfOver()
  }

  /**
   * 勝敗の待機（最後のログ・勝利メッセージ・victory ポーズを読ませる時間）を決定操作・タップで飛ばす (#745)。
   * 待機を始めた直後は受けない（戦闘を決めたタップが同じ瞬間に届いて、読ませる前に閉じるのを防ぐ）。
   */
  private skipResultHold(): void {
    if (this.closedFlag || this.resultElapsed === null || !canSkipResultHold(this.resultElapsed))
      return
    if (this.opts.isInputSuspended?.()) return
    this.bt?.screenInput('tap', 'skip')
    this.resultElapsed = resultHoldMs(this.presentation, this.resultMessages.length)
    this.closeIfOver()
  }

  /**
   * 勝敗の待機中だけ、画面全体のタップ受け口と決定キー（Enter / Space / Z）のリスナーを付ける (#745)。
   * タップ受け口（eventMode static + 全画面 hitArea）は通常時には持たない: 持つと子のコマンドボタンへのタップが届かなくなる。
   * 待機中はコマンドが無効（isOver）なので干渉しない。
   */
  private attachResultSkip(): void {
    if (!this.resultTapArmed) {
      this.resultTapArmed = true
      this.eventModeBeforeResult = this.eventMode
      this.eventMode = 'static'
      this.hitArea = new Rectangle(0, 0, this.screenWidth, this.screenHeight)
      this.on('pointertap', this.resultTapHandler)
    }
    if (this.resultKeyListener || typeof globalThis.addEventListener !== 'function') return
    this.resultKeyListener = (e: KeyboardEvent) => {
      if (this.destroyedFlag || this.closedFlag || this.resultElapsed === null) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return
      if (isEditableTarget(e.target)) return
      if (this.opts.isInputSuspended?.()) return
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'z' && e.key !== 'Z') return
      e.preventDefault()
      this.skipResultHold()
    }
    globalThis.addEventListener('keydown', this.resultKeyListener)
  }

  private detachResultSkip(): void {
    if (this.resultTapArmed) {
      this.resultTapArmed = false
      this.off('pointertap', this.resultTapHandler)
      this.eventMode = this.eventModeBeforeResult ?? 'passive'
      this.hitArea = null
    }
    if (this.resultKeyListener) globalThis.removeEventListener('keydown', this.resultKeyListener)
    this.resultKeyListener = null
  }

  /** ff の勝利リザルトのメッセージ一覧 (#1039)。ff の勝利以外は空（従来どおり） */
  private buildResultMessageList(): string[] {
    if (this.presentation !== 'ff' || this.engine.getState().phase !== 'victory') return []
    const r = this.engine.getResult()
    if (!r) return []
    // レベルアップ (#206)。表示だけなので結果は捨てる（確定は持ち越し側が同じ関数でやる）
    const lv = this.opts.levelUp
      ? applyVictoryExp(this.engine.getState().party, this.opts.levelUp, r.exp)
      : undefined
    const currencyName = this.engine.getConfiguredCurrencyName()
    return buildResultMessages({
      gold: r.gold,
      ...(currencyName ? { currencyName } : {}),
      exp: r.exp,
      ...(lv ? { levelUps: lv.levelUps, levelLearnedSpellNames: lv.learnedNames } : {}),
      learnedSpellNames: this.engine.newlyLearnedSpellNames(),
      lootNames: r.items.map((i) => this.engine.itemDisplayName(i.itemId)),
    })
  }

  /** 待機中、メッセージの送り・勝利ポーズの交互が変わった瞬間だけ窓と姿を描き直す (#1039)。再生中の演出は advancePresentation が担う */
  private advanceResultPresentation(): void {
    if (this.presentation !== 'ff' || this.resultElapsed === null || this.closedFlag) return
    const idx = resultMessageIndex(this.resultElapsed, this.resultMessages.length)
    const flip = isVictoryFlipOn(this.resultElapsed)
    if (idx === this.resultShownIndex && flip === this.resultShownFlip) return
    this.resultShownIndex = idx
    this.resultShownFlip = flip
    this.updateMessageWindow()
    this.applyMotionFrame()
  }

  /** 戦闘が終わっていれば onClose を 1 回だけ呼ぶ */
  private closeIfOver(): void {
    if (this.closedFlag || !this.engine.isOver()) return
    // ff: 最後の一撃の演出（のけぞり・倒れ・ダメージ数字）を見せ切ってから閉じる (#745)
    if (this.isPresenting() || this.popups.length > 0) return
    // 勝利・全滅は、最後のログ（タイプ表示が終わるまで）・勝利メッセージ・victory ポーズを読ませてから閉じる。逃走はすぐ閉じる (#745)
    if (resultOutcomeOf(this.engine.getState().phase)) {
      if (this.logTypewriter === 'on' && isBattleLogTyping(this.logTracker)) return
      if (this.resultElapsed === null) {
        this.resultElapsed = 0
        this.resultMessages = this.buildResultMessageList()
        this.attachResultSkip()
        this.refresh() // メッセージ窓（ff）と victory ポーズを出す
      }
      if (
        !isResultHoldDone(
          this.resultElapsed,
          resultHoldMs(this.presentation, this.resultMessages.length)
        )
      )
        return
    }
    this.closedFlag = true
    this.detachResultSkip()
    // isOver がガードしているので、結果は必ずある（outcome は victory / defeat / escaped のいずれか）
    const result = this.engine.getResult()
    if (result) {
      this.bt?.end(result.outcome)
      this.opts.onClose?.(result.outcome, result)
    }
  }

  /**
   * 時間を deltaMS 進める (#205)。ATB のゲージ・ff の演出・勝敗を読ませる待機 (#745) を進める。
   * 時計は持たず、呼び出し側（本編の ticker / サンプルの ticker）が経過時間を渡す。
   * **全ホストは戦闘中、毎フレーム tick を呼ぶこと**（呼ばないと勝利・全滅の待機が終わらず、画面が閉じない。
   * スキップの猶予も tick の総和で数えるので、タップ・決定キーでも抜けられない）。
   * 状態が変わった（ログ・フェーズ・コマンド待ちの顔ぶれ）ときだけ全表示を更新し、毎回ゲージ棒だけ描き直す。
   */
  tick(deltaMS: number): void {
    this.tickInner(deltaMS)
    if (this.bt) {
      this.bt.clockTick(deltaMS)
      this.traceSnap(true)
    }
    // 拡大中は文字の resolution を揃える。tick の中で作られた Text（ダメージ数字など）も描画前に同じ密度にする
    if (this.uiScale !== 1 && !this.destroyedFlag)
      syncTextResolution(this, (this.opts.renderResolution ?? 1) * this.uiScale)
  }

  private tickInner(deltaMS: number): void {
    if (this.destroyedFlag || this.closedFlag) return
    // 入り切らない文字の横スクロール (#1183)。表示専用の時計で、演出方式・ATB・登場中の待ちに関わらず進める
    if (this.textOverflow === 'scroll') this.tickMarquee(deltaMS)
    // 勝敗の待機は演出方式・ATB に関わらず時間を進める (#745)
    if (this.resultElapsed !== null) {
      this.resultElapsed = advanceResultElapsed(this.resultElapsed, deltaMS)
      this.advanceResultPresentation()
    }
    const ff = this.presentation === 'ff'
    const atb = !!this.engine.getState().atb
    if (!ff && !atb) {
      this.closeIfOver()
      return
    }
    // ff: 演出（行動のモーション・ダメージ数字）を進める。従来ターン制でも時間が要る (#745)
    // 登場スライド (#1037): 終わるまでは位置だけ毎フレーム更新し、ATB の時間も演出キューの再生も進めない
    // （開始時に積まれたイベント＝scripted の開始台詞・従来ターン制の初手が、スライド中に流れない）。
    // 終了フレームは advanceEntrance が entranceActive を落とすので、同じ tick から再生が始まる
    if (this.entranceActive) this.advanceEntrance(deltaMS)
    if (ff && !this.entranceActive) this.advancePresentation(deltaMS)
    this.menuLayer?.tick(deltaMS)
    if (atb) {
      // ATB は演出の再生中も時間を進める（本家 FF5/6 と同じ）。敵の行動は events に積まれ、演出キューで順に再生される。
      // ただし再生待ちが溜まりすぎたら、追いつくまで時間を止める（キューが伸び続けない。#745）
      if (!this.entranceActive && !(ff && isPlaybackBackedUp(this.playback)))
        this.engine.tick(deltaMS)
      const sig = this.computeAtbSignature()
      if (sig !== this.atbSignature) this.refresh()
      else this.drawAtbBars()
    }
    this.closeIfOver()
  }

  /**
   * 登場スライドの時計を進める (#1037)。絵の読み込みが済む（または積算 ENTRANCE_LOAD_TIMEOUT_MS で見切る）まで開始せず、
   * 開始後は経過を積んで位置を更新する。全員が着いたら終了して最終位置を反映し、1 度 refresh する（入力・ATB はここから動く）
   */
  private advanceEntrance(deltaMS: number): void {
    if (this.entranceElapsed === null) {
      this.entranceWaitedMs += deltaMS
      if (!this.entranceLoadsSettled && this.entranceWaitedMs < ENTRANCE_LOAD_TIMEOUT_MS) return
      this.entranceElapsed = 0
    } else {
      this.entranceElapsed += deltaMS
    }
    if (this.entranceElapsed >= entranceTotalMs(this.motionTiming)) {
      this.entranceActive = false
      this.applyMotionFrame()
      this.refresh()
      return
    }
    this.applyMotionFrame()
  }

  /** 登場スライドの、陣営ごと（グループ共通）の水平オフセット。無効・終了後は 0。開始待ちは出発位置（elapsed 0） */
  private entranceDx(side: 'party' | 'enemy'): number {
    if (!this.entranceActive) return 0
    // 編隊を保つため、グループ共通のオフセットにする: 敵は全敵の枠の右端の最大、味方は全味方の枠の左端の最小を渡す。
    // 毎回 views の slotRef から計算するので、再配置・途中参戦でも破綻しない
    const views = side === 'enemy' ? this.enemyViews : this.partyViews
    let left = Infinity
    let right = -Infinity
    for (const v of views) {
      if (!v.slotRef) continue
      left = Math.min(left, v.slotRef.x)
      right = Math.max(right, v.slotRef.x + v.slotRef.width)
    }
    if (!Number.isFinite(left) || !Number.isFinite(right)) return 0
    return sampleEntrance(
      this.entranceElapsed ?? 0,
      side,
      left,
      right,
      this.screenWidth,
      this.motionTiming
    ).dx
  }

  private computeAtbSignature(): string {
    const s = this.engine.getState()
    return `${s.logTotal}|${s.eventTotal}|${s.phase}|${s.atb?.queue.join(',') ?? ''}`
  }

  /** ATB ゲージ棒を作る（ATB のときだけ）。side は味方ごと、front は先頭 1 人ぶん */
  private buildAtbBars(): void {
    if (!this.engine.getState().atb) return
    const n = this.layoutMode === 'side' ? this.engine.getState().party.length : 1
    for (let i = 0; i < n; i++) this.addAtbBar()
  }

  /** 味方 1 人ぶんの ATB ゲージ棒と「▶」印を足す。戦闘開始時と、途中参戦 (#741) のときに使う */
  private addAtbBar(): void {
    const g = new Graphics()
    this.atbBars.push(g)
    this.addChild(g)
    this.makeSwitchTarget(g, this.atbBars.length - 1)
    const m = new PixiText({
      text: '▶',
      style: this.themedStyle(
        new TextStyle({
          fontFamily: "'Noto Sans JP', sans-serif",
          fontSize: SIDE_STATUS_MARKER_FONT_SIZE,
          fill: ACTOR_COLOR,
        })
      ),
    })
    m.visible = false
    this.atbMarkers.push(m)
    this.addChild(m)
  }

  /**
   * 入力キャラ切り替えのタップ受け口 (#1195)。`atbSwitch` が有効な ATB の side のときだけ、味方 `index` の絵・名前・ゲージにつける。
   * 無効なら eventMode を変えない（従来と完全に同じ）。受けたタップは tapParty へ
   */
  private makeSwitchTarget(obj: Container, index: number): void {
    if (!this.opts.atbSwitch || this.layoutMode !== 'side' || !this.engine.getState().atb) return
    obj.eventMode = 'static'
    // cursor は切り替えできる味方の上だけ pointer（refreshSide が出し入れ）
    obj.on('pointertap', () => this.tapParty(index))
  }

  /** 対象選択の窓が開いているか (#1195)。この間は味方のタップで番を切り替えない */
  private isTargetWindowOpen(): boolean {
    return this.menuStack[this.menuStack.length - 1]?.type === 'target'
  }

  /** 画面座標 (x, y) にある、タップで番を移せる味方の index（アクスタ・名前・ゲージ棒の上）。無ければ -1 (#1195) */
  private switchTargetAt(x: number, y: number): number {
    if (!this.opts.atbSwitch || this.isTargetWindowOpen()) return -1
    for (let i = 0; i < this.partyViews.length; i++) {
      if (!this.engine.isAtbSwitchable(i)) continue
      const parts: Array<Container | undefined> = [
        this.partyViews[i].container,
        this.statusTexts[i],
        this.atbBars[i],
      ]
      for (const o of parts) if (o && o.getBounds().containsPoint(x, y)) return i
    }
    return -1
  }

  /** 味方 `index` のタップ (#1195)。満タンで待機中の別の味方なら番を移す。それ以外（番の本人・ゲージ未満タン・倒れた）は何もしない */
  private tapParty(index: number): void {
    if (this.isInputBlockedByPresentation() || this.engine.isOver()) return
    this.bt?.screenInput('tap', `party:${index}`)
    // 対象選択の窓の間は、味方のタップは対象選択の操作で、番は切り替えない（同じ味方でも名前と絵で結果が変わるのを避ける）
    if (this.isTargetWindowOpen()) return
    if (!this.engine.switchAtbActor(index)) return
    this.opts.onSound?.('confirm')
    // 窓は refresh 末尾の syncMenu が「番が変わった」として閉じる（選択途中のコマンドは捨てる）
    this.refresh()
    this.closeIfOver()
  }

  /** ゲージ棒を描く。満タン（コマンド待ち）は色を変える。倒れた味方は空 */
  private drawAtbBars(): void {
    const atb = this.engine.getState().atb
    if (!atb) return
    const party = this.engine.getState().party
    this.atbBars.forEach((g, i) => {
      const r = this.atbBarRects[i]
      g.clear()
      if (!r) return
      const alive = (party[i]?.hp ?? 0) > 0
      const ratio = alive ? Math.min(1, Math.max(0, (atb.partyGauge[i] ?? 0) / ATB_GAUGE_MAX)) : 0
      g.rect(r.x, r.y, r.w, r.h).fill({ color: ATB_BAR_BG_COLOR, alpha: 0.6 })
      if (ratio > 0) {
        g.rect(r.x, r.y, r.w * ratio, r.h).fill(
          ratio >= 1 ? ATB_BAR_READY_COLOR : ATB_BAR_FILLING_COLOR
        )
      }
      g.rect(r.x, r.y, r.w, r.h).stroke({ color: PANEL_STROKE, width: 1 })
    })
  }

  /** 今コマンドを出す味方の index（ATB のコマンド待ち先頭）。いなければ -1 */
  private actorIndex(): number {
    // 導出はエンジンの getCurrentActorIndex に一本化（表示側で queue[0] を直接読まない）。ATB 以外では印を出さない
    return this.engine.getState().atb ? this.engine.getCurrentActorIndex() : -1
  }

  private buildCommandButtons(): void {
    for (const item of resolveCommandSpecs(this.opts.commandLabels, this.opts.commands)) {
      const text = new PixiText({ text: item.label, style: this.themedStyle(TEXT_STYLE_COMMAND) })
      const hit = new Container()
      hit.eventMode = 'static'
      hit.cursor = 'pointer'
      hit.on('pointertap', () => this.handleCommand(item.id))
      this.addChild(hit)
      this.addChild(text)
      this.commands.push({ id: item.id, hit, text })
    }
  }

  private buildCommandTitle(): void {
    const t = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_COMMAND) })
    t.style.fontSize = WINDOW_TITLE_FONT_SIZE
    t.anchor.set(0, 0.5)
    t.eventMode = 'none'
    t.visible = false
    this.commandTitle = t
    this.addChild(t)
  }

  /** コマンド窓の題名にする名前。いま指示を出している味方（コマンド待ちのとき）。いなければ空＝題名なし */
  private commandTitleName(): string {
    const s = this.engine.getState()
    // front は上のステータス窓との隙間が PANEL_GAP(6px) しかなく、題名が窓の枠・ATB の棒に重なるので出さない（番の味方はステータス窓の ▶ で分かる）
    if (this.layoutMode === 'front') return ''
    if (s.phase !== 'party-input' || this.commandCovered) return ''
    return s.party[this.engine.getCurrentActorIndex()]?.name ?? ''
  }

  /** コマンド窓（と題名）を描く。窓の rect は layout 側が決めたまま、上辺の線の切れ目と文字だけを足す (#1226) */
  private drawCommandPanel(): void {
    const r = this.commandRect
    if (!r) return
    const name = this.commandTitleName()
    const place: WindowTitlePlacement | null = name
      ? placeWindowTitle(r, name, PANEL_RADIUS, this.measure(name))
      : null
    this.drawPanel(this.commandPanel, r.x, r.y, r.w, r.h, false, place?.gap ?? null)
    const t = this.commandTitle
    if (!t) return
    t.visible = place !== null
    if (place) {
      t.text = name
      t.x = place.textX
      t.y = place.centerY
    }
    this.commandTitleKey = place ? name : ''
  }

  /** 題名の文字の幅（概算と実測の大きい方。計測が取れない環境は概算） */
  private measure(text: string): number {
    return titleTextWidth(text, () => {
      const probe = new PixiText({ text, style: this.themedStyle(TEXT_STYLE_COMMAND) })
      probe.style.fontSize = WINDOW_TITLE_FONT_SIZE
      const w = probe.width
      probe.destroy()
      return w
    })
  }

  /** 指示を出す味方が変わったら題名を描き直す */
  private syncCommandTitle(): void {
    if (this.commandTitleName() !== this.commandTitleKey) this.drawCommandPanel()
  }

  /** そのコマンドを今選べるか。ATB (#205) ではにげるはゲージが溜まっていなくてもいつでも選べる */
  private isCommandEnabled(id: CommandId): boolean {
    // ff（従来ターン制）: 演出中は選べない (#745)
    if (this.isInputBlockedByPresentation()) return false
    const s = this.engine.getState()
    if (id === 'escape' && s.atb && (s.phase === 'party-input' || s.phase === 'atb-running')) {
      return true
    }
    return s.phase === 'party-input'
  }

  /** キーリスナーを付ける。`cross` なら矢印キー 1 押しでその方向のコマンドを決定する (#204)。grid は候補窓が開くときだけ付け、窓の操作キーだけ受ける（コマンドの矢印キー決定はしない #806） */
  private attachCrossKeys(): void {
    if (
      (this.commandLayout !== 'cross' && !this.hasMenuData()) ||
      typeof globalThis.addEventListener !== 'function'
    )
      return
    this.heldKeys = new Set(this.opts.initialHeldKeys ?? [])
    this.keyListener = (e: KeyboardEvent) => {
      if (this.destroyedFlag || this.closedFlag) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      // フォーム部品の矢印キー操作（select の選択変更・入力のカーソル移動など）は奪わない
      if (isEditableTarget(e.target)) return
      // 設定オーバーレイなど外側の UI が入力を止めている間は戦闘のキー操作を無視する
      if (this.opts.isInputSuspended?.()) return
      // 候補窓が開いている間は、キーを窓の操作に使う（コマンドの決定には使わない）
      if (this.menuStack.length > 0) {
        this.bt?.screenInput('key', e.key)
        this.handleMenuKey(e)
        return
      }
      // grid（#806）は候補窓のキー操作だけ受ける。コマンドの矢印キー決定は cross のとき
      if (this.commandLayout !== 'cross') return
      const id = crossKeyToCommandId(e.key, this.opts.commands)
      if (!id) return
      this.bt?.screenInput('key', e.key)
      // cross が有効な間は、コマンドを選べない局面でもページのスクロールを止める
      e.preventDefault()
      if (e.repeat) return
      // 戦闘開始時に押されていたキーは、一度離されるまで無視する
      if (isHeldKeyBlocked(this.heldKeys, e.key)) return
      if (!this.isCommandEnabled(id)) return
      this.handleCommand(id)
    }
    this.keyUpListener = (e: KeyboardEvent) => {
      this.heldKeys.delete(e.key)
    }
    globalThis.addEventListener('keydown', this.keyListener)
    globalThis.addEventListener('keyup', this.keyUpListener)
    // ウィンドウがフォーカスを失うと keyup が届かないので、押下状態を捨てる
    this.blurListener = () => this.heldKeys.clear()
    globalThis.addEventListener('blur', this.blurListener)
  }

  private detachCrossKeys(): void {
    if (this.keyListener) globalThis.removeEventListener('keydown', this.keyListener)
    if (this.keyUpListener) globalThis.removeEventListener('keyup', this.keyUpListener)
    if (this.blurListener) globalThis.removeEventListener('blur', this.blurListener)
    this.keyListener = null
    this.keyUpListener = null
    this.blurListener = null
  }

  private buildLogLines(): void {
    this.setLogLineCount(LOG_VISIBLE_LINES)
  }

  /** ログ行テキストの数を n に揃える（足りなければ作り、余れば破棄する） */
  private setLogLineCount(n: number): void {
    while (this.logLines.length < n) {
      const text = new PixiText({ text: '', style: this.themedStyle(TEXT_STYLE_LOG) })
      this.logLines.push(text)
      this.addChild(text)
    }
    while (this.logLines.length > n) {
      this.logLines.pop()?.destroy()
    }
    this.visibleLogLines = n
  }

  /**
   * ff-blue のとき文字スタイルに黒い影を足す (#744)。dark も含め常に clone する:
   * 共有 TextStyle（モジュール定数）を直接使うと、fill の書き換えが他のテキストや次の BattleScreen に漏れる（汚染）ため。
   */
  private themedStyle(base: TextStyle): TextStyle {
    const style = base.clone()
    if (this.windowStyle === 'ff-blue') style.dropShadow = { ...FF_BLUE_TEXT_SHADOW }
    return style
  }

  /**
   * パネル 1 枚を描く (#744)。dark は従来の半透明黒の角丸矩形。ff-blue は帯状グラデーション（横縞の rect を
   * 上から積む）を、同じ角丸矩形の mask で切り抜き、その上に同形の白枠を重ねる。寸法・半径・枠線はどちらも同じ。
   * ff-blue の g は Container で、子 [帯, mask, 枠] を持つ（枠を mask の外に置くのは、枠の外側半分が切れないようにするため）。
   * 子は makePanel が 1 組だけ作って使い回す（再描画で mask が積み増されない）。
   * `gap` を渡すと上辺の枠線だけをその範囲で切る (#1226。窓の題名の置き場。背景・帯・窓の大きさは変えない)。
   */
  private drawPanel(
    container: Container,
    x: number,
    y: number,
    w: number,
    h: number,
    opaque = false,
    gap?: PanelGap | null
  ): void {
    const parts = this.ffBlueParts.get(container)
    if (parts) {
      parts.mask.clear().roundRect(x, y, w, h, PANEL_RADIUS).fill({ color: 0xffffff })
      parts.bands.clear()
      for (const band of computeBands(h)) {
        parts.bands
          .rect(x, y + band.y, w, band.h)
          .fill({ color: band.color, alpha: opaque ? 1 : FF_BLUE_PANEL_ALPHA })
      }
      parts.frame.clear()
      this.strokePanelFrame(parts.frame, x, y, w, h, gap)
      return
    }
    const g = container as Graphics
    g.clear()
    g.roundRect(x, y, w, h, PANEL_RADIUS).fill({
      color: PANEL_BG,
      alpha: opaque ? 1 : PANEL_BG_ALPHA,
    })
    this.strokePanelFrame(g, x, y, w, h, gap)
  }

  /** 窓の枠線。`gap` があれば上辺をその範囲で切った開いた線で、無ければ従来の閉じた角丸矩形 */
  private strokePanelFrame(
    g: Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    gap?: PanelGap | null
  ): void {
    const r = PANEL_RADIUS
    // 切れ目は角にかからない範囲へ収める
    const x0 = gap ? Math.max(x + r, gap.x0) : 0
    const x1 = gap ? Math.min(x + w - r, gap.x1) : 0
    if (!gap || x1 <= x0) {
      g.roundRect(x, y, w, h, r).stroke({ color: PANEL_STROKE, width: 2 })
      return
    }
    g.moveTo(x1, y)
      .lineTo(x + w - r, y)
      .arcTo(x + w, y, x + w, y + r, r)
      .lineTo(x + w, y + h - r)
      .arcTo(x + w, y + h, x + w - r, y + h, r)
      .lineTo(x + r, y + h)
      .arcTo(x, y + h, x, y + h - r, r)
      .lineTo(x, y + r)
      .arcTo(x, y, x + r, y, r)
      .lineTo(x0, y)
      .stroke({ color: PANEL_STROKE, width: 2 })
  }

  /** パネルの入れ物を作る。dark は Graphics、ff-blue は描画順 帯 → 枠（mask は描画されない）の子を持つ Container */
  private makePanel(): Container {
    if (this.windowStyle !== 'ff-blue') return new Graphics()
    const container = new Container()
    const bands = new Graphics()
    const mask = new Graphics()
    const frame = new Graphics()
    bands.mask = mask
    container.addChild(bands, mask, frame)
    this.ffBlueParts.set(container, { bands, mask, frame })
    return container
  }

  private layout(): void {
    const W = this.screenWidth
    const H = this.screenHeight
    const panelW = W - STAGE_PADDING * 2

    // 背景画像が読み込めていれば cover で敷き、暗くする半透明黒は使わない (#736)
    if (this.backgroundSprite) {
      const tex = this.backgroundSprite.texture
      const fit = computeCoverFit(tex.width, tex.height, W, H)
      this.backgroundSprite.position.set(fit.x, fit.y)
      this.backgroundSprite.width = fit.width
      this.backgroundSprite.height = fit.height
      this.layoutBackgroundDof(this.backgroundSprite, W, H)
      this.dim.clear()
    } else {
      // フィールド全体を暗くする半透明黒
      this.dim.clear().rect(0, 0, W, H).fill({ color: 0x000000, alpha: BG_DIM_ALPHA })
    }

    if (this.layoutMode === 'side') {
      this.layoutSide()
      return
    }

    // 敵スプライト領域: 上半分の中央。スプライトは未実装、名前と HP テキストだけ
    this.enemyNameText.anchor.set(0.5, 0)
    this.enemyNameText.x = W / 2
    this.enemyNameText.y = H * 0.15
    this.enemyHpText.anchor.set(0.5, 0)
    this.enemyHpText.x = W / 2
    this.enemyHpText.y = H * 0.15 + NAME_FONT_SIZE + 8

    // 縦積み構成: 下から ログ → コマンド → HP/MP の 3 段。
    // 9:16 縦長スマホ (W=360 程度) でもコマンドが画面幅をはみ出さない構造。
    const logY = H - LOG_HEIGHT - STAGE_PADDING
    const commandY = logY - PANEL_GAP - COMMAND_HEIGHT
    const statsY = commandY - PANEL_GAP - STATS_HEIGHT

    // HP/MP パネル
    this.drawPanel(this.statsPanel, STAGE_PADDING, statsY, panelW, STATS_HEIGHT)
    this.heroStatsText.x = STAGE_PADDING + 12
    this.heroStatsText.y = statsY + (STATS_HEIGHT - HP_FONT_SIZE) / 2
    if (this.atbBars.length > 0) {
      // 名前（heroStatsText）を ▶ のぶん右へ寄せ（余裕があれば最大 8px まで）、▶ と名前の隙間は side と同じ（sideStatusMarkerX）
      this.heroStatsText.x = STAGE_PADDING + frontStatsLeftPadding(panelW - 24, true)
      // 棒はパネルの下端に、左端を名前にそろえ、右は文字余白ぶん内側まで（文字の下に置くので重ならない）
      this.atbBarRects = [
        {
          x: this.heroStatsText.x,
          y: statsY + STATS_HEIGHT - ATB_BAR_HEIGHT - 1,
          w: Math.max(0, STAGE_PADDING + panelW - 12 - this.heroStatsText.x),
          h: ATB_BAR_HEIGHT,
        },
      ]
      const m = this.atbMarkers[0]
      m.x = sideStatusMarkerX(this.heroStatsText.x)
      m.y = statsY + (STATS_HEIGHT - SIDE_STATUS_MARKER_FONT_SIZE) / 2
      this.drawAtbBars()
    }

    // コマンドパネル（4 コマンドを画面幅で均等割）
    this.commandRect = { x: STAGE_PADDING, y: commandY, w: panelW, h: COMMAND_HEIGHT }
    this.drawCommandPanel()
    // commands.length は固定 4。万一 0 になっても div by zero しないよう max(1) でガード
    const cmdW = panelW / Math.max(1, this.commands.length)
    for (let i = 0; i < this.commands.length; i++) {
      const node = this.commands[i]
      const cellX = STAGE_PADDING + i * cmdW
      node.hit.hitArea = new Rectangle(cellX, commandY, cmdW, COMMAND_HEIGHT)
      node.text.anchor.set(0.5, 0.5)
      node.text.x = cellX + cmdW / 2
      node.text.y = commandY + COMMAND_HEIGHT / 2
    }

    // ログパネル（画面最下部）
    this.drawPanel(this.logPanel, STAGE_PADDING, logY, panelW, LOG_HEIGHT)
    for (let i = 0; i < this.logLines.length; i++) {
      const text = this.logLines[i]
      text.x = STAGE_PADDING + 12
      text.y = logY + 8 + i * (LOG_FONT_SIZE + 4)
    }
  }

  /**
   * 敵グリッド (#839 段4): 敵を戦闘開始時に 1 回だけ配置する（入力は enemies の index 順の `layout`。無ければ 1x1・倍率 1・自動配置）。
   * 結果は BattleScreen が保持し、GameState には足さない（ADR 0002）。置けなかった敵は null（描かない）で警告を出す（ランタイムの保険。通常は読み込み時に群が検証される）
   */
  private placeEnemyFootprints(enemies: readonly BattleEntity[]): (EnemyFootprint | null)[] {
    const grid = this.opts.enemyGrid
    if (!grid) return enemies.map(() => null)
    const result = placeEnemies(
      grid,
      enemies.map((e): { w: number; h: number; at?: GridCell } => ({
        w: e.layout?.w ?? 1,
        h: e.layout?.h ?? 1,
        ...(e.layout?.at ? { at: e.layout.at } : {}),
      }))
    )
    for (const err of result.errors) {
      console.warn(
        `[BattleScreen] 敵グリッドに置けない敵を描きません: ${enemies[err.index]?.name ?? err.index} (${err.kind})`
      )
    }
    return result.cells.map((cell, i) =>
      cell
        ? {
            col: cell.col,
            row: cell.row,
            w: enemies[i].layout?.w ?? 1,
            h: enemies[i].layout?.h ?? 1,
            scale: enemies[i].layout?.scale ?? 1,
          }
        : null
    )
  }

  /** サイドビューの配置 (#736)。座標は battleLayout.ts の純粋関数が正本 */
  private layoutSide(): void {
    const s = this.engine.getState()
    const L = computeSideBattleLayout({
      width: this.screenWidth,
      height: this.screenHeight,
      partyCount: s.party.length,
      enemyCount: s.enemies.length,
      commandCount: this.commands.length,
      commandLayout: this.commandLayout,
      partyRows: s.party.map((p) => p.row),
      // 敵の立ち絵の縦横比 (#760)。未読み込み・色四角は undefined（正方形扱い）
      enemyAspects: this.enemyViews.map((v) => this.layoutAspect(v)),
      depth: this.opts.depth,
      enemyList: this.enemyListEnabled,
      // アクスタの板（枠の外へ広がる）を含めて、隣の板と重ならない列ピッチ・窓との重なりが許容量以内になるよう配置する (#838)
      enemyAcrylic: this.acrylicParams,
      partyAcrylic: this.acrylicParams,
      // 敵グリッド (#839 段4): 有効なときだけグリッド配置（enemyAspects / enemyAcrylic の窓フィットは使われない）
      ...(this.opts.enemyGrid && this.enemyFootprints
        ? { enemyGrid: this.opts.enemyGrid, enemyFootprints: this.enemyFootprints }
        : {}),
      // 窓との重なり許容量・敵の表示倍率は、グリッドの有無と無関係に効く (#1178。設定同士は直交)
      enemyWindowOverlap: this.opts.enemyWindowOverlap,
      ...(this.opts.enemyGridAlign ? { enemyGridAlign: this.opts.enemyGridAlign } : {}),
      ...(this.opts.enemyGridExtent ? { enemyGridExtent: this.opts.enemyGridExtent } : {}),
      ...(this.opts.enemyWindowOverlapBottom !== undefined
        ? { enemyWindowOverlapBottom: this.opts.enemyWindowOverlapBottom }
        : {}),
      ...(this.opts.partyLayout ? { partyLayout: this.opts.partyLayout } : {}),
      enemyScales: s.enemies.map((e) => e.layout?.scale),
      // メッセージ窓の行数は演出方式だけで決まる (#1178): ff は言葉 1 件だけなので 1 行。dq は敵の数で可変（グリッドは無関係）
      ...(this.presentation === 'ff' ? { messageLines: 1 } : {}),
    })
    const panel = (r: { x: number; y: number; w: number; h: number }, g: Container) =>
      this.drawPanel(g, r.x, r.y, r.w, r.h)
    const slotRect = (sl: SpriteSlot) => ({ x: sl.x, y: sl.y, w: sl.width, h: sl.size })
    this.menuGeometry = {
      width: this.screenWidth,
      height: this.screenHeight,
      command: L.command,
      top: L.log.y + L.log.h + SIDE_GAP,
      // 敵グリッド (#839 段4): 対象選択の手は、倍率で縮めた絵の箱（slot.box）基準。占有矩形のままだと倍率<1の敵で絵からずれる
      enemySlots: L.enemies.map((sl) =>
        isEnemyGridSlot(sl) ? { x: sl.box.x, y: sl.box.y, w: sl.box.w, h: sl.box.h } : slotRect(sl)
      ),
      partySlots: L.party.map(slotRect),
      // 対象選択の出し方 (#1189)。ff は敵の手も左から右向き
      ...(this.targetCursor === 'ff' ? { targetCursor: 'ff' as const } : {}),
      // 入り切らない名前の扱い (#1183)。ellipsis（既定）のときは足さず、従来と同じ形のまま
      ...(marqueeAppliesTo(this.textOverflow, 'menu') ? { textOverflow: 'scroll' as const } : {}),
    }

    // ログ帯（上）
    panel(L.log, this.logPanel)
    this.setLogLineCount(L.logLines)
    for (let i = 0; i < this.logLines.length; i++) {
      const text = this.logLines[i]
      text.x = L.log.x + 12
      text.y = L.log.y + 8 + i * SIDE_LOG_LINE_HEIGHT
      // ff（FF 式）ではログ行を使わない。窓には言葉だけを中央寄せで出す (#745)
      if (this.presentation === 'ff') text.visible = false
    }
    this.messageRect = { x: L.log.x, y: L.log.y, w: L.log.w, h: L.log.h }
    this.summonFloorY = Math.min(L.command.y, L.status.y)

    // 敵名ウィンドウ (#954)。置けたときだけ出し、足元ラベルは placeEntityView が隠す
    this.enemyListRect = L.enemyList
    this.enemyListPanel.visible = L.enemyList !== null
    if (L.enemyList) panel(L.enemyList, this.enemyListPanel)

    // 敵・味方スプライト
    for (let i = 0; i < this.enemyViews.length; i++) {
      this.placeEntityView(this.enemyViews[i], L.enemies[i])
    }
    for (let i = 0; i < this.partyViews.length; i++) {
      this.placeEntityView(this.partyViews[i], L.party[i])
    }
    // 奥行き (#747): 床の基準 y の昇順（奥→手前）で重ねる。平面のときは従来どおり挿入順
    if (this.sideStage) {
      // 敵グリッド (#839 段4): 奥行きオフでも、floor 昇順・同じなら列昇順（enemyDrawOrder）で重ねる。同順位の微小な加算で列順を表す
      const gridOrder = this.enemyFootprints ? enemyDrawOrder(L.enemies) : null
      this.sideStage.sortableChildren = L.depthActive || gridOrder !== null
      this.enemyViews.forEach((v, i) => {
        if (gridOrder) v.container.zIndex = (L.enemies[i]?.floor ?? 0) + gridOrder.indexOf(i) * 1e-6
        else v.container.zIndex = L.depthActive ? (L.enemies[i]?.floor ?? 0) : 0
      })
      this.partyViews.forEach((v, i) => {
        // グリッドで奥行きオフのときも、味方は従来どおり敵より手前（敵は floor を zIndex に持つため大きい値にする）
        v.container.zIndex = L.depthActive ? (L.party[i]?.floor ?? 0) : gridOrder ? 1e9 : 0
      })
    }
    // 前景レイヤー (#747)
    if (this.foregroundSprite) {
      const tex = this.foregroundSprite.texture
      const fit = computeCoverFit(tex.width, tex.height, this.screenWidth, this.screenHeight)
      this.foregroundSprite.position.set(fit.x, fit.y)
      this.foregroundSprite.width = fit.width
      this.foregroundSprite.height = fit.height
    }

    // 下パネル: コマンド（左）
    this.commandRect = { x: L.command.x, y: L.command.y, w: L.command.w, h: L.command.h }
    this.drawCommandPanel()
    // 全コマンド共通で、いちばん狭いセルに最長ラベルが収まるフォントサイズにする
    const minCellW = L.commandCells.reduce((m, c) => Math.min(m, c.w), Infinity)
    const cmdFont = fitCommandFontSize(
      minCellW,
      this.commands.map((c) => c.text.text),
      COMMAND_FONT_SIZE,
      SIDE_COMMAND_TEXT_PADDING
    )
    for (let i = 0; i < this.commands.length; i++) {
      const cell = L.commandCells[i]
      const node = this.commands[i]
      node.hit.hitArea = new Rectangle(cell.x, cell.y, cell.w, cell.h)
      node.text.style.fontSize = cmdFont
      node.text.anchor.set(0.5, 0.5)
      node.text.x = cell.x + cell.w / 2
      node.text.y = cell.y + cell.h / 2
    }

    // 下パネル: 味方 HP/MP（右）
    panel(L.status, this.statsPanel)
    // 列（名前 / HP / MP / ゲージ）は味方全員で共通。列の左端（数値は右端）がそろう (#745)
    const party = this.engine.getState().party
    const cols = computeStatusColumns({
      x: L.status.x,
      width: L.status.w,
      maxHp: party.reduce((m, p) => Math.max(m, p.maxHp), 0),
      maxMp: party.reduce((m, p) => Math.max(m, p.maxMp), 0),
      compact: L.statusCompact,
      atb: this.atbBars.length > 0,
      // 名前列は、いちばん長い名前＋宣言された状態名の最悪ぶん。ATB のゲージは残り幅いっぱい (#1173)
      nameWidth:
        party.reduce((m, p) => Math.max(m, estimateTextWidth(p.name, SIDE_STATUS_FONT_SIZE)), 0) +
        statusTagRoomWidth(Object.values(this.engine.getStatusRules()).map((r) => r.name)),
    })
    this.sideStatusColumns = cols
    // 候補窓の右端は HP 列の左で止める（HP の数字を途中で切らない）
    if (this.menuGeometry) this.menuGeometry = { ...this.menuGeometry, avoidX: cols.hp.x - 2 }
    for (let i = 0; i < this.statusTexts.length; i++) {
      const row = L.statusRows[i]
      const y = row.y + (row.h - SIDE_STATUS_FONT_SIZE) / 2
      this.statusTexts[i].x = cols.name.x
      this.statusTexts[i].y = y
      const place = (
        col: typeof cols.hp | null,
        label: PixiText,
        cur: PixiText,
        slash: PixiText,
        max: PixiText
      ): void => {
        label.x = col?.x ?? 0
        cur.x = col?.curRight ?? 0
        // 「/」は現在値の右端に接して左寄せ（実フォントの桁幅の誤差で隙間があかない）。最大値は列の右端に右寄せ (#1173)
        slash.x = col?.curRight ?? 0
        max.x = col?.maxRight ?? 0
        label.y = cur.y = slash.y = max.y = y
      }
      place(
        cols.hp,
        this.statusHpLabels[i],
        this.statusHpTexts[i],
        this.statusHpSlashes[i],
        this.statusHpMaxes[i]
      )
      place(
        cols.mp,
        this.statusMpLabels[i],
        this.statusMpTexts[i],
        this.statusMpSlashes[i],
        this.statusMpMaxes[i]
      )
    }
    if (this.atbBars.length > 0 && cols.gauge) {
      // ATB ゲージは名前・HP/MP の列を除いた行の残り幅いっぱいに置く (#1173)。文字の列は ATB off と同じ処理で、ゲージのぶんだけ名前列が狭くなる
      const g = cols.gauge
      this.atbBarRects = L.statusRows.map((row) => ({
        x: g.x,
        y: row.y + (row.h - SIDE_STATUS_GAUGE_HEIGHT) / 2,
        w: g.w,
        h: SIDE_STATUS_GAUGE_HEIGHT,
      }))
      L.statusRows.forEach((row, i) => {
        const m = this.atbMarkers[i]
        if (!m) return
        m.x = sideStatusMarkerX(cols.name.x)
        m.y = row.y + (row.h - SIDE_STATUS_MARKER_FONT_SIZE) / 2
      })
      this.drawAtbBars()
    }
    this.sideLabelWidths = L.enemies.map((e) => e.label?.w ?? 0)
    this.refreshEnemyList()
    if (this.presentation === 'ff') {
      this.updateMessageWindow()
      this.applyMotionFrame()
    }
  }

  /**
   * 枠の配置に使う立ち絵の縦横比。ポーズ差し替えで texture が変わっても枠の配置が動かないよう、
   * 1 枚絵（基本の絵）の比で固定する (#745)。未読み込み・色四角は undefined
   */
  private layoutAspect(v: EntityView): number | undefined {
    const tex = v.baseVisual?.texture ?? v.sprite?.texture
    return tex && tex.height > 0 ? tex.width / tex.height : undefined
  }

  /**
   * ポーズの絵の置き場所 (#745)。基本の絵を枠に収めた矩形 `baseRect` の縮尺（基本の絵 1px あたり何px か）を、
   * どのポーズでも同じに使い、足元（下端中央）を基本の絵に揃える。幅が違うポーズ（横広の slash など）も
   * 枠に収め直さず、はみ出しは許容する（クリップしない）。基本の絵そのものなら `baseRect` と同じ矩形を返す。
   */
  private poseRectOnBase(
    baseRect: { x: number; y: number; width: number; height: number },
    baseTex: Texture,
    tex: Texture
  ): { x: number; y: number; width: number; height: number } {
    if (tex === baseTex || baseTex.width <= 0 || baseTex.height <= 0) return baseRect
    const k = baseRect.width / baseTex.width
    const width = tex.width * k
    const height = tex.height * k
    return {
      x: baseRect.x + baseRect.width / 2 - width / 2,
      y: baseRect.y + baseRect.height - height,
      width,
      height,
    }
  }

  private placeEntityView(view: EntityView, slot: SpriteSlot | undefined): void {
    if (!slot) return
    view.slotRef = slot
    // 敵グリッド (#839 段4): 絵・箱は占有矩形を倍率で縮めた slot.box に収める（足元中央）。被ダメ数字の高さは描いた絵の矩形、対象選択は slot.box 基準
    const gridBox = isEnemyGridSlot(slot) ? slot.box : null
    const size = slot.size
    const fx = gridBox ? gridBox.x : slot.x
    const fy = gridBox ? gridBox.y : slot.y
    const fw = gridBox ? gridBox.w : slot.width
    const fh = gridBox ? gridBox.h : size
    // 味方 (#760) は縦長の枠（width < size）。acrylic は正方形 size の中央に置くので、container を左へ寄せて枠の中央に合わせる
    // 横長の敵 (#760) は枠の幅が高さより大きいので、正方形はその幅（長辺）にして下端を枠の下端に揃える
    const acrylic = !!(this.acrylicParams && view.acrylicBack && view.sprite)
    let box = acrylic ? Math.max(size, slot.width) : size
    if (acrylic && gridBox && view.sprite) {
      // グリッド: 板(pad)・台座・影が占有領域の内側に収まる最大の正方形（足元中央）。2x1 のような横長でも高さ h·cell を超えない (§3.6)
      const tex = view.baseVisual?.texture ?? view.sprite.texture
      box = computeAcrylicBoxSize(
        gridBox,
        tex.height > 0 ? tex.width / tex.height : undefined,
        this.acrylicParams as AcrylicParams
      )
    } else if (gridBox && !acrylic) {
      box = fh
    }
    // 味方の枠は固定の基準縦横比 (#813)。枠より横に広い絵は、アクリルの正方形ごと縮めて枠の幅に収める（足元中央は不変）
    // 縦長の絵（a<=1）は箱の幅いっぱいまで使えるので縮めない。a>1 のとき箱の幅は a でなく 1 を基準にする
    const isParty = this.partyViews.includes(view)
    if (acrylic && isParty && view.sprite) {
      const tex = view.baseVisual?.texture ?? view.sprite.texture
      const a = tex.height > 0 ? tex.width / tex.height : 0
      if (a > 0) box = Math.min(box, slot.width / Math.min(1, a))
    }
    view.baseX = acrylic ? fx - (box - fw) / 2 : fx
    view.baseY = acrylic ? fy + fh - box : fy
    view.unit = gridBox ? fh : size
    view.anchorX = slot.x + slot.width / 2
    // ダメージ数字の出る高さ: 既定は枠（グリッド敵は倍率で縮めた箱）の上端から 35%。味方は配置後に、実際の絵の矩形の上端から 35% へ置き直す（下）
    view.anchorY = fy + fh * 0.35
    view.container.pivot.set(0, 0)
    view.container.rotation = 0
    view.container.position.set(view.baseX, view.baseY)
    const fb = computeFallbackRect(box)
    const fbX = acrylic ? fb.x : size > 0 ? fw * (fb.x / fh) : 0
    const fbW = acrylic ? fb.w : size > 0 ? fw * (fb.w / fh) : 0
    view.fallback.clear().rect(fbX, fb.y, fbW, fb.h).fill(view.color)
    // ▼ の基準（絵の中央 x と上端 y）。絵が読み込めたら基本の絵の矩形に置き換える
    let head = { cx: fbX + fbW / 2, top: fb.y }
    if (view.sprite) {
      if (this.acrylicParams && view.acrylicBack) {
        head = this.placeAcrylic(view, box) ?? head
        if (isParty || gridBox)
          view.anchorY = view.baseY + view.sprite.y + view.sprite.height * 0.35
      } else {
        // 縮尺は基本の絵を枠に収めたときのものを全ポーズで共通に使い、足元（下端中央）を基本の絵に揃える (#745)
        const baseTex = view.baseVisual?.texture ?? view.sprite.texture
        const fit = computeContainFitRect(baseTex.width, baseTex.height, fw, fh)
        const r = this.poseRectOnBase(fit, baseTex, view.sprite.texture)
        view.sprite.position.set(r.x, r.y)
        view.sprite.width = r.width
        view.sprite.height = r.height
        head = { cx: fit.x + fit.width / 2, top: fit.y }
        if (isParty || gridBox) view.anchorY = fy + fit.y + fit.height * 0.35
      }
      view.fallback.visible = false
    }
    if (view.label) {
      // ラベル位置は純粋関数が返す矩形（画面絶対）。縮尺・位置の追従は slot に含まれる。置けない枠では隠す
      view.label.visible = !!slot.label && this.enemyListRect === null
      if (slot.label) {
        view.labelBaseX = slot.label.x + slot.label.w / 2
        view.labelBaseY = slot.label.y
        view.label.x = view.labelBaseX
        view.label.y = view.labelBaseY
      }
    }
    this.layoutSelectMark(view, head)
    this.updateWeapon(view)
  }

  /**
   * 「選択中」の印 ▼ を、絵の頭上・中央に置く (#805)。container の子なので座標は container 基準。
   * 位置はポーズの絵でなく基本の絵の矩形（head）に固定するので、ポーズ差し替えで上下しない。
   * 三角の形・大きさは純粋関数 computeSelectMarkTriangle（枠の一辺に比例＝画面スケールに追従）
   */
  private layoutSelectMark(view: EntityView, head: { cx: number; top: number }): void {
    // 上のログ窓（画面基準）の下端＋隙間を container 座標へ。窓の下に隠れないよう印を下げる
    const minTop = this.messageRect.y + this.messageRect.h + SELECT_MARK_LOG_GAP - view.baseY
    const tex = this.markTexture
    const rect =
      tex && this.opts.uiImages
        ? computeSelectMarkImageRect(
            head.cx,
            head.top,
            view.unit,
            tex.width,
            tex.height,
            this.opts.uiImages.markScale,
            minTop
          )
        : null
    if (rect && tex) {
      // 円錐の画像 (#1087)。三角は空にして、位置は三角と同じ規則（computeSelectMarkImageRect）
      view.selectMark.clear()
      if (!view.selectMarkImage) {
        view.selectMarkImage = new Sprite(tex)
        view.selectMarkImage.visible = view.selectMark.visible
        view.container.addChild(view.selectMarkImage)
      }
      view.selectMarkImage.texture = tex
      view.selectMarkImage.position.set(rect.x, rect.y)
      view.selectMarkImage.width = rect.w
      view.selectMarkImage.height = rect.h
      return
    }
    if (view.selectMarkImage) view.selectMarkImage.visible = false
    view.selectMark
      .clear()
      .poly(computeSelectMarkTriangle(head.cx, head.top, view.unit, minTop))
      .fill(SELECT_MARK_FILL)
      .stroke({ color: SELECT_MARK_OUTLINE, width: 1 })
  }

  /**
   * 「選択中」の印 ▼ の出し入れ (#805)。出す者の規則は純粋関数 selectMarkTargets（新しい状態は持たない）。
   * 対象選択窓が開いている間は対象だけ、そうでなければ ATB の番の味方
   */
  private updateSelectMarks(): void {
    if (this.partyViews.length === 0 && this.enemyViews.length === 0) return
    const s = this.engine.getState()
    const w = this.menuStack[this.menuStack.length - 1]
    const ctx = w?.type === 'target' ? this.menuContext() : null
    // ff (#1189): 対象は手だけで指し（対象に ▼ を出さない）、番の味方の ▼ は対象選択の間も出したまま（FF ピクセルリマスターと同じ）
    const marks =
      ctx && !showsTargetSelectMark(this.targetCursor)
        ? selectMarkTargets(s.party, s.enemies, this.actorIndex(), undefined)
        : selectMarkTargets(
            s.party,
            s.enemies,
            ctx ? ctx.actorIndex : this.actorIndex(),
            ctx ? w : undefined
          )
    const show = (v: EntityView, on: boolean): void => {
      v.selectMark.visible = on
      if (v.selectMarkImage) v.selectMarkImage.visible = on
    }
    this.partyViews.forEach((v, i) => show(v, marks.party[i] ?? false))
    this.enemyViews.forEach((v, i) => show(v, marks.enemy[i] ?? false))
  }

  /**
   * acrylic のスプライト 1 体を配置する (#737・#760)。幾何は純粋関数 computeAcrylicGeometry が正本で、
   * ここは結果を各パーツへ反映するだけ。
   * - スプライト: 幾何どおりの位置・大きさ。
   * - 台座・影: 共有テクスチャ（無ければ acrylicBack の Graphics）。台座の側面の厚みは幾何が下に予約済み。
   * - 板: スプライトと同じ倍率（作業解像度ぶんを掛けて）で、pad ぶん外へ広げて敷く。台座のスリットの高さ
   *   （computeSlitY）で水平に切る mask（板の兄弟 Graphics）を更新する。
   * - 地面の影: shadowLayer（画面基準）に、足元を基点とした変形（computeShadowTransform）で敷く。
   * スプライト本体と台座・影は slot 枠の内側に収まる。板は余白+線ぶん（pad）だけ枠の外へ広がる。
   * `size` は正方形の一辺（横長の敵は枠の長辺）。
   */
  private placeAcrylic(view: EntityView, size: number): { cx: number; top: number } | undefined {
    const params = this.acrylicParams
    const sprite = view.sprite
    const back = view.acrylicBack
    if (!params || !sprite || !back) return
    // 幾何（台座・影・縮尺）は基本の絵で決め、ポーズの絵は同じ縮尺で足元を揃えて置く (#745)
    const baseTex = view.baseVisual?.texture ?? sprite.texture
    const g0 = computeAcrylicGeometry(baseTex.width, baseTex.height, size, params)
    const g = { ...g0, sprite: this.poseRectOnBase(g0.sprite, baseTex, sprite.texture) }
    sprite.position.set(g.sprite.x, g.sprite.y)
    sprite.width = g.sprite.width
    sprite.height = g.sprite.height
    const laid = layoutAcrylicParts(view, params, g, sprite.texture.width)
    const shadow = view.acrylicShadow
    if (shadow && laid) {
      // 基準位置はモーションのずれを足す前の値（container.x は動いていることがある）。ずれは applyMotionFrame が足す (#745)。座標は shadowLayer（= 画面）基準
      view.shadowBaseX = view.baseX + laid.foot.x
      view.shadowBaseY = view.baseY + laid.foot.y
      shadow.position.set(view.shadowBaseX, view.shadowBaseY)
    }
    // 画像のある枠だけ台座・影を出す（読み込み前・失敗時は色四角のまま）
    back.visible = true
    // ▼ の基準: 基本の絵の矩形（g0）。板が出ているときは板の外へ広がるぶん（pad）だけ上端を上げる。ポーズの絵では動かさない (#805)
    const k0 = baseTex.width > 0 ? g0.sprite.width / baseTex.width : 0
    const platePad = view.acrylicPlate?.visible
      ? view.acrylicPlatePad * k0 * view.acrylicPlateScale
      : 0
    return { cx: g0.sprite.x + g0.sprite.width / 2, top: g0.sprite.y - platePad }
  }

  /** 横スクロールの時計を進めて、候補窓と本画面の Text を動かす (#1183) */
  private tickMarquee(deltaMS: number): void {
    this.marqueeClock.advance(deltaMS)
    this.marqueeClock.retain(new Set([...this.marquees.values()].map((m) => m.key)))
    this.menuLayer?.tickMarquee(deltaMS)
    this.applyMarquees()
  }

  /** Text の横スクロールを解除する（マスクを外して壊す） (#1183) */
  private dropTextMarquee(t: PixiText): void {
    const prev = this.marquees.get(t)
    if (!prev) return
    t.mask = null
    prev.mask.destroy()
    this.marquees.delete(t)
  }

  private applyMarquees(): void {
    const timing = marqueeTimingOf(this.motionTiming)
    for (const m of this.marquees.values()) {
      m.text.x = m.left - sampleMarquee(this.marqueeClock.elapsedOf(m.key), m.overflow, timing)
    }
  }

  private measuredTextWidth(t: PixiText): number {
    const est = estimateTextWidth(t.text, Number(t.style.fontSize) || SIDE_STATUS_FONT_SIZE)
    // マスク付きの Text は width がマスクで切られる（Pixi 8）ので、測る間だけ外す
    const mask = t.mask
    t.mask = null
    try {
      const w = t.width
      return Number.isFinite(w) ? Math.max(est, w) : est
    } catch {
      return est
    } finally {
      t.mask = mask
    }
  }

  /**
   * Text を `clip` の幅でクリップして横スクロールさせる、または解除する (#1183)。`textOverflow` が scroll で、文字が `clip.w` に
   * 入り切らないときだけスクロールし、入るなら（または scroll でなければ）マスクを外して動かさない。
   * `id` は持ち主を決める（文字列が変わると先頭から流れ直す）
   */
  private setTextMarquee(
    t: PixiText,
    id: string,
    clip: { x: number; y: number; w: number; h: number }
  ): void {
    const prev = this.marquees.get(t)
    if (!marqueeAppliesTo(this.textOverflow, id.split(':')[0])) {
      this.dropTextMarquee(t)
      return
    }
    const overflow = marqueeOverflowPx(this.measuredTextWidth(t), clip.w)
    if (overflow <= 0) {
      this.dropTextMarquee(t)
      return
    }
    const mask = prev?.mask ?? new Graphics()
    mask.clear()
    mask.rect(clip.x, clip.y, clip.w, clip.h).fill(0xffffff)
    mask.eventMode = 'none'
    if (!prev) {
      // マスクは Text と同じ親に置く（座標系をそろえる）
      ;(t.parent ?? this).addChild(mask)
      t.mask = mask
    }
    const key = `${id}|${t.text}`
    this.marquees.set(t, { text: t, mask, key, left: clip.x, overflow })
    this.marqueeClock.elapsedOf(key)
    this.applyMarquees()
  }

  /**
   * 敵名ウィンドウの行を作り直す (#954)。ff は命中の瞬間まで古い HP を見せる（shownHp）ので、名前の個数が減るのも命中の瞬間。
   * 行の Text は使い回し、窓に収まる行数・文字サイズ・幅は純粋関数（battleEnemyList.ts）が決める。
   */
  private refreshEnemyList(): void {
    const rect = this.enemyListRect
    if (this.menuGeometry) delete this.menuGeometry.enemyListRows
    if (!rect) {
      for (const t of this.enemyListTexts) t.visible = false
      return
    }
    const s = this.engine.getState()
    const rows = aggregateEnemyList(
      s.enemies.map((e, i) => ({
        name: e.name,
        hp: this.shownHp('enemy', i, e.hp),
        status: this.statusLabelsOf('enemy', i, e),
      }))
    )
    const fit = fitEnemyListFont(rows.length, rect.h, { rows, windowWidth: rect.w })
    const lines = enemyListLines(
      rows,
      fit,
      rect.w,
      marqueeAppliesTo(this.textOverflow, 'enemyList') ? 'scroll' : 'ellipsis'
    )
    // 1 行目の文字の高さを status 窓の 1 行目にそろえる（#954 後続）
    const top = enemyListTextTop(rect.h, fit)
    while (this.enemyListTexts.length < fit.visibleRows) {
      const t = new PixiText({
        text: '',
        style: this.themedStyle(
          new TextStyle({
            fontFamily: "'Noto Sans JP', sans-serif",
            fontSize: ENEMY_LIST_MAX_FONT,
            fill: TEXT_COLOR,
          })
        ),
      })
      this.enemyListTexts.push(t)
      this.addChild(t)
      // 候補窓は常に最前面（新しい Text に追い越されない）
      if (this.menuLayer) this.addChild(this.menuLayer)
    }
    this.enemyListTexts.forEach((t, i) => {
      const row = rows[i]
      if (!row || i >= fit.visibleRows) {
        t.visible = false
        this.dropTextMarquee(t)
        return
      }
      t.visible = true
      if (t.style.fontSize !== fit.fontSize) t.style.fontSize = fit.fontSize
      t.text = lines[i]
      t.x = rect.x + ENEMY_LIST_PADDING
      t.y = rect.y + top + i * fit.lineHeight + (fit.lineHeight - fit.fontSize) / 2
      // scroll (#1183): 行が窓の幅に入り切らないときだけ、窓の幅でクリップして流す
      this.setTextMarquee(t, `enemyList:${i}`, {
        x: rect.x + ENEMY_LIST_PADDING,
        y: rect.y + top + i * fit.lineHeight,
        w: Math.max(0, rect.w - ENEMY_LIST_PADDING * 2),
        h: fit.lineHeight,
      })
    })
    // 対象選択で敵名ウィンドウの対象の行を強調する (#1189)。行の帯とその行の敵を候補窓の座標へ渡す（見えている行だけ。
    // 溢れて「…」になった最後の行は名前が出ないので含めない）
    if (this.targetCursor === 'ff' && this.menuGeometry) {
      const shown = rows.length > fit.visibleRows ? Math.max(0, fit.visibleRows - 1) : rows.length
      // 帯は窓の枠の内側（左右の余白の半分まで）に収める
      const inset = ENEMY_LIST_PADDING / 2
      this.menuGeometry.enemyListRows = rows.slice(0, shown).map((row, i) => ({
        rect: {
          x: rect.x + inset,
          y: rect.y + top + i * fit.lineHeight,
          w: Math.max(0, rect.w - inset * 2),
          h: fit.lineHeight,
        },
        members: row.members ?? [],
      }))
    }
  }

  /** サイドビューのテキスト・生死表示を更新する (#736) */
  private refreshSide(): void {
    const s = this.engine.getState()
    const ff = this.presentation === 'ff'
    for (let i = 0; i < this.enemyViews.length; i++) {
      const e0 = s.enemies[i]
      const view = this.enemyViews[i]
      if (!e0) continue
      // ff では、演出が命中の瞬間まで進むまで古い HP を見せる (#745)。生死の見た目（alpha）は applyMotionFrame が決める
      const e = ff ? { ...e0, hp: this.shownHp('enemy', i, e0.hp) } : e0
      if (!ff) {
        view.container.alpha = e.hp > 0 ? 1 : DEAD_ALPHA
        if (view.acrylicShadow) view.acrylicShadow.alpha = view.container.alpha
      }
      if (view.label) {
        // ff では applyMotionFrame が本体と同じ薄れを当てる
        if (!ff) view.label.alpha = e.hp > 0 ? 1 : DEAD_ALPHA
        // 純粋関数が返すラベル幅（1 列は領域幅まで・上限は一辺の SIDE_LABEL_MAX_WIDTH_RATIO 倍、
        // 多列は列ピッチ=スプライト一辺）を越える名前は省略して隣と重ねない
        // 縁取りは文字の両側にはみ出すので、そのぶん（左右 2 本）を最大幅から引く
        const w = Math.max(0, (this.sideLabelWidths[i] ?? 0) - SIDE_LABEL_STROKE_WIDTH * 2)
        view.label.text =
          `${fitEnemyLabelWithStatus(e.name, this.statusLabelsOf('enemy', i, e0), w, SIDE_LABEL_FONT_SIZE)}\n` +
          fitHpLabel(e.hp, e.maxHp, w, SIDE_LABEL_FONT_SIZE)
      }
    }
    this.refreshEnemyList()
    for (let i = 0; i < this.partyViews.length; i++) {
      const p = s.party[i]
      if (!p || ff) continue
      this.partyViews[i].container.alpha = p.hp > 0 ? 1 : DEAD_ALPHA
      const sh = this.partyViews[i].acrylicShadow
      if (sh) sh.alpha = this.partyViews[i].container.alpha
    }
    for (let i = 0; i < this.statusTexts.length; i++) {
      const p0 = s.party[i]
      if (!p0) continue
      const p = ff ? { ...p0, hp: this.shownHp('party', i, p0.hp) } : p0
      const t = this.statusTexts[i]
      const cols = this.sideStatusColumns
      const hpT = this.statusHpTexts[i]
      const mpT = this.statusMpTexts[i]
      // ATB: 今コマンドを出す番の味方は色を変え、左余白に別 Text の ▶ を出す（名前の文字列には混ぜない）。アクスタ頭上の ▼ は updateSelectMarks (#205, #805)
      const isActor = p.hp > 0 && i === this.actorIndex()
      // タップで番を移せる者(満タンで待機中の別の味方)には、番の ▶ とは別の薄い ▷ を出す (#1195)
      const switchable = !!this.opts.atbSwitch && this.engine.isAtbSwitchable(i)
      const marker = this.atbMarkers[i]
      if (marker) {
        // ff (#1189, #1225): 番の ▶ だけ出す（▼ と同条件）。切り替え可能な ▷ は出さない
        marker.visible = showsStatusTurnMarker(this.targetCursor, isActor, switchable)
        marker.text = isActor ? '▶' : '▷'
        // ▷ は小さい文字なので、薄くせず色と太さで ▶ と区別する（実画面で alpha 0.7 はほぼ見えなかった）
        marker.style.fill = isActor ? ACTOR_COLOR : SWITCHABLE_MARK_COLOR
        marker.style.fontWeight = isActor ? 'normal' : 'bold'
      }
      // タップできる味方の上だけ指のカーソルにする (#1195)
      if (this.opts.atbSwitch) {
        const cursor = switchable ? 'pointer' : 'auto'
        for (const o of [this.partyViews[i]?.container, t, this.atbBars[i]])
          if (o) o.cursor = cursor
      }
      // 名前だけ省略して HP/MP は必ず見せる（列幅は layoutSide が最長の数値から決める）
      this.fitStatusName(t, this.withStatusTags(p.name, p0, 'party', i), cols?.name.w ?? Infinity)
      const lbl = cols?.showLabels ?? true
      const showMaxHp = cols?.showMaxHp ?? true
      this.statusHpLabels[i].text = lbl ? 'HP' : ''
      hpT.text = `${p.hp}`
      this.statusHpSlashes[i].text = showMaxHp ? '/' : ''
      this.statusHpMaxes[i].text = showMaxHp ? `${p.maxHp}` : ''
      // MP 列がない（狭い画面）ときは 3 つとも空にして隠す
      const hasMp = !!cols?.mp
      this.statusMpLabels[i].text = hasMp && lbl ? 'MP' : ''
      mpT.text = hasMp ? `${p.mp}` : ''
      this.statusMpSlashes[i].text = hasMp ? '/' : ''
      this.statusMpMaxes[i].text = hasMp ? `${p.maxMp}` : ''
      for (const n of [this.statusMpLabels[i], mpT, this.statusMpSlashes[i], this.statusMpMaxes[i]])
        n.visible = hasMp
      const fill = p.hp <= 0 ? 0x888888 : isActor ? ACTOR_COLOR : TEXT_COLOR
      for (const n of [this.statusHpLabels[i], hpT, this.statusHpSlashes[i], this.statusHpMaxes[i]])
        n.style.fill = fill
      for (const n of [this.statusMpLabels[i], mpT, this.statusMpSlashes[i], this.statusMpMaxes[i]])
        n.style.fill = fill
      t.style.fill = fill
    }
  }

  /** 画面に出す状態名。FF 式の演出中は再生位置の値（エンジンの今の値は先に進んでいる）。出した値は控える */
  private statusLabelsOf(side: 'party' | 'enemy', index: number, entity: BattleEntity): string[] {
    const key = this.entityKey(side, index)
    const labels = this.statusOverride.get(key) ?? this.engine.getStatusLabels(entity)
    this.shownStatusLabels.set(key, labels)
    return labels
  }

  /**
   * 味方側の名前に状態異常の表示名を前置きする (#870)。`[どく] ゆうしゃ`。省略は末尾から削られるので、状態名を先頭に置いて見える側に残す。
   * `[状態]` を宣言していない戦闘・状態の付いていない者は名前そのまま
   */
  private withStatusTags(
    name: string,
    entity: BattleEntity,
    side: 'party' | 'enemy',
    index: number
  ): string {
    const tags = this.statusLabelsOf(side, index, entity)
    return tags.length === 0 ? name : `[${tags.join('・')}] ${name}`
  }

  /**
   * 名前を列幅に収める。まず概算幅で詰め、そのあと実測の幅（Text.width）が列幅を超えるなら
   * 末尾をさらに詰め直す（英字など概算と実幅がずれる名前が HP 列に食い込まない）。
   * 実測できない環境（jsdom など）や NaN のときは概算のまま。
   */
  private fitStatusName(t: PixiText, name: string, maxWidth: number): void {
    let budget = maxWidth
    t.text = fitLabel(name, budget, SIDE_STATUS_FONT_SIZE)
    if (!Number.isFinite(maxWidth)) return
    // ff-blue の文字影（右下へずれる）ぶんも列に食い込ませない
    const shadow = this.windowStyle === 'ff-blue' ? FF_BLUE_TEXT_SHADOW.distance : 0
    for (let n = 0; n < 40 && budget > 0; n++) {
      let w = 0
      try {
        w = t.width
      } catch {
        return
      }
      if (!Number.isFinite(w) || w <= maxWidth - shadow + 0.5) return
      budget = Math.max(0, budget - Math.max(1, w - maxWidth + shadow))
      t.text = fitLabel(name, budget, SIDE_STATUS_FONT_SIZE)
    }
  }

  /** タイプ表示 (#755): tracker の表示分をログ行へ反映する */
  private updateLogTexts(): void {
    const tail = visibleBattleLogTail(this.logTracker, this.visibleLogLines)
    for (let i = 0; i < this.logLines.length; i++) {
      this.logLines[i].text = tail[i] ?? ''
    }
  }

  /** タイプ中だけ ticker を回し、終われば止める (#755) */
  private syncLogTicker(): void {
    if (this.destroyedFlag) return
    if (isBattleLogTyping(this.logTracker)) {
      if (!this.logTicker) {
        const ticker = new Ticker()
        ticker.add(() => {
          this.logTracker = tickBattleLog(this.logTracker, ticker.deltaMS, BATTLE_LOG_MS_PER_CHAR)
          this.updateLogTexts()
          if (!isBattleLogTyping(this.logTracker)) this.logTicker?.stop()
        })
        this.logTicker = ticker
      }
      if (!this.logTicker.started) this.logTicker.start()
    } else {
      this.logTicker?.stop()
    }
  }

  private disposeLogTicker(): void {
    this.logTicker?.destroy()
    this.logTicker = null
  }

  /** タイプ中なら全文を即時表示する。表示を進めたら true (#755) */
  private skipLogTyping(): boolean {
    if (this.logTypewriter !== 'on' || !isBattleLogTyping(this.logTracker)) return false
    this.logTracker = skipBattleLog(this.logTracker)
    this.updateLogTexts()
    this.syncLogTicker()
    return true
  }

  /** エンジン状態を読み取り、テキストを更新する */
  /**
   * 途中参戦 (#741) で味方が増えたら、その人の絵・HP/MP の行・ATB ゲージ棒を足して配置し直す。
   * side だけ（front は先頭 1 人しか描かないので、増えても何もしない）。味方が減ることは無い（倒れても配列からは消えない）。
   * 参戦の知らせ（ログ・窓）はエンジンが積むので、ここは見た目の数合わせだけ
   */
  private syncPartyViews(): void {
    if (this.layoutMode !== 'side' || !this.sideStage) return
    const s = this.engine.getState()
    if (s.party.length <= this.partyViews.length) return
    for (let i = this.partyViews.length; i < s.party.length; i++) {
      const view = this.createEntityView(s.party[i], FALLBACK_PARTY_COLOR, false)
      this.sideStage.addChild(view.container)
      this.partyViews.push(view)
      this.makeSwitchTarget(view.container, this.partyViews.length - 1)
      this.addStatusRow()
      if (s.atb) this.addAtbBar()
    }
    // 追加した文字が候補窓・メッセージ窓より手前に出ないよう、窓を最前面に戻す
    if (this.menuLayer) this.addChild(this.menuLayer)
    this.layout()
  }

  private refresh(): void {
    const s = this.engine.getState()
    this.syncPartyViews()
    if (this.presentation === 'ff') this.syncPresentation()
    else this.syncDqSounds()
    if (this.layoutMode === 'side') this.refreshSide()
    this.updateSelectMarks()
    const aliveEnemy: BattleEntity | undefined = s.enemies.find((e) => e.hp > 0) ?? s.enemies[0]
    if (aliveEnemy) {
      this.enemyNameText.text = aliveEnemy.name
      this.enemyHpText.text = `HP ${aliveEnemy.hp}/${aliveEnemy.maxHp}`
      this.enemyHpText.style.fill = aliveEnemy.hp > 0 ? HP_COLOR : 0x666666
    }
    const hero: BattleEntity | undefined = s.party[0]
    if (hero) {
      const isActor = hero.hp > 0 && this.actorIndex() === 0
      // front は味方の頭上の ▼ が出ない（partyViews が空）ので、ff では ▶ も出さない（#1225。▼ が出ている間だけ ▶）
      if (this.layoutMode === 'front' && this.atbMarkers[0])
        this.atbMarkers[0].visible =
          this.targetCursor === 'ff' ? false : showsStatusTurnMarker(this.targetCursor, isActor)
      this.heroStatsText.text = `${this.withStatusTags(hero.name, hero, 'party', 0)}  HP ${hero.hp}/${hero.maxHp}  MP ${hero.mp}/${hero.maxMp}`
      this.heroStatsText.style.fill = hero.hp <= 0 ? 0x888888 : isActor ? ACTOR_COLOR : TEXT_COLOR
    }
    // ログ末尾 visibleLogLines 件（front は LOG_VISIBLE_LINES、side は layoutSide が決めた行数）
    if (this.presentation === 'ff') {
      // FF 式: ログ行は使わない（ダメージや「〇〇のこうげき！」を文で出さない）。窓は updateMessageWindow が決める
    } else if (this.logTypewriter === 'on') {
      this.logTracker = syncBattleLog(this.logTracker, s.log, s.logTotal)
      this.updateLogTexts()
      this.syncLogTicker()
    } else {
      const tail = s.log.slice(-this.visibleLogLines)
      for (let i = 0; i < this.logLines.length; i++) {
        this.logLines[i].text = tail[i] ?? ''
      }
    }
    // 暫定: コマンド入力不可なら見た目で示す（alpha 半分）
    // ATB (#205): にげるはゲージが溜まっていなくても（誰もコマンド待ちでなくても）いつでも選べる
    for (const cmd of this.commands) {
      const enabled = this.isCommandEnabled(cmd.id)
      cmd.hit.alpha = enabled ? 1 : 0.4
      cmd.text.alpha = enabled ? 1 : 0.4
      cmd.hit.eventMode = enabled ? 'static' : 'none'
    }
    this.syncCommandTitle()
    this.atbSignature = this.computeAtbSignature()
    this.drawAtbBars()
    if (this.presentation === 'ff') {
      this.updateMessageWindow()
      this.applyMotionFrame()
    }
    this.syncMenu()
    if (this.bt) {
      if (this.presentation !== 'ff') this.traceDqPoses()
      this.traceSnap(false)
    }
  }

  /** 内部トレース (#1197): dq 方式（絵の差し替えなし）の姿。生きていれば idle、HP 0 なら down（絵は 1 枚のまま） */
  private traceDqPoses(): void {
    const s = this.engine.getState()
    const each = (side: 'party' | 'enemy', views: EntityView[], list: readonly BattleEntity[]) => {
      views.forEach((v, i) => {
        const down = (list[i]?.hp ?? 1) <= 0
        this.bt?.pose(
          side,
          i,
          down ? 'down' : 'idle',
          null,
          v.baseVisual?.path ?? null,
          down ? 'sink' : null
        )
      })
    }
    each('party', this.partyViews, s.party)
    each('enemy', this.enemyViews, s.enemies)
  }

  /** 内部トレース (#1197): 状態の全体像を書く。periodic = 戦闘の時計で 1 秒ごと、そうでなければ変わったときだけ */
  private traceSnap(periodic: boolean): void {
    this.bt?.snap(
      (side, i, cur) => this.shownHp(side, i, cur),
      this.isPresenting(),
      this.menuStack.length,
      periodic
    )
  }

  /** 内部トレース (#1197): ポーズ絵の読み込みの成否。ビューが味方・敵のどれかは、ビュー配列から引く（トレース off では呼ばれても何もしない） */
  private traceLoad(view: EntityView, pose: string, ok: boolean, path: string): void {
    if (!this.bt) return
    const pi = this.partyViews.indexOf(view)
    const side = pi >= 0 ? 'party' : 'enemy'
    this.bt.load(side, pi >= 0 ? pi : this.enemyViews.indexOf(view), pose, ok, path)
  }

  // ===== 候補窓 (#204) =====

  /** side で呪文・わざ・アイテムが渡されているとき（grid でも cross でも）だけ候補窓を有効にし、ATB の wait を「候補窓を開いている間だけ停止」にする */
  private buildMenu(): void {
    this.menuEnabled = this.hasMenuData()
    if (!this.menuEnabled) {
      // 同じエンジンを使い回す作り直しで、前の画面の設定を持ち越さない
      this.engine.setAtbWaitScope('command')
      return
    }
    this.menuLayer = new BattleMenuLayer({
      makePanel: () => this.makePanel(),
      drawPanel: (c, x, y, w, h, opaque, gap) => this.drawPanel(c, x, y, w, h, opaque, gap),
      listTitle: (kind) => this.commands.find((c) => c.id === kind)?.text.text ?? '',
      textStyle: () => this.themedStyle(TEXT_STYLE_COMMAND),
      handTexture: () => this.handTexture,
      onRowTap: (i) => {
        const ctx = this.menuContext()
        if (!ctx) return
        this.setMenuStack(setListCursor(this.menuStack, i, ctx))
        this.confirmMenu()
      },
      onTargetTap: (side: TargetSide, i: number) => {
        const ctx = this.menuContext()
        if (!ctx) return
        this.setMenuStack(setTargetCursor(this.menuStack, side, i, ctx))
        this.confirmMenu()
      },
      onScopeTap: (all) => this.setMenuStack(setTargetAll(this.menuStack, all)),
      onScroll: (delta) => {
        const ctx = this.menuContext()
        if (ctx) this.setMenuStack(scrollList(this.menuStack, delta, ctx))
      },
      onCancelTap: (x, y) => {
        // 窓の外のタップが切り替え可能な味方の上なら、キャンセルでなく番の切り替え (#1195)
        const i = this.switchTargetAt(x, y)
        if (i !== -1) this.tapParty(i)
        else this.cancelMenu()
      },
    })
    // 開閉アニメーションは ff のときだけ（tick が回らない dq では途中で止まるので使わない）
    this.menuLayer.setTransitionMs(this.presentation === 'ff' ? this.motionTiming.menuMs : 0)
    this.menuLayer.setMarqueeTiming(marqueeTimingOf(this.motionTiming))
    this.addChild(this.menuLayer)
    this.engine.setAtbWaitScope('menu')
  }

  /** 候補窓を使えるか: `side` で、呪文・わざ・召喚・アイテムが 1 件以上渡されている（配置が grid でも使える。#806） */
  private hasMenuData(): boolean {
    const m = this.opts.menu
    return (
      this.layoutMode === 'side' &&
      !!m &&
      ((m.items?.length ?? 0) > 0 ||
        m.emptyItemWindow === true ||
        Object.values(m.spells ?? {}).some((l) => l.length > 0) ||
        Object.values(m.skills ?? {}).some((l) => l.length > 0) ||
        Object.values(m.summons ?? {}).some((l) => l.length > 0))
    )
  }

  private menuEntries(
    kind: MenuKind,
    actor: BattleEntity | undefined
  ): ReadonlyArray<BattleMenuEntry> {
    if (kind === 'spell') {
      const spells = (actor && this.opts.menu?.spells?.[actor.id]) || []
      // 召喚を呪文の一覧の末尾に並べる (#1239)
      const summons =
        (this.opts.menu?.summonsInSpells && actor && this.opts.menu.summons?.[actor.id]) || []
      return [...spells, ...summons.map((x): SummonRowEntry => ({ ...x, summonRow: true }))]
    }
    if (kind === 'skill') return (actor && this.opts.menu?.skills?.[actor.id]) || []
    if (kind === 'summon') return (actor && this.opts.menu?.summons?.[actor.id]) || []
    return this.opts.menu?.items ?? []
  }

  /** 窓の操作に使う局面。開いたときの味方（スタックが空なら今の番の味方）の一覧を引く。窓を作れない局面は null */
  private menuContext(kind?: MenuKind): MenuContext | null {
    if (!this.menuEnabled) return null
    const s = this.engine.getState()
    const open = this.menuStack[0]
    const k = open?.kind ?? kind
    if (!k) return null
    const actorIndex = open ? this.menuActorIndex : this.engine.getCurrentActorIndex()
    const actor = s.party[actorIndex]
    if (!actor) return null
    const entries = this.menuEntries(k, actor)
    return {
      rows: buildMenuRows(k, entries, actor),
      maxRows: this.menuGeometry ? listMaxRows(this.menuGeometry) : 1,
      entries,
      party: s.party,
      enemies: s.enemies,
      actorIndex,
    }
  }

  /** 「わざ」「じゅもん」「どうぐ」で一覧の窓を開く。開けたら true（候補 0 件でも空の窓を開く #1171。窓を出せないときは false） */
  private openMenu(kind: MenuKind): boolean {
    if (this.menuStack.length > 0) return true
    const ctx = this.menuContext(kind)
    if (!ctx) return false
    const actorId = this.engine.getState().party[ctx.actorIndex]?.id
    const remembered =
      this.opts.cursorMemory && actorId !== undefined
        ? this.opts.cursorMemory.get(cursorMemoryKey(actorId, kind))
        : undefined
    const preferred =
      remembered === undefined
        ? undefined
        : ctx.entries.findIndex((e) => cursorMemoryValue(kind, e) === remembered)
    const next = openList(this.menuStack, kind, ctx, preferred)
    if (next === this.menuStack) return false
    this.menuActorIndex = ctx.actorIndex
    this.setMenuStack(next)
    return true
  }

  private setMenuStack(stack: MenuStack): void {
    this.menuStack = stack
    this.bt?.windows(stack)
    // ATB の wait: 候補窓を開いている間だけ時間を止める（本家 FF5/6 どおり）
    this.engine.setAtbHold(stack.length > 0)
    this.updateMenuLayer()
  }

  private cancelMenu(): void {
    this.opts.onSound?.('cancel')
    this.setMenuStack(cancelMenuWindow(this.menuStack))
  }

  private handleMenuKey(e: KeyboardEvent): void {
    const act = menuKeyAction(e.key)
    if (!act) return
    e.preventDefault()
    if (act.type === 'move') {
      const ctx = this.menuContext()
      if (ctx) {
        this.setMenuStack(moveMenuCursor(this.menuStack, act.dir, ctx))
        this.opts.onSound?.('cursor')
      }
      return
    }
    if (e.repeat) return
    if (act.type === 'confirm') this.confirmMenu()
    else this.cancelMenu()
  }

  private confirmMenu(): void {
    if (this.isInputBlockedByPresentation() || this.engine.isOver()) return
    const ctx = this.menuContext()
    if (!ctx) return
    const r = confirmMenuWindow(this.menuStack, ctx)
    if (r.action) {
      this.opts.onSound?.('confirm')
      this.setMenuStack(r.stack)
      this.executeMenuAction(r.action, ctx)
      return
    }
    if (r.blocked === 'disabled') {
      this.opts.onSound?.('error')
      // グレーの行は選べない。MP 不足の呪文はエンジンの「MPが たりない！」（ログと吹き出し）で知らせる。窓は閉じない
      const w = this.menuStack[this.menuStack.length - 1]
      const entry = w?.type === 'list' ? ctx.entries[w.cursor] : undefined
      // MP が足りないときだけ（対象なしの呪文などは、エンジンに渡すと唱えてしまうので何もしない）
      const actor = this.engine.getState().party[ctx.actorIndex]
      const rowKind = w?.type === 'list' && entry ? entryKind(w.kind, entry) : undefined
      if (rowKind === 'spell' && entry && actor) {
        if (actor.mp < (entry as BattleSpellEntry).mp) {
          this.engine.selectSpell(entry as BattleSpellEntry)
          this.refresh()
        }
      } else if (rowKind === 'summon' && entry && actor) {
        // 呼び済み（このバトルでは もう よべない）・MP 不足は、エンジンが理由をログと吹き出しで知らせる（状態は変えない）
        this.engine.selectSummon(entry as BattleSummonEntry)
        this.refresh()
      } else if (rowKind === 'item') {
        // 所持数 0 のアイテム
        this.engine.notifyBlocked('もっていない！')
        this.refresh()
      }
      return
    }
    if (r.blocked === 'empty') {
      this.opts.onSound?.('error')
      this.engine.notifyBlocked('たいしょうがいない！')
      this.refresh()
      return
    }
    this.opts.onSound?.('confirm')
    this.setMenuStack(r.stack)
  }

  private executeMenuAction(action: MenuAction, ctx: MenuContext): void {
    const entry = ctx.entries[action.entryIndex]
    const actorId = this.engine.getState().party[ctx.actorIndex]?.id
    if (entry && this.opts.cursorMemory && actorId !== undefined)
      this.opts.cursorMemory.set(
        cursorMemoryKey(actorId, action.kind),
        cursorMemoryValue(action.kind, entry)
      )
    if (entry) {
      const kind = entryKind(action.kind, entry)
      if (kind === 'spell') {
        this.engine.selectSpell(
          entry as BattleSpellEntry,
          action.targetId,
          action.scope === 'all' ? 'all' : 'single'
        )
      } else if (kind === 'skill') {
        this.engine.selectSkill(entry as BattleSkillEntry, action.targetId)
      } else if (kind === 'summon') {
        this.engine.selectSummon(entry as BattleSummonEntry, action.targetId)
      } else {
        // 所持数を持つアイテムは、実際に使われたとき（selectItem が true）だけ減る。
        // 試作の所持数で、呼び出し側が渡した候補の count を戦闘中だけ書き換える
        const item = entry as BattleItemEntry
        const used = this.engine.selectItem(item, action.targetId)
        if (used && typeof item.count === 'number' && item.count > 0) item.count -= 1
      }
    }
    this.refresh()
    this.closeIfOver()
  }

  /**
   * 番が変わった・戦闘が終わったなど、窓を開いたままにできない局面では窓を閉じる。
   * 判定はエンジンの確定した状態で行う。ff 演出中は画面の HP 表示が演出に追いつくまで古いことがあるが
   * （hpOverride）、窓の開閉には影響せず、数字が遅れて更新されるだけ（既知の制約）
   */
  private syncMenu(): void {
    if (this.menuStack.length > 0) {
      const s = this.engine.getState()
      const actor = s.party[this.menuActorIndex]
      const valid =
        !this.engine.isOver() &&
        s.phase === 'party-input' &&
        !!actor &&
        actor.hp > 0 &&
        this.engine.getCurrentActorIndex() === this.menuActorIndex
      if (!valid) {
        this.menuStack = EMPTY_STACK
        this.engine.setAtbHold(false)
      }
    }
    this.updateMenuLayer()
  }

  /**
   * 対象選択の座標に使う敵の枠 (#1189)。ff は、敵の手を敵の左に出すので、いま見えている敵の絵の矩形を使う
   * （敵グリッドのマスは絵より広く、左端の列のマスは画面の左端に接するため、マス基準では手が絵から離れる・画面外に出る）。
   * 対象選択で敵の絵をタップする範囲（当たり判定）も同じ矩形になり、マスより狭まる（手が指す絵そのものをタップする）。
   * 絵がまだ無い（大きさ 0）の敵はマスのまま。off（既定）は従来どおりマスの矩形
   */
  private targetGeometry(g: MenuGeometry): MenuGeometry {
    if (this.targetCursor !== 'ff') return g
    const enemySlots = g.enemySlots.map((slot, i) => {
      const v = this.enemyViews[i]
      if (!v) return slot
      // 敵の絵そのもの（sprite）。板のテクスチャは絵の周りに余白〔acrylicPlatePad〕を足してあるので使わない。絵の画像そのものに
      // 透明な余白がある敵（sit-by-me の自転車など）は、そのぶん手と見えている絵の間が空く。絵が無いときは container（従来の四角）
      const b = (v.sprite && v.sprite.visible ? v.sprite : v.container).getBounds()
      if (!(b.width > 0 && b.height > 0)) return slot
      const tl = this.toLocal({ x: b.x, y: b.y })
      const br = this.toLocal({ x: b.x + b.width, y: b.y + b.height })
      return { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y }
    })
    return { ...g, enemySlots }
  }

  private updateMenuLayer(): void {
    if (!this.menuLayer) return
    const ctx = this.menuStack.length > 0 ? this.menuContext() : null
    // 画面サイズ変更で見える行数が変わったら、先頭行・カーソルを窓に収め直す
    if (ctx) this.menuStack = refitList(this.menuStack, ctx)
    const geo = this.menuGeometry ? this.targetGeometry(this.menuGeometry) : null
    const view = ctx && geo ? buildMenuView(this.menuStack, ctx, geo) : []
    // 操作の案内 (#806)。窓が開いていなければ、コマンドを選べる局面（入力待ち）だけ出す
    const rects = view.flatMap((v) => (v.type === 'list' ? [v.rect] : []))
    const top = this.menuStack[this.menuStack.length - 1]
    const s = this.engine.getState()
    const hint =
      top || (!this.engine.isOver() && s.phase === 'party-input')
        ? menuHint(top, this.commandLayout === 'cross', (text) => {
            const w = estimateTextWidth(text, HINT_FONT_SIZE)
            // 画面に収まり、かつ窓（下端の余白まで伸びる一覧窓）を避けて置けること
            return (
              w <= this.screenWidth - 16 &&
              placeHint({ w, h: HINT_LINE_HEIGHT }, this.screenWidth, this.screenHeight, rects) !==
                null
            )
          })
        : ''
    this.menuLayer.update(view, this.screenWidth, this.screenHeight, hint)
    // 窓がコマンド窓に重なっている間は、コマンド窓の題名（味方の名前）を隠す (#1226)
    if (view.length > 0 !== this.commandCovered) {
      this.commandCovered = view.length > 0
      this.drawCommandPanel()
    }
    this.updateSelectMarks()
    // 他の表示物（ログ行など）が後から足されても、窓は常に最前面
    this.addChild(this.menuLayer)
  }

  // ===== 演出 (#745) =====

  private entityKey(side: 'party' | 'enemy', index: number): string {
    return `${side}:${index}`
  }

  /** 演出が追いつくまで画面に出す HP。命中の瞬間より前は古い値（再生中でなければ確定値） */
  private shownHp(side: 'party' | 'enemy', index: number, current: number): number {
    return this.hpOverride.get(this.entityKey(side, index)) ?? current
  }

  /** ff の従来ターン制だけ、演出が終わるまで入力を塞ぐ。ATB は演出中も入力できる。ただし登場スライド中 (#1037) は ATB も塞ぐ */
  private isInputBlockedByPresentation(): boolean {
    // 登場スライド中 (#1037) は ATB でも入力を塞ぐ（開始待ちを含む）
    if (this.entranceActive) return true
    return this.isPresenting() && !this.engine.getState().atb
  }

  /** 再生すべきものが残っているか。従来ターン制では残っている間、次の行動・コマンド入力を待たせる（ATB は待たせない） */
  private isPresenting(): boolean {
    return this.presentation === 'ff' && isPlaybackBusy(this.playback)
  }

  /** エンジンが新しく積んだ行動を再生キューに取り込む。対象の HP は命中の瞬間まで古い値を見せる */
  private syncPresentation(): void {
    const s = this.engine.getState()
    const added = s.eventTotal - this.seenEventTotal
    if (added <= 0) return
    this.seenEventTotal = s.eventTotal
    const fresh = s.events.slice(Math.max(0, s.events.length - added))
    for (const ev of fresh) {
      if (ev.statusLabels) this.holdStatusLabels(ev.statusLabels.party, ev.statusLabels.enemies)
      for (const hit of ev.hits) {
        const key = this.entityKey(hit.target.side, hit.target.index)
        if (!this.hpOverride.has(key)) this.hpOverride.set(key, hit.hpBefore)
      }
    }
    this.playback = enqueueEvents(this.playback, fresh)
  }

  /** DQ has no hit timeline: play each newly applied action as it is shown. */
  private syncDqSounds(): void {
    const state = this.engine.getState()
    const added = state.eventTotal - this.seenEventTotal
    if (added <= 0) return
    this.seenEventTotal = state.eventTotal
    for (const event of state.events.slice(Math.max(0, state.events.length - added)))
      this.playHitSound(event.hits)
  }

  private playHitSound(hits: readonly BattleHit[]): void {
    const hit = hits.find((h) => h.kind === 'heal' || h.kind === 'damage')
    if (hit)
      this.opts.onSound?.(
        hit.kind === 'heal' ? 'heal' : hit.target.side === 'enemy' ? 'attack' : 'damage'
      )
  }

  /** 演出が追いつくまで、直近に出した状態名（無ければ今の値）を見せ続ける (#870) */
  private holdStatusLabels(party: readonly unknown[], enemies: readonly unknown[]): void {
    const s = this.engine.getState()
    const hold = (side: 'party' | 'enemy', list: readonly BattleEntity[], n: number): void => {
      for (let i = 0; i < n; i++) {
        const key = this.entityKey(side, i)
        if (this.statusOverride.has(key) || !list[i]) continue
        this.statusOverride.set(
          key,
          this.shownStatusLabels.get(key) ?? this.engine.getStatusLabels(list[i])
        )
      }
    }
    hold('party', s.party, party.length)
    hold('enemy', s.enemies, enemies.length)
  }

  /**
   * 演出を dt ms 進める。命中の瞬間に HP 表示を確定値へ進め、ダメージ数字を出す。
   * 再生が空になったら古い HP の控えを捨てる（以降はエンジンの確定値）。
   */
  private advancePresentation(dt: number): void {
    const wasBusy = isPlaybackBusy(this.playback)
    if (
      !wasBusy &&
      this.popups.length === 0 &&
      this.effectInstances.length === 0 &&
      this.effectDeferred.length === 0
    )
      return
    const r = advancePlayback(this.playback, dt, this.motionTiming, (e) => this.extraDownMsFor(e))
    this.playback = r.state
    let changed = false
    for (const fire of r.fires) {
      this.playHitSound(fire.hits)
      // 複数ヒット (#879): round ごとの発火。その round の hits だけを出す（単発は全 hits で従来どおり）
      this.bt?.fire(
        fire.event.seq,
        fire.sinceHit,
        fire.round,
        fire.hits.map((h) => ({ s: h.target.side, i: h.target.index, after: h.hpAfter })),
        this.hpOverride
      )
      for (const hit of fire.hits) {
        this.hpOverride.set(this.entityKey(hit.target.side, hit.target.index), hit.hpAfter)
        this.spawnPopup(hit, fire.sinceHit, popupStackIndex(fire.event.hits, hit))
      }
      changed = true
      // 状態名も命中の瞬間に、その行動を記録した時点の値へ進める。複数ヒットは最後の round で (#870)
      const sl = fire.event.statusLabels
      const rounds = groupHitsByRound(fire.event)
      if (sl && rounds[rounds.length - 1]?.round === fire.round) {
        sl.party.forEach((l, i) => this.statusOverride.set(this.entityKey('party', i), l))
        sl.enemies.forEach((l, i) => this.statusOverride.set(this.entityKey('enemy', i), l))
      }
    }
    this.advancePopups(dt)
    this.updateSummonCue()
    this.updateEffects(dt, r.fires)
    if (!isPlaybackBusy(this.playback)) {
      if (this.hpOverride.size > 0) {
        this.hpOverride.clear()
        this.bt?.overrideCleared()
      }
      if (this.statusOverride.size > 0) this.statusOverride.clear()
      if (wasBusy) changed = true // コマンドの有効・無効、生死の見た目を確定値で整え直す
    }
    if (changed) this.refresh()
    else {
      this.updateMessageWindow()
      this.applyMotionFrame()
    }
  }

  /** 候補窓（しょうかん・わざ）の召喚獣の絵を先に読み込んでおく。登場の最初から絵が出る（読めなければ代わりに名前の札） */
  private prefetchSummonImages(): void {
    const menu = this.opts.menu
    if (!menu) return
    for (const rows of [
      ...Object.values(menu.summons ?? {}),
      ...Object.values(menu.skills ?? {}),
    ]) {
      for (const row of rows) {
        const path = row.cue?.image
        if (path) void this.loadSummonTexture(path)
      }
    }
  }

  /** 召喚獣の絵を 1 度だけ読み込む。失敗は null で覚える（再試行しない。絵の代わりに名前の札で演出する） */
  private async loadSummonTexture(path: string): Promise<void> {
    if (this.summonTextures.has(path) || this.summonLoading.has(path)) return
    this.summonLoading.add(path)
    try {
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, path))) as Texture
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      this.summonTextures.set(path, tex)
    } catch (e) {
      console.warn(`[BattleScreen] failed to load summon image "${path}":`, e)
      this.summonTextures.set(path, null)
    } finally {
      this.summonLoading.delete(path)
    }
  }

  /**
   * 召喚獣の演出 (#750/#1268): 再生中の行動に `summon` があるあいだ、味方が消えたあと、絵（呼んだ側が味方なら左右反転して左向き）を
   * 味方が立っていた位置の中心あたりに出し、攻撃してから消す（味方の消える・戻るは `applyMotionFrame`）。想像の層なら全面を暗い寒色で沈める。
   * 絵の下に名前の札は出さない（名前は上の窓）。絵が無い／読めないときだけ、絵の代わりに名前の札を出す（読み込み中はどちらも出さない）。
   * 味方が戻り切れば隠す。効果音はホストへ通知する（召喚獣が現れ始めるときに 1 回）。
   * 表示だけで、エンジンの状態・HP 表示は変えない
   */
  private updateSummonCue(): void {
    const layer = this.summonLayer
    const plate = this.summonPlate
    const veil = this.summonVeil
    if (!layer || !plate || !veil) return
    const active = this.playback.active
    const cue = active?.event.summon
    if (!active || !cue) {
      if (layer.visible) layer.visible = false
      return
    }
    const w = this.screenWidth
    const h = this.screenHeight
    // 味方が戻り切ったら（命中の時刻）層ごと隠す (#1268)
    if (active.elapsed >= summonTotalMs(this.motionTiming)) {
      layer.visible = false
      return
    }
    // 召喚獣が現れ始めるときに 1 回だけホストへ知らせる（効果音）
    if (
      this.summonCuedSeq !== active.event.seq &&
      active.elapsed >= summonAppearAtMs(this.motionTiming)
    ) {
      this.summonCuedSeq = active.event.seq
      this.opts.onSummonCue?.(cue)
    }
    const s = sampleSummonCue(active.elapsed, this.motionTiming)
    layer.visible = true
    // 想像の層: 全面の暗い寒色。大きさが変わったときだけ描き直す
    const veilSize = `${w}x${h}`
    if (this.summonVeilSize !== veilSize) {
      this.summonVeilSize = veilSize
      veil.clear()
      veil.rect(0, 0, w, h).fill({ color: SUMMON_VEIL_COLOR })
    }
    veil.alpha = cue.imaginary ? s.veil * SUMMON_VEIL_ALPHA : 0
    // 絵（読めていれば）
    const path = cue.image
    let tex: Texture | null | undefined
    if (path) {
      tex = this.summonTextures.get(path)
      if (tex === undefined) void this.loadSummonTexture(path)
    }
    // 出す場所は、味方が立っていた位置の中心あたり (#1268)。相手側の向きも実際の配置から決める
    const actorSide = active.event.actor.side
    const own = this.formationCenter(actorSide)
    const toward =
      this.formationCenter(actorSide === 'party' ? 'enemy' : 'party').x < own.x ? -1 : 1
    // 相手側へ踏み込む (#1268)。相手がいる召喚だけ（miss・吸収でも踏み込む）。味方への回復・補助は踏み込まない
    const hostile = summonAttackTargets(active.event).length > 0
    const lungeX = hostile ? toward * s.lunge * w * 0.14 : 0
    // 下の窓（コマンド・味方）の上端。絵も札もこれより下へは置かない
    const floor = Math.min(this.summonFloorY, h)
    let baseX = own.x
    let baseY = Math.min(own.y, floor)
    if (tex) {
      plate.visible = false
      if (!this.summonSprite) {
        const sp = new Sprite(tex)
        sp.anchor.set(0.5)
        this.summonSprite = sp
        layer.addChildAt(sp, 1)
      }
      const sp = this.summonSprite
      if (this.summonShownPath !== path) {
        this.summonShownPath = path ?? null
        sp.texture = tex
      }
      // 大きい絵は、中心を動かさずに済む幅まで縮める（端に寄った隊列でも画面幅の 3 割は確保し、足りない分は内側へ寄せる）。縦は下の窓より上
      const room = 2 * Math.min(own.x, w - own.x) - 2 * SUMMON_MARGIN
      const fit = Math.min(
        Math.max(w * 0.3, Math.min(w * 0.62, room)) / tex.width,
        Math.min(h * 0.5, floor - SUMMON_MARGIN) / tex.height
      )
      const halfW = (tex.width * fit) / 2
      const halfH = (tex.height * fit) / 2
      const insideX = (x: number) =>
        Math.max(halfW + SUMMON_MARGIN, Math.min(w - halfW - SUMMON_MARGIN, x))
      baseX = insideX(own.x)
      baseY = Math.max(halfH + SUMMON_MARGIN, Math.min(floor - halfH, own.y))
      const centerX = insideX(baseX + lungeX)
      // 右向きが既定の絵（`faces: 'left'` の絵は逆）を、相手側へ向くように反転する
      const flip = cue.faces !== 'left' ? toward < 0 : toward > 0
      sp.scale.set(flip ? -fit : fit, fit)
      const cy = Math.max(halfH, baseY - s.rise * h)
      sp.position.set(centerX, cy)
      sp.alpha = s.alpha
      sp.visible = true
    } else {
      if (this.summonSprite) this.summonSprite.visible = false
      // 絵の代わりの札。絵が無い／読めないと分かっているときだけ出す（読み込み中に一瞬出さない）
      const loading = !!path && tex === undefined
      plate.visible = !loading
      plate.text = cue.name
      const fontSize = Math.max(18, Math.round(h * 0.05))
      plate.style.fontSize = fontSize
      // 札の下端が下の窓に隠れないよう、上端を札の高さぶん上に抑える（高さは字の大きさと縁取りから見積もる。測ると描画環境に依る）。
      // 読み込み中は札を出さないので空けない（詠唱エフェクトは絵の場合と同じく中心に出す）
      if (!loading) baseY = Math.min(own.y, floor - Math.ceil(fontSize * 1.5) - 4)
      // 札も画面の左右からはみ出させない（幅は字数から見積もる）
      const plateHalf = Math.min(w / 2, (fontSize * [...cue.name].length) / 2 + SUMMON_MARGIN)
      plate.position.set(Math.max(plateHalf, Math.min(w - plateHalf, baseX + lungeX)), baseY)
      plate.alpha = s.alpha
    }
    this.summonSpot = { x: baseX, y: baseY }
    this.drawSummonFlash(active.event, s)
  }

  /** 側の隊列が立っている枠全体の中心 (#1268)。枠がまだ無ければ画面の中央 */
  private formationCenter(side: 'party' | 'enemy'): { x: number; y: number } {
    const views = side === 'party' ? this.partyViews : this.enemyViews
    const slots = views.flatMap((v) => (v.slotRef ? [v.slotRef] : []))
    if (slots.length === 0) return { x: this.screenWidth / 2, y: this.screenHeight * 0.4 }
    const left = Math.min(...slots.map((r) => r.x))
    const right = Math.max(...slots.map((r) => r.x + r.width))
    const top = Math.min(...slots.map((r) => r.y))
    const bottom = Math.max(...slots.map((r) => r.y + r.size))
    return { x: (left + right) / 2, y: (top + bottom) / 2 }
  }

  /**
   * 召喚獣の攻撃の代替の見せ方 (#1268): `effects` の `magic` / `impact` が未宣言（または読めなかった）ときだけ、
   * 攻撃の対象（相手陣営）の位置に広がる白い閃光を描く。素材は使わない
   */
  private drawSummonFlash(event: BattleActionEvent, s: SummonCueSample): void {
    const g = this.summonFlash
    if (!g) return
    g.clear()
    const sheet = this.opts.effects?.magic ?? this.opts.effects?.impact
    if (sheet && this.effectTextures.get(sheet.image) !== null) return
    if (s.attack === null || s.attack >= SUMMON_FLASH_PORTION) return
    const p = s.attack / SUMMON_FLASH_PORTION
    for (const target of summonAttackTargets(event)) {
      const view = this.viewOf(target.side, target.index)
      if (!view) continue
      g.circle(view.anchorX, view.anchorY, view.unit * (0.2 + 0.5 * p)).fill({
        color: 0xffffff,
        alpha: 0.85 * Math.sin(Math.PI * p),
      })
    }
  }

  /**
   * 対象の ▼ を出している（`targetCursor` が `ff` でない）対象選択中の者か (#1268)。召喚で味方が消えていても、
   * 選んでいる味方は印ごと見せる（印は container の子なので、消すと何を選んでいるか分からなくなる）
   */
  private isPickedTarget(view: EntityView): boolean {
    return (
      this.menuStack[this.menuStack.length - 1]?.type === 'target' &&
      showsTargetSelectMark(this.targetCursor) &&
      view.selectMark.visible
    )
  }

  /** 召喚の演出中の味方の見え方 (#1268)。召喚でなければ 1 */
  private summonPartyPresence(): number {
    const active = this.playback.active
    if (!this.summonLayer || !active?.event.summon) return 1
    return sampleSummonCue(active.elapsed, this.motionTiming).party
  }

  /** 宣言したシート画像を先に読み込んでおく。最初の再生から出る（読めなければその種類だけ省く） */
  private prefetchEffectSheets(): void {
    const effects = this.opts.effects
    if (!effects) return
    for (const sheet of Object.values(effects)) void this.loadEffectTexture(sheet.image)
  }

  /** シート画像を 1 度だけ読み込む。失敗は null で覚える（再試行しない。その種類のエフェクトだけ省いて戦闘は続ける） */
  private async loadEffectTexture(path: string): Promise<void> {
    if (this.effectTextures.has(path) || this.effectLoading.has(path)) return
    this.effectLoading.add(path)
    try {
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, path))) as Texture
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      this.effectTextures.set(path, tex)
    } catch (e) {
      console.warn(`[BattleScreen] failed to load effect sheet "${path}":`, e)
      this.effectTextures.set(path, null)
    } finally {
      this.effectLoading.delete(path)
    }
  }

  /** シートの frame コマ目のテクスチャ（初回に全コマを切り出して覚える）。画像が読めていなければ null */
  private effectFrameTexture(sheet: BattleEffectSheet, frame: number): Texture | null {
    const tex = this.effectTextures.get(sheet.image)
    if (!tex) return null
    const key = `${sheet.image}#${sheet.frames}x${sheet.columns}`
    let frames = this.effectFrames.get(key)
    if (!frames) {
      frames = []
      for (let i = 0; i < sheet.frames; i++) {
        const r = effectFrameRect(sheet, tex.width, tex.height, i)
        frames.push(new Texture({ source: tex.source, frame: new Rectangle(r.x, r.y, r.w, r.h) }))
      }
      this.effectFrames.set(key, frames)
    }
    return frames[frame] ?? null
  }

  /**
   * エフェクト重ね (#936): 詠唱（行動の開始に出す）は再生中の行動の予定（`planEventEffects`）から、
   * ヒットはダメージ数字と同じ発火（`fires`）から、対象の位置に出し、コマを送る。
   * 位置は毎回、対象の枠から取り直す（画面サイズの変更には追従する。のけぞりには追従せず命中点に残る。ダメージ数字と同じ）。
   * 画像が読めない種類は出さない。表示だけでエンジンの状態は変えない
   */
  private updateEffects(dt: number, fires: readonly HitFire[]): void {
    const layer = this.effectLayer
    if (!layer) return
    const active = this.playback.active
    if (active && active.event.seq !== this.effectPlanSeq) {
      this.effectPlanSeq = active.event.seq
      this.effectPending = planEventEffects(active.event, this.opts.effects, this.motionTiming) // 呪文の命中の分は発火から出すので詠唱だけ。召喚は詠唱と攻撃の段の分をすべて予定から出す (#1268)
        .filter((p) => !!active.event.summon || p.kind === 'cast')
    } else if (!active) {
      this.effectPending = []
    }
    if (active && this.effectPending.length > 0) {
      const rest: EffectPlan[] = []
      for (const p of this.effectPending) {
        if (p.atMs > active.elapsed) {
          rest.push(p)
          continue
        }
        this.spawnEffect(p, active.elapsed - p.atMs)
      }
      this.effectPending = rest
    }
    this.flushDeferredEffects(dt)
    for (const fire of fires) {
      const plans = planHitEffects(fire.event, fire.hits, this.opts.effects, this.motionTiming)
      for (const p of plans) this.spawnEffect(p, fire.sinceHit)
    }
    this.effectInstances = this.effectInstances.filter((inst) => {
      inst.elapsed += inst.justSpawned ? 0 : dt
      inst.justSpawned = false
      const done = this.placeEffect(inst)
      if (done) inst.sprite.destroy()
      return !done
    })
  }

  /**
   * 読み込み待ちのエフェクトを進める (#941)。読めたら待った時間ぶん進めて出し、読めなかった・終わる長さを過ぎたものは捨てる。
   * まだ読み込み中なら次の tick まで持ち越す（戦闘は止めない）
   */
  private flushDeferredEffects(dt: number): void {
    if (this.effectDeferred.length === 0) return
    const keep: { plan: EffectPlan; sinceStart: number }[] = []
    for (const d of this.effectDeferred) {
      const sheet = this.opts.effects?.[d.plan.kind]
      if (!sheet) continue
      d.sinceStart += dt
      if (effectFrameAt(sheet, d.sinceStart) === null) continue // 待つうちに終わった
      if (!this.effectTextures.has(sheet.image))
        keep.push(d) // まだ読み込み中
      else this.spawnEffect(d.plan, d.sinceStart) // 読めた（null＝読めなかった画像は spawnEffect が省く）
    }
    this.effectDeferred = keep
  }

  private spawnEffect(plan: EffectPlan, sinceStart: number): void {
    const layer = this.effectLayer
    const sheet = this.opts.effects?.[plan.kind]
    if (!layer || !sheet) return
    if (!this.effectTextures.has(sheet.image)) void this.loadEffectTexture(sheet.image)
    const frame = effectFrameAt(sheet, sinceStart)
    if (frame === null) return // もう終わっている長さ（大きく遅れたとき）
    // 読み込み中は後で出す（読み込みが終わった時点で、待った時間ぶん進めて出す）。読めなかった（null）画像は省く
    if (!this.effectTextures.has(sheet.image)) {
      this.effectDeferred.push({ plan, sinceStart })
      return
    }
    const tex = this.effectFrameTexture(sheet, frame)
    if (!tex) return
    const sprite = new Sprite(tex)
    sprite.anchor.set(0.5)
    layer.addChild(sprite)
    const inst: EffectInstance = {
      sprite,
      kind: plan.kind,
      sheet,
      side: plan.target.side,
      index: plan.target.index,
      elapsed: Math.max(0, sinceStart),
      justSpawned: true,
    }
    if (this.placeEffect(inst)) sprite.destroy()
    else this.effectInstances.push(inst)
  }

  /** コマと位置を更新する。終わった（または対象の枠が無い）なら true */
  private placeEffect(inst: EffectInstance): boolean {
    const frame = effectFrameAt(inst.sheet, inst.elapsed)
    if (frame === null) return true
    const view = this.viewOf(inst.side, inst.index)
    const tex = this.effectFrameTexture(inst.sheet, frame)
    if (!view || !tex) return true
    // `summon` の詠唱は使い手でなく召喚獣の出ている位置に出す (#1268。手元・足元の寄せはしない。`screen` の宣言はそのまま)
    const spot = inst.kind === 'summon' ? this.summonSpot : null
    const at = effectAnchorPoint(
      spot && inst.sheet.anchor !== 'screen' ? 'center' : inst.sheet.anchor,
      {
        side: inst.side,
        x: spot?.x ?? view.anchorX,
        y: spot?.y ?? view.anchorY,
        unit: view.unit,
      },
      { w: this.screenWidth, h: this.screenHeight }
    )
    const size = effectDrawSize(inst.sheet, tex.width, tex.height, at.unit)
    if (size.w <= 0) return true
    inst.sprite.texture = tex
    inst.sprite.width = size.w
    inst.sprite.height = size.h
    inst.sprite.position.set(at.x, at.y)
    return false
  }

  private viewOf(side: 'party' | 'enemy', index: number): EntityView | undefined {
    return (side === 'party' ? this.partyViews : this.enemyViews)[index]
  }

  /** 対象の位置にダメージ数字を出す（ダメージ白・回復緑・ミスは MISS）。命中から sinceHit ms 経っていたぶん進める */
  private spawnPopup(hit: BattleHit, sinceHit: number, stack = 0): void {
    // 即死 (#877) は数字を出さない（「たおれた」の演出だけ。HP ゲージは hpAfter へ向かう）
    if (hit.instantDeath) return
    const view = this.viewOf(hit.target.side, hit.target.index)
    if (!view || !this.popupLayer) return
    const label = popupText(hit)
    const fontSize = fitPopupFontSize(label, popupFontSize(view.unit))
    const makeStyle = () =>
      new TextStyle({
        fontFamily: "'Noto Sans JP', sans-serif",
        fontSize,
        fontWeight: 'bold',
        fill: POPUP_COLORS[hit.kind],
        stroke: { color: 0x000000, width: 4 },
      })
    const makeText = (str: string) => {
      const t = new PixiText({ text: str, style: makeStyle() })
      t.anchor.set(0.5, 1)
      return t
    }
    // 桁ごとの跳ね (#955): digitStaggerMs > 0 かつ 2 桁以上の数字だけ。MISS・1 桁・default は従来の 1 個
    const chars = [...label]
    const perDigit =
      this.motionTiming.digitStaggerMs > 0 && hit.kind !== 'miss' && chars.length >= 2
    let text: PixiText | Container
    let digits: PixiText[] | undefined
    if (perDigit) {
      const box = new Container()
      // 桁ピッチは実フォントで '0' を測った送り幅（縁取りを含まない）。測れない環境は 0.557em に倒す (#955)
      let advance: number | undefined
      try {
        advance = CanvasTextMetrics.measureText('0', makeStyle()).maxLineWidth
      } catch {
        advance = undefined
      }
      const pitch = popupDigitPitch(fontSize, advance)
      digits = chars.map((ch, i) => {
        const d = makeText(ch)
        d.position.set((i - (chars.length - 1) / 2) * pitch, 0)
        box.addChild(d)
        return d
      })
      text = box
    } else {
      text = makeText(label)
    }
    text.position.set(view.anchorX, view.anchorY)
    this.popupLayer.addChild(text)
    this.popups.push({
      text,
      digits,
      elapsed: Math.max(0, sinceHit),
      side: hit.target.side,
      index: hit.target.index,
      x: view.anchorX,
      y: view.anchorY,
      unit: view.unit,
      fontSize,
      stack,
    })
    this.updatePopup(this.popups[this.popups.length - 1])
  }

  private updatePopup(p: DamagePopup): boolean {
    // redraw で枠が動いたら新しい座標へ移す
    const view = this.viewOf(p.side, p.index)
    if (view && view.unit > 0) {
      p.x = view.anchorX
      p.y = view.anchorY
      p.unit = view.unit
    }
    // 連続ヒット (#879) は段ごとに数字の高さぶん上へずらす（stack 0 は従来の位置そのまま）。間隔は縮小前の基本フォントで決める:
    // 5 文字以上の縮小 (#877) に揃えると、桁数が混ざる連続ヒット（吸収の回復など）で小さい字の段が下の大きい字に食い込む
    const stackDy = p.stack * popupFontSize(p.unit) * POPUP_STACK_STEP
    // 縮んだ数字は基本サイズの段の中で上下中央に置く（4 文字以下は 0 で従来位置）
    const centerDy = popupCenterOffset(popupFontSize(p.unit), p.fontSize)
    if (p.digits) {
      // 桁ごとの跳ね (#955): 束ねた箱は置き位置に固定し、桁の Text が自分の時間軸で縦に動く。最後の桁の done で終わり
      p.text.position.set(p.x, p.y - stackDy - centerDy)
      const n = p.digits.length
      p.digits.forEach((d, i) => {
        const ds = sampleDigitPopup(p.elapsed, i, n, this.motionTiming)
        d.position.y = ds.dy * p.unit
        d.alpha = ds.alpha
      })
      // 保持・フェードは全桁共通で、done は最後の桁の時間軸（= どの桁から取っても同じ）
      return sampleDigitPopup(p.elapsed, n - 1, n, this.motionTiming).done
    }
    const s = sampleDamagePopup(p.elapsed, this.motionTiming)
    p.text.position.set(p.x, p.y + s.dy * p.unit - stackDy - centerDy)
    p.text.alpha = s.alpha
    return s.done
  }

  private advancePopups(dt: number): void {
    this.popups = this.popups.filter((p) => {
      p.elapsed += dt
      const done = this.updatePopup(p)
      if (done) p.text.destroy(p.digits ? { children: true, style: true } : { style: true })
      return !done
    })
  }

  /** FF 式メッセージ窓: 再生中の行動に名前（呪文・アイテム）があるときだけ（特技に予兆があればその文言を名前の代わりに）、窓の中央に一度に全文で出す。通常攻撃は窓ごと出さない */
  private updateMessageWindow(): void {
    const m = this.messageText
    if (!m) return
    const resultOutcome =
      this.resultElapsed !== null ? resultOutcomeOf(this.engine.getState().phase) : null
    // 勝利: メッセージ列の現在の 1 件（先頭は勝利の言葉。#1109）。全滅: 固定の言葉 (#1039)
    let resultWord: string | null = null
    if (resultOutcome === 'victory' && this.resultElapsed !== null) {
      const i = resultMessageIndex(this.resultElapsed, this.resultMessages.length)
      resultWord = i >= 0 ? this.resultMessages[i] : null
    } else if (resultOutcome) resultWord = resultMessageText(resultOutcome)
    const active = this.playback.active
    // 召喚 (#1268): 味方が戻り切ったら名前の窓を消し、そこに重なるダメージ数字を見せる
    const summonShown =
      !!this.summonLayer &&
      !!active?.event.summon &&
      active.elapsed >= summonTotalMs(this.motionTiming)
    const word = windowWord(
      summonShown ? null : messageWindowText(active?.event.omen ?? active?.event.label),
      resultWord
    )
    this.logPanel.visible = word !== null
    m.visible = word !== null
    if (word === null) return
    const r = this.messageRect
    m.text = fitLabel(word, Math.max(0, r.w - 24), MESSAGE_WINDOW_FONT_SIZE)
    m.position.set(r.x + r.w / 2, r.y + r.h / 2)
  }

  /** 1 体の、いまの演出上の姿（前後のずれ・ポーズ・倒れの進み具合）を導く */
  private sampleEntity(side: 'party' | 'enemy', index: number): TargetSample & { forward: number } {
    const s = this.engine.getState()
    const ent = (side === 'party' ? s.party : s.enemies)[index]
    const hp = this.shownHp(side, index, ent?.hp ?? 0)
    // 戦闘が終わったとき、勝った側の生き残りは victory ポーズ（味方の勝ち=victory / 敵の勝ち=defeat）
    // とどめの演出が終わってから（再生中は他の味方が先に勝ちポーズにならない）
    const won =
      !isPlaybackBusy(this.playback) &&
      (side === 'party' ? s.phase === 'victory' : s.phase === 'defeat')
    let out: TargetSample & { forward: number } = {
      // 勝利の待機中、味方の生き残りは通常と victory を交互に繰り返す (#1039。最初のコマは victory)。敵の勝ち（defeat）は従来どおり固定
      ...restingSample(
        {
          down: hp <= 0,
          victory:
            won &&
            hp > 0 &&
            !(
              side === 'party' &&
              this.resultElapsed !== null &&
              !isVictoryFlipOn(this.resultElapsed)
            ),
        },
        this.motionTiming
      ),
      forward: 0,
    }
    const active = this.playback.active
    if (!active) return this.withWeakPose(side, ent, hp, out)
    const ev = active.event
    if (ev.actor.side === side && ev.actor.index === index) {
      const a = sampleActor(
        ev.kind,
        active.elapsed,
        this.motionTiming,
        (side === 'party' ? this.partyViews : this.enemyViews)[index]?.poseVisuals
      )
      // 倒れて薄くなった使い手（死亡時の行動 #837）は前へ踏み出さない
      const downed = out.downProgress > 0
      // 自己モザイクが有効な敵は踏み出さない（通常攻撃もわざ・呪文・アイテムも）。通常攻撃は攻撃ポーズにも替えない (sit-by-me #63/#64)。
      // 通知は自己モザイク (enemyAttackMosaicSize) が担う。無効（default）なら従来どおり踏み出す (#1222)
      const mosaicEnemy = side === 'enemy' && this.enemySelfMosaicEnabled()
      const poseKept = mosaicEnemy && ev.kind === 'attack'
      const forward = downed || mosaicEnemy ? 0 : a.forward
      out = { ...out, forward, pose: downed || poseKept ? out.pose : a.pose }
    }
    // のけぞりは、すでに命中した最後の damage ヒットから測る（複数ヒット #879 はヒットごとに再トリガされる）
    const tl = this.timelineOf(ev)
    let latest: { sinceHit: number; downs: boolean } | null = null
    for (const hit of ev.hits) {
      if (hit.target.side !== side || hit.target.index !== index || hit.kind !== 'damage') continue
      const sinceHit = active.elapsed - hitTimeOf(tl.hitAt, hitRound(hit), tl.hitInterval)
      if (sinceHit < 0) continue
      if (!latest || sinceHit <= latest.sinceHit) latest = { sinceHit, downs: hit.hpAfter <= 0 }
    }
    if (latest) {
      const t = sampleTarget('damage', latest.sinceHit, latest.downs, this.motionTiming)
      out = {
        ...out,
        recoil: t.recoil,
        pose: t.pose,
        downProgress: t.downProgress,
        tilt: t.tilt,
        vanish: t.vanish,
      }
    }
    return this.withWeakPose(side, ent, hp, out)
  }

  /**
   * 瀕死ポーズ (#1194)。味方の（演出に合わせた表示上の）HP 割合が閾値未満で、いま待機（idle）の姿のときだけ weak にする。
   * down・のけぞり・行動中のポーズ・勝利は idle ではないので優先される（down > hurt/行動 > weak > idle）。
   * 勝利の待機中（決着の演出が終わってから）は勝ちポーズの交互表示に使う idle のコマも weak にしない。敵は対象外
   */
  private withWeakPose(
    side: 'party' | 'enemy',
    ent: { maxHp: number } | undefined,
    hp: number,
    sample: TargetSample & { forward: number }
  ): TargetSample & { forward: number } {
    if (side !== 'party' || sample.pose !== 'idle' || !ent) return sample
    // 勝利ポーズ側（restingSample の won）と同じく、決着の行動の演出が終わるまでは weak のまま
    if (this.engine.getState().phase === 'victory' && !isPlaybackBusy(this.playback)) return sample
    return isWeakHp(hp, ent.maxHp, this.weakThreshold) ? { ...sample, pose: 'weak' } : sample
  }

  /**
   * 全員のいまの姿を container・影・スプライトの絵に反映する。位置は placeEntityView が置いた基準位置にずれを足す
   * （アクスタの板・台座は container の子なので一緒に動く。地面の影は別層なので同じ横ずれを足す）。
   */
  private applyMotionFrame(): void {
    if (this.presentation !== 'ff') return
    const apply = (side: 'party' | 'enemy', views: EntityView[]) => {
      views.forEach((view, index) => {
        if (!view.slotRef) return
        const m = this.sampleEntity(side, index)
        // ポーズの絵に差し替える。無ければ 1 枚絵のまま（down は無ければ沈み込みで表す）
        const resolved = resolvePose(m.pose, view.poseVisuals)
        const vis = resolved?.value ?? view.baseVisual
        view.shownPose = resolved?.pose ?? 'idle'
        if (this.bt)
          this.bt.pose(
            side,
            index,
            m.pose,
            resolved?.pose ?? null,
            (resolved?.value ?? view.baseVisual)?.path ?? null,
            // 倒れの絵が無い者は、沈み込み（sink）か傾き（tilt）で倒れを表す
            m.pose === 'down' && resolved?.pose !== 'down'
              ? this.isAcrylicStand() && view.acrylicBack
                ? 'tilt'
                : 'sink'
              : null
          )
        const hasDownVisual = m.pose === 'down' && resolved?.pose === 'down'
        if (vis && vis !== view.shownVisual) this.showVisual(view, vis)
        // 武器レイヤー (#1027): 絵が変わらない間（placeEntityView が呼ばれない）も、ポーズの変換を当て直す
        this.updateWeapon(view)
        // 前（相手陣営）は味方が左・敵が右。のけぞりは逆向き
        const dir = side === 'party' ? -1 : 1
        // 横のずれは、動いた後の枠（板・台座のはみ出し込み）が画面端から余白を引いた範囲に収まるよう止める
        const slot = view.slotRef
        const pad = view.unit * MOTION_EXTENT_PAD
        const rawDx = (m.forward * dir - m.recoil * dir) * view.unit
        // 登場スライド (#1037) の dx は、画面外から出発するのでクランプの後で足す
        const dx =
          clampMotionDx(
            rawDx,
            slot.x - pad,
            slot.x + slot.width + pad,
            MOTION_SCREEN_MARGIN,
            this.screenWidth - MOTION_SCREEN_MARGIN
          ) + this.entranceDx(side)
        // アクスタ表示 (#953): 足元（スプライト下端中央）を支点に傾く。被弾は山形に倒れ気味、死亡は fallDeg まで倒れる。
        // 向きはのけぞりと同じ（攻撃側と反対）。倒れた絵（down）がある者は絵の差し替えで倒れを表すので、死ぬ被弾でも傾けない（生き残る被弾の傾きは付く）。
        // 倒れの絵が無い者は、従来の沈み込みでなく回転で倒れる
        const stand = this.isAcrylicStand() && !!view.acrylicBack
        // down の絵で倒れを表す者（死ぬ被弾を含む）は、絵が切り替わる瞬間に傾きが 0 へ跳ばないよう、被弾からも傾けない
        const angleDeg = stand ? (m.dying && view.poseVisuals.down ? 0 : m.tilt) : 0
        const dy = hasDownVisual || stand ? 0 : m.downProgress * SINK_DISTANCE * view.unit
        let mosaic: number | null = null
        if (stand && angleDeg !== 0 && view.sprite) {
          const px = view.sprite.x + view.sprite.width / 2
          const py = view.sprite.y + view.sprite.height
          view.container.pivot.set(px, py)
          view.container.position.set(view.baseX + dx + px, view.baseY + dy + py)
          view.container.rotation = ((-dir * angleDeg) / 180) * Math.PI
        } else {
          view.container.pivot.set(0, 0)
          view.container.rotation = 0
          view.container.position.set(view.baseX + dx, view.baseY + dy)
        }
        // 倒れた絵があるなら味方は不透明のまま（敵は他と同じく薄くする）。無ければ沈みながら薄くする
        // アクスタの敵は薄くせず、倒れ切ったあとモザイクで消える（vanish 1 で消える）。アクスタの味方は倒れたまま残る
        const fade = stand || (side === 'party' && hasDownVisual) ? 0 : m.downProgress
        view.container.alpha = 1 - (1 - DEAD_ALPHA) * fade
        // 召喚の演出 (#1268): 味方は絵・台座・影ごと消えて、終わりに戻る（下のステータス窓は残る）
        if (side === 'party' && !this.isPickedTarget(view)) {
          view.container.alpha *= this.summonPartyPresence()
        }
        if (stand && side === 'enemy' && m.vanish > 0) {
          if (m.vanish >= 1) view.container.alpha = 0
          else
            mosaic = Math.max(
              1,
              Math.round(1 + m.vanish * (this.motionTiming.vanishMosaicMaxSize - 1))
            )
        }
        // 敵の名前・HP ラベルも本体の横ずれと薄れに追従させる (#745)
        if (view.label) {
          view.label.position.set(view.labelBaseX + dx, view.labelBaseY)
          view.label.alpha = view.container.alpha
        }
        const sh = view.acrylicShadow
        if (sh) {
          sh.position.set(view.shadowBaseX + dx, view.shadowBaseY)
          // アクスタの傾き (#953): 影の pivot は足元なので、絵と同じ角度で回せば同じ足元を支点に絵と一緒に傾く
          sh.rotation = view.container.rotation
          sh.alpha = view.container.alpha
        }
        // モザイクは敵の攻撃の通知（自己モザイク）だけ。味方の被弾は hurt ポーズ絵 + のけぞりで表す
        this.applySelfMosaic(
          view,
          side === 'enemy' ? (mosaic ?? this.enemyAttackMosaicSize(index, m.downProgress)) : null
        )
      })
    }
    apply('enemy', this.enemyViews)
    apply('party', this.partyViews)
  }

  /** 行動の時間割。同じ行動の間は同じ値なので 同じ event オブジェクトの間は使い回す（毎フレーム・全員ぶん組み直さない） */
  private timelineOf(ev: BattleActionEvent): ReturnType<typeof eventTimeline> {
    const c = this.timelineCache
    if (c && c.event === ev && c.timing === this.motionTiming) return c.tl
    const tl = eventTimeline(ev, this.motionTiming, this.extraDownMsFor(ev))
    this.timelineCache = { event: ev, timing: this.motionTiming, tl }
    return tl
  }

  /** 敵の自己モザイクが有効か（selfMosaicMs と最大サイズが共に有効。default は selfMosaicMs=0 で無効） */
  private enemySelfMosaicEnabled(): boolean {
    const T = this.motionTiming
    return T.selfMosaicMs > 0 && T.selfMosaicMaxSize >= 2
  }

  /**
   * 敵の攻撃通知 (sit-by-me #64): 攻撃する敵 index 自身のアクスタが、行動の頭で一瞬粗いモザイクになって戻る。
   * 敵は踏み出さない。山の長さは `min(selfMosaicMs, 行動の長さ)`、最大は selfMosaicMaxSize。
   * 敵の通常攻撃（attack）で、倒れていない間だけ（miss でも出る）。無効（default）・該当なしは null。
   * downProgress は applyMotionFrame が計算済みの値を受け取る（sampleEntity を二重に計算しない）
   */
  private enemyAttackMosaicSize(index: number, downProgress: number): number | null {
    if (!this.enemySelfMosaicEnabled()) return null
    const T = this.motionTiming
    const active = this.playback.active
    if (!active) return null
    const ev = active.event
    if (ev.kind !== 'attack' || ev.actor.side !== 'enemy' || ev.actor.index !== index) return null
    if (downProgress > 0) return null
    const len = Math.min(T.selfMosaicMs, this.timelineOf(ev).duration)
    const pulse = samplePixelatePulse(active.elapsed, len, T.selfMosaicMaxSize)
    return pulse.done ? null : pulse.size
  }

  /** size が 2 以上の間だけ自分のフィルタを足し、size を更新する。1 以下・null なら外す（他のフィルタには触れない） */
  private applySelfMosaic(view: EntityView, size: number | null): void {
    if (size === null || size < 2) {
      this.clearSelfMosaic(view)
      return
    }
    if (!view.selfMosaic) {
      const f = new PixelateFilter(1)
      f.resolution = 'inherit'
      view.selfMosaic = f
      view.container.filters = [...(view.container.filters ?? []), f]
    }
    view.selfMosaic.size = size * this.uiScale
  }

  private clearSelfMosaic(view: EntityView): void {
    const f = view.selfMosaic
    if (!f) return
    view.selfMosaic = null
    const rest = (view.container.filters ?? []).filter((x) => x !== f)
    view.container.filters = rest.length > 0 ? rest : null
    f.destroy()
  }

  /** 武器レイヤーの JSON は同じパスを何度も読まない（味方ごとに同じ catalog を指すため） */
  private weaponJson = new Map<string, Promise<unknown>>()

  private fetchWeaponJson(path: string | undefined): Promise<unknown> {
    if (!path) return Promise.resolve(undefined)
    const url = resolveRpgDataPath(this.opts.assetBaseUrl, path)
    let p = this.weaponJson.get(url)
    if (!p) {
      p = fetch(url)
        .then((r) => (r.ok ? r.json() : undefined))
        .catch((e) => {
          console.warn(`[BattleScreen] failed to load weapon json "${url}":`, e)
          return undefined
        })
      this.weaponJson.set(url, p)
    }
    return p
  }

  /** 刀の絵と JSON を読み込んで武器レイヤーを作る (#1027)。読めない・柄アンカーが決まらないときは警告して刀なし（従来どおり） */
  private async loadWeapon(view: EntityView, spec: BattleWeaponSpec): Promise<void> {
    try {
      const [layers, catalog, overrides] = await Promise.all([
        this.fetchWeaponJson(spec.layers),
        this.fetchWeaponJson(spec.catalog),
        this.fetchWeaponJson(spec.overrides),
      ])
      // 刀の絵の指定が無ければ catalog の先頭の刀
      const image =
        spec.image ?? (spec.catalog ? firstCatalogImage(catalog, spec.catalog) : undefined)
      if (!image) {
        console.warn('[BattleScreen] weapon: 刀の絵が決まりません（刀なし）')
        return
      }
      if (spec.layers && layers === undefined) {
        console.warn(
          `[BattleScreen] weapon "${image}": layers JSON "${spec.layers}" が読めません（変換が無いので刀は出ません）`
        )
      }
      spec = { ...spec, image }
      const tex = (await Assets.load(resolveRpgImagePath(this.opts.assetBaseUrl, image))) as Texture
      if (this.destroyedFlag || view.container.destroyed || !view.sprite) return
      applyBattleTextureFilter(tex, !!this.opts.pixelArt)
      const rig = buildWeaponRig(spec, layers, catalog, overrides)
      if (!rig) {
        console.warn(`[BattleScreen] weapon "${image}": 柄アンカーが決まりません（刀なし）`)
        return
      }
      const sprite = new Sprite(tex)
      sprite.visible = false
      view.container.addChildAt(sprite, view.container.getChildIndex(view.sprite) + 1)
      view.weapon = { sprite, rig, front: true }
      this.updateWeapon(view)
    } catch (e) {
      console.warn(`[BattleScreen] failed to load weapon "${spec.image ?? '(catalog 先頭)'}":`, e)
    }
  }

  /**
   * 武器レイヤーを、表示中のポーズの変換で置き直す (#1027)。人物の絵（透過を切り詰めた範囲）に対する比で置くので、
   * 縮尺・アクスタの配置・傾きに依らない（container の子）。ポーズに刀が無ければ隠す。
   */
  private updateWeapon(view: EntityView): void {
    const w = view.weapon
    const sprite = view.sprite
    if (!w || w.sprite.destroyed) return
    if (!sprite) {
      w.sprite.visible = false
      return
    }
    const found = resolveWeaponForPose(w.rig, view.shownPose)
    if (!found) {
      w.sprite.visible = false
      return
    }
    if (w.front !== found.front) {
      view.container.removeChild(w.sprite)
      const i = view.container.getChildIndex(sprite)
      view.container.addChildAt(w.sprite, found.front ? i + 1 : i)
      w.front = found.front
    }
    const b = opaqueBounds(sprite.texture)
    const pl = computeWeaponPlacement(
      found.transform,
      { width: w.sprite.texture.width, height: w.sprite.texture.height },
      {
        x: sprite.x + b.x * sprite.width,
        y: sprite.y + b.y * sprite.height,
        width: b.w * sprite.width,
        height: b.h * sprite.height,
      }
    )
    w.sprite.anchor.set(w.rig.anchor.x, w.rig.anchor.y)
    w.sprite.position.set(pl.x, pl.y)
    w.sprite.scale.set(pl.scaleX, pl.scaleY)
    w.sprite.rotation = pl.rotation
    w.sprite.visible = true
  }

  /** スプライトの絵（と acrylic の板・影）を差し替えて、その絵で置き直す */
  private showVisual(view: EntityView, vis: PoseVisual): void {
    if (!view.sprite) return
    view.shownVisual = vis
    view.sprite.texture = vis.texture
    if (view.acrylicPlate && vis.plate) {
      view.acrylicPlate.texture = vis.plate.texture
      view.acrylicPlatePad = vis.plate.pad
      view.acrylicPlateScale = vis.plate.scale ?? 1
      if (view.acrylicShadow && vis.plate.shadow) {
        view.acrylicShadow.texture = vis.plate.shadow
        view.acrylicShadowFoot = vis.plate.foot ?? { x: 0, y: 0 }
        view.acrylicShadow.pivot.set(view.acrylicShadowFoot.x, view.acrylicShadowFoot.y)
      }
    }
    this.placeEntityView(view, view.slotRef ?? undefined)
  }

  /** ポーズ別の絵を読み込む。読めなかったポーズは無いものとして扱う（1 枚絵のまま） */
  private async loadPoseVisuals(
    view: EntityView,
    poses: NonNullable<BattleEntity['poses']>
  ): Promise<void> {
    // ポーズの画像は並列に読む。読めなかったポーズは無いものとして扱う
    await Promise.allSettled(
      (Object.entries(poses) as [BattlePose, string][]).map(async ([key, path]) => {
        try {
          const tex = (await Assets.load(
            resolveRpgImagePath(this.opts.assetBaseUrl, path)
          )) as Texture
          applyBattleTextureFilter(tex, !!this.opts.pixelArt)
          if (this.destroyedFlag || view.container.destroyed) return
          // ポーズの板は基本の絵の縮尺で帯を作る (#853)。基本の絵が先に読めていなければ（まれ）従来どおり自身の縮尺
          const plate = view.acrylicBack
            ? this.getAcrylicPlate(tex, view.baseVisual?.texture)
            : null
          view.poseVisuals[key] = { texture: tex, plate, path }
          this.traceLoad(view, key, true, path)
        } catch (e) {
          this.traceLoad(view, key, false, path)
          console.warn(`[BattleScreen] failed to load pose "${key}" "${path}":`, e)
        }
      })
    )
    if (this.destroyedFlag || view.container.destroyed) return
    this.applyMotionFrame()
  }
}
