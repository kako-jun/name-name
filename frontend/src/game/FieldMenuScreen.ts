/**
 * 一枚絵フィールドの全画面メニュー (#880) の描画と入力。状態遷移・配置・文言・遷移の時間計算は
 * `fieldMenu.ts` / `fieldMenuScreens.ts` / `fieldMenuTransition.ts`（純粋関数）が正本で、
 * ここは渡された状態を PixiJS に描き、タップ・キーを `stepFieldMenu` に流すだけ。
 * 配色は #744 の ff-blue（`windowStyle.ts`）の色だけを借りる。寸法はテーマに依らない（16:9 基準面の比率）。
 * 項目画面は共通の枠（説明バー・本体の窓・案内・戻る）に、定義側から差し込む中身（一覧・タブ・設定）を載せる。
 * 装備・購入・使用の実処理は持たない（選んだ結果は説明バーの通知）。
 */
import { Container, Graphics, Rectangle, Sprite, Text as PixiText, type Texture } from 'pixi.js'
import { FieldAcrylicFigure } from '../field/acrylicFigure'
import { handTopForFingerAt } from './battleMenuLayout'
import type { AcrylicParams } from './spriteStyle'
import { createHandCursor } from './HandCursor'
import {
  fieldHandBlinkAlpha,
  fieldHandLane,
  fieldHandLeft,
  fieldHandSlotKey,
  fieldMenuHandMarks,
  type FieldHandAnchor,
  type FieldHandMark,
} from './fieldMenuHand'
import {
  CLOSED_MENU,
  MENU_BACK_LABEL,
  MENU_EMPTY_BODY,
  TOP_SCREEN,
  computeMenuLayout,
  formatInfoBand,
  itemRowAt,
  menuHint,
  menuKeyEvent,
  openMenuState,
  resolveMenuItems,
  screenKindOfItem,
  stepFieldMenu,
  type FieldMenuCtx,
  type FieldMenuEvent,
  type FieldMenuInfo,
  type FieldMenuItemDef,
  type FieldMenuItemView,
  type FieldMenuState,
  type MenuLayout,
  type Rect,
} from './fieldMenu'
import { EXP_LABEL, NEXT_LABEL, expStatusRows, nextValue, type MenuExp } from './fieldMenuExp'
import {
  computeStatusLayout,
  emWidth,
  fitPortrait,
  portraitLeft,
  fitSize,
  statusArea,
  type StatusLayoutKind,
} from './fieldMenuStatus'
import {
  MAX_PARTY_SLOTS,
  appstoreHasParty,
  buyConfirmMessage,
  confirmChoices,
  isSellTab,
  isSlotKind,
  clampNav,
  computeScreenLayout,
  entryForUse,
  listCount,
  listEntries,
  optionValue,
  resolveContent,
  initialNav,
  screenDescription,
  type ResolvedContent,
  type ScreenCtx,
  type ScreenLayout,
  type ScreenNav,
  type ScreenUse,
} from './fieldMenuScreens'
import {
  DEFAULT_MENU_TRANSITION,
  sampleMenuTransition,
  transitionDurationMs,
  type MenuTransitionTiming,
} from './fieldMenuTransition'
import {
  FF_BLUE_BOTTOM_COLOR,
  FF_BLUE_PANEL_ALPHA,
  FF_BLUE_TEXT_SHADOW,
  FF_BLUE_TOP_COLOR,
  computeBands,
  lerpColor,
} from './windowStyle'

/** 左のパーティ1人ぶんの表示データ（フィールドと同じアクスタ姿・Lv・HP） */
export interface FieldMenuPartyView {
  id: string
  name: string
  /** レベル。未定義（レベルの仕組みが未実装の間）は「Lv --」 */
  level?: number
  hp: number
  maxHp: number
  mp?: number
  maxMp?: number
  atk?: number
  def?: number
  agi?: number
  /** アクスタ姿の絵（sprite、無ければ poses.idle。#1211）。sprite が読めなかった・どちらも無いときは null（絵なしで枠だけ） */
  texture: Texture | null
  /** 経験値の表示値 (#1186)。`field_menu_exp: on` のときだけ呼び出し側が渡す（経験値表を持たない人物は無し）。無ければ何も出さない */
  exp?: MenuExp
}

/** 表示だけ更新する人物の数値（使ったあとの HP・MP など）。id で突き合わせて `FieldMenuPartyView` に重ねる */
export type FieldMenuPartyStat = { id: string } & Partial<
  Pick<FieldMenuPartyView, 'hp' | 'maxHp' | 'mp' | 'maxMp' | 'level' | 'atk' | 'def' | 'agi'>
>

/** 項目画面の中身・人物の数値の差し替え（使った・並べ替えたあと） */
export interface FieldMenuRefresh {
  /** メニュー項目の定義（content 込み）。渡すと中身を作り直す */
  items?: readonly FieldMenuItemDef[]
  party?: readonly FieldMenuPartyStat[]
}

/** 「使う」の要求（どうぐ・まほう）。中身の組み立てと同じ id（`MenuEntry.id`・人物の id）で渡す */
export interface FieldUseRequest {
  /** 項目の id（`item` / `magic` など） */
  screen: string
  entryId?: string
  /** 選んだタブの働き（アプリストアの `sell` = 売る。無ければ買う） */
  tabAction?: string
  /** まほうの使い手 */
  casterId?: string
  /** 対象の人物。全体・本人のときは undefined */
  targetId?: string
}

export interface FieldUseOutcome extends FieldMenuRefresh {
  ok: boolean
  /** 説明バーに出す文 */
  notice: string
}

export interface FieldMenuOpenData {
  /** 項目窓を経ずに直接開く項目の id（店 #1085）。一覧にカーソルを置き、「戻る」でメニューごと閉じる */
  direct?: string
  items: readonly FieldMenuItemDef[]
  party: readonly FieldMenuPartyView[]
  info: FieldMenuInfo
  /** セーブスロットごとの表示（既存データの要約。空きは null）。長さ `SAVE_SLOT_COUNT` */
  slots: readonly (string | null)[]
  /** スロットごとにロードできるか（`slots` と同じ長さ。省略は「埋まっていればロードできる」） */
  slotLoadable?: readonly boolean[]
  /** せっていの前回値（key → 選択肢 index） */
  settings?: Readonly<Record<string, number>>
  /** 一覧に出す画像（`MenuEntry.image` の URL → 読み込んだ絵）。読めなかった・未読み込みは null か無し（文字だけで出す） */
  images?: Readonly<Record<string, Texture | null>>
  /** 手のカーソルの画像 (#1067)。未指定・読めなかったは null か無し（従来のドット手） */
  handTexture?: Texture | null
}

/** セーブ成功の結果。書いた内容の要約と、そのスロットがいまロードできるか（`isLoadableSlot`。呼び出し側が保存した内容で判定する） */
export interface FieldSaveResult {
  label: string
  loadable: boolean
}

