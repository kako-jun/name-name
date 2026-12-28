/**
 * 一枚絵フィールドをセーブデータから途中再開する (#1021)。DOM / PixiJS に依存しない純関数。
 *
 * 状態の与え方は一通り: localStorage に `SaveSlotData`（`rpg` 付き）を先に作ってから、
 * `/play/sit-by-me?resume=<0|1|2|quick>` で開く（現行の経路。`FieldPlayer.tsx`）。
 * 開発ページ `field.html?config=<URL>&resume=<…>` は旧経路で、同じ仕組み（このファイル）に乗る。
 * セーブ形式は `game/rpgSave.ts` が正本で、
 * このファイルは「設定（世界）にセーブ（状態）を重ねる」ことと「戦闘エンジンへ渡す形」だけを持つ。
 */
import { SaveManager, type SaveSlotData } from '../game/SaveManager'
import {
  parseResumeParam,
  parseRpgSave,
  resolveRpg,
  type RpgBaseConfig,
  type RpgResolved,
  type RpgResolvedBattle,
} from '../game/rpgSave'
import { buildEnemyEntities } from '../game/encounter'
import { hasOwn } from '../game/ownProperty'
import type { BattleEngineOptions } from '../game/battleEngine'
import type { FieldBattleConfig, FieldConfig } from './config'
import type { BattleEntity } from '../game/spellDsl'
import type { FieldScriptedBattleSetup } from '../game/fieldBattle'
import { savedFormsOf } from './characterForms'
import type { RepoSave } from './repoSave'

/** セーブのキーの名前空間 (#578)。実キーは `name-name-save-field-<slot>` / `…-quick` */
export const FIELD_DOC_KEY = 'field'

/** 設定（世界）から、セーブを重ねる土台を作る */
export function baseConfigOf(
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters'>
): RpgBaseConfig {
  return {
    party: config.party,
    items: config.items,
    flags: config.flags,
    enemy: (id) =>
      hasOwn(config.monsters, id) ? buildEnemyEntities([{ id }], config.monsters)[0] : undefined,
  }
}

export type ResumeLoad =
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; slot: number | string; resolved: RpgResolved }

/**
 * `?resume=` を読んで、セーブを設定に重ねた状態にする。
 * - `?resume=` が無い → none（従来どおり設定の開始位置から）
 * - 値が不正・スロットが空・RPG 状態が無い・検証に失敗 → error（理由つき。呼び出し側が画面に出し、開始位置から始める）
 */
export function loadResume(
  search: string,
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters' | 'scenes'>,
  saves: SaveManager = new SaveManager(FIELD_DOC_KEY)
): ResumeLoad {
  const raw = new URLSearchParams(search).get('resume')
  if (raw === null) return { kind: 'none' }
  const slot = parseResumeParam(raw)
  if (slot === null)
    return { kind: 'error', message: `?resume=${raw} は不正です（0 / 1 / 2 / quick のどれか）` }
  const data = slot === 'quick' ? saves.quickLoad() : saves.load(slot)
  return resumeFromSlotData(data, slot, config)
}

/**
 * セーブデータ 1 件を設定に重ねる。`loadResume`（`?resume=`）と、メニュー「ロード」の可否判定（`isLoadableSlot`）が共有する正本。
 * データ無し・RPG 状態無し・検証失敗・パーティ 0 人 → error（理由つき）
 */
export function resumeFromSlotData(
  data: SaveSlotData | null,
  slot: number | string,
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters' | 'scenes'>
): ResumeLoad {
  if (!data) return { kind: 'error', message: `セーブ（${String(slot)}）がありません` }
  if (!data.rpg)
    return { kind: 'error', message: `セーブ（${String(slot)}）に rpg 状態がありません` }
  const parsed = parseRpgSave(data.rpg)
  if (!parsed.ok)
    return { kind: 'error', message: `セーブ（${String(slot)}）が不正です: ${parsed.error}` }
  const resolved = resolveRpg(parsed.value, baseConfigOf(config))
  if (resolved.party.length === 0)
    return { kind: 'error', message: `セーブ（${String(slot)}）のパーティが設定に 1 人もいません` }
  if (resolved.field && !hasOwn(config.scenes, resolved.field.sceneId)) {
    resolved.warnings.push(
      `field.sceneId '${resolved.field.sceneId}' は設定のシーンにありません（開始位置から始めます）`
    )
    delete resolved.field
  }
  return { kind: 'ok', slot, resolved }
}

