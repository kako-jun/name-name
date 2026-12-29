/**
 * 一枚絵フィールドのイベント中の仲間 (#1269)。普段は主人公 1 人だけを出し、脚本の `[仲間移動:]` で主人公に重なった位置から
 * 仲間が分かれて歩き、`[仲間合流]` かイベントの終わりに歩いて戻って消える。`[仲間配置:]` は歩かず置くだけ（場面転換型）。
 * DOM / PixiJS には触れない（描画側が `actors()` を毎フレーム読む）。
 */
import { createNpcMoveQueue, resolveNpcSpeed, type MovableNpc } from '../game/fieldNpcMove'
import type { Facing, Vec } from '../game/fieldWalk'
import type { EventCommand, PartyPosition } from '../types'
import { walkEventCommands } from '../game/eventCommands'

/** 脚本で操作キャラ（主人公）を指す固定の名前 */
export const PARTY_HERO_NAME = '主人公'

/** 画面に出ている仲間 1 人 */
export interface PartyActor extends MovableNpc {
  readonly id: string
  readonly name: string
  /** 歩いている最中か（歩行コマを進める） */
  moving: boolean
  movingMs: number
  /** `[仲間配置:]` で置いた（場面転換型）。イベントの終わりに歩いて戻らずそのまま消える */
  placed: boolean
  /** 次のイベントの立ち位置に先に置いた（いまのイベントはまだ出していない扱い） */
  staged: boolean
}

export interface FieldPartyDeps {
  /** `[パーティ]` の味方全員 */
  members: ReadonlyArray<{ id: string; name: string }>
  /** 操作キャラの味方の id（この人は分かれない。主人公として動かす） */
  leaderId: string | undefined
  /** 歩行絵がある味方か */
  hasWalk(id: string): boolean
  /** 主人公の足元と向き（書き換えると主人公が動く） */
  hero: MovableNpc
  /** `速度=` を背景 px / 秒にする 1 単位の長さ */
  stepPx: number
  /** 主人公の行き先を歩ける点へ寄せる（無ければ null＝動かさない） */
  snapHero(p: Vec): Vec | null
  warn?(msg: string): void
}

export interface FieldParty {
  /** 並べた全員を同時に歩かせる。全員が着いたら resolve */
  move(entries: readonly PartyPosition[]): Promise<void>
  /** `staged` = 次のイベントの分を、いまのイベントの実行中に先に置く */
  place(entries: readonly PartyPosition[], staged?: boolean): void
  /** 先に置いた仲間を消す（次のイベントの分を置き直す直前） */
  dropStaged(): void
  /** 出ている仲間が主人公へ歩いて重なり、消える */
  merge(): Promise<void>
  /** イベントの終わり。置いた仲間は消し、歩いて出た仲間は合流させる。待つものが無ければ null */
  finish(): Promise<void> | null
  tick(dtMs: number): void
  /** 全員消す（場面が変わった）。待ちは resolve する */
  clear(): void
  actors(): PartyActor[]
  actor(id: string): PartyActor | undefined
  heroMoving(): boolean
  /** 前回呼んでから主人公を動かしたか（読むと戻る） */
  takeHeroMoved(): boolean
}

