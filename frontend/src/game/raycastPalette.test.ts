import { describe, expect, it } from 'vitest'
import {
  FC_SURFACE_COLORS,
  FLOOR_COLORS,
  FLOOR_PATTERNS,
  GB_SHADES,
  floorTileKind,
  normalizeRaycastPalette,
  raycastWallBaseColor,
  resolveChromeColors,
  resolveSurfaceColor,
} from './raycastPalette'

describe('normalizeRaycastPalette (#1287)', () => {
  it('gb / fc を受け付ける（大小・前後空白は無視）', () => {
    expect(normalizeRaycastPalette('gb')).toBe('gb')
    expect(normalizeRaycastPalette('fc')).toBe('fc')
    expect(normalizeRaycastPalette(' GB ')).toBe('gb')
    expect(normalizeRaycastPalette('FC')).toBe('fc')
  })

  it('未指定・空・未知値・非文字列は undefined（従来描画）', () => {
    expect(normalizeRaycastPalette(undefined)).toBeUndefined()
    expect(normalizeRaycastPalette(null)).toBeUndefined()
    expect(normalizeRaycastPalette('')).toBeUndefined()
    expect(normalizeRaycastPalette('   ')).toBeUndefined()
    expect(normalizeRaycastPalette('sfc')).toBeUndefined()
    expect(normalizeRaycastPalette('gameboy')).toBeUndefined()
    expect(normalizeRaycastPalette(0)).toBeUndefined()
    expect(normalizeRaycastPalette({})).toBeUndefined()
  })
})

describe('GB パレット (#1287)', () => {
  it('古典 4 色そのもの', () => {
    expect(GB_SHADES).toEqual([0x0f380f, 0x306230, 0x8bac0f, 0x9bbc0f])
  })

  it('全ての面が共通 4 階調で引ける（GB の様式）', () => {
    for (const surface of ['tree', 'water', 'sky'] as const) {
      for (let i = 0; i < 4; i++) {
        expect(resolveSurfaceColor('gb', surface, i)).toBe(GB_SHADES[i])
      }
    }
  })
})

describe('FC パレット (#1287)', () => {
  it('面ごとに別の色表（葉=緑系 / 水=青系 / 空=青系）', () => {
    expect(FC_SURFACE_COLORS.tree).toEqual([0x005800, 0x00a800, 0x58d854, 0xb8f8b8])
    expect(FC_SURFACE_COLORS.water).toEqual([0x0000bc, 0x0058f8, 0x3cbcfc, 0xa4e4fc])
    expect(FC_SURFACE_COLORS.sky).toEqual([0x0058f8, 0x3cbcfc, 0xa4e4fc, 0xfcfcfc])
    for (const surface of ['tree', 'water', 'sky'] as const) {
      for (let i = 0; i < 4; i++) {
        expect(resolveSurfaceColor('fc', surface, i)).toBe(FC_SURFACE_COLORS[surface][i])
      }
    }
  })

  it('index は [0,3] にクランプ、非有限は 0', () => {
    expect(resolveSurfaceColor('fc', 'tree', -1)).toBe(FC_SURFACE_COLORS.tree[0])
    expect(resolveSurfaceColor('fc', 'tree', 99)).toBe(FC_SURFACE_COLORS.tree[3])
    expect(resolveSurfaceColor('gb', 'tree', NaN)).toBe(GB_SHADES[0])
    expect(resolveSurfaceColor('gb', 'tree', Infinity)).toBe(GB_SHADES[0])
  })
})

describe('raycastWallBaseColor (#1287)', () => {
  it('面の index 1（基調色）を返す', () => {
    expect(raycastWallBaseColor('gb', 'tree')).toBe(0x306230)
    expect(raycastWallBaseColor('gb', 'water')).toBe(0x306230)
    expect(raycastWallBaseColor('fc', 'tree')).toBe(0x00a800)
    expect(raycastWallBaseColor('fc', 'water')).toBe(0x0058f8)
  })
})

