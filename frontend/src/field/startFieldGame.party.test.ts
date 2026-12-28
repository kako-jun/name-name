/**
 * `startFieldGame` を実際に起動して、イベントの仲間 (#1269) の配線を確かめる。
 * 描画器（Application）・会話窓・戦闘画面・画像の読み込みだけを偽物にし、脚本は実パーサで読む。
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

interface Actor {
  id: string
  x: number
  y: number
}
interface FieldApi {
  state(): {
    sceneId: string
    pos: { x: number; y: number }
    warping: boolean
    eventActive: boolean
    party: Actor[]
    dialog: { showing: boolean; text: string }
    companion: { visible: boolean }
  }
  warp(id: string): boolean
  showEmotion(target: string, kind: string): boolean
  emotions(): Record<string, unknown>
}
const field = () => (window as unknown as { field: FieldApi }).field
const state = () => field().state()
const out = () =>
  state()
    .party.map((a) => a.id)
    .sort()

/** 1 フレーム進め、待ちの解決（then の連鎖・画像の読み込み）を流す */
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
const pressEnter = async () => {
  key('Enter')
  await frame()
}

const frames = (n: string) => [`${n}-walk-1.png`, `${n}-walk-2.png`, `${n}-walk-3.png`]
const walk4 = (n: string) => ({
  up: frames(n),
  down: frames(n),
  left: frames(n),
  right: frames(n),
})
const member = (id: string, name: string, extra: object = {}) => ({
  id,
  name,
  hp: 10,
  mp: 0,
  atk: 1,
  def: 1,
  agi: 1,
  walk: { sprites: walk4(id) },
  ...extra,
})

type Raw = Record<string, unknown>
async function start(md: string, over: Raw = {}): Promise<void> {
  script = `---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: s\n\n${md}\n`
  const parsed = parseConfig(
    {
      startScene: 'a',
      start: { x: 100, y: 300 },
      player: { sprites: walk4('hero') },
      party: [member('hero', 'カコ'), member('mina', 'ミナ'), member('tao', 'タオ')],
      scriptUrl: 'story.md',
      emotions: { '!': { image: 'e.png' } },
      scenes: {
        a: { background: 'a.png', mask: 'a-mask.png' },
        b: { background: 'b.png', mask: 'b-mask.png' },
      },
      ...over,
    },
    BASE
  )
  if (!parsed.ok) throw new Error(parsed.error)
  dispose = await startFieldGame({
    config: parsed.value,
    mount: document.createElement('div'),
    docKey: 'test',
    search: '',
  })
}

const scenes = (a: Raw = {}, b: Raw = {}) => ({
  a: { background: 'a.png', mask: 'a-mask.png', ...a },
  b: { background: 'b.png', mask: 'b-mask.png', ...b },
})
const auto = (event: string) => ({ triggers: [{ auto: true, event, once: true }] })
const ev = (name: string, ...lines: string[]) =>
  `[イベント ${name}]\n${lines.join('\n')}\n[/イベント]`
const say = (text: string) => `> ${text}`

