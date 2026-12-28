/**
 * メニュー「ませき」の計算部 (#1235)。DOM / PixiJS に触れない純関数だけを持つ。
 * 操作は「そうび」(#881) と同じ: 人物を選び、魔石を選ぶと付け替える（装備中を選ぶと外す）。枠が埋まっていれば入れ替える。
 * 装備列の計算は `equipment.ts` の `equipItem` / `unequipItem`、能力値は戦闘と同じ `resolveMemberEquipment`。
 * 宣言した魔石は、`装備可` の範囲で最初から選べる（入手の仕組みは無い）。
 */
import { equipItem, resolveMemberEquipment, slotPlan, unequipItem } from './equipment'
import { bonusDelta, EMPTY_SLOT_TEXT, formatDelta } from './gearMenu'
import { magiciteMemberDef, type FieldMagicite } from './gearStats'
import { elementLayers, totalEquipBonus } from './magicite'
import type { MenuEntry, StatusRow } from './fieldMenuScreens'
import type { MagiciteDef } from '../types'
import { hasOwn, safeAssign } from './ownProperty'

/** 見出し行とステータス画面の行の名前 */
export const MAGICITE_LABEL = 'ませき'

/** 装備中の行の右端の文字 */
export const EQUIPPED_DETAIL = '装備中'

/** 「ませき」の一覧を作るための実行時の入力 */
export interface MagiciteMenuContext {
  magicite: FieldMagicite
  /** 人物 id → 装備している id の列（刀・防具も混ざる） */
  equipment: Readonly<Record<string, readonly string[]>>
  /** 人物の id（表示順） */
  members: readonly string[]
  /** 人物 id → 表示名。無い人物は id */
  names?: Readonly<Record<string, string>>
}

const listOf = (ctx: MagiciteMenuContext, member: string): string[] => [
  ...(hasOwn(ctx.equipment, member) ? ctx.equipment[member] : []),
]

/** 装備列のうち、実際に枠に入っていて効いている魔石（枠超過・装備可外・定義の無い id は含まない） */
export function equippedStones(ctx: MagiciteMenuContext, member: string, ids: readonly string[]) {
  return resolveMemberEquipment(
    magiciteMemberDef(member, ctx.magicite),
    { magicites: ctx.magicite.stones },
    ids.filter((id) => hasOwn(ctx.magicite.stones, id))
  ).stones
}

/** 装備変更の結果 */
export interface MagiciteChange {
  ok: boolean
  /** 説明バーに出す文 */
  notice: string
  /** 変更後の装備列（失敗は入力のまま） */
  equipment: string[]
  /** 能力値の変化の文。成功のときだけ */
  delta?: string
}

/** 枠が無い人物の理由の文 */
const NO_SLOT_TEXT = 'ませきの枠がありません'

const hasNoSlot = (ctx: MagiciteMenuContext, member: string): boolean =>
  slotPlan(magiciteMemberDef(member, ctx.magicite)).stones <= 0

/** その石を装備している別の人物がいれば、その理由の文 */
function takenText(ctx: MagiciteMenuContext, member: string, id: string): string | undefined {
  const holder = ctx.members.find(
    (m) => m !== member && equippedStones(ctx, m, listOf(ctx, m)).some((s) => s.id === id)
  )
  if (holder === undefined) return undefined
  const name = ctx.names && hasOwn(ctx.names, holder) ? ctx.names[holder] : holder
  return `${name} が そうびしています`
}

/** 能力値の変化の文。能力値が同じで属性だけ変わるときは、そう書く */
function deltaText(before: readonly MagiciteDef[], after: readonly MagiciteDef[]): string {
  const delta = bonusDelta(totalEquipBonus(before), totalEquipBonus(after))
  const layers = (stones: readonly MagiciteDef[]) => elementLayers(stones).layers.sort().join()
  if (Object.keys(delta).length === 0 && layers(before) !== layers(after))
    return 'ぞくせいが かわります'
  return formatDelta(delta)
}

/** 魔石を付ける。装備中なら外す。効いていない魔石（枠超過など）は、付け外しのときに列から除く */
export function changeMagicite(
  ctx: MagiciteMenuContext,
  member: string,
  id: string
): MagiciteChange {
  const before = listOf(ctx, member)
  const fail = (notice: string): MagiciteChange => ({ ok: false, notice, equipment: before })
  if (!hasOwn(ctx.magicite.stones, id)) return fail('その魔石はありません')
  const stone = ctx.magicite.stones[id]
  if (hasNoSlot(ctx, member)) return fail(NO_SLOT_TEXT)
  const taken = takenText(ctx, member, id)
  if (taken) return fail(`${stone.name} は ${taken}`)
  const worn = equippedStones(ctx, member, before)
  const removing = worn.some((s) => s.id === id)
  // 効いていない魔石を残すと、枠の入れ替え先の判定に入らず付け替えできなくなる
  const live = before.filter((e) => !hasOwn(ctx.magicite.stones, e) || worn.some((s) => s.id === e))
  let after: string[]
  if (removing) after = unequipItem(live, id)
  else {
    const r = equipItem(
      magiciteMemberDef(member, ctx.magicite),
      { magicites: ctx.magicite.stones },
      live,
      id
    )
    if (!r.ok) return fail(`${stone.name} は装備できません`)
    after = r.equipment
  }
  const delta = deltaText(worn, equippedStones(ctx, member, after))
  return {
    ok: true,
    notice: removing ? `${stone.name} を はずしました` : `${stone.name} を そうびしました`,
    equipment: after,
    delta,
  }
}

/** 「ませき」画面の中身。人物ごとに、装備できる魔石（宣言順）の一覧と、いま装備している魔石の見出し行 */
export function buildMagiciteContent(ctx: MagiciteMenuContext): {
  entriesByParty: Record<string, MenuEntry[]>
  headerByParty: Record<string, StatusRow[]>
} {
  const entriesByParty: Record<string, MenuEntry[]> = {}
  const headerByParty: Record<string, StatusRow[]> = {}
  for (const member of ctx.members) {
    const worn = equippedStones(ctx, member, listOf(ctx, member))
    const rows: MenuEntry[] = []
    for (const stone of Object.values(ctx.magicite.stones)) {
      if (stone.equippableBy?.length && !stone.equippableBy.includes(member)) continue
      const equipped = worn.some((s) => s.id === stone.id)
      const change = changeMagicite(ctx, member, stone.id)
      const result = change.ok ? (change.delta as string) : change.notice
      const blocked = hasNoSlot(ctx, member) ? NO_SLOT_TEXT : takenText(ctx, member, stone.id)
      rows.push({
        id: stone.id,
        label: stone.name,
        detail: equipped ? EQUIPPED_DETAIL : '',
        enabled: !blocked,
        description: blocked
          ? `${stone.name}  ${blocked}`
          : equipped
            ? `${stone.name}  はずすと ${result}`
            : `${stone.name}  そうびすると ${result}`,
      })
    }
    safeAssign(entriesByParty, member, rows)
    safeAssign<StatusRow[]>(headerByParty, member, [
      { label: MAGICITE_LABEL, value: worn[0]?.name ?? EMPTY_SLOT_TEXT },
    ])
  }
  return { entriesByParty, headerByParty }
}
