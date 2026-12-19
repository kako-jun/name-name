import { describe, expect, it } from 'vitest'
import {
  intermissionCandidatePaths,
  parseLangQuery,
  resolveProjectLang,
  scriptsDirFor,
  usesLatinTextRules,
} from './langQuery'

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

describe('intermissionCandidatePaths (#1258)', () => {
  it('fallback と異なる言語は言語別ファイルが先頭の2候補', () => {
    expect(intermissionCandidatePaths('en', 'ja')).toEqual([
      'scripts/intermission.en.md',
      'scripts/intermission.md',
    ])
  })
  it('fallback と同一の言語は共通版のみ', () => {
    expect(intermissionCandidatePaths('ja', 'ja')).toEqual(['scripts/intermission.md'])
  })
  it('言語が null/空なら共通版のみ', () => {
    expect(intermissionCandidatePaths(null, 'ja')).toEqual(['scripts/intermission.md'])
    expect(intermissionCandidatePaths('', 'ja')).toEqual(['scripts/intermission.md'])
    expect(intermissionCandidatePaths(undefined, undefined)).toEqual(['scripts/intermission.md'])
  })
  it('言語は主サブタグへ正規化される（en-US → en）', () => {
    expect(intermissionCandidatePaths('en-US', 'ja')).toEqual([
      'scripts/intermission.en.md',
      'scripts/intermission.md',
    ])
    expect(intermissionCandidatePaths('EN_us', 'ja')).toEqual([
      'scripts/intermission.en.md',
      'scripts/intermission.md',
    ])
  })
  it('fallback 側も主サブタグへ正規化される（en × en-US → 共通版のみ）', () => {
    expect(intermissionCandidatePaths('en', 'en-US')).toEqual(['scripts/intermission.md'])
    expect(intermissionCandidatePaths('en-US', 'en')).toEqual(['scripts/intermission.md'])
  })
  it('fallback が en で言語が ja なら intermission.ja.md が先頭の2候補', () => {
    expect(intermissionCandidatePaths('ja', 'en')).toEqual([
      'scripts/intermission.ja.md',
      'scripts/intermission.md',
    ])
  })
  it('fallback が null/空なら既定の ja と比較する', () => {
    expect(intermissionCandidatePaths('en', null)).toEqual([
      'scripts/intermission.en.md',
      'scripts/intermission.md',
    ])
    expect(intermissionCandidatePaths('ja', null)).toEqual(['scripts/intermission.md'])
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