describe('暗転が明ける前の [仲間配置:]', () => {
  const placed = ev('b始', '[仲間配置: ミナ → @600,300]', say('着いた'))

  it('作品の最初の場面の auto', async () => {
    await start(placed, { scenes: scenes(auto('b始')) })
    expect(out()).toEqual(['mina'])
  })

  it('ワープ', async () => {
    await start(placed, {
      scenes: scenes({}, auto('b始')),
      warps: { w: { to: 'b', at: { x: 300, y: 300 } } },
    })
    expect(field().warp('w')).toBe(true)
    await until(() => state().sceneId === 'b', 'b へ')
    expect(state().warping).toBe(true)
    expect(out()).toEqual(['mina'])
  })

  it('端のリンク', async () => {
    await start(placed, {
      start: { x: 990, y: 300 },
      scenes: scenes({ links: [{ edge: 'right', range: [0, 600], to: 'b' }] }, auto('b始')),
    })
    key('ArrowRight')
    await until(() => state().sceneId === 'b', 'b へ')
    key('ArrowRight', 'keyup')
    expect(state().eventActive).toBe(false)
    expect(out()).toEqual(['mina'])
  })

  it('脚本の [場面移動:] の直後', async () => {
    const a = ev('a', '[場面移動: b @300,300]', '[仲間配置: タオ → @600,300]', say('ここ'))
    await start(a, { scenes: scenes(auto('a')) })
    await until(() => state().sceneId === 'b', 'b へ')
    expect(state().warping).toBe(true)
    expect(out()).toEqual(['tao'])
  })

  it('[場面移動:] の移った先の auto。前のイベントの終わりで消さない', async () => {
    const a = ev(
      'a',
      '[場面移動: b @300,300]',
      '[仲間移動: タオ → @400,300]',
      say('前のイベントの続き')
    )
    await start([a, placed].join('\n\n'), { scenes: scenes(auto('a'), auto('b始')) })
    await until(() => state().sceneId === 'b', 'b へ')
    expect(state().warping).toBe(true)
    expect(out()).toEqual(['mina'])
    await until(() => state().dialog.text === '前のイベントの続き', '続き')
    expect(out()).toEqual(['mina', 'tao'])
    await pressEnter()
    await until(() => state().dialog.showing && state().dialog.text === '着いた', 'b のイベント')
    expect(out()).toEqual(['mina'])
    await pressEnter()
    await until(() => !state().eventActive, '終わり')
    expect(out()).toEqual([])
  })

  it('先に置かれた仲間を移動元が [仲間移動] すると、主人公に重なった位置から歩く', async () => {
    const a = ev(
      'a',
      '[場面移動: b @300,300]',
      say('間'),
      '[仲間移動: ミナ → @300,500]',
      say('歩いた')
    )
    await start([a, placed].join('\n\n'), { scenes: scenes(auto('a'), auto('b始')) })
    await until(() => state().dialog.text === '間', '間')
    expect(state().party).toMatchObject([{ id: 'mina', x: 600 }])
    await pressEnter()
    expect(state().party[0].x).toBe(300)
    await until(() => state().dialog.text === '歩いた', '歩いた')
    await pressEnter()
    await until(() => state().dialog.text === '着いた', 'b')
    expect(state().party).toMatchObject([{ id: 'mina', x: 600, y: 300 }])
  })

  it('次の auto の配置と主人公は、前のイベントの合流が終わってから置く', async () => {
    const a = ev('a', '[場面移動: b @300,300]', '[仲間移動: タオ → @300,500]', say('前'))
    const b = ev('b始', '[仲間配置: ミナ → @600,300、主人公 → @800,300]', say('着いた'))
    await start([a, b].join('\n\n'), { scenes: scenes(auto('a'), auto('b始')) })
    await until(() => state().dialog.text === '前', '前')
    await pressEnter()
    await frame(2)
    expect(out()).toEqual(['mina', 'tao'])
    expect(state().pos).toEqual({ x: 300, y: 300 })
    await until(() => state().dialog.showing && state().dialog.text === '着いた', 'b')
    expect(out()).toEqual(['mina'])
    expect(state().pos).toEqual({ x: 800, y: 300 })
  })

  it('移った先の auto の配置より、移動元の直後の配置が先に効く', async () => {
    const a = ev('a', '[場面移動: b @300,300]', '[仲間配置: ミナ → @200,200]', say('元'))
    await start([a, placed].join('\n\n'), { scenes: scenes(auto('a'), auto('b始')) })
    await until(() => state().dialog.text === '元', '元')
    expect(state().party).toMatchObject([{ id: 'mina', x: 200 }])
    await pressEnter()
    await until(() => state().dialog.text === '着いた', 'b')
    expect(state().party).toMatchObject([{ id: 'mina', x: 600 }])
  })

  it('場面移動が中止されたら、直後の [仲間配置:] は元の場面に置かない', async () => {
    failing = ['b.png']
    const a = ev('a', '[場面移動: b @300,300]', '[仲間配置: タオ → @600,300]', say('残り'))
    await start(a, { scenes: scenes(auto('a')) })
    await until(() => state().dialog.text === '残り', '残り')
    expect(state().sceneId).toBe('a')
    expect(out()).toEqual([])
  })

  it('@x,y の無い場面移動（移動しない）でも置かない', async () => {
    const a = ev('a', '[場面移動: b]', '[仲間配置: タオ → @600,300]', say('残り'))
    await start(a, { scenes: scenes(auto('a')) })
    await until(() => state().dialog.text === '残り', '残り')
    expect(out()).toEqual([])
  })
})