/** `?save=` で読んだリポの再開点 (#1265) を、`?resume=` と同じ検証で設定に重ねる */
export function resumeFromRepoSave(
  save: RepoSave,
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters' | 'scenes'>
): ResumeLoad {
  if (save.error !== undefined) return { kind: 'error', message: save.error }
  return resumeFromSlotData(save.data, save.id, config)
}

/** 起動時の再開元を選ぶ。`?save=`（`repoSave`。読めなくても）があればそれを使い、`?resume=`（localStorage）には落ちない */
export function selectResume(
  search: string,
  repoSave: RepoSave | undefined,
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters' | 'scenes'>,
  saves: SaveManager
): ResumeLoad {
  return repoSave ? resumeFromRepoSave(repoSave, config) : loadResume(search, config, saves)
}

/** そのスロットが「ロード」できるか（`loadResume` と同じ条件）。ノベルのセーブ・壊れたセーブ・パーティが設定に居ないセーブは false */
export function isLoadableSlot(
  data: SaveSlotData | null,
  slot: number,
  config: Pick<FieldConfig, 'party' | 'items' | 'flags' | 'monsters' | 'scenes'>
): boolean {
  return resumeFromSlotData(data, slot, config).kind === 'ok'
}

/**
 * `?resume=` のセーブから、味方の形態（時期・車椅子）の指定（メンバー id → form）だけを先に読む (#1020)。
 * 形態は絵（poses・歩行絵）の導出に使うので、設定を読み込む前に要る。`?resume=` が無い・読めない・形態の指定が無いときは空
 */
export function savedFormsFromResume(
  search: string,
  saves: SaveManager = new SaveManager(FIELD_DOC_KEY)
): Record<string, string> {
  const raw = new URLSearchParams(search).get('resume')
  const slot = parseResumeParam(raw)
  if (slot === null) return {}
  const data = slot === 'quick' ? saves.quickLoad() : saves.load(slot)
  return savedFormsOf(data?.rpg)
}

/** 宣言済みのフラグだけを、設定の初期値に重ねる（未宣言の名前は無視） */
export function mergeFlags(
  initial: Readonly<Record<string, boolean>>,
  saved: Readonly<Record<string, boolean>> | undefined
): Record<string, boolean> {
  const out = { ...initial }
  for (const [k, v] of Object.entries(saved ?? {})) if (hasOwn(initial, k)) out[k] = v
  return out
}

/** 戦闘エンジンに渡すオプション。保存された戦闘中状態があれば ATB ゲージ・キュー・脚本の進行・敵の記憶を戻す */
export function resumeBattleEngineOptions(
  base: BattleEngineOptions,
  saved: RpgResolvedBattle | null
): BattleEngineOptions {
  if (!saved) return base
  const atb =
    base.atb && saved.atb
      ? {
          ...base.atb,
          initialGauges: { party: saved.atb.partyGauge, enemies: saved.atb.enemyGauge },
        }
      : base.atb
  return {
    ...base,
    ...(atb ? { atb } : {}),
    restore: {
      ...(saved.atb ? { atbQueue: saved.atb.queue } : {}),
      ...(saved.script ? { script: saved.script } : {}),
      ...(saved.enemyMemory ? { enemyMemory: saved.enemyMemory } : {}),
    },
  }
}

/** 戦闘設定 `battle` から背景を決める（保存された背景があれば優先） */
export function resumeBackground(
  saved: RpgResolvedBattle | null,
  fallback: FieldBattleConfig['background']
): string | undefined {
  return saved?.background ?? fallback
}

/** 画面に出す通知の組み立て。通常のエラーとセーブ再開の通知を、どちらかが消えることなく改行でつなぐ（空・null は出さない） */
export function composeNotice(base: string | null, resume: string | null): string {
  return [base, resume].filter((x): x is string => !!x).join('\n')
}

/** 候補窓に渡すアイテム（設定の定義に、持ち越した所持数を count として入れる）。設定そのものは書き換えない */
export function itemsWithCounts<T extends { id: string; count?: number }>(
  items: readonly T[],
  inventory: Readonly<Record<string, number>>
): T[] {
  return items.map((it) => ({ ...it, count: inventory[it.id] ?? 0 }))
}

/** 設定の `items` から戦利品ログ用の表示名表（id → 名前）を作る。名前が空の品は除き、id のまま出す (#1126) */
export function itemNamesFromConfig(
  items: ReadonlyArray<{ id: string; name: string }>
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const it of items) if (it.name !== '') out[it.id] = it.name
  return out
}

