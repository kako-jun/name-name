/**
 * 一枚絵フィールドの店 (#1085)。脚本の `[買い物: id, …]` の品を、全画面メニュー (#880) のアプリストアの画面
 * （一覧 → 「買う／やめる」の確認）にそのまま載せる。DOM / PixiJS に触れない。
 * 値段は `[アイテム]` の `価格`。刀・防具（`売り物:`）は `items` に入らないので、ここでは扱わない（アプリストア #881 だけ）。
 */
import type { BattleItemEntry } from './battleMenu'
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
  /** 買えない理由。買えるなら undefined */
  const blocked = (item: BattleItemEntry): string | undefined => {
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
      detail: item.price === undefined ? '値段未定' : formatPrice(item.price, deps.currencyName),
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
