/** EventRunner の分岐 (#1069): `[フラグ:]` `[条件:]` `[ジャンプ:]` `[選択]` の実行順と打ち切り */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Container } from 'pixi.js'
import { AudioManager } from './AudioManager'
import { ChoiceOverlay } from './ChoiceOverlay'
import { createGameStateBranchHost, EventChoiceLayer } from './eventBranch'
import {
  EventRunner,
  MAX_JUMP_DEPTH,
  type EventBranchHost,
  type EventChoiceRequest,
} from './eventRunner'
import { GameState } from './GameState'
import type { DialogBox } from './DialogBox'
import type { ChoiceOption, EventCommand } from '../types'

const say = (t: string): EventCommand => ({ type: 'Narration', text: [t] })
const set = (name: string, v = true): EventCommand => ({ type: 'Flag', name, value: { Bool: v } })
const when = (flag: string, ...commands: EventCommand[]): EventCommand => ({
  type: 'Condition',
  flag,
  commands,
})
const jump = (target: string): EventCommand => ({ type: 'Jump', target })
const choice = (...options: ChoiceOption[]): EventCommand => ({ type: 'Choice', options })

function makeRunner(events: Record<string, EventCommand[]> = {}) {
  const shown: string[] = []
  const dialogBox = {
    show: (_n: string, t: string) => shown.push(t),
    hide: vi.fn(),
    isTyping: () => false,
    skipTypewriter: vi.fn(),
    nextPage: () => false,
    isShowing: true,
  } as unknown as DialogBox
  const state = new GameState()
  const requests: EventChoiceRequest[] = []
  const host: EventBranchHost = {
    checkFlag: (n) => state.checkFlag(n),
    setFlag: vi.fn((n, v) => state.setFlag(n, v)),
    findEvent: (n) => events[n],
    showChoice: (r) => requests.push(r),
    hideChoice: vi.fn(),
  }
  const runner = new EventRunner(
    dialogBox,
    { moveNpcTo: () => Promise.resolve() },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    host
  )
  return { runner, shown, requests, host }
}

beforeEach(() => {
  // jsdom に無い音の出力だけ止める
  vi.spyOn(AudioManager.prototype, 'ensureContext').mockImplementation(() => {})
  vi.spyOn(AudioManager.prototype, 'playSelectTone').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('[条件:] と [ジャンプ:]', () => {
  it('[条件:] はその行に到達したときのフラグで判定する（run の時点や後の変更ではない）', () => {
    const { runner, shown } = makeRunner()
    runner.run([
      when('f', say('前は偽')),
      set('f'),
      when('f', set('f', false), say('入った後は流れる')),
      when('f', say('下ろした後は偽')),
      say('終'),
    ])
    runner.advance()
    expect(shown).toEqual(['入った後は流れる', '終'])
  })

  it('[条件:] の中の [ジャンプ:] は外側の残りも捨てる', () => {
    const { runner, shown } = makeRunner({ next: [say('移った')] })
    runner.run([set('f'), when('f', jump('next'), say('中の残り')), say('外の残り')])
    runner.advance()
    expect(shown).toEqual(['移った'])
    expect(runner.isRunning).toBe(false)
  })

  it('行き先の無い [ジャンプ:] は警告して残りを続ける', () => {
    const { runner, shown } = makeRunner()
    runner.run([jump('nowhere'), say('続き')])
    expect(shown).toEqual(['続き'])
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('nowhere'))
  })

  it('台詞の無いジャンプは 32 回まで移り、33 回目で止まる', () => {
    const loop = [set('n'), jump('loop')]
    const { runner, host } = makeRunner({ loop })
    const done = vi.fn()
    runner.run(loop, done)
    expect(MAX_JUMP_DEPTH).toBe(32)
    // 最初の 1 回 + 移った 32 回
    expect(host.setFlag).toHaveBeenCalledTimes(33)
    expect(done).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('32 回'))
  })

  it('台詞を挟むループは 32 回を超えても止めない', () => {
    const loop = [say('また'), jump('loop')]
    const { runner, shown } = makeRunner({ loop })
    runner.run(loop)
    for (let i = 0; i < MAX_JUMP_DEPTH * 2; i++) runner.advance()
    expect(shown).toHaveLength(MAX_JUMP_DEPTH * 2 + 1)
    expect(runner.isRunning).toBe(true)
  })
})

describe('[選択]', () => {
  const events = { a: [say('A')], b: [say('B')] }
  const ab = choice({ text: 'a', jump: 'a' }, { text: 'b', jump: 'b' })

  it('選んでいる間の advance は先へ進まない', () => {
    const { runner, shown, requests } = makeRunner(events)
    runner.run([ab, say('飛ばされない')])
    runner.advance()
    runner.advance()
    expect(shown).toEqual([])
    expect(requests).toHaveLength(1)
    expect(runner.isRunning).toBe(true)
  })

  it('同じ onSelect の 2 回目は受け付けない', () => {
    const { runner, shown, requests } = makeRunner(events)
    runner.run([ab])
    expect(requests[0].onSelect('a')).toBe(true)
    expect(requests[0].onSelect('b')).toBe(false)
    expect(shown).toEqual(['A'])
  })

  it('destroy 後の古い onSelect は無効で、選択肢は閉じる', () => {
    const { runner, shown, requests, host } = makeRunner(events)
    runner.run([ab])
    runner.destroy()
    expect(host.hideChoice).toHaveBeenCalledTimes(1)
    expect(requests[0].onSelect('a')).toBe(false)
    expect(shown).toEqual([])
  })

  it('run し直した後の古い onSelect は、新しい選択中でも無効で、古い画面は閉じる', () => {
    const { runner, shown, requests, host } = makeRunner(events)
    runner.run([ab])
    runner.run([ab])
    expect(host.hideChoice).toHaveBeenCalledTimes(1)
    expect(requests[0].onSelect('a')).toBe(false)
    expect(shown).toEqual([])
    expect(requests[1].onSelect('b')).toBe(true)
    expect(shown).toEqual(['B'])
  })

  it('全部ロックされていれば出さずに次へ進む', () => {
    const { runner, shown, requests } = makeRunner(events)
    runner.run([
      choice({ text: 'a', jump: 'a', condition: 'x' }, { text: 'b', jump: 'b', condition: 'y' }),
      say('次'),
    ])
    expect(requests).toHaveLength(0)
    expect(shown).toEqual(['次'])
  })

  it('選択中の Enter / Space の押しっぱなし（repeat）では確定しない', () => {
    const stage = new Container()
    const layer = new EventChoiceLayer(() => ({ parent: stage, width: 800, height: 600 }))
    const state = new GameState()
    const shown: string[] = []
    const runner = new EventRunner(
      { show: (_n: string, t: string) => shown.push(t), hide: () => {} } as unknown as DialogBox,
      { moveNpcTo: () => Promise.resolve() },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      createGameStateBranchHost({
        flags: state,
        findEvent: (n) => events[n as 'a' | 'b'],
        choice: layer,
      })
    )
    runner.run([ab])
    expect(stage.children.some((c) => c instanceof ChoiceOverlay)).toBe(true)
    layer.handleKey(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }))
    layer.handleKey(new KeyboardEvent('keydown', { key: ' ', repeat: true }))
    expect(shown).toEqual([])
    expect(layer.active).toBe(true)
    layer.handleKey(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(shown).toEqual(['A'])
    expect(layer.active).toBe(false)
    layer.destroy()
  })
})
