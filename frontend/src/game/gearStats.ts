/**
 * 一枚絵フィールドの装備の能力値 (#1234)。売り物の装備（`gearShop` の刀・防具の `equipBonus`）と魔石 (`[魔石]` の `装備時`・属性 #1235) を、
 * 戦闘に出す味方とメニューのステータスの値に足す純関数。DOM / PixiJS に触れない。
 *
 * - 経路: TopDown / Raycast と同じく `resolveMemberEquipment`（装備の検査とボーナスの合計）→ `applyMemberMagicite`（能力値への反映）を通す。
 *   品のマスターは、そうび画面の装備の計算と同じ `gearRoster`（刀 = 武器・防具 = 防具の枠、`owner` が `装備可`）。特例の計算は持たない
 * - 素の値: 一枚絵フィールドの持ち越し中の味方（`partyState`）は**装備を含まない素の値**のまま持つ（セーブもこの値）。
 *   装備込みの値は、戦闘を始めるとき・ステータスを出すときにその都度ここで作る。戦闘後の書き戻しは `removeGearStats` で、
 *   開始時に実際に足した分（`GearStatDelta`）を引いて素の値へ戻す。戦闘ごとに加算が積み上がらず、戦闘中の HP の減り・レベルアップの成長・状態は残る
 * - HP / MP: 現在値は**絶対値**として持つ。装備は最大値（maxHp / maxMp）だけを変え、現在値は動かさない。
 *   足すときは現在値を装備込みの最大値で切り詰めるだけ（装備しても回復しない）。戻すときは現在値をそのまま残す
 *   （素の最大値を超えてよい。`partyState` の内部表現として許す）。これで 戦闘 → 戻す → 戦闘 で HP / MP が丸めなしに往復する。
 *   装備を外して最大値が下がったときは `clampToGear` で新しい最大値まで切り詰める
 *
 * 売り物も魔石も定義しないゲーム・何も装備していない味方は、ここを通っても値が変わらない（キーも増えない）。
 */
import { resolveMemberEquipment, type EquipmentRoster } from './equipment'
import { gearRoster } from './gearMenu'
import type { GearShopConfig } from './gearShop'
import { applyMemberMagicite, resolveEquipped, slotCount } from './magicite'
import { hasOwn, safeAssign } from './ownProperty'
import type { MagiciteDef } from '../types'
import type { BattleEntity } from './spellDsl'

/** 一枚絵フィールドの魔石の定義 (#1235)。`[魔石]` を宣言したゲームだけ持つ */
export interface FieldMagicite {
  /** `[魔石]` のマスター（`召喚獣id` は解決済み） */
  stones: Record<string, MagiciteDef>
  /** 人物 id → 魔石の枠の数（`魔石枠:` / `装備枠:`）。0（装備できない）か 1。無い人物は 1 */
  slots: Record<string, number>
  /** 人物 id → 最初に装備している魔石の id（`魔石:`。装備できないものは除いた後） */
  initial: Record<string, string[]>
}

/** 装備の計算に渡す人物の定義（魔石の枠の数だけ持つ。武器・防具の枠は既定のまま） */
export function magiciteMemberDef(
  id: string,
  magicite: Pick<FieldMagicite, 'slots'> | undefined
): { id: string; magiciteSlots?: number } {
  return magicite && hasOwn(magicite.slots, id) ? { id, magiciteSlots: magicite.slots[id] } : { id }
}

/** 装備の入力。`equipment` は人物 id → 装備している id の列（`RpgSaveState.equipment`。刀・防具と魔石の id が同じ列に入る） */
export interface GearStatsInput {
  /** 売り物の定義（設定の `gearShop`）。無いゲームは undefined（何も足さない） */
  shop: GearShopConfig | undefined
  /** 魔石の定義 (#1235)。宣言しないゲームは無し */
  magicite?: FieldMagicite
  equipment: Readonly<Record<string, readonly string[]>>
}

/** 開始時に実際に足した分（装備込み − 素の値）。0 に丸めた分などを含めて、戻すときに引く量 */
export interface GearStatDelta {
  maxHp: number
  maxMp: number
  atk: number
  def: number
  agi: number
  /**
   * 装備で通常攻撃の属性・耐性が変わったときの素の値（戻すときに書き戻す）。変わらなければ無い。
   * 魔石の属性 (#1235) はここで戦闘の間だけ乗る。戦闘中の属性・耐性の変化は戻すと消える
   */
  restore?: Pick<BattleEntity, 'attackElements' | 'affinity'>
}

