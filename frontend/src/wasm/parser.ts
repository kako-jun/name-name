import init, { parse_markdown, emit_markdown } from '../../../parser/pkg/name_name_parser.js'
import type { EventDocument, Event, EventCommand, EventImageTransition } from '../types'
import { canonicalizeBodyText } from '../game/textCanonical'

// WASM 本体を JS バンドルに base64 で埋め込んで fetch なしで読み込む。
// 経緯: corp proxy 配下では `/parser-pkg/*.bin` を直接 URL アクセスすると binary が
// 取れるのに、JS の fetch() 経由だとブロックページ HTML が返る事象があった
// (Accept / Sec-Fetch-Dest ヘッダで proxy が分岐していると思われる)。
// 環境差を吸収するため、開発・本番ともに ArrayBuffer をバンドルに同梱する方針に切替。
// サイズコスト: 189 KiB → base64 で約 +50%。一度きりの読み込みなので runtime 影響は無視可能。
//
// `wasm-bytes.generated.ts` は frontend/scripts/sync-wasm.mjs (predev/prebuild) が
// parser/pkg/name_name_parser_bg.wasm から自動生成する。
import { WASM_BASE64 } from './wasm-bytes.generated'

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// WASM init() の重複実行を防止
let initPromise: Promise<void> | null = null

async function ensureInit(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const bytes = base64ToUint8Array(WASM_BASE64)
      await init({ module_or_path: bytes.buffer as ArrayBuffer })
    })()
  }
  await initPromise
}

/**
 * WASMが返す undefined を null に正規化する。
 * Rust の Option<T> は WASM 経由で undefined になるが、
 * frontend の types.ts では null を使っているため変換が必要。
 */
/**
 * 空文字を null に丸める。WASM が誤って `Some("")` を返した場合の防御 (#147 R1 N5)。
 *
 * 適用範囲: ランタイム側で「指定なし」と「明示的に空文字を指定」を区別する必要がない
 * オプショナルな string field 限定 (`voice_path`, `font_family`, `choice_style`, `default_bgm`, `dialog_style`, `raycast_palette`, `protagonist`, `header`, `battle_layout`, `battle_background`, `sprite_style`, `sprite_style_base_back_edge`, `window_style`, `battle_background_tone`, `battle_background_dof`, `battle_log_typewriter`, `battle_presentation`, `battle_horizon`, `battle_perspective`, `battle_foreground`, `battle_atb`, `battle_atb_mode`, `battle_enemy_grid`, `battle_enemy_window_overlap`, `battle_enemy_grid_align`, `battle_enemy_grid_extent`, `battle_enemy_window_overlap_bottom`, `battle_party_layout`, `battle_text_overflow`, `battle_atb_switch`, `battle_target_cursor`, `trace`, `dialog_font_size`, `dialog_window_height`, `dialog_name_style`, `battle_command_layout`, `battle_command_labels`, `battle_transition`, `battle_motion`, `battle_enemy_list`, `field_emotions`, `field_menu_use_message`, `field_menu_status_layout`, `battle_effects`)。
 * 必須テキスト系（`character`, `text`, `path`）には適用しない — それらは空文字も意味のある値。
 */
function nullIfEmpty(s: string | null | undefined): string | null {
  if (s == null) return null
  return s.length === 0 ? null : s
}

/**
 * `defaultTransition` は frontmatter `event_image_transition:`（#599）を正規化済みの値。
 * `Event.EventImage.transition` が undefined（実運用では起きない防御的ケース）のときの
 * フォールバック先に使う。Rust parser は `遷移=` 未指定タグを既にこの値へ解決済みなので、
 * 通常は各イベントの `transition` が常にこの値と整合している。
 */
