import type { Event } from '../types'

interface EventDisplayProps {
  event: Event
  isDark: boolean
}

/**
 * Event の variant ごとに読み取り専用の表示を返す。
 * EventCard 内の編集 UI と同じカードに差し替える形で使われる。
 *
 * Issue #234: 旧版は新 variant (Animate / Monster / Item / Spell / PartyMember /
 * RpgEvent / RpgTrigger / Npc / RpgMap / FieldMap / Field / FieldEdge / FieldWarp / FieldShake / FieldScroll / FieldAssist / FieldSettings / FieldWalkSprite / CharacterForms / FieldMenu / FieldMenuItem / UiImages / Currency / PlayerStart / TitleShow /
 * DialogBorderless / Shake / Flash / Fade) を return null で握り潰していた。
 * data.md 等のマスター .md を読んだときにエディタ上で全部空に見える問題を解消する。
 */
function EventDisplay({ event, isDark }: EventDisplayProps) {
  const meta = isDark ? 'text-gray-500' : 'text-gray-500'
  const accent = isDark ? 'text-gray-400' : 'text-gray-600'
  const head = isDark ? 'text-gray-300' : 'text-gray-700'

  if (typeof event === 'string') {
    if (event === 'WaitDisplayComplete') {
      return <div className={`text-xs italic ml-2 ${meta}`}>待機: 表示完了</div>
    }
    if (event === 'SpotlightOff') {
      return <div className={`text-xs italic ml-2 ${meta}`}>スポットライト消灯</div>
    }
    if (event === 'CurtainUp') {
      return <div className={`text-xs italic ml-2 ${meta}`}>幕: 上げる</div>
    }
    if (event === 'WallExit') {
      return <div className={`text-xs italic ml-2 ${meta}`}>壁: なし</div>
    }
    if (event === 'WeatherExit') {
      return <div className={`text-xs italic ml-2 ${meta}`}>天候: なし</div>
    }
    if (event === 'FloorExit') {
      return <div className={`text-xs italic ml-2 ${meta}`}>床: なし</div>
    }
    if (event === 'StageFrontExit') {
      return <div className={`text-xs italic ml-2 ${meta}`}>舞台前面: なし</div>
    }
    if (event === 'VideoExit') {
      return <div className={`text-xs italic ml-2 ${meta}`}>動画: 退場</div>
    }
    if (event === 'PageBreak') {
      return <div className={`text-xs italic ml-2 ${meta}`}>改頁</div>
    }
    return <div className={`text-sm italic ml-2 ${accent}`}>[場面転換]</div>
  }

  if ('Wall' in event) {
    const w = event.Wall
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        壁: {w.path}
        {w.loop === false ? ', ループ=false' : ''}
        {w.mute === false ? ', ミュート=false' : ''}
      </div>
    )
  }

  if ('Weather' in event) {
    const w = event.Weather
    const name =
      w.kind === 'Rain'
        ? '雨'
        : w.kind === 'Snow'
          ? '雪'
          : w.kind === 'Sakura'
            ? '桜'
            : String(w.kind)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        天候: {name}
        {w.intensity !== undefined && w.intensity !== 1 ? `, 強さ=${w.intensity}` : ''}
      </div>
    )
  }

  if ('Floor' in event) {
    const f = event.Floor
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        床: {f.path}
        {f.height !== undefined && f.height !== 0.25 ? `, 高さ=${f.height}` : ''}
      </div>
    )
  }

  if ('StageTurn' in event) {
    const ms = event.StageTurn.duration_ms
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        舞台回転{ms != null ? `: 時間=${ms}` : ''}
      </div>
    )
  }

  if ('StageFront' in event) {
    return <div className={`text-xs italic ml-2 ${meta}`}>舞台前面: {event.StageFront.path}</div>
  }

  if ('Dialog' in event) {
    const d = event.Dialog
    const badges: string[] = []
    if (d.voice_path) badges.push(`🔊 ${d.voice_path}`)
    if (d.font_family) badges.push(`𝐀 ${d.font_family}`)
    return (
      <div className="space-y-1">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          {d.character || '（キャラクター名）'}
          {d.position && <span className={`ml-2 text-xs font-normal ${meta}`}>@ {d.position}</span>}
        </div>
        <div className={`text-sm ml-2 font-mono whitespace-pre-wrap ${accent}`}>
          {d.text.join('\n') || '（テキスト）'}
        </div>
        {d.expression && <div className={`text-xs italic ml-2 ${meta}`}>表情: {d.expression}</div>}
        {badges.length > 0 && <div className={`text-xs ml-2 ${meta}`}>{badges.join(' / ')}</div>}
      </div>
    )
  }

  if ('Narration' in event) {
    const n = event.Narration
    const badges: string[] = []
    if (n.voice_path) badges.push(`🔊 ${n.voice_path}`)
    if (n.font_family) badges.push(`𝐀 ${n.font_family}`)
    return (
      <div className="space-y-1">
        <div className={`text-sm ml-2 font-mono whitespace-pre-wrap ${accent}`}>
          {n.text.join('\n') || '（ナレーション）'}
        </div>
        {badges.length > 0 && <div className={`text-xs ml-2 ${meta}`}>{badges.join(' / ')}</div>}
      </div>
    )
  }

  if ('Background' in event) {
    return <div className={`text-xs italic ml-2 ${meta}`}>背景: {event.Background.path}</div>
  }

  if ('Emotion' in event) {
    const em = event.Emotion
    const d = em.duration_ms != null ? `, 持続=${em.duration_ms}ms` : ''
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        感情: {em.target}, {em.kind}
        {d}
      </div>
    )
  }

  if ('EventImage' in event) {
    const ei = event.EventImage
    const parts: string[] = []
    if (ei.back === 'Keep') parts.push('背面=keep')
    if (ei.fade_ms != null) parts.push(`フェード=${ei.fade_ms}ms`)
    // #582 アンビエント演出フラグ。有効なものだけ列挙する（エディタで生 Markdown を
    // 見るまで演出が付いているか分からない問題の解消、レビュー should-3 対応）。
    const eff = ei.effects
    if (eff) {
      const effectLabels: string[] = []
      if (eff.wobble) effectLabels.push('ゆらぎ')
      if (eff.vignette) effectLabels.push('ビネット')
      if (eff.glow) effectLabels.push('グロー')
      if (eff.candle) effectLabels.push('ろうそく')
      if (effectLabels.length > 0) parts.push(`演出=${effectLabels.join(',')}`)
    }
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        イベント絵: {ei.path}
        {parts.length > 0 ? ` (${parts.join(', ')})` : ''}
      </div>
    )
  }

  if ('EventImageExit' in event) {
    const fade =
      event.EventImageExit.fade_ms != null ? ` (フェード ${event.EventImageExit.fade_ms}ms)` : ''
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        イベント絵終了
        {fade}
      </div>
    )
  }

  if ('Bgm' in event) {
    const fade = event.Bgm.fade_ms != null ? ` (フェード ${event.Bgm.fade_ms}ms)` : ''
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        BGM {event.Bgm.action === 'Play' ? '再生' : '停止'}: {event.Bgm.path ?? '(なし)'}
        {fade}
      </div>
    )
  }

  if ('Se' in event) {
    const fade = event.Se.fade_ms != null ? ` (フェード ${event.Se.fade_ms}ms)` : ''
    // #672: 複数候補プールの場合は選択数/間隔も併記する（デバッグ表示、実際の選択はランタイム側）
    const pool = event.Se.paths.length > 1
    const count = event.Se.count != null ? ` 選択数=${event.Se.count}` : ''
    const gap =
      event.Se.gap_min_ms != null && event.Se.gap_max_ms != null
        ? ` 間隔=${event.Se.gap_min_ms}-${event.Se.gap_max_ms}`
        : ''
    // pool でないときは常に空文字列（count/gap は本来 pool 時のみ意味を持つ値、セルフレビューnit対応:
    // JSX 側で `pool && ...` と boolean/文字列を混在させず、ここで先に確定させて意図を明確にする）。
    const poolInfo = pool ? `${count}${gap}` : ''
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        SE: {event.Se.paths.join(', ')}
        {poolInfo}
        {fade}
      </div>
    )
  }

  if ('Blackout' in event) {
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        暗転{event.Blackout.action === 'On' ? '' : '解除'}
      </div>
    )
  }

  if ('Exit' in event) {
    const fade = event.Exit.fade_ms != null ? ` (フェード ${event.Exit.fade_ms}ms)` : ''
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        退場: {event.Exit.character}
        {fade}
      </div>
    )
  }

  if ('Enter' in event) {
    const e = event.Enter
    const attrs = [e.expression, e.position].filter(Boolean).join(', ')
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        登場: {e.character}
        {attrs && ` (${attrs})`}
        {e.fit && ' [フィット]'}
      </div>
    )
  }

  if ('Wait' in event) {
    return <div className={`text-xs italic ml-2 ${meta}`}>待機: {event.Wait.ms}ms</div>
  }

  if ('ExpressionChange' in event) {
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        表情変更: {event.ExpressionChange.character} → {event.ExpressionChange.expression}
      </div>
    )
  }

  if ('Choice' in event) {
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        選択肢: {event.Choice.options.map((o) => `${o.text} → ${o.jump}`).join(' / ')}
      </div>
    )
  }

  if ('Jump' in event) {
    return <div className={`text-xs italic ml-2 ${meta}`}>ジャンプ: {event.Jump.target}</div>
  }

  if ('Flag' in event) {
    const v = event.Flag.value
    let valueStr = ''
    if ('Bool' in v) valueStr = String(v.Bool)
    else if ('String' in v) valueStr = v.String
    else if ('Number' in v) valueStr = String(v.Number)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        フラグ: {event.Flag.name} = {valueStr}
      </div>
    )
  }

  if ('Condition' in event) {
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        条件分岐: {event.Condition.flag}（{event.Condition.events.length} イベント）
      </div>
    )
  }

  // ----- RPG マスターデータ (#174 / #175) -----
  if ('Monster' in event) {
    const m = event.Monster
    const tag = m.builtin ? ` builtin=${m.builtin}` : ''
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          👾 モンスター: {m.name}{' '}
          <span className={`text-xs font-normal ${meta}`}>
            (id={m.id}
            {tag})
          </span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          HP={m.hp} ATK={m.atk} DEF={m.def} AGI={m.agi} EXP={m.exp} GOLD={m.gold}
          {m.mp ? ` MP=${m.mp}` : ''}
          {m.sprite ? ` sprite=${m.sprite}` : ''}
        </div>
      </div>
    )
  }

  if ('Item' in event) {
    const i = event.Item
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          🧪 アイテム: {i.name} <span className={`text-xs font-normal ${meta}`}>(id={i.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          種別={i.kind}
          {i.price != null ? ` 価格=${i.price}` : ''}
          {i.effect ? ` 効果=${i.effect}` : ''}
          {i.builtin ? ` builtin=${i.builtin}` : ''}
          {i.elements && i.elements.length > 0 ? ` 属性=${i.elements.join(',')}` : ''}
          {i.equipBonus ? ` 装備時=${i.equipBonus}` : ''}
          {i.equippableBy && i.equippableBy.length > 0 ? ` 装備可=${i.equippableBy.join(',')}` : ''}
          {i.abilities && i.abilities.length > 0 ? ` わざ=${i.abilities.join(',')}` : ''}
        </div>
      </div>
    )
  }

  if ('Spell' in event) {
    const s = event.Spell
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          ✨ 呪文: {s.name} <span className={`text-xs font-normal ${meta}`}>(id={s.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          MP={s.mp} 対象={s.target}
          {s.school ? ` 系統=${s.school}` : ''}
          {s.effect ? ` 効果=${s.effect}` : ''}
          {s.builtin ? ` builtin=${s.builtin}` : ''}
        </div>
      </div>
    )
  }

  if ('Skill' in event) {
    const k = event.Skill
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          ⚡ 特技: {k.name} <span className={`text-xs font-normal ${meta}`}>(id={k.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          対象={k.target}
          {k.effect ? ` 効果=${k.effect}` : ''}
          {k.builtin ? ` builtin=${k.builtin}` : ''}
          {k.message ? ` メッセージ=${k.message}` : ''}
          {k.telegraph ? ` 予兆=${k.telegraph}` : ''}
        </div>
      </div>
    )
  }

  if ('Status' in event) {
    const t = event.Status
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          ☠ 状態: {t.name} <span className={`text-xs font-normal ${meta}`}>(id={t.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          {t.duration ? `持続=${t.duration}` : ''}
          {t.tickDamage ? ` 継続ダメージ=${t.tickDamage}` : ''}
          {t.action ? ` 行動=${t.action}` : ''}
          {t.reverse ? ` 反転=${t.reverse}` : ''}
          {t.cure ? ` 解除=${t.cure}` : ''}
          {t.expire ? ` 満了=${t.expire}` : ''}
        </div>
      </div>
    )
  }

  if ('Magicite' in event) {
    const m = event.Magicite
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          💎 魔石: {m.name} <span className={`text-xs font-normal ${meta}`}>(id={m.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          {m.summon ? `召喚獣=${m.summon}` : ''}
          {m.elements && m.elements.length > 0 ? ` 属性=${m.elements.join(',')}` : ''}
          {` 対象=${m.target}`}
          {m.mp ? ` 消費MP=${m.mp}` : ''}
          {m.effect ? ` 効果=${m.effect}` : ''}
          {m.builtin ? ` builtin=${m.builtin}` : ''}
          {m.equipBonus ? ` 装備時=${m.equipBonus}` : ''}
          {m.growth ? ` 成長=${m.growth}` : ''}
          {m.equippableBy && m.equippableBy.length > 0 ? ` 装備可=${m.equippableBy.join(',')}` : ''}
        </div>
      </div>
    )
  }

  if ('Job' in event) {
    const j = event.Job
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          🧰 ジョブ: {j.name} <span className={`text-xs font-normal ${meta}`}>(id={j.id})</span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          {j.description ? `説明=${j.description}` : ''}
          {j.elements && j.elements.length > 0 ? ` 属性=${j.elements.join(',')}` : ''}
          {j.equipBonus ? ` 装備時=${j.equipBonus}` : ''}
        </div>
      </div>
    )
  }

  if ('PartyMember' in event) {
    const p = event.PartyMember
    const learns = p.learns?.map((l) => `Lv${l.level} ${l.spell}`).join(', ')
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          🛡 パーティ: {p.name}{' '}
          <span className={`text-xs font-normal ${meta}`}>
            (id={p.id}
            {p.level != null ? ` Lv${p.level}` : ''})
          </span>
        </div>
        <div className={`text-xs ml-4 font-mono ${accent}`}>
          HP={p.hp} ATK={p.atk} DEF={p.def} AGI={p.agi}
          {p.mp ? ` MP=${p.mp}` : ''}
          {p.sprite ? ` sprite=${p.sprite}` : ''}
          {p.equipment && p.equipment.length > 0 ? ` 装備=${p.equipment.join(',')}` : ''}
          {p.equipmentSlots && p.equipmentSlots.length > 0
            ? ` 装備枠=${p.equipmentSlots.join(',')}`
            : ''}
          {p.jobs && p.jobs.length > 0 ? ` ジョブ=${p.jobs.join(',')}` : ''}
          {p.character ? ` 人物=${p.character}` : ''}
          {p.form ? ` 形態=${p.form}` : ''}
          {p.weapon ? ` 刀=${p.weapon}` : ''}
        </div>
        {learns && <div className={`text-xs ml-4 ${meta}`}>習得: {learns}</div>}
      </div>
    )
  }

  // ----- RPG マップ / NPC / プレイヤー -----
  if ('RpgMap' in event) {
    const m = event.RpgMap
    const enc =
      m.encounter_rate != null ? `エンカウント率=1/${m.encounter_rate}` : 'エンカウントなし'
    const groups = m.encounter_groups?.join(', ')
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          🗺 マップ {m.width}×{m.height}{' '}
          <span className={`text-xs font-normal ${meta}`}>(タイル {m.tile_size}px)</span>
        </div>
        <div className={`text-xs ml-4 ${meta}`}>
          {enc}
          {groups ? ` / 群: ${groups}` : ''}
        </div>
      </div>
    )
  }

  if ('FieldMap' in event) {
    const m = event.FieldMap
    const enc =
      m.encounter_rate != null ? `エンカウント率=1/${m.encounter_rate}` : 'エンカウントなし'
    const groups = m.encounter_groups?.join(', ')
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>フィールドマップ</div>
        <div className={`text-xs ml-4 ${meta}`}>
          背景={m.background} マスク={m.mask}
          {m.foreground ? ` 前面=${m.foreground}` : ''}
          {m.battle_background ? ` 戦闘背景=${m.battle_background}` : ''}
        </div>
        <div className={`text-xs ml-4 ${meta}`}>
          {enc}
          {groups ? ` / 群: ${groups}` : ''}
        </div>
      </div>
    )
  }

  if ('Field' in event) {
    const f = event.Field
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        フィールドへ: {f.scene}
        {f.x != null && f.y != null ? ` @${f.x},${f.y}` : ''}
        {f.direction ? ` 向き=${f.direction}` : ''}
      </div>
    )
  }

  if ('FieldEdge' in event) {
    const e = event.FieldEdge
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        端の出口: {e.direction} 範囲={e.range_from}..{e.range_to} → {e.target}
      </div>
    )
  }

  if ('FieldWarp' in event) {
    const w = event.FieldWarp
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        ワープ {w.name} → {w.target} @{w.x},{w.y}
        {w.direction ? ` 向き=${w.direction}` : ''}
        {w.effect ? ` 演出=${w.effect === 'Flash' ? 'フラッシュ' : 'フェード'}` : ''}
        {w.timing_ms ? ` 時間=${w.timing_ms.join('/')}` : ''}
      </div>
    )
  }

  if ('FieldShake' in event) {
    const s = event.FieldShake
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        揺れ: 縦={s.amplitude_y}
        {s.period_ms != null ? ` 周期=${s.period_ms}` : ''}
      </div>
    )
  }

  if ('FieldScroll' in event) {
    const s = event.FieldScroll
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        窓の景色: {s.image} 速度={s.speed}
        {s.y != null ? ` y=${s.y}` : ''}
      </div>
    )
  }

  if ('FieldAssist' in event) {
    const a = event.FieldAssist
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        補助通行: 条件={a.conditions.join(',')}
        {a.except ? ` 除く=${a.except}` : ''}
        {a.ghost ? ` 幽霊=${a.ghost}` : ''}
        {a.speed_scale != null ? ` 速度倍率=${a.speed_scale}` : ''}
        {a.opacity != null ? ` 濃さ=${a.opacity}` : ''}
        {a.behind_px != null ? ` 後ろ=${a.behind_px}` : ''}
        {a.fade_ms != null ? ` フェード=${a.fade_ms}` : ''}
      </div>
    )
  }

  if ('FieldSettings' in event) {
    const f = event.FieldSettings
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        フィールド設定:
        {f.speed != null ? ` 速度=${f.speed}` : ''}
        {f.edge_threshold != null ? ` 端のしきい値=${f.edge_threshold}` : ''}
        {f.edge_contact ? ` 端の接触=${f.edge_contact === 'Foot' ? '足元' : '身体'}` : ''}
        {f.ms_per_char != null ? ` 文字間隔=${f.ms_per_char}` : ''}
        {f.weapon_scale != null ? ` 刀の倍率=${f.weapon_scale}` : ''}
        {f.share_armor != null ? ` 防具の共有=${f.share_armor ? 'on' : 'off'}` : ''}
      </div>
    )
  }

  if ('FieldWalkSprite' in event) {
    const w = event.FieldWalkSprite
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        歩行絵 {w.kind === 'Companion' ? '同行者' : '主人公'}
        {w.character ? ` 人物=${w.character}` : ''}
        {w.form ? ` 形態=${w.form}` : ''}
        {w.height != null ? ` 高さ=${w.height}` : ''}
        {w.frame_ms != null ? ` コマ長=${w.frame_ms}` : ''}
        {w.cycle ? ` 周期=${w.cycle.join(',')}` : ''}
        {w.idle_frame != null ? ` 停止=${w.idle_frame}` : ''}
        {w.name ? ` 名前=${w.name}` : ''}
      </div>
    )
  }

  if ('CharacterForms' in event) {
    const c = event.CharacterForms
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        人物の形態: 目録={c.catalog} 素材={c.assets}
        {c.weapon_assets ? ` 刀素材=${c.weapon_assets}` : ''}
      </div>
    )
  }

  if ('FieldMenu' in event) {
    const m = event.FieldMenu
    const t = m.transition
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        メニュー{m.items && m.items.length > 0 ? `: ${m.items.join(', ')}` : '(既定の項目)'}
        {t?.text_out_ms != null ? ` 文字消え=${t.text_out_ms}` : ''}
        {t?.slide_ms != null ? ` 枠=${t.slide_ms}` : ''}
        {t?.text_in_ms != null ? ` 文字出現=${t.text_in_ms}` : ''}
      </div>
    )
  }

  if ('FieldMenuItem' in event) {
    const i = event.FieldMenuItem
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        メニュー項目 {i.id}
        {i.label ? ` ラベル=${i.label}` : ''}
        {i.disabled != null ? ` 無効=${i.disabled}` : ''}
        {i.reason ? ` 理由=${i.reason}` : ''}
        {i.time_limit_allowed != null ? ` 時間制限=${i.time_limit_allowed ? '可' : '不可'}` : ''}
        {i.time_limit_reason ? ` 時間制限の理由=${i.time_limit_reason}` : ''}
        {i.content ? ` 中身=${i.content}` : ''}
      </div>
    )
  }

  if ('UiImages' in event) {
    const u = event.UiImages
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        操作画像
        {u.hand ? ` 手=${u.hand}` : ''}
        {u.select_mark ? ` 選択マーク=${u.select_mark}` : ''}
        {u.scale != null ? ` 倍率=${u.scale}` : ''}
      </div>
    )
  }

  if ('Currency' in event) {
    return <div className={`text-xs italic ml-2 ${meta}`}>通貨名: {event.Currency}</div>
  }

  if ('PlayerStart' in event) {
    const p = event.PlayerStart
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        プレイヤー初期位置: @{p.x},{p.y} 向き={p.direction}
        {p.height != null ? ` 高さ=${p.height}` : ''}
      </div>
    )
  }

  if ('Npc' in event) {
    const n = event.Npc
    return (
      <div className="space-y-0.5">
        <div className={`text-sm font-semibold ml-2 ${head}`}>
          🧍 NPC: {n.name}{' '}
          <span className={`text-xs font-normal ${meta}`}>
            (id={n.id} @{n.x},{n.y})
          </span>
        </div>
        {n.message.length > 0 && (
          <div className={`text-xs ml-4 font-mono whitespace-pre-wrap ${accent}`}>
            {n.message.join('\n')}
          </div>
        )}
        {(n.sprite || n.walk_sprites || n.portrait || n.direction || n.height != null) && (
          <div className={`text-xs ml-4 ${meta}`}>
            {n.sprite ? `sprite=${n.sprite} ` : ''}
            {n.walk_sprites ? `絵=${n.walk_sprites} ` : ''}
            {n.portrait ? `portrait=${n.portrait} ` : ''}
            {n.direction ? `向き=${n.direction} ` : ''}
            {n.height != null ? `高さ=${n.height}` : ''}
          </div>
        )}
      </div>
    )
  }

  if ('RpgEvent' in event) {
    const e = event.RpgEvent
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        イベント: {e.name}（{e.commands.length} コマンド）
      </div>
    )
  }

  if ('RpgTrigger' in event) {
    const t = event.RpgTrigger
    const loc = t.auto ? 'auto' : `@${t.x},${t.y}`
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        トリガー {loc} → scene={t.scene}
        {t.once ? ' once' : ''}
      </div>
    )
  }

  // ----- アニメ / 演出 -----
  if ('Animate' in event) {
    const a = event.Animate
    const parts: string[] = []
    if (a.dx != null) parts.push(`dx=${a.dx}`)
    if (a.dy != null) parts.push(`dy=${a.dy}`)
    if (a.rotation != null) parts.push(`rot=${a.rotation}`)
    if (a.scale != null) parts.push(`scale=${a.scale}`)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        アニメ: {a.target} {parts.join(' ')} ({a.duration_ms}ms
        {a.easing && a.easing !== 'Linear' ? ` ${a.easing}` : ''})
      </div>
    )
  }

  if ('TextEffect' in event) {
    const te = event.TextEffect
    const parts: string[] = []
    if (te.effect != null) parts.push(te.effect === 'Explode' ? '爆発' : 'タイプ')
    if (te.stagger_ms != null) parts.push(`間隔=${te.stagger_ms}`)
    if (te.ms_per_char != null) parts.push(`速度=${te.ms_per_char}`)
    if (te.dx != null) parts.push(`dx=${te.dx}`)
    if (te.dy != null) parts.push(`dy=${te.dy}`)
    if (te.rotation != null) parts.push(`rot=${te.rotation}`)
    if (te.scale != null) parts.push(`scale=${te.scale}`)
    if (te.alpha != null) parts.push(`alpha=${te.alpha}`)
    if (te.duration_ms != null) parts.push(`${te.duration_ms}ms`)
    if (te.easing && te.easing !== 'Linear') parts.push(te.easing)
    // #271 点滅カーソル
    if (te.cursor === true) parts.push('カーソル')
    if (te.blink_ms != null) parts.push(`点滅=${te.blink_ms}`)
    if (te.cursor_color != null) parts.push(`カーソル色=${te.cursor_color}`)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        文字演出: {te.target}
        {parts.length > 0 ? ` ${parts.join(' ')}` : ''}
      </div>
    )
  }

  if ('Underline' in event) {
    const u = event.Underline
    const parts: string[] = []
    if (u.color != null) parts.push(`色=${u.color}`)
    if (u.thickness != null) parts.push(`太さ=${u.thickness}`)
    if (u.duration_ms != null) parts.push(`${u.duration_ms}ms`)
    if (u.offset != null) parts.push(`余白=${u.offset}`)
    if (u.easing && u.easing !== 'Linear') parts.push(u.easing)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        下線: {u.target}
        {parts.length > 0 ? ` ${parts.join(' ')}` : ''}
      </div>
    )
  }

  if ('DialogBorderless' in event) {
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        {event.DialogBorderless.borderless ? '枠なし' : '枠あり'}
      </div>
    )
  }

  if ('Shake' in event) {
    const s = event.Shake
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        シェイク: {s.intensity_px}px / {s.duration_ms}ms
      </div>
    )
  }

  if ('Flash' in event) {
    const f = event.Flash
    const extra: string[] = []
    if (f.area) extra.push(`エリア=${f.area.x},${f.area.y},${f.area.w},${f.area.h}`)
    if (f.strobe !== 1) extra.push(`ストロボ×${f.strobe}`)
    if (f.interval_ms != null) extra.push(`間隔=${f.interval_ms}ms`)
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        フラッシュ: {f.color} α={f.alpha} / {f.duration_ms}ms
        {extra.length > 0 ? ` (${extra.join(', ')})` : ''}
      </div>
    )
  }

  if ('Fade' in event) {
    const f = event.Fade
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        フェード: {f.target} {f.color} {f.from_alpha}→{f.to_alpha} / {f.duration_ms}ms
      </div>
    )
  }

  if ('Spotlight' in event) {
    const s = event.Spotlight
    return (
      <div className={`text-xs italic ml-2 ${meta}`}>
        スポットライト: {s.target ?? '（中央固定）'} {s.color} 半径={s.radius}
      </div>
    )
  }

  // 未知の variant: 旧 return null で握り潰していた問題の防衛策。
  // 表示することで「エディタが対応していない新 variant がある」ことが目視できる。
  const key = Object.keys(event)[0] ?? '?'
  return (
    <div className={`text-xs italic ml-2 ${meta}`} data-testid="event-unknown">
      ⚠ 未対応イベント: {key}
    </div>
  )
}

export default EventDisplay
