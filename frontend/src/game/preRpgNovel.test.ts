import { describe, expect, it } from 'vitest'
import { collectPreRpgNovelEvents, hasPlayableNovelEvent } from './preRpgNovel'
import type { Event, EventDocument } from '../types'

function doc(scenes: Array<{ id: string; events: Event[] }>): EventDocument {
  return {
    chapters: [{ scenes: scenes.map((s) => ({ ...s, view: undefined })) }],
  } as unknown as EventDocument
}

const narration = { Narration: { text: ['1930年代、とある町。'] } } as Event
const dialog = {
  Dialog: {
    character: 'ナレーター',
    expression: null,
    position: null,
    text: ['では、町を歩いてみましょう。'],
  },
} as unknown as Event
const bgm = { Bgm: { path: 'silence.ogg' } } as unknown as Event
const party = { PartyMember: { id: 'hero' } } as unknown as Event
const monster = { Monster: { id: 'slime' } } as unknown as Event
const rpgMap = { RpgMap: { width: 1, height: 1, tile_size: 32, tiles: [[0]] } } as unknown as Event

describe('collectPreRpgNovelEvents (Issue #1277)', () => {
  it('friday 相当: RPG シーンより前の data + opening を SceneTransition 区切りで返す', () => {
    const d = doc([
      { id: 'data', events: [party, monster] },
      { id: 'opening', events: [bgm, narration, dialog, 'SceneTransition'] },
      { id: 'abel-town', events: [rpgMap] },
      { id: 'ending', events: [narration] },
    ])
    const events = collectPreRpgNovelEvents(d, { chapterIndex: 0, sceneIndex: 2 })
    // data の前に区切りなし、opening の前に 1 つ。ending は含まない
    expect(events).toEqual([
      party,
      monster,
      'SceneTransition',
      bgm,
      narration,
      dialog,
      'SceneTransition',
    ])
    expect(hasPlayableNovelEvent(events)).toBe(true)
  })

  it('RPG シーンが先頭なら空で、再生可能なノベルイベントは無い', () => {
    const d = doc([
      { id: 'town', events: [rpgMap] },
      { id: 'ending', events: [narration] },
    ])
    const events = collectPreRpgNovelEvents(d, { chapterIndex: 0, sceneIndex: 0 })
    expect(events).toEqual([])
    expect(hasPlayableNovelEvent(events)).toBe(false)
  })

  it('複数チャプター: チャプター境界でも区切りは全体で最初のシーン以外にだけ入る', () => {
    const d = {
      chapters: [
        {
          scenes: [
            { id: 'a', events: [narration] },
            { id: 'b', events: [dialog] },
          ],
        },
        { scenes: [{ id: 'town', events: [rpgMap] }] },
      ],
    } as unknown as EventDocument
    const events = collectPreRpgNovelEvents(d, { chapterIndex: 1, sceneIndex: 0 })
    expect(events).toEqual([narration, 'SceneTransition', dialog])
    expect(hasPlayableNovelEvent(events)).toBe(true)
  })

  it('前段がマスター定義だけなら再生可能なノベルイベントは無い（従来どおり即 RPG）', () => {
    const d = doc([
      { id: 'data', events: [party, monster] },
      { id: 'town', events: [rpgMap] },
    ])
    const events = collectPreRpgNovelEvents(d, { chapterIndex: 0, sceneIndex: 1 })
    expect(events).toEqual([party, monster])
    expect(hasPlayableNovelEvent(events)).toBe(false)
  })
})