export interface FieldMenuScreenOptions {
  /** キャンバスの論理サイズ（画面全体。背景はここ全体に敷く） */
  width: number
  height: number
  /** true = 左のパーティにアクスタの板・台座・影を付ける（フィールドの `spriteStyle: "acrylic"` と同じ） */
  acrylic: boolean
  /** アクスタの見た目の上書き (#1187。台座の奥側の縁など)。未指定は既定 */
  acrylicParams?: Partial<AcrylicParams>
  /** false = 使用が成功したとき（ok=true）の文を説明バー・案内帯に出さない (#1185)。失敗の文は常に出す。HP/MP の数字更新は変えない。既定 true */
  useMessage?: boolean
  /** ステータス画面の配置 (#1191)。`ff` = 領域に分けた FF5・FF6 風、`line` / 未指定 = 従来の 1 列。他のキーとは結合しない */
  statusLayout?: StatusLayoutKind
  /** true = 経験値を出す (#1186)。左のパーティ枠の各人に「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」。値は `FieldMenuPartyView.exp`（無い人物は出さない）。既定 false＝従来。他のキーとは結合しない */
  exp?: boolean
  /** 画面遷移の速さ（既定 `DEFAULT_MENU_TRANSITION`） */
  transition?: MenuTransitionTiming
  /** メニューが閉じた（最上位で戻った）。呼び出し側がフィールドへ戻す */
  onClose(): void
  /** 項目画面を開いた（id） */
  onOpenScreen?(id: string): void
  /** セーブスロットが決定された。保存できたら新しい要約、失敗は null */
  onSave?(slot: number): FieldSaveResult | null
  /** ロードするスロットが確認された（はい）。呼び出し側がフィールドを作り直す。成功の通知は出さない（画面ごと作り直されるため） */
  onLoad?(slot: number): void
  /** せっていが変わった */
  onSetting?(key: string, value: number): void
  /** どうぐ・まほうを使う。null（または未指定）= 使う処理が無い（説明バーに「まだありません」） */
  onUse?(req: FieldUseRequest): FieldUseOutcome | null
  /** せいとん（種類別の並べ替え）。null（または未指定）= 処理が無い */
  onSort?(): FieldMenuRefresh | null
}

export const MENU_FONT_FAMILY = "'Noto Sans JP', sans-serif"
/** メニューの文字（情報帯・案内）に使う字を含む見本。フォントの字の分割ファイルを開く前に読むため */
export const MENU_FONT_SAMPLE = '現在地円時間歩数決定戻る選ぶ矢印タップ右クリックabc0123456789'
const FONT_FAMILY = MENU_FONT_FAMILY
const WHITE = 0xffffff
const GRAY = 0x808080
const NOTICE_COLOR = 0xffee66
const HINT_COLOR = 0xdddddd
const BACKDROP_COLOR = lerpColor(FF_BLUE_TOP_COLOR, FF_BLUE_BOTTOM_COLOR, 0.55)

interface Transition {
  /** 浅い画面（最上位）との間で遷移する深い画面 */
  screen: string
  nav: ScreenNav
  reverse: boolean
  elapsed: number
}

export class FieldMenuScreen extends Container {
  private state: FieldMenuState = CLOSED_MENU
  private data: FieldMenuOpenData | null = null
  private contents: Record<string, ResolvedContent> = {}
  private slots: (string | null)[] = []
  private slotLoadable: readonly boolean[] | undefined
  private timed = false
  private dirty = false
  private trans: Transition | null = null
  private w: number
  private h: number
  private readonly timing: MenuTransitionTiming
  private readonly staticLayer = new Container()
  /** 絵（アクスタ・立ち絵）。再描画しても作り直さない */
  private readonly artTop = new Container()
  /** 項目画面側の絵。top / deep それぞれ窓の文字と一緒に遷移フェードする */
  private readonly artDeep = new Container()
  /** 項目画面ごとの一覧の見える先頭（FF 風に前回位置を保つ） */
  private readonly scrolls = new Map<string, number>()
  private readonly figures: FieldAcrylicFigure[] = []
  private readonly sprites: Sprite[] = []
  private readonly useAcrylic: boolean
  /** 点滅する指（確定済みの上の階層）をまとめた入れ物。再描画のたびに作り直し、`tick` で不透明度だけ振る (#1223) */
  private blink: Container | null = null
  /** 点滅の経過時間 (ms) */
  private blinkMs = 0
  /** 直前に描いた指の列の形（階層が変わったら点滅の位相を戻す #1223） */
  private handKey = ''

  constructor(private readonly opts: FieldMenuScreenOptions) {
    super()
    this.w = opts.width
    this.h = opts.height
    this.useAcrylic = opts.acrylic
    this.timing = opts.transition ?? DEFAULT_MENU_TRANSITION
    this.visible = false
    this.eventMode = 'static'
    this.hitArea = new Rectangle(0, 0, this.w, this.h)
    // 右クリック = 戻る（フィールド上では何もしない。メニュー内だけ）
    this.on('rightdown', () => this.dispatch({ type: 'back' }))
    this.addChild(this.staticLayer, this.artTop, this.artDeep)
  }

  get isOpen(): boolean {
    return this.state.open
  }

  /** 画面遷移（枠スライド）の最中か */
  get transitioning(): boolean {
    return this.trans !== null
  }

  /** テスト・検証用 */
  get current(): FieldMenuState {
    return this.state
  }

  private itemViews(): FieldMenuItemView[] {
    return this.data ? resolveMenuItems(this.data.items, { timeLimited: this.timed }) : []
  }

  private ctx(): FieldMenuCtx {
    return {
      items: this.itemViews(),
      contents: this.contents,
      partyCount: this.partyCount(),
      partyIds: this.data?.party.map((p) => p.id) ?? [],
      slotFilled: this.slots.map((s) => s !== null),
      ...(this.slotLoadable ? { slotLoadable: this.slotLoadable } : {}),
      ...(this.data?.direct !== undefined ? { direct: true } : {}),
    }
  }

  /** 画面に出る人物の数（枠は最大 `MAX_PARTY_SLOTS`。選択はこの範囲に収める） */
  private partyCount(): number {
    return Math.min(this.data?.party.length ?? 0, MAX_PARTY_SLOTS)
  }

  /** 情報帯の内容（現在地・円・プレイ時間・歩数）を更新する。文字が変わらなければ再描画しない */
  setInfo(info: FieldMenuInfo): void {
    if (!this.data) return
    if (formatInfoBand(info) === formatInfoBand(this.data.info)) return
    this.data = { ...this.data, info }
    this.dirty = true
  }

  /** 時間制限中か。セーブなど `blockedWhileTimed` の項目が灰色になり、左上の残り時間の予約領域を避ける配置になる */
  setTimed(timed: boolean): void {
    this.timed = timed
    this.dirty = true
  }

  open(data: FieldMenuOpenData): void {
    this.data = data
    this.slots = [...data.slots]
    this.slotLoadable = data.slotLoadable
    this.contents = {}
    for (const d of data.items) {
      const kind = screenKindOfItem(d)
      this.contents[d.id] = resolveContent(d.label, kind, d.content)
    }
    this.state = openMenuState({ ...(data.settings ?? {}) })
    const direct = data.direct !== undefined ? this.contents[data.direct] : undefined
    if (direct && this.state.open)
      this.state = {
        ...this.state,
        screen: data.direct as string,
        nav: { ...initialNav(direct.kind), focus: 'list' },
      }
    this.trans = null
    this.visible = true
    this.redraw()
  }

