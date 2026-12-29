/**
 * RaycastRenderer.setRaycastPalette の契約 (Issue #1287)。
 *
 * frontmatter `raycast_palette: gb|fc` が RPGPlayer 経由で届く。検証は
 * normalizeRaycastPalette（純粋関数）に寄せ、ここでは renderer 側の
 * 「有効値で内部状態が立つ」「不正値は警告して無視（= 従来描画のまま）」
 * 「未指定・空は無言で無効」を固定する。Pixi の初期化は不要（状態だけ見る）。
 */
import { describe, expect, it, vi } from 'vitest'
import { RaycastRenderer } from './RaycastRenderer'
import type { PaletteFloorSpec } from './raycastProjection'
import { resolveChromeColors, type RaycastChromeColors } from './raycastPalette'

interface PaletteInternals {
  raycastPalette?: string
  paletteFloorTable?: Readonly<Record<number, PaletteFloorSpec>> | null
  chromeColors?: RaycastChromeColors
  dialogStyle?: string
}

function internals(r: RaycastRenderer): PaletteInternals {
  return r as unknown as PaletteInternals
}

describe('RaycastRenderer.setRaycastPalette (Issue #1287)', () => {
  it("'gb' でパレットと床色表が立つ", () => {
    const r = new RaycastRenderer()
    r.setRaycastPalette('gb')
    const i = internals(r)
    expect(i.raycastPalette).toBe('gb')
    expect(i.paletteFloorTable).not.toBeNull()
    // GRASS(0) の GB 床色 = 8bac0f
    expect(i.paletteFloorTable![0].base).toBe(0x8bac0f)
  })

  it("'fc' の床色表は FC の色になる", () => {
    const r = new RaycastRenderer()
    r.setRaycastPalette('fc')
    const i = internals(r)
    expect(i.raycastPalette).toBe('fc')
    // GRASS(0) の FC 床色 = 00a800
    expect(i.paletteFloorTable![0].base).toBe(0x00a800)
  })

  it('不正値は警告して無視される（パレットは立たない）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const r = new RaycastRenderer()
      r.setRaycastPalette('snes')
      const i = internals(r)
      expect(i.raycastPalette).toBeUndefined()
      expect(i.paletteFloorTable ?? null).toBeNull()
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0][0])).toContain('snes')
    } finally {
      warn.mockRestore()
    }
  })

  it('未指定・空文字は警告なしで無効のまま', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      for (const v of [null, undefined, '', '   ']) {
        const r = new RaycastRenderer()
        r.setRaycastPalette(v)
        expect(internals(r).raycastPalette).toBeUndefined()
      }
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('有効値ではクローム配色も立つ (#1297)。gb は緑の最暗・最明', () => {
    const r = new RaycastRenderer()
    r.setRaycastPalette('gb')
    const i = internals(r)
    expect(i.chromeColors).toEqual(resolveChromeColors('gb'))
    expect(i.chromeColors?.bg).toBe(0x0f380f)
    expect(i.chromeColors?.frame).toBe(0x9bbc0f)
    expect(i.chromeColors?.text).toBe(0x9bbc0f)
  })

  it("'fc' のクローム配色は FC の濃青・白になる (#1297)", () => {
    const r = new RaycastRenderer()
    r.setRaycastPalette('fc')
    const i = internals(r)
    expect(i.chromeColors).toEqual(resolveChromeColors('fc'))
    expect(i.chromeColors?.bg).toBe(0x0000bc)
    expect(i.chromeColors?.frame).toBe(0xfcfcfc)
  })

  it('不正値・未指定ではクローム配色は立たない (#1297)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const bad = new RaycastRenderer()
      bad.setRaycastPalette('snes')
      expect(internals(bad).chromeColors).toBeUndefined()
      const unset = new RaycastRenderer()
      unset.setRaycastPalette(undefined)
      expect(internals(unset).chromeColors).toBeUndefined()
    } finally {
      warn.mockRestore()
    }
  })

  it('dialog_style と raycast_palette は独立に両方立つ（合成できる）(#1297)', () => {
    const r = new RaycastRenderer()
    r.setDialogStyle('ff')
    r.setRaycastPalette('gb')
    const i = internals(r)
    expect(i.dialogStyle).toBe('ff')
    expect(i.chromeColors).toEqual(resolveChromeColors('gb'))
  })

  it('型外の値（数値など）でも例外なく無言で無視される', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const r = new RaycastRenderer()
      // JS 呼び出し側からの型外入力。trim を呼ぶ実装だとここで落ちる
      r.setRaycastPalette(42 as unknown as string)
      expect(internals(r).raycastPalette).toBeUndefined()
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})
