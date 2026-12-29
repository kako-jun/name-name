/**
 * `buildFieldRaw` のうちマスターデータ(モンスター・味方・呪文・特技・アイテム・状態・売り物)の部分 (#1127 / 親 #1096 S3d)。純関数。
 * 入力の `FieldMasterData` は読み取りのみ(コピーして raw に入れる)。
 *
 * 呪文・特技・どうぐを入れる範囲(設計 §2-B-8。sit の「最初から使える魔法はない」「魔法はパーティ共通」「刀のアビリティは人物ごと」に合わせる):
 * - spells = いずれかの `[パーティ]` の `覚える` のうち、その味方のレベル(既定 1)以下のものの和集合（経験値表のある味方は Lv 不問で全部。味方ごとの絞り込みは `spellsForMember`）(`[呪文]` の定義順)
 * - skills = いずれかの `[パーティ]` の `わざ` と、売り物の刀の `わざ` の和集合(`[特技]` の定義順)
 * - items  = `売り物:` を持たない全 `[アイテム]`(定義順)
 */
import { slotPlan } from '../game/equipment'
import { enforceMagiciteRule } from '../game/gearStats'
import { hasOwn, safeAssign } from '../game/ownProperty'
import { resolveSummonRefs } from '../game/summons'
import type { ItemDef, MagiciteDef, MonsterDef, PartyMemberDef } from '../types'
import type { FieldMasterData } from './fieldNotation'

type Raw = Record<string, unknown>

/** 入力への参照共有を避けるためコピーする */
const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v))

function put(out: Raw, key: string, v: unknown): void {
  if (v !== undefined) out[key] = v
}

export function monstersRaw(monsters: Readonly<Record<string, MonsterDef>>): Raw {
  const out: Record<string, Raw> = {}
  for (const [id, m] of Object.entries(monsters)) {
    const r: Raw = { name: m.name, hp: m.hp }
    put(r, 'mp', m.mp)
    r.atk = m.atk
    r.def = m.def
    r.agi = m.agi
    r.exp = m.exp
    r.gold = m.gold
    put(r, 'sprite', m.sprite)
    put(r, 'poses', m.poses ? { ...m.poses } : undefined)
    if (m.size) r.size = `${m.size.w}x${m.size.h}`
    put(r, 'scale', m.scale)
    put(r, 'level', m.level)
    put(r, 'actions', copy(m.actions))
    put(r, 'counters', copy(m.counters))
    put(r, 'onDeath', m.onDeath)
    if (m.affinity) {
      const a: Raw = {}
      for (const k of ['weak', 'halve', 'nullify', 'absorb'] as const)
        put(a, k, copy(m.affinity[k]))
      r.affinity = a
    }
    if (m.loot) {
      const l: Raw = {}
      put(l, 'drops', copy(m.loot.drops))
      put(l, 'steal', copy(m.loot.steal))
      put(l, 'stealRare', copy(m.loot.stealRare))
      put(l, 'stealLimit', m.loot.stealLimit)
      r.loot = l
    }
    safeAssign(out, id, r)
  }
  return out
}

/** `[パーティ]` のうち一枚絵フィールドの味方(BattleEntity)が読まないキー(記法名)。`装備:` は魔石の id だけ読む */
const UNUSED_PARTY_KEYS: ReadonlyArray<
  [string, (m: PartyMemberDef, stones: Readonly<Record<string, MagiciteDef>>) => boolean]
> = [
  ['隊列', (m) => m.row !== undefined],
  ['装備', (m, stones) => (m.equipment ?? []).some((e) => !hasOwn(stones, e))],
  ['ジョブ', (m) => (m.jobs?.length ?? 0) > 0],
]

