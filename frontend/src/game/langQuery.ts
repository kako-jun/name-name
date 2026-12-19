/**
 * URL クエリによる脚本言語の指定 (#1247)。
 *
 * `?lang=en` を `PlayerScreen` / `EditorScreen` が読み、worker の scripts listing に渡す。
 * 未指定のときは何も送らない（= worker 側がプロジェクトの `fallbackLang` を既定にする）。
 * ブラウザ言語の自動判定はしない。宣言に無い言語の扱い（fallbackLang への読み替え）は worker が決める。
 *
 * 副作用なし・DOM 非依存の純粋関数。
 */

/**
 * URL の query string から `lang` パラメータを取り出す。
 *
 * @param search `window.location.search`（先頭 `?` の有無どちらも可）
 * @returns 言語コード文字列。未指定/空文字なら null
 */
export function parseLangQuery(search: string): string | null {
  const lang = new URLSearchParams(search).get('lang')
  return lang !== null && lang.trim() !== '' ? lang.trim() : null
}

/** listProjects の 1 件が持つ脚本置き場所の宣言（ProjectInfo の一部） */
export interface ScriptsDeclaration {
  scriptsDirs?: Record<string, string>
  fallbackLang?: string
}

/**
 * 実際に使う言語を決める。`?lang=` が宣言済みの言語ならそれ、そうでなければ `fallbackLang`
 * （worker の解決規則と同じ）。プロジェクト情報が無い・宣言が無いときは null。
 */
export function resolveProjectLang(
  project: ScriptsDeclaration | null | undefined,
  requested: string | null
): string | null {
  const dirs = project?.scriptsDirs
  const fallback = project?.fallbackLang
  if (!dirs || !fallback) return null
  if (requested && Object.prototype.hasOwnProperty.call(dirs, requested)) return requested
  return fallback
}

/** 言語の脚本置き場所（前後の `/` を除いたリポ相対パス）。宣言が無ければ null */
export function scriptsDirFor(
  project: ScriptsDeclaration | null | undefined,
  lang: string | null
): string | null {
  if (!lang) return null
  const dir = project?.scriptsDirs?.[lang]
  return dir ? dir.replace(/^\/+|\/+$/g, '') : null
}

/**
 * その言語の本文にラテン文字系のテキスト規則を使うか (#1255)。
 *
 * ラテン規則 = 折り返しは単語境界（空白）優先（`wordwrap` の `wordBreak`）、文分割は
 * ピリオド `.` も文末に数える（`splitIntoSentences` の `latin`）。`ja` と未指定
 * （null/undefined）は日本語規則 = 従来動作。en など ja 以外の宣言言語はラテン規則。
 * 判定は脚本言語に対してのみ行い、本文の内容では判定しない（混植でも脚本言語に従う）。
 */
export function usesLatinTextRules(lang: string | null | undefined): boolean {
  return typeof lang === 'string' && lang !== '' && lang !== 'ja'
}

/** 言語コードを主サブタグへ正規化する（小文字化し `-`/`_` 以降を落とす）。空なら null */
function primaryLangSubtag(lang: string | null | undefined): string | null {
  if (typeof lang !== 'string') return null
  const primary = lang.trim().toLowerCase().split(/[-_]/)[0]
  return primary !== '' ? primary : null
}

/**
 * intermission.md の取得候補（`assets/` 相対パス）を優先順に返す (#1258)。
 *
 * 脚本言語がプロジェクトの `fallbackLang` と異なるときは言語別ファイル
 * `scripts/intermission.{lang}.md` を先に試し、無ければ共通の `scripts/intermission.md`
 * に落ちる。言語が未確定（null/空）または fallback と同一のときは共通版のみ。
 * 比較は両側とも主サブタグへ正規化して行う。`fallbackLang` が null/空のときの
 * 既定は `'ja'`（プロジェクト宣言の慣例）。
 */
export function intermissionCandidatePaths(
  lang: string | null | undefined,
  fallbackLang: string | null | undefined
): string[] {
  const primary = primaryLangSubtag(lang)
  const fallback = primaryLangSubtag(fallbackLang) ?? 'ja'
  if (primary === null || primary === fallback) return ['scripts/intermission.md']
  return [`scripts/intermission.${primary}.md`, 'scripts/intermission.md']
}
