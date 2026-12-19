import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compareTrees, scriptSkeleton } from './check-script-parity.mjs'

const cli = fileURLToPath(new URL('./check-script-parity.mjs', import.meta.url))
const prefix = '---\nengine: name-name\nchapter: 1\ntitle: Demo\n---\n'
const ja = `${prefix}## start: はじめ\n> 一文です。\n[背景: art/a.webp]\n[選択]\n- 一番 → ending\n- 二番 → other\n[/選択]\n## ending: 終わり\n[ジャンプ: start]\n## other: 別\n`
const en = `${prefix}## start: Start\n> First sentence.\n> Second sentence.\n[背景: art/a.webp]\n[選択]\n- First → ending\n- Second → other\n[/選択]\n## ending: End\n[ジャンプ: start]\n## other: Other\n`

test('text segmentation and choice labels may differ', () => {
  assert.deepEqual(scriptSkeleton(ja), scriptSkeleton(en))
})

test('scene IDs, choice targets, and control directives must match', () => {
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('## other:', '## elsewhere:')))
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('→ other', '→ ending')))
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('art/a.webp', 'art/b.webp')))
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('[背景: art/a.webp]\n', '')))
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('- Second → other', '- Second → other [条件: unlocked]')))
})

test('a missing translation file is allowed for fallback', () => {
  const root = mkdtempSync(join(tmpdir(), 'script-parity-'))
  try {
    const fallback = join(root, 'ja')
    const translated = join(root, 'en')
    mkdirSync(fallback)
    mkdirSync(translated)
    writeFileSync(join(fallback, 'script.md'), ja)
    assert.deepEqual(compareTrees(fallback, translated), { missing: ['script.md'], extra: [], mismatches: [] })
    writeFileSync(join(translated, 'script.md'), en)
    assert.deepEqual(compareTrees(fallback, translated), { missing: [], extra: [], mismatches: [] })
    writeFileSync(join(translated, 'orphan.md'), en)
    assert.deepEqual(compareTrees(fallback, translated).extra, ['orphan.md'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Enter character display names may be translated while staging must match', () => {
  const jaEnter = `${prefix}## start: Start\n[登場: セオ (theo/notice, 左)]\n`
  const enEnter = `${prefix}## start: Start\n[登場: Theo (theo/notice, 左)]\n`
  assert.deepEqual(scriptSkeleton(jaEnter), scriptSkeleton(enEnter))
  assert.notDeepEqual(scriptSkeleton(jaEnter), scriptSkeleton(enEnter.replace('theo/notice', 'theo/smile')))
  assert.notDeepEqual(scriptSkeleton(jaEnter), scriptSkeleton(enEnter.replace('左', '右')))
  const jaFull = `${prefix}## start: Start\n[登場: セオ (theo/notice, 左, フィット, depth: 2), 上手から]\n`
  const enFull = `${prefix}## start: Start\n[登場: Theo (theo/notice, 左, フィット, depth: 2), 上手から]\n`
  assert.deepEqual(scriptSkeleton(jaFull), scriptSkeleton(enFull))
  assert.notDeepEqual(scriptSkeleton(jaFull), scriptSkeleton(enFull.replace(', フィット', '')))
  assert.notDeepEqual(scriptSkeleton(jaFull), scriptSkeleton(enFull.replace('depth: 2', 'depth: 3')))
  assert.notDeepEqual(scriptSkeleton(jaFull), scriptSkeleton(enFull.replace('上手から', '下手から')))
})

test('Exit character display names may be translated while fade and direction must match', () => {
  const jaExit = `${prefix}## start: Start\n[退場: セオ, フェード=500, 下手へ]\n`
  const enExit = `${prefix}## start: Start\n[退場: Theo, フェード=500, 下手へ]\n`
  assert.deepEqual(scriptSkeleton(jaExit), scriptSkeleton(enExit))
  assert.notDeepEqual(scriptSkeleton(jaExit), scriptSkeleton(enExit.replace('フェード=500', 'フェード=700')))
  assert.notDeepEqual(scriptSkeleton(jaExit), scriptSkeleton(enExit.replace('下手へ', '上手へ')))
})

test('ExpressionChange character display names may be translated while expression must match', () => {
  const jaExpr = `${prefix}## start: Start\n**セオ** → angry:\n`
  const enExpr = `${prefix}## start: Start\n**Theo** → angry:\n`
  assert.deepEqual(scriptSkeleton(jaExpr), scriptSkeleton(enExpr))
  assert.notDeepEqual(scriptSkeleton(jaExpr), scriptSkeleton(enExpr.replace('angry', 'sad')))
})

test('Animate targets are display names while motion parameters must match', () => {
  const jaAnim = `${prefix}## start: Start\n[アニメ: target=セオ, x=+500, rotation=360, scale=1.5, duration=3000]\n`
  const enAnim = `${prefix}## start: Start\n[アニメ: target=Theo, x=+500, rotation=360, scale=1.5, duration=3000]\n`
  assert.deepEqual(scriptSkeleton(jaAnim), scriptSkeleton(enAnim))
  assert.notDeepEqual(scriptSkeleton(jaAnim), scriptSkeleton(enAnim.replace('x=+500', 'x=+200')))
  assert.notDeepEqual(scriptSkeleton(jaAnim), scriptSkeleton(enAnim.replace('rotation=360', 'rotation=180')))
  assert.notDeepEqual(scriptSkeleton(jaAnim), scriptSkeleton(enAnim.replace('scale=1.5', 'scale=2')))
  assert.notDeepEqual(scriptSkeleton(jaAnim), scriptSkeleton(enAnim.replace('duration=3000', 'duration=2000')))
})

test('Spotlight targets are display names while color and radius must match', () => {
  const jaSpot = `${prefix}## start: Start\n[スポットライト: 対象=セオ, color=#ffffff, radius=0.2]\n`
  const enSpot = `${prefix}## start: Start\n[スポットライト: 対象=Theo, color=#ffffff, radius=0.2]\n`
  assert.deepEqual(scriptSkeleton(jaSpot), scriptSkeleton(enSpot))
  assert.notDeepEqual(scriptSkeleton(jaSpot), scriptSkeleton(enSpot.replace('#ffffff', '#000000')))
  assert.notDeepEqual(scriptSkeleton(jaSpot), scriptSkeleton(enSpot.replace('radius=0.2', 'radius=0.5')))
})

test('Emotion targets are display names while kind and duration must match', () => {
  const jaEmotion = `${prefix}## start: Start\n[感情: セオ, ？, 持続=1200]\n`
  const enEmotion = `${prefix}## start: Start\n[感情: Theo, ？, 持続=1200]\n`
  assert.deepEqual(scriptSkeleton(jaEmotion), scriptSkeleton(enEmotion))
  assert.notDeepEqual(scriptSkeleton(jaEmotion), scriptSkeleton(enEmotion.replace('？', '！')))
  assert.notDeepEqual(scriptSkeleton(jaEmotion), scriptSkeleton(enEmotion.replace('持続=1200', '持続=600')))
})

test('chapter default BGM is a control setting', () => {
  assert.notDeepEqual(scriptSkeleton(ja), scriptSkeleton(en.replace('chapter: 1', 'chapter: 1\ndefault_bgm: other.ogg')))
})

test('relative paths are recursive; README and data.md are not scripts', () => {
  const root = mkdtempSync(join(tmpdir(), 'script-parity-tree-'))
  try {
    const fallback = join(root, 'ja')
    const translated = join(root, 'en')
    mkdirSync(join(fallback, 'main'), { recursive: true })
    mkdirSync(join(translated, 'main'), { recursive: true })
    writeFileSync(join(fallback, 'main', 'act.md'), ja)
    writeFileSync(join(translated, 'main', 'act.md'), en)
    writeFileSync(join(fallback, 'README.md'), 'Japanese notes')
    writeFileSync(join(translated, 'README.md'), 'English notes')
    writeFileSync(join(translated, 'data.md'), 'master data')
    assert.deepEqual(compareTrees(fallback, translated), { missing: [], extra: [], mismatches: [] })
    writeFileSync(join(translated, 'main', 'orphan.md'), en)
    assert.deepEqual(compareTrees(fallback, translated).extra, ['main/orphan.md'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('empty or invalid documents cannot silently pass as matching structures', () => {
  assert.throws(() => scriptSkeleton(''))
  assert.throws(() => scriptSkeleton('unrelated plain text without a name-name scene'))
})

test('the Japanese fallback file must parse even when no English file exists', () => {
  const root = mkdtempSync(join(tmpdir(), 'script-parity-invalid-fallback-'))
  try {
    const fallback = join(root, 'ja')
    const translated = join(root, 'en')
    mkdirSync(fallback)
    mkdirSync(translated)
    writeFileSync(join(fallback, 'script.md'), '')
    assert.throws(() => compareTrees(fallback, translated), /name-name script/)
    const result = spawnSync(process.execPath, [cli, fallback, translated], { encoding: 'utf8' })
    assert.notEqual(result.status, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('RpgEvent prose may be translated and resegmented while command structure stays fixed', () => {
  const jaEvent = `${prefix}## map: Map\n[イベント greeting]\n> 夜になった。\n**衛兵**:\n通れ。\n[待機: 500]\n[/イベント]\n`
  const enEvent = `${prefix}## map: Map\n[イベント greeting]\n> Night fell.\n> The gate opened.\n**Guard**:\nYou may pass.\n[待機: 500]\n[/イベント]\n`
  assert.deepEqual(scriptSkeleton(jaEvent), scriptSkeleton(enEvent))
  assert.notDeepEqual(scriptSkeleton(jaEvent), scriptSkeleton(enEvent.replace('[待機: 500]', '[待機: 700]')))
  assert.notDeepEqual(scriptSkeleton(jaEvent), scriptSkeleton(enEvent.replace('[待機: 500]', '[フィールド終了]')))
})

test('nested Emotion commands inside RpgEvent treat targets as display names', () => {
  const jaNested = `${prefix}## map: Map\n[イベント greeting]\n[感情: セオ, ？, 持続=1200]\n[待機: 500]\n[/イベント]\n`
  const enNested = `${prefix}## map: Map\n[イベント greeting]\n[感情: Theo, ？, 持続=1200]\n[待機: 500]\n[/イベント]\n`
  assert.deepEqual(scriptSkeleton(jaNested), scriptSkeleton(enNested))
  assert.notDeepEqual(scriptSkeleton(jaNested), scriptSkeleton(enNested.replace('？', '！')))
  assert.notDeepEqual(scriptSkeleton(jaNested), scriptSkeleton(enNested.replace('持続=1200', '持続=600')))
})

test('top-level control order matters even when the controls are otherwise identical', () => {
  const forward = scriptSkeleton(`${prefix}## start: Start\n[背景: art/a.webp]\n[待機: 500]\n`)
  const reversed = scriptSkeleton(`${prefix}## start: Start\n[待機: 500]\n[背景: art/a.webp]\n`)
  const events = (tree) => tree[0].scenes[0].events
  const orderBlind = (tree) => events(tree).map(JSON.stringify).sort()
  assert.equal(events(forward).length, 2)
  assert.deepEqual(orderBlind(forward), orderBlind(reversed)) // An order-ignoring mutation would call these equal.
  assert.notDeepEqual(forward, reversed)
})

test('nested RpgEvent control command order matters', () => {
  const forward = scriptSkeleton(`${prefix}## map: Map\n[イベント gate]\n[待機: 500]\n[ワープ: exit]\n[/イベント]\n`)
  const reversed = scriptSkeleton(`${prefix}## map: Map\n[イベント gate]\n[ワープ: exit]\n[待機: 500]\n[/イベント]\n`)
  const commands = (tree) => tree[0].scenes[0].events[0].value.commands
  const orderBlind = (tree) => commands(tree).map(JSON.stringify).sort()
  assert.equal(commands(forward).length, 2)
  assert.deepEqual(orderBlind(forward), orderBlind(reversed)) // The test detects sorting this array as well.
  assert.notDeepEqual(forward, reversed)
})

test('Condition allows translated prose but preserves nested control order', () => {
  const jaCondition = `${prefix}## start: Start\n[条件: unlocked]\n> 夜になった。\n[背景: art/a.webp]\n[待機: 500]\n[/条件]\n`
  const enCondition = `${prefix}## start: Start\n[条件: unlocked]\n> Night fell.\n> The gate opened.\n[背景: art/a.webp]\n[待機: 500]\n[/条件]\n`
  const reversed = enCondition.replace('[背景: art/a.webp]\n[待機: 500]', '[待機: 500]\n[背景: art/a.webp]')
  const jaTree = scriptSkeleton(jaCondition)
  const enTree = scriptSkeleton(enCondition)
  const reversedTree = scriptSkeleton(reversed)
  const innerEvents = (tree) => tree[0].scenes[0].events[0].value.events
  const orderBlind = (tree) => innerEvents(tree).map(JSON.stringify).sort()
  assert.deepEqual(jaTree, enTree)
  assert.equal(innerEvents(enTree).length, 2)
  assert.deepEqual(orderBlind(enTree), orderBlind(reversedTree)) // Sorting nested events would hide the regression.
  assert.notDeepEqual(enTree, reversedTree)
})

test('CLI exits successfully for fallback, and fails for an orphan or structural mismatch', () => {
  const root = mkdtempSync(join(tmpdir(), 'script-parity-cli-'))
  try {
    const fallback = join(root, 'ja')
    const translated = join(root, 'en')
    mkdirSync(fallback)
    mkdirSync(translated)
    writeFileSync(join(fallback, 'script.md'), ja)
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
    assert.equal(run(fallback, translated).status, 0)
    writeFileSync(join(translated, 'orphan.md'), en)
    assert.equal(run(fallback, translated).status, 1)
    rmSync(join(translated, 'orphan.md'))
    writeFileSync(join(translated, 'script.md'), en.replace('art/a.webp', 'art/b.webp'))
    assert.equal(run(fallback, translated).status, 1)
    assert.equal(run().status, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
