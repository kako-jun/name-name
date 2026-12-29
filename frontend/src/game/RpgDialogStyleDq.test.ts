/**
 * `dialog_style: dq` (#1288)。従来の会話窓のまま、話者名だけを一切出さない。
 * - 両 RPG レンダラーの配線（setDialogStyle → fieldDialogOptions → DialogBox）: dq で名前が消え、窓の位置・形は従来と同一
 * - 既定（未指定）では名前が出る（回帰）
 * - EventRunner の Dialog（話者名つき台詞）でも dq で名前が消える
 * - DialogBox 単体: 名札（nameSeparateBox）・設計どおりの窓（ffPlacement の名前行）でも名前が出ない
 */
import { describe, expect, it, vi } from 'vitest'
import { Container } from 'pixi.js'
import type { Ticker } from 'pixi.js'

vi.mock('./FontLoader', () => ({
  ensureFontLoaded: vi.fn().mockResolvedValue(undefined),
  extractPrimaryFamily: (f: string) => f.split(',')[0]?.trim() ?? f,
  resetFontLoaderCache: vi.fn(),
  __setDocumentForTest: vi.fn(),
}))
// jsdom は文字幅を測れないので 1 文字 = 10px に差し替える
vi.mock('./wordwrap', async () => {
  const actual = await vi.importActual<typeof import('./wordwrap')>('./wordwrap')
  return {
    ...actual,
    wordwrap: (text: string, maxWidth: number) =>
      actual.wrapTextWithMeasure(text, maxWidth, (s) => s.length * 10),
  }
})
// init が作る周辺 UI は jsdom で文字幅を測れず落ちるので、会話窓の配線に関係ない部分は空の Container にする
vi.mock('./TouchMenuOverlay', async () => {
  const { Container } = await import('pixi.js')
  const actual = await vi.importActual<typeof import('./TouchMenuOverlay')>('./TouchMenuOverlay')
  return { ...actual, TouchMenuOverlay: class extends Container {} }
})
vi.mock('./MinimapOverlay', async () => {
  const { Container } = await import('pixi.js')
  return { MinimapOverlay: class extends Container {} }
})
import { DialogBox } from './DialogBox'
import { TopDownRenderer } from './TopDownRenderer'
import { RaycastRenderer } from './RaycastRenderer'
import { EventRunner } from './eventRunner'
import { fieldDialogFontSize, fieldDialogOptions } from './ffDialog'
import type { FfPlacement } from './DialogBox'

interface BoxInternals {
  ticker: Ticker
  nameText: { text: string; visible: boolean }
  nameBox: { visible: boolean }
  inlineNameText: { text: string; visible: boolean } | null
  dialogText: { y: number; visible: boolean }
  ffNameLine: boolean
}
const boxInternals = (b: DialogBox): BoxInternals => b as unknown as BoxInternals

function expectNameHidden(box: DialogBox): void {
  const i = boxInternals(box)
  expect(i.nameText.visible).toBe(false)
  expect(i.nameBox.visible).toBe(false)
  expect(i.inlineNameText?.visible ?? false).toBe(false)
  expect(i.ffNameLine).toBe(false)
}

interface RendererInternals {
  app: { stage: Container }
  dialogBox: DialogBox | null
  dialogStyle: string | undefined
  screenWidth: number
  screenHeight: number
}

describe.each([
  ['TopDownRenderer', () => new TopDownRenderer()],
  ['RaycastRenderer', () => new RaycastRenderer()],
] as Array<[string, () => TopDownRenderer | RaycastRenderer]>)(
  '%s.init が作る会話窓の dialog_style: dq (#1288)',
  (_name, create) => {
    async function initWith(style: string | null | undefined, set = true): Promise<DialogBox> {
      const r = create()
      const i = r as unknown as RendererInternals
      i.app = {
        init: async () => {},
        canvas: document.createElement('canvas'),
        stage: new Container(),
        ticker: { add: vi.fn(), remove: vi.fn() },
        destroy: vi.fn(),
      } as unknown as RendererInternals['app']
      if (set) r.setDialogStyle(style)
      await r.init(document.createElement('div'))
      const box = i.dialogBox!
      boxInternals(box).ticker.stop()
      return box
    }

    it("setDialogStyle は 'dq' を受け付ける（大文字・空白は許容）", () => {
      const r = create()
      const i = r as unknown as RendererInternals
      r.setDialogStyle('dq')
      expect(i.dialogStyle).toBe('dq')
      r.setDialogStyle(' DQ ')
      expect(i.dialogStyle).toBe('dq')
      r.setDialogStyle('toheart')
      expect(i.dialogStyle).toBeUndefined()
    })

    it('dq: NPC 会話で名前が一切出ない。本文は出る', async () => {
      const box = await initWith('dq')
      box.show('ガイド', 'ようこそ')
      expectNameHidden(box)
      expect(boxInternals(box).dialogText.visible).toBe(true)
      expect(box.isShowing).toBe(true)
      box.dispose()
    })

    it('dq: 窓の位置・形は従来の窓と同一（ff の改ページにもならない）', async () => {
      const dq = await initWith('dq')
      const plain = await initWith(undefined, false)
      dq.show('ガイド', 'ようこそ')
      plain.show('ガイド', 'ようこそ')
      expect(dq.getBoxRect()).toEqual(plain.getBoxRect())
      expect(dq.getPageInfo()).toEqual({ page: 0, pages: 0 })
      dq.dispose()
      plain.dispose()
    })

    it('既定（未指定）: 名前が出る（回帰）', async () => {
      const box = await initWith(undefined, false)
      box.show('ガイド', 'ようこそ')
      const i = boxInternals(box)
      expect(i.inlineNameText?.visible).toBe(true)
      expect(i.inlineNameText?.text).toBe('ガイド')
      box.dispose()
    })
  }
)

