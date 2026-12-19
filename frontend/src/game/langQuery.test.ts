import { describe, expect, it } from 'vitest'
import { parseLangQuery, resolveProjectLang, scriptsDirFor, usesLatinTextRules } from './langQuery'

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

describe('usesLatinTextRules (#1255)', () => {
  it('ja 以外の宣言言語はラテン規則、ja と未指定は日本語規則', () => {
    expect(usesLatinTextRules('en')).toBe(true)
    expect(usesLatinTextRules('fr')).toBe(true)
    expect(usesLatinTextRules('ja')).toBe(false)
    expect(usesLatinTextRules(null)).toBe(false)
    expect(usesLatinTextRules(undefined)).toBe(false)
    expect(usesLatinTextRules('')).toBe(false)
  })
})