  /** 開き直しのための、いまのせってい（key → 選択肢 index） */
  get settings(): Record<string, number> {
    return this.state.open ? { ...this.state.settings } : {}
  }

  /** メニューを閉じる（`onClose` は呼ばない。呼び出し側が自分で閉じるとき用） */
  close(): void {
    this.state = CLOSED_MENU
    this.trans = null
    this.visible = false
    for (const f of this.figures) f.display.visible = false
  }

  /** 画面（キャンバス）の大きさが変わったとき */
  resize(width: number, height: number): void {
    this.w = width
    this.h = height
    this.hitArea = new Rectangle(0, 0, width, height)
    this.dirty = true
  }

  /** 毎フレーム。画面遷移を進め、ポインタ操作で付いた再描画をまとめて反映する */
  tick(dtMs: number): void {
    if (!this.state.open && !this.trans) return
    this.blinkMs += dtMs
    if (this.blink) this.blink.alpha = fieldHandBlinkAlpha(this.blinkMs)
    if (this.trans) {
      this.trans.elapsed += dtMs
      if (this.trans.elapsed >= transitionDurationMs(this.timing)) this.trans = null
      this.dirty = true
    }
    if (this.dirty) this.redraw()
  }

  /** キー入力。メニューが開いていて対象のキーなら true（呼び出し側は既定動作を止める） */
  handleKey(code: string): boolean {
    if (!this.state.open) return false
    const ev = menuKeyEvent(code, this.state.settings.keys)
    if (!ev) return false
    this.dispatch(ev)
    return true
  }

  dispatch(ev: FieldMenuEvent): void {
    if (!this.state.open || this.trans) return
    const prev = this.state
    const step = stepFieldMenu(prev, ev, this.ctx())
    this.state = step.state
    switch (step.effect) {
      case 'closed':
        this.close()
        this.opts.onClose()
        return
      case 'opened-screen':
        if (this.state.open && this.state.nav) {
          this.startTransition(this.state.screen, this.state.nav, false)
          this.opts.onOpenScreen?.(this.state.screen)
        }
        break
      case 'back-to-top':
        if (prev.open && prev.nav) this.startTransition(prev.screen, prev.nav, true)
        break
      case 'save':
        if (step.save !== undefined) {
          const saved = this.opts.onSave?.(step.save) ?? null
          if (saved !== null) {
            this.slots[step.save] = saved.label
            // 開くときに作った slotLoadable も、書いたスロット分を更新する（同じメニューでそのままロードできる）
            const loadable = [...(this.slotLoadable ?? this.slots.map((s) => s !== null))]
            loadable[step.save] = saved.loadable
            this.slotLoadable = loadable
          } else if (this.state.open)
            this.state = { ...this.state, notice: 'セーブできませんでした' }
        }
        break
      case 'load':
        if (step.load !== undefined) this.opts.onLoad?.(step.load)
        break
      case 'setting':
        if (step.setting) this.opts.onSetting?.(step.setting.key, step.setting.value)
        break
      case 'use':
        if (step.use) this.runUse(step.use)
        break
      case 'sort':
        this.runSort()
        break
      default:
        break
    }
    if (step.state !== prev || step.effect === 'save' || step.effect === 'use') this.dirty = true
  }

  /** どうぐ・まほうを使う。実処理は呼び出し側（`onUse`）。結果の文は説明バーに出し、中身・人物の数値を差し替える */
  private runUse(use: ScreenUse): void {
    const st = this.state
    if (!st.open || !this.data) return
    const content = this.contents[st.screen]
    if (!content) return
    const ids = this.data.party.map((p) => p.id)
    const entry = entryForUse(content, ids, use)
    const out = entry
      ? this.opts.onUse?.({
          screen: st.screen,
          ...(entry.id !== undefined ? { entryId: entry.id } : {}),
          ...(content.tabs[use.tab]?.action !== undefined
            ? { tabAction: content.tabs[use.tab].action }
            : {}),
          ...(use.caster >= 0 && ids[use.caster] !== undefined
            ? { casterId: ids[use.caster] }
            : {}),
          ...(use.target !== undefined && ids[use.target] !== undefined
            ? { targetId: ids[use.target] }
            : {}),
        })
      : null
    if (!out) {
      this.state = {
        ...st,
        notice: entry?.description ?? `「${entry?.label ?? ''}」の処理はまだありません`,
      }
      return
    }
    this.applyRefresh(out)
    if (this.state.open) {
      // 抑止はどうぐ・まほうの成功だけ（runtime の振り分けと同じ判定）。そうび・アプリストアの文は off でも出す
      const def = this.data?.items.find((i) => i.id === st.screen)
      const kind = def ? screenKindOfItem(def) : undefined
      const isItemOrMagic =
        kind !== 'appstore' && kind !== 'equip' && (kind === 'item' || def?.id === 'magic')
      const silent = out.ok && this.opts.useMessage === false && isItemOrMagic
      this.state = { ...this.state, notice: silent ? null : out.notice }
    }
  }

  private runSort(): void {
    const st = this.state
    if (!st.open) return
    const out = this.opts.onSort?.() ?? null
    if (!out) {
      this.state = { ...st, notice: '「せいとん」の処理はまだありません' }
      return
    }
    this.applyRefresh(out)
    if (this.state.open) this.state = { ...this.state, notice: 'しゅるいべつに ならべかえました' }
  }

  /** 中身（項目の定義）と人物の数値を差し替え、選択位置を一覧の範囲に収め直す */
  private applyRefresh(r: FieldMenuRefresh): void {
    if (!this.data) return
    let data = this.data
    if (r.party && r.party.length > 0) {
      data = {
        ...data,
        party: data.party.map((p) => {
          const s = r.party?.find((x) => x.id === p.id)
          return s ? { ...p, ...s } : p
        }),
      }
    }
    if (r.items) {
      data = { ...data, items: r.items }
      for (const d of r.items)
        this.contents[d.id] = resolveContent(d.label, screenKindOfItem(d), d.content)
    }
    this.data = data
    const st = this.state
    if (st.open && st.nav) {
      const c = this.contents[st.screen]
      if (c) this.state = { ...st, nav: clampNav(st.nav, this.screenCtx(c)) }
    }
    this.dirty = true
  }

  private startTransition(screen: string, nav: ScreenNav, reverse: boolean): void {
    if (transitionDurationMs(this.timing) <= 0) return
    this.trans = { screen, nav, reverse, elapsed: 0 }
  }

  // ---- 描画 ----

  private screenCtx(content: ResolvedContent): ScreenCtx {
    return {
      content,
      partyCount: this.partyCount(),
      partyIds: this.data?.party.map((p) => p.id) ?? [],
      slotFilled: this.slots.map((s) => s !== null),
      ...(this.slotLoadable ? { slotLoadable: this.slotLoadable } : {}),
      settings: this.state.open ? this.state.settings : {},
    }
  }

