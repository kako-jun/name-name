/**
 * UI 文言の辞書 (#1251)。
 *
 * - ja と en が同じキー・同じ種別（文字列/関数・引数の数）を持つ（欠落検出）
 * - 日本語の文言が従来の表示と完全一致する（退行検出）
 * - 言語の解決（地域つき・未対応言語・fallbackLang）
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_UI_LANG,
  type Messages,
  DICTIONARIES,
  UI_LANGS,
  createTranslator,
  resolveUiLang,
} from './index'
import { ja } from './ja'
import { en } from './en'

describe('辞書のキー欠落検出', () => {
  it('辞書を持つ言語は ja と en（対等）', () => {
    expect([...UI_LANGS].sort()).toEqual(['en', 'ja'])
  })

  it('ja にあるキーは en にもあり、その逆もある', () => {
    const jaKeys = Object.keys(ja).sort()
    const enKeys = Object.keys(en).sort()
    expect(enKeys.filter((k) => !jaKeys.includes(k))).toEqual([])
    expect(jaKeys.filter((k) => !enKeys.includes(k))).toEqual([])
  })

  it('全言語で、同じキーは同じ種別（文字列/関数）・同じ引数の数で、空文字を返さない', () => {
    const sampleArgs = (n: number): unknown[] => [1, 'x', 'y'].slice(0, n)
    for (const [key, jaVal] of Object.entries(ja)) {
      for (const lang of UI_LANGS) {
        const v = (DICTIONARIES[lang] as Record<string, unknown>)[key]
        expect(typeof v, `${lang}:${key}`).toBe(typeof jaVal)
        if (typeof jaVal === 'function') {
          const f = v as (...a: unknown[]) => string
          expect(f.length, `${lang}:${key} の引数の数`).toBe(jaVal.length)
          expect(f(...sampleArgs(jaVal.length)).length, `${lang}:${key}`).toBeGreaterThan(0)
        } else {
          expect((v as string).length, `${lang}:${key}`).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe('日本語の文言は従来どおり（退行検出）', () => {
  const t = createTranslator('ja')
  it('タイトル・設定・操作ボタン・通知・エラー', () => {
    expect(t('title.newGame')).toBe('はじめから')
    expect(t('title.continue')).toBe('つづきから')
    expect(t('title.settings')).toBe('設定')
    expect(t('title.quit')).toBe('終了')
    expect(t('settings.textSpeed')).toBe('テキスト表示速度')
    expect(t('settings.speedInstant')).toBe('瞬間表示')
    expect(t('settings.speedFast', 10)).toBe('速い (10ms)')
    expect(t('settings.speedSlow', 80)).toBe('遅い (80ms)')
    expect(t('settings.speedPerChar', 30)).toBe('30ms/字')
    expect(t('settings.seconds', '3.0')).toBe('3.0秒')
    expect(t('settings.closeHint')).toBe('外側クリックか ESC で閉じられます')
    expect(t('player.skip')).toBe('スキップ（既読のみ）')
    expect(t('player.auto')).toBe('オートモード (A)')
    expect(t('player.settings')).toBe('設定 (Ctrl/Cmd + ,)')
    expect(t('player.debug')).toBe('デバッグ (D)')
    expect(t('screen.loadFailed')).toBe('ゲームデータの読み込みに失敗しました')
    expect(t('screen.backToList')).toBe('プロジェクト一覧に戻る')
    expect(t('screen.notReadyTitle', 'X')).toBe('X はまだ準備中です')
    expect(t('toast.quickSaved')).toBe('クイックセーブしました')
    expect(t('toast.cannotLoadTransition')).toBe('場面転換中のためロードできません')
    expect(t('saveLoad.emptySlot')).toBe('--- 空きスロット ---')
    expect(t('backlog.closeHint')).toBe('ESC / B / クリックで閉じる')
    expect(t('image.scrollHint')).toBe('↑↓ スクロールできます')
    expect(t('ending.toBeContinued')).toBe('to be continued...')
  })
})

describe('英語の文言', () => {
  const t = createTranslator('en')
  it('ゲームの定番表現・補間・ショートカット表記の維持', () => {
    expect(t('title.newGame')).toBe('New Game')
    expect(t('title.continue')).toBe('Continue')
    expect(t('title.settings')).toBe('Settings')
    expect(t('title.quit')).toBe('Quit')
    expect(t('settings.speedFast', 10)).toBe('Fast (10ms)')
    expect(t('settings.speedPerChar', 30)).toBe('30ms/char')
    expect(t('settings.seconds', '3.0')).toBe('3.0s')
    expect(t('player.settings')).toBe('Settings (Ctrl/Cmd + ,)')
    expect(t('player.auto')).toContain('(A)')
    expect(t('player.debug')).toContain('(D)')
    expect(t('screen.notReadyTitle', 'X')).toBe("X isn't ready yet")
  })
})

describe('言語の解決', () => {
  it('辞書のある言語はそのまま、地域つき・大文字小文字は主言語で引く', () => {
    expect(resolveUiLang('en')).toBe('en')
    expect(resolveUiLang('ja')).toBe('ja')
    expect(resolveUiLang('en-US')).toBe('en')
    expect(resolveUiLang('EN_gb')).toBe('en')
  })

  it('辞書に無い言語は fallbackLang、それも無ければ既定', () => {
    expect(resolveUiLang('fr', 'en')).toBe('en')
    expect(resolveUiLang('fr', 'ja')).toBe('ja')
    expect(resolveUiLang('fr', 'de')).toBe(DEFAULT_UI_LANG)
    expect(resolveUiLang(null)).toBe(DEFAULT_UI_LANG)
    expect(resolveUiLang(undefined, 'en')).toBe('en')
    expect(resolveUiLang('')).toBe(DEFAULT_UI_LANG)
  })

  it('createTranslator は未対応言語で fallbackLang の語を返す', () => {
    expect(createTranslator('fr', 'en')('title.newGame')).toBe('New Game')
    expect(createTranslator('fr')('title.newGame')).toBe('はじめから')
  })
})

describe('キー単位のフォールバック（dict → fallbackLang の辞書 → ja）', () => {
  // 未訳キーを許す辞書を差し込んで、本番と同じ createTranslator の経路を通す
  const dicts = {
    ja: { 'title.newGame': 'はじめから', 'title.quit': '終了' } as Partial<Messages>,
    en: { 'title.newGame': 'New Game' } as Partial<Messages>,
    xx: { 'title.newGame': 'XX' } as Partial<Messages>,
  }
  it('lang の辞書に無いキーは fallbackLang の辞書、さらに無ければ ja', () => {
    expect(createTranslator('xx', 'en', dicts)('title.newGame')).toBe('XX')
    // xx に無い title.quit は fallback(en) にも無く、最後に ja
    expect(createTranslator('xx', 'en', dicts)('title.quit')).toBe('終了')
    // en に無い title.quit は ja
    expect(createTranslator('en', 'xx', dicts)('title.quit')).toBe('終了')
  })
  it('辞書の無い言語(fr)は fallbackLang(en) の語', () => {
    expect(createTranslator('fr', 'en', dicts)('title.newGame')).toBe('New Game')
    expect(createTranslator('fr', 'xx', dicts)('title.newGame')).toBe('XX')
    expect(createTranslator('fr', undefined, dicts)('title.newGame')).toBe('はじめから')
  })
})
