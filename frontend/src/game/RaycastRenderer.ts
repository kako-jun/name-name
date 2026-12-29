/**
 * PixiJS ベースの一人称レイキャスティング RPG レンダラー。
 *
 * 見下ろしと同じ RPGProject を受け取り、同じタイルマップ・NPC を
 * 一人称視点で描画する。壁は TREE/WATER、NPC は距離ソート billboard。
 * 操作は WASD/矢印キー + Q/E（左右ストレイフ）、Enter/Space で正面 NPC と会話。
 */

import type { FlagValue } from '../types'
import { Application, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { UiNpcData, UiRpgTrigger, RPGProject, TILE_COLORS_HEX, TileType } from '../types/rpg'
import { DialogBox } from './DialogBox'
import { fieldDialogOptions, normalizeDialogStyle, type DialogStyle } from './ffDialog'
import { isEditableTarget } from './inputGuards'
import { resolveNpcPortrait, stripExpressionDirectives } from './npcDialog'
import { resolveRpgImagePath } from './novelLayout'
import {
  NPC_ANIM_PERIOD_MS,
  clampFrames,
  clearDemoSheetCache,
  directionToRow,
  loadNpcSpriteSheet,
  type NpcSpriteSheet,
} from './npcSpriteSheet'
import {
  computeEffectiveFogMaxDist,
  computeFloorRowDist,
  computeFloorStepWallYRange,
  computeWallYRange,
  consumeTurnAnim,
  marchRay,
  projectNpcToScreen,
  resolveCeilingHeight,
  resolveFloorHeight,
  sampleFloorTileColor,
  samplePaletteFloorColor,
  type PaletteFloorSpec,
} from './raycastProjection'
import {
  clearDemoWallCache,
  clearSkyTextureCache,
  clearStackedWallCache,
  computeWallTextureCrop,
  computeWallU,
  getStackedWallSheet,
  loadSkyTexture,
  loadWallTexture,
  TEXTURE_HEIGHT as WALL_TEXTURE_HEIGHT,
  uToColumn,
  type WallTextureKind,
  type WallTextureSheet,
} from './wallTextureSheet'
import {
  FLOOR_COLORS,
  FLOOR_PATTERNS,
  floorTileKind,
  normalizeRaycastPalette,
  raycastWallBaseColor,
  resolveChromeColors,
  resolveSurfaceColor,
  type RaycastChromeColors,
  type RaycastPalette,
} from './raycastPalette'
import { formatHeightError, validateMapHeights } from './mapValidation'
import {
  attachTouchInput,
  DIALOG_JUST_SHOWN_GUARD_MS,
  suppressNextTouchTap,
  type SwipeDirection,
} from './touchInput'
import { TouchMenuOverlay, DQ4_COMMANDS, type Dq4CommandId } from './TouchMenuOverlay'
import { MinimapOverlay } from './MinimapOverlay'
import type { BattleScreen } from './BattleScreen'
import type { BattleEntity } from './spellDsl'
import { enemyLayoutField, rollEncounter } from './encounter'
import { posesField } from './battleMotion'
import { lootField, type BattleResult } from './loot'
import { affinityField } from './affinity'
import {
  DEFAULT_FIELD_BATTLE_SETTINGS,
  FieldInputGate,
  buildScriptedBattle,
  closeFieldBattle,
  openFieldBattle,
  readFieldBattleSettings,
  type FieldBattleSettings,
  type ScriptedBattleSetup,
} from './fieldBattle'
import { EventRunner, type NpcMover } from './eventRunner'
import {
  applyBattleFlags,
  createGameStateBranchHost,
  EventFlags,
  EventChoiceLayer,
} from './eventBranch'
import { triggerDoneKey } from './TopDownRenderer'
import { configureTrace } from '../trace/trace'
import type { BattleEffects } from './battleEffects'
import { loadBattleEffects } from './battleEffectsLoader'
import { battleTransitionParams, isBattleTransitionEnabled } from './battleTransition'
import { FieldBattleTransition, type FieldBattleTransitionHooks } from './fieldBattleTransition'
export { rollEncounter } from './encounter'

interface NPCRuntime {
  data: UiNpcData
  x: number // tile-grid center (x + 0.5)
  y: number
  /** 現在の向き。初期値は data.direction、NpcMove で更新される（スプライトの行選択に使う） */
  direction: DirectionLabel
  container: Container
  /** billboard sprite。初期状態は `Texture.WHITE` を `data.color` で tint した単色矩形。
   *  スプライトがロードされたら texture を差し替え、tint はフォグ用途に再利用する */
  sprite: Sprite
  /** 前方 z-buffer 遮蔽用の列単位マスク */
  mask: Graphics
  /** ロード済みのスプライトシート。null の場合は単色 billboard のまま */
  sheet: NpcSpriteSheet | null
  /** アニメ位相オフセット（ms） */
  phaseOffset: number
}

type DirectionLabel = 'up' | 'down' | 'left' | 'right'

/**
 * y-side（side=1）壁の基底シェード色。
 * 立体感維持のため 0.7 倍で暗めにした白を `applyFog` のベースにする。
 * 毎フレーム `darken(0xffffff, 0.7)` を呼ぶのは無駄なのでモジュール定数に昇格。
 */
const SIDE_SHADE_BASE = darken(0xffffff, 0.7)

/**
 * perpDist / 段差 depth の極小値クランプ閾値。
 *
 * 0 除算に近い極小距離で `h / perpDist` が青天井に発散するのを防ぐための下限。
 * 壁（perpDist）と段差（crossDepth）の両方で同じ値を共有して、挙動の整合性を保つ。
 * モジュール定数化（N5）。
 */
const MIN_DEPTH = 0.0001

/**
 * 床 floor casting で使うプレイヤー視点高さ（タイル単位）。
 * `computeWallYRange` の暗黙仮定（lineHeight / 2 が地面位置）と同じ規約。
 * 0.5 = プレイヤーが床から半タイル分の高さに目を持つ＝壁の真ん中が地平線に並ぶ。
 */
const FLOOR_CAMERA_Z = 0.5

/** 2π。`normalizePlayerAngle` と `turnAnimMaxAbs` で共有。 */
const TAU = Math.PI * 2

export class RaycastRenderer {
  private app: Application
  private worldLayer: Container
  private wallSpritesContainer: Container
  /** 段差壁面用 Sprite プールの Container（Issue #88 Phase 2-7a）。
   *  メインの壁（`wallSpritesContainer`）の後（= 手前）に addChild して、段差壁は壁よりも
   *  重ね合わせ順で上に描画される。段差は最終壁の「手前」に位置するため、視覚的に手前に描くのが正しい。
   *  zIndex による厳密な距離ソートは行わない（段差は常に手前、壁は常に奥の MVP 方針）。 */
  private stepWallSpritesContainer: Container
  private npcLayer: Container
  private dialogBox: DialogBox | null = null
  /** 会話窓のスタイル (#840)。frontmatter `dialog_style:` の値。`init()` より前に渡す（窓は init で作る）。未指定・`ff`・`dq` 以外は従来の窓 */
  private dialogStyle: DialogStyle | undefined = undefined
  /** Raycast パレット (#1287)。frontmatter `raycast_palette:` の値。`init()` より前に渡す（テクスチャは load で作る）。未指定・不正値は undefined = 従来描画 */
  private raycastPalette: RaycastPalette | undefined = undefined
  /** パレットモードの床サンプル表（tile 数値 → base/speckle/pattern）。パレット設定時に構築 */
  private paletteFloorTable: Readonly<Record<number, PaletteFloorSpec>> | null = null
  /** パレットモードの UI クローム配色（会話窓・メニュー・ミニマップ枠）(#1297)。パレット設定時に構築し、init で各部品へ渡す */
  private chromeColors: RaycastChromeColors | undefined = undefined
  /** パレットモードの空スプライト。worldGraphics の直後・壁より奥に置く (#1287) */
  private skySprite: Sprite | null = null
  /** パレットモードの空テクスチャ（loadSkyTexture のキャッシュ参照。破棄は cache 側） */
  private skyTexture: Texture | null = null
  private menuOverlay: TouchMenuOverlay | null = null
  private minimap: MinimapOverlay | null = null
  /** NPC イベント・トリガーの実行器。TopDown と同じ EventRunner を使う (#1080) */
  private eventRunner: EventRunner | null = null
  /** イベント実行中の入力ロック。TopDown の #197 と同じ規約（実行中は移動・メニューを止める） */
  private inputLocked = false
  /** `[フラグ:]` などのフラグ (#1069)。`load()` をまたいで残る */
  private readonly eventFlags = new EventFlags()
  /** `[選択]` の画面 (#1069) */
  private readonly eventChoice = new EventChoiceLayer(() => {
    if (!this.initialized) return null
    this.menuOverlay?.hideMenu()
    return {
      parent: this.app.stage,
      width: this.screenWidth,
      height: this.screenHeight,
      resolution: this.app.renderer.resolution,
      canvas: this.app.canvas,
    }
  })
  /** load() で受け取ったプロジェクト全体。イベント・トリガー・脚本戦闘の参照に使う (#1080) */
  private gameData: RPGProject | null = null
  /** 脚本制御の戦闘 (#741) の結果を待っている `startScriptedBattle` の解決関数。TopDown と同じ */
  private scriptedResolve: ((result: BattleResult | null) => void) | null = null
  /** エンカウントで戦闘に入った歩の踏み込みトリガー。戦闘終了後に発火する（TopDown #198 と同じ） */
  private deferredStepTrigger: { x: number; y: number } | null = null
  private battleScreen: BattleScreen | null = null
  /** 戦闘の開始・終了の画面遷移 (#830)。`battle_transition: ff` / `ff-mosaic` のときだけ使う。演出中の状態はここが private で持つ */
  private transition: FieldBattleTransition
  private detachTouchInput: (() => void) | null = null
  /** 確率エンカウント (#172) */
  private encounterRate: number = 0
  private encounterGroups: string[] = []
  private masterMonsters: Record<string, import('../types').MonsterDef> = {}
  /** パーティマスター (#175)。`hero` 既定 ID を最優先で使う */
  private masterParty: Record<string, import('../types').PartyMemberDef> = {}
  /** masterParty の定義順（整数風 ID でも出現順を保つため別持ち） */
  private masterPartyOrder: string[] = []
  private masterSpells: Record<string, import('../types').SpellDef> | undefined
  private masterSkills: Record<string, import('../types').SkillDef> | undefined
  private masterStatuses: Record<string, import('../types').StatusDef> | undefined
  private masterMagicites: Record<string, import('../types').MagiciteDef> | undefined
  private masterJobs: Record<string, import('../types').JobDef> | undefined
  /** アイテムマスター (#831)。戦利品のログの表示名だけに使う */
  private masterItems: Record<string, import('../types').ItemDef> | undefined
  /** 戦闘が終わって画面を畳んだ直後に結果（経験値・ゴールド・戦利品）を受け取るホスト側のハンドラ (#831) */
  private battleEndHandler: ((result: BattleResult) => void) | undefined
  /** 戦闘画面の設定（frontmatter 由来）。読み方と既定値は fieldBattle.ts が正本 (#784) */
  private battleSettings: FieldBattleSettings = { ...DEFAULT_FIELD_BATTLE_SETTINGS }
  /** `battle_effects` (#941) の読み込み済み宣言と、再 load で古い読み込みを捨てるための世代 */
  private battleEffects: BattleEffects | undefined = undefined
  private battleEffectsToken = 0
  /** プロジェクトのアセットのベース URL (#746)。NPC スプライト・NPC 顔・戦闘の画像パス解決に使う。未設定ならパスをそのまま読む */
  private assetBaseUrl: string | undefined = undefined
  private stepCounter: number = 0
  /** 戦闘直後の連続エンカウント抑止カウンタ。残歩数だけ抽選をスキップする (#172) */
  private encounterCooldown: number = 0
  /**
   * updateMovement でのタイルまたぎ検出用。
   * 前フレームのタイル座標を保持し、整数グリッドが変化したときにエンカウント抽選を呼ぶ。
   * false は未初期化（最初の load() 後の最初フレームで初期化する）。
   */
  private prevTileInitialized: boolean = false
  private prevTileX: number = 0
  private prevTileY: number = 0
  /**
   * resize 時のミニマップ再描画に使う NPC リスト（#149）。
   *
   * 責務: rebuildNpcObjects を呼ぶすべての経路でこの cache も同期更新する。
   * 現状は load() 時のみ rebuildNpcObjects が呼ばれるが、将来イベントで NPC を
   * 動的に出現・消滅させる場合（例: 戦闘前後・スクリプト発火）も rebuildNpcObjects
   * 経由で更新する設計に倒すこと。
   */
  private cachedNpcDataForMinimap: ReadonlyArray<import('../types/rpg').UiNpcData> = []

  private worldGraphics: Graphics | null = null

  /** 壁用ストライプ Sprite プール。index = stripe index。texture/tint/visible を毎フレーム更新する。
   *  不変条件: `wallSpritesContainer.children[i] === this.stripeSprites[i]`（ensureStripePool が維持） */
  private stripeSprites: Sprite[] = []

  /** 段差壁面用 Sprite プール（Issue #88 Phase 2-7a）。
   *  1 列につき最大 `MAX_STEPS_PER_COLUMN` 個まで段差を重ね描きできる。フラットな配列で
   *  管理し、index = `stripeIdx * MAX_STEPS_PER_COLUMN + slot`。毎フレーム visible=false で
   *  初期化し、描画した slot だけ true にする。
   *  不変条件: `stepWallSpritesContainer.children[i] === this.stepWallSprites[i]`。 */
  private stepWallSprites: Sprite[] = []

  /** 壁ストライプの perpDist を格納する z-buffer。NPC billboard の遮蔽判定で参照。
   *  stripe プールと一緒にサイズ同期して再利用（毎フレーム new を避ける） */
  private zBuffer: Float32Array = new Float32Array(0)

  /** 壁ストライプの上端画面 Y を格納するバッファ（Issue #80 Phase 2）。
   *  NPC mask の壁高さ連動遮蔽で参照する。壁が描画されなかった列は `screenHeight`
   *  （= 遮蔽なし相当、min(segEndY, wallTopY) で制約がかからない値）で埋める。
   *  zBuffer と同じ index 対応で、ensureStripePool でサイズ同期される。 */
  private wallTopYBuffer: Float32Array = new Float32Array(0)

  /** 壁テクスチャ（TREE / WATER）。ロード完了後に使用、未ロード中は色ベタ fallback */
  private treeTexture: WallTextureSheet | null = null
  private waterTexture: WallTextureSheet | null = null

  private mapTiles: number[][] = []
  /** タイルごとの壁高さ（[y][x]、1.0 = 従来挙動）。undefined 時は全タイル 1.0 扱い（Issue #49 Phase 1） */
  private wallHeights?: number[][]
  /** タイルごとの床高さ（[y][x]、0.0 = 地面標準）。undefined 時は全タイル 0.0 扱い（Issue #84） */
  private floorHeights?: number[][]
  /** タイルごとの天井高さ（[y][x]、1.0 = 標準）。undefined 時は全タイル 1.0 扱い（Issue #87）。
   *  ジャンプ時の頭ぶつけ判定に使う。視覚的な天井レンダリングは別 Issue */
  private ceilingHeights?: number[][]
  private mapWidth = 0
  private mapHeight = 0
  /** スプライトシートセルサイズ（マップの tileSize と揃える）。NPC テクスチャ切り出しで使用 */
  private tileSize = 32

  private npcs: NPCRuntime[] = []

  // Player state (continuous)
  private playerX = 0
  private playerY = 0
  private playerAngle = 0 // radians; 0 = +x (right)
  /** load() で確定した開始位置・向き（タイル中心座標）。状態が壊れたときの復帰先 (#1276) */
  private spawnX = 0.5
  private spawnY = 0.5
  private spawnAngle = 0
  /** プレイヤーの上下視線（rad）。正で上向き（画面中央が下にシフト）。Issue #80 Phase 2 */
  private playerPitch = 0
  /** ジャンプ由来のカメラ高さオフセット（タイル単位、足元の床面からの相対高）。
   *  0 = 床面、正でジャンプ中。Issue #80 Phase 2-2（旧 playerZ）。Issue #84 でリネーム。 */
  private playerJumpZ = 0
  /** プレイヤーの鉛直方向速度（タイル/秒）。正で上昇中、負で落下中。Issue #80 Phase 2-2 */
  private playerVZ = 0
  /** 現在踏んでいるタイルの床高さ（タイル単位、0 = 地面標準）。Issue #84。
   *  移動で踏みしめた瞬間に `resolveFloorHeight` で更新（補間なし）。
   *  カメラ総オフセット = playerGroundZ + playerJumpZ。 */
  private playerGroundZ = 0

  private screenWidth = 0
  private screenHeight = 0

  // FOV 60°: 標準 FPS 相当（Doom/Wolf3D の 60° と同じ）。
  // 実装上はカメラ平面ベクトルの長さが tan(fov/2) で決まり、広すぎると魚眼歪みが強く、狭すぎると閉塞感が出る。
  private readonly fov = (Math.PI / 180) * 60
  // 1 列あたり 2px 幅で描画。1px だと本数が増えて CPU コストが重く、4px 以上だと縦縞が目立つため 2 を採用。
  private readonly stripeWidth = 2
  // 移動速度 3 tiles/s: 見下ろし版（TopDownRenderer）と同等の歩行感。速すぎると壁接触の判定違和感が出やすい。
  private readonly moveSpeed = 3
  // 旋回速度 3 rad/s: 1 回転に約 2.1 秒。FPS の標準より遅めだが、ADV で酔いにくいことを優先。
  private readonly rotSpeed = 3
  // スワイプ 90° ターンのアニメーション角速度（rad/s）。π/2 ≈ 1.57 rad を約 0.16s で回す。
  // 瞬間スナップだと方向感覚を失うため補間する。残角度（rad、符号付き）を保持し、毎フレ消費。
  private readonly turnAnimSpeed = 10
  // 連打時の残量上限（±rad）。±2π = フル 1 回転分まで許容（4 連打で同じ向きに戻る挙動を
  // 維持しつつ、100 連打で 16 秒回り続ける事故は防ぐ）。turnAnimSpeed=10rad/s なら最悪 0.63s
  // で消化完了するため、連打中に方向感覚を失うリスクは限定的。
  private readonly turnAnimMaxAbs = TAU
  private turnAnimRemaining = 0
  // pitch 速度 1.5 rad/s: 旋回より遅め。最大 ±0.4 rad なので押しっぱなしで約 0.27 秒で端に到達する程度。
  // Issue #80 Phase 2: PageUp/PageDown キーで連続変化させる。
  private readonly pitchSpeed = 1.5
  // pitch クランプ ±0.4 rad（≒ ±23°）。Lodev 方式の `Math.tan(pitch) * h/2` でも 0.4 rad で
  // h/2 の約 42% シフトに収まり、画面外破綻を起こさない目安。広げすぎると床/天井が破綻して見える。
  private readonly pitchMaxAbs = 0.4
  // ジャンプ初速 3.0 タイル/秒、重力 12.0 タイル/秒^2（Issue #80 Phase 2-2）。
  // 最高到達高 = v^2 / (2g) = 9 / 24 = 0.375 タイル分、滞空時間 = 2v/g = 0.5 秒。
  // 控えめだが視点が変わる感覚は十分得られる程度の設定。連続ジャンプ防止のため着地中のみ受け付ける。
  private readonly jumpInitialV = 3.0
  private readonly gravity = 12.0
  // フォグ上限 12 タイル: マップサイズ（通常 16x12 前後）に対して「遠くの壁は薄く霞む」ことを狙った値。
  // 大きくすると遠景まで鮮明に見えて没入感が減り、小さくすると視界が狭く感じる。
  private readonly fogMaxDist = 12
  // NPC スプライトサイズ算出時の深度下限。極小 transformY でスプライト高が青天井に肥大化するのを防ぐ。
  // 0.1 = 画面高の10倍まで許容 → drawStart/End の既存クランプで画面内に収まるサイズ。
  // 幾何的な位置（spriteScreenX）や z-buffer 比較には適用しない（遮蔽整合性のため）。
  private readonly npcSpriteMinDepth = 0.1

  // 1 列あたり記録・描画する段差壁の最大数（Issue #88 Phase 2-7a）。
  // DDA ループ中、プレイヤーから壁タイルまでの間に通過するタイル境界のうち、手前から数個だけ描く。
  // 通常のマップで視界内にある段差は 1-2 個程度のため 3 で十分。奥にある段差は手前の段差/壁に
  // 遮蔽される可能性が高く、見えなくても実害は小さい。
  //
  // Q2: 値 3 は現状「推測値」。実測データに基づくチューニングは未実施。典型的な 16x12 マップでの
  // 段差分布（中央階段 2 段 + 崖 1 段）を想定しているが、広大で段差密度の高いマップを導入する
  // ときは fps / 可視段差欠落率 を計測して再調整する。
  private readonly maxStepsPerColumn = 3

  private keys = new Set<string>()
  /** 戦闘をまたぐキー入力状態（押下中の矢印キー・離すまで無視・設定中の停止）(#204 / #784) */
  private inputGate = new FieldInputGate()
  private lastTickMs = 0

  private resizeRaf: number | null = null
  private initialized = false

  constructor() {
    this.app = new Application()
    this.transition = new FieldBattleTransition(() => this.app.stage)
    this.worldLayer = new Container()
    this.wallSpritesContainer = new Container()
    this.stepWallSpritesContainer = new Container()
    this.npcLayer = new Container()
    // zIndex で距離ソート（奥→手前）
    this.npcLayer.sortableChildren = true
  }

  async init(container: HTMLElement): Promise<void> {
    const rect = container.getBoundingClientRect()
    this.screenWidth = Math.max(320, Math.floor(rect.width || 800))
    this.screenHeight = Math.max(240, Math.floor(rect.height || 600))

    await this.app.init({
      width: this.screenWidth,
      height: this.screenHeight,
      background: 0x000000,
      antialias: false,
    })

    container.appendChild(this.app.canvas as HTMLCanvasElement)

    this.worldGraphics = new Graphics()
    // 空・床は worldGraphics（奥）、壁ストライプ Sprite は wallSpritesContainer（手前）、
    // 段差壁面 Sprite は stepWallSpritesContainer（さらに手前：メイン壁より手前に位置するため）。
    // NPC は npcLayer（さらに手前）で stage 直下。worldLayer との分離は従来通り
    this.worldLayer.addChild(this.worldGraphics)
    // パレットモードの空スプライト (#1287)。worldGraphics より手前・壁より奥。
    // テクスチャ未ロード / パレット未指定の間は visible=false で、空は従来どおり
    // worldGraphics のベタ塗りが担う
    this.skySprite = new Sprite(Texture.WHITE)
    this.skySprite.visible = false
    this.worldLayer.addChild(this.skySprite)
    this.worldLayer.addChild(this.wallSpritesContainer)
    this.worldLayer.addChild(this.stepWallSpritesContainer)
    this.app.stage.addChild(this.worldLayer)
    this.app.stage.addChild(this.npcLayer)

    this.dialogBox = new DialogBox({
      screenWidth: this.screenWidth,
      screenHeight: this.screenHeight,
      boxHeight: 120,
      fontSize: 18,
      // raycast_palette 指定時は窓もパレット色（背景・名前・枠・本文・帯）にする (#1297)。
      // 未指定は従来の紺窓・黄名前のまま
      ...(this.chromeColors
        ? {
            frameColor: this.chromeColors.frame,
            textColor: this.chromeColors.text,
            ffBandColors: this.chromeColors.bands,
          }
        : {}),
      bgColor: this.chromeColors?.bg ?? 0x000033,
      nameColor: this.chromeColors?.name ?? 0xffe066,
      nameSeparateBox: false,
      // frontmatter `dialog_style: ff` の作品だけ FF 風の窓（上部固定・名前なし・改ページ）(#840)。`dq` は従来の窓のまま名前だけ出さない (#1288)。未指定は従来の下部の窓
      ...fieldDialogOptions({ dialogStyle: this.dialogStyle }),
    })
    this.app.stage.addChild(this.dialogBox)

    // EventRunner: NPC イベント・トリガーのコマンドキューを TopDown と同じ実行器で実行する (#1080)
    const npcMover: NpcMover = {
      moveNpcTo: (name, x, y, speed) => this.moveNpcTo(name, x, y, speed),
    }
    this.eventRunner = this.createEventRunner(this.dialogBox, npcMover)

    // 2D ミニマップ (#149)。マップ寸法は load() で setMap、毎フレ setPlayerAngle で更新。
    // raycast_palette 指定時は枠・背景もパレット色にする (#1297)。マップ内容の色は変えない
    this.minimap = new MinimapOverlay(this.screenWidth, this.screenHeight, {
      corner: 'top-right',
      ...(this.chromeColors
        ? { bgColor: this.chromeColors.bg, frameColor: this.chromeColors.frame }
        : {}),
    })
    this.app.stage.addChild(this.minimap)

    // タッチメニュー: DQ4 ファミコン版相当の左上 2 列 x 4 行コマンドウィンドウ (#178 → #171)
    // raycast_palette 指定時はパネル・枠・文字もパレット色にする (#1297)
    this.menuOverlay = new TouchMenuOverlay(
      this.screenWidth,
      this.screenHeight,
      this.handleMenuSelect,
      {
        items: DQ4_COMMANDS,
        position: 'top-left',
        layout: 'grid-2x4',
        ...(this.chromeColors
          ? {
              panelColors: {
                bg: this.chromeColors.bg,
                frame: this.chromeColors.frame,
                text: this.chromeColors.text,
              },
            }
          : {}),
      }
    )
    this.app.stage.addChild(this.menuOverlay)

    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
    window.addEventListener('resize', this.handleResize)
    window.addEventListener('blur', this.handleBlur)
    this.app.ticker.add(this.onTick)

    // スワイプ移動 + シングルタップでメニュー開閉 (#178)
    this.detachTouchInput = attachTouchInput(this.app.canvas as HTMLCanvasElement, {
      onSwipe: this.handleSwipe,
      onTap: this.handleTap,
    })

    this.initialized = true
  }

  /**
   * 戦闘の結果（経験値・ゴールド・獲得した戦利品、#831）を受け取るハンドラを登録する。
   * 戦闘画面を畳んだ直後（`battle_transition: ff` / `ff-mosaic` では暗転の最も暗い瞬間）に 1 戦闘につき 1 回呼ぶ。
   * エンジンは所持品を持たないので、反映や戦利品の画面を出すのはホスト側。強制終了（`load` / `destroy`）では呼ばない
   */
  setBattleEndHandler(handler: ((result: BattleResult) => void) | undefined): void {
    this.battleEndHandler = handler
  }

  /** frontmatter `choice_style:`（`[選択]` の見た目） */
  setChoiceStyle(style: string | null | undefined): void {
    this.eventChoice.setStyle(style)
  }

  /** ノベルパートで立てたフラグを引き継ぐ (#1069)。`load()` より前に呼ぶ */
  setInitialFlags(flags: Record<string, FlagValue>): void {
    this.eventFlags.fromJSON(flags)
  }

  /** 会話窓のスタイル (#840)。frontmatter `dialog_style:` の値（`ff` / `dq` のみ有効、他は従来の窓）。`init()` より前に呼ぶ */
  setDialogStyle(style: string | null | undefined): void {
    this.dialogStyle = normalizeDialogStyle(style)
  }

  /**
   * Raycast パレット (#1287)。frontmatter `raycast_palette:` の値（`gb` / `fc` のみ有効）。
   * `init()` より前に呼ぶ（テクスチャは load() でパレットに合わせて作る）。
   * 会話窓・メニュー・ミニマップ枠のクローム配色もここで構築し、init() で各部品へ渡す (#1297)。
   * 未指定は従来描画。不正値は警告して無視する（従来描画のまま）。
   */
  setRaycastPalette(palette: string | null | undefined): void {
    const normalized = normalizeRaycastPalette(palette)
    if (typeof palette === 'string' && palette.trim() !== '' && normalized === undefined) {
      console.warn(
        `[RaycastRenderer] raycast_palette の値 "${palette}" は未対応のため無視します（gb / fc のみ）`
      )
    }
    this.raycastPalette = normalized
    this.paletteFloorTable = normalized ? buildPaletteFloorTable(normalized) : null
    this.chromeColors = normalized ? resolveChromeColors(normalized) : undefined
    this.eventChoice.setChromeColors(this.chromeColors)
  }

  /** アセットのベース URL を設定する (#746)。`load()` より前に呼ぶ */
  setAssetBaseUrl(url: string | undefined): void {
    this.assetBaseUrl = url
    this.eventChoice.setAssetBaseUrl(url)
  }

  load(gameData: RPGProject): void {
    this.eventFlags.setScope(gameData.name)
    // 戦闘中に再 load されたら戦闘画面を畳む（古い onClosed が新しいマップの状態を上書きしないよう強制終了）
    this.closeBattle()
    this.dialogBox?.hide()
    // 実行中のイベントはここで捨てる（前のマップのキューが新しいマップで進まないように。
    // EventRunner.destroy() はキューと完了コールバックを落とすだけで、実行器自体は再利用できる）
    this.eventRunner?.destroy()
    // イベント状態のリセット（ロックを解き、保留中の踏み込みトリガーを捨てる）
    this.inputLocked = false
    this.deferredStepTrigger = null
    this.gameData = gameData

    this.mapTiles = gameData.map.tiles
    this.wallHeights = gameData.map.wallHeights
    this.floorHeights = gameData.map.floorHeights
    this.ceilingHeights = gameData.map.ceilingHeights
    this.mapWidth = gameData.map.width
    this.mapHeight = gameData.map.height
    this.tileSize = gameData.map.tileSize

    if (
      this.mapTiles.length !== this.mapHeight ||
      this.mapTiles.some((r) => r.length !== this.mapWidth)
    ) {
      console.warn('[RaycastRenderer] map tiles dimensions mismatch')
    }
    const heightValidation = validateMapHeights(gameData.map)
    if (!heightValidation.ok) {
      for (const err of heightValidation.errors) {
        console.warn(`[RaycastRenderer] ${formatHeightError(err)} — falls back per cell`)
      }
    }

    this.rebuildNpcObjects(gameData.npcs)

    // エンカウント設定 (#172)
    this.encounterRate = gameData.map.encounterRate ?? 0
    this.encounterGroups = gameData.map.encounterGroups ?? []
    this.masterMonsters = gameData.monsters ?? {}
    this.masterParty = gameData.party ?? {}
    this.masterPartyOrder = gameData.partyOrder ?? []
    this.masterSpells = gameData.spells
    this.masterSkills = gameData.skills
    this.masterStatuses = gameData.statuses
    this.masterMagicites = gameData.magicites
    this.masterJobs = gameData.jobs
    this.masterItems = gameData.items
    this.battleSettings = readFieldBattleSettings(gameData)
    // 内部トレースログ (#1197)。frontmatter `trace: on` のときだけ（既定 off）
    configureTrace(gameData.trace === 'on', { game: gameData.name })
    // エフェクト重ね (#941)。JSON は非同期に読む（読み終わる前に始まった戦闘はエフェクトなし）
    this.battleEffects = undefined
    const effectsToken = ++this.battleEffectsToken
    // 古い読み込み（再 load・destroy 後に届いた結果）は世代トークンで捨てる。判定はここ 1 か所
    void loadBattleEffects(gameData.battleEffects, this.assetBaseUrl).then((e) => {
      if (effectsToken === this.battleEffectsToken) this.battleEffects = e
    })
    this.stepCounter = 0
    this.encounterCooldown = 0
    this.prevTileInitialized = false
    this.prevTileX = 0
    this.prevTileY = 0

    // Player: tile center
    this.playerX = gameData.player.x + 0.5
    this.playerY = gameData.player.y + 0.5
    this.playerAngle = directionToAngle(gameData.player.direction)
    // 復帰先として開始位置・向きを保持する (#1276)
    this.spawnX = this.playerX
    this.spawnY = this.playerY
    this.spawnAngle = this.playerAngle
    // pitch は load() ごとに 0（水平）にリセット。データモデル化は将来 Issue
    this.playerPitch = 0
    // ジャンプ状態も load() ごとに地面・静止にリセット（Issue #80 Phase 2-2）
    this.playerJumpZ = 0
    this.playerVZ = 0
    // 初期タイルの床高さに合わせる（Issue #84）
    this.playerGroundZ = resolveFloorHeight(
      this.floorHeights,
      Math.floor(this.playerX),
      Math.floor(this.playerY)
    )

    this.lastTickMs = performance.now()
    this.keys.clear()
    this.inputGate.resetHeld()

    // ミニマップ (#149): マップ寸法をセット。NPC は rebuildNpcObjects 経由で同期済。
    // プレイヤー位置は onTick 毎に更新する。
    this.minimap?.setMap(this.mapWidth, this.mapHeight, this.mapTiles)
    this.minimap?.setPlayerAngle(this.playerX, this.playerY, this.playerAngle)

    // 壁テクスチャを非同期ロード（完了まではベタ塗り fallback）。
    // 同じ RaycastRenderer で load() が複数回呼ばれても、wallTextureSheet 側の
    // WeakMap キャッシュにより RenderTexture は使い回される
    this.ensureWallTextures().catch((e) => {
      console.warn('[RaycastRenderer] wall textures load failed:', e)
    })

    // マップ進入時 auto トリガー発火 (#198 と同じ。TopDown の load 末尾と同じ位置)
    this.fireAutoTriggers()
  }

  /**
   * NPC イベントの実行器を作る (#1080)。実行そのものは TopDown と共有の EventRunner が担い、
   * ここはレイキャスト側の口（NPC 移動・脚本戦闘）をつなぐだけ。
   * `[感情:]` はレイキャストに吹き出し層が無いため host を渡さない（EventRunner が読み飛ばす）。
   * `[場面移動:]`・`[買い物:]`・仲間系コマンドも TopDown と同様に host 未配線（警告して次へ進む）。
   */
  private createEventRunner(dialogBox: DialogBox, npcMover: NpcMover): EventRunner {
    const findEvent = (name: string) =>
      this.gameData?.rpgEvents?.find((e) => e.name === name)?.commands
    return new EventRunner(
      dialogBox,
      npcMover,
      {
        startBattle: async (id) =>
          applyBattleFlags(this.eventFlags, await this.startScriptedBattle(id)),
        findEvent,
      },
      undefined,
      undefined,
      undefined,
      undefined,
      createGameStateBranchHost({ flags: this.eventFlags, findEvent, choice: this.eventChoice })
    )
  }

  /**
   * 実行器を返す。通常は init() で生成済み。init 前（単体テスト等）に発火経路が呼ばれた場合は
   * 現在の dialogBox で生成する（EventRunner は dialogBox を生成時に掴むため）
   */
  private getEventRunner(): EventRunner | null {
    if (!this.eventRunner && this.dialogBox) {
      this.eventRunner = this.createEventRunner(this.dialogBox, {
        moveNpcTo: (name, x, y, speed) => this.moveNpcTo(name, x, y, speed),
      })
    }
    return this.eventRunner
  }

  /**
   * タイル踏み込み時に step トリガーを照合し、マッチしたイベントを発火する (#198 と同じ)
   */
  private checkStepTriggers(x: number, y: number): void {
    const triggers = this.gameData?.triggers
    if (!triggers) return
    for (const trigger of triggers) {
      if (trigger.auto) continue
      if (trigger.x !== x || trigger.y !== y) continue
      this.fireTrigger(trigger)
    }
  }

  /**
   * マップ進入時に auto トリガーを全て発火する (#198 と同じ)
   *
   * `load()` から呼ばれるため、マップを再訪（load 再呼び出し）するたびに実行される。
   * once=false の auto トリガーはマップ再訪のたびに発火する（TopDown と同じ意図的な仕様）。
   * once=true の auto トリガーは初回進入時のみ発火し、以後はフラグでスキップされる。
   */
  private fireAutoTriggers(): void {
    const triggers = this.gameData?.triggers
    if (!triggers) return
    for (const trigger of triggers) {
      if (!trigger.auto) continue
      this.fireTrigger(trigger)
    }
  }

  /**
   * トリガーのイベントを実行する。once=true の場合は発火済みならスキップ (#198 と同じ)
   */
  private fireTrigger(trigger: UiRpgTrigger): void {
    const runner = this.getEventRunner()
    if (!runner || !this.gameData) return
    const event = this.gameData.rpgEvents?.find((e) => e.name === trigger.scene)
    if (!event) {
      console.warn(`[RaycastRenderer] trigger scene not found: "${trigger.scene}"`)
      return
    }
    if (trigger.once) {
      const key = triggerDoneKey(trigger.scene)
      if (localStorage.getItem(key)) return
      // EventRunner.run() は同期的にキューを設定して step() を呼ぶだけであり、
      // 例外を throw しない設計（eventRunner.ts: run() 参照）。
      // この前提のもと「run() の直前に書き込む」ことで
      // 「run が呼ばれたが onComplete が未発火」状態でもフラグが重複発火を防ぐ（TopDown と同方針）。
      localStorage.setItem(key, '1')
    }
    // 開いたままのメニューがイベントを跨がないよう閉じる（選択側でも実行中ガードを掛けている）
    this.menuOverlay?.hideMenu()
    this.inputLocked = true
    runner.run(event.commands, () => {
      this.inputLocked = false
    })
  }

  /**
   * EventRunner の NpcMover (#1080)。NPC の論理座標（タイル中心基準）をタイル単位でアニメ移動させる。
   * billboard は npc.x / npc.y から毎フレーム投影されるため、座標そのものを補間すれば画面に追従する。
   * 進み方は TopDown と同じタイル単位ステップ（斜め含む）。未初期化・破棄済みなら即座に解決する（TopDown と同じ）
   */
  private moveNpcTo(name: string, tx: number, ty: number, speed: number): Promise<void> {
    return new Promise((resolve) => {
      const npc = this.npcs.find((n) => n.data.name === name)
      if (!npc) {
        resolve()
        return
      }
      const targetX = tx + 0.5
      const targetY = ty + 0.5
      const msPerTile = 1000 / (speed > 0 ? speed : 3)

      const moveNextTile = (): void => {
        if (npc.x === targetX && npc.y === targetY) {
          resolve()
          return
        }
        const dx = Math.sign(targetX - npc.x)
        const dy = Math.sign(targetY - npc.y)
        // 向き更新（TopDown の moveNpcTo と同じ: 横方向を優先する else-if 順）
        if (dx === 1) npc.direction = 'right'
        else if (dx === -1) npc.direction = 'left'
        else if (dy === 1) npc.direction = 'down'
        else if (dy === -1) npc.direction = 'up'
        const fromX = npc.x
        const fromY = npc.y
        // 残りが 1 タイル未満なら中心へ吸着させる（中断で中途半端な位置に残っても次回で整う）
        const toX = Math.abs(targetX - fromX) <= 1 ? targetX : fromX + dx
        const toY = Math.abs(targetY - fromY) <= 1 ? targetY : fromY + dy
        const start = performance.now()

        const tick = (): void => {
          if (!this.initialized || npc.container.destroyed) {
            resolve()
            return
          }
          const t = Math.min((performance.now() - start) / msPerTile, 1)
          npc.x = fromX + (toX - fromX) * t
          npc.y = fromY + (toY - fromY) * t
          if (t < 1) {
            requestAnimationFrame(tick)
          } else {
            npc.x = toX
            npc.y = toY
            moveNextTile()
          }
        }
        requestAnimationFrame(tick)
      }
      moveNextTile()
    })
  }

  private async ensureWallTextures(): Promise<void> {
    const renderer = this.app.renderer
    const palette = this.raycastPalette
    const [tree, water] = await Promise.all([
      loadWallTexture('tree', renderer, palette),
      loadWallTexture('water', renderer, palette),
    ])
    // destroy とのレース: await 中に destroy が走った場合、今ロードしたシートは
    // 代入せず即座に破棄する（そうしないと columns がリークする）
    if (!this.initialized) {
      tree?.destroy()
      water?.destroy()
      return
    }
    // 既存シートを先に destroy してから差し替える（load() 再呼び出し時のリーク対策）
    this.treeTexture?.destroy()
    this.waterTexture?.destroy()
    this.treeTexture = tree
    this.waterTexture = water
    // 空テクスチャ (#1287)。パレット指定時のみ。実体は wallTextureSheet 側の
    // キャッシュが所有するので、ここでは参照を持つだけ（destroy は cache 側）
    this.skyTexture = palette ? loadSkyTexture(renderer, palette) : null
    if (this.skySprite && this.skyTexture) {
      this.skySprite.texture = this.skyTexture
    }
  }

  /**
   * 壁テクスチャ未ロード時のベタ塗り色。パレット未指定は従来の `wallColor`、
   * パレットモードではパレットの基調色（index 1）を side で陰影する (#1287)。
   */
  private wallFlatColor(tile: number, side: number): number {
    if (this.raycastPalette === undefined) return wallColor(tile, side)
    const base = raycastWallBaseColor(
      this.raycastPalette,
      tile === TileType.WATER ? 'water' : 'tree'
    )
    return side === 1 ? darken(base, 0.7) : base
  }

  /**
   * NPC オブジェクト（Container + Sprite + mask）をレイヤに作成する。
   * スプライト未指定 NPC は `Texture.WHITE` を `data.color` で tint した単色矩形のまま維持。
   * `sprite=...` 指定があれば非同期ロードし、完了後に texture を差し替える。
   */
  private rebuildNpcObjects(npcData: UiNpcData[]): void {
    // ミニマップ用 cache をここで同期する。rebuildNpcObjects を呼ぶすべての経路で
    // ミニマップが古いリストを描かないようにするためのワンソース更新点 (#149)。
    this.cachedNpcDataForMinimap = npcData
    this.minimap?.setNpcs(npcData)
    // 既存を destroy
    for (const child of this.npcLayer.removeChildren()) {
      child.destroy({ children: true })
    }
    this.npcs = []

    const stride = NPC_ANIM_PERIOD_MS / Math.max(1, npcData.length)
    for (let i = 0; i < npcData.length; i++) {
      const data = npcData[i]
      const container = new Container()
      this.npcLayer.addChild(container)

      const sprite = new Sprite(Texture.WHITE)
      sprite.anchor.set(0.5)
      sprite.tint = data.color
      container.addChild(sprite)

      const mask = new Graphics()
      container.addChild(mask)
      sprite.mask = mask

      const npc: NPCRuntime = {
        data,
        x: data.x + 0.5,
        y: data.y + 0.5,
        direction: data.direction ?? 'down',
        container,
        sprite,
        mask,
        sheet: null,
        phaseOffset: i * stride,
      }
      this.npcs.push(npc)

      if (data.sprite) {
        this.loadNpcSprite(npc)
      }
    }
  }

  private async loadNpcSprite(npc: NPCRuntime): Promise<void> {
    const sheet = await loadNpcSpriteSheet(
      resolveRpgImagePath(this.assetBaseUrl, npc.data.sprite!),
      clampFrames(npc.data.frames),
      this.tileSize,
      npc.data.color,
      this.app.renderer
    )
    if (!this.initialized || npc.container.destroyed) return
    if (!sheet) return
    npc.sheet = sheet
    // 単色から実スプライトに差し替え。tint はフォグ適用用に再利用する（白で初期化）
    npc.sprite.texture = sheet.textures[directionToRow(npc.direction)][0]
    npc.sprite.tint = 0xffffff
  }

  /**
   * 設定（テキスト速度・音量）を反映。Issue #138。
   * RaycastRenderer も現状 BGM/SE を持たない（将来統合用）。
   */
  applySettings(settings: { msPerChar: number; bgmVolume: number; seVolume: number }): void {
    this.dialogBox?.setMsPerChar(settings.msPerChar)
    void settings.bgmVolume
    this.eventChoice.setSeVolume(settings.seVolume) // `[選択]` の音 (#1069)
  }

  /**
   * 設定オーバーレイなど外側の UI が開いている間、入力を止める (#204)。true の間はフィールドの移動キーも
   * 戦闘のキー操作（BattleScreen の isInputSuspended 経由）も受け付けない。
   */
  setInputSuspended(suspended: boolean): void {
    this.inputGate.setSuspended(suspended)
    if (suspended) this.keys.clear()
  }

  /**
   * 戦闘の画面遷移 (#830) のフック。`onTransitionBeat(n)`＝開始のズーム各段の始まり（「ドゥン」の音のきっかけ）、
   * `interlude(outcome)`＝終了の黒の間に挟む追加画面（戦利品の画面 #831 用。既定は何も挟まない）。
   */
  setBattleTransitionHooks(hooks: FieldBattleTransitionHooks): void {
    this.transition.hooks = hooks
  }

  /** 戦闘の画面遷移の演出中（入力・移動・エンカウントを止める）か (#830) */
  private get battleBusy(): boolean {
    return this.battleScreen !== null || this.transition.active
  }

  destroy(): void {
    this.closeBattle()
    this.eventChoice.destroy()
    this.battleEffectsToken++ // 読み込み中の battle_effects の結果を捨てる (#941)
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('blur', this.handleBlur)
    if (this.detachTouchInput) {
      this.detachTouchInput()
      this.detachTouchInput = null
    }
    if (this.resizeRaf !== null) {
      cancelAnimationFrame(this.resizeRaf)
      this.resizeRaf = null
    }
    if (this.initialized) {
      this.app.ticker.remove(this.onTick)
      // 順序:
      //   1. initialized=false → 進行中の async ロードが完了したとき「代入せず破棄」ルートに流す
      //   2. 派生 columns Texture を destroy（base source は共有なので壊さない）
      //   3. app.destroy で Sprite / Container / Renderer を破棄
      //   4. clearStackedWallCache（Issue #93）→ clearDemoWallCache / clearDemoSheetCache の順で
      //      base RenderTexture を destroy(true)。これを app.destroy より後ろに置くのは、逆順だと
      //      cache の RenderTexture source を先に破棄してしまい、app.destroy で連鎖的に破棄済み
      //      source を参照する可能性があるため
      this.initialized = false
      this.treeTexture?.destroy()
      this.waterTexture?.destroy()
      this.treeTexture = null
      this.waterTexture = null
      const renderer = this.app.renderer
      this.app.destroy(true, { children: true })
      // Issue #93: stacked → demo の順で呼ぶ。
      // clearStackedWallCache は sheet.destroy() 経由で stacked RenderTexture（ownedBase）を
      // destroy(true) で解放する。stacked RT の columns 自身は stacked RT の source を参照する
      // ので、既に作成済み sheet が壊れるわけではない。ただし将来 stacked を rebuild する経路
      // （再入や遅延 destroy）では buildStackedWallTexture が base source を読む必要があり、
      // demo が先に壊れていると参照不能になる。安全側として stacked を先、demo を後にする。
      clearStackedWallCache(renderer)
      clearDemoWallCache(renderer)
      clearSkyTextureCache(renderer)
      this.skyTexture = null
      this.skySprite = null
      clearDemoSheetCache(renderer)
      this.stripeSprites = []
      this.stepWallSprites = []
      this.zBuffer = new Float32Array(0)
      this.wallTopYBuffer = new Float32Array(0)
      this.dialogBox = null
      this.menuOverlay = null
      this.minimap = null
      this.battleScreen = null
      this.inputLocked = false
      this.eventRunner?.destroy()
      this.eventRunner = null
    }
  }

  // --- 入力 ---

  private isEditableFocused(): boolean {
    return isEditableTarget(document.activeElement)
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.initialized) return
    // 押下中の矢印キーは戦闘開始時に BattleScreen へ渡す（戦闘中も追跡する）
    this.inputGate.trackKeyDown(e.key)
    // 戦闘中はフィールドの操作を受け付けない（戦闘画面の矢印キーで裏のプレイヤーが動くのを防ぐ）(#204)
    if (this.battleBusy) return
    if (this.inputGate.isSuspended) return
    // 戦闘終了時に押しっぱなしだったキーは、一度離されるまで移動に使わない
    if (this.inputGate.isReleaseGated(e.key)) return
    if (this.isEditableFocused()) return

    if (this.eventChoice.active) {
      this.eventChoice.handleKey(e)
      return
    }

    if (this.dialogBox?.isShowing) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (this.inputLocked && this.eventRunner?.isRunning) {
          this.eventRunner.advance()
        } else if (this.dialogBox.isTyping()) {
          // typewriter 表示中なら全文表示にスキップ、完了済みなら閉じる (#150)
          this.dialogBox.skipTypewriter()
        } else if (this.dialogBox.nextPage()) {
          // ff の窓: ページ待ち(▼)なら次のページへ。続きが無ければ下の hide (#840)
        } else {
          this.dialogBox.hide()
        }
      }
      return
    }

    // イベントランナー実行中は移動・会話をブロック (#197 と同じ)
    if (this.inputLocked && this.eventRunner?.isRunning) {
      return
    }

    // Enter/Space で正面会話
    if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      this.tryTalk()
      return
    }

    const k = normalizeKey(e.key)
    // ジャンプは「押下時に1回だけ反応」する性質なので、keys set には載せず
    // handleKeyDown で直接処理する（連続キー入力で多重ジャンプしないよう e.repeat を弾く）
    if (k === 'jump') {
      e.preventDefault()
      if (!e.repeat) {
        this.tryJump()
      }
      return
    }
    if (isMovementKey(k)) {
      e.preventDefault()
      this.keys.add(k)
    }
  }

  /**
   * ジャンプ入力（Z キー押下時）。着地中（playerJumpZ === 0 かつ playerVZ === 0）にのみ
   * `jumpInitialV` を鉛直速度に与える。空中では無視されるため、ジャンプ中の二段ジャンプは不可。
   * Issue #80 Phase 2-2。床段差の上（playerGroundZ > 0）でもジャンプ可能（Issue #84）。
   */
  private tryJump(): void {
    if (this.playerJumpZ === 0 && this.playerVZ === 0) {
      this.playerVZ = this.jumpInitialV
    }
  }

  /** ウィンドウがフォーカスを失うと keyup が届かないので、押下状態を捨てる (#204) */
  private handleBlur = (): void => {
    this.keys.clear()
    this.inputGate.blur()
  }

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.initialized) return
    this.inputGate.trackKeyUp(e.key)
    const k = normalizeKey(e.key)
    this.keys.delete(k)
  }

  private tryTalk(): void {
    if (this.inputLocked) return
    // プレイヤーの向きベクトル (dx, dy) から直近1マスのタイルを確定し、
    // そのタイルに NPC がいれば会話を開始する。
    //
    // cos/sin を Math.round で正規化することで、キーボード操作で playerAngle が
    // 連続値（例 0.0001 や π/2 + ε）になっていても「最も近い基本方位」のタイルを
    // 対象にする。snapStep と同じ方針 (#178)、これがないと「目の前の NPC が認識
    // されない」事故が起きる (#172 / #178 R2 で報告)。
    //
    // 副作用: playerAngle = π/4 のような対角方向のとき dx=dy=1 となり、対角タイル
    // の NPC も talk 対象になる。DQ 慣習として「斜め前の NPC にも話しかけられる」
    // のは自然なので意図通り。直線のみに絞りたい場合は |dx|>|dy| で 1 軸選択する。
    const dx = Math.round(Math.cos(this.playerAngle))
    const dy = Math.round(Math.sin(this.playerAngle))
    const tx = Math.floor(this.playerX) + dx
    const ty = Math.floor(this.playerY) + dy
    const npc = this.npcs.find((n) => Math.floor(n.x) === tx && Math.floor(n.y) === ty)
    if (npc) {
      if (npc.data.scene) {
        // `scene=` 指定の NPC は inline message でなく EventRunner でイベントを実行する (#1080、TopDown と同じ)
        const runner = this.getEventRunner()
        if (!runner) return
        const event = this.gameData?.rpgEvents?.find((e) => e.name === npc.data.scene)
        if (!event) return
        const trigger = this.gameData?.triggers?.find((t) => t.scene === npc.data.scene)
        const isOnce = trigger?.once ?? false
        if (isOnce) {
          const key = triggerDoneKey(npc.data.scene)
          if (localStorage.getItem(key)) return
          // EventRunner.run() は例外を throw しない設計のため、
          // run() の直前に書き込むことで重複発火を安全に防ぐ（fireTrigger と同方針）
          localStorage.setItem(key, '1')
        }
        // 開いたままのメニューがイベントを跨がないよう閉じる（fireTrigger と同じ）
        this.menuOverlay?.hideMenu()
        this.inputLocked = true
        // ダイアログ表示中と同じく、押されたままの移動キーは閉じた瞬間の暴発を防ぐため一括クリア
        this.keys.clear()
        runner.run(event.commands, () => {
          this.inputLocked = false
        })
        return
      }
      this.dialogBox?.show(
        npc.data.name,
        stripExpressionDirectives(npc.data.message),
        resolveRpgImagePath(this.assetBaseUrl, resolveNpcPortrait(npc.data))
      )
      // ダイアログ表示中は updateMovement がスキップされるため、押されたままのキー
      // （移動・回転・pitch）が残留する。閉じた瞬間に意図しない挙動にならないよう一括クリア。
      // ジャンプは keys set ではなく handleKeyDown 直接処理 + dialog ガードで防がれているので対象外。
      this.keys.clear()
    }
  }

  // --- タッチ入力 (#178) ---

  /**
   * スワイプはタイル単位のスナップ移動 / 90° 回転に倒す（DQ 風）。
   * - up: 正面に 1 タイル進む（壁・NPC で阻まれたら停止）
   * - down: 背面に 1 タイル下がる
   * - left/right: その場で 90° 回転（playerAngle ±π/2）
   *
   * Raycast は通常 keydown/up で連続移動するが、タッチ UI ではキー継続入力が無いので
   * tap-to-step に倒した方が UX が安定する。
   */
  private handleSwipe = (direction: SwipeDirection): void => {
    if (!this.initialized) return
    if (this.battleBusy) return // 戦闘中（演出中を含む）は一人称も動かさない (#830)
    if (this.inputLocked && this.eventRunner?.isRunning) return
    if (this.dialogBox?.isShowing) return
    if (this.menuOverlay?.isShowing()) {
      this.menuOverlay.hideMenu()
      return
    }
    switch (direction) {
      case 'up':
        this.snapStep(1)
        break
      case 'down':
        this.snapStep(-1)
        break
      case 'left':
        this.queueTurn(-Math.PI / 2)
        break
      case 'right':
        this.queueTurn(Math.PI / 2)
        break
    }
  }

  /**
   * スワイプ左右で 90° 旋回するときの予約。瞬時に playerAngle を書き換えず、
   * turnAnimRemaining に「あと回す角度（符号付き）」を積む。連打した場合は加算され、
   * advanceTurnAnim のフレームで turnAnimSpeed * dt ずつ消費される。
   *
   * 残量は ±turnAnimMaxAbs（= ±2π）にクランプする。100 連打で 16 秒回り続けるような
   * UX 事故を防ぐ（4 連打で同向きに戻る挙動は維持される）。
   */
  private queueTurn(delta: number): void {
    this.turnAnimRemaining += delta
    if (this.turnAnimRemaining > this.turnAnimMaxAbs) {
      this.turnAnimRemaining = this.turnAnimMaxAbs
    } else if (this.turnAnimRemaining < -this.turnAnimMaxAbs) {
      this.turnAnimRemaining = -this.turnAnimMaxAbs
    }
  }

  /**
   * ターン補間の残量を即時消費して playerAngle を予約された最終角度まで進める。
   * `snapStep` の先頭で呼ばれる。
   * 旋回アニメ中にタイル単位の移動・タイル方向計算（`Math.round(cos/sin)`）が走ると、
   * 中間角度を拾って想定外のタイルへ進む事故が起きるため、移動前に必ず flush する。
   */
  private flushTurnAnim(): void {
    if (this.turnAnimRemaining === 0) return
    this.playerAngle += this.turnAnimRemaining
    this.turnAnimRemaining = 0
    this.normalizePlayerAngle()
  }

  /**
   * 正面ベクトル方向に 1 タイル分だけプレイヤー位置をスナップする。
   * 移動先タイルが通行不可（壁 / NPC）なら何もしない（ステップだけ消費する）。
   *
   * `Math.cos/sin(playerAngle)` は π/2 付近で微小な符号誤差を持ち、キーボード操作で
   * playerAngle が連続値になっている状態で「正面のはずなのに動かない」を起こす可能性がある。
   * 正面 1 タイルは整数増分（-1/0/+1）であるべきなので Math.round で正規化してから加算する。
   */
  private snapStep(forward: number): void {
    // inputLocked 中は移動を受け付けない（TopDown の tryMove と同じ安全網。呼び出し元でもガードしている）
    if (this.inputLocked) return
    // 旋回アニメ中なら残角度を全部消費してから方向を決める
    this.flushTurnAnim()
    const dx = Math.round(Math.cos(this.playerAngle)) * forward
    const dy = Math.round(Math.sin(this.playerAngle)) * forward
    const targetTileX = Math.floor(this.playerX) + dx
    const targetTileY = Math.floor(this.playerY) + dy
    if (!this.isPassable(targetTileX + 0.5, targetTileY + 0.5)) return
    // タイル中央にスナップ（playerX/Y はタイル中央 + 0.5 基準）
    this.playerX = targetTileX + 0.5
    this.playerY = targetTileY + 0.5
    // 段差床高さの再評価
    this.playerGroundZ = resolveFloorHeight(
      this.floorHeights,
      Math.floor(this.playerX),
      Math.floor(this.playerY)
    )
    // 1 歩進んだので確率エンカウント抽選 (#172)
    this.stepCounter += 1
    // prevTileX/Y を更新して、同フレームの updateMovement タイルまたぎ検出と
    // 二重エンカウントしないようにする (#191)
    this.prevTileInitialized = true
    this.prevTileX = Math.floor(this.playerX)
    this.prevTileY = Math.floor(this.playerY)
    // 戦闘に入ったら踏み込みトリガーは戦闘後に回す（TopDown #198 と同じ）
    if (this.maybeRollEncounter()) {
      this.deferredStepTrigger = { x: targetTileX, y: targetTileY }
      return
    }
    // タイル踏み込みトリガー検出 (#198 と同じ)
    this.checkStepTriggers(targetTileX, targetTileY)
  }

  /**
   * 1 歩ごとの DQ4 式エンカウント抽選 (#172)。
   *
   * - 戦闘直後の連続エンカウントを避けるため encounterCooldown 残歩数の間は抽選自体を
   *   スキップ（rng を消費しないため乱数列に偏りが出ない）
   * - 抽選・敵解決は純関数 `rollEncounter` に分離してテスト可能にしてある
   */
  /** 戦闘が始まったら true（踏み込みトリガーの後回し判定に使う。TopDown の maybeRollEncounter と同じ） */
  private maybeRollEncounter(): boolean {
    if (this.battleBusy) return false // 戦闘中（開始・終了の演出中を含む）
    if (this.encounterCooldown > 0) {
      this.encounterCooldown -= 1
      return false
    }
    const enemies = rollEncounter({
      rate: this.encounterRate,
      groups: this.encounterGroups,
      masters: this.masterMonsters,
      rng: Math.random,
    })
    if (!enemies || enemies.length === 0) return false
    return this.startBattle(enemies)
  }

  /** 戦闘画面があれば畳む（onClosed は呼ばない）。load() / destroy() 用 */
  private closeBattle(): void {
    this.transition.cancel()
    // 強制終了では、結果を待っていたイベントごと捨てる（古い続きが新しい状態で動かない）。解決はしない（TopDown と同じ）
    if (this.scriptedResolve) {
      this.scriptedResolve = null
      this.eventRunner?.destroy()
    }
    if (!this.battleScreen) return
    closeFieldBattle(this.app.stage, this.battleScreen)
    this.battleScreen = null
    this.deferredStepTrigger = null
  }

  /**
   * 戦闘画面を起動する (#173 + #172 + #175)。
   *
   * front のパーティは masterParty['hero']（#175 で master 化済み）1 人。未定義ならハードコード「ゆうしゃ」。
   * side は masterParty 全員（#736、fieldBattle.ts の buildPartyBattleEntities）。
   * 敵は呼び出し側が解決済の BattleEntity[] を渡す（エンカウント抽選または
   * 「しらべる」テスト経路から）。戦闘終了で自動的に画面を畳み、エンカウント
   * クールダウン（連続エンカウント抑止）を 3 歩セットする。
   */
  /**
   * 脚本制御の戦闘 (`[戦闘 <id>]`、#741) を始める。`[イベント]` の `[戦闘: id]` が EventRunner 経由で呼ぶ（#1080）。
   * TopDown の startScriptedBattle と同じ契約: 終わったら結果で解決し、始められなかったら null で解決する。
   * 戦闘中に `load` / `destroy` で強制終了されたときは解決しない
   */
  startScriptedBattle(id: string): Promise<BattleResult | null> {
    const def = this.gameData?.battleScripts
    if (!def || !Object.prototype.hasOwnProperty.call(def, id)) {
      console.warn(`[RaycastRenderer] 戦闘 '${id}' の宣言（[戦闘 ${id}]）が無い`)
      return Promise.resolve(null)
    }
    if (this.battleBusy || this.scriptedResolve) return Promise.resolve(null)
    const setup = buildScriptedBattle(
      def[id],
      this.masterMonsters,
      {
        party: this.masterParty,
        order: this.masterPartyOrder,
        spells: this.masterSpells,
        skills: this.masterSkills,
        statuses: this.masterStatuses,
        ...(this.masterMagicites ? { magicites: this.masterMagicites } : {}),
        ...(this.masterJobs ? { jobs: this.masterJobs } : {}),
        items: this.masterItems,
      },
      this.battleSettings.layout,
      Math.random
    )
    if (!setup) return Promise.resolve(null)
    return new Promise((resolve) => {
      this.scriptedResolve = resolve
      if (!this.startBattle(setup.enemies, setup)) {
        this.scriptedResolve = null
        resolve(null)
      }
    })
  }

  /** 戦闘が始まったら true（多重起動・敵なしは false） */
  private startBattle(enemies: BattleEntity[], scripted?: ScriptedBattleSetup): boolean {
    if (this.battleBusy) return false // 多重起動防止
    if (enemies.length === 0) return false
    // 押しっぱなしの移動キーが戦闘後に残らないよう、開始時に捨てる (#204)
    this.keys.clear()
    const open = (): void => {
      // 組み立て・キー規約・終了時の畳み方は TopDownRenderer と共通 (fieldBattle.ts, #784)
      this.battleScreen = openFieldBattle({
        stage: this.app.stage,
        width: this.screenWidth,
        height: this.screenHeight,
        settings: this.battleSettings,
        roster: {
          party: this.masterParty,
          order: this.masterPartyOrder,
          spells: this.masterSpells,
          skills: this.masterSkills,
          statuses: this.masterStatuses,
          ...(this.masterMagicites ? { magicites: this.masterMagicites } : {}),
          ...(this.masterJobs ? { jobs: this.masterJobs } : {}),
          items: this.masterItems,
        },
        enemies,
        ...(scripted ? { scripted } : {}),
        gate: this.inputGate,
        assetBaseUrl: this.assetBaseUrl,
        ...(this.battleEffects ? { effects: this.battleEffects } : {}),
        transition: this.transition,
        onClosed: (outcome, result) => {
          this.keys.clear()
          this.battleScreen = null
          this.battleEndHandler?.(result)
          // 脚本制御の戦闘 (#741) を待っているイベントがあれば、結果で再開させる（ハンドラのあと。TopDown と同じ）
          const resolve = this.scriptedResolve
          this.scriptedResolve = null
          resolve?.(result)
          // 戦闘直後 3 歩はエンカウントしない（DQ4 式の連続エンカウント抑止）#172
          this.encounterCooldown = 3
          // 戦闘に入った歩の踏み込みトリガーを、戦闘が終わってから発火する（TopDown #198 と同じ）
          const deferred = this.deferredStepTrigger
          this.deferredStepTrigger = null
          // 全滅（defeat）では発火しない
          if (deferred && outcome !== 'defeat') this.checkStepTriggers(deferred.x, deferred.y)
        },
      })
    }
    if (isBattleTransitionEnabled(this.battleSettings.transition)) {
      this.transition.setParams(battleTransitionParams(this.battleSettings.transition))
      // 開始の演出 (#830): 一人称は操作キャラ＝画面の中心付近へ 2 段ズームして暗転 → 戦闘画面
      this.transition.playEnter(
        this.screenWidth,
        this.screenHeight,
        () => ({ x: this.screenWidth / 2, y: this.screenHeight / 2 }),
        open
      )
      return true
    }
    open()
    return true
  }

  /**
   * 「しらべる」コマンドの暫定テスト用戦闘起動。マスターデータに `slime`
   * があればそれを使い、無ければハードコード値で 1 体起動する。
   */
  private startTestBattle(): void {
    const def = this.masterMonsters['slime']
    const slime: BattleEntity = def
      ? {
          id: def.id,
          name: def.name,
          hp: def.hp,
          maxHp: def.hp,
          mp: def.mp ?? 0,
          maxMp: def.mp ?? 0,
          atk: def.atk,
          def: def.def,
          agi: def.agi,
          exp: def.exp,
          gold: def.gold,
          sprite: def.sprite,
          ...posesField(def.poses),
          ...(def.actions && def.actions.length > 0 ? { actions: [...def.actions] } : {}),
          ...(def.counters && def.counters.length > 0 ? { counters: [...def.counters] } : {}),
          ...(def.onDeath ? { onDeath: def.onDeath } : {}),
          ...affinityField(def.affinity),
          ...lootField(def.loot),
          ...enemyLayoutField(def, undefined),
        }
      : {
          id: 'slime',
          name: 'スライム',
          hp: 10,
          maxHp: 10,
          mp: 0,
          maxMp: 0,
          atk: 3,
          def: 1,
          agi: 2,
          exp: 2,
          gold: 1,
        }
    this.startBattle([slime])
  }

  /**
   * playerAngle を [-π, π] 区間に畳み込む。スワイプ回転を長時間続けると累積発散する float
   * を抑える（描画自体は cos/sin 経由で問題ないが、長期セッションでの精度劣化を予防）。
   */
  private normalizePlayerAngle(): void {
    let a = this.playerAngle % TAU
    if (a > Math.PI) a -= TAU
    else if (a < -Math.PI) a += TAU
    this.playerAngle = a
  }

  private handleTap = (): void => {
    if (!this.initialized) return
    if (this.eventChoice.active) return // 選択中はメニューを開かない (#1069)
    if (this.battleBusy) return // 戦闘中（演出中を含む）はフィールドのメニューを開かない（TopDownRenderer と同じ）
    if (this.dialogBox?.isShowing) {
      // ダイアログを開いた直後 (< DIALOG_JUST_SHOWN_GUARD_MS) は close 系操作を無視する。
      // PixiJS pointertap → tryTalk → dialog.show の連鎖直後に到達した canvas tap で
      // 即座にダイアログが閉じる事故を防ぐ。suppressNextTouchTap が漏れたケースへの保険。
      if (this.dialogBox.isJustShown(DIALOG_JUST_SHOWN_GUARD_MS)) {
        return
      }
      if (this.inputLocked && this.eventRunner?.isRunning) {
        this.eventRunner.advance()
      } else if (this.dialogBox.isTyping()) {
        this.dialogBox.skipTypewriter()
      } else if (this.dialogBox.nextPage()) {
        // ff の窓: ページ待ち(▼)なら次のページへ。続きが無ければ下の hide (#840)
      } else {
        this.dialogBox.hide()
      }
      return
    }
    // イベント実行中はメニューを開かない (#197 と同じ)
    if (this.inputLocked && this.eventRunner?.isRunning) {
      return
    }
    if (this.menuOverlay?.isShowing()) {
      this.menuOverlay.hideMenu()
      return
    }
    this.menuOverlay?.showMenu()
  }

  /**
   * DQ4 8 コマンド + サブメニューの選択結果を受ける (#171)。
   * 未実装コマンドは console.info で識別ログのみ。
   */
  private handleMenuSelect = (rawId: string): void => {
    // メニューの選択は TouchMenuOverlay 自身の pointertap から届くため、handleTap / handleSwipe の
    // ガードを通らない。イベント実行中・戦闘中はここでも止める（「しらべる」のテスト戦闘が
    // イベントの最中に開いてしまう経路を塞ぐ。#1080 レビュー指摘）
    if (this.battleBusy) return
    if (this.inputLocked && this.eventRunner?.isRunning) return
    this.menuOverlay?.hideMenu()
    // S3 防御層: 同一ジェスチャ内の漏れ tap で直後の handleTap が走らないよう、suppression を再延長する。
    // DialogBox.isJustShown は時刻ベースの保険、こちらは「同じ tap シーケンスは確実に弾く」ための一次防衛。
    suppressNextTouchTap(DIALOG_JUST_SHOWN_GUARD_MS)
    const id = rawId as Dq4CommandId
    switch (id) {
      case 'talk':
        this.tryTalk()
        return
      case 'examine':
        // Phase 1 テスト用: しらべる で戦闘プロトを発火 (#173)。
        // 本来は #172 のエンカウント抽選から発火する。後でこの分岐は外す。
        this.startTestBattle()
        return
      case 'door':
        console.info('[RaycastRenderer] とびら: 未実装')
        return
      case 'item':
      case 'status':
      case 'tactics':
      case 'spell':
      case 'equip':
        return
      case 'item:none':
      case 'spell:none':
      case 'status:hero':
      case 'equip:hero':
      case 'tactics:bravely':
      case 'tactics:safely':
      case 'tactics:no-spell':
        console.info(`[RaycastRenderer] sub menu '${id}' は未実装`)
        return
      default: {
        const _exhaustive: never = id
        void _exhaustive
        console.info(`[RaycastRenderer] menu select '${rawId}' は未実装`)
      }
    }
  }

  // --- リサイズ ---

  private handleResize = (): void => {
    if (!this.initialized) return
    if (this.resizeRaf !== null) return
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = null
      if (!this.initialized) return
      const parent = (this.app.canvas as HTMLCanvasElement).parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      this.screenWidth = Math.max(320, Math.floor(rect.width || 800))
      this.screenHeight = Math.max(240, Math.floor(rect.height || 600))
      this.app.renderer.resize(this.screenWidth, this.screenHeight)
      this.dialogBox?.redraw(this.screenWidth, this.screenHeight)
      this.menuOverlay?.redraw(this.screenWidth, this.screenHeight)
      this.eventChoice.redraw()
      // 戦闘中に画面サイズが変わったら戦闘画面も再配置する (#736)
      this.battleScreen?.redraw(this.screenWidth, this.screenHeight)
      this.transition.resize(this.screenWidth, this.screenHeight)
      // ミニマップ位置を画面サイズに追従させる (#149)
      if (this.minimap) {
        this.minimap.resize(this.screenWidth, this.screenHeight)
        this.minimap.setMap(this.mapWidth, this.mapHeight, this.mapTiles)
        this.minimap.setNpcs(this.cachedNpcDataForMinimap)
        this.minimap.setPlayerAngle(this.playerX, this.playerY, this.playerAngle)
      }
      // 画面幅が変わると numStripes も変わるので、余剰分を destroy して寸法を合わせる
      this.ensureStripePool(Math.ceil(this.screenWidth / this.stripeWidth))
    })
  }

  /**
   * 壁ストライプ Sprite プールを必要数まで増減する。
   * 足りない分は新規生成して wallSpritesContainer に addChild、
   * 余剰分は destroy して配列から削除する。
   *
   * 不変条件: `wallSpritesContainer.children[i] === this.stripeSprites[i]`（index 対応）。
   * ここでは末尾追加・末尾削除のみ行うためこの対応が維持される。
   * 他所で wallSpritesContainer.addChild/removeChild を直接触る場合はこの対応が壊れるので注意。
   *
   * Sprite の `width` setter は scale 計算を伴うため、毎フレーム呼ぶとコスト大。
   * ストライプ幅は不変（stripeWidth）なので生成時に一度だけセットし、毎フレームは
   * `height` のみ更新する。
   *
   * zBuffer サイズも同時に同期する（毎フレーム new を避ける）。
   */
  private ensureStripePool(target: number): void {
    while (this.stripeSprites.length < target) {
      const s = new Sprite(Texture.WHITE)
      // anchor.y=0: Sprite の上端を drawStartY に合わせる（Issue #49 Phase 1 で wallHeight 対応のため
      // 「中央寄せで高さ固定」から「上端 drawStartY、height = drawEndY - drawStartY」方式に移行）。
      // 中央寄せ方式だと wallHeight ≠ 1 のとき中心が壁中央からズレるため、上端基準にすれば
      // 純粋関数 `computeWallYRange` 側で Y 範囲を完結させられる。
      s.anchor.set(0, 0)
      s.visible = false
      // texture は 1px 幅 → `scale.x = stripeWidth` が実質セットされる（width setter 経由）
      s.width = this.stripeWidth
      this.wallSpritesContainer.addChild(s)
      this.stripeSprites.push(s)
    }
    while (this.stripeSprites.length > target) {
      const s = this.stripeSprites.pop()
      if (s) {
        s.destroy()
      }
    }
    if (target > 0 && this.zBuffer.length !== target) {
      this.zBuffer = new Float32Array(target)
    }
    if (target > 0 && this.wallTopYBuffer.length !== target) {
      this.wallTopYBuffer = new Float32Array(target)
    }
    // 段差壁面用 Sprite プールも同じ幅で同期する（Issue #88 Phase 2-7a）。
    // サイズ = stripeCount * maxStepsPerColumn。列ごとに maxStepsPerColumn 個の slot を確保。
    const stepTarget = target * this.maxStepsPerColumn
    while (this.stepWallSprites.length < stepTarget) {
      const s = new Sprite(Texture.WHITE)
      s.anchor.set(0, 0)
      s.visible = false
      // ストライプ幅は不変なので生成時に一度だけ設定（width setter は scale 計算を伴うため毎フレーム回避）
      s.width = this.stripeWidth
      this.stepWallSpritesContainer.addChild(s)
      this.stepWallSprites.push(s)
    }
    while (this.stepWallSprites.length > stepTarget) {
      const s = this.stepWallSprites.pop()
      if (s) {
        s.destroy()
      }
    }
  }

  // --- ティック ---

  private onTick = (): void => {
    const now = performance.now()
    const dt = Math.max(0, Math.min(0.1, (now - this.lastTickMs) / 1000))
    this.lastTickMs = now

    // 戦闘中の時間を進める。ATB (#205) はゲージ（演出中も進む）、`battle_presentation: ff` (#745) は演出（モーション・ダメージ数字）。
    // 勝利・全滅を読ませる待機 (#745 分割4) も tick で進むので、dq の従来ターン制でも毎フレーム呼ぶ（呼ばないと戦闘画面が閉じない）。
    // 設定オーバーレイ中は入力と同様に進行も止める (#784)
    if (!this.inputGate.isSuspended) {
      this.battleScreen?.tick(dt * 1000)
      this.transition.tick(dt * 1000) // 開始・終了の画面遷移 (#830)
    }

    // ミニマップ (#149): イベント中（ダイアログ表示）/ メニュー表示中は邪魔なので隠す。
    // 通常探索中だけ表示し、自機位置 + 向きを毎フレ更新する。
    // 非表示中もバッファだけは更新しておく：ダイアログ中も advanceTurnAnim で playerAngle が
    // 変わるため、再表示時に矢印がカクッと飛ばないよう追従させる。
    if (this.minimap) {
      const dialogVisible = this.dialogBox?.isShowing ?? false
      const menuVisible = this.menuOverlay?.isShowing() ?? false
      this.minimap.visible = !dialogVisible && !menuVisible
      this.minimap.setPlayerAngle(this.playerX, this.playerY, this.playerAngle)
    }

    // スワイプ 90° ターン補間は dialog/menu の開閉と独立に進める：旋回中にダイアログが開くと、
    // updateMovement のスキップで turnAnimRemaining が消費されないまま凍結する事故を防ぐ。
    // プレイヤー位置の更新だけが dialog 中スキップ対象。
    this.advanceTurnAnim(dt)

    if (!this.dialogBox?.isShowing && !this.battleBusy && !this.inputGate.isSuspended) {
      this.updateMovement(dt)
    }
    this.updateNpcAnimations(now)
    this.renderFrame()
  }

  /**
   * スワイプ 90° ターン補間の残量を 1 フレ分消費する。
   * 純粋関数 `consumeTurnAnim` に切り出し済みで、ここは playerAngle への適用だけを担う。
   *
   * `consumeTurnAnim` は破損残量（NaN/Infinity）を `{ delta: 0, newRemaining: 0 }` にリセット
   * して伝播させない契約なので、delta が 0 でも `newRemaining` は必ず書き戻す（リセット効果を
   * 取り逃がさないため）。
   */
  private advanceTurnAnim(dt: number): void {
    if (this.turnAnimRemaining === 0) return
    const { delta, newRemaining } = consumeTurnAnim(this.turnAnimRemaining, dt, this.turnAnimSpeed)
    this.turnAnimRemaining = newRemaining
    if (delta !== 0) {
      this.playerAngle += delta
      this.normalizePlayerAngle()
    }
  }

  /**
   * 壊れたプレイヤー状態からの自己回復 (#1276)。
   *
   * 移動は点のみの衝突判定で、通常プレイでは「プレイヤー点は常に通行可能タイル内」の
   * 不変条件が保たれる。しかし何らかの経路（将来のイベント移動・セーブ復元・想定外の
   * 状態書き換え）で点が通行不可タイル（壁・NPC 占有）内に入ると、全方向の移動が
   * destination 判定で弾かれ続け、押し出しが無いためリロードしないと復帰できない
   * 恒久スタックになる。また位置・角度が NaN になると移動計算が永久に止まる。
   * そこで毎フレーム冒頭で:
   *  - 有限でない角度は開始向きへ、有限でない位置は開始位置へ戻す
   *  - 現在点が通行不可なら、最寄りの通行可能タイル中心へ押し出す（同心リング探索）
   * 不変条件が保たれている通常プレイでは何も起きない。
   * 「最寄り」はチェビシェフ距離のリング順で、同リング内は行優先スキャンの先勝ち
   * （ユークリッド最短とは限らない）。押し出し先の妥当性には影響しない。
   * playerPitch / playerJumpZ / playerVZ の NaN は移動を止めないため対象外。
   */
  private recoverPlayerState(): void {
    if (!Number.isFinite(this.playerAngle)) {
      this.playerAngle = this.spawnAngle
    }
    if (!Number.isFinite(this.playerX) || !Number.isFinite(this.playerY)) {
      this.playerX = this.spawnX
      this.playerY = this.spawnY
      // 強制移動なのでタイルまたぎ扱いしない (押し出し経路と同じく再初期化する)
      this.prevTileInitialized = false
    }
    if (this.isPassable(this.playerX, this.playerY)) return
    const cx = Math.floor(this.playerX)
    const cy = Math.floor(this.playerY)
    // 探索上限は宣言寸法と実タイル配列の大きい方 (寸法不一致マップでも全タイルを覆う)
    const actualWidth = this.mapTiles.reduce((m, r) => Math.max(m, r.length), 0)
    const maxRing = Math.max(this.mapWidth, this.mapHeight, actualWidth, this.mapTiles.length)
    for (let ring = 1; ring <= maxRing; ring++) {
      for (let ty = cy - ring; ty <= cy + ring; ty++) {
        for (let tx = cx - ring; tx <= cx + ring; tx++) {
          if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== ring) continue
          if (this.isPassable(tx + 0.5, ty + 0.5)) {
            this.playerX = tx + 0.5
            this.playerY = ty + 0.5
            this.prevTileInitialized = false
            return
          }
        }
      }
    }
    // マップ内に通行可能タイルが見つからない退化ケース: 開始位置が通行可能ならそこへ
    if (this.isPassable(this.spawnX, this.spawnY)) {
      this.playerX = this.spawnX
      this.playerY = this.spawnY
      this.prevTileInitialized = false
    }
  }

  private updateMovement(dt: number): void {
    // イベント実行中は移動を受け付けない（TopDown の tryMove と同じ安全網。入力側でもガードしている）
    if (this.inputLocked) return
    this.recoverPlayerState()
    // 回転
    if (this.keys.has('rot_left')) {
      this.playerAngle -= this.rotSpeed * dt
    }
    if (this.keys.has('rot_right')) {
      this.playerAngle += this.rotSpeed * dt
    }

    // pitch（上下視線、Issue #80 Phase 2）
    // PageUp = 上を見る = playerPitch を増加（baseY が下にシフト → 空が広く見える）
    if (this.keys.has('pitch_up')) {
      this.playerPitch += this.pitchSpeed * dt
    }
    if (this.keys.has('pitch_down')) {
      this.playerPitch -= this.pitchSpeed * dt
    }
    // ±pitchMaxAbs にクランプ
    if (this.playerPitch > this.pitchMaxAbs) this.playerPitch = this.pitchMaxAbs
    else if (this.playerPitch < -this.pitchMaxAbs) this.playerPitch = -this.pitchMaxAbs

    const dx = Math.cos(this.playerAngle)
    const dy = Math.sin(this.playerAngle)
    // 垂直（右手方向）= 角度 + π/2
    const sx = -dy
    const sy = dx

    let mx = 0
    let my = 0
    if (this.keys.has('forward')) {
      mx += dx
      my += dy
    }
    if (this.keys.has('back')) {
      mx -= dx
      my -= dy
    }
    if (this.keys.has('strafe_left')) {
      mx -= sx
      my -= sy
    }
    if (this.keys.has('strafe_right')) {
      mx += sx
      my += sy
    }

    const len = Math.hypot(mx, my)
    if (len > 0) {
      mx = (mx / len) * this.moveSpeed * dt
      my = (my / len) * this.moveSpeed * dt
      // XY 分離で壁ずり
      const nextX = this.playerX + mx
      if (this.isPassable(nextX, this.playerY)) {
        this.playerX = nextX
      }
      const nextY = this.playerY + my
      if (this.isPassable(this.playerX, nextY)) {
        this.playerY = nextY
      }
    }

    // 床段差（Issue #84）: 移動処理後、現在踏んでいるタイルの床高さに合わせる（瞬時切替・補間なし）。
    // 移動していない場合でも毎フレーム更新するが、同値代入になるだけで副作用はない。
    this.playerGroundZ = resolveFloorHeight(
      this.floorHeights,
      Math.floor(this.playerX),
      Math.floor(this.playerY)
    )

    // ジャンプ・重力（Issue #80 Phase 2-2）。
    // 着地中（playerJumpZ===0 かつ playerVZ===0）はスキップして無駄計算を避ける。
    // ジャンプは足元の床（playerGroundZ）からの相対高 playerJumpZ で管理するため、床段差の上でもジャンプ可能。
    // 壁衝突判定（isPassable）は変えない方針なので、空中でも壁の上には乗れない。
    if (this.playerJumpZ > 0 || this.playerVZ !== 0) {
      this.playerVZ -= this.gravity * dt
      this.playerJumpZ += this.playerVZ * dt
      // 頭ぶつけ（Issue #87）: 現在タイルの天井高さ（タイル単位）から足元の床高さ（playerGroundZ）を引いた値が
      // playerJumpZ の上限。超えたらその位置で止め、VZ を 0 にして即落下開始（跳ね返り無し、MVP）。
      // 天井が床より低い退化ケースは resolveCeilingHeight が 1 にフォールバックするので maxJumpZ > 0 が保証される
      // わけではない（playerGroundZ > 1 の床段差上では maxJumpZ が負になりうる）。その場合は頭ぶつけ判定が
      // 即発動してジャンプ自体が成立しないことになるが、MVP スコープでは許容する
      const tx = Math.floor(this.playerX)
      const ty = Math.floor(this.playerY)
      const ceiling = resolveCeilingHeight(this.ceilingHeights, tx, ty)
      const maxJumpZ = ceiling - this.playerGroundZ
      if (this.playerJumpZ >= maxJumpZ) {
        this.playerJumpZ = maxJumpZ
        if (this.playerVZ > 0) this.playerVZ = 0
      }
      if (this.playerJumpZ <= 0) {
        this.playerJumpZ = 0
        this.playerVZ = 0
      }
    }

    // タイルまたぎ検出 → エンカウント抽選 (#191)。
    // snapStep（タッチ 1 歩）と同様に、タイルグリッドが変化した瞬間だけ抽選する。
    // 毎フレーム呼ぶと極端に高頻度になるため、整数グリッド座標の変化で 1 回だけ発火させる。
    const curTileX = Math.floor(this.playerX)
    const curTileY = Math.floor(this.playerY)
    if (!this.prevTileInitialized) {
      // 初期化: 最初のフレームではエンカウントを発生させない
      this.prevTileInitialized = true
      this.prevTileX = curTileX
      this.prevTileY = curTileY
    } else if (curTileX !== this.prevTileX || curTileY !== this.prevTileY) {
      this.prevTileX = curTileX
      this.prevTileY = curTileY
      this.stepCounter += 1
      // 戦闘に入ったら踏み込みトリガーは戦闘後に回す（TopDown #198 と同じ）
      if (this.maybeRollEncounter()) {
        this.deferredStepTrigger = { x: curTileX, y: curTileY }
      } else {
        // タイル踏み込みトリガー検出 (#198 と同じ)
        this.checkStepTriggers(curTileX, curTileY)
      }
    }
  }

  private isPassable(x: number, y: number): boolean {
    const tx = Math.floor(x)
    const ty = Math.floor(y)
    if (ty < 0 || ty >= this.mapTiles.length) return false
    const row = this.mapTiles[ty]
    if (!row) return false
    if (tx < 0 || tx >= row.length) return false
    const tile = row[tx]
    if (tile === TileType.TREE || tile === TileType.WATER) return false
    // NPC 占有チェック
    if (this.npcs.some((n) => Math.floor(n.x) === tx && Math.floor(n.y) === ty)) {
      return false
    }
    return true
  }

  private isWallTile(tx: number, ty: number): boolean {
    if (ty < 0 || ty >= this.mapTiles.length) return true
    const row = this.mapTiles[ty]
    if (!row) return true
    if (tx < 0 || tx >= row.length) return true
    const tile = row[tx]
    return tile === TileType.TREE || tile === TileType.WATER
  }

  private getTile(tx: number, ty: number): number {
    if (ty < 0 || ty >= this.mapTiles.length) return TileType.TREE
    const row = this.mapTiles[ty]
    if (!row) return TileType.TREE
    if (tx < 0 || tx >= row.length) return TileType.TREE
    return row[tx]
  }

  /**
   * タイル座標 (tx, ty) の壁高さを取得する（Issue #49 Phase 1）。
   * wallHeights が未指定、該当行/セルが未定義、有限数でない場合は 1.0（従来挙動）を返す。
   */
  private getWallHeight(tx: number, ty: number): number {
    const grid = this.wallHeights
    if (!grid) return 1
    const row = grid[ty]
    if (!row) return 1
    const v = row[tx]
    if (typeof v !== 'number' || !Number.isFinite(v)) return 1
    return v
  }

  // --- 描画（DDA レイキャスティング + billboard NPC） ---

  private renderFrame(): void {
    const g = this.worldGraphics
    if (!g) return
    g.clear()

    const w = this.screenWidth
    const h = this.screenHeight

    // pitch（上下視線、Issue #80 Phase 2）→ 画面中央 Y のシフト px。
    // Lodev 方式の `Math.tan(pitch) * h/2`。pitch 正で baseY が下にシフト → 空が広く見える＝視線が上向き。
    const rawPitchOffset = Math.round(Math.tan(this.playerPitch) * (h / 2))
    // 念のため [-h, h] にクランプ（pitch クランプ済みなので通常は ±0.4 rad ≈ ±42% h で収まる）
    const pitchOffsetPx = rawPitchOffset > h ? h : rawPitchOffset < -h ? -h : rawPitchOffset
    // ジャンプ（Issue #80 Phase 2-2）+ 床段差（Issue #84）→ カメラ高さ合算を Y px に換算。
    // totalCameraZ = playerGroundZ（足元の床高さ）+ playerJumpZ（ジャンプ相対高）
    // totalCameraZ が正でカメラが上 → 視点が高い → baseY が下シフト＝壁・NPC が下方向に見え、
    // プレイヤーが上から見下ろす感。符号規約は pitchOffsetPx と同じ（正で baseY が下シフト）。
    const totalCameraZ = this.playerGroundZ + this.playerJumpZ
    const rawCameraZOffset = Math.round(totalCameraZ * (h / 2))
    // pitch と同じく [-h, h] にクランプ（pitch との対称性、合算後の極端値を防ぐ）
    const cameraZOffsetPx = rawCameraZOffset > h ? h : rawCameraZOffset < -h ? -h : rawCameraZOffset
    // 描画関数に渡す合算オフセット。computeWallYRange / projectNpcToScreen の pitchOffsetPx 引数は
    // 「pitch 由来 + cameraZ 由来」の合算 Y シフトを受け取る契約に汎化済み（純粋関数側 JSDoc 参照）。
    const totalYOffsetPx = pitchOffsetPx + cameraZOffsetPx
    // 空・床ベタ塗りの境界 Y。Math.floor で整数化（h が奇数のときのサブピクセル値を避ける）+ [0, h] クランプ。
    const horizonY = Math.floor(h / 2 + totalYOffsetPx)
    const horizonClamped = horizonY < 0 ? 0 : horizonY > h ? h : horizonY

    // カメラ設定: dir = 単位向き, plane = dir に垂直、長さは tan(fov/2)。
    // 床 floor casting と壁 DDA で同じベクトルを参照するため、renderFrame 冒頭で 1 回だけ計算する。
    // この後 playerAngle を変更しないため、両者は必ず同一フレームの値を共有する。
    const dirX = Math.cos(this.playerAngle)
    const dirY = Math.sin(this.playerAngle)
    const planeLen = Math.tan(this.fov / 2)
    const planeX = -dirY * planeLen
    const planeY = dirX * planeLen

    // 空（pitch に応じて分割位置を上下に動かす）。
    // パレットモードで空テクスチャが読めていればスプライトで描き、ベタ塗りはしない。
    // テクスチャ未ロードのパレットモードでは地平線色 (sky index 3) のベタで繋ぐ (#1287)。
    // パレット未指定は従来のベタ塗り (0x4477cc) のまま（非回帰）。
    const palette = this.raycastPalette
    const skyTextured = palette !== undefined && this.skyTexture !== null
    if (this.skySprite) {
      if (skyTextured && horizonClamped > 0) {
        this.skySprite.visible = true
        this.skySprite.width = w
        this.skySprite.height = horizonClamped
      } else {
        this.skySprite.visible = false
      }
    }
    if (!skyTextured && horizonClamped > 0) {
      g.rect(0, 0, w, horizonClamped)
      g.fill(palette !== undefined ? resolveSurfaceColor(palette, 'sky', 3) : 0x4477cc)
    }
    // 床: 2D マップの GRASS/ROAD/TREE 矩形をそのまま透視投影で並べたように見せる。
    // スキャンラインごとに左端→右端の世界座標を補間して、ピクセル単位でタイル種別を判定し、
    // 連続同色のランを 1 矩形にまとめて fill する。
    //
    // 1 サンプル/スキャンライン方式（#172）と違って、横方向の色変化（=タイル境界）が
    // ちゃんと現れる。壁が四角の集まりに見えるのと同じ理屈で、床も四角の集まりに見える。
    //
    // 計算量は w × (h - horizon) の Math.floor 2 回 + ランチェックで、800×300 ≈ 240k ops/frame。
    // 連続同色なら fill 呼び出しは 1 行あたり通常数個に収まる。
    if (horizonClamped < h) {
      // 画面左端 (cameraX=-1) と右端 (cameraX=+1) を貫くレイの方向
      const leftRayX = dirX - planeX
      const leftRayY = dirY - planeY
      const rightRayX = dirX + planeX
      const rightRayY = dirY + planeY
      // 床色のフォールバック: マップ範囲外、`mapTiles[ty]` 行が undefined、palette に無い
      // 未知タイル種別はこの色に倒す。WATER / TREE は palette に登録があるので青 / 暗緑が
      // そのまま出る（TopDown マップ表示と対応するように 2D の見た目を踏襲する）
      const FALLBACK_COLOR = TILE_COLORS_HEX[TileType.TREE]
      // パレットモード (#1287) では専用サンプラ（base 色＋4×4 スペックル）を使う。
      // fallback はパレットの木（最暗）色。未指定時は従来サンプラのまま（非回帰）
      const paletteFloorTable = this.paletteFloorTable
      const floorFallback = paletteFloorTable
        ? paletteFloorTable[TileType.TREE].base
        : FALLBACK_COLOR

      for (let y = horizonClamped + 1; y < h; y++) {
        // y は horizonClamped + 1 以上なので computeFloorRowDist 内の denom > 0 は厳密に成立する
        const rowDist = computeFloorRowDist(y, horizonClamped, h, FLOOR_CAMERA_Z)
        if (rowDist <= 0) continue
        const leftWorldX = this.playerX + rowDist * leftRayX
        const leftWorldY = this.playerY + rowDist * leftRayY
        const rightWorldX = this.playerX + rowDist * rightRayX
        const rightWorldY = this.playerY + rowDist * rightRayY
        const stepWorldX = (rightWorldX - leftWorldX) / w
        const stepWorldY = (rightWorldY - leftWorldY) / w

        let wx = leftWorldX
        let wy = leftWorldY
        let runStart = 0
        // null = まだランが始まっていない sentinel。number で 0 も有効色（黒）になり得るので null を使う
        let runColor: number | null = null
        for (let x = 0; x < w; x++) {
          const color = paletteFloorTable
            ? samplePaletteFloorColor(
                this.mapTiles,
                this.mapWidth,
                this.mapHeight,
                wx,
                wy,
                paletteFloorTable,
                floorFallback
              )
            : sampleFloorTileColor(
                this.mapTiles,
                this.mapWidth,
                this.mapHeight,
                wx,
                wy,
                TILE_COLORS_HEX,
                FALLBACK_COLOR
              )
          if (color !== runColor) {
            if (runColor !== null && x > runStart) {
              g.rect(runStart, y, x - runStart, 1).fill(runColor)
            }
            runStart = x
            runColor = color
          }
          wx += stepWorldX
          wy += stepWorldY
        }
        if (runColor !== null && w > runStart) {
          g.rect(runStart, y, w - runStart, 1).fill(runColor)
        }
      }
    }

    const numStripes = Math.ceil(w / this.stripeWidth)

    // 壁 Sprite プールと zBuffer を必要数まで確保（lazy 成長、毎フレーム new を避ける）
    this.ensureStripePool(numStripes)
    const zBuffer = this.zBuffer
    const wallTopYBuffer = this.wallTopYBuffer
    // 壁を描画しなかった列は「遮蔽なし」扱いにするため screenHeight で埋める
    // （NPC mask 側で min(segEndY, wallTopY) と使うので、wallTopY=h なら制約がかからない）
    wallTopYBuffer.fill(h)

    // DDA の壁判定はタイルマップだけに依存する（`this` 以外を読まない）ので、純粋関数 marchRay へ
    // クロージャとして渡す。stripe ループの外で 1 度だけ束ねて毎列の closure 生成を避ける。
    const isWall = (tx: number, ty: number): boolean => this.isWallTile(tx, ty)
    const getTile = (tx: number, ty: number): number => this.getTile(tx, ty)
    // 最大距離ガード（想定: map の最大対角）。stripe ごとに不変なのでループ外で算出。
    const maxSteps = this.mapWidth + this.mapHeight + 4

    for (let i = 0; i < numStripes; i++) {
      const screenX = i * this.stripeWidth
      // cameraX: -1 (left) .. +1 (right)
      const cameraX = (2 * (screenX + this.stripeWidth / 2)) / w - 1
      const rayDirX = dirX + planeX * cameraX
      const rayDirY = dirY + planeY * cameraX

      // DDA ray march（純粋関数 marchRay に集約。Issue #259）。init + 逐次ステップ + 壁ヒット +
      // 段差検出 + perpDist を 1 呼び出しに置換。march 過程（壁ヒット・段差・crossDepth・side）は
      // raycastProjection.test.ts で境界値テスト可能。挙動は元のインラインループと完全に等価。
      //
      // 段差 stepInfos は手前→奥順で蓄積される（Issue #88 Phase 2-7a）。DDA は手前→奥に境界を跨ぐので
      // `maxStepStairs`（= maxStepsPerColumn）で打ち切れば自動的に手前優先。描画は奥→手前だが
      // zBuffer 書き込みは最も手前の段差 depth を使う。floorHeights 未指定なら段差検出は丸ごとスキップ。
      const march = marchRay({
        playerX: this.playerX,
        playerY: this.playerY,
        rayDirX,
        rayDirY,
        maxSteps,
        maxStepStairs: this.maxStepsPerColumn,
        minDepth: MIN_DEPTH,
        defaultTile: TileType.TREE,
        isWall,
        getTile,
        floorHeights: this.floorHeights,
      })
      const hit = march.hit
      const hitTile = march.hitTile
      const side = march.side
      const stepInfos = march.stepInfos
      const mapX = march.mapX
      const mapY = march.mapY
      // 未ヒットは fogMaxDist+1 のセンチネル（遠方カリングで弾く）。ヒット時は minDepth クランプ済み。
      const perpDist = march.perpDist ?? this.fogMaxDist + 1

      zBuffer[i] = perpDist

      const stripeSprite = this.stripeSprites[i]
      // Issue #49 Phase 1 / #80 Phase 2: タイルごとの壁高さを適用。
      // wallHeight=1.0 なら従来挙動、0.5 なら腰高の柵、1.5 なら塔。
      // 地面位置（drawEndY）は wallHeight に依らず不変で、上端（drawStartY）が伸縮する。
      // Phase 2: 遠方カリングとフォグも壁高さに応じて伸長（高い塔はランドマークとして遠くまで見える）
      const wallHeight = hit ? this.getWallHeight(mapX, mapY) : 1
      const effectiveFogMax = computeEffectiveFogMaxDist(this.fogMaxDist, wallHeight)
      if (hit && perpDist <= effectiveFogMax + 0.5) {
        const lineHeight = Math.floor(h / perpDist)
        const fog = Math.max(0, Math.min(1, 1 - perpDist / effectiveFogMax))

        const { drawStartY, drawEndY } = computeWallYRange(
          lineHeight,
          wallHeight,
          h,
          totalYOffsetPx
        )
        const drawHeight = drawEndY - drawStartY

        // wallHeight<=0 で高さゼロ → 描画なし
        if (drawHeight <= 0) {
          stripeSprite.visible = false
          continue
        }

        // NPC mask の壁高さ連動遮蔽用に、実際に描画した壁の上端 Y を記録する（Issue #80 Phase 2）。
        // スプライト描画・ベタ塗り fallback の両経路で同じ drawStartY を書くので、この時点で一度だけ記録する
        wallTopYBuffer[i] = drawStartY

        // 個別判定: 該当 kind のシートだけが揃っていれば Sprite を使う。
        // 「両方揃ってから切替」のフラグ方式だと、片方だけロード成功したケースで
        // 不必要に fallback を続けてしまうため、stripe ごとに判断する。
        // 注意: 将来 TREE/WATER 以外の壁タイル種別を追加する場合は、ここの
        // 分岐と ensureWallTextures のロード対象も忘れずに増やすこと。
        // 現状は WATER 以外を tree シート扱いにフォールバックしている。
        const sheet: WallTextureSheet | null =
          hitTile === TileType.WATER ? this.waterTexture : this.treeTexture
        if (sheet) {
          // テクスチャストライプ方式: Sprite プールの texture/位置/tint を更新
          const u = computeWallU(side, perpDist, this.playerX, this.playerY, rayDirX, rayDirY)
          const col = uToColumn(u, sheet.width)
          // y-side は従来同様に 0.7 倍で暗めにしてから fog 適用（立体感の維持）。
          // 値はモジュール定数（SIDE_SHADE_BASE）で 1 度だけ計算してある。
          const shadedBase = side === 1 ? SIDE_SHADE_BASE : 0xffffff
          // Issue #86 Phase 2-5: wallHeight<1 のとき texture 上端をクロップし、下部 wallHeight 分のみ
          // 1:1 スケールで表示する。pixel scale が wallHeight に依らず一定になり、レンガ模様が
          // 縦潰れしない。
          // Issue #93: wallHeight>1 のときは crop.tileCount に応じたスタックテクスチャ
          // （ベース 2 枚 or 3 枚を縦に並べた RenderTexture）から切り出して、タイリング描画する。
          // 引数は基底テクスチャ高さ（64）を渡す — frameY/frameHeight は tileCount*64 の座標系で
          // 返るので、スタックシートの列 source にそのまま frame として渡せる。
          const crop = computeWallTextureCrop(WALL_TEXTURE_HEIGHT, wallHeight)
          if (crop.frameHeight <= 0) {
            stripeSprite.visible = false
            continue
          }
          // tileCount=1 なら既存 sheet（ベース 1 枚）をそのまま使い、>=2 なら stacked sheet を取得。
          // stacked sheet は renderer ごと＋kind×tileCount ごとに WeakMap キャッシュされる。
          const wallKind: WallTextureKind = hitTile === TileType.WATER ? 'water' : 'tree'
          const effectiveSheet =
            crop.tileCount === 1
              ? sheet
              : getStackedWallSheet(
                  this.app.renderer,
                  wallKind,
                  crop.tileCount,
                  this.raycastPalette
                )
          // effectiveSheet.columns[col] は base/stacked source を共有する派生 Texture なので、
          // source 経由で新しい frame を持つ Texture を都度 new する。前フレームの Texture は
          // GC に任せる（明示 destroy すると shared source を壊すリスクがあるため呼ばない）。
          const src = effectiveSheet.columns[col].source
          stripeSprite.texture = new Texture({
            source: src,
            frame: new Rectangle(col, crop.frameY, 1, crop.frameHeight),
          })
          stripeSprite.x = screenX
          // anchor.y=0 なので Sprite の上端を drawStartY に配置し、height で下端を決める。
          // wallHeight<1 のときは crop で texture 下部のみを取っているため、Sprite を drawHeight に
          // スケールしても pixel scale は通常時と同じ（lineHeight/textureHeight）。
          stripeSprite.y = drawStartY
          // width は ensureStripePool で 1 度だけ設定済み（毎フレーム scale 計算を避ける）
          stripeSprite.height = drawHeight
          stripeSprite.tint = applyFog(shadedBase, fog)
          stripeSprite.visible = true
        } else {
          // ロード前 fallback: 従来のベタ塗り（worldGraphics）
          stripeSprite.visible = false
          const baseColor = this.wallFlatColor(hitTile, side)
          const color = applyFog(baseColor, fog)
          g.rect(screenX, drawStartY, this.stripeWidth, drawHeight)
          g.fill(color)
        }
      } else {
        stripeSprite.visible = false
      }

      // --- 段差壁面の描画（Issue #88 Phase 2-7a） ---
      // 列ごとに maxStepsPerColumn 個の slot を持つ。描画する slot だけ visible=true、
      // 余りは毎列 visible=false に戻す（前フレームの残像を消す）。
      // 描画順: stepInfos は手前→奥の順で push されているので、奥→手前の順で描くには
      // 逆順に反復する。PixiJS の Container は children の配列順で描画するが、今回は
      // slot の「描画タイミング」ではなく「重ね順」は Container の子配列順で決まるため、
      // 遠い段差を先の slot に置く（小さい slot index ほど奥）。
      //
      // zBuffer / wallTopYBuffer 書き込み: stepInfos のうち最も手前（最小 depth）のものの
      // depth と drawStartY で書き換える（M1/M2）。これにより段差の手前にいる NPC は段差で
      // 遮蔽され、段差より上にはみ出た部分は正しく可視化される。段差は壁より手前（DDA は
      // 壁ヒットで止まる前の境界）にあるため、depth < perpDist が常に成立し、wallTopYBuffer
      // も段差の drawStartY（= 壁より小さい値）で min 更新する。
      // N3: `POSITIVE_INFINITY` は「距離比較の sentinel」。実在する段差の depth は有限なので
      // 初回の `depth < frontStepDepth` で必ず更新される。距離ユニット（fogMaxDist + 1 等）
      // でも意味は同じだが、「未設定」を明示する意図で無限大を採用
      let frontStepDepth = Number.POSITIVE_INFINITY
      let frontStepDrawStartY = h // 段差がない or 描画スキップ時は h（遮蔽なし相当）
      const drawSlots = stepInfos.length
      for (let slot = 0; slot < drawSlots; slot++) {
        const stepSprite = this.stepWallSprites[i * this.maxStepsPerColumn + slot]
        // Q1 invariant: ensureStripePool は stepWallSprites.length === numStripes * maxStepsPerColumn
        // を保証するため、`i * maxStepsPerColumn + slot`（slot < drawSlots <= maxStepsPerColumn、
        // i < numStripes）は常に有効な index。理論上 `!stepSprite` は起き得ないが、
        // pool 再確保の途中状態（例: 初期化順の変更で未同期になる）に備えて安全側で skip する
        if (!stepSprite) continue
        // stepInfos[奥→手前] = stepInfos の逆順を slot 0→N に割り当て、
        // slot 0（最も奥）は Container 子の中で先に描画される。
        const sourceIdx = drawSlots - 1 - slot
        const rec = stepInfos[sourceIdx]
        const depth = rec.depth
        // 遠方カリング: 段差は通常壁と同じ fogMaxDist で消える（wallHeight による延長は適用しない）
        if (depth > this.fogMaxDist + 0.5) {
          stepSprite.visible = false
          continue
        }
        const stepLineHeight = Math.floor(h / depth)
        const { drawStartY: sStart, drawEndY: sEnd } = computeFloorStepWallYRange(
          stepLineHeight,
          rec.info.lowerZ,
          rec.info.upperZ,
          h,
          totalYOffsetPx
        )
        const stepDrawHeight = sEnd - sStart
        if (stepDrawHeight <= 0) {
          stepSprite.visible = false
          continue
        }
        // 手前段差記録（M1/M2 用。フェアな最前面 = 最小 depth を保持する）
        // Q2: 厳密不等のため、同距離（depth が完全一致）の段差が複数あると
        // 最初に記録された方が最前面扱いになる。DDA は奥→手前の順に cross を検出し
        // 本ループは `sourceIdx = drawSlots - 1 - slot` で奥から反復するため、
        // 「後のほう（手前側の cross）がより手前」という想定と厳密には噛み合わないが、
        // 通常プレイでは同一 depth は実質発生せず、仮に発生しても frontStepDrawStartY の差は
        // 視覚的に無視できる範囲（同距離なら drawStartY もほぼ同じ）。厳密な最前面更新に
        // したい場合は `<=` に変更すればよい
        if (depth < frontStepDepth) {
          frontStepDepth = depth
          frontStepDrawStartY = sStart
        }
        // テクスチャ: 段差の「高い側のタイル」の wallType を取りたいが、両隣は非壁タイル
        // （草・道）なので、MVP では TREE 壁のテクスチャを流用する。木のテクスチャは
        // レンガ調で段差の側面として十分違和感がない。wallTextureSheet がロード前の間は
        // ベタ塗りフォールバックを worldGraphics に描く。
        const sheet = this.treeTexture
        const stepFog = Math.max(0, Math.min(1, 1 - depth / this.fogMaxDist))
        // y-side（y 軸跨ぎ）は通常壁と同様に暗めに（立体感維持）
        const stepShadedBase = rec.side === 1 ? SIDE_SHADE_BASE : 0xffffff
        if (sheet) {
          // u 座標: 通常壁と同じ `computeWallU` を流用。段差でも横方向の位相は同じ規則で決まる
          const u = computeWallU(rec.side, depth, this.playerX, this.playerY, rayDirX, rayDirY)
          const col = uToColumn(u, sheet.width)
          // S1: テクスチャ縦圧縮の解消 —— 段差壁の pixel scale を通常壁と一致させるため
          // `computeWallTextureCrop(WALL_TEXTURE_HEIGHT, heightDiff)` でベーステクスチャの下部
          // `heightDiff * H` 分のみ切り出す（crop モード）。
          //   - heightDiff=0.25 → frameY=48, frameHeight=16, tileCount=1（下 1/4 のみ）
          //   - heightDiff=1.0  → frameY=0,  frameHeight=64, tileCount=1（全体）
          //   - heightDiff>1    → tileCount>1 で stacked sheet が必要になるが、床段差の
          //     heightDiff は基本的に 1 以下（1 タイル分の段差でも 1.0）なので MVP では
          //     tileCount>1 ケースは考慮外。tileCount>1 になった場合もフォールバック的に
          //     ベーステクスチャの一部として描く（視覚的には縦に詰まるが描画は破綻しない）。
          // pixel scale = stepDrawHeight / frameHeight = (heightDiff * lineHeight) / (heightDiff * H)
          //             = lineHeight / H ← 通常壁と同じ
          const stepCrop = computeWallTextureCrop(WALL_TEXTURE_HEIGHT, rec.info.heightDiff)
          const frameY = stepCrop.frameHeight > 0 && stepCrop.tileCount === 1 ? stepCrop.frameY : 0
          const frameHeight =
            stepCrop.frameHeight > 0 && stepCrop.tileCount === 1
              ? stepCrop.frameHeight
              : WALL_TEXTURE_HEIGHT
          const src = sheet.columns[col].source
          stepSprite.texture = new Texture({
            source: src,
            frame: new Rectangle(col, frameY, 1, frameHeight),
          })
          stepSprite.x = screenX
          stepSprite.y = sStart
          stepSprite.height = stepDrawHeight
          stepSprite.tint = applyFog(stepShadedBase, stepFog)
          stepSprite.visible = true
        } else {
          stepSprite.visible = false
          // ロード前フォールバック: worldGraphics にベタ塗り。色は壁（TREE）と同じロジックで
          // side に応じて暗くする
          const baseColor = this.wallFlatColor(TileType.TREE, rec.side)
          const color = applyFog(baseColor, stepFog)
          g.rect(screenX, sStart, this.stripeWidth, stepDrawHeight)
          g.fill(color)
        }
      }
      // S3 残 slot 一括 visible=false: 段差のないセルでは drawSlots=0 なので、ここだけで
      // maxStepsPerColumn 個すべてを畳む（前フレームの残像を消す）。
      for (let slot = drawSlots; slot < this.maxStepsPerColumn; slot++) {
        const stepSprite = this.stepWallSprites[i * this.maxStepsPerColumn + slot]
        if (stepSprite) stepSprite.visible = false
      }

      // M1/M2: 最前面段差の depth / drawStartY で zBuffer / wallTopYBuffer を上書き。
      // 段差は壁より手前なので、frontStepDepth < perpDist が常に成立する前提だが、
      // 念のため条件付き更新にして「より手前（＝より厳しい遮蔽）」のときだけ書き換える。
      // wallTopYBuffer は「画面上で上にある方」＝ Y の小さい方を採用（壁 hit=false で h のまま
      // のケースも含め、段差の drawStartY の方が小さければ上書きする）。
      if (frontStepDepth < zBuffer[i]) {
        zBuffer[i] = frontStepDepth
      }
      if (frontStepDrawStartY < wallTopYBuffer[i]) {
        wallTopYBuffer[i] = frontStepDrawStartY
      }
    }

    // NPC billboard: Sprite + mask で描画。距離は zIndex でソート
    for (const n of this.npcs) {
      const proj = projectNpcToScreen(
        { x: n.x, y: n.y },
        { x: this.playerX, y: this.playerY },
        { x: dirX, y: dirY },
        { x: planeX, y: planeY },
        { width: w, height: h },
        this.npcSpriteMinDepth,
        totalYOffsetPx
      )
      if (!proj) {
        n.container.visible = false
        continue
      }

      const {
        screenX: spriteScreenX,
        spriteHeight,
        spriteWidthPx,
        depth,
        drawStartX,
        drawEndX,
        drawStartY,
        drawEndY,
      } = proj

      const fog = Math.max(0, Math.min(1, 1 - depth / this.fogMaxDist))
      // フォグ:
      //  - スプライトロード済みの NPC は白 × fog（画像を暗くする）
      //  - 未ロード NPC は data.color × fog（単色 billboard のフォグ）
      if (n.sheet) {
        n.sprite.tint = applyFog(0xffffff, fog)
      } else {
        n.sprite.tint = applyFog(n.data.color, fog)
      }

      // Sprite 配置とサイズ。anchor=(0.5,0.5) なので Y は baseY = h/2 + totalYOffsetPx に置く
      // （projectNpcToScreen の drawStartY/EndY と同じ baseY を共有させる。
      //  totalYOffsetPx = pitchOffsetPx + cameraZOffsetPx で pitch とジャンプを合算）
      n.sprite.x = spriteScreenX
      n.sprite.y = h / 2 + totalYOffsetPx
      n.sprite.width = spriteWidthPx
      n.sprite.height = spriteHeight
      n.container.visible = true
      // 距離ソート: 遠い NPC ほど先に描く → zIndex を小さく
      n.container.zIndex = -depth

      // mask 更新: zBuffer で遮蔽されていない列だけを可視にする。
      // Issue #80 Phase 2: 壁が前にあっても、壁の上端（wallTopYBuffer）より上にはみ出す部分は可視化する。
      //   低い壁（wallHeight=0.5）の奥にいる NPC の頭が壁の上から出る演出。
      // mask は npcLayer → container（ともに位置 0, 0）直下なので、rect 座標はキャンバス絶対座標と一致する
      n.mask.clear()
      let hasVisible = false
      for (let sx = drawStartX; sx < drawEndX; sx += this.stripeWidth) {
        const stripeIdx = Math.floor(sx / this.stripeWidth)
        if (stripeIdx < 0 || stripeIdx >= numStripes) continue
        let segEndY = drawEndY
        if (depth >= zBuffer[stripeIdx]) {
          // 壁が前にある列: 壁の上端（wallTopY）より上の部分のみ可視化
          const wallTopY = wallTopYBuffer[stripeIdx]
          if (wallTopY < segEndY) segEndY = wallTopY
          if (segEndY <= drawStartY) continue
        }
        n.mask.rect(sx, drawStartY, this.stripeWidth, segEndY - drawStartY)
        hasVisible = true
      }
      if (hasVisible) {
        n.mask.fill(0xffffff)
      } else {
        n.container.visible = false
      }
    }
  }

  /** NPC アイドル歩行アニメ（スプライトロード済み NPC のみ）。TopDown と同じ周期 / 位相方式 */
  private updateNpcAnimations(nowMs: number): void {
    for (const npc of this.npcs) {
      const sheet = npc.sheet
      if (!sheet) continue
      // 1 フレームだけのシートでも向きの行は切り替える（NpcMove 後の向きを絵に反映する）。
      // フレームの周期切り替えだけが 2 フレーム以上を必要とする
      const frame =
        sheet.frames < 2
          ? 0
          : Math.floor((nowMs + npc.phaseOffset) / NPC_ANIM_PERIOD_MS) % sheet.frames
      const row = directionToRow(npc.direction)
      npc.sprite.texture = sheet.textures[row][frame]
    }
  }
}

