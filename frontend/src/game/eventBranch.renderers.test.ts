/** 見下ろし型・レイキャストのイベントの分岐 (#1069): 配線・フラグの持ち越し・選択中の入力 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Container } from 'pixi.js'
import { AudioManager } from './AudioManager'
import { ChoiceOverlay } from './ChoiceOverlay'
import { EventChoiceLayer, eventFlagKey } from './eventBranch'
import type { EventRunner, NpcMover } from './eventRunner'
import { RaycastRenderer } from './RaycastRenderer'
import { TopDownRenderer } from './TopDownRenderer'
import { resetTouchTapSuppressionForTest } from './touchInput'
import type { BattleResult } from './loot'
import type { EventCommand, FlagValue } from '../types'
import type { RPGProject } from '../types/rpg'

class FakeDialogBox {
  shown: string[] = []
  isShowing = false
  show(_name: string, text: string): void {
    this.shown.push(text)
    this.isShowing = true
  }
  hide(): void {
    this.isShowing = false
  }
  isTyping(): boolean {
    return false
  }
  skipTypewriter(): void {}
  nextPage(): boolean {
    return false
  }
  isJustShown(): boolean {
    return false
  }
  setMsPerChar(): void {}
}

interface Internals {
  app: { stage: Container; renderer: object }
  initialized: boolean
  screenWidth: number
  screenHeight: number
  dialogBox: FakeDialogBox
  eventRunner: EventRunner
  inputLocked: boolean
  menuOverlay: object | null
  createEventRunner(d: FakeDialogBox, m: NpcMover): EventRunner
  tryTalk(): void
  handleTap(): void
  handleKeyDown(e: KeyboardEvent): void
  battleScreen: {
    engine: { selectAttack(): void; getResult(): BattleResult | null }
    opts: { onClose: (o: string, r: BattleResult) => void }
  } | null
  load(p: RPGProject): void
  setInitialFlags(flags: Record<string, FlagValue>): void
  destroy(): void
}

const say = (t: string): EventCommand => ({ type: 'Narration', text: [t] })
const when = (flag: string, ...commands: EventCommand[]): EventCommand => ({
  type: 'Condition',
  flag,
  commands,
})
const pick: EventCommand = { type: 'Choice', options: [{ text: '行く', jump: '先' }] }

function project(over: Partial<RPGProject> = {}): RPGProject {
  return {
    name: 't',
    version: '1.0.0',
    map: {
      width: 3,
      height: 3,
      tileSize: 32,
      tiles: Array.from({ length: 3 }, () => Array(3).fill(0)),
    },
    player: { x: 0, y: 0, direction: 'right' },
    npcs: [],
    rpgEvents: [{ name: '先', commands: [say('着いた')] }],
    ...over,
  } as RPGProject
}

function make(
  Renderer: typeof TopDownRenderer | typeof RaycastRenderer,
  over: Partial<RPGProject> = {},
  initial?: Record<string, FlagValue>
): Internals {
  const i = new Renderer() as unknown as Internals
  i.app = { stage: new Container(), renderer: {} }
  i.screenWidth = 800
  i.screenHeight = 600
  i.dialogBox = new FakeDialogBox()
  if (initial) i.setInitialFlags(initial)
  i.load(project(over))
  i.initialized = true
  i.eventRunner = i.createEventRunner(i.dialogBox, { moveNpcTo: () => Promise.resolve() })
  return i
}

const choiceShown = (i: Internals) => i.app.stage.children.some((c) => c instanceof ChoiceOverlay)
const enter = () => new KeyboardEvent('keydown', { key: 'Enter' })

beforeEach(() => {
  // jsdom に無い音の出力だけ止める
  vi.spyOn(AudioManager.prototype, 'ensureContext').mockImplementation(() => {})
  vi.spyOn(AudioManager.prototype, 'playSelectTone').mockImplementation(() => {})
  localStorage.clear()
  resetTouchTapSuppressionForTest()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe.each([
  ['TopDownRenderer', TopDownRenderer],
  ['RaycastRenderer', RaycastRenderer],
] as const)('%s', (_label, Renderer) => {
  const probe = [when('f', say('立っている')), say('終')]
  const first = (i: Internals) => {
    i.eventRunner.run(probe)
    return i.dialogBox.shown[0]
  }

  it('[フラグ:] は作り直し（再読み込み）の後も残る', () => {
    make(Renderer).eventRunner.run([{ type: 'Flag', name: 'f', value: { Bool: true } }])
    expect(first(make(Renderer))).toBe('立っている')
  })

  it('壊れた保存値は無いものとして扱う', () => {
    for (const broken of ['{', '{"Bool":"yes"}', 'true', 'null']) {
      localStorage.setItem(eventFlagKey('t', 'f'), broken)
      expect(first(make(Renderer)), broken).toBe('終')
    }
  })

  it('同じ名前の保存値はノベルから渡ったフラグより優先し、保存に無い名前はノベルの値', () => {
    expect(first(make(Renderer, {}, { f: { Bool: true } }))).toBe('立っている')
    localStorage.setItem(eventFlagKey('t', 'f'), '{"Bool":false}')
    expect(first(make(Renderer, {}, { f: { Bool: true } }))).toBe('終')
    localStorage.setItem(eventFlagKey('t', 'f'), '{"Bool":true}')
    expect(first(make(Renderer, {}, { f: { Bool: false } }))).toBe('立っている')
  })

  it('別の作品の保存値は混ざらない', () => {
    make(Renderer).eventRunner.run([{ type: 'Flag', name: 'f', value: { Bool: true } }])
    expect(first(make(Renderer, { name: 'other' }))).toBe('終')
    expect(first(make(Renderer))).toBe('立っている')
  })

  it('戦闘結果の フラグ= が直後の [条件:] に効く', async () => {
    const i = make(Renderer, {
      monsters: { boss: { id: 'boss', name: 'B', hp: 1, atk: 0, def: 0, agi: 1, exp: 0, gold: 0 } },
      party: {
        hero: { id: 'hero', name: 'h', level: 1, hp: 9, mp: 0, atk: 99, def_value: 0, agi: 9 },
      },
      partyOrder: ['hero'],
      battleScripts: { b: { id: 'b', enemies: 'boss', rules: ['勝利時: フラグ=won=true'] } },
    } as unknown as Partial<RPGProject>)
    i.eventRunner.run([{ type: 'Battle', id: 'b' }, when('won', say('勝った後')), say('終')])
    i.battleScreen!.engine.selectAttack()
    i.battleScreen!.opts.onClose('victory', i.battleScreen!.engine.getResult()!)
    await vi.waitFor(() => expect(i.dialogBox.shown).toEqual(['勝った後']))
  })
})

describe('TopDownRenderer: 選択中', () => {
  it('タップでメニューが開かない', () => {
    const i = make(TopDownRenderer)
    const showMenu = vi.fn()
    i.menuOverlay = { isShowing: () => false, showMenu, hideMenu: vi.fn() }
    i.eventRunner.run([pick])
    i.handleTap()
    expect(showMenu).not.toHaveBeenCalled()
    // 対照: 選択肢が無ければ同じタップでメニューが開く
    i.eventRunner.destroy()
    i.handleTap()
    expect(showMenu).toHaveBeenCalled()
  })

  it('load() で前のマップの選択肢が消える', () => {
    const i = make(TopDownRenderer)
    i.eventRunner.run([pick])
    expect(choiceShown(i)).toBe(true)
    i.load(project())
    expect(choiceShown(i)).toBe(false)
  })
})

describe('RaycastRenderer: NPC の選択肢', () => {
  it('話しかける → 選ぶ → 行き先の台詞 → 送ると入力ロックが解ける', () => {
    const i = make(RaycastRenderer, {
      npcs: [
        { id: 'n', name: 'n', x: 1, y: 0, color: 0, message: 'x', scene: '番人' },
      ] as RPGProject['npcs'],
      rpgEvents: [
        { name: '番人', commands: [pick] },
        { name: '先', commands: [say('着いた')] },
      ],
    })
    i.tryTalk()
    expect(choiceShown(i)).toBe(true)
    expect(i.inputLocked).toBe(true)
    i.handleKeyDown(enter())
    expect(choiceShown(i)).toBe(false)
    expect(i.dialogBox.shown).toEqual(['着いた'])
    expect(i.inputLocked).toBe(true)
    i.handleKeyDown(enter())
    expect(i.inputLocked).toBe(false)
  })
})

describe('EventChoiceLayer のスクロール', () => {
  const view = (canvas: HTMLCanvasElement) => ({
    parent: new Container(),
    width: 400,
    height: 120,
    canvas,
  })
  const request = {
    options: Array.from({ length: 8 }, (_, i) => ({ text: `${i}`, jump: `${i}` })),
    columns: null,
    locked: [] as boolean[],
    cleared: [] as boolean[],
    onSelect: () => true,
  }
  const wheel = () => new WheelEvent('wheel', { deltaY: 100, cancelable: true })

  it('長い選択肢の間だけ touch-action を止めてホイールを使い、閉じると戻す', () => {
    const canvas = document.createElement('canvas')
    canvas.style.touchAction = 'pan-y'
    const layer = new EventChoiceLayer(() => view(canvas))
    layer.show(request)
    expect(canvas.style.touchAction).toBe('none')
    const during = wheel()
    canvas.dispatchEvent(during)
    expect(during.defaultPrevented).toBe(true)
    layer.hide()
    expect(canvas.style.touchAction).toBe('pan-y')
    const after = wheel()
    canvas.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
    layer.destroy()
  })
})
