import { describe, it, expect, vi, afterAll } from 'vitest'
import { computeMainPanelLayout } from './TouchMenuOverlay'

describe('computeMainPanelLayout (Issue #171)', () => {
  it('grid-2x4 で 8 項目を 2 列 4 行に並べる', () => {
    const r = computeMainPanelLayout({
      screenWidth: 800,
      screenHeight: 450,
      itemCount: 8,
      maxTextWidth: 80,
      position: 'top-left',
      layout: 'grid-2x4',
    })
    expect(r.columns).toBe(2)
    expect(r.panelWidth).toBe(2 * (80 + 16) + 16)
    expect(r.panelHeight).toBe(4 * 36 + 12 * 2)
    expect(r.panelX).toBe(24)
    expect(r.panelY).toBe(24)
  })

  it('grid-4x2 で 8 項目を 4 列 2 行に並べる', () => {
    const r = computeMainPanelLayout({
      screenWidth: 800,
      screenHeight: 450,
      itemCount: 8,
      maxTextWidth: 80,
      position: 'top-left',
      layout: 'grid-4x2',
    })
    expect(r.columns).toBe(4)
    // panelWidth = 4 * (80 + 16) + 16 = 400
    expect(r.panelWidth).toBe(4 * (80 + 16) + 16)
    // panelHeight = 2 * 36 + 12*2 = 96
    expect(r.panelHeight).toBe(2 * 36 + 12 * 2)
    // top-left は SCREEN_MARGIN(24) 起点
    expect(r.panelX).toBe(24)
    expect(r.panelY).toBe(24)
  })

  it('list は 1 列、N 行', () => {
    const r = computeMainPanelLayout({
      screenWidth: 800,
      screenHeight: 450,
      itemCount: 2,
      maxTextWidth: 60,
      position: 'bottom-right',
      layout: 'list',
    })
    expect(r.columns).toBe(1)
    // panelWidth = 1 * (60 + 16) + 16 = 92
    expect(r.panelWidth).toBe(60 + 16 + 16)
    // panelHeight = 2 * 36 + 12*2 = 96
    expect(r.panelHeight).toBe(2 * 36 + 12 * 2)
    // bottom-right: 画面の右下から逆算
    expect(r.panelX).toBe(800 - r.panelWidth - 24)
    expect(r.panelY).toBe(450 - r.panelHeight - 24)
  })

  it('grid-4x2 で項目 8 でない場合（5 項目）も行数が切り上げられる', () => {
    const r = computeMainPanelLayout({
      screenWidth: 800,
      screenHeight: 450,
      itemCount: 5,
      maxTextWidth: 80,
      position: 'top-left',
      layout: 'grid-4x2',
    })
    // 5 項目 ÷ 4 列 = 2 行
    expect(r.columns).toBe(4)
    expect(r.panelHeight).toBe(2 * 36 + 12 * 2)
  })

  it('項目 0 でも panel が縮退せず最低 1 行分の高さを確保する', () => {
    const r = computeMainPanelLayout({
      screenWidth: 800,
      screenHeight: 450,
      itemCount: 0,
      maxTextWidth: 0,
      position: 'top-left',
      layout: 'list',
    })
    // 0 項目だと max(1, ceil(0/1)) = 1 行
    expect(r.panelHeight).toBe(36 + 12 * 2)
  })

  it('top-left は画面サイズが変わっても panelX/Y 固定（SCREEN_MARGIN）', () => {
    const a = computeMainPanelLayout({
      screenWidth: 360,
      screenHeight: 800,
      itemCount: 8,
      maxTextWidth: 80,
      position: 'top-left',
      layout: 'grid-2x4',
    })
    const b = computeMainPanelLayout({
      screenWidth: 1920,
      screenHeight: 1080,
      itemCount: 8,
      maxTextWidth: 80,
      position: 'top-left',
      layout: 'grid-2x4',
    })
    expect(a.panelX).toBe(b.panelX)
    expect(a.panelY).toBe(b.panelY)
  })
})

