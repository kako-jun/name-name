// kako-jun/name-name#310: normalizeDocument の per-game フィールド欠落回帰テスト。
//
// 背景: normalizeDocument は EventDocument をフィールド列挙で作り直す。
// この方式は新フィールドを追加したときに「列挙に書き忘れる」と WASM が parse した値を
// 黙って落とす罠がある。実際 #308 character_y_ratio / #310 skip_enabled / debug_enabled が
// 列挙漏れで /play runtime に届かず、機能が全部死んでいた。
//
// PlayerScreen.test.tsx は `vi.mock('../wasm/parser')` で normalizeDocument を飛ばすため
// この欠落を絶対に捕まえられない（実装と乖離した false-green）。
// ここでは実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、frontmatter の per-game
// 設定が normalize を生き残って EventDocument に届くことを assert する。
//
// 「列挙漏れ→値が落ちる」を恒久的に縛るのが目的なので、新フィールドを足したら
// ここに 1 ケース追加する運用にする。

import { describe, expect, it, vi } from 'vitest'
import { parseMarkdown, emitMarkdown, normalizeEvents } from './parser'
import { collectMasterData } from '../game/rpgProjectFromDoc'

describe('parseMarkdown + normalizeDocument: per-game frontmatter fields survive normalize (#310)', () => {
  // #308 / #310 / #407 / 既存 (#283 dialog_style / #286 protagonist) をまとめて持つ最小スクリプト。
  // 各値はあえて「既定と異なる値」にして、normalize が黙って既定へ倒す退行も捕まえる。
  // character_y_ratio=1.05（既定 1.0 と異なる）/ character_fade_ms=500（#407 で既定が 300→700 に
  // 変わったので、既定 700 と異なる 500 に更新）/ background_fade_ms=2000（既定 700 と異なる・#407）/
  // skip_enabled=false（既定 true と異なる）/ debug_enabled=true（既定 false と異なる）を明示し、
  // normalize が値を保持することを見る。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    'character_y_ratio: 1.05',
    'character_fade_ms: 500',
    'background_fade_ms: 2000',
    'event_image_fade_ms: 1400',
    'skip_enabled: false',
    'debug_enabled: true',
    'dialog_style: novel',
    'protagonist: せお',
    '---',
    '',
    '## s:',
    '',
    '**A**:',
    'x',
    '',
  ].join('\n')

  it('keeps character_y_ratio / character_fade_ms / background_fade_ms / event_image_fade_ms / skip_enabled / debug_enabled from frontmatter', async () => {
    const doc = await parseMarkdown(markdown)
    // ここが core: #308 / #310 / #407 のフィールドが normalize を生き残ること。
    // normalizeDocument の return から該当行を消すと undefined になり落ちる（修正前の状態）。
    expect(doc.character_y_ratio).toBe(1.05)
    expect(doc.character_fade_ms).toBe(500)
    expect(doc.background_fade_ms).toBe(2000)
    expect(doc.event_image_fade_ms).toBe(1400)
    expect(doc.skip_enabled).toBe(false)
    expect(doc.debug_enabled).toBe(true)
  })

  it('keeps existing per-game fields (dialog_style / protagonist) alongside the new ones', async () => {
    const doc = await parseMarkdown(markdown)
    // 既存フィールドが新フィールド追加で巻き込まれて落ちていないことの担保。
    expect(doc.dialog_style).toBe('novel')
    expect(doc.protagonist).toBe('せお')
  })

  it('leaves per-game fields null when frontmatter omits them (後方互換)', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    // 未指定は null に正規化（runtime 既定にフォールバックする側で扱う）。
    // undefined を null に倒すこと自体も normalize の責務なので併せて縛る。
    expect(doc.character_y_ratio).toBeNull()
    expect(doc.character_fade_ms).toBeNull()
    expect(doc.background_fade_ms).toBeNull()
    expect(doc.event_image_fade_ms).toBeNull()
    expect(doc.skip_enabled).toBeNull()
    expect(doc.debug_enabled).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: line-scoped bubble style (#698)', () => {
  it('keeps each bubble style at the WASM boundary and normalizes an omitted directive to null', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[吹き出し: 通常]',
      '**A**:',
      '通常',
      '',
      '[吹き出し: 静か]',
      '> 静か',
      '',
      '[吹き出し: 叫び]',
      '**A**:',
      '叫び',
      '',
      '[吹き出し: 内心]',
      '**A**:',
      '内心',
      '',
      '[吹き出し: ナレーション]',
      '> ナレーション',
      '',
      '**A**:',
      '従来本文',
      '',
    ].join('\n')

    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events).toMatchObject([
      { Dialog: { bubble_style: '通常' } },
      { Narration: { bubble_style: '静か' } },
      { Dialog: { bubble_style: '叫び' } },
      { Dialog: { bubble_style: '内心' } },
      { Narration: { bubble_style: 'ナレーション' } },
      { Dialog: { bubble_style: null } },
    ])
  })
})

describe('parseMarkdown + normalizeDocument: character exit fade survives normalize', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[退場: ヴィンチア, fade=2100]',
    '',
  ].join('\n')

  it('keeps per-exit fade_ms from [退場: name, フェード=N]', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      Exit: { character: 'ヴィンチア', fade_ms: 2100, exit_direction: null },
    })
  })

  it('emits per-exit fade_ms in normalized Japanese key order', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[退場: ヴィンチア, フェード=2100]')
  })
})

describe('parseMarkdown + normalizeDocument: EventImage effects が normalize を生き残る (#582)', () => {
  // #351 EventImage の back/fade_ms 同様、#582 で追加された effects (ゆらぎ/ビネット/グロー/
  // ろうそく) も normalizeEvents の EventImage 分岐を書き忘れると WASM が parse した値が
  // 黙って落ちる（#310/#378 と同じ事故パターン、#440 の教訓）。pixel_art/split_layout と同じ
  // 流儀で、実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、event 単位の effects が
  // normalize を生き残ることを縛る。この種のテストが本ブランチに1件もなかった
  // （#378型事故を明示的に防ぐ場所はここ）。
  it('[イベント絵: path, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true] の全フラグが doc.effects に反映される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[イベント絵: story/x.webp, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      EventImage: {
        path: 'story/x.webp',
        back: 'Hide',
        fade_ms: null,
        transition: 'Fade',
        effects: { wobble: true, vignette: true, glow: true, candle: true },
      },
    })
  })

  it('演出kv省略時、effects は全 false 相当に正規化される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[イベント絵: story/x.webp]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      EventImage: {
        path: 'story/x.webp',
        back: 'Hide',
        fade_ms: null,
        transition: 'Fade',
        effects: { wobble: false, vignette: false, glow: false, candle: false },
      },
    })
  })
})

describe('parseMarkdown + normalizeDocument: EventImage transition が normalize を生き残る (#583)', () => {
  // #582 effects と同じ事故パターン（#310/#378）の回帰防止線。normalizeEvents の EventImage
  // 分岐に transition の列挙を書き忘れると、WASM が parse した値（Pixelate）が黙って落ちる
  // （もしくは既定 Fade に化ける）。実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、
  // 遷移=pixelate が normalize を生き残ることを縛る（H-1）。

  it('[イベント絵: path, 遷移=pixelate, フェード=800] の transition が doc に "Pixelate" として反映される (#378型事故防止)', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[イベント絵: story/x.webp, 遷移=pixelate, フェード=800]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      EventImage: {
        path: 'story/x.webp',
        back: 'Hide',
        fade_ms: 800,
        transition: 'Pixelate',
        effects: { wobble: false, vignette: false, glow: false, candle: false },
      },
    })
  })

  it('遷移省略時、transition は既定 "Fade" に正規化される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[イベント絵: story/x.webp]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      EventImage: {
        path: 'story/x.webp',
        back: 'Hide',
        fade_ms: null,
        transition: 'Fade',
        effects: { wobble: false, vignette: false, glow: false, candle: false },
      },
    })
  })

  it('parseMarkdown → emitMarkdown の round-trip で 遷移=pixelate が保持される (H-2)', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[イベント絵: story/x.webp, 遷移=pixelate, フェード=800]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[イベント絵: story/x.webp, 遷移=pixelate, フェード=800]')

    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events[0]).toEqual(doc.chapters[0].scenes[0].events[0])
  })
})

