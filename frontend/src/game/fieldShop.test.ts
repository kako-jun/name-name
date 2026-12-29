import { describe, expect, it, vi } from 'vitest'
import {
  checkShopCommands,
  createFieldShop,
  createFieldShopController,
  SHOP_SCREEN_ID,
  type FieldShopDeps,
} from './fieldShop'
import {
  resolveBattleNextCommands,
  resolveNpcCommands,
  resolveTriggerCommands,
  type FieldScriptEvents,
} from './fieldScript'
import { itemsRaw } from '../field/fieldRawMaster'
import { buildRpgSaveSlot, type RpgSaveState } from './rpgSave'
import type { ItemDef } from '../types'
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

describe('店: 1 つだけの品 (#1085)', () => {
  it.each([{ key: true }, { unique: true }])('%o は 1 つ持つと売り切れ', (flag) => {
    const { state, deps } = setup(1000)
    const shop = createFieldShop(['k'], {
      ...deps,
      items: [{ id: 'k', name: '鍵', price: 10, ...flag }],
    })!
    expect(shop.use(buy('k')).ok).toBe(true)
    expect(shop.use(buy('k'))).toMatchObject({ ok: false, notice: '売り切れです' })
    expect(state).toEqual({ gold: 990, inventory: { k: 1 } })
    expect(rows(shop)[0]).toMatchObject({ enabled: false, detail: '売り切れ' })
  })

  it('[アイテム] の 種別 鍵 は unique になる', () => {
    const items = { k: { id: 'k', name: '鍵', kind: '鍵' } as ItemDef }
    expect(itemsRaw(items)[0]).toMatchObject({ unique: true })
  })
})

describe('checkShopCommands: 読み込み時の確認 (#1085)', () => {
  const items = [
    { id: 'a', name: '品A', price: 100 },
    { id: 'b', name: '品B' },
  ]
  const shopOnly = (...ids: string[]): FieldScriptEvents =>
    new Map([['e', [{ type: 'Shop' as const, items: ids }]]])

  it('[買い物:] だけのイベントは NPC でもトリガーでも起きる', () => {
    const { events, warnings } = checkShopCommands(shopOnly('a'), items, true)
    expect(warnings).toEqual([])
    expect(resolveNpcCommands('e', events)).toEqual([{ type: 'Shop', items: ['a'] }])
    expect(resolveTriggerCommands('e', events)).toEqual([{ type: 'Shop', items: ['a'] }])
  })

  it('id 誤り・価格なしは警告する', () => {
    const { events, warnings } = checkShopCommands(shopOnly('a', 'x', 'b'), items, true)
    expect(warnings).toHaveLength(2)
    expect(events.get('e')).toEqual([{ type: 'Shop', items: ['a', 'b'] }])
  })

  it.each([
    ['全 id が無効', shopOnly('x'), true],
    ['[メニュー] なし', shopOnly('a'), false],
  ])('%s の買い物だけの NPC は固定の line に戻る', (_, source, hasMenu) => {
    const { events, warnings } = checkShopCommands(source, items, hasMenu)
    expect(warnings.length).toBeGreaterThan(0)
    expect(resolveNpcCommands('e', events, () => {})).toBeUndefined()
    expect(source.get('e')).toHaveLength(1)
  })
})

describe('createFieldShopController (#1085)', () => {
  it('開いている間だけ「買う」を受け、所持金・所持品を書き戻してセーブに載る', async () => {
    const { state, deps } = setup()
    let close: () => void = () => {}
    const c = createFieldShopController({
      ...deps,
      openScreen: () => new Promise<void>((res) => (close = res)),
    })
    expect(c.use(buy('a'))).toBeNull()
    const p = c.openShop(['a'])
    expect(c.use(buy('a'))?.ok).toBe(true)
    close()
    await p
    expect(c.use(buy('a'))).toBeNull()
    const saved = buildRpgSaveSlot({
      version: 1,
      party: [],
      items: state.inventory,
      equipment: {},
      gold: state.gold,
    } as RpgSaveState)
    expect(saved.rpg).toMatchObject({ gold: 150, items: { a: 1 } })
  })

  it('品が無ければ画面を開かない', async () => {
    const { deps } = setup()
    const openScreen = vi.fn(async () => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await createFieldShopController({ ...deps, openScreen }).openShop(['x'])
    expect(openScreen).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('checkShopCommands: 戦闘の 次= の先 (#1085)', () => {
  it.each([
    ['全 id が無効', ['x'], true],
    ['[メニュー] なし', ['a'], false],
  ])('%s で買い物だけのイベントが空になっても分岐先として残る', (_, ids, hasMenu) => {
    const source: FieldScriptEvents = new Map([['lose', [{ type: 'Shop' as const, items: ids }]]])
    const { events } = checkShopCommands(source, [{ id: 'a', name: '品A', price: 1 }], hasMenu)
    expect(resolveBattleNextCommands('lose', events, () => {})).toEqual([])
    expect(resolveTriggerCommands('lose', events, () => {})).toBeUndefined()
  })

  it('買い物の警告文は「買い物」を挙げる', () => {
    const warn = vi.fn()
    const events: FieldScriptEvents = new Map([['e', []]])
    resolveNpcCommands('e', events, warn)
    resolveTriggerCommands('e', events, warn)
    for (const [msg] of warn.mock.calls) expect(msg).toContain('買い物')
    expect(resolveBattleNextCommands('e', events, () => {})).toBeUndefined()
  })
})

describe('checkShopCommands: [条件:] の中 (#1069)', () => {
  it.each([
    ['全 id が無効', ['x'], true],
    ['[メニュー] なし', ['a'], false],
  ])('%s の [買い物:] は [条件:] の中でも取り除く', (_, ids, hasMenu) => {
    const source: FieldScriptEvents = new Map([
      ['e', [{ type: 'Condition', flag: 'f', commands: [{ type: 'Shop', items: ids }] }]],
    ])
    const { events, warnings } = checkShopCommands(
      source,
      [{ id: 'a', name: '品A', price: 1 }],
      hasMenu
    )
    expect(events.get('e')).toEqual([{ type: 'Condition', flag: 'f', commands: [] }])
    expect(warnings).toHaveLength(1)
  })
})
