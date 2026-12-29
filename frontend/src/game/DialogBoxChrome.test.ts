/**
 * DialogBox のパレットクローム (#1297)。Raycast の `raycast_palette` 指定時に
 * RaycastRenderer が渡す frameColor / textColor / ffBandColors で、会話窓の
 * 枠・本文・▼・ff 帯がパレット色になること、未指定は従来色のまま（非回帰）を固定する。
 */
import { describe, it, expect, vi } from 'vitest'
import type { Ticker } from 'pixi.js'

vi.mock('./FontLoader', () => ({
  ensureFontLoaded: vi.fn().mockResolvedValue(undefined),
  extractPrimaryFamily: (f: string) => f.split(',')[0]?.trim() ?? f,
  resetFontLoaderCache: vi.fn(),
  __setDocumentForTest: vi.fn(),
}))
import { DialogBox } from './DialogBox'
import { resolveChromeColors } from './raycastPalette'

interface GraphicsInstr {
  action: string
  data: { style?: { color?: number; alpha?: number; width?: number } }
}
interface ChromeInternals {
  ticker: Ticker
  bg: { context: { instructions: GraphicsInstr[] } }
  nameBox: { context: { instructions: GraphicsInstr[] } }
  ffBands: { context: { instructions: GraphicsInstr[] } } | null
  portraitFrame: { context: { instructions: GraphicsInstr[] } }
  dialogText: { style: { fill: unknown; dropShadow: unknown } }
  indicatorGlyph: { style: { fill: unknown } }
  ffCursor: { style: { fill: unknown; dropShadow: unknown } } | null
}
const internals = (b: DialogBox): ChromeInternals => b as unknown as ChromeInternals
const styleOf = (ins: GraphicsInstr[], action: string) =>
  ins.find((x) => x.action === action)?.data.style

const GB = resolveChromeColors('gb')
const FC = resolveChromeColors('fc')

function makePlain(chrome: boolean): DialogBox {
  const box = new DialogBox({
    screenWidth: 800,
    screenHeight: 600,
    boxHeight: 132,
    fontSize: 24,
    bgColor: chrome ? GB.bg : 0x000033,
    nameColor: chrome ? GB.name : 0xffe066,
    ...(chrome ? { frameColor: GB.frame, textColor: GB.text } : {}),
  })
  box.hide()
  internals(box).ticker.stop()
  box.show('', 'テキスト')
  // 名札の測定は jsdom の canvas が null で落ちるので、幅を直接渡して名札の描画だけを走らせる
  ;(box as unknown as { drawNameBox(w: number): void }).drawNameBox(80)
  return box
}