/** 味方 1 人に装備を足した複製と、足した分。渡した味方は書き換えない */
function applyOne(
  base: BattleEntity,
  roster: EquipmentRoster,
  { equipment, magicite }: GearStatsInput
): { entity: BattleEntity; delta: GearStatDelta } {
  const entity = structuredClone(base)
  const ids = hasOwn(equipment, base.id) ? equipment[base.id] : []
  // 武器・防具の枠は既定（武器・防具・盾・兜が各 1）。そうび画面の持ち替え（`memberDef`）と同じ枠で検査する。魔石の枠は定義から
  applyMemberMagicite(
    entity,
    resolveMemberEquipment(magiciteMemberDef(base.id, magicite), roster, ids)
  )
  // 現在 HP / MP は絶対値。applyMemberMagicite が最大値の増減に合わせて動かした分を元へ戻し、装備込みの最大値で切り詰めるだけにする
  entity.hp = Math.max(0, Math.min(base.hp, entity.maxHp))
  entity.mp = Math.max(0, Math.min(base.mp, entity.maxMp))
  const changedElements =
    entity.attackElements !== base.attackElements || entity.affinity !== base.affinity
  return {
    entity,
    delta: {
      maxHp: entity.maxHp - base.maxHp,
      maxMp: entity.maxMp - base.maxMp,
      atk: entity.atk - base.atk,
      def: entity.def - base.def,
      agi: entity.agi - base.agi,
      ...(changedElements
        ? {
            restore: {
              attackElements: structuredClone(base.attackElements),
              affinity: structuredClone(base.affinity),
            },
          }
        : {}),
    },
  }
}

/**
 * 素の値の味方に装備を足す。戦闘に渡す味方とステータスの表示値はこの結果（両方が同じ値になる）。
 * `deltas` は人物 id → 足した分（`removeGearStats` に渡す）。渡した味方は書き換えない
 */
export function applyGearStats(
  party: readonly BattleEntity[],
  input: GearStatsInput
): { party: BattleEntity[]; deltas: Record<string, GearStatDelta> } {
  const deltas: Record<string, GearStatDelta> = {}
  if (!input.shop && !input.magicite) return { party: party.map((p) => structuredClone(p)), deltas }
  const roster: EquipmentRoster = {
    ...(input.shop ? gearRoster(input.shop, {}) : {}),
    ...(input.magicite ? { magicites: input.magicite.stones } : {}),
  }
  const out = party.map((p) => {
    const r = applyOne(p, roster, input)
    safeAssign(deltas, p.id, r.delta)
    return r.entity
  })
  return { party: out, deltas }
}

/**
 * 戦闘後の味方（装備込みの値）から、開始時に足した分を引いて素の値へ戻す。`deltas` に無い人物はそのまま。
 * 現在 HP / MP は戦闘後の値のまま（素の最大値を超えてよい。次に足すとき装備込みの最大値で切り詰める）。
 * 能力値以外（状態・Lv・経験値など）は戦闘後の値のまま。渡した味方は書き換えない
 */
export function removeGearStats(
  party: readonly BattleEntity[],
  deltas: Readonly<Record<string, GearStatDelta>>
): BattleEntity[] {
  return party.map((after) => {
    const m = structuredClone(after)
    if (!hasOwn(deltas, m.id)) return m
    const d = deltas[m.id]
    if (d.maxHp) m.maxHp = Math.max(1, m.maxHp - d.maxHp)
    if (d.maxMp) m.maxMp = Math.max(0, m.maxMp - d.maxMp)
    if (d.atk) m.atk = Math.max(0, m.atk - d.atk)
    if (d.def) m.def = Math.max(0, m.def - d.def)
    if (d.agi) m.agi = Math.max(0, m.agi - d.agi)
    if (d.restore) {
      const { attackElements, affinity } = d.restore
      if (attackElements === undefined) delete m.attackElements
      else m.attackElements = [...attackElements]
      if (affinity === undefined) delete m.affinity
      else m.affinity = structuredClone(affinity)
    }
    return m
  })
}

/**
 * 装備を持ち替えた直後に、素の値の味方の現在 HP / MP を新しい装備込みの最大値で切り詰める（外して最大値が下がったら下がる。回復はしない）。
 * 能力値など他の値は変えない。渡した味方は書き換えない
 */
export function clampToGear(party: readonly BattleEntity[], input: GearStatsInput): BattleEntity[] {
  const { party: equipped } = applyGearStats(party, input)
  return party.map((p, i) => {
    const m = structuredClone(p)
    m.hp = equipped[i].hp
    m.mp = equipped[i].mp
    return m
  })
}