function directionToAngle(d: DirectionLabel): number {
  switch (d) {
    case 'up':
      return -Math.PI / 2
    case 'down':
      return Math.PI / 2
    case 'left':
      return Math.PI
    case 'right':
      return 0
  }
}

function normalizeKey(key: string): string {
  switch (key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'forward'
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'back'
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'rot_left'
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'rot_right'
    case 'q':
    case 'Q':
      return 'strafe_left'
    case 'e':
    case 'E':
      return 'strafe_right'
    case 'PageUp':
      return 'pitch_up'
    case 'PageDown':
      return 'pitch_down'
    case 'z':
    case 'Z':
      return 'jump'
    default:
      return ''
  }
}

function isMovementKey(k: string): boolean {
  return (
    k === 'forward' ||
    k === 'back' ||
    k === 'rot_left' ||
    k === 'rot_right' ||
    k === 'strafe_left' ||
    k === 'strafe_right' ||
    k === 'pitch_up' ||
    k === 'pitch_down' ||
    k === 'jump'
  )
}

/**
 * パレットモードの床サンプル表を TileType 数値キーで構築する (#1287)。
 * 色は FLOOR_COLORS、模様は FLOOR_PATTERNS（どちらも raycastPalette.ts が正本）。
 */
function buildPaletteFloorTable(
  palette: RaycastPalette
): Readonly<Record<number, PaletteFloorSpec>> {
  const colors = FLOOR_COLORS[palette]
  const table: Record<number, PaletteFloorSpec> = {}
  for (const tile of [TileType.GRASS, TileType.ROAD, TileType.TREE, TileType.WATER]) {
    const kind = floorTileKind(tile)
    if (!kind) continue
    table[tile] = {
      base: colors[kind].base,
      speckle: colors[kind].speckle,
      pattern: FLOOR_PATTERNS[kind],
    }
  }
  return table
}

function wallColor(tile: number, side: number): number {
  // side=1（y-side）はやや暗めにする
  let base: number
  switch (tile) {
    case TileType.WATER:
      base = 0x4169e1
      break
    case TileType.TREE:
    default:
      base = 0x1a3a1a
      break
  }
  if (side === 1) {
    return darken(base, 0.7)
  }
  return base
}

function darken(color: number, factor: number): number {
  const r = Math.max(0, Math.min(255, Math.floor(((color >> 16) & 0xff) * factor)))
  const g = Math.max(0, Math.min(255, Math.floor(((color >> 8) & 0xff) * factor)))
  const b = Math.max(0, Math.min(255, Math.floor((color & 0xff) * factor)))
  return (r << 16) | (g << 8) | b
}

function applyFog(color: number, fog: number): number {
  // fog=1 → 元の色、fog=0 → ほぼ黒
  return darken(color, fog)
}