describe('イベントの終わりと吹き出し', () => {
  it('主人公を動かした先の踏み込みトリガーは起こさない', async () => {
    const a = ev('a', '[仲間移動: 主人公 → @300,300]')
    const b = ev('b', say('起きてはいけない'))
    await start([a, b].join('\n\n'), {
      scenes: scenes({
        triggers: [
          { auto: true, event: 'a', once: true },
          { x: 300, y: 300, radius: 30, event: 'b' },
        ],
      }),
    })
    await until(() => !state().eventActive && state().pos.x === 300, '移動')
    await frame(10)
    expect(state().eventActive).toBe(false)
    expect(state().dialog.showing).toBe(false)
  })

  it('仲間の吹き出しは出ている間だけ', async () => {
    const a = ev('a', '[仲間移動: ミナ → @200,300]', '[感情: mina, !]', say('x'))
    await start(a, { scenes: scenes(auto('a')) })
    expect(field().showEmotion('member:mina', '!')).toBe(false)
    await until(() => state().dialog.showing, '台詞')
    expect(Object.keys(field().emotions())).toEqual(['member:mina'])
    expect(field().showEmotion('member:tao', '!')).toBe(false)
    await pressEnter()
    await until(() => !state().eventActive, '終わり')
    expect(field().showEmotion('member:mina', '!')).toBe(false)
  })

  it('操作キャラと同じ名前の NPC がいれば、[感情:] は NPC に出る', async () => {
    const a = ev('a', '[感情: カコ, !]', say('x'))
    await start(a, {
      scenes: scenes({
        ...auto('a'),
        npcs: [{ id: 'n', name: 'カコ', x: 700, y: 300, sprite: 'n-walk.png', line: 'y' }],
      }),
    })
    await until(() => state().dialog.showing, '台詞')
    expect(Object.keys(field().emotions())).toEqual(['npc:n'])
  })

  it('歩行絵を読めない仲間だけを飛ばす', async () => {
    failing = ['mina-walk']
    const a = ev('a', '[仲間移動: ミナ → @200,300、タオ → @300,300]', say('x'))
    await start(a, { scenes: scenes(auto('a')) })
    await until(() => state().dialog.showing, '台詞')
    expect(out()).toEqual(['tao'])
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('仲間 ミナ の歩行絵'))
  })

  it('仲間が出たまま戦闘に負けて 次= へ分岐しても、仲間は残り、分岐先の終わりで戻る', async () => {
    const md = [
      '[戦闘 g]\n敵: slime\n敗北時: 次=負け\n[/戦闘]',
      ev('a', '[仲間移動: ミナ → @600,300]', '[戦闘: g]', say('勝った')),
      ev('負け', say('負けた')),
    ].join('\n\n')
    await start(md, {
      scenes: scenes(auto('a')),
      monsters: { slime: { name: 'スライム', hp: 10 } },
      battle: { transition: 'none' },
    })
    await until(() => h.battles.length === 1, '戦闘')
    h.battles[0].onClose('defeat', {
      gold: 0,
      exp: 0,
      items: [],
      script: { next: '負け', flags: [] },
    })
    await until(() => state().dialog.text === '負けた', '分岐')
    expect(out()).toEqual(['mina'])
    await pressEnter()
    await until(() => !state().eventActive, '終わり')
    expect(out()).toEqual([])
  })

  it('召喚の演出の知らせで、召喚獣の効果音を鳴らす (#1239)', async () => {
    const played: string[] = []
    vi.stubGlobal(
      'Audio',
      class {
        volume = 1
        constructor(private url: string) {}
        play() {
          played.push(this.url)
          return Promise.resolve()
        }
      }
    )
    const md = ['[戦闘 g]\n敵: slime\n[/戦闘]', ev('a', '[戦闘: g]')].join('\n\n')
    await start(md, {
      scenes: scenes(auto('a')),
      monsters: { slime: { name: 'スライム', hp: 10 } },
      battle: { transition: 'none' },
    })
    await until(() => h.battles.length === 1, '戦闘')
    h.battles[0].onSummonCue?.({ id: 'tiger', name: 'とら', se: 'http://test/roar.ogg' })
    expect(played).toContain('http://test/roar.ogg')
  })

  it('仲間が出たまま 次= の無い戦闘に負けると、仲間は残ってイベントが続き、終わりで戻る', async () => {
    const md = [
      '[戦闘 g]\n敵: slime\n[/戦闘]',
      ev('a', '[仲間移動: ミナ → @600,300]', '[戦闘: g]', say('続き')),
    ].join('\n\n')
    await start(md, {
      scenes: scenes(auto('a')),
      monsters: { slime: { name: 'スライム', hp: 10 } },
      battle: { transition: 'none' },
    })
    await until(() => h.battles.length === 1, '戦闘')
    h.battles[0].onClose('defeat', { gold: 0, exp: 0, items: [] })
    await until(() => state().dialog.text === '続き', '続き')
    expect(out()).toEqual(['mina'])
    await pressEnter()
    await until(() => !state().eventActive, '終わり')
    expect(out()).toEqual([])
  })
})

describe('条件付き通行と同行者', () => {
  const assist = (over: Raw = {}) => ({
    flags: { on: true },
    assist: { requires: 'on', fadeMs: 0 },
    scenes: scenes({ mask: 'orange-mask.png', ...over }),
  })

  it('主人公の行き先は、通れる状態の橙なら橙のまま', async () => {
    const a = ev('a', '[仲間移動: 主人公 → @700,300]')
    await start(a, assist(auto('a')))
    await until(() => !state().eventActive && state().pos.x !== 100, '移動')
    expect(state().pos).toEqual({ x: 700, y: 300 })
  })

  it('同行者と同じ人が仲間で出ている間は、同行者を出さない', async () => {
    const a = ev('a', '[仲間移動: ミナ → @300,300]', say('x'))
    await start(a, {
      ...assist({ triggers: [{ x: 560, y: 300, radius: 20, event: 'a' }] }),
      start: { x: 520, y: 300 },
      companion: { sprites: walk4('comp'), name: 'ミナ' },
    })
    key('ArrowRight')
    await until(() => state().eventActive, 'イベント')
    key('ArrowRight', 'keyup')
    await until(() => state().dialog.showing, '台詞')
    expect(out()).toEqual(['mina'])
    expect(state().companion.visible).toBe(false)
    await pressEnter()
    await until(() => !state().eventActive, '終わり')
    await frame()
    expect(state().companion.visible).toBe(true)
  })
})
