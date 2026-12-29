import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Assets } from 'pixi.js'
import { FiSettings } from 'react-icons/fi'
import { Event, EventImageTransition, EventScene, FlagValue } from '../types'
import { NovelRenderer } from '../game/NovelRenderer'
import { INACTIVITY_MS } from '../game/SeekBar'
import { type NovelGameState, type StartFromOptions } from '../game/GameState'
import { type SceneEntryResult } from '../game/sceneEntry'
import { parseDebugQuery, parseDebugUnlockAll } from '../game/debugQuery'
import {
  resolveInitialEntry,
  runInitialEntry,
  shouldRunDebugScript,
  summarizeInitialEntry,
  type InitialEntryReport,
} from '../game/initialEntry'
import { type Settings, loadSettings, makeDebouncedSaveSettings } from '../game/settings'
import {
  type AspectRatio,
  ASPECT_RATIOS,
  DEFAULT_ASPECT_RATIO,
  parseAspectRatio,
  isAutoAspectRatio,
  pickFluidAspectRatio,
} from '../game/constants'
import {
  computeDynamicRenderResolution,
  getIndicatorImageUrls,
  PLAYER_BUTTON_RIGHT_MARGIN_PX,
  PLAYER_BUTTON_SLOT_GAP_PX,
  resolveActionButtonColor,
  parseColorToNumber,
  resolveDevicePixelRatio,
  AUTO_BUTTON_FALLBACK_COLOR,
  SKIP_BUTTON_FALLBACK_COLOR,
  DEBUG_BUTTON_FALLBACK_COLOR,
} from '../game/novelLayout'
import { buildStoryEndedMessage } from '../game/storyEndedMessage'
import { isEmbedded } from '../utils/isEmbedded'
import SettingsOverlay from './SettingsOverlay'
import { useT } from '../i18n/useT'
import { DebugOverlay } from './DebugOverlay'

// デバッグ HUD の展開状態の永続化キー (#310)。既定は畳んだ状態（open=false）。
// 旧 DebugOverlay (#301) の collapsed 既定 true（= 展開していない）と同じ意味を引き継ぐ。
const LS_DEBUG_OPEN = 'nn.debugOverlay.open'

/** localStorage から「デバッグ HUD を開いているか」を安全に読む。例外/未保存は false（畳んだ状態）。 */
function readDebugOpen(): boolean {
  try {
    return localStorage.getItem(LS_DEBUG_OPEN) === '1'
  } catch {
    return false
  }
}

/** localStorage に展開状態を安全に書く。例外は握り潰す（永続化は best-effort）。 */
function writeDebugOpen(open: boolean): void {
  try {
    localStorage.setItem(LS_DEBUG_OPEN, open ? '1' : '0')
  } catch {
    // SSR/未対応/プライベートモード等。永続化できなくても UI 状態は React state で動く。
  }
}

/**
 * NovelPlayer が外部（PlayerScreen のタイトル画面ハンドラ等）に公開する命令的 API (#643)。
 * タイトル画面の「設定」ボタンはゲーム内 ⚙ ボタンと同じ `settingsOpen` state を開くだけで、
 * タイトル自体は閉じない（`SettingsOverlay` は `absolute inset-0 z-50` の DOM オーバーレイなので
 * タイトル画面の上に自然に重なり、閉じればタイトルへ戻る）。
 */
export interface NovelPlayerHandle {
  /** ゲーム内 ⚙ ボタンと同じ設定パネルを開く。 */
  openSettings: () => void
  // --- タイトル画面の「はじめから」「つづきから」用 (#734 PR5, ADR 0003) ---
  // 以前は PlayerScreen が `window.__renderer` をダックタイプで読んでいた（型検査を通らず、API を変えても
  // 検出できなかった）。renderer の API をここで型付きに写す。renderer 未初期化のときは no-op /
  // 偽 / `failed` を返す。
  /** AudioContext を起動する（ユーザー操作の中で呼ぶ）。 */
  ensureAudioContext: () => void
  /** 既読・セーブの名前空間（docKey）を設定する。 */
  setDocKey: (docKey: string) => void
  /** クイックセーブが存在するか。 */
  hasQuickSave: () => boolean
  /** クイックセーブを消去する。 */
  clearQuickSave: () => void
  /** 新規開始（文脈を捨てて始める）。`startFrom({})` はエントリ文書の先頭から。 */
  startFrom: (opts?: StartFromOptions) => Promise<SceneEntryResult>
}

