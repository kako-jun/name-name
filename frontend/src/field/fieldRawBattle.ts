/**
 * `buildFieldRaw` のうち frontmatter(`battle_*`・`sprite_style`・`dialog_style` など)の部分 (#1127 / 親 #1096 S3d)。純関数。
 *
 * `parseConfig` は `battle.*` の不正値を致命にするが、frontmatter は寛容に既定へ倒す文化なので、
 * ここで先に値域を検査して「不正 → 警告して出さない」にする。FieldBattleConfig に受け口が無いキーは「効きません」と警告する。
 */
import { parseCommandIds, parseCommandLabels } from '../game/battleCommands'
import { normalizeWeakThreshold } from '../game/battleMotion'
import { resolveRpgDataPath } from '../game/battleEffectsLoader'
import { fieldDialogMinHeightRatio, normalizeDialogWindowHeight } from '../game/ffDialog'
import type { EventDocument } from '../types'

type Raw = Record<string, unknown>

/** frontmatter の文字列列挙を検査する。未指定(null/undefined)は undefined。不正は警告して undefined */
function enumOf(
  doc: EventDocument,
  key: keyof EventDocument,
  allowed: readonly string[],
  warnings: string[]
): string | undefined {
  const v = doc[key]
  if (v === null || v === undefined) return undefined
  // RPG 側(battleLayout.ts など)と同じく前後の空白と大小を無視して読み、raw には正規化後の値を出す
  const norm = typeof v === 'string' ? v.trim().toLowerCase() : undefined
  if (norm !== undefined && allowed.includes(norm)) return norm
  warnings.push(
    `frontmatter の ${key} は ${allowed.map((a) => `"${a}"`).join(' / ')} のどれかにしてください: ${JSON.stringify(v)}（無視します）`
  )
  return undefined
}

/** FieldBattleConfig に受け口が無い frontmatter キー(RPG 経路専用)。指定されていたら効かないことを知らせる */
const UNSUPPORTED_KEYS = [
  'battle_background_tone',
  'battle_background_dof',
  'battle_log_typewriter',
  'battle_horizon',
  'battle_perspective',
  'battle_foreground',
] as const

export interface FrontmatterRaw {
  /** `raw.battle` に入れる分(`logicalSize` を含む) */
  battle: Raw
  /** `raw` の最上位に入れる分(`dialogStyle` `choiceStyle` `spriteStyle` `emotionsUrl` `menuUseMessage` `menuStatusLayout` `menuExp` `spriteBaseBackEdge`) */
  top: Raw
}

