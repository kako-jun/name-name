import { useMemo } from 'react'
import { createTranslator, type Translator } from './index'

/**
 * React 側で UI 言語から翻訳関数を得る (#1251)。`lang`・`fallbackLang` が変わったときだけ作り直す。
 * 辞書に無い言語・未訳キーは `fallbackLang` の語に倒す。
 */
export function useT(lang: string | null | undefined, fallbackLang?: string | null): Translator {
  return useMemo(() => createTranslator(lang, fallbackLang), [lang, fallbackLang])
}
