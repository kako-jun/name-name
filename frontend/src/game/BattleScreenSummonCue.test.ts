/**
 * BattleScreen の召喚獣の登場 (#750): 再生中の行動に summon があるあいだ絵・想像の層のかぶせを出し、終われば隠す。
 * 絵があるときは名前の札を出さず、絵が無い／読めないときだけ絵の代わりに名前の札を出す。呼ぶのは味方だけで、右向きの絵は反転して左向きに出す（左向きの絵は反転しない）。敵は呼ばない。
 * 時間の計算そのものは battleMotionSummon.test.ts。
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  Texture,
  TextureSource,
  type Container,
  type Graphics,
  type Sprite,
  type Text,
} from 'pixi.js'
import { BattleScreen, type BattleScreenOptions } from './BattleScreen'
import { skipEntrance } from './battleScreenTestUtil'
import { BattleEngine, type SummonExecution } from './battleEngine'
import type { SummonCue } from '../types'
import type { BattleEntity } from './spellDsl'
import {
  SUMMON_APPEAR_MS,
  SUMMON_EXIT_MS,
  SUMMON_HOLD_MS,
  SUMMON_LEAVE_MS,
  SUMMON_MS,
} from './battleMotion'

/** 召喚獣が出そろう時刻 */
const SHOWN_MS = SUMMON_EXIT_MS + SUMMON_APPEAR_MS

function entity(id: string, over: Partial<BattleEntity> = {}): BattleEntity {
  return {
    id,
    name: id.toUpperCase(),
    hp: 999,
    maxHp: 999,
    mp: 4,
    maxMp: 4,
    atk: 1,
    def: 1,
    agi: 2,
    exp: 1,
    gold: 1,
    ...over,
  }
}

interface Internals {
  summonLayer: Container | null
  summonVeil: Graphics | null
  summonSprite: Sprite | null
  summonPlate: Text | null
  summonFloorY: number
  summonTextures: Map<string, Texture | null>
}
const I = (s: BattleScreen): Internals => s as unknown as Internals

const cue: SummonCue = { id: 'S1', name: 'うみの主' }
const call = (c: SummonCue = cue): SummonExecution => ({
  name: c.name,
  target: '相手全体',
  mp: 0,
  effect: 'damage 5..5',
  cue: c,
})

const created: BattleScreen[] = []
function setup(opts: BattleScreenOptions = {}, enemyOver: Partial<BattleEntity> = {}) {
  const engine = new BattleEngine([entity('hero')], [entity('boss', { atk: 0, ...enemyOver })], {
    rng: () => 0.5,
    skills: {},
  })
  const s = skipEntrance(
    new BattleScreen(engine, 800, 450, { layout: 'side', presentation: 'ff', ...opts })
  )
  created.push(s)
  return { s, engine }
}
/** エンジンを直接動かしたあと、画面に再生キューへ取り込ませる（画面のボタン操作が refresh で行うのと同じ） */
const sync = (s: BattleScreen) => (s as unknown as { refresh(): void }).refresh()
const run = (s: BattleScreen, ms: number) => {
  for (let left = ms; left > 0; left -= 16) s.tick(Math.min(16, left))
}

afterEach(() => {
  for (const s of created.splice(0)) s.destroy({ children: true })
})