/** `[イベント]` のコマンドの表示テキストを正準化する (#340)。`[条件:]` の中と選択肢の本文も (#1069) */
function canonicalizeCommand(command: EventCommand): EventCommand {
  if (command.type === 'Dialog' || command.type === 'Narration')
    return { ...command, text: command.text.map(canonicalizeBodyText) }
  if (command.type === 'Condition')
    return { ...command, commands: command.commands.map(canonicalizeCommand) }
  if (command.type === 'Choice')
    return {
      ...command,
      options: command.options.map((o) => ({ ...o, text: canonicalizeBodyText(o.text) })),
    }
  return command
}

export function normalizeEvents(events: Event[], defaultTransition: EventImageTransition): Event[] {
  return events.map((event) => {
    if (typeof event === 'string') return event
    if ('Dialog' in event) {
      return {
        Dialog: {
          character: event.Dialog.character ?? null,
          expression: event.Dialog.expression ?? null,
          position: event.Dialog.position ?? null,
          // 本文の表示用ダイグラフ正準化 (#340)。Rust パーサ側と同じ挙動でここでも掛ける
          // （wasm が古い / キャッシュ経由等でも素の `--`/`…` を出さないための二段目・#308）。
          text: event.Dialog.text.map(canonicalizeBodyText),
          // voice_path / font_family は WASM 経由で undefined になるが、
          // frontend の規約に合わせ null に正規化する (#144 / #147)。
          // 空文字も null に倒す (#147 R1 N5)。
          voice_path: nullIfEmpty(event.Dialog.voice_path),
          font_family: nullIfEmpty(event.Dialog.font_family),
          bubble_style: nullIfEmpty(event.Dialog.bubble_style),
          // 立ち絵の明示フィット (#294)。WASM は false のとき undefined を返すため
          // 明示 boolean に正規化して normalize で落とさない（新フィールド欠落の罠回避）。
          fit: event.Dialog.fit === true,
          // シアターモードのキャラクター奥行き配置 (#694)。Option<f32> なので WASM 経由で
          // undefined になる。他の Option フィールドと同じく null に正規化する
          // （ここを忘れると Rust 側は正しくパースされているのに wasm 経由で undefined になり、
          // テストは緑のまま本番だけ壊れる — #308 以来の事故パターン）。
          depth: event.Dialog.depth ?? null,
        },
      }
    }
    if ('Narration' in event) {
      return {
        Narration: {
          // 本文の表示用ダイグラフ正準化 (#340)。Dialog と同じく二段目として掛ける。
          text: event.Narration.text.map(canonicalizeBodyText),
          voice_path: nullIfEmpty(event.Narration.voice_path),
          font_family: nullIfEmpty(event.Narration.font_family),
          bubble_style: nullIfEmpty(event.Narration.bubble_style),
        },
      }
    }
    if ('Enter' in event) {
      // 無言の立ち絵登場 (#401)。Dialog と同じ立ち絵属性なので同じ規約で正規化する。
      // WASM 経由で undefined になる expression/position は null に、fit は false のとき
      // undefined を返すため明示 boolean に倒す（新フィールド欠落の罠回避・Dialog #294 と同じ）。
      // enter_direction (#684) も Option<StageDirection> なので undefined → null に倒す。
      return {
        Enter: {
          character: event.Enter.character,
          expression: event.Enter.expression ?? null,
          position: event.Enter.position ?? null,
          fit: event.Enter.fit === true,
          enter_direction: event.Enter.enter_direction ?? null,
          // シアターモードのキャラクター奥行き配置 (#694)。Dialog.depth と同じく
          // Option<f32> なので undefined を null に正規化する。
          depth: event.Enter.depth ?? null,
        },
      }
    }
    if ('Exit' in event) {
      // exit_direction (#684) は Option<StageDirection> なので undefined → null に倒す
      // （fade_ms と同じ新フィールド欠落の罠回避）。
      return {
        Exit: {
          character: event.Exit.character,
          fade_ms: event.Exit.fade_ms ?? null,
          exit_direction: event.Exit.exit_direction ?? null,
        },
      }
    }
    if ('Choice' in event) {
      // 選択肢ボタン本文も表示テキストなので正準化する (#340)。
      // text 以外（jump 等）は保持する（スプレッド）。
      // columns (#508) は WASM 経由で未指定時 undefined になるため null に正規化する。
      // ここでフィールド列挙から漏らすと wasm が返した値が黙って落ちる
      // （#308/#310/#407 と同じ罠）ので明示的に含める。
      return {
        Choice: {
          options: event.Choice.options.map((option) => ({
            ...option,
            text: canonicalizeBodyText(option.text),
          })),
          columns: event.Choice.columns ?? null,
        },
      }
    }
    if ('TitleShow' in event) {
      // タイトルカードの表示文字列を正準化する (#340)。他フィールド（色・位置・サイズ等）は保持。
      return {
        TitleShow: {
          ...event.TitleShow,
          text: canonicalizeBodyText(event.TitleShow.text),
        },
      }
    }
    if ('Label' in event) {
      // ラベルの表示文字列を正準化する (#340)。他フィールド（色・位置・id 等）は保持。
      return {
        Label: {
          ...event.Label,
          text: canonicalizeBodyText(event.Label.text),
        },
      }
    }
    if ('PartyMember' in event || 'Monster' in event) {
      // 戦闘ポーズ別スプライト (#745)。Rust の BTreeMap<String, String> は tsify 経由で Map になって返るため
      // Record に変換する（npc.expressions と同じ罠。ここを忘れると wasm 経由で poses が黙って落ちる）。
      // 未指定・空は poses キー自体を持たない（undefined）。
      const toRecord = (m: unknown): Record<string, string> | undefined => {
        const map = m as Map<string, string> | undefined
        return map && map.size > 0 ? Object.fromEntries(map) : undefined
      }
      if ('PartyMember' in event) {
        const { poses, ...rest } = event.PartyMember
        const rec = toRecord(poses)
        return { PartyMember: rec ? { ...rest, poses: rec } : rest }
      }
      const { poses, ...rest } = event.Monster
      const rec = toRecord(poses)
      return { Monster: rec ? { ...rest, poses: rec } : rest }
    }
    if ('RpgEvent' in event) {
      // RPG イベント（[イベント]）内の会話も表示テキストなので正準化する (#340)。
      // 各コマンドの Dialog/Narration の text にだけ掛け、話者名 character・他コマンドは
      // spread で不変に保つ。RpgEvent.name も spread で保持（#308 の dropped-field 罠を避ける）。
      return {
        RpgEvent: {
          ...event.RpgEvent,
          commands: event.RpgEvent.commands.map(canonicalizeCommand),
        },
      }
    }
    if ('Background' in event) {
      // Rust 側の Option<u32> / Option<f32> は WASM 経由で undefined になるため、
      // frontend の規約（types.ts）に合わせて null に正規化する。
      // brightness 未指定（null）は原画のまま（tint=白）＝後方互換。
      const bg = event.Background
      return {
        Background: {
          path: bg.path,
          fade_top: bg.fade_top ?? null,
          fade_bottom: bg.fade_bottom ?? null,
          fade_left: bg.fade_left ?? null,
          fade_right: bg.fade_right ?? null,
          brightness: bg.brightness ?? null,
        },
      }
    }
    if ('Emotion' in event) {
      // #943: Rust 側 Option<u32> は WASM 経由で undefined になるため null に正規化する。
      const em = event.Emotion
      return {
        Emotion: { target: em.target, kind: em.kind, duration_ms: em.duration_ms ?? null },
      }
    }
    if ('Weather' in event) {
      // #706: Rust 側は既定の強さ（1.0）を JSON に載せないため型上は optional のまま届く。ここで number に揃える。
      const w = event.Weather
      // serde_wasm_bindgen は f32 を f64 に広げる（1.2 → 1.2000000476837158）ので、f32 の有効桁（7桁）に丸める。
      // 丸めているのは Weather.intensity だけ（エディタが `強さ=` を表示するため）。他の f32 フィールドは未対応で、
      // 表示に出す必要が出たら同様に丸める。null/undefined は既定の 1（強さ 0 にならない）。
      const intensity = w.intensity == null ? 1 : Number(Math.fround(w.intensity).toPrecision(7))
      return { Weather: { kind: w.kind, intensity } }
    }
    if ('Floor' in event) {
      // #706 第2弾: Rust 側は既定の高さ（0.25）を JSON に載せないため型上は optional のまま届く。ここで number に揃える。
      // f32 は serde_wasm_bindgen で f64 に広げられる（0.3 → 0.30000001192092896）ので、Weather.intensity と同様に f32 の有効桁（7桁）へ丸める。
      const f = event.Floor
      const height = f.height == null ? 0.25 : Number(Math.fround(f.height).toPrecision(7))
      return { Floor: { path: f.path, height } }
    }
    if ('StageTurn' in event) {
      // #704 第2弾: Rust 側 Option<u32> は WASM 経由で undefined になるため null に正規化する。
      return { StageTurn: { duration_ms: event.StageTurn.duration_ms ?? null } }
    }
    if ('Wall' in event) {
      // #703: Rust 側は既定値（loop/mute とも true）を JSON に載せない（skip_serializing_if）ため、
      // 型上は optional のまま届く。利用側が毎回 `?? true` を書かずに済むよう、ここで boolean に揃える。
      const wall = event.Wall
      return { Wall: { path: wall.path, loop: wall.loop ?? true, mute: wall.mute ?? true } }
    }
    if ('BackgroundBoard' in event) {
      // #683: Rust 側は `depth: f32`（Option ではないが #[serde(default)] のため tsify の型上は
      // optional）。実運用では常に値が入るはずだが、他の #[serde(default)] フィールドと同じ
      // 防御的正規化として undefined を 0.0（最前面・parser 側フォールバックと同じ既定値）に倒す。
      const board = event.BackgroundBoard
      return {
        BackgroundBoard: {
          path: board.path,
          depth: board.depth ?? 0,
          // #704: 面の切り替え指定は付いているときだけ載せる（既存の出力形を変えない）。
          ...(board.flip_from ? { flip_from: board.flip_from } : {}),
          ...(board.flip_from && board.flip_ms != null ? { flip_ms: board.flip_ms } : {}),
        },
      }
    }
    if ('Prop' in event) {
      // #692: BackgroundBoard と同じ防御的正規化（undefined → 0.0）。
      const prop = event.Prop
      return {
        Prop: {
          path: prop.path,
          depth: prop.depth ?? 0,
          ...(prop.flip_from ? { flip_from: prop.flip_from } : {}),
          ...(prop.flip_from && prop.flip_ms != null ? { flip_ms: prop.flip_ms } : {}),
        },
      }
    }
    if ('Bgm' in event) {
      return {
        Bgm: {
          path: event.Bgm.path ?? null,
          action: event.Bgm.action,
          fade_ms: event.Bgm.fade_ms ?? null,
        },
      }
    }
    if ('Se' in event) {
      // paths (#672): Rust 側は常に1件以上の Vec<String> を保証する契約（parser.rs
      // parse_se_directive のdoc comment参照）ため素通しでよい。count/gap_min_ms/gap_max_ms は
      // 他の Option<u32> フィールドと同じく undefined → null に正規化する。
      return {
        Se: {
          paths: event.Se.paths,
          fade_ms: event.Se.fade_ms ?? null,
          count: event.Se.count ?? null,
          gap_min_ms: event.Se.gap_min_ms ?? null,
          gap_max_ms: event.Se.gap_max_ms ?? null,
        },
      }
    }
    if ('EventImage' in event) {
      // #351: Rust 側は `back: EventImageBack`（Option ではないが #[serde(default)] のため
      // tsify の型上は optional）。実運用では常に値が入るはずだが、他フィールドと同じ防御的
      // 正規化として undefined を既定値 'Hide' に倒す。fade_ms は Option<u32> なので null に倒す。
      // effects (#582) も同じく #[serde(default)] の struct のため型上 optional だが常に値が
      // 入る想定。undefined を全 false（AmbientEffects の Rust 側既定）に倒す。
      // transition (#583) も同じく #[serde(default)] の enum のため型上 optional だが常に値が
      // 入る想定（Rust parser が `遷移=` 未指定タグを frontmatter `event_image_transition`
      // デフォルト、#599、へ解決済みで焼き込む）。undefined は念のため `defaultTransition` に倒す。
      const ei = event.EventImage
      return {
        EventImage: {
          path: ei.path,
          back: ei.back ?? 'Hide',
          fade_ms: ei.fade_ms ?? null,
          transition: ei.transition ?? defaultTransition,
          effects: ei.effects ?? { wobble: false, vignette: false, glow: false, candle: false },
        },
      }
    }
    if ('Image' in event) {
      // 単独の画像 (#274)。transition/fade_ms (#628) は EventImage (#583) と異なり
      // defaultTransition（frontmatter event_image_transition, #599）にフォールバックしない
      // — types.ts `Image.transition` の JSDoc で明示された設計上の割り切り。Rust 側は
      // #[serde(default)] のため型上 optional だが、未指定タグは常に 'Fade' へ解決済みで
      // 焼き込まれる想定。他フィールド（path/position/shape/size/id/x/y）は素通り（spread）で
      // 十分機能しているため（既存のとおり）、ここでは新フィールドの undefined 防御だけ行う。
      const im = event.Image
      return {
        Image: {
          ...im,
          transition: im.transition ?? 'Fade',
          fade_ms: im.fade_ms ?? null,
        },
      }
    }
    if ('EventImageExit' in event) {
      return {
        EventImageExit: {
          fade_ms: event.EventImageExit.fade_ms ?? null,
        },
      }
    }
    if ('Telop' in event) {
      // #674: position/seconds は Rust 側 #[serde(default)] のため型上 optional だが、
      // parser が常に解決済みの値を焼き込む想定（EventImage.back/transition と同じ防御的正規化）。
      // undefined を既定値（BottomRight/4）に倒す。kind は Option<String> なので null に倒す。
      const telop = event.Telop
      return {
        Telop: {
          text: telop.text,
          position: telop.position ?? 'BottomRight',
          seconds: telop.seconds ?? 4,
          kind: telop.kind ?? null,
        },
      }
    }
    if ('Condition' in event) {
      return {
        Condition: {
          flag: event.Condition.flag,
          events: normalizeEvents(event.Condition.events, defaultTransition),
        },
      }
    }
    if ('RpgMap' in event) {
      // Issue #90: Rust 側の Option<Vec<Vec<f64>>> / Option<u32> / Option<Vec<String>> は
      // WASM 経由で undefined になるため、frontend の規約（types.ts）に合わせて null に正規化する。
      // #517: フィールド明示列挙だと新フィールド追加時に列挙し忘れて値を落とす罠がある
      // （#308/#310/#407/#508 に続き実際に encounter_rate/encounter_groups が欠落した）。
      // 他ブランチ（TitleShow/Label/RpgEvent 等）と同じ spread 方式に倒し、未知の Option
      // フィールドだけ個別に null 正規化する。
      return {
        RpgMap: {
          ...event.RpgMap,
          wall_heights: event.RpgMap.wall_heights ?? null,
          floor_heights: event.RpgMap.floor_heights ?? null,
          ceiling_heights: event.RpgMap.ceiling_heights ?? null,
          encounter_rate: event.RpgMap.encounter_rate ?? null,
          encounter_groups: event.RpgMap.encounter_groups ?? null,
        },
      }
    }
    return event
  })
}

