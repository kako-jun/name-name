/**
 * 戦闘の演出（FF 式）の時間計算 (#745)。
 *
 * frontmatter `battle_presentation: dq|ff`（既定 dq＝現行の見た目・挙動）で有効化する。`ff` のとき `BattleScreen` が
 * 行動の記録（`BattleActionEvent`）を 1 件ずつ再生する: 行動する側が前へ出て斬って戻る → 対象がのけぞる →
 * ダメージ数字が跳ねて消える → HP 0 なら倒れる。
 *
 * このモジュールは純粋関数と定数だけを持つ（PixiJS・DOM に触れない）。再生中の状態（`PlaybackState`・
 * 浮いているダメージ数字）は `BattleScreen` が持ち、GameState には持たせない（ADR 0002）。BattleScreen を作り直しても
 * 状態は壊れない（作り直した画面はエンジンの確定状態から始まり、過去の記録は再生しない）。
 *
 * 距離はすべて「その枠の一辺」を 1 とする比（px は画面側が掛ける）。前後の向きも持たない:
 * `forward` は「相手陣営へ向かう」正の量、`recoil` は「相手陣営から離れる」正の量で、
 * 左右への写像（味方=右陣営は forward が -x、敵は +x）は画面側が決める。
 * 敵の通常攻撃だけは、自己モザイク（selfMosaicMs > 0 かつ selfMosaicMaxSize >= 2）が有効なとき踏み出さず自己モザイクで知らせる（BattleScreen が決める。無効なら従来どおり踏み出す）。
 */
import type { BattleActionEvent, BattleHit, BattleHitKind } from './battleEngine'
import { weaponField, type BattleWeaponSpec } from './battleWeapon'

// ---------------------------------------------------------------------------
// 設定
// ---------------------------------------------------------------------------

export type BattlePresentation = 'dq' | 'ff'

/** frontmatter `battle_presentation` の値を正規化する。`'ff'` 以外（未指定・空・未知値含む）は `'dq'`（大小無視） */
export function normalizeBattlePresentation(raw: string | null | undefined): BattlePresentation {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'ff' ? 'ff' : 'dq'
}

// ---------------------------------------------------------------------------
// ポーズ（差し替え用スプライトの組）
// ---------------------------------------------------------------------------

// swing-windup / swing-followthrough は通常攻撃の 5 段 (ready → swing-windup → slash → swing-followthrough → ready) の振りかぶり・振り抜き (#1026)。
// special は特技・わざ・召喚獣（ActionKind 'skill'）の構え。呪文（spell）は cast のまま
// weak は瀕死（HP 割合が `battle_weak_threshold` 未満）の味方の待機姿（しゃがみ・膝つき。FF 風。#1194）。絵が無ければ idle のまま
export const BATTLE_POSES = [
  'idle',
  'ready',
  'step',
  'swing-windup',
  'slash',
  'swing-followthrough',
  'cast',
  'special',
  'hurt',
  'down',
  'victory',
  'weak',
] as const
export type BattlePose = (typeof BATTLE_POSES)[number]

/** ポーズ名 → 画像パス（部分指定可） */
export type BattlePoseSprites = Partial<Record<BattlePose, string>>

/**
 * マスタ定義の `poses`（キー=ポーズ名・値=画像パス）を正規化する。既知のポーズ名で値が空でないものだけを残し
 * （キーは小文字化・前後空白除去）、1 件もなければ undefined。
 */