describe('床色表とパターン (#1287)', () => {
  it('GB の床: 草は明緑地＋濃緑斑、道は草より明るい', () => {
    expect(FLOOR_COLORS.gb.grass).toEqual({ base: 0x8bac0f, speckle: 0x306230 })
    expect(FLOOR_COLORS.gb.road).toEqual({ base: 0x9bbc0f, speckle: 0x8bac0f })
    expect(FLOOR_COLORS.gb.water).toEqual({ base: 0x306230, speckle: 0x0f380f })
    expect(FLOOR_COLORS.gb.tree).toEqual({ base: 0x0f380f, speckle: 0x0f380f })
  })

  it('FC の床: 草は緑系、道は土色系', () => {
    expect(FLOOR_COLORS.fc.grass).toEqual({ base: 0x00a800, speckle: 0x005800 })
    expect(FLOOR_COLORS.fc.road).toEqual({ base: 0xac7c00, speckle: 0x503000 })
    expect(FLOOR_COLORS.fc.water).toEqual({ base: 0x0058f8, speckle: 0x0000bc })
    expect(FLOOR_COLORS.fc.tree).toEqual({ base: 0x005800, speckle: 0x005800 })
  })

  it('パターンは全種 4 行 × 4 文字で `#`/`.` のみ', () => {
    for (const kind of ['grass', 'road', 'tree', 'water'] as const) {
      const pattern = FLOOR_PATTERNS[kind]
      expect(pattern).toHaveLength(4)
      for (const line of pattern) {
        expect(line).toHaveLength(4)
        expect(line).toMatch(/^[#.]+$/)
      }
    }
    // tree はベタ（speckle = base なので模様があっても見えないが、定義も揃える）
    expect(FLOOR_PATTERNS.tree.every((line) => !line.includes('#'))).toBe(true)
    // grass / road / water には斑点がある
    for (const kind of ['grass', 'road', 'water'] as const) {
      expect(FLOOR_PATTERNS[kind].some((line) => line.includes('#'))).toBe(true)
    }
  })

  it('floorTileKind は TileType 数値と対応し、未知は null', () => {
    expect(floorTileKind(0)).toBe('grass')
    expect(floorTileKind(1)).toBe('road')
    expect(floorTileKind(2)).toBe('tree')
    expect(floorTileKind(3)).toBe('water')
    expect(floorTileKind(4)).toBeNull()
    expect(floorTileKind(-1)).toBeNull()
  })
})

describe('resolveChromeColors (#1297)', () => {
  it('GB: 背景は最暗の緑、枠・本文・名前は最明の緑、帯は明→暗の離散 3 階調', () => {
    const c = resolveChromeColors('gb')
    expect(c.bg).toBe(0x0f380f)
    expect(c.frame).toBe(0x9bbc0f)
    expect(c.text).toBe(0x9bbc0f)
    expect(c.name).toBe(0x9bbc0f)
    expect(c.bands).toEqual([0x8bac0f, 0x306230, 0x0f380f])
  })

  it('FC: 背景は水面表の最暗（濃青）、枠・本文・名前は空表の最明（白）、帯は空→水の青 3 色', () => {
    const c = resolveChromeColors('fc')
    expect(c.bg).toBe(0x0000bc)
    expect(c.frame).toBe(0xfcfcfc)
    expect(c.text).toBe(0xfcfcfc)
    expect(c.name).toBe(0xfcfcfc)
    expect(c.bands).toEqual([0x3cbcfc, 0x0058f8, 0x0000bc])
  })

  it('全ての色が既存のパレット表（GB_SHADES / FC_SURFACE_COLORS）の中にある', () => {
    const gbAllowed = new Set<number>(GB_SHADES)
    const fcAllowed = new Set<number>([
      ...FC_SURFACE_COLORS.tree,
      ...FC_SURFACE_COLORS.water,
      ...FC_SURFACE_COLORS.sky,
    ])
    for (const [palette, allowed] of [
      ['gb', gbAllowed],
      ['fc', fcAllowed],
    ] as const) {
      const c = resolveChromeColors(palette)
      for (const color of [c.bg, c.frame, c.text, c.name, ...c.bands]) {
        expect(allowed.has(color)).toBe(true)
      }
    }
  })
})