describe('parseMarkdown + normalizeDocument: speaker_nudge が normalize を生き残る (#382)', () => {
  // #378 の「wasm がキーを黙って捨てる」回帰防止線。normalizeDocument の列挙に speaker_nudge を
  // 書き忘れると WASM が parse した値が /play runtime（NovelRenderer.setSpeakerNudge）に届かず、
  // false（nudge 抑制）が効かなくなる。実 parseMarkdown を通し、値が normalize を生き残ることを縛る。
  function docWith(nudgeLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      nudgeLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('C1: speaker_nudge: false → doc.speaker_nudge === false（値が normalize を生き残る・#378）', async () => {
    const doc = await parseMarkdown(docWith('speaker_nudge: false'))
    expect(doc.speaker_nudge).toBe(false)
  })

  it('C2: speaker_nudge: true → doc.speaker_nudge === true', async () => {
    const doc = await parseMarkdown(docWith('speaker_nudge: true'))
    expect(doc.speaker_nudge).toBe(true)
  })

  it('C3: speaker_nudge 省略 → doc.speaker_nudge === null（未指定は下流で既定 false＝非発火・opt-in）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.speaker_nudge).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: auto_play が normalize を生き残る (#436)', () => {
  // wasm がキーを黙って捨てる罠の回帰防止線。normalizeDocument の列挙に auto_play を書き忘れると
  // WASM が parse した値が /play runtime（NovelPlayer の初期 autoMode）に届かず、既定 OFF に
  // 上書きできなくなる。実 parseMarkdown を通し、値が normalize を生き残ることを縛る。
  function docWith(autoLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      autoLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('E1: auto_play: true → doc.auto_play === true', async () => {
    const doc = await parseMarkdown(docWith('auto_play: true'))
    expect(doc.auto_play).toBe(true)
  })

  it('E2: auto_play: false → doc.auto_play === false（値が normalize を生き残る）', async () => {
    const doc = await parseMarkdown(docWith('auto_play: false'))
    expect(doc.auto_play).toBe(false)
  })

  it('E3: auto_play 省略 → doc.auto_play === null（未指定は下流で既定 false＝手送り）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.auto_play).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: seekbar_color が normalize を生き残る (#440)', () => {
  // session752 の教訓（cargo test だけでは本番の古い wasm が新 frontmatter キーを黙って落とす）に倣い、
  // 実 parseMarkdown（WASM_BASE64 同梱）を通して seekbar_color が Rust parse → JS normalize を
  // 生き残ることを縛る。normalizeDocument の列挙に seekbar_color を書き忘れると /play runtime
  // （NovelRenderer.setSeekBarColor）に届かず、金色スライダが既定の水色に戻る回帰になる。
  function docWith(seekbarLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      seekbarLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('F1: seekbar_color: "#b8934f" → doc.seekbar_color === "#b8934f"（値が normalize を生き残る）', async () => {
    const doc = await parseMarkdown(docWith('seekbar_color: "#b8934f"'))
    expect(doc.seekbar_color).toBe('#b8934f')
  })

  it('F2: seekbar_color 省略 → doc.seekbar_color === null（未指定は下流で既定の水色 #a8dadc）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.seekbar_color).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: fullscreen_toggle / fullscreen_toggle_color が normalize を生き残る (#1246)', () => {
  function docWith(lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('G1: 2 キーは別々に流れる（直交）', async () => {
    const hidden = await parseMarkdown(docWith(['fullscreen_toggle: false']))
    expect(hidden.fullscreen_toggle).toBe(false)
    expect(hidden.fullscreen_toggle_color).toBeNull()
    const colored = await parseMarkdown(docWith(['fullscreen_toggle_color: "#112233"']))
    expect(colored.fullscreen_toggle_color).toBe('#112233')
    expect(colored.fullscreen_toggle).toBeNull()
  })

  it('G2: 省略時は両方 null（従来どおり表示・既定色）', async () => {
    const doc = await parseMarkdown(docWith([]))
    expect(doc.fullscreen_toggle).toBeNull()
    expect(doc.fullscreen_toggle_color).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: split_layout が normalize を生き残る (#442)', () => {
  // このリポで繰り返し起きている事故パターン（#310/#378/#436/#440＝新しい frontmatter フィールドが
  // Rust parser か normalizeDocument のどちらかで黙って消える）の frontend 側生存確認。
  // normalizeDocument の列挙に split_layout を書き忘れると WASM が parse した値が /play runtime
  // （NovelRenderer.setSplitLayout）に届かず、Gymnasia 向けの画像/テキスト分割配置が効かなくなる。
  // 実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、値が normalize を生き残ることを縛る。
  function docWith(splitLayoutLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      splitLayoutLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('G1: split_layout: true → doc.split_layout === true', async () => {
    const doc = await parseMarkdown(docWith('split_layout: true'))
    expect(doc.split_layout).toBe(true)
  })

  it('G2: split_layout: false → doc.split_layout === false（値が normalize を生き残る・false が null に潰れない）', async () => {
    const doc = await parseMarkdown(docWith('split_layout: false'))
    expect(doc.split_layout).toBe(false)
  })

  it('G3: split_layout 省略 → doc.split_layout === null（未指定は下流で既定 false＝従来の全面+オーバーレイ）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.split_layout).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: sentence_per_page が normalize を生き残る (#448)', () => {
  // このリポで繰り返し起きている事故パターン（#310/#378/#436/#440/#442＝新しい frontmatter フィールドが
  // Rust parser か normalizeDocument のどちらかで黙って消える）の frontend 側生存確認。
  // normalizeDocument の列挙に sentence_per_page を書き忘れると WASM が parse した値が /play runtime
  // （NovelRenderer.setSentencePerPage）に届かず、文単位の厳密改頁が効かなくなる。
  // 実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、値が normalize を生き残ることを縛る。
  function docWith(sentencePerPageLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'dialog_style: novel',
      sentencePerPageLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('J1: sentence_per_page: true → doc.sentence_per_page === true', async () => {
    const doc = await parseMarkdown(docWith('sentence_per_page: true'))
    expect(doc.sentence_per_page).toBe(true)
  })

  it('J2: sentence_per_page: false → doc.sentence_per_page === false（値が normalize を生き残る・false が null に潰れない）', async () => {
    const doc = await parseMarkdown(docWith('sentence_per_page: false'))
    expect(doc.sentence_per_page).toBe(false)
  })

  it('J3: sentence_per_page 省略 → doc.sentence_per_page === null（未指定は下流で既定 false＝従来どおり）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.sentence_per_page).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: pixel_art が normalize を生き残る (#466)', () => {
  // このリポで繰り返し起きている事故パターン（#310/#378/#436/#440/#442＝新しい frontmatter フィールドが
  // Rust parser か normalizeDocument のどちらかで黙って消える）の frontend 側生存確認。
  // normalizeDocument の列挙に pixel_art を書き忘れると WASM が parse した値が /play runtime
  // （NovelRenderer.setPixelArt）に届かず、nearest-neighbor スケールが効かなくなる。
  // 実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、値が normalize を生き残ることを縛る。
  function docWith(pixelArtLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      pixelArtLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('W1: pixel_art: true → doc.pixel_art === true', async () => {
    const doc = await parseMarkdown(docWith('pixel_art: true'))
    expect(doc.pixel_art).toBe(true)
  })

  it('W2: pixel_art: false → doc.pixel_art === false（値が normalize を生き残る・false が null に潰れない）', async () => {
    const doc = await parseMarkdown(docWith('pixel_art: false'))
    expect(doc.pixel_art).toBe(false)
  })

  it('W3: pixel_art 省略 → doc.pixel_art === null（未指定は下流で既定 false＝従来どおり linear）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.pixel_art).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: fullscreen_image が normalize を生き残る (#530/#547)', () => {
  // このリポで繰り返し起きている事故パターン（#310/#378/#436/#440/#442/#466＝新しい frontmatter
  // フィールドが Rust parser か normalizeDocument のどちらかで黙って消える）の frontend 側生存確認。
  // normalizeDocument の列挙に fullscreen_image を書き忘れると WASM が parse した値が /play runtime
  // （NovelRenderer.setFullscreenImageMode）に届かず、フルキャンバス画像表示モードが効かなくなる。
  // #547 must2: #530 の初回実装時にこのクラスのテストが一本も追加されておらず、独立レビューで
  // 規約逸脱として指摘された。実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、値が
  // normalize を生き残ることを縛る。
  function docWith(fullscreenImageLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      fullscreenImageLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('FI1: fullscreen_image: true → doc.fullscreen_image === true', async () => {
    const doc = await parseMarkdown(docWith('fullscreen_image: true'))
    expect(doc.fullscreen_image).toBe(true)
  })

  it('FI2: fullscreen_image: false → doc.fullscreen_image === false（値が normalize を生き残る・false が null に潰れない）', async () => {
    const doc = await parseMarkdown(docWith('fullscreen_image: false'))
    expect(doc.fullscreen_image).toBe(false)
  })

  it('FI3: fullscreen_image 省略 → doc.fullscreen_image === null（未指定は下流で既定 false＝従来どおり）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.fullscreen_image).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: header が normalize を生き残る (#519)', () => {
  // このリポで繰り返し起きている事故パターン（#310/#378/#436/#440/#442/#466＝新しい frontmatter
  // フィールドが Rust parser か normalizeDocument のどちらかで黙って消える）の frontend 側生存確認。
  // normalizeDocument の列挙に header を書き忘れると WASM が parse した値が
  // PlayerScreen.normalizeHeaderMode に届かず、standalone ヘッダ抑制（hidden/collapsed）が
  // 効かなくなる。実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、Rust parse →
  // JS normalize（nullIfEmpty）を生き残ることを、モック越しでなく縛る。
  function docWith(headerLine: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      headerLine,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('V1: header: collapsed → doc.header === "collapsed"（値が normalize を生き残る）', async () => {
    const doc = await parseMarkdown(docWith('header: collapsed'))
    expect(doc.header).toBe('collapsed')
  })

  it('V2: header: hidden → doc.header === "hidden"', async () => {
    const doc = await parseMarkdown(docWith('header: hidden'))
    expect(doc.header).toBe('hidden')
  })

  it('V3: header 省略 → doc.header === null（未指定は runtime 既定 visible にフォールバック）', async () => {
    const minimal = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(minimal)
    expect(doc.header).toBeNull()
  })
})

describe('parseMarkdown: aspect_ratio: auto が実 parse を通して保持される (#442)', () => {
  // fluid モード（NovelPlayer の pickFluidAspectRatio 分岐）の判定元。既存 3 値（16:9/4:3/9:16）と
  // 対等に、Rust parser → normalizeDocument（`aspect_ratio: doc.aspect_ratio` は素通し）を通しても
  // "auto" の文字列がそのまま保持されることを確認する。
  it('H1: aspect_ratio: auto → doc.aspect_ratio === "auto"', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'aspect_ratio: auto',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.aspect_ratio).toBe('auto')
  })
})

describe('parseMarkdown + normalizeEvents: 表示テキストの正準化 (#340)', () => {
  // 実 parse（Rust wasm）→ normalizeEvents（JS 二段目）を通し、読ませる表示テキスト
  // （Dialog/Narration/Choice/TitleShow/Label）が中央字へ正準化されること、RPG マスタ名は
  // 不変であることを縛る。#308 の二段漏れ（片側だけ直して素の値が出る）を恒久的に防ぐ。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## data: マスター',
    '',
    '[モンスター boss--1]',
    '名前: 王--様',
    'HP: 10',
    'ATK: 3',
    'DEF: 1',
    'AGI: 2',
    'EXP: 2',
    'GOLD: 1',
    '[/モンスター]',
    '',
    '## s1: シーン',
    '',
    '[タイトル: orber--now]',
    '',
    '[ラベル: kako--jun, 位置=中]',
    '',
    '**A**:',
    '待って--行かないで…',
    '',
    '> 風が吹いた--そして…',
    '',
    '[選択]',
    '- 行く--戻る → a',
    '- そう…だね → b',
    '[/選択]',
    '',
  ].join('\n')

  const collectEvents = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))

  it('Dialog / Narration / Choice / TitleShow / Label を中央字に正準化する', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const dialog = events.find((e) => typeof e === 'object' && 'Dialog' in e)
    const narration = events.find((e) => typeof e === 'object' && 'Narration' in e)
    const choice = events.find((e) => typeof e === 'object' && 'Choice' in e)
    const title = events.find((e) => typeof e === 'object' && 'TitleShow' in e)
    const label = events.find((e) => typeof e === 'object' && 'Label' in e)

    expect(dialog && 'Dialog' in dialog && dialog.Dialog.text).toEqual(['待って──行かないで⋯'])
    expect(narration && 'Narration' in narration && narration.Narration.text).toEqual([
      '風が吹いた──そして⋯',
    ])
    expect(choice && 'Choice' in choice && choice.Choice.options.map((o) => o.text)).toEqual([
      '行く──戻る',
      'そう⋯だね',
    ])
    expect(title && 'TitleShow' in title && title.TitleShow.text).toBe('orber──now')
    expect(label && 'Label' in label && label.Label.text).toBe('kako──jun')
  })

  it('RPG マスタ名（Monster の name/id）は不変', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const monster = events.find((e) => typeof e === 'object' && 'Monster' in e)
    expect(monster && 'Monster' in monster && monster.Monster.name).toBe('王--様')
    expect(monster && 'Monster' in monster && monster.Monster.id).toBe('boss--1')
  })
})

// #508: [選択: 列=N] のグリッド列数が normalizeEvents（frontend/src/wasm/parser.ts の
// フィールド列挙リビルド）を生き残ることを実 parse 経路で縛る。normalizeEvents の Choice
// ブランチは options を都度作り直すため、新フィールドを列挙に足し忘れると WASM が返した値が
// 黙って落ちる（#308/#310/#407 と同種の罠）。setter 直呼びは検知できない偽陰性になるため
// 必ず parseMarkdown() を通す。
describe('parseMarkdown + normalizeEvents: Choice.columns が normalize を生き残る (#508)', () => {
  const findChoice = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Choice' in e) as
      | { Choice: { options: { text: string; jump: string }[]; columns?: number | null } }
      | undefined

  it('[選択: 列=5] → doc の Choice.columns === 5', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択: 列=5]',
      '- A → a',
      '- B → b',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.columns).toBe(5)
    expect(choice?.Choice.options.map((o) => o.text)).toEqual(['A', 'B'])
  })

  it('[選択]（列数指定なし）→ doc の Choice.columns === null（従来どおりの縦一列、非破壊）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択]',
      '- A → a',
      '- B → b',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.columns).toBeNull()
  })

  it('[選択: 列=0] のような不正値は columns が null になる（parser 側で 1 未満を弾く）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択: 列=0]',
      '- A → a',
      '- B → b',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.columns).toBeNull()
  })
})

// #591: 選択肢オプションの条件付きロック（`- text → jump [条件: flag]`）が
// normalizeEvents（frontend/src/wasm/parser.ts）を生き残ることを実 parse 経路で縛る。
// normalizeEvents の Choice ブランチは `options.map((option) => ({ ...option, text: ... }))`
// と spread しているため、新フィールドの列挙漏れ（#308/#310/#407/#508 と同種の罠）は
// 起きにくいはずだが、setter 直呼びは検知できない偽陰性になるため必ず parseMarkdown() を通す。
describe('parseMarkdown + normalizeEvents: 選択肢の条件付きロック (#591)', () => {
  const findChoice = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Choice' in e) as
      | { Choice: { options: { text: string; jump: string; condition?: string }[] } }
      | undefined

  it('[条件: flag] 付きオプションは condition を保持し、無指定オプションは undefined のまま', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択]',
      '- 異邦 → r02-01-last-rites [条件: route01_cleared]',
      '- いつもの道 → r02-01-normal',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.options).toEqual([
      { text: '異邦', jump: 'r02-01-last-rites', condition: 'route01_cleared' },
      { text: 'いつもの道', jump: 'r02-01-normal' },
    ])
  })
})

// #594: 選択肢オプションの完了(クリア済み)視覚状態（`- text → jump [完了: flag]`、
// #596でキーワード改名）が normalizeEvents（frontend/src/wasm/parser.ts）を生き残ることを
// 実 parse 経路で縛る。`[条件:]`（#591）と同じ spread ベースの normalizeEvents を通るため
// 理屈上は列挙漏れの罠は起きにくいはずだが、wasm 再ビルド漏れ（`cargo test` だけでは本番
// wasm に反映されない罠）を検知するため必ず parseMarkdown() を通す。
describe('parseMarkdown + normalizeEvents: 選択肢の完了(クリア済み)視覚状態 (#594)', () => {
  const findChoice = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Choice' in e) as
      | {
          Choice: {
            options: { text: string; jump: string; condition?: string; cleared?: string }[]
          }
        }
      | undefined

  it('[完了: flag] 付きオプションは cleared を保持し、無指定オプションは undefined のまま', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択]',
      '- 近視 → r01-01-terminal-light [完了: route01_cleared]',
      '- いつもの道 → r02-01-normal',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.options).toEqual([
      { text: '近視', jump: 'r01-01-terminal-light', cleared: 'route01_cleared' },
      { text: 'いつもの道', jump: 'r02-01-normal' },
    ])
  })

  it('[条件:] と [完了:] は同じ行に併記でき、順序に関わらず両方保持される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択]',
      '- 異邦 → r02-01-last-rites [条件: route01_cleared] [完了: route02_cleared]',
      '- 逆順 → r03-01 [完了: route03_cleared] [条件: route02_cleared]',
      '[/選択]',
      '',
    ].join('\n')

    const choice = findChoice(await parseMarkdown(markdown))
    expect(choice?.Choice.options).toEqual([
      {
        text: '異邦',
        jump: 'r02-01-last-rites',
        condition: 'route01_cleared',
        cleared: 'route02_cleared',
      },
      {
        text: '逆順',
        jump: 'r03-01',
        condition: 'route02_cleared',
        cleared: 'route03_cleared',
      },
    ])
  })
})

// #508 テスト観点整理フェーズで「要追加」と判定された異常系・境界値・round-trip の穴埋め。
// TS 側（parseMarkdown 経由）の観点。Rust 側の parse_choice_columns 自体は
// parser/tests/integration_test.rs（test_choice_grid_columns）で既にカバー済みなので、
// ここでは wasm 境界を越えて normalizeEvents まで通した後の値・console 汚染・round-trip を見る。
describe('parseMarkdown: [選択: 列=N] の異常値・記法ゆらぎ (#508 テスト観点整理フェーズ追加分)', () => {
  function markdownWithChoiceTag(tag: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      tag,
      '- A → a',
      '- B → b',
      '[/選択]',
      '',
    ].join('\n')
  }

  const findChoice = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Choice' in e) as
      | { Choice: { options: { text: string; jump: string }[]; columns?: number | null } }
      | undefined

  it('列=-1（負数）は columns=null になる', async () => {
    const doc = await parseMarkdown(markdownWithChoiceTag('[選択: 列=-1]'))
    expect(findChoice(doc)?.Choice.columns).toBeNull()
  })

  it('列=abc（非数値）は columns=null になる', async () => {
    const doc = await parseMarkdown(markdownWithChoiceTag('[選択: 列=abc]'))
    expect(findChoice(doc)?.Choice.columns).toBeNull()
  })

  it('列=（値無し）は columns=null になる', async () => {
    const doc = await parseMarkdown(markdownWithChoiceTag('[選択: 列=]'))
    expect(findChoice(doc)?.Choice.columns).toBeNull()
  })

  it('[選択: 列=5,]（末尾カンマの記法ゆらぎ）は影響なく columns=5 として解釈される', async () => {
    const doc = await parseMarkdown(markdownWithChoiceTag('[選択: 列=5,]'))
    expect(findChoice(doc)?.Choice.columns).toBe(5)
    // 末尾カンマがオプション自体の parse を壊していないことも併せて確認
    expect(findChoice(doc)?.Choice.options.map((o) => o.text)).toEqual(['A', 'B'])
  })

  it('不正な列=値（負数/非数値/0）を含む .md を parse してもconsole.warn/errorを出さない（spec通り警告なしでフォールバック）', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await parseMarkdown(markdownWithChoiceTag('[選択: 列=-1]'))
    await parseMarkdown(markdownWithChoiceTag('[選択: 列=abc]'))
    await parseMarkdown(markdownWithChoiceTag('[選択: 列=0]'))
    await parseMarkdown(markdownWithChoiceTag('[選択: 列=]'))

    expect(warnSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()

    warnSpy.mockRestore()
    errorSpy.mockRestore()
  })
})

// TS 側の round-trip（parse → emit → parse）で columns が保持されることの確認。
// Rust 側の parser::parse → emitter::emit → parser::parse は
// parser/tests/integration_test.rs（test_choice_grid_columns）で既にカバー済みだが、
// そちらは Rust の Event 構造体を直接比較するのみで、TS 側の normalizeEvents（wasm 境界の
// フィールド列挙リビルド）を経由した emitMarkdown/parseMarkdown の往復は未カバーだった。
describe('parseMarkdown + emitMarkdown: Choice.columns の round-trip (#508)', () => {
  const findChoice = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Choice' in e) as
      | { Choice: { options: { text: string; jump: string }[]; columns?: number | null } }
      | undefined

  it('parse → emit → parse を経ても列数が保持される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択: 列=5]',
      '- A → a',
      '- B → b',
      '- C → c',
      '[/選択]',
      '',
    ].join('\n')

    const doc1 = await parseMarkdown(markdown)
    expect(findChoice(doc1)?.Choice.columns).toBe(5)

    const emitted = await emitMarkdown(doc1)
    expect(emitted).toContain('[選択: 列=5]')

    const doc2 = await parseMarkdown(emitted)
    expect(findChoice(doc2)?.Choice.columns).toBe(5)
  })

  it('列数指定なしの [選択] も round-trip で columns=null のまま保持される（非破壊の再確認）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s1: シーン',
      '',
      '[選択]',
      '- A → a',
      '- B → b',
      '[/選択]',
      '',
    ].join('\n')

    const doc1 = await parseMarkdown(markdown)
    expect(findChoice(doc1)?.Choice.columns).toBeNull()

    const emitted = await emitMarkdown(doc1)
    expect(emitted).not.toContain('列=')

    const doc2 = await parseMarkdown(emitted)
    expect(findChoice(doc2)?.Choice.columns).toBeNull()
  })
})

