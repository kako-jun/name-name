import { describe, it, expect, vi } from 'vitest'
import { installChunkRecovery } from './chunkRecovery'
import notFoundPage from '../../public/assets/404.html?raw'

const ORIGIN = 'https://example.test'

function setup({ storageThrows = false } = {}) {
  const store = new Map<string, string>()
  const target = new EventTarget()
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(''))
  const win = Object.assign(target, {
    location: { origin: ORIGIN },
    performance: {
      getEntriesByType: () => [
        { name: `${ORIGIN}/assets/index-a.js` },
        { name: `${ORIGIN}/api/projects` },
      ],
    },
    sessionStorage: {
      getItem: (k: string) => {
        if (storageThrows) throw new Error('blocked')
        return store.get(k) ?? null
      },
      setItem: (k: string, v: string) => store.set(k, v),
    },
    fetch,
    setTimeout: globalThis.setTimeout.bind(globalThis),
  }) as unknown as Window
  const reload = vi.fn()
  const fail = () => {
    const payload = new Error(
      `Failed to fetch dynamically imported module: ${ORIGIN}/assets/lazy-b.js`
    )
    target.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }))
  }
  return { env: { win, reload }, fetch, reload, fail }
}

describe('installChunkRecovery (#1302)', () => {
  it('/assets/ をキャッシュを飛ばして取り直してから、1回だけ読み直す', async () => {
    const { env, fetch, reload, fail } = setup()
    installChunkRecovery(env)
    fail()
    fail()
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(fetch.mock.calls).toEqual([
      [`${ORIGIN}/assets/index-a.js`, { cache: 'reload' }],
      [`${ORIGIN}/assets/lazy-b.js`, { cache: 'reload' }],
    ])
  })

  it('読み直した後 (同じタブ) にまた失敗しても、読み直さない', async () => {
    const { env, reload, fail } = setup()
    installChunkRecovery(env)
    fail()
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    installChunkRecovery(env)
    fail()
    await new Promise((r) => setTimeout(r, 10))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sessionStorage が使えなければ読み直さない', async () => {
    const { env, reload, fail } = setup({ storageThrows: true })
    installChunkRecovery(env)
    fail()
    await new Promise((r) => setTimeout(r, 10))
    expect(reload).not.toHaveBeenCalled()
  })

  it('/assets/ の 404.html がある (無いと Pages が HTML を 200 で返す)', () => {
    expect(notFoundPage).toContain('404')
  })
})
