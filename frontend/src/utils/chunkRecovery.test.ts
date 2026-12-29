import { afterEach, describe, it, expect, vi } from 'vitest'
import { installChunkRecovery } from './chunkRecovery'
import notFoundPage from '../../public/assets/404.html?raw'

const ORIGIN = 'https://example.test'

function setup({ storageThrows = false, onLine = true, hang = false, search = '' } = {}) {
  const store = new Map<string, string>()
  const fetch = vi.fn((_url: string, _init?: RequestInit) =>
    hang ? new Promise<Response>(() => {}) : Promise.resolve(new Response(''))
  )
  const reload = vi.fn()
  // 1回のページ読み込みぶん。store を共有して「読み直した後」を作る
  const load = (query = search) => {
    const win = Object.assign(new EventTarget(), {
      location: { origin: ORIGIN, pathname: '/play/x', search: query },
      navigator: { onLine },
      document: { querySelectorAll: () => [{ src: `${ORIGIN}/assets/index-a.js` }] },
      performance: { getEntriesByType: () => [{ name: `${ORIGIN}/api/projects` }] },
      sessionStorage: {
        getItem: (k: string) => {
          if (storageThrows) throw new Error('blocked')
          return store.get(k) ?? null
        },
        setItem: (k: string, v: string) => store.set(k, v),
      },
      fetch,
      setTimeout: (f: () => void, ms: number) => globalThis.setTimeout(f, ms),
    })
    installChunkRecovery(win as unknown as Window, reload)
    const fail = () => {
      const payload = new Error(
        `Failed to fetch dynamically imported module: ${ORIGIN}/assets/lazy-b.js`
      )
      win.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }))
    }
    // jsdom では target を差し替えられないので、読み込みに失敗した要素を持つイベントを作る
    const failElement = (element: object) => {
      const event = new Event('error')
      Object.defineProperty(event, 'target', { value: element })
      win.dispatchEvent(event)
    }
    return { fail, failElement }
  }
  return { load, fetch, reload }
}

const flush = () => vi.advanceTimersByTimeAsync(0)

describe('installChunkRecovery (#1302)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('/assets/ をキャッシュを飛ばして取り直してから、1回だけ読み直す', async () => {
    vi.useFakeTimers()
    const { load, fetch, reload } = setup()
    const page = load()
    page.fail()
    page.fail()
    await flush()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls).toEqual([
      [`${ORIGIN}/assets/lazy-b.js`, { cache: 'reload' }],
      [`${ORIGIN}/assets/index-a.js`, { cache: 'reload' }],
    ])
  })

  it('script・link の読み込み失敗でも読み直す。/assets/ 以外は無視する', async () => {
    vi.useFakeTimers()
    const { load, reload } = setup()
    const page = load()
    page.failElement({ src: 'https://other.test/assets/a.js' })
    page.failElement({ src: `${ORIGIN}/images/a.png` })
    await flush()
    expect(reload).not.toHaveBeenCalled()
    page.failElement({ href: `${ORIGIN}/assets/parser-a.js` })
    await flush()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('読み直した直後にまた失敗してもループせず、時間が経てばまた復帰する', async () => {
    vi.useFakeTimers()
    const { load, reload } = setup()
    load().fail()
    await flush()
    for (let i = 0; i < 5; i++) load().fail()
    await vi.advanceTimersByTimeAsync(4 * 60 * 1000)
    expect(reload).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60 * 1000)
    load().fail()
    await flush()
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('記録は検索文字列ごと (複数の iframe が互いに止めない)', async () => {
    vi.useFakeTimers()
    const { load, reload } = setup()
    load('?scene=1').fail()
    load('?scene=2').fail()
    await flush()
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('取り直しが終わらなくても、時間切れで読み直す', async () => {
    vi.useFakeTimers()
    const { load, reload } = setup({ hang: true })
    load().fail()
    await vi.advanceTimersByTimeAsync(4999)
    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['sessionStorage が使えない', { storageThrows: true }],
    ['オフライン', { onLine: false }],
  ])('%sときは何もしない', async (_name, options) => {
    vi.useFakeTimers()
    const { load, fetch, reload } = setup(options)
    load().fail()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('404.html は /assets/ の下だけに置く (直下に置くと SPA が壊れる)', () => {
    expect(notFoundPage).toContain('404')
    expect(Object.keys(import.meta.glob('../../public/404.html'))).toEqual([])
    expect(Object.keys(import.meta.glob('../../public/assets/404.html'))).toHaveLength(1)
  })
})
