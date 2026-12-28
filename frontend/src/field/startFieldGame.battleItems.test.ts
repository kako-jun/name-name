/**
 * 一枚絵フィールドの戦闘の どうぐ (#1266): 持っていない品を出さない。戦闘中に使い切った品は、戦闘中セーブから再開しても残る。
 * 描画器・会話窓・戦闘画面・画像の読み込みだけを偽物にする（`startFieldGame.party.test.ts` と同じ）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseConfig } from './config'
import { startFieldGame } from './startFieldGame'

const h = vi.hoisted(() => ({
  ticker: null as null | ((t: { deltaMS: number }) => void),
  battles: [] as {
    onClose: (outcome: string, result: unknown) => void
    onSummonCue?: (cue: { id: string; name: string; se?: string }) => void
  }[],
}))

vi.mock('pixi.js', async (importOriginal) => {
  const orig = await importOriginal<typeof import('pixi.js')>()
  class FakeApplication {
    stage = new orig.Container()
    canvas = document.createElement('canvas')
    screen = new orig.Rectangle(0, 0, 1000, 600)
    renderer = {
      width: 1000,
      height: 600,
      resolution: 1,
      resize(w: number, height: number) {
        this.width = w
        this.height = height
      },
    }
    ticker = {
      add: (fn: (t: { deltaMS: number }) => void) => {
        h.ticker = fn
      },
    }
    async init() {}
    destroy() {}
  }
  class FakeTexture extends orig.Texture {
    static from(bmp: unknown) {
      const b = bmp as { width: number; height: number }
      return new orig.Texture({
        source: new orig.TextureSource({ width: b.width, height: b.height }),
      })
    }
  }
  return {
    ...orig,
    Application: FakeApplication,
    Texture: FakeTexture,
    Assets: { load: () => Promise.resolve() },
  }
})

vi.mock('../game/DialogBox', async () => {
  const { Container } = await import('pixi.js')
  class DialogBox extends Container {
    isShowing = false
    isBackgroundVisible = false
    private text = ''
    show(_name: string, text: string) {
      this.isShowing = true
      this.text = text
    }
    hide() {
      this.isShowing = false
    }
    isTyping() {
      return false
    }
    skipTypewriter() {}
    nextPage() {
      return false
    }
    isJustShown() {
      return false
    }
    isAwaitingPage() {
      return false
    }
    getVisibleText() {
      return this.text
    }
    getBoxRect() {
      return { x: 0, y: 0, width: 0, height: 0 }
    }
    getPageInfo() {
      return { page: 0, pages: 0 }
    }
    getMsPerChar() {
      return 30
    }
    setMsPerChar() {}
    setBoxHeight() {}
    setFontSize() {}
    redraw() {}
    dispose() {}
  }
  return { DialogBox }
})

vi.mock('../game/BattleScreen', async () => {
  const { Container } = await import('pixi.js')
  class BattleScreen extends Container {
    constructor(
      _engine: unknown,
      _w: number,
      _h: number,
      opts: { onClose: (outcome: string, result: unknown) => void }
    ) {
      super()
      h.battles.push(opts)
    }
    tick() {}
  }
  return { BattleScreen }
})

const BASE = 'http://test/'
const frames = ['h-walk-1.png', 'h-walk-2.png', 'h-walk-3.png']
const walk = { up: frames, down: frames, left: frames, right: frames }
/** 画像の偽物。URL ごとの中身: マスクは白一色か、x >= 500 が橙 */
interface Bmp {
  url: string
  width: number
  height: number
}
let script = ''
let failing: string[] = []

beforeEach(() => {
  h.ticker = null
  h.battles = []
  failing = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (url: string) => {
    if (failing.some((f) => url.includes(f))) return { ok: false, status: 404 }
    return { ok: true, status: 200, blob: async () => ({ url }), text: async () => script }
  })
  vi.stubGlobal('createImageBitmap', async ({ url }: { url: string }): Promise<Bmp> => {
    const sprite = url.includes('walk')
    return { url, width: sprite ? 32 : 1000, height: sprite ? 64 : 600 }
  })
  let drawn = ''
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        drawImage: (b: Bmp) => {
          drawn = b.url
        },
        clearRect: () => {},
        putImageData: () => {},
        createImageData: (w: number, height: number) => ({
          data: new Uint8ClampedArray(w * height * 4),
        }),
        getImageData: (_x: number, _y: number, w: number, height: number) => {
          const data = new Uint8ClampedArray(w * height * 4).fill(255)
          if (drawn.includes('orange'))
            for (let y = 0; y < height; y++)
              for (let x = 500; x < w; x++) data.set([255, 157, 0, 255], (y * w + x) * 4)
          return { data }
        },
      }) as unknown as never
  )
})

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

