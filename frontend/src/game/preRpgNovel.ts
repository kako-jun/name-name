/**
 * RPG シーンより前のノベルシーンの切り出し (#1277、#1070 の片道ハンドオフ用)。
 *
 * PlayerScreen は従来、エントリ doc に RpgMap を含むシーンが 1 つでもあると
 * 作品全体を RPGPlayer で再生し、RPG シーンより前に書かれたノベルシーン
 * （friday-1930 の opening 等）を一切再生しなかった。本モジュールは
 * 「最初の RPG シーンより前のシーン列」を線形ストリームとして切り出し、
 * その中に再生可能なノベルイベントがあるかを判定する純粋関数を提供する。
 */
import type { Event, EventDocument } from '../types'

/**
 * 再生しても画面に出ない定義・構造イベントの種別。
 * マスター定義 (rpgProjectFromDoc.collectMasterData が集めるもの) と
 * RPG 構造イベント。これらだけのシーン列は「ノベルパート」とはみなさない。
 */
const NON_PLAYABLE_KINDS: ReadonlySet<string> = new Set([
  'Monster',
  'Item',
  'Spell',
  'Skill',
  'Status',
  'BattleScript',
  'Magicite',
  'Summon',
  'Job',
  'PartyMember',
  'RpgMap',
  'PlayerStart',
  'Npc',
  'RpgEvent',
  'RpgTrigger',
  // 一枚絵フィールド (#1135) の宣言・構造イベントもノベル再生の内容ではない
  'Field',
  'FieldMap',
  'FieldEdge',
  'FieldWarp',
  'FieldShake',
  'FieldScroll',
  'FieldAssist',
  'FieldSettings',
  'FieldWalkSprite',
  'CharacterForms',
  'FieldMenu',
  'FieldMenuItem',
  'UiImages',
  'Currency',
])

/**
 * 対象シーン (chapterIndex, sceneIndex) より前にある全シーンのイベントを、
 * flattenDocumentEvents と同じ規則 (最初のシーン以外は前に 'SceneTransition' を挟む)
 * で線形に連結して返す。対象シーン自身とそれ以降は含まない。
 */
export function collectPreRpgNovelEvents(
  doc: EventDocument,
  target: { chapterIndex: number; sceneIndex: number }
): Event[] {
  const events: Event[] = []
  let first = true
  for (let ci = 0; ci < doc.chapters.length; ci++) {
    const chapter = doc.chapters[ci]
    if (!chapter) continue
    for (let si = 0; si < chapter.scenes.length; si++) {
      if (ci === target.chapterIndex && si === target.sceneIndex) return events
      const scene = chapter.scenes[si]
      if (!scene) continue
      if (!first) events.push('SceneTransition')
      first = false
      events.push(...scene.events)
    }
  }
  return events
}

/**
 * 切り出したイベント列に、実際に再生して意味のあるノベルイベント
 * (Dialog / Narration / Bgm / 背景・演出系など、定義・構造イベント以外) が
 * 1 つでも含まれるか。文字列イベントはディレクティブマーカーなので数えない。
 */
export function hasPlayableNovelEvent(events: ReadonlyArray<Event>): boolean {
  return events.some((e) => {
    if (typeof e === 'string') return false
    const kind = Object.keys(e)[0]
    return kind !== undefined && !NON_PLAYABLE_KINDS.has(kind)
  })
}
