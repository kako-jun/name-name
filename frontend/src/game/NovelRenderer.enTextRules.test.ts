/**
 * NovelRenderer の英語（ラテン文字系）テキスト規則の配線テスト (#1255)。
 *
 * `setUiLang` で受けた脚本言語が ja 以外のときだけ:
 *   - 文分割（getNovelPages / getAdvSentencePages）がピリオド `.` を文末として割る
 *   - DialogBox の単語境界折り返しフラグが立つ
 * ja / 未指定では従来動作（`.` で割らない・フラグは立たない）を固定する。
 *
 * 駆動方式は NovelRenderer.sentencePerPage.test.ts と同じ: init() を呼ばず、
 * 純計算アダプタ（getNovelPages / getAdvSentencePages）と DialogBox の getter を観測する。
 * jsdom では Canvas 2d が無いため wordwrap は常に 1 行 = 各文 1 行として数える。
 */
import { describe, it, expect } from 'vitest'
import { NovelRenderer } from './NovelRenderer'
import type { Event, EventScene } from '../types'
import { internals, type RendererInternals } from '../test/rendererInternals'

function dialog(character: string, ...lines: string[]): Event {
  return {
    Dialog: {
      character,
      expression: 'normal',
      position: '中央',
      text: lines,
      voice_path: null,
      font_family: null,
    },
  }
}

function scene(id: string, events: Event[]): EventScene {
  return { id, title: id, view: 'TopDown', events }
}

interface LocalInternals extends RendererInternals {
  dialogBox: { getWordBreakEnabled(): boolean }
  cursor: { setCurrentSceneId(id: string | null): void }
  getNovelPages(textEvt: { text: string[] }): Array<{ text: string; sentences: string[] }>
  getAdvSentencePages(textEvt: { text: string[] }): string[]
}

const EN_TEXT = '……This place, is…… Oh. I can see. All the way up to the ceiling, that high up.'
const EN_SENTENCES = [
  '……This place, is…… Oh.',
  ' I can see.',
  ' All the way up to the ceiling, that high up.',
]

describe('NovelRenderer 英語テキスト規則 (#1255)', () => {
  it('novel + setUiLang(en) で文分割がピリオドで割る', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    r.setUiLang('en')
    r.setScenes([scene('s', [dialog('Theo', EN_TEXT)])])
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual(EN_SENTENCES)
  })

  it('novel + 言語未指定ではピリオドで割らない（従来動作）', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    r.setScenes([scene('s', [dialog('Theo', EN_TEXT)])])
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual([EN_TEXT])
  })

  it('novel + setUiLang(ja) ではピリオドで割らない', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    r.setUiLang('ja')
    r.setScenes([scene('s', [dialog('セオ', EN_TEXT)])])
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual([EN_TEXT])
  })

  it('adv + sentence_per_page + setUiLang(en) で文単位ページがピリオドで割れる', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('adv')
    r.setSentencePerPage(true)
    r.setUiLang('en')
    r.setScenes([scene('s', [dialog('Theo', EN_TEXT)])])
    const pages = internals<LocalInternals>(r).getAdvSentencePages({ text: [EN_TEXT] })
    expect(pages).toEqual(EN_SENTENCES)
  })

  it('シーンの言語がエントリ言語より優先される（ja ハブ配下の en シーン）', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    // エントリ（ハブ）は日本語のまま
    r.setUiLang('ja')
    r.setScenes([scene('act1-01', [dialog('Theo', EN_TEXT)])])
    r.setSceneLangs({ 'act1-01': 'en' })
    internals<LocalInternals>(r).cursor.setCurrentSceneId('act1-01')
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual(EN_SENTENCES)
  })

  it('シーンの言語が ja ならエントリ言語 en でも日本語規則になる', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    r.setUiLang('en')
    r.setScenes([scene('hub', [dialog('セオ', EN_TEXT)])])
    r.setSceneLangs({ hub: 'ja' })
    internals<LocalInternals>(r).cursor.setCurrentSceneId('hub')
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual([EN_TEXT])
  })

  it('索引に無いシーンはエントリ言語へフォールバックする', () => {
    const r = new NovelRenderer()
    r.setDialogStyle('novel')
    r.setUiLang('en')
    r.setScenes([scene('unknown', [dialog('Theo', EN_TEXT)])])
    r.setSceneLangs({ other: 'ja' })
    internals<LocalInternals>(r).cursor.setCurrentSceneId('unknown')
    const pages = internals<LocalInternals>(r).getNovelPages({ text: [EN_TEXT] })
    expect(pages.flatMap((p) => p.sentences)).toEqual(EN_SENTENCES)
  })

  it('setUiLang が DialogBox の単語境界折り返しフラグを切り替える', () => {
    const r = new NovelRenderer()
    const box = internals<LocalInternals>(r).dialogBox
    expect(box.getWordBreakEnabled()).toBe(false)
    r.setUiLang('en')
    expect(box.getWordBreakEnabled()).toBe(true)
    r.setUiLang('ja')
    expect(box.getWordBreakEnabled()).toBe(false)
    r.setUiLang(null)
    expect(box.getWordBreakEnabled()).toBe(false)
  })
})
