/**
 * チャンクの動的 import に失敗したら、1回だけ読み直して復帰する (#1302)。
 *
 * デプロイの前後は、ページが参照するハッシュ付きファイルが一時的に (または恒久的に) 取れないことがある。
 * Vite は動的 import の失敗を `vite:preloadError` で知らせる。
 */
const RELOADED_KEY = 'name-name:chunk-reloaded'
const REFETCH_TIMEOUT_MS = 5000

interface RecoveryEnv {
  win: Window
  reload: () => void
}

/** 失敗した可能性のある /assets/ の URL (読み込み済みの一覧と、エラー文に含まれる URL) */
function assetUrls(win: Window, error: unknown): string[] {
  const prefix = `${win.location.origin}/assets/`
  const loaded = win.performance?.getEntriesByType?.('resource').map((e) => e.name) ?? []
  const inMessage = String((error as Error | undefined)?.message ?? '').match(/https?:\/\/\S+/g)
  return [...new Set([...loaded, ...(inMessage ?? [])])].filter((u) => u.startsWith(prefix))
}

/**
 * 普通の再読み込みは、HTTP キャッシュに残った部品の誤った応答 (JS の URL に HTML) を取り直さないので、
 * 先に `cache: 'reload'` で取得してキャッシュを上書きしてから読み直す。
 */
async function refreshThenReload(env: RecoveryEnv, urls: string[]) {
  const refetch = Promise.allSettled(
    urls.map(async (u) => (await env.win.fetch(u, { cache: 'reload' })).arrayBuffer())
  )
  await Promise.race([refetch, new Promise((r) => env.win.setTimeout(r, REFETCH_TIMEOUT_MS))])
  env.reload()
}

export function installChunkRecovery(
  env: RecoveryEnv = { win: window, reload: () => window.location.reload() }
) {
  env.win.addEventListener('vite:preloadError', (event) => {
    // タブにつき1回だけ。記録できない環境では、無限に読み直さないよう何もしない
    try {
      if (env.win.sessionStorage.getItem(RELOADED_KEY)) return
      env.win.sessionStorage.setItem(RELOADED_KEY, '1')
    } catch {
      return
    }
    const error = (event as Event & { payload?: unknown }).payload
    void refreshThenReload(env, assetUrls(env.win, error))
  })
}
