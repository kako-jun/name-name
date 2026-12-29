/**
 * 一枚絵フィールドのイベントの分岐 (#1069) を `startFieldGame` ごと起動して確かめる。
 * 偽物は `startFieldGame.party.test.ts` と同じ（描画器・会話窓・画像の読み込み）。脚本は実パーサで読む。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseConfig } from './config'
import { startFieldGame } from './startFieldGame'
import { ChoiceOverlay } from '../game/ChoiceOverlay'
import { AudioManager } from '../game/AudioManager'

const h = vi.hoisted(() => ({
  ticker: null as null | ((t: { deltaMS: number }) => void),
  stage: null as null | { children: unknown[] },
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
    async init() {
      h.stage = this.stage
    }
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

const BASE = 'http://test/'
/** 画像の偽物。URL ごとの中身: マスクは白一色か、x >= 500 が橙 */
interface Bmp {
  url: string
  width: number
  height: number
}
let script = ''

beforeEach(() => {
  h.ticker = null
  // jsdom に無い音の出力だけ止める
  vi.spyOn(AudioManager.prototype, 'ensureContext').mockImplementation(() => {})
  vi.spyOn(AudioManager.prototype, 'playSelectTone').mockImplementation(() => {})
  h.stage = null
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (url: string) => {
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
        measureText: (t: string) => ({ width: t.length * 10 }),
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

interface FieldApi {
  state(): {
    pos: { x: number; y: number }
    warping: boolean
    eventActive: boolean
    flags: Record<string, boolean>
    party: { id: string }[]
    dialog: { showing: boolean; text: string }
  }
  saveRpg(slot: number): boolean
  warp(id: string): boolean
}
const field = () => (window as unknown as { field: FieldApi }).field
const state = () => field().state()
const choosing = () => h.stage!.children.some((c) => c instanceof ChoiceOverlay)

async function frame(n = 1): Promise<void> {
  for (let i = 0; i < n; i++) {
    h.ticker!({ deltaMS: 50 })
    await new Promise((r) => setTimeout(r, 0))
  }
}
async function until(cond: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (cond()) return
    await frame()
  }
  throw new Error(`条件が成り立ちません: ${label} ${JSON.stringify(state())}`)
}
const key = (code: string, type = 'keydown') =>
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }))

const frames = (n: string) => [`${n}-walk-1.png`, `${n}-walk-2.png`, `${n}-walk-3.png`]
const walk4 = (n: string) => ({
  up: frames(n),
  down: frames(n),
  left: frames(n),
  right: frames(n),
})

type Raw = Record<string, unknown>
async function start(md: string, scene: Raw, over: Raw = {}, search = ''): Promise<void> {
  script = `---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: s\n\n${md}\n`
  const parsed = parseConfig(
    {
      startScene: 'a',
      start: { x: 100, y: 300 },
      player: { sprites: walk4('hero') },
      party: [
        { id: 'hero', name: 'カコ', hp: 10, mp: 0, atk: 1, def: 1, agi: 1 },
        {
          id: 'mina',
          name: 'ミナ',
          hp: 10,
          mp: 0,
          atk: 1,
          def: 1,
          agi: 1,
          walk: { sprites: walk4('mina') },
        },
      ],
      scriptUrl: 'story.md',
      scenes: { a: { background: 'a.png', mask: 'a-mask.png', ...scene } },
      ...over,
    },
    BASE
  )
  if (!parsed.ok) throw new Error(parsed.error)
  dispose = await startFieldGame({
    config: parsed.value,
    mount: document.createElement('div'),
    docKey: 'test',
    search,
  })
}

const auto = (event: string) => ({ triggers: [{ auto: true, event, once: true }] })
const ev = (name: string, ...lines: string[]) =>
  `[イベント ${name}]\n${lines.join('\n')}\n[/イベント]`

describe('一枚絵フィールドのフラグ', () => {
  it('設定の flags に無い脚本のフラグを立てられ、[条件:] が見る', async () => {
    await start(
      ev('a', '[フラグ: 見た = true]', '[条件: 見た]', '> 見たあと', '[/条件]'),
      auto('a')
    )
    await until(() => state().dialog.showing, '台詞')
    expect(state().dialog.text).toBe('見たあと')
    expect(state().flags['見た']).toBe(true)
  })

  it('フラグはセーブして再開しても残る', async () => {
    const md = ev('a', '[フラグ: 見た = true]')
    await start(md, auto('a'))
    await until(() => state().flags['見た'] === true, '立つ')
    expect(field().saveRpg(0)).toBe(true)
    dispose!()
    dispose = undefined
    // 立てるイベントの無い状態で再開する
    await start(ev('a', '[条件: 見た]', '> x', '[/条件]'), {}, {}, '?resume=0')
    expect(state().flags['見た']).toBe(true)
  })

  it('[フラグ:] だけの NPC イベントも実行する（固定の line にしない）', async () => {
    await start(
      ev('n', '[フラグ: 話した = true]'),
      {
        npcs: [
          { id: 'n', name: 'n', x: 140, y: 300, sprite: 'n-walk.png', line: '固定', scene: 'n' },
        ],
      },
      { startFacing: 'right' }
    )
    await frame()
    key('Enter')
    await frame(2)
    expect(state().flags['話した']).toBe(true)
    expect(state().dialog.showing).toBe(false)
  })
})

describe('一枚絵フィールドの選択肢', () => {
  it('選択中の Z は決定で、歩行も会話送りもしない', async () => {
    const md = [ev('a', '> 前', '[選択]', '- 行く → 先', '[/選択]'), ev('先', '> 行き先')].join(
      '\n\n'
    )
    await start(md, auto('a'))
    await until(() => state().dialog.text === '前', '前')
    key('Enter')
    await until(choosing, '選択肢')
    const pos = state().pos
    key('ArrowRight')
    await frame(5)
    key('ArrowRight', 'keyup')
    expect(state().pos).toEqual(pos)
    expect(choosing()).toBe(true)
    key('KeyZ')
    await frame(2)
    expect(choosing()).toBe(false)
    expect(state().dialog).toMatchObject({ showing: true, text: '行き先' })
  })
})

describe('暗転が明ける前の [仲間配置:]', () => {
  it('先頭の [フラグ:] [条件:] を越えて、明ける前に置く', async () => {
    const b = ev(
      'b始',
      '[フラグ: 来た = true]',
      '[条件: 来た]',
      '[仲間配置: ミナ → @600,300]',
      '[/条件]',
      '> 着いた'
    )
    await start(
      b,
      {},
      {
        scenes: {
          a: { background: 'a.png', mask: 'a-mask.png' },
          b: { background: 'b.png', mask: 'b-mask.png', ...auto('b始') },
        },
        warps: { w: { to: 'b', at: { x: 300, y: 300 } } },
      }
    )
    expect(field().warp('w')).toBe(true)
    await until(() => state().party.length > 0 || !state().warping, '配置')
    expect(state().warping).toBe(true)
    expect(state().party.map((p) => p.id)).toEqual(['mina'])
  })
})