  private screenLayout(screen: string, nav: ScreenNav, open: boolean): ScreenLayout {
    const c = this.contents[screen]
    const items = this.itemViews()
    const top = computeMenuLayout(
      this.w,
      this.h,
      items.length,
      this.data?.party.length ?? 0,
      this.timed
    )
    const ctx = this.screenCtx(c)
    const layout = computeScreenLayout({
      kind: c.kind,
      base: top.base,
      partyCount: this.partyCount(),
      tabCount: c.tabs.length,
      listCount: listCount(ctx, nav),
      cursor: nav.list,
      reserveTimer: this.timed,
      confirmOpen: open && nav.focus === 'confirm',
      prevRowStart: this.scrolls.get(screen) ?? 0,
      perParty: c.kind === 'appstore' && appstoreHasParty(c),
      headerCount:
        c.kind === 'equip'
          ? (c.headerByParty[this.data?.party[nav.party]?.id ?? '']?.length ?? 0)
          : 0,
    })
    this.scrolls.set(screen, layout.rowStart)
    return layout
  }

  private redraw(): void {
    this.dirty = false
    const data = this.data
    const st = this.state
    if (!data) return
    for (const c of this.staticLayer.removeChildren()) c.destroy({ children: true })
    this.artTop.removeChildren()
    this.artDeep.removeChildren()
    for (const f of this.figures) f.display.visible = false
    this.artIndex = 0
    this.clipIndex = 0
    this.blink = null
    const S = this.staticLayer
    const items = this.itemViews()
    const lay = computeMenuLayout(this.w, this.h, items.length, data.party.length, this.timed)
    // 背景は画面全体（基準面の外の黒帯まで）に敷く
    S.addChild(new Graphics().rect(0, 0, this.w, this.h).fill({ color: BACKDROP_COLOR }))
    const t = this.trans
    const interactive = !t
    const inScreen = st.open && st.screen !== TOP_SCREEN
    // 描くべき深い画面（遷移中は遷移先／遷移元、そうでなければ開いている画面）
    const deepId = t ? t.screen : inScreen && st.open ? st.screen : null
    const deepNav = t ? t.nav : inScreen && st.open ? st.nav : null
    let frame: Rect = lay.itemWindow
    let topAlpha = deepId ? 0 : 1
    let deepAlpha = deepId ? 1 : 0
    let sl: ScreenLayout | null = null
    if (deepId && deepNav) {
      sl = this.screenLayout(deepId, deepNav, interactive)
      frame = sl.primary
      if (t) {
        const sample = sampleMenuTransition(
          t.elapsed,
          this.timing,
          lay.itemWindow,
          this.screenLayout(deepId, deepNav, false).primary,
          t.reverse
        )
        frame = sample.frame
        topAlpha = sample.fromAlpha
        deepAlpha = sample.toAlpha
      }
    }
    // 再利用する枠（右上の項目窓 ⇄ 項目画面の本体窓）
    this.panel(S, frame, lay)
    if (topAlpha > 0) {
      const top = new Container()
      top.alpha = topAlpha
      this.drawTopContents(top, items, st, lay, interactive && !inScreen, data)
      S.addChild(top)
    }
    if (deepAlpha > 0 && deepId && deepNav && sl) {
      const deep = new Container()
      deep.alpha = deepAlpha
      this.drawScreenContents(deep, deepId, deepNav, sl, lay, interactive)
      S.addChild(deep)
    }
    // 絵も窓の文字と一緒にフェードする
    this.artTop.alpha = topAlpha
    this.artDeep.alpha = deepAlpha
    this.drawBand(S, st, lay, data)
  }

  private drawTopContents(
    C: Container,
    items: FieldMenuItemView[],
    st: FieldMenuState,
    lay: MenuLayout,
    interactive: boolean,
    data: FieldMenuOpenData
  ): void {
    // 左のパーティ（項目選択中は何も強調しない）
    data.party
      .slice(0, lay.partySlots.length)
      .forEach((p, i) =>
        this.drawPartySlot(C, p, lay.partySlots[i], lay, false, false, this.artTop, false)
      )
    items.forEach((it, i) => {
      const r = lay.itemRows[i]
      C.addChild(
        this.text(
          it.label,
          lay.fonts.row,
          it.enabled ? WHITE : GRAY,
          r.x + r.h * 1.4,
          r.y + r.h / 2,
          'left'
        )
      )
      if (st.open && i === st.cursor)
        this.placeHand(C, { left: r.x + r.h * 1.4, cy: r.y + r.h / 2, height: r.h * 0.6 }, true)
      if (interactive)
        this.hit(C, r, (e) => {
          if (e.button === 2) return
          this.dispatch({ type: 'tap', index: itemRowAt(lay.itemRows, e.global.x, e.global.y) })
        })
    })
  }

