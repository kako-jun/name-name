/**
 * name-name 自身の画面文言（UI 文字列）の辞書と取得 (#1251)。
 *
 * - 辞書は `ja.ts` と `en.ts`。対等に持ち、同じ `Messages` 型を満たす（キーの過不足は型エラーとテストで検出）。
 * - 言語は「実際に読み込んだエントリ脚本の言語」（`<html lang>` を決めている値と同じ）。`PlayerScreen` が決めて
 *   `NovelPlayer` → `NovelRenderer` へ渡す。ブラウザ言語の自動判定はしない。
 * - 辞書に無い言語（例 `fr`）や未訳キーは、渡された `fallbackLang` の語に倒す。それも無ければ `DEFAULT_UI_LANG`。
 * - 脚本由来の文字（本文・選択肢）はここに含めない（脚本が言語を持つ）。
 */
import { ja } from './ja'
import { en } from './en'

/** 辞書の形（キーと、関数なら引数・戻り値）。`ja.ts` の定義から導く。 */
export type Messages = {
  [K in keyof typeof ja]: (typeof ja)[K] extends (...args: infer A) => string
    ? (...args: A) => string
    : string
}

export type MessageKey = keyof Messages

/** 引数なし文言のキー */
type PlainKey = {
  [K in MessageKey]: Messages[K] extends string ? K : never
}[MessageKey]
/** 引数あり文言のキー */
type FnKey = Exclude<MessageKey, PlainKey>

export type UiLang = 'ja' | 'en'

export const DICTIONARIES: Record<UiLang, Messages> = { ja, en }

/** 辞書を持つ言語の一覧 */
export const UI_LANGS = Object.keys(DICTIONARIES) as UiLang[]

/** 辞書にも `fallbackLang` にも当たらないときの最終既定 */
export const DEFAULT_UI_LANG: UiLang = 'ja'

/**
 * 言語コードを辞書のある言語へ解決する。`en-US` のような地域つきは主言語（`en`）で引く。
 * 辞書に無ければ `fallbackLang`（同じ規則）、それも無ければ `DEFAULT_UI_LANG`。
 */
export function resolveUiLang(
  lang: string | null | undefined,
  fallbackLang?: string | null
): UiLang {
  for (const code of [lang, fallbackLang]) {
    if (!code) continue
    const primary = code.trim().toLowerCase().split(/[-_]/)[0]
    if (Object.prototype.hasOwnProperty.call(DICTIONARIES, primary)) return primary as UiLang
  }
  return DEFAULT_UI_LANG
}

export interface Translator {
  <K extends PlainKey>(key: K): string
  <K extends FnKey>(
    key: K,
    ...args: Parameters<Extract<Messages[K], (...a: never[]) => string>>
  ): string
}

/**
 * 翻訳関数を作る。キー単位で「`lang` の辞書 → `fallbackLang` の辞書 → `DEFAULT_UI_LANG` の辞書」の順に引く
 * （型上は全辞書が全キーを持つが、未訳キーを許す辞書を足してもこの順で倒れる）。`dictionaries` はテスト用の差し替え。
 */
export function createTranslator(
  lang: string | null | undefined,
  fallbackLang?: string | null,
  dictionaries: Record<string, Partial<Messages>> = DICTIONARIES
): Translator {
  const chain: Partial<Messages>[] = []
  for (const code of [lang, fallbackLang, DEFAULT_UI_LANG]) {
    if (!code) continue
    const primary = code.trim().toLowerCase().split(/[-_]/)[0]
    const d = Object.prototype.hasOwnProperty.call(dictionaries, primary)
      ? dictionaries[primary]
      : undefined
    if (d && !chain.includes(d)) chain.push(d)
  }
  const t = (key: MessageKey, ...args: unknown[]): string => {
    for (const d of chain) {
      const v = d[key] as unknown
      if (v === undefined) continue
      return typeof v === 'function' ? (v as (...a: unknown[]) => string)(...args) : (v as string)
    }
    return key
  }
  return t as Translator
}