interface NovelPlayerProps {
  events: Event[]
  scenes?: EventScene[]
  /**
   * シーンジャンプ解決専用の索引 (#284)。再生ストリームは `events` のまま（線形再生を
   * 維持）で、`→ シーンID` のジャンプ・セーブ復元・debug startFrom が **ファイル横断**
   * （複数 MD）で解決できるよう、全 MD の全シーンをここに渡す。
   *
   * `scenes`（= setScenes）との違い: `scenes` は再生ストリーム自体を `scenes[0]` だけに
   * 差し替えるため多シーンの線形自動進行が止まる。線形再生を残したいときは `events` に
   * flatten 済みイベント列を、`jumpSceneIndex` に全シーンを渡す（PlayerScreen の使い方）。
   * `scenes` が指定されている場合は従来どおり `scenes` 優先（後方互換）。
   */
  jumpSceneIndex?: EventScene[]
  /** シーン ID → そのシーンが属する脚本ファイルの言語 (#1255)。本文のテキスト規則
   * （折り返し・文分割）をシーンの言語で決めるための索引。PlayerScreen が渡す。 */
  sceneLangs?: Record<string, string> | null
  /** 未ロード sceneId を必要時に追加解決する hook (#314)。 */
  onResolveMissingScene?: (sceneId: string) => Promise<EventScene[] | null>
  /**
   * production でも有効な起点シーン指定 (#386)。`?scene=<sceneId>` の解決結果を
   * 呼び出し側（PlayerScreen）が渡す。渡す時点で対象 sceneId は `jumpSceneIndex` に
   * 含まれている前提（クロスファイルの事前ロードは呼び出し側の責務）。
   * 初期入場（`resolveInitialEntry`）で一度だけ
   * `renderer.startFrom({ sceneId: initialSceneId, confinedSceneIds })` を呼ぶ新規開始になる。
   * 未ロードのシーンは `startFrom` が遅延ロードで解決する。解決できなければ
   * 通常のエントリ再生（events）にフォールバックする。null/undefined で指定なし。
   */
  initialSceneId?: string | null
  /**
   * `?scene=` ディープリンク単独埋め込みの confinement（在圏）一覧 (#386)。
   * `initialSceneId` が属する script ファイル自身の sceneId 一覧を呼び出し側
   * （PlayerScreen）が渡す。渡された場合、その集合の外への choice ジャンプ
   * （hub や他ファイルへの「別の問いを聞く」等）は通常のシーン遷移にならず、
   * 終劇（"to be continued..." 表示、PixiJS `endingOverlay` 側 #630）になる（NovelRenderer.jumpToScene 参照）。
   * 新規開始の入場属性として `startFrom({ confinedSceneIds })` で渡し、解決できた時点で確定する。
   * null/undefined で制限なし（通常のハブ経由フロー、後方互換）。
   */
  confinedSceneIds?: string[] | null
  assetBaseUrl?: string
  /** 画面比率。"16:9" / "4:3" / "9:16"。デフォルト "16:9" (#136) */
  aspectRatio?: AspectRatio | string
  /** 選択肢スタイル名 `default` / `soft` / `monochrome` (#146) / `pixel` (#562)。
   *  frontmatter `choice_style:` から流す。null/undefined で default 扱い */
  choiceStyle?: string | null
  /** per-game デフォルトフォント (#147)。CSS の font-family 文字列。
   *  frontmatter `font_family:` から流す。null/undefined で runtime 既定 (Noto Sans JP) */
  fontFamily?: string | null
  /** per-game デフォルト本文フォントサイズ (px) (#283 補遺)。
   *  frontmatter `font_size:` から流す。null/undefined で runtime 既定 40 */
  fontSize?: number | null
  /** 会話の描画スタイル (#283)。`adv` / `novel` の対等 2 択。
   *  frontmatter `dialog_style:` から流す。null/undefined で adv 相当（未指定時フォールバック） */
  dialogStyle?: string | null
  /** 質問役（主人公）の話者名 (#286)。`dialog_style: novel` の左右配置に使う。
   *  frontmatter `protagonist:` から流す。null/undefined で従来配置（後方互換） */
  protagonist?: string | null
  /** 立ち絵の足元 Y 比率 (#308)。frontmatter `character_y_ratio:` から流す。
   *  null/undefined で runtime 既定 1.0（足が画面下端）。>1.0 で靴が画面外に切れる（ToHeart 式） */
  characterYRatio?: number | null
  /** 立ち絵の目標表示高さ比率 (#360)。frontmatter `character_height_ratio:` から流す。
   *  null/undefined で原寸 (scale=1)＝後方互換。0..1 で「画面高に対する立ち絵高さの割合」に自動スケール。 */
  characterHeightRatio?: number | null
  /** UI 文言の言語 (#1251)。`PlayerScreen` が実際に読み込んだエントリ脚本の言語（`<html lang>` と同じ値）を渡す。
   *  辞書に無い言語・未指定は日本語。 */
  uiLang?: string | null
  /** `uiLang` の辞書に無い言語・未訳キーの代替（プロジェクトの fallbackLang） */
  uiFallbackLang?: string | null
  /** キャラごとの立ち絵目標表示高さ比率 override (#364)。frontmatter `character_height_ratios:` から流す。
   *  キーはキャラクター表示名。マップに無いキャラは characterHeightRatio へフォールバックする。
   *  null/undefined/空オブジェクトで override なし（後方互換）。 */
  characterHeightRatios?: Record<string, number> | null
  /** 立ち絵の元絵基準の一律スケール (#378)。frontmatter `character_scale:` から流す。
   *  null/undefined で未設定＝下位優先順位（characterHeightRatios > characterHeightRatio > 原寸 scale=1）へ
   *  フォールバック（後方互換）。character_height_ratio(#360) が画面基準で元絵の縦pxを割り消し身長差を潰すのに
   *  対し、character_scale は元絵基準（sprite.scale = 値）で元絵に焼き込んだ身長差をそのまま出す。 */
  characterScale?: number | null
  /** 立ち絵の新規表示・退場フェード時間 (ms)。frontmatter `character_fade_ms:` から流す。 */
  characterFadeMs?: number | null
  /** 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間 (ms) (#684)。
   *  frontmatter `character_move_ms:` から流す。方向引数を指定した `[登場:]`/`[退場:]` にだけ効き、
   *  従来の瞬間表示/フェードには影響しない。null/undefined は runtime 既定 1400ms。 */
  characterMoveMs?: number | null
  /** 背景クロスフェード・退場（終劇）フェード時間 (ms) (#407)。frontmatter `background_fade_ms:` から流す。
   *  null/undefined で runtime 既定 700ms（BACKGROUND_CROSSFADE_MS）＝後方互換。 */
  backgroundFadeMs?: number | null
  /** イベント絵の表示・退場フェード時間 (ms)。frontmatter `event_image_fade_ms:` から流す。
   *  個別 `フェード=` が無い `[イベント絵:]` / `[イベント絵終了]` に効く。 */
  eventImageFadeMs?: number | null
  /** イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。frontmatter `event_image_transition:`
   *  から流す。`遷移=` 未指定タグの解決先（parser 側で既に解決済みの値が来るが、`NovelRenderer`
   *  側の防御的フォールバックにも同じ値を渡す）。null/undefined/不正値は既定 `'Fade'`。 */
  eventImageTransitionDefault?: EventImageTransition | null
  /** 下地ベタ（ステージ最背面 bgGraphics）の既定色 (#409)。frontmatter `background_color:` から流す。
   *  最初の背景絵がこの色から `background_fade_ms` でフェードインする。null/undefined で黒（後方互換）。 */
  backgroundColor?: string | null
  /** SeekBar（シナリオスライダ）のフィル／つまみ色 (#440)。frontmatter `seekbar_color:` から流す。
   *  null/undefined/不正値で既定の水色 #a8dadc（後方互換）。トラック背景は据え置き。 */
  seekbarColor?: string | null
  /** 内部の全画面トグルを表示するか (#1246)。frontmatter `fullscreen_toggle:` から流す。`false` のみ非表示、
   *  null/undefined は表示（後方互換）。色（fullscreenToggleColor）・seekbarColor とは直交。 */
  fullscreenToggle?: boolean | null
  /** 全画面トグル三角の塗り色 (#1246)。frontmatter `fullscreen_toggle_color:` から流す。
   *  null/undefined/不正値は既定の金 #b8934f（後方互換）。 */
  fullscreenToggleColor?: string | null
  /** テロップ帯の予約 (#674)。frontmatter `telop_reserve:` から流す。`true` で novel の本文領域の
   *  下端をテロップ帯1段ぶん上げる。null/undefined/false は予約なし（テロップは本文の上に重なる）。 */
  telopReserve?: boolean | null
  /**
   * intermission.md 専用シーン (#404)。`assets/scripts/intermission.md` を取得・parse できた場合に
   * PlayerScreen が渡す flatten 済み Event 列。null/undefined/空配列は「未設定」＝endStory() は
   * 従来どおりフェードのみで終わり、PixiJS `endingOverlay` 側の "to be continued..." 表示（#630）に
   * フォールバックする（完全後方互換・オプトイン）。
   */
  intermissionEvents?: Event[] | null
  /** intermission.md 自身の frontmatter `background_fade_ms:` の値 (#404)。物語本編の
   *  `backgroundFadeMs` とは独立（endStory() の消去フェードにだけ使う）。null/undefined は
   *  intermission 用既定（1400ms）にフォールバック。 */
  intermissionBackgroundFadeMs?: number | null
  /** intermission.md 自身の frontmatter `character_fade_ms:` の値 (#404)。物語本編の
   *  `characterFadeMs` とは独立（endStory() の立ち絵消去フェードにだけ使う）。 */
  intermissionCharacterFadeMs?: number | null
  /** intermission.md 自身の frontmatter `event_image_fade_ms:` の値。物語本編の
   *  `eventImageFadeMs` とは独立し、intermission タブロー内のイベント絵にだけ使う。 */
  intermissionEventImageFadeMs?: number | null
  /** Skip(S) ボタンを出すか (#310)。frontmatter `skip_enabled:` から流す。
   *  null/undefined/true で Skip(S) ボタンを描画する（既定・後方互換）。false で描画しない。
   *  skip-read-only ロジック（未読は解除）自体は不変。ボタンの有無だけを制御する。 */
  skipEnabled?: boolean | null
  /** デバッグ HUD（D ボタン）を出すか (#310)。
   *  /play では frontmatter `debug_enabled:` から流す（null/undefined/false で非表示・本番既定）。
   *  /edit は frontmatter 非依存で常時 true を渡す（編集者用）。 */
  debugEnabled?: boolean | null
  /** 話者交代 nudge（ぴょこ）を novel で発火させるか (#382)。frontmatter `speaker_nudge:` から流す。
   *  既定 false＝非発火（opt-in）。`true` で発火。null/undefined/false は非発火。
   *  標準はポーズ差し替え（theo-hayami 等）が話者合図を担うため nudge は不要。欲しい作品だけ true で opt-in する。 */
  speakerNudge?: boolean | null
  /** オート再生を最初から ON にするか (#436)。frontmatter `auto_play:` から流す。
   *  既定 false＝手送り（null/undefined/false で最初は手送り）。`true` で起動時からオート ON。
   *  llll-ll-media 等の動画用途では `auto_play: true` を明示する。 */
  autoPlay?: boolean | null
  /** 画面比率に応じて画像/テキストを左右・上下に分割配置する split_layout モード (#442)。
   *  frontmatter `split_layout:` から流す。既定 false＝従来どおり（画像全面 + テキストオーバーレイ）。
   *  dialog_style（adv/novel、テキスト送りの挙動）とは独立の軸で、両者は併用できる。 */
  splitLayout?: boolean | null
  /** フルキャンバス画像表示モード (#530)。frontmatter `fullscreen_image:` から流す。既定
   *  false＝従来どおり。true のとき、イベント絵表示中はテキストウィンドウ/選択肢を隠し、
   *  イベント絵をキャンバス全幅 contain（高さが収まらなければ縦スクロール）で表示する。
   *  `splitLayout` とは排他的な想定（両方 true の script.md は無い、#530 スコープ外）。 */
  fullscreenImage?: boolean | null
  /** 文単位の厳密改頁 (#448)。frontmatter `sentence_per_page:` から流す。既定 false＝従来どおり
   *  （novel は行数キャップで複数文が1ページに同居しうる／adv は markdown 行単位でページが決まる）。
   *  dialog_style（adv/novel）とは独立の軸で、true のときどちらのスタイルでも 1 ページ＝厳密に 1 文になる。 */
  sentencePerPage?: boolean | null
  /** テクスチャ拡大縮小フィルタを nearest-neighbor（ドット絵向け）にするか (#466)。
   *  frontmatter `pixel_art:` から流す。既定 false＝従来どおり linear（滑らか、theo-hayami 等の
   *  塗り絵向け）。true で立ち絵・イベント絵の拡大表示がブロック状のドットを保つ
   *  （Gymnasia の 128x128 ドット絵イベント絵向け）。 */
  pixelArt?: boolean | null
  /** タイトル画面 (#628 フェーズ2b)。旧 DOM `TitleOverlay.tsx` を置き換える PixiJS 実装
   *  （`NovelRenderer.showTitleScreen`/`hideTitleScreen`）への入力。非 null の間だけ表示する。
   *  null/undefined でタイトル画面自体を出さない（deep-link 等、呼び出し側 PlayerScreen が
   *  `startSceneId === null && !titleDismissed` のときだけオブジェクトを渡す想定）。
   *  オブジェクト自体は呼び出し側で毎レンダー作り直されうる（コールバックのクロージャ含む）ため、
   *  再表示の要否は `title`/`hasSaveData`/`dark`/`showExitButton`（と null 遷移）だけを見て判定し、
   *  コールバックの参照同一性には依存しない（下記 useEffect 参照、無限ループ防止）。 */
  titleScreen?: {
    title: string
    hasSaveData: boolean
    onNewGame: () => void
    onContinue: () => void
    onOpenSettings: () => void
    onBack: () => void
    /** 「終了」ボタンを表示するか (#643)。frontmatter `header: hidden` のプロジェクトでは
     *  PlayerScreen が false を渡し、name-name トップへ戻る導線自体をタイトル画面から消す。
     *  null/undefined/true で従来どおり表示（後方互換）。 */
    showExitButton?: boolean
  } | null
  /** タイトル画面の暗さ (#628 フェーズ2b)。旧 TitleOverlay.tsx の `dark` prop（プレイヤーテーマ
   *  playerDark）と同じ意味。true で #111827（gray-900）、false で #1e1b4b（indigo-950）。 */
  dark?: boolean
  /** DebugOverlay に出す renderer 外の読み込み診断 (#321)。 */
  debugInfo?: string[]
  /** 既読永続化キー（省略時はスキップ機能を無効化）(#140) */
  docKey?: string
  /**
   * true にするとゲーム開始直後にスキップモードを ON にする (#141)。
   * 「つづきから」で未読位置まで高速スキップするために使用する。
   * docKey が未設定の場合は無視される。
   */
  initialSkipMode?: boolean
  /** renderer 準備完了時に呼ばれるコールバック (#228 動画エクスポート用)。
   *  destroy 直前に null で呼ばれる。 */
  onRendererReady?: (renderer: NovelRenderer | null) => void
  /**
   * 初期入場の結果の通知（HUD の `debug_scene: … → resolved / not found` 表示用）。
   * マウント時の初期入場が確定した後に1回呼ばれる。
   */
  onInitialEntry?: (report: InitialEntryReport) => void
  /**
   * 終劇状態の変化の通知 (#1277)。renderer の onStoryEndedChange と同じタイミングで呼ばれる。
   * PlayerScreen が「RPG シーンより前のノベルパート → RPGPlayer」ハンドオフの
   * 切り替え判定に使う。未指定なら従来どおり何もしない。
   */
  onStoryEndedChange?: (ended: boolean, flags?: Record<string, FlagValue>) => void
}

