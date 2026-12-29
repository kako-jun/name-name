import { createFieldSoundPlayer, type FieldSound } from './fieldSounds'
/**
 * 一枚絵フィールド (#807) の本体 `startFieldGame(opts)` (#1097)。
 * 計算は game/fieldWalk.ts と ./config.ts の純粋関数に任せ、ここは DOM と PixiJS の配線だけを持つ。
 * DOM・URL・セーブ名は全て `opts` で受ける（開発ページの起動は ./main.ts）。
 */
import { Application, Assets, Container, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js'
import { buildFieldComposite } from './fieldComposite'
import { baseBackEdgeParams } from '../game/spriteStyle'
import { createFieldStands, createNpcStand, type FieldAcrylicFigure } from './acrylicFigure'
import { createFlagStore } from './flagStore'
import {
  createFieldParty,
  PARTY_HERO_NAME,
  partyNamesInEvents,
  type PartyActor,
} from './fieldParty'
import { configureTrace, traceOn, traceRec } from '../trace/trace'
import {
  WORLD_Z,
  companionZ,
  emotionHostOf,
  npcZ,
  orderedLayers,
  syncEmotionLayerHost,
} from './layers'
import { BattleEngine, type BattleScriptOptions } from '../game/battleEngine'
import type { BattleResult } from '../game/loot'
import { createFieldBattleHost, planEventBattle } from '../game/fieldBattle'
import { once } from '../game/once'
import { createNpcMoveQueue, pickNpcByName, resolveNpcSpeed } from '../game/fieldNpcMove'
import { BattleScreen } from '../game/BattleScreen'
import {
  advanceEncounter,
  afterBattleState,
  initialEncounterState,
  type EncounterWalkState,
} from '../game/fieldEncounter'
import type { BattleEntity } from '../game/spellDsl'
import {
  bodyExtent,
  bodyReach,
  detectEdgeLink,
  foregroundCoverage,
  foregroundFromRgba,
  facingFromVector,
  isOutward,
  keysToVector,
  maskFromRgba,
  isAssistCell,
  maskWithAssist,
  playerScale,
  pointerToVector,
  resolvePlayerHeight,
  snapToWalkable,
  fieldFrames,
  type DirectionKeys,
  type Facing,
  type Facing8,
  type FieldLink,
  type ForegroundMask,
  type Vec,
  type WalkMask,
} from '../game/fieldWalk'
import {
  INITIAL_ASSIST_RUNTIME,
  INITIAL_BLOCKED_GATE,
  arrivalMask,
  edgeArrivalPassable,
  resolveEdgeArrival,
  refuseEdgeLink,
  assistSpeed,
  companionDisplayAlpha,
  companionPosition,
  evalAssist,
  findLatchHoldWhite,
  facing4,
  stepAssistFrame,
  stepBlockedEvent,
  stepCompanionAlpha,
  type AssistRuntime,
  type BlockedGate,
} from '../game/fieldAssist'
import { scrollOffset, shakeOffset } from '../game/fieldMotion'
import { FieldEmotionLayer, type EmotionHeads } from '../game/FieldEmotionLayer'
import {
  EMOTION_MEMBER_PREFIX,
  EMOTION_NPC_PREFIX,
  EMOTION_TARGETS,
  isCompanionShown,
  isEmotionTarget,
  npcEmotionTarget,
} from '../game/fieldEmotion'
import { loadEmotionSheets } from '../game/fieldEmotionScript'
import {
  WARP_COLOR,
  WARP_DEFAULTS,
  WARP_LOAD_TIMEOUT_MS,
  canStartBattleNow,
  sampleWarp,
  withTimeout,
} from '../game/fieldWarp'
import {
  NPC_BLOCK_RADIUS,
  acceptsWalkInput,
  approachAfterMove,
  approachArrived,
  approachBeforeMove,
  canStartTalk,
  canStartWarp,
  decideTalkKey,
  dialogMetricsFor,
  facingToward,
  npcAtPoint,
  npcPlacementWarnings,
  stepMoveAroundNpcs,
  type NpcRect,
} from '../game/fieldNpc'
import { DialogBox } from '../game/DialogBox'
import { fieldDialogFontSize, fieldDialogOptions, fieldDialogStyleOptions } from '../game/ffDialog'
import { EventRunner } from '../game/eventRunner'
import { EventChoiceLayer } from '../game/eventBranch'
import { eventFlagNames, leadingPartyPlaces } from '../game/eventCommands'
import {
  FieldConversation,
  createFieldEmotionHost,
  checkNpcScripts,
  collectFieldBattleScripts,
  loadFieldScript,
  resolveNpcCommands,
  resolveTriggerCommands,
  type FieldScriptEvents,
  filterSupported,
} from '../game/fieldScript'
import { hasOwn, safeAssign } from '../game/ownProperty'
import { clearWindowField } from './windowField'
import { autoTriggers, initialInside, stepTriggers, type FiredTrigger } from './triggerRuntime'
import type { BattleScriptDef, Direction } from '../types'
import { pickScriptEvents, shouldCheckNpcScripts } from './scriptSource'
import {
  DIAGONAL_FACINGS,
  FACINGS,
  configNotice,
  findReturnLink,
  forceBattleCandidates,
  resolveBattleBackground,
  type FieldNpc,
  type FieldConfig,
  type FieldWarp,
} from './config'
import { buildBattleMenu } from './battleMenu'
import { fieldRenderResolution } from './renderResolution'
import { BattleContain } from './battleContain'
import {
  buildBattleEngineOptions,
  enemySkillOptions,
  buildBattleScreenOptions,
} from './battleOptions'
import { firstRejection, settleStartup } from './startupSettle'
import {
  collectBattlePreloadUrls,
  createFieldPreloader,
  firstAutoBattleId,
  neighborSceneIds,
  preloadBattleImages,
  sceneEncounterGroups,
} from './battlePreload'
import {
  baseConfigOf,
  carryOverBattleResult,
  dropBattleOnlyState,
  mergePartyById,
  snapshotParty,
  composeNotice,
  isLoadableSlot,
  itemsWithCounts,
  itemNamesFromConfig,
  selectResume,
  mergeFlags,
  planResumeBattle,
  planScriptedResumeStart,
  type PendingScriptedResume,
  resumeBackground,
  resumeBattleEngineOptions,
} from './fieldResume'
import { SaveManager } from '../game/SaveManager'
import type { RepoSave } from './repoSave'
import {
  FieldMenuScreen,
  MENU_FONT_FAMILY,
  MENU_FONT_SAMPLE,
  drawMenuButton,
  type FieldMenuPartyView,
} from '../game/FieldMenuScreen'
import { TimeLimitLayer } from '../game/TimeLimitLayer'
import { formatInfoBand, placeNameOf } from '../game/fieldMenu'
import { FieldMenuHost } from '../game/fieldMenuHost'
import { FieldMenuRuntime } from '../game/fieldMenuRuntime'
import { applySettings } from '../game/fieldSettings'
import { SAVE_SLOT_COUNT } from '../game/fieldMenuScreens'
import { advanceTimeLimit } from '../game/fieldTimeLimit'
import { advancePlayTime, advanceSteps, initialPlayStats } from '../game/fieldPlayStats'
import { resolveGear, type GearState } from '../game/gearShop'
import {
  applyGearStats,
  clampToGear,
  fillInitialMagicite,
  growWithGear,
  removeGearStats,
  restoreMagicite,
  type GearStatDelta,
} from '../game/gearStats'
import { checkShopCommands, createFieldShopController } from '../game/fieldShop'
import { ensureFontLoaded } from '../game/FontLoader'
import { loadUiTexture } from '../game/uiImages'
import { MENU_IMAGE_TIMEOUT_MS, loadMenuFont, waitUpTo } from '../game/menuFont'
import { buildRpgSaveSlot, snapshotRpg, type RpgResolvedBattle } from '../game/rpgSave'
import { growPartyByExp } from '../game/levelUp'
import { menuExpField } from '../game/fieldMenuExp'
import { menuPortraitUrl } from '../game/fieldMenuStatus'
import type { BattleItemEntry } from '../game/battleMenu'
import { FieldBattleTransition } from '../game/fieldBattleTransition'
import {
  beginBattleWithTransition,
  buildTalkState,
  endBattleWithTransition,
} from './encounterTransition'

const FADE_MS = 180
const POINTER_DEADZONE = 10
const ARRIVAL_INSET_FACTOR = 3

/**
 * CORS 付きで配信された画像を取得し、テクスチャと（必要なら）ピクセルの両方に使える ImageBitmap にする。
 * fetch にタイムアウトは付けない（開発用サンプルなので許容）。ImageBitmap を close() しないのは、
 * シーンの cache に永久保持する設計のため。
 */
async function loadBitmap(url: string): Promise<ImageBitmap> {
  let res: Response
  try {
    res = await fetch(url)
  } catch (e) {
    throw new Error(
      `画像を取得できません: ${url}\nネットワーク失敗、または CORS（Access-Control-Allow-Origin）が無い可能性があります（${e instanceof Error ? e.message : String(e)}）`
    )
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
  return createImageBitmap(await res.blob())
}

/**
 * 脚本制御の戦闘 (`[戦闘: id]`、#1073) の追加指定。`party` = 初期編成（持ち越し中の味方の複製）、`script` = エンジンの脚本、
 * `onResult` = 戦闘を畳んだあと（フィールドへ戻ったあと）に結果で呼ぶ。始められなかったときも null で必ず 1 回呼ぶ
 */
interface EventBattle {
  party: BattleEntity[]
  script: BattleScriptOptions
  onResult: (result: BattleResult | null) => void
}

/** 実行時の NPC (#841)。x / y は足元（背景ピクセル）。見た目は読み込めたものだけ（読めない NPC は警告して出さない） */
interface NpcRuntime {
  id: string
  x: number
  y: number
  def: FieldNpc
  sprite: Sprite
  /** アクスタの板・台座・影 (#861)。`spriteStyle: "acrylic"` のときだけ。無ければ null */
  stand: FieldAcrylicFigure | null
  /** 向きごとの立ち絵。`sprite` 単一画像のときは全向き同じ 1 枚 */
  textures: Record<Facing, Texture>
  facing: Facing
}

interface LoadedScene {
  id: string
  background: Texture
  mask: WalkMask
  /** 条件付き（橙）のセルも歩ける扱いにしたマスク (#862)。橙が無ければ mask と同じ */
  maskAssist: WalkMask
  /** 橙からしか入れない白（踊り場・橙に囲まれた島）のセル。ラッチ中はその上でラッチを保つ。無ければ undefined */
  hold: Uint8Array | undefined
  overlay: Texture
  /** 前面レイヤー (#866)。シーンに foreground が無ければ null */
  foreground: { texture: Texture; mask: ForegroundMask } | null
  /** 窓の外の流れる景色 (#864)。シーンに scroll が無ければ null */
  scroll: Texture | null
}

/** 開発ページ（field.html）の操作部品。渡されたときだけ配線する */
export interface FieldDevToolbar {
  /** 歩行マスクと足元を表示するチェック */
  debug: HTMLInputElement
  /** 今すぐエンカウントのボタン */
  forceBattle: HTMLElement
  /** フラグのチェックを並べる箱 */
  flags: HTMLElement
  /** 感情吹き出しのボタンを並べる箱 */
  emotions: HTMLElement
  /** ワープのボタンを並べる箱 */
  warps: HTMLElement
}

export interface StartFieldGameOptions {
  sounds?: Partial<Record<FieldSound, string>>
  config: FieldConfig
  /** canvas を入れる要素 */
  mount: HTMLElement
  /** エラー・状態の表示先。省略すると画面には出さない */
  hud?: {
    error: HTMLElement
    info: HTMLElement
    /** 起動前（設定の読み込み）で出した通知。以後の通知はこれと同じ置換方式で続く */
    initialNotice?: string | null
  }
  devToolbar?: FieldDevToolbar
  /** セーブの docKey（`name-name-save-<docKey>-N`） */
  docKey: string
  /** `?resume=` を読む URL の search 部 */
  search: string
  /** `?save=` で読んだリポの再開点 (#1265)。あれば `?resume=`（localStorage）より優先する */
  repoSave?: RepoSave
  /** 再開の通知（全部・一部を反映できない）が出る・増えるたびに、全文を渡す (#1265)。`hud` を持たない呼び出し側が画面に出す */
  onResumeNotice?: (message: string) => void
  /** 論理サイズ固定の戦闘が class を付ける要素（既定 document.body。field.html の CSS が body.battle-contain を見る） */
  containHost?: HTMLElement
  /**
   * NPC の脚本（`scene` の行き先）を呼び出し側が渡す。あれば `config.scriptUrl` の取得（`loadNpcScript`）は行わない。
   * 起動時の scene 照合の警告もこの供給元に対して出す
   */
  scriptEvents?: FieldScriptEvents
  /**
   * 脚本の `[戦闘 id]` の宣言（`[戦闘: id]` の行き先 #1073）。`scriptEvents` と同じく呼び出し側が渡す。
   * あれば `config.scriptUrl` の脚本からは集めない
   */
  battleScripts?: Record<string, BattleScriptDef>
  /**
   * メニューの「ロード」でスロットが確認された。呼び出し側がフィールドを作り直す（`?resume=<slot>` と同じ復元経路に乗せる）。
   * 未指定ならロードは何も起こさない（項目は出る）。field.html は明示的に渡す
   */
  onLoadRequest?: (slot: number) => void
}

async function loadScene(config: FieldConfig, id: string): Promise<LoadedScene> {
  const sc = config.scenes[id]
  const [bg, maskBmp, fgBmp, scrollBmp] = await Promise.all([
    loadBitmap(sc.background),
    loadBitmap(sc.mask),
    sc.foreground ? loadBitmap(sc.foreground) : Promise.resolve(null),
    sc.scroll ? loadBitmap(sc.scroll.image) : Promise.resolve(null),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = maskBmp.width
  canvas.height = maskBmp.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas を作れません')
  ctx.drawImage(maskBmp, 0, 0)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const mask = maskFromRgba(canvas.width, canvas.height, img.data)
  if (bg.width !== mask.width || bg.height !== mask.height)
    throw new Error(
      `シーン ${id}: 背景（${bg.width}x${bg.height}）とマスク（${mask.width}x${mask.height}）の大きさが違います`
    )
  // 前面レイヤー (#866): 背景と同じ大きさの透明 PNG。不透明領域は隠れ率の測定用に別途読む
  let foreground: LoadedScene['foreground'] = null
  if (fgBmp) {
    if (fgBmp.width !== mask.width || fgBmp.height !== mask.height)
      throw new Error(
        `シーン ${id}: 前面（${fgBmp.width}x${fgBmp.height}）と背景（${mask.width}x${mask.height}）の大きさが違います`
      )
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(fgBmp, 0, 0)
    const fgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    foreground = {
      texture: Texture.from(fgBmp),
      mask: foregroundFromRgba(canvas.width, canvas.height, fgData.data),
    }
  }
  // デバッグ用オーバーレイ: 歩ける所を半透明の緑に、条件付き（橙）の所を半透明の橙に
  const ov = ctx.createImageData(mask.width, mask.height)
  for (let i = 0; i < mask.walkable.length; i++) {
    if (mask.walkable[i]) {
      ov.data[i * 4 + 1] = 255
      ov.data[i * 4 + 3] = 90
    } else if (mask.assist?.[i]) {
      ov.data[i * 4] = 255
      ov.data[i * 4 + 1] = 157
      ov.data[i * 4 + 3] = 120
    }
  }
  ctx.putImageData(ov, 0, 0)
  return {
    id,
    background: Texture.from(bg),
    mask,
    maskAssist: maskWithAssist(mask),
    hold: holdFor(config, id, mask),
    overlay: Texture.from(canvas),
    foreground,
    scroll: scrollBmp ? Texture.from(scrollBmp) : null,
  }
}

/**
 * 橙からしか入れない白（start・リンクの帯・ワープの at のどれにも通じない白）を求める (#862, #928)。
 * 橙を通って入るしかないので、ラッチ中はその上でラッチを保つ（橙の途中で通れない状態になっても出られる）
 */
function holdFor(config: FieldConfig, id: string, mask: WalkMask): Uint8Array | undefined {
  if (!mask.assist) return undefined
  const sc = config.scenes[id]
  const safe: Vec[] = []
  if (config.startScene === id) safe.push(config.start)
  for (const w of Object.values(config.warps)) if (w.to === id) safe.push(w.at)
  // 戻りリンクの無い（片道の）リンクの到着点は画面中心の近くの白
  for (const [srcId, src] of Object.entries(config.scenes))
    for (const l of src.links)
      if (l.to === id && findReturnLink(config, srcId, l) === null)
        safe.push({ x: mask.width / 2, y: mask.height / 2 })
  const edges = sc.links.map((l) => ({ edge: l.edge, band: config.edgeThreshold }))
  return findLatchHoldWhite(mask, safe, edges)
}

/**
 * NPC の脚本 `.md` (`scriptUrl`、#841 段階2)。取得・パースの失敗は警告して無視（NPC は固定の `line` で話す）。
 * wasm パーサは scriptUrl があるときだけ遅延 import する（無い設定では wasm を読まない）
 */
async function loadNpcScript(
  config: FieldConfig
): Promise<
  { events: FieldScriptEvents; battleScripts: Record<string, BattleScriptDef> } | undefined
> {
  const url = config.scriptUrl
  if (!url) return undefined
  let battleScripts: Record<string, BattleScriptDef> = {}
  const events = await loadFieldScript(
    url,
    async (u) => {
      const res = await fetch(u)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.text()
    },
    async (md) => {
      const doc = await (await import('../wasm/parser')).parseMarkdown(md)
      battleScripts = collectFieldBattleScripts(doc)
      return doc
    }
  )
  return { events, battleScripts }
}

export async function startFieldGame(opts: StartFieldGameOptions): Promise<() => void> {
  const { config, mount, hud, devToolbar, docKey, search } = opts
  // アクスタの見た目の上書き (#1187。台座の奥側の縁)。未指定は空＝既定のまま。歩行・NPC・フィールドメニューで共用
  const acrylicParams = baseBackEdgeParams(config.spriteBaseBackEdge)
  // 内部トレースログ (#1197)。frontmatter `trace: on` のときだけ働く（既定 off）
  configureTrace(!!config.traceOn, { game: docKey })
  /** 通常のエラー表示（置換方式。後の呼び出しが前を消す）と、セーブ再開の通知（#1021。どの経路の showError でも消えない）を分けて持つ */
  let baseNotice: string | null = hud?.initialNotice ?? null
  let resumeNotice: string | null = null
  const renderNotice = (): void => {
    const el = hud?.error
    if (!el) return
    const text = composeNotice(baseNotice, resumeNotice)
    el.textContent = text
    el.hidden = !text
  }
  const showError = (msg: string | null): void => {
    baseNotice = msg
    renderNotice()
  }
  /** セーブ再開の通知を出す。ほかの showError（設定の警告・歩けない開始位置・ワープ失敗・クリア）で消えず、並べて表示する */
  const setResumeNotice = (msg: string | null): void => {
    resumeNotice = msg
    renderNotice()
    if (msg) opts.onResumeNotice?.(msg)
  }
  const setInfo = (text: string): void => {
    if (hud) hud.info.textContent = text
  }
  // セーブからの途中再開 (#1021)。`?resume=<0|1|2|quick>`。状態は localStorage のセーブ（`SaveSlotData.rpg`）で与える
  // `?save=` (#1265) はリポの再開点。復元・検証は同じ
  const resume = selectResume(search, opts.repoSave, config, new SaveManager(docKey))
  const resumed = resume.kind === 'ok' ? resume.resolved : null
  if (resume.kind === 'error')
    setResumeNotice(`セーブから再開できません（設定の開始位置から始めます）\n${resume.message}`)
  for (const w of resumed?.warnings ?? []) console.warn(`[field] resume: ${w}`)
  // 解決時の警告（設定に無いシーン・敵・アイテム・味方）は画面にも出す（見落としてセーブが黙って欠けるのを防ぐ）
  if (resumed && resumed.warnings.length > 0)
    setResumeNotice(`セーブの一部を反映できませんでした\n${resumed.warnings.join('\n')}`)
  /** 再開の開始シーン・位置・向き（セーブに現在地が無ければ設定の開始位置） */
  const startSceneId = resumed?.field?.sceneId ?? config.startScene
  /** セーブから再開した直後の最初の場面だけ、auto を起こさない（セーブの `field.fireAuto` があれば起こす #1155）。`resumedStart` の初期値と冒頭の戦闘の先読み (#1219) が共有する */
  const resumedAutoSuppressed = !!resumed && !resumed.field?.fireAuto
  const startPoint = resumed?.field ? { x: resumed.field.x, y: resumed.field.y } : config.start
  const cache = new Map<string, Promise<LoadedScene>>()
  const ensureScene = (id: string): Promise<LoadedScene> => {
    let p = cache.get(id)
    if (!p) {
      p = loadScene(config, id)
      // 失敗は次回やり直せるようキャッシュから外す
      p.catch(() => cache.delete(id))
      cache.set(id, p)
    }
    return p
  }

  // 歩行スプライト（向き×3コマ）。斜め 4 方向 (#811) は、自前の画像か mirrorOf で 4 つ揃ったときだけ使う
  const loadFrames = async (urls: readonly string[]) =>
    Promise.all(urls.map(async (u) => Texture.from(await loadBitmap(u))))

  // ---- 起動時の素材読み込み (#1219) ----
  // 互いに依存しない素材（歩行絵・同行者・NPC・感情吹き出し・脚本・開始場面・描画モジュール）は同時に読み始める
  // （前は 1 つずつ待っていて、本番では「読み込み中...」が約 9 秒続いた）。
  // 失敗の扱いは従来と同じ: 下の `allSettled` のあと、**従来の読み込み順で最初に失敗したもの**を投げる（NPC・感情吹き出しの絵は従来どおり警告して省く）
  const pWalk = (async () => {
    const tex = {} as Partial<Record<Facing8, Texture[]>>
    // 向きの順（従来の読み込み順）に結果を見て、最初の失敗を投げる（複数失敗しても時間順にならない）
    const jobs = [
      ...FACINGS.map(async (f) => {
        tex[f] = await loadFrames(config.player.sprites[f])
      }),
      ...DIAGONAL_FACINGS.map(async (f) => {
        const own = config.player.sprites[f]
        if (own) tex[f] = await loadFrames(own)
      }),
    ]
    firstRejection(await Promise.allSettled(jobs))
    return tex
  })()
  // 条件付き通行の同行者 (#862)。歩行絵のスプライトで出す（`spriteStyle: "acrylic"` のときは足元にアクスタの部品を付ける）
  const pCompanion = (async () => {
    const tex = {} as Partial<Record<Facing, Texture[]>>
    const comp = config.companion
    if (comp)
      firstRejection(
        await Promise.allSettled(
          FACINGS.map(async (f) => {
            tex[f] = await loadFrames(comp.sprites[f])
          })
        )
      )
    return tex
  })()

  // NPC (#841)。シーンごとに立ち絵を先に読む。読めない NPC は警告して省く（フィールドは止めない）
  const sceneNpcs = new Map<string, NpcRuntime[]>()
  const pNpcs = Promise.all(
    Object.entries(config.scenes).map(async ([sid, sc]) => {
      const list: NpcRuntime[] = []
      for (const def of sc.npcs ?? []) {
        try {
          const textures = {} as Record<Facing, Texture>
          if (def.sprites) {
            for (const f of FACINGS) textures[f] = Texture.from(await loadBitmap(def.sprites[f][0]))
          } else if (def.sprite) {
            const t = Texture.from(await loadBitmap(def.sprite))
            for (const f of FACINGS) textures[f] = t
          } else continue
          const sprite = new Sprite(textures[def.facing])
          sprite.anchor.set(0.5, 1)
          sprite.visible = false
          list.push({
            id: def.id,
            x: def.x,
            y: def.y,
            def,
            sprite,
            stand: createNpcStand(config.spriteStyle, acrylicParams),
            textures,
            facing: def.facing,
          })
        } catch (e) {
          console.warn(
            `[field] NPC ${sid}/${def.id} の画像を読めません（この NPC は出しません）: ${e instanceof Error ? e.message : String(e)}`
          )
        }
      }
      sceneNpcs.set(sid, list)
    })
  )
  const currentNpcs = (): NpcRuntime[] => sceneNpcs.get(sceneId) ?? []

  // 感情吹き出し (#937)。宣言した絵を先に読む。読めない種類は警告して省く（フィールドは止めない）
  const emotionTextures = new Map<string, Texture | null>()
  const pEmotion = (async () => {
    const sheets = await loadEmotionSheets(config, (url) => fetch(url))
    await Promise.all(
      [...new Set(Object.values(sheets ?? {}).map((sheet) => sheet.image))].map(async (image) => {
        try {
          emotionTextures.set(image, Texture.from(await loadBitmap(image)))
        } catch (e) {
          console.warn(
            `[field] 感情吹き出しの画像を読めません（その種類は出しません）: ${e instanceof Error ? e.message : String(e)}`
          )
          emotionTextures.set(image, null)
        }
      })
    )
    return sheets
  })()
  let battleScripts: Record<string, BattleScriptDef> | undefined = opts.battleScripts
  const pScript = pickScriptEvents(opts.scriptEvents, async () => {
    const loaded = await loadNpcScript(config)
    battleScripts ??= loaded?.battleScripts
    return loaded?.events
  })
  // イベントで分かれて歩く仲間の歩行絵 (#1269)。脚本に名前が出る味方だけ読む。読めない仲間は警告して出さない
  const partyTex = new Map<string, Record<Facing, Texture[]>>()
  const pParty = pScript
    .then(async (events) => {
      const names = partyNamesInEvents(events?.values() ?? [])
      await Promise.all(
        config.party.map(async (m) => {
          const w = config.partyWalk?.[m.id]
          if (!w || m.id === config.leaderId || !(names.has(m.name) || names.has(m.id))) return
          try {
            const tex = {} as Record<Facing, Texture[]>
            for (const f of FACINGS) tex[f] = await loadFrames(w.sprites[f])
            partyTex.set(m.id, tex)
          } catch (e) {
            console.warn(
              `[field] 仲間 ${m.name} の歩行絵を読めません（この仲間は出しません）: ${e instanceof Error ? e.message : String(e)}`
            )
          }
        })
      )
    })
    .catch(() => {}) // 脚本の失敗は下の join が扱う
  // 開始場面（背景・当たり判定）
  const pScene = ensureScene(startSceneId)
  // 描画モジュール（PixiJS の WebGLRenderer ほか）の取得は、開始場面の大きさが分かる前から始める。
  // 最初は仮の大きさで作り、素材がそろったあと下で本来の大きさ・解像度へ `resize` する（canvas はまだ DOM に付けない）
  const app = new Application()
  const pApp = app.init({
    width: 1,
    height: 1,
    background: 0x000000,
    antialias: false,
    autoDensity: true,
  })
  /** 場面 `sid` で起こる戦闘の先読み URL（#1219 冒頭の戦闘・#1241 エンカウント共通。戦闘背景は場面の解決順どおり） */
  const battlePreloadUrls = (
    sid: string,
    enemyGroups: readonly (string | undefined)[],
    party: readonly BattleEntity[]
  ): string[] =>
    collectBattlePreloadUrls({
      enemyGroups,
      monsters: config.monsters,
      party,
      background: resolveBattleBackground(config.scenes[sid], config.battle.background),
      effectImages: [
        ...Object.values(config.battle.effects ?? {}).flatMap((e) => (e ? [e.image] : [])),
        // 召喚獣の絵 (#1239)
        ...Object.values(config.magicite?.stones ?? {}).flatMap((s) =>
          s.cue?.image ? [s.cue.image] : []
        ),
      ],
      uiImages: [config.ui?.handImage, config.ui?.selectMarkImage],
    })
  // 冒頭の戦闘の素材の先読み (#1219)。脚本が読めたら、開始場面に入ってすぐ戦闘になる作品だけ、
  // フィールドを見せている間に戦闘の背景・敵・味方の絵を読んでおく（失敗しても何も起きない。戦闘が自分で読み直す）
  void pScript
    .then((events) => {
      const id = firstAutoBattleId({
        sceneId: startSceneId,
        triggers: config.scenes[startSceneId].triggers ?? [],
        events,
        resumedStart: resumedAutoSuppressed,
      })
      const def =
        id !== undefined && battleScripts && hasOwn(battleScripts, id)
          ? battleScripts[id]
          : undefined
      if (!def) return
      const urls = battlePreloadUrls(
        startSceneId,
        [def.enemies],
        resumed ? resumed.party : config.party
      )
      return preloadBattleImages(urls, (u) => Assets.load(u))
    })
    .catch(() => {}) // 先読みは最適化だけ。脚本の失敗は下の join が本来どおり扱う
  const [rWalk, rCompanion, , rEmotion, rScript, rScene, rApp] = await Promise.allSettled([
    pWalk,
    pCompanion,
    pNpcs,
    pEmotion,
    pScript,
    pScene,
    pApp,
    pParty,
  ])
  // 従来の読み込み順（歩行絵 → 同行者 → 感情吹き出し → 脚本 → 開始場面 → 描画器）で最初の失敗を投げる。
  // 失敗しても、すでに始めた他の読み込みと戦闘の先読みは止めない（結果は捨てるだけ。起動のやり直しは再読み込み）
  const settled = settleStartup([rWalk, rCompanion, rEmotion, rScript, rScene], rApp)
  if (settled.failed) {
    // 先に作った描画器を残さない（canvas は未接続）
    if (settled.destroyApp) app.destroy(true, { children: true })
    throw settled.reason
  }
  const walkTex = (rWalk as PromiseFulfilledResult<Partial<Record<Facing8, Texture[]>>>).value
  const companionTex = (rCompanion as PromiseFulfilledResult<Partial<Record<Facing, Texture[]>>>)
    .value
  const emotionSheets = (rEmotion as PromiseFulfilledResult<Awaited<typeof pEmotion>>).value
  const loadedEvents = (rScript as PromiseFulfilledResult<Awaited<typeof pScript>>).value
  // 店 (#1085): 開けない `[買い物:]` はここで取り除く（買い物だけの NPC は固定の line になる）
  const shopCheck = loadedEvents
    ? checkShopCommands(loadedEvents, config.items, !!config.menu)
    : undefined
  const scriptEvents = shopCheck?.events
  /** 左右反転して描く向き (#811)。反転元の画像を共有する */
  const flipped = new Set<Facing8>()
  for (const f of DIAGONAL_FACINGS) {
    const src = config.player.mirrorOf[f]
    if (src) {
      walkTex[f] = walkTex[src]
      flipped.add(f)
    }
  }
  const diagonalWalk = DIAGONAL_FACINGS.every((f) => walkTex[f])
  // scene と脚本の照合は起動時に 1 回だけ（話しかけるたびに同じ警告を出さない）
  {
    const scriptWarnings = checkNpcScripts(
      Object.entries(config.scenes).flatMap(([sid, sc]) =>
        (sc.npcs ?? []).map((n) => ({ where: `NPC ${sid}/${n.id}`, scene: n.scene }))
      ),
      scriptEvents
    ).filter(() => shouldCheckNpcScripts(opts.scriptEvents, config.scriptUrl)) // 供給元が無いときは config 段階で警告済み
    // トリガーの [イベント] の照合 (#1072)。設定の段階では見ない（脚本は呼び出し側が渡す）ので、ここで 1 回だけ
    for (const [sid, sc] of Object.entries(config.scenes))
      for (const t of sc.triggers ?? [])
        if (!scriptEvents?.has(t.event))
          scriptWarnings.push(
            `[field] 場面 ${sid} のトリガーの [イベント ${t.event}] が見つかりません（何も起こしません）`
          )
    scriptWarnings.push(...(shopCheck?.warnings ?? []))
    for (const w of scriptWarnings) console.warn(w)
    if (scriptWarnings.length > 0)
      showError([configNotice(config), ...scriptWarnings].filter(Boolean).join('\n'))
  }
  const emotionLayer = emotionSheets ? new FieldEmotionLayer(emotionSheets, emotionTextures) : null

  let scene = (rScene as PromiseFulfilledResult<LoadedScene>).value
  let sceneId = startSceneId

  // 仮の大きさで作った描画器を、開始場面の大きさ・表示密度に合わせる
  // #53: 高 DPR で canvas が CSS 拡大されてぼやけないよう、描画解像度を表示密度に合わせる（上限あり。起動時の DPR・起動シーンの大きさで固定）
  app.renderer.resize(
    scene.mask.width,
    scene.mask.height,
    fieldRenderResolution(window.devicePixelRatio, scene.mask.width, scene.mask.height)
  )
  mount.appendChild(app.canvas as HTMLCanvasElement)

  // 窓の外の流れる景色 (#864): 背景より奥。背景の透明な部分から見える
  const scrollSprite = new TilingSprite({
    texture: Texture.EMPTY,
    width: scene.mask.width,
    height: scene.mask.height,
  })
  scrollSprite.visible = false
  const bgSprite = new Sprite(scene.background)
  const overlaySprite = new Sprite(scene.overlay)
  // 前面レイヤー (#866): 主人公より手前。シーンに前面が無ければ非表示
  const foregroundSprite = new Sprite(Texture.EMPTY)
  const player = new Sprite(walkTex.down![0])
  const companionSprite = new Sprite(Texture.EMPTY)
  companionSprite.anchor.set(0.5, 1)
  companionSprite.visible = false
  player.anchor.set(0.5, 1) // 足元 = スプライト下端中心
  const marker = new Graphics()
  const fade = new Graphics()
  const world = new Container()
  // 感情吹き出し (#937) の層。宣言が無いときは空の箱（zIndex は層の順序どおり常に付ける）
  const emotionLayerBox: Container = emotionLayer ?? new Container()
  // 描画順は layers.ts (テストで固定)
  world.addChild(
    ...orderedLayers<Container>({
      scroll: scrollSprite,
      background: bgSprite,
      overlay: overlaySprite,
      companion: companionSprite,
      player,
      foreground: foregroundSprite,
      emotion: emotionLayerBox,
      marker,
    })
  )
  // 同行者は主人公の後ろ（y が大きければ手前）に並べ替える。前面・マーカーは常に上
  world.sortableChildren = true
  // アクスタ (sit-by-me#58): `spriteStyle: "acrylic"` のときだけ、絵の直前（同じ zIndex なら奥）に板・台座・影の層を挿す。未指定は何も足さない（従来の描画）
  const stands = createFieldStands(config.spriteStyle, !!config.companion, acrylicParams)
  const playerStand = stands.player
  const companionStand = stands.companion
  if (playerStand) world.addChildAt(playerStand.display, world.getChildIndex(player))
  if (companionStand) world.addChildAt(companionStand.display, world.getChildIndex(companionSprite))
  scrollSprite.zIndex = WORLD_Z.scroll
  bgSprite.zIndex = WORLD_Z.background
  overlaySprite.zIndex = WORLD_Z.overlay
  player.zIndex = WORLD_Z.player
  foregroundSprite.zIndex = WORLD_Z.foreground
  emotionLayerBox.zIndex = WORLD_Z.emotion
  marker.zIndex = WORLD_Z.marker
  for (const list of sceneNpcs.values())
    for (const n of list) {
      if (n.stand) world.addChild(n.stand.display) // 絵の直前（同じ zIndex なら奥）
      world.addChild(n.sprite)
    }
  // イベントの仲間 (#1269)。普段は隠しておく
  const partySprites = [...partyTex.keys()].map((id) => {
    const sprite = new Sprite(Texture.EMPTY)
    sprite.anchor.set(0.5, 1)
    sprite.visible = false
    const stand = createNpcStand(config.spriteStyle, acrylicParams)
    if (stand) world.addChild(stand.display)
    world.addChild(sprite)
    return { id, sprite, stand }
  })
  // 会話窓 (#841)。TopDown と同じ DialogBox。画面の大きさに合わせた箱と文字（シーンの大きさが変わると redraw で追従）
  /** window_style を書いた作品 = 設計どおりの会話窓（上下の配置・窓内の名前・感情吹き出しを隠す）(#1153) */
  const designedDialog = config.battle.windowStyle !== undefined
  const dialogBox = new DialogBox({
    screenWidth: scene.mask.width,
    screenHeight: scene.mask.height,
    ...dialogMetricsFor(scene.mask.height),
    ...(config.battle.windowStyle
      ? { fontSize: fieldDialogFontSize(scene.mask.height, config.dialogFontSize) }
      : {}),
    bgColor: 0x000033,
    nameColor: 0xffe066,
    nameSeparateBox: false,
    // FF 風の窓 (#840)。未指定は従来の下部の窓（msPerChar も DialogBox の既定のまま）
    // window_style を書いた作品だけ、設計どおりの窓（戦闘窓と同じ色・名前は窓内・主人公の足元で上下) (#1147・#1153)。未指定の作品は従来の見た目のまま
    ...fieldDialogOptions({ ...config, windowStyle: config.battle.windowStyle }),
    ...(config.battle.windowStyle
      ? {
          ffPlacement: () => ({
            footY: pos.y,
            avatar: player.visible
              ? {
                  x: pos.x - Math.abs(player.width) / 2,
                  y: pos.y - player.height,
                  width: Math.abs(player.width),
                  height: player.height,
                }
              : null,
            timed: timeLimitMs !== null,
          }),
        }
      : {}),
    // 窓の高さ・話者名の見せ方 (#1184)。未指定は従来（28%H・inline）。設計どおりの窓（ffPlacement 付き）だけに効く
    ...fieldDialogStyleOptions({ ...config, windowStyle: config.battle.windowStyle }),
  })
  // コンストラクタ直後は背景が可視なので、会話外では隠しておく（show() で出る・hide() で戻る）
  dialogBox.hide()
  // ff の窓を出している会話中だけ、感情吹き出しを窓より前へ出す（stage 最前面。揺れは world.y と同期） (#840)
  const emotionTop = new Container()
  // 最終合成 (#885): world（背景・キャラ・前景・感情吹き出し）を 1 つの箱に束ね、`tiltShift: "on"` のときだけそこへチルトシフトを 1 回掛ける。
  // world は揺れ（world.y）で動くので、フィルタ領域は揺れない外側の箱に画面固定で持つ。会話窓・フェード・戦闘画面は箱の外
  const { composite: fieldComposite, syncArea: syncTiltShiftArea } = buildFieldComposite(
    world,
    config.tiltShift === 'on',
    app.screen
  )
  app.stage.addChild(fieldComposite, fade, dialogBox, emotionTop)
  // 制限時間の最前面オーバーレイ (#880)。フィールド・メニュー・戦闘のどこでも同じ位置（左上）に出す
  app.stage.sortableChildren = true
  const timeLimitLayer = new TimeLimitLayer()
  app.stage.addChild(timeLimitLayer)
  const syncEmotionHost = (): void => {
    // 設計どおりの窓 (#1153): 会話窓の表示中は感情吹き出しを出さない（時間は進む。窓が閉じれば残りが出る）
    emotionLayerBox.visible = !(designedDialog && dialogBox.isShowing)
    syncEmotionLayerHost({
      ffWindow: config.dialogStyle === 'ff',
      talking: isTalking(),
      layer: emotionLayerBox,
      world,
      top: emotionTop,
    })
  }
  /** シーン（画面）の大きさが変わったら、会話窓の箱の高さ・文字サイズも合わせる */
  const applyDialogMetrics = (width: number, height: number): void => {
    const m = dialogMetricsFor(height)
    dialogBox.setBoxHeight(m.boxHeight)
    // 設計どおりの窓は 28%H に名前＋3 行が入る文字サイズ。箱の寸法は DialogBox が画面から決める
    dialogBox.setFontSize(
      designedDialog ? fieldDialogFontSize(height, config.dialogFontSize) : m.fontSize
    )
    dialogBox.redraw(width, height)
  }

  // 到着位置の計算は、通れる状態なら橙も歩ける扱いのマスクで行う（橙の階段が端に接していても近くの白へずらされない）
  const landingMask = (s: LoadedScene, flagValues: Readonly<Record<string, boolean>>): WalkMask =>
    arrivalMask(
      s.mask,
      s.maskAssist,
      config.assist ? evalAssist(config.assist, flagValues).passable : false
    )
  // ワープの at・開始位置が橙の上なのに通れない状態だと、近い白へずらされる（向こう側の白になりうる）。
  // 端リンクと違い「来た端」が無く橙の上に置けないので、設定の見直しを促す
  const warnOrangeShifted = (what: string, s: LoadedScene, p: Vec, passable: boolean): void => {
    if (!passable && isAssistCell(s.mask, p.x, p.y))
      console.warn(
        `[field] ${what} (${p.x}, ${p.y}) は橙の上ですが、いまは通れない状態なので近い白へずらします。橙を避けた位置にしてください`
      )
  }
  // 脚本の `[イベント]` が読み書きするフラグ (#1069) は、設定の `flags` に無くても false で持つ（セーブにも残る）
  const declaredFlags = { ...config.flags }
  for (const name of eventFlagNames(scriptEvents?.values() ?? []))
    if (!hasOwn(declaredFlags, name)) safeAssign(declaredFlags, name, false)
  const startFlags = mergeFlags(declaredFlags, resumed?.field?.flags)
  warnOrangeShifted(
    'start',
    scene,
    startPoint,
    config.assist ? evalAssist(config.assist, startFlags).passable : false
  )
  const startSnap = snapToWalkable(landingMask(scene, startFlags), startPoint, 80)
  if (!startSnap)
    showError(
      `start (${startPoint.x}, ${startPoint.y}) の近くに歩ける点がありません。マスクか start を確認してください`
    )
  let pos: Vec = startSnap ?? startPoint
  // 向き。斜めの絵が揃っていない設定へ斜めの向きを復元するときは近い 4 方向へ寄せる
  let facing: Facing8 = resumed?.field
    ? (DIAGONAL_FACINGS as readonly string[]).includes(resumed.field.facing) && !diagonalWalk
      ? facing4(resumed.field.facing)
      : resumed.field.facing
    : (config.startFacing ?? 'down')
  /** 指定シーンでの主人公の身体の範囲（端リンクの接触判定・着地の置き場所用。表示と同じ高さ・縦横比） */
  const playerBody = (id: string) =>
    bodyExtent(
      resolvePlayerHeight(config.scenes[id].playerHeight, config.player.height),
      player.texture.width,
      player.texture.height
    )
  let movingMs = 0
  let disarmed: FieldLink | null = null
  let debug = false
  // ---- フラグ・条件付き通行 (#862) ----
  const flagStore = createFlagStore(startFlags)
  const flags = flagStore.flags
  const setFlag = (name: string, value: boolean): boolean => {
    const ok = flagStore.set(name, value)
    if (!ok) console.warn(`[field] 未宣言のフラグ: ${name}`)
    return ok
  }
  let companionAlpha = 0
  let assistGate: BlockedGate = INITIAL_BLOCKED_GATE
  let assistRt: AssistRuntime = INITIAL_ASSIST_RUNTIME
  // ---- ランダムエンカウント・戦闘 (#809) ----
  let encState: EncounterWalkState = initialEncounterState(config.encounter)
  let battle: BattleScreen | null = null
  /** 内部トレース (#1197): 最後に記録した足元のマス */
  let traceCell = { x: -1, y: -1 }
  // ---- RPG 状態 (#1021)。セーブ形式（game/rpgSave.ts）と同じ中身を実行時に持つ。戦闘のたびに設定へ戻さず、持ち越す ----
  const rpgBase = baseConfigOf(config)
  // 戦闘の局面が無い再開（敵 id 不明などで戦闘が落ちた）なら、セーブ内の戦闘中だけの状態は次の通常戦闘へ持ち越さない (#1222)
  let partyState = resumed
    ? resumed.battle
      ? resumed.party
      : resumed.party.map((m) => dropBattleOnlyState(structuredClone(m)))
    : config.party.map((p) => structuredClone(p))
  let inventory: Record<string, number> = resumed
    ? { ...resumed.inventory }
    : Object.fromEntries(config.items.map((it) => [it.id, it.count ?? 0]))
  // 刀・防具の持っている品（買った分も宝箱などで手に入れた分も含む）・装備中の刀 (#881)。売り物の定義 `gearShop` があるゲームだけ持ち、保存し直しでも書き戻す（無いゲームは従来どおり書かない）。
  // 定義と合わない分（消えた刀・持ち主違い）は警告して捨て、装備列からも外す
  const gearResolved = config.gearShop
    ? resolveGear(resumed?.gear, config.gearShop, resumed?.equipment)
    : undefined
  for (const w of gearResolved?.warnings ?? []) console.warn(`[field] resume: ${w}`)
  // 装備列から刀を外すのは見える変化なので、resume の他の警告と同じく画面にも出す（先の通知に続けて並べる）
  if (gearResolved && gearResolved.warnings.length > 0)
    setResumeNotice(
      [
        resumeNotice,
        `刀・防具のセーブの一部を反映できませんでした\n${gearResolved.warnings.join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n')
    )
  let gear = gearResolved?.state
  const equipment: Record<string, string[]> = gearResolved?.equipment
    ? structuredClone(gearResolved.equipment)
    : resumed
      ? structuredClone(resumed.equipment)
      : {}
  // 装備の能力値 (#1234)。partyState は装備を含まない素の値のまま持ち（セーブもこの値）、戦闘に渡す味方とステータスの表示はここで装備を足して作る。
  // 現在 HP / MP だけは絶対値（装備込みの最大値まで回復した値が、素の maxHp / maxMp を超えて残りうる）
  const gearStatsInput = { shop: config.gearShop, magicite: config.magicite, equipment }
  // 魔石 (#1235): 初期装備を入れ、1 人 1 つ・同じ石は 1 人だけの規則をかける
  const magiciteLoaded = restoreMagicite(
    partyState,
    gearStatsInput,
    config.party.map((p) => p.id)
  )
  partyState = magiciteLoaded.party
  for (const w of magiciteLoaded.warnings) console.warn(`[field] resume: ${w}`)
  if (magiciteLoaded.warnings.length > 0)
    setResumeNotice(
      [
        resumeNotice,
        `魔石のセーブの一部を反映できませんでした\n${magiciteLoaded.warnings.join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n')
    )
  // 始めからなら、初期装備の魔石で増えた最大 HP / MP まで満たす (#1235)
  if (!resumed) partyState = fillInitialMagicite(partyState, gearStatsInput)
  /** 装備込みの味方（戦闘を始めるときと同じ値。メニューの `prepare` のパーティ欄・ステータスの値に使う） */
  const equippedParty = (): BattleEntity[] => applyGearStats(partyState, gearStatsInput).party
  let gold = resumed ? resumed.gold : 0
  // プレイ時間・歩数 (#880)。保存対象（rpgSave の playMs / steps。全画面メニューを設定したゲームだけ書く）。
  // プレイ時間は FF 同様メニュー中・戦闘中も進み、歩数は歩いたときだけ増える
  const menuCfg = config.menu
  let stats = initialPlayStats(resumed ?? undefined)
  /** 戦闘の候補窓のカーソル記憶 (#880)。戦闘をまたいで持ち越す（せってい「カーソル = メモリ」のときだけ戦闘へ渡す） */
  const battleCursorMemory = new Map<string, string>()
  /** 制限時間の残り(ms)。null = 時間制限なし（開発用 API `setTimeLimit` で与える） */
  let timeLimitMs: number | null = null
  /** 戦闘中だけ入る。エンジン・候補窓（アイテムの残数）・背景。保存のための読み取り元 */
  let battleRun: {
    engine: BattleEngine
    menu: ReturnType<typeof buildBattleMenu>
    background: string | undefined
    /** 開始時に味方へ足した装備の分 (#1234)。保存・持ち越しのときに引いて素の値へ戻す */
    gearDeltas: Record<string, GearStatDelta>
  } | null = null
  /** 戦闘中のエンジンの味方を、装備を引いた素の値で返す (#1234) */
  const battlePartyWithoutGear = (): BattleEntity[] =>
    battleRun ? removeGearStats(battleRun.engine.getState().party, battleRun.gearDeltas) : []
  /** 実行時の状態からセーブ形式を作る（戦闘中なら戦闘中状態も含む） */
  const snapshotRpgNow = () => {
    let battleState: RpgResolvedBattle | undefined
    if (battleRun && !battleRun.engine.isOver()) {
      const st = battleRun.engine.getState()
      battleState = {
        enemies: structuredClone(st.enemies) as BattleEntity[],
        ...(st.atb
          ? {
              atb: {
                partyGauge: [...st.atb.partyGauge],
                enemyGauge: [...st.atb.enemyGauge],
                queue: [...st.atb.queue],
              },
            }
          : {}),
        ...(st.script
          ? {
              script: {
                id: st.script.id,
                turn: st.script.turn,
                fired: [...st.script.fired],
                joined: [...st.script.joined],
                fled: [...st.script.fled],
              },
            }
          : {}),
        ...(st.enemyMemory ? { enemyMemory: structuredClone(st.enemyMemory) } : {}),
        ...(battleRun.background ? { background: battleRun.background } : {}),
      }
      // 戦闘中に使い切った品 (#1266)。候補に並ぶのは戦闘開始時に持っていた品だけなので、0 のものがそれ
      const usedUp = (battleRun.menu?.items ?? []).filter((it) => it.count === 0).map((it) => it.id)
      if (usedUp.length > 0) battleState.usedUp = usedUp
    }
    const inBattle = battleRun !== null && battleState !== undefined
    const items = inBattle
      ? {
          // たいせつなもの（戦闘の候補窓に出さない）の所持数も落とさない
          ...inventory,
          ...Object.fromEntries(
            (battleRun!.menu?.items ?? []).map((it) => [it.id, (it as BattleItemEntry).count ?? 0])
          ),
        }
      : inventory
    const menuSave = menuRuntime?.saveState()
    return snapshotRpg(
      {
        // 戦闘に出ていない味方（脚本制御の戦闘）も落とさない
        // 装備の分は引いて素の値で書く (#1234。再開の戦闘で二重に足さない)
        party: snapshotParty(partyState, battlePartyWithoutGear(), inBattle),
        inventory: items,
        equipment,
        gold,
        // プレイ時間・歩数は全画面メニュー (#880) を設定したゲームだけ書く（無いゲームのセーブは従来どおり）
        ...(menuCfg ? { playMs: stats.playMs, steps: stats.steps } : {}),
        // せってい・せいとんの並び (#880)（変えていなければキーを足さない）
        ...(menuSave ? { menu: menuSave } : {}),
        // 刀・防具 (#881)。売り物の定義があるゲームだけ書く
        ...(gear ? { gear } : {}),
        field: { sceneId, x: pos.x, y: pos.y, facing, flags: { ...flags } },
        ...(battleState ? { battle: battleState } : {}),
      },
      rpgBase
    )
  }
  /** 戦闘の開始・終了の画面遷移 (sit-by-me#55)。`battle.transition` が none なら使われない。演出中は入力・移動・エンカウントを止める */
  const battleTransition = new FieldBattleTransition(() => app.stage)
  let lastOutcome = '-'
  // ---- NPC・会話 (#841) ----
  /** 会話中の NPC。会話中は歩行入力・ポインタ移動・エンカウント・ワープ・端リンクを止める */
  let talking: NpcRuntime | null = null
  /** トリガー (#1072) や場面移動で動いている脚本のイベント中か（NPC に話しかけていなくても会話と同じに入力を止める） */
  let eventRun = false
  const isTalking = (): boolean => !!talking || eventRun
  /** クリックした NPC へ近づいている最中（着いたら話しかける。キー入力・別の場所のクリックで取り消す） */
  let approach: { id: string; stuckMs: number } | null = null
  const talkState = () =>
    buildTalkState({
      battle: !!battle,
      battleTransitionActive: battleTransition.active,
      talking: isTalking(),
      transition: !!transition,
      warping: !!warpRun,
    })
  /** 歩きの入力を全部捨てる。押しっぱなしの pointer capture も解放する（戦闘・ワープの開始時） */
  const releaseWalkInput = (): void => {
    keys.up = keys.down = keys.left = keys.right = false
    if (activePointerId !== null && canvas.hasPointerCapture(activePointerId))
      canvas.releasePointerCapture(activePointerId)
    activePointerId = null
    pointer = null
    approach = null
    movingMs = 0
  }
  /** 感情吹き出しを出す (#937/#946)。`api.showEmotion` と脚本の `[感情:]`（emotionHost）の共通の入口 */
  const showEmotion = (target: string, kind: string, durationMs?: number): boolean => {
    if (!emotionLayer || battle || battleTransition.active || menuBusy()) return false
    if (!isEmotionTarget(target)) return false
    // 同行者が出ていないときは出せない（見えないまま時間だけ進むのを防ぐ）
    // 仲間はイベントで出ている間だけ (#1269)
    if (
      target.startsWith(EMOTION_MEMBER_PREFIX) &&
      !party.actor(target.slice(EMOTION_MEMBER_PREFIX.length))
    )
      return false
    if (
      target === 'companion' &&
      !isCompanionShown(!!config.assist, !!config.companion, companionAlpha)
    )
      return false
    // NPC はいまのシーンにいるものだけ（別シーンの NPC は頭上の位置が無い）
    if (target.startsWith(EMOTION_NPC_PREFIX)) {
      const id = target.slice(EMOTION_NPC_PREFIX.length)
      if (!currentNpcs().some((n) => n.id === id)) return false
    }
    return emotionLayer.show(target, kind, durationMs)
  }
  // ---- 脚本の [NPC移動:] (#1073) ----
  /** 動いている最中の NPC 移動。毎フレーム tick で進め、着いたら resolve する（tick が止まる間＝メニュー中・戦闘中は止まる）。場面が変わったら全部打ち切る */
  const npcMoves = createNpcMoveQueue<NpcRuntime>()
  /**
   * 目標は背景ピクセル（`@x,y` と同じ）。速さ `speed` は「タイル/秒」だが一枚絵フィールドにタイルは無いので、
   * 1 歩の長さ `encounter.stepDistance`（歩数の刻み）を 1 タイルとして読む（既定 3 × 80px = 240px/秒で、歩行速度に近い）。
   * 0 以下・非有限の速さは警告して既定（3）。いまの場面の NPC を `name`（なければ id）で探す。見つからなければ警告して即完了。
   * マスク・他の人物は見ない（TopDown と同じ）
   */
  const moveNpcTo = (name: string, x: number, y: number, speed: number): Promise<void> => {
    const npc = pickNpcByName(currentNpcs(), name)
    if (!npc) {
      console.warn(`[field] [NPC移動: ${name}] いまの場面に NPC が居ません（読み飛ばします）`)
      return Promise.resolve()
    }
    return npcMoves.start(npc, { x, y }, resolveNpcSpeed(speed) * config.encounter.stepDistance)
  }
  // ---- イベントの仲間 (#1269) ----
  const party = createFieldParty({
    members: config.party.map((m) => ({ id: m.id, name: m.name })),
    leaderId: config.leaderId,
    hasWalk: (id) => partyTex.has(id),
    hero: {
      get x() {
        return pos.x
      },
      set x(x: number) {
        pos = { x, y: pos.y }
      },
      get y() {
        return pos.y
      },
      set y(y: number) {
        pos = { x: pos.x, y }
      },
      get facing() {
        return facing4(facing)
      },
      set facing(f: Facing) {
        // 同じ 4 方向なら斜めの向きを保つ
        if (f !== facing4(facing)) facing = f
      },
    },
    stepPx: config.encounter.stepDistance,
    // 条件付き通行の橙は、通れる状態なら行き先にできる（ワープの到着と同じ）
    snapHero: (p) => snapToWalkable(landingMask(scene, flags), p, 80),
  })
  /** 同行者と同じ人が仲間として出ている間は、同行者の絵を出さない（2 人に見えないように） */
  const companionIsOut = (): boolean =>
    party
      .actors()
      .some(
        (a) =>
          a.name === config.companion?.name ||
          config.partyWalk?.[a.id]?.sprites.down[0] === config.companion?.sprites.down[0]
      )
  // ---- 店 (#1085) ----
  const shopController = createFieldShopController({
    items: config.items,
    getInventory: () => inventory,
    setInventory: (inv) => {
      inventory = inv
    },
    getGold: () => gold,
    setGold: (g) => {
      gold = g
    },
    ...(config.battle.currencyName ? { currencyName: config.battle.currencyName } : {}),
    // `[メニュー]` の無いゲームの `[買い物:]` は読み込み時に取り除いてある（`checkShopCommands`）
    openScreen: (screen) => menuHost?.openShop(screen) ?? Promise.resolve(),
  })
  // `[選択]` (#1069) の画面。開くたびに、いまの場面の大きさに合わせる
  const eventChoice = new EventChoiceLayer(
    () => ({
      parent: app.stage,
      width: app.screen.width,
      height: app.screen.height,
      scaled: true,
      resolution: app.renderer.resolution,
      canvas: app.canvas,
    }),
    // 選択の音はほかの効果音と同じ「こうかおん」の段階 (0..5)
    () => (menuRuntime?.currentSettings.se ?? 4) / 5
  )
  eventChoice.setStyle(config.choiceStyle)
  eventChoice.setAssetBaseUrl(config.assetBaseUrl)
  // 会話の実行器 (#841 段階2)。NpcMove (#1073)・Battle (#1073)・SceneMove (#1072) は下のホストが実行する
  const conversation = new FieldConversation(
    dialogBox,
    new EventRunner(
      dialogBox,
      { moveNpcTo },
      // 戦闘の結果（`script` の結果フラグ・`次=`）: フラグの反映と `次=` の行き先選びは createFieldBattleHost (#1077)
      createFieldBattleHost({
        start: (id) => startEventBattle(id),
        flags,
        setFlag,
        events: scriptEvents,
      }),
      createFieldEmotionHost(
        () => ({
          emotions: emotionSheets ?? {},
          protagonist: config.party.find((m) => m.id === config.leaderId)?.name ?? null,
          protagonistId: config.leaderId ?? null,
          members: party.actors(),
          npcBeforeProtagonist: true,
          companionName: config.companion?.name ?? null,
          npcs: currentNpcs().map((n) => ({ id: n.id, name: n.def.name })),
        }),
        showEmotion
      ),
      { moveScene: (to, x, y, dir, onArrive) => moveSceneFromEvent(to, x, y, dir, onArrive) },
      { openShop: (ids) => shopController.openShop(ids) },
      {
        moveParty: (members) => party.move(members),
        placeParty: (members) => party.place(members),
        mergeParty: () => party.merge(),
        finishParty: () => {
          // 脚本で主人公を動かした先の踏み込みトリガーは、出て入り直すまで起こさない
          const back = party.finish()
          // 合流が終わってから、次の入場イベントの `[仲間配置:]` を置く（先に置いた分は同じフレームで置き直す）
          const after = (): void => {
            if (disposed) return
            party.dropStaged()
            prestage(false)
            if (party.takeHeroMoved())
              insideTriggers = initialInside(pos, config.scenes[sceneId].triggers ?? [])
          }
          if (back) return back.then(after)
          after()
          return null
        },
      },
      {
        checkFlag: (name) => hasOwn(flags, name) && flags[name],
        // 一枚絵フィールドのフラグは真偽値。値はノベルの判定と同じに直す（false 以外は真）
        setFlag: (name, value) => {
          setFlag(name, 'Bool' in value ? value.Bool : true)
        },
        findEvent: (name) => {
          const commands = scriptEvents?.get(name)
          return commands ? filterSupported(name, commands) : undefined
        },
        showChoice: (request) => eventChoice.show(request),
        hideChoice: () => eventChoice.hide(),
      }
    )
  )
  const startTalk = (npc: NpcRuntime): void => {
    if (!canStartTalk(talkState())) return
    releaseWalkInput()
    // お互いに向き合う（主人公の向きは 8 方向なら斜めのまま近い向きへ）
    facing = facingFromVector({ x: npc.x - pos.x, y: npc.y - pos.y }, facing, diagonalWalk)
    npc.facing = facingToward(npc, pos)
    talking = npc
    traceRec('f.talk', { npc: npc.def.id, open: 1 })
    conversation.start(
      npc.def.name,
      npc.def.line,
      resolveNpcCommands(npc.def.scene, scriptEvents, () => {}),
      () => {
        talking = null
        traceRec('f.talk', { npc: npc.def.id, open: 0 })
      }
    )
  }
  /** 会話の送り: 表示中なら全文表示、済んでいれば閉じて歩行へ戻る */
  const advanceTalk = (): void => {
    if (!isTalking()) return
    conversation.advance()
  }
  /** 論理サイズ固定の戦闘 (sit-by-me#52): 16:9 を viewport へ等比 contain し、ツールバー等を隠す（終了・dispose・例外で必ず外す） */
  const contain = new BattleContain({
    body: opts.containHost ?? document.body,
    canvas: app.canvas as HTMLCanvasElement,
    viewport: () => ({ w: window.innerWidth, h: window.innerHeight }),
    onResize: (cb) => {
      window.addEventListener('resize', cb)
      return () => window.removeEventListener('resize', cb)
    },
  })
  const soundPlayer = createFieldSoundPlayer(
    opts.sounds ?? {},
    () => menuRuntime?.currentSettings.se
  )
  const startBattle = (
    enemies: BattleEntity[],
    savedBattle: RpgResolvedBattle | null = null,
    eventBattle?: EventBattle
  ): void => {
    // 演出中（開始・終了とも）の二重エンカウントは無視する
    if (battleTransition.active) return
    traceRec('f.battle', {
      open: 1,
      scene: sceneId,
      enemies: enemies.length,
      resume: !!savedBattle,
    })
    // 歩きの入力を捨てる（戦闘側は戦闘画面が自前で入力を受ける）
    releaseWalkInput()
    emotionLayer?.clear()
    const b = config.battle
    // 候補窓の所持数は持ち越した所持品から（戦闘の終わりに残数を書き戻す）
    const menu = buildBattleMenu({
      ...config,
      party: partyState,
      items: itemsWithCounts(config.items, inventory),
      // 再開した戦闘は、その戦闘中に使い切った品も ×0 で残す (#1266)
      ...(savedBattle?.usedUp ? { usedUp: savedBattle.usedUp } : {}),
      // 装備中の刀のアビリティだけが「わざ」に出る (#881)。売り物の定義が無いゲームは従来どおり
      ...(config.gearShop && gear ? { gear: { shop: config.gearShop, state: gear } } : {}),
      // 装備中の魔石の召喚獣 (#1239)
      ...(config.magicite ? { summoners: { magicite: config.magicite, equipment } } : {}),
      commands: config.battle.commands,
    })
    const bg = resumeBackground(
      savedBattle,
      resolveBattleBackground(config.scenes[sceneId], b.background)
    )
    const open = (): void => {
      // 装備の能力値を足した味方 (#1234)。脚本制御の戦闘の途中参戦の味方にも同じく足す
      const start = applyGearStats(eventBattle ? eventBattle.party : partyState, gearStatsInput)
      const gearDeltas = { ...start.deltas }
      let script = eventBattle?.script
      if (script?.joiners) {
        const joiners: Record<string, BattleEntity> = {}
        for (const [key, member] of Object.entries(script.joiners)) {
          const r = applyGearStats([member], gearStatsInput)
          safeAssign(joiners, key, r.party[0])
          // 初期編成にすでにいる id の分は上書きしない（戦闘後の書き戻しは初期編成の足した分で戻す）
          for (const [id, d] of Object.entries(r.deltas))
            if (!hasOwn(gearDeltas, id)) safeAssign(gearDeltas, id, d)
        }
        script = { ...script, joiners }
      }
      const engine = new BattleEngine(
        start.party,
        enemies.map((e) => ({ ...e })),
        {
          // 戦利品のログに id でなく表示名を出す (#1126)
          itemNames: itemNamesFromConfig(config.items),
          ...resumeBattleEngineOptions(
            buildBattleEngineOptions(
              b,
              config.statuses,
              // せってい (#880): ATB の戦闘だけに バトルモード・バトルスピード が効く
              menuRuntime
                ? (() => {
                    const a = applySettings(menuRuntime.currentSettings, {
                      dialogMs: dialogDefaultMs,
                      atbMode: b.atb?.mode,
                    }).atb
                    return a ? { atbMode: a.mode, atbSpeed: a.speed } : undefined
                  })()
                : undefined
            ),
            savedBattle
          ),
          // 敵の行動の特技 (#1152)
          ...enemySkillOptions(config.skills, config.monsterSkills),
          // 脚本制御の戦闘 (#1073)。普通の戦闘は script を渡さない（従来どおり）
          ...(script ? { script } : {}),
        }
      )
      battleRun = { engine, menu, background: bg, gearDeltas }
      world.visible = false
      fade.visible = false
      app.renderer.resize(b.width, b.height)
      syncTiltShiftArea()
      // 論理サイズ固定 (sit-by-me#52): 16:9 を viewport の高さにも収める（等比 contain・crop しない）
      contain.enter(b.logicalSize ? { w: b.width, h: b.height } : null)
      try {
        battle = new BattleScreen(engine, b.width, b.height, {
          // 候補窓 (#890) は戦闘ごとに複製して渡す（BattleScreen がアイテムの count を書き換えるため）
          // 勝利リザルトのレベルアップ表示 (#206)。経験値表を持つ味方がいるときだけ
          ...(Object.keys(config.levelUp).length > 0 ? { levelUp: config.levelUp } : {}),
          ...buildBattleScreenOptions(b, {
            background: bg,
            menu,
            renderResolution: app.renderer.resolution,
            ...(config.ui ? { uiImages: config.ui } : {}),
            // せってい「カーソル = メモリ」(#880): 前回選んだ行を戦闘をまたいで覚える
            ...(menuRuntime &&
            applySettings(menuRuntime.currentSettings, { dialogMs: dialogDefaultMs }).cursorMemory
              ? { cursorMemory: battleCursorMemory }
              : {}),
          }),
          onSound: soundPlayer.play,
          onSummonCue: (cue) => soundPlayer.playUrl(cue.se),
          onClose: (outcome, result) => {
            lastOutcome = outcome
            carryOverBattle(outcome, result.gold, result.items, result.exp, {
              partial: !!eventBattle,
            })
            // 終了も黒を経由して戻る（none なら即 endBattle）。演出中は battle を tick しない
            endBattleWithTransition({
              mode: b.transition,
              player: battleTransition,
              width: b.width,
              height: b.height,
              outcome,
              close: () => {
                endBattle()
                // 脚本のイベントは、フィールドへ戻ってから続きを始める (#1073)
                eventBattle?.onResult(result)
              },
            })
          },
        })
        app.stage.addChild(battle)
      } catch (e) {
        battle = null
        battleRun = null
        contain.leave()
        // 結果を待っているイベントを止めたままにしない
        eventBattle?.onResult(null)
        throw e
      }
    }
    // 保存された戦闘中から再開するときは開始音も遷移も省く
    soundPlayer.battleStart(!!savedBattle)
    if (savedBattle) {
      open()
      return
    }
    // 開始の演出: 操作キャラ付近へ 2 段ズームして暗転 → 戦闘画面
    beginBattleWithTransition({
      mode: b.transition,
      player: battleTransition,
      width: scene.mask.width,
      height: scene.mask.height,
      focus: () => ({ x: world.x + pos.x, y: world.y + pos.y - player.height / 2 }),
      open,
    })
  }
  /**
   * 戦闘の結果を持ち越す (#1021)。所持品の残数・所持金・味方の HP/MP/状態異常を書き戻す。
   * 敗北では味方を戦闘前に戻す（全滅のまま次の戦闘へ進めなくなるのを防ぐ。所持品・所持金は戻さない）。
   * 勝利では経験値を生存者へ等分し、レベルアップを反映する (#206)
   */
  const carryOverBattle = (
    outcome: string,
    earnedGold: number,
    loot: ReadonlyArray<{ itemId: string; count: number }>,
    exp: number,
    { partial = false }: { partial?: boolean } = {}
  ): void => {
    const run = battleRun
    if (!run) return
    const next = carryOverBattleResult({
      outcome,
      earnedGold,
      menuItems: run.menu?.items ?? [],
      loot,
      // 装備の分を引いた素の値で書き戻す (#1234。戦闘ごとに加算が積み上がらない。HP の減り・成長・状態は残る)
      partyAfter: removeGearStats(run.engine.getState().party, run.gearDeltas),
      before: { inventory, gold, party: partyState },
      // 勝利の経験値は生存者へ等分してレベルアップ (#206)。リザルトの表示と同じ関数。
      // 成長は装備込みの味方に対して行い素の値へ戻す（素の最大値で切り詰めて装備の HP / MP を失わない、#1234）。敗北は戦闘前の素の値のままで grow を通らない
      exp,
      grow: growWithGear(growPartyByExp(config.levelUp), gearStatsInput),
    })
    inventory = next.inventory
    gold = next.gold
    // 脚本制御の戦闘は一部の味方だけが出る (#1073)。出なかった味方は戦闘前のまま残す
    partyState = partial ? mergePartyById(partyState, next.party) : next.party
  }
  /** 戦闘中のセーブから脚本制御の戦闘を再開する間だけ入る (#1233)。最初の `startEventBattle(id)` が 1 回だけ使って消す */
  let pendingResume: PendingScriptedResume | null = null
  /**
   * 脚本の `[戦闘: id]` (#1073)。`[戦闘 id]` の宣言から組んだ戦闘を始め、フィールドへ戻ったら戦闘の結果（`script` に結果フラグ・`次=`）で解決する。
   * 始められなかった（宣言が無い・敵が組めない・すでに戦闘中や演出中）は警告して null で解決する（イベントは続きへ進む）。
   * dispose 後は結果で resolve しない（実行器が destroy で世代を進めるので、古い続きは動かない＝意図どおり）
   */
  const startEventBattle = (id: string): Promise<BattleResult | null> => {
    // 再開用の保留は結果にかかわらず必ずここで消す（1 回だけ使う）
    const resume = pendingResume
    pendingResume = null
    // 再開: 脚本・初期編成は通常の経路と同じ setup から、敵・味方の値・ATB・脚本の進行・背景はセーブから戻す。
    // id が一致しなければ捨てて通常の経路へ
    const resumed = planScriptedResumeStart(resume, id, partyState)
    let enemies: BattleEntity[]
    let saved: RpgResolvedBattle | null
    let party: BattleEntity[]
    let script: BattleScriptOptions
    if (resumed) {
      ;({ enemies, saved, party, script } = resumed)
    } else {
      const plan = planEventBattle({
        id,
        battleScripts,
        busy: !!battle || !!battleRun || battleTransition.active,
        monsters: config.monsters,
        party: partyState,
        layout: config.battle.layout,
        rng: Math.random,
      })
      if (plan.kind === 'skip') return Promise.resolve(null)
      enemies = plan.setup.enemies
      saved = null
      party = plan.setup.party
      script = plan.setup.script
    }
    return new Promise((resolve) => {
      // 正常終了の経路と例外の経路の両方から呼ばれうるので、必ず 1 回だけ
      const done = once(resolve)
      try {
        startBattle(enemies, saved, { party, script, onResult: done })
      } catch (e) {
        console.warn(`[field] 戦闘 '${id}' を${resumed ? '再開' : '始め'}られない`, e)
        done(null)
      }
    })
  }
  const endBattle = (): void => {
    battleRun = null
    if (battle) traceRec('f.battle', { open: 0, scene: sceneId })
    if (!battle) return
    app.stage.removeChild(battle)
    battle.destroy({ children: true })
    battle = null
    // 同じシーン・同じ位置に戻る（pos / facing / sceneId は戦闘中ずっと保持している）
    // contain を先に外す（付ける前に保存した canvas の寸法＝戦闘サイズへ戻る。直後の resize でフィールドの大きさに上書きされる）
    contain.leave()
    app.renderer.resize(scene.mask.width, scene.mask.height)
    syncTiltShiftArea()
    battleTransition.resize(scene.mask.width, scene.mask.height)
    applyDialogMetrics(scene.mask.width, scene.mask.height)
    world.visible = true
    fade.visible = true
    encState = afterBattleState()
  }
  /** 揺れ・景色の流れの時計（戦闘中は進まない） */
  let clockMs = 0
  let transition: {
    phase: 'out' | 'in'
    t: number
    link?: FieldLink
    next?: Promise<LoadedScene>
  } | null = null

  // ---- ワープ (#864) ----
  interface WarpRun {
    warp: FieldWarp
    t: number
    next: Promise<LoadedScene>
    /** 読み込めたシーン（out が終わるまでに届いていなければ、届くまで out の終端で待つ） */
    ready: LoadedScene | null
    switched: boolean
    /** ワープが終わった（到着して暗転が明けた、または中止した）とき。脚本の `[場面移動:]` (#1072) が待つ */
    onEnd?: () => void
    /** 移動先へ切り替えた直後（暗転が明ける前）(#1269) */
    onArrive?: () => void
  }
  let warpRun: WarpRun | null = null
  /** ワープを中止して元のシーンへ戻す（覆いの色も黒に戻す。flash の白が端リンクのフェードに残らないように） */
  const abortWarp = (): void => {
    const ended = warpRun
    warpRun = null
    fade.alpha = 0
    fade.tint = 0x000000
    ended?.onEnd?.()
  }
  /** ワープを始める。始められたら true（戦闘・遷移・別のワープの最中と、未知の id は false） */
  const startWarp = (id: string): boolean => {
    if (!canStartWarp(talkState()) || menuBusy()) return false
    if (!hasOwn(config.warps, id)) {
      console.warn(`[field] 未知のワープ id: ${id}`)
      return false
    }
    traceRec('f.warp', { id })
    beginWarpRun(config.warps[id])
    return true
  }
  /** ワープの実行を始める（始められるかの判定は呼び出し側）。`startWarp` と脚本の `[場面移動:]` の共通部 */
  const beginWarpRun = (warp: FieldWarp, onEnd?: () => void, onArrive?: () => void): void => {
    const run: WarpRun = {
      warp,
      t: 0,
      // 読み込みが終わらなくても暗転のまま待ち続けない（WARP_LOAD_TIMEOUT_MS で中止）
      next: withTimeout(
        ensureScene(warp.to),
        WARP_LOAD_TIMEOUT_MS,
        `読み込みが ${WARP_LOAD_TIMEOUT_MS / 1000} 秒以内に終わりませんでした`
      ),
      ready: null,
      switched: false,
      onEnd,
      onArrive,
    }
    run.next.then(
      (s) => {
        run.ready = s
      },
      (e) => {
        if (disposed) return
        // 読み込み失敗・タイムアウト: 元のシーンへ戻す
        if (warpRun === run) abortWarp()
        showError(`ワープ先の読み込みに失敗しました\n${e instanceof Error ? e.message : String(e)}`)
      }
    )
    fade.tint = WARP_COLOR[warp.effect]
    releaseWalkInput()
    warpRun = run
  }
  /**
   * 脚本の `[場面移動: 場面ID @x,y 向き=]` (#1072)。ワープ（フェード）と同じ演出・同じ到着処理で別の場面へ移り、明けたら resolve する。
   * 行き先の場面が無い・`@x,y` が無い・すでにワープ中は、警告して移動せず resolve（イベントは続く）
   */
  const moveSceneFromEvent = (
    to: string,
    x?: number,
    y?: number,
    dir?: Direction,
    onArrive?: () => void
  ): Promise<void> => {
    if (!hasOwn(config.scenes, to)) {
      console.warn(`[field] [場面移動: ${to}] の場面がありません（移動しません）`)
      return Promise.resolve()
    }
    if (x === undefined || y === undefined) {
      console.warn(`[field] [場面移動: ${to}] に @x,y がありません（移動しません）`)
      return Promise.resolve()
    }
    if (warpRun) {
      console.warn(`[field] [場面移動: ${to}] はワープ中のため移動しません`)
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
      beginWarpRun(
        {
          id: `場面移動:${to}`,
          to,
          at: { x, y },
          ...(dir ? { facing: dir.toLowerCase() as Facing } : {}),
          effect: 'fade',
          timing: { ...WARP_DEFAULTS.fade },
        },
        resolve,
        onArrive
      )
    })
  }
  const tickWarp = (dt: number): void => {
    const run = warpRun
    if (!run) return
    const timing = run.warp.timing
    run.t += dt
    // 覆い切ったところで、遷移先が読めるまで待つ
    if (!run.switched && run.t >= timing.outMs) {
      if (!run.ready) run.t = timing.outMs
      else {
        const dst = run.ready
        warnOrangeShifted(
          `ワープ ${run.warp.id} の at`,
          dst,
          run.warp.at,
          config.assist ? evalAssist(config.assist, flags).passable : false
        )
        const landing = snapToWalkable(landingMask(dst, flags), run.warp.at, 80)
        if (!landing) {
          showError(
            `ワープ先 ${run.warp.id} の at (${run.warp.at.x}, ${run.warp.at.y}) の近くに歩ける点がありません。ワープを中止しました`
          )
          abortWarp()
          return
        }
        sceneId = dst.id
        emotionLayer?.clearNpcs() // NPC の吹き出しはシーンごと（同 id の別シーンの NPC に乗り移らない）
        applyScene(dst)
        fade.tint = WARP_COLOR[run.warp.effect]
        pos = landing
        if (run.warp.facing) facing = run.warp.facing
        disarmed = null
        movingMs = 0
        run.switched = true
        showError(null)
        run.onArrive?.()
        prestage(isTalking())
      }
    }
    const smp = sampleWarp(timing, run.t)
    fade.alpha = smp.alpha
    if (smp.phase === 'done' && run.switched) {
      warpRun = null
      fade.alpha = 0
      fade.tint = 0x000000
      run.onEnd?.()
    }
  }

  // ---- 脚本のトリガー (#1072) ----
  // 場面に入ったとき（auto）と、足元が円に入ったとき（踏み込み）に、脚本の `[イベント]` を会話と同じ実行器で走らせる。
  // 実行中は会話中と同じに歩行・エンカウント・端リンク・ワープを止める。複数が重なったら順に 1 つずつ走らせる
  /** 場面に入った直後の auto を、歩行に戻ったところで 1 回起こす印（暗転が明けてから起こすため） */
  let pendingAuto = false
  /** これから走らせるトリガー（先頭から 1 つずつ）。key は once の記録用 */
  const triggerQueue: FiredTrigger[] = []
  /** 足元がいま円の中にあるトリガー（いまの場面の `triggers` の添字）。入った瞬間の 1 回だけ起こすため */
  let insideTriggers: Set<number> = new Set()
  /** once のトリガーを起こし済みか（`<場面>#<添字>`）。メモリ上だけで、セーブには入らない */
  const onceFired = new Set<string>()
  /** セーブから再開した直後の最初の場面だけ、auto を起こさない（判定は triggerRuntime.autoTriggers）。セーブの `field.fireAuto` があれば起こす (#1155) */
  let resumedStart = resumedAutoSuppressed
  const pumpTriggers = (): void => {
    // conversation.active も見る: start() は active のとき黙って戻り、onEnd が呼ばれず eventRun が戻らなくなるため
    if (isTalking() || conversation.active) return
    if (pendingAuto) {
      pendingAuto = false
      triggerQueue.push(
        ...autoTriggers({
          sceneId,
          triggers: config.scenes[sceneId].triggers ?? [],
          onceFired,
          resumedStart,
        })
      )
      resumedStart = false
    }
    while (triggerQueue.length > 0) {
      const t = triggerQueue.shift()!
      const commands = resolveTriggerCommands(t.event, scriptEvents, (m) => console.warn(m))
      if (!commands) continue
      if (t.once) onceFired.add(t.key)
      releaseWalkInput()
      eventRun = true
      traceRec('f.event', { id: t.event, open: 1, ...(t.auto ? { auto: 1 } : {}) })
      try {
        conversation.start(t.event, '', commands, () => {
          eventRun = false
          traceRec('f.event', { id: t.event, open: 0, ...(t.auto ? { auto: 1 } : {}) })
        })
      } catch (e) {
        // 実行器が例外を投げても入力を止めたままにしない。running が残らないよう実行器ごと捨てる
        conversation.destroy()
        eventRun = false
        console.warn(`[field] トリガーの [イベント ${t.event}] で例外`, e)
      }
      return
    }
  }
  /** 足元が円に入ったトリガーを待ち行列へ入れる（判定は triggerRuntime.stepTriggers） */
  const detectStepTriggers = (): void => {
    const r = stepTriggers({
      sceneId,
      pos,
      triggers: config.scenes[sceneId].triggers ?? [],
      inside: insideTriggers,
      onceFired,
    })
    insideTriggers = r.inside
    triggerQueue.push(...r.fired)
  }

  /**
   * 場面転換型のイベント (#1269): 次に走る入場イベントが `[仲間配置:]` で始まるなら先に置く（暗転が明ける前に見えるように）。
   * イベントの実行でもう一度置いても同じ位置。`running` = いまのイベントが実行中なら、そのイベントが出している人と
   * 主人公は動かさない（そのイベントの終わりに呼び直して置く）
   */
  const prestage = (running: boolean): void => {
    const next = [
      ...triggerQueue,
      ...(pendingAuto
        ? autoTriggers({
            sceneId,
            triggers: config.scenes[sceneId].triggers ?? [],
            onceFired,
            resumedStart,
          })
        : []),
    ]
    const leader = config.party.find((m) => m.id === config.leaderId)
    const busy = new Set([
      PARTY_HERO_NAME,
      ...(leader ? [leader.id, leader.name] : []),
      ...party.actors().flatMap((a) => [a.id, a.name]),
    ])
    for (const t of next) {
      const commands = resolveTriggerCommands(t.event, scriptEvents, () => {})
      if (!commands) continue
      for (const c of leadingPartyPlaces(commands, flags, !running)) {
        if (running)
          party.place(
            c.members.filter((m) => !busy.has(m.name)),
            true
          )
        else party.place(c.members)
      }
      return
    }
  }

  /** NPC の置き場所を警告済みのシーン（入るたびに繰り返さない） */
  const npcChecked = new Set<string>()
  // 場面のまわりの先読み (#1241)。場面に入るたび（起動・端の出口・ワープ）、その場面のエンカウントの戦闘の絵 → 隣の場面 → 隣のエンカウントの絵の順に読む
  const fieldPreloader = createFieldPreloader({
    battleUrls: (sid) => {
      const groups = sceneEncounterGroups(config.scenes[sid])
      return groups.length > 0 ? battlePreloadUrls(sid, groups, partyState) : []
    },
    loadImage: (u) => Assets.load(u),
    loadScene: ensureScene,
    neighbors: (sid) => neighborSceneIds(config.scenes, sid),
    warn: (m) => console.warn(m),
  })
  const applyScene = (s: LoadedScene): void => {
    scene = s
    void fieldPreloader.around(s.id)
    traceRec('f.scene', { id: s.id, x: Math.round(pos.x), y: Math.round(pos.y) })
    // 場面が変わったら進行中の NPC 移動は打ち切る（resolve してイベントを止めたままにしない）
    npcMoves.clear()
    // イベントの仲間は前の場面の座標なので消す (#1269)
    party.clear()
    // 場面に入った: auto のトリガーを起こす印を立て、踏み込みの「円の中」を空にする (#1072)
    pendingAuto = true
    insideTriggers = new Set()
    triggerQueue.length = 0
    // 同行者の表示とラッチはシーンをまたいで持ち越さない（ワープ・端リンクの暗転明けに残さない）
    companionAlpha = 0
    assistRt = INITIAL_ASSIST_RUNTIME
    bgSprite.texture = s.background
    overlaySprite.texture = s.overlay
    foregroundSprite.texture = s.foreground?.texture ?? Texture.EMPTY
    foregroundSprite.visible = s.foreground !== null
    // 景色: 画像の高さのまま横にタイル。高さは画像 1 枚分（y から下はなし）
    const sc = config.scenes[s.id]
    scrollSprite.visible = s.scroll !== null && !!sc.scroll
    if (s.scroll && sc.scroll) {
      scrollSprite.texture = s.scroll
      scrollSprite.width = s.mask.width
      scrollSprite.height = s.scroll.height
      scrollSprite.y = sc.scroll.y
    }
    if (app.renderer.width !== s.mask.width || app.renderer.height !== s.mask.height)
      app.renderer.resize(s.mask.width, s.mask.height)
    syncTiltShiftArea()
    applyDialogMetrics(s.mask.width, s.mask.height)
    // NPC はそのシーンの分だけ出す（クリックで近づく途中の取り消しも）
    approach = null
    if (!npcChecked.has(s.id)) {
      npcChecked.add(s.id)
      for (const w of npcPlacementWarnings(s.mask, sceneNpcs.get(s.id) ?? [], s.id))
        console.warn(`[field] ${w}`)
    }
    for (const [sid, list] of sceneNpcs)
      for (const n of list) {
        n.sprite.visible = sid === s.id
        if (n.stand && sid !== s.id) n.stand.display.visible = false
      }
    // 白で塗って tint で色を切り替える（暗転=黒・ワープの flash=白）
    fade.clear().rect(0, 0, s.mask.width, s.mask.height).fill(0xffffff)
    fade.tint = 0x000000
  }
  applyScene(scene)
  prestage(false)
  // セーブから再開した直後は、再開地点がすでに円の中でも踏み込みを起こさない（auto の抑止と揃える。出て入り直すと起こる） (#1072)
  if (resumed) insideTriggers = initialInside(pos, config.scenes[sceneId].triggers ?? [])
  fade.alpha = 0

  // ---- 入力 ----
  // ---- 全画面メニュー (#880)。設定に `menu` があるときだけ。無ければ何も足さない（従来どおり） ----
  // 開閉・≡ ボタン・キー振り分け・入力の遮断は game/fieldMenuHost.ts（狭い依存だけを受ける。ここは実物を渡す配線）
  const menuButton = new Graphics()
  menuButton.visible = false
  menuButton.eventMode = 'none'
  const slotSummary = (d: { sceneName: string | null; savedAt: string } | null): string | null =>
    d ? `${d.sceneName ?? '-'}  ${new Date(d.savedAt).toLocaleString('ja-JP')}` : null
  const partyTextures = new Map<string, Promise<Texture | null>>()
  const partyTexture = (url: string | undefined): Promise<Texture | null> => {
    if (!url) return Promise.resolve(null)
    let p = partyTextures.get(url)
    if (!p) {
      p = loadBitmap(url)
        .then((b) => Texture.from(b))
        .catch(() => null)
      partyTextures.set(url, p)
    }
    return p
  }
  const menuInfo = () => ({
    place: menuCfg ? placeNameOf(menuCfg, sceneId) : sceneId,
    gold,
    playMs: stats.playMs,
    steps: stats.steps,
  })
  // どうぐ・まほう・せいとん・せってい (#880)。持ち物の正本はここ（partyState / inventory）で、メニューは読んで書き戻すだけ
  // 会話窓の既定（ゲーム設定を反映した、メニューが何も変える前の値）。最初に 1 回だけ捕捉する（変更済みの値から倍率を掛けると積み重なる）
  const dialogDefaultMs = dialogBox.getMsPerChar()
  const applyMenuSettings = (s: Readonly<Record<string, number>>): void => {
    dialogBox.setMsPerChar(
      applySettings(s, { dialogMs: dialogDefaultMs, atbMode: config.battle.atb?.mode })
        .dialogMsPerChar
    )
  }
  const menuRuntime = menuCfg
    ? new FieldMenuRuntime(
        {
          menu: menuCfg,
          items: config.items,
          spells: config.spells,
          levelUp: config.levelUp,
          skills: config.skills,
          ...(config.battle.atb ? { atb: config.battle.atb } : {}),
          bgm: false,
          se: () => Object.keys(opts.sounds ?? {}).length > 0,
          getParty: () => partyState,
          // どうぐ・まほうの判定と効果・ステータスは装備込みの味方で行い、結果は素の値へ戻して partyState に書く (#1234)
          gearStats: () => gearStatsInput,
          setParty: (p) => {
            partyState = p
          },
          getInventory: () => inventory,
          setInventory: (inv) => {
            inventory = inv
          },
          getEquipment: () => equipment,
          // アプリストア・そうび (#881)。売り物の定義があるゲームだけ（購入・持ち替えの結果は gear・gold・equipment の正本へ戻す）
          ...(config.gearShop && gear
            ? {
                gear: {
                  cfg: config.gearShop,
                  getState: () => gear as GearState,
                  setState: (s: GearState) => {
                    gear = s
                  },
                  getGold: () => gold,
                  setGold: (g: number) => {
                    gold = g
                  },
                  getFlags: () => flags,
                  setEquipment: (member: string, list: string[]) => {
                    safeAssign(equipment, member, list)
                    // 外して最大値が下がったら、現在 HP / MP を新しい装備込みの最大値まで切り詰める (#1234)
                    partyState = clampToGear(partyState, gearStatsInput)
                  },
                  ...(config.battle.currencyName
                    ? { currencyName: config.battle.currencyName }
                    : {}),
                },
              }
            : {}),
          // ませき (#1235)。`[魔石]` があるゲームだけ
          ...(config.magicite
            ? {
                magicite: {
                  def: config.magicite,
                  setEquipment: (member: string, list: string[]) => {
                    safeAssign(equipment, member, list)
                    partyState = clampToGear(partyState, gearStatsInput)
                  },
                },
              }
            : {}),
          onSettingsChanged: applyMenuSettings,
        },
        resumed?.menu
      )
    : null
  if (menuRuntime) applyMenuSettings(menuRuntime.currentSettings)
  const menuScreen = menuCfg
    ? new FieldMenuScreen({
        width: app.screen.width,
        height: app.screen.height,
        acrylic: config.spriteStyle === 'acrylic',
        acrylicParams,
        useMessage: !config.menuUseMessageOff,
        ...(config.menuStatusLayout ? { statusLayout: config.menuStatusLayout } : {}),
        ...(config.menuExp ? { exp: true } : {}),
        transition: menuCfg.transition,
        onClose: () => menuHost?.onScreenClosed(),
        onUse: (req) => shopController.use(req) ?? menuRuntime?.use(req) ?? null,
        onSort: () => menuRuntime?.sort() ?? null,
        onSetting: (key, value) => menuRuntime?.setSetting(key, value),
        onLoad: (slot) => {
          traceRec('f.load', { slot })
          opts.onLoadRequest?.(slot)
        },
        onSave: (slot) => {
          const ok = api.saveRpg(slot)
          if (!ok) return null
          const data = new SaveManager(docKey).listSlots()[slot] ?? null
          const label = slotSummary(data)
          return label === null ? null : { label, loadable: isLoadableSlot(data, slot, config) }
        },
      })
    : null
  if (menuScreen) app.stage.addChild(menuButton, menuScreen)
  const faceOf = () => ({
    w: app.screen.width,
    h: app.screen.height,
    cssScale: canvas.getBoundingClientRect().width / app.screen.width,
  })
  const menuHost =
    menuScreen && menuCfg
      ? new FieldMenuHost({
          screen: menuScreen,
          config: menuCfg,
          face: faceOf,
          fieldState: () => ({
            battle: !!battle,
            battleTransition: battleTransition.active,
            talking: isTalking(),
            transition: !!transition,
            warp: !!warpRun,
          }),
          prepare: async () => {
            releaseWalkInput()
            approach = null
            emotionLayer?.clear()
            // 文字の幅の計測（OffscreenCanvas）と描画（ページの lang=ja を受ける canvas）が、未ロードの総称フォント（sans-serif）だと
            // 食い違って情報帯の末尾が切れるので、メニューの文字フォントを先に読む。失敗（オフライン）は握る（従来の表示のまま）
            // 上限つき（応答が返らない回線でメニューが開かなくならないよう、超えたら従来の表示で開く）。
            // 固定の見本に、そのとき出す情報帯の字（現在地名・通貨名・数字記号）を足して、字の分割ファイルまで読む
            const bandText = formatInfoBand(menuInfo()) + (config.battle.currencyName ?? '')
            await loadMenuFont(
              {
                ensure: ensureFontLoaded,
                load: (font, text) => document.fonts?.load(font, text) ?? Promise.resolve(),
              },
              MENU_FONT_FAMILY,
              MENU_FONT_SAMPLE,
              bandText
            )
            const party: FieldMenuPartyView[] = await Promise.all(
              // ステータスは装備込みの値（戦闘の実値と同じ。#1234）
              equippedParty().map(async (p) => ({
                id: p.id,
                name: p.name,
                hp: p.hp,
                maxHp: p.maxHp,
                mp: p.mp,
                maxMp: p.maxMp,
                atk: p.atk,
                def: p.def,
                agi: p.agi,
                ...(p.level !== undefined ? { level: p.level } : {}),
                // 経験値の表示 (#1186)。キーが on で、経験値表を持つ人物だけ
                ...(config.menuExp ? menuExpField(p, config.levelUp[p.id]) : {}),
                texture: await partyTexture(menuPortraitUrl(p)),
              }))
            )
            const saved = new SaveManager(docKey).listSlots()
            // アプリストアの品の画像（読めなければ null = 文字だけ）。同じ URL は 1 回だけ読む。
            // 手のカーソルの画像 (#1067。読めなければ null = 従来のドット手) も並列に待つ
            const images: Record<string, Texture | null> = {}
            const hand: { tex: Texture | null } = { tex: null }
            // 上限つき・共有（応答が返らない画像で開かなくならないよう、超えたら読めた分だけで開く）
            await waitUpTo(
              Promise.all([
                ...(config.gearShop?.entries ?? []).map(async (e) => {
                  if (e.image !== undefined)
                    safeAssign(images, e.image, await partyTexture(e.image))
                }),
                loadUiTexture(config.ui?.handImage, '手のカーソル').then((t) => {
                  hand.tex = t
                }),
              ]),
              MENU_IMAGE_TIMEOUT_MS
            )
            return {
              party,
              images,
              handTexture: hand.tex,
              slots: Array.from({ length: SAVE_SLOT_COUNT }, (_, i) =>
                slotSummary(saved[i] ?? null)
              ),
              slotLoadable: Array.from({ length: SAVE_SLOT_COUNT }, (_, i) =>
                isLoadableSlot(saved[i] ?? null, i, config)
              ),
            }
          },
          info: menuInfo,
          ...(menuRuntime
            ? { items: () => menuRuntime.items(), settings: () => menuRuntime.currentSettings }
            : {}),
          timed: () => timeLimitMs !== null,
          enterView: (f) => {
            fieldComposite.visible = false
            fade.visible = false
            contain.enter({ w: f.w, h: f.h })
          },
          leaveView: () => {
            contain.leave()
            fieldComposite.visible = true
            fade.visible = true
          },
          drawButton: (r) => {
            menuButton.visible = r !== null
            if (r) drawMenuButton(menuButton, r)
          },
          disposed: () => disposed,
        })
      : null
  /** メニューが開き始めてから閉じ切るまで。この間フィールドは入力を受けず、時間も進めない（dev API も同様） */
  const menuBusy = (): boolean => !!menuHost?.busy
  /** 文字入力にフォーカスがあるか。メニューを開くキーがこれを奪わないようにする */
  const onMenuKey = (ev: KeyboardEvent): void => {
    if (!menuHost) return
    const r = menuHost.onKeyDown(ev, isTypingFocus())
    if (r.handled) ev.preventDefault()
    if (r.stop) ev.stopImmediatePropagation()
  }
  /** pointerdown の始まり（window の capture）。Pixi がメニューを閉じる前に「塞がれていたか」を記録する */
  const onPointerBegin = (): void => menuHost?.beginPointer()
  const onMenuContext = (ev: Event): void => {
    if (menuHost?.onContextMenu()) ev.preventDefault()
  }

  const keys: DirectionKeys = { up: false, down: false, left: false, right: false }
  const KEYMAP: Record<string, keyof DirectionKeys> = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
  }
  const onKey = (down: boolean) => (ev: KeyboardEvent) => {
    const k = KEYMAP[ev.code]
    if (battle || battleTransition.active || !k || ev.ctrlKey || ev.altKey || ev.metaKey) return
    if (menuBusy()) return
    ev.preventDefault()
    // 会話中は歩きの入力を受けない（離すほうは受ける）
    if (down && !acceptsWalkInput({ battle: false, talking: isTalking() })) return
    if (down) approach = null
    keys[k] = down
  }
  /** 文字入力（text 系 input・textarea・select）にフォーカスがあるか。checkbox / radio / button 以外の input は text 扱い（安全側） */
  const isTypingFocus = (): boolean => {
    const a = document.activeElement
    return (
      a instanceof HTMLTextAreaElement ||
      a instanceof HTMLSelectElement ||
      (a instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(a.type))
    )
  }
  /** 決定キー (Space / Enter / Z): 向いた方向の近傍 NPC に話しかける。会話中は送る・閉じる */
  const onTalkKey = (ev: KeyboardEvent): void => {
    if (menuBusy()) return
    // 文字入力（text 系 input・textarea・select）にフォーカスがあるときは、そちらの操作を邪魔しない。
    // checkbox / radio / button 以外の input（range・color・file・submit 等も含む）は text 扱い＝安全側で無視する
    const a = document.activeElement
    const typing = isTypingFocus()
    // 選択肢を出している間 (#1069) は、キーは選択肢だけが受ける（Z は決定）
    if (eventChoice.active) {
      if (typing || ev.ctrlKey || ev.altKey || ev.metaKey) return
      if (a instanceof HTMLElement && a !== document.body) a.blur()
      eventChoice.handleKey(ev, ev.code === 'KeyZ' ? 'Enter' : ev.key)
      return
    }
    const d = decideTalkKey({
      code: ev.code,
      ctrl: ev.ctrlKey,
      alt: ev.altKey,
      meta: ev.metaKey,
      repeat: ev.repeat,
      focus: typing ? 'text' : 'other',
      state: talkState(),
      npcs: currentNpcs(),
      pos,
      facing,
    })
    // 何も起きない決定キー（npcs 無し・向いた先に NPC がいない）は、フォーカスも既定動作も一切触らない
    if (d.action === 'ignore') return
    // 話しかけの成立・会話中だけ、ツールバーのボタン等のフォーカスを外して決定キーをゲームへ渡す（Space で二重に押されないように）
    if (a instanceof HTMLElement && a !== document.body) a.blur()
    ev.preventDefault()
    if (d.action === 'advance') advanceTalk()
    else if (d.action === 'start') {
      const npc = currentNpcs().find((n) => n.id === d.npcId)
      if (npc) startTalk(npc)
    }
  }
  const onKeyDown = onKey(true)
  const onKeyUp = onKey(false)
  const onBlur = () => {
    keys.up = keys.down = keys.left = keys.right = false
    pointer = null
    activePointerId = null
    approach = null
  }
  window.addEventListener('keydown', onMenuKey)
  window.addEventListener('pointerdown', onPointerBegin, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('keydown', onTalkKey)
  window.addEventListener('blur', onBlur)

  let pointer: Vec | null = null
  let activePointerId: number | null = null
  let disposed = false
  const canvas = app.canvas as HTMLCanvasElement
  const toScene = (ev: PointerEvent): Vec => {
    const r = canvas.getBoundingClientRect()
    return {
      x: ((ev.clientX - r.left) / r.width) * scene.mask.width,
      y: ((ev.clientY - r.top) / r.height) * scene.mask.height,
    }
  }
  /** 各 NPC の表示矩形（クリックの当たり。背景ピクセル） */
  const npcRects = (): NpcRect[] =>
    currentNpcs().map((n) => {
      const w = Math.abs(n.sprite.width)
      const h = n.sprite.height
      return { id: n.id, left: n.x - w / 2, right: n.x + w / 2, top: n.y - h, bottom: n.y }
    })
  const onPointerDown = (ev: PointerEvent) => {
    if (battle || battleTransition.active) return
    // メニュー中・閉じた同じ操作はメニュー（Pixi の当たり）が受ける。フィールドへ抜けさせない
    if (menuHost?.isMenuBlocked) return
    // 会話中のタップは会話を送る（開いた直後の同じ操作では閉じない）
    if (isTalking()) {
      if (!dialogBox.isJustShown(250)) advanceTalk()
      return
    }
    // 右上の ≡ ボタン（会話中は出ない・効かない）
    if (menuHost?.tapButton(toScene(ev))) return
    // NPC をクリック・タップ: 近づいて話しかける（歩きの入力は採用しない）
    if (activePointerId === null && canStartTalk(talkState())) {
      const hit = npcAtPoint(npcRects(), toScene(ev))
      const npc = hit ? currentNpcs().find((n) => n.id === hit) : undefined
      if (npc) {
        pointer = null
        if (approachArrived(npc, pos)) {
          approach = null
          startTalk(npc)
        } else approach = { id: npc.id, stuckMs: 0 }
        return
      }
    }
    approach = null
    // マルチタッチ: 最初の1本だけを歩きの入力にする
    if (activePointerId !== null) return
    canvas.setPointerCapture(ev.pointerId)
    activePointerId = ev.pointerId
    pointer = toScene(ev)
  }
  const onPointerMove = (ev: PointerEvent) => {
    // 歩きの入力に採用した指以外の move は無視する（activePointerId が null なら入力なし）
    if (ev.pointerId !== activePointerId) return
    if (pointer && !battle) pointer = toScene(ev)
  }
  const endPointer = (ev: PointerEvent) => {
    // 採用していない指の up/cancel で歩きを止めない
    if (ev.pointerId !== activePointerId) return
    pointer = null
    activePointerId = null
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('contextmenu', onMenuContext)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', endPointer)
  canvas.addEventListener('pointercancel', endPointer)

  devToolbar?.debug.addEventListener('change', (ev) => {
    debug = (ev.target as HTMLInputElement).checked
  })

  devToolbar?.forceBattle.addEventListener('click', () => {
    if (!canStartBattleNow(talkState()) || menuBusy()) return
    const groups = forceBattleCandidates(config, sceneId)
    if (groups.length === 0) return
    const r = advanceEncounter(
      initialEncounterState({ stepDistance: 1, minSteps: 0 }),
      1,
      { stepDistance: 1, minSteps: 0 },
      { rate: 1, groups },
      config.monsters,
      Math.random
    )
    if (r.enemies) startBattle(r.enemies)
  })

  const currentVector = (): Vec => {
    const kv = keysToVector(keys)
    if (kv.x !== 0 || kv.y !== 0) return kv
    return pointer ? pointerToVector(pos, pointer, POINTER_DEADZONE) : { x: 0, y: 0 }
  }

  // ---- フレーム更新 ----
  app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS, 50)
    // 制限時間: FF 同様、フィールド・戦闘・遷移のどこでも進む。止めるのはメニュー中（開き始めから閉じ切るまで）だけ。
    // プレイ時間もメニュー中・戦闘中を含めて進む（歩数だけは歩いたときに加算するので、メニュー中・戦闘中は増えない）
    const menuStopped = menuBusy()
    stats = advancePlayTime(stats, dt)
    timeLimitMs = advanceTimeLimit(timeLimitMs, dt, menuStopped)
    // 制限時間のレイヤー: どの画面でも同じ位置・最前面。メニュー中は停止の見た目
    // getBoundingClientRect は制限時間があるときだけ呼ぶ（メニューも制限時間も無いゲームは従来と同じ負荷）
    if (timeLimitMs !== null) {
      const face = faceOf()
      timeLimitLayer.update(
        { remainingMs: timeLimitMs, paused: menuStopped },
        face.w,
        face.h,
        face.cssScale
      )
    } else if (timeLimitLayer.visible)
      timeLimitLayer.update({ remainingMs: null, paused: false }, 0, 0)
    if (menuHost?.tick(dt)) {
      // メニュー中: フィールドの時間（移動・エンカウント・歩数）は全部止める。メニュー画面だけ進む
      setInfo(`メニュー中  scene=${sceneId}`)
      return
    }
    if (battleTransition.active) {
      // 戦闘の開始・終了の演出中: 演出だけ進める（入力・移動・エンカウント・戦闘の時間は止める）
      battleTransition.tick(dt)
      setInfo(`戦闘遷移中  scene=${sceneId}`)
      return
    }
    if (battle) {
      // 戦闘の時間を進める。勝敗の待機（#745）・ATB・ff の演出は tick に依存する。onClose で battle が null になりうる
      battle.tick(dt)
      if (!battle) return
      setInfo(`戦闘中  scene=${sceneId}  foot=(${pos.x.toFixed(0)}, ${pos.y.toFixed(0)})`)
      return
    }
    const w = scene.mask.width
    const h = scene.mask.height

    clockMs += dt
    npcMoves.tick(dt)
    party.tick(dt)
    // イベントで主人公が歩いている間は歩行コマを進める (#1269)
    if (isTalking()) movingMs = party.heroMoving() ? movingMs + dt : 0
    if (!warpRun && !transition) pumpTriggers()
    if (warpRun) {
      // ワープ中は入力・移動・エンカウントを止める（描画の時計だけ進む）
      tickWarp(dt)
    } else if (transition) {
      transition.t += dt
      if (transition.phase === 'out') {
        fade.alpha = Math.min(1, transition.t / FADE_MS)
        if (transition.t >= FADE_MS && transition.link && transition.next) {
          const link = transition.link
          const next = transition.next
          transition.next = undefined // 二重実行を防ぐ
          next
            .then((dst) => {
              if (disposed) return
              const back = findReturnLink(config, sceneId, link)
              // 通れる状態は橙込みで着地点を探し、橙の上ならラッチして続ける。通れない状態は橙を除いて探し、
              // 来た端の帯から橙を通らずにたどれる白に着けないときは移動を断る
              const passableNow = config.assist ? evalAssist(config.assist, flags) : null
              const arrival = resolveEdgeArrival({
                link,
                back,
                srcPos: pos,
                base: dst.mask,
                assisted: dst.maskAssist,
                // 着地直後にキャラが画面内に見えるよう、遷移先の端から身体の分も内側に置く（'foot' は従来どおり足元だけ）
                inset:
                  config.edgeThreshold * ARRIVAL_INSET_FACTOR +
                  (back && config.edgeContact === 'body'
                    ? bodyReach(back.edge, playerBody(link.to))
                    : 0),
                // ラッチ中（橙の途中で通れない状態になって渡り切った）なら、橙の上にも着地できる
                passable: edgeArrivalPassable(passableNow, assistRt, scene.mask, pos, scene.hold),
                edgeBand: config.edgeThreshold,
              })
              if (arrival.kind !== 'ok') {
                // 遷移を中止して元のシーンに留まる（同じリンクは入力が途切れるまで再発火しない）
                const refused = refuseEdgeLink(link, arrival.kind, passableNow?.held ?? false)
                disarmed = refused.disarmed
                transition = null
                fade.alpha = 0
                if (refused.reason) {
                  // 通れない状態で、橙の向こう側へ置くことになる移動を断った: 脚本へ 1 回だけ知らせる
                  window.dispatchEvent(
                    new CustomEvent('field:assist-blocked', {
                      detail: { scene: sceneId, pos: { ...pos }, reason: refused.reason },
                    })
                  )
                } else {
                  showError(
                    `遷移先 ${link.to} に歩ける点が見つかりません。遷移を中止しました（マスクを確認してください）`
                  )
                }
                return
              }
              const landing = arrival.pos
              sceneId = link.to
              emotionLayer?.clearNpcs() // NPC の吹き出しはシーンごと
              applyScene(dst)
              pos = landing
              prestage(false)
              // 端リンクで橙の上に着いたら、押されて渡る状態でラッチして続ける
              assistRt = arrival.runtime
              disarmed = back
              movingMs = 0
              transition = { phase: 'in', t: 0 }
              showError(null)
            })
            .catch((e) => {
              if (disposed) return
              // 入力が途切れるまで同じリンクを再試行しない（フェードの明滅防止）
              disarmed = link
              transition = null
              fade.alpha = 0
              showError(
                `シーンの読み込みに失敗しました\n${e instanceof Error ? e.message : String(e)}`
              )
            })
        }
      } else {
        fade.alpha = Math.max(0, 1 - transition.t / FADE_MS)
        if (transition.t >= FADE_MS) transition = null
      }
    } else if (isTalking()) {
      // 会話中は歩行・エンカウント・端リンクを止める（描画の時計だけ進む）
    } else {
      let vec = currentVector()
      // NPC をクリックして近づいている最中: その NPC へ向かう。着いたら話しかける
      const appNpc = approach ? currentNpcs().find((n) => n.id === approach!.id) : undefined
      const kv = keysToVector(keys)
      const pre = approachBeforeMove(approach, appNpc, pos, kv.x !== 0 || kv.y !== 0)
      approach = pre.approach
      if (pre.arrived && appNpc) {
        startTalk(appNpc)
        vec = { x: 0, y: 0 }
      } else if (approach && appNpc) vec = pointerToVector(pos, appNpc, POINTER_DEADZONE)
      // 到着直後の折り返し防止: その端へ向かう入力が途切れたら解除
      if (disarmed && !isOutward(disarmed.edge, vec)) disarmed = null
      // 条件付き通行 (#862): 橙のセルはフラグが成り立つ間だけ歩ける。橙の上は押されて少し遅い
      const ast = config.assist ? evalAssist(config.assist, flags) : null
      const frame = ast
        ? stepAssistFrame({
            base: scene.mask,
            assisted: scene.maskAssist,
            pos,
            vec,
            state: ast,
            runtime: assistRt,
            hold: scene.hold,
          })
        : null
      if (frame) assistRt = frame.runtime
      const walkMask = frame ? frame.walkMask : scene.mask
      const speed =
        ast && config.assist && frame
          ? assistSpeed(config.speed, frame.onAssist, ast.ghost, config.assist.speedFactor)
          : config.speed
      const wantCompanion = frame ? frame.wantCompanion : false
      if (ast && frame) {
        // 通れない状態で橙へ進もうとした瞬間に 1 回だけ脚本へ知らせる（入力が途切れたら再武装。橙の上では出さない）
        const ev = stepBlockedEvent(assistGate, frame.blocked, pos, vec)
        assistGate = ev.gate
        if (ev.emit)
          window.dispatchEvent(
            new CustomEvent('field:assist-blocked', {
              detail: { scene: sceneId, pos: { ...pos }, reason: ast.held ? 'held' : 'locked' },
            })
          )
      }
      companionAlpha = stepCompanionAlpha(
        companionAlpha,
        wantCompanion,
        dt,
        config.assist?.fadeMs ?? 0
      )
      const r = stepMoveAroundNpcs(walkMask, pos, vec, speed, dt, currentNpcs())
      pos = r.pos
      // 移動は 32px 四方のマスをまたいだときだけ（毎フレームは取らない）
      if (traceOn()) {
        const cx = Math.floor(pos.x / 32)
        const cy = Math.floor(pos.y / 32)
        if (cx !== traceCell.x || cy !== traceCell.y) {
          traceCell = { x: cx, y: cy }
          traceRec('f.move', {
            scene: sceneId,
            x: Math.round(pos.x),
            y: Math.round(pos.y),
            f: facing,
          })
        }
      }
      // 近づく途中で動けない（NPC や壁に阻まれた）なら、届く距離ならそのまま話しかけ、届かなければ諦める
      if (approach && appNpc) {
        const post = approachAfterMove(approach, appNpc, pos, r.distance, dt)
        approach = post.approach
        if (post.talk) startTalk(appNpc)
      }
      facing = facingFromVector(vec, facing, diagonalWalk)
      movingMs = r.distance > 0 ? movingMs + dt : 0
      const link = detectEdgeLink(
        pos,
        { width: w, height: h },
        config.scenes[sceneId].links,
        config.edgeThreshold,
        vec,
        disarmed,
        config.edgeContact === 'body' ? playerBody(sceneId) : undefined
      )
      // 歩いた距離でエンカウント抽選（壁に押しつけて動けていないときは距離が進まない）
      const enc = advanceEncounter(
        encState,
        r.distance,
        config.encounter,
        config.scenes[sceneId].encounter,
        config.monsters,
        Math.random
      )
      encState = enc.state
      stats = advanceSteps(stats, r.distance, config.encounter.stepDistance)
      if (enc.enemies) {
        startBattle(enc.enemies)
        return
      }
      if (link) {
        transition = { phase: 'out', t: 0, link, next: ensureScene(link.to) }
      } else detectStepTriggers()
    }

    // ---- 描画 ----
    // 揺れ (#864): 描画だけを上下に揺らす。足元・マスク判定は動かない
    const shake = config.scenes[sceneId].shake
    world.y = shake ? shakeOffset(shake, clockMs) : 0
    syncEmotionHost()
    const scrollCfg = config.scenes[sceneId].scroll
    if (scrollCfg && scene.scroll)
      scrollSprite.tilePosition.x = scrollOffset(scrollCfg.speed, clockMs, scene.scroll.width)
    const frames = fieldFrames(
      movingMs > 0,
      movingMs,
      config.player.frameMs,
      config.player,
      config.companion
    )
    const tex = walkTex[facing]![frames.player]
    player.texture = tex
    const s = playerScale(
      resolvePlayerHeight(config.scenes[sceneId].playerHeight, config.player.height),
      tex.height
    )
    player.scale.set(flipped.has(facing) ? -s : s, s)
    player.position.set(pos.x, pos.y)
    if (playerStand) {
      playerStand.display.zIndex = player.zIndex
      playerStand.update(tex, tex.height * s, flipped.has(facing), pos.x, pos.y)
    }
    // NPC (#841): 足元 y で主人公との前後を決める（同行者と同じ考え方）。立ち止まりは 1 コマ目
    for (const n of currentNpcs()) {
      const ntex = n.textures[n.facing]
      n.sprite.texture = ntex
      const ns = playerScale(
        n.def.height ??
          resolvePlayerHeight(config.scenes[sceneId].playerHeight, config.player.height),
        ntex.height
      )
      n.sprite.scale.set(ns, ns)
      n.sprite.position.set(n.x, n.y)
      n.sprite.zIndex = npcZ(n.y, pos.y, h)
      if (n.stand) {
        n.stand.display.zIndex = n.sprite.zIndex
        n.stand.update(ntex, ntex.height * ns, false, n.x, n.y)
      }
    }
    // 感情吹き出し (#937) の置き場所: 人物の表示上端の中央（人物が出ていなければ null）
    const heads: EmotionHeads = { player: { x: pos.x, y: pos.y - tex.height * s }, companion: null }
    // NPC の頭上 (#946)。足元 n.y から表示高さ分だけ上
    for (const n of currentNpcs())
      heads[npcEmotionTarget(n.id)] = {
        x: n.x,
        y: n.y - n.textures[n.facing].height * n.sprite.scale.y,
      }
    // イベントの仲間 (#1269)。足元 y で前後を決める（重なる位置では主人公の後ろ）
    for (const m of partySprites) {
      const a: PartyActor | undefined = party.actor(m.id)
      m.sprite.visible = !!a
      if (!a) {
        if (m.stand) m.stand.display.visible = false
        continue
      }
      const frame = fieldFrames(
        a.moving,
        a.movingMs,
        config.player.frameMs,
        config.partyWalk![m.id]
      ).player
      const mtex = partyTex.get(m.id)![a.facing][frame]
      const ms = playerScale(
        resolvePlayerHeight(config.scenes[sceneId].playerHeight, config.player.height),
        mtex.height
      )
      m.sprite.texture = mtex
      m.sprite.scale.set(ms, ms)
      m.sprite.position.set(a.x, a.y)
      m.sprite.zIndex = npcZ(a.y, pos.y, h)
      if (m.stand) {
        m.stand.display.zIndex = m.sprite.zIndex
        m.stand.update(mtex, mtex.height * ms, false, a.x, a.y)
      }
      heads[`${EMOTION_MEMBER_PREFIX}${m.id}`] = { x: a.x, y: a.y - mtex.height * ms }
    }
    // 同行者 (#862): 主人公の後ろ。ghost（半透明）はフラグで切り替わる
    const ctex = config.companion ? companionTex[facing4(facing)] : undefined
    if (
      config.assist &&
      config.companion &&
      ctex &&
      !companionIsOut() &&
      isCompanionShown(!!config.assist, !!config.companion, companionAlpha)
    ) {
      const g = evalAssist(config.assist, flags).ghost
      const ct = ctex[frames.companion]
      companionSprite.texture = ct
      const cs = playerScale(
        config.companion.height ??
          resolvePlayerHeight(config.scenes[sceneId].playerHeight, config.player.height),
        ct.height
      )
      companionSprite.scale.set(cs, cs)
      const cp = companionPosition(pos, facing, config.assist.offset)
      companionSprite.position.set(cp.x, cp.y)
      companionSprite.alpha = companionDisplayAlpha(companionAlpha, g, config.assist.ghostAlpha)
      companionSprite.zIndex = companionZ(cp.y, pos.y, h)
      companionSprite.visible = true
      if (companionStand) {
        companionStand.display.zIndex = companionSprite.zIndex
        companionStand.display.alpha = companionSprite.alpha
        companionStand.update(ct, ct.height * cs, false, cp.x, cp.y)
      }
      heads.companion = { x: cp.x, y: cp.y - ct.height * cs, alpha: companionSprite.alpha }
    } else {
      companionSprite.visible = false
      if (companionStand) companionStand.display.visible = false
    }
    emotionLayer?.tick(dt, heads)
    overlaySprite.visible = debug
    marker.clear()
    if (debug) {
      marker.circle(pos.x, pos.y, 5).fill(0xff0000)
      marker.rect(0, 0, w, h).stroke({ width: 2, color: 0xffff00, alpha: 0.5 })
      for (const n of currentNpcs())
        marker.circle(n.x, n.y, NPC_BLOCK_RADIUS).stroke({ width: 2, color: 0x00ffff, alpha: 0.8 })
    }
    // 前面に隠れている割合（デバッグ表示用。判定には使わない）
    const hidden = scene.foreground
      ? foregroundCoverage(scene.foreground.mask, pos, Math.abs(tex.width * s), tex.height * s)
      : 0
    setInfo(
      // party= の hp/maxHp は partyState の素の値（装備を含まない最大値。現在値は絶対値なので maxHp を超えうる、#1234）
      `scene=${sceneId}  foot=(${pos.x.toFixed(0)}, ${pos.y.toFixed(0)})  facing=${facing}  encounter=${encState.distance.toFixed(0)}/${config.encounter.stepDistance} 抑制=${encState.stepsSinceBattle}/${config.encounter.minSteps}  lastBattle=${lastOutcome}  gold=${gold} party=${partyState.map((m) => `${m.name}${m.hp}/${m.maxHp}`).join(',')}${scene.foreground ? `  前面に隠れる=${(hidden * 100).toFixed(0)}%` : ''}`
    )
  })

  // ワープの呼び出し口 (#864)。脚本・出口ゾーン(#842)・テストが id だけでワープを起こす。開発用ページ専用
  const api = {
    warp: startWarp,
    /** 現在の状態（検証用の読み取り） */
    state: () => ({
      sceneId,
      pos: { ...pos },
      facing,
      warping: warpRun !== null,
      flags: { ...flags },
      /** 会話中の NPC の id（会話していなければ null）と、このシーンの NPC の足元・向き（検証用） */
      talking: talking ? talking.id : null,
      /** トリガーや場面移動の脚本のイベント中か（検証用） */
      eventActive: eventRun,
      /** 会話窓（検証用）。会話外は showing / bgVisible とも false */
      dialog: {
        showing: dialogBox.isShowing,
        bgVisible: dialogBox.isBackgroundVisible,
        text: dialogBox.getVisibleText(),
        /** 文字送り中か（ff は 1 文字ずつ。全文表示済みなら false） */
        typing: dialogBox.isTyping(),
        /** 窓の矩形（検証用。ff は画面上部に固定） */
        rect: dialogBox.getBoxRect(),
        /** 台詞の何ページ目か・全部で何ページか（ff の改ページ。1 始まり。ff 以外・会話外は 0/0） */
        page: dialogBox.getPageInfo().page,
        pages: dialogBox.getPageInfo().pages,
        /** 次のページを待って ▼ を点滅している（文字が出きっていて最終ページではない） */
        awaitingPage: dialogBox.isAwaitingPage(),
      },
      /** 感情吹き出しの層の置き先。ff の窓で会話中だけ 'stage'（窓の手前）、それ以外は 'world' (#840) */
      emotionHost: emotionHostOf(emotionLayerBox, emotionTop),
      npcs: currentNpcs().map((n) => ({ id: n.id, x: n.x, y: n.y, facing: n.facing })),
      /** イベントで出ている仲間（検証用） */
      party: party.actors().map((a) => ({
        id: a.id,
        x: a.x,
        y: a.y,
        facing: a.facing,
        moving: a.moving,
      })),
      /** 橙のラッチの状態（検証用） */
      assist: { latched: assistRt.latched, walked: assistRt.walked },
      companion: {
        visible: companionSprite.visible,
        /** 現れる・消える進み具合 (0..1)。画面の不透明度は ghost のとき ghostAlpha 倍 */
        alpha: companionAlpha,
        displayAlpha: companionSprite.visible ? companionSprite.alpha : 0,
      },
    }),
    /** フラグを立てる・下ろす (#862)。宣言していない名前は false を返して何もしない */
    setFlag,
    getFlags: () => ({ ...flags }),
    /** いまの RPG 状態をセーブ形式（`SaveSlotData.rpg`、game/rpgSave.ts）で返す。戦闘中なら戦闘中状態も含む (#1021) */
    rpg: snapshotRpgNow,
    /**
     * いまの局面を localStorage のセーブに書く (#1021)。スロット 0〜2 / 'quick'。同じ形式を `?resume=` で読み戻せる。
     * 書けたら true（スロット範囲外・容量超過は false）
     */
    saveRpg: (slot: number | 'quick'): boolean => {
      const saves = new SaveManager(docKey)
      const data = buildRpgSaveSlot(snapshotRpgNow(), {
        slot: slot === 'quick' ? -1 : slot,
        savedAt: new Date().toISOString(),
        sceneName: sceneId,
      })
      try {
        if (slot === 'quick') saves.quickSave(data)
        else {
          if (slot < 0 || slot > 2) return false
          saves.save(slot, data)
        }
        traceRec('f.save', { slot, scene: sceneId })
        return true
      } catch (e) {
        console.warn('[field] セーブできません', e)
        return false
      }
    },
    /**
     * 感情吹き出し (#937)。人物（player / companion / NPC は `npc:<id>`）の頭上に、宣言した種類（"!" "?" など）を出す。見た目だけで歩行には関与しない。
     * 出せたら true。未宣言の種類・画像が読めない種類・戦闘中・同行者が出ていないとき（companion 指定時）・いまのシーンにいない NPC は false。同じ人物に続けて出すと置き換わる。
     * `durationMs`（任意・#946）はこの 1 回だけ表示時間を上書きする（floor して 1 以上のときだけ採用、10000ms を超えれば 10000 に収め、それ以外は宣言の `durationMs`）
     */
    showEmotion,
    /** 制限時間の残り(ms)を与える・消す (#880)。null = 時間制限なし。FF 同様、戦闘中・演出中も減り、止まるのはメニュー中だけ（最前面の左上レイヤーに出る。戦闘画面側の予約領域の回避は戦闘側の範囲で未接続） */
    setTimeLimit: (ms: number | null): void => {
      timeLimitMs = ms !== null && Number.isFinite(ms) && ms >= 0 ? ms : null
      menuScreen?.setTimed(timeLimitMs !== null)
    },
    /** 全画面メニューを開く・閉じる状態（検証用）。開けないとき（メニュー未定義・会話中・戦闘中など）は false */
    openMenu: async (): Promise<boolean> => {
      return (await menuHost?.open()) ?? false
    },
    menuState: () => ({
      open: !!menuScreen?.isOpen,
      transitioning: !!menuScreen?.transitioning,
      state: menuScreen?.current ?? null,
    }),
    /** メニューのせってい・所持品（検証用の読み取り） (#880) */
    menuSettings: () => menuRuntime?.currentSettings ?? {},
    inventory: () => ({ ...inventory }),
    /** プレイ時間(ms)・歩数 (#880) */
    stats: () => ({ playMs: stats.playMs, steps: stats.steps }),
    /** 進行中の吹き出し（検証用の読み取り） */
    emotions: () => emotionLayer?.active() ?? {},
  }
  ;(window as unknown as { field?: typeof api }).field = api
  // 開発ツールバー（field.html だけが渡す）
  if (devToolbar) {
    const flagBox = devToolbar.flags
    for (const name of Object.keys(config.flags)) {
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.dataset.flag = name
      input.checked = flags[name]
      flagStore.register(name, input)
      input.addEventListener('change', () => setFlag(name, input.checked))
      label.append(input, `フラグ: ${name}`)
      flagBox.appendChild(label)
    }
    // 感情吹き出しのボタン (#937。開発用。脚本の代わりに手で出す)
    const emotionBox = devToolbar.emotions
    for (const kind of Object.keys(emotionSheets ?? {})) {
      for (const target of config.companion ? EMOTION_TARGETS : (['player'] as const)) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = `${target === 'player' ? '' : '同行者 '}${kind}`
        b.dataset.emotion = kind
        b.dataset.target = target
        b.addEventListener('click', () => api.showEmotion(target, kind))
        emotionBox.appendChild(b)
      }
    }
    const warpBox = devToolbar.warps
    for (const id of Object.keys(config.warps)) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = `ワープ: ${id}`
      b.dataset.warp = id
      b.addEventListener('click', () => startWarp(id))
      warpBox.appendChild(b)
    }
  }

  // bfcache に入る場合（persisted）は破棄しない（pageshow で復帰したとき動かなくなるため）
  const onPageHide = (ev: PageTransitionEvent): void => {
    if (ev.persisted) return
    dispose()
  }
  // HMR・ページ離脱での二重登録を防ぐ
  const dispose = (): void => {
    disposed = true
    fieldPreloader.stop()
    contain.dispose()
    battleTransition.cancel()
    playerStand?.destroy()
    companionStand?.destroy()
    for (const m of partySprites) m.stand?.destroy()
    party.clear()
    for (const list of sceneNpcs.values()) for (const n of list) n.stand?.destroy()
    window.removeEventListener('keydown', onMenuKey)
    window.removeEventListener('pointerdown', onPointerBegin, true)
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('keydown', onTalkKey)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('pagehide', onPageHide)
    clearWindowField(api)
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('contextmenu', onMenuContext)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', endPointer)
    canvas.removeEventListener('pointercancel', endPointer)
    conversation.destroy()
    eventChoice.destroy()
    dialogBox.dispose()
    app.destroy(true, { children: true })
  }
  window.addEventListener('pagehide', onPageHide)
  import.meta.hot?.dispose(dispose)
  // 戦闘中のセーブから再開した場合は、保存された戦闘中の局面をそのまま開く (#1021)
  if (resumed?.battle) {
    const saved = resumed.battle
    const rp = planResumeBattle(saved, battleScripts)
    let warning = rp.kind === 'plain' ? rp.warning : undefined
    let started = false
    if (rp.kind === 'script') {
      // 通常の `[戦闘: id]` と同じ経路（イベント → startEventBattle）で開く。脚本・結果の フラグ=/次= が通常どおり働く (#1233)
      const plan = planEventBattle({
        id: rp.id,
        battleScripts,
        busy: false,
        monsters: config.monsters,
        party: partyState,
        layout: config.battle.layout,
        rng: Math.random,
      })
      if (plan.kind === 'start') {
        // 再開でも planEventBattle は敵を組む（組んだ敵は捨てる。マスターが変わって組めないときはここで plain に落ちる）。
        // 使うのは脚本 (rules・参戦) と初期編成だけで、敵・値はセーブから戻す
        pendingResume = { id: rp.id, saved, setup: plan.setup }
        releaseWalkInput()
        eventRun = true
        traceRec('f.event', { id: rp.id, open: 1, resume: 1 })
        conversation.start(rp.id, '', [{ type: 'Battle', id: rp.id }], () => {
          eventRun = false
          traceRec('f.event', { id: rp.id, open: 0, resume: 1 })
        })
        // 実行器が動作中などで start が黙って何もしなかった（保留が消費されていない）ときは通常の戦闘に落とす
        if (pendingResume) {
          pendingResume = null
          // onEnd が走っていない（eventRun が true のまま）ときだけ、先に記録した open:1 の対を閉じる（二重記録しない）
          if (eventRun) traceRec('f.event', { id: rp.id, open: 0, resume: 1 })
          eventRun = false
          warning = `セーブの戦闘 '${rp.id}' のイベントを開始できないため、通常の戦闘として再開しました（脚本・結果の フラグ=/次= は戻りません）`
        } else {
          started = true
        }
      } else {
        warning = `セーブの戦闘 '${rp.id}' を組み立てられないため、通常の戦闘として再開しました（脚本・結果の フラグ=/次= は戻りません）`
      }
    }
    if (warning) {
      console.warn(`[field] resume: ${warning}`)
      setResumeNotice([resumeNotice, warning].filter(Boolean).join('\n'))
    }
    if (!started) startBattle(saved.enemies, saved)
  }
  return dispose
}