describe('BattleScreen 召喚獣の登場', () => {
  it('ff のときだけ層を作り、最初は隠れている。dq / front は作らない', () => {
    const { s } = setup()
    expect(I(s).summonLayer).not.toBeNull()
    expect(I(s).summonLayer!.visible).toBe(false)
    const dq = setup({ presentation: 'dq' }).s
    expect(I(dq).summonLayer).toBeNull()
    const front = setup({ layout: 'front' }).s
    expect(I(front).summonLayer).toBeNull()
  })

  it('召喚すると名前の札が出て、登場の間は見え、終われば隠れる', () => {
    const { s, engine } = setup()
    engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 100)
    expect(I(s).summonLayer!.visible).toBe(true)
    expect(I(s).summonPlate!.text).toBe('うみの主')
    expect(I(s).summonPlate!.alpha).toBe(1)
    run(s, SUMMON_MS + 400)
    expect(I(s).summonLayer!.visible).toBe(false)
  })

  it('途中ではフェードインの途中（0 < alpha < 1）', () => {
    const { s, engine } = setup()
    engine.selectSummon(call())
    sync(s)
    s.tick(16)
    run(s, SUMMON_EXIT_MS + SUMMON_APPEAR_MS / 2)
    const a = I(s).summonPlate!.alpha
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(1)
  })

  it('想像の層: imaginary のときだけかぶせが濃くなる（そうでなければ 0 のまま）', () => {
    const plain = setup()
    plain.engine.selectSummon(call())
    sync(plain.s)
    run(plain.s, SHOWN_MS + 100)
    expect(I(plain.s).summonVeil!.alpha).toBe(0)

    const img = setup()
    img.engine.selectSummon(call({ ...cue, imaginary: true }))
    sync(img.s)
    run(img.s, SHOWN_MS + 100)
    expect(I(img.s).summonVeil!.alpha).toBeGreaterThan(0.4)
    run(img.s, SUMMON_MS + 400)
    expect(I(img.s).summonLayer!.visible).toBe(false)
  })

  it('絵が無い／読めない（null）ときは絵を出さず、名前の札だけ', () => {
    const none = setup()
    none.engine.selectSummon(call())
    sync(none.s)
    run(none.s, SHOWN_MS + 50)
    expect(I(none.s).summonSprite).toBeNull()

    const broken = setup()
    I(broken.s).summonTextures.set('summons/x.webp', null)
    broken.engine.selectSummon(call({ ...cue, image: 'summons/x.webp' }))
    sync(broken.s)
    run(broken.s, SHOWN_MS + 50)
    expect(I(broken.s).summonSprite).toBeNull()
    expect(I(broken.s).summonPlate!.text).toBe('うみの主')
  })

  it('味方が呼ぶ右向きの絵は反転する。左向きの絵は反転しない', () => {
    const right = setup()
    I(right.s).summonTextures.set('a.webp', Texture.WHITE)
    right.engine.selectSummon(call({ ...cue, image: 'a.webp' }))
    sync(right.s)
    run(right.s, SHOWN_MS + 50)
    expect(I(right.s).summonSprite!.visible).toBe(true)
    expect(I(right.s).summonSprite!.scale.x).toBeLessThan(0)

    const left = setup()
    I(left.s).summonTextures.set('a.webp', Texture.WHITE)
    left.engine.selectSummon(call({ ...cue, image: 'a.webp', faces: 'left' }))
    sync(left.s)
    run(left.s, SHOWN_MS + 50)
    expect(I(left.s).summonSprite!.scale.x).toBeGreaterThan(0)
  })

  it('敵の特技に cue があっても、敵は召喚獣を呼ばない（絵も札も出ない）', () => {
    const engine = new BattleEngine(
      [entity('hero')],
      [entity('boss', { atk: 0, agi: 99, actions: ['候補=call'] })],
      {
        rng: () => 0.5,
        skills: {
          call: {
            name: 'よびごえ',
            target: '相手全体',
            effect: 'damage 1..1',
            cue: { ...cue, image: 'a.webp' },
          },
        },
      }
    )
    const s = skipEntrance(
      new BattleScreen(engine, 800, 450, { layout: 'side', presentation: 'ff' })
    )
    created.push(s)
    I(s).summonTextures.set('a.webp', Texture.WHITE)
    engine.selectAttack()
    sync(s)
    run(s, 1300)
    expect(I(s).summonSprite).toBeNull()
    expect(I(s).summonLayer!.visible).toBe(false)
  })

  it('絵の代わりの名前の札は、味方が低い位置でも下の窓の上端より上に収まる', () => {
    const { s, engine } = setup()
    for (const v of P(s).partyViews) v.slotRef = { ...v.slotRef, y: 400 }
    engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 50)
    const plate = I(s).summonPlate!
    expect(plate.visible).toBe(true)
    expect(I(s).summonFloorY).toBeLessThan(450)
    expect(plate.y + Number(plate.style.fontSize) * 1.5).toBeLessThanOrEqual(I(s).summonFloorY)
  })

  it('絵があるときは、絵の下に名前の札を出さない（読み込み中も出さない） (#1268)', () => {
    const shown = setup()
    const s = summoned(shown, picture(64, 64))
    expect(I(s).summonSprite!.visible).toBe(true)
    expect(I(s).summonPlate!.visible).toBe(false)

    const loading = setup()
    ;(loading.s as unknown as { summonLoading: Set<string> }).summonLoading.add('slow.webp')
    loading.engine.selectSummon(call({ ...cue, image: 'slow.webp' }))
    sync(loading.s)
    run(loading.s, SHOWN_MS + 50)
    expect(I(loading.s).summonPlate!.visible).toBe(false)
  })

  /** 絵の読み込みが終わっていない状態で呼び、出そろった時刻まで進める（味方は低い位置。札の分を空けるかが y に出る） */
  function loadingSummon() {
    const made = setup()
    const { s, engine } = made
    for (const v of P(s).partyViews) v.slotRef = { ...v.slotRef, y: 400 }
    ;(s as unknown as { summonLoading: Set<string> }).summonLoading.add('slow.webp')
    engine.selectSummon(call({ ...cue, image: 'slow.webp' }))
    sync(s)
    run(s, SHOWN_MS + 50)
    return made
  }
  const spot = (s: BattleScreen) => (s as unknown as { summonSpot: { y: number } }).summonSpot

  it('読み込みに失敗した絵の代わりに、名前の札が見える (#1268)', () => {
    const { s, engine } = setup()
    I(s).summonTextures.set('broken.webp', null)
    engine.selectSummon(call({ ...cue, image: 'broken.webp' }))
    sync(s)
    run(s, SHOWN_MS + 50)
    expect(I(s).summonPlate!.visible).toBe(true)
    expect(I(s).summonPlate!.text).toBe('うみの主')
  })

  it('読み込み中は、札の分を空けずに位置を決める (#1268)', () => {
    const { s } = loadingSummon()
    expect(spot(s).y).toBe(I(s).summonFloorY)
  })

  it('読み込み中のあと成功すれば絵だけ、失敗すれば札を出す (#1268)', () => {
    const ok = loadingSummon().s
    I(ok).summonTextures.set('slow.webp', picture(64, 64))
    run(ok, 16)
    expect(I(ok).summonSprite!.visible).toBe(true)
    expect(I(ok).summonPlate!.visible).toBe(false)

    const ng = loadingSummon().s
    I(ng).summonTextures.set('slow.webp', null)
    run(ng, 16)
    expect(I(ng).summonPlate!.visible).toBe(true)
    expect(spot(ng).y).toBeLessThan(I(ng).summonFloorY)
  })

  it('絵のある召喚のあとの絵の無い召喚では、札を出し直して前の絵は隠す (#1268)', () => {
    const made = setupPair()
    const s = summoned(made, picture(64, 64))
    run(s, SUMMON_MS + 8000)
    untilInput(s, made.engine)
    expect(I(s).summonLayer!.visible).toBe(false)
    made.engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 50)
    expect(I(s).summonSprite!.visible).toBe(false)
    expect(I(s).summonPlate!.visible).toBe(true)
  })

  it('登場の始まりに 1 回だけ onSummonCue を呼ぶ（tick を重ねても増えない）', () => {
    const seen: string[] = []
    const { s, engine } = setup({ onSummonCue: (c) => seen.push(c.id) })
    engine.selectSummon(call({ ...cue, se: 'se/a.ogg' }))
    sync(s)
    run(s, SHOWN_MS + SUMMON_HOLD_MS)
    expect(seen).toEqual(['S1'])
  })

  it('演出の元の無い召喚・通常攻撃では層を出さず、コールバックも呼ばない', () => {
    const seen: string[] = []
    const { s, engine } = setup({ onSummonCue: (c) => seen.push(c.id) })
    engine.selectSummon({ name: 'ただの', target: '相手全体', mp: 0, effect: 'damage 1..1' })
    sync(s)
    run(s, 800)
    expect(I(s).summonLayer!.visible).toBe(false)
    expect(seen).toEqual([])
  })

  it('味方が消える → 召喚獣 → 消える → 味方が戻る → 敵の数字、の順 (#1268)', () => {
    const { s, engine } = setup()
    const party = () =>
      (s as unknown as { partyViews: { container: Container }[] }).partyViews[0].container
    const popups = () => (s as unknown as { popups: unknown[] }).popups.length
    let now = 0
    const to = (ms: number) => {
      run(s, ms - now)
      now = ms
    }
    engine.selectSummon(call())
    sync(s)
    to(SHOWN_MS + 50)
    expect(party().alpha).toBe(0)
    expect(I(s).summonPlate!.alpha).toBe(1)
    expect(popups()).toBe(0)
    to(SHOWN_MS + SUMMON_HOLD_MS + SUMMON_LEAVE_MS + 100)
    expect(party().alpha).toBeGreaterThan(0)
    expect(party().alpha).toBeLessThan(1)
    expect(I(s).summonPlate!.alpha).toBe(0)
    expect(popups()).toBe(0)
    to(SUMMON_MS + 50)
    expect(party().alpha).toBe(1)
    expect(I(s).summonLayer!.visible).toBe(false)
    expect(popups()).toBeGreaterThan(0)
  })

  it('エフェクトのシートが無ければ、攻撃の段に閃光を描く。回復の召喚は踏み込まず閃光も無い (#1268)', () => {
    const flash = (s: BattleScreen) =>
      (s as unknown as { summonFlash: Graphics }).summonFlash.getLocalBounds().width
    const hit = setup()
    hit.engine.selectSummon(call())
    sync(hit.s)
    run(hit.s, SHOWN_MS + SUMMON_HOLD_MS * 0.25)
    expect(flash(hit.s)).toBeGreaterThan(0)
    expect(I(hit.s).summonPlate!.x).toBeLessThan(partyCenter(hit.s).x)

    const heal = setup()
    heal.engine.selectSummon({
      name: 'いやし',
      target: '仲間全体',
      mp: 0,
      effect: 'heal 5..5',
      cue,
    })
    sync(heal.s)
    run(heal.s, SHOWN_MS + SUMMON_HOLD_MS * 0.25)
    expect(flash(heal.s)).toBe(0)
    expect(I(heal.s).summonPlate!.x).toBeCloseTo(partyCenter(heal.s).x, 0)
  })
})