/**
 * 勝利の経験値の配り方（`growPartyByExp`）を、装備込みの味方に対して行うよう包む。戦闘後の持ち越しの `grow` に渡す。
 * 素の値（`removeGearStats` 後。現在値は素の最大値を超えてよい）に装備を足し直してから成長させ、足した分を引いて素の値へ戻す。
 * こうしないと共有の `levelUp` が素の最大値で現在値を切り詰め、装備で増えた HP / MP を失う（リザルト画面の値ともずれる）。
 * 成長は装備込みの最大値に足され、戻すと素の最大値にそのまま残る。渡した味方は書き換えない
 */
export function growWithGear(
  grow: (party: BattleEntity[], exp: number) => BattleEntity[],
  input: GearStatsInput
): (party: BattleEntity[], exp: number) => BattleEntity[] {
  return (party, exp) => {
    const { party: equipped, deltas } = applyGearStats(party, input)
    return removeGearStats(grow(equipped, exp), deltas)
  }
}

/**
 * 一枚絵フィールドの魔石の規則 (#1235): 1 人 1 つ・同じ石は 1 人だけ。`order` で先の人物を優先し、
 * 後の人物の重複と超過を `lists`（人物 id → id の列）から外して、外した理由を返す。`lists` は書き換える。
 * 通常は定義のある魔石の id だけを見る（刀・防具の id は残す）。`allStones` は `魔石:` のように全部が魔石の指定の列
 */
export function enforceMagiciteRule(
  lists: Record<string, string[]>,
  magicite: Pick<FieldMagicite, 'stones' | 'slots'>,
  order: readonly string[],
  allStones = false
): string[] {
  const warnings: string[] = []
  const holders = new Map<string, string>()
  const members = [...order, ...Object.keys(lists).filter((m) => !order.includes(m))]
  for (const member of members) {
    if (!hasOwn(lists, member)) continue
    const isMine = (id: string): boolean => allStones || hasOwn(magicite.stones, id)
    const free = lists[member].filter(isMine).filter((id) => {
      const holder = holders.get(id)
      if (holder === undefined) return true
      warnings.push(`${member}: 魔石 '${id}' は ${holder} が装備しているため外した`)
      return false
    })
    const worn = resolveEquipped(
      { id: member, magiciteSlots: slotCount(magiciteMemberDef(member, magicite)) },
      magicite.stones,
      free
    )
    warnings.push(...worn.warnings)
    const kept = new Set(worn.stones.map((s) => s.id))
    for (const id of kept) holders.set(id, member)
    const rest = lists[member].filter((id) => !isMine(id))
    safeAssign(lists, member, [...rest, ...kept])
  }
  return warnings
}

/**
 * 開始・再開のときの魔石 (#1235)。セーブの装備列に規則（`enforceMagiciteRule`）をかけてから、人物のキーが無いところへ
 * `魔石:` の初期装備を入れる（全部外した人物の空の列や、刀・防具だけを持つ旧セーブの列には入れない）。
 * 他の人物が持っている石は入れない（セーブの指定を初期装備より優先する）。石を外したときは現在 HP / MP を
 * 新しい最大値まで切り詰める（残すと付け直したときに戻る）。`input.equipment` は書き換える。
 * 重複の優先順は `order`（設定の `[パーティ]` の順。セーブの並びではない）
 */
export function restoreMagicite(
  party: readonly BattleEntity[],
  input: GearStatsInput & { equipment: Record<string, string[]> },
  order: readonly string[]
): { party: BattleEntity[]; warnings: string[] } {
  const { magicite, equipment } = input
  if (!magicite) return { party: [...party], warnings: [] }
  const warnings = enforceMagiciteRule(equipment, magicite, order)
  const held = new Set(Object.values(equipment).flat())
  for (const [member, ids] of Object.entries(magicite.initial))
    if (!hasOwn(equipment, member))
      safeAssign(
        equipment,
        member,
        ids.filter((id) => !held.has(id))
      )
  return { party: warnings.length > 0 ? clampToGear(party, input) : [...party], warnings }
}

/**
 * 始めからの開始で、`魔石:` の初期装備がある味方の HP / MP を装備込みの最大値にする (#1235)。
 * 戦闘設定 JSON の魔石と同じく、最大値が増えた分は最初から満ちている。満タンでない値は変えない。渡した味方は書き換えない
 */
export function fillInitialMagicite(
  party: readonly BattleEntity[],
  input: GearStatsInput
): BattleEntity[] {
  const { party: equipped } = applyGearStats(party, input)
  return party.map((p, i) => {
    const m = structuredClone(p)
    if (!input.magicite || !hasOwn(input.magicite.initial, p.id)) return m
    if (m.hp === m.maxHp) m.hp = equipped[i].maxHp
    if (m.mp === m.maxMp) m.mp = equipped[i].maxMp
    return m
  })
}
