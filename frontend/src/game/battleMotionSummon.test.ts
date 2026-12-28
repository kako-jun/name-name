/** 召喚獣の登場 (#750) の時間割と見え方: 召喚の行動は長くなり命中が遅れる。登場の演出なしの時間割は従来と同じ */
import { describe, expect, it } from 'vitest'
import type { BattleActionEvent } from './battleEngine'
import {
  ACTION_GAP_MS,
  CAST_HIT_MS,
  CAST_MS,
  SUMMON_APPEAR_MS,
  SUMMON_EXIT_MS,
  SUMMON_HOLD_MS,
  SUMMON_LEAVE_MS,
  SUMMON_MS,
  SUMMON_RETURN_MS,
  RECOIL_MS,
  buildActionTimeline,
  sampleActor,
  eventTimeline,
  sampleSummonCue,
} from './battleMotion'

const ev = (over: Partial<BattleActionEvent> = {}): BattleActionEvent => ({
  seq: 0,
  actor: { side: 'party', index: 0 },
  kind: 'skill',
  label: 'x',
  hits: [
    {
      target: { side: 'enemy', index: 0 },
      kind: 'damage',
      amount: 5,
      hpBefore: 10,
      hpAfter: 5,
    },
  ],
  ...over,
})

describe('時間割', () => {
  it('召喚の長さは 5 つの段の合計 (#1268)', () => {
    expect(SUMMON_MS).toBe(
      SUMMON_EXIT_MS + SUMMON_APPEAR_MS + SUMMON_HOLD_MS + SUMMON_LEAVE_MS + SUMMON_RETURN_MS
    )
  })
  it('summon つきの skill は、味方が戻り切ってから命中する', () => {
    const t = eventTimeline(ev({ summon: { id: 'a', name: 'b' } }))
    expect(t.hitAt).toBe(SUMMON_MS)
    expect(t.duration).toBe(SUMMON_MS + RECOIL_MS + ACTION_GAP_MS)
  })
  it('summon の無い skill は従来どおり（構えの長さ・命中）', () => {
    const t = eventTimeline(ev())
    expect(t.hitAt).toBe(CAST_HIT_MS)
    expect(t.duration).toBe(Math.max(CAST_MS, CAST_HIT_MS + RECOIL_MS) + ACTION_GAP_MS)
  })
  it('summon は skill 以外には効かない（buildActionTimeline の summon を無視）', () => {
    for (const kind of ['attack', 'spell', 'item', 'notice', 'status'] as const) {
      expect(buildActionTimeline(kind, { summon: true })).toEqual(buildActionTimeline(kind))
    }
  })
  it('効果の無い召喚（hits なし）でも登場の長さぶん続く', () => {
    expect(eventTimeline(ev({ hits: [], summon: { id: 'a', name: 'b' } })).duration).toBe(
      SUMMON_MS + ACTION_GAP_MS
    )
  })
})

describe('sampleSummonCue', () => {
  const appearAt = SUMMON_EXIT_MS
  const attackAt = appearAt + SUMMON_APPEAR_MS
  const leaveAt = attackAt + SUMMON_HOLD_MS
  const returnAt = leaveAt + SUMMON_LEAVE_MS

  it('味方が消える → 召喚獣が現れる → 攻撃 → 召喚獣が消える → 味方が戻る の順 (#1268)', () => {
    expect(sampleSummonCue(0)).toMatchObject({ alpha: 0, party: 1, attack: null })
    const exiting = sampleSummonCue(SUMMON_EXIT_MS / 2)
    expect(exiting.alpha).toBe(0)
    expect(exiting.party).toBeGreaterThan(0)
    expect(exiting.party).toBeLessThan(1)
    expect(sampleSummonCue(appearAt)).toMatchObject({ alpha: 0, party: 0 })
    expect(sampleSummonCue(attackAt)).toMatchObject({ alpha: 1, party: 0, attack: 0 })
    expect(sampleSummonCue(attackAt + SUMMON_HOLD_MS * 0.3).lunge).toBeCloseTo(1, 5)
    expect(sampleSummonCue(attackAt + SUMMON_HOLD_MS * 0.8).lunge).toBe(0)
    const leaving = sampleSummonCue(leaveAt + SUMMON_LEAVE_MS / 2)
    expect(leaving.alpha).toBeCloseTo(0.5, 5)
    expect(leaving.party).toBe(0)
    const returning = sampleSummonCue(returnAt + SUMMON_RETURN_MS / 2)
    expect(returning.alpha).toBe(0)
    expect(returning.party).toBeGreaterThan(0)
    expect(returning.party).toBeLessThan(1)
    expect(sampleSummonCue(SUMMON_MS)).toMatchObject({ alpha: 0, veil: 0, party: 1 })
  })
  it('登場の間は単調にフェードイン（rise は 0 へ落ち着く）', () => {
    let prev = -1
    for (let t = appearAt; t <= attackAt; t += 20) {
      const s = sampleSummonCue(t)
      expect(s.alpha).toBeGreaterThanOrEqual(prev)
      expect(s.rise).toBeGreaterThanOrEqual(0)
      prev = s.alpha
    }
  })
  it('範囲外・非有限は端に丸める', () => {
    expect(sampleSummonCue(-100)).toMatchObject({ alpha: 0, party: 1 })
    expect(sampleSummonCue(1e9)).toMatchObject({ alpha: 0, party: 1 })
    expect(sampleSummonCue(Number.NaN)).toMatchObject({ alpha: 0, party: 1 })
    expect(sampleSummonCue(Number.POSITIVE_INFINITY)).toMatchObject({ alpha: 0 })
  })
})

describe('召喚の使い手の踏み出し (#1222)', () => {
  it('召喚の行動が castMs より長くても、使い手は castMs で戻り、以後は 0', () => {
    const tl = eventTimeline(ev({ summon: { id: 'a', name: 'b' } }))
    expect(tl.duration).toBeGreaterThan(CAST_MS)
    expect(sampleActor('skill', CAST_HIT_MS).forward).toBeGreaterThan(0)
    expect(sampleActor('skill', CAST_MS).forward).toBe(0)
    expect(sampleActor('skill', CAST_MS + 100).forward).toBe(0)
    expect(sampleActor('skill', tl.duration - 1).forward).toBe(0)
  })
})