describe('DialogBox 従来窓のパレットクローム (#1297)', () => {
  it('パレット指定時: 窓・名札の枠が frame、本文と ▼ が text、塗りは bgColor', () => {
    const box = makePlain(true)
    const i = internals(box)
    expect(styleOf(i.bg.context.instructions, 'fill')).toMatchObject({
      color: GB.bg,
      alpha: 0.92,
    })
    expect(styleOf(i.bg.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
      width: 2,
    })
    expect(styleOf(i.nameBox.context.instructions, 'fill')).toMatchObject({ color: GB.bg })
    expect(styleOf(i.nameBox.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
      width: 2,
    })
    expect(i.dialogText.style.fill).toBe(GB.text)
    expect(i.indicatorGlyph.style.fill).toBe(GB.text)
    // 顔枠も枠は frame・内側の塗りは bg（黒はパレット外なので寄せる）(#1297 レビュー nit)
    expect(styleOf(i.portraitFrame.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
    })
    expect(styleOf(i.portraitFrame.context.instructions, 'fill')).toMatchObject({
      color: GB.bg,
      alpha: 0.6,
    })
    box.dispose()
  })

  it('FC: 背景は濃青、枠・本文は白になる', () => {
    const box = new DialogBox({
      screenWidth: 800,
      screenHeight: 600,
      boxHeight: 132,
      fontSize: 24,
      bgColor: FC.bg,
      nameColor: FC.name,
      frameColor: FC.frame,
      textColor: FC.text,
    })
    box.hide()
    internals(box).ticker.stop()
    box.show('', 'テキスト')
    const i = internals(box)
    expect(styleOf(i.bg.context.instructions, 'fill')).toMatchObject({
      color: 0x0000bc,
      alpha: 0.92,
    })
    expect(styleOf(i.bg.context.instructions, 'stroke')).toMatchObject({
      color: 0xfcfcfc,
      width: 2,
    })
    expect(i.dialogText.style.fill).toBe(0xfcfcfc)
    expect(i.indicatorGlyph.style.fill).toBe(0xfcfcfc)
    box.dispose()
  })

  it('未指定は従来どおり（枠 f1faee・本文白・▼ は水色）', () => {
    const box = makePlain(false)
    const i = internals(box)
    expect(styleOf(i.bg.context.instructions, 'fill')).toMatchObject({
      color: 0x000033,
      alpha: 0.92,
    })
    expect(styleOf(i.bg.context.instructions, 'stroke')).toMatchObject({
      color: 0xf1faee,
      width: 2,
    })
    expect(styleOf(i.nameBox.context.instructions, 'stroke')).toMatchObject({
      color: 0xf1faee,
      width: 2,
    })
    expect(i.dialogText.style.fill).toBe(0xffffff)
    expect(i.indicatorGlyph.style.fill).toBe(0xa8dadc)
    // 顔枠も従来どおり（白枠・黒の塗り）
    expect(styleOf(i.portraitFrame.context.instructions, 'stroke')).toMatchObject({
      color: 0xffffff,
    })
    expect(styleOf(i.portraitFrame.context.instructions, 'fill')).toMatchObject({
      color: 0x000000,
      alpha: 0.6,
    })
    box.dispose()
  })
})

function makeFf(chrome: boolean): DialogBox {
  const box = new DialogBox({
    screenWidth: 800,
    screenHeight: 600,
    boxHeight: 132,
    fontSize: 24,
    bgColor: 0x000033,
    nameColor: 0xffe066,
    nameSeparateBox: false,
    ffWindow: true,
    ...(chrome ? { frameColor: GB.frame, textColor: GB.text, ffBandColors: GB.bands } : {}),
  })
  box.hide()
  internals(box).ticker.stop()
  box.show('', 'テキスト')
  return box
}

describe('DialogBox ff 窓のパレットクローム (#1297)', () => {
  it('パレット指定時: 帯は離散色だけ、枠は frame、本文・▼に影がなく ▼ は text 色', () => {
    const box = makeFf(true)
    const i = internals(box)
    const fills = (i.ffBands?.context.instructions ?? [])
      .filter((x) => x.action === 'fill')
      .map((x) => x.data.style?.color)
    expect(fills.length).toBe(GB.bands.length)
    expect(new Set(fills)).toEqual(new Set(GB.bands))
    expect(styleOf(i.bg.context.instructions, 'stroke')).toMatchObject({
      color: GB.frame,
      width: 2,
    })
    expect(i.dialogText.style.fill).toBe(GB.text)
    expect(i.dialogText.style.dropShadow).toBeFalsy()
    expect(i.ffCursor?.style.fill).toBe(GB.text)
    expect(i.ffCursor?.style.dropShadow).toBeFalsy()
    box.dispose()
  })

  it('未指定は従来の ff-blue（帯あり・枠は白・本文に黒い影）', () => {
    const box = makeFf(false)
    const i = internals(box)
    expect(i.ffBands?.context.instructions.length ?? 0).toBeGreaterThan(0)
    expect(styleOf(i.bg.context.instructions, 'stroke')).toMatchObject({
      color: 0xffffff,
      width: 2,
    })
    expect(i.dialogText.style.dropShadow).toMatchObject({ color: 0x000000 })
    box.dispose()
  })
})
