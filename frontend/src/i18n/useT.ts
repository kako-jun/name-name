import { useMemo } from 'react'
import { createTranslator, type Translator } from './index'

/** React 側で UI 言語から翻訳関数を得る (#1251)。`lang` が変わったときだけ作り直す。 */
export function useT(lang: string | null | undefined): Translator {
  return useMemo(() => createTranslator(lang), [lang])
}