/** 味方 2 人の ATB 戦闘（従来ターン制は先頭の 1 人しか動かないので、2 人目・演出中の入力は ATB で確かめる）。最初の番まで進めて返す */
function setupPair(opts: BattleScreenOptions = {}, rng = () => 0.5) {
  const engine = new BattleEngine(
    [entity('hero'), entity('ally')],
    [entity('boss', { atk: 0, agi: 0 })],
    { rng, skills: {}, atb: { mode: 'wait' } }
  )
  const s = skipEntrance(
    new BattleScreen(engine, 800, 450, { layout: 'side', presentation: 'ff', ...opts })
  )
  created.push(s)
  untilInput(s, engine)
  return { s, engine }
}
function untilInput(s: BattleScreen, engine: BattleEngine) {
  for (let i = 0; i < 2000 && engine.getState().phase !== 'party-input'; i++) s.tick(16)
  expect(engine.getState().phase).toBe('party-input')
}
interface Views {
  partyViews: { container: Container; selectMark: Graphics }[]
  popups: unknown[]
  messageText: Text | null
}
const V = (s: BattleScreen): Views => s as unknown as Views

describe('BattleScreen 召喚のレビュー指摘 (#1268)', () => {
  it('全対象 miss でも、踏み込みと攻撃の段の閃光を出す', () => {
    const { s, engine } = setup()
    engine.selectSummon({ ...call(), effect: 'damage 0..0' })
    sync(s)
    run(s, SHOWN_MS + SUMMON_HOLD_MS * 0.25)
    const flash = (s as unknown as { summonFlash: Graphics }).summonFlash
    expect(flash.getLocalBounds().width).toBeGreaterThan(0)
    expect(I(s).summonPlate!.x).toBeLessThan(partyCenter(s).x)
  })

  it('演出中は名前の窓を出し、味方が戻り切ったら消してダメージ数字を見せる', () => {
    const { s, engine } = setup()
    engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 50)
    expect(V(s).messageText!.visible).toBe(true)
    run(s, SUMMON_MS - SHOWN_MS)
    expect(V(s).popups.length).toBeGreaterThan(0)
    expect(V(s).messageText!.visible).toBe(false)
  })

  it('targetCursor off では、消えた味方を対象に選んでいる間はその味方と ▼ を見せる', () => {
    const heal = { id: 'h', name: 'かいふく', target: '味方単体', mp: 0, effect: 'heal 1..1' }
    const { s, engine } = setupPair({
      commandLayout: 'cross',
      menu: { spells: { hero: [heal], ally: [heal] } },
    })
    engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 50)
    expect(V(s).partyViews.map((v) => v.container.alpha)).toEqual([0, 0])
    const press = (key: string) =>
      globalThis.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
    press('ArrowLeft') // じゅもん
    press('Enter') // かいふく → 対象選択
    s.tick(16)
    const views = V(s).partyViews
    const marked = views.filter((v) => v.selectMark.visible)
    expect(marked).toHaveLength(1)
    expect(marked[0].container.alpha).toBe(1)
    expect(views.filter((v) => v !== marked[0]).map((v) => v.container.alpha)).toEqual([0])
  })

  it('2 人が続けて呼んでも、1 回ずつ知らせて、終われば味方が戻る', () => {
    const seen: string[] = []
    const { s, engine } = setupPair({ onSummonCue: (c) => seen.push(c.id) })
    engine.selectSummon(call())
    sync(s)
    run(s, SUMMON_MS + 1500)
    untilInput(s, engine)
    engine.selectSummon(call({ id: 'S2', name: 'ひのとり' }))
    sync(s)
    run(s, SHOWN_MS + 50)
    expect(V(s).partyViews[1].container.alpha).toBe(0)
    expect(I(s).summonPlate!.text).toBe('ひのとり')
    run(s, SUMMON_MS + 1500)
    expect(seen).toEqual(['S1', 'S2'])
    expect(V(s).partyViews.map((v) => v.container.alpha)).toEqual([1, 1])
    expect(I(s).summonLayer!.visible).toBe(false)
  })

  it('召喚で勝っても、味方は戻り、層は隠れて戦闘が閉じる', () => {
    const seen: string[] = []
    const { s, engine } = setup({ onClose: (o) => seen.push(o) }, { hp: 1, maxHp: 1 })
    engine.selectSummon(call())
    sync(s)
    run(s, SUMMON_MS + 8000)
    expect(V(s).partyViews[0].container.alpha).toBe(1)
    expect(I(s).summonLayer!.visible).toBe(false)
    expect(seen).toEqual(['victory'])
  })

  it('演出中に逃げても、味方は戻り、層は隠れて戦闘が閉じる', () => {
    const seen: string[] = []
    const { s, engine } = setupPair({ onClose: (o) => seen.push(o) }, () => 0.2)
    engine.selectSummon(call())
    sync(s)
    run(s, SHOWN_MS + 50)
    engine.selectEscape()
    sync(s)
    run(s, SUMMON_MS + 3000)
    expect(V(s).partyViews.map((v) => v.container.alpha)).toEqual([1, 1])
    expect(I(s).summonLayer!.visible).toBe(false)
    expect(seen).toEqual(['escaped'])
  })
})

