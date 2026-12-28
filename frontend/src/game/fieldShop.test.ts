import { describe, expect, it, vi } from 'vitest'
import { createFieldShop, SHOP_SCREEN_ID, type FieldShopDeps } from './fieldShop'
import { stepFieldMenu, type FieldMenuCtx, type FieldMenuState } from './fieldMenu'
import { initialNav, resolveContent, type NavFocus } from './fieldMenuScreens'

function setup(gold = 250, inventory: Record<string, number> = {}) {
  const state = { gold, inventory }
  const deps: FieldShopDeps = {
    items: [
      { id: 'a', name: '品A', price: 100, description: '説明A' },
      { id: 'b', name: '品B' },
    ],
    getInventory: () => state.inventory,
    setInventory: (v) => {
      state.inventory = v
    },
    getGold: () => state.gold,
    setGold: (g) => {
      state.gold = g
    },
  }
  return { state, deps }
}
const rows = (shop: NonNullable<ReturnType<typeof createFieldShop>>) =>
  shop.screen().content!.tabs![0].entries
const buy = (id: string) => ({ screen: SHOP_SCREEN_ID, entryId: id })

describe('店 (#1085)', () => {
  it('品の名前・値段・持っている数を並べ、値段の無い品は買えない', () => {
    const { deps } = setup()
    const [a, b] = rows(createFieldShop(['a', 'b'], deps)!)
    expect(a).toMatchObject({ label: '品A', detail: '100円', enabled: true })
    expect(a.description).toBe('説明A  持っている数 0')
    expect(b).toMatchObject({ detail: '値段未定', enabled: false })
  })

  it('1 個ずつ買って所持金が減り所持数が増える。足りなければ変わらない', () => {
    const { state, deps } = setup()
    const shop = createFieldShop(['a'], deps)!
    expect(shop.use(buy('a')).ok).toBe(true)
    expect(shop.use(buy('a')).ok).toBe(true)
    expect(state).toEqual({ gold: 50, inventory: { a: 2 } })
    const r = shop.use(buy('a'))
    expect(r).toMatchObject({ ok: false, notice: '所持金が足りません（あと 50円）' })
    expect(state).toEqual({ gold: 50, inventory: { a: 2 } })
    expect(rows(shop)[0].enabled).toBe(false)
  })

  it('所持上限では買えない', () => {
    const { state, deps } = setup(1000, { a: 9999 })
    expect(createFieldShop(['a'], deps)!.use(buy('a')).ok).toBe(false)
    expect(state.gold).toBe(1000)
  })

  it('通貨名を使う', () => {
    const { deps } = setup()
    expect(rows(createFieldShop(['a'], { ...deps, currencyName: 'G' })!)[0].detail).toBe('100G')
  })

  it('無い id は警告して省き、1 つも無ければ店を開かない', () => {
    const { deps } = setup()
    const warn = vi.fn()
    expect(rows(createFieldShop(['x', 'a', 'a'], deps, warn)!)).toHaveLength(1)
    expect(createFieldShop(['x'], deps, warn)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('直接開いた店は、一覧の「戻る」で閉じ、確認窓の「戻る」は一覧へ戻る', () => {
    const content = resolveContent('買い物', 'appstore', {
      tabs: [{ label: '買う', entries: [] }],
    })
    const ctx: FieldMenuCtx = {
      items: [],
      contents: { [SHOP_SCREEN_ID]: content },
      partyCount: 1,
      slotFilled: [],
      direct: true,
    }
    const at = (focus: NavFocus): FieldMenuState => ({
      open: true,
      screen: SHOP_SCREEN_ID,
      cursor: 0,
      notice: null,
      nav: { ...initialNav('appstore'), focus },
      settings: {},
    })
    expect(stepFieldMenu(at('list'), { type: 'back' }, ctx).effect).toBe('closed')
    const r = stepFieldMenu(at('confirm'), { type: 'back' }, ctx)
    expect(r.state).toMatchObject({ open: true, nav: { focus: 'list' } })
  })
})