describe('parseMarkdown: WaitDisplayComplete (#411)', () => {
  const collectEvents = (markdown: string) =>
    parseMarkdown(markdown).then((doc) =>
      doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))
    )

  function markdownWithWait(line: string): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## 1-1: シーン',
      '',
      '[背景: bg.png]',
      line,
      '',
      '**A**:',
      'after',
      '',
    ].join('\n')
  }

  it('[待機: 表示完了] は WASM 実 parse 経路で WaitDisplayComplete として届く', async () => {
    const events = await collectEvents(markdownWithWait('[待機: 表示完了]'))
    expect(events).toContain('WaitDisplayComplete')
    expect(events).not.toContain('SceneTransition')
  })

  it('[待機: 700] は既存互換の Wait(ms) として届く', async () => {
    const events = await collectEvents(markdownWithWait('[待機: 700]'))
    expect(events).toContainEqual({ Wait: { ms: 700 } })
    expect(events).not.toContain('WaitDisplayComplete')
  })

  it('[待機: 表示完了 ] / [待機:表示完了] も WaitDisplayComplete として受理する', async () => {
    await expect(collectEvents(markdownWithWait('[待機: 表示完了 ]'))).resolves.toContain(
      'WaitDisplayComplete'
    )
    await expect(collectEvents(markdownWithWait('[待機:表示完了]'))).resolves.toContain(
      'WaitDisplayComplete'
    )
  })

  it('[待機:] / [待機: ] は Wait 系イベント化されない', async () => {
    const empty = await collectEvents(markdownWithWait('[待機:]'))
    const blank = await collectEvents(markdownWithWait('[待機: ]'))

    for (const events of [empty, blank]) {
      expect(events).not.toContain('WaitDisplayComplete')
      expect(events.some((e) => typeof e === 'object' && 'Wait' in e)).toBe(false)
    }
  })
})

// #364 / #360 穴埋め: character_height_ratio(s) は wasm 境界で Rust の HashMap<String, f64> が
// tsify 経由で Map になって返るため、normalizeDocument が Object.fromEntries で Record に変換する
// （parser.ts の character_height_ratios コメント参照）。この変換自体はこのファイルに一件も
// テストが無かった穴なので、#364 の per-character override 分と併せて実 parseMarkdown（WASM 経由）
// で縛る。
describe('parseMarkdown: character_height_ratios の wasm 境界正規化 (#364 / #360 穴埋め)', () => {
  it('T-WASM-01: character_height_ratios: theo:0.65,hue:0.68 は doc.character_height_ratios が {theo:0.65, hue:0.68} になる', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'character_height_ratios: theo:0.65,hue:0.68',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.character_height_ratios).toEqual({ theo: 0.65, hue: 0.68 })
  })

  it('T-WASM-02: 未指定なら doc.character_height_ratios は空オブジェクト {}（null/undefined ではないことが型契約上重要）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.character_height_ratios).toEqual({})
    expect(doc.character_height_ratios).not.toBeNull()
    expect(doc.character_height_ratios).not.toBeUndefined()
  })

  it('T-WASM-03: character_height_ratio（単数形・#360）も character_height_ratios（複数形・#364）と同時に正しく parse される（#360 の穴埋め）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      'character_height_ratio: 0.8',
      'character_height_ratios: theo:0.65',
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.character_height_ratio).toBe(0.8)
    expect(doc.character_height_ratios).toEqual({ theo: 0.65 })
  })
})

// このファイルに emitMarkdown 呼び出しテストが一件も無かったので新設する（#364）。
describe('emitMarkdown: character_height_ratios の emit (#364)', () => {
  const minimalMarkdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s',
    '',
    '**A**:',
    'x',
    '',
  ].join('\n')

  it('T-WASM-04: character_height_ratios を含む EventDocument から正しくソートされた frontmatter 行を emit する', async () => {
    const doc = await parseMarkdown(minimalMarkdown)
    const withRatios = { ...doc, character_height_ratios: { theo: 0.65, hue: 0.68 } }
    const emitted = await emitMarkdown(withRatios)
    expect(emitted).toContain('character_height_ratios: hue:0.68,theo:0.65')
  })

  it('T-WASM-05: character_height_ratios キー自体を持たない legacy 形状の document を渡してもクラッシュしない', async () => {
    const doc = await parseMarkdown(minimalMarkdown)
    const legacy = { ...doc } as Record<string, unknown>
    delete legacy.character_height_ratios
    const emitted = await emitMarkdown(legacy as never)
    expect(typeof emitted).toBe('string')
    // 未指定（フィールド欠落）は空マップ扱いと同じく行を出さない。
    expect(emitted).not.toContain('character_height_ratios')
  })
})

describe('parseMarkdown 表示テキスト正準化のスコープガード end-to-end (#340)', () => {
  // 実 parse（Rust wasm）→ normalizeEvents（JS 二段目）を単一 .md フィクスチャで通し、
  // 「読ませる本文だけ正準化・それ以外（frontmatter / 見出し / 話者名 / アセットパス / 3連ハイフン /
  // 単独 --- 改頁）は不変」を 1 観点ずつ縛る。#308 の二段漏れ（片側だけ直して素の値が出る）と、
  // markdown hr との衝突（3連/単独 ---）を end-to-end で恒久固定する。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: a--b', // C8: chapter.title は不変（frontmatter 値・フェンス破綻せず parse 成功）
    '---',
    '',
    '## s1: 章--見出し', // C7: scene.title は不変（見出し）
    '',
    '[背景: a--b.png]', // C5: Background.path は不変（アセットパス）
    '',
    '**カコ--A**:', // C6: Dialog.character は不変（話者名）
    'そう……', // C2: … 連続の個数保持（そう…… → そう⋯⋯）
    'A---B', // C3: 3連ハイフンは本文でも不変（markdown hr 誤置換ガード）
    '',
    '---', // C4: 単独 --- は PageBreak（───化 / Dialog化しない）
    '',
    '次。',
    '',
  ].join('\n')

  const collectEvents = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))

  it('C2: `…` の個数を保持して正準化する（そう…… → そう⋯⋯）', async () => {
    // 先頭 Dialog（カコ--A）の 1 行目。… 2 連 → ⋯ 2 連（個数保持）。
    const events = collectEvents(await parseMarkdown(markdown))
    const dialog = events.find((e) => typeof e === 'object' && 'Dialog' in e)
    expect(dialog && 'Dialog' in dialog && dialog.Dialog.text[0]).toBe('そう⋯⋯')
  })

  it('C3: 本文中の 3 連ハイフン `A---B` は不変（markdown hr 誤置換ガード）', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const dialog = events.find((e) => typeof e === 'object' && 'Dialog' in e)
    // 2 行目は 3 連なので ── 化されずそのまま。
    expect(dialog && 'Dialog' in dialog && dialog.Dialog.text[1]).toBe('A---B')
  })

  it('C4: 単独 `---` 行は PageBreak として存在し、───化 / Dialog化しない', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    // 単独 --- は一級の PageBreak（JS 上は文字列 "PageBreak"）。
    expect(events).toContain('PageBreak')
    // 本文テキスト行に「───（誤正準化）」も「---（Dialog化）」も現れない。
    // （A---B は '───' とも '---' 単独とも一致しないので偽陽性にならない）。
    const bodyLines = events.flatMap((e) => {
      if (typeof e === 'object' && 'Dialog' in e) return e.Dialog.text
      if (typeof e === 'object' && 'Narration' in e) return e.Narration.text
      return []
    })
    expect(bodyLines).not.toContain('───')
    expect(bodyLines).not.toContain('---')
  })

  it('C5: `[背景: a--b.png]` のアセットパスは不変（a--b.png）', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const bg = events.find((e) => typeof e === 'object' && 'Background' in e)
    expect(bg && 'Background' in bg && bg.Background.path).toBe('a--b.png')
  })

  it('C6: 話者名 `カコ--A` は不変（Dialog.character）', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const dialog = events.find((e) => typeof e === 'object' && 'Dialog' in e)
    expect(dialog && 'Dialog' in dialog && dialog.Dialog.character).toBe('カコ--A')
  })

  it('C7: 見出しタイトル `章--見出し` は不変（scene.title）', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].title).toBe('章--見出し')
  })

  it('C8: frontmatter の chapter.title `a--b` は不変（フェンス破綻せず parse 成功）', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].title).toBe('a--b')
  })
})

describe('parseMarkdown RpgEvent 内会話の正準化スコープ end-to-end (#340 / S1)', () => {
  // 実 parse（Rust wasm）→ normalizeEvents（JS 二段目）で、`[イベント]`（RpgEvent）内の会話
  // （EventCommand::Dialog/Narration の text）が正準化され、話者名・`[NPC]` の message・NPC 名は
  // 不変であることを end-to-end で固定する。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## m: マップ',
    '',
    '[NPC 村人--A @1,1 色=#ffcc00]',
    'また--きて…', // 対象外: NpcData.message は不変
    '[/NPC]',
    '',
    '[イベント talk]',
    '**司会--A**:', // 対象外: 話者名は不変
    '待って--行かないで…', // 対象: RpgEvent Dialog.text → 待って──行かないで⋯
    '> 風が--吹いた…', // 対象: RpgEvent Narration.text → 風が──吹いた⋯
    '[/イベント]',
    '',
  ].join('\n')

  const collectEvents = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))

  it('RpgEvent 内の Dialog/Narration の text は正準化・話者名は不変', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const rpg = events.find((e) => typeof e === 'object' && 'RpgEvent' in e)
    if (!rpg || typeof rpg !== 'object' || !('RpgEvent' in rpg)) {
      throw new Error('RpgEvent not found')
    }
    const commands = rpg.RpgEvent.commands
    const dialog = commands.find((c) => c.type === 'Dialog')
    const narration = commands.find((c) => c.type === 'Narration')
    expect(dialog?.type === 'Dialog' && dialog.text).toEqual(['待って──行かないで⋯'])
    expect(dialog?.type === 'Dialog' && dialog.character).toBe('司会--A') // 話者名は不変
    expect(narration?.type === 'Narration' && narration.text).toEqual(['風が──吹いた⋯'])
  })

  it('対象外: `[NPC]` の message と NPC 名は不変', async () => {
    const events = collectEvents(await parseMarkdown(markdown))
    const npc = events.find((e) => typeof e === 'object' && 'Npc' in e)
    expect(npc && 'Npc' in npc && npc.Npc.message).toEqual(['また--きて…'])
    // NPC 名も対象外＝`--` を含んでも正準化されず不変（Rust 側と対称）。
    expect(npc && 'Npc' in npc && npc.Npc.name).toBe('村人--A')
  })
})

describe('parseMarkdown + normalizeEvents: RpgMap の encounter_rate/encounter_groups が normalize を生き残る (#517)', () => {
  // #172 で追加された encounter_rate/encounter_groups が normalizeEvents の RpgMap ブランチの
  // フィールド列挙リビルドから漏れ、常に undefined に潰れていた回帰テスト（#308/#310/#407/#508 に
  // 続く同型バグの5件目）。RpgMap ブランチを spread 方式に倒した修正が正しく効いていることを、
  // 実 parseMarkdown（WASM 同梱）経由で確認する。
  const markdownWithEncounter = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## m: マップ',
    '',
    '[マップ 3x3 タイル=32]',
    'GGG',
    'GGG',
    'GGG',
    '[/マップ]',
    '[エンカウント率: 1/16]',
    '[エンカウント群: slime, ghost]',
    '',
  ].join('\n')

  const markdownWithoutEncounter = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## m: マップ',
    '',
    '[マップ 3x3 タイル=32]',
    'GGG',
    'GGG',
    'GGG',
    '[/マップ]',
    '',
  ].join('\n')

  const findRpgMap = (doc: Awaited<ReturnType<typeof parseMarkdown>>) => {
    const events = doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))
    const rpgMap = events.find((e) => typeof e === 'object' && 'RpgMap' in e)
    if (!rpgMap || typeof rpgMap !== 'object' || !('RpgMap' in rpgMap)) {
      throw new Error('RpgMap not found')
    }
    return rpgMap.RpgMap
  }

  it('encounter_rate/encounter_groups が normalize 後も保持される', async () => {
    const map = findRpgMap(await parseMarkdown(markdownWithEncounter))
    expect(map.encounter_rate).toBe(16)
    expect(map.encounter_groups).toEqual(['slime', 'ghost'])
  })

  it('同じ RpgMap の既存フィールド（width/height/tiles）も引き続き保持される（spread化の非回帰）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownWithEncounter))
    expect(map.width).toBe(3)
    expect(map.height).toBe(3)
    expect(map.tiles.length).toBe(3)
  })

  it('未指定時は encounter_rate/encounter_groups が null に正規化される（undefined ではない）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownWithoutEncounter))
    expect(map.encounter_rate).toBeNull()
    expect(map.encounter_groups).toBeNull()
  })
})

describe('parseMarkdown + normalizeEvents: RpgMap encounter デシジョンテーブル未カバー行 (#517 P1/P3/P4/P5/P6/P7/P9)', () => {
  // 上の describe（#517 本体）は「両方指定」「両方未指定」の2行しか押さえていない。
  // ここでは spread 化した RpgMap ブランチのデシジョンテーブルで空いていた行
  // （rate のみ0/rateのみ正値/両方非trivialな組み合わせ/日本語ID/既存フィールド回帰/console出力）
  // を実 parseMarkdown（WASM 同梱）経由で埋める。

  const findRpgMap = (doc: Awaited<ReturnType<typeof parseMarkdown>>) => {
    const events = doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))
    const rpgMap = events.find((e) => typeof e === 'object' && 'RpgMap' in e)
    if (!rpgMap || typeof rpgMap !== 'object' || !('RpgMap' in rpgMap)) {
      throw new Error('RpgMap not found')
    }
    return rpgMap.RpgMap
  }

  const mapMarkdown = (extraLines: string[]) =>
    [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## m: マップ',
      '',
      '[マップ 3x3 タイル=32]',
      'GGG',
      'GGG',
      'GGG',
      '[/マップ]',
      ...extraLines,
      '',
    ].join('\n')

  const markdownRateZeroOnly = mapMarkdown(['[エンカウント率: 0]'])
  const markdownRatePositiveOnly = mapMarkdown(['[エンカウント率: 8]'])
  const markdownRateZeroWithGroups = mapMarkdown(['[エンカウント率: 0]', '[エンカウント群: slime]'])
  const markdownJapaneseGroups = mapMarkdown([
    '[エンカウント率: 4]',
    '[エンカウント群: スライム, ghost]',
  ])
  const markdownNoEncounterNoHeights = mapMarkdown([])
  const markdownWithHeights = mapMarkdown([
    '[壁高さ]',
    '1 2 1',
    '1 1 1',
    '1 2 1',
    '[/壁高さ]',
    '[床高さ]',
    '0 0 0',
    '0 0.25 0',
    '0 0 0',
    '[/床高さ]',
    '[天井高さ]',
    '1 1 1',
    '1 2 1',
    '1 1 1',
    '[/天井高さ]',
  ])

  it('P1: encounter_rate: 0のみ設定（groups未設定）時、rateは0のまま保持されnullに潰れない', async () => {
    const map = findRpgMap(await parseMarkdown(markdownRateZeroOnly))
    expect(map.encounter_rate).toBe(0)
    expect(map.encounter_groups).toBeNull()
  })

  it('P4: encounter_rateに正値のみ設定（groups未設定）時、rateは保持されgroupsはnullになる', async () => {
    const map = findRpgMap(await parseMarkdown(markdownRatePositiveOnly))
    expect(map.encounter_rate).toBe(8)
    expect(map.encounter_groups).toBeNull()
  })

  it('P3: encounter_rate:0 と encounter_groups が同時設定時、両方とも入力値のまま保持される（rate=0はgroups存在と両立し欠落しない）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownRateZeroWithGroups))
    expect(map.encounter_rate).toBe(0)
    expect(map.encounter_groups).toEqual(['slime'])
  })

  it('P7: encounter_groupsに日本語monster_idが混在しても文字化けせず保持される', async () => {
    const map = findRpgMap(await parseMarkdown(markdownJapaneseGroups))
    expect(map.encounter_groups).toEqual(['スライム', 'ghost'])
  })

  it('P5: wall_heights/floor_heights/ceiling_heightsが指定時は配列のまま保持される（spread化の非回帰）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownWithHeights))
    expect(map.wall_heights).toEqual([
      [1, 2, 1],
      [1, 1, 1],
      [1, 2, 1],
    ])
    expect(map.floor_heights).toEqual([
      [0, 0, 0],
      [0, 0.25, 0],
      [0, 0, 0],
    ])
    expect(map.ceiling_heights).toEqual([
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ])
  })

  it('P5: wall_heights/floor_heights/ceiling_heights未指定時はnullに正規化される（spread化の非回帰）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownNoEncounterNoHeights))
    expect(map.wall_heights).toBeNull()
    expect(map.floor_heights).toBeNull()
    expect(map.ceiling_heights).toBeNull()
  })

  it('P6: RpgMapの必須フィールド（width/height/tile_size/tiles）がspread後も型・値とも変化しない（tile_sizeを明示チェック）', async () => {
    const map = findRpgMap(await parseMarkdown(markdownWithHeights))
    expect(map.width).toBe(3)
    expect(map.height).toBe(3)
    expect(map.tile_size).toBe(32)
    expect(map.tiles).toEqual([
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ])
  })

  it('P9: 上記いずれの正規なケースでもnormalizeEvents実行中にconsole.warn/errorが出ない', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await parseMarkdown(markdownRateZeroOnly)
    await parseMarkdown(markdownRatePositiveOnly)
    await parseMarkdown(markdownRateZeroWithGroups)
    await parseMarkdown(markdownJapaneseGroups)
    await parseMarkdown(markdownWithHeights)
    await parseMarkdown(markdownNoEncounterNoHeights)

    expect(warnSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()

    warnSpy.mockRestore()
    errorSpy.mockRestore()
  })
})

