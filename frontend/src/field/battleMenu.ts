/**
 * 一枚絵フィールドの戦闘に渡す候補窓データの組み立て (#890)。DOM / PixiJS に依存しない純関数。
 */
import type { BattleMenuData, BattleSkillEntry, BattleSummonEntry } from '../game/battleMenu'
import type { CommandId } from '../game/battleCommands'
import { magiciteMemberDef, type FieldMagicite } from '../game/gearStats'
import { resolveEquipped, summonEntries } from '../game/magicite'
import { hasOwn } from '../game/ownProperty'
import type { FieldConfig } from './config'
import { spellsForMember, type LevelUpDef } from '../game/levelUp'
import { skillsForMember, type GearShopConfig, type GearState } from '../game/gearShop'

/**
 * 呪文・わざ (#873) は味方全員共通なので味方 id ごとに別インスタンスで複製し、アイテムは戦闘ごとに複製する
 * （BattleScreen が使用時に count を書き換えるため。設定そのものは書き換えさせない。`items` の count は呼び出し側が持ち越した所持数を入れて渡す＝#1021 以降は戦闘後の残数が次の戦闘へ続く）。
 * 呪文・わざ・アイテムのどれも空なら menu 無し（undefined）を返す＝候補窓は開かない。
 * わざが空のときは `skills` キーを出さない（従来の形のまま）
 * 召喚 (#1239) は装備中の魔石の召喚獣。`commands` に `summon` があれば「しょうかん」の窓、無ければ「まほう」の一覧の末尾（`summonsInSpells`）
 */
export function buildBattleMenu(
  config: Pick<FieldConfig, 'party' | 'spells' | 'items'> & {
    /** 味方ごとのレベルアップの定義 (#1161)。あれば呪文の一覧は保存した Lv で味方ごとに絞る（省略は全員共通） */
    levelUp?: Readonly<Record<string, LevelUpDef>>
    /** 所持数 0 でも並べる品の id (#1266)。戦闘中セーブから再開した戦闘で、その戦闘中に使い切った品 */
    usedUp?: readonly string[]
    skills?: readonly BattleSkillEntry[]
    /** 刀の売り物の定義と、持ち越した持っている品（買った分も宝箱などで手に入れた分も含む）・装備中の刀 (#881 段階3)。あれば「わざ」は味方ごとに装備中の刀のアビリティで絞る。省略は従来どおり全員同じ */
    gear?: { shop: GearShopConfig; state: GearState }
    /** 魔石のマスターと装備 (#1239)。あれば装備中の魔石の召喚獣が候補に出る。省略は召喚なし */
    summoners?: { magicite: FieldMagicite; equipment: Readonly<Record<string, readonly string[]>> }
    /** 戦闘コマンドの構成。`summon` が無ければ召喚は呪文（まほう）の一覧に並ぶ */
    commands?: readonly CommandId[]
  }
): BattleMenuData | undefined {
  const skills = config.skills ?? []
  const skillsOf = (id: string): BattleSkillEntry[] =>
    config.gear ? skillsForMember(skills, config.gear.shop, config.gear.state, id) : [...skills]
  const skillRows = config.party
    .map((p) => [p.id, skillsOf(p.id).map((x) => ({ ...x }))] as const)
    .filter(([, rows]) => rows.length > 0)
  // たいせつなもの (#880 `key: true`) は戦闘の候補窓に出さない
  const usable = config.items.filter((x) => !x.key)
  // 持っていない品は出さない (#1266)。count 無し＝所持数の管理なし
  const items = usable.filter(
    (x) => x.count === undefined || x.count > 0 || config.usedUp?.includes(x.id)
  )
  const summonRows: (readonly [string, BattleSummonEntry[]])[] = []
  if (config.summoners) {
    const { magicite, equipment } = config.summoners
    for (const p of config.party) {
      // 装備の列は刀・防具と共通なので、魔石の id だけを引く
      const ids = (hasOwn(equipment, p.id) ? equipment[p.id] : []).filter((id) =>
        hasOwn(magicite.stones, id)
      )
      const { stones } = resolveEquipped(magiciteMemberDef(p.id, magicite), magicite.stones, ids)
      if (stones.length > 0) summonRows.push([p.id, summonEntries(stones)])
    }
  }
  if (
    config.spells.length === 0 &&
    usable.length === 0 &&
    skillRows.length === 0 &&
    summonRows.length === 0
  )
    return undefined
  return {
    spells: Object.fromEntries(
      config.party.map((p) => [
        p.id,
        spellsForMember(config.spells, config.levelUp ?? {}, p.id, p.level).map((x) => ({ ...x })),
      ])
    ),
    ...(skillRows.length > 0 ? { skills: Object.fromEntries(skillRows) } : {}),
    items: items.map((x) => ({ ...x })),
    // 品はあるが 1 つも持っていない: どうぐは空の窓を開く (#1171)
    ...(items.length === 0 && usable.length > 0 ? { emptyItemWindow: true } : {}),
    ...(summonRows.length > 0
      ? {
          summons: Object.fromEntries(summonRows),
          ...(config.commands?.includes('summon') ? {} : { summonsInSpells: true }),
        }
      : {}),
  }
}