  private drawScreenContents(
    C: Container,
    id: string,
    nav: ScreenNav,
    sl: ScreenLayout,
    lay: MenuLayout,
    interactive: boolean
  ): void {
    const content = this.contents[id]
    const data = this.data!
    const ctx = this.screenCtx(content)
    const st = this.state
    const notice = st.open ? st.notice : null
    const k = content.kind
    // 説明バー（上端）
    this.panel(C, sl.desc, lay)
    C.addChild(
      this.fitText(
        screenDescription(nav, ctx, notice),
        sl.fonts.desc,
        notice ? NOTICE_COLOR : WHITE,
        sl.desc.x + sl.desc.h * 0.4,
        sl.desc.y + sl.desc.h / 2,
        'left',
        sl.desc.w - sl.desc.h * 0.8
      )
    )
    // 指の列（階層ごとの選択位置。いまの階層は常時、上の階層は点滅 #1223）と、各階層の指の置き場
    const marks = fieldMenuHandMarks(k, nav)
    const handKey = `${k}:${marks.map((m) => `${m.level}${m.solid ? '!' : ''}`).join(',')}`
    if (handKey !== this.handKey) {
      this.handKey = handKey
      this.blinkMs = 0
    }
    const anchors = new Map<string, FieldHandAnchor>()
    // 左の人物（どうぐ・まほう・そうび・ませき・ジョブ）。選んでいる段階に入ってから強調する
    sl.party.forEach((r, i) => {
      const p = data.party[i]
      if (!p) return
      const targeting = nav.focus === 'target'
      const emphasize = targeting
        ? i === nav.target
        : i === nav.party &&
          (nav.focus === 'party' || ((k === 'party-list' || k === 'equip') && nav.focus === 'list'))
      anchors.set(
        fieldHandSlotKey('party', i),
        this.drawPartySlot(
          C,
          p,
          r,
          lay,
          emphasize,
          true,
          this.artDeep,
          true,
          targeting ? '対象' : '選択中'
        )
      )
      if (interactive)
        this.hit(C, r, (e) => {
          if (e.button !== 2) this.dispatch({ type: 'select', target: 'party', index: i })
        })
    })
    // タブ（サブコマンド）
    sl.tabs.forEach((r, i) => {
      this.panel(C, r, lay)
      // 長いラベルでも指（手の幅 + 間隔）と文字がタブの中に収まるよう、字を最初から縮めた大きさで作り、指の置き場の分だけ右へ寄せる
      const tabHandH = r.h * 0.55
      const pad = r.h * 0.15
      const room = r.w - fieldHandLane(tabHandH) - pad * 2
      const tabColor = i === nav.tab && nav.focus !== 'tab' ? NOTICE_COLOR : WHITE
      const tabText = content.tabs[i].label
      const probe = this.text(tabText, sl.fonts.tab, tabColor, 0, 0, 'center')
      const natural = textWidth(probe)
      probe.destroy()
      const tabSize = natural > room ? Math.max(1, sl.fonts.tab * (room / natural)) : sl.fonts.tab
      const label = this.text(
        tabText,
        tabSize,
        tabColor,
        r.x + r.w / 2 + r.h * 0.2,
        r.y + r.h / 2,
        'center'
      )
      const lw = textWidth(label)
      label.x = Math.max(label.x, r.x + pad + fieldHandLane(tabHandH) + lw / 2)
      C.addChild(label)
      anchors.set(fieldHandSlotKey('tab', i), this.textAnchor(label, tabHandH))
      if (interactive)
        this.hit(C, r, (e) => {
          if (e.button !== 2) this.dispatch({ type: 'select', target: 'tab', index: i })
        })
    })
    // 本体の窓の中身
    if (k === 'status') this.drawStatus(C, nav, sl, lay, interactive, content)
    else {
      if (k === 'appstore' && appstoreHasParty(content))
        this.drawPersonNav(C, sl, lay, interactive, this.data?.party[nav.party]?.name ?? '')
      if (k === 'equip') this.drawEquipHeader(C, nav, sl, content)
      this.drawList(C, nav, ctx, sl, interactive, anchors)
    }
    // 確認窓より下の階層の指（確認窓の指は窓の上に描く）
    this.drawHands(
      C,
      marks.filter((m) => m.level !== 'confirm'),
      anchors
    )
    // 確認窓
    if (sl.confirm) {
      const cf = sl.confirm
      const selling = isSellTab(content, nav.tab)
      this.panel(C, cf.frame, lay, true)
      const label =
        k === 'save'
          ? `スロット${nav.list + 1}に上書きしますか？`
          : k === 'load'
            ? `スロット${nav.list + 1}をロードしますか？`
            : buyConfirmMessage(listEntries(ctx, nav)[nav.list], selling)
      // 品名が長いと窓からはみ出すので、窓の幅に縮めて収める (#1085)
      C.addChild(
        this.fitText(
          label,
          sl.fonts.row,
          WHITE,
          cf.message.x + cf.message.w / 2,
          cf.message.y + cf.message.h / 2,
          'center',
          cf.message.w - sl.fonts.row
        )
      )
      const names = confirmChoices(k, selling)
      cf.options.forEach((r, i) => {
        const choice = this.text(
          names[i],
          sl.fonts.row,
          WHITE,
          r.x + r.w / 2,
          r.y + r.h / 2,
          'center'
        )
        C.addChild(choice)
        anchors.set(fieldHandSlotKey('confirm', i), this.textAnchor(choice, r.h * 0.6))
        if (interactive)
          this.hit(C, r, (e) => {
            if (e.button !== 2) this.dispatch({ type: 'select', target: 'confirm', index: i })
          })
      })
      this.drawHands(
        C,
        marks.filter((m) => m.level === 'confirm'),
        anchors
      )
    }
  }

  /** 指の列を描く。置き場（`anchors`）が無い階層・見えていない行は出さない */
  private drawHands(
    C: Container,
    marks: readonly FieldHandMark[],
    anchors: ReadonlyMap<string, FieldHandAnchor>
  ): void {
    for (const m of marks) {
      const a = anchors.get(fieldHandSlotKey(m.level, m.index))
      if (a) this.placeHand(C, a, m.solid)
    }
  }

  /** 指を 1 つ置く。常時は `C` に、点滅は点滅の入れ物（無ければ `C` に作る）に入れる */
  private placeHand(C: Container, a: FieldHandAnchor, solid: boolean): void {
    const h = this.hand(fieldHandLeft(a.left, a.height), a.cy, a.height)
    if (solid) {
      C.addChild(h)
      return
    }
    if (!this.blink) {
      this.blink = new Container()
      this.blink.eventMode = 'none'
      this.blink.alpha = fieldHandBlinkAlpha(this.blinkMs)
      C.addChild(this.blink)
    }
    this.blink.addChild(h)
  }

  /** 文字の指の置き場。左端は実際の文字の左端（中央寄せ・右寄せは測った幅から） */
  private textAnchor(t: PixiText, height: number): FieldHandAnchor {
    const left = t.anchor.x === 0 ? t.x : t.x - textWidth(t) * t.anchor.x
    return { left, cy: t.y, height }
  }

  private drawList(
    C: Container,
    nav: ScreenNav,
    ctx: ScreenCtx,
    sl: ScreenLayout,
    interactive: boolean,
    anchors: Map<string, FieldHandAnchor>
  ): void {
    const k = ctx.content.kind
    const total = listCount(ctx, nav)
    if (total === 0) {
      C.addChild(
        this.text(
          MENU_EMPTY_BODY,
          sl.fonts.row,
          GRAY,
          sl.primary.x + sl.primary.w / 2,
          sl.primary.y + sl.primary.h / 2,
          'center'
        )
      )
      return
    }
    sl.rows.forEach((r, vi) => {
      const i = sl.rowStart + vi
      let label = ''
      let detail = ''
      let enabled = true
      if (isSlotKind(k)) {
        label = `スロット${i + 1}`
        detail = this.slots[i] ?? 'あき'
        enabled = true
      } else if (k === 'config') {
        const o = ctx.content.options[i]
        label = o.label
        detail = `< ${o.choices[optionValue(ctx, o)]} >`
      } else {
        const e = listEntries(ctx, nav)[i]
        label = e.label
        detail = e.detail ?? ''
        enabled = e.enabled !== false
      }
      const color = enabled ? WHITE : GRAY
      // アプリストアの品の画像（あれば小さく。読めない・未指定は文字だけ）
      const tex = k === 'appstore' ? this.imageOf(listEntries(ctx, nav)[i]?.image) : null
      // 行頭に指の置き場（手の幅 + 間隔）を取り、その右から画像・文字を置く。指は画像があれば画像を、無ければ文字を指す
      const handH = r.h * 0.6
      const x0 = r.x + r.h * 0.15 + fieldHandLane(handH)
      const thumb = r.h * 0.86
      // 指は実際に置いた画像の左端を指す（長辺で縮めるので、細長い画像は左に余白が出る）
      const thumbLeft = tex
        ? this.placeThumb(C, tex, x0 + thumb / 2, r.y + r.h * 0.5, thumb, !enabled)
        : x0
      C.addChild(
        this.text(
          label,
          sl.fonts.row,
          color,
          tex ? x0 + thumb + r.h * 0.62 : x0,
          r.y + r.h / 2,
          'left'
        )
      )
      anchors.set(fieldHandSlotKey('list', i), {
        left: thumbLeft,
        cy: r.y + r.h / 2,
        height: handH,
      })
      if (detail)
        C.addChild(
          this.text(detail, sl.fonts.row, color, r.x + r.w - r.h * 0.5, r.y + r.h / 2, 'right')
        )
      if (interactive)
        this.hit(C, r, (e) => {
          if (e.button !== 2) this.dispatch({ type: 'select', target: 'list', index: i })
        })
    })
  }

