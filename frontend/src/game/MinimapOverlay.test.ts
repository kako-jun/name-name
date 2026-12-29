import { describe, it, expect, vi } from 'vitest'
import { computeMinimapLayout } from './MinimapOverlay'

describe('computeMinimapLayout (Issue #149)', () => {
  it('top-right に既定 size 120, margin 12 で配置する', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 20,
      mapHeight: 15,
    })
    // tilePx = floor(120 / max(20,15)) = floor(120/20) = 6
    expect(r.tilePx).toBe(6)
    // actualW = 6*20 = 120, actualH = 6*15 = 90
    expect(r.originX).toBe(800 - 120 - 12) // 668
    expect(r.originY).toBe(12)
  })

  it('縦長マップでは tilePx が小さくなる', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 8,
      mapHeight: 30,
    })
    // tilePx = floor(120/30) = 4
    expect(r.tilePx).toBe(4)
    // actualH = 4*30 = 120 → originY は margin 12 のまま
    expect(r.originY).toBe(12)
  })

  it('top-left を指定すると originX = margin', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 10,
      mapHeight: 10,
      corner: 'top-left',
    })
    expect(r.originX).toBe(12)
    expect(r.originY).toBe(12)
  })

  it('bottom-right は画面右下から逆算', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 10,
      mapHeight: 10,
      corner: 'bottom-right',
    })
    // tilePx = floor(120/10) = 12, actualW = actualH = 120
    expect(r.originX).toBe(800 - 120 - 12)
    expect(r.originY).toBe(450 - 120 - 12)
  })

  it('size を狭くしても tilePx が 1 を下回らない', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 200,
      mapHeight: 200,
      size: 10, // 10/200 = 0.05 → floor 0 → 1 にクランプ
    })
    expect(r.tilePx).toBe(1)
  })

  it('mapWidth 0 のときは 0 を返して描画スキップさせる', () => {
    const r = computeMinimapLayout({
      screenWidth: 800,
      screenHeight: 450,
      mapWidth: 0,
      mapHeight: 0,
    })
    expect(r.tilePx).toBe(0)
  })
})

import { Graphics } from 'pixi.js'
import { MinimapOverlay } from './MinimapOverlay'
import { TileType, type UiNpcData } from '../types/rpg'

describe('MinimapOverlay NPC 描画の呼び出し順 (Issue #1275)', () => {
  it('setMap より先に setNpcs を呼んでも、setMap 後に NPC ドットが描かれる', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle')
    try {
      const overlay = new MinimapOverlay(800, 600)
      const npcs = [
        { name: 'ガイド', x: 5, y: 4, color: 0x88ccff, message: '' },
        { name: '旅人', x: 8, y: 7, color: 0xffcc88, message: '' },
      ] as UiNpcData[]
      // RaycastRenderer.load() の初回経路: NPC が先、setMap が後
      overlay.setNpcs(npcs)
      // tilePx 未確定の間はまだ描かれない
      expect(circle).not.toHaveBeenCalled()
      const tiles = Array.from({ length: 10 }, () => Array(12).fill(TileType.GRASS))
      overlay.setMap(12, 10, tiles)
      // tilePx = floor(120/12) = 10, origin = (800-120-12, 12) = (668, 12)
      const centers = circle.mock.calls.map((c) => [c[0], c[1]])
      expect(centers).toContainEqual([668 + 5.5 * 10, 12 + 4.5 * 10])
      expect(centers).toContainEqual([668 + 8.5 * 10, 12 + 7.5 * 10])
    } finally {
      circle.mockRestore()
    }
  })

  it('setMap 後の setNpcs は即座に描かれる（従来順序の非回帰）', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle')
    try {
      const overlay = new MinimapOverlay(800, 600)
      const tiles = Array.from({ length: 10 }, () => Array(12).fill(TileType.GRASS))
      overlay.setMap(12, 10, tiles)
      circle.mockClear()
      overlay.setNpcs([{ name: 'N', x: 0, y: 0, color: 0xff0000, message: '' } as UiNpcData])
      expect(circle).toHaveBeenCalledTimes(1)
    } finally {
      circle.mockRestore()
    }
  })
})

describe('MinimapOverlay パレット枠 (#1297)', () => {
  interface BgInstr {
    action: string
    data: { style?: { color?: number; alpha?: number; width?: number } }
  }
  const bgInstructions = (o: MinimapOverlay): BgInstr[] =>
    (o as unknown as { bg: { context: { instructions: BgInstr[] } } }).bg.context.instructions
  const tiles = () => Array.from({ length: 10 }, () => Array(12).fill(TileType.GRASS))

  it('bgColor / frameColor を渡すと背景パネルの塗り・枠がその色になる（alpha は従来どおり）', () => {
    const overlay = new MinimapOverlay(800, 600, { bgColor: 0x0f380f, frameColor: 0x9bbc0f })
    overlay.setMap(12, 10, tiles())
    const ins = bgInstructions(overlay)
    expect(ins.find((x) => x.action === 'fill')?.data.style).toMatchObject({
      color: 0x0f380f,
      alpha: 0.55,
    })
    expect(ins.find((x) => x.action === 'stroke')?.data.style).toMatchObject({
      color: 0x9bbc0f,
      width: 1,
      alpha: 0.6,
    })
  })

  it('未指定は従来どおり（黒パネル・白枠）', () => {
    const overlay = new MinimapOverlay(800, 600)
    overlay.setMap(12, 10, tiles())
    const ins = bgInstructions(overlay)
    expect(ins.find((x) => x.action === 'fill')?.data.style).toMatchObject({
      color: 0x000000,
      alpha: 0.55,
    })
    expect(ins.find((x) => x.action === 'stroke')?.data.style).toMatchObject({
      color: 0xffffff,
      width: 1,
      alpha: 0.6,
    })
  })
})