export function partyRaw(
  party: Readonly<Record<string, PartyMemberDef>>,
  order: readonly string[],
  warnings: string[],
  /** 呪文のマスター（`習得` の呪文の表示名を引く）。省略は id のまま */
  spells: Readonly<Record<string, { name: string }>> = {},
  /** 魔石のマスター (#1235)。`魔石:` の検査に使う */
  stones: Readonly<Record<string, MagiciteDef>> = {}
): Raw[] {
  const out: Raw[] = []
  // 魔石の指定と枠の数。全員ぶんを集めてから、1 人 1 つ・同じ石は 1 人だけの規則をかける
  const listed: Record<string, string[]> = {}
  const slotsOf: Record<string, number> = {}
  for (const id of order) {
    if (!hasOwn(party, id)) continue
    const m = party[id]
    const r: Raw = { id, name: m.name, hp: m.hp }
    put(r, 'mp', m.mp)
    r.atk = m.atk
    r.def = m.def
    r.agi = m.agi
    put(r, 'sprite', m.sprite)
    put(r, 'poses', m.poses ? { ...m.poses } : undefined)
    put(r, 'character', m.character)
    put(r, 'form', m.form)
    put(r, 'weapon', m.weapon)
    // レベルアップ (#206): 経験値表があるときだけ（成長・初期 Lv・習得は表と一緒に渡す。表が無ければ経験値で何も起きない）
    if (m.expTable !== undefined) {
      const lu: Raw = {}
      put(lu, 'level', m.level)
      put(lu, 'expTable', m.expTable ? [...m.expTable] : undefined)
      put(lu, 'growth', m.growth)
      if (m.learns && m.learns.length > 0)
        lu.learns = m.learns.map((l) => ({
          level: l.level,
          spell: l.spell,
          ...(hasOwn(spells, l.spell) ? { name: spells[l.spell].name } : {}),
        }))
      r.levelUp = lu
    }
    // 魔石 (#1235): 装備できない指定（宣言なし・装備可・枠超過）は読み込みで知らせて落とす
    const plan = slotPlan(m)
    if (plan.stoneOverflow && Object.keys(stones).length > 0)
      warnings.push(`[パーティ ${id}] の 魔石の枠は 1 までです（魔石は 1 人 1 つ）`)
    const slots = plan.stones
    if (m.magiciteSlots !== undefined || m.equipmentSlots !== undefined) r.magiciteSlots = slots
    safeAssign(slotsOf, id, slots)
    // `装備:` に書いた魔石の id は `魔石:` の後ろに続ける（戦闘の装備の解決と同じ順）
    const ids = [...(m.magicites ?? []), ...(m.equipment ?? []).filter((e) => hasOwn(stones, e))]
    if (ids.length > 0) safeAssign(listed, id, ids)
    out.push(r)
    for (const [label, has] of UNUSED_PARTY_KEYS) {
      if (!has(m, stones)) continue
      // `装備:` に魔石が混ざるときは、使われないのは魔石でない id だけ
      const mixed = label === '装備' && m.equipment?.some((e) => hasOwn(stones, e))
      const what = mixed
        ? `装備 の '${m.equipment?.filter((e) => !hasOwn(stones, e)).join("', '")}'`
        : label
      warnings.push(`[パーティ ${id}] の ${what} は一枚絵フィールドでは使えません（無視します）`)
    }
  }
  for (const w of enforceMagiciteRule(listed, { stones, slots: slotsOf }, order, true))
    warnings.push(`[パーティ] ${w}`)
  for (const r of out) {
    const id = r.id as string
    if (hasOwn(listed, id) && listed[id].length > 0) r.magicites = listed[id]
  }
  return out
}

/** 優先順の並び(`order`)のうち `wanted` に入るものだけを、`order` の順で返す */
const inOrder = (order: readonly string[], wanted: ReadonlySet<string>): string[] =>
  order.filter((id) => wanted.has(id))

export function spellsRaw(
  master: FieldMasterData,
  party: readonly PartyMemberDef[],
  warnings: string[]
): Raw[] {
  const wanted = new Set<string>()
  for (const m of party) {
    const level = m.level ?? 1
    for (const l of m.learns ?? []) {
      // 経験値表のある味方は、レベルアップで覚える (#1161) ので Lv に関係なく全部入れる（味方ごとの絞り込みは spellsForMember）
      if (l.level > level && m.expTable === undefined) continue
      if (!hasOwn(master.spells, l.spell)) {
        warnings.push(
          `[パーティ ${m.id}] の 覚える '${l.spell}' が [呪文] にありません（省きます）`
        )
        continue
      }
      wanted.add(l.spell)
    }
  }
  return inOrder(Object.keys(master.spells), wanted).map((id) => {
    const s = master.spells[id]
    const r: Raw = { id, name: s.name, mp: s.mp, target: s.target }
    put(r, 'effect', s.effect)
    put(r, 'builtin', s.builtin)
    put(r, 'description', s.description)
    put(r, 'multiTarget', s.multiTarget)
    put(r, 'tags', copy(s.tags))
    put(r, 'fieldUse', s.fieldUse)
    return r
  })
}

export function skillsRaw(
  master: FieldMasterData,
  party: readonly PartyMemberDef[],
  bladeAbilities: readonly string[],
  warnings: string[]
): Raw[] {
  const wanted = new Set<string>(bladeAbilities)
  for (const m of party) {
    for (const a of m.abilities ?? []) {
      if (!hasOwn(master.skills, a)) {
        warnings.push(`[パーティ ${m.id}] の わざ '${a}' が [特技] にありません（省きます）`)
        continue
      }
      wanted.add(a)
    }
  }
  return inOrder(Object.keys(master.skills), wanted).map((id) => {
    const s = master.skills[id]
    const r: Raw = { id, name: s.name, target: s.target }
    put(r, 'effect', s.effect)
    put(r, 'builtin', s.builtin)
    return r
  })
}