describe('parseMarkdown + normalizeEvents: Telop が normalize を生き残る (#674)', () => {
  // #310/#378/#582 と同じ事故パターン（normalizeEvents の分岐を書き忘れると WASM が parse
  // した値が黙って落ちる）の回帰防止線。実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、
  // kv 省略時に position/seconds が既定値へ正規化され、kind が undefined でなく null に倒れる
  // ことを縛る（normalizeEvents の `telop.kind ?? null` を書き忘れると undefined のまま漏れる）。
  it('kv 省略の Telop が { text, position: "BottomRight", seconds: 4, kind: null } に正規化される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[テロップ: 到着から3日後]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      Telop: {
        text: '到着から3日後',
        position: 'BottomRight',
        seconds: 4,
        kind: null,
      },
    })
  })

  it('全指定の Telop（位置/秒/種別）が正しく正規化される', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[テロップ: 栞, 位置=左上, 秒=6, 種別=しおり]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      Telop: {
        text: '栞',
        position: 'TopLeft',
        seconds: 6,
        kind: 'しおり',
      },
    })
  })
})

describe('parseMarkdown: CameraMode イベントが実 WASM parser を通して正しく届く (#681)', () => {
  // #310/#378/#582/#674 と同じ回帰防止線。normalizeEvents は CameraMode に専用分岐を
  // 持たず末尾の汎用 `return event` に任せる設計（フィールドを列挙し直さないため
  // 「列挙し忘れて値が落ちる」罠自体が発生しない）が、それでも実 WASM 経由で正しく
  // 届くことを実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）で確認する。
  it('[カメラ: シアター] が Theater として届く（orientation 省略）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[カメラ: シアター]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      CameraMode: { mode: 'Theater' },
    })
  })

  it('[カメラ: ノベル] が Novel として届く', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[カメラ: ノベル]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      CameraMode: { mode: 'Novel' },
    })
  })

  it('[カメラ: シアター, 向き: 舞台] が Theater + Stage として届く', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[カメラ: シアター, 向き: 舞台]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      CameraMode: { mode: 'Theater', orientation: 'Stage' },
    })
  })

  // #682: elevation も orientation と同じ実 WASM 経由の回帰防止線。
  it('[カメラ: シアター, 仰角: 見上げ] が Theater + elevation:LookUp として届く', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[カメラ: シアター, 仰角: 見上げ]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      CameraMode: { mode: 'Theater', elevation: 'LookUp' },
    })
  })

  it('[カメラ: シアター, 向き: 舞台, 仰角: 見下ろし] が向き/仰角同時指定で届く', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s:',
      '',
      '[カメラ: シアター, 向き: 舞台, 仰角: 見下ろし]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events[0]).toEqual({
      CameraMode: { mode: 'Theater', orientation: 'Stage', elevation: 'LookDown' },
    })
  })
})

describe('parseMarkdown + normalizeDocument: telop_reserve が normalize を生き残る (#674)', () => {
  // fullscreen_image (#530/#547) と同じ流儀。normalizeDocument の列挙に telop_reserve を
  // 書き忘れると WASM が parse した値が /play runtime（DialogBox.setNovelBottomReserve）に届かず、
  // テロップ帯の予約が効かなくなる。false が null に潰れないことも合わせて縛る。
  function docWith(telopReserveLine?: string): string {
    const lines = ['---', 'engine: name-name', 'chapter: 1', 'title: t']
    if (telopReserveLine) lines.push(telopReserveLine)
    lines.push('---', '', '## s', '', '**A**:', 'x', '')
    return lines.join('\n')
  }

  it('telop_reserve: true → doc.telop_reserve === true', async () => {
    const doc = await parseMarkdown(docWith('telop_reserve: true'))
    expect(doc.telop_reserve).toBe(true)
  })

  it('telop_reserve: false → doc.telop_reserve === false（値が normalize を生き残る・false が null に潰れない）', async () => {
    const doc = await parseMarkdown(docWith('telop_reserve: false'))
    expect(doc.telop_reserve).toBe(false)
  })

  it('telop_reserve 省略 → doc.telop_reserve === null（未指定は下流で既定 false＝本文に半透明で重なる）', async () => {
    const doc = await parseMarkdown(docWith())
    expect(doc.telop_reserve).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: battle_layout / battle_background が normalize を生き残る (#736)', () => {
  // telop_reserve (#674) と同じ流儀。normalizeDocument の列挙に書き忘れると Rust 側は正しく parse
  // しているのに wasm 経由で undefined になり、戦闘画面のレイアウト指定が runtime に届かない。
  function docWith(...lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('battle_layout: side → doc.battle_layout === "side"', async () => {
    const doc = await parseMarkdown(docWith('battle_layout: side'))
    expect(doc.battle_layout).toBe('side')
  })

  it('battle_background → doc.battle_background にパスがそのまま届く', async () => {
    const doc = await parseMarkdown(docWith('battle_background: "bg/forest.webp"'))
    expect(doc.battle_background).toBe('bg/forest.webp')
  })

  it('両方省略 → どちらも null（未指定は下流で front・背景なし）', async () => {
    const doc = await parseMarkdown(docWith())
    expect(doc.battle_layout).toBeNull()
    expect(doc.battle_background).toBeNull()
  })

  it('空文字指定 → null に倒れる', async () => {
    const doc = await parseMarkdown(docWith('battle_layout: ""', 'battle_background: ""'))
    expect(doc.battle_layout).toBeNull()
    expect(doc.battle_background).toBeNull()
  })

  it('両方指定しても値が混ざらない', async () => {
    const doc = await parseMarkdown(
      docWith('battle_layout: side', 'battle_background: bg/cave.webp')
    )
    expect(doc.battle_layout).toBe('side')
    expect(doc.battle_background).toBe('bg/cave.webp')
  })

  it('2 章に増やして emit → 再 parse しても値が保持される（実 wasm の往復）', async () => {
    const doc = await parseMarkdown(docWith('battle_layout: side', 'battle_background: bg/a.webp'))
    const doc2 = { ...doc, chapters: [doc.chapters[0], { ...doc.chapters[0], number: 2 }] }
    const emitted = await emitMarkdown(doc2)
    const reparsed = await parseMarkdown(emitted)
    expect(reparsed.battle_layout).toBe('side')
    expect(reparsed.battle_background).toBe('bg/a.webp')
  })
})

describe('parseMarkdown + normalizeDocument: 舞台構造の背景板が normalize を生き残る (#683)', () => {
  // 実 wasm 境界（Assets.load 等をモックしないユニットテストとは別に、tsify のシリアライズ・
  // normalizeEvents の undefined 正規化まで含めた実経路）で `[背景板:]` を検証する。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[背景板: sky.png, depth: 10]',
    '[背景板: mountain.png, depth: 7]',
    '[背景板: tree.png]',
    '',
  ].join('\n')

  it('1シーン内の複数 [背景板:] が加算的に3つの独立イベントとして残る', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events).toEqual([
      { BackgroundBoard: { path: 'sky.png', depth: 10 } },
      { BackgroundBoard: { path: 'mountain.png', depth: 7 } },
      { BackgroundBoard: { path: 'tree.png', depth: 0 } },
    ])
  })

  it('emitMarkdown → 再 parse の round-trip で構文・値が保たれる', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[背景板: sky.png, depth: 10]')
    expect(emitted).toContain('[背景板: mountain.png, depth: 7]')
    // depth 既定値 0 は round-trip 安定のため無出力になる。
    expect(emitted).toContain('[背景板: tree.png]')
    expect(emitted).not.toContain('tree.png, depth')

    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

describe('parseMarkdown + normalizeDocument: 舞台構造の大道具が normalize を生き残る (#692)', () => {
  // 実 wasm 境界（Assets.load 等をモックしないユニットテストとは別に、tsify のシリアライズ・
  // normalizeEvents の undefined 正規化まで含めた実経路）で `[大道具:]` を検証する。
  // BackgroundBoard 用ブロック（#683、上記）の対称版。PropLayer は BackgroundBoardLayer と
  // 同じ computeBoardPlacement を再利用する cover-fit 配置のため、正規化仕様も同一。
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[大道具: 机.png, depth: 3]',
    '[大道具: 椅子.png, depth: 1]',
    '[大道具: 棚.png]',
    '',
  ].join('\n')

  it('path/depth が欠落・変質せず、depth 省略時は0として正規化される', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events).toEqual([
      { Prop: { path: '机.png', depth: 3 } },
      { Prop: { path: '椅子.png', depth: 1 } },
      { Prop: { path: '棚.png', depth: 0 } },
    ])
  })

  it('1シーン内の複数 [大道具:] が加算的に3つの独立イベントとして残る', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events.filter((e) => typeof e === 'object' && e !== null && 'Prop' in e)).toHaveLength(3)
  })

  it('emitMarkdown → 再 parse の round-trip で構文・値が保たれる', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[大道具: 机.png, depth: 3]')
    expect(emitted).toContain('[大道具: 椅子.png, depth: 1]')
    // depth 既定値 0 は round-trip 安定のため無出力になる。
    expect(emitted).toContain('[大道具: 棚.png]')
    expect(emitted).not.toContain('棚.png, depth')

    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

describe('parseMarkdown + normalizeEvents: Dialog/Enter の depth が normalize を生き残る (#694 must-1回帰防止)', () => {
  // PR #709 セルフレビュー must-1: normalizeEvents の Dialog/Enter 分岐はフィールド列挙リビルド
  // 方式のため、#694 で追加した depth を列挙に足し忘れると Rust 側は正しく parse しているのに
  // wasm 境界（normalizeEvents）で黙って undefined に落ちる（#308/#310/#407/#508/#517 と同型の事故）。
  // CharacterLayer.test.ts や parser.rs の単体テストはこの wasm 正規化層を経由しないため検出できない。
  // 実 parseMarkdown（WASM_BASE64 同梱・fetch 不要）を通し、本番エントリポイント経由で
  // depth が Dialog/Enter イベントに届くことを固定する。
  const findDialog = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && e !== null && 'Dialog' in e) as
      | { Dialog: { depth?: number | null } }
      | undefined

  const findEnter = (doc: Awaited<ReturnType<typeof parseMarkdown>>) =>
    doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && e !== null && 'Enter' in e) as
      | { Enter: { depth?: number | null } }
      | undefined

  it('話者行の depth: N が Dialog.depth として normalize を生き残る', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s: t',
      '',
      '**カコ** (笑顔, 左, depth: 3):',
      'セリフ',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(findDialog(doc)?.Dialog.depth).toBe(3)
  })

  it('depth 未指定の Dialog は depth が null に正規化される（undefined ではない）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s: t',
      '',
      '**カコ**:',
      'セリフ',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(findDialog(doc)?.Dialog.depth).toBeNull()
  })

  it('[登場: 名前 (表情, 位置, depth: N)] の depth が Enter.depth として normalize を生き残る', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s: t',
      '',
      '[登場: せお (theo/akarame, 左, depth: 5)]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(findEnter(doc)?.Enter.depth).toBe(5)
  })

  it('depth 未指定の Enter は depth が null に正規化される（undefined ではない）', async () => {
    const markdown = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## s: t',
      '',
      '[登場: せお (theo/akarame, 左)]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(markdown)
    expect(findEnter(doc)?.Enter.depth).toBeNull()
  })
})