  /** 人物の前・次ボタン（ステータス・アプリストア）。`name` があれば中央に人物名の枠を出す */
  private drawPersonNav(
    C: Container,
    sl: ScreenLayout,
    lay: MenuLayout,
    interactive: boolean,
    name?: string
  ): void {
    if (!sl.statusNav) return
    for (const [r, label, target] of [
      [sl.statusNav.prev, '◀ 前', 'prev'],
      [sl.statusNav.next, '次 ▶', 'next'],
    ] as const) {
      this.panel(C, r, lay)
      C.addChild(this.text(label, sl.fonts.tab, WHITE, r.x + r.w / 2, r.y + r.h / 2, 'center'))
      if (interactive)
        this.hit(C, r, (e) => {
          if (e.button !== 2) this.dispatch({ type: 'select', target, index: 0 })
        })
    }
    if (name) {
      const l = sl.statusNav.label
      C.addChild(
        this.text(name, sl.fonts.tab, NOTICE_COLOR, l.x + l.w / 2, l.y + l.h / 2, 'center')
      )
    }
  }

  /** そうび画面の見出し行（2 枠の現在の装備）。選んだ人物の分 */
  private drawEquipHeader(
    C: Container,
    nav: ScreenNav,
    sl: ScreenLayout,
    content: ResolvedContent
  ): void {
    const pid = this.data?.party[nav.party]?.id
    const rows = (pid !== undefined ? content.headerByParty[pid] : undefined) ?? []
    sl.header.forEach((r, i) => {
      const row = rows[i]
      if (!row) return
      const inset = sl.fonts.row
      const label = this.text(
        row.label,
        sl.fonts.row,
        NOTICE_COLOR,
        r.x + inset,
        r.y + r.h / 2,
        'left'
      )
      C.addChild(label)
      // 値は項目名に重ならない幅に収める
      C.addChild(
        this.fitText(
          row.value,
          sl.fonts.row,
          WHITE,
          r.x + r.w - inset,
          r.y + r.h / 2,
          'right',
          r.w - inset * 3 - textWidth(label)
        )
      )
    })
  }

  /** 一覧の画像の絵。URL が無い・読めなかったときは null（文字だけで出す） */
  private imageOf(url: string | undefined): Texture | null {
    if (!url) return null
    return this.data?.images?.[url] ?? null
  }

  /** 小さな絵（中心 (cx, cy)・一辺 size に収める）。選べない行は暗く。実際に置いた左端 x を返す */
  private placeThumb(
    C: Container,
    tex: Texture,
    cx: number,
    cy: number,
    size: number,
    dim: boolean
  ): number {
    const sp = new Sprite(tex)
    sp.anchor.set(0.5)
    const scale = size / Math.max(tex.width, tex.height, 1)
    sp.scale.set(scale)
    sp.position.set(cx, cy)
    if (dim) sp.alpha = 0.45
    sp.eventMode = 'none'
    C.addChild(sp)
    return cx - (tex.width * scale) / 2
  }

  private drawStatus(
    C: Container,
    nav: ScreenNav,
    sl: ScreenLayout,
    lay: MenuLayout,
    interactive: boolean,
    content: ResolvedContent
  ): void {
    const p = this.data!.party[nav.party]
    const P = sl.primary
    const f = sl.fonts.row
    this.drawPersonNav(C, sl, lay, interactive)
    if (!p) {
      C.addChild(this.text(MENU_EMPTY_BODY, f, GRAY, P.x + P.w / 2, P.y + P.h / 2, 'center'))
      return
    }
    if (this.opts.statusLayout === 'ff') {
      this.drawStatusFf(C, p, sl, lay, content)
      return
    }
    const x0 = P.x + P.w * 0.08
    // 経験値 (#1186)。1 行にまとめる
    const exp = this.opts.exp ? p.exp : undefined
    // 定義側・実状態にある項目だけ出す（無い項目は出さない）
    const extras = content.statusByParty[p.id] ?? []
    const lines: string[] = [
      `${p.name} ${p.level === undefined ? 'Lv --' : `Lv ${p.level}`}`,
      `HP  ${p.hp} / ${p.maxHp}`,
      ...(p.mp !== undefined ? [`MP  ${p.mp} / ${p.maxMp ?? p.mp}`] : []),
      `ちから ${p.atk ?? '--'} まもり ${p.def ?? '--'} すばやさ ${p.agi ?? '--'}`,
      ...(exp ? [`${EXP_LABEL} ${exp.exp}  ${NEXT_LABEL} ${nextValue(exp)}`] : []),
      ...extras.map((row) => `${row.label}  ${row.value}`),
    ]
    // 行数が 8 行を超えるときだけ、最後の行が枠の下端に収まるよう行間と字を詰める（8 行までは従来と同じ 0.1 刻み）
    const FIT_LINES = 8
    let lh = P.h * 0.1
    let size = f
    if (lines.length > FIT_LINES) {
      lh = (P.h * 0.1 * (FIT_LINES - 1)) / (lines.length - 1)
      size = Math.min(f, Math.max(f * 0.6, lh / 1.4))
    }
    lines.forEach((s, i) => {
      C.addChild(this.text(s, size, WHITE, x0, P.y + P.h * 0.2 + i * lh, 'left'))
    })
    this.placeArt(this.artDeep, p.texture, P.h * 0.5, P.x + P.w * 0.8, P.y + P.h * 0.9)
  }

  /** FF5・FF6 風の領域配置 (#1191)。領域と中の項目は `computeStatusLayout` が決め、ここは順に描くだけ */
  private drawStatusFf(
    C: Container,
    p: FieldMenuPartyView,
    sl: ScreenLayout,
    lay: MenuLayout,
    content: ResolvedContent
  ): void {
    const regions = computeStatusLayout({
      area: statusArea(sl.primary, lay.base.h),
      font: sl.fonts.row,
      person: p,
      // 定義側・実状態にある項目だけ出す（無い項目は出さない）
      extraRows: content.statusByParty[p.id] ?? [],
      // 経験値 (#1186) は最下段の全幅の帯（2 列）
      bandRows: expStatusRows(this.opts.exp ? p.exp : undefined),
    })
    for (const r of regions) {
      this.panel(C, r.rect, lay)
      if (r.id === 'portrait') this.placePortrait(p, r.rect)
      for (const c of r.cells) {
        const cy = c.rect.y + c.rect.h / 2
        const left = c.tone === 'name' ? WHITE : NOTICE_COLOR
        C.addChild(this.text(c.label, c.labelSize, left, c.rect.x, cy, 'left'))
        if (c.pair) {
          // 現在値・「/」・最大値を別々の位置に右揃え（HP と MP で桁がそろう）
          const q = c.pair
          C.addChild(this.text(q.cur, c.valueSize, WHITE, q.curRight, cy, 'right'))
          C.addChild(this.text('/', c.valueSize, WHITE, q.slashX, cy, 'center'))
          C.addChild(this.text(q.max, c.valueSize, WHITE, q.maxRight, cy, 'right'))
        } else
          C.addChild(
            this.text(c.value, c.valueSize, WHITE, c.valueRight ?? c.rect.x + c.rect.w, cy, 'right')
          )
      }
    }
  }