/**
 * 敵の行動（`行動:` `反撃:` `死亡時:`）が引く特技 (#1152)。どれを引くかは戦闘中に決まるので、`[特技]` を全部渡す。
 * そういう敵がいないゲームは空（設定に欄を作らない）。召喚獣の参照は効果を継ぐ。
 * `覚える`（ラーニング）は一枚絵フィールドに未接続 (#1124) なので渡さない
 */
export function enemySkillsRaw(master: FieldMasterData, warnings: string[]): Raw[] {
  const acts = Object.values(master.monsters).some(
    (m) => (m.actions?.length ?? 0) > 0 || (m.counters?.length ?? 0) > 0 || !!m.onDeath
  )
  if (!acts) return []
  const refs = resolveSummonRefs({ skills: master.skills, summons: master.summons })
  warnings.push(...refs.warnings)
  return Object.entries(refs.skills ?? {}).map(([id, s]) => {
    const r: Raw = { id, name: s.name, target: s.target }
    put(r, 'effect', s.effect)
    put(r, 'builtin', s.builtin)
    put(r, 'message', s.message)
    put(r, 'telegraph', s.telegraph)
    return r
  })
}

export function itemsRaw(items: Readonly<Record<string, ItemDef>>): Raw[] {
  const out: Raw[] = []
  for (const [id, it] of Object.entries(items)) {
    if (it.shopKind !== undefined) continue
    const r: Raw = { id, name: it.name }
    put(r, 'effect', it.effect)
    put(r, 'builtin', it.builtin)
    put(r, 'count', it.count)
    put(r, 'price', it.price)
    put(r, 'description', it.description)
    put(r, 'category', it.category)
    put(r, 'fieldUse', it.fieldUse)
    if (it.key === true) r.key = true
    // 店 (#1085): 鍵は 1 つだけ
    if (it.kind === '鍵') r.unique = true
    out.push(r)
  }
  return out
}

/** `[魔石]` のマスター (#1235)。`召喚獣id` は戦闘設定 JSON と同じく `[召喚獣]` へ引き当てる（属性を継ぐ） */
export function magicitesMaster(
  master: FieldMasterData,
  warnings: string[]
): Record<string, MagiciteDef> {
  const refs = resolveSummonRefs({ magicites: master.magicites, summons: master.summons })
  warnings.push(...refs.warnings)
  return refs.magicites ?? {}
}

export function statusesRaw(statuses: FieldMasterData['statuses']): Raw[] {
  return Object.entries(statuses).map(([id, s]) => {
    const r: Raw = { id, name: s.name }
    for (const k of ['duration', 'tickDamage', 'action', 'reverse', 'cure', 'expire'] as const)
      put(r, k, s[k])
    return r
  })
}

/** 売り物(`売り物:` を持つ `[アイテム]`)。持ち主を味方の解決済み ID にそろえ、いない品は落とす */
export function gearEntriesRaw(
  items: Readonly<Record<string, ItemDef>>,
  party: readonly PartyMemberDef[],
  warnings: string[]
): { entries: Raw[]; unlockFlags: string[] } {
  const entries: Raw[] = []
  const unlockFlags: string[] = []
  for (const [id, it] of Object.entries(items)) {
    if (it.shopKind === undefined) continue
    const label = it.shopKind === 'blade' ? '刀' : '防具'
    const r: Raw = { id, kind: it.shopKind, name: it.name }
    if (it.owner !== undefined) {
      const owner = (
        party.find((m) => m.id === it.owner) ?? party.find((m) => m.character === it.owner)
      )?.id
      if (owner === undefined) {
        warnings.push(
          `${label} '${id}' の持ち主 '${it.owner}' が [パーティ] にいません（この売り物は省きます）`
        )
        continue
      }
      r.owner = owner
    }
    put(r, 'basePrice', it.basePrice)
    put(r, 'price', it.price)
    put(r, 'unlockFlag', it.unlockFlag)
    put(r, 'image', it.image)
    put(r, 'lockedMessage', it.lockedMessage)
    put(r, 'equipBonus', it.equipBonus)
    // 属性防御 (#1240)。刀の分も写し、無視と警告は装備の解決（`resolveMemberEquipment`）に任せる
    if (it.elements && it.elements.length > 0) r.elements = [...it.elements]
    if (it.abilities && it.abilities.length > 0) r.abilities = [...it.abilities]
    if (it.unlockFlag !== undefined) unlockFlags.push(it.unlockFlag)
    entries.push(r)
  }
  return { entries, unlockFlags }
}