// #725: 無条件ジャンプ。wasm 再生成の取りこぼし（旧 wasm は [ジャンプ:] を未知行として落とす）を検知する。
describe('parseMarkdown / emitMarkdown: [ジャンプ: ID] (#725)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## a: t',
    '',
    '**A**:',
    'x',
    '',
    '[条件: f]',
    '[ジャンプ: 2-1]',
    '[/条件]',
    '[ジャンプ:  1-2 ]',
    '[ジャンプ: ]',
    '',
  ].join('\n')

  it('実 wasm 経路で Jump イベントになり、条件内・trim・空無視が効く', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events).toContainEqual({
      Condition: { flag: 'f', events: [{ Jump: { target: '2-1' } }] },
    })
    const jumps = events.filter((e) => typeof e === 'object' && e !== null && 'Jump' in e)
    expect(jumps).toEqual([{ Jump: { target: '1-2' } }])
  })

  it('emitMarkdown で [ジャンプ: ID] に往復する', async () => {
    const doc = await parseMarkdown(markdown)
    const out = await emitMarkdown(doc)
    expect(out).toContain('[ジャンプ: 1-2]')
    expect(out).toContain('[ジャンプ: 2-1]')
    const doc2 = await parseMarkdown(out)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

describe('parseMarkdown + normalizeDocument: sprite_style が normalize を生き残る (#737)', () => {
  // battle_layout (#736) と同じ流儀。normalizeDocument の列挙に書き忘れると Rust 側は正しく parse
  // しているのに wasm 経由で undefined になり、戦闘スプライトの表示スタイル指定が runtime に届かない。
  function docWith(...lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('sprite_style: acrylic → doc.sprite_style === "acrylic"', async () => {
    const doc = await parseMarkdown(docWith('sprite_style: acrylic'))
    expect(doc.sprite_style).toBe('acrylic')
  })

  it('未指定 → null（undefined ではない）', async () => {
    const doc = await parseMarkdown(docWith())
    expect(doc.sprite_style).toBeNull()
  })

  it('空文字指定 → null に倒れる', async () => {
    const doc = await parseMarkdown(docWith('sprite_style: ""'))
    expect(doc.sprite_style).toBeNull()
  })

  it('3 つの戦闘フィールドを同時指定しても値が混ざらない', async () => {
    const doc = await parseMarkdown(
      docWith('battle_layout: side', 'battle_background: bg/cave.webp', 'sprite_style: acrylic')
    )
    expect(doc.battle_layout).toBe('side')
    expect(doc.battle_background).toBe('bg/cave.webp')
    expect(doc.sprite_style).toBe('acrylic')
  })

  it('複数章の doc でも doc 直下に保持され、emit → 再 parse で往復する（実 wasm）', async () => {
    const doc = await parseMarkdown(docWith('sprite_style: acrylic'))
    const doc2 = { ...doc, chapters: [doc.chapters[0], { ...doc.chapters[0], number: 2 }] }
    expect(doc2.sprite_style).toBe('acrylic')
    const emitted = await emitMarkdown(doc2)
    const reparsed = await parseMarkdown(emitted)
    // 章ごとの frontmatter に同じ値が出力され、再 parse（先頭章）でも保持される
    expect(emitted.match(/^sprite_style: "acrylic"$/gm)).toHaveLength(2)
    expect(reparsed.sprite_style).toBe('acrylic')
  })
})

describe('parseMarkdown + normalizeDocument: window_style が normalize を生き残る (#744)', () => {
  // sprite_style (#737) と同じ流儀。normalizeDocument の列挙に書き忘れると wasm 経由で undefined になる。
  function docWith(...lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('window_style: ff-blue → doc.window_style === "ff-blue"', async () => {
    const doc = await parseMarkdown(docWith('window_style: ff-blue'))
    expect(doc.window_style).toBe('ff-blue')
  })

  it('未指定 → null（undefined ではない）', async () => {
    const doc = await parseMarkdown(docWith())
    expect(doc.window_style).toBeNull()
  })

  it('空文字指定 → null に倒れる', async () => {
    const doc = await parseMarkdown(docWith('window_style: ""'))
    expect(doc.window_style).toBeNull()
  })

  it('battle_layout / sprite_style / window_style を併用しても全て生存する', async () => {
    const doc = await parseMarkdown(
      docWith('battle_layout: side', 'sprite_style: acrylic', 'window_style: ff-blue')
    )
    expect(doc.battle_layout).toBe('side')
    expect(doc.sprite_style).toBe('acrylic')
    expect(doc.window_style).toBe('ff-blue')
  })

  it('未知値は parser では正規化されず素通しする', async () => {
    const doc = await parseMarkdown(docWith('window_style: foo'))
    expect(doc.window_style).toBe('foo')
  })
})

describe('parseMarkdown + normalizeDocument: battle_background_tone / dof が normalize を生き残る (#753)', () => {
  // window_style (#744) と同じ流儀。normalizeDocument の列挙に書き忘れると wasm 経由で undefined になる。
  function docWith(...lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('battle_background_tone: off → "off"', async () => {
    const doc = await parseMarkdown(docWith('battle_background_tone: off'))
    expect(doc.battle_background_tone).toBe('off')
  })

  it('battle_background_dof: on → "on"', async () => {
    const doc = await parseMarkdown(docWith('battle_background_dof: on'))
    expect(doc.battle_background_dof).toBe('on')
  })

  it('battle_log_typewriter: on → "on"、未指定 → null (#755)', async () => {
    const doc = await parseMarkdown(docWith('battle_log_typewriter: on'))
    expect(doc.battle_log_typewriter).toBe('on')
    expect((await parseMarkdown(docWith())).battle_log_typewriter).toBeNull()
  })

  it('未指定 → 両方 null（undefined ではない）', async () => {
    const doc = await parseMarkdown(docWith())
    expect(doc.battle_background_tone).toBeNull()
    expect(doc.battle_background_dof).toBeNull()
  })

  it('空文字指定 → 両方 null に倒れる', async () => {
    const doc = await parseMarkdown(
      docWith('battle_background_tone: ""', 'battle_background_dof: ""')
    )
    expect(doc.battle_background_tone).toBeNull()
    expect(doc.battle_background_dof).toBeNull()
  })

  it('未知値は parser では正規化されず素通しする', async () => {
    const doc = await parseMarkdown(
      docWith('battle_background_tone: foo', 'battle_background_dof: bar')
    )
    expect(doc.battle_background_tone).toBe('foo')
    expect(doc.battle_background_dof).toBe('bar')
  })

  it('battle_layout / sprite_style / window_style / tone / dof を併用しても全て生存する', async () => {
    const doc = await parseMarkdown(
      docWith(
        'battle_layout: side',
        'sprite_style: acrylic',
        'window_style: ff-blue',
        'battle_background_tone: off',
        'battle_background_dof: on'
      )
    )
    expect(doc.battle_layout).toBe('side')
    expect(doc.sprite_style).toBe('acrylic')
    expect(doc.window_style).toBe('ff-blue')
    expect(doc.battle_background_tone).toBe('off')
    expect(doc.battle_background_dof).toBe('on')
  })
})

describe('parseMarkdown + normalizeDocument: battle_log_typewriter の追加観点 (#755 QA)', () => {
  function docWith(...lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('空文字指定 → null に倒れる', async () => {
    expect(
      (await parseMarkdown(docWith('battle_log_typewriter: ""'))).battle_log_typewriter
    ).toBeNull()
  })

  it('値なし → null（undefined ではない）', async () => {
    const doc = await parseMarkdown(docWith('battle_log_typewriter:'))
    expect(doc.battle_log_typewriter).toBeNull()
  })

  it('未知値は parser では正規化されず素通しする', async () => {
    const doc = await parseMarkdown(docWith('battle_log_typewriter: foo'))
    expect(doc.battle_log_typewriter).toBe('foo')
  })

  it('他の戦闘キーと併用しても全て生存する', async () => {
    const doc = await parseMarkdown(
      docWith(
        'battle_layout: side',
        'sprite_style: acrylic',
        'window_style: ff-blue',
        'battle_background_tone: off',
        'battle_background_dof: on',
        'battle_log_typewriter: on'
      )
    )
    expect(doc.battle_layout).toBe('side')
    expect(doc.sprite_style).toBe('acrylic')
    expect(doc.window_style).toBe('ff-blue')
    expect(doc.battle_background_tone).toBe('off')
    expect(doc.battle_background_dof).toBe('on')
    expect(doc.battle_log_typewriter).toBe('on')
  })
})

describe('parseMarkdown + normalizeDocument: battle_atb / battle_atb_mode が normalize を生き残る (#205)', () => {
  // 過去事故（#310/#378/#436/#440/#442）＝新しい frontmatter が Rust parser か normalizeDocument の
  // どちらかで黙って消える、の再発防止。実 parseMarkdown（WASM 同梱）を通して縛る。
  function docWith(lines: string[]): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')
  }

  it('battle_atb: on / battle_atb_mode: active が doc に残る', async () => {
    const doc = await parseMarkdown(docWith(['battle_atb: on', 'battle_atb_mode: active']))
    expect(doc.battle_atb).toBe('on')
    expect(doc.battle_atb_mode).toBe('active')
  })

  it('引用符つき・大文字の値も生のまま透過する（正規化は rpgProjectFromDoc の責務）', async () => {
    const doc = await parseMarkdown(docWith(['battle_atb: "ON"', 'battle_atb_mode: "Wait"']))
    expect(doc.battle_atb).toBe('ON')
    expect(doc.battle_atb_mode).toBe('Wait')
  })

  it('battle_atb_mode だけ指定しても mode は残り、battle_atb は null', async () => {
    const doc = await parseMarkdown(docWith(['battle_atb_mode: active']))
    expect(doc.battle_atb).toBeNull()
    expect(doc.battle_atb_mode).toBe('active')
  })

  it('省略・空値は null（undefined にも空文字にもならない）', async () => {
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_atb).toBeNull()
    expect(none.battle_atb_mode).toBeNull()
    const empty = await parseMarkdown(docWith(['battle_atb:', 'battle_atb_mode: ""']))
    expect(empty.battle_atb).toBeNull()
    expect(empty.battle_atb_mode).toBeNull()
  })

  it('emit → parse の往復で値が保たれる', async () => {
    const doc = await parseMarkdown(docWith(['battle_atb: on', 'battle_atb_mode: active']))
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_atb).toBe('on')
    expect(again.battle_atb_mode).toBe('active')
  })
})

describe('parseMarkdown + normalizeDocument: battle_command_layout / battle_command_labels が生き残る (#204)', () => {
  const docWith = (lines: string[]): string =>
    [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')

  it('実 WASM パーサ経由で doc に残り、未指定は null', async () => {
    const doc = await parseMarkdown(
      docWith(['battle_command_layout: cross', 'battle_command_labels: "attack=斬る, spell=魔石"'])
    )
    expect(doc.battle_command_layout).toBe('cross')
    expect(doc.battle_command_labels).toBe('attack=斬る, spell=魔石')
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_command_layout).toBeNull()
    expect(none.battle_command_labels).toBeNull()
  })

  it('labels だけ指定したとき layout は null（逆も同様）', async () => {
    const labelsOnly = await parseMarkdown(docWith(['battle_command_labels: "attack=斬る"']))
    expect(labelsOnly.battle_command_labels).toBe('attack=斬る')
    expect(labelsOnly.battle_command_layout).toBeNull()
    const layoutOnly = await parseMarkdown(docWith(['battle_command_layout: cross']))
    expect(layoutOnly.battle_command_layout).toBe('cross')
    expect(layoutOnly.battle_command_labels).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: battle_presentation / ポーズ が生き残る (#745)', () => {
  const docWith = (lines: string[], body: string[] = []): string =>
    [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## 1-1: シーン',
      '',
      ...body,
      '**A**:',
      'x',
      '',
    ].join('\n')

  it('実 WASM パーサ経由で doc に残り、未指定は null', async () => {
    const doc = await parseMarkdown(docWith(['battle_presentation: ff']))
    expect(doc.battle_presentation).toBe('ff')
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_presentation).toBeNull()
  })

  it('battle_motion / battle_enemy_list (#956 / #954) も実 WASM パーサ経由で残り、未指定は null', async () => {
    const doc = await parseMarkdown(docWith(['battle_motion: snappy', 'battle_enemy_list: window']))
    expect(doc.battle_motion).toBe('snappy')
    expect(doc.battle_enemy_list).toBe('window')
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_motion).toBeNull()
    expect(none.battle_enemy_list).toBeNull()
  })

  it('モンスターの レベル: (#898) が実 WASM パーサ経由で残る（不正値は警告して無し）', async () => {
    const md = (body: string[]) =>
      [
        '---',
        'engine: name-name',
        'chapter: 1',
        'title: t',
        '---',
        '',
        '## data: マスター',
        '',
        '[モンスター m]',
        '名前: M',
        'HP: 5',
        ...body,
        '[/モンスター]',
        '',
      ].join('\n')
    const levelOf = (doc: Awaited<ReturnType<typeof parseMarkdown>>) => {
      const ev = doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))
      const m = ev.find((x) => typeof x === 'object' && 'Monster' in x)
      return m && 'Monster' in m ? m.Monster.level : undefined
    }
    expect(levelOf(await parseMarkdown(md(['レベル: 25'])))).toBe(25)
    expect(levelOf(await parseMarkdown(md(['Lv: 500'])))).toBe(99)
    expect(levelOf(await parseMarkdown(md([])))).toBeUndefined()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(levelOf(await parseMarkdown(md(['レベル: 高い'])))).toBeUndefined()
      expect(warn.mock.calls.some((c) => String(c[0]).includes('invalid monster level'))).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })

  it('battle_enemy_list (#954) と [感情:] (#943 / #946) が同じ wasm で両方通る', async () => {
    const doc = await parseMarkdown(
      docWith(
        ['battle_enemy_list: window', 'field_emotions: data/emotions.json'],
        ['[感情: 主人公, びっくり]', '']
      )
    )
    expect(doc.battle_enemy_list).toBe('window')
    expect(doc.field_emotions).toBe('data/emotions.json')
    const emotions = doc.chapters[0].scenes[0].events.filter(
      (e) => typeof e === 'object' && 'Emotion' in e
    )
    expect(emotions).toHaveLength(1)
  })

  it('パーティ・モンスター定義の ポーズ: が poses として残る', async () => {
    const doc = await parseMarkdown(
      docWith(
        [],
        [
          '[パーティ hero]',
          '名前: ゆうしゃ',
          'HP: 20',
          'ATK: 5',
          'DEF: 3',
          'AGI: 4',
          'ポーズ: idle=a.png, slash=b.png',
          '[/パーティ]',
          '',
          '[モンスター slime]',
          '名前: スライム',
          'HP: 5',
          'ATK: 1',
          'DEF: 1',
          'AGI: 1',
          'EXP: 1',
          'GOLD: 1',
          'ポーズ: down=d.png',
          '[/モンスター]',
          '',
        ]
      )
    )
    const events = doc.chapters.flatMap((c) => c.scenes.flatMap((s) => s.events))
    const party = events.find((e) => typeof e === 'object' && 'PartyMember' in e) as
      | { PartyMember: { poses?: Record<string, string> } }
      | undefined
    expect(party?.PartyMember.poses).toEqual({ idle: 'a.png', slash: 'b.png' })
    const mon = events.find((e) => typeof e === 'object' && 'Monster' in e) as
      | { Monster: { poses?: Record<string, string> } }
      | undefined
    expect(mon?.Monster.poses).toEqual({ down: 'd.png' })
    // emit に戻しても ポーズ: 行が出る（Record → BTreeMap の往復）
    const again = await emitMarkdown(doc)
    expect(again).toContain('ポーズ: idle=a.png, slash=b.png')
    expect(again).toContain('ポーズ: down=d.png')
  })
})

describe('parseMarkdown + normalizeDocument: battle_transition が生き残る (#830)', () => {
  const docWith = (lines: string[]): string =>
    [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...lines,
      '---',
      '',
      '## s',
      '',
      '**A**:',
      'x',
      '',
    ].join('\n')

  it('実 WASM パーサ経由で doc に残り、未指定・空は null', async () => {
    expect((await parseMarkdown(docWith(['battle_transition: ff']))).battle_transition).toBe('ff')
    expect((await parseMarkdown(docWith([]))).battle_transition).toBeNull()
    expect((await parseMarkdown(docWith(['battle_transition:']))).battle_transition).toBeNull()
  })
})

describe('parseMarkdown + normalizeDocument: 敵のグリッド・サイズ・倍率が normalize を生き残る (#839)', () => {
  // 新しい frontmatter / ブロックキーが Rust parser か normalizeDocument で黙って消える事故（#310/#378）の再発防止。
  // 実 parseMarkdown（WASM 同梱）を通して縛る。
  function docWith(front: string[], body: string[] = []): string {
    return [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      ...front,
      '---',
      '',
      '## data: マスター',
      '',
      ...body,
    ].join('\n')
  }
  const monster = (extra: string[]): string[] => [
    '[モンスター m]',
    '名前: M',
    'HP: 5',
    ...extra,
    '[/モンスター]',
    '',
  ]
  function monsterOf(doc: Awaited<ReturnType<typeof parseMarkdown>>): {
    size?: { w: number; h: number }
    scale?: number
  } {
    const ev = doc.chapters
      .flatMap((c) => c.scenes.flatMap((s) => s.events))
      .find((e) => typeof e === 'object' && 'Monster' in e) as
      | { Monster: { size?: { w: number; h: number }; scale?: number } }
      | undefined
    return ev!.Monster
  }

  it('battle_enemy_grid / battle_enemy_window_overlap が doc に残り、省略・空値は null', async () => {
    const doc = await parseMarkdown(
      docWith(['battle_enemy_grid: 6x2', 'battle_enemy_window_overlap: 0.3'])
    )
    expect(doc.battle_enemy_grid).toBe('6x2')
    expect(doc.battle_enemy_window_overlap).toBe('0.3')
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_enemy_grid).toBeNull()
    expect(none.battle_enemy_window_overlap).toBeNull()
    const empty = await parseMarkdown(
      docWith(['battle_enemy_grid:', 'battle_enemy_window_overlap: ""'])
    )
    expect(empty.battle_enemy_grid).toBeNull()
    expect(empty.battle_enemy_window_overlap).toBeNull()
  })

  it('battle_enemy_grid_extent / battle_enemy_window_overlap_bottom / battle_party_layout が doc に残り、省略・空値は null (#1178)', async () => {
    const doc = await parseMarkdown(
      docWith([
        'battle_enemy_window_overlap: 0.5',
        'battle_enemy_window_overlap_bottom: 0.4',
        'battle_enemy_grid_extent: wide',
        'battle_party_layout: tall',
      ])
    )
    expect(doc.battle_enemy_window_overlap).toBe('0.5')
    expect(doc.battle_enemy_window_overlap_bottom).toBe('0.4')
    expect(doc.battle_enemy_grid_extent).toBe('wide')
    expect(doc.battle_party_layout).toBe('tall')
    const none = await parseMarkdown(docWith([]))
    expect(none.battle_enemy_grid_extent).toBeNull()
    expect(none.battle_enemy_window_overlap_bottom).toBeNull()
    expect(none.battle_party_layout).toBeNull()
    expect((await parseMarkdown(docWith(['battle_party_layout:']))).battle_party_layout).toBeNull()
  })

  it('battle_text_overflow が doc に残り（他のキーと取り違えない）、省略・空値は null、emit→parse で往復する (#1183)', async () => {
    const doc = await parseMarkdown(
      docWith(['battle_enemy_grid_align: center', 'battle_text_overflow: scroll'])
    )
    expect(doc.battle_text_overflow).toBe('scroll')
    expect(doc.battle_enemy_grid_align).toBe('center')
    expect((await parseMarkdown(docWith([]))).battle_text_overflow).toBeNull()
    expect(
      (await parseMarkdown(docWith(['battle_text_overflow:']))).battle_text_overflow
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_text_overflow).toBe('scroll')
  })

  it('trace が doc に残り（他のキーと取り違えない）、省略・空値は null、emit→parse で往復する (#1197)', async () => {
    const doc = await parseMarkdown(docWith(['battle_text_overflow: scroll', 'trace: on']))
    expect(doc.trace).toBe('on')
    expect(doc.battle_text_overflow).toBe('scroll')
    expect((await parseMarkdown(docWith([]))).trace).toBeNull()
    expect((await parseMarkdown(docWith(['trace:']))).trace).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.trace).toBe('on')
  })

  it('battle_atb_switch が doc に残り（battle_atb と取り違えない）、省略・空値は null、emit→parse で往復する (#1195)', async () => {
    const doc = await parseMarkdown(docWith(['battle_atb: on', 'battle_atb_switch: on']))
    expect(doc.battle_atb_switch).toBe('on')
    expect(doc.battle_atb).toBe('on')
    expect((await parseMarkdown(docWith(['battle_atb: on']))).battle_atb_switch).toBeNull()
    expect((await parseMarkdown(docWith(['battle_atb_switch:']))).battle_atb_switch).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_atb_switch).toBe('on')
  })

  it('battle_target_cursor が doc に残り、省略・空値は null、emit→parse で往復する (#1189)', async () => {
    const doc = await parseMarkdown(docWith(['battle_target_cursor: ff']))
    expect(doc.battle_target_cursor).toBe('ff')
    expect((await parseMarkdown(docWith(['battle_atb: on']))).battle_target_cursor).toBeNull()
    expect(
      (await parseMarkdown(docWith(['battle_target_cursor:']))).battle_target_cursor
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_target_cursor).toBe('ff')
  })

  it('battle_weak_threshold が doc に残り、省略・空値は null、emit→parse で往復する (#1194)', async () => {
    const doc = await parseMarkdown(docWith(['battle_weak_threshold: 0.25']))
    expect(doc.battle_weak_threshold).toBe('0.25')
    expect((await parseMarkdown(docWith([]))).battle_weak_threshold).toBeNull()
    expect(
      (await parseMarkdown(docWith(['battle_weak_threshold:']))).battle_weak_threshold
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_weak_threshold).toBe('0.25')
  })

  it('dialog_font_size / dialog_window_height / dialog_name_style が doc に残り（dialog_style と取り違えない）、省略・空値は null (#1184)', async () => {
    const doc = await parseMarkdown(
      docWith([
        'dialog_style: ff',
        'dialog_font_size: battle',
        'dialog_window_height: 0.36',
        'dialog_name_style: plate',
      ])
    )
    expect(doc.dialog_style).toBe('ff')
    expect(doc.dialog_font_size).toBe('battle')
    expect(doc.dialog_window_height).toBe('0.36')
    expect(doc.dialog_name_style).toBe('plate')
    const none = await parseMarkdown(docWith([]))
    expect(none.dialog_font_size).toBeNull()
    expect(none.dialog_window_height).toBeNull()
    expect(none.dialog_name_style).toBeNull()
    expect((await parseMarkdown(docWith(['dialog_name_style:']))).dialog_name_style).toBeNull()
  })

  it('battle_enemy_grid_align が doc に残り（grid と取り違えない）、省略・空値は null (#1178)', async () => {
    const doc = await parseMarkdown(
      docWith(['battle_enemy_grid: 6x2', 'battle_enemy_grid_align: center'])
    )
    expect(doc.battle_enemy_grid).toBe('6x2')
    expect(doc.battle_enemy_grid_align).toBe('center')
    expect((await parseMarkdown(docWith([]))).battle_enemy_grid_align).toBeNull()
    expect(
      (await parseMarkdown(docWith(['battle_enemy_grid_align:']))).battle_enemy_grid_align
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_enemy_grid_align).toBe('center')
  })

  it('sprite_style_base_back_edge が doc に残り、省略・空値は null、往復で保たれる (#1187)', async () => {
    const doc = await parseMarkdown(docWith(['sprite_style_base_back_edge: thin']))
    expect(doc.sprite_style_base_back_edge).toBe('thin')
    expect((await parseMarkdown(docWith([]))).sprite_style_base_back_edge).toBeNull()
    expect(
      (await parseMarkdown(docWith(['sprite_style_base_back_edge:']))).sprite_style_base_back_edge
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.sprite_style_base_back_edge).toBe('thin')
  })

  it('field_menu_status_layout が doc に残り、省略・空値は null、往復で保たれる (#1191)', async () => {
    const doc = await parseMarkdown(docWith(['field_menu_status_layout: ff']))
    expect(doc.field_menu_status_layout).toBe('ff')
    expect((await parseMarkdown(docWith([]))).field_menu_status_layout).toBeNull()
    expect(
      (await parseMarkdown(docWith(['field_menu_status_layout:']))).field_menu_status_layout
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.field_menu_status_layout).toBe('ff')
  })

  it('field_menu_exp が doc に残り、省略・空値は null、往復で保たれる (#1186)', async () => {
    const doc = await parseMarkdown(docWith(['field_menu_exp: on']))
    expect(doc.field_menu_exp).toBe('on')
    expect((await parseMarkdown(docWith([]))).field_menu_exp).toBeNull()
    expect((await parseMarkdown(docWith(['field_menu_exp:']))).field_menu_exp).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.field_menu_exp).toBe('on')
  })

  it('field_menu_use_message が doc に残り、省略・空値は null、往復で保たれる (#1185)', async () => {
    const doc = await parseMarkdown(docWith(['field_menu_use_message: off']))
    expect(doc.field_menu_use_message).toBe('off')
    expect((await parseMarkdown(docWith([]))).field_menu_use_message).toBeNull()
    expect(
      (await parseMarkdown(docWith(['field_menu_use_message:']))).field_menu_use_message
    ).toBeNull()
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.field_menu_use_message).toBe('off')
  })

  it('emit → parse の往復で frontmatter が保たれる', async () => {
    const doc = await parseMarkdown(
      docWith(['battle_enemy_grid: 6x2', 'battle_enemy_window_overlap: 0.3'])
    )
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.battle_enemy_grid).toBe('6x2')
    expect(again.battle_enemy_window_overlap).toBe('0.3')
  })

  it('モンスターの サイズ: / 倍率: が size / scale として残る。未指定は無し', async () => {
    const doc = await parseMarkdown(docWith([], monster(['サイズ: 2x1', '倍率: 0.5'])))
    expect(monsterOf(doc)).toMatchObject({ size: { w: 2, h: 1 }, scale: 0.5 })
    const alias = await parseMarkdown(docWith([], monster(['size: ２×２', 'scale: 3'])))
    expect(monsterOf(alias)).toMatchObject({ size: { w: 2, h: 2 }, scale: 1 })
    const wide = await parseMarkdown(docWith([], monster(['倍率: ０.５'])))
    expect(monsterOf(wide).scale).toBe(0.5)
    const plain = await parseMarkdown(docWith([], monster([])))
    expect(monsterOf(plain).size).toBeUndefined()
    expect(monsterOf(plain).scale).toBeUndefined()
  })

  it('不正な サイズ: / 倍率: は警告して未指定（1x1・倍率 1）になる', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const doc = await parseMarkdown(docWith([], monster(['サイズ: big', '倍率: abc'])))
      expect(monsterOf(doc).size).toBeUndefined()
      expect(monsterOf(doc).scale).toBeUndefined()
      // 警告が出ること（消すと落ちる）。サイズ・倍率で 1 回ずつ
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.filter((m) => m.includes('invalid monster size'))).toHaveLength(1)
      expect(msgs.filter((m) => m.includes('invalid monster scale'))).toHaveLength(1)
      expect(warn).toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('emit → parse の往復で size / scale が保たれる', async () => {
    const doc = await parseMarkdown(docWith([], monster(['サイズ: 1x2', '倍率: 0.75'])))
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(monsterOf(again)).toMatchObject({ size: { w: 1, h: 2 }, scale: 0.75 })
  })
})

