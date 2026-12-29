/**
 * Raycast 環境テクスチャのピクセルアート (#1287)。
 *
 * FC 風ドット絵をパレットインデックス（文字 '0'=最暗〜'3'=最明）の文字列行で記述し、
 * 純粋関数でインデックス格子に展開する。色への変換は `raycastPalette.ts` の
 * パレット表が担うため、同じ絵が GB / FC 両パレットで描ける。
 *
 * 壁テクスチャは 16×16 のアートを TEXTURE_WIDTH=64 へ ×4 拡大（ドットの粗さが
 * FC らしさになる）。各行の先頭文字と末尾文字を揃えてあり、横方向にタイル状に
 * 並べても継ぎ目が目立たない。空は 64×64 を帯＋ディザ＋雲で生成する。
 */

/** 壁アートの 1 辺（ピクセル数）。64 へ整数倍で拡大される前提 */
export const WALL_ART_SIZE = 16

/**
 * TREE（葉）の壁アート。上部は葉の明るい塊、下部に向けて影（0）が増え、
 * 最下段は幹・影の帯。index: 0=影 / 1=葉の基調 / 2=葉の明部 / 3=ハイライト。
 */
export const TREE_ART: readonly string[] = [
  '1221123211221211',
  '2213212212112212',
  '2122213122121222',
  '1121222123211211',
  '1211122211121121',
  '2112211211221112',
  '1112122112122111',
  '1211112121112121',
  '2112121112211212',
  '1121112212112111',
  '1011211121112101',
  '1101012112101011',
  '0110101110110110',
  '0011010011011000',
  '1000100100010001',
  '0001000000001000',
]

/**
 * WATER（波）の壁アート。横方向の波帯が上下に繰り返す（先頭行と末尾行が同じで
 * 縦スタック時も繋がる）。index: 0=深み（未使用の予備） / 1=水の基調 /
 * 2=波の明部 / 3=きらめき。
 */
export const WATER_ART: readonly string[] = [
  '1111111111111111',
  '1222211112222111',
  '1122221111222211',
  '1111222211112221',
  '1111111111111111',
  '1111111113111111',
  '2211111111221112',
  '1222211111122221',
  '1122222111112221',
  '1111111111111111',
  '1111221111112211',
  '1112222111122221',
  '1111111311111111',
  '1111111111111111',
  '2111222211112212',
  '1111111111111111',
]

/** 雲のアート（`#` の部分だけ index 3 で空に stamp する）。5 行 × 20 列 */
export const CLOUD_ART: readonly string[] = [
  '.....#####..........',
  '..##########........',
  '.################...',
  '##################..',
  '..################..',
]

/** 空テクスチャの 1 辺 */
export const SKY_SIZE = 64

/** 文字 → パレットインデックス。'0'〜'3' 以外は 0（防御） */
function charToIndex(ch: string): number {
  const v = ch.charCodeAt(0) - 48
  return v >= 0 && v <= 3 ? v : 0
}

/**
 * 正方形の文字列アートを `size`×`size` のインデックス格子へ最近傍拡大する純粋関数。
 * `size` はアートの 1 辺で割り切れる前提（16 → 64 は ×4）。割り切れない場合は
 * 床関数でサンプリングする（決定的）。
 */
export function buildPixelGrid(art: readonly string[], size: number): number[][] {
  const artSize = art.length
  const grid: number[][] = []
  for (let y = 0; y < size; y++) {
    const srcRow = art[Math.min(artSize - 1, Math.floor((y * artSize) / size))] ?? ''
    const row: number[] = []
    for (let x = 0; x < size; x++) {
      const srcCol = Math.min(artSize - 1, Math.floor((x * artSize) / size))
      row.push(charToIndex(srcRow.charAt(srcCol)))
    }
    grid.push(row)
  }
  return grid
}

/**
 * 空のインデックス格子（`size`×`size`）を生成する純粋関数。
 * 上から index 1（濃）→ 2（明）→ 3（最明・地平線）の帯で、帯の境界は
 * チェッカーのディザで繋ぐ。雲（CLOUD_ART、CLOUD_ART の `#` 部分が index 3）を
 * 2 か所に stamp する。t は行位置の比率（0=天頂、1=地平線）。
 * - t < 0.16: 1
 * - 0.16〜0.25: 1/2 ディザ
 * - 0.25〜0.62: 2
 * - 0.62〜0.75: 2/3 ディザ
 * - それ以下: 3
 */
export function buildSkyGrid(size: number = SKY_SIZE): number[][] {
  const grid: number[][] = []
  for (let y = 0; y < size; y++) {
    const t = size <= 1 ? 1 : y / (size - 1)
    const row: number[] = []
    for (let x = 0; x < size; x++) {
      let index: number
      if (t < 0.16) {
        index = 1
      } else if (t < 0.25) {
        index = (x + y) % 2 === 0 ? 1 : 2
      } else if (t < 0.62) {
        index = 2
      } else if (t < 0.75) {
        index = (x + y) % 2 === 0 ? 2 : 3
      } else {
        index = 3
      }
      row.push(index)
    }
    grid.push(row)
  }
  // 雲を stamp（64 基準の座標・アートを size 比で写す。アート 1px は k×k セル）
  const k = size / SKY_SIZE
  const stampCloud = (originX: number, originY: number): void => {
    for (let cy = 0; cy < CLOUD_ART.length; cy++) {
      const line = CLOUD_ART[cy]
      for (let cx = 0; cx < line.length; cx++) {
        if (line.charAt(cx) !== '#') continue
        const gx0 = Math.round((originX + cx) * k)
        const gy0 = Math.round((originY + cy) * k)
        const gx1 = Math.max(gx0 + 1, Math.round((originX + cx + 1) * k))
        const gy1 = Math.max(gy0 + 1, Math.round((originY + cy + 1) * k))
        for (let gy = gy0; gy < gy1; gy++) {
          for (let gx = gx0; gx < gx1; gx++) {
            if (gy >= 0 && gy < size && gx >= 0 && gx < size) {
              grid[gy][gx] = 3
            }
          }
        }
      }
    }
  }
  stampCloud(6, 14)
  stampCloud(38, 30)
  return grid
}
