import { describe, expect, it } from 'vitest'
import { parseLangQuery, resolveProjectLang, scriptsDirFor } from './langQuery'

const PROJECT = {
  scriptsDirs: { ja: 'content/scripts/ja', en: 'content/scripts/en/' },
  fallbackLang: 'ja',
}

describe('parseLangQuery (#1247)', () => {
  it('?lang=en を取り出す（先頭 ? の有無どちらも可）', () => {
    expect(parseLangQuery('?lang=en')).toBe('en')
    expect(parseLangQuery('lang=en&scene=a')).toBe('en')
  })
  it('未指定・空は null（ブラウザ言語は見ない）', () => {
    expect(parseLangQuery('')).toBeNull()
    expect(parseLangQuery('?scene=a')).toBeNull()
    expect(parseLangQuery('?lang=')).toBeNull()
  })
})

describe('resolveProjectLang / scriptsDirFor (#1247)', () => {
  it('宣言済みの言語はそのまま、未指定・未宣言は fallbackLang', () => {
    expect(resolveProjectLang(PROJECT, 'en')).toBe('en')
    expect(resolveProjectLang(PROJECT, null)).toBe('ja')
    expect(resolveProjectLang(PROJECT, 'fr')).toBe('ja')
    expect(resolveProjectLang(PROJECT, 'toString')).toBe('ja')
  })
  it('宣言が無ければ null', () => {
    expect(resolveProjectLang(null, 'en')).toBeNull()
    expect(resolveProjectLang({}, null)).toBeNull()
  })
  it('置き場所は前後の / を剥がす', () => {
    expect(scriptsDirFor(PROJECT, 'en')).toBe('content/scripts/en')
    expect(scriptsDirFor(PROJECT, 'zz')).toBeNull()
    expect(scriptsDirFor(PROJECT, null)).toBeNull()
  })
})
