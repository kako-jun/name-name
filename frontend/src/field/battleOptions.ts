/**
 * 一枚絵フィールドの戦闘（BattleScreen）に渡すオプションの組み立て。DOM / PixiJS に依存しない純関数。
 * 設定の `battle` ブロックの値を、指定があるものだけ BattleScreen のオプションへ渡す（未指定のキーは出さない＝従来の既定）。
 */
import type { BattleScreenOptions } from '../game/BattleScreen'
import type { AtbMode, BattleEngineOptions } from '../game/battleEngine'
import type { BattleMenuData, BattleSkillEntry } from '../game/battleMenu'
import type { StatusDef } from '../types'
import type { UiImagesConfig } from '../game/uiImages'
import type { FieldBattleConfig } from './config'
import { resolveBattleFrame } from '../game/battleLogicalSize'
import { baseBackEdgeParams } from '../game/spriteStyle'

export function buildBattleScreenOptions(
  b: FieldBattleConfig,
  extra: {
    background?: string
    menu?: BattleMenuData
    renderResolution?: number
    /** 候補窓のカーソル記憶 (#880)。渡したときだけ（せってい「カーソル = メモリ」） */
    cursorMemory?: Map<string, string>
    /** UI 部品の画像 (#1067・#1087)。設定の `ui`。指定があるときだけ渡す */
    uiImages?: UiImagesConfig
  }
): Omit<BattleScreenOptions, 'onClose'> {
  const frame = resolveBattleFrame(b.logicalSize)
  return {
    layout: b.layout,
    spriteStyle: b.spriteStyle,
    ...(b.spriteBaseBackEdge
      ? { spriteStyleParams: baseBackEdgeParams(b.spriteBaseBackEdge) }
      : {}),
    ...(b.presentation ? { presentation: b.presentation } : {}),
    ...(b.windowStyle ? { windowStyle: b.windowStyle } : {}),
    ...(b.motion ? { motion: b.motion } : {}),
    ...(b.enemyList ? { enemyList: b.enemyList } : {}),
    ...(b.commandLayout ? { commandLayout: b.commandLayout } : {}),
    ...(b.commands ? { commands: b.commands } : {}),
    ...(b.commandLabels ? { commandLabels: b.commandLabels } : {}),
    ...(b.effects ? { effects: b.effects } : {}),
    ...(extra.background ? { background: extra.background } : {}),
    ...(extra.menu ? { menu: extra.menu } : {}),
    ...(extra.cursorMemory ? { cursorMemory: extra.cursorMemory } : {}),
    ...(extra.uiImages ? { uiImages: extra.uiImages } : {}),
    // 論理サイズ指定 (sit-by-me#52) のときだけ UI スケールを渡す（未指定は従来どおり 1 倍＝キー自体を出さない）
    ...(frame
      ? {
          uiScale: frame.uiScale,
          ...(extra.renderResolution ? { renderResolution: extra.renderResolution } : {}),
        }
      : {}),
    ...(b.enemyGrid ? { enemyGrid: b.enemyGrid } : {}),
    ...(b.enemyWindowOverlap !== undefined ? { enemyWindowOverlap: b.enemyWindowOverlap } : {}),
    ...(b.enemyGridAlign ? { enemyGridAlign: b.enemyGridAlign } : {}),
    ...(b.enemyGridExtent ? { enemyGridExtent: b.enemyGridExtent } : {}),
    ...(b.enemyWindowOverlapBottom !== undefined
      ? { enemyWindowOverlapBottom: b.enemyWindowOverlapBottom }
      : {}),
    ...(b.partyLayout ? { partyLayout: b.partyLayout } : {}),
    ...(b.textOverflow ? { textOverflow: b.textOverflow } : {}),
    ...(b.atbSwitch === 'on' ? { atbSwitch: true } : {}),
    ...(b.targetCursor === 'ff' ? { targetCursor: 'ff' as const } : {}),
    ...(b.weakThreshold !== undefined ? { weakThreshold: b.weakThreshold } : {}),
  }
}

/**
 * BattleEngine に渡すオプション。ATB が有効なときだけ `atb` を渡す（未指定はターン制）。
 * side かつ敵グリッドがあるときは `enemyRow`（最前列でない敵への通常攻撃は半分 #896。設定は無い。BattleScreen に渡すグリッドと同じもの）も渡す
 */
export function buildBattleEngineOptions(
  b: Pick<FieldBattleConfig, 'atb' | 'layout' | 'enemyGrid' | 'currencyName'>,
  statuses?: Record<string, StatusDef>,
  /** 全画面メニュー「せってい」(#880) の上書き。ATB の戦闘だけに効く（ターン制では無視） */
  overrides?: { atbMode?: AtbMode; atbSpeed?: number }
): BattleEngineOptions {
  return {
    // 状態の宣言 (#870)。空なら渡さない（戦闘と同じ条件）
    ...(statuses && Object.keys(statuses).length > 0 ? { statuses } : {}),
    ...(b.atb
      ? {
          atb: {
            ...b.atb,
            ...(overrides?.atbMode ? { mode: overrides.atbMode } : {}),
            ...(overrides?.atbSpeed !== undefined && overrides.atbSpeed !== 1
              ? { speed: overrides.atbSpeed }
              : {}),
          },
        }
      : {}),
    ...(b.currencyName ? { currencyName: b.currencyName } : {}),
    ...(b.layout === 'side' && b.enemyGrid ? { enemyRow: { grid: b.enemyGrid } } : {}),
  }
}

/**
 * 敵の行動が引く特技のマスター (#1152)。エンジンの `skills` は敵の行動だけが読む。
 * `skills`（味方のわざ）も引けて、同じ id は `monsterSkills`（演出文・予兆つき）を使う。1 つも無ければ渡さない
 */
export function enemySkillOptions(
  skills: readonly BattleSkillEntry[],
  monsterSkills: readonly BattleSkillEntry[] = []
): Pick<BattleEngineOptions, 'skills'> {
  const all = [...skills, ...monsterSkills]
  return all.length > 0 ? { skills: Object.fromEntries(all.map((x) => [x.id, x])) } : {}
}
