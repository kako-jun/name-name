import { describe, expect, it, vi } from 'vitest'
import { createFieldParty, partyNamesInEvents } from './fieldParty'

function setup(over: Partial<Parameters<typeof createFieldParty>[0]> = {}) {
  const hero = { x: 100, y: 100, facing: 'down' as 'up' | 'down' | 'left' | 'right' }
  const warn = vi.fn()
  const party = createFieldParty({
    members: [
      { id: 'hero', name: 'カコ' },
      { id: 'mina', name: 'ミナ' },
      { id: 'tao', name: 'タオ' },
      { id: 'nowalk', name: 'レン' },
    ],
    leaderId: 'hero',
    hasWalk: (id) => id !== 'nowalk',
    hero,
    stepPx: 80,
    snapHero: (p) => p,
    warn,
    ...over,
  })
  return { party, hero, warn }
}

/** 待ちの解決（then の連鎖）を流し切る */
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('createFieldParty (#1269)', () => {
  it('仲間は主人公に重なった位置から同時に歩き、全員が着くまで待つ', async () => {
    const { party } = setup()
    const done = vi.fn()
    void party
      .move([
        { name: 'ミナ', x: 340, y: 100, direction: 'Up' },
        { name: 'tao', x: 100, y: 580 },
      ])
      .then(done)
    expect(party.actors().map((a) => [a.id, a.x, a.y, a.moving])).toEqual([
      ['mina', 100, 100, true],
      ['tao', 100, 100, true],
    ])
    party.tick(1000) // 速度 3 = 240px/秒
    await flush()
    expect(party.actor('mina')).toMatchObject({ x: 340, facing: 'up', moving: false })
    expect(party.actor('tao')).toMatchObject({ y: 340, moving: true, movingMs: 1000 })
    expect(done).not.toHaveBeenCalled()
    party.tick(1000)
    await flush()
    expect(done).toHaveBeenCalled()
  })

  it('合流は主人公の位置へ歩き、着いた仲間から消える', async () => {
    const { party } = setup()
    void party.move([{ name: 'ミナ', x: 340, y: 100 }])
    party.tick(1000)
    await flush()
    const done = vi.fn()
    void party.merge().then(done)
    party.tick(500)
    await flush()
    expect(party.actor('mina')).toMatchObject({ x: 220, facing: 'left' })
    party.tick(500)
    await flush()
    expect(party.actors()).toEqual([])
    expect(done).toHaveBeenCalled()
  })

  it('finish: 置いた仲間はそのまま消え、歩いて出た仲間は歩いて戻る', async () => {
    const { party } = setup()
    party.place([{ name: 'ミナ', x: 300, y: 300, direction: 'Left' }])
    expect(party.actor('mina')).toMatchObject({ x: 300, y: 300, facing: 'left', placed: true })
    expect(party.finish()).toBeNull()
    expect(party.actors()).toEqual([])

    party.place([{ name: 'ミナ', x: 300, y: 300 }])
    void party.move([{ name: 'タオ', x: 200, y: 100 }])
    const back = party.finish()
    expect(party.actors().map((a) => a.id)).toEqual(['tao'])
    party.tick(10000)
    await back
    expect(party.actors()).toEqual([])
  })

  it('主人公（固定名・操作キャラの味方の名前）は主人公が歩く。行き先は歩ける点へ寄せる', async () => {
    const { party, hero } = setup({ snapHero: (p) => ({ x: p.x, y: p.y - 1 }) })
    void party.move([{ name: '主人公', x: 100, y: 341, direction: 'Right' }])
    expect(party.actors()).toEqual([])
    expect(party.heroMoving()).toBe(true)
    party.tick(1000)
    await flush()
    expect(hero).toMatchObject({ y: 340, facing: 'right' })
    expect(party.heroMoving()).toBe(false)
    expect(party.takeHeroMoved()).toBe(true)
    expect(party.takeHeroMoved()).toBe(false)
    party.place([{ name: 'カコ', x: 5, y: 6 }])
    expect(hero).toMatchObject({ x: 5, y: 5 })
  })

  it('パーティにいない仲間・歩行絵の無い仲間は警告して飛ばし、待ちは止めない', async () => {
    const { party, warn } = setup()
    await party.move([
      { name: 'だれ', x: 1, y: 1 },
      { name: 'レン', x: 1, y: 1 },
    ])
    expect(party.actors()).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('行き先を上書きしたら古い移動は後始末をしない（合流中にもう一度呼んでも消えない）', async () => {
    const { party } = setup()
    void party.move([{ name: 'ミナ', x: 340, y: 100 }])
    party.tick(1000)
    await flush()
    void party.merge()
    void party.move([{ name: 'ミナ', x: 500, y: 100 }])
    await flush()
    expect(party.actor('mina')?.moving).toBe(true)
  })

  it('合流の途中で置き直した仲間は、その場に残る', async () => {
    const { party } = setup()
    void party.move([{ name: 'ミナ', x: 340, y: 100 }])
    party.tick(1000)
    await flush()
    void party.merge()
    party.place([{ name: 'ミナ', x: 500, y: 100 }])
    party.tick(5000)
    await flush()
    expect(party.actor('mina')).toMatchObject({ x: 500, moving: false, placed: true })
  })

  it('clear は全員を消して待ちを解く', async () => {
    const { party } = setup()
    const p = party.move([{ name: 'ミナ', x: 900, y: 100 }])
    party.clear()
    await p
    expect(party.actors()).toEqual([])
  })

  it('脚本に出る名前を集める', () => {
    expect(
      partyNamesInEvents([
        [{ type: 'PartyMove', members: [{ name: 'ミナ', x: 1, y: 1 }] }, { type: 'PartyMerge' }],
        [{ type: 'PartyPlace', members: [{ name: 'タオ', x: 1, y: 1 }] }],
      ])
    ).toEqual(new Set(['ミナ', 'タオ']))
  })
})
