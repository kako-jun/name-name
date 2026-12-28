/**
 * Raycast の恒久スタックからの自己回復 (#1276)。
 *
 * 本番実測 (2026-12-28) で「どの方向にも動けなくなりリロードでのみ復帰」が起きた。
 * 点のみの衝突判定には押し出しが無く、プレイヤー点が通行不可タイル内に入ると
 * 全方向の移動が弾かれ続ける。また位置・角度の NaN も移動を永久に止める。
 * updateMovement 冒頭の recoverPlayerState が:
 *  - 通行不可タイル内の点を最寄りの通行可能タイル中心へ押し出す
 *  - 有限でない角度を開始向きへ、有限でない位置を開始位置へ戻す
 * ことを、friday-1930 の町相当データで検証する。通常位置では何も起きないことも固定する。
 */
import { describe, expect, it, vi } from 'vitest'
import { Container } from 'pixi.js'
import { RaycastRenderer } from './RaycastRenderer'
import { TileType, type RPGProject } from '../types/rpg'
import type { BattleEntity } from './spellDsl'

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
      encounterRate: 0,
      encounterGroups: [],
    },
    player: { x: 5, y: 7, direction: 'up' },
    npcs: [
      { id: 'npc1', name: 'ガイド', x: 5, y: 4, color: 0x88ccff, message: 'やあ' },
      { id: 'npc2', name: '旅人', x: 8, y: 7, color: 0xffcc88, message: 'シナリオ' },
    ] as RPGProject['npcs'],
    view: 'raycast',
    monsters: {},
    party: {},
  } as RPGProject
}

interface Internals {
  playerX: number
  playerY: number
  playerAngle: number
  keys: Set<string>
  prevTileX: number
  prevTileY: number
  prevTileInitialized: boolean
  stepCounter: number
  updateMovement(dt: number): void
  isPassable(x: number, y: number): boolean
}

function loaded(): Internals {
  const r = new RaycastRenderer()
  r.load(fridayProject())
  return r as unknown as Internals
}

describe('RaycastRenderer: 恒久スタックからの自己回復 (Issue #1276)', () => {
  it('NPC タイル内にいる点は最寄りの通行可能タイルへ押し出され、再び動ける', () => {
    const i = loaded()
    i.playerX = 5.5
    i.playerY = 4.5 // ガイド (5,4) のタイル内
    expect(i.isPassable(i.playerX, i.playerY)).toBe(false)
    i.updateMovement(1 / 60)
    expect(i.isPassable(i.playerX, i.playerY)).toBe(true)
    // 押し出し後に実際に移動できる（詰みが解けている）
    const before = { x: i.playerX, y: i.playerY }
    i.keys.add('back')
    for (let f = 0; f < 30; f++) i.updateMovement(1 / 60)
    expect(i.playerX !== before.x || i.playerY !== before.y).toBe(true)
  })

  it('壁タイル内にいる点も押し出される', () => {
    const i = loaded()
    i.playerX = 0.5
    i.playerY = 0.5 // 左上の壁タイル内
    i.updateMovement(1 / 60)
    expect(i.isPassable(i.playerX, i.playerY)).toBe(true)
  })

  it('playerAngle が NaN でも開始向きに戻り、移動できる', () => {
    const i = loaded()
    i.playerAngle = NaN
    i.updateMovement(1 / 60)
    expect(Number.isFinite(i.playerAngle)).toBe(true)
    expect(i.playerAngle).toBeCloseTo(-Math.PI / 2) // 開始向き = 上
    const beforeY = i.playerY
    i.keys.add('forward')
    for (let f = 0; f < 30; f++) i.updateMovement(1 / 60)
    expect(i.playerY).toBeLessThan(beforeY) // 上向きに進む
  })

  it('位置が NaN でも開始位置に戻る', () => {
    const i = loaded()
    i.playerX = NaN
    i.playerY = NaN
    i.updateMovement(1 / 60)
    expect(i.playerX).toBe(5.5)
    expect(i.playerY).toBe(7.5)
  })

  it('位置 NaN の回復はタイルまたぎ扱いしない（歩数・エンカウント抽選が走らない）', () => {
    const i = loaded()
    i.updateMovement(1 / 60) // prevTile を初期化
    // 別タイルにいた履歴がある状態を再現してから NaN 化する
    i.prevTileX = 2
    i.prevTileY = 2
    i.prevTileInitialized = true
    i.stepCounter = 3
    i.playerX = NaN
    i.playerY = NaN
    i.updateMovement(1 / 60)
    expect(i.playerX).toBe(5.5)
    expect(i.playerY).toBe(7.5)
    // 強制移動を「1 歩」と数えない: 歩数は不変で prevTile は開始タイルに再初期化される
    expect(i.stepCounter).toBe(3)
    expect(i.prevTileX).toBe(5)
    expect(i.prevTileY).toBe(7)
  })

  it('戦闘画面を畳むと battleBusy が解け、再び動ける（移動再開の担保）', () => {
    const r = new RaycastRenderer()
    const i = r as unknown as Internals & {
      app: { stage: Container }
      battleScreen: unknown
      battleBusy: boolean
      startBattle(enemies: BattleEntity[]): void
      closeBattle(): void
    }
    i.app = { stage: new Container() }
    const project = fridayProject()
    project.party = {
      hero: { id: 'hero', name: 'ゆうしゃ', hp: 20, mp: 4, atk: 5, def: 2, agi: 3 },
    } as RPGProject['party']
    r.load(project)
    const enemy: BattleEntity = {
      id: 'slime',
      name: 'スライム',
      hp: 5,
      maxHp: 5,
      mp: 0,
      maxMp: 0,
      atk: 1,
      def: 0,
      agi: 1,
    } as BattleEntity
    i.startBattle([enemy])
    expect(i.battleScreen).not.toBeNull()
    expect(i.battleBusy).toBe(true)
    i.closeBattle()
    expect(i.battleScreen).toBeNull()
    expect(i.battleBusy).toBe(false)
    const beforeY = i.playerY
    i.keys.add('forward')
    for (let f = 0; f < 30; f++) i.updateMovement(1 / 60)
    expect(i.playerY).toBeLessThan(beforeY)
  })

  it('通常位置では回復処理は何もしない（非回帰）', () => {
    const i = loaded()
    i.updateMovement(1 / 60)
    expect(i.playerX).toBe(5.5)
    expect(i.playerY).toBe(7.5)
    expect(i.playerAngle).toBeCloseTo(-Math.PI / 2)
  })
})
