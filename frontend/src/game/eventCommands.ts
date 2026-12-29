/** `[イベント]` のコマンド列を扱う小さな純関数 (#1069)。 */
import type { EventCommand, FlagValue } from '../types'

/** `[条件:]` の中も含めて、すべてのコマンドを書いた順にたどる */
export function* walkEventCommands(commands: readonly EventCommand[]): Generator<EventCommand> {
  for (const c of commands) {
    yield c
    if (c.type === 'Condition') yield* walkEventCommands(c.commands)
  }
}

/** イベントが読み書きするフラグ名（`[フラグ:]` `[条件:]`・選択肢の `[条件:]` `[完了:]`） */
export function eventFlagNames(events: Iterable<readonly EventCommand[]>): Set<string> {
  const names = new Set<string>()
  for (const commands of events)
    for (const c of walkEventCommands(commands)) {
      if (c.type === 'Flag') names.add(c.name)
      else if (c.type === 'Condition') names.add(c.flag)
      else if (c.type === 'Choice')
        for (const o of c.options) {
          if (o.condition) names.add(o.condition)
          if (o.cleared) names.add(o.cleared)
        }
    }
  return names
}

/** 戦闘結果の `フラグ=` の素の値を、ノベルの `[フラグ:]` と同じ形にする */
export function toFlagValue(v: boolean | number | string): FlagValue {
  if (typeof v === 'boolean') return { Bool: v }
  return typeof v === 'number' ? { Number: v } : { String: v }
}

/**
 * イベントの冒頭で実行される `[仲間配置:]` (#1269)。手前や間の `[フラグ:]` は写しに適用して読み飛ばし、
 * `[条件:]` はその時点の値で中へ入る。`evaluate` が false（別のイベントの実行中で値が変わりうる）なら `[条件:]` で止まる
 */
export function leadingPartyPlaces(
  commands: readonly EventCommand[],
  flags: Readonly<Record<string, boolean>>,
  evaluate: boolean
): Extract<EventCommand, { type: 'PartyPlace' }>[] {
  const scan = new Map(Object.entries(flags))
  const out: Extract<EventCommand, { type: 'PartyPlace' }>[] = []
  /** 続きを読めるなら true */
  const walk = (list: readonly EventCommand[]): boolean => {
    for (const c of list) {
      if (c.type === 'PartyPlace') out.push(c)
      else if (c.type === 'Flag') scan.set(c.name, 'Bool' in c.value ? c.value.Bool : true)
      else if (c.type === 'Condition' && evaluate) {
        if (scan.get(c.flag) === true && !walk(c.commands)) return false
      } else return false
    }
    return true
  }
  walk(commands)
  return out
}