describe('EventRunner の台詞と dialog_style: dq (#1288)', () => {
  function makeBox(style: 'dq' | undefined): DialogBox {
    const box = new DialogBox({
      screenWidth: 800,
      screenHeight: 600,
      boxHeight: 120,
      fontSize: 18,
      bgColor: 0x000033,
      nameColor: 0xffe066,
      nameSeparateBox: false,
      ...fieldDialogOptions({ dialogStyle: style }),
    })
    boxInternals(box).ticker.stop()
    return box
  }

  it('dq: 話者名つき Dialog でも名前が出ない', () => {
    const box = makeBox('dq')
    const runner = new EventRunner(box, { moveNpcTo: () => Promise.resolve() })
    runner.run([{ type: 'Dialog', character: 'ガイド', text: ['ようこそ'] }])
    expect(box.isShowing).toBe(true)
    expectNameHidden(box)
    box.dispose()
  })

  it('既定: 話者名が出る（回帰）', () => {
    const box = makeBox(undefined)
    const runner = new EventRunner(box, { moveNpcTo: () => Promise.resolve() })
    runner.run([{ type: 'Dialog', character: 'ガイド', text: ['ようこそ'] }])
    const i = boxInternals(box)
    expect(i.inlineNameText?.visible).toBe(true)
    expect(i.inlineNameText?.text).toBe('ガイド')
    box.dispose()
  })
})

describe('DialogBox の hideSpeakerName (#1288)', () => {
  function make(extra: Record<string, unknown>): DialogBox {
    const box = new DialogBox({
      screenWidth: 800,
      screenHeight: 600,
      boxHeight: 120,
      fontSize: 18,
      ...extra,
    })
    boxInternals(box).ticker.stop()
    return box
  }

  it('名札（nameSeparateBox: true）でも名札・名前が出ない', () => {
    const box = make({ nameSeparateBox: true, hideSpeakerName: true })
    box.show('ガイド', 'ようこそ')
    expectNameHidden(box)
    box.dispose()
  })

  it('名札ありの既定では名札が出る（回帰）', () => {
    const box = make({ nameSeparateBox: true })
    // jsdom は canvas 2d ctx が null で nameText.width の実測ができないため stub する
    // （DialogBox.test.ts の DB-11 と同じ手当て）
    const nameTextTarget = (box as unknown as { nameText: { width: number } }).nameText
    Object.defineProperty(nameTextTarget, 'width', { get: () => 80, configurable: true })
    box.show('ガイド', 'ようこそ')
    const i = boxInternals(box)
    expect(i.nameBox.visible).toBe(true)
    expect(i.nameText.visible).toBe(true)
    expect(i.nameText.text).toBe('ガイド')
    box.dispose()
  })

  it('設計どおりの窓（ffPlacement）でも名前行が立たず、本文位置が名前なし表示と一致する', () => {
    const place: () => FfPlacement = () => ({ footY: 100, avatar: null })
    const base = {
      screenWidth: 800,
      screenHeight: 600,
      boxHeight: Math.round(600 * 0.22),
      fontSize: fieldDialogFontSize(600),
      bgColor: 0x000033,
      nameColor: 0xffe066,
      nameSeparateBox: false,
      ffPlacement: place,
    }
    const dq = new DialogBox({
      ...base,
      ...fieldDialogOptions({ dialogStyle: 'dq', windowStyle: 'ff-blue' }),
    })
    boxInternals(dq).ticker.stop()
    dq.show('ガイド', 'ようこそ')
    expectNameHidden(dq)
    // 名前行が立たないので、本文の開始位置は「名前なしで出した窓」と同じになる
    const plain = new DialogBox({
      ...base,
      ...fieldDialogOptions({ windowStyle: 'ff-blue' }),
    })
    boxInternals(plain).ticker.stop()
    plain.show('', 'ようこそ')
    expect(boxInternals(dq).dialogText.y).toBe(boxInternals(plain).dialogText.y)
    dq.dispose()
    plain.dispose()
  })
})
