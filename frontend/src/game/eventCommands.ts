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