interface Item {
  id: string
  count: number
}
interface Opts {
  menu?: { items?: Item[] }
  onClose: (outcome: string, result: unknown) => void
}
interface Api {
  inventory(): Record<string, number>
  saveRpg(slot: number): boolean
}
const field = () => (window as unknown as { field: Api }).field
const opts = (i: number) => h.battles[i] as unknown as Opts
const listed = (i: number) => opts(i).menu!.items!.map((x) => [x.id, x.count])

// 起動ごとに作り直す（破棄した前の回の受け口が残らないように）
let forceBattle = document.createElement('button')

async function start(search = ''): Promise<void> {
  forceBattle = document.createElement('button')
  script = ''
  const parsed = parseConfig(
    {
      startScene: 'a',
      start: { x: 100, y: 300 },
      player: { sprites: walk },
      party: [{ id: 'hero', name: 'カコ', hp: 10, mp: 0, atk: 1, def: 1, agi: 1 }],
      items: [
        { id: 'potion', name: 'くすり', count: 1, effect: 'heal 1..1' },
        { id: 'bomb', name: 'ばくだん', count: 0, effect: 'heal 1..1' },
        { id: 'ether', name: 'みず', count: 2, effect: 'heal 1..1' },
      ],
      monsters: {
        s: { name: 'S', hp: 5, atk: 1, def: 1, agi: 1, exp: 0, gold: 0, sprite: 's.png' },
      },
      encounter: { stepDistance: 80, minSteps: 99999 },
      scenes: {
        a: { background: 'a.png', mask: 'a-mask.png', encounter: { rate: 0.001, groups: ['s'] } },
      },
    },
    BASE
  )
  if (!parsed.ok) throw new Error(parsed.error)
  const el = () => document.createElement('div')
  dispose = await startFieldGame({
    config: parsed.value,
    mount: el(),
    docKey: 'test',
    search,
    devToolbar: {
      debug: document.createElement('input'),
      forceBattle,
      flags: el(),
      emotions: el(),
      warps: el(),
    },
  })
}

async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !cond(); i++) {
    h.ticker!({ deltaMS: 50 })
    await new Promise((r) => setTimeout(r, 0))
  }
  expect(cond()).toBe(true)
}

/** 1 回目の戦闘で くすり を使い切り、戦闘中にセーブして作り直す（使うと画面が候補の count を減らす） */
async function useUpAndResume(): Promise<void> {
  await start()
  forceBattle.click()
  await until(() => h.battles.length === 1)
  opts(0).menu!.items![0].count = 0
  expect(field().saveRpg(0)).toBe(true)
  dispose!()
  dispose = undefined
  await start('?resume=0')
  await until(() => h.battles.length === 2)
}
const win = (items: { itemId: string; count: number }[] = []) => ({
  outcome: 'victory',
  exp: 0,
  gold: 0,
  loot: items,
  items,
})

beforeEach(() => localStorage.clear())

describe('戦闘の どうぐ (#1266)', () => {
  it('持っていない品は並ばず、戦闘後も所持数は残り、戦利品で増える', async () => {
    await start()
    forceBattle.click()
    await until(() => h.battles.length === 1)
    expect(listed(0)).toEqual([
      ['potion', 1],
      ['ether', 2],
    ])
    opts(0).onClose('victory', win([{ itemId: 'bomb', count: 1 }]))
    await until(() => field().inventory().bomb === 1)
    expect(field().inventory()).toEqual({ potion: 1, bomb: 1, ether: 2 })
  })

  it('戦闘中に使い切った品は、戦闘中セーブから再開してもグレー（×0）で残る', async () => {
    await useUpAndResume()
    expect(listed(1)).toEqual([
      ['potion', 0],
      ['ether', 2],
    ])
    expect(field().inventory()).toEqual({ potion: 0, bomb: 0, ether: 2 })
    // 再開した戦闘をもう一度セーブして再開しても残る
    expect(field().saveRpg(0)).toBe(true)
    dispose!()
    await start('?resume=0')
    await until(() => h.battles.length === 3)
    expect(listed(2)).toEqual(listed(1))
    opts(2).onClose('victory', win([{ itemId: 'bomb', count: 2 }]))
    await until(() => field().inventory().bomb === 2)
    expect(field().inventory()).toEqual({ potion: 0, bomb: 2, ether: 2 })
    // 次の戦闘には出ない
    forceBattle.click()
    await until(() => h.battles.length === 4)
    expect(listed(3)).toEqual([
      ['bomb', 2],
      ['ether', 2],
    ])
  })
})
