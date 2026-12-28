/**
 * ゲームのリポにある再開点セーブを `?save=<再開点ID>` で読む (#1265)。
 * 取得（IO）は呼び出し側が `read` で渡し、復元は `fieldResume.ts` の `?resume=` と同じ検証・適用に乗せる。
 * localStorage のセーブスロットは読み書きしない。
 */
import type { SaveSlotData } from '../game/SaveManager'

/** 再開点 ID に使える文字（パス区切り・`..`・クエリの区切りを通さない） */
const REPO_SAVE_ID = /^[A-Za-z0-9_-]{1,64}$/

export interface RepoSave {
  id: string
  /** 読めなかったときは null（理由は `error`） */
  data: SaveSlotData | null
  error?: string
}

/**
 * リポ内の再開点セーブのパス。言語の脚本置き場所の 1 つ上の `saves/`（`play/ja` なら `play/saves/`）。
 * 再開点は言語に依らないので、呼び出し側は fallbackLang の置き場所を渡す
 */
export function repoSavePath(scriptsDir: string | null, id: string): string {
  const parent = scriptsDir?.split('/').slice(0, -1).join('/') ?? ''
  return `${parent ? `${parent}/` : ''}saves/${id}.save.json`
}

/** `?save=` が無ければ null。不正な ID・取得失敗・壊れた JSON は `error` を持つ値（例外は投げない） */
export async function loadRepoSave(
  search: string,
  read: (id: string) => Promise<string>
): Promise<RepoSave | null> {
  const id = new URLSearchParams(search).get('save')
  if (id === null) return null
  const fail = (error: string): RepoSave => ({ id, data: null, error })
  if (!REPO_SAVE_ID.test(id))
    return fail(`?save=${id} は不正です（英数字・_・- の再開点 ID を指定してください）`)
  let text: string
  try {
    text = await read(id)
  } catch (e) {
    if ((e as { status?: unknown } | null)?.status === 404)
      return fail(`再開点（${id}）がありません`)
    return fail(`再開点（${id}）を取得できません: ${e instanceof Error ? e.message : String(e)}`)
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return fail(`再開点（${id}）が壊れています（JSON ではありません）`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    return fail(`再開点（${id}）が壊れています（セーブの形ではありません）`)
  return { id, data: data as SaveSlotData }
}
