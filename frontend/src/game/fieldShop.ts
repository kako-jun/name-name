/**
 * 一枚絵フィールドの店 (#1085)。脚本の `[買い物: id, …]` の品を、全画面メニュー (#880) のアプリストアの画面
 * （一覧 → 「買う／やめる」の確認）にそのまま載せる。DOM / PixiJS に触れない。
 * 値段は `[アイテム]` の `価格`。刀・防具（`売り物:`）は `items` に入らないので、ここでは扱わない（アプリストア #881 だけ）。
 */
import type { EventCommand } from '../types'
import type { BattleItemEntry } from './battleMenu'
import { strippedShopEvents, type FieldScriptEvents } from './fieldScript'
import type { FieldMenuItemDef } from './fieldMenu'
import type { FieldUseOutcome, FieldUseRequest } from './FieldMenuScreen'
import type { MenuEntry } from './fieldMenuScreens'
import { blockText, formatPrice } from './gearMenu'
import { MAX_OWNED_PER_ITEM } from './gearShop'
import { applyGoldChange } from './goldEffect'
import { hasOwn, safeAssign } from './ownProperty'

/** 店の画面の id（メニュー項目としては並ばない） */
export const SHOP_SCREEN_ID = 'shop'

export interface FieldShopDeps {
  /** ゲームの全アイテム（`[アイテム]`） */
  items: readonly BattleItemEntry[]
  getInventory(): Record<string, number>
  setInventory(inv: Record<string, number>): void
  getGold(): number
  setGold(gold: number): void
  currencyName?: string
}

export interface FieldShop {
  /** いまの所持金・所持数を反映した画面の定義 */
  screen(): FieldMenuItemDef
  /** 画面の「買う」。1 回で 1 個 */
  use(req: FieldUseRequest): FieldUseOutcome
}

/** `[買い物:]` の id を品に引き当てる。無い id は警告して省く。1 つも無ければ null（店を開かない） */
export function createFieldShop(
  ids: readonly string[],
  deps: FieldShopDeps,
  warn: (msg: string) => void = (m) => console.warn(m)
): FieldShop | null {
  const goods: BattleItemEntry[] = []
  for (const id of ids) {
    const item = deps.items.find((i) => i.id === id)
    if (!item) warn(`[field] [買い物:] の "${id}" は [アイテム] にありません（並べません）`)
    else if (!goods.includes(item)) goods.push(item)
  }
  if (goods.length === 0) return null

  const owned = (id: string): number => {
    const inv = deps.getInventory()
    return hasOwn(inv, id) ? inv[id] : 0
  }
  const soldOut = (item: BattleItemEntry): boolean =>
    !!(item.key || item.unique) && owned(item.id) > 0
  /** 買えない理由。買えるなら undefined */
  const blocked = (item: BattleItemEntry): string | undefined => {
    if (soldOut(item)) return '売り切れです'
    if (item.price === undefined) return '値段が決まっていません'
    if (owned(item.id) >= MAX_OWNED_PER_ITEM) return 'これ以上持てません'
    if (deps.getGold() < item.price)
      return blockText(
        'notEnoughGold',
        undefined,
        item.price,
        deps.getGold(),
        deps.currencyName ?? '円'
      )
    return undefined
  }
  const entry = (item: BattleItemEntry): MenuEntry => {
    const reason = blocked(item)
    const about = [item.description, `持っている数 ${owned(item.id)}`].filter(Boolean).join('  ')
    return {
      id: item.id,
      label: item.name,
      detail: soldOut(item)
        ? '売り切れ'
        : item.price === undefined
          ? '値段未定'
          : formatPrice(item.price, deps.currencyName),
      enabled: reason === undefined,
      description: reason === undefined ? about : `${item.name}  ${reason}`,
    }
  }
  const screen = (): FieldMenuItemDef => ({
    id: SHOP_SCREEN_ID,
    label: '買い物',
    kind: 'appstore',
    content: {
      description: '買うものを選んでください',
      tabs: [{ label: '買う', entries: goods.map(entry) }],
    },
  })
  const use = (req: FieldUseRequest): FieldUseOutcome => {
    const done = (ok: boolean, notice: string): FieldUseOutcome => ({
      ok,
      notice,
      items: [screen()],
      party: [],
    })
    const item = goods.find((i) => i.id === req.entryId)
    if (!item) return done(false, '売っていない品です')
    const reason = blocked(item)
    if (reason !== undefined || item.price === undefined)
      return done(false, reason ?? 'いまは買えません')
    deps.setGold(applyGoldChange(deps.getGold(), { mode: 'add', amount: -item.price }).gold)
    const inv = { ...deps.getInventory() }
    safeAssign(inv, item.id, owned(item.id) + 1)
    deps.setInventory(inv)
    return done(
      true,
      `${item.name} を ${formatPrice(item.price, deps.currencyName)}で 購入しました`
    )
  }
  return { screen, use }
}

export interface FieldShopControllerDeps extends FieldShopDeps {
  /** 店の画面を開き、閉じたら resolve する */
  openScreen(screen: FieldMenuItemDef): Promise<void>
}

/** 開いている店の持ち主。`startFieldGame` は脚本の `[買い物:]` を `openShop` へ、画面の「買う」を `use` へ渡す */
export function createFieldShopController(deps: FieldShopControllerDeps): {
  openShop(ids: readonly string[]): Promise<void>
  /** 店を開いていなければ null（メニューの項目の「使う」へ回す） */
  use(req: FieldUseRequest): FieldUseOutcome | null
} {
  let shop: FieldShop | null = null
  return {
    async openShop(ids) {
      if (shop) {
        console.warn('[field] 店はすでに開いています（読み飛ばします）')
        return
      }
      shop = createFieldShop(ids, deps)
      if (!shop) return
      try {
        await deps.openScreen(shop.screen())
      } finally {
        shop = null
      }
    },
    use: (req) => (shop ? shop.use(req) : null),
  }
}

/**
 * 脚本の読み込み時に `[買い物:]` を確かめる。開けない買い物（`[メニュー]` なし・並ぶ品が無い）は取り除き、
 * 買い物だけの NPC が固定の `line` に戻るようにする。`events` は書き換えない
 */
export function checkShopCommands(
  events: FieldScriptEvents,
  items: readonly BattleItemEntry[],
  hasMenu: boolean
): { events: FieldScriptEvents; warnings: string[] } {
  const warnings: string[] = []
  const out: FieldScriptEvents = new Map()
  for (const [name, commands] of events) {
    const where = `[field] [イベント ${name}] の [買い物:]`
    let stripped = false
    const strip = (list: readonly EventCommand[]): EventCommand[] =>
      list.flatMap<EventCommand>((c) => {
        if (c.type === 'Condition') return [{ ...c, commands: strip(c.commands) }]
        if (c.type !== 'Shop') return [c]
        if (!hasMenu) {
          warnings.push(`${where} には [メニュー] が必要です（読み飛ばします）`)
          stripped = true
          return []
        }
        const known = c.items.filter((id) => {
          const item = items.find((i) => i.id === id)
          if (!item)
            warnings.push(
              `${where} の "${id}" は店で売れる [アイテム] にありません（並べません。刀・防具はアプリストアだけ）`
            )
          else if (item.price === undefined)
            warnings.push(`${where} の "${id}" に 価格 がありません（買えません）`)
          return !!item
        })
        if (known.length === 0) stripped = true
        return known.length > 0 ? [{ ...c, items: known }] : []
      })
    const kept = strip(commands)
    if (stripped) strippedShopEvents.add(kept)
    out.set(name, kept)
  }
  return { events: out, warnings }
}