export function createFieldParty(deps: FieldPartyDeps): FieldParty {
  const warn = deps.warn ?? ((m: string) => console.warn(m))
  const queue = createNpcMoveQueue<MovableNpc>()
  const out = new Map<string, PartyActor>()
  /** 人ごとの最新の移動の番号（行き先を上書きされた古い移動は後始末をしない） */
  const latest = new Map<MovableNpc, number>()
  let seq = 0
  let heroWalking = false
  let heroMoved = false
  const leaderName = deps.members.find((m) => m.id === deps.leaderId)?.name

  const resolve = (name: string): 'hero' | { id: string; name: string } | null => {
    if (name === PARTY_HERO_NAME) return 'hero'
    const m = deps.members.find((x) => x.name === name) ?? deps.members.find((x) => x.id === name)
    if (name === leaderName || (m && m.id === deps.leaderId)) return 'hero'
    if (!m) {
      warn(`[field] 仲間 '${name}' は [パーティ] にいません（読み飛ばします）`)
      return null
    }
    if (!deps.hasWalk(m.id)) {
      warn(`[field] 仲間 '${name}' の歩行絵がありません（読み飛ばします）`)
      return null
    }
    return m
  }

  const spawn = (m: { id: string; name: string }, placed: boolean): PartyActor => {
    const existing = out.get(m.id)
    if (existing) return existing
    const actor: PartyActor = {
      id: m.id,
      name: m.name,
      x: deps.hero.x,
      y: deps.hero.y,
      facing: deps.hero.facing,
      moving: false,
      movingMs: 0,
      placed,
      staged: false,
    }
    out.set(m.id, actor)
    return actor
  }

  const walk = (who: PartyActor | null, target: Vec, speed: number): Promise<boolean> => {
    const npc: MovableNpc = who ?? deps.hero
    const token = ++seq
    latest.set(npc, token)
    if (who) who.moving = true
    else heroWalking = true
    return queue.start(npc, target, resolveNpcSpeed(speed, warn) * deps.stepPx).then(() => {
      if (latest.get(npc) !== token) return false
      if (who) {
        who.moving = false
        who.movingMs = 0
      } else heroWalking = false
      return true
    })
  }

  const heroTarget = (e: PartyPosition): Vec | null => {
    const p = deps.snapHero({ x: e.x, y: e.y })
    if (!p) warn(`[field] 主人公の行き先 (${e.x}, ${e.y}) の近くに歩ける点がありません`)
    else heroMoved = true
    return p
  }

  const faceTo = (who: MovableNpc, e: PartyPosition): void => {
    if (e.direction) who.facing = e.direction.toLowerCase() as Facing
  }

  const merge = async (actors: PartyActor[] = [...out.values()]): Promise<void> => {
    await Promise.all(
      actors.map(async (a) => {
        const arrived = await walk(a, { x: deps.hero.x, y: deps.hero.y }, 3)
        if (arrived && out.get(a.id) === a) out.delete(a.id)
      })
    )
  }

  return {
    async move(entries) {
      await Promise.all(
        entries.map(async (e) => {
          const who = resolve(e.name)
          if (!who) return
          if (who === 'hero') {
            const p = heroTarget(e)
            if (p && (await walk(null, p, e.speed ?? 3))) faceTo(deps.hero, e)
            return
          }
          // 先に置いただけの仲間は、このイベントではまだ出ていない（主人公の位置から出る）
          if (out.get(who.id)?.staged) out.delete(who.id)
          const actor = spawn(who, false)
          if (await walk(actor, { x: e.x, y: e.y }, e.speed ?? 3)) faceTo(actor, e)
        })
      )
    },
    place(entries, staged = false) {
      for (const e of entries) {
        const who = resolve(e.name)
        if (!who) continue
        if (who === 'hero') {
          const p = heroTarget(e)
          if (!p) continue
          deps.hero.x = p.x
          deps.hero.y = p.y
          faceTo(deps.hero, e)
          continue
        }
        // 歩いている途中（合流中など）なら、古い移動から切り離して置き直す
        if (out.get(who.id)?.moving) out.delete(who.id)
        const actor = spawn(who, true)
        actor.placed = true
        actor.staged = staged
        actor.x = e.x
        actor.y = e.y
        faceTo(actor, e)
      }
    },
    merge: () => merge(),
    finish() {
      for (const a of [...out.values()]) if (a.placed && !a.staged) out.delete(a.id)
      const rest = [...out.values()].filter((a) => !a.staged)
      return rest.length > 0 ? merge(rest) : null
    },
    dropStaged() {
      for (const a of [...out.values()]) if (a.staged) out.delete(a.id)
    },
    tick(dtMs) {
      for (const a of out.values()) if (a.moving) a.movingMs += dtMs
      queue.tick(dtMs)
    },
    clear() {
      out.clear()
      latest.clear()
      heroWalking = false
      heroMoved = false
      queue.clear()
    },
    actors: () => [...out.values()],
    actor: (id) => out.get(id),
    heroMoving: () => heroWalking,
    takeHeroMoved() {
      const v = heroMoved
      heroMoved = false
      return v
    },
  }
}

/** 脚本の `[仲間移動:]` `[仲間配置:]` に出てくる名前（歩行絵を先に読む味方を絞る） */
export function partyNamesInEvents(events: Iterable<readonly EventCommand[]>): Set<string> {
  const names = new Set<string>()
  for (const commands of events)
    for (const c of walkEventCommands(commands))
      if (c.type === 'PartyMove' || c.type === 'PartyPlace')
        for (const m of c.members) names.add(m.name)
  return names
}