interface Slot {
  x: number
  y: number
  width: number
  size: number
}
interface Spot {
  partyViews: { slotRef: Slot; anchorX: number }[]
  enemyViews: { slotRef: Slot; anchorX: number }[]
  effectInstances: { kind: string; sprite: Sprite }[]
  effectTextures: Map<string, Texture | null>
}
const P = (s: BattleScreen): Spot => s as unknown as Spot
/** 味方が立っている枠全体の中心 */
function partyCenter(s: BattleScreen) {
  const slots = P(s).partyViews.map((v) => v.slotRef)
  const mid = (lo: number[], hi: number[]) => (Math.min(...lo) + Math.max(...hi)) / 2
  return {
    x: mid(
      slots.map((r) => r.x),
      slots.map((r) => r.x + r.width)
    ),
    y: mid(
      slots.map((r) => r.y),
      slots.map((r) => r.y + r.size)
    ),
  }
}
/** 味方を左・敵を右に置き換える */
function mirror(s: BattleScreen) {
  for (const v of [...P(s).partyViews, ...P(s).enemyViews]) {
    v.slotRef = { ...v.slotRef, x: 800 - v.slotRef.x - v.slotRef.width }
    v.anchorX = 800 - v.anchorX
  }
}
const picture = (width: number, height: number) =>
  new Texture({ source: new TextureSource({ width, height }) })
