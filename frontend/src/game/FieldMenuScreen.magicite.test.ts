/** 「ませき」(#1235) の画面: 長い名前や大きい値の文が枠からはみ出さないこと */
import { Container, Text } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { FieldMenuScreen } from './FieldMenuScreen'
import { emWidth } from './fieldMenuStatus'

const LONG = 'とてもとてもながいなまえをもつせきばんのかけら'.repeat(2)

function textsOf(c: Container): Text[] {
  const out: Text[] = []
  const walk = (n: Container): void => {
    if (n instanceof Text) out.push(n)
    for (const ch of n.children) walk(ch as Container)
  }
  walk(c)
  return out
}

/** 画面幅 1280 で、1 文の見積もり幅 */
const widthOf = (t: Text): number => emWidth(t.text) * Number(t.style.fontSize)

function open(): FieldMenuScreen {
  const s = new FieldMenuScreen({ width: 1280, height: 720, acrylic: false, onClose: () => {} })
  s.open({
    items: [
      {
        id: 'magicite',
        kind: 'equip',
        label: 'ませき',
        content: {
          headerByParty: { a: [{ label: 'ませき', value: LONG }] },
          entries: [{ id: 's', label: '石', description: LONG }],
        },
      },
    ],
    party: [{ id: 'a', name: 'A', hp: 1, maxHp: 1, texture: null }],
    info: { place: 'p', gold: 0, playMs: 0, steps: 0 },
    slots: [null, null, null],
  })
  return s
}

describe('FieldMenuScreen: 長い文は幅に収める', () => {
  it('説明バーと見出しの値は、字を縮めて窓の幅に収まる', () => {
    const s = open()
    s.dispatch({ type: 'tap', index: 0 })
    s.tick(10_000)
    s.dispatch({ type: 'select', target: 'party', index: 0 })
    s.tick(10_000)
    const long = textsOf(s).filter((t) => t.text === LONG)
    expect(long.length).toBe(2)
    for (const t of long) expect(widthOf(t)).toBeLessThanOrEqual(1280)
  })
})