function normalizeDocument(doc: EventDocument): EventDocument {
  // イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。EventImage.transition の
  // undefined フォールバック（normalizeEvents 内）で使う。不正値・未指定は既定 'Fade'。
  const defaultTransition: EventImageTransition =
    doc.event_image_transition === 'Pixelate' ? 'Pixelate' : 'Fade'
  return {
    engine: doc.engine,
    aspect_ratio: doc.aspect_ratio,
    choice_style: nullIfEmpty(doc.choice_style),
    font_family: nullIfEmpty(doc.font_family),
    // per-game 本文フォントサイズ (#283 補遺)。数値なので nullIfEmpty（文字列用）は使わず、
    // WASM 経由の undefined を null に倒すだけ（未指定は runtime 既定 40 にフォールバック）。
    font_size: doc.font_size ?? null,
    // 会話の描画スタイル (#283)。choice_style と同じく空文字は null に倒す。
    dialog_style: nullIfEmpty(doc.dialog_style),
    // Raycast 描画のパレット (#1287)。dialog_style と同じく空文字は null に倒す。
    raycast_palette: nullIfEmpty(doc.raycast_palette),
    // 質問役（主人公）の話者名 (#286)。choice_style と同じく空文字は null に倒す。
    protagonist: nullIfEmpty(doc.protagonist),
    // 立ち絵足元 Y 比率 (#308)。数値なので ?? null（未指定は runtime 既定 1.0）。
    character_y_ratio: doc.character_y_ratio ?? null,
    // 立ち絵の目標表示高さ比率 (#360)。数値なので ?? null（未指定は原寸 scale=1）。
    character_height_ratio: doc.character_height_ratio ?? null,
    // キャラごとの立ち絵目標表示高さ比率 override (#364)。Rust の HashMap<String, f64> は
    // tsify 経由で Map になって返るため、Record に変換する（npc.expressions と同じ変換パターン、
    // rpgProjectFromDoc.ts 参照）。未指定時は空オブジェクト（後方互換）。
    // ここを忘れると Rust 側は正しくパースされているのに wasm 経由で undefined になり、
    // テストは緑のまま本番だけ壊れる（#308 の教訓）。
    character_height_ratios: (() => {
      const m = doc.character_height_ratios as unknown as Map<string, number> | undefined
      return m && m.size > 0 ? Object.fromEntries(m) : {}
    })(),
    // 立ち絵の元絵基準スケール (#378)。数値なので ?? null（未指定は下位優先順位へフォールバック）。
    character_scale: doc.character_scale ?? null,
    character_fade_ms: doc.character_fade_ms ?? null,
    // 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間 (#684)。数値なので ?? null（未指定は runtime 既定 1400ms）。
    character_move_ms: doc.character_move_ms ?? null,
    // 背景クロスフェード・退場（終劇）フェード時間 (#407)。数値なので ?? null（未指定は runtime 既定 700＝BACKGROUND_CROSSFADE_MS）。
    background_fade_ms: doc.background_fade_ms ?? null,
    // イベント絵の表示・退場フェード時間。個別 `フェード=` が無いイベント絵で使う。
    event_image_fade_ms: doc.event_image_fade_ms ?? null,
    // イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。上で計算した defaultTransition と同じ値。
    event_image_transition: defaultTransition,
    // 下地ベタ（bgGraphics）の既定色 (#409)。文字列なので ?? null（未指定は runtime 既定の黒）。
    background_color: doc.background_color ?? null,
    // スキップ/デバッグの per-game 出し分け (#310)。boolean なので ?? null（未指定は下流で既定: skip=true / debug=false）。
    skip_enabled: doc.skip_enabled ?? null,
    debug_enabled: doc.debug_enabled ?? null,
    // 話者交代 nudge の per-game 出し分け (#382)。boolean なので ?? null（未指定は下流で既定 false＝非発火・opt-in）。
    speaker_nudge: doc.speaker_nudge ?? null,
    // オート再生の per-game 出し分け (#436)。boolean なので ?? null（未指定は下流で既定 false＝手送り）。
    auto_play: doc.auto_play ?? null,
    // SeekBar のフィル／つまみ色 (#440)。文字列なので ?? null（未指定は下流で既定の水色 #a8dadc）。
    seekbar_color: doc.seekbar_color ?? null,
    fullscreen_toggle: doc.fullscreen_toggle ?? null,
    fullscreen_toggle_color: doc.fullscreen_toggle_color ?? null,
    // 画面比率に応じた画像/テキストの左右・上下分割配置 (#442)。boolean なので ?? null
    // （未指定は下流で既定 false ＝従来の全面+オーバーレイ）。
    split_layout: doc.split_layout ?? null,
    // 文単位の厳密改頁 (#448)。boolean なので ?? null（未指定は下流で既定 false ＝従来どおり）。
    // ここを忘れると Rust 側は正しくパースされているのに wasm 経由で undefined になり、
    // テストは緑のまま本番だけ壊れる（#310/#378 と同じ事故パターン）。
    sentence_per_page: doc.sentence_per_page ?? null,
    // テクスチャの拡大縮小フィルタを nearest-neighbor にするか (#466)。boolean なので ?? null
    // （未指定は下流で既定 false ＝従来どおり linear）。ここを忘れると Rust 側は正しくパースされて
    // いるのに wasm 経由で undefined になり、テストは緑のまま本番だけ壊れる（#310/#378 と同じ事故パターン）。
    pixel_art: doc.pixel_art ?? null,
    // standalone 再生時のプレイヤーヘッダ出し方 (#519)。dialog_style と同じく空文字は null に倒す
    // （未指定は runtime 既定 "visible" にフォールバック）。
    header: nullIfEmpty(doc.header),
    // フルキャンバス画像表示モード (#530)。boolean なので ?? null（未指定は下流で既定 false ＝従来どおり
    // テキストウィンドウを隠さない）。ここを忘れると Rust 側は正しくパースされているのに wasm 経由で
    // undefined になり、テストは緑のまま本番だけ壊れる（#310/#378/#448/#466 と同じ事故パターン）。
    fullscreen_image: doc.fullscreen_image ?? null,
    // テロップ帯の予約 (#674)。boolean なので ?? null（未指定は下流で既定 false ＝本文の上に半透明で重なる）。
    // ここを忘れると Rust 側は正しくパースされているのに wasm 経由で undefined になり、
    // テストは緑のまま本番だけ壊れる（#310/#378/#448/#466/#530 と同じ事故パターン）。
    telop_reserve: doc.telop_reserve ?? null,
    // RPG 戦闘画面のレイアウト / 背景画像 (#736)。header と同じく空文字は null に倒す
    // （未指定は runtime 既定 "front"・背景なし）。ここを忘れると Rust 側は正しくパースされているのに
    // wasm 経由で undefined になり、テストは緑のまま本番だけ壊れる（#310/#378 と同じ事故パターン）。
    battle_layout: nullIfEmpty(doc.battle_layout),
    battle_background: nullIfEmpty(doc.battle_background),
    // 戦闘スプライトの表示スタイル (#737)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    sprite_style: nullIfEmpty(doc.sprite_style),
    sprite_style_base_back_edge: nullIfEmpty(doc.sprite_style_base_back_edge),
    // 戦闘ウィンドウの配色テーマ (#744)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    window_style: nullIfEmpty(doc.window_style),
    // 戦闘背景のトーン調整 (#753)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    battle_background_tone: nullIfEmpty(doc.battle_background_tone),
    // 戦闘背景の被写界深度風ぼかし (#753)。同上。
    battle_background_dof: nullIfEmpty(doc.battle_background_dof),
    // 戦闘ログの 1 文字ずつ表示 (#755)。同上。
    battle_log_typewriter: nullIfEmpty(doc.battle_log_typewriter),
    battle_presentation: nullIfEmpty(doc.battle_presentation),
    // フィールドの感情吹き出し設定 JSON のパス (#943)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    field_emotions: nullIfEmpty(doc.field_emotions),
    // フィールドメニューの使用成功の文 (#1185)。同上。
    field_menu_use_message: nullIfEmpty(doc.field_menu_use_message),
    // フィールドメニューのステータス画面の配置 (#1191)。同上。
    field_menu_status_layout: nullIfEmpty(doc.field_menu_status_layout),
    // フィールドメニューの経験値の表示 (#1186)。同上。
    field_menu_exp: nullIfEmpty(doc.field_menu_exp),
    // 戦闘のエフェクト重ね設定 JSON のパス (#941)。同上。
    battle_effects: nullIfEmpty(doc.battle_effects),
    // 戦闘の奥行き (#747)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    battle_horizon: nullIfEmpty(doc.battle_horizon),
    battle_perspective: nullIfEmpty(doc.battle_perspective),
    battle_foreground: nullIfEmpty(doc.battle_foreground),
    // 戦闘の ATB (#205)。同上。
    battle_atb: nullIfEmpty(doc.battle_atb),
    battle_atb_mode: nullIfEmpty(doc.battle_atb_mode),
    // 敵の見えないグリッドと窓との重なり許容量 (#839)。同上。ここの列挙漏れで wasm 経由だけ undefined になる事故に注意。
    battle_enemy_grid: nullIfEmpty(doc.battle_enemy_grid),
    battle_enemy_window_overlap: nullIfEmpty(doc.battle_enemy_window_overlap),
    battle_enemy_grid_align: nullIfEmpty(doc.battle_enemy_grid_align),
    battle_enemy_grid_extent: nullIfEmpty(doc.battle_enemy_grid_extent),
    battle_enemy_window_overlap_bottom: nullIfEmpty(doc.battle_enemy_window_overlap_bottom),
    battle_party_layout: nullIfEmpty(doc.battle_party_layout),
    battle_text_overflow: nullIfEmpty(doc.battle_text_overflow),
    // 内部トレースログ (#1197)。同上。
    trace: nullIfEmpty(doc.trace),
    battle_atb_switch: nullIfEmpty(doc.battle_atb_switch),
    battle_target_cursor: nullIfEmpty(doc.battle_target_cursor),
    battle_weak_threshold: nullIfEmpty(doc.battle_weak_threshold),
    // 一枚絵フィールドの会話窓の文字サイズ・高さ・話者名の見せ方 (#1184)。同上。
    dialog_font_size: nullIfEmpty(doc.dialog_font_size),
    dialog_window_height: nullIfEmpty(doc.dialog_window_height),
    dialog_name_style: nullIfEmpty(doc.dialog_name_style),
    // 戦闘コマンド窓の配置と表示名 (#204)。同上。
    battle_command_layout: nullIfEmpty(doc.battle_command_layout),
    battle_command_labels: nullIfEmpty(doc.battle_command_labels),
    battle_commands: nullIfEmpty(doc.battle_commands),
    battle_transition: nullIfEmpty(doc.battle_transition),
    battle_motion: nullIfEmpty(doc.battle_motion),
    battle_enemy_list: nullIfEmpty(doc.battle_enemy_list),
    chapters: doc.chapters.map((chapter) => ({
      ...chapter,
      default_bgm: chapter.default_bgm ?? null,
      scenes: chapter.scenes.map((scene) => ({
        ...scene,
        events: normalizeEvents(scene.events, defaultTransition),
      })),
    })),
  }
}

export async function parseMarkdown(markdown: string): Promise<EventDocument> {
  await ensureInit()
  const raw = parse_markdown(markdown) as EventDocument
  return normalizeDocument(raw)
}

// emit_markdown は将来のエディタ→Markdown変換に使用
export async function emitMarkdown(document: EventDocument): Promise<string> {
  await ensureInit()
  return emit_markdown(document)
}
