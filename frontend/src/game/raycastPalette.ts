/**
 * Raycast 描画のパレット (#1287)。frontmatter `raycast_palette: gb|fc` で選ぶ。
 *
 * ピクセルアート（壁・空・床）はパレットインデックス（0=最暗〜3=最明）で記述され、
 * 本モジュールの色表を通して描画される。絵は 1 セットで、GB / FC はパレット
 * 差し替えだけで切り替わる（パレットごとに絵を作り直さない）。
 *
 * - GB: Game Boy 古典 4 色。全ての面が同じ 4 階調の緑で描かれるのが GB の様式。
 * - FC: NES マスターパレット系の色を面ごとに選定（葉=緑系、水=青系、空=青系、道=土系）。
 *
 * 純粋データ＋純粋関数だけを持つ（PixiJS に触れない）。テクスチャ生成は
 * `raycastPixelArt.ts`（インデックス格子）と `wallTextureSheet.ts`（RenderTexture 化）。
 */

/** Raycast パレット。`gb` = Game Boy 古典4色 / `fc` = FC (NES) 系 */
export type RaycastPalette = 'gb' | 'fc'

/**
 * frontmatter の生値を正規化する（dialog_style と同じ流儀）。
 * `'gb'` / `'fc'` だけを受け付け（前後空白・大小は無視）、未指定・空・未知値は
 * undefined（= パレット無効、従来描画）。未知値の警告は呼び出し側
 * （RaycastRenderer.setRaycastPalette）の責務。
 */
export function normalizeRaycastPalette(raw: unknown): RaycastPalette | undefined {
  if (typeof raw !== 'string') return undefined
  const v = raw.trim().toLowerCase()
  return v === 'gb' || v === 'fc' ? v : undefined
}

/** Game Boy 古典 4 色。index 0 = 最暗 → 3 = 最明 */
export const GB_SHADES: readonly number[] = [0x0f380f, 0x306230, 0x8bac0f, 0x9bbc0f]

/** パレットインデックスで色を持つ面の種別 */
export type RaycastSurface = 'tree' | 'water' | 'sky'

/**
 * FC (NES) パレットの面ごとの色表。index 0 = 最暗 → 3 = 最明。
 * 値は NES マスターパレットの代表値（葉: 緑系、水: 青系、空: 青系）。
 * 空の index 3 は雲と地平線近くに使う白。
 */
export const FC_SURFACE_COLORS: Readonly<Record<RaycastSurface, readonly number[]>> = {
  tree: [0x005800, 0x00a800, 0x58d854, 0xb8f8b8],
  water: [0x0000bc, 0x0058f8, 0x3cbcfc, 0xa4e4fc],
  sky: [0x0058f8, 0x3cbcfc, 0xa4e4fc, 0xfcfcfc],
}

/** インデックスを [0, 3] にクランプする（非有限は 0） */
function clampIndex(index: number): number {
  if (!Number.isFinite(index)) return 0
  const i = Math.floor(index)
  return i < 0 ? 0 : i > 3 ? 3 : i
}

/**
 * パレット × 面 × インデックス → 実色。
 * GB は全ての面が共通の 4 階調（GB_SHADES）、FC は面ごとの色表を使う。
 */
export function resolveSurfaceColor(
  palette: RaycastPalette,
  surface: RaycastSurface,
  index: number
): number {
  const table = palette === 'gb' ? GB_SHADES : FC_SURFACE_COLORS[surface]
  return table[clampIndex(index)]
}

/**
 * テクスチャ未ロード時の壁ベタ塗り色（パレットモード用）。
 * 面の index 1（基調色）を返す。side の陰影は呼び出し側が darken で付ける。
 */
export function raycastWallBaseColor(palette: RaycastPalette, kind: 'tree' | 'water'): number {
  return resolveSurfaceColor(palette, kind, 1)
}

/** 床 1 タイル種ぶんの色ペア。`base` = 地の色、`speckle` = パターンの斑点色 */
export interface FloorSurfaceColors {
  base: number
  speckle: number
}

/** 床のタイル種別キー（TileType と対応: GRASS=0 / ROAD=1 / TREE=2 / WATER=3） */
export type FloorTileKind = 'grass' | 'road' | 'tree' | 'water'

/**
 * パレットごとの床色表。
 * - GB: 草 = 明緑地に濃緑の斑、道 = 最明を地に明緑の斑（草より明るく見せる）、
 *   水 = 濃緑、木（範囲外フォールバック相当）= 最暗。
 * - FC: 草 = 緑地に濃緑の斑、道 = 土色（金茶）に暗褐色の斑、水 = 青、木 = 濃緑。
 */
export const FLOOR_COLORS: Readonly<
  Record<RaycastPalette, Readonly<Record<FloorTileKind, FloorSurfaceColors>>>
> = {
  gb: {
    grass: { base: 0x8bac0f, speckle: 0x306230 },
    road: { base: 0x9bbc0f, speckle: 0x8bac0f },
    tree: { base: 0x0f380f, speckle: 0x0f380f },
    water: { base: 0x306230, speckle: 0x0f380f },
  },
  fc: {
    grass: { base: 0x00a800, speckle: 0x005800 },
    road: { base: 0xac7c00, speckle: 0x503000 },
    tree: { base: 0x005800, speckle: 0x005800 },
    water: { base: 0x0058f8, speckle: 0x0000bc },
  },
}

/**
 * 床スペックルの 4×4 パターン（タイル内を 4×4 セルに分け、`#` のセルだけ speckle 色）。
 * パターンは絵の一部なのでパレットに依らない（GB / FC 共通）。
 * - grass: 疎らな草の斑
 * - road: 砂利のチェッカー（base/speckle が近い色同士の面で効く）
 * - water: 疎らな波の斑
 * - tree: パターンなし（ベタ）
 */
export const FLOOR_PATTERNS: Readonly<Record<FloorTileKind, readonly string[]>> = {
  grass: ['....', '.#..', '..#.', '#...'],
  road: ['#.#.', '.#.#', '#.#.', '.#.#'],
  tree: ['....', '....', '....', '....'],
  water: ['....', '.#..', '....', '..#.'],
}

/** TileType の数値 → 床タイル種別キー。未知の数値は null（呼び出し側で fallback） */
export function floorTileKind(tile: number): FloorTileKind | null {
  switch (tile) {
    case 0:
      return 'grass'
    case 1:
      return 'road'
    case 2:
      return 'tree'
    case 3:
      return 'water'
    default:
      return null
  }
}