export function frontmatterRaw(
  doc: EventDocument | undefined,
  assetBaseUrl: string,
  battleEffects: unknown,
  warnings: string[]
): FrontmatterRaw {
  // 一枚絵フィールドは 1920x1080 固定の世界(決定 SIT.battle-canvas-1920x1080-single-logical)。`aspect_ratio` の既定 16:9 と未指定は区別できないので常に出す
  const battle: Raw = { logicalSize: '1920x1080' }
  const top: Raw = {}
  if (!doc) return { battle, top }

  const set = (key: string, v: string | undefined) => {
    if (v !== undefined) battle[key] = v
  }
  set('layout', enumOf(doc, 'battle_layout', ['front', 'side'], warnings))
  set('windowStyle', enumOf(doc, 'window_style', ['dark', 'ff-blue'], warnings))
  set('presentation', enumOf(doc, 'battle_presentation', ['dq', 'ff'], warnings))
  set('motion', enumOf(doc, 'battle_motion', ['default', 'snappy'], warnings))
  set('enemyList', enumOf(doc, 'battle_enemy_list', ['off', 'window'], warnings))
  set('commandLayout', enumOf(doc, 'battle_command_layout', ['grid', 'cross'], warnings))
  set('transition', enumOf(doc, 'battle_transition', ['none', 'ff', 'ff-mosaic'], warnings))
  set('atb', enumOf(doc, 'battle_atb', ['on', 'off'], warnings))
  set('atbMode', enumOf(doc, 'battle_atb_mode', ['wait', 'active'], warnings))
  if (typeof doc.battle_enemy_grid === 'string') battle.enemyGrid = doc.battle_enemy_grid
  set('enemyGridAlign', enumOf(doc, 'battle_enemy_grid_align', ['center', 'bottom'], warnings))
  set('enemyGridExtent', enumOf(doc, 'battle_enemy_grid_extent', ['normal', 'wide'], warnings))
  set('partyLayout', enumOf(doc, 'battle_party_layout', ['default', 'tall'], warnings))
  set('textOverflow', enumOf(doc, 'battle_text_overflow', ['ellipsis', 'scroll'], warnings))
  set('atbSwitch', enumOf(doc, 'battle_atb_switch', ['on', 'off'], warnings))
  set('targetCursor', enumOf(doc, 'battle_target_cursor', ['off', 'ff'], warnings))
  if (typeof doc.battle_background === 'string' && doc.battle_background !== '')
    battle.background = doc.battle_background

  // 歩行・戦闘で共用(KJ 決定)。同じ値を両方に出す
  const spriteStyle = enumOf(doc, 'sprite_style', ['none', 'acrylic'], warnings)
  if (spriteStyle !== undefined) {
    top.spriteStyle = spriteStyle
    battle.spriteStyle = spriteStyle
  }
  // アクスタの台座の丸の奥側の縁 (#1187)。same / thin。`sprite_style` とは別のキー（直交）。歩行・メニューと戦闘で共用し、同じ値を両方に出す。same は既定なのでキーを出さない
  if (enumOf(doc, 'sprite_style_base_back_edge', ['same', 'thin'], warnings) === 'thin') {
    top.spriteBaseBackEdge = 'thin'
    battle.spriteBaseBackEdge = 'thin'
  }
  // `[選択]` の見た目。値はノベルと同じく検査せず渡す（不明な値は default 扱い）
  if (typeof doc.choice_style === 'string' && doc.choice_style !== '')
    top.choiceStyle = doc.choice_style
  if (doc.dialog_style !== null && doc.dialog_style !== undefined) {
    const ds =
      typeof doc.dialog_style === 'string' ? doc.dialog_style.trim().toLowerCase() : undefined
    if (ds === 'ff') top.dialogStyle = 'ff'
    else if (ds === 'dq') top.dialogStyle = 'dq'
    // adv / novel はノベル場面向けの正当な値なので黙る
    else if (ds !== 'adv' && ds !== 'novel')
      warnings.push(
        `frontmatter の dialog_style は "ff" / "dq" / "adv" / "novel" のどれかにしてください: ${JSON.stringify(doc.dialog_style)}（無視します）`
      )
  }
  // フィールドメニューの使用成功の文 (#1185)。on / off。他のキーとは結合しない
  const menuUseMessage = enumOf(doc, 'field_menu_use_message', ['on', 'off'], warnings)
  if (menuUseMessage !== undefined) top.menuUseMessage = menuUseMessage
  // フィールドメニューのステータス画面の配置 (#1191)。line / ff。他のキーとは結合しない
  const menuStatusLayout = enumOf(doc, 'field_menu_status_layout', ['line', 'ff'], warnings)
  if (menuStatusLayout !== undefined) top.menuStatusLayout = menuStatusLayout
  // フィールドメニューの経験値の表示 (#1186)。on / off。他のキーとは結合しない
  const menuExp = enumOf(doc, 'field_menu_exp', ['on', 'off'], warnings)
  if (menuExp !== undefined) top.menuExp = menuExp
  // 内部トレースログ (#1197)。on / off。他のキーとは結合しない
  const traceSetting = enumOf(doc, 'trace', ['on', 'off'], warnings)
  if (traceSetting !== undefined) top.trace = traceSetting
  // 一枚絵フィールドの会話窓の文字サイズ・高さ・話者名の見せ方 (#1184)。互いに独立。不正は警告して無視
  const dialogFontSize = enumOf(doc, 'dialog_font_size', ['normal', 'battle'], warnings)
  if (dialogFontSize !== undefined) top.dialogFontSize = dialogFontSize
  const dialogNameStyle = enumOf(doc, 'dialog_name_style', ['inline', 'large', 'plate'], warnings)
  if (dialogNameStyle !== undefined) top.dialogNameStyle = dialogNameStyle
  if (doc.dialog_window_height !== null && doc.dialog_window_height !== undefined) {
    const h =
      typeof doc.dialog_window_height === 'string' && doc.dialog_window_height.trim() !== ''
        ? Number(doc.dialog_window_height.trim())
        : NaN
    if (
      normalizeDialogWindowHeight(h, dialogFontSize === 'battle' ? 'battle' : 'normal') !==
      undefined
    )
      top.dialogWindowHeight = h
    else
      warnings.push(
        `frontmatter の dialog_window_height は ${fieldDialogMinHeightRatio(dialogFontSize === 'battle' ? 'battle' : 'normal')}〜0.6 の数値にしてください（下限は dialog_font_size で変わります）: ${JSON.stringify(doc.dialog_window_height)}（無視します）`
      )
  }
  if (typeof doc.field_emotions === 'string' && doc.field_emotions !== '')
    top.emotionsUrl = resolveRpgDataPath(assetBaseUrl, doc.field_emotions)

  // 戦闘のコマンド構成。未知・重複は警告して出さない
  if (typeof doc.battle_commands === 'string') {
    const ids: string[] = []
    for (const part of doc.battle_commands.split(/[,，]/)) {
      const t = part.trim()
      if (t === '') continue
      const parsed = parseCommandIds(t)
      if (!parsed) {
        warnings.push(`frontmatter の battle_commands の '${t}' は未知のコマンドです（省きます）`)
      } else if (ids.includes(parsed[0])) {
        warnings.push(`frontmatter の battle_commands の '${t}' は重複しています（省きます）`)
      } else ids.push(parsed[0])
    }
    if (ids.length > 0) battle.commands = ids
  }

  // 戦闘のコマンド表示名の上書き(`attack=斬る, spell=魔石`)。RPG 経路と同じ解釈。未知 id・空の表示名は無視、有効な指定が無ければ出さない
  const commandLabels = parseCommandLabels(
    typeof doc.battle_command_labels === 'string' ? doc.battle_command_labels : undefined
  )
  if (commandLabels) battle.commandLabels = commandLabels

  // 数値で渡す(parseConfig は number だけ受ける)。不正値は警告して無視＝出さない (#1194)
  if (typeof doc.battle_weak_threshold === 'string') {
    const n = normalizeWeakThreshold(doc.battle_weak_threshold, false)
    if (n !== undefined) battle.weakThreshold = n
    else
      warnings.push(
        `frontmatter の battle_weak_threshold は 0 より大きい数値にしてください: ${JSON.stringify(doc.battle_weak_threshold)}（無視します）`
      )
  }
  if (typeof doc.battle_enemy_window_overlap_bottom === 'string') {
    const s = doc.battle_enemy_window_overlap_bottom.trim()
    const n = Number(s)
    if (s !== '' && Number.isFinite(n)) battle.enemyWindowOverlapBottom = n
    else
      warnings.push(
        `frontmatter の battle_enemy_window_overlap_bottom は数値にしてください: ${JSON.stringify(doc.battle_enemy_window_overlap_bottom)}（無視します）`
      )
  }
  if (typeof doc.battle_enemy_window_overlap === 'string') {
    const s = doc.battle_enemy_window_overlap.trim()
    const n = Number(s)
    if (s !== '' && Number.isFinite(n)) battle.enemyWindowOverlap = n
    else
      warnings.push(
        `frontmatter の battle_enemy_window_overlap は数値にしてください: ${JSON.stringify(doc.battle_enemy_window_overlap)}（無視します）`
      )
  }

  if (typeof doc.battle_effects === 'string' && doc.battle_effects !== '') {
    if (battleEffects !== undefined) battle.effects = structuredClone(battleEffects)
    else
      warnings.push(
        `frontmatter の battle_effects '${doc.battle_effects}' の中身を読めていません（戦闘のエフェクトは無効にします）`
      )
  }

  if (doc.aspect_ratio !== undefined && doc.aspect_ratio !== null && doc.aspect_ratio !== '16:9')
    warnings.push(
      `frontmatter の aspect_ratio ${JSON.stringify(doc.aspect_ratio)} は一枚絵フィールドでは使えません（16:9 の 1920x1080 で動きます）`
    )
  for (const k of UNSUPPORTED_KEYS) {
    if (doc[k] !== null && doc[k] !== undefined)
      warnings.push(`frontmatter の ${k} は一枚絵フィールドでは効きません（無視します）`)
  }
  if (doc.pixel_art === true)
    warnings.push('frontmatter の pixel_art は一枚絵フィールドでは効きません（無視します）')
  return { battle, top }
}