export function normalizePoses(
  raw: Readonly<Record<string, string>> | null | undefined
): BattlePoseSprites | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: BattlePoseSprites = {}
  for (const [k, v] of Object.entries(raw)) {
    const key = k.trim().toLowerCase()
    if (!(BATTLE_POSES as readonly string[]).includes(key)) continue
    if (typeof v !== 'string' || v.trim() === '') continue
    out[key as BattlePose] = v.trim()
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * マスタ定義の `poses` を BattleEntity に写すときのスプレッド用。正規化して、無ければ何も足さない。
 * 同じ `poses` の予約キー（`weapon` ほか）から刀の指定 (#1027) も写す（`battleWeapon.ts`。無ければ足さない）
 */
export function posesField(raw: Readonly<Record<string, string>> | null | undefined): {
  poses?: BattlePoseSprites
  weapon?: BattleWeaponSpec
} {
  const poses = normalizePoses(raw)
  return { ...(poses ? { poses } : {}), ...weaponField(raw) }
}

/** ポーズごとの代替の優先順（指定が無いポーズは、近い絵に落とす） */
const POSE_FALLBACK: Record<BattlePose, readonly BattlePose[]> = {
  idle: ['idle'],
  ready: ['ready', 'idle'],
  step: ['step', 'ready', 'idle'],
  'swing-windup': ['swing-windup', 'ready', 'idle'],
  slash: ['slash', 'step', 'ready', 'idle'],
  'swing-followthrough': ['swing-followthrough', 'slash', 'step', 'ready', 'idle'],
  cast: ['cast', 'ready', 'idle'],
  // special が無ければ従来の特技の構え（cast）に落ちる（既存挙動不変）
  special: ['special', 'cast', 'ready', 'idle'],
  hurt: ['hurt', 'idle'],
  down: ['down'],
  victory: ['victory', 'idle'],
  // 絵が無いキャラは従来の待機のまま (#1194)
  weak: ['weak', 'idle'],
}

/**
 * frontmatter `battle_weak_threshold` (#1194) の値を正規化する。0〜1 の数値（HP 割合がこの値**未満**のとき weak）。
 * 1 超は 1 に丸める。未指定・空・数値でない・0 以下・非有限は undefined＝出さない（従来）。
 */
export function normalizeWeakThreshold(
  raw: string | number | null | undefined,
  warn = true
): number | undefined {
  const bad = (): undefined => {
    // 指定があるのに使えない値だけ警告する（未指定・空は黙って「出さない」）。呼び出し側が自分で警告するときは warn=false
    if (warn)
      console.warn(
        `battle_weak_threshold '${raw}' は 0 より大きい数値ではないため無視した（出さない）`
      )
    return undefined
  }
  if (raw === null || raw === undefined) return undefined
  let n: number
  if (typeof raw === 'number') n = raw
  else {
    const t = raw.normalize('NFKC').trim()
    if (t === '') return undefined
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return bad()
    n = Number(t)
  }
  if (!Number.isFinite(n) || n <= 0) return bad()
  return Math.min(1, n)
}

/** HP が閾値未満の瀕死か (#1194)。閾値が undefined・最大 HP が 0 以下・HP 0 以下（倒れは down の担当）は false */
export function isWeakHp(hp: number, maxHp: number, threshold: number | undefined): boolean {
  if (threshold === undefined || !(maxHp > 0) || !(hp > 0)) return false
  return hp / maxHp < threshold
}

/**
 * 欲しいポーズに対して、持っている絵（available）から使うものを選ぶ。代替の優先順に最初に見つかったもの。
 * 1 つも無ければ null（呼び出し側は従来の 1 枚スプライトのまま）。`down` は代替なし（無ければ沈み込みで表す）。
 */
export function resolvePose<T>(
  pose: BattlePose,
  available: Readonly<Partial<Record<BattlePose, T>>>
): { pose: BattlePose; value: T } | null {
  for (const p of POSE_FALLBACK[pose]) {
    const v = available[p]
    if (v !== undefined) return { pose: p, value: v }
  }
  return null
}

// ---------------------------------------------------------------------------
// 時間定数（目視で調整する値）と、プリセット (#956)
// ---------------------------------------------------------------------------

/**
 * 戦闘モーションの時間・距離の組 (#956)。frontmatter `battle_motion: default | snappy` で選ぶ。
 * 純粋関数（`sampleActor` / `buildActionTimeline` / `eventTimeline` / `sampleTarget` / `sampleDamagePopup` ほか）は
 * 最後の引数で受け取り、省略すると `DEFAULT_MOTION_TIMING`（現行値）。時間は ms、距離は枠の一辺に対する比。
 */
export interface MotionTiming {
  /** 攻撃: 前へ踏み出す / 斬る / 戻る（ms） */
  attackStepMs: number
  attackSlashMs: number
  attackReturnMs: number
  /** 戻りのイージング（default は easeInOutQuad、snappy は easeOutQuad で出だしを速く） */
  attackReturnEase: 'inOutQuad' | 'outQuad'
  /**
   * 通常攻撃の 5 段 (#1026): 踏み出しの終わりの swing-windup（振りかぶり）の長さと、戻りの始めの swing-followthrough（振り抜き）の長さ（ms）。
   * それぞれの絵を持つ者だけに効き、踏み出し・戻りの時間の内側で切り替える（行動の長さ・命中時刻は変わらない）。絵が無ければ従来のポーズ
   */
  attackWindupMs: number
  attackFollowthroughMs: number
  /** 斬りの開始から、命中（対象がのけぞり・数字が出る）までの ms */
  attackSlashHitMs: number
  /** 踏み出しの距離 */
  attackStepDistance: number
  /** 呪文・アイテム: 構え（ready）の長さと、その開始から命中までの ms */
  castMs: number
  castHitMs: number
  /** 召喚獣の登場 (#750): フェードイン / 保持 / フェードアウト（ms）と、開始から命中までの ms */
  summonAppearMs: number
  summonHoldMs: number
  summonLeaveMs: number
  /** 召喚の前に味方が消える長さ (#1268) */
  summonExitMs: number
  /** 召喚獣が消えたあと味方が戻る長さ (#1268)。戻り切った瞬間が命中（数字・のけぞり） */
  summonReturnMs: number
  /** 知らせ（行動が成立しなかった）の窓を出しておく長さ（ms） */
  noticeMs: number
  /** 1 つの行動が終わってから次の行動を始めるまでの間（ms） */
  actionGapMs: number
  /** 状態異常 (#870): 命中までの ms / 行動 1 回の最短の長さ */
  statusHitMs: number
  statusMs: number
  /** 被ダメージ: のけぞって戻る時間 / 倒れ切るまでの時間（のけぞりの終わりから）（ms） */
  recoilMs: number
  downMs: number
  /** のけぞりの最大距離 */
  recoilDistance: number
  /** 複数ヒット (#879): 基本の round 間隔 / 総時間の目安 / 間隔の下限（ms） */
  multiHitIntervalMs: number
  multiHitTotalMs: number
  multiHitMinIntervalMs: number
  /** ダメージ数字の跳ね: 1 回目の跳ね（ms・高さ）/ 2 回目 / 留まる / フェードアウト */
  popupArc1Ms: number
  popupArc1Height: number
  popupArc2Ms: number
  popupArc2Height: number
  popupHoldMs: number
  popupFadeMs: number
  /** ダメージ数字を 1 桁ずつ時間差で跳ねさせるときの、桁ごとの開始遅れ（ms）。0 は数字全体を 1 つで跳ねさせる（従来） (#955) */
  digitStaggerMs: number
  /** 敵の自己モザイク（攻撃通知）の時間（ms）と最大の粗さ（PixelateFilter.size）。0 は出さない（従来）。味方の被弾にはモザイクを掛けない（味方の被弾は のけぞり＋アクスタの傾き #953）。敵の通常攻撃では、攻撃した敵自身に（miss でも）同じ値で自己モザイクを出し、そのとき敵は踏み出さず攻撃ポーズにも替えない (sit-by-me #63/#64)。0 のときは従来どおり敵も踏み出す */
  selfMosaicMs: number
  selfMosaicMaxSize: number
  /**
   * アクスタ表示（spriteStyle acrylic）の被弾・死亡の倒れ (#953)。アクスタでない従来表示は使わない。
   * 被弾（のけぞり recoilMs の間）に足元を支点に傾く最大角（度。のけぞりと同じ向き＝攻撃側と反対へ倒れ気味）。0 で傾けない
   */
  hurtTiltDeg: number
  /** 死亡で倒れ切る角度（度。約 90＝真横）。倒れる時間は downMs */
  fallDeg: number
  /** 死んだ敵が、倒れ切ったあとモザイクで消えるまでの時間（ms）。0 は倒れ切った瞬間に消える。味方は消えない */
  vanishMs: number
  /** 消えるときのモザイクの最大の粗さ（PixelateFilter.size） */
  vanishMosaicMaxSize: number
  /** 候補窓（呪文・アイテム一覧）の開閉アニメーションの長さ（ms。開くときも閉じるときも同じ）。0 は即座に開閉（従来） (#745) */
  menuMs: number
  /**
   * 登場スライド (#1037): 戦闘開始時に、敵は画面左端の外から、味方は画面右端の外から所定の位置へ滑り込む長さ（ms）。0 は無効（登場なし）。default・snappy とも 200ms（暫定）。
   * ff かつ side のときだけ効く。登場中は入力を塞ぎ、ATB は時間を止める
   */
  entranceMs: number
  /** 登場のイージング（outQuad は出だしが速く、止まり際がゆっくり） */
  entranceEase: 'inOutQuad' | 'outQuad'
  /** 味方の登場の開始遅れ（ms）。0 は敵と同時。entranceMs が 0 のときは無視 */
  entrancePartyDelayMs: number
  /**
   * 戦闘の窓で入り切らない文字の横スクロール (#1183。`battle_text_overflow: scroll` のときだけ使う): 流れる速さ (px/秒)。default 30（ゆっくり）・snappy 48（暫定値）
   */
  marqueeSpeed: number
  /** 横スクロールで表示直後（と先頭へ戻ったあと）に先頭が見える状態で待つ時間 (ms)。default 2000・snappy 1500（暫定値） */
  marqueeStartHoldMs: number
  /** 横スクロールが末尾（最後の文字が見えたところ）で止まる時間 (ms)。default 1000・snappy 600（暫定値） */
  marqueeEndHoldMs: number
}

/** 現行の値（挙動不変の基準）。既存テストはこれで全通しする */
export const DEFAULT_MOTION_TIMING: MotionTiming = {
  attackStepMs: 220,
  attackSlashMs: 180,
  attackReturnMs: 220,
  attackReturnEase: 'inOutQuad',
  attackWindupMs: 110,
  attackFollowthroughMs: 110,
  attackSlashHitMs: 70,
  attackStepDistance: 0.7,
  castMs: 560,
  castHitMs: 400,
  // 召喚は暫定値（目視で調整する・未決）。効果の命中は絵が出そろったあと
  summonAppearMs: 360,
  summonHoldMs: 820,
  summonLeaveMs: 420,
  summonExitMs: 220,
  summonReturnMs: 260,
  noticeMs: 700,
  actionGapMs: 120,
  statusHitMs: 200,
  statusMs: 500,
  recoilMs: 260,
  downMs: 320,
  recoilDistance: 0.12,
  // 複数ヒットは暫定値（設計案は 90〜120ms。実機で詰める・未決）。最大 round が total/interval（=20）以下なら基本間隔のまま
  multiHitIntervalMs: 100,
  multiHitTotalMs: 2000,
  multiHitMinIntervalMs: 10,
  popupArc1Ms: 260,
  popupArc1Height: 0.3,
  popupArc2Ms: 160,
  popupArc2Height: 0.09,
  popupHoldMs: 240,
  popupFadeMs: 200,
  digitStaggerMs: 0,
  selfMosaicMs: 0,
  selfMosaicMaxSize: 16,
  hurtTiltDeg: 18,
  fallDeg: 90,
  vanishMs: 320,
  vanishMosaicMaxSize: 24,
  menuMs: 0,
  // 登場スライド (#1037/#1110): default でも有効（snappy と同じ暫定値。#803 の実作品の測定待ち）
  entranceMs: 200,
  entranceEase: 'outQuad',
  entrancePartyDelayMs: 0,
  marqueeSpeed: 30,
  marqueeStartHoldMs: 2000,
  marqueeEndHoldMs: 1000,
}

/**
 * キビキビ版（暫定・#956。#803 の実作品の測定後に ff5/ff6 などの名前付きプリセットへ置き換える）。
 * - 踏み出し・戻りを 130ms（default の 220ms から。目標 120〜150ms）、斬り 120ms。戻りは easeOutQuad で出だしから速く戻す
 * - 命中を早め（斬り開始 50ms）、行動間を 120→40ms に詰めてテンポを上げる
 * - 距離は少し下げる（踏み出し 0.7→0.55、のけぞり 0.12→0.10）。動きが短いぶん、大きいと「ひゅっ」と飛んで見えるため
 * - のけぞり・倒れ・ダメージ数字・呪文・複数ヒットは default の約 0.75 倍の長さに揃える（動きだけ速く数字が遅いと間延びするため）
 * - ダメージ・回復の数字は 1 桁ずつ 50ms 差で跳ねさせる (#955)。FF の「ぱらぱらと着地する」リズムを出すため（桁数が多くても合計 150ms まで）
 * - 敵の通常攻撃では、攻撃した敵自身にも同じ 260ms・最大 16 の自己モザイクを出し、敵は踏み出さず攻撃ポーズにも替えない (sit-by-me #63/#64)
 * - 候補窓（呪文・アイテム一覧）は 120ms の短い scale / alpha で開閉する (#745)。default は 0（即座に開閉）
 * - 攻撃する敵の自己モザイク 260ms (sit-by-me #64)。山の長さは `min(260ms, 行動の長さ)`。最大 16 は絵の切り替えモザイク（24）より控えめ（キャラが読めなくならないよう。等倍(1)→最大→等倍の山でスワップなし）。default は 0（出さない）
 */
export const SNAPPY_MOTION_TIMING: MotionTiming = {
  attackStepMs: 130,
  attackSlashMs: 120,
  attackReturnMs: 130,
  attackReturnEase: 'outQuad',
  attackWindupMs: 65,
  attackFollowthroughMs: 65,
  attackSlashHitMs: 50,
  attackStepDistance: 0.55,
  castMs: 420,
  castHitMs: 300,
  summonAppearMs: 270,
  summonHoldMs: 620,
  summonLeaveMs: 320,
  summonExitMs: 160,
  summonReturnMs: 200,
  noticeMs: 520,
  actionGapMs: 40,
  statusHitMs: 150,
  statusMs: 380,
  recoilMs: 200,
  downMs: 240,
  recoilDistance: 0.1,
  multiHitIntervalMs: 75,
  multiHitTotalMs: 1500,
  multiHitMinIntervalMs: 10,
  popupArc1Ms: 200,
  popupArc1Height: 0.26,
  popupArc2Ms: 120,
  popupArc2Height: 0.08,
  popupHoldMs: 180,
  popupFadeMs: 150,
  digitStaggerMs: 50,
  selfMosaicMs: 260,
  selfMosaicMaxSize: 16,
  hurtTiltDeg: 18,
  fallDeg: 90,
  vanishMs: 240,
  vanishMosaicMaxSize: 24,
  menuMs: 120,
  // 登場スライド (#1037): 暫定値（#803 の実作品の測定待ち。200ms・同時は根拠のある数値ではない）
  entranceMs: 200,
  entranceEase: 'outQuad',
  entrancePartyDelayMs: 0,
  marqueeSpeed: 48,
  marqueeStartHoldMs: 1500,
  marqueeEndHoldMs: 600,
}

export type BattleMotionPreset = 'default' | 'snappy'

export const BATTLE_MOTION_PRESETS: Readonly<Record<BattleMotionPreset, MotionTiming>> = {
  default: DEFAULT_MOTION_TIMING,
  snappy: SNAPPY_MOTION_TIMING,
}

/**
 * frontmatter `battle_motion` の値を正規化する。未指定・空は `default`（黙って）。`default` / `snappy`（大小・前後空白は無視）以外は
 * 警告して `default` にフォールバックする。`warn=false` は警告だけ止める（効かない組み合わせ＝演出が dq のときの不正値。値は同じく `default`）。
 */
export function normalizeBattleMotion(
  raw: string | null | undefined,
  warn = true
): BattleMotionPreset {
  if (typeof raw !== 'string' || raw.trim() === '') return 'default'
  const v = raw.trim().toLowerCase()
  if (v === 'default' || v === 'snappy') return v
  if (warn)
    console.warn(`battle_motion '${raw}' は default / snappy のどちらでもないため default にした`)
  return 'default'
}

/** プリセット名から時間の組を引く */
export function motionTimingFor(preset: BattleMotionPreset | undefined): MotionTiming {
  return preset ? BATTLE_MOTION_PRESETS[preset] : DEFAULT_MOTION_TIMING
}

// 以下は default（現行値）の個別定数。既存の呼び出し・テスト用に残す（値は DEFAULT_MOTION_TIMING が正本）
export const ATTACK_STEP_MS = DEFAULT_MOTION_TIMING.attackStepMs
export const ATTACK_SLASH_MS = DEFAULT_MOTION_TIMING.attackSlashMs
export const ATTACK_RETURN_MS = DEFAULT_MOTION_TIMING.attackReturnMs
export const ATTACK_SLASH_HIT_MS = DEFAULT_MOTION_TIMING.attackSlashHitMs
export const CAST_MS = DEFAULT_MOTION_TIMING.castMs
export const CAST_HIT_MS = DEFAULT_MOTION_TIMING.castHitMs
export const SUMMON_APPEAR_MS = DEFAULT_MOTION_TIMING.summonAppearMs
export const SUMMON_HOLD_MS = DEFAULT_MOTION_TIMING.summonHoldMs
export const SUMMON_LEAVE_MS = DEFAULT_MOTION_TIMING.summonLeaveMs
export const SUMMON_EXIT_MS = DEFAULT_MOTION_TIMING.summonExitMs
export const SUMMON_RETURN_MS = DEFAULT_MOTION_TIMING.summonReturnMs
/** 召喚の一連の演出の長さ (#1268): 味方が消える → 召喚獣が現れる → 攻撃 → 召喚獣が消える → 味方が戻る。命中はこの終わり */
export function summonTotalMs(timing: MotionTiming = DEFAULT_MOTION_TIMING): number {
  return (
    timing.summonExitMs +
    timing.summonAppearMs +
    timing.summonHoldMs +
    timing.summonLeaveMs +
    timing.summonReturnMs
  )
}
export const SUMMON_MS = summonTotalMs()
export const NOTICE_MS = DEFAULT_MOTION_TIMING.noticeMs
export const ACTION_GAP_MS = DEFAULT_MOTION_TIMING.actionGapMs
export const STATUS_HIT_MS = DEFAULT_MOTION_TIMING.statusHitMs
export const STATUS_MS = DEFAULT_MOTION_TIMING.statusMs
export const RECOIL_MS = DEFAULT_MOTION_TIMING.recoilMs
export const DOWN_MS = DEFAULT_MOTION_TIMING.downMs
export const ATTACK_STEP_DISTANCE = DEFAULT_MOTION_TIMING.attackStepDistance
export const RECOIL_DISTANCE = DEFAULT_MOTION_TIMING.recoilDistance

/** 台詞・知らせ (#741) を見せる時間: 基本 + 1 文字あたり。長い台詞でも上限で止める（ATB でも進行を止めない）。プリセットでは変えない */
export const LINE_BASE_MS = 600
export const LINE_PER_CHAR_MS = 55
export const LINE_MAX_MS = 3500
export function lineDurationMs(label: string | undefined): number {
  const n = typeof label === 'string' ? [...label].length : 0
  return Math.min(LINE_MAX_MS, LINE_BASE_MS + n * LINE_PER_CHAR_MS)
}

/** 倒れる絵（down ポーズ）が無いときの沈み込み量（枠の一辺に対する比）。下向きが正 */
export const SINK_DISTANCE = 0.14

// ---------------------------------------------------------------------------
// イージング
// ---------------------------------------------------------------------------

export function clamp01(v: number): number {
  return !Number.isFinite(v) ? 0 : Math.min(1, Math.max(0, v))
}

export function easeOutQuad(u: number): number {
  const x = clamp01(u)
  return 1 - (1 - x) * (1 - x)
}

export function easeInOutQuad(u: number): number {
  const x = clamp01(u)
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
}

// ---------------------------------------------------------------------------
// 行動のタイムライン
// ---------------------------------------------------------------------------

export type ActionKind = BattleActionEvent['kind']

export interface ActionTimeline {
  /** 行動 1 回の長さ（次の行動までの間を含む） */
  duration: number
  /** 開始から命中までの ms */
  hitAt: number
  /** 複数ヒット (#879): round と次の round の間の ms（最大 round に応じた自動調整後。単発・少ヒットは MULTI_HIT_INTERVAL_MS） */
  hitInterval: number
}

/**
 * 複数ヒット (#879) の、ヒット（round）と次のヒットの間の基本 ms。暫定値（設計案は 90〜120ms。実機で詰める・未決）。
 * round 無し（単発）のイベントには掛からない。ヒットが多いときは下の自動調整で縮む。
 */
export const MULTI_HIT_INTERVAL_MS = DEFAULT_MOTION_TIMING.multiHitIntervalMs

/**
 * 複数ヒットの 1 行動の総時間（最初の命中から最後の round の命中まで）の目安 ms。暫定・未決（おすすめ案の採用）。
 * 最大 round が TOTAL / MULTI_HIT_INTERVAL_MS（= 20）以下なら基本間隔のまま（従来と完全に同じ）。
 */
export const MULTI_HIT_TOTAL_MS = DEFAULT_MOTION_TIMING.multiHitTotalMs

/**
 * 自動調整後の間隔の下限 ms。暫定・未決。MAX_HITS_PER_ACTION=99（最大 round 98）でも 2000/98 ≒ 20.4ms なので、
 * 現行の上限では効かない安全弁（上限を引き上げたとき、命中を 1 フレーム未満に詰めない）。
 */
export const MULTI_HIT_MIN_INTERVAL_MS = DEFAULT_MOTION_TIMING.multiHitMinIntervalMs

/** 最大 round から、round 間の ms を決める: min(基本, 総時間 / 最大 round)。下限あり。最大 round 0 は基本値 */
export function multiHitIntervalFor(
  lastRound: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): number {
  if (!(lastRound > 0)) return timing.multiHitIntervalMs
  return Math.max(
    timing.multiHitMinIntervalMs,
    Math.min(timing.multiHitIntervalMs, timing.multiHitTotalMs / lastRound)
  )
}

/** ヒットの round（無ければ 0）。負・非有限・小数は 0 以上の整数に丸める */
export function hitRound(hit: BattleHit): number {
  const r = hit.round
  return typeof r === 'number' && Number.isFinite(r) && r > 0 ? Math.floor(r) : 0
}

/** round の命中の瞬間（行動の開始からの ms）。round 0 は従来の hitAt そのまま */
export function hitTimeOf(
  baseHitAt: number,
  round: number,
  interval: number = DEFAULT_MOTION_TIMING.multiHitIntervalMs
): number {
  return baseHitAt + round * interval
}

export function buildActionTimeline(
  kind: ActionKind,
  opts: {
    damages?: boolean
    downs?: boolean
    lastDamageRound?: number
    lastDownRound?: number
    /** 種別を問わない最大 round。この round の命中まで行動を終わらせない */
    lastRound?: number
    /** 倒れ切ったあとに足す時間（ms）。アクスタ表示で敵が倒れたときのモザイク消滅 (#953)。無ければ 0（従来と同じ） */
    extraDownMs?: number
    /** 召喚獣の登場 (#750)。`skill` のときだけ効き、登場の長さ・命中の瞬間が召喚用になる。無ければ従来と同じ */
    summon?: boolean
  } = {},
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): ActionTimeline {
  const T = timing
  if (kind === 'notice')
    return {
      duration: T.noticeMs + T.actionGapMs,
      hitAt: 0,
      hitInterval: T.multiHitIntervalMs,
    }
  const summon = opts.summon === true && kind === 'skill'
  const motionEnd = summon
    ? summonTotalMs(T)
    : kind === 'attack'
      ? T.attackStepMs + T.attackSlashMs + T.attackReturnMs
      : kind === 'status'
        ? T.statusMs
        : T.castMs
  // 召喚 (#1268): 味方が戻り切ってから、敵の数字・のけぞり（回復の数字も同じ）
  const hitAt = summon
    ? summonTotalMs(T)
    : kind === 'attack'
      ? T.attackStepMs + T.attackSlashHitMs
      : kind === 'status'
        ? T.statusHitMs
        : T.castHitMs
  // のけぞり・倒れが途中で切れないよう、受ける側の動きが終わるまで次の行動を待つ
  let end = motionEnd
  // 複数ヒットの間隔は最大 round で自動調整する（総時間が約 2 秒に収まる）
  const hitInterval = multiHitIntervalFor(
    Math.max(opts.lastRound ?? 0, opts.lastDamageRound ?? 0, opts.lastDownRound ?? 0),
    T
  )
  // 複数ヒット (#879): のけぞり・倒れ切りは、最後のダメージ・倒れるヒットの round ぶん後ろにずれる（round 無しは 0 で従来と同じ）
  if (opts.damages)
    end = Math.max(end, hitTimeOf(hitAt, opts.lastDamageRound ?? 0, hitInterval) + T.recoilMs)
  if (opts.downs)
    end = Math.max(
      end,
      hitTimeOf(hitAt, opts.lastDownRound ?? 0, hitInterval) +
        T.recoilMs +
        T.downMs +
        (opts.extraDownMs ?? 0)
    )
  // heal・miss だけの round も取りこぼさない（最大 round が 0 なら何もしない = 従来と同じ）
  if ((opts.lastRound ?? 0) > 0)
    end = Math.max(end, hitTimeOf(hitAt, opts.lastRound ?? 0, hitInterval))
  return { duration: end + T.actionGapMs, hitAt, hitInterval }
}

/** 行動の記録から時間割を作る。HP が減る対象がいればのけぞり、HP 0 になる対象がいれば倒れ切るまで含める */
export function eventTimeline(
  event: BattleActionEvent,
  timing: MotionTiming = DEFAULT_MOTION_TIMING,
  /** 倒れ切ったあとに足す時間（ms）。呼び出し側が「アクスタ表示で敵が倒れる行動」のときだけ渡す (#953) */
  extraDownMs = 0
): ActionTimeline {
  // 脚本制御の戦闘 (#741) の台詞・知らせは、字数に応じて読める長さだけ見せる（短い知らせの固定時間では読み切れない）。復活の回復数字は最初に出る
  if (event.kind === 'notice' && event.line) {
    return {
      duration: lineDurationMs(event.label) + timing.actionGapMs,
      hitAt: 0,
      hitInterval: timing.multiHitIntervalMs,
    }
  }
  const damages = event.hits.some((h) => h.kind === 'damage')
  const downs = event.hits.some((h) => h.kind === 'damage' && h.hpAfter <= 0)
  let lastDamageRound = 0
  let lastDownRound = 0
  let lastRound = 0
  for (const h of event.hits) {
    lastRound = Math.max(lastRound, hitRound(h))
    if (h.kind !== 'damage') continue
    lastDamageRound = Math.max(lastDamageRound, hitRound(h))
    if (h.hpAfter <= 0) lastDownRound = Math.max(lastDownRound, hitRound(h))
  }
  return buildActionTimeline(
    event.kind,
    {
      damages,
      downs,
      lastDamageRound,
      lastDownRound,
      lastRound,
      ...(extraDownMs > 0 ? { extraDownMs } : {}),
      ...(event.summon ? { summon: true } : {}),
    },
    timing
  )
}

export interface SummonCueSample {
  /** 召喚獣の絵（絵が無ければ代わりの名前の札）の不透明度（0〜1） */
  alpha: number
  /** 想像の層のかぶせの強さ（0〜1）。想像でない召喚獣は画面がこれを使わない */
  veil: number
  /** 絵の上方向のずれ（枠の高さに対する比）。登場の間に 0 へ落ち着く */
  rise: number
  /** 味方の見え方（1 = いる、0 = 消えている） (#1268) */
  party: number
  /** 召喚獣が相手側へ踏み込んでいる量（0〜1。攻撃の段の前半だけ山なり） */
  lunge: number
  /** 攻撃の段の進み具合。攻撃の段でなければ null */
  attack: number | null
}

/** 攻撃の段のうち、召喚獣が踏み込んで戻るのに使う割合 */
const SUMMON_LUNGE_PORTION = 0.6

/** 召喚の演出が始まってから、召喚獣が現れ始める ms / 攻撃が始まる ms */
export function summonAppearAtMs(timing: MotionTiming = DEFAULT_MOTION_TIMING): number {
  return timing.summonExitMs
}
export function summonAttackAtMs(timing: MotionTiming = DEFAULT_MOTION_TIMING): number {
  return timing.summonExitMs + timing.summonAppearMs
}

/**
 * 召喚の一連の演出の、開始から t ms 時点の見え方 (#750/#1268)。味方が消える → 召喚獣が現れる（フェードイン） → 攻撃 → 召喚獣が消える → 味方が戻る。
 * 範囲外・非有限は端の値に丸める
 */
export function sampleSummonCue(
  t: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): SummonCueSample {
  const time = Number.isFinite(t) ? Math.min(Math.max(0, t), summonTotalMs(timing)) : 0
  const none = { alpha: 0, veil: 0, rise: 0, lunge: 0, attack: null }
  if (time < timing.summonExitMs) {
    return { ...none, party: 1 - easeOutQuad(time / timing.summonExitMs), rise: 0.05 }
  }
  const appear = time - timing.summonExitMs
  if (appear < timing.summonAppearMs) {
    const p = easeOutQuad(appear / timing.summonAppearMs)
    return { ...none, alpha: p, veil: p, rise: 0.05 * (1 - p), party: 0 }
  }
  const hold = appear - timing.summonAppearMs
  if (hold < timing.summonHoldMs) {
    const u = hold / timing.summonHoldMs
    const lunge = u < SUMMON_LUNGE_PORTION ? Math.sin((Math.PI * u) / SUMMON_LUNGE_PORTION) : 0
    return { alpha: 1, veil: 1, rise: 0, party: 0, lunge, attack: u }
  }
  const leave = hold - timing.summonHoldMs
  if (leave < timing.summonLeaveMs) {
    const p = 1 - leave / timing.summonLeaveMs
    return { ...none, alpha: p, veil: p, party: 0 }
  }
  const back = leave - timing.summonLeaveMs
  return { ...none, party: easeOutQuad(Math.min(1, back / timing.summonReturnMs)) }
}

export interface ActorSample {
  /** 相手陣営へ向かって出ている量（枠の一辺に対する比。0 以上） */
  forward: number
  pose: BattlePose
}

/** 行動する側の、開始から t ms 時点の位置とポーズ */
export function sampleActor(
  kind: ActionKind,
  t: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING,
  /** 行動する者が持つポーズの絵（キーだけ見る）。swing-windup / swing-followthrough があるときだけ通常攻撃が 5 段になる (#1026)。省略は従来 */
  available: Readonly<Partial<Record<BattlePose, unknown>>> = {}
): ActorSample {
  const T = timing
  const time = Number.isFinite(t) ? Math.max(0, t) : 0
  if (kind === 'notice' || kind === 'status') return { forward: 0, pose: 'idle' }
  if (kind !== 'attack') {
    // 呪文の構えは cast、特技・わざ・召喚獣は special（無ければ cast に落ちる）、アイテムは ready（cast が無ければ ready、さらに idle に落ちる）
    const pose: BattlePose =
      time < T.castMs
        ? kind === 'spell'
          ? 'cast'
          : kind === 'skill'
            ? 'special'
            : 'ready'
        : 'idle'
    // FF 式: 前へ踏み出し → 構える → 最初の効果が着く（castHitMs）まで前に出たまま → castMs までに戻る (#1222)。
    // 行動の長さ・命中の時刻は変えない（踏み出しは castHitMs までに収める）
    let forward = 0
    if (time < T.castHitMs) {
      const stepMs = Math.min(T.attackStepMs, T.castHitMs)
      forward =
        time < stepMs ? T.attackStepDistance * easeOutQuad(time / stepMs) : T.attackStepDistance
    } else if (time < T.castMs) {
      const ease = T.attackReturnEase === 'outQuad' ? easeOutQuad : easeInOutQuad
      forward = T.attackStepDistance * (1 - ease((time - T.castHitMs) / (T.castMs - T.castHitMs)))
    }
    return { forward, pose }
  }
  const windup = available['swing-windup'] !== undefined
  const followthrough = available['swing-followthrough'] !== undefined
  if (time < T.attackStepMs) {
    // 5 段 (#1026): 踏み出しの前半は ready、終わりの attackWindupMs が swing-windup
    // 前半は ready（無ければ step、さらに idle に落ちる。ready の絵が無い者が idle に退行しないように）
    const pose: BattlePose = !windup
      ? 'step'
      : time >= T.attackStepMs - T.attackWindupMs
        ? 'swing-windup'
        : available.ready !== undefined || available.step === undefined
          ? 'ready'
          : 'step'
    return { forward: T.attackStepDistance * easeOutQuad(time / T.attackStepMs), pose }
  }
  const afterStep = time - T.attackStepMs
  if (afterStep < T.attackSlashMs) {
    return { forward: T.attackStepDistance, pose: 'slash' }
  }
  const afterSlash = afterStep - T.attackSlashMs
  if (afterSlash < T.attackReturnMs) {
    const ease = T.attackReturnEase === 'outQuad' ? easeOutQuad : easeInOutQuad
    // 5 段 (#1026): 戻りの始めの attackFollowthroughMs が swing-followthrough、残りは ready（絵が無ければ従来の step）
    const pose: BattlePose = !followthrough
      ? 'step'
      : afterSlash < T.attackFollowthroughMs
        ? 'swing-followthrough'
        : 'ready'
    return {
      forward: T.attackStepDistance * (1 - ease(afterSlash / T.attackReturnMs)),
      pose,
    }
  }
  return { forward: 0, pose: 'idle' }
}

export interface TargetSample {
  /** 相手陣営から離れる向きののけぞり量（枠の一辺に対する比。0 以上） */
  recoil: number
  pose: BattlePose
  /** 倒れた進み具合（0=立っている〜1=倒れ切り）。1 のとき画面は down ポーズ、無ければ沈み込みで表す */
  downProgress: number
  /** アクスタ表示用 (#953): 足元を支点にした傾き（度。正=のけぞりと同じ向き＝攻撃側と反対へ倒れる）。被弾で山形、死亡は被弾の傾きのピーク→fallDeg */
  tilt: number
  /** この姿が「倒れる被弾（HP 0）」か、倒れ済みか (#953)。down の絵で倒れを表す者は、被弾から傾けない（絵の差し替えと矛盾しないため） */
  dying: boolean
  /** アクスタ表示の敵用 (#953): 倒れ切ったあとのモザイク消滅の進み具合（0=見えている〜1=消えた） */
  vanish: number
}

/** 立っている状態（何も起きていない） */
export const STANDING: TargetSample = {
  recoil: 0,
  pose: 'idle',
  downProgress: 0,
  tilt: 0,
  vanish: 0,
  dying: false,
}
/** 倒れ切った状態（傾きは既定の fallDeg） */
export const FALLEN: TargetSample = {
  recoil: 0,
  pose: 'down',
  downProgress: 1,
  tilt: DEFAULT_MOTION_TIMING.fallDeg,
  vanish: 1,
  dying: true,
}

/**
 * 行動を受ける側の、命中から sinceHit ms 時点の姿。命中前（sinceHit < 0）は立っている。
 * damage のときだけ、短く後ろへ揺れて戻る（点滅はしない）。HP 0 になる（downs）なら、のけぞりのあと倒れる。
 * heal / miss は動かない。
 */
export function sampleTarget(
  kind: BattleHitKind,
  sinceHit: number,
  downs: boolean,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): TargetSample {
  if (kind !== 'damage' || !Number.isFinite(sinceHit) || sinceHit < 0) return STANDING
  const recoilU = clamp01(sinceHit / timing.recoilMs)
  const recoil = timing.recoilDistance * Math.sin(Math.PI * recoilU)
  const tilt = timing.hurtTiltDeg * Math.sin(Math.PI * recoilU)
  if (!downs) {
    return {
      recoil,
      pose: sinceHit < timing.recoilMs ? 'hurt' : 'idle',
      downProgress: 0,
      tilt,
      vanish: 0,
      dying: false,
    }
  }
  // 倒れる者は、被弾の傾きが戻らず（ピークで保ち）そこから連続して倒れる
  if (sinceHit < timing.recoilMs) {
    const lean = timing.hurtTiltDeg * easeOutQuad(recoilU)
    return { recoil, pose: 'hurt', downProgress: 0, tilt: lean, vanish: 0, dying: true }
  }
  const downProgress = easeOutQuad((sinceHit - timing.recoilMs) / timing.downMs)
  const sinceDown = sinceHit - timing.recoilMs - timing.downMs
  const vanish = timing.vanishMs > 0 ? clamp01(sinceDown / timing.vanishMs) : sinceDown >= 0 ? 1 : 0
  return {
    recoil: 0,
    pose: 'down',
    downProgress,
    tilt: timing.hurtTiltDeg + (timing.fallDeg - timing.hurtTiltDeg) * downProgress,
    vanish,
    dying: true,
  }
}

/** 何も再生していないときの姿: 戦闘に勝って生きている味方は victory、倒れていれば down、それ以外は idle */
export function restingSample(
  opts: { down: boolean; victory: boolean },
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): TargetSample {
  if (opts.down) return { ...FALLEN, tilt: timing.fallDeg }
  return opts.victory ? { ...STANDING, pose: 'victory' } : STANDING
}

// ---------------------------------------------------------------------------
// 行動キューの再生（純粋な状態遷移）
// ---------------------------------------------------------------------------

export interface ActivePlayback {
  event: BattleActionEvent
  /** この行動の開始からの経過 ms */
  elapsed: number
  /** 命中の瞬間を処理済みの round の数（round の小さい順に数える。round 無しの行動は 0 か 1） (#879) */
  firedRounds: number
}

export interface PlaybackState {
  queue: readonly BattleActionEvent[]
  active: ActivePlayback | null
}

export function emptyPlayback(): PlaybackState {
  return { queue: [], active: null }
}

export function enqueueEvents(
  pb: PlaybackState,
  events: readonly BattleActionEvent[]
): PlaybackState {
  return events.length === 0 ? pb : { queue: [...pb.queue, ...events], active: pb.active }
}

/** 候補窓の開閉アニメーションで、最小まで縮む倍率（開くとき 0.92 → 1、閉じるとき 1 → 0.92。alpha は 0 ↔ 1） */
export const MENU_TRANSITION_MIN_SCALE = 0.92

export interface MenuTransitionSample {
  alpha: number
  scale: number
  /** 終わった（開き切った・閉じ切った） */
  done: boolean
}

/**
 * 候補窓の開閉 (#745)。開く = alpha 0 → 1・scale 0.92 → 1、閉じる = その逆。イージングは easeOutQuad（出だしが速く、
 * 開くときは素早く現れ、閉じるときは素早く薄れる）。`menuMs` が 0 以下・非有限なら即座に終わる（開いた状態 / 閉じた状態）。
 * 負・非有限の elapsed は 0 として扱う
 */
export function sampleMenuTransition(
  kind: 'open' | 'close',
  elapsed: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): MenuTransitionSample {
  const ms = timing.menuMs
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  const p = !Number.isFinite(ms) || ms <= 0 ? 1 : Math.min(1, t / ms)
  const e = 1 - (1 - p) * (1 - p)
  const k = kind === 'open' ? e : 1 - e
  return {
    alpha: k,
    scale: MENU_TRANSITION_MIN_SCALE + (1 - MENU_TRANSITION_MIN_SCALE) * k,
    done: p >= 1,
  }
}

/**
 * ATB active で演出の再生待ちの行動がこの数に達したら、再生が追いつくまで ATB の時間（ゲージ・敵の行動）を止める (#745)。
 * エンジンは行動を即時に確定し表示だけが演出キューで遅れて追うので、敵が高速・多数だと待ちが伸び続けるのを防ぐ。
 * 暫定値（1 行動 0.5〜1 秒として、最大で数秒ぶんの遅れに収める。KJ の実機判定で調整）
 */
export const ATB_PLAYBACK_QUEUE_MAX = 6

/** 演出の再生待ち（再生中を除く）が `ATB_PLAYBACK_QUEUE_MAX` に達しているか */
export function isPlaybackBackedUp(pb: PlaybackState): boolean {
  return pb.queue.length >= ATB_PLAYBACK_QUEUE_MAX
}

/** 再生すべきものが残っているか（演出が終わるまで次の行動・入力を待たせる判定に使う） */
export function isPlaybackBusy(pb: PlaybackState): boolean {
  return pb.active !== null || pb.queue.length > 0
}

/** 命中の瞬間に起きた出来事。画面はこれを受けて HP 表示・ダメージ数字を出す */
export interface HitFire {
  event: BattleActionEvent
  /** この瞬間に命中する hits（その round のぶんだけ。round 無しの行動は全 hits） (#879) */
  hits: readonly BattleHit[]
  /** 何発目か（round。round 無しは 0） */
  round: number
  /** 命中の瞬間から、今回の進行の終わりまでの ms（数字の出始めを時間ぶんだけ進める） */
  sinceHit: number
}

/** イベントの hits を round ごとにまとめる（round の小さい順。同じ round 内は配列順）。hits が空なら round 0 の空の組 1 つ */
export function groupHitsByRound(event: BattleActionEvent): { round: number; hits: BattleHit[] }[] {
  if (event.hits.length === 0) return [{ round: 0, hits: [] }]
  const map = new Map<number, BattleHit[]>()
  for (const h of event.hits) {
    const r = hitRound(h)
    const list = map.get(r)
    if (list) list.push(h)
    else map.set(r, [h])
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([round, hits]) => ({ round, hits }))
}

/** 暴走防止: 1 回の進行で処理する行動の上限 */
const MAX_ADVANCE_STEPS = 200

/**
 * 再生を dt ms 進める。行動の終わりをまたぐ分は次の行動へ繰り越す。命中の瞬間をまたいだ行動は fires に入れる。
 * dt が負・非有限なら何もしない。
 */
export function advancePlayback(
  pb: PlaybackState,
  dt: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING,
  /** 行動ごとに、倒れ切ったあとへ足す時間（ms）。アクスタ表示の敵のモザイク消滅用 (#953)。省略は 0 */
  extraDownMs: (event: BattleActionEvent) => number = () => 0
): { state: PlaybackState; fires: HitFire[] } {
  if (!Number.isFinite(dt) || dt <= 0) return { state: pb, fires: [] }
  let queue = pb.queue
  let active: ActivePlayback | null = pb.active ? { ...pb.active } : null
  const fires: HitFire[] = []
  let rest = dt
  for (let guard = 0; guard < MAX_ADVANCE_STEPS && rest > 0; guard++) {
    if (!active) {
      const next = queue[0]
      if (!next) break
      queue = queue.slice(1)
      active = { event: next, elapsed: 0, firedRounds: 0 }
    }
    const tl = eventTimeline(active.event, timing, extraDownMs(active.event))
    const step = Math.min(rest, tl.duration - active.elapsed)
    active.elapsed += step
    rest -= step
    const groups = groupHitsByRound(active.event)
    while (active.firedRounds < groups.length) {
      const g = groups[active.firedRounds]
      const at = hitTimeOf(tl.hitAt, g.round, tl.hitInterval)
      if (active.elapsed < at) break
      active.firedRounds += 1
      fires.push({
        event: active.event,
        hits: g.hits,
        round: g.round,
        sinceHit: active.elapsed - at,
      })
    }
    if (active.elapsed >= tl.duration) active = null
  }
  return { state: { queue, active }, fires }
}

// ---------------------------------------------------------------------------
// ダメージ数字のポップアップ
// ---------------------------------------------------------------------------

/** 数字の跳ね（FF5 風）: 上へ跳ねて落ち、小さく 1 回はねて止まり、少し留まってフェードアウトする */
export const POPUP_ARC1_MS = DEFAULT_MOTION_TIMING.popupArc1Ms
export const POPUP_ARC1_HEIGHT = DEFAULT_MOTION_TIMING.popupArc1Height
export const POPUP_ARC2_MS = DEFAULT_MOTION_TIMING.popupArc2Ms
export const POPUP_ARC2_HEIGHT = DEFAULT_MOTION_TIMING.popupArc2Height
export const POPUP_HOLD_MS = DEFAULT_MOTION_TIMING.popupHoldMs
export const POPUP_FADE_MS = DEFAULT_MOTION_TIMING.popupFadeMs
export const POPUP_TOTAL_MS = POPUP_ARC1_MS + POPUP_ARC2_MS + POPUP_HOLD_MS + POPUP_FADE_MS

export interface PopupSample {
  /** 置き位置からの縦のずれ（枠の一辺に対する比。上が負） */
  dy: number
  alpha: number
  done: boolean
}

export function sampleDamagePopup(
  elapsed: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): PopupSample {
  const T = timing
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  if (t >= T.popupArc1Ms + T.popupArc2Ms + T.popupHoldMs + T.popupFadeMs)
    return { dy: 0, alpha: 0, done: true }
  // `+ 0` で -0 を 0 に揃える
  const arc = (u: number, h: number) => -4 * h * u * (1 - u) + 0
  if (t < T.popupArc1Ms)
    return { dy: arc(t / T.popupArc1Ms, T.popupArc1Height), alpha: 1, done: false }
  const t2 = t - T.popupArc1Ms
  if (t2 < T.popupArc2Ms)
    return { dy: arc(t2 / T.popupArc2Ms, T.popupArc2Height), alpha: 1, done: false }
  const t3 = t2 - T.popupArc2Ms
  if (t3 < T.popupHoldMs) return { dy: 0, alpha: 1, done: false }
  return { dy: 0, alpha: 1 - clamp01((t3 - T.popupHoldMs) / T.popupFadeMs), done: false }
}

/** 桁ごとの開始遅れの合計（最後の桁の遅れ）の上限（ms）。桁数が多い数字で寿命が延びすぎないようにする (#955) */
export const POPUP_DIGIT_STAGGER_TOTAL_MAX_MS = 150

/** 実際に使う桁ごとの遅れ（ms）: `min(digitStaggerMs, 上限 / (桁数 - 1))`。1 桁・非有限・負は 0 */
export function effectiveDigitStagger(
  count: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): number {
  const n = Number.isFinite(count) ? Math.floor(count) : 1
  const base = Number.isFinite(timing.digitStaggerMs) ? Math.max(0, timing.digitStaggerMs) : 0
  if (n <= 1) return 0
  return Math.min(base, POPUP_DIGIT_STAGGER_TOTAL_MAX_MS / (n - 1))
}

/**
 * 数字を 1 桁ずつ跳ねさせる (#955)。跳ね（dy）だけ桁ごとに `index * 実効遅れ` ずつ遅れ、自分の時間軸で
 * `sampleDamagePopup` と同じ 2 回跳ねを行う。保持・フェード（alpha）と done は数字全体で共通で、最後の桁の時間軸
 * （最後の桁の跳ねが終わってから保持・フェード）から取る。全桁が同時に消え、最後の桁の done が全体の done。
 * 実効遅れは `effectiveDigitStagger`（桁数が多くても合計 150ms まで）。`digitStaggerMs` が 0 のときは全桁が
 * `sampleDamagePopup` と完全に一致する。
 * 遅れる前（まだ始まっていない桁）は置き位置で待つ。範囲外の index・非有限値は安全側（index 0 / 遅れなし）に倒す。
 */
export function sampleDigitPopup(
  elapsed: number,
  index: number,
  count: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): PopupSample {
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  const n = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1
  const i = Number.isFinite(index) ? Math.min(n - 1, Math.max(0, Math.floor(index))) : 0
  const stagger = effectiveDigitStagger(n, timing)
  const own = sampleDamagePopup(t - i * stagger, timing)
  const last = sampleDamagePopup(t - (n - 1) * stagger, timing)
  return { dy: own.dy, alpha: last.alpha, done: last.done }
}

/**
 * 1 桁ぶんの幅（固定ピッチ・px）。`digitAdvance`（実フォントで '0' を測った送り幅・px。数字は等幅として扱う）が
 * 渡されたらそれを使い、数字幅の広いフォント（代替フォント）でも桁が重ならないようにする。測れないとき（未指定・
 * 非有限・0 以下）は Noto Sans JP Bold の数字の送り幅（約 0.557em）に倒す。
 */
export function popupDigitPitch(fontSize: number, digitAdvance?: number): number {
  if (typeof digitAdvance === 'number' && Number.isFinite(digitAdvance) && digitAdvance > 0)
    return Math.max(1, digitAdvance)
  return Math.max(1, fontSize) * 0.557
}

/** ダメージ白・回復緑・ミスは薄い灰（FF5 の色分けに倣う） */
export const POPUP_COLORS: Record<BattleHitKind, number> = {
  damage: 0xffffff,
  heal: 0x66ff66,
  miss: 0xcccccc,
}

export function popupText(hit: Pick<BattleHit, 'kind' | 'amount'>): string {
  return hit.kind === 'miss' ? 'MISS' : String(Math.max(0, Math.round(hit.amount)))
}

/** 同じ対象への連続ヒット (#879) の数字を縦にずらす段数の上限（超えたら最下段へ戻る）と、1 段のずれ（数字の高さに対する比） */
export const POPUP_STACK_LEVELS = 5
export const POPUP_STACK_STEP = 0.85
/** 同じイベント内で、同じ対象への何番目のヒットか（0 始まり）。段にして縦にずらす。単発（同じ対象に 1 回）は常に 0 */
export function popupStackIndex(hits: readonly BattleHit[], hit: BattleHit): number {
  let n = 0
  for (const h of hits) {
    if (h === hit) break
    if (h.target.side === hit.target.side && h.target.index === hit.target.index) n += 1
  }
  return n % POPUP_STACK_LEVELS
}

/** 数字のフォントサイズ（px）。枠の一辺の 0.35 倍（FF らしく読みやすい大きさ）。小さすぎ・大きすぎは抑える */
export const POPUP_FONT_RATIO = 0.35
export const POPUP_FONT_MIN = 20
export const POPUP_FONT_MAX = 56
export function popupFontSize(unit: number): number {
  const v = Number.isFinite(unit) ? Math.round(unit * POPUP_FONT_RATIO) : 0
  return Math.min(POPUP_FONT_MAX, Math.max(POPUP_FONT_MIN, v))
}

/** ダメージ数字が基準のフォントのまま収まる文字数。ダメージ上限 9999 (#877) の 4 桁ぶん */
export const POPUP_FULL_SIZE_CHARS = 4
/**
 * 数字のフォントサイズを文字数に応じて縮める (#877)。4 文字以下（ダメージ上限 9999 まで・MISS）は `baseFont` のまま、
 * 5 文字以上（回復・吸収の 5 桁以上）は 4 文字の幅に収まるよう比例で縮め、枠の外・画面の外へはみ出さないようにする。
 * 下限 1px は 0 や負を防ぐだけで、読める保証ではない（縁取りが 4px 固定なので小さい文字ほど縁取りの割合が増える。
 * 基準 20px で 7 桁なら 11px、8 桁なら 10px）。
 */
export function fitPopupFontSize(text: string, baseFont: number): number {
  const len = [...text].length
  if (len <= POPUP_FULL_SIZE_CHARS) return baseFont
  return Math.max(1, Math.floor((baseFont * POPUP_FULL_SIZE_CHARS) / len))
}

/**
 * 縮小した数字 (#877) を、基本サイズの 1 段の中で上下中央に置くための持ち上げ量（px）。数字は文字の箱の下端に揃えるが、
 * 箱の下端と字の下端の距離はフォントに比例するので、小さい字をそのまま置くと字の下端が基本サイズより下へ寄り、
 * 上の段（小さい字）が下の段へ深く食い込む。(基本 − 実際) の半分だけ上げれば縮んだ字は段の中央に収まる。
 * 縮んでいない（4 文字以下）ときは 0 で、位置は従来（#879）と完全に同じ。
 */
export function popupCenterOffset(baseFont: number, fontSize: number): number {
  return Math.max(0, baseFont - fontSize) * 0.5
}

// ---------------------------------------------------------------------------
// FF 式メッセージ窓
// ---------------------------------------------------------------------------

/** 窓に出す言葉。技・呪文・アイテムの名前だけを、そのまま（1 文字ずつにせず）出す。空なら null（窓は出さない） */
export function messageWindowText(label: string | undefined): string | null {
  const t = typeof label === 'string' ? label.trim() : ''
  return t === '' ? null : t
}

// ---------------------------------------------------------------------------
// 画面端での頭打ち
// ---------------------------------------------------------------------------

/** 動いても枠（板・台座を含む）を画面の端からこれ以上離す余白（px） */
export const MOTION_SCREEN_MARGIN = 8
/** 枠の左右に足す、板・台座のはみ出し分（枠の一辺に対する比） */
export const MOTION_EXTENT_PAD = 0.1

/**
 * 横のずれ dx を、動いた後の枠が [minX, maxX]（画面端から余白を引いた範囲）に収まるように止める。
 * left / right は動く前の枠の左右端（板・台座を含めた値）。動かさない状態（dx=0）は常に許す: 最初から範囲の外にある枠を
 * 引き戻しはしない（それ以上外へ動くのだけを止める）。範囲より広い枠は動かさない。
 * のけぞり・踏み出しの両方に使う（右端の味方が右へ、敵が左端を越えて見切れないように）。
 */
export function clampMotionDx(
  dx: number,
  left: number,
  right: number,
  minX: number,
  maxX: number
): number {
  if (![dx, left, right, minX, maxX].every(Number.isFinite)) return 0
  const lo = Math.min(0, minX - left)
  const hi = Math.max(0, maxX - right)
  return Math.min(hi, Math.max(lo, dx))
}

// ---------------------------------------------------------------------------
// 登場スライド (#1037)
// ---------------------------------------------------------------------------

/** 登場の全体の長さ（ms）。無効（entranceMs <= 0）は 0。味方の開始遅れを含む */
export function entranceTotalMs(timing: MotionTiming = DEFAULT_MOTION_TIMING): number {
  if (!(timing.entranceMs > 0)) return 0
  return timing.entranceMs + Math.max(0, timing.entrancePartyDelayMs || 0)
}

/**
 * 登場スライドの水平オフセット (#1037)。経過時間（登場の開始から）→ 本来の位置に足す dx（論理 px）。
 * 敵は枠の右端が画面左端 (x=0) の外（dx = -slotRight）、味方は枠の左端が画面右端の外（dx = screenWidth - slotLeft）から出発し、
 * イージングで 0 へ収束する。味方は entrancePartyDelayMs の間は開始位置のまま。
 * 呼び出し側がグループの最右（敵の slotRight）／最左（味方の slotLeft）の枠を渡すと、グループ全体が同じ dx で動き編隊（間隔）が保たれる。
 * 枠ごとに呼ぶと出発時に全員が同じ端へ重なるので、陣営で 1 つの値を使うこと。
 * entranceMs <= 0 は無効（{0, true}）。非有限の入力も {0, true}（画面外に置いたままにしない）。
 */
export function sampleEntrance(
  elapsed: number,
  side: 'party' | 'enemy',
  slotLeft: number,
  slotRight: number,
  screenWidth: number,
  timing: MotionTiming = DEFAULT_MOTION_TIMING
): { dx: number; done: boolean } {
  if (!(timing.entranceMs > 0)) return { dx: 0, done: true }
  if (
    !Number.isFinite(elapsed) ||
    !Number.isFinite(slotLeft) ||
    !Number.isFinite(slotRight) ||
    !Number.isFinite(screenWidth)
  )
    return { dx: 0, done: true }
  const start = side === 'enemy' ? -slotRight : screenWidth - slotLeft
  const delay = side === 'party' ? Math.max(0, timing.entrancePartyDelayMs || 0) : 0
  const u = (elapsed - delay) / timing.entranceMs
  if (u >= 1) return { dx: 0, done: true }
  const ease = timing.entranceEase === 'inOutQuad' ? easeInOutQuad : easeOutQuad
  return { dx: start * (1 - ease(Math.max(0, u))), done: false }
}