/** 絵を読み込んだ状態で呼び、出そろった時刻まで進める */
function summoned(
  made: { s: BattleScreen; engine: BattleEngine },
  tex: Texture,
  over: Partial<SummonExecution> = {},
  before: (s: BattleScreen) => void = () => {}
) {
  const { s, engine } = made
  before(s)
  I(s).summonTextures.set('p.webp', tex)
  engine.selectSummon({ ...call({ ...cue, image: 'p.webp' }), ...over })
  sync(s)
  run(s, SHOWN_MS + 20)
  return s
}
/** 絵の左右上下の端 */
const edges = (s: BattleScreen) => {
  const sp = I(s).summonSprite!
  const w = Math.abs(sp.scale.x) * sp.texture.width
  const h = sp.scale.y * sp.texture.height
  return { left: sp.x - w / 2, right: sp.x + w / 2, top: sp.y - h / 2, bottom: sp.y + h / 2 }
}
const heal: Partial<SummonExecution> = { target: '仲間全体', effect: 'heal 5..5' }

describe('召喚獣の出る場所 (#1268)', () => {
  it('絵の中心が、味方が立っていた位置の中心に出る（人数が変われば、その中心） (#1268)', () => {
    for (const made of [setup(), setupPair()]) {
      const s = summoned(made, picture(64, 64), heal)
      const c = partyCenter(s)
      expect(c.x).toBeGreaterThan(400)
      expect(I(s).summonSprite!.x).toBeCloseTo(c.x, 0)
      // 札の分を空けないので、縦も中心そのもの
      expect(I(s).summonSprite!.y).toBeCloseTo(c.y, 0)
    }
  })

  it('絵の代わりの名前の札も、味方の中心に出る', () => {
    const { s, engine } = setup()
    engine.selectSummon({ ...call(), ...heal })
    sync(s)
    run(s, SHOWN_MS + 20)
    const c = partyCenter(s)
    expect(I(s).summonPlate!.x).toBeCloseTo(c.x, 0)
    expect(I(s).summonPlate!.y).toBeCloseTo(c.y, 0)
  })

  it('大きい絵は、画面の中と下の窓より上に収める', () => {
    for (const tex of [picture(2000, 500), picture(500, 2000), picture(2000, 2000)]) {
      const s = summoned(setup(), tex, heal)
      const e = edges(s)
      expect(e.left).toBeGreaterThanOrEqual(0)
      expect(e.right).toBeLessThanOrEqual(800)
      expect(e.top).toBeGreaterThanOrEqual(0)
      expect(e.bottom).toBeLessThanOrEqual(I(s).summonFloorY)
      expect(I(s).summonSprite!.x).toBeGreaterThan(400)
    }
  })

  it('味方が右なら左へ踏み込み、味方が左なら左側に出て右へ踏み込む（絵の向きも相手側）', () => {
    for (const left of [false, true]) {
      const s = summoned(setup(), picture(64, 64), {}, left ? mirror : undefined)
      const c = partyCenter(s)
      expect(c.x < 400).toBe(left)
      run(s, SUMMON_HOLD_MS * 0.3)
      const sp = I(s).summonSprite!
      expect(Math.sign(sp.x - c.x)).toBe(left ? 1 : -1)
      expect(sp.scale.x > 0).toBe(left)
    }
  })

  it('summon の詠唱エフェクトも召喚獣の位置に出る', () => {
    const sheet = {
      image: 'fx.png',
      frames: 1,
      columns: 1,
      frameMs: 2000,
      anchor: 'hand' as const,
      scale: 1,
    }
    const made = setup({ effects: { summon: sheet } })
    P(made.s).effectTextures.set('fx.png', picture(32, 32))
    const s = summoned(made, picture(64, 64), heal)
    const fx = P(s).effectInstances.find((e) => e.kind === 'summon')!
    expect(fx.sprite.x).toBeCloseTo(I(s).summonSprite!.x, 0)
    expect(fx.sprite.y).toBeCloseTo(I(s).summonSprite!.y, 0)
  })
})
