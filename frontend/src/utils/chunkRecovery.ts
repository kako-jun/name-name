/// <reference lib="dom" />
/**
 * /assets/ の部品を読み込めなかったら、読み直して復帰する (#1302)。
 *
 * 入口の JS 自体が失敗しても動くように、vite.config.ts がこの関数を文字列にして
 * index.html / field.html の先頭へインラインで埋め込む。
 * そのため、関数の外にある値を参照しないこと (定数も中に置く)。
 */
export function installChunkRecovery(win: Window, reload: () => void) {
  // 直近この時間内に読み直していたら、もう読み直さない (ループ防止)
  const COOLDOWN_MS = 5 * 60 * 1000
  const REFETCH_TIMEOUT_MS = 5000
  const prefix = win.location.origin + '/assets/'

  const recover = (failedUrl: string) => {
    if (win.navigator.onLine === false) return // 通信が無いときは読み直しても直らない
    // 同じタブの iframe が互いの記録を使わないよう、ページごとに持つ
    const key = 'name-name:chunk-reloaded:' + win.location.pathname + win.location.search
    // 記録できない環境では、無限に読み直さないよう何もしない
    try {
      const last = Number(win.sessionStorage.getItem(key))
      if (last && Date.now() - last < COOLDOWN_MS) return
      win.sessionStorage.setItem(key, String(Date.now()))
    } catch {
      return
    }
    // 普通の再読み込みは、HTTP キャッシュに残った誤った応答 (JS の URL に HTML) を取り直さないので、
    // 先に cache: 'reload' で取得してキャッシュを上書きする
    const inDocument = Array.from(
      win.document.querySelectorAll('script[src], link[href]'),
      (el) => (el as HTMLScriptElement).src || (el as HTMLLinkElement).href
    )
    const loaded = win.performance.getEntriesByType('resource').map((e) => e.name)
    const urls = new Set([failedUrl, ...inDocument, ...loaded].filter((u) => u.startsWith(prefix)))
    const refetch = Promise.allSettled(
      Array.from(urls, async (u) => (await win.fetch(u, { cache: 'reload' })).arrayBuffer())
    )
    void Promise.race([refetch, new Promise((r) => win.setTimeout(r, REFETCH_TIMEOUT_MS))]).then(
      reload
    )
  }

  // 静的な読み込み (入口の script・modulepreload・CSS) の失敗。error は伝播しないので capture で拾う
  win.addEventListener(
    'error',
    (event) => {
      const el = event.target as { src?: string; href?: string } | null
      const url = el?.src || el?.href
      if (url && url.startsWith(prefix)) recover(url)
    },
    true
  )
  // 動的 import の失敗 (Vite が知らせる)
  win.addEventListener('vite:preloadError', (event) => {
    const error = (event as Event & { payload?: Error }).payload
    recover(/https?:\/\/\S+/.exec(String(error?.message))?.[0] ?? '')
  })
}