  /**
   * ステータスの人物の絵の枠に絵を置く。絵の層は他の領域の文字より上にあるので、枠の矩形で切り抜く
   * （アクスタの台座・斜めに落ちる影が、枠の外の領域・下の「戻る」にかからないように）
   */
  private placePortrait(p: FieldMenuPartyView, R: Rect): void {
    this.placeFitted(this.artDeep, p.texture, R)
  }

  /**
   * 絵を枠 R に収めて置く (#1211)。大きさ・足元は `fitPortrait`、枠の外へ出るアクスタの台座・斜めの影は枠の矩形で切り抜く
   * （絵の層は他の領域の文字より上にあるので、隣の枠・下の「戻る」にかからないように）。切り抜きは絵ごとに 1 組を使い回す。
   * 実際に置いた絵の左端 x を返す（絵が無いときは枠の左端。指の基準 #1223）。
   */
  private placeFitted(layer: Container, tex: Texture | null, R: Rect): number {
    const idx = this.clipIndex++
    let slot = this.clips[idx]
    if (!slot) {
      slot = { clip: new Container(), mask: new Graphics() }
      this.clips[idx] = slot
    }
    const { clip, mask } = slot
    clip.removeChildren()
    mask.clear().rect(R.x, R.y, R.w, R.h).fill({ color: WHITE })
    clip.addChild(mask)
    clip.mask = mask
    layer.addChild(clip)
    if (!tex) return R.x
    const fit = fitPortrait(R, tex.width, tex.height, this.useAcrylic)
    this.placeArt(clip, tex, fit.height, fit.x, fit.y)
    return portraitLeft(fit, tex.width, tex.height)
  }

  private readonly clips: { clip: Container; mask: Graphics }[] = []
  private clipIndex = 0

  private artIndex = 0

  private drawPartySlot(
    C: Container,
    p: FieldMenuPartyView,
    r: Rect,
    lay: MenuLayout,
    emphasize: boolean,
    compact: boolean,
    art: Container,
    handLane: boolean,
    markLabel = '選択中'
  ): FieldHandAnchor {
    this.panel(C, r, lay, emphasize)
    if (emphasize)
      C.addChild(new Graphics().rect(r.x, r.y, r.w, r.h).fill({ color: WHITE, alpha: 0.16 }))
    const baseSize = compact ? lay.fonts.party * 0.8 : lay.fonts.party
    // 指の置き場 (#1223)。指を出す画面（項目画面）だけ枠の左に手の幅 + 間隔を空け、絵をその分右へずらして小さくする
    // （文字は動かさない・縮めない）。手の高さは文字の大きさ。トップ（項目選択中）は指を出さないので空けない
    const handH = baseSize
    const lane = handLane ? fieldHandLane(handH) : 0
    const artX = r.x + r.h * 0.05 + lane
    // 絵は左端の正方形に収める (#1211)。台座・影が隣の枠にはみ出さない
    const artLeft = this.placeFitted(art, p.texture, {
      x: artX,
      y: r.y,
      w: r.h * 1.2 - lane,
      h: r.h,
    })
    const tx = r.x + r.h * 1.4
    const right = r.x + r.w - r.h * 0.3
    const lv = p.level === undefined ? 'Lv --' : `Lv ${p.level}`
    const hp = `HP  ${p.hp} / ${p.maxHp}`
    // 「いま選択中」の表示（矢印でなくアクスタ側に出す。戦闘と同じ見方）
    const mark = emphasize ? markLabel : null
    const size = baseSize
    // 指は名前の行の縦中心で、実際に置かれた絵の左端を指す（縦長の絵でも間隔が一定）
    const anchorAt = (cy: number): FieldHandAnchor => ({ left: artLeft, cy, height: handH })
    // 経験値 (#1186): 「次のレベルまで N」を最下段に 1 行足す。段が増えるので行の位置を詰め直す
    const exp = this.opts.exp ? p.exp : undefined
    if (exp) {
      const next = nextValue(exp)
      // 人物ごとに大きさが揺れないよう、値の幅は 3 桁（MAX と同じ幅）を下限に見積もる（それ以上の桁は枠からはみ出さない大きさまで縮める）
      // 狭い枠は文字の置き場が足りないので、この 1 行だけ左右を少し広く使う（左はアクスタの足元の外、右は枠の端の近く）
      const ex = compact ? r.x + r.h * 1.2 : tx
      const eRight = compact ? r.x + r.w - r.h * 0.12 : right
      const fit = (v: string): number =>
        fitSize(size * 0.85, eRight - ex, NEXT_LABEL, v, size * 0.5)
      const expSize = Math.min(fit('999'), fit(next))
      const yAt = (f: number): number => r.y + r.h * f
      // 狭い枠: 名前 / Lv（と選択中）/ HP / 次のレベルまで の 4 段。通常の枠: 名前と Lv / HP（と選択中）/ 次のレベルまで の 3 段
      const yExp = yAt(compact ? 0.83 : 0.8)
      C.addChild(this.text(p.name, size, WHITE, tx, yAt(compact ? 0.17 : 0.2), 'left'))
      if (compact) {
        C.addChild(this.text(lv, size, WHITE, tx, yAt(0.39), 'left'))
        if (mark) C.addChild(this.text(mark, size * 0.85, NOTICE_COLOR, right, yAt(0.39), 'right'))
        C.addChild(this.text(hp, size, WHITE, tx, yAt(0.61), 'left'))
      } else {
        C.addChild(this.text(lv, size, WHITE, right, yAt(0.2), 'right'))
        C.addChild(this.text(hp, size, WHITE, tx, yAt(0.5), 'left'))
        if (mark) C.addChild(this.text(mark, size * 0.8, NOTICE_COLOR, right, yAt(0.5), 'right'))
      }
      C.addChild(this.text(NEXT_LABEL, expSize, NOTICE_COLOR, ex, yExp, 'left'))
      C.addChild(this.text(next, expSize, WHITE, eRight, yExp, 'right'))
      return anchorAt(yAt(compact ? 0.17 : 0.2))
    }
    if (compact) {
      // 狭い枠: 名前 / Lv（と選択中）/ HP の3段
      C.addChild(this.text(p.name, size, WHITE, tx, r.y + r.h * 0.22, 'left'))
      C.addChild(this.text(lv, size, WHITE, tx, r.y + r.h * 0.5, 'left'))
      if (mark)
        C.addChild(this.text(mark, size * 0.85, NOTICE_COLOR, right, r.y + r.h * 0.5, 'right'))
      C.addChild(this.text(hp, size, WHITE, tx, r.y + r.h * 0.78, 'left'))
      return anchorAt(r.y + r.h * 0.22)
    }
    C.addChild(this.text(p.name, size, WHITE, tx, r.y + r.h * 0.3, 'left'))
    C.addChild(this.text(lv, size, WHITE, right, r.y + r.h * 0.3, 'right'))
    C.addChild(this.text(hp, size, WHITE, tx, r.y + r.h * 0.7, 'left'))
    if (mark)
      C.addChild(this.text(mark, size * 0.8, NOTICE_COLOR, right, r.y + r.h * 0.72, 'right'))
    return anchorAt(r.y + r.h * 0.3)
  }