import { Text as PixiText } from 'pixi.js'
import { TouchMenuOverlay, type MenuItem } from './TouchMenuOverlay'

describe('TouchMenuOverlay パレット配色 (#1297)', () => {
  // jsdom では canvas の context が null で Pixi の文字測定が落ちる（setup.ts の方針）。
  // レイアウトに必要な width / height だけ固定値を返すよう差し替えて構築できるようにする
  const widthSpy = vi.spyOn(PixiText.prototype, 'width', 'get').mockReturnValue(50)
  const heightSpy = vi.spyOn(PixiText.prototype, 'height', 'get').mockReturnValue(20)
  afterAll(() => {
    widthSpy.mockRestore()
    heightSpy.mockRestore()
  })
  interface PanelInstr {
    action: string
    data: { style?: { color?: number; alpha?: number; width?: number } }
  }
  interface MenuInternals {
    bgPanel: { context: { instructions: PanelInstr[] } }
    subBgPanel: { context: { instructions: PanelInstr[] } }
    items: Array<{ text: { style: { fill: unknown } } }>
    subItems: Array<{ text: { style: { fill: unknown } } }>
    openSubmenu(item: MenuItem): void
  }
  const internals = (m: TouchMenuOverlay): MenuInternals => m as unknown as MenuInternals
  const styleOf = (ins: PanelInstr[], action: string) =>
    ins.find((x) => x.action === action)?.data.style
  const ITEMS: ReadonlyArray<MenuItem> = [
    { id: 'talk', label: 'はなす' },
    { id: 'spell', label: 'じゅもん', submenu: [{ id: 'spell:none', label: '（なし）' }] },
  ]
  const GB = { bg: 0x0f380f, frame: 0x9bbc0f, text: 0x9bbc0f }

  it('panelColors を渡すとメインパネルの塗り・枠と項目文字がパレット色になる', () => {
    const menu = new TouchMenuOverlay(800, 600, () => {}, {
      items: ITEMS,
      position: 'top-left',
      layout: 'grid-2x4',
      panelColors: GB,
    })
    const i = internals(menu)
    expect(styleOf(i.bgPanel.context.instructions, 'fill')).toMatchObject({
      color: GB.bg,
      alpha: 0.78,
    })
    expect(styleOf(i.bgPanel.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
      width: 2,
    })
    expect(i.items.length).toBeGreaterThan(0)
    for (const node of i.items) expect(node.text.style.fill).toBe(GB.text)
  })

  it('サブメニューも同じパレット色になる', () => {
    const menu = new TouchMenuOverlay(800, 600, () => {}, {
      items: ITEMS,
      position: 'top-left',
      layout: 'grid-2x4',
      panelColors: GB,
    })
    const i = internals(menu)
    i.openSubmenu(ITEMS[1])
    expect(styleOf(i.subBgPanel.context.instructions, 'fill')).toMatchObject({
      color: GB.bg,
      alpha: 0.85,
    })
    expect(styleOf(i.subBgPanel.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
      width: 2,
    })
    expect(i.subItems.length).toBeGreaterThan(0)
    for (const node of i.subItems) expect(node.text.style.fill).toBe(GB.text)
  })

  it('未指定は従来どおり（黒パネル・白枠・白文字）', () => {
    const menu = new TouchMenuOverlay(800, 600, () => {}, {
      items: ITEMS,
      position: 'top-left',
      layout: 'grid-2x4',
    })
    const i = internals(menu)
    expect(styleOf(i.bgPanel.context.instructions, 'fill')).toMatchObject({
      color: 0x000000,
      alpha: 0.78,
    })
    expect(styleOf(i.bgPanel.context.instructions, 'stroke')).toMatchObject({
      color: 0xffffff,
      width: 2,
    })
    for (const node of i.items) expect(node.text.style.fill).toBe(0xffffff)
  })
})