/**
 * 戦闘中だけの状態（`hpFloor` / `summoned`。戦闘ごとに作り直すもの）を味方から外す (#1222)。渡した値を直接書き換えるので、複製に対して呼ぶ。
 * 戦闘後の持ち越しと、戦闘の局面を持たないセーブの再開で共有する
 */
export function dropBattleOnlyState<P extends object>(member: P): P {
  delete (member as { hpFloor?: number }).hpFloor
  delete (member as { summoned?: boolean }).summoned
  return member
}

/**
 * 戦闘の結果の持ち越し (#1021)。所持品は候補窓に残った数に戦利品を足し、所持金は獲得分を足し、味方は敗北以外なら戦闘後の HP/MP/状態異常に置き換え、勝利なら経験値を生存者へ配る (#206)
 * （敗北では戦闘前のまま。全滅のまま次へ進めなくなるのを防ぐ。所持品・所持金は戻さない）。渡した値は書き換えない。
 * 戦闘中だけの状態（脚本の `固定`/`下限` が付ける `hpFloor`・召喚の使用済み `summoned`）は持ち越さない（残すと次の通常戦闘でも HP が下限から下がらない・もう よべない #1222）
 */
export function carryOverBattleResult<P extends object>(input: {
  outcome: string
  earnedGold: number
  menuItems: ReadonlyArray<{ id: string; count?: number }>
  /** 戦利品（ドロップ・ぬすむ。`BattleResult.items`）。所持品へ加算する。省略は無し */
  loot?: ReadonlyArray<{ itemId: string; count: number }>
  partyAfter: readonly P[]
  before: { inventory: Readonly<Record<string, number>>; gold: number; party: readonly P[] }
  /** 勝利の経験値 (#206。`BattleResult.exp`)。`grow` があり、勝利のときだけ味方へ配る。省略は 0 */
  exp?: number
  /** 経験値の配り方 (#206)。生存者への等分とレベルアップ（`applyVictoryExp`）。リザルトの表示と同じ関数を渡す */
  grow?: (party: P[], exp: number) => P[]
}): { inventory: Record<string, number>; gold: number; party: P[] } {
  const inventory = { ...input.before.inventory }
  for (const it of input.menuItems) inventory[it.id] = it.count ?? inventory[it.id] ?? 0
  // 戦利品は候補窓の残数に足す（定義に無い id も新規エントリとして持つ）。敗北・逃走でも盗めた品は失わない
  for (const l of input.loot ?? []) {
    if (!Number.isFinite(l.count) || l.count <= 0) continue
    inventory[l.itemId] = (inventory[l.itemId] ?? 0) + l.count
  }
  const party = structuredClone(
    (input.outcome === 'defeat' ? input.before.party : input.partyAfter) as P[]
  )
  // 戦闘中だけの状態は持ち越さない (#1222)
  for (const m of party) dropBattleOnlyState(m)
  return {
    inventory,
    gold: input.before.gold + input.earnedGold,
    // 経験値は勝利のときだけ。敗北・逃走は変わらない
    party:
      input.outcome === 'victory' && input.grow && (input.exp ?? 0) > 0
        ? input.grow(party, input.exp ?? 0)
        : party,
  }
}

/** `?resume=<slot>` を差し替えた search（`?config=` などは維持）。メニューの「ロード」が `?resume=` の既存の入口へそのまま乗るための組み立て */
export function withResumeSlot(search: string, slot: number): string {
  const q = new URLSearchParams(search)
  q.set('resume', String(slot))
  return `?${q.toString()}`
}

/**
 * 脚本制御の戦闘 (#1073) の後の味方の持ち越し。戦闘に出たのは初期編成と途中参戦の味方だけなので、`after` に居る者は戦闘後の値、
 * 居ない者（出なかった味方）は戦闘前のままにする。順序は `before`。渡した値は書き換えない
 */
export function mergePartyById<P extends { id: string }>(
  before: readonly P[],
  after: readonly P[]
): P[] {
  return before.map((b) => structuredClone(after.find((a) => a.id === b.id) ?? b))
}

/**
 * セーブに書く味方 (#1073)。戦闘中でなければ持ち越し中の味方そのまま。戦闘中は、戦闘前の味方に戦闘中のエンジンの味方を `id` で重ねる
 * （脚本制御の戦闘は一部の味方しか出ないので、出なかった味方を落とさない。出た味方は戦闘中の値。順序は戦闘前のまま）。渡した値は書き換えない
 */