  /** アクスタ姿（足元 (x, y)、高さ height）。絵が無ければ何もしない */
  private placeArt(
    layer: Container,
    tex: Texture | null,
    height: number,
    x: number,
    y: number
  ): void {
    if (!tex) return
    const idx = this.artIndex++
    if (this.useAcrylic) {
      let fig = this.figures[idx]
      if (!fig) {
        fig = new FieldAcrylicFigure(this.opts.acrylicParams)
        this.figures[idx] = fig
      }
      fig.update(tex, height, false, x, y)
      layer.addChild(fig.display)
    }
    let sp = this.sprites[idx]
    if (!sp) {
      sp = new Sprite(tex)
      sp.anchor.set(0.5, 1)
      this.sprites[idx] = sp
    }
    sp.texture = tex
    sp.scale.set(height / tex.height)
    sp.position.set(x, y)
    layer.addChild(sp)
  }

  private drawBand(
    S: Container,
    st: FieldMenuState,
    lay: MenuLayout,
    data: FieldMenuOpenData
  ): void {
    const b = lay.backButton
    // 「◀戻る」ボタン（情報帯の左端。1タップで1階層戻る）
    this.panel(S, b, lay)
    S.addChild(
      this.text(MENU_BACK_LABEL, lay.fonts.band, WHITE, b.x + b.w / 2, b.y + b.h / 2, 'center')
    )
    if (!this.trans)
      this.hit(S, b, (e) => {
        if (e.button !== 2) this.dispatch({ type: 'back' })
      })
    const r = lay.band
    S.addChild(
      this.text(formatInfoBand(data.info), lay.fonts.band, WHITE, r.x, r.y + r.h * 0.27, 'left')
    )
    // 案内は常に出す。通知（選べない項目の理由など）があるときは理由に替える
    const notice = st.open ? st.notice : null
    const msg = notice ?? menuHint(st)
    S.addChild(
      this.text(
        msg,
        lay.fonts.hint,
        notice ? NOTICE_COLOR : HINT_COLOR,
        r.x,
        r.y + r.h * 0.74,
        'left'
      )
    )
  }

  private hit(
    parent: Container,
    r: Rect,
    onDown: (e: { button: number; global: { x: number; y: number } }) => void
  ): void {
    const g = new Graphics().rect(r.x, r.y, r.w, r.h).fill({ color: 0xffffff, alpha: 0.001 })
    g.eventMode = 'static'
    g.cursor = 'pointer'
    g.on('pointerdown', onDown)
    parent.addChild(g)
  }

  /** ff-blue の窓（帯グラデーション・白枠・角丸）。寸法はテーマに持たせない。`strong` = 枠を太く黄みにして目立たせる */
  private panel(S: Container, r: Rect, lay: MenuLayout, strong = false): void {
    const g = new Container()
    const radius = lay.base.h * 0.012
    const line = Math.max(2, lay.base.h * (strong ? 0.008 : 0.004))
    const bands = new Graphics()
    for (const band of computeBands(Math.round(r.h))) {
      bands
        .rect(r.x, r.y + band.y, r.w, band.h)
        .fill({ color: band.color, alpha: FF_BLUE_PANEL_ALPHA })
    }
    const mask = new Graphics().roundRect(r.x, r.y, r.w, r.h, radius).fill({ color: WHITE })
    bands.mask = mask
    const frame = new Graphics()
      .roundRect(r.x, r.y, r.w, r.h, radius)
      .stroke({ width: line, color: strong ? NOTICE_COLOR : WHITE })
    g.addChild(bands, mask, frame)
    S.addChild(g)
  }

  private text(
    s: string,
    size: number,
    color: number,
    x: number,
    y: number,
    align: 'left' | 'center' | 'right'
  ): PixiText {
    const t = new PixiText({
      text: s,
      style: {
        fontFamily: FONT_FAMILY,
        fontSize: size,
        fill: color,
        padding: Math.ceil(size * 0.3),
        dropShadow:
          color === GRAY ? false : { ...FF_BLUE_TEXT_SHADOW, distance: Math.max(1, size / 14) },
      },
    })
    t.anchor.set(align === 'left' ? 0 : align === 'center' ? 0.5 : 1, 0.5)
    t.position.set(x, y)
    t.eventMode = 'none'
    return t
  }

  /** `room` の幅を超える文は、超えた比率だけ字を縮めて作り直す */
  private fitText(
    s: string,
    size: number,
    color: number,
    x: number,
    y: number,
    align: 'left' | 'center' | 'right',
    room: number
  ): PixiText {
    const t = this.text(s, size, color, x, y, align)
    const natural = textWidth(t)
    if (natural <= room) return t
    t.destroy()
    return this.text(s, Math.max(1, size * (room / natural)), color, x, y, align)
  }

  /** 手の形カーソル (#744・#1067)。戦闘の手と同じ共通部品（右向き）を行の高さに合わせて拡大する。画像があれば画像、無ければドット絵。`cy` は文字の縦中心で、指の先をそこへ合わせる (#1188) */
  private hand(x: number, cy: number, height: number): Container {
    return createHandCursor(
      x,
      handTopForFingerAt(cy, height),
      height,
      'right',
      this.data?.handTexture ?? null
    )
  }

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    for (const f of this.figures) f?.destroy()
    super.destroy(options)
  }
}

/**
 * 文字の幅。`.width` は canvas 2D context が使えない環境（jsdom のユニットテスト等）で例外を投げるので、
 * そのときは文字数からの見積もり（`emWidth`）で返す（`TelopLayer.measureTextWidth` と同じ既知の防御）
 */
function textWidth(t: PixiText): number {
  try {
    return t.width
  } catch {
    return emWidth(t.text) * Number(t.style.fontSize)
  }
}

/** フィールド面の右上隅の ≡ ボタンを描く（三本線の図形。絵文字は使わない）。位置・大きさは `computeMenuButtonRect` */
export function drawMenuButton(g: Graphics, r: Rect): Graphics {
  g.clear()
  const radius = r.h * 0.18
  g.roundRect(r.x, r.y, r.w, r.h, radius).fill({ color: FF_BLUE_BOTTOM_COLOR, alpha: 0.85 })
  g.roundRect(r.x, r.y, r.w, r.h, radius).stroke({ width: Math.max(2, r.h * 0.05), color: WHITE })
  const lineH = r.h * 0.09
  for (const f of [0.3, 0.5, 0.7])
    g.rect(r.x + r.w * 0.22, r.y + r.h * f - lineH / 2, r.w * 0.56, lineH).fill({ color: WHITE })
  return g
}
