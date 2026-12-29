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

interface PaletteInternals {
  raycastPalette?: string
  paletteFloorTable?: Readonly<Record<number, PaletteFloorSpec>> | null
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