export function snapshotParty<P extends { id: string }>(
  partyState: readonly P[],
  engineParty: readonly P[],
  inBattle: boolean
): P[] {
  return inBattle ? mergePartyById(partyState, engineParty) : [...partyState]
}

/** 戦闘中のセーブの再開で何を開くか (#1233) */
export type ResumeBattlePlan = { kind: 'script'; id: string } | { kind: 'plain'; warning?: string }

/**
 * 戦闘中のセーブから、脚本制御の戦闘 (`[戦闘 id]`) として開くか通常の戦闘として開くかを決める (#1233)。
 * - `script.id` があり、脚本の宣言（`battleScripts`）にある → `script`（通常の `[戦闘: id]` と同じ経路で開く）
 * - 通常の戦闘のセーブ（`script` なし）→ `plain`（警告なし）
 * - 脚本の戦闘のセーブだが id が無い（旧セーブ）・宣言に無い id → `plain` + 警告（推測しない）
 */
export function planResumeBattle(
  saved: Pick<RpgResolvedBattle, 'script'>,
  battleScripts: Readonly<Record<string, unknown>> | undefined
): ResumeBattlePlan {
  const script = saved.script
  if (!script) return { kind: 'plain' }
  const id = script.id
  if (id === undefined || id === '')
    return {
      kind: 'plain',
      warning:
        '脚本制御の戦闘のセーブですが、戦闘の id が無いため、通常の戦闘として再開しました（脚本・結果の フラグ=/次= は戻りません）',
    }
  if (!battleScripts || !hasOwn(battleScripts, id))
    return {
      kind: 'plain',
      warning: `セーブの戦闘 '${id}' の宣言（[戦闘 ${id}]）が無いため、通常の戦闘として再開しました（脚本・結果の フラグ=/次= は戻りません）`,
    }
  return { kind: 'script', id }
}

/**
 * 脚本制御の戦闘を再開するときのエンジンの味方 (#1233)。初期編成（`味方:` の順）に、セーブ時点で参戦済み（`joined`）の味方を参戦順に足す。
 * 参戦済みの者は戦闘を始めた時点ではエンジンに居ないので、ここで入れておかないと復元した `joined` と食い違う（居ないのに参戦済み）。
 * 値は `all`（セーブから戻した味方）の同 id。居ない id は読み飛ばす。渡した値は書き換えない
 */
export function resumeScriptedParty<P extends { id: string }>(
  initial: readonly P[],
  joined: readonly string[],
  all: readonly P[]
): P[] {
  const out = initial.map((p) => structuredClone(all.find((a) => a.id === p.id) ?? p))
  for (const id of joined) {
    if (out.some((p) => p.id === id)) continue
    const m = all.find((a) => a.id === id)
    if (m) out.push(structuredClone(m))
  }
  return out
}

/** 戦闘中のセーブから脚本制御の戦闘を再開する間だけ持つ値 (#1233)。最初の `startEventBattle(id)` が 1 回だけ使って消す */
export interface PendingScriptedResume {
  id: string
  saved: RpgResolvedBattle
  setup: FieldScriptedBattleSetup
}

/** `startBattle` に渡す引数（敵・セーブ・味方と脚本） */
export interface ResumeBattleStart {
  enemies: BattleEntity[]
  saved: RpgResolvedBattle
  party: BattleEntity[]
  script: FieldScriptedBattleSetup['script']
}

/**
 * `[戦闘: id]` の実行時、保留中の再開 (`pending`) を使えるか決めて `startBattle` の引数を返す (#1233)。
 * `pending` の id が `id` と一致するときだけ引数を返し、不一致・保留なしは null（呼び出し側は通常の経路へ進む）。
 * 呼び出し側は結果にかかわらず、この呼び出しの前に必ず `pending` を消す（1 回だけ使う）。
 * 敵・値・ATB・脚本の進行はセーブから、脚本（rules・参戦）と初期編成は `pending.setup` から。味方は参戦済みを足した並び
 */
export function planScriptedResumeStart(
  pending: PendingScriptedResume | null,
  id: string,
  currentParty: readonly BattleEntity[]
): ResumeBattleStart | null {
  if (!pending || pending.id !== id) return null
  return {
    enemies: pending.saved.enemies,
    saved: pending.saved,
    party: resumeScriptedParty(
      pending.setup.party,
      pending.saved.script?.joined ?? [],
      currentParty
    ),
    script: pending.setup.script,
  }
}