const NovelPlayer = forwardRef<NovelPlayerHandle, NovelPlayerProps>(function NovelPlayer(
  {
    events,
    scenes,
    jumpSceneIndex,
    sceneLangs,
    onResolveMissingScene,
    initialSceneId,
    confinedSceneIds,
    assetBaseUrl,
    aspectRatio: aspectRatioProp,
    choiceStyle,
    fontFamily,
    fontSize,
    dialogStyle,
    protagonist,
    characterYRatio,
    characterHeightRatio,
    uiLang,
    uiFallbackLang,
    characterHeightRatios,
    characterScale,
    characterFadeMs,
    characterMoveMs,
    backgroundFadeMs,
    eventImageFadeMs,
    eventImageTransitionDefault,
    backgroundColor,
    seekbarColor,
    fullscreenToggle,
    fullscreenToggleColor,
    telopReserve,
    intermissionEvents,
    intermissionBackgroundFadeMs,
    intermissionCharacterFadeMs,
    intermissionEventImageFadeMs,
    skipEnabled,
    debugEnabled,
    speakerNudge,
    autoPlay,
    splitLayout,
    fullscreenImage,
    sentencePerPage,
    pixelArt,
    titleScreen,
    dark,
    debugInfo,
    docKey,
    initialSkipMode = false,
    onRendererReady,
    onInitialEntry,
    onStoryEndedChange,
  }: NovelPlayerProps,
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<NovelRenderer | null>(null)
  // UI 文言 (#1251)。renderer 内部（pixi 側）は setUiLang で同じ言語を受け取る。
  const t = useT(uiLang, uiFallbackLang)
  // タイトル画面 (#628 フェーズ2b): コールバックの最新版を保持する ref。呼び出し側
  // （PlayerScreen）は毎レンダーで新しいクロージャを持つ `titleScreen` オブジェクトを渡しうる
  // ため、この ref は effect の外（レンダー本体）で毎回代入するだけにし、下の show/hide effect の
  // 依存配列には含めない（含めると毎レンダー showTitleScreen が再実行され、ボタン Graphics が
  // 無駄に作り直され続ける・無限ループの温床になる）。
  const titleScreenRef = useRef(titleScreen)
  titleScreenRef.current = titleScreen
  // タイトル画面 (#628 フェーズ2b): renderer が実際に init() 完了・assetBaseUrl 設定済みになったかの
  // React state（`rendererReady`）。`rendererRef.current` は `new NovelRenderer()` 直後に同期で
  // 代入されるため真偽値としては早期から truthy になるが、実体は `renderer.init(container).then()`
  // が解決するまで assetBaseUrl 等が未設定の「半完成」状態。下の titleScreen 表示 effect が
  // `rendererRef.current` の truthy だけを見て即座に `showTitleScreen()` を呼ぶと、
  // `characterLayer.showImage()` が空の assetBaseUrl でロゴ画像を要求して失敗し、しかも
  // `showImage` の同 id 再表示（`existing` 分岐）はテクスチャを再ロードしない仕様のため、
  // 後から正しい assetBaseUrl で呼び直しても手遅れになる（実機検証で発覚した実バグ）。
  // `rendererReady` を初期化完了の合図として使い、それより前の呼び出しをすべて抑止する。
  const [rendererReady, setRendererReady] = useState(false)
  // fluid aspect ratio (#442) 用: ルート要素（常に w-full h-full）の実サイズを測る ref。
  // aspect_ratio: auto のときだけ ResizeObserver で監視する（非 auto では未使用）。
  const fluidRootRef = useRef<HTMLDivElement>(null)
  // fluid 再マウント (#460) 用: 向きカテゴリ変化で renderer が作り直される直前に
  // 旧 renderer.getSnapshot() を保持し、新 renderer の初期化直後に restoreSnapshot で
  // 読み進め位置を引き継ぐ。初回マウント・非 fluid・向きカテゴリ不変（再マウント自体が
  // 起きない）では常に null のまま＝従来どおり initialSceneId ベースの起動になる。
  const pendingSnapshotRef = useRef<NovelGameState | null>(null)
  // 初期入場の前にマウント時に読み込んだ文書 (#734)。events 変化 effect が、マウント時の初回実行や
  // 読み込み済みと同じ参照で `setEvents`（エントリ冒頭の再実行）を呼ばないための比較用。
  const loadedDocRef = useRef<{ events: Event[]; scenes: EventScene[] | undefined } | null>(null)

  // 設定 (Issue #138): localStorage と同期。スライダー drag による書き込み連打は
  // debounce で吸収する (review #155 should-2)
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const [settingsOpen, setSettingsOpen] = useState(false)
  // タイトル画面の「設定」ボタン (#643): PlayerScreen がゲーム内 ⚙ ボタンと同じ `settingsOpen`
  // state を外部から開けるよう、命令的 API を ref 経由で公開する。タイトル自体は閉じない
  // （NovelPlayerHandle の JSDoc 参照）。
  useImperativeHandle(ref, () => ({
    openSettings: () => setSettingsOpen(true),
    ensureAudioContext: () => rendererRef.current?.ensureAudioContext(),
    setDocKey: (key: string) => rendererRef.current?.setDocKey(key),
    hasQuickSave: () => rendererRef.current?.hasQuickSave() ?? false,
    clearQuickSave: () => rendererRef.current?.clearQuickSave(),
    startFrom: (opts?: StartFromOptions) =>
      rendererRef.current?.startFrom(opts) ??
      Promise.resolve<SceneEntryResult>({ status: 'failed', reason: 'not-found' }),
  }))
  // オートモード ON/OFF (#139)
  // 既定は OFF＝手送り (#436)。frontmatter `auto_play: true` で起動時から ON にできる
  // （llll-ll-media 等の動画用途）。起動後は UI のオートトグルで随時切り替える。
  const [autoMode, setAutoMode] = useState(autoPlay ?? false)
  // スキップモード ON/OFF (#140)
  const [skipMode, setSkipMode] = useState(false)
  const debouncedSave = useMemo(() => makeDebouncedSaveSettings(300), [])

  // シナリオスライダ(SeekBar)操作中フラグ (#350)。renderer の onSeekActiveChange で同期し、
  // active の間は下部丸ボタン行(S/A/⚙/D)をフェード退避させてスライダと重ならないようにする。
  // 演出/UI の transient 状態なので GameState には持たない（ADR 0002・renderer 側も transient）。
  const [seekActive, setSeekActive] = useState(false)

  // 終劇状態 (#386)。renderer の onStoryEndedChange で同期する（GameState 上の宣言的フラグ
  // NovelGameState.storyEnded のミラー）。埋め込み時の postMessage 通知（#395）とデバッグ HUD 等の
  // 一部 DOM ボタンの disabled 制御に使う。"to be continued..." の表示自体は PixiJS 側
  // （NovelRenderer.syncEndingOverlayVisibility()）に内部化された (#630)。
  const [storyEnded, setStoryEnded] = useState(false)
  // 終劇通知コールバック (#1277) はマウント時 init effect（空 deps）から参照するため ref 経由にする。
  const onStoryEndedChangeRef = useRef(onStoryEndedChange)
  onStoryEndedChangeRef.current = onStoryEndedChange

  // デバッグ HUD の展開状態 (#310)。右下ボタン列の「D」ボタンで開閉する。
  // 既定は畳んだ状態（#301 の collapsed 既定 true を引き継ぐ＝open 既定 false）。
  // 状態は localStorage（旧 DebugOverlay と同じキー意味）に best-effort で永続化する。
  const [debugOpen, setDebugOpen] = useState<boolean>(() => readDebugOpen())

  // フルスクリーン最大化トグル (#468)。per-game opt-in ではなくエンジン標準機能として
  // 全ゲーム共通で提供する。対象要素は fluidRootRef（letterbox 込みのゲーム画面全体。
  // PlayerScreen のヘッダ等は含まない＝「ゲーム画面自体」の最大化）。
  // 実際に画面がフルスクリーンかどうかは document.fullscreenElement が正で、ここは
  // その追従用ミラー（ボタンのアイコン/aria-pressed 表示にだけ使う）。
  const [isFullscreen, setIsFullscreen] = useState(false)
  // フルスクリーントグルの「タップ後の余韻」表示 (#468)。せおはやみ (theo-hayami)
  // ReaderFrame.astro の nudgeActive と同じパターン: pointerdown/focus のたびに濃い表示
  // (opacity 1) にし、INACTIVITY_MS（SeekBar と同じ 2.8 秒）操作が無ければ薄い表示
  // (opacity .2) に戻す。hover/focus-visible 中は CSS 側で常時濃くなる（この state は
  // 「操作の余韻」専用で、hover 自体はここに乗せない）。
  const [fsToggleActive, setFsToggleActive] = useState(false)
  const fsToggleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nudgeFsToggleActive = useCallback(() => {
    setFsToggleActive(true)
    if (fsToggleTimerRef.current) clearTimeout(fsToggleTimerRef.current)
    fsToggleTimerRef.current = setTimeout(() => {
      setFsToggleActive(false)
      fsToggleTimerRef.current = null
    }, INACTIVITY_MS)
  }, [])

  // fluid aspect ratio (#442): frontmatter `aspect_ratio: auto` のときは固定比率にロックせず、
  // ルート要素（w-full h-full＝実ビューポート追従）の実測サイズの向きから '16:9'/'9:16' を
  // 都度選ぶ。既存の 3 値（16:9/4:3/9:16）を明示指定した作品は isFluid=false のまま非破壊。
  const isFluid = isAutoAspectRatio(aspectRatioProp)
  // 初期値は window サイズからの概算（SSR安全に typeof window で分岐）。マウント後すぐ下の
  // ResizeObserver がルート要素の実測値で補正する（向きカテゴリが違えば 1 回だけ再マウントする）。
  const [fluidRatio, setFluidRatio] = useState<AspectRatio>(() => {
    if (!isFluid || typeof window === 'undefined') return DEFAULT_ASPECT_RATIO
    return pickFluidAspectRatio(window.innerWidth, window.innerHeight, splitLayout ?? false)
  })
  // 有効な AspectRatio に正規化。fluid のときは向き追従の fluidRatio を使う。
  const aspectRatio = isFluid ? fluidRatio : parseAspectRatio(aspectRatioProp)
  const { width: gameWidth, height: gameHeight } = ASPECT_RATIOS[aspectRatio]
  // fluid のときだけ、向きカテゴリが変わったら renderer を再マウントするためのキー (#442)。
  // 非 fluid では常に null（値が変わらないので後述のマウント effect の deps は従来どおり
  // 「初回のみ実行」のまま＝既存ゲームは非破壊）。
  const fluidRemountKey = isFluid ? fluidRatio : null

  // fluid モード専用: ルート要素の実サイズを ResizeObserver で監視し、向きカテゴリ
  // （横長/正方形 vs 縦長）が変わったときだけ fluidRatio を更新する (#442)。同カテゴリ内の
  // ピクセル単位の変化（デスクトップでウィンドウ幅を少し変える等）では state を更新しない
  // ＝再マウントしない（renderer の再マウントは PixiJS シーン全体を作り直すコストがあるため、
  // 見た目の「箱の形」が変わる瞬間だけに限定する）。非 fluid では何もしない（早期 return）＝
  // 完全非破壊。
  //
  // #442 self-review should-3: 初期 fluidRatio は window サイズからの概算で、実コンテナ
  // （例: PlayerScreen ではヘッダー分だけ狭い main 領域）とは形が食い違うことがある。
  // 素の useEffect（passive effect）で ResizeObserver を貼るだけだと、初回コールバックが
  // 届いた時点で既に「誤った初期値」で renderer 生成 effect が走った後になり得るため、
  // 直後にもう1回 renderer を作り直す（PixiJS シーン全体を破棄＋再構築する）無駄なコストが
  // 発生し得る。ここでは useLayoutEffect にして、mount 直後・renderer 生成 useEffect（passive
  // effect）が走るより必ず前に `getBoundingClientRect()` で実寸を同期測定し、必要なら
  // fluidRatio をその場で補正する。React は layout effect 内の state 更新を「次の passive
  // effect フェーズに入る前」に同期的に反映するため、renderer 生成 effect が初回に走る時点
  // では既に補正済みの値を見る＝初回の無駄な作り直しが起きない（PixiJS レンダラーは1個目から
  // 正しい aspectRatio で作られる）。
  // 見送った代替案: 「ResizeObserver の初回コールバックが届くまで renderer 生成を待つ」設計
  // （非同期にする）も検討したが、ResizeObserver 非対応環境（極端に古いブラウザ・jsdom 等）で
  // fluidRatio が永久に未確定のままになり renderer が一切作られない退行リスクがあり、
  // 「マウント時に1度だけレンダラーを生成する」という既存の設計方針と衝突して複雑化するため
  // 見送った。今回の同期測定方式は non-fluid の既存 useEffect 構造・依存配列を一切変えず、
  // getBoundingClientRect() が 0 を返す環境（jsdom 等）では単に補正をスキップして
  // 従来どおり window ベースの概算のまま進む（非破壊フォールバック）。
  useLayoutEffect(() => {
    if (!isFluid) return
    const root = fluidRootRef.current
    if (!root) return
    const rect = root.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      const measured = pickFluidAspectRatio(rect.width, rect.height, splitLayout ?? false)
      setFluidRatio((prev) => (prev === measured ? prev : measured))
    }
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width <= 0 || height <= 0) return
      const next = pickFluidAspectRatio(width, height, splitLayout ?? false)
      setFluidRatio((prev) => (prev === next ? prev : next))
    })
    observer.observe(root)
    return () => observer.disconnect()
    // splitLayout は #442 と同じ設計で「construct 時に固定」の値として扱う（動的変更は
    // 向きカテゴリ変化と同じ再マウント経路に乗らない）。isFluid のみを deps にする既存方針を
    // 踏襲し、値は closure 経由でそのまま使う（react-hooks/exhaustive-deps はこのプロジェクトでは未設定）。
  }, [isFluid])

  // 実表示サイズに応じた canvas 解像度の動的追従 (#446)。containerRef（letterbox 内接矩形。
  // canvas 要素はこの箱いっぱいに CSS で引き伸ばされる — 下の gameBoxStyle 定義箇所参照）の
  // 実測 CSS 表示サイズを ResizeObserver で監視し、devicePixelRatio に加えて
  // 「実表示幅 / 論理幅(gameWidth)」の引き伸ばし倍率もレンダラ解像度へ反映する
  // （computeDynamicRenderResolution、novelLayout.ts）。
  //
  // 上の fluidRootRef 用 ResizeObserver（#442）とは目的が異なる別の観測: あちらは fluid
  // （aspect_ratio: auto）時のみ・向きカテゴリ（横長/縦長）が変わったときだけ発火して
  // renderer を再マウントする粗い監視。こちらは fluid/非fluid 問わず常時、実表示サイズの
  // 連続的な変化（ウィンドウリサイズ・最大化等）を追い、既存 renderer のレンダラ解像度だけを
  // setRenderResolution() で更新する（screenWidth/Height・PixiJS シーン自体は変えない）。
  // isFluid の条件分岐に依存しないため、Gymnasia 以外の非 fluid ゲーム（theo-hayami/attama 等）
  // でも同じく動作する。
  //
  // 初回マウント時の適用は上の renderer 生成 effect（`renderer.init(...).then(...)`内）が
  // 担当する（app.renderer が確実に存在するタイミングで同期測定して1回適用する）。ここでの
  // 初回同期測定（下の getBoundingClientRect）は fluidRootRef effect と同じパターンを踏襲した
  // 保険（renderer 未初期化ならレンダラ側の no-op ガードで単に何もしない）。
  //
  // ドラッグリサイズ中の連打で毎フレーム renderer.resize() が走ると重いため debounce する。
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const apply = (displayWidth: number) => {
      const renderer = rendererRef.current
      if (!renderer) return
      // 動画書き出し中 (#228/#279) は VideoExporter が意図的にレンダラ解像度を上げている。
      // この自動追従で上書きすると書き出し品質が下がるため、書き出し中は何もしない
      // （書き出し終了は VideoExporter の cleanup が prevResolution へ確実に復元する設計。
      // 復元後にサイズが変わっていれば次のリサイズで本 effect が改めて追従する）。
      if (renderer.isExporting()) return
      const dpr = resolveDevicePixelRatio()
      renderer.setRenderResolution(
        computeDynamicRenderResolution(displayWidth, gameWidth, gameHeight, dpr)
      )
    }

    const scheduleApply = (displayWidth: number) => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => apply(displayWidth), 200)
    }

    // 初回同期測定（fluidRootRef effect と同じパターン、#442 参照）。debounce せず即適用する。
    const rect = container.getBoundingClientRect()
    if (rect.width > 0) {
      apply(rect.width)
    }

    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width } = entry.contentRect
      if (width <= 0) return
      scheduleApply(width)
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      if (debounceTimer) clearTimeout(debounceTimer)
    }
    // gameWidth/gameHeight はアスペクト比が変わると変化する（fluid の向きカテゴリ変化・非fluid の
    // aspectRatio prop 変化）。変化のたびに effect を張り直し、closure 内の gameWidth/gameHeight を
    // 常に現在の論理サイズに保つ（rendererRef 経由なので再マウント有無に関わらず現在の renderer を
    // 常に指す。上の fluidRemountKey 再マウント effect とは独立）。gameHeight も deps に含めるのは、
    // `16:9`(800×450)→`4:3`(800×600) のように gameWidth は不変でも gameHeight だけが変わる
    // 組み合わせ（ASPECT_RATIOS 参照）で closure 内の gameHeight が stale にならないようにするため
    // （#446 再レビュー question対応でクランプ計算に gameHeight を使うようになったのに伴う追従）。
  }, [gameWidth, gameHeight])

  // インジケータ画像の先読み (#413)。assetBaseUrl が分かった時点で、renderer の生成/初期化
  // （下の init effect の `renderer.init(...).then(...)`）を待たずにインジケータ画像（next/pageturn
  // 計8枚）の Assets.load() を fire-and-forget で開始する。renderer/DialogBox の状態には
  // 一切触れない独立した effect なので、renderer 生成前でも安全（rendererRef を参照しない）。
  // PixiJS の Assets.load() は同一 URL の in-flight/解決済み Promise をキャッシュ共有するため、
  // ここが早く走るほど、後段の DialogBox.loadIndicatorFrames（renderer.init() 完了後に発火）が
  // 同じ URL を要求したときには既に解決済み/解決間近になり、初回表示時に一瞬 ▼ フォールバックが
  // 挟まる事故（#413 本題）を防げる。失敗（404 等）は DialogBox 側の本読み込みが別途拾うので、
  // ここでは黙って握りつぶす。
  useEffect(() => {
    if (!assetBaseUrl) return
    const urls = (['next', 'pageturn'] as const).flatMap((kind) =>
      getIndicatorImageUrls(assetBaseUrl, kind)
    )
    Promise.all(urls.map((url) => Assets.load(url))).catch(() => {})
  }, [assetBaseUrl])

  // ライフサイクル管理: init + destroy
  // aspectRatio（非 fluid）が変わる場合はコンポーネントを再マウントすること
  // （依存配列は fluidRemountKey のみ：レンダラーは基本マウント時に1度だけ生成する設計。
  // fluid（aspect_ratio: auto）のときだけ、向きカテゴリが変わるたびに fluidRemountKey が
  // 変化して自動的に再マウントする (#442)。非 fluid では fluidRemountKey は常に null で
  // 不変のため、この effect は従来どおり「初回のみ実行」＝既存ゲームは非破壊。）
  useEffect(() => {
    if (!containerRef.current) return

    const renderer = new NovelRenderer({ aspectRatio })
    rendererRef.current = renderer
    // デバッグ用に window へ露出 (production でも軽量なので残す)。本番のロジックは読まない:
    // PlayerScreen などは NovelPlayerHandle（型付き）経由で renderer を呼ぶ (#734 PR5)。
    ;(window as unknown as { __renderer?: NovelRenderer }).__renderer = renderer

    let destroyed = false

    renderer.init(containerRef.current).then(() => {
      if (destroyed) {
        renderer.destroy()
        return
      }
      // 実表示サイズに応じた初期解像度 (#446)。canvas は containerRef いっぱいに CSS で
      // 引き伸ばされるため、devicePixelRatio だけでなく実測 CSS 幅と論理幅(gameWidth)の
      // 引き伸ばし倍率もレンダラ解像度へ反映する。ここでは app.init() 完了直後（＝
      // renderer.app.renderer が確実に存在するタイミング）に同期測定して1回適用する。
      // 以降のサイズ変化（ウィンドウリサイズ・最大化等）は下の常設 ResizeObserver effect
      // （containerRef 監視、fluid/非fluid 共通、#446）が引き継いで追従する。
      renderer.setRenderResolution(
        computeDynamicRenderResolution(
          containerRef.current?.getBoundingClientRect().width ?? 0,
          gameWidth,
          gameHeight,
          resolveDevicePixelRatio()
        )
      )
      if (assetBaseUrl) {
        renderer.setAssetBaseUrl(assetBaseUrl)
      }
      renderer.setMissingSceneResolver?.(onResolveMissingScene ?? null)
      // #652: `?debug_unlock_all=1` は全ルート強制解放。debug_scene/debug_script の指定
      // 有無に関わらず独立して評価する（通常のハブ経由フローでも、条件付き選択肢のロックを
      // 全て解除したいデバッグ用途があるため）。setScenes/setEvents/restoreSnapshot/startFrom
      // （`?scene=` 由来・`?debug_scene=` 由来の両方）/quickLoad/playScript は内部で同期的に
      // render() し、その時点で選択肢の locked 状態が確定するため、着地シーンの先頭 item が
      // Choice の場合に備えて、これらの描画系メソッドより必ず前に設定する（セルフレビュー
      // must 指摘対応）。
      renderer.setDebugUnlockAllChoices(parseDebugUnlockAll(window.location.search))
      // renderer が手動操作で autoMode を OFF にしたとき React state を同期 (#139)
      renderer.setOnAutoModeChange((on) => setAutoMode(on))
      // renderer が未読到達で skipMode を OFF にしたとき React state を同期 (#140)
      renderer.setOnSkipModeChange((on) => setSkipMode(on))
      // スライダ操作中（active）は下部丸ボタン行をフェード退避させる (#350)
      renderer.setOnSeekActiveChange((active) => setSeekActive(active))
      // 終劇状態が変化したら React state を同期する (#386)。"to be continued..." の表示自体は
      // PixiJS 側に内部化された (#630) ため、ここでは postMessage 通知とデバッグ HUD 等の一部
      // DOM ボタンの disabled 制御用に state を保持するだけ。
      // さらに終劇（ended の true 立ち上がり）に達した瞬間、iframe 埋め込み時のみ
      // 親ウィンドウへ「このセルを読み終わった」を postMessage で通知する (#395)。
      // 埋め込み側（theo-hayami）は name-name の別オリジン既読 localStorage を読めないため、
      // ここで完読を通知して自前で記録させる。false（終劇解除＝復元/巻き戻し）や standalone
      // （非埋め込み）では送らない。endStory() 側が二重発火を弾くので true は 1 遷移 1 回だけ届く。
      // メッセージ組み立ては純粋関数 buildStoryEndedMessage に切り出し（doctrine 規律6）、
      // 発火（副作用）だけここで行う。契約は theo-hayami #30 と共有・厳守。
      // 送信先 origin は '*'（埋め込み側を name-name は知らない。機微情報なし＝受信側で origin 検証する前提）。
      // once-only の前提: この「true は 1 遷移 1 回」は endStory() の二重発火ガードに加え、
      // storyEnded が seekable history / セーブに載らない（#386 が意図的に除外）ことに依存する。
      // 将来 storyEnded を復元対象に含める変更を入れると applyState(true) 経由で goBack/seekTo/
      // ロードのたびに再発火するので、その際はここのガードを見直すこと。
      // initialSceneId/docKey は空 deps init effect 内で mount 時にキャプチャする。埋め込み経路では
      // ?scene=/project が変わる＝iframe 再読み込み＝再マウントなので stale にならない。
      renderer.setOnStoryEndedChange((ended) => {
        setStoryEnded(ended)
        onStoryEndedChangeRef.current?.(ended, ended ? renderer.getFlags?.() : undefined)
        if (ended && isEmbedded()) {
          const message = buildStoryEndedMessage(initialSceneId ?? null, docKey ?? '')
          window.parent.postMessage(message, '*')
        }
      })
      if (docKey) {
        renderer.setDocKey(docKey)
      }
      // URL クエリによるデバッグ起点指定。初期入場（下の `resolveInitialEntry`）と、自動クイックセーブの
      // 抑制判定（#664）の両方で必要なため、ここで一度だけ window.location.search をパースして使い回す。
      // `PlayerScreen` がタイトル画面の判定（`hasDebugStart`）に使うのと同じパース結果で、URL を2か所で
      // 別々に解釈しない (#734)。
      const debugQueryResult = parseDebugQuery(window.location.search)
      // シーン切り替えごとの自動クイックセーブ (#578)。milestone 進行・複数ルートを持つ作品
      // （Gymnasia 等）では、フラグ（GameState.flags）が手動セーブ（3スロットメニュー / F5）
      // をしない限りブラウザを閉じる・リロードするたびに消える。既読は readProgress.ts で
      // 自動永続化済みだが、フラグは別系統で未対応だったための埋め合わせ。
      // setOnSceneChange は単一コールバックスロット（EditorScreen の VideoExporter 専用に
      // 現状使われているのみ）。PlayerScreen/NovelPlayer 経路では他に使用者がいないため競合しない。
      // 保存可否のガード（選択肢/Wait 待機中・終劇後は保存しない）は quickSave() 側にそのまま
      // 委ねる（安全弁は緩めない）。
      // docKey が無い場合（EditorScreen のプレビュー等）はこの自動配線自体をスキップする
      // (#578 セルフレビュー指摘): SaveManager は setDocKey(docKey) が呼ばれないと共有の ''
      // 名前空間を使い続けるため、docKey 無しで配線すると Editor で別プロジェクトの
      // プレビューを開くたびに同じ '' 名前空間へ自動書き込みし合う「複数プロジェクトの
      // セーブ衝突」を Editor 文脈で再現してしまう（本 Issue が Player 側で直そうとした
      // 問題そのもの）。
      // #664: `?scene=`（initialSceneId）/ `?debug_scene=` / `?debug_script=` による起動は
      // kako-jun が意図的に踏む deep-link/デバッグセッションであり、実プレイの進行として
      // 扱うべきではない。この判定が真の間は自動配線自体を行わない（＝この renderer
      // インスタンスが生きている間、startFrom/playScript/choice ジャンプ起因のどのシーン
      // 変更でも quickSave() は一切自動発火しない）。手動セーブ（3スロットメニュー / F5）は
      // quickSave() を直接呼ぶ別経路なのでこのガードの影響を受けず、従来どおり機能する。
      // #734: 配線は初期入場が確定した後に行う（下の `runInitialEntry` の完了後）。初期入場の
      // `onSceneChange` が、有効なクイックセーブをエントリ冒頭の位置で上書きしないようにするため。
      const hasDeepLinkOrDebugStart = !!initialSceneId || debugQueryResult !== null
      // 選択肢スタイル (#146)
      renderer.setChoiceStyle(choiceStyle ?? null)
      // per-game フォント (#147)
      renderer.setFontFamily(fontFamily ?? null)
      // per-game 本文フォントサイズ (#283 補遺)。setDialogStyle/setEvents より前に設定し、
      // 初回の novel 改頁が正しい本文サイズ（行高）で計算されるようにする。
      renderer.setFontSize(fontSize ?? null)
      // 会話の描画スタイル (#283)。setEvents/setScenes より前に設定し、初回描画から
      // novel スタイル（名札 OFF・スクリム・改頁）を反映させる。
      renderer.setDialogStyle(dialogStyle ?? null)
      // 質問役（主人公）の話者名 (#286)。setEvents/setScenes より前に設定し、初回の
      // novel 立ち絵配置（質問役=左 / 回答役=右）が正しい役割で決まるようにする。
      renderer.setProtagonist(protagonist ?? null)
      // 話者交代 nudge の発火可否 (#382)。既定 false＝非発火（opt-in）。true でのみ発火、null/undefined/false は非発火。
      renderer.setSpeakerNudge(speakerNudge ?? null)
      // 画面比率に応じた画像/テキストの左右・上下分割配置 (#442)。dialog_style とは独立の軸。
      // setEvents/setScenes（＝最初の立ち絵 show）より前に設定し、初回描画から領域確定済みにする。
      renderer.setSplitLayout(splitLayout ?? null)
      // フルキャンバス画像表示モード (#530)。イベント絵側の状態なので split_layout と違い
      // 初回描画確定には関わらないが、同じ「mount 時に一度設定する」流儀で揃える。
      renderer.setFullscreenImageMode(fullscreenImage ?? null)
      // 文単位の厳密改頁 (#448)。dialog_style とは独立の軸。setEvents/setScenes（＝初回改頁計算）
      // より前に設定し、初回描画から「1 ページ=1 文」が反映済みになるようにする。
      renderer.setSentencePerPage(sentencePerPage ?? null)
      // テクスチャ拡大縮小フィルタ (#466)。dialog_style/splitLayout とは独立の軸。
      // setEvents/setScenes（＝最初のテクスチャロード）より前に設定し、初回表示から
      // 立ち絵・イベント絵ともに nearest/linear が確定済みになるようにする。
      renderer.setPixelArt(pixelArt ?? null)
      // 立ち絵の足元 Y 比率 (#308)。setEvents/setScenes（＝最初の立ち絵 show）より前に設定し、
      // 初回描画から per-game の足元位置（全身 / 靴を切る）で立つようにする。
      renderer.setCharacterYRatio(characterYRatio ?? null)
      // 立ち絵の目標表示高さ比率 (#360)。setEvents/setScenes（＝最初の立ち絵 show）より前に設定し、
      // 初回描画から per-game の目標高さで立ち絵をスケールする（高解像度立ち絵の巨大化を吸収）。
      renderer.setCharacterHeightRatio(characterHeightRatio ?? null)
      // UI 文言の言語 (#1251)。タイトル画面（show 時に文言を引く）より前に設定する。
      renderer.setUiLang(uiLang, uiFallbackLang)
      // シーンごとの脚本言語の索引 (#1255)。本文テキスト規則のシーン優先キー。
      renderer.setSceneLangs(sceneLangs)
      // キャラごとの立ち絵目標表示高さ比率 override (#364)。characterHeightRatio と同じく
      // setEvents/setScenes（＝最初の立ち絵 show）より前に設定し、初回描画から per-character の
      // 目標高さでスケールする（身長差のあるキャストで共通 ratio が身長差を潰すのを防ぐ）。
      renderer.setCharacterHeightRatios(characterHeightRatios ?? null)
      // 立ち絵の元絵基準スケール (#378)。setEvents/setScenes（＝最初の立ち絵 show）より前に設定し、
      // 初回描画から fit(#294) の次（height_ratio より優先）で元絵基準の一律スケールを適用する
      // （元絵に焼き込んだ身長差をそのまま出す）。未指定なら下位優先順位へフォールバック（後方互換）。
      renderer.setCharacterScale(characterScale ?? null)
      // 立ち絵フェード時間。初回 show より前に設定し、ToHeart 式のじわっとした登場を作品単位で調整する。
      renderer.setCharacterFadeMs(characterFadeMs ?? null)
      // 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間 (#684)。characterFadeMs と同じく
      // 初回 show より前に設定する（方向引数を指定した [登場:]/[退場:] にだけ効く）。
      renderer.setCharacterMoveMs(characterMoveMs ?? null)
      // 背景フェード時間 (#407)。初回背景表示より前に設定し、背景の表示（イン）・切り替え・退場（アウト）を
      // 作品単位で調整する（未指定なら既定 700ms＝BACKGROUND_CROSSFADE_MS で非回帰）。
      renderer.setBackgroundFadeMs(backgroundFadeMs ?? null)
      // イベント絵フェード時間。個別 `フェード=` が無いイベント絵の表示・退場に使う。
      renderer.setEventImageFadeMs(eventImageFadeMs ?? null)
      // イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。`遷移=` 未指定タグの解決先。
      renderer.setEventImageTransitionDefault(eventImageTransitionDefault ?? null)
      // 下地ベタの既定色 (#409)。初回背景表示より前に設定し、最初の背景絵がこの地色から
      // フェードインするようにする（未指定なら黒で非回帰）。setBackgroundFadeMs と対称の per-game 設定。
      renderer.setDefaultBackgroundColor(backgroundColor ?? null)
      // SeekBar のフィル／つまみ色 (#440)。setDefaultBackgroundColor と対称の per-game 設定。
      // 未指定/不正値なら既定の水色にフォールバック（後方互換）。
      renderer.setSeekBarColor(seekbarColor ?? null)
      // テロップ帯の予約 (#674)。setEvents/setScenes（＝改頁計算の初回実行）より前に設定し、
      // 初回描画から本文領域の下端がテロップ帯ぶん狭い状態で改頁が確定するようにする。
      renderer.setTelopReserve(telopReserve ?? null)
      // intermission.md 専用シーン (#404)。PlayerScreen が非同期取得するため、マウント時点では
      // まだ未解決（null）のことが多いが、後段の setEvents/startFrom より前に一度呼んでおく
      // （解決後は下の intermissionEvents 変化 effect が反映する）。
      renderer.setIntermissionScene(intermissionEvents ?? null, {
        backgroundFadeMs: intermissionBackgroundFadeMs ?? null,
        characterFadeMs: intermissionCharacterFadeMs ?? null,
        eventImageFadeMs: intermissionEventImageFadeMs ?? null,
      })
      // 主人公セリフの本文色 (#305) は renderer 既定 #FFF0D8 のまま使う。frontmatter での
      // 色上書きは未実装のため、ここでは設定しない（renderer フィールド初期値が効く）。
      // init 完了直後に現在の settings を反映 (#138)
      renderer.applySettings(settings)
      // 再生ストリームの確定 (#284, #734): 文書を読み込むだけで開始はしない。
      //   - scenes 指定（後方互換）: loadScenes で scenes[0] をエントリとし、allScenes を索引化
      //   - それ以外: events をエントリの線形ストリームとして読み込む（多シーン自動進行を維持）。
      //     jumpSceneIndex があればジャンプ解決索引だけを別建てで設定する（再生ストリームは置換しない）。
      // 位置の確定は、下の初期入場（`resolveInitialEntry`）が1回で行う。`setEvents` がエントリ冒頭を
      // 実行してから別の入場で上書きする二重実行（#734 不整合8）をしない。
      loadedDocRef.current = { events, scenes }
      if (scenes && scenes.length > 0) {
        renderer.loadScenes(scenes)
      } else {
        // ジャンプ索引を先に設定してから線形再生を読み込む。
        // （startFrom/playScript が allScenes を必要とするため events より前に置く）
        if (jumpSceneIndex && jumpSceneIndex.length > 0) {
          renderer.setJumpSceneIndex(jumpSceneIndex)
        }
        renderer.loadEvents(events)
      }
      // 初期入場 (#734, ADR 0003 §5): 試行の順序（スナップショット → ?debug_scene= → ?scene= →
      // 自動クイックロード → エントリ）と打ち切りは純粋関数 `resolveInitialEntry` / `runInitialEntry` が
      // 決める。fluid 再マウント (#460) のスナップショットがあるときは、debug 起点・自動クイックロードを
      // 再実行しない（読み進め位置を上書きしない）。シーンの遅延ロードは `startFrom` 自身が解決する
      // （PlayerScreen の事前解決は不要）。結果を待たずに renderer を公開する（遅延ロード中はゲートが入力を止める）。
      const pendingSnapshot = pendingSnapshotRef.current
      pendingSnapshotRef.current = null
      const attempts = resolveInitialEntry({
        snapshot: pendingSnapshot,
        debugQuery: debugQueryResult,
        initialSceneId,
        confinedSceneIds,
        hasQuickSave: !!docKey && renderer.hasQuickSave(),
      })
      void runInitialEntry(renderer, attempts)
        .then((outcome) => {
          if (destroyed) return
          // 自動セーブの配線は初期入場の確定後 (#734)。自動クイックロードが通信失敗（resolver-error）で
          // 倒れたセッションは配線せず、一時的な失敗で正しいクイックセーブを上書きしない。
          if (docKey && !hasDeepLinkOrDebugStart) {
            if (outcome.autoSave) {
              // 保存はここでは行わず、そのシーンの最初の本文が表示された時点で renderer が1回行う (#768)
              renderer.setOnSceneChange(() => {
                renderer.requestAutoSave()
              })
            } else {
              renderer.showToast(t('player.autoSaveDisabled'))
            }
          }
          onInitialEntry?.(summarizeInitialEntry(outcome))
          // URL クエリによるデバッグ起点指定 (#220 Phase 3, #652)。`?debug_script=` は上の入場が
          // 確定してから実行する（`?debug_scene=` は resolveInitialEntry の試行に含まれる）。
          // 本番ビルドでも常時有効（confinement は `?scene=` 単独埋め込み専用の別経路で、debug は
          // 常に confinement なしで遷移する）。onSceneChange は上で配線されていない（#664）。
          if (debugQueryResult && 'script' in debugQueryResult && shouldRunDebugScript(outcome)) {
            void renderer.playScript(debugQueryResult.script)
          }
        })
        .catch((err) => {
          console.error('NovelPlayer: 初期入場に失敗しました', err)
        })
      onRendererReady?.(renderer)
      // タイトル画面 (#628 フェーズ2b): ここまで到達した時点で renderer は setAssetBaseUrl 済み
      // ＝ characterLayer.showImage() がロゴ画像を正しい URL で読める状態になった。
      // rendererReady を true にすることで、下の titleScreen 表示 effect（rendererReady を
      // 依存配列に持つ）がこのタイミングで初めて showTitleScreen() を呼ぶ（詳細は
      // rendererReady 宣言部の JSDoc 参照）。
      setRendererReady(true)
    })

    return () => {
      destroyed = true
      setRendererReady(false)
      onRendererReady?.(null)
      // fluid 再マウント (#460): 破棄前に現在位置のスナップショットを保持し、次の renderer
      // 初期化時に restoreSnapshot で引き継ぐ。getSnapshot() は init() 未完了でも安全に呼べる
      // （constructor で作られる値オブジェクトの読み出しのみで this.app には触れない）が、
      // その状態では sceneId が null（＝setEvents/setScenes すら走っていない）ため意味のある
      // スナップショットにならない。
      // #460 セルフレビュー should S1: 再生が未開始のときは pendingSnapshotRef を上書きしない
      // （直前に有効な値が入っていればそれを保持し続ける）。pendingSnapshotRef は単一の共有 ref
      // なので、無条件上書きだと短時間の二重連続 remount（gen0→gen1(init 未完了)→gen2）で
      // gen1 の cleanup が「まだ何も進行していない空スナップショット」で gen0 の有効な
      // スナップショットを消してしまい、gen2 が結局位置ロストする事故になる。
      // 「未開始」は sceneId でなく renderer の再生開始済みフラグで判定する (#768)。ジャンプ前の線形
      // ストリームは sceneId が null のまま再生が進むので、sceneId で見ると位置が再マウントで失われる。
      const snapshot = renderer.getSnapshot()
      if (renderer.hasStartedPlayback()) {
        pendingSnapshotRef.current = snapshot
      }
      renderer.destroy()
      rendererRef.current = null
    }
  }, [fluidRemountKey])

  // 設定変更を renderer に反映 + localStorage に保存 (#138)
  useEffect(() => {
    rendererRef.current?.applySettings(settings)
    debouncedSave.save(settings)
  }, [settings, debouncedSave])

  // unmount 時に debounce 中の保存を flush する（取りこぼし防止）
  useEffect(() => {
    return () => {
      debouncedSave.flush()
    }
  }, [debouncedSave])

  // docKey が変化したときに renderer に反映 (#140): 同じコンポーネントが再利用される場合の考慮
  useEffect(() => {
    if (docKey) {
      rendererRef.current?.setDocKey(docKey)
    }
  }, [docKey])

  // choiceStyle が変化したときに renderer に反映 (#146)
  useEffect(() => {
    rendererRef.current?.setChoiceStyle(choiceStyle ?? null)
  }, [choiceStyle])

  // fontFamily が変化したときに renderer に反映 (#147)
  useEffect(() => {
    rendererRef.current?.setFontFamily(fontFamily ?? null)
  }, [fontFamily])

  // fontSize が変化したときに renderer に反映 (#283 補遺)
  useEffect(() => {
    rendererRef.current?.setFontSize(fontSize ?? null)
  }, [fontSize])

  // dialogStyle が変化したときに renderer に反映 (#283)
  useEffect(() => {
    rendererRef.current?.setDialogStyle(dialogStyle ?? null)
  }, [dialogStyle])

  // protagonist が変化したときに renderer に反映 (#286)
  useEffect(() => {
    rendererRef.current?.setProtagonist(protagonist ?? null)
  }, [protagonist])

  // speakerNudge が変化したときに renderer に反映 (#382)
  useEffect(() => {
    rendererRef.current?.setSpeakerNudge(speakerNudge ?? null)
  }, [speakerNudge])

  // splitLayout が変化したときに renderer に反映 (#442)
  useEffect(() => {
    rendererRef.current?.setSplitLayout(splitLayout ?? null)
  }, [splitLayout])

  // fullscreenImage が変化したときに renderer に反映 (#530)
  useEffect(() => {
    rendererRef.current?.setFullscreenImageMode(fullscreenImage ?? null)
  }, [fullscreenImage])

  // sentencePerPage が変化したときに renderer に反映 (#448)
  useEffect(() => {
    rendererRef.current?.setSentencePerPage(sentencePerPage ?? null)
  }, [sentencePerPage])

  // pixelArt が変化したときに renderer に反映 (#466)
  useEffect(() => {
    rendererRef.current?.setPixelArt(pixelArt ?? null)
  }, [pixelArt])

  // characterYRatio が変化したときに renderer に反映 (#308)
  useEffect(() => {
    rendererRef.current?.setCharacterYRatio(characterYRatio ?? null)
  }, [characterYRatio])

  // uiLang が変化したときに renderer に反映 (#1251)
  useEffect(() => {
    rendererRef.current?.setUiLang(uiLang, uiFallbackLang)
  }, [uiLang, uiFallbackLang])

  // sceneLangs が変化したときに renderer に反映 (#1255、遅延ロードで索引が育つ)
  useEffect(() => {
    rendererRef.current?.setSceneLangs(sceneLangs)
  }, [sceneLangs])

  // characterHeightRatio が変化したときに renderer に反映 (#360)
  useEffect(() => {
    rendererRef.current?.setCharacterHeightRatio(characterHeightRatio ?? null)
  }, [characterHeightRatio])

  // characterHeightRatios が変化したときに renderer に反映 (#364)
  useEffect(() => {
    rendererRef.current?.setCharacterHeightRatios(characterHeightRatios ?? null)
  }, [characterHeightRatios])

  // characterScale が変化したときに renderer に反映 (#378)
  useEffect(() => {
    rendererRef.current?.setCharacterScale(characterScale ?? null)
  }, [characterScale])

  useEffect(() => {
    rendererRef.current?.setCharacterFadeMs(characterFadeMs ?? null)
  }, [characterFadeMs])

  // characterMoveMs が変化したときに renderer に反映 (#684)
  useEffect(() => {
    rendererRef.current?.setCharacterMoveMs(characterMoveMs ?? null)
  }, [characterMoveMs])

  // backgroundFadeMs が変化したときに renderer に反映 (#407)
  useEffect(() => {
    rendererRef.current?.setBackgroundFadeMs(backgroundFadeMs ?? null)
  }, [backgroundFadeMs])

  useEffect(() => {
    rendererRef.current?.setEventImageFadeMs(eventImageFadeMs ?? null)
  }, [eventImageFadeMs])

  useEffect(() => {
    rendererRef.current?.setEventImageTransitionDefault(eventImageTransitionDefault ?? null)
  }, [eventImageTransitionDefault])

  // backgroundColor（下地ベタの既定色）が変化したときに renderer に反映 (#409)
  useEffect(() => {
    rendererRef.current?.setDefaultBackgroundColor(backgroundColor ?? null)
  }, [backgroundColor])

  // seekbarColor（SeekBar のフィル／つまみ色）が変化したときに renderer に反映 (#440)
  useEffect(() => {
    rendererRef.current?.setSeekBarColor(seekbarColor ?? null)
  }, [seekbarColor])

  // telopReserve（テロップ帯の予約）が変化したときに renderer に反映 (#674)
  useEffect(() => {
    rendererRef.current?.setTelopReserve(telopReserve ?? null)
  }, [telopReserve])

  // タイトル画面 (#628 フェーズ2b): titleScreen が非 null になったら showTitleScreen、
  // null に戻ったら hideTitleScreen（PlayerScreen 側は `startSceneId === null &&
  // !titleDismissed` の間だけ非 null を渡す想定）。
  //
  // 依存配列は「非 null かどうか」「title」「hasSaveData」「dark」「rendererReady」だけに絞る。
  // 呼び出し側（PlayerScreen）はコールバック（onNewGame 等）を含むオブジェクトを毎レンダー
  // 新しいクロージャで作り直しうるため、titleScreen オブジェクト自体や個々のコールバックを
  // 依存に含めると、PlayerScreen が再レンダーするたびに（無関係な state 変化も含め）この effect が
  // 再実行され、showTitleScreen → TitleScreenOverlay のボタン Graphics 作り直しが無駄に走り続ける
  // （最悪 render → effect → render の連鎖で無限ループの温床にもなる）。コールバック自体は
  // titleScreenRef（レンダー本体で毎回同期しているだけの ref）経由で常に最新版を呼ぶ。
  //
  // rendererReady 未到達（renderer.init().then() 未解決＝assetBaseUrl 未設定）での早期呼び出しを
  // 防ぐ（rendererReady 宣言部の JSDoc 参照。実機検証で発覚した実バグ: 早期呼び出しだと
  // characterLayer.showImage() が空の assetBaseUrl でロゴをロードして失敗し、後から
  // rendererReady 到達後に呼び直しても showImage の同 id 再表示（`existing` 分岐）が
  // テクスチャを再ロードしないため手遅れになる）。
  const titleScreenActive = titleScreen != null
  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || !rendererReady) return
    if (titleScreenActive) {
      const ts = titleScreenRef.current
      if (!ts) return
      renderer.showTitleScreen({
        title: ts.title,
        hasSaveData: ts.hasSaveData,
        dark,
        onNewGame: () => titleScreenRef.current?.onNewGame(),
        onContinue: () => titleScreenRef.current?.onContinue(),
        onOpenSettings: () => titleScreenRef.current?.onOpenSettings(),
        onBack: () => titleScreenRef.current?.onBack(),
        showExitButton: ts.showExitButton,
      })
    } else {
      renderer.hideTitleScreen()
    }
  }, [
    titleScreenActive,
    titleScreen?.title,
    titleScreen?.hasSaveData,
    titleScreen?.showExitButton,
    dark,
    rendererReady,
  ])

  // intermission.md 専用シーン (#404)。PlayerScreen の非同期取得（assets/raw 経由）は
  // マウント後に解決することが多いため、init effect（マウント時1回）だけでは反映できない。
  // 値が届き次第 renderer に反映する。
  useEffect(() => {
    rendererRef.current?.setIntermissionScene(intermissionEvents ?? null, {
      backgroundFadeMs: intermissionBackgroundFadeMs ?? null,
      characterFadeMs: intermissionCharacterFadeMs ?? null,
      eventImageFadeMs: intermissionEventImageFadeMs ?? null,
    })
  }, [
    intermissionEvents,
    intermissionBackgroundFadeMs,
    intermissionCharacterFadeMs,
    intermissionEventImageFadeMs,
  ])

  // 設定パネルの開閉ショートカット (#138): Ctrl/Cmd + , で開く
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        setSettingsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  // フルスクリーン状態の追従 (#468)。ブラウザの Esc キー・OS 側操作等、ボタン以外の経路で
  // フルスクリーンが解除/開始されるケースもあるため、document の 'fullscreenchange' を正として
  // 都度ミラーする（自前 state を先行させない）。
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === fluidRootRef.current)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // フルスクリーン最大化トグルの押下ハンドラ (#468)。対象は fluidRootRef（ゲーム画面自体）。
  // 非対応ブラウザ（requestFullscreen が無い）・拒否（Promise reject）・iframe 埋め込みで
  // Permissions Policy によりブロックされる場合（同期 throw のことがある）のいずれも例外を
  // 握りつぶし、通常表示のまま何も起きない（完了条件: 非対応/拒否時のフォールバック）。
  //
  // 分岐条件は `document.fullscreenElement === el`（自分自身がフルスクリーン中か）で判定する。
  // 上の isFullscreen state と同じ厳密比較にすることで、ホストページの別ウィジェット等
  // 「別要素が既にフルスクリーン中」のケースを「自分がフルスクリーン中」と誤認しない。
  // 誤認すると、ボタンの見た目は「フルスクリーンにする」なのに実際には他要素の
  // exitFullscreen() を呼んでしまい、意図と逆の副作用（他要素のフルスクリーン解除）が起きる。
  const handleFullscreenToggle = useCallback(() => {
    const el = fluidRootRef.current
    if (!el) return
    try {
      if (document.fullscreenElement === el) {
        const result = document.exitFullscreen()
        result?.catch(() => {})
      } else if (el.requestFullscreen) {
        const result = el.requestFullscreen()
        result?.catch(() => {})
      }
    } catch {
      // 非対応/拒否は握りつぶす（フォールバックは「何もしない」＝通常表示のまま）
    }
  }, [])

  // letterbox/pillarbox の黒帯（canvas 外）タップで進行する (#467)。fluidRootRef 直下の
  // 黒帯部分（canvas を内接させる containerRef の外側）には canvas 自身の pointerdown
  // リスナーが届かないため、fluidRootRef 側にも同じ「進める」処理を持たせる。
  // `e.target === e.currentTarget` で「fluidRootRef 自身への直接タップ」だけに絞り込む
  // （canvas・ボタン等の子要素タップはそれぞれ自前のリスナーで処理済みなので、ここで拾うと
  // 二重発火する。バブリングで来た子要素タップは target が子要素のままなので弾かれる）。
  const handleOutsideCanvasPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    rendererRef.current?.handleOutsideCanvasTap()
  }, [])

  // F5: クイックセーブ / F8: クイックロード (#142)。通知 toast は renderer が出す
  // （表示・タイマー管理は renderer.showToast() に内部化 #630。結果の通知も renderer に一本化 #765/#769）。
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'F5') {
        e.preventDefault()
        // 結果のトースト（成功・弾かれた理由）は renderer が出す (#769)。
        rendererRef.current?.quickSave()
      } else if (e.key === 'F8') {
        e.preventDefault()
        // 結果のトースト（成功・失敗・弾かれた理由）は renderer が出す (#765)。
        rendererRef.current?.quickLoad()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  // unmount 時にフルスクリーントグルの余韻タイマーをクリア (#468)
  useEffect(() => {
    return () => {
      if (fsToggleTimerRef.current) clearTimeout(fsToggleTimerRef.current)
    }
  }, [])

  // assetBaseUrl が変わったらレンダラーに反映。init 完了前（rendererReady=false）の renderer には
  // 流さない (#774): init 前に画像 fetch が始まると、StrictMode 二重マウント等で renderer が
  // destroy された後に fetch が解決して破棄済みオブジェクトを触る。初期値は init 完了時に
  // 適用済みで、ready 後に最新値をここで 1 回反映する。
  useEffect(() => {
    if (rendererRef.current && rendererReady && assetBaseUrl) {
      rendererRef.current.setAssetBaseUrl(assetBaseUrl)
    }
  }, [assetBaseUrl, rendererReady])

  // jumpSceneIndex が変わったらジャンプ解決索引だけをレンダラーに反映する (#284, #671 M1)。
  // setJumpSceneIndex() は SceneIndex の索引を置き換えるだけで再生ストリームに触れない
  // 副作用の無い操作なので、events 用の effect と切り離しても安全。この effect を
  // events/scenes 用の effect より前に置くことで、両方が同時に変化した場合も
  // 「ジャンプ索引を先に更新してから線形再生を流す」という mount 時の init と同じ順序を保つ。
  // scenes（後方互換の setScenes 経路）が指定されている場合は setScenes 内で allScenes が
  // 設定される（`setScenes` 実装参照）ため、ここでは何もしない（二重設定を避ける）。
  useEffect(() => {
    if (!rendererRef.current) return
    if (scenes && scenes.length > 0) return
    // 空配列でも反映する（エディタで doc のシーンが 0 件になったとき、古い索引を残さない #734）。
    if (jumpSceneIndex) {
      rendererRef.current.setJumpSceneIndex(jumpSceneIndex)
    }
  }, [jumpSceneIndex, scenes])

  // events / scenes が変わったらレンダラーに反映 (#284)。
  // #671 M1: 以前はこの effect の依存配列に jumpSceneIndex も含めていたため、cross-file
  // jumpToScene() 由来の PlayerScreen.resolveMissingScene() の setAllScenes() が呼ばれる
  // （= buildSceneIndex() が新しい配列参照を返す）たびに、events 自体は変わっていなくても
  // この effect が再実行され setEvents() が誤発火していた。setEvents() は無条件で
  // resetAndStartEvents() を呼ぶため、プレイ中のシーンが entry doc 冒頭まで巻き戻る回帰を
  // 起こしていた。jumpSceneIndex 単独の変化ではこの effect を再実行しない。
  //
  // #734: マウント時の初回実行では何もしない。マウント時の文書は init effect が `loadEvents` /
  // `loadScenes` で読み込み済みで、初期入場が位置を確定する。ここで `setEvents` を呼ぶと、init() が解決する前の
  // renderer に対してエントリ冒頭を実行してから上書きする二重実行になる。`rendererReady` の後に
  // events / scenes が変わったとき（エディタのライブ再パース）にだけ反応する。
  useEffect(() => {
    if (!rendererRef.current || !rendererReady) return
    const loaded = loadedDocRef.current
    if (loaded && loaded.events === events && loaded.scenes === scenes) return
    loadedDocRef.current = { events, scenes }
    if (scenes && scenes.length > 0) {
      void rendererRef.current.setScenes(scenes)
    } else {
      void rendererRef.current.setEvents(events)
    }
  }, [events, scenes, rendererReady])

  useEffect(() => {
    rendererRef.current?.setMissingSceneResolver?.(onResolveMissingScene ?? null)
  }, [onResolveMissingScene])

  // 「つづきから」: 初回イベントセット後に一度だけスキップモードを ON にする (#141)
  // initialSkipMode が false の間は早期 return するため ref はセットされない。
  // initialSkipMode が true になった初回のみ ref をセットして発動し、以降の events 更新では再発動しない。
  const initialSkipAppliedRef = useRef(false)
  useEffect(() => {
    if (!initialSkipMode || !docKey) return
    if (initialSkipAppliedRef.current) return
    initialSkipAppliedRef.current = true
    rendererRef.current?.setSkipMode(true)
    setSkipMode(true)
  }, [events, scenes, initialSkipMode, docKey])

  // オートモード変更を renderer に反映 (#139)
  useEffect(() => {
    rendererRef.current?.setAutoMode(autoMode)
  }, [autoMode])

  // スキップモード変更を renderer に反映 (#140)
  useEffect(() => {
    rendererRef.current?.setSkipMode(skipMode)
  }, [skipMode])

  const handleAutoToggle = () => {
    setAutoMode((v) => !v)
  }

  const handleSkipToggle = () => {
    setSkipMode((v) => !v)
  }

  // デバッグ HUD の D ボタン: 押すと展開・再押しで畳む。状態は localStorage に永続化 (#310)。
  const handleDebugToggle = () => {
    setDebugOpen((v) => {
      const next = !v
      writeDebugOpen(next)
      return next
    })
  }

  // デバッグ HUD のパネル内 × ボタン: 常に閉じるだけ。全体化中で D ボタンが裏に回り
  // 再押下で畳めなくなる問題への主対応 (#438)。トグルではなく閉じる専用。
  const handleDebugClose = () => {
    setDebugOpen(false)
    writeDebugOpen(false)
  }

  // デバッグ HUD（D ボタン + パネル）を出すか (#310)。
  // /play は debug_enabled（frontmatter）、/edit は常時 true（EditorScreen が渡す）。
  const debugAvailable = debugEnabled === true
  // Skip(S) ボタンを描画するか (#310)。未指定/true で出す（既定・後方互換）、false で出さない。
  const showSkipButton = skipEnabled !== false

  // 操作ボタン（A/S/D）の ON 時色を seekbar_color に連動させる (#605)。3 ボタン共通の色決定
  // ロジックは novelLayout.ts の resolveActionButtonColor に集約し、ここでは fallback だけを
  // ボタンごとに出し分ける（表示条件のロジックは変更しない、色決定だけ共通化する）。
  const autoButtonColor = resolveActionButtonColor(seekbarColor, AUTO_BUTTON_FALLBACK_COLOR)
  const skipButtonColor = resolveActionButtonColor(seekbarColor, SKIP_BUTTON_FALLBACK_COLOR)
  const debugButtonColor = resolveActionButtonColor(seekbarColor, DEBUG_BUTTON_FALLBACK_COLOR)

  // 全画面トグル (#1246)。表示/非表示（fullscreenToggle）と色（fullscreenToggleColor）は直交する別設定で、
  // どちらも seekbar_color 等の他の UI 色には影響しない。`false` のみ非表示（未指定は従来どおり表示）。
  // 色は有効な値のときだけ CSS 変数で上書きし、未指定・不正値は CSS 側の既定（金 #b8934f / hover #e6c47e）のまま。
  const showFullscreenToggle = fullscreenToggle !== false
  const fsToggleStyle: CSSProperties | undefined =
    fullscreenToggleColor && parseColorToNumber(fullscreenToggleColor, -1) !== -1
      ? ({
          '--nn-fs-toggle-color': resolveActionButtonColor(fullscreenToggleColor, 0),
          '--nn-fs-toggle-hover-color': `color-mix(in srgb, ${resolveActionButtonColor(fullscreenToggleColor, 0)} 60%, white)`,
        } as CSSProperties)
      : undefined

  // 右下ボタン列のレイアウト (#310)。右端から ⚙→A→S→D の順に 44px 間隔で左へ並べる。
  // 条件付きで消える S / D があっても隙間が空かないよう、実際に出るボタンだけを右から
  // 詰めてスロット番号を採番し、`right = 12 + slot*44`(px) で位置を導出する（特例分岐を作らない）。
  // #350: SeekBar(novelLayout) と同じ定数を参照し、片方を変えてももう片方が揃うようにする
  // （ボタン中央高さ＝つまみ中心高さの一致を定数で担保。期待値の二重定義を避ける）。
  const SLOT_GAP_PX = PLAYER_BUTTON_SLOT_GAP_PX // ボタン幅 36px(w-9) + 余白 8px
  const SLOT_BASE_PX = PLAYER_BUTTON_RIGHT_MARGIN_PX // 右端マージン（旧 right-3 = 0.75rem）
  const slotRight = (slot: number): string => `${SLOT_BASE_PX + slot * SLOT_GAP_PX}px`
  // 採番順 = 右から（settings が slot 0）。出るボタンだけを push して詰める。
  const buttonOrder: Array<'settings' | 'auto' | 'skip' | 'debug'> = ['settings', 'auto']
  if (showSkipButton) buttonOrder.push('skip')
  if (debugAvailable) buttonOrder.push('debug')
  const slotOf = (id: 'settings' | 'auto' | 'skip' | 'debug'): number => buttonOrder.indexOf(id)

  // ゲーム描画箱（letterbox/pillarbox 後の内接矩形）の寸法 (#350)。canvas ラッパと下部ボタン行の
  // 両方に同じ寸法を当て、**ボタンをキャンバス箱に重ねる**ことで、丸ボタンの下端基準＝キャンバス下端と
  // 一致させる。これをしないとボタンは root（画面）下端基準になり、レターボックスがある端末で
  // 「画面下端」と「キャンバス下端」がズレ、キャンバス内のスライダと丸ボタンの上下中心が合わない。
  const gameBoxStyle: CSSProperties = {
    aspectRatio: `${gameWidth} / ${gameHeight}`,
    width: `min(100cqw, calc(100cqh * ${gameWidth} / ${gameHeight}))`,
    height: `min(100cqh, calc(100cqw * ${gameHeight} / ${gameWidth}))`,
  }

  return (
    <div
      ref={fluidRootRef}
      className="relative w-full h-full flex items-center justify-center bg-black"
      style={{ containerType: 'size' }}
      // letterbox/pillarbox の黒帯タップで進行する (#467)。canvas 自身の pointerdown
      // リスナーが届かない黒帯部分（このコンポーネント直下・canvas の外側）だけを拾う。
      onPointerDown={handleOutsideCanvasPointerDown}
    >
      {/* デバッグ HUD パネル (#310): D ボタンの展開状態に追従。debug_enabled(/play) or
          editor のときだけ出す。閉じている/無効のときは何も描かない（D ボタンが唯一の入口）。 */}
      {debugAvailable && (
        <DebugOverlay
          rendererRef={rendererRef}
          open={debugOpen}
          debugInfo={debugInfo}
          onClose={handleDebugClose}
        />
      )}
      {/* 親 (bg-black, container-type: size) を基準に letterbox/pillarbox する内接矩形。
          ゲーム比率を維持して親に内接させる（縦長スマホは上下に黒帯、横長は左右に黒帯）。
          寸法は gameBoxStyle に集約し、下部ボタン行と共有する (#350)。 */}
      <div
        ref={containerRef}
        className="overflow-hidden [&>canvas]:block [&>canvas]:w-full [&>canvas]:h-full"
        style={gameBoxStyle}
      />
      {/* フルスクリーン最大化トグル (#468)。エンジン標準機能として全ゲーム共通で右上隅に置く
          （右下の ⚙→A→S→D 列とは別位置）。押すたびに fluidRootRef 全体（ゲーム画面自体。
          PlayerScreen のヘッダ等は含まない）をブラウザのフルスクリーン表示に出し入れする。
          デザインはせおはやみ (theo-hayami) の ReaderFrame.astro / global.css
          (.th-reader__fs-toggle) と同一にする（kako-jun 直接指示）: 44x44 の透明なタップ領域の
          右上隅に 20x20 の塗り三角を clip-path で置き、三角の向き（対角線の位置は同じ、塗りつぶす
          側が変わる）で expand(埋め込み表示中→押すと広げる)/collapse(最大化中→押すと戻す) を示す。
          常時は薄く(opacity .2、CSS 側 .nn-fs-toggle)、hover/focus-visible/タップ直後
          (INACTIVITY_MS=2800、SeekBar と同じ余韻。fsToggleActive で表現)は濃く(opacity 1)なる。
          色は theo-hayami と同じ --color-th-gold 系の値をこのボタン専用にそのまま使う（Player/
          Runtime は DESIGN.md のトークン適用対象外）。 */}
      {showFullscreenToggle && (
        <button
          type="button"
          onClick={handleFullscreenToggle}
          onPointerDown={nudgeFsToggleActive}
          onFocus={nudgeFsToggleActive}
          aria-label={
            isFullscreen ? t('player.fullscreenExitLabel') : t('player.fullscreenEnterLabel')
          }
          aria-pressed={isFullscreen}
          title={t('player.fullscreen')}
          data-dir={isFullscreen ? 'collapse' : 'expand'}
          className={`nn-fs-toggle${fsToggleActive ? ' nn-fs-toggle--active' : ''}`}
          style={fsToggleStyle}
        >
          <span className="nn-fs-toggle__triangle" aria-hidden="true" />
        </button>
      )}
      {/* 操作ボタン列 (#310): クリッカー/ダイアログ送り/シークバーと干渉しない右下隅に集約。
          右端から ⚙→A→S→D の順に並べ、消えるボタンがあっても詰めて隙間を作らない。
          #350: スライダ操作中(seekActive)はこの行ごと opacity でフェード退避し、pointer-events も
          切ってスライダのタップを邪魔しない。ラッパ自身は inset-0 + pointer-events-none で canvas の
          クリック（ダイアログ送り）を透過し、子ボタンだけ pointer-events-auto で拾う。キーボード
          ショートカット(Ctrl/⌘+, / F5 / F8)は window レベル listener なのでフェードの影響を受けない。
          a11y(#350): active 時は inert を付け、フェード退避中の子ボタンをフォーカス不能＋a11y ツリー外
          ＋ポインタ不能に一括で落とす（aria-hidden サブツリー内に focusable が残る問題を解消）。
          React 18 の型には inert が無いので属性スプレッドで付与し、見た目のフェードは opacity に残す。 */}
      <div
        {...(seekActive ? { inert: '' } : {})}
        aria-hidden={seekActive}
        // #350: inset-0 + m-auto + gameBoxStyle で **キャンバス箱とぴったり重ねる**（root 全体でなく）。
        // これで丸ボタンの bottom-3 がキャンバス下端基準になり、レターボックス端末でもキャンバス内の
        // スライダと丸ボタンの上下中心が一致する。pointer-events-none で canvas のクリックは透過。
        className={`absolute inset-0 m-auto pointer-events-none transition-opacity duration-200 ${
          seekActive
            ? 'opacity-0 [&_button]:pointer-events-none'
            : 'opacity-100 [&_button]:pointer-events-auto'
        }`}
        style={gameBoxStyle}
      >
        {/* スキップボタン (#140): docKey がある場合のみ有効。skip_enabled=false で非表示 (#310) */}
        {showSkipButton && (
          <button
            type="button"
            onClick={handleSkipToggle}
            // #404 セルフレビュー S1: 終劇後は setSkipMode() 自体が renderer 側で no-op になるが、
            // ボタンも押せない見た目に揃える（根本ガードの上乗せ UX。防御の主体は renderer 側）。
            disabled={!docKey || storyEnded}
            aria-label={skipMode ? t('player.skipOffLabel') : t('player.skipOnLabel')}
            title={t('player.skip')}
            // ON 時色を seekbar_color に連動させる (#605)。CSS 変数へ実色を渡し、Tailwind の
            // arbitrary value + /80(hover:100%) 修飾子（color-mix ベース）に alpha を任せることで、
            // seekbar_color 未設定時（fallback=green-500 実測値）は元の bg-green-500/80 と
            // 見た目非回帰にしつつ、hover での完全不透明化も維持する。
            style={
              {
                right: slotRight(slotOf('skip')),
                '--nn-action-btn-color': skipButtonColor,
              } as CSSProperties
            }
            className={`absolute bottom-3 w-9 h-9 flex items-center justify-center rounded-full text-sm font-bold transition-colors disabled:opacity-30 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black/50 ${
              skipMode
                ? 'bg-[var(--nn-action-btn-color)]/80 hover:bg-[var(--nn-action-btn-color)] text-white'
                : 'bg-black/50 hover:bg-black/70 text-white/80 hover:text-white'
            }`}
          >
            S
          </button>
        )}
        {/* オートモードボタン (#139) */}
        <button
          type="button"
          onClick={handleAutoToggle}
          aria-label={autoMode ? t('player.autoOffLabel') : t('player.autoOnLabel')}
          title={t('player.auto')}
          // ON 時色を seekbar_color に連動させる (#605)。skip ボタンと同じ CSS 変数 + Tailwind
          // arbitrary value パターン（詳細はスキップボタン側のコメント参照）。
          style={
            {
              right: slotRight(slotOf('auto')),
              '--nn-action-btn-color': autoButtonColor,
            } as CSSProperties
          }
          className={`absolute bottom-3 w-9 h-9 flex items-center justify-center rounded-full text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black/50 ${
            autoMode
              ? 'bg-[var(--nn-action-btn-color)]/80 hover:bg-[var(--nn-action-btn-color)] text-white'
              : 'bg-black/50 hover:bg-black/70 text-white/80 hover:text-white'
          }`}
        >
          A
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label={t('player.settingsLabel')}
          title={t('player.settings')}
          style={{ right: slotRight(slotOf('settings')) }}
          className="absolute bottom-3 w-9 h-9 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 text-white/80 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black/50"
        >
          <FiSettings className="w-5 h-5" aria-hidden="true" />
        </button>
        {/* デバッグ HUD トグル「D」ボタン (#310): debug_enabled(/play) or editor のときだけ出す。
            押すと DebugOverlay パネルを展開・再押しで畳む（既定は畳んだ状態）。 */}
        {debugAvailable && (
          <button
            type="button"
            onClick={handleDebugToggle}
            aria-label={debugOpen ? t('player.debugCloseLabel') : t('player.debugOpenLabel')}
            aria-pressed={debugOpen}
            title={t('player.debug')}
            // ON 時色を seekbar_color に連動させる (#605)。skip ボタンと同じ CSS 変数 + Tailwind
            // arbitrary value パターン（詳細はスキップボタン側のコメント参照）。
            style={
              {
                right: slotRight(slotOf('debug')),
                '--nn-action-btn-color': debugButtonColor,
              } as CSSProperties
            }
            className={`absolute bottom-3 w-9 h-9 flex items-center justify-center rounded-full text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black/50 ${
              debugOpen
                ? 'bg-[var(--nn-action-btn-color)]/80 hover:bg-[var(--nn-action-btn-color)] text-white'
                : 'bg-black/50 hover:bg-black/70 text-white/80 hover:text-white'
            }`}
          >
            D
          </button>
        )}
      </div>
      {/* 終劇表示 (#386, #404) とクイックセーブ/ロード通知 toast (#142) は PixiJS 側
          （NovelRenderer.syncEndingOverlayVisibility() / showToast()）に内部化された (#630)。
          DOM 側にはもう対応する要素が無い。 */}
      <SettingsOverlay
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={setSettings}
        seekbarColor={seekbarColor}
        lang={uiLang}
        fallbackLang={uiFallbackLang}
      />
    </div>
  )
})

export default NovelPlayer
