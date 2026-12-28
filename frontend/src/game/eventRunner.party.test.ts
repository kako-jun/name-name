import { describe, expect, it, vi } from 'vitest'
import { EventRunner, type EventPartyHost, type EventSceneHost } from './eventRunner'
import type { DialogBox } from './DialogBox'
import type { EventCommand } from '../types'

const dialog = () => {
  const d = {
    isShowing: false,
    show: vi.fn(() => {
      d.isShowing = true
    }),
    hide: vi.fn(() => {
      d.isShowing = false
    }),
    isTyping: () => false,
    skipTypewriter: vi.fn(),
    nextPage: () => false,
  }
  return d
}
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}
const flush = () => new Promise((r) => setTimeout(r, 0))
const members = [{ name: 'ミナ', x: 1, y: 2 }]

function setup(sceneHost?: EventSceneHost, party?: Partial<EventPartyHost>) {
  const d = dialog()
  const host: EventPartyHost = {
    moveParty: vi.fn(() => Promise.resolve()),
    placeParty: vi.fn(),
    mergeParty: vi.fn(() => Promise.resolve()),
    finishParty: vi.fn(() => null),
    ...party,
  }
  const runner = new EventRunner(
    d as unknown as DialogBox,
    { moveNpcTo: () => Promise.resolve() },
    undefined,
    undefined,
    sceneHost,
    undefined,
    host
  )
  return { d, host, runner }
}

describe('EventRunner の仲間の命令 (#1269)', () => {
  it('仲間が着くまで台詞へ進まず、終わりの合流が済むまで実行中のまま', async () => {
    const move = deferred()
    const back = deferred()
    const { d, runner } = setup(undefined, {
      moveParty: () => move.promise,
      finishParty: () => back.promise,
    })
    const done = vi.fn()
    runner.run(
      [
        { type: 'PartyMove', members },
        { type: 'Dialog', character: 'ミナ', text: ['ほら'] },
      ],
      done
    )
    expect(d.show).not.toHaveBeenCalled()
    move.resolve()
    await flush()
    expect(d.show).toHaveBeenCalled()
    runner.advance()
    expect(runner.isRunning).toBe(true)
    runner.advance() // 合流中の決定キーは何もしない
    expect(done).not.toHaveBeenCalled()
    back.resolve()
    await flush()
    expect(done).toHaveBeenCalledTimes(1)
    expect(runner.isRunning).toBe(false)
  })

  it('合流の待ちの間に destroy されたら完了を呼ばない', async () => {
    const back = deferred()
    const { runner } = setup(undefined, { finishParty: () => back.promise })
    const done = vi.fn()
    runner.run([], done)
    runner.destroy()
    back.resolve()
    await flush()
    expect(done).not.toHaveBeenCalled()
  })

  it('配置はすぐ次へ、合流は待つ', async () => {
    const { host, runner } = setup()
    runner.run([{ type: 'PartyPlace', members }, { type: 'PartyMerge' }])
    await flush()
    expect(host.placeParty).toHaveBeenCalledWith(members)
    expect(host.mergeParty).toHaveBeenCalled()
    expect(runner.isRunning).toBe(false)
  })

  it('場面移動の直後の [仲間配置:] は、移動先へ切り替えた時点（onArrive）で置く', async () => {
    const moved = deferred()
    let arrive: (() => void) | undefined
    const { host, runner } = setup({
      moveScene: (_s, _x, _y, _d, onArrive) => {
        arrive = onArrive
        return moved.promise
      },
    })
    const commands: EventCommand[] = [
      { type: 'SceneMove', scene: 'b', x: 1, y: 1 },
      { type: 'PartyPlace', members },
      { type: 'PartyPlace', members },
    ]
    runner.run(commands)
    expect(host.placeParty).not.toHaveBeenCalled()
    arrive!()
    expect(host.placeParty).toHaveBeenCalledTimes(2)
    moved.resolve()
    await flush()
    expect(host.placeParty).toHaveBeenCalledTimes(2)
    expect(runner.isRunning).toBe(false)
  })

  it('仲間に対応しないホストでは読み飛ばして続く', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = dialog()
    const runner = new EventRunner(d as unknown as DialogBox, {
      moveNpcTo: () => Promise.resolve(),
    })
    runner.run([{ type: 'PartyMove', members }, { type: 'PartyMerge' }])
    expect(runner.isRunning).toBe(false)
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