describe('parseMarkdown: 読み捨て警告の行番号は元ファイルの行番号 (#1001)', () => {
  it('[条件:] の中の未知の [笑] は、条件ブロック基準でなく元ファイルの行番号で警告する', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const src = [
        '---',
        'engine: name-name',
        'chapter: 1',
        'title: "t"',
        '---',
        '',
        '## 1-1: s',
        '',
        '**カコ** (a, 左):',
        'こんにちは',
        '',
        '[条件: f]',
        '**カコ** (a, 左):',
        'やあ',
        '[笑]',
        '[/条件]',
        '',
      ].join('\n')
      await parseMarkdown(src)
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      const hit = msgs.filter((m) => m.includes('未知のディレクティブ'))
      expect(hit).toHaveLength(1)
      expect(hit[0]).toContain('15 行目')
      expect(hit[0]).toContain('[笑]')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('parseMarkdown: ブロック内専用コマンドのトップレベル警告 (#1001)', () => {
  const head = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: "t"',
    '---',
    '',
    '## 1-1: s',
    '',
  ].join('\n')

  it('トップレベルの [戦闘: g] は「ブロック内専用」の警告を console.warn に出し、[イベント] 内では出ない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await parseMarkdown(`${head}\n[戦闘: g]\n`)
      let msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.filter((m) => m.includes('ブロック内専用'))).toHaveLength(1)
      expect(msgs.join('\n')).toContain('9 行目')
      expect(msgs.join('\n')).not.toContain('未知のディレクティブ')

      warn.mockClear()
      await parseMarkdown(`${head}\n[イベント e]\n[戦闘: g]\n[/イベント]\n`)
      msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.filter((m) => m.includes('ブロック内専用'))).toHaveLength(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('[/イベント] が無いと、行番号つきの警告が console.warn に出る', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await parseMarkdown(`${head}\n[イベント e]\n> ナレ\n`)
      const msgs = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('[/イベント]'))
      expect(msgs).toHaveLength(1)
      expect(msgs[0]).toContain('9 行目')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('parseMarkdown + normalizeDocument: battle_commands / わざ が生き残る (#873)', () => {
  const doc = (fm: string, body = '') =>
    `---\nengine: name-name\nchapter: 1\ntitle: "t"\n${fm}---\n## data: マスター\n${body}\n`

  it('battle_commands は wasm 経由で文字列のまま届き、未指定は null', async () => {
    const d = await parseMarkdown(doc('battle_commands: "skill, spell, item, escape"\n'))
    expect(d.battle_commands).toBe('skill, spell, item, escape')
    expect((await parseMarkdown(doc(''))).battle_commands).toBeNull()
  })

  it('パーティの わざ: は abilities（書いた順）として届き、無ければ undefined', async () => {
    const d = await parseMarkdown(
      doc(
        '',
        '[パーティ hero]\n名前: ゆうしゃ\nHP: 20\nATK: 5\nDEF: 3\nAGI: 4\nわざ: slash\nわざ: sweep\n[/パーティ]\n[パーティ mage]\n名前: まほうつかい\nHP: 9\nATK: 1\nDEF: 1\nAGI: 1\n[/パーティ]\n'
      )
    )
    const { party } = collectMasterData(d)
    expect(party.hero.abilities).toEqual(['slash', 'sweep'])
    expect(party.mage.abilities).toBeUndefined()
  })

  it('呪文の 全体化: 可 は multiTarget: true として届く。書かない・不可は付かない (#895)', async () => {
    const d = await parseMarkdown(
      doc(
        '',
        '[呪文 fire]\n名前: ほのお\nMP: 3\n対象: 敵単体\n全体化: 可\n効果: damage 8..14\n[/呪文]\n[呪文 ice]\n名前: こおり\nMP: 3\n対象: 敵単体\n効果: damage 8..14\n[/呪文]\n[呪文 wind]\n名前: かぜ\nMP: 3\n対象: 敵単体\n全体化: 不可\n効果: damage 8..14\n[/呪文]\n'
      )
    )
    const { spells } = collectMasterData(d)
    expect(spells.fire.multiTarget).toBe(true)
    expect(spells.ice.multiTarget).toBeUndefined()
    expect(spells.wind.multiTarget).toBeUndefined()
  })
})

// #969: docs/guide/controls.md 全文（説明用 Markdown）を実 wasm に渡すと、話者行のあとに
// `**太字**` 始まりの非話者行が来る箇所でパーサが無限ループし、ワーカーが戻らなかった。
// 注意: wasm の parse は同期呼び出しなので、万一ハングすると vitest の timeout は発火せずランナーごと
// 止まる。ハング検出の保証は Rust 側のテスト（parser/tests/integration_test.rs、スレッド+recv_timeout）と
// CI の timeout-minutes が持ち、ここは実 wasm 経路での回帰確認。
describe('parseMarkdown: 説明用 Markdown 全文が一定時間内に読める (#969)', () => {
  it('話者行でも本文でもない行は警告つきで読み捨てられる（行番号を含む）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await parseMarkdown(
        '---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n**カコ** (a, 左):\nこんにちは\n\n**F5** キーで進む。\n'
      )
      expect(
        warn.mock.calls.some(
          (c) => String(c[0]).includes('12 行目') && String(c[0]).includes('読み捨てた')
        )
      ).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })

  it('話者行のあとの `**太字**` 始まりの行で止まらない', async () => {
    const d = await parseMarkdown(
      '---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n**カコ** (a, 左):\nこんにちは\n\n**F5** キーで進む。\n\n続き\n'
    )
    expect(d.chapters[0].scenes[0].events.length).toBeGreaterThan(0)
  }, 10_000)

  it('docs/guide/controls.md 全文を 5 秒以内に parse できる', async () => {
    const { default: md } = await import('../../../docs/guide/controls.md?raw')
    const t = Date.now()
    await parseMarkdown(md)
    expect(Date.now() - t).toBeLessThan(5_000)
  }, 10_000)
})

// 面の切り替え（回転）(#704)。wasm → normalizeEvent 経路で flip_from / flip_ms が欠落・変質せず、
// 指定のないイベントの形は従来と同じ（フィールドが付かない）ことを縛る。
describe('wasm parseMarkdown: 大道具・背景板の面の切り替え (#704)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[大道具: 裏.png, depth: 3, 回転: 表.png, 時間: 900]',
    '[背景板: 空2.png, 回転: 空1.png]',
    '[大道具: 机.png]',
    '[背景板: 山.png, 回転: , 時間: 500]',
    '',
  ].join('\n')

  it('回転元・時間が載り、指定のない（または回転元が空の）イベントには付かない', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events).toEqual([
      { Prop: { path: '裏.png', depth: 3, flip_from: '表.png', flip_ms: 900 } },
      { BackgroundBoard: { path: '空2.png', depth: 0, flip_from: '空1.png' } },
      { Prop: { path: '机.png', depth: 0 } },
      { BackgroundBoard: { path: '山.png', depth: 0 } },
    ])
  })

  it('round-trip で回転指定が保たれ、既定は無出力', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[大道具: 裏.png, depth: 3, 回転: 表.png, 時間: 900]')
    expect(emitted).toContain('[背景板: 空2.png, 回転: 空1.png]')
    expect(emitted).toContain('[大道具: 机.png]\n')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// 壁 (#703)。wasm → normalizeEvent 経路で、既定値（ループ・ミュートとも true）が boolean に揃い、
// 解除 `[壁: なし]` が 'WallExit' になり、emit が既定を無出力で往復することを縛る。
describe('wasm parseMarkdown: 壁 (#703)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[壁: 光.webp]',
    '[壁: 星空.webm, ループ=false]',
    '[壁: 映像.webm, loop=false, mute=false]',
    '[壁: ミュート.webm, ミュート=false]',
    '[壁: なし]',
    '[壁:]',
    '',
  ].join('\n')

  it('loop/mute は常に boolean に正規化され、解除は WallExit、空 path は捨てられる', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events).toEqual([
      { Wall: { path: '光.webp', loop: true, mute: true } },
      { Wall: { path: '星空.webm', loop: false, mute: true } },
      { Wall: { path: '映像.webm', loop: false, mute: false } },
      { Wall: { path: 'ミュート.webm', loop: true, mute: false } },
      'WallExit',
    ])
  })

  it('round-trip: 既定は無出力・非既定だけ出力・解除は [壁: なし]', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[壁: 光.webp]\n')
    expect(emitted).toContain('[壁: 星空.webm, ループ=false]\n')
    expect(emitted).toContain('[壁: 映像.webm, ループ=false, ミュート=false]\n')
    expect(emitted).toContain('[壁: ミュート.webm, ミュート=false]\n')
    expect(emitted).toContain('[壁: なし]\n')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// 舞台前面 (#705)。wasm → normalizeEvents 経路で、`[舞台前面: path]` が StageFront に、
// 解除 `[舞台前面: なし]` が 'StageFrontExit' になり、emit が往復することを縛る。
describe('wasm parseMarkdown: 舞台前面 (#705)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[舞台前面: 客席.png]',
    '[舞台前面: ホール.png, スケール=2]',
    '[舞台前面: なし]',
    '[舞台前面:]',
    '',
  ].join('\n')

  it('path は StageFront に、解除は StageFrontExit に、空 path は捨てられ、余計な kv は無視される', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events).toEqual([
      { StageFront: { path: '客席.png' } },
      { StageFront: { path: 'ホール.png' } },
      'StageFrontExit',
    ])
  })

  it('round-trip: path だけを出力し、解除は [舞台前面: なし]', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[舞台前面: 客席.png]\n')
    expect(emitted).toContain('[舞台前面: ホール.png]\n')
    expect(emitted).not.toContain('スケール')
    expect(emitted).toContain('[舞台前面: なし]\n')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// 天候 (#706)。wasm → normalizeEvents 経路で、`[天候: …]` が Weather に（強さは必ず number に正規化）、
// 解除 `[天候: なし]` が 'WeatherExit' になり、emit が往復することを縛る。
describe('wasm parseMarkdown: 天候 (#706)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[天候: 雨]',
    '[天候: snow, intensity=1.5]',
    '[天候: 桜, 強さ=99]',
    '[天候: 雨, 強さ=abc]',
    '[天候: 霧]',
    '[天候: 雪, 強さ=1.2]',
    '[天候: 雪, 強さ=0.05]',
    '[天候: 雪, 強さ=0.7, 強さ=bad]',
    '[天候: なし]',
    '',
  ].join('\n')

  it('種類・強さは Weather に（強さ省略は 1）、解除は WeatherExit、未知の種類は捨てられ、強さはクランプ・不正値は既定', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events).toEqual([
      { Weather: { kind: 'Rain', intensity: 1 } },
      { Weather: { kind: 'Snow', intensity: 1.5 } },
      { Weather: { kind: 'Sakura', intensity: 3 } },
      { Weather: { kind: 'Rain', intensity: 1 } },
      // f32 を f64 に広げた 1.2000000476837158 ではなく、見た目どおりの 1.2 になる
      { Weather: { kind: 'Snow', intensity: 1.2 } },
      { Weather: { kind: 'Snow', intensity: 0.1 } },
      { Weather: { kind: 'Snow', intensity: 0.7 } },
      'WeatherExit',
    ])
  })

  it('強さが null / undefined でも強さ 0 にならず既定の 1 になる', async () => {
    const doc = await parseMarkdown(markdown)
    const events = doc.chapters[0].scenes[0].events
    expect(events[0]).toEqual({ Weather: { kind: 'Rain', intensity: 1 } })
    // 正規化関数は wasm 出力の null も同じく既定へ倒す
    expect(
      normalizeEvents(
        [{ Weather: { kind: 'Rain', intensity: null } }, { Weather: { kind: 'Rain' } }] as never,
        'Fade'
      )
    ).toEqual([
      { Weather: { kind: 'Rain', intensity: 1 } },
      { Weather: { kind: 'Rain', intensity: 1 } },
    ])
  })

  it('round-trip: 既定の強さは出力せず、非既定は 強さ= を出し、解除は [天候: なし]', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[天候: 雨]\n')
    expect(emitted).toContain('[天候: 雪, 強さ=1.5]\n')
    expect(emitted).toContain('[天候: 桜, 強さ=3]\n')
    expect(emitted).toContain('[天候: なし]\n')
    expect(emitted).not.toContain('霧')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// 床 (#706 第2弾)。wasm → normalizeEvents 経路で、`[床: …]` が Floor に（高さは必ず number に正規化・f32 丸め）、
// 解除 `[床: なし]` が 'FloorExit' になり、emit が往復することを縛る。
describe('wasm parseMarkdown: 床 (#706 第2弾)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[床: wood.png]',
    '[床: wood.png, 高さ=0.3]',
    '[床: stone.png, height=0.5]',
    '[床: a.png, 高さ=99]',
    '[床: a.png, 高さ=0.01]',
    '[床: a.png, 高さ=abc]',
    '[床: a.png, 高さ=0.6, 高さ=bad]',
    '[床: a.png, 高さ=0.1, 高さ=0.7]',
    '[床:]',
    '[床: なし]',
    '',
  ].join('\n')

  it('path・高さは Floor に（高さ省略は 0.25）、解除は FloorExit、空 path は捨てられ、高さはクランプ・不正値は既定・最後の有効値', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events).toEqual([
      { Floor: { path: 'wood.png', height: 0.25 } },
      // f32 を f64 に広げた 0.30000001192092896 ではなく、見た目どおりの 0.3 になる
      { Floor: { path: 'wood.png', height: 0.3 } },
      { Floor: { path: 'stone.png', height: 0.5 } },
      { Floor: { path: 'a.png', height: 1 } },
      { Floor: { path: 'a.png', height: 0.05 } },
      { Floor: { path: 'a.png', height: 0.25 } },
      { Floor: { path: 'a.png', height: 0.6 } },
      { Floor: { path: 'a.png', height: 0.7 } },
      'FloorExit',
    ])
  })

  it('高さが null / undefined でも高さ 0 にならず既定の 0.25 になる', () => {
    expect(
      normalizeEvents(
        [{ Floor: { path: 'a.png', height: null } }, { Floor: { path: 'a.png' } }] as never,
        'Fade'
      )
    ).toEqual([
      { Floor: { path: 'a.png', height: 0.25 } },
      { Floor: { path: 'a.png', height: 0.25 } },
    ])
  })

  it('round-trip: 既定の高さは出力せず、非既定は 高さ= を出し、解除は [床: なし]', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[床: wood.png]\n')
    expect(emitted).toContain('[床: wood.png, 高さ=0.3]\n')
    expect(emitted).toContain('[床: stone.png, 高さ=0.5]\n')
    expect(emitted).toContain('[床: a.png, 高さ=1]\n')
    expect(emitted).toContain('[床: a.png, 高さ=0.05]\n')
    expect(emitted).toContain('[床: なし]\n')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// 回転舞台 (#704 第2弾)。wasm → normalizeEvents 経路で、`[舞台回転]` が StageTurn に（時間は 0〜5000 にクランプ・
// 不正値は null）、emit が往復し、裏側の 4 種の並び順が保たれることを縛る。
describe('wasm parseMarkdown: 回転舞台 (#704 第2弾)', () => {
  const markdown = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## s:',
    '',
    '[舞台回転]',
    '[壁: b.png]',
    '[舞台回転: 時間=900]',
    '[床: なし]',
    '[舞台回転: duration=99999]',
    '[舞台回転: 時間=99999999999]',
    '[舞台回転: 時間=abc]',
    '[舞台回転: 時間=0]',
    '[大道具: p.png, depth: 2, 回転: o.png]',
    '',
  ].join('\n')

  it('StageTurn に正規化される（時間は number|null、クランプ、不正値は null、並び順は保たれる）', async () => {
    const doc = await parseMarkdown(markdown)
    expect(doc.chapters[0].scenes[0].events).toEqual([
      { StageTurn: { duration_ms: null } },
      { Wall: { path: 'b.png', loop: true, mute: true } },
      { StageTurn: { duration_ms: 900 } },
      'FloorExit',
      { StageTurn: { duration_ms: 5000 } },
      { StageTurn: { duration_ms: 5000 } },
      { StageTurn: { duration_ms: null } },
      { StageTurn: { duration_ms: 0 } },
      { Prop: { path: 'p.png', depth: 2, flip_from: 'o.png' } },
    ])
  })

  it('旧 JSON（duration_ms 無し）も null に正規化される', () => {
    expect(
      normalizeEvents([{ StageTurn: {} }, { StageTurn: { duration_ms: 300 } }] as never, 'Fade')
    ).toEqual([{ StageTurn: { duration_ms: null } }, { StageTurn: { duration_ms: 300 } }])
  })

  it('round-trip: 既定は [舞台回転]、時間指定は 時間=N、クランプ後の値で往復する', async () => {
    const doc = await parseMarkdown(markdown)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[舞台回転]\n')
    expect(emitted).toContain('[舞台回転: 時間=900]\n')
    expect(emitted).toContain('[舞台回転: 時間=5000]\n')
    expect(emitted).toContain('[舞台回転: 時間=0]\n')
    expect(emitted).not.toContain('duration')
    const doc2 = await parseMarkdown(emitted)
    expect(doc2.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// #973: 台詞本文の行頭エスケープ。実 WASM を通した往復で、行頭が構文記号の台詞が消えない。
describe('emitMarkdown/parseMarkdown: 台詞本文の行頭エスケープ (#973)', () => {
  const lines = ['**F5** で進む', '[/選択]', '> 引用', '---', '[笑]', '\\x', ' [笑]']
  const kept = (l: string) => l.trim()

  it('行頭が構文記号の本文が往復で保たれ、2 回目の emit が一致する', async () => {
    const md = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## 1-1: s',
      '',
      '**カコ**:',
      'はじめ',
      '',
    ].join('\n')
    const doc = await parseMarkdown(md)
    const base = doc.chapters[0].scenes[0].events[0]
    if (typeof base !== 'object' || !('Dialog' in base)) throw new Error('Dialog expected')
    for (const line of lines) {
      doc.chapters[0].scenes[0].events = [{ Dialog: { ...base.Dialog, text: ['はじめ', line] } }]
      const emitted = await emitMarkdown(doc)
      const back = await parseMarkdown(emitted)
      const events = back.chapters[0].scenes[0].events
      expect(events).toHaveLength(1)
      const d = events[0]
      if (typeof d !== 'object' || !('Dialog' in d)) throw new Error('Dialog expected')
      expect(d.Dialog.text).toEqual(['はじめ', kept(line)])
      expect(await emitMarkdown(back)).toBe(emitted)
    }
  })
})

describe('parseMarkdown: 未知の [...] ディレクティブは警告つきで読み捨てる (#995)', () => {
  const doc = (body: string) =>
    `---\nengine: name-name\nchapter: 1\ntitle: "t"\n---\n## 1-1: s\n\n${body}\n`

  it('未知の [笑] は wasm 経由で console.warn（行番号つき）が出て、イベントにならない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const parsed = await parseMarkdown(doc('**カコ** (a, 左):\nこんにちは\n[笑]\n続き'))
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      const hit = msgs.filter((m) => m.includes('未知のディレクティブ'))
      expect(hit).toHaveLength(1)
      expect(hit[0]).toContain('[笑]')
      expect(hit[0]).toContain('行目')
      expect(JSON.stringify(parsed)).not.toContain('笑')
    } finally {
      warn.mockRestore()
    }
  })

  it('既知のディレクティブと、エスケープした \\[笑] では警告が出ない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await parseMarkdown(doc('[暗転]\n[BGM: a.ogg]\n**カコ** (a, 左):\n\\[笑]\n[待機: 100]'))
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.filter((m) => m.includes('未知のディレクティブ'))).toHaveLength(0)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('[特技] の 覚える: (#882) が実 WASM パーサ経由で残る', () => {
  it('覚える: が SkillDef.learns に入り、書かなければ無し。emit → parse で保たれる', async () => {
    const md = [
      '---',
      'engine: name-name',
      'chapter: 1',
      'title: t',
      '---',
      '',
      '## data: マスター',
      '',
      '[特技 breath]',
      '名前: ほのおのいき',
      '効果: damage 5..9',
      '覚える: flame',
      '[/特技]',
      '',
      '[特技 plain]',
      '名前: たいあたり',
      '効果: damage 1..2',
      '[/特技]',
      '',
    ].join('\n')
    const doc = await parseMarkdown(md)
    const m = collectMasterData(doc)
    expect(m.skills.breath.learns).toBe('flame')
    expect('learns' in m.skills.plain).toBe(false)
    const again = collectMasterData(await parseMarkdown(await emitMarkdown(doc)))
    expect(again.skills.breath.learns).toBe('flame')
  })
})

// #1100 (S2a): 一枚絵フィールドの記法。tracked wasm（parser/pkg）が新記法を解釈することを縛る。
// クリーン checkout（npm ci のみ・ローカル再ビルドなし）で通らなければ、コミット済み wasm が古い。
describe('parseMarkdown: 一枚絵フィールドの記法 (#1100)', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '', '## f: 野原', '']
  const body = [
    '[エンカウント率: 1/16]',
    '[フィールドマップ 背景=bg.webp マスク=mask.webp 前面=fg.webp 戦闘背景=b.webp]',
    '[プレイヤー @960,800 向き=下 高さ=96]',
    '[NPC 長老 @500,700 色=#ff0000 高さ=80]',
    'こんにちは。',
    '[/NPC]',
    '',
    '[イベント 出口]',
    '[フィールド終了]',
    '[/イベント]',
    '',
    '[フィールド: 寺町 @960,800 向き=左]',
    '',
  ]
  const md = [...head, ...body].join('\n')

  it('FieldMap / Field / FieldEnd / 高さ が EventDocument に届く（直前のエンカウントも FieldMap に入る）', async () => {
    const doc = await parseMarkdown(md)
    // Event は "WallExit" などの文字列 variant を含むので、オブジェクトだけに絞ってから in で探す
    const evs = doc.chapters[0].scenes[0].events.filter(
      (e): e is Exclude<typeof e, string> => typeof e !== 'string'
    )
    const fm = evs.find((e) => 'FieldMap' in e)
    expect(fm).toEqual({
      FieldMap: {
        background: 'bg.webp',
        mask: 'mask.webp',
        foreground: 'fg.webp',
        battle_background: 'b.webp',
        encounter_rate: 16,
      },
    })
    const player = evs.find((e) => 'PlayerStart' in e)
    expect(player).toMatchObject({ PlayerStart: { x: 960, y: 800, direction: 'Down', height: 96 } })
    const npc = evs.find((e) => 'Npc' in e)
    expect(npc).toMatchObject({ Npc: { name: '長老', height: 80 } })
    const ev = evs.find((e) => 'RpgEvent' in e)
    expect(ev).toEqual({ RpgEvent: { name: '出口', commands: [{ type: 'FieldEnd' }] } })
    expect(evs.find((e) => 'Field' in e)).toEqual({
      Field: { scene: '寺町', x: 960, y: 800, direction: 'Left' },
    })
  })

  it('emit → parse で同値（エンカウントは FieldMap の直後が正準形）', async () => {
    const doc = await parseMarkdown(md)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('戦闘背景=b.webp]\n[エンカウント率: 1/16]\n')
    const again = await parseMarkdown(emitted)
    expect(again.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// #1102 (S2b): 一枚絵フィールドの場面の中身（端・ワープ・揺れ・窓の景色）。tracked wasm が解釈することを縛る。
describe('parseMarkdown: 一枚絵フィールドの場面の中身 (#1102)', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '', '## f: 野原', '']
  const md = [
    ...head,
    '[端 右 範囲=200..400 → 駅前]',
    '[ワープ 改札 → 駅前 @100,200 向き=左 演出=フラッシュ 時間=250/150/500]',
    '[ワープ 扉 → 家 @1,2]',
    '[揺れ: 縦=6, 周期=600]',
    '[窓の景色: sky.webp, 速度=-60, y=12.5]',
    '[窓の景色: sky.webp, 速度=30]',
    '',
    '[イベント 改札口]',
    '[ワープ: 改札]',
    '[/イベント]',
    '',
  ].join('\n')

  it('FieldEdge / FieldWarp / FieldShake / FieldScroll / Warp が EventDocument に届く', async () => {
    const doc = await parseMarkdown(md)
    const evs = doc.chapters[0].scenes[0].events.filter(
      (e): e is Exclude<typeof e, string> => typeof e !== 'string'
    )
    expect(evs.find((e) => 'FieldEdge' in e)).toEqual({
      FieldEdge: { direction: 'Right', range_from: 200, range_to: 400, target: '駅前' },
    })
    const warps = evs.filter((e) => 'FieldWarp' in e)
    expect(warps[0]).toEqual({
      FieldWarp: {
        name: '改札',
        target: '駅前',
        x: 100,
        y: 200,
        direction: 'Left',
        effect: 'Flash',
        timing_ms: [250, 150, 500],
      },
    })
    expect(warps[1]).toEqual({ FieldWarp: { name: '扉', target: '家', x: 1, y: 2 } })
    expect(evs.find((e) => 'FieldShake' in e)).toEqual({
      FieldShake: { amplitude_y: 6, period_ms: 600 },
    })
    const scrolls = evs.filter((e) => 'FieldScroll' in e)
    expect(scrolls[0]).toEqual({ FieldScroll: { image: 'sky.webp', speed: -60, y: 12.5 } })
    expect(scrolls[1]).toEqual({ FieldScroll: { image: 'sky.webp', speed: 30 } })
    expect(evs.find((e) => 'RpgEvent' in e)).toEqual({
      RpgEvent: { name: '改札口', commands: [{ type: 'Warp', id: '改札' }] },
    })
  })

  it('emit → parse で同値', async () => {
    const doc = await parseMarkdown(md)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[端 右 範囲=200..400 → 駅前]\n')
    expect(emitted).toContain('[ワープ: 改札]\n')
    const again = await parseMarkdown(emitted)
    expect(again.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// #1104 (S2c): 一枚絵フィールドの作品設定（補助通行・フィールド設定・歩行絵・人物の形態）と [パーティ] のキー。
// tracked wasm が解釈することを縛る。
describe('parseMarkdown: 一枚絵フィールドの作品設定 (#1104)', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '', '## f: 野原', '']
  const md = [
    ...head,
    '[補助通行 条件=買った,説得済 除く=説得中 幽霊=幽霊中 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]',
    '[フィールド設定 速度=260 端のしきい値=6 端の接触=足元 文字間隔=30 刀の倍率=2]',
    '[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]',
    '[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]',
    '[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]',
    '',
    '[パーティ p1]',
    '名前: ぼく',
    'HP: 10',
    'ATK: 1',
    'DEF: 1',
    'AGI: 1',
    '人物: C001',
    '形態: elementary',
    '刀: blade_1',
    '[/パーティ]',
    '',
  ].join('\n')

  it('FieldAssist / FieldSettings / FieldWalkSprite / CharacterForms と パーティのキーが届く', async () => {
    const doc = await parseMarkdown(md)
    const evs = doc.chapters[0].scenes[0].events.filter(
      (e): e is Exclude<typeof e, string> => typeof e !== 'string'
    )
    expect(evs.find((e) => 'FieldAssist' in e)).toEqual({
      FieldAssist: {
        conditions: ['買った', '説得済'],
        except: '説得中',
        ghost: '幽霊中',
        speed_scale: 0.7,
        opacity: 0.5,
        behind_px: 40,
        fade_ms: 200,
      },
    })
    expect(evs.find((e) => 'FieldSettings' in e)).toEqual({
      FieldSettings: {
        speed: 260,
        edge_threshold: 6,
        edge_contact: 'Foot',
        ms_per_char: 30,
        weapon_scale: 2,
      },
    })
    const walks = evs.filter((e) => 'FieldWalkSprite' in e)
    expect(walks[0]).toEqual({
      FieldWalkSprite: {
        kind: 'Player',
        character: 'C001',
        form: 'elementary',
        height: 96,
        frame_ms: 140,
        cycle: [0, 1, 2, 1],
        idle_frame: 1,
      },
    })
    expect(walks[1]).toEqual({
      FieldWalkSprite: { kind: 'Companion', character: 'C002', form: 'adult', name: 'ミナ' },
    })
    expect(evs.find((e) => 'CharacterForms' in e)).toEqual({
      CharacterForms: { catalog: 'field/forms.json', assets: 'chars/', weapon_assets: 'weapons/' },
    })
    const party = evs.find((e) => 'PartyMember' in e)
    expect(party).toMatchObject({
      PartyMember: { id: 'p1', character: 'C001', form: 'elementary', weapon: 'blade_1' },
    })
  })

  it('emit → parse で同値（周期と停止と名前が往復で保たれる）', async () => {
    const doc = await parseMarkdown(md)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain(
      '[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]\n'
    )
    expect(emitted).toContain('[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]\n')
    expect(emitted).toContain('人物: C001\n形態: elementary\n刀: blade_1\n')
    const again = await parseMarkdown(emitted)
    expect(again.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// #1106: NPC の歩行絵(名前の規則 1 語 `絵=`)。tracked wasm が解釈し、往復し、不正値はその属性だけ無視することを縛る。
describe('parseMarkdown: NPC の歩行絵 絵= (#1106)', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '', '## f: 野原', '']
  const md = [
    ...head,
    '[NPC 長老 @1,1 色=#ff0000 絵=npc/kid 高さ=80]',
    'やあ',
    '[/NPC]',
    '[NPC 村人 @2,2 絵=]',
    'よう',
    '[/NPC]',
    '[NPC 子 @3,3 絵=kid.webp]',
    'おう',
    '[/NPC]',
    '',
  ].join('\n')

  it('NPC に walk_sprites が入り、不正値は属性だけ無視され本文は台詞のまま', async () => {
    const doc = await parseMarkdown(md)
    const npcs = doc.chapters[0].scenes[0].events.flatMap((e) =>
      typeof e === 'object' && 'Npc' in e ? [e.Npc] : []
    )
    expect(npcs.map((n) => n.walk_sprites)).toEqual(['npc/kid', undefined, undefined])
    expect(npcs.map((n) => n.message)).toEqual([['やあ'], ['よう'], ['おう']])
  })

  it('emit → parse で同値（絵= が往復で保たれ、未指定は出ない）', async () => {
    const doc = await parseMarkdown(md)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain(' 絵=npc/kid 高さ=80]\n')
    expect(emitted).not.toContain('絵=kid.webp')
    const again = await parseMarkdown(emitted)
    expect(again.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })
})

// #1108 (S2d): 一枚絵フィールドのメニュー・メニュー項目・操作画像・通貨名。
// tracked wasm が解釈することを縛る。
describe('parseMarkdown: 一枚絵フィールドのメニュー・操作画像・通貨名 (#1108)', () => {
  const head = ['---', 'engine: name-name', 'chapter: 1', 'title: t', '---', '', '## f: 野原', '']
  const md = [
    ...head,
    '[メニュー]',
    '[メニュー: どうぐ, まほう, セーブ, 文字消え=80, 枠=140, 文字出現=0]',
    '[メニュー項目 save ラベル=きろく 無効=true 理由=いまは使えない 時間制限=不可 時間制限の理由=急げ 中身=menu/save.json]',
    '[メニュー項目 item 時間制限=可]',
    '[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]',
    '[通貨名: 円]',
    '',
  ].join('\n')

  it('FieldMenu / FieldMenuItem / UiImages / Currency の形が届く', async () => {
    const doc = await parseMarkdown(md)
    const evs = doc.chapters[0].scenes[0].events.filter(
      (e): e is Exclude<typeof e, string> => typeof e !== 'string'
    )
    const menus = evs.filter((e) => 'FieldMenu' in e)
    expect(menus[0]).toEqual({ FieldMenu: {} })
    expect(menus[1]).toEqual({
      FieldMenu: {
        items: ['どうぐ', 'まほう', 'セーブ'],
        transition: { text_out_ms: 80, slide_ms: 140, text_in_ms: 0 },
      },
    })
    const items = evs.filter((e) => 'FieldMenuItem' in e)
    expect(items[0]).toEqual({
      FieldMenuItem: {
        id: 'save',
        label: 'きろく',
        disabled: true,
        reason: 'いまは使えない',
        time_limit_allowed: false,
        time_limit_reason: '急げ',
        content: 'menu/save.json',
      },
    })
    expect(items[1]).toEqual({ FieldMenuItem: { id: 'item', time_limit_allowed: true } })
    expect(evs.find((e) => 'UiImages' in e)).toEqual({
      UiImages: { hand: 'hand.webp', select_mark: 'cone.webp', scale: 2 },
    })
    expect(evs.find((e) => 'Currency' in e)).toEqual({ Currency: '円' })
  })

  it('emit → parse で同値（裸の [メニュー] と項目列が往復で保たれる）', async () => {
    const doc = await parseMarkdown(md)
    const emitted = await emitMarkdown(doc)
    expect(emitted).toContain('[メニュー]\n')
    expect(emitted).toContain(
      '[メニュー: どうぐ, まほう, セーブ, 文字消え=80, 枠=140, 文字出現=0]\n'
    )
    expect(emitted).toContain('[通貨名: 円]\n')
    const again = await parseMarkdown(emitted)
    expect(again.chapters[0].scenes[0].events).toEqual(doc.chapters[0].scenes[0].events)
  })

  it('値に ] が残る行は捨てられ、後続の行は読まれる', async () => {
    const doc = await parseMarkdown([...head, '[メニュー: a]]', '[通貨名: 円]', ''].join('\n'))
    const evs = doc.chapters[0].scenes[0].events.filter(
      (e): e is Exclude<typeof e, string> => typeof e !== 'string'
    )
    expect(evs.some((e) => 'FieldMenu' in e)).toBe(false)
    expect(evs.find((e) => 'Currency' in e)).toEqual({ Currency: '円' })
  })
})

// #1111 (S2e): アイテム・呪文のフィールドメニュー用キー。tracked wasm が解釈することを縛る。
describe('parseMarkdown: アイテム・呪文のメニュー用キー (#1111)', () => {
  const md = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## data: マスター',
    '',
    '[アイテム かぎ]',
    '名前: かぎ',
    '種別: 鍵',
    '初期所持: 2',
    '説明: 扉を開ける。',
    '区分: 大切なもの',
    'フィールド使用: 不可',
    '大切: はい',
    '[/アイテム]',
    '[呪文 ホイミ]',
    '名前: ホイミ',
    'MP: 3',
    '対象: 味方単体',
    '説明: HPを回復する。',
    'フィールド使用: 可',
    '[/呪文]',
    '',
  ].join('\n')

  it('ItemDef / SpellDef に count・description・category・fieldUse・key が届き、往復で変わらない', async () => {
    const doc = await parseMarkdown(md)
    const evs = doc.chapters[0].scenes[0].events
    expect(evs[0]).toMatchObject({
      Item: {
        id: 'かぎ',
        count: 2,
        description: '扉を開ける。',
        category: '大切なもの',
        fieldUse: false,
        key: true,
      },
    })
    expect(evs[1]).toMatchObject({
      Spell: { id: 'ホイミ', description: 'HPを回復する。', fieldUse: true },
    })
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.chapters[0].scenes[0].events).toEqual(evs)
  })
})

// #1115 (S2f): [アイテム] の売り物のキー。tracked wasm が解釈し、決定値（10,000 円・5,000 円）の例が往復することを縛る。
describe('parseMarkdown: アイテムの売り物のキー (#1115)', () => {
  const md = [
    '---',
    'engine: name-name',
    'chapter: 1',
    'title: t',
    '---',
    '',
    '## data: マスター',
    '',
    '[アイテム kogarasu]',
    '名前: 小烏丸',
    '種別: 武器',
    '売り物: 刀',
    '持ち主: paco',
    '基準額: 10000',
    '画像: assets/blade/kogarasu.webp',
    '装備時: atk+5',
    'わざ: slash',
    '[/アイテム]',
    '[アイテム gi]',
    '名前: 胴着',
    '種別: 防具',
    '価格: 5000',
    '売り物: 防具',
    '解禁: shop_open',
    '解禁前の文: まだ買えません',
    '[/アイテム]',
    '',
  ].join('\n')

  it('ItemDef に shopKind・owner・basePrice・unlockFlag・image・lockedMessage が届き、往復で変わらない', async () => {
    const doc = await parseMarkdown(md)
    const evs = doc.chapters[0].scenes[0].events
    expect(evs[0]).toMatchObject({
      Item: {
        id: 'kogarasu',
        shopKind: 'blade',
        owner: 'paco',
        basePrice: 10000,
        image: 'assets/blade/kogarasu.webp',
        equipBonus: 'atk+5',
        abilities: ['slash'],
      },
    })
    expect(evs[1]).toMatchObject({
      Item: {
        id: 'gi',
        price: 5000,
        shopKind: 'armor',
        unlockFlag: 'shop_open',
        lockedMessage: 'まだ買えません',
      },
    })
    const again = await parseMarkdown(await emitMarkdown(doc))
    expect(again.chapters[0].scenes[0].events).toEqual(evs)
  })
})
