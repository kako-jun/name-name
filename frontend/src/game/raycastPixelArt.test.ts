import { describe, expect, it } from 'vitest'
import {
  CLOUD_ART,
  SKY_SIZE,
  TREE_ART,
  WALL_ART_SIZE,
  WATER_ART,
  buildPixelGrid,
  buildSkyGrid,
} from './raycastPixelArt'

describe('壁アートの形式 (#1287)', () => {
  it('TREE / WATER とも 16 行 × 16 文字、文字は 0〜3 のみ', () => {
    for (const art of [TREE_ART, WATER_ART]) {
      expect(art).toHaveLength(WALL_ART_SIZE)
      for (const line of art) {
        expect(line).toHaveLength(WALL_ART_SIZE)
        expect(line).toMatch(/^[0-3]+$/)
      }
    }
  })

  it('各行の先頭文字 = 末尾文字（横タイリングの継ぎ目対策）', () => {
    for (const art of [TREE_ART, WATER_ART]) {
      for (const line of art) {
        expect(line.charAt(0)).toBe(line.charAt(line.length - 1))
      }
    }
  })

  it('WATER は先頭行 = 末尾行（縦スタックでも繋がる）', () => {
    expect(WATER_ART[0]).toBe(WATER_ART[WATER_ART.length - 1])
  })

  it('TREE は 4 階調すべてを使い、下部ほど暗い（影と幹）', () => {
    const joined = TREE_ART.join('')
    for (const ch of ['0', '1', '2', '3']) {
      expect(joined).toContain(ch)
    }
    const countDark = (rows: readonly string[]): number =>
      rows
        .join('')
        .split('')
        .filter((c) => c === '0').length
    const top = countDark(TREE_ART.slice(0, 4))
    const bottom = countDark(TREE_ART.slice(12))
    expect(bottom).toBeGreaterThan(top)
  })

  it('WATER は波の明部 (2) と きらめき (3) を含む', () => {
    const joined = WATER_ART.join('')
    expect(joined).toContain('2')
    expect(joined).toContain('3')
    expect(joined).toContain('1')
  })
})

describe('buildPixelGrid (#1287)', () => {
  it('16×16 アートを 64×64 へ ×4 拡大する（各アート画素が 4×4 ブロック）', () => {
    const grid = buildPixelGrid(TREE_ART, 64)
    expect(grid).toHaveLength(64)
    for (const row of grid) expect(row).toHaveLength(64)
    // 左上 4×4 はアート (0,0) の値で均一
    const v = grid[0][0]
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        expect(grid[y][x]).toBe(v)
      }
    }
    expect(v).toBe(Number(TREE_ART[0].charAt(0)))
    // アート (1,0) は y=4..7 のブロック
    expect(grid[4][0]).toBe(Number(TREE_ART[1].charAt(0)))
  })

  it('決定的: 2 回呼んでも同一の格子', () => {
    expect(buildPixelGrid(WATER_ART, 64)).toEqual(buildPixelGrid(WATER_ART, 64))
  })

  it('全セルの値が 0〜3', () => {
    // セルごとの expect は遅いので min/max を集計して 1 回だけ検証する
    for (const grid of [buildPixelGrid(TREE_ART, 64), buildPixelGrid(WATER_ART, 64)]) {
      let min = Infinity
      let max = -Infinity
      for (const row of grid) {
        for (const v of row) {
          if (v < min) min = v
          if (v > max) max = v
        }
      }
      expect(min).toBeGreaterThanOrEqual(0)
      expect(max).toBeLessThanOrEqual(3)
    }
  })

  it('拡大後も横の継ぎ目が一致する（各行の最初と最後のセルが同じ）', () => {
    for (const art of [TREE_ART, WATER_ART]) {
      const grid = buildPixelGrid(art, 64)
      for (const row of grid) {
        expect(row[0]).toBe(row[63])
      }
    }
  })
})

describe('buildSkyGrid (#1287)', () => {
  it('64×64 で、全セル 1〜3（空に最暗 0 は使わない）', () => {
    const grid = buildSkyGrid()
    expect(grid).toHaveLength(SKY_SIZE)
    for (const row of grid) {
      expect(row).toHaveLength(SKY_SIZE)
      for (const v of row) {
        expect(v).toBeGreaterThanOrEqual(1)
        expect(v).toBeLessThanOrEqual(3)
      }
    }
  })

  it('天頂は 1、地平線は 3（下に向けて明るくなる）', () => {
    const grid = buildSkyGrid()
    expect(grid[0].every((v) => v === 1)).toBe(true)
    expect(grid[SKY_SIZE - 1].every((v) => v === 3)).toBe(true)
  })

  it('帯の境界はディザ（2 値が混ざる行がある）', () => {
    const grid = buildSkyGrid()
    const mixed = grid.filter((row) => new Set(row).size > 1 && row.includes(1) && row.includes(2))
    expect(mixed.length).toBeGreaterThan(0)
    const mixed23 = grid.filter(
      (row) => new Set(row).size > 1 && row.includes(2) && row.includes(3)
    )
    expect(mixed23.length).toBeGreaterThan(0)
  })

  it('雲がある（中段の帯 2 の中に 3 の塊）', () => {
    const grid = buildSkyGrid()
    // 雲の stamp 位置 (6,14) 付近: 行 14〜18 に 3 が現れる
    const cloudRow = grid[16]
    expect(cloudRow).toContain(3)
    expect(cloudRow).toContain(2)
  })

  it('CLOUD_ART は # と . のみ', () => {
    for (const line of CLOUD_ART) {
      expect(line).toMatch(/^[#.]+$/)
    }
  })

  it('決定的: 2 回呼んでも同一の格子', () => {
    expect(buildSkyGrid()).toEqual(buildSkyGrid())
  })
})
