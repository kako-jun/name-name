/**
 * friday-1930 の町（abel-town）相当データで Raycast の NPC が「出る・話せる」ことを固定する (#1275)。
 *
 * 本番実測 (2026-12-28) で「NPC が 3D ビューにもミニマップにも出ない・会話できない」と報告された。
 * データ経路 (parser → rpgProjectFromDoc) と billboard / tryTalk は正常だった一方、
 * ミニマップは load 順序で NPC が描かれていなかった (MinimapOverlay 側で修正)。
 * ここでは friday 実データ相当 (12x10、ガイド (5,4) / 旅人 (8,7)、開始 (5,7) 上向き) で:
 *  - load 直後 (resize なし) にミニマップへ NPC 2 件のドットが描かれる
 *  - 開始位置の正面にいるガイドの billboard が visible になる
 *  - ガイドの隣接タイルから tryTalk でガイドのメッセージが表示される
 * を検証する。Application の init (WebGL) は不要なので、internals を差し込んで駆動する
 * (RPGRenderers.assetBaseUrl.test.ts と同じ方式)。
 */
import { describe, expect, it, vi } from 'vitest'
import { Graphics } from 'pixi.js'
import { RaycastRenderer } from './RaycastRenderer'
import { MinimapOverlay } from './MinimapOverlay'
import { TileType, type RPGProject } from '../types/rpg'

vi.mock('./npcSpriteSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./npcSpriteSheet')>()),
  loadNpcSpriteSheet: vi.fn().mockResolvedValue(null),
}))
vi.mock('./wallTextureSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./wallTextureSheet')>()),
  loadWallTexture: vi.fn().mockResolvedValue(null),
}))

const T = TileType.TREE
const G = TileType.GRASS
const R = TileType.ROAD
// friday-1930/scripts/ja/script.md の abel-town と同一のタイル配置
const TILES = [
  [T, T, T, T, T, T, T, T, T, T, T, T],
  [T, G, G, G, G, G, G, G, G, G, G, T],
  [T, G, G, R, R, R, R, R, R, G, G, T],
  [T, G, G, R, G, G, G, G, R, G, G, T],
  [T, G, G, R, G, G, G, G, R, G, G, T],
  [T, G, G, R, R, R, R, R, R, G, G, T],
  [T, G, G, G, G, G, G, G, G, G, G, T],
  [T, G, G, G, G, G, G, G, G, G, G, T],
  [T, G, G, G, G, G, G, G, G, G, G, T],
  [T, T, T, T, T, T, T, T, T, T, T, T],
]

function fridayProject(): RPGProject {
  return {
    name: 'friday-1930',
    version: '1.0.0',
    map: {
      width: 12,
      height: 10,
      tileSize: 32,
      tiles: TILES.map((row) => [...row]),
      encounterRate: 8,
      encounterGroups: ['slime', 'ghost', 'slime+ghost'],
    },
    player: { x: 5, y: 7, direction: 'up' },
    npcs: [
      {
        id: 'npc1',
        name: 'ガイド',
        x: 5,
        y: 4,
        color: 0x88ccff,
        message: 'やあ、ようこそ Friday 19:30 へ。\nここはまだ動作確認用の小さな町だ。',
      },
      {
        id: 'npc2',
        name: '旅人',
        x: 8,
        y: 7,
        color: 0xffcc88,
        message: 'シナリオはまだこれからだよ。',
      },
    ] as RPGProject['npcs'],
    view: 'raycast',
    monsters: {},
    party: {},
  } as RPGProject
}

interface Internals {
  npcs: Array<{
    data: { name: string }
    container: { visible: boolean }
    sprite: { width: number; height: number }
  }>
  worldGraphics: Graphics | null
  screenWidth: number
  screenHeight: number
  playerY: number
  minimap: MinimapOverlay | null
  dialogBox: unknown
  renderFrame(): void
  tryTalk(): void
}

function loadedRenderer(): { r: RaycastRenderer; i: Internals } {
  const r = new RaycastRenderer()
  const i = r as unknown as Internals
  i.worldGraphics = new Graphics()
  i.screenWidth = 800
  i.screenHeight = 600
  i.minimap = new MinimapOverlay(800, 600)
  r.load(fridayProject())
  return { r, i }
}

describe('RaycastRenderer: friday の NPC (Issue #1275)', () => {
  it('load 直後（resize なし）にミニマップへ NPC 2 件のドットが描かれる', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle')
    try {
      loadedRenderer()
      // MinimapOverlay は 800x600 / 12x10 → tilePx=10, origin=(668,12)
      const centers = circle.mock.calls.map((c) => [c[0], c[1]])
      expect(centers).toContainEqual([668 + 5.5 * 10, 12 + 4.5 * 10]) // ガイド (5,4)
      expect(centers).toContainEqual([668 + 8.5 * 10, 12 + 7.5 * 10]) // 旅人 (8,7)
    } finally {
      circle.mockRestore()
    }
  })

  it('開始位置の正面にいるガイドの billboard が visible になる', () => {
    const { i } = loadedRenderer()
    i.renderFrame()
    const guide = i.npcs.find((n) => n.data.name === 'ガイド')
    expect(guide?.container.visible).toBe(true)
    expect(guide?.sprite.width).toBeGreaterThan(0)
  })

  it('ガイドの隣接タイルから tryTalk でガイドのメッセージが表示される', () => {
    const { i } = loadedRenderer()
    // プレイヤーをガイド (5,4) の 1 タイル南 (5,5) の中心へ。上向きのまま
    i.playerY = 5.5
    const show = vi.fn()
    i.dialogBox = { show, hide: vi.fn(), isShowing: false }
    i.tryTalk()
    expect(show).toHaveBeenCalledTimes(1)
    expect(show.mock.calls[0][0]).toBe('ガイド')
    expect(show.mock.calls[0][1]).toContain('ようこそ Friday 19:30 へ')
  })
})
