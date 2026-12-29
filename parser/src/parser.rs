use crate::master::try_parse_master_data_block;
use crate::models::*;

/// Parse a name-name Markdown document into a Document struct.
pub fn parse(input: &str) -> Document {
    parse_with_line_base(input, 0, &mut Speaker::default())
}

/// `parse` の本体。`line_base` は警告に出す行番号へ足すオフセット（#1001）。
/// `[条件:]` ブロックの中身は擬似ドキュメントに包んで再帰 parse するため、そのままだと警告の
/// 行番号が擬似ドキュメント基準になる。呼び出し側が「擬似ドキュメントの n 行目 = 元ファイルの
/// n + line_base 行目」になる値（負になりうる）を渡して、元ファイルの行番号に直す。
///
/// `speaker` は本文の話し手（[`Speaker`]）。最初の `## ` には呼び出し元の値を引き継ぎ（`[条件:]` の
/// 中身を読むとき）、読み終えた時点の話し手を書き戻す。
fn parse_with_line_base(input: &str, line_base: i64, speaker: &mut Speaker) -> Document {
    let lines: Vec<&str> = input.lines().collect();
    let len = lines.len();
    let mut pos = 0;

    // Parse YAML front matter
    let mut engine = String::from("name-name");
    let mut chapter_number: u32 = 1;
    let mut chapter_title = String::new();
    let mut hidden = false;
    let mut default_bgm: Option<String> = None;
    let mut aspect_ratio = String::from("16:9");
    let mut choice_style: Option<String> = None;
    let mut font_family: Option<String> = None;
    let mut font_size: Option<u32> = None;
    let mut dialog_style: Option<String> = None;
    let mut raycast_palette: Option<String> = None;
    let mut protagonist: Option<String> = None;
    let mut character_y_ratio: Option<f64> = None;
    let mut character_height_ratio: Option<f64> = None;
    let mut character_height_ratios: std::collections::HashMap<String, f64> =
        std::collections::HashMap::new();
    let mut character_scale: Option<f64> = None;
    let mut character_fade_ms: Option<u32> = None;
    let mut character_move_ms: Option<u32> = None;
    let mut background_fade_ms: Option<u32> = None;
    let mut event_image_fade_ms: Option<u32> = None;
    let mut event_image_transition = EventImageTransition::Fade;
    let mut background_color: Option<String> = None;
    let mut skip_enabled: Option<bool> = None;
    let mut debug_enabled: Option<bool> = None;
    let mut speaker_nudge: Option<bool> = None;
    let mut auto_play: Option<bool> = None;
    let mut seekbar_color: Option<String> = None;
    let mut fullscreen_toggle: Option<bool> = None;
    let mut fullscreen_toggle_color: Option<String> = None;
    let mut split_layout: Option<bool> = None;
    let mut sentence_per_page: Option<bool> = None;
    let mut pixel_art: Option<bool> = None;
    let mut header: Option<String> = None;
    let mut fullscreen_image: Option<bool> = None;
    let mut telop_reserve: Option<bool> = None;
    let mut battle_layout: Option<String> = None;
    let mut battle_background: Option<String> = None;
    let mut sprite_style: Option<String> = None;
    let mut sprite_style_base_back_edge: Option<String> = None;
    let mut window_style: Option<String> = None;
    let mut battle_background_tone: Option<String> = None;
    let mut battle_background_dof: Option<String> = None;
    let mut battle_log_typewriter: Option<String> = None;
    let mut battle_presentation: Option<String> = None;
    let mut battle_horizon: Option<String> = None;
    let mut battle_perspective: Option<String> = None;
    let mut battle_foreground: Option<String> = None;
    let mut battle_atb: Option<String> = None;
    let mut battle_atb_mode: Option<String> = None;
    let mut battle_command_layout: Option<String> = None;
    let mut battle_command_labels: Option<String> = None;
    let mut battle_commands: Option<String> = None;
    let mut battle_transition: Option<String> = None;
    let mut battle_motion: Option<String> = None;
    let mut battle_enemy_list: Option<String> = None;
    let mut field_emotions: Option<String> = None;
    let mut battle_effects: Option<String> = None;
    let mut battle_enemy_grid: Option<String> = None;
    let mut battle_enemy_window_overlap: Option<String> = None;
    let mut battle_enemy_grid_align: Option<String> = None;
    let mut field_menu_use_message: Option<String> = None;
    let mut field_menu_status_layout: Option<String> = None;
    let mut field_menu_exp: Option<String> = None;
    let mut battle_enemy_grid_extent: Option<String> = None;
    let mut battle_enemy_window_overlap_bottom: Option<String> = None;
    let mut battle_party_layout: Option<String> = None;
    let mut battle_text_overflow: Option<String> = None;
    let mut trace: Option<String> = None;
    let mut battle_atb_switch: Option<String> = None;
    let mut battle_target_cursor: Option<String> = None;
    let mut battle_weak_threshold: Option<String> = None;
    let mut dialog_font_size: Option<String> = None;
    let mut dialog_window_height: Option<String> = None;
    let mut dialog_name_style: Option<String> = None;

    if pos < len && lines[pos].trim() == "---" {
        pos += 1;
        while pos < len && lines[pos].trim() != "---" {
            let line = lines[pos].trim();
            if let Some(val) = line.strip_prefix("engine:") {
                engine = val.trim().to_string();
            } else if let Some(val) = line.strip_prefix("chapter:") {
                chapter_number = val.trim().parse().unwrap_or(1);
            } else if let Some(val) = line.strip_prefix("title:") {
                chapter_title = unquote(val.trim());
            } else if let Some(val) = line.strip_prefix("hidden:") {
                hidden = val.trim() == "true";
            } else if let Some(val) = line.strip_prefix("default_bgm:") {
                let v = val.trim().to_string();
                if !v.is_empty() {
                    default_bgm = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("aspect_ratio:") {
                let v = unquote(val.trim());
                // "auto" (#442): 固定比率にロックしない fluid モード。runtime 側（NovelPlayer）が
                // 実ビューポートの向きから '16:9'/'9:16' を都度選ぶ。既存 3 値と対等に受理する。
                if v == "16:9" || v == "4:3" || v == "9:16" || v == "auto" {
                    aspect_ratio = v;
                }
            } else if let Some(val) = line.strip_prefix("choice_style:") {
                let v = unquote(val.trim());
                if !v.is_empty() {
                    choice_style = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("font_family:") {
                // per-game デフォルトフォント (#147)。
                // 値は CSS の font-family を生で透過させる。空なら None のままにする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    font_family = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("font_size:") {
                // per-game 本文フォントサイズ (#283 補遺)。数値のみ受ける。
                // 空・非数値は None のまま（runtime 既定 40 にフォールバック）。
                font_size = unquote(val.trim()).parse::<u32>().ok();
            } else if let Some(val) = line.strip_prefix("dialog_style:") {
                // 会話の描画スタイル (#283)。`adv` / `novel` の対等 2 択。
                // 値は parser ではバリデーションせず生文字列で透過する（choice_style と同じ流儀。
                // runtime 側で未知値は adv にフォールバックする）。空なら None のまま。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    dialog_style = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("raycast_palette:") {
                // Raycast 描画のパレット (#1287)。`gb` / `fc` の 2 択。
                // 値は parser ではバリデーションせず生文字列で透過する（dialog_style と同じ流儀。
                // runtime 側で未知値は警告して無視し、従来描画にフォールバックする）。空なら None のまま。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    raycast_palette = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("protagonist:") {
                // 質問役（主人公）の話者名 (#286)。novel スタイルの左右配置に使う。
                // 値はバリデーションせず生文字列で透過する（dialog_style と同じ流儀）。空なら None のまま。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    protagonist = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("character_y_ratio:") {
                // 立ち絵の足元アンカー Y 比率 (#308)。数値のみ受ける（font_size と同じ流儀だが比率なので f64）。
                // 空・非数値は None のまま（runtime 既定 1.0 にフォールバック）。
                // 範囲クランプは runtime 側（CharacterLayer）で行う（parser は生の数値を透過）。
                character_y_ratio = unquote(val.trim()).parse::<f64>().ok();
            } else if let Some(val) = line.strip_prefix("character_height_ratio:") {
                // 立ち絵の目標表示高さ比率 (#360)。数値のみ受ける（character_y_ratio と同じ流儀）。
                // 空・非数値は None のまま（runtime 側で原寸にフォールバック）。
                // 範囲クランプは runtime 側（CharacterLayer）で行う（parser は生の数値を透過）。
                character_height_ratio = unquote(val.trim()).parse::<f64>().ok();
            } else if let Some(val) = line.strip_prefix("character_height_ratios:") {
                // キャラごとの立ち絵目標表示高さ比率 override (#364)。
                // "theo:0.65,hue:0.68" 形式（expressions= と同じカンマ区切り key:value）。
                // 不正な値・空key・空valueは無視してスキップする（expressions= と同じ流儀）。
                for pair in unquote(val.trim()).split(',') {
                    if let Some((key, ratio)) = pair.split_once(':') {
                        let k = key.trim().to_string();
                        if let Ok(v) = ratio.trim().parse::<f64>() {
                            if !k.is_empty() {
                                character_height_ratios.insert(k, v);
                            }
                        }
                    }
                }
            } else if let Some(val) = line.strip_prefix("character_scale:") {
                // 立ち絵の元絵基準スケール (#378)。数値のみ受ける（character_height_ratio と同じ流儀）。
                // character_height_ratio(#360) が画面基準（表示高さ = 値 × screenHeight）で元絵の縦px
                // を割り消して身長差を潰すのに対し、こちらは元絵基準（sprite.scale = 値）で
                // 表示px = 値 × textureHeight となり、元絵に焼き込んだ身長差をそのまま出す。
                // 空・非数値は None のまま（runtime 側で下位優先順位へフォールバック）。
                // 範囲クランプは runtime 側（CharacterLayer）で行う（parser は生の数値を透過）。
                character_scale = unquote(val.trim()).parse::<f64>().ok();
            } else if let Some(val) = line.strip_prefix("character_fade_ms:") {
                // 立ち絵の新規表示・退場フェード時間（ms）。数値のみ受ける。
                // 空・非数値は None のまま（runtime 既定 700ms にフォールバック）。
                character_fade_ms = unquote(val.trim()).parse::<u32>().ok();
            } else if let Some(val) = line.strip_prefix("character_move_ms:") {
                // 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間（ms） (#684)。
                // character_fade_ms と同じ流儀・u32。空・非数値は None のまま（runtime 既定 1400ms にフォールバック）。
                character_move_ms = unquote(val.trim()).parse::<u32>().ok();
            } else if let Some(val) = line.strip_prefix("background_fade_ms:") {
                // 背景クロスフェード・退場（終劇）フェード時間（ms）。character_fade_ms と同じ流儀・u32。
                // 空・非数値は None のまま（runtime 既定 700ms＝BACKGROUND_CROSSFADE_MS にフォールバック）。
                background_fade_ms = unquote(val.trim()).parse::<u32>().ok();
            } else if let Some(val) = line.strip_prefix("event_image_fade_ms:") {
                // イベント絵の表示・退場フェード時間（ms）。character/background と同じ流儀・u32。
                // 個別ディレクティブの `フェード=` が優先し、未指定時に runtime がこの値を使う。
                event_image_fade_ms = unquote(val.trim()).parse::<u32>().ok();
            } else if let Some(val) = line.strip_prefix("event_image_transition:") {
                // イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。`[イベント絵:]` タグに
                // `遷移=` が明示されていない場合に使われる。値は `遷移`/`transition` kv と同じ
                // 英語トークン固定 `fade`/`pixelate`（大小無視）、不正値・未指定は既定 `Fade` に
                // フォールバックする（normalize_event_image_transition を tag 解析と共有）。
                event_image_transition = normalize_event_image_transition(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("background_color:") {
                // 下地ベタ（bgGraphics）の既定色 (#409)。font_family と同じ流儀で文字列を生透過。
                // 空なら None のまま（runtime で既定の黒にフォールバック）。色解決は runtime 側。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    background_color = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("skip_enabled:") {
                // Skip(S) ボタンを再生 UI に出すか (#310)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 true ＝出す＝後方互換）。
                skip_enabled = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("debug_enabled:") {
                // デバッグ HUD（D ボタン）を /play に出すか (#310)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 false ＝出さない＝本番非表示）。
                debug_enabled = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("speaker_nudge:") {
                // 話者交代 nudge（ぴょこ）を novel で発火させるか (#382)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 false ＝非発火＝nudge は opt-in）。
                // 標準はポーズ差し替え（#337）が話者合図を担うため nudge は不要。欲しい作品だけ true で opt-in する。
                speaker_nudge = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("auto_play:") {
                // オート再生を最初からONにするか (#436)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 false ＝手送り）。
                auto_play = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("seekbar_color:") {
                // SeekBar のフィル／つまみ色 (#440)。background_color と同じ流儀で文字列を生透過。
                // 空なら None のまま（runtime で既定の水色 #a8dadc にフォールバック）。色解決は runtime 側。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    seekbar_color = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("fullscreen_toggle_color:") {
                // 全画面トグルの塗り色。seekbar_color と同じ流儀で文字列を生透過、空は None（runtime で既定の金）。
                // 先に `fullscreen_toggle_color:` を判定する（`fullscreen_toggle:` は後ろに `_color` を含まないため衝突しないが順序を明示）。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    fullscreen_toggle_color = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("fullscreen_toggle:") {
                // 全画面トグルの表示/非表示。`true` / `false` のみ受ける（parse_bool_kv）。空・不正値は None（表示）。
                fullscreen_toggle = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("split_layout:") {
                // 画面比率に応じた画像/テキストの左右・上下分割配置 (#442)。`true` / `false` のみ受ける
                // （parse_bool_kv）。空・不正値は None のまま（runtime 既定 false ＝従来の全面+オーバーレイ）。
                split_layout = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("sentence_per_page:") {
                // 文単位の厳密改頁 (#448)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 false ＝従来どおり複数文が1ページに同居しうる）。
                sentence_per_page = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("pixel_art:") {
                // テクスチャの拡大縮小フィルタを nearest-neighbor にするか (#466)。`true` / `false` のみ
                // 受ける（parse_bool_kv）。空・不正値は None のまま（runtime 既定 false ＝従来どおり linear）。
                pixel_art = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("header:") {
                // standalone 再生時のプレイヤーヘッダ出し方 (#519)。`visible`/`hidden`/`collapsed` の
                // 3択想定だが、値は parser ではバリデーションせず生文字列で透過する（dialog_style /
                // choice_style と同じ流儀。runtime 側で未知値・空文字は visible にフォールバックする）。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    header = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("fullscreen_image:") {
                // フルキャンバス画像表示モード (#530)。`true` / `false` のみ受ける（parse_bool_kv）。
                // 空・不正値は None のまま（runtime 既定 false ＝従来どおりテキストウィンドウを隠さない）。
                fullscreen_image = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("telop_reserve:") {
                // テロップ帯の予約 (#674)。`true` / `false` のみ受ける。空・不正値は None
                // （runtime 既定 false ＝本文の上にテロップが半透明で重なる、後方互換）。
                telop_reserve = parse_bool_kv(&unquote(val.trim()));
            } else if let Some(val) = line.strip_prefix("battle_layout:") {
                // RPG 戦闘画面のレイアウト (#736)。`front` / `side` の2択想定だが、値は parser では
                // バリデーションせず生文字列で透過する（header / dialog_style と同じ流儀）。
                // runtime 側で未知値・空文字は front にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_layout = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_background:") {
                // RPG 戦闘画面の背景画像パス (#736)。空は None（従来どおり半透明黒で暗くする）。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_background = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("sprite_style:") {
                // RPG 戦闘スプライトの表示スタイル (#737)。`none` / `acrylic` の2択想定だが、値は parser では
                // バリデーションせず生文字列で透過する（battle_layout と同じ流儀）。
                // runtime 側で未知値・空文字は none にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    sprite_style = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("sprite_style_base_back_edge:") {
                // アクスタの台座の丸の奥側の縁 (#1187)。`same` / `thin`。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    sprite_style_base_back_edge = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("window_style:") {
                // RPG 戦闘画面のウィンドウ配色テーマ (#744)。`dark` / `ff-blue` の2択想定だが、値は parser では
                // バリデーションせず生文字列で透過する（sprite_style と同じ流儀）。
                // runtime 側で未知値・空文字は dark にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    window_style = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_background_tone:") {
                // RPG 戦闘背景のトーン調整 (#753)。`on` / `off` の2択想定だが、値は parser では
                // バリデーションせず生文字列で透過する（window_style と同じ流儀）。
                // runtime 側で未知値・空文字は on にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_background_tone = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_background_dof:") {
                // RPG 戦闘背景の被写界深度風ぼかし (#753)。`on` / `off` の2択想定。値は parser では
                // バリデーションせず生文字列で透過し、runtime 側で未知値・空文字は off にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_background_dof = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_log_typewriter:") {
                // RPG 戦闘ログの 1 文字ずつ表示 (#755)。`on` / `off` の2択想定。値は parser では
                // バリデーションせず生文字列で透過し、runtime 側で未知値・空文字は off にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_log_typewriter = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_presentation:") {
                // RPG 戦闘の演出方式 (#745)。`dq`（既定）/ `ff`。値は parser ではバリデーションせず生文字列で透過し、
                // runtime 側で未知値・空文字は dq にフォールバックする。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_presentation = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_horizon:") {
                // RPG 戦闘画面の地平線の高さ (#747)。画面高さに対する比。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_horizon = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_perspective:") {
                // RPG 戦闘画面の遠近の強さ (#747)。0.0〜1.0。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_perspective = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_command_layout:") {
                // RPG 戦闘のコマンド窓の配置 (#204)。grid / cross。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_command_layout = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_command_labels:") {
                // RPG 戦闘のコマンド表示名の上書き (#204)。`attack=斬る, spell=魔石` 形式。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_command_labels = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_commands:") {
                // RPG 戦闘のコマンドの構成と順序 (#873)。`skill, spell, item, escape` 形式。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_commands = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_transition:") {
                // RPG 戦闘の開始・終了の画面遷移 (#830)。none / ff / ff-mosaic。値は生文字列で透過し、runtime 側で未知値は none に倒す。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_transition = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_motion:") {
                // RPG 戦闘モーションのプリセット (#956)。default / snappy。値は生文字列で透過し、runtime 側で未知値は default に倒す。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_motion = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_list:") {
                // RPG 戦闘の敵名ウィンドウ (#954)。window のとき有効。値は生文字列で透過し、runtime 側で未知値は無効に倒す。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_list = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("field_emotions:") {
                // フィールドの感情吹き出し設定 JSON のパス (#943)。assets 相対パスを生文字列で透過し、
                // 読み込み・検証・不正値の警告は frontend 側で行う（`battle_background` と同じ流儀）。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    field_emotions = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_effects:") {
                // 戦闘のエフェクト重ね設定 JSON のパス (#941)。assets 相対パスを生文字列で透過し、
                // 読み込み・検証・不正値の警告は frontend 側で行う（`field_emotions` と同じ流儀）。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_effects = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_window_overlap:") {
                // 敵の絵とメッセージ窓の重なり許容量 (#838 / #839)。0〜0.5。値は生文字列で透過し、runtime 側で丸める。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_window_overlap = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_grid_extent:") {
                // (#1178) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_grid_extent = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_window_overlap_bottom:") {
                // (#1178) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_window_overlap_bottom = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("dialog_font_size:") {
                // (#1184) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    dialog_font_size = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("dialog_window_height:") {
                // (#1184) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    dialog_window_height = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("dialog_name_style:") {
                // (#1184) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    dialog_name_style = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_party_layout:") {
                // (#1178) 値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_party_layout = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_text_overflow:") {
                // 戦闘の窓で入り切らない文字の扱い (#1183)。ellipsis / scroll。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_text_overflow = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("trace:") {
                // 内部トレースログ (#1197)。on / off。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    trace = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_atb_switch:") {
                // ATB で満タンの味方が複数いるとき、タップで入力キャラを切り替える (#1195)。on / off。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_atb_switch = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_target_cursor:") {
                // 戦闘の対象選択・番の印の出し方 (#1189)。off / ff。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_target_cursor = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_weak_threshold:") {
                // 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。0〜1 の数値。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_weak_threshold = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("field_menu_use_message:") {
                // フィールドメニューの使用成功の文 (#1185)。on / off。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    field_menu_use_message = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("field_menu_status_layout:") {
                // フィールドメニューのステータス画面の配置 (#1191)。line / ff。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    field_menu_status_layout = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("field_menu_exp:") {
                // フィールドメニューの経験値の表示 (#1186)。on / off。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    field_menu_exp = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_grid_align:") {
                // 敵グリッドの縦位置 (#1178)。center / bottom。値は生文字列で透過し、runtime 側で検証する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_grid_align = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_enemy_grid:") {
                // 敵の見えないグリッド (#839)。`列数x行数`。値は生文字列で透過し、runtime 側で丸める。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_enemy_grid = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_atb_mode:") {
                // RPG 戦闘の ATB 進行方式 (#205)。wait / active。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_atb_mode = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_atb:") {
                // RPG 戦闘の ATB 方式の有効化 (#205)。on / off。値は生文字列で透過する。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_atb = Some(v);
                }
            } else if let Some(val) = line.strip_prefix("battle_foreground:") {
                // RPG 戦闘画面の前景レイヤー画像パス (#747)。
                let v = unquote(val.trim());
                if !v.is_empty() {
                    battle_foreground = Some(v);
                }
            }
            pos += 1;
        }
        if pos < len {
            pos += 1; // skip closing ---
        }
    }

    // Skip blank lines after front matter
    while pos < len && lines[pos].trim().is_empty() {
        pos += 1;
    }

    // Parse scenes
    let mut scenes: Vec<Scene> = Vec::new();
    let mut current_scene: Option<Scene> = None;
    let mut current_events: Vec<Event> = Vec::new();

    // 本文の話し手。呼び出し元から引き継いだ値は、最初の `## ` 見出しで失わない。
    let mut inherited = Some(std::mem::take(speaker));
    // 行ごとの「markdown の書き込みの中か」。話し手がいない行は本文にしない
    let notes = markdown_note_lines(&lines);
    // per-line voice (#144): [ボイス: path] で次の Dialog/Narration に注入する
    let mut pending_voice_path: Option<String> = None;
    // per-line font (#147): [フォント: family] で次の Dialog/Narration に注入する。
    // [フォント解除] で None にクリアされる（base に戻る）。
    let mut pending_font_family: Option<String> = None;
    // per-line bubble (#698): [吹き出し: 種別] で次の Dialog/Narration に注入する。
    let mut pending_bubble_style: Option<String> = None;
    // `[フィールドマップ]` の**直前**に書かれた `[エンカウント率:]` `[エンカウント群:]` (#1100)。
    // 次の行が `[フィールドマップ …]` のときだけここに溜め、その FieldMap に入れる。
    let mut pending_field_encounter_rate: Option<u32> = None;
    let mut pending_field_encounter_groups: Option<Vec<String>> = None;

    while pos < len {
        let line = lines[pos];
        let trimmed = line.trim();

        // Scene heading: ## 1-1: 教室の朝
        if let Some(rest) = trimmed.strip_prefix("## ") {
            // Save previous scene
            if let Some(mut scene) = current_scene.take() {
                scene.events = std::mem::take(&mut current_events);
                scenes.push(scene);
            }
            // 場面の冒頭はナレーションから始まる
            *speaker = inherited.take().unwrap_or_default();
            // `[吹き出し:]` は「直後の本文」だけに掛かる。シーンをまたいで前の
            // 指定が漏れると、台本の離れた台詞が意図せず置換されるため必ず破棄する。
            pending_bubble_style = None;
            if let Some(colon_pos) = rest.find(':') {
                let id = rest[..colon_pos].trim().to_string();
                let title_raw = rest[colon_pos + 1..].trim().to_string();
                let (title, view) = parse_scene_title_and_view(&title_raw);
                current_scene = Some(Scene {
                    id,
                    title,
                    view,
                    events: Vec::new(),
                });
            } else if let Some(colon_pos) = rest.find('：') {
                let id = rest[..colon_pos].trim().to_string();
                let title_raw = rest[colon_pos + '：'.len_utf8()..].trim().to_string();
                let (title, view) = parse_scene_title_and_view(&title_raw);
                current_scene = Some(Scene {
                    id,
                    title,
                    view,
                    events: Vec::new(),
                });
            }
            pos += 1;
            continue;
        }

        // Empty line: ends current dialog accumulation
        if trimmed.is_empty() {
            pos += 1;
            continue;
        }

        // per-line bubble (#698): `[吹き出し: 種別]` は次の Dialog/Narration にだけ注入する。
        // 無効な種別も「指定」として消費し、先行する有効指定を残さない。これにより
        // `[吹き出し: 叫び]` → `[吹き出し: 未定義]` → 台詞 が叫びのままになる漏洩を防ぐ。
        if let Some(content) = trimmed
            .strip_prefix('[')
            .and_then(|s| s.strip_suffix(']'))
            .and_then(|s| s.strip_prefix("吹き出し:"))
        {
            let style = content.trim();
            pending_bubble_style =
                matches!(style, "通常" | "静か" | "叫び" | "内心" | "ナレーション")
                    .then(|| style.to_string());
            pos += 1;
            continue;
        }

        // 吹き出しの後に本文以外のディレクティブが来たら、直後本文という契約を満たさない。
        // 各ディレクティブ分岐で個別に消し忘れないよう、括弧ディレクティブの共通入口で破棄する。
        if trimmed.starts_with('[') {
            pending_bubble_style = None;
        }

        // 本文の単独 `---` 行 = 手動改頁マーカー (#292 Phase 2)。
        // frontmatter の `---` は先頭ブロックで処理済み（pos がそこを越えてここに来る）なので、
        // ここに到達する単独 `---` は本文中のものだけ＝改頁センチネルとして扱う。
        // `speaker` は維持する（`---` を挟んでも同一話者が続けば継続行として扱い、
        // 話者名は再掲しない＝1 つのセリフを 2 ページに割る意味論）。
        if trimmed == "---" {
            pending_bubble_style = None;
            current_events.push(Event::PageBreak);
            pos += 1;
            continue;
        }

        // RPG Map block: [マップ WxH タイル=N] ... [/マップ]
        if let Some(header) = trimmed.strip_prefix("[マップ") {
            if header.ends_with(']') {
                let header_inner = header.trim_end_matches(']').trim();
                if let Some(map_data) = parse_map_header(header_inner) {
                    let (width, height, tile_size) = map_data;
                    pos += 1;
                    let mut raw_rows: Vec<&str> = Vec::with_capacity(height as usize);
                    let mut close_found = false;
                    while pos < len {
                        let l = lines[pos].trim();
                        if l == "[/マップ]" {
                            close_found = true;
                            break;
                        }
                        // `[/マップ]` 欠落ガード: 行頭が `[` で始まり、[/マップ] でもない行が来たら
                        // 別ブロックが突入したと判断してループ中断。`pos` はそのまま次のブロック
                        // 処理に回す（break しなければ別ブロックがマップ行として消費されてしまう）。
                        if l.starts_with('[') {
                            emit_map_close_missing_warning(width, height, raw_rows.len());
                            break;
                        }
                        raw_rows.push(lines[pos]);
                        pos += 1;
                    }
                    if close_found && pos < len {
                        pos += 1; // skip [/マップ]
                    }

                    // Warn if declared dimensions don't match actual data.
                    // Behavior: keep tolerant (pad missing rows with zeros,
                    // truncate extras; short rows are already zero-padded by
                    // parse_tile_row, long rows are truncated). Do not panic.
                    let actual_rows = raw_rows.len() as u32;
                    let any_row_width_mismatch =
                        raw_rows.iter().any(|r| r.chars().count() as u32 != width);
                    if actual_rows != height || any_row_width_mismatch {
                        emit_map_dimension_warning(width, height, &raw_rows);
                    }

                    let mut tiles: Vec<Vec<u8>> = raw_rows
                        .iter()
                        .map(|row_line| parse_tile_row(row_line, width as usize))
                        .collect();
                    // Pad if short rows (should already be handled, but ensure count)
                    while tiles.len() < height as usize {
                        tiles.push(vec![0u8; width as usize]);
                    }
                    tiles.truncate(height as usize);
                    current_events.push(Event::RpgMap(RpgMapData {
                        width,
                        height,
                        tile_size,
                        tiles,
                        wall_heights: None,
                        floor_heights: None,
                        ceiling_heights: None,
                        encounter_rate: None,
                        encounter_groups: None,
                    }));
                    continue;
                }
            }
        }

        // 一枚絵フィールドの地図 (#1100): [フィールドマップ 背景=… マスク=… 前面=… 戦闘背景=…]
        // 不正（必須欠落・値が空・未知の属性）は行番号つき警告でその行だけ捨てる。場面に1つ。
        if let Some(rest) = trimmed.strip_prefix("[フィールドマップ") {
            if rest.starts_with(|c: char| c.is_whitespace() || c == ']') && rest.ends_with(']') {
                let line_no = pos as i64 + 1 + line_base;
                let rate = pending_field_encounter_rate.take();
                let groups = pending_field_encounter_groups.take();
                if current_events
                    .iter()
                    .any(|e| matches!(e, Event::FieldMap(_)))
                {
                    emit_warning(&format!(
                        "[name-name-parser] warning: {line_no} 行目の [フィールドマップ] は場面に1つのため読み捨てた: {}",
                        truncate_for_warning(trimmed)
                    ));
                } else if let Some(mut fm) =
                    parse_field_map_line(rest.trim_end_matches(']').trim(), line_no, trimmed)
                {
                    fm.encounter_rate = rate;
                    fm.encounter_groups = groups;
                    current_events.push(Event::FieldMap(fm));
                }
                pos += 1;
                continue;
            }
        }

        // 一枚絵フィールドへ入る命令 (#1100): [フィールド: 場面ID @x,y 向き=左]
        // 不正は行番号つき警告でその行だけ捨てる（行番号が要るので parse_directive ではなくここで扱う）。
        if let Some(rest) = trimmed
            .strip_prefix("[フィールド:")
            .and_then(|r| r.strip_suffix(']'))
        {
            if let Some(ev) = parse_field_directive(rest, pos as i64 + 1 + line_base, trimmed) {
                current_events.push(ev);
            }
            pos += 1;
            continue;
        }

        // 一枚絵フィールドの頭を持つのに上の分岐で読めなかった行 (#1100)。黙って捨てず行番号つきで警告する。
        // 閉じ `]` なし、または型の取り違え（`[フィールド]` `[フィールド 寺町]` `[フィールドマップ: x]` など）。
        // 正しい `[フィールド終了]` は下の event_only_command が専用警告を出すので除く。
        if trimmed != "[フィールド終了]"
            && matches!(
                directive_head_name(trimmed),
                "フィールドマップ" | "フィールド" | "フィールド終了"
            )
        {
            let why = if trimmed.ends_with(']') {
                "書式が違うため(書式: [フィールドマップ 背景=… マスク=…] / [フィールド: 場面ID …] / [イベント] 内の [フィールド終了])"
            } else {
                "閉じ括弧 ] がないため"
            };
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は{why}読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(trimmed)
            ));
            pos += 1;
            continue;
        }

        // 一枚絵フィールドの場面の中身 (#1102): N4 [端 …] / N5 [ワープ 名前 → …] / N7 [揺れ: …] / N8 [窓の景色: …]
        // 不正は行番号つき警告でその行だけ捨てる（後続の行は読む）。
        {
            let line_no = pos as i64 + 1 + line_base;
            let type2 = |head: &str| {
                trimmed
                    .strip_prefix(head)
                    .filter(|r| r.starts_with(char::is_whitespace) && r.ends_with(']'))
                    .map(|r| r.strip_suffix(']').unwrap_or(r))
            };
            let type1 = |head: &str| trimmed.strip_prefix(head).and_then(|r| r.strip_suffix(']'));
            let parsed: Option<Option<Event>> = if let Some(inner) = type2("[端") {
                Some(parse_field_edge(inner, line_no, trimmed))
            } else if let Some(inner) = type2("[ワープ") {
                Some(parse_field_warp(inner, line_no, trimmed))
            } else if let Some(inner) = type1("[揺れ:") {
                Some(parse_field_shake(inner, line_no, trimmed))
            } else {
                type1("[窓の景色:").map(|inner| parse_field_scroll(inner, line_no, trimmed))
            };
            if let Some(ev) = parsed {
                if let Some(ev) = ev {
                    current_events.push(ev);
                }
                pos += 1;
                continue;
            }
        }

        // N4/N5/N7/N8 の頭を持つのに上で読めなかった行 (#1102)。黙って捨てず行番号つきで警告する。
        // 閉じ `]` なし、または型の取り違え（`[端: x]` `[揺れ 縦=6]` `[ワープ]` など）。
        // 正しい `[ワープ: 名前]`（イベント専用）は下の event_only_command が専用警告を出すので除く。
        {
            let head = directive_head_name(trimmed);
            let fmt = match head {
                "端" => Some("[端 方向 範囲=a..b → 場面ID]"),
                "ワープ" => {
                    Some("[ワープ 名前 → 場面ID @x,y …] / [イベント] 内の [ワープ: 名前]")
                }
                "揺れ" => Some("[揺れ: 縦=…, 周期=…]"),
                "窓の景色" => Some("[窓の景色: path, 速度=…, y=…]"),
                _ => None,
            };
            if let Some(fmt) = fmt {
                if !(head == "ワープ" && trimmed.starts_with("[ワープ:") && trimmed.ends_with(']'))
                {
                    let why = if trimmed.ends_with(']') {
                        format!("書式が違うため(書式: {fmt})")
                    } else {
                        "閉じ括弧 ] がないため".to_string()
                    };
                    emit_warning(&format!(
                        "[name-name-parser] warning: {} 行目は{why}読み捨てた: {}",
                        pos as i64 + 1 + line_base,
                        truncate_for_warning(trimmed)
                    ));
                    pos += 1;
                    continue;
                }
            }
        }

        // 一枚絵フィールドの作品設定 (#1104): N9 [補助通行 …] / N10 [フィールド設定 …] / N11 [歩行絵 主人公|同行者 …] / N12 [人物の形態 …]
        // どれも型2（`[頭 キー=値 …]`）。不正・書式違い・閉じ `]` なしは行番号つき警告でその行だけ捨てる（後続の行は読む）。
        {
            let head = directive_head_name(trimmed);
            let fmt = match head {
                "補助通行" => Some("[補助通行 条件=a,b …]"),
                "フィールド設定" => Some("[フィールド設定 速度=… …]"),
                "歩行絵" => Some("[歩行絵 主人公|同行者 人物=… …]"),
                "人物の形態" => Some("[人物の形態 目録=… 素材=… 刀素材=…]"),
                _ => None,
            };
            if let Some(fmt) = fmt {
                let line_no = pos as i64 + 1 + line_base;
                let inner = trimmed
                    .strip_prefix('[')
                    .and_then(|r| r.strip_prefix(head))
                    .filter(|r| r.starts_with(char::is_whitespace) && r.ends_with(']'))
                    .map(|r| r.strip_suffix(']').unwrap_or(r));
                match inner {
                    Some(inner) => {
                        let ev = match head {
                            "補助通行" => parse_field_assist(inner, line_no, trimmed),
                            "フィールド設定" => {
                                parse_field_settings(inner, line_no, trimmed)
                            }
                            "歩行絵" => parse_field_walk_sprite(inner, line_no, trimmed),
                            _ => parse_character_forms(inner, line_no, trimmed),
                        };
                        if let Some(ev) = ev {
                            current_events.push(ev);
                        }
                    }
                    None => {
                        let why = if trimmed.ends_with(']') {
                            format!("書式が違うため(書式: {fmt})")
                        } else {
                            "閉じ括弧 ] がないため".to_string()
                        };
                        emit_warning(&format!(
                            "[name-name-parser] warning: {line_no} 行目は{why}読み捨てた: {}",
                            truncate_for_warning(trimmed)
                        ));
                    }
                }
                pos += 1;
                continue;
            }
        }

        // 一枚絵フィールドのメニュー・操作画像・通貨名 (#1108): N13 [メニュー] / [メニュー: …] / N14 [メニュー項目 id …] / N15 [操作画像 …] / N16 [通貨名: …]
        // 不正・書式違い・閉じ `]` なしは行番号つき警告でその行だけ捨てる（後続の行は読む）。
        {
            let head = directive_head_name(trimmed);
            let fmt = match head {
                "メニュー" => Some(
                    "[メニュー] / [メニュー: どうぐ, まほう, …, 文字消え=80, 枠=140, 文字出現=80]",
                ),
                "メニュー項目" => Some("[メニュー項目 id ラベル=… 無効=true …]"),
                "操作画像" => Some("[操作画像 手=… 選択マーク=… 倍率=2]"),
                "通貨名" => Some("[通貨名: 円]"),
                _ => None,
            };
            if let Some(fmt) = fmt {
                let line_no = pos as i64 + 1 + line_base;
                let type2 = |h: &str| {
                    trimmed
                        .strip_prefix(h)
                        .filter(|r| r.starts_with(char::is_whitespace) && r.ends_with(']'))
                        .map(|r| r.strip_suffix(']').unwrap_or(r))
                };
                let type1 = |h: &str| trimmed.strip_prefix(h).and_then(|r| r.strip_suffix(']'));
                // 値の中に `]` が残っている（`[メニュー: a]]` `[メニュー項目 a 理由=b]c]` など）行は捨てる
                let tag = match head {
                    "メニュー" => "[メニュー:]",
                    "メニュー項目" => "[メニュー項目]",
                    "操作画像" => "[操作画像]",
                    _ => "[通貨名:]",
                };
                let guarded = |inner: &str, f: &dyn Fn(&str) -> Option<Event>| -> Option<Event> {
                    if inner.contains(']') {
                        emit_warning(&format!(
                            "[name-name-parser] warning: {line_no} 行目の {tag} は値に ] を含むため読み捨てた: {}",
                            truncate_for_warning(trimmed)
                        ));
                        return None;
                    }
                    f(inner)
                };
                let parsed: Option<Option<Event>> = match head {
                    "メニュー" if trimmed == "[メニュー]" => {
                        Some(Some(Event::FieldMenu(FieldMenuData {
                            items: Vec::new(),
                            transition: None,
                        })))
                    }
                    "メニュー" => type1("[メニュー:")
                        .map(|inner| guarded(inner, &|i| parse_field_menu(i, line_no, trimmed))),
                    "メニュー項目" => type2("[メニュー項目").map(|inner| {
                        guarded(inner, &|i| parse_field_menu_item(i, line_no, trimmed))
                    }),
                    "操作画像" => type2("[操作画像").map(|inner| {
                        guarded(inner, &|i| parse_field_ui_images(i, line_no, trimmed))
                    }),
                    _ => type1("[通貨名:").map(|inner| {
                        guarded(inner, &|i| parse_field_currency(i, line_no, trimmed))
                    }),
                };
                match parsed {
                    Some(ev) => {
                        if let Some(ev) = ev {
                            current_events.push(ev);
                        }
                    }
                    None => {
                        let why = if trimmed.ends_with(']') {
                            format!("書式が違うため(書式: {fmt})")
                        } else if trimmed.contains(']') {
                            "行末が ] でないため".to_string()
                        } else {
                            "閉じ括弧 ] がないため".to_string()
                        };
                        emit_warning(&format!(
                            "[name-name-parser] warning: {line_no} 行目は{why}読み捨てた: {}",
                            truncate_for_warning(trimmed)
                        ));
                    }
                }
                pos += 1;
                continue;
            }
        }

        // エンカウント率 (#172): 直前の RpgMap に注入する単行ディレクティブ
        // [エンカウント率: 16] / [エンカウント率: 1/16]（後者は分母 16 を抽出）/
        // [エンカウント率: 0]（安全マップ：街・室内）
        if let Some(content) = trimmed
            .strip_prefix("[エンカウント率:")
            .and_then(|s| s.strip_suffix(']'))
        {
            if let Some(rate) = parse_encounter_rate(content.trim()) {
                if encounter_precedes_field_map(&current_events, &lines, pos) {
                    pending_field_encounter_rate = Some(rate);
                } else {
                    inject_encounter_rate_into_last_map(&mut current_events, rate);
                }
            }
            pos += 1;
            continue;
        }
        // エンカウント群 (#172): 直前の RpgMap に注入。
        // [エンカウント群: slime, ghost, slime+skeleton]
        if let Some(content) = trimmed
            .strip_prefix("[エンカウント群:")
            .and_then(|s| s.strip_suffix(']'))
        {
            let groups: Vec<String> = content
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            if !groups.is_empty() {
                if encounter_precedes_field_map(&current_events, &lines, pos) {
                    pending_field_encounter_groups = Some(groups);
                } else {
                    inject_encounter_groups_into_last_map(&mut current_events, groups);
                }
            }
            pos += 1;
            continue;
        }

        // Height blocks: [壁高さ] / [床高さ] / [天井高さ]
        // 空白区切りの f64 を行ごとにパースし、直前の RpgMap Event に注入する。
        // [マップ] と独立して受理し、寸法チェックは後段 (frontend validateMapHeights) に委ねる。
        if let Some(kind) = detect_height_block(trimmed) {
            pos += 1;
            let end_tag = format!("[/{}]", kind.tag());
            let mut rows: Vec<Vec<f64>> = Vec::new();
            let mut line_no: usize = 0;
            while pos < len && lines[pos].trim() != end_tag {
                let raw = lines[pos].trim();
                line_no += 1;
                if !raw.is_empty() {
                    // 1 行に 1 トークンでも parse 失敗があれば、その行を丸ごと破棄して警告を出す。
                    // collect::<Option<Vec<_>>>() は FromIterator の仕様で、any None で全体 None になる。
                    let parsed_row: Option<Vec<f64>> = raw
                        .split_whitespace()
                        .map(|s| s.parse::<f64>().ok().map(|v| (s, v)))
                        .collect::<Option<Vec<_>>>()
                        .map(|pairs| pairs.into_iter().map(|(_, v)| v).collect());
                    match parsed_row {
                        Some(row) => rows.push(row),
                        None => {
                            // どのトークンが壊れているかを拾う
                            let bad = raw
                                .split_whitespace()
                                .find(|s| s.parse::<f64>().is_err())
                                .unwrap_or("?");
                            emit_height_block_warning(&format!(
                                "[{}] 行 {}: 数値でないトークン \"{}\" を検出、行を破棄しました",
                                kind.tag(),
                                line_no,
                                bad
                            ));
                        }
                    }
                }
                pos += 1;
            }
            if pos < len {
                pos += 1; // skip end tag
            }
            // 直前の RpgMap Event に注入する。見つからなければ warning を出して破棄する
            // （寸法チェックは後段任せだが、[マップ] が一度も来ていなければ紐付け先がない）。
            inject_heights_into_last_map(&mut current_events, kind, rows);
            continue;
        }

        // `[イベント]` ブロックの外に書かれた `[NPC移動: …]` `[戦闘: …]`（ブロック内専用のコロン付きコマンド）。
        // 頭が既知なので「未知」にはならないが、トップレベルでは解釈されず消える。ブロック内専用の別文言で
        // 警告して 1 行読み捨てる (#1001)。コロンなしの `[戦闘 id]`（マスターデータのブロック）は対象外。
        // 下の NPC ブロック判定（`[NPC` 始まり）が `[NPC移動: x → @1,2]` を名前「移動: x →」の NPC と
        // 誤読して [/NPC] まで飲み込むので、それより前で止める。
        if let Some(cmd) = event_only_command(trimmed) {
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は [イベント] ブロック内専用の {cmd} のため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(trimmed)
            ));
            pos += 1;
            continue;
        }

        // NPC block: [NPC name @x,y 色=#rrggbb (id=xxx)? (sprite=path)? (frames=N)?] ... [/NPC]
        if let Some(header) = trimmed.strip_prefix("[NPC") {
            if header.ends_with(']') {
                let header_inner = header.trim_end_matches(']').trim();
                if let Some(parsed) = parse_npc_header(header_inner) {
                    let npc_line_no = pos as i64 + 1 + line_base;
                    pos += 1;
                    let mut message: Vec<String> = Vec::new();
                    while pos < len && lines[pos].trim() != "[/NPC]" {
                        // Preserve leading indentation; only strip trailing whitespace
                        message.push(lines[pos].trim_end().to_string());
                        pos += 1;
                    }
                    // Trim trailing empty lines in message
                    while let Some(last) = message.last() {
                        if last.is_empty() {
                            message.pop();
                        } else {
                            break;
                        }
                    }
                    if pos < len {
                        pos += 1; // skip [/NPC]
                    }
                    let id = match parsed.explicit_id {
                        Some(eid) => resolve_npc_id_conflict(&eid, &current_events),
                        None => slugify_npc_id(&parsed.name, &current_events),
                    };
                    current_events.push(Event::Npc(NpcData {
                        id,
                        name: parsed.name,
                        x: parsed.x,
                        y: parsed.y,
                        color: parsed.color,
                        message,
                        sprite: parsed.sprite,
                        frames: parsed.frames,
                        direction: parsed.direction,
                        portrait: parsed.portrait,
                        expressions: parsed.expressions,
                        scene: parsed.scene,
                        height: scan_height_attr(header_inner, npc_line_no),
                        walk_sprites: scan_walk_sprites_attr(header_inner, npc_line_no),
                    }));
                    continue;
                }
            }
        }

        // RpgEvent block: [イベント <name>] ... [/イベント]
        if let Some(header) = trimmed.strip_prefix("[イベント ") {
            if header.ends_with(']') {
                let name = header.trim_end_matches(']').trim().to_string();
                if !name.is_empty() {
                    let event_open_line = pos as i64 + 1 + line_base;
                    pos += 1;
                    let close = (pos..len)
                        .find(|&i| lines[i].trim() == "[/イベント]")
                        .unwrap_or(len);
                    // イベントはナレーションから始まる
                    let commands = parse_event_commands(
                        &lines[..close],
                        pos,
                        line_base,
                        &mut Speaker::default(),
                    );
                    pos = close;
                    if pos < len {
                        pos += 1; // skip [/イベント]
                    } else {
                        emit_warning(&format!(
                            "[name-name-parser] warning: {event_open_line} 行目の [イベント {name}] に対応する [/イベント] がありません"
                        ));
                    }
                    current_events.push(Event::RpgEvent { name, commands });
                    continue;
                }
            }
        }

        // RpgTrigger: [トリガー @x,y scene=xxx once=true] or [トリガー auto scene=xxx]
        if let Some(rest) = trimmed.strip_prefix("[トリガー ") {
            if rest.ends_with(']') {
                let inner = rest.trim_end_matches(']').trim();
                // 不正な `半径=` (#1072): 警告してこの行だけ読み捨てる
                if let Some(bad) = invalid_trigger_radius(inner) {
                    emit_warning(&format!(
                        "[name-name-parser] warning: {} 行目の [トリガー] は 半径={bad} が不正（半径は 1 以上の整数）なため読み捨てた: {}",
                        pos as i64 + 1 + line_base,
                        truncate_for_warning(trimmed)
                    ));
                    pos += 1;
                    continue;
                }
                if let Some(trigger) = parse_trigger_line(inner) {
                    current_events.push(trigger);
                    pos += 1;
                    continue;
                }
            }
        }

        // Master data blocks (#174): [モンスター <id>] / [アイテム <id>] / [呪文 <id>]        // 共通のキー値ボディを持つ宣言型ブロック。汎用関数（key=value）で書ききれない場合は
        // body 中で `builtin: <slug>` を指定してランタイムの専用関数に委譲する。
        if let Some(parsed) = try_parse_master_data_block(&lines, pos, len) {
            current_events.push(parsed.event);
            pos = parsed.next_pos;
            continue;
        }

        // Player start (single line): [プレイヤー @x,y 向き=...]
        if let Some(rest) = trimmed.strip_prefix("[プレイヤー") {
            if rest.ends_with(']') {
                let inner = rest.trim_end_matches(']').trim();
                if let Some(mut player) = parse_player_line(inner) {
                    player.height = scan_height_attr(inner, pos as i64 + 1 + line_base);
                    current_events.push(Event::PlayerStart(player));
                    pos += 1;
                    continue;
                }
            }
        }

        // Directive: [...]
        if trimmed.starts_with('[')
            && !trimmed.starts_with("[選択]")
            && !trimmed.starts_with("[選択:")
            && !trimmed.starts_with("[/選択]")
            && !trimmed.starts_with("[条件:")
            && !trimmed.starts_with("[/条件]")
        {
            // [ボイス: path] は次の Dialog/Narration に注入する (#144)
            if let Some(content) = trimmed
                .strip_prefix('[')
                .and_then(|s| s.strip_suffix(']'))
                .and_then(|s| s.strip_prefix("ボイス:"))
            {
                pending_voice_path = Some(content.trim().to_string());
                pos += 1;
                continue;
            }
            // [フォント: family] は次の Dialog/Narration に注入する (#147)。
            // 値は CSS の font-family 文字列（カンマや空白を含んでよい）を生で保持する。
            // `[フォント: ]` のように空白のみの場合は pending に空文字を残さない (#147 R1 M2)。
            if let Some(content) = trimmed
                .strip_prefix('[')
                .and_then(|s| s.strip_suffix(']'))
                .and_then(|s| s.strip_prefix("フォント:"))
            {
                let trimmed_content = content.trim();
                if !trimmed_content.is_empty() {
                    pending_font_family = Some(trimmed_content.to_string());
                }
                pos += 1;
                continue;
            }
            // [フォント解除] で pending をクリアし、次の行から base (Document.font_family) に戻す (#147)。
            if trimmed == "[フォント解除]" {
                pending_font_family = None;
                pos += 1;
                continue;
            }
            if let Some(event) = parse_directive(trimmed, event_image_transition) {
                // [ボイス:] / [フォント:] の後に非テキストディレクティブが挟まった場合は
                // pending を破棄する（誤ったイベントへの注入を防ぐ #144 / #147）
                pending_voice_path = None;
                pending_font_family = None;
                pending_bubble_style = None;
                current_events.push(event);
            } else if let Some(close) = unknown_block_end(&lines, pos) {
                // 閉じた知らないブロックは、中身ごと読み捨てる（本文にしない #1298）
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目のブロックは読めないため閉じ行まで読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(trimmed)
                ));
                pos = close + 1;
                continue;
            } else if !is_known_directive_head(trimmed) {
                // 未知の `[...]` 行は読み捨てる（挙動は従来どおり）。黙って消えると作者が気づけないので
                // 警告を出す (#995)。既知の頭を持つ行（不正な値で None になった [天候: 謎] など）は
                // 各パーサが個別に警告するか従来どおり黙って捨てるので、ここでは二重に警告しない。
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目は未知のディレクティブのため読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(trimmed)
                ));
            }
            if is_broken_master_opener(trimmed) {
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目のブロックは読めず閉じ行もないため、この行だけ読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(trimmed)
                ));
            }
            pos += 1;
            continue;
        }

        // Choice block: [選択] ... [/選択]（#508: `[選択: 列=N]` でグリッド列数を指定可能）
        if trimmed == "[選択]" || trimmed.starts_with("[選択:") {
            let columns = parse_choice_columns(trimmed);
            pos += 1;
            let options = parse_choice_options(&lines, &mut pos);
            if pos < len {
                pos += 1; // skip [/選択]
            }
            current_events.push(Event::Choice { options, columns });
            continue;
        }

        // Condition block: [条件: flag] ... [/条件]
        if let Some(rest) = trimmed.strip_prefix("[条件:") {
            if let Some(flag) = rest.strip_suffix(']') {
                let flag = flag.trim().to_string();
                pos += 1;
                // 中身の先頭行の、元ファイルでの行番号（1 始まり）。警告の行番号補正に使う (#1001)
                let inner_first_line = pos as i64 + 1 + line_base;
                let close = find_condition_end(&lines, pos);
                let inner_lines = &lines[pos..close];
                pos = (close + 1).min(len); // skip [/条件]
                                            // Recursively parse inner content
                let inner_text = inner_lines.join("\n");
                // 話し手は原稿の並びのまま、ブロックの中へも後へも引き継ぐ (#1298)
                let inner_events = parse_events_only(
                    &inner_text,
                    event_image_transition,
                    inner_first_line,
                    speaker,
                );
                current_events.push(Event::Condition {
                    flag,
                    events: inner_events,
                });
                continue;
            }
        }

        // Expression change: **トモ** → angry_1:
        if trimmed.starts_with("**") && trimmed.contains('→') {
            // 表情変更も本文ではない。直後本文だけという吹き出し指定を越境させない。
            pending_bubble_style = None;
            if let Some(event) = parse_expression_change(trimmed) {
                if let Event::ExpressionChange {
                    character,
                    expression,
                } = &event
                {
                    speaker.character = Some(character.clone());
                    speaker.expression = Some(expression.clone());
                    // position stays the same.
                    // position / fit / depth は意図的に更新しない。表情チェンジは
                    // 立ち絵の位置・フィット・depth 指定を持たないため、以降の継続 Dialog は
                    // 直前の話者行で確定した position / fit / depth をそのまま継承する。
                }
                current_events.push(event);
            }
            pos += 1;
            continue;
        }

        // Speaker line: **カコ** (suppin_1, 左):
        if trimmed.starts_with("**") && is_speaker_line(trimmed) {
            let (character, expression, position, fit, depth) = parse_speaker_line(trimmed);
            *speaker = Speaker {
                character: Some(character.clone()),
                expression: expression.clone(),
                position: position.clone(),
                fit,
                depth,
            };

            pos += 1;
            // Collect text lines until empty line or next command
            let mut text_lines: Vec<String> = Vec::new();
            while pos < len {
                let next = lines[pos];
                let next_trimmed = next.trim();
                if next_trimmed.is_empty() {
                    break;
                }
                // 本文の単独 `---` は手動改頁 (#292)。ここで text 蓄積を打ち切り、`---` 行は
                // トップレベルの `==="---"` ハンドラに任せる（pos は進めない＝この行を再評価させる）。
                if next_trimmed == "---" {
                    break;
                }
                if next_trimmed.starts_with('[')
                    || next_trimmed.starts_with("## ")
                    || next_trimmed.starts_with("**")
                    || next_trimmed.starts_with("> ")
                {
                    break;
                }
                text_lines.push(unescape_body_line(next_trimmed));
                pos += 1;
            }
            // body が空でも Dialog を発行する (立ち絵だけ登場させて台詞は無し、
            // のような動画用途で必要)。renderer 側で空テキストはタイプライタ抑制する。
            current_events.push(Event::Dialog {
                character: Some(character),
                expression,
                position,
                text: if text_lines.is_empty() {
                    vec![String::new()]
                } else {
                    text_lines
                },
                voice_path: pending_voice_path.take(),
                font_family: pending_font_family.take(),
                bubble_style: pending_bubble_style.take(),
                fit,
                depth,
            });
            continue;
        }

        // Narration: > テキスト
        // `>` 単独 (空 Narration) もサポートする。voice 注入用途で「テキストを画面に出さず voice
        // だけ Dialog/Narration に紐付けたい」ケース (例: [タイトル:] の voice 紐付け) で使う。
        // trim() で全角空白も削除されるため `> 　` のような書き方は空 `>` として処理される。
        if trimmed == ">" || trimmed.starts_with("> ") {
            let mut narration_lines: Vec<String> = Vec::new();
            while pos < len {
                let t = lines[pos].trim();
                if t == ">" {
                    narration_lines.push(String::new());
                    pos += 1;
                } else if let Some(rest) = t.strip_prefix("> ") {
                    narration_lines.push(rest.to_string());
                    pos += 1;
                } else {
                    break;
                }
            }
            speaker.narrate();
            current_events.push(Event::Narration {
                text: narration_lines,
                voice_path: pending_voice_path.take(),
                font_family: pending_font_family.take(),
                bubble_style: pending_bubble_style.take(),
            });
            continue;
        }

        // 話者を書かない本文 (#1298)。直前の文の話し手を引き継ぎ、話し手がなければナレーション。
        // 最初の場面より前の地の文（見出し前のメモなど）は本文にしない。
        if speaker.character.is_some() || current_scene.is_some() {
            // 話し手がいない位置の HTML コメント・`#` 見出し・コードフェンスは本文にしない
            if speaker.character.is_none() && notes[pos] {
                pos += 1;
                continue;
            }
            let mut text_lines: Vec<String> = Vec::new();
            while pos < len {
                let next = lines[pos];
                let next_trimmed = next.trim();
                if next_trimmed.is_empty() {
                    break;
                }
                // 本文の単独 `---` は手動改頁 (#292)。継続行の蓄積もここで打ち切る
                // （`---` 行はトップレベルハンドラへ。pos は進めない）。
                if next_trimmed == "---" {
                    break;
                }
                if next_trimmed.starts_with('[')
                    || next_trimmed.starts_with("## ")
                    || next_trimmed.starts_with("**")
                    || next_trimmed.starts_with("> ")
                {
                    break;
                }
                if speaker.character.is_none() && notes[pos] {
                    break;
                }
                text_lines.push(unescape_body_line(next_trimmed));
                pos += 1;
            }
            if !text_lines.is_empty() {
                let voice_path = pending_voice_path.take();
                let font_family = pending_font_family.take();
                let bubble_style = pending_bubble_style.take();
                current_events.push(match &speaker.character {
                    Some(character) => Event::Dialog {
                        character: Some(character.clone()),
                        expression: speaker.expression.clone(),
                        position: speaker.position.clone(),
                        text: text_lines,
                        voice_path,
                        font_family,
                        bubble_style,
                        fit: speaker.fit,
                        depth: speaker.depth,
                    },
                    None => Event::Narration {
                        text: text_lines,
                        voice_path,
                        font_family,
                        bubble_style,
                    },
                });
            } else {
                // 先頭行が `**` 始まり（話者行・表情変更ではない太字行）か、`[` 始まりでもどの
                // ディレクティブ分岐にも消費されなかった行（単独の `[/選択]` `[/条件]`、未閉じの
                // `[条件: f` など）だと、上の蓄積ループが 1 行も進めず text_lines が空になる。
                // pos を進めないと同じ行を永久に再評価する無限ループになる (#969)。この行は本文に
                // ならないので警告つきで 1 行読み捨てる（黙って本文が消えないようにする）。
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目は話者行でも本文でもないため読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(trimmed)
                ));
                pos += 1;
            }
            continue;
        }

        pos += 1;
    }

    // Save last scene
    if let Some(mut scene) = current_scene.take() {
        scene.events = current_events;
        scenes.push(scene);
    }

    // 本文テキストを表示用ダイグラフに正準化する (#340)。Dialog/Narration の text 行にだけ掛け、
    // frontmatter・見出し・ディレクティブ引数・アセットパス・話者名には触れない（マスタ/ドメイン分離）。
    // JS 側 normalizeEvents（frontend/src/wasm/parser.ts）と対象範囲・挙動を揃える（#308 二段漏れ回避）。
    for scene in scenes.iter_mut() {
        crate::canonicalize::canonicalize_events(&mut scene.events);
    }

    Document {
        engine,
        aspect_ratio,
        choice_style,
        font_family,
        font_size,
        dialog_style,
        raycast_palette,
        protagonist,
        character_y_ratio,
        character_height_ratio,
        character_height_ratios,
        character_scale,
        character_fade_ms,
        character_move_ms,
        background_fade_ms,
        event_image_fade_ms,
        event_image_transition,
        background_color,
        skip_enabled,
        debug_enabled,
        speaker_nudge,
        auto_play,
        seekbar_color,
        fullscreen_toggle,
        fullscreen_toggle_color,
        split_layout,
        sentence_per_page,
        pixel_art,
        header,
        fullscreen_image,
        telop_reserve,
        battle_layout,
        battle_background,
        sprite_style,
        sprite_style_base_back_edge,
        window_style,
        battle_background_tone,
        battle_background_dof,
        battle_log_typewriter,
        battle_presentation,
        battle_horizon,
        battle_perspective,
        battle_foreground,
        battle_atb,
        battle_atb_mode,
        battle_command_layout,
        battle_command_labels,
        battle_commands,
        battle_transition,
        battle_motion,
        battle_enemy_list,
        field_emotions,
        battle_effects,
        battle_enemy_grid,
        battle_enemy_window_overlap,
        battle_enemy_grid_align,
        field_menu_use_message,
        field_menu_status_layout,
        field_menu_exp,
        battle_enemy_grid_extent,
        battle_enemy_window_overlap_bottom,
        battle_party_layout,
        battle_text_overflow,
        trace,
        battle_atb_switch,
        battle_target_cursor,
        battle_weak_threshold,
        dialog_font_size,
        dialog_window_height,
        dialog_name_style,
        chapters: vec![Chapter {
            number: chapter_number,
            title: chapter_title,
            hidden,
            default_bgm,
            scenes,
        }],
    }
}

/// Parse just the events from a string (used for nested condition blocks)
///
/// `default_transition` は呼び出し元（外側の `parse()`）が解決済みの frontmatter
/// `[イベント]` の中身（`lines[start..]`）をコマンド列にする。`lines` は `[/イベント]` の手前で切って渡す。
/// `[条件:]` の中身も同じ関数で読む（再帰。`lines` を `[/条件]` の手前で切る）。行番号は元のまま。
/// 話者を書かない本文はノベルと同じ規則（[`Speaker`]、#1298）。`speaker` は呼び出し時点の話し手を受け取り、
/// 読み終えた時点の話し手を書き戻す。
fn parse_event_commands(
    lines: &[&str],
    start: usize,
    line_base: i64,
    speaker: &mut Speaker,
) -> Vec<EventCommand> {
    let len = lines.len();
    let mut pos = start;
    let mut commands: Vec<EventCommand> = Vec::new();
    // まだ確定していない本文行。話し手は `speaker`
    let mut pending: Vec<String> = Vec::new();
    while pos < len {
        let cmd_line = lines[pos].trim();
        // [フィールド終了] (#1100)。値なし。呼び出し位置へ戻らず、`[フィールド: …]` の次の行へ進むだけ
        if cmd_line == "[フィールド終了]" {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            commands.push(EventCommand::FieldEnd);
            pos += 1;
            continue;
        }
        // [ワープ: 名前] (#1102)。`[ワープ 名前 → …]` の宣言を名前で呼ぶ。名前は空白を含まない1語
        if let Some(rest) = cmd_line
            .strip_prefix("[ワープ:")
            .and_then(|r| r.strip_suffix(']'))
        {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let name = rest.trim();
            if name.is_empty() || name.contains(char::is_whitespace) {
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目の [ワープ:] は名前が空か空白を含むため読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(cmd_line)
                ));
            } else {
                commands.push(EventCommand::Warp {
                    id: name.to_string(),
                });
            }
            pos += 1;
            continue;
        }
        // [場面移動: 場面ID @x,y 向き=左] (#1072)。書式は `[フィールド:]` と同じ。別の場面へ移る
        if let Some(rest) = cmd_line
            .strip_prefix("[場面移動:")
            .and_then(|r| r.strip_suffix(']'))
        {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            if let Some(Event::Field {
                scene,
                x,
                y,
                direction,
            }) = parse_field_target(rest, pos as i64 + 1 + line_base, cmd_line, "[場面移動:]")
            {
                commands.push(EventCommand::SceneMove {
                    scene,
                    x,
                    y,
                    direction,
                });
            }
            pos += 1;
            continue;
        }
        // [NPC移動: <npc> → @x,y 速度=N 向き=<dir>]
        if let Some(rest) = cmd_line.strip_prefix("[NPC移動:") {
            if rest.ends_with(']') {
                // flush pending dialog
                flush_pending_dialog(&mut commands, speaker, &mut pending);
                let inner = rest.trim_end_matches(']').trim();
                if let Some(cmd) = parse_npc_move_command(inner) {
                    commands.push(cmd);
                }
                pos += 1;
                continue;
            }
        }
        // [仲間移動: …] [仲間配置: …] [仲間合流] (#1269)
        if let Some(cmd) = parse_party_command(cmd_line, pos as i64 + 1 + line_base) {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            commands.extend(cmd);
            pos += 1;
            continue;
        }
        // [待機: N]
        if let Some(rest) = cmd_line.strip_prefix("[待機:") {
            if rest.ends_with(']') {
                flush_pending_dialog(&mut commands, speaker, &mut pending);
                let ms_str = rest.trim_end_matches(']').trim();
                if let Ok(ms) = ms_str.parse::<u32>() {
                    commands.push(EventCommand::Wait { ms });
                }
                pos += 1;
                continue;
            }
        }
        // [戦闘: <id>] (#741)。脚本制御の戦闘 `[戦闘 <id>]` を始めて、終わるまで待つ
        if let Some(rest) = cmd_line.strip_prefix("[戦闘:") {
            if rest.ends_with(']') {
                flush_pending_dialog(&mut commands, speaker, &mut pending);
                let id = rest.trim_end_matches(']').trim();
                if id.is_empty() {
                    emit_warning("[name-name-parser] warning: [戦闘: ] は id が空のため捨てた");
                } else {
                    commands.push(EventCommand::Battle { id: id.to_string() });
                }
                pos += 1;
                continue;
            }
        }
        // [買い物: id, id] (#1085)。区切りは `,` `、`。id が 1 つも無ければ捨てる
        if let Some(rest) = cmd_line
            .strip_prefix("[買い物:")
            .and_then(|r| r.strip_suffix(']'))
        {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let items: Vec<String> = rest
                .split([',', '、', '，'])
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect();
            if items.is_empty() {
                emit_warning("[name-name-parser] warning: [買い物: ] は品の id が無いため捨てた");
            } else {
                commands.push(EventCommand::Shop { items });
            }
            pos += 1;
            continue;
        }
        // [感情: 対象, 種類(, 持続=ms)] (#946)。`Event::Emotion` (#943) と同じ構文。不正行（対象か種類が空）は捨てる
        if let Some(rest) = cmd_line.strip_prefix("[感情:") {
            if rest.ends_with(']') {
                flush_pending_dialog(&mut commands, speaker, &mut pending);
                if let Some(Event::Emotion {
                    target,
                    kind,
                    duration_ms,
                }) = parse_emotion_directive(rest.trim_end_matches(']'))
                {
                    commands.push(EventCommand::Emotion {
                        target,
                        kind,
                        duration_ms,
                    });
                }
                pos += 1;
                continue;
            }
        }
        // **キャラ** → 表情: ノベルと同じく本文にせず、以降の話し手はそのキャラになる。
        // イベントは表情を変えられないので、警告して読み捨てる (#1298)
        if let Some((character, expression)) = parse_event_expression_change(cmd_line) {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            speaker.character = Some(character);
            speaker.expression = Some(expression);
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は [イベント] 内では未対応の表情変更のため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(cmd_line)
            ));
            pos += 1;
            continue;
        }
        // > テキスト → Narration（`>` 単独はノベルと同じく空の行）
        if cmd_line == ">" || cmd_line.starts_with("> ") {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let mut narr_lines: Vec<String> = Vec::new();
            while pos < len {
                let l = lines[pos].trim();
                if l == ">" {
                    narr_lines.push(String::new());
                    pos += 1;
                } else if let Some(rest) = l.strip_prefix("> ") {
                    narr_lines.push(rest.to_string());
                    pos += 1;
                } else {
                    break;
                }
            }
            speaker.narrate();
            commands.push(EventCommand::Narration { text: narr_lines });
            continue;
        }
        // **キャラ**: → Dialog speaker
        if cmd_line.starts_with("**") && is_speaker_line(cmd_line) {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let after_stars = &cmd_line[2..];
            let name_end = after_stars.find("**").unwrap_or(after_stars.len());
            speaker.character = Some(after_stars[..name_end].to_string());
            pos += 1;
            continue;
        }
        // empty line flushes dialog
        if cmd_line.is_empty() {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            pos += 1;
            continue;
        }
        // [フラグ: name = value] [ジャンプ: 名前] (#1069)。読み方はノベルと同じ
        if cmd_line.starts_with("[フラグ:") || cmd_line.starts_with("[ジャンプ:") {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            match parse_directive(cmd_line, EventImageTransition::Fade) {
                Some(Event::Flag { name, value }) => {
                    commands.push(EventCommand::Flag { name, value });
                }
                Some(Event::Jump { target }) => {
                    commands.push(EventCommand::Jump { target });
                }
                _ => emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目は書式が違うため読み捨てた: {}",
                    pos as i64 + 1 + line_base,
                    truncate_for_warning(cmd_line)
                )),
            }
            pos += 1;
            continue;
        }
        // [条件: flag] … [/条件] (#1069)。中身は同じ読み方で再帰する
        if let Some(flag) = cmd_line
            .strip_prefix("[条件:")
            .and_then(|r| r.strip_suffix(']'))
        {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let close = find_condition_end(lines, pos + 1);
            if close == len {
                emit_warning(&format!(
                    "[name-name-parser] warning: {} 行目の [条件:] に対応する [/条件] がありません",
                    pos as i64 + 1 + line_base
                ));
            }
            commands.push(EventCommand::Condition {
                flag: flag.trim().to_string(),
                commands: parse_event_commands(&lines[..close], pos + 1, line_base, speaker),
            });
            pos = close + 1;
            continue;
        }
        // [選択] … [/選択] (#1069)。選択肢行の読み方はノベルと同じ
        if cmd_line == "[選択]" || cmd_line.starts_with("[選択:") {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            let columns = parse_choice_columns(cmd_line);
            let open_line = pos as i64 + 1 + line_base;
            pos += 1;
            let options = parse_choice_options(lines, &mut pos);
            if pos < len {
                pos += 1; // skip [/選択]
            } else {
                emit_warning(&format!(
                    "[name-name-parser] warning: {open_line} 行目の [選択] に対応する [/選択] がありません"
                ));
            }
            if !options.is_empty() {
                commands.push(EventCommand::Choice { options, columns });
            }
            continue;
        }
        // `[選択]` の外の選択肢行（`- はい → s2`）は台詞に混ぜない。手前の台詞は確定する
        if is_choice_option_line(cmd_line) {
            flush_pending_dialog(&mut commands, speaker, &mut pending);
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は [イベント] 内では未対応の選択肢行（[選択] の外）のため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(cmd_line)
            ));
            pos += 1;
            continue;
        }
        // plain text → dialog lines
        if !cmd_line.starts_with('[') {
            pending.push(cmd_line.to_string());
            pos += 1;
            continue;
        }
        if let Some(close) = unknown_block_end(lines, pos) {
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目の未知のブロックは閉じ行まで読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(cmd_line)
            ));
            pos = close + 1;
            continue;
        }
        // 上のどの分岐にも消費されなかった `[...]` 行は読み捨てる。頭が未知のものは
        // トップレベルと同じく警告を出す (#1001)。既知の頭（イベント内では解釈しない
        // [背景: …] など）は、記法名つきの別文言で警告する (#1081)。
        if is_known_directive_head(cmd_line) && !cmd_line.ends_with(']') {
            // 閉じ `]` がなく、コマンドとして読めなかった行 (#1081)
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は閉じ括弧 ] がないため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(cmd_line)
            ));
        } else if is_known_directive_head(cmd_line) {
            // 既知の記法だがイベントでは未対応（[背景:] [BGM:] ほか）。
            // 黙って捨てず、記法名つきで警告する (#1081)
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は [イベント] 内では未対応の記法 [{}] のため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                directive_head_name(cmd_line),
                truncate_for_warning(cmd_line)
            ));
        } else {
            emit_warning(&format!(
                "[name-name-parser] warning: {} 行目は未知のディレクティブのため読み捨てた: {}",
                pos as i64 + 1 + line_base,
                truncate_for_warning(cmd_line)
            ));
        }
        pos += 1;
    }
    flush_pending_dialog(&mut commands, speaker, &mut pending);
    commands
}

/// `[条件:]` の次の行 `from` から、対応する `[/条件]` の行番号（添字）を返す。無ければ `lines.len()`。
fn find_condition_end(lines: &[&str], from: usize) -> usize {
    let mut depth = 1;
    for (i, line) in lines.iter().enumerate().skip(from) {
        let line = line.trim();
        if line.starts_with("[条件:") {
            depth += 1;
        }
        if line == "[/条件]" {
            depth -= 1;
            if depth == 0 {
                return i;
            }
        }
    }
    lines.len()
}

/// `[選択]` の次の行から `[/選択]`（または末尾）までの選択肢行を読む。`pos` は `[/選択]` の行で止まる。
fn parse_choice_options(lines: &[&str], pos: &mut usize) -> Vec<ChoiceOption> {
    let len = lines.len();
    let mut options: Vec<ChoiceOption> = Vec::new();
    while *pos < len && lines[*pos].trim() != "[/選択]" {
        let opt_line = lines[*pos].trim();
        if let Some(rest) = opt_line.strip_prefix("- ") {
            if let Some(arrow_pos) = rest.find('→') {
                let text = rest[..arrow_pos].trim().to_string();
                let after_arrow = rest[arrow_pos + '→'.len_utf8()..].trim();
                // jump の後ろに任意で `[条件: flag]`（#591、ロック）と `[完了: flag]`
                // （#594、#596でキーワード改名。完了=クリア済み視覚状態）を付けられる。
                // 両方併記可能で順序は問わない（例: `- 異邦 → jump [条件: a] [完了: b]` /
                // `[完了: b] [条件: a]` のどちらも同じ結果になる）。
                // flag の真偽判定はどちらも既存の `[条件:]` ブロックと同じ規則
                // （GameFlags::check / checkFlag 参照: 未定義/false なら偽）。
                let cond_pos = after_arrow.find("[条件:");
                let cleared_pos = after_arrow.find("[完了:");
                let jump_end = match (cond_pos, cleared_pos) {
                    (Some(a), Some(b)) => a.min(b),
                    (Some(a), None) => a,
                    (None, Some(b)) => b,
                    (None, None) => after_arrow.len(),
                };
                let jump = after_arrow[..jump_end].trim().to_string();
                let condition = extract_bracket_flag(after_arrow, "[条件:");
                let cleared = extract_bracket_flag(after_arrow, "[完了:");
                options.push(ChoiceOption {
                    text,
                    jump,
                    condition,
                    cleared,
                });
            }
        }
        *pos += 1;
    }
    options
}

/// `event_image_transition`（#599）。`[条件:]` ブロックの中身は独立の fake document として
/// 再帰的に `parse()` するため、内側の `[イベント絵:]`（`遷移=` 未指定）にも外側と同じ
/// デフォルトが効くよう fake frontmatter に埋め込んで伝播する（省略すると内側だけ `Fade` に
/// 逆戻りしてしまう）。
///
/// `first_line` は `input` の先頭行が元ファイルで何行目（1 始まり）かを表す。擬似ドキュメントの
/// 付加行数を差し引いた `line_base` を作って再帰 parse に渡し、警告の行番号を元ファイルの行番号に揃える
/// （外側が自身も条件ブロックの中なら `first_line` は既に元ファイルの行番号なので、ネストでもずれない）。
fn parse_events_only(
    input: &str,
    default_transition: EventImageTransition,
    first_line: i64,
    speaker: &mut Speaker,
) -> Vec<Event> {
    // Wrap in a fake document so we can reuse parsing logic
    let transition_line = match default_transition {
        EventImageTransition::Pixelate => "event_image_transition: \"pixelate\"\n",
        EventImageTransition::Fade => "",
    };
    let prefix = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"tmp\"\n{transition_line}---\n\n## tmp-1: tmp\n\n"
    );
    let header_lines = prefix.matches('\n').count() as i64;
    let fake = format!("{prefix}{input}");
    let doc = parse_with_line_base(&fake, first_line - 1 - header_lines, speaker);
    if let Some(chapter) = doc.chapters.first() {
        if let Some(scene) = chapter.scenes.first() {
            return scene.events.clone();
        }
    }
    Vec::new()
}

/// `default_transition` は frontmatter `event_image_transition`（#599）の解決済みデフォルト。
/// `[イベント絵:]` の `遷移=` 未指定タグにだけ影響し、他の directive は無視する。
fn parse_directive(line: &str, default_transition: EventImageTransition) -> Option<Event> {
    let content = line.strip_prefix('[')?.strip_suffix(']')?;

    // [背景色: #f5f0e8] — 単色の地色 (#273)。
    // strip_prefix("背景:") は "背景色: …" にマッチしない（3 文字目が ':' でなく '色'）ため
    // 順序非依存だが、意図を明示するため「背景:」より前に置く。
    if let Some(rest) = content.strip_prefix("背景色:") {
        return Some(Event::BackgroundColor {
            color: rest.trim().to_string(),
        });
    }
    // [背景板: path] / [背景板: path, depth: N] — 舞台構造の背景板 (#683)。
    // strip_prefix("背景:") は "背景板: …" にマッチしない（3 文字目が ':' でなく '板'）ため
    // 順序非依存だが、意図を明示するため「背景:」より前に置く（背景色: と同じ慣例）。
    if let Some(rest) = content.strip_prefix("背景板:") {
        return Some(parse_background_board_directive(rest));
    }
    // [大道具: path] / [大道具: path, depth: N] — 舞台構造の大道具 (#692)。
    // 他の既存タグと prefix 衝突しないことを確認済み（`rg -n '"大道具"' parser/src/parser.rs`）。
    if let Some(rest) = content.strip_prefix("大道具:") {
        return Some(parse_prop_directive(rest));
    }
    if let Some(rest) = content.strip_prefix("背景:") {
        return Some(parse_background_directive(rest));
    }
    // [感情: 主人公, びっくり] / [感情: 花子, ？, 持続=1200] — フィールドの感情吹き出し (#943)。
    // 対象か種類が欠けた行は不正で、イベントにならず捨てられる（本文にもならない）。
    if let Some(rest) = content.strip_prefix("感情:") {
        return parse_emotion_directive(rest);
    }
    // [壁: path] / [壁: なし] — 背景板よりさらに奥の壁 (#703)。他の既存タグと prefix 衝突しない。
    if let Some(rest) = content.strip_prefix("壁:") {
        return parse_wall_directive(rest);
    }
    // [舞台前面: path] / [舞台前面: なし] — 画面最下部の前面画像 (#705)。他の既存タグと prefix 衝突しない。
    if let Some(rest) = content.strip_prefix("舞台前面:") {
        return parse_stage_front_directive(rest);
    }
    // [天候: 雨|雪|桜|なし] — 天候演出 (#706)。他の既存タグと prefix 衝突しない。
    if let Some(rest) = content.strip_prefix("天候:") {
        return parse_weather_directive(rest);
    }
    // [舞台回転] / [舞台回転: 時間=900] — 回転舞台 (#704 第2弾)。他の既存タグと prefix 衝突しない。
    if content == "舞台回転" {
        return Some(Event::StageTurn { duration_ms: None });
    }
    if let Some(rest) = content.strip_prefix("舞台回転:") {
        return Some(parse_stage_turn_directive(rest));
    }
    // [床: path] / [床: path, 高さ=0.3] / [床: なし] — 床材質 (#706 第2弾)。他の既存タグと prefix 衝突しない。
    if let Some(rest) = content.strip_prefix("床:") {
        return parse_floor_directive(rest);
    }
    // [動画退場] — 動画レイヤをクリア (#252)。「動画:」より先に完全一致で判定する。
    if content == "動画退場" {
        return Some(Event::VideoExit);
    }
    if let Some(rest) = content.strip_prefix("動画:") {
        return Some(parse_video_directive(rest));
    }
    // [イベント絵終了] / [イベント絵終了: フェード=700] — イベント絵レイヤーをクリアする (#351)。
    // 「イベント絵:」の prefix 一致に巻き込まれないよう先に判定する（動画退場/動画: と同じ順序規約。
    // 実際には "イベント絵終了" は "イベント絵:" と prefix 衝突しないが、規約を揃えて事故を避ける）。
    if content == "イベント絵終了" {
        return Some(Event::EventImageExit { fade_ms: None });
    }
    if let Some(rest) = content.strip_prefix("イベント絵終了:") {
        return Some(parse_event_image_exit_directive(rest));
    }
    if let Some(rest) = content.strip_prefix("イベント絵:") {
        return Some(parse_event_image_directive(rest, default_transition));
    }
    // [テロップ: 本文] / [テロップ: 本文, 位置=右下, 秒=4, 種別=しおり] (#674)
    if let Some(rest) = content.strip_prefix("テロップ:") {
        return parse_telop_directive(rest);
    }
    // [BGM停止] / [BGM停止: 2000] / [BGM停止: フェード=2000] (#145)
    if content == "BGM停止" {
        return Some(Event::Bgm {
            path: None,
            action: BgmAction::Stop,
            fade_ms: None,
        });
    }
    if let Some(rest) = content.strip_prefix("BGM停止:") {
        let fade_ms = parse_audio_fade_args(rest);
        return Some(Event::Bgm {
            path: None,
            action: BgmAction::Stop,
            fade_ms,
        });
    }
    // [BGM: path] / [BGM: path, フェード=500] (#145)
    if let Some(rest) = content.strip_prefix("BGM:") {
        let (path, fade_ms) = parse_audio_path_and_fade(rest);
        return Some(Event::Bgm {
            path: Some(path),
            action: BgmAction::Play,
            fade_ms,
        });
    }
    // [SE: path] / [SE: path, フェード=200] (#145)
    // [SE: p1,p2,..., 選択数=5, 間隔=50-200] (#672、複数候補ランダム抽出+シャッフル再生)
    if let Some(rest) = content.strip_prefix("SE:") {
        return Some(parse_se_directive(rest));
    }
    if content == "暗転" {
        return Some(Event::Blackout {
            action: BlackoutAction::On,
        });
    }
    if content == "暗転解除" {
        return Some(Event::Blackout {
            action: BlackoutAction::Off,
        });
    }
    // [カメラ: シアター] / [カメラ: ノベル] / [カメラ: シアター, 向き: 客席] /
    // [カメラ: シアター, 向き: 舞台] (#681)
    if let Some(rest) = content.strip_prefix("カメラ:") {
        return Some(parse_camera_mode_directive(rest));
    }
    if content == "場面転換" {
        return Some(Event::SceneTransition);
    }
    // [登場: 名前 (sprite/表情, 位置)] — 無言で立ち絵を表示する (#401)。
    // 話者タグと同書式・本文なし。退場 (`退場:`) の対になるディレクティブ。
    if let Some(rest) = content.strip_prefix("登場:") {
        return parse_enter_directive(rest);
    }
    if let Some(rest) = content.strip_prefix("退場:") {
        return Some(parse_exit_directive(rest));
    }
    if let Some(ms_str) = content.strip_prefix("待機:") {
        let wait_target = ms_str.trim();
        if wait_target == "表示完了" {
            return Some(Event::WaitDisplayComplete);
        }
        if let Ok(ms) = wait_target.parse() {
            return Some(Event::Wait { ms });
        }
    }
    // [ジャンプ: シーンID] — 選択肢なしの無条件ジャンプ (#725)。シーンIDが空なら無視する。
    if let Some(rest) = content.strip_prefix("ジャンプ:") {
        let target = rest.trim();
        if !target.is_empty() {
            return Some(Event::Jump {
                target: target.to_string(),
            });
        }
    }
    if let Some(rest) = content.strip_prefix("フラグ:") {
        if let Some(eq_pos) = rest.find('=') {
            let name = rest[..eq_pos].trim().to_string();
            let val_str = rest[eq_pos + 1..].trim();
            let value = parse_flag_value(val_str);
            return Some(Event::Flag { name, value });
        }
    }

    // [アニメ: target=ナレーター, x=+500, rotation=360, duration=3000, easing=ease-out]
    // 必須: target, duration / 任意: x, y, rotation, scale, easing
    if let Some(rest) = content.strip_prefix("アニメ:") {
        return parse_animate_directive(rest);
    }

    // [文字演出: Title, 効果=爆発, 間隔=80] — グリフ単位の文字アニメ (#268)
    // 必須: target / 任意: 効果(爆発|タイプ), 間隔, 速度, dy/dx/rotation/scale/alpha, duration, easing,
    //       カーソル/点滅/カーソル色 (効果=タイプ 専用, #271)
    if let Some(rest) = content.strip_prefix("文字演出:") {
        return parse_text_effect_directive(rest);
    }

    // [下線: Title, 色=#1a4a7a, 太さ=3, 時間=700] — 下線ビーム (#270)
    // 必須: target（bare 先頭値でも可）/ 任意: 色, 太さ, 時間, 余白, easing
    if let Some(rest) = content.strip_prefix("下線:") {
        return parse_underline_directive(rest);
    }
    if let Some(rest) = content.strip_prefix("underline:") {
        return parse_underline_directive(rest);
    }

    // [ラベル: text, 色=#7a9abf, 位置=中上, サイズ=16, id=division] — 単独の色付きラベル (#274)
    // 必須: text（先頭の bare 値）/ 任意: 色, 位置, サイズ, id, font
    if let Some(rest) = content.strip_prefix("ラベル:") {
        return parse_label_directive(rest);
    }
    if let Some(rest) = content.strip_prefix("label:") {
        return parse_label_directive(rest);
    }

    // [画像: avatar.png, 位置=上, 円形, サイズ=160, id=avatar] — 単独の画像 (#274)
    // 必須: path（先頭の bare 値）/ 任意: 位置, 円形(フラグ)/形状, サイズ, id
    if let Some(rest) = content.strip_prefix("画像:") {
        return parse_image_directive(rest);
    }
    if let Some(rest) = content.strip_prefix("image:") {
        return parse_image_directive(rest);
    }

    // [タイトル: TEXT] / [タイトル: TEXT, font=bellpoke_font] / [タイトル: TEXT, 位置=右外]
    // 動画用センターオーバーレイ。空テキストなら退場扱い。
    // 位置を指定すると初期位置を変えられる (右外 = 画面外右から登場用)。
    if let Some(rest) = content.strip_prefix("タイトル:") {
        let mut text = String::new();
        let mut font_family: Option<String> = None;
        let mut position: Option<String> = None;
        let mut color: Option<String> = None;
        let mut size: Option<u32> = None;
        let mut x: Option<f64> = None;
        let mut y: Option<f64> = None;
        let mut first = true;
        for raw in rest.split(',') {
            let part = raw.trim();
            if first {
                first = false;
                text = part.to_string();
                continue;
            }
            if let Some((k, v)) = part.split_once('=') {
                match k.trim() {
                    "font" | "font_family" | "フォント" => {
                        let v = v.trim();
                        if !v.is_empty() {
                            font_family = Some(v.to_string());
                        }
                    }
                    "position" | "位置" => {
                        let v = v.trim();
                        if !v.is_empty() {
                            position = Some(v.to_string());
                        }
                    }
                    // タイトル文字色 (#273)。Underline の color と同形（日本語キー `色` / 英語 `color`）。
                    "color" | "色" => {
                        let v = v.trim();
                        if !v.is_empty() {
                            color = Some(v.to_string());
                        }
                    }
                    // タイトル文字サイズ (#275)。未指定は TS 既定 64。0 は fontSize 0 で潰れるため None。
                    "size" | "サイズ" => size = v.trim().parse::<u32>().ok().filter(|&n| n > 0),
                    // 位置 override (#275)。範囲外・非数値はフォールバック（None のまま）。
                    "x" => x = parse_ratio(v.trim()),
                    "y" => y = parse_ratio(v.trim()),
                    _ => {}
                }
            }
        }
        return Some(Event::TitleShow {
            text,
            font_family,
            position,
            color,
            size,
            x,
            y,
        });
    }

    // [枠なし] / [枠あり] (#135)
    if content == "枠なし" {
        return Some(Event::DialogBorderless { borderless: true });
    }
    if content == "枠あり" {
        return Some(Event::DialogBorderless { borderless: false });
    }

    // [シェイク: intensity=10, duration=500] (#143)
    if let Some(rest) = content.strip_prefix("シェイク:") {
        return parse_shake_directive(rest);
    }

    // [フラッシュ: color=#ffffff, alpha=0.8, duration=300] (#143)
    if let Some(rest) = content.strip_prefix("フラッシュ:") {
        return parse_flash_directive(rest);
    }

    // [フェード: target=all, color=#000000, from=0, to=1, duration=500] (#143)
    if let Some(rest) = content.strip_prefix("フェード:") {
        return parse_fade_directive(rest);
    }

    // [スポットライト消灯] (#693)
    if content == "スポットライト消灯" {
        return Some(Event::SpotlightOff);
    }

    // [スポットライト: 対象=名前, color=#ffffff, radius=0.2] (#693)
    if let Some(rest) = content.strip_prefix("スポットライト:") {
        return Some(parse_spotlight_directive(rest));
    }

    // [紙人形輪郭: オン] / [紙人形輪郭: オフ] / [紙人形輪郭: オン, color=#000000, width=3] (#699)
    if let Some(rest) = content.strip_prefix("紙人形輪郭:") {
        return Some(parse_paper_doll_outline_directive(rest));
    }

    // [幕: caution.png] / [幕: caution.png, 手前にキャラ] / [幕: 上げる] (#697)
    if let Some(rest) = content.strip_prefix("幕:") {
        return Some(parse_curtain_directive(rest));
    }

    None
}

/// 単一 kv pair（または bare 数字）から fade_ms を取り出す (#145)。
/// `フェード=N` / `fade=N` を受理。`accept_bare_number=true` のとき `=` 無し純数字も fade_ms とみなす。
/// 未知のキー・不正な値・空文字は None を返す（呼び出し側で silent skip）。
fn parse_fade_kv(pair: &str, accept_bare_number: bool) -> Option<u32> {
    let pair = pair.trim();
    if pair.is_empty() {
        return None;
    }
    if let Some((k, v)) = pair.split_once('=') {
        match k.trim() {
            "フェード" | "fade" => v.trim().parse::<u32>().ok(),
            _ => None,
        }
    } else if accept_bare_number {
        pair.parse::<u32>().ok()
    } else {
        None
    }
}

/// `[BGM: path, フェード=500]` の本体を分解する (#145)。
/// 最初の `,` 区切り要素を path、残りを kv ペアとして解釈する。
/// kv は `フェード` / `fade` のみ受理。Play 系は path との曖昧さを避けるため bare 数字は受理しない
/// （Stop 系の `[BGM停止: 2000]` のみ bare 数字を許容）。
/// 未知のキーや不正な値は silent skip する（後方互換重視）。
/// SE (`[SE: ...]`) は #672 で複数パス対応したため専用の [`parse_se_directive`] を使う
/// （このヘルパーは BGM 専用、スコープ外のまま）。
fn parse_audio_path_and_fade(content: &str) -> (String, Option<u32>) {
    let mut parts = content.split(',');
    let path = parts
        .next()
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let mut fade_ms: Option<u32> = None;
    for raw in parts {
        if let Some(n) = parse_fade_kv(raw, false) {
            fade_ms = Some(n);
        }
    }
    (path, fade_ms)
}

/// `[SE: path]` / `[SE: path, フェード=200]` /
/// `[SE: p1,p2,..., 選択数=5, 間隔=50-200, フェード=200]` の本体を分解する (#672)。
///
/// `,` 区切りの各トークンのうち `=` を含まないものはすべて SE 候補パスとして蓄積し、
/// `=` を含むものは kv 修飾子として解釈する。これは既存の `expressions={key:path,...}`
/// （NPC 表情差分マップ）や `character_height_ratios: theo:0.65,hue:0.68` と同じ
/// 「カンマ区切りで列挙する」慣習に合わせた設計（`|` 等の新記号は導入しない）。
/// パス候補が1件のみなら従来通りの単発再生（後方互換、既存スクリプトへの影響なし）。
///
/// kv は `選択数`/`count`（u32、抽出件数K。省略時はランタイムが全件=N扱い）、
/// `間隔`/`gap`（`min-max` 形式、ランダム待機レンジ ms）、`フェード`/`fade`（u32、既存 #145）
/// を受理する。未知のキー・不正な値（数値 parse 失敗、`min-max` 形式でない等）は silent skip
/// する（`parse_audio_path_and_fade` と同じ後方互換方針）。
///
/// パス候補が1件も無い（例: `[SE: 選択数=1]` のように kv だけが書かれた記述ミス）場合は
/// 空文字列1件にフォールバックする — `paths` が空配列にならないことを保証する
/// （ランタイム側が `paths[0]` 等を無条件に読める前提を壊さない防御、通常の原稿では発生しない）。
/// この空文字列はそのままランタイムの実パス解決（GUI版 `resolveAssetUrl`、TUI版
/// `Config::resolve_sound_path`）まで伝播し、実ファイルが見つからない通常のパスと同じ
/// 「ファイル未検出」扱い（GUI: `fetch` 失敗で console.warn + 再生スキップ、TUI:
/// `resolve_sound_path("")` は空相対パスをそのまま `assets_dir` と結合するため解決自体は
/// 成功するが、`assets_dir`（ディレクトリ）を音声としてデコードすることになり
/// `decode_file` が `None` を返し再生スキップ）に落ちる — 新規の分岐やエラー処理を
/// ランタイム側に追加する必要は無い。
fn parse_se_directive(content: &str) -> Event {
    let mut paths: Vec<String> = Vec::new();
    let mut fade_ms: Option<u32> = None;
    let mut count: Option<u32> = None;
    let mut gap_min_ms: Option<u32> = None;
    let mut gap_max_ms: Option<u32> = None;

    for raw in content.split(',') {
        let token = raw.trim();
        if token.is_empty() {
            continue;
        }
        if let Some((key, value)) = token.split_once('=') {
            let value = value.trim();
            match key.trim() {
                "フェード" | "fade" => {
                    if let Ok(n) = value.parse::<u32>() {
                        fade_ms = Some(n);
                    }
                }
                "選択数" | "count" => {
                    if let Ok(n) = value.parse::<u32>() {
                        count = Some(n);
                    }
                }
                "間隔" | "gap" => {
                    if let Some((min_s, max_s)) = value.split_once('-') {
                        if let (Ok(min_v), Ok(max_v)) =
                            (min_s.trim().parse::<u32>(), max_s.trim().parse::<u32>())
                        {
                            gap_min_ms = Some(min_v);
                            gap_max_ms = Some(max_v);
                        }
                    }
                }
                _ => {}
            }
        } else {
            paths.push(token.to_string());
        }
    }

    if paths.is_empty() {
        paths.push(String::new());
    }

    Event::Se {
        paths,
        fade_ms,
        count,
        gap_min_ms,
        gap_max_ms,
    }
}

/// `上手から`/`下手から`（登場）・`上手へ`/`下手へ`（退場）の方向トークンを解釈する共通ヘルパー (#684)。
/// Enter/Exit 両方から呼べるよう、どちらの送り仮名（から/へ）も受理する（登場に `へ` を書いても
/// 退場に `から` を書いても同じ方向として解釈する。他ディレクティブの kv alias 受理と同じく、
/// 過度に厳密なバリデーションはしない方針）。未知のトークン・空文字は `None`
/// （他ディレクティブと同じ後方互換フォールバック。呼び出し側は従来通りのフェード表示にフォールバックする）。
fn parse_stage_direction_token(token: &str) -> Option<StageDirection> {
    match token.trim() {
        "上手から" | "上手へ" => Some(StageDirection::Kamite),
        "下手から" | "下手へ" => Some(StageDirection::Shimote),
        _ => None,
    }
}

/// `[退場: 名前]` / `[退場: 名前, フェード=2100]` / `[退場: 名前, 上手へ]` の本体を分解する。
/// 最初の `,` 区切り要素を character、残りを fade kv / 方向トークンとして解釈する (#684)。
/// 既存構文との後方互換のため、未知キーや不正なフェード値・方向トークンは silent skip する。
fn parse_exit_directive(content: &str) -> Event {
    let mut parts = content.split(',');
    let character = parts
        .next()
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let mut fade_ms: Option<u32> = None;
    let mut exit_direction: Option<StageDirection> = None;
    for raw in parts {
        if let Some(n) = parse_fade_kv(raw, false) {
            fade_ms = Some(n);
            continue;
        }
        if let Some(dir) = parse_stage_direction_token(raw) {
            exit_direction = Some(dir);
        }
    }
    Event::Exit {
        character,
        fade_ms,
        exit_direction,
    }
}

/// `[背景: path]` / `[背景: path, フェード上=40, フェード下=60, ..., 明るさ=0.6]` の本体を分解する (#250)。
/// 最初の `,` 区切り要素を path、残りを端フェード / 明るさ kv として解釈する。
/// キーは日本語（`フェード上/下/左/右` / `明るさ`）と英語 alias（`fade_top/bottom/left/right` / `brightness`）の両対応。
/// フェードは非負整数 px に parse できないものや 0 は None 扱い（指定なし）。
/// 明るさは `0.0..=1.0` にクランプし、`1.0`（原画と同義）・不正値・空は None 扱い。
/// 未知のキーは silent skip する（後方互換重視）。
fn parse_background_directive(content: &str) -> Event {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim().to_string();

    let mut fade_top: Option<u32> = None;
    let mut fade_bottom: Option<u32> = None;
    let mut fade_left: Option<u32> = None;
    let mut fade_right: Option<u32> = None;
    let mut brightness: Option<f32> = None;

    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            let pair = raw.trim();
            if pair.is_empty() {
                continue;
            }
            if let Some((k, v)) = pair.split_once('=') {
                let value = v.trim();
                // 0 は None 扱いにするため、parse 成功かつ非ゼロのときだけ採用する。
                let val = value.parse::<u32>().ok().filter(|&n| n > 0);
                match k.trim() {
                    "フェード上" | "fade_top" => fade_top = val,
                    "フェード下" | "fade_bottom" => fade_bottom = val,
                    "フェード左" | "fade_left" => fade_left = val,
                    "フェード右" | "fade_right" => fade_right = val,
                    "明るさ" | "brightness" => brightness = parse_brightness_kv(value),
                    _ => {}
                }
            }
        }
    }

    Event::Background {
        path,
        fade_top,
        fade_bottom,
        fade_left,
        fade_right,
        brightness,
    }
}

/// `[感情: 対象, 種類]` / `[感情: 対象, 種類, 持続=1200]` の本体を分解する (#943)。
/// 対象は話者名か `主人公`、種類は frontmatter `field_emotions` の設定 JSON のキー。どちらも生文字列で透過する
/// （解決・未宣言の警告は frontend）。`持続` は ms の正の整数のみ採用し、0・非数値・空は None（＝設定の既定）。
/// 区切りは半角 `,` に加え全角 `，` `、` も受ける（master.rs の属性 id 区切りと同じ流儀）。`持続 = 1200` のように前後の空白は許し、
/// `＝` と全角数字（`持続＝１２００`）も受ける。種類名・対象名に区切り文字（`,` `，` `、`）は含められない。
/// 未知のキーは silent skip。対象か種類が空なら None（不正行。イベントにならず捨てられる）。
fn parse_emotion_directive(content: &str) -> Option<Event> {
    let mut parts = content.split([',', '，', '、']);
    let target = parts.next()?.trim().to_string();
    let kind = parts.next()?.trim().to_string();
    if target.is_empty() || kind.is_empty() {
        return None;
    }
    let mut duration_ms: Option<u32> = None;
    for raw in parts {
        // 全角 `＝` と全角数字（`持続＝１２００`）も受ける (#943 nit)。数字は master.rs の `to_halfwidth` で半角へ寄せる
        if let Some((k, v)) = raw.trim().split_once(['=', '＝']) {
            if k.trim() == "持続" {
                // 数字だけのときだけ採用（`+1200` / `＋１２００` は無効。u32::parse は `+` を通すので先に弾く）
                let digits = crate::master::to_halfwidth(v);
                duration_ms = if !digits.is_empty() && digits.chars().all(|c| c.is_ascii_digit()) {
                    digits.parse::<u32>().ok().filter(|&n| n > 0)
                } else {
                    None
                };
            }
        }
    }
    Some(Event::Emotion {
        target,
        kind,
        duration_ms,
    })
}

/// `[背景: ..., 明るさ=<b>]` の明るさ値をパースする。
/// `0.0..=1.0` にクランプし、有限かつ `1.0` 未満のときだけ `Some` を返す。
/// `1.0` ちょうど（原画と同義）・非数値・空・非有限（NaN/inf）は `None`（＝未指定＝原画）に倒す。
/// `1.0` を None に落とすのは、`tint=白` の原画と区別がないため round-trip でも kv を出さないため。
fn parse_brightness_kv(value: &str) -> Option<f32> {
    let b = value.parse::<f32>().ok().filter(|n| n.is_finite())?;
    let clamped = b.clamp(0.0, 1.0);
    if clamped < 1.0 {
        Some(clamped)
    } else {
        None
    }
}

/// `[背景板: path]` / `[背景板: path, depth: N]` の本体を分解する (#683)。
/// `parse_background_directive` と同じく最初の `,` で path / kv を分離する。
/// `depth:` は `parse_camera_mode_directive` の `向き:`/`仰角:` と同じコロン kv 記法
/// （docs/architecture.md のシアターモード構想節の例に合わせる。`=` ではない）。
/// 非数値・NaN・省略は `0.0`（最前面）にフォールバックする（厳密なバリデーションはフロント側の
/// 描画時クランプに委ねる、Issue #683 方針）。未知のキーは silent skip する（後方互換重視）。
fn parse_background_board_directive(content: &str) -> Event {
    let (path, depth, flip_from, flip_ms) = parse_board_args(content);
    Event::BackgroundBoard {
        path,
        depth,
        flip_from,
        flip_ms,
    }
}

/// `[大道具: path]` / `[大道具: path, depth: N]` の本体を分解する (#692)。
/// `parse_background_board_directive` と同一のロジック（`parse_board_args` を共有）。
fn parse_prop_directive(content: &str) -> Event {
    let (path, depth, flip_from, flip_ms) = parse_board_args(content);
    Event::Prop {
        path,
        depth,
        flip_from,
        flip_ms,
    }
}

/// 背景板・大道具に共通の引数分解 (#683 / #692 / #704)。戻り値は (path, depth, flip_from, flip_ms)。
/// 最初の `,` で path / kv を分離し、kv はすべてコロン記法:
/// - `depth: N` — 非数値・NaN・省略は `0.0`
/// - `回転: 旧パス` — 同じ depth の `旧パス` の板を、この板へ回転で差し替える (#704)。空文字は無視（None）
/// - `時間: N` — 回転の所要時間（ms、`u32`）。非数値・負値は無視（None）。`回転:` が無くても値は保持する
///
/// 未知のキーは silent skip する（後方互換重視）。
fn parse_board_args(content: &str) -> (String, f32, Option<String>, Option<u32>) {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim().to_string();

    let mut depth: f32 = 0.0;
    let mut flip_from: Option<String> = None;
    let mut flip_ms: Option<u32> = None;
    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            let pair = raw.trim();
            if pair.is_empty() {
                continue;
            }
            if let Some((k, v)) = pair.split_once(':') {
                match k.trim() {
                    "depth" => {
                        depth = v
                            .trim()
                            .parse::<f32>()
                            .ok()
                            .filter(|n| n.is_finite())
                            .unwrap_or(0.0);
                    }
                    "回転" => {
                        let from = v.trim();
                        flip_from = if from.is_empty() {
                            None
                        } else {
                            Some(from.to_string())
                        };
                    }
                    "時間" => {
                        flip_ms = v.trim().parse::<u32>().ok();
                    }
                    _ => {}
                }
            }
        }
    }
    (path, depth, flip_from, flip_ms)
}

/// `[壁: path]` / `[壁: path, ループ=false, ミュート=false]` / `[壁: なし]` の本体を分解する (#703)。
/// - path が `なし` → [`Event::WallExit`]（壁の解除）
/// - path が空 → 不正な行としてイベントにしない（`None`）
/// - kv は `[動画:]` と同じ `=` 区切り。`ループ`/`loop` と `ミュート`/`mute` だけを受け、
///   bool 以外・未知のキーは無視（既定の `true` のまま）。複数指定時は後勝ち。
fn parse_wall_directive(content: &str) -> Option<Event> {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim();
    if path.is_empty() {
        return None;
    }
    if path == "なし" {
        return Some(Event::WallExit);
    }

    let mut loop_ = true;
    let mut mute = true;
    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            if let Some((k, v)) = raw.trim().split_once('=') {
                let value = parse_bool_kv(v);
                match k.trim() {
                    "ループ" | "loop" => loop_ = value.unwrap_or(loop_),
                    "ミュート" | "mute" => mute = value.unwrap_or(mute),
                    _ => {}
                }
            }
        }
    }
    Some(Event::Wall {
        path: path.to_string(),
        loop_,
        mute,
    })
}

/// `[舞台前面: path]` / `[舞台前面: なし]` の本体を分解する (#705)。
/// - path が `なし` → [`Event::StageFrontExit`]（解除）
/// - path が空 → 不正な行としてイベントにしない（`None`）
/// - path の後ろのカンマ以降（kv）は受けず無視する（`[壁:]` と違い設定項目を持たない）
fn parse_stage_front_directive(content: &str) -> Option<Event> {
    let path = content.split(',').next().unwrap_or("").trim();
    if path.is_empty() {
        return None;
    }
    if path == "なし" {
        return Some(Event::StageFrontExit);
    }
    Some(Event::StageFront {
        path: path.to_string(),
    })
}

/// `[天候: 雨]` / `[天候: 雪, 強さ=1.5]` / `[天候: なし]` の本体を分解する (#706)。
/// - 種類が `なし`（`none` も可）→ [`Event::WeatherExit`]（解除。後ろの kv は無視）
/// - 種類が空 → 不正な行としてイベントにしない（`None`）
/// - 未知の種類 → 警告を出してイベントにしない（`None`）。typo が無言で消えないようにする
/// - `強さ`/`intensity` は有限かつ正の数だけ採用し、0.1〜3.0 にクランプ。それ以外は無視（有効な値が無ければ既定 1.0）。複数あれば最後の有効値。
///   未知のキーは無視。
fn parse_weather_directive(content: &str) -> Option<Event> {
    let (kind_part, kv_part) = match content.split_once(',') {
        Some((k, rest)) => (k, Some(rest)),
        None => (content, None),
    };
    let name = kind_part.trim();
    if name.is_empty() {
        return None;
    }
    let kind = match name.to_lowercase().as_str() {
        "なし" | "none" => return Some(Event::WeatherExit),
        "雨" | "rain" => WeatherKind::Rain,
        "雪" | "snow" => WeatherKind::Snow,
        "桜" | "桜吹雪" | "sakura" => WeatherKind::Sakura,
        _ => {
            emit_warning(&format!(
                "[name-name-parser] warning: [天候: {name}] は未知の種類のため捨てた（雨/雪/桜/なし）"
            ));
            return None;
        }
    };
    let mut intensity = WEATHER_INTENSITY_DEFAULT;
    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            if let Some((k, v)) = raw.trim().split_once(['=', '＝']) {
                if matches!(k.trim(), "強さ" | "intensity") {
                    // 有効な値だけ採用する（最後の有効値が勝つ。無効な値は直前の値を壊さない）。
                    if let Some(n) = v
                        .trim()
                        .parse::<f32>()
                        .ok()
                        .filter(|n| n.is_finite() && *n > 0.0)
                    {
                        intensity = n.clamp(WEATHER_INTENSITY_MIN, WEATHER_INTENSITY_MAX);
                    }
                }
            }
        }
    }
    Some(Event::Weather { kind, intensity })
}

/// 先頭の `+` を許す、数字だけの文字列か（`u32::from_str` / `u64::from_str` が受け入れる範囲と同じ）。
fn is_unsigned_digits(t: &str) -> bool {
    let d = t.strip_prefix('+').unwrap_or(t);
    !d.is_empty() && d.bytes().all(|b| b.is_ascii_digit())
}

/// `[舞台回転: 時間=900]` の本体を分解する (#704 第2弾)。
/// `時間`/`duration` は `=`（全角 `＝` も可）または `:` 区切りの非負整数（ms）。0〜5000 にクランプし、
/// 数値でない・負値・小数・空は無視（既定 = `None`）。複数あれば最後の有効値。未知のキーは無視。
fn parse_stage_turn_directive(content: &str) -> Event {
    let mut duration_ms: Option<u32> = None;
    for raw in content.split(',') {
        if let Some((k, v)) = raw.trim().split_once(['=', '＝', ':']) {
            if matches!(k.trim(), "時間" | "duration") {
                let t = v.trim();
                match t.parse::<u64>() {
                    Ok(n) => duration_ms = Some(n.min(u64::from(STAGE_TURN_MAX_MS)) as u32),
                    // u64 を超える桁数の非負整数もクランプ（上限）として扱う。
                    Err(_) if is_unsigned_digits(t) => duration_ms = Some(STAGE_TURN_MAX_MS),
                    Err(_) => {}
                }
            }
        }
    }
    Event::StageTurn { duration_ms }
}

/// `[床: path]` / `[床: path, 高さ=0.3]` / `[床: なし]` の本体を分解する (#706 第2弾)。
/// - path が `なし` → [`Event::FloorExit`]（解除。後ろの kv は無視）
/// - path が空 → 不正な行としてイベントにしない（`None`）
/// - `高さ`/`height` は有限かつ正の数だけ採用し、0.05〜1.0 にクランプ。それ以外は無視（有効な値が無ければ既定 0.25）。
///   複数あれば最後の有効値。未知のキーは無視。
fn parse_floor_directive(content: &str) -> Option<Event> {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim();
    if path.is_empty() {
        return None;
    }
    if path == "なし" {
        return Some(Event::FloorExit);
    }
    let mut height = FLOOR_HEIGHT_DEFAULT;
    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            if let Some((k, v)) = raw.trim().split_once(['=', '＝']) {
                if matches!(k.trim(), "高さ" | "height") {
                    // 有効な値だけ採用する（最後の有効値が勝つ。無効な値は直前の値を壊さない）。
                    if let Some(n) = v
                        .trim()
                        .parse::<f32>()
                        .ok()
                        .filter(|n| n.is_finite() && *n > 0.0)
                    {
                        height = n.clamp(FLOOR_HEIGHT_MIN, FLOOR_HEIGHT_MAX);
                    }
                }
            }
        }
    }
    Some(Event::Floor {
        path: path.to_string(),
        height,
    })
}

/// `[動画: path]` / `[動画: path, 位置=中央, スケール=1.0, ループ=true, ミュート=false, フェード上=40, ...]`
/// の本体を分解する (#252)。`parse_background_directive` と同じく最初の `,` で path / kv を分離する。
/// キーは日本語（`位置` / `スケール` / `ループ` / `ミュート` / `フェード上/下/左/右`）と
/// 英語 alias（`position` / `scale` / `loop` / `mute` / `fade_top/bottom/left/right`）の両対応。
/// フェードは 0 / 非数値を None 扱い。bool は `true` / `false`、f32 は parse 失敗で None。
/// 未知のキーは silent skip する（後方互換重視）。
fn parse_video_directive(content: &str) -> Event {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim().to_string();

    let mut position: Option<String> = None;
    let mut scale: Option<f32> = None;
    let mut loop_: Option<bool> = None;
    let mut mute: Option<bool> = None;
    let mut fade_top: Option<u32> = None;
    let mut fade_bottom: Option<u32> = None;
    let mut fade_left: Option<u32> = None;
    let mut fade_right: Option<u32> = None;

    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            let pair = raw.trim();
            if pair.is_empty() {
                continue;
            }
            if let Some((k, v)) = pair.split_once('=') {
                let key = k.trim();
                let value = v.trim();
                // フェードは parse 成功かつ非ゼロのときだけ採用（0/不正は None）。
                let px = value.parse::<u32>().ok().filter(|&n| n > 0);
                match key {
                    "位置" | "position" if !value.is_empty() => {
                        position = Some(value.to_string());
                    }
                    "スケール" | "scale" => {
                        scale = value.parse::<f32>().ok().filter(|n| n.is_finite());
                    }
                    "ループ" | "loop" => loop_ = parse_bool_kv(value),
                    "ミュート" | "mute" => mute = parse_bool_kv(value),
                    "フェード上" | "fade_top" => fade_top = px,
                    "フェード下" | "fade_bottom" => fade_bottom = px,
                    "フェード左" | "fade_left" => fade_left = px,
                    "フェード右" | "fade_right" => fade_right = px,
                    _ => {}
                }
            }
        }
    }

    Event::Video {
        path,
        position,
        scale,
        loop_,
        mute,
        fade_top,
        fade_bottom,
        fade_left,
        fade_right,
    }
}

/// `遷移`/`transition` の値文字列を `EventImageTransition` に正規化する (#583/#599)。
/// タグの kv（`遷移=pixelate`）と frontmatter（`event_image_transition: "pixelate"`）の
/// 両方から共有される純粋関数。値は英語トークン固定 `fade`/`pixelate`（大小無視）、
/// それ以外（未知値・空文字）は既定 `Fade` に倒す。
fn normalize_event_image_transition(value: &str) -> EventImageTransition {
    match value.trim().to_ascii_lowercase().as_str() {
        "pixelate" => EventImageTransition::Pixelate,
        _ => EventImageTransition::Fade,
    }
}

/// `[イベント絵: path]` / `[イベント絵: path, 背面=keep, フェード=1400]` /
/// `[イベント絵: path, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true]` (#582) /
/// `[イベント絵: path, 遷移=pixelate, フェード=800]` (#583) の本体を分解する (#351)。
/// `parse_background_directive` / `parse_video_directive` と同じく最初の `,` で path / kv を分離する。
/// キーは日本語 `背面` / 英語 alias `back`（値は英語トークン固定 `hide`/`keep`、大小無視、未知値は
/// 既定 `Hide` に倒す）。フェードは BGM/SE と同じく `parse_fade_kv` を再利用する（単一のフェード値
/// のみ持つため、背景/動画の複数端フェードとは異なり専用の kv パーサを持たせる必要がない）。
///
/// #582 アンビエント演出フラグ（`ゆらぎ`/`wobble`、`ビネット`/`vignette`、`グロー`/`glow`、
/// `ろうそく`/`candle`）は、`フェード上/下/左/右` のように効果ごとに独立した bool kv
/// （`parse_bool_kv` で `true`/`false` を受理、`ループ=true`/`ミュート=false` と同じ書式）。
/// 個別に指定可能な要件（Issue #582）を満たすため単一の `演出=on` 集約キーにはしていない。
/// 未知のキーは silent skip する（後方互換重視）。
///
/// #583 遷移モード（`遷移`/`transition`、値は英語トークン固定 `fade`/`pixelate`、大小無視、
/// 未知値は既定 `Fade` に倒す）は `背面` と全く同じ流儀の単一キー kv。所要時間は新規パラメータを
/// 追加せず既存の `フェード`/`fade` を「遷移全体の所要時間」として再利用する（`fade_ms` フィールド
/// をそのまま使う）。`遷移=`/`transition=` が明示されていない場合は `default_transition`
/// （呼び出し元が渡す frontmatter `event_image_transition` の解決済み値、#599）を採用する —
/// タグ側の明示指定は常にこのデフォルトより優先される。
fn parse_event_image_directive(content: &str, default_transition: EventImageTransition) -> Event {
    let (path_part, kv_part) = match content.split_once(',') {
        Some((p, rest)) => (p, Some(rest)),
        None => (content, None),
    };
    let path = path_part.trim().to_string();

    let mut back = EventImageBack::Hide;
    let mut fade_ms: Option<u32> = None;
    let mut transition = default_transition;
    let mut effects = AmbientEffects::default();

    if let Some(kv) = kv_part {
        for raw in kv.split(',') {
            let pair = raw.trim();
            if pair.is_empty() {
                continue;
            }
            if let Some(n) = parse_fade_kv(pair, false) {
                fade_ms = Some(n);
                continue;
            }
            if let Some((k, v)) = pair.split_once('=') {
                let key = k.trim();
                if matches!(key, "背面" | "back") {
                    back = match v.trim().to_ascii_lowercase().as_str() {
                        "keep" => EventImageBack::Keep,
                        _ => EventImageBack::Hide,
                    };
                    continue;
                }
                if matches!(key, "遷移" | "transition") {
                    transition = normalize_event_image_transition(v);
                    continue;
                }
                if matches!(key, "ゆらぎ" | "wobble") {
                    if let Some(b) = parse_bool_kv(v) {
                        effects.wobble = b;
                    }
                    continue;
                }
                if matches!(key, "ビネット" | "vignette") {
                    if let Some(b) = parse_bool_kv(v) {
                        effects.vignette = b;
                    }
                    continue;
                }
                if matches!(key, "グロー" | "glow") {
                    if let Some(b) = parse_bool_kv(v) {
                        effects.glow = b;
                    }
                    continue;
                }
                if matches!(key, "ろうそく" | "candle") {
                    if let Some(b) = parse_bool_kv(v) {
                        effects.candle = b;
                    }
                }
            }
        }
    }

    Event::EventImage {
        path,
        back,
        fade_ms,
        transition,
        effects,
    }
}

/// `[イベント絵終了: フェード=700]` の引数部分を fade_ms として解釈する (#351)。
/// `parse_audio_fade_args`（BGM停止）と同じ流儀。bare 数字は受理しない
/// （このディレクティブに path が無いため曖昧さは無いが、構文は `フェード=` 固定で揃える）。
fn parse_event_image_exit_directive(content: &str) -> Event {
    let mut fade_ms: Option<u32> = None;
    for raw in content.split(',') {
        if let Some(n) = parse_fade_kv(raw, false) {
            fade_ms = Some(n);
        }
    }
    Event::EventImageExit { fade_ms }
}

/// `[カメラ: <mode>]` / `[カメラ: <mode>, 向き: <orientation>, 仰角: <elevation>]` を解釈する
/// (#681/#682)。
///
/// mode: `"シアター"` のときだけ `CameraMode::Theater`。それ以外（`"ノベル"`・省略・未知値）は
/// `CameraMode::Novel` にフォールバックする（`dialog_style`/`Blackout` と同じ後方互換パターン）。
///
/// orientation: `mode` が `Theater` のときだけ解釈する（`Novel` のときは `向き:` があっても無視し
/// 常に `None`）。`向き: 舞台` のときだけ `Some(CameraOrientation::Stage)`。それ以外
/// （`向き: 客席`・省略・未知値）は `None`（= 客席相当、既定）にフォールバックする。
///
/// elevation: `orientation` と同じ扱い。`mode` が `Theater` のときだけ解釈する（`Novel` のときは
/// `仰角:` があっても無視し常に `None`）。`仰角: 見上げ` は `Some(CameraElevation::LookUp)`、
/// `仰角: 見下ろし` は `Some(CameraElevation::LookDown)`。それ以外（`仰角: 水平`・省略・未知値）は
/// `None`（= 水平相当、既定）にフォールバックする。
///
/// zoom (#702): `ズーム: <キャラ名>` で対象キャラへ寄る。`mode` が `Theater` のときだけ解釈する。
/// 空値・`全景`・省略は `None`（全景）。`強さ: <倍率>`（有限かつ正の数）は対象指定があるときだけ
/// `zoom_strength` に保持され、省略時は `None`（ランタイム既定倍率）。
fn parse_camera_mode_directive(content: &str) -> Event {
    let mut parts = content.split(',');
    let mode = match parts.next().unwrap_or("").trim() {
        "シアター" => CameraMode::Theater,
        _ => CameraMode::Novel,
    };

    let mut orientation = None;
    let mut elevation = None;
    let mut zoom: Option<String> = None;
    let mut zoom_strength: Option<f32> = None;
    if mode == CameraMode::Theater {
        for part in parts {
            let trimmed = part.trim();
            if let Some(v) = trimmed.strip_prefix("向き:") {
                if v.trim() == "舞台" {
                    orientation = Some(CameraOrientation::Stage);
                }
            } else if let Some(v) = trimmed.strip_prefix("仰角:") {
                match v.trim() {
                    "見上げ" => elevation = Some(CameraElevation::LookUp),
                    "見下ろし" => elevation = Some(CameraElevation::LookDown),
                    _ => {}
                }
            } else if let Some(v) = trimmed.strip_prefix("ズーム:") {
                // #702: 空値・`全景` は全景（None）。それ以外はキャラ名として保持する。
                // 後勝ち: `ズーム: A, ズーム: 全景` は全景に戻る。
                let name = v.trim();
                zoom = if name.is_empty() || name == "全景" {
                    None
                } else {
                    Some(name.to_string())
                };
            } else if let Some(v) = trimmed.strip_prefix("強さ:") {
                // #702: 有限かつ正の値のみ受理（範囲のクランプはランタイム）。不正値は無視して既定倍率。
                if let Ok(n) = v.trim().parse::<f32>() {
                    if n.is_finite() && n > 0.0 {
                        zoom_strength = Some(n);
                    }
                }
            }
        }
    }
    // 強さは対象指定があるときだけ意味を持つ（全景に強さだけ残る非対称 round-trip を避ける）。
    if zoom.is_none() {
        zoom_strength = None;
    }

    Event::CameraMode {
        mode,
        orientation,
        elevation,
        zoom,
        zoom_strength,
    }
}

/// `[テロップ: 本文, 位置=右下, 秒=4, 種別=しおり]` を解釈する (#674)。
/// `parse_event_image_directive` の kv 流儀を踏襲するが、既知キー（位置/秒/種別）に一致しない
/// 断片は破棄せず本文へ戻す（`,` で再結合）。本文が全角読点・カンマを含んでいても、あるいは
/// 誤って ASCII カンマを含んでいても、既知キーと衝突しない限り本文として保持される。
/// 本文は trim 済みで空になった場合はディレクティブ自体を無視する（不正ディレクティブの既存扱いに揃える）。
fn parse_telop_directive(content: &str) -> Option<Event> {
    let mut position = TelopPosition::default();
    // 既定 4 秒 (#674)。`models::default_telop_seconds`（serde 既定・非 pub）と同値。
    let mut seconds: u32 = 4;
    let mut kind: Option<String> = None;
    let mut body_parts: Vec<&str> = Vec::new();

    for raw in content.split(',') {
        let pair = raw.trim();
        if let Some((k, v)) = pair.split_once('=') {
            let key = k.trim();
            if matches!(key, "位置" | "position") {
                position = normalize_telop_position(v.trim());
                continue;
            }
            if matches!(key, "秒" | "sec" | "seconds") {
                seconds = parse_telop_seconds(v.trim());
                continue;
            }
            if matches!(key, "種別" | "kind") {
                let kv = v.trim();
                if !kv.is_empty() {
                    kind = Some(kv.to_string());
                }
                continue;
            }
        }
        body_parts.push(raw);
    }

    let text = body_parts.join(",").trim().to_string();
    if text.is_empty() {
        return None;
    }

    Some(Event::Telop {
        text,
        position,
        seconds,
        kind,
    })
}

/// `位置=` / `position=` の値を正規化する (#674)。日本語4種＋英語 alias（大小無視）のみ受理し、
/// それ以外は既定 `BottomRight` にフォールバックする。
fn normalize_telop_position(value: &str) -> TelopPosition {
    match value.to_ascii_lowercase().as_str() {
        "左上" | "top-left" => TelopPosition::TopLeft,
        "右上" | "top-right" => TelopPosition::TopRight,
        "左下" | "bottom-left" => TelopPosition::BottomLeft,
        _ => TelopPosition::BottomRight,
    }
}

/// `秒=` / `sec=` / `seconds=` の値を解釈する (#674)。数値としてパースできない場合は既定 4 に
/// フォールバックし、パースできた場合は `[1, 30]` にクランプする。
fn parse_telop_seconds(value: &str) -> u32 {
    match value.parse::<u32>() {
        Ok(n) => n.clamp(1, 30),
        Err(_) => 4,
    }
}

/// `true` / `false`（大文字小文字無視）を bool に解釈する (#252)。それ以外は None。
fn parse_bool_kv(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "true" => Some(true),
        "false" => Some(false),
        _ => None,
    }
}

/// `[BGM停止: 2000]` / `[BGM停止: フェード=2000]` の引数部分を fade_ms として解釈する (#145)。
/// bare 数字 / `フェード=` / `fade=` を受理。複数指定時は最後の有効値が勝つ。
fn parse_audio_fade_args(content: &str) -> Option<u32> {
    let mut fade_ms: Option<u32> = None;
    for raw in content.split(',') {
        if let Some(n) = parse_fade_kv(raw, true) {
            fade_ms = Some(n);
        }
    }
    fade_ms
}

fn parse_shake_directive(content: &str) -> Option<Event> {
    let mut intensity_px: u32 = 10;
    let mut duration_ms: u32 = 500;

    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            match k.trim() {
                "intensity" | "強度" => {
                    if let Ok(v) = v.trim().parse() {
                        intensity_px = v;
                    }
                }
                "duration" | "時間" => {
                    if let Ok(v) = v.trim().parse() {
                        duration_ms = v;
                    }
                }
                _ => {}
            }
        }
    }

    Some(Event::Shake {
        intensity_px,
        duration_ms,
    })
}

/// `[フラッシュ: color=..., alpha=..., duration=..., area=x,y,w,h, strobe=N, interval=ms]` を
/// 解釈する (#693 でエリア限定・ストロボ拡張)。
///
/// `area=x,y,w,h` はカンマ区切り4値のため、既存の「`content.split(',')` で単純に kv ペアへ
/// 分解する」やり方（`SE` の候補パス列挙等と同じ発想の逆）では壊れる。トークン列を index で
/// 走査し、`area=` を見つけたら続く `=` を含まない bare トークンを（4つ揃うまで）追加で
/// 消費する方式にする。4つ揃わない・数値変換に失敗した場合は `area` を設定せず、消費されな
/// かった残りのトークンは通常どおり1つずつ処理される（`=` を含まないので黙って無視される、
/// 既存の不正トークン耐性と同じ）。
fn parse_flash_directive(content: &str) -> Option<Event> {
    let mut color = "#ffffff".to_string();
    let mut alpha: f32 = 0.8;
    let mut duration_ms: u32 = 300;
    let mut area: Option<FlashArea> = None;
    let mut strobe: u32 = 1;
    let mut interval_ms: Option<u32> = None;

    let tokens: Vec<&str> = content.split(',').collect();
    let mut i = 0;
    while i < tokens.len() {
        let pair = tokens[i].trim();
        if pair.is_empty() {
            i += 1;
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            let v = v.trim();
            match k.trim() {
                "color" | "色" => color = v.to_string(),
                "alpha" | "不透明度" => {
                    if let Ok(n) = v.parse() {
                        alpha = n;
                    }
                }
                "duration" | "時間" => {
                    if let Ok(n) = v.parse() {
                        duration_ms = n;
                    }
                }
                "area" | "エリア" => {
                    let mut parts = vec![v.to_string()];
                    let mut j = i + 1;
                    while parts.len() < 4 && j < tokens.len() {
                        let next = tokens[j].trim();
                        if next.is_empty() || next.contains('=') {
                            break;
                        }
                        parts.push(next.to_string());
                        j += 1;
                    }
                    if parts.len() == 4 {
                        if let (Ok(x), Ok(y), Ok(w), Ok(h)) = (
                            parts[0].parse::<f32>(),
                            parts[1].parse::<f32>(),
                            parts[2].parse::<f32>(),
                            parts[3].parse::<f32>(),
                        ) {
                            area = Some(FlashArea { x, y, w, h });
                            // 消費した bare トークン分だけ余分に読み進める（末尾の i += 1 と合わせて j へ）。
                            i = j - 1;
                        }
                    }
                }
                "strobe" | "ストロボ" => {
                    if let Ok(n) = v.parse::<u32>() {
                        strobe = n.max(1);
                    }
                }
                "interval" | "間隔" => {
                    if let Ok(n) = v.parse::<u32>() {
                        interval_ms = Some(n);
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }

    Some(Event::Flash {
        color,
        alpha,
        duration_ms,
        area,
        strobe,
        interval_ms,
    })
}

/// `[スポットライト: 対象=名前, color=#ffffff, radius=0.2]` を解釈する (#693)。
/// 全キー省略可能（`[スポットライト:]` は画面中央に白・既定半径で点灯、フロント側の解釈）。
fn parse_spotlight_directive(content: &str) -> Event {
    let mut target: Option<String> = None;
    let mut color = "#ffffff".to_string();
    let mut radius: f32 = 0.2;

    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            let v = v.trim();
            match k.trim() {
                "target" | "対象" => {
                    if !v.is_empty() {
                        target = Some(v.to_string());
                    }
                }
                "color" | "色" => color = v.to_string(),
                "radius" | "半径" => {
                    if let Ok(n) = v.parse() {
                        radius = n;
                    }
                }
                _ => {}
            }
        }
    }

    Event::Spotlight {
        target,
        color,
        radius,
    }
}

/// `[紙人形輪郭: オン]` / `[紙人形輪郭: オフ]` / `[紙人形輪郭: オン, color=#000000, width=3]` を
/// 解釈する (#699)。
///
/// 先頭 bare トークンが `"オン"` のときだけ `enabled: true`（それ以外——`"オフ"`・省略・未知値——は
/// `false`、`dialog_style`/`Blackout` と同じ後方互換パターン）。`color=`/`width=` は
/// `enabled: true` のときだけ解釈する（`parse_camera_mode_directive` が `mode == Theater` の
/// ときだけ `向き:`/`仰角:` を見るのと同じ非対称 round-trip 対策）。英語キー `color`/`width` の
/// 他に日本語キー `色`/`太さ` も受理する（`parse_flash_directive` と同じ両対応）。
fn parse_paper_doll_outline_directive(content: &str) -> Event {
    let mut parts = content.split(',');
    let enabled = parts.next().unwrap_or("").trim() == "オン";

    let mut color: Option<String> = None;
    let mut thickness: Option<f32> = None;
    if enabled {
        for part in parts {
            let trimmed = part.trim();
            if let Some((k, v)) = trimmed.split_once('=') {
                let v = v.trim();
                match k.trim() {
                    "color" | "色" => {
                        if !v.is_empty() {
                            color = Some(v.to_string());
                        }
                    }
                    "width" | "太さ" => {
                        if let Ok(n) = v.parse::<f32>() {
                            thickness = Some(n);
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    Event::PaperDollOutline {
        enabled,
        color,
        thickness,
    }
}

/// `[幕: caution.png]` / `[幕: caution.png, 手前にキャラ]` / `[幕: 上げる]` を解釈する (#697)。
///
/// 第一引数（カンマ区切り最初のトークン）が `"上げる"` のときだけ `Event::CurtainUp`
/// （`Spotlight`/`SpotlightOff` と同じ「オン系は設定値を持つ、オフ系は専用の空イベント」
/// パターン）。それ以外は第一引数を画像パスとして `Event::Curtain` を返す（幕を降ろす）。
/// 第二引数以降に `手前にキャラ` トークンがあれば `characters_in_front: true`
/// （カーテンコール用、キャラより奥に配置）。
fn parse_curtain_directive(content: &str) -> Event {
    let mut parts = content.split(',');
    let first = parts.next().unwrap_or("").trim();
    if first == "上げる" {
        return Event::CurtainUp;
    }

    let path = first.to_string();
    let mut characters_in_front = false;
    for part in parts {
        if part.trim() == "手前にキャラ" {
            characters_in_front = true;
        }
    }

    Event::Curtain {
        path,
        characters_in_front,
    }
}

fn parse_fade_directive(content: &str) -> Option<Event> {
    let mut target = "all".to_string();
    let mut color = "#000000".to_string();
    let mut from_alpha: f32 = 0.0;
    let mut to_alpha: f32 = 1.0;
    let mut duration_ms: u32 = 500;

    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            match k.trim() {
                "target" | "対象" => target = v.trim().to_string(),
                "color" | "色" => color = v.trim().to_string(),
                "from" | "開始" => {
                    if let Ok(v) = v.trim().parse() {
                        from_alpha = v;
                    }
                }
                "to" | "終了" => {
                    if let Ok(v) = v.trim().parse() {
                        to_alpha = v;
                    }
                }
                "duration" | "時間" => {
                    if let Ok(v) = v.trim().parse() {
                        duration_ms = v;
                    }
                }
                _ => {}
            }
        }
    }

    Some(Event::Fade {
        target,
        color,
        from_alpha,
        to_alpha,
        duration_ms,
    })
}

fn parse_animate_directive(content: &str) -> Option<Event> {
    use crate::models::Easing;

    let mut target: Option<String> = None;
    let mut dx: Option<String> = None;
    let mut dy: Option<String> = None;
    let mut rotation: Option<String> = None;
    let mut scale: Option<f32> = None;
    let mut duration_ms: Option<u32> = None;
    let mut easing = Easing::Linear;

    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        let (key, value) = match pair.split_once('=') {
            Some((k, v)) => (k.trim(), v.trim()),
            None => return None, // 不正な構文
        };
        match key {
            "target" | "対象" => target = Some(value.to_string()),
            "x" => dx = Some(value.to_string()),
            "y" => dy = Some(value.to_string()),
            "rotation" | "回転" => rotation = Some(value.to_string()),
            "scale" | "拡縮" => scale = value.parse().ok(),
            "duration" | "時間" => duration_ms = value.parse().ok(),
            "easing" => {
                easing = parse_easing(value).unwrap_or(Easing::Linear);
            }
            _ => {} // 未知キーは silent skip
        }
    }

    let target = target?;
    let duration_ms = duration_ms?;
    Some(Event::Animate {
        target,
        dx,
        dy,
        rotation,
        scale,
        duration_ms,
        easing,
    })
}

/// easing キーワードを Easing に解釈する (#134 / #268)。
/// 英語表記（linear / ease-out / easeoutback 等）と日本語表記（オーバーシュート）を受理。
/// 未知の値は None（呼び出し側で Linear 等にフォールバック）。
fn parse_easing(value: &str) -> Option<crate::models::Easing> {
    use crate::models::Easing;
    // オーバーシュートは日本語表記のため lowercase 化前に判定する。
    if value == "オーバーシュート" {
        return Some(Easing::EaseOutBack);
    }
    match value.to_ascii_lowercase().as_str() {
        "linear" => Some(Easing::Linear),
        "ease-in" | "easein" => Some(Easing::EaseIn),
        "ease-out" | "easeout" => Some(Easing::EaseOut),
        "ease-in-out" | "easeinout" => Some(Easing::EaseInOut),
        "ease-out-back" | "easeoutback" => Some(Easing::EaseOutBack),
        _ => None,
    }
}

/// `[文字演出: target, …]` をパースする (#268)。
///
/// `[アニメ]` のグリフ単位版。プリセット（効果=爆発/タイプ）と素のプリミティブ
/// （dy=/scale= 等 + 間隔/速度/duration/easing）の 2 層。必須は target のみで、
/// プリセット既定値の展開は TS ランタイム側で行う（parser は値を素直に持たせるだけ）。
/// 日本語キー（効果/間隔/速度/対象/拡縮/不透明度/回転/時間）＋英語エイリアス
/// （effect/stagger/speed/target/scale/alpha/rotation/duration）に両対応。
/// target 欠落時は directive を捨てる（Animate の作法に揃える）。
fn parse_text_effect_directive(content: &str) -> Option<Event> {
    use crate::models::TextEffectPreset;

    let mut target: Option<String> = None;
    let mut effect: Option<TextEffectPreset> = None;
    let mut stagger_ms: Option<u32> = None;
    let mut ms_per_char: Option<u32> = None;
    let mut dx: Option<String> = None;
    let mut dy: Option<String> = None;
    let mut rotation: Option<String> = None;
    let mut scale: Option<f32> = None;
    let mut alpha: Option<f32> = None;
    let mut duration_ms: Option<u32> = None;
    let mut easing: Option<crate::models::Easing> = None;
    // #271: タイプ末尾の点滅カーソル（効果=タイプ 専用）。
    let mut cursor: Option<bool> = None;
    let mut blink_ms: Option<u32> = None;
    let mut cursor_color: Option<String> = None;

    let mut first = true;
    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        // 先頭要素が `=` を含まない bare 値なら target とみなす
        //（`[文字演出: Title, 効果=爆発]` の `Title`）。
        match pair.split_once('=') {
            None => {
                if first {
                    target = Some(pair.to_string());
                }
                // bare 値が 2 つ目以降に来る不正構文は silent skip
            }
            Some((k, v)) => {
                let key = k.trim();
                let value = v.trim();
                match key {
                    "target" | "対象" => target = Some(value.to_string()),
                    "effect" | "効果" => {
                        // to_ascii_lowercase は ASCII のみ小文字化し非 ASCII は素通しするため、
                        // 英語別名は大小無視で、日本語キーワードはそのまま一致する。
                        effect = match value.to_ascii_lowercase().as_str() {
                            "explode" | "爆発" => Some(TextEffectPreset::Explode),
                            "typewriter" | "タイプ" => Some(TextEffectPreset::Typewriter),
                            _ => None, // 未知プリセットは silent skip
                        };
                    }
                    "stagger" | "間隔" => stagger_ms = value.parse().ok(),
                    "speed" | "速度" => ms_per_char = value.parse().ok(),
                    "x" | "dx" => dx = Some(value.to_string()),
                    "y" | "dy" => dy = Some(value.to_string()),
                    "rotation" | "回転" => rotation = Some(value.to_string()),
                    "scale" | "拡縮" => scale = value.parse().ok(),
                    "alpha" | "不透明度" => alpha = value.parse().ok(),
                    "duration" | "時間" => duration_ms = value.parse().ok(),
                    "easing" => easing = parse_easing(value),
                    // #271: カーソル on/off。on / true / 表示 を真、off / false / なし を偽に倒す。
                    "cursor" | "カーソル" => cursor = parse_on_off(value),
                    "blink" | "点滅" => blink_ms = value.parse().ok(),
                    "cursor_color" | "カーソル色" => cursor_color = Some(value.to_string()),
                    _ => {} // 未知キーは silent skip
                }
            }
        }
        first = false;
    }

    let target = target?;
    Some(Event::TextEffect {
        target,
        effect,
        stagger_ms,
        ms_per_char,
        dx,
        dy,
        rotation,
        scale,
        alpha,
        duration_ms,
        easing,
        cursor,
        blink_ms,
        cursor_color,
    })
}

/// on/off 系キーワードを bool に解釈する (#271)。
/// `on` / `true` / `表示` / `あり` を true、`off` / `false` / `なし` を false に倒す。
/// 未知の値は None（呼び出し側でフィールド未設定 = 既定挙動）。
fn parse_on_off(value: &str) -> Option<bool> {
    match value.to_ascii_lowercase().as_str() {
        "on" | "true" | "表示" | "あり" => Some(true),
        "off" | "false" | "なし" => Some(false),
        _ => None,
    }
}

/// `[下線: target, …]` をパースする (#270)。
///
/// orber OP タイトルカードの下線ビーム。`[文字演出]` とは別系統の図形プリミティブ。
/// 必須は target のみ（bare 先頭値でも可）。プリセット既定値の展開は TS 側で行い、
/// parser は指定された値を素直に持たせる。日本語キー（対象/色/太さ/時間/余白）＋
/// 英語エイリアス（target/color/thickness/duration/offset）に両対応。
/// target 欠落時は directive を捨てる（Animate / TextEffect の作法に揃える）。
fn parse_underline_directive(content: &str) -> Option<Event> {
    let mut target: Option<String> = None;
    let mut color: Option<String> = None;
    let mut thickness: Option<u32> = None;
    let mut duration_ms: Option<u32> = None;
    let mut offset: Option<u32> = None;
    let mut easing: Option<crate::models::Easing> = None;

    let mut first = true;
    for raw_pair in content.split(',') {
        let pair = raw_pair.trim();
        if pair.is_empty() {
            continue;
        }
        // 先頭要素が `=` を含まない bare 値なら target とみなす
        //（`[下線: Title, 色=#1a4a7a]` の `Title`）。
        match pair.split_once('=') {
            None => {
                if first {
                    target = Some(pair.to_string());
                }
                // bare 値が 2 つ目以降に来る不正構文は silent skip
            }
            Some((k, v)) => {
                let key = k.trim();
                let value = v.trim();
                match key {
                    "target" | "対象" => target = Some(value.to_string()),
                    "color" | "色" => color = Some(value.to_string()),
                    "thickness" | "太さ" => thickness = value.parse().ok(),
                    "duration" | "時間" => duration_ms = value.parse().ok(),
                    "offset" | "余白" => offset = value.parse().ok(),
                    "easing" => easing = parse_easing(value),
                    _ => {} // 未知キーは silent skip
                }
            }
        }
        first = false;
    }

    let target = target?;
    Some(Event::Underline {
        target,
        color,
        thickness,
        duration_ms,
        offset,
        easing,
    })
}

/// `[ラベル: text, …]` をパースする (#274)。
///
/// orber OP タイトルカードの肩書 / 名前のような単独色付きラベル。先頭の bare 値を text と
/// みなし（kv ではない）、残りを色/位置/サイズ/id/font の kv で受ける。日本語キー＋英語
/// エイリアスに両対応。空値ガード（`if !v.is_empty()`）は TitleShow の属性と同形にして、
/// `色=` のような空値を None に倒す。text が空文字でも Label として保持する
/// （描画側で text 空は無視するが round-trip では構文を残す）。
/// `揃え` / `align` の値を `left` / `center` / `right` に正規化する (#275)。
/// 日本語 `左`/`中央`/`右` と英語 `left`/`center`/`right`（大文字 ゆれ許容）を受ける。
/// 未知の値は None（指定なし扱い = 中央）。
fn normalize_align(value: &str) -> Option<String> {
    match value.trim() {
        "左" | "left" | "Left" => Some("left".to_string()),
        "中央" | "中" | "center" | "Center" | "centre" | "Centre" => Some("center".to_string()),
        "右" | "right" | "Right" => Some("right".to_string()),
        _ => None,
    }
}

/// 位置 override 用の比率 (0..1) を float としてパースする (#275)。
/// 有限数 かつ 0..1（両端含む）のみ採用。範囲外・非数値・NaN/Infinity は None。
fn parse_ratio(value: &str) -> Option<f64> {
    let n = value.trim().parse::<f64>().ok()?;
    if n.is_finite() && (0.0..=1.0).contains(&n) {
        Some(n)
    } else {
        None
    }
}

/// ラベル / タイトル本文の bare 値を取り出す (#275)。
///
/// `"..."` で囲まれていたら外側のダブルクオート 1 対を剥がし、**内側は trim しない**
/// （前後スペースを保持）。これにより `[ラベル: "$ ", …]` の `"$ "` のように、プロンプト
/// 記号末尾のスペースを保てる（trim で消えるとグリフ演出のコマンドが `$` に密着する実害）。
/// クオートで囲まれていなければ従来どおり trim した値を返す。`split(',')` は呼び出し側の
/// まま（クオート内カンマは非対応 = スコープ外）。
fn extract_label_text(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        trimmed[1..trimmed.len() - 1].to_string()
    } else {
        trimmed.to_string()
    }
}

fn parse_label_directive(content: &str) -> Option<Event> {
    let mut text = String::new();
    let mut color: Option<String> = None;
    let mut position: Option<String> = None;
    let mut size: Option<u32> = None;
    let mut id: Option<String> = None;
    let mut font_family: Option<String> = None;
    let mut align: Option<String> = None;
    let mut after: Option<String> = None;
    let mut x: Option<f64> = None;
    let mut y: Option<f64> = None;

    let mut first = true;
    for raw in content.split(',') {
        if first {
            first = false;
            // クオート対応 (#275): `"..."` 内は trim せず前後スペースを保つ。
            text = extract_label_text(raw);
            continue;
        }
        let part = raw.trim();
        if let Some((k, v)) = part.split_once('=') {
            let value = v.trim();
            match k.trim() {
                "color" | "色" if !value.is_empty() => {
                    color = Some(value.to_string());
                }
                "position" | "位置" if !value.is_empty() => {
                    position = Some(value.to_string());
                }
                // サイズ=0 は fontSize 0 になり描画が潰れるため None に倒す (#275)。
                "size" | "サイズ" => size = value.parse::<u32>().ok().filter(|&n| n > 0),
                "id" if !value.is_empty() => {
                    id = Some(value.to_string());
                }
                "font" | "font_family" | "フォント" if !value.is_empty() => {
                    font_family = Some(value.to_string());
                }
                // テキスト揃え (#275)。正規化して保持。未知値は無視（中央扱い）。
                "align" | "揃え" if !value.is_empty() => {
                    align = normalize_align(value);
                }
                // 隣接配置 (#275)。参照ラベル id の右端に接続。
                "after" | "後ろ" if !value.is_empty() => {
                    after = Some(value.to_string());
                }
                // 位置 override (#275)。範囲外・非数値はフォールバック（None のまま）。
                "x" => x = parse_ratio(value),
                "y" => y = parse_ratio(value),
                _ => {} // 未知キーは silent skip
            }
        }
    }

    Some(Event::Label {
        text,
        color,
        position,
        size,
        id,
        font_family,
        align,
        after,
        x,
        y,
    })
}

/// `[画像: path, …]` をパースする (#274)。
///
/// orber OP タイトルカードのアバターのような単独画像。先頭の bare 値を path とみなす。
/// `円形` / `circle` は値なしフラグ（`[画像: a.png, 円形]`）でも `形状=円形` でも書ける。
/// 値なしの bare トークン `円形` / `circle` を shape="円形" として拾う。path 欠落（空文字）
/// 時は directive を捨てる（画像は path 必須）。
///
/// `遷移`/`transition` (#628) は `EventImage`（#583）と同じ `normalize_event_image_transition`
/// を再利用する。ただし `Image` はフロントマターデフォルトの解決を受けないため、未指定時は
/// 常に `EventImageTransition::Fade` に倒す（models.rs の `Event::Image` doc 参照）。
/// `フェード`/`fade` は BGM/SE/EventImage と同じ `parse_fade_kv` を再利用する。
fn parse_image_directive(content: &str) -> Option<Event> {
    let mut path = String::new();
    let mut position: Option<String> = None;
    let mut shape: Option<String> = None;
    let mut size: Option<u32> = None;
    let mut id: Option<String> = None;
    let mut x: Option<f64> = None;
    let mut y: Option<f64> = None;
    let mut transition = EventImageTransition::Fade;
    let mut fade_ms: Option<u32> = None;

    let mut first = true;
    for raw in content.split(',') {
        let part = raw.trim();
        if first {
            first = false;
            path = part.to_string();
            continue;
        }
        if part.is_empty() {
            continue;
        }
        if let Some(n) = parse_fade_kv(part, false) {
            fade_ms = Some(n);
            continue;
        }
        match part.split_once('=') {
            None => {
                // 値なし bare トークン: 円形 / circle を形状フラグとして拾う。
                if part == "円形" || part == "circle" {
                    shape = Some("円形".to_string());
                }
                // それ以外の bare 値は silent skip。
            }
            Some((k, v)) => {
                let value = v.trim();
                match k.trim() {
                    "position" | "位置" if !value.is_empty() => {
                        position = Some(value.to_string());
                    }
                    // 形状=円形 / shape=circle も受ける。値は `円形` に正規化する。
                    "shape" | "形状" if (value == "円形" || value == "circle") => {
                        shape = Some("円形".to_string());
                    }
                    "size" | "サイズ" => size = value.parse().ok(),
                    "id" if !value.is_empty() => {
                        id = Some(value.to_string());
                    }
                    // 位置 override (#275)。範囲外・非数値はフォールバック（None のまま）。
                    "x" => x = parse_ratio(value),
                    "y" => y = parse_ratio(value),
                    // 遷移モード (#628)。未指定時は既定 Fade（frontmatter デフォルトは受けない）。
                    "遷移" | "transition" => {
                        transition = normalize_event_image_transition(value);
                    }
                    _ => {} // 未知キーは silent skip
                }
            }
        }
    }

    if path.is_empty() {
        return None;
    }
    Some(Event::Image {
        path,
        position,
        shape,
        size,
        id,
        x,
        y,
        transition,
        fade_ms,
    })
}

fn parse_flag_value(s: &str) -> FlagValue {
    if s == "true" {
        return FlagValue::Bool(true);
    }
    if s == "false" {
        return FlagValue::Bool(false);
    }
    if let Ok(n) = s.parse::<f64>() {
        return FlagValue::Number(n);
    }
    FlagValue::String(unquote(s))
}

/// 台詞本文の行頭エスケープを外す (#973)。行頭の `\` を 1 つだけ剥がして生の本文に戻す。
/// emitter 側 (`escape_body_line`) が、本文行頭が構文記号 (`**` `[` `## ` `> ` `>` `---` `\`) の
/// ときに `\` を 1 つ前置する。`\` 始まりの行は打ち切り判定にもトップレベル分岐にも当たらない。
fn unescape_body_line(line: &str) -> String {
    line.strip_prefix('\\').unwrap_or(line).to_string()
}

fn is_speaker_line(line: &str) -> bool {
    // **Name** ... : pattern (but not expression change with →)
    if line.contains('→') {
        return false;
    }
    // Must have ** ... ** and end with :
    if line.contains("**:") {
        return true;
    }
    if line.ends_with(':') || line.ends_with('：') {
        // **Name** (expr, pos):
        return true;
    }
    false
}

/// 話者行のオプション (`フィット` / `fit` / `fit=true`) がフィット指定かどうかを判定する (#294)。
/// トークン単独（`フィット` / `fit`）か `key=true` の形を真と認める。`fit=false` は偽。
fn is_fit_token(token: &str) -> bool {
    let t = token.trim();
    let (key, val) = match t.split_once('=') {
        Some((k, v)) => (k.trim(), Some(v.trim())),
        None => (t, None),
    };
    if key != "fit" && key != "フィット" {
        return false;
    }
    match val {
        // `フィット` / `fit` 単独はトークン存在 = true。
        None => true,
        // `fit=true` 系は true、それ以外（`fit=false` など）は false。
        Some(v) => matches!(v.to_ascii_lowercase().as_str(), "true" | "1" | "on" | "yes"),
    }
}

/// 話者行/登場ディレクティブのオプションに書かれた `depth:` / `depth=N` トークンかどうかを判定し、
/// パース済み値を返す (#694)。`is_fit_token` と同じキー分離パターン（コロン・イコール両対応）。
///
/// 戻り値は「このトークンが depth 指定かどうか」と「パース済み値」を分けて返す:
/// - `None` = depth トークンではない（キーが `depth` に一致しない。呼び出し側は position 等の
///   位置取り対象として残す）。
/// - `Some(None)` = depth トークンだが値が非数値/NaN/Infinity/省略（呼び出し側で 0.0 に
///   フォールバックする。背景板/大道具の `depth:` と同じ方針）。
/// - `Some(Some(v))` = 有効な depth 値。
fn parse_depth_token(token: &str) -> Option<Option<f32>> {
    let t = token.trim();
    let (key, val) = match t.split_once(':').or_else(|| t.split_once('=')) {
        Some((k, v)) => (k.trim(), Some(v.trim())),
        None => (t, None),
    };
    if key != "depth" {
        return None;
    }
    Some(
        val.and_then(|v| v.parse::<f32>().ok())
            .filter(|n| n.is_finite()),
    )
}

fn parse_speaker_line(line: &str) -> (String, Option<String>, Option<String>, bool, Option<f32>) {
    // Extract character name between ** **
    let after_stars = &line[2..]; // skip leading **
    let name_end = after_stars.find("**").unwrap_or(after_stars.len());
    let character = after_stars[..name_end].to_string();

    let rest = &after_stars[name_end + 2..]; // after closing **
    let rest = rest.trim();

    // Check for parenthesized attributes: (expression, position, フィット, depth: N):
    if let Some(paren_start) = rest.find('(') {
        if let Some(paren_end) = rest.find(')') {
            let attrs = &rest[paren_start + 1..paren_end];
            let (expression, position, fit, depth) = parse_character_attrs(attrs);
            return (character, expression, position, fit, depth);
        }
    }

    (character, None, None, false, None)
}

/// 括弧内の立ち絵属性 `expression, position, フィット?, depth: N?` をパースする (#294 / #401 / #694)。
/// 話者タグ (`parse_speaker_line`) と登場ディレクティブ (`parse_enter_directive`) の共通処理。
/// フィット (#294) と depth (#694) はどちらも位置取りに参加しないオプショントークンなので、
/// まず全トークンから抜き出して位置取りから除外する。残ったトークンを従来どおり
/// expression=先頭 / position=2 番目 の位置取りで読む。
fn parse_character_attrs(attrs: &str) -> (Option<String>, Option<String>, bool, Option<f32>) {
    let mut fit = false;
    let mut depth: Option<f32> = None;
    let positional: Vec<&str> = attrs
        .split(',')
        .filter(|s| {
            if is_fit_token(s) {
                fit = true;
                false
            } else if let Some(parsed) = parse_depth_token(s) {
                depth = parsed;
                false
            } else {
                true
            }
        })
        .collect();
    let expression = positional.first().map(|s| s.trim().to_string());
    let position = positional.get(1).map(|s| s.trim().to_string());
    (expression, position, fit, depth)
}

/// `[登場: 名前 (sprite/表情, 位置)]` / `[登場: 名前 (sprite/表情, 位置), 上手から]` /
/// `[登場: 名前, 上手から]` の本体（`登場:` 以降）をパースして `Enter` Event を作る (#401 / #684)。
/// 話者タグ `名前 (expression, position, フィット?)` と同じ属性書式を `parse_character_attrs` で共有する。
/// 本文は持たない（無言で立ち絵を出す）。名前が空なら None（無効 = 何も emit しない）。
///
/// 括弧の扱いは話者タグ (`parse_speaker_line`) に揃える: **両括弧が揃う時だけ属性を読む**。
/// `(` があっても対応する（`(` より後ろの）`)` が無ければ属性を読まず、名前のみ
/// （expression/position=None）として扱う。こうすると閉じ括弧の欠けた malformed 入力は
/// engine の実表示ガード（character && expression && position）で立ち絵を出さない silent skip に落ちる。
/// 括弧が無ければ元々属性なし（名前だけの Enter）で、正常系（両括弧が揃う）は現状維持。
///
/// 方向トークン (#684) は、括弧ありのときは閉じ括弧より後ろ（例: `), 上手から`）、括弧なしのときは
/// 最初の `,` より後ろ（例: `トモ, 上手から`）を見る。**修正**: 括弧なしブランチは従来
/// `content.to_string()` を丸ごと名前にしていたため `[登場: トモ, 上手から]` の名前が壊れていた
/// （`"トモ, 上手から"` になっていた）。`split_once(',')` で名前と方向トークン候補を分離する。
fn parse_enter_directive(content: &str) -> Option<Event> {
    let content = content.trim();
    let (character, expression, position, fit, depth, direction_part) =
        if let Some(paren_start) = content.find('(') {
            let name = content[..paren_start].trim().to_string();
            // 対応する閉じ括弧は開き括弧より後ろを探す。無ければ属性を無視して名前のみ。
            if let Some(rel_end) = content[paren_start + 1..].find(')') {
                let attrs = &content[paren_start + 1..paren_start + 1 + rel_end];
                let (expression, position, fit, depth) = parse_character_attrs(attrs);
                let after_paren = &content[paren_start + 1 + rel_end + 1..];
                (name, expression, position, fit, depth, after_paren)
            } else {
                (name, None, None, false, None, "")
            }
        } else {
            match content.split_once(',') {
                Some((name, rest)) => (name.trim().to_string(), None, None, false, None, rest),
                None => (content.to_string(), None, None, false, None, ""),
            }
        };
    if character.is_empty() {
        return None;
    }
    let enter_direction =
        parse_stage_direction_token(direction_part.trim().trim_start_matches(',').trim());
    Some(Event::Enter {
        character,
        expression,
        position,
        fit,
        enter_direction,
        depth,
    })
}

fn parse_expression_change(line: &str) -> Option<Event> {
    // **トモ** → angry_1:
    let after_stars = &line[2..];
    let name_end = after_stars.find("**")?;
    let character = after_stars[..name_end].to_string();

    let rest = &after_stars[name_end + 2..];
    let arrow_pos = rest.find('→')?;
    let after_arrow = &rest[arrow_pos + '→'.len_utf8()..];
    let expression = after_arrow.trim().trim_end_matches(':').trim().to_string();

    Some(Event::ExpressionChange {
        character,
        expression,
    })
}

/// `[イベント]` 内の表情変更は `**名前** → 表情:` の形だけ。`**十字キー** → 移動する` や
/// `**A→B** の順` のような本文は含めない (#1298)。
fn parse_event_expression_change(line: &str) -> Option<(String, String)> {
    let (character, rest) = line.strip_prefix("**")?.split_once("**")?;
    let expression = rest
        .trim_start()
        .strip_prefix('→')?
        .strip_suffix([':', '：'])?
        .trim();
    (!character.is_empty() && !expression.is_empty())
        .then(|| (character.to_string(), expression.to_string()))
}

/// Parse "20x15 タイル=32" → Some((20, 15, 32))
fn parse_map_header(s: &str) -> Option<(u32, u32, u32)> {
    // Split on whitespace
    let mut parts = s.split_whitespace();
    let size = parts.next()?;
    let (w_str, h_str) = size.split_once('x').or_else(|| size.split_once('X'))?;
    let width: u32 = w_str.trim().parse().ok()?;
    let height: u32 = h_str.trim().parse().ok()?;
    // tile_size: default 32 if omitted
    let mut tile_size: u32 = 32;
    for rest in parts {
        if let Some(val) = rest.strip_prefix("タイル=") {
            if let Ok(n) = val.trim().parse() {
                tile_size = n;
            }
        }
    }
    Some((width, height, tile_size))
}

/// Parse a single row of tile characters. G/.=0, R=1, T=2, W=3. Unknown → 0.
fn parse_tile_row(line: &str, width: usize) -> Vec<u8> {
    let mut row: Vec<u8> = line
        .chars()
        .take(width)
        .map(|c| match c {
            'G' | '.' => 0u8,
            'R' => 1u8,
            'T' => 2u8,
            'W' => 3u8,
            _ => 0u8,
        })
        .collect();
    while row.len() < width {
        row.push(0);
    }
    row
}

/// Parse NPC header: "name @x,y 色=#rrggbb (id=xxx)?" → Some((name, x, y, color, explicit_id))
pub(crate) struct ParsedNpcHeader {
    pub name: String,
    pub x: u32,
    pub y: u32,
    pub color: u32,
    pub explicit_id: Option<String>,
    pub sprite: Option<String>,
    pub frames: Option<u32>,
    pub direction: Option<Direction>,
    pub portrait: Option<String>,
    pub expressions: std::collections::HashMap<String, String>,
    pub scene: Option<String>,
}

fn parse_npc_header(s: &str) -> Option<ParsedNpcHeader> {
    // Extract name (before @), then @x,y, then 色=... / id=... / sprite=... / frames=...
    let at_pos = s.find('@')?;
    let name = s[..at_pos].trim().to_string();
    if name.is_empty() {
        return None;
    }
    let after_at = &s[at_pos + 1..];
    // split by whitespace to separate x,y from attribute tokens
    let mut parts = after_at.split_whitespace();
    let coord = parts.next()?;
    let (x_str, y_str) = coord.split_once(',')?;
    let x: u32 = x_str.trim().parse().ok()?;
    let y: u32 = y_str.trim().parse().ok()?;
    // color: default 0xff6b6b
    let mut color: u32 = 0xff6b6b;
    let mut explicit_id: Option<String> = None;
    let mut sprite: Option<String> = None;
    let mut frames: Option<u32> = None;
    let mut direction: Option<Direction> = None;
    let mut portrait: Option<String> = None;
    let mut expressions: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    let mut scene: Option<String> = None;
    for p in parts {
        if let Some(val) = p.strip_prefix("色=") {
            let hex = val.trim().trim_start_matches('#');
            if let Ok(n) = u32::from_str_radix(hex, 16) {
                color = n;
            }
        } else if let Some(val) = p.strip_prefix("id=") {
            let v = val.trim().to_string();
            if !v.is_empty() {
                explicit_id = Some(v);
            }
        } else if let Some(val) = p.strip_prefix("sprite=") {
            let v = val.trim().to_string();
            if !v.is_empty() {
                sprite = Some(v);
            }
        } else if let Some(val) = p.strip_prefix("frames=") {
            if let Ok(n) = val.trim().parse::<u32>() {
                if n >= 1 {
                    frames = Some(n);
                }
            }
        } else if let Some(val) = p.strip_prefix("向き=") {
            direction = Some(parse_direction(val.trim()));
        } else if let Some(val) = p.strip_prefix("portrait=") {
            let v = val.trim().to_string();
            if !v.is_empty() {
                portrait = Some(v);
            }
        } else if let Some(val) = p.strip_prefix("expressions=") {
            // "normal:normal.png,sad:sad.png" → HashMap
            for pair in val.trim().split(',') {
                if let Some((key, path)) = pair.split_once(':') {
                    let k = key.trim().to_string();
                    let v = path.trim().to_string();
                    if !k.is_empty() && !v.is_empty() {
                        expressions.insert(k, v);
                    }
                }
            }
        } else if let Some(val) = p.strip_prefix("scene=") {
            let v = val.trim().to_string();
            if !v.is_empty() {
                scene = Some(v);
            }
        }
    }
    Some(ParsedNpcHeader {
        name,
        x,
        y,
        color,
        explicit_id,
        sprite,
        frames,
        direction,
        portrait,
        expressions,
        scene,
    })
}

/// `[選択: 列=N]` の `列=N` を取り出す (#508)。
/// `[選択]`（`列=` なし）や不正値（非数値、0 以下）は None を返し、
/// 呼び出し側は従来どおりの縦一列表示にフォールバックする。
fn parse_choice_columns(trimmed: &str) -> Option<u32> {
    let inner = trimmed.strip_prefix("[選択:")?.strip_suffix(']')?.trim();
    // 複数の `列=` 指定（例: `[選択: 列=5, 列=3]`）は最初の1件のみ採用する。
    inner
        .split(',')
        .map(str::trim)
        .find_map(|part| part.strip_prefix("列="))
        .and_then(|v| v.trim().parse::<u32>().ok())
        .filter(|&n| n >= 1)
}

/// 選択肢オプション行の末尾から `marker`（`"[条件:"` または `"[完了:"`、#591/#594/#596）の
/// 値を取り出す。`marker` が存在しなければ `None`。存在すれば、`marker` の直後から
/// 最初の `]` までを trim した文字列を返す（対応する `]` が無い不正な記述は None）。
/// `[条件: flag] [完了: flag]` のように複数のマーカーが同じ行に併記されていても、
/// それぞれ独立に呼び出すことで順序に関わらず両方を取り出せる。
fn extract_bracket_flag(s: &str, marker: &str) -> Option<String> {
    let start = s.find(marker)?;
    let after = &s[start + marker.len()..];
    let end = after.find(']')?;
    Some(after[..end].trim().to_string())
}

/// Parse player start line: "@x,y 向き=..." → Some(PlayerStartData)
fn parse_player_line(s: &str) -> Option<PlayerStartData> {
    let at_pos = s.find('@')?;
    let after_at = &s[at_pos + 1..];
    let mut parts = after_at.split_whitespace();
    let coord = parts.next()?;
    let (x_str, y_str) = coord.split_once(',')?;
    let x: u32 = x_str.trim().parse().ok()?;
    let y: u32 = y_str.trim().parse().ok()?;
    let mut direction = Direction::Down;
    for p in parts {
        if let Some(val) = p.strip_prefix("向き=") {
            direction = parse_direction(val.trim());
        }
    }
    Some(PlayerStartData {
        x,
        y,
        direction,
        height: None,
    })
}

fn parse_direction(s: &str) -> Direction {
    match s {
        "up" | "Up" | "上" => Direction::Up,
        "down" | "Down" | "下" => Direction::Down,
        "left" | "Left" | "左" => Direction::Left,
        "right" | "Right" | "右" => Direction::Right,
        _ => {
            emit_unknown_direction_warning(s);
            Direction::Down
        }
    }
}

/// Emit a warning about an unknown direction value. The parser still falls back to
/// `Down` for compatibility, but the user sees a warning about the typo.
fn emit_unknown_direction_warning(value: &str) {
    let msg = format!(
        "[name-name-parser] warning: unknown direction '{value}', falling back to down. Expected one of: up/down/left/right or 上/下/左/右"
    );
    #[cfg(target_arch = "wasm32")]
    {
        web_sys::console::warn_1(&msg.into());
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        eprintln!("{msg}");
    }
}

/// Compute the base slug for an NPC name. Returns `None` if the name has no
/// slug-able characters (caller falls back to `npc{index}`).
pub(crate) fn npc_base_slug(name: &str) -> Option<String> {
    let slug: String = name
        .chars()
        .filter_map(|c| {
            if c.is_ascii_alphanumeric() {
                Some(c.to_ascii_lowercase())
            } else if c == ' ' || c == '-' || c == '_' {
                Some('-')
            } else {
                None
            }
        })
        .collect();
    if slug.is_empty() {
        None
    } else {
        Some(slug)
    }
}

/// Generate a unique id for an NPC from its name. If name is non-ASCII,
/// fall back to "npc{index}". If an NPC with the same id already exists
/// in the current events, append -2, -3, etc.
fn slugify_npc_id(name: &str, existing: &[Event]) -> String {
    let base = npc_base_slug(name).unwrap_or_else(|| {
        let count = existing
            .iter()
            .filter(|e| matches!(e, Event::Npc(_)))
            .count();
        format!("npc{}", count + 1)
    });
    resolve_npc_id_conflict(&base, existing)
}

/// Given a desired NPC id (explicit or slugged), append -2, -3, ... if it
/// collides with an NPC already present in `existing`.
fn resolve_npc_id_conflict(base: &str, existing: &[Event]) -> String {
    let mut candidate = base.to_string();
    let mut n = 2;
    while existing.iter().any(|e| {
        if let Event::Npc(npc) = e {
            npc.id == candidate
        } else {
            false
        }
    }) {
        candidate = format!("{base}-{n}");
        n += 1;
    }
    candidate
}

/// Parse the title portion of a scene header and extract an optional
/// `[view=xxx]` trailing directive. Returns the cleaned title and the
/// resolved SceneView. Unknown view values fall back to `TopDown` with
/// a warning.
fn parse_scene_title_and_view(title_raw: &str) -> (String, SceneView) {
    let s = title_raw.trim();
    // Look for a trailing [view=...] marker.
    if s.ends_with(']') {
        if let Some(open) = s.rfind('[') {
            let inside = &s[open + 1..s.len() - 1];
            if let Some(val) = inside.strip_prefix("view=") {
                let val = val.trim();
                let cleaned = s[..open].trim_end().to_string();
                let view = match val {
                    "topdown" | "TopDown" => SceneView::TopDown,
                    "raycast" | "Raycast" => SceneView::Raycast,
                    other => {
                        emit_unknown_view_warning(other);
                        SceneView::TopDown
                    }
                };
                return (cleaned, view);
            }
        }
    }
    (s.to_string(), SceneView::TopDown)
}

fn emit_unknown_view_warning(value: &str) {
    let msg = format!(
        "[name-name-parser] warning: unknown scene view '{value}', falling back to topdown"
    );
    #[cfg(target_arch = "wasm32")]
    {
        web_sys::console::warn_1(&msg.into());
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        eprintln!("{msg}");
    }
}

/// Emit a warning about map dimension mismatch. On native targets this goes
/// to stderr via `eprintln!`; on `wasm32` it goes through `console.warn`.
fn emit_map_dimension_warning(width: u32, height: u32, raw_rows: &[&str]) {
    let actual_rows = raw_rows.len();
    let row_widths: Vec<usize> = raw_rows.iter().map(|r| r.chars().count()).collect();
    emit_warning(&format!(
        "[name-name-parser] warning: map dimensions mismatch — declared {width}x{height}, got {actual_rows} rows with widths {row_widths:?}"
    ));
}

/// 高さブロックの種別。tag() で `[...]` 内部の日本語ラベルを返す。
///
// TODO: warnings を Document の warnings フィールドに集約し、frontend で
//       エディタ UI が視覚的に表示できる仕組みを検討（現状は eprintln のみ）。
//       将来 warnings を `Document` フィールドに集約する際は、`#[cfg(test)]` での
//       出力抑制をやめ、`Vec<String>` に貯めてテストから検証可能にする設計に変える。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HeightKind {
    Wall,
    Floor,
    Ceiling,
}

impl HeightKind {
    fn tag(self) -> &'static str {
        match self {
            HeightKind::Wall => "壁高さ",
            HeightKind::Floor => "床高さ",
            HeightKind::Ceiling => "天井高さ",
        }
    }
}

/// 行が高さブロックの開始タグ（`[壁高さ]` / `[床高さ]` / `[天井高さ]`）かを判定する。
/// 呼び出し側で trim 済み前提（parser ループ 167 行目で `trimmed` を渡す）。
/// `[マップ ...]` 系のような属性は現状なし。
fn detect_height_block(line: &str) -> Option<HeightKind> {
    match line {
        "[壁高さ]" => Some(HeightKind::Wall),
        "[床高さ]" => Some(HeightKind::Floor),
        "[天井高さ]" => Some(HeightKind::Ceiling),
        _ => None,
    }
}

/// 高さブロックの行データを、**直前の** `Event::RpgMap` にのみ注入する。
/// spec（「直前の `[マップ]` ブロックに紐付けられる」）と一致させるため、
/// `events.last_mut()` を見る。直前の Event が RpgMap でなければ破棄。
/// 既に該当フィールドが埋まっていれば「後勝ち」で上書きし警告を出す。
/// 空ブロック（`rows.is_empty()`）は inject せず警告を出す。
/// 行の列数がジャグっていたら警告だけ出し、値は保持する（validateMapHeights に委ねる）。
fn inject_heights_into_last_map(events: &mut [Event], kind: HeightKind, rows: Vec<Vec<f64>>) {
    // 空ブロックは注入しない（Some(vec![]) が frontend に漏れると
    // validateMapHeights が row-count-mismatch を誤検出する）。
    if rows.is_empty() {
        emit_height_block_warning(&format!("[{}] ブロックが空です。無視します", kind.tag()));
        return;
    }

    // ジャグ配列チェック（警告だけ、破棄はしない）。
    if let Some(first_len) = rows.first().map(|r| r.len()) {
        if rows.iter().any(|r| r.len() != first_len) {
            emit_height_block_warning(&format!("[{}] 各行の列数が不揃いです", kind.tag()));
        }
    }

    // 末尾が RpgMap でなければ破棄。
    match events.last_mut() {
        Some(Event::RpgMap(map)) => {
            let slot: &mut Option<Vec<Vec<f64>>> = match kind {
                HeightKind::Wall => &mut map.wall_heights,
                HeightKind::Floor => &mut map.floor_heights,
                HeightKind::Ceiling => &mut map.ceiling_heights,
            };
            if slot.is_some() {
                // 「最後勝ち」に変更。エディタで上書きしたとき後から書いた方が勝つほうが直感的。
                emit_height_block_warning(&format!(
                    "[{}] ブロックが重複しています。後の定義で上書きしました",
                    kind.tag()
                ));
            }
            *slot = Some(rows);
        }
        _ => {
            emit_height_block_warning(&format!(
                "[{}] ブロックの直前が [マップ] ではありません。破棄しました",
                kind.tag()
            ));
        }
    }
}

fn emit_height_block_warning(detail: &str) {
    emit_warning(&format!("[name-name-parser] warning: {detail}"));
}

/// `[/マップ]` 欠落時の警告。行頭 `[` で始まる別ブロックが突入した時点で
/// マップブロックを打ち切るため、既に収集した行数を報告する。
fn emit_map_close_missing_warning(width: u32, height: u32, collected_rows: usize) {
    emit_warning(&format!(
        "[name-name-parser] warning: [/マップ] が見つからないうちに別ブロックが開始されました — 宣言 {width}x{height}, 収集済み {collected_rows} 行"
    ));
}

/// parser が（どこかの経路で）解釈する `[...]` ディレクティブの頭（`:` か空白の手前。閉じタグは `/` を除く）。
/// `parse_directive` が None を返すのは「未知」だけでなく「既知だが値が不正」の場合もあるため、
/// 未知の読み捨て警告 (#995) はこの一覧に無い頭のときだけ出す。新しいディレクティブを足したら
/// ここにも足す（`known_directive_heads_cover_spec` テストが spec との差分を検出する）。
const KNOWN_DIRECTIVE_HEADS: &[&str] = &[
    // parse_directive
    "背景色",
    "背景板",
    "大道具",
    "背景",
    "感情",
    "壁",
    "舞台前面",
    "天候",
    "床",
    "舞台回転",
    "動画退場",
    "動画",
    "イベント絵終了",
    "イベント絵",
    "テロップ",
    "BGM停止",
    "BGM",
    "SE",
    "暗転",
    "暗転解除",
    "カメラ",
    "場面転換",
    "登場",
    "退場",
    "待機",
    "ジャンプ",
    "フラグ",
    "アニメ",
    "文字演出",
    "下線",
    "underline",
    "ラベル",
    "label",
    "画像",
    "image",
    "タイトル",
    "枠なし",
    "枠あり",
    "シェイク",
    "フラッシュ",
    "フェード",
    "スポットライト消灯",
    "スポットライト",
    "紙人形輪郭",
    "幕",
    // 本文ループの別経路・消費済み前処理
    "ボイス",
    "フォント",
    "フォント解除",
    "吹き出し",
    "選択",
    "条件",
    "イベント",
    "トリガー",
    "プレイヤー",
    "NPC",
    "NPC移動",
    "仲間移動",
    "仲間配置",
    "仲間合流",
    "マップ",
    "壁高さ",
    "床高さ",
    "天井高さ",
    "エンカウント率",
    "エンカウント群",
    "戦闘",
    "買い物",
    // 一枚絵フィールド (#1100)
    "フィールドマップ",
    "フィールド",
    "フィールド終了",
    // 一枚絵フィールドの場面の中身 (#1102)
    "端",
    "ワープ",
    "場面移動",
    "揺れ",
    "窓の景色",
    // 一枚絵フィールドの作品設定 (#1104)
    "補助通行",
    "フィールド設定",
    "歩行絵",
    "人物の形態",
    // 一枚絵フィールドのメニュー・操作画像・通貨名 (#1108)
    "メニュー",
    "メニュー項目",
    "操作画像",
    "通貨名",
    // マスターデータブロック (master.rs)
    "モンスター",
    "アイテム",
    "呪文",
    "特技",
    "状態",
    "魔石",
    "召喚獣",
    "ジョブ",
    "パーティ",
];

/// 本文の話し手。話者を書かない行は直前の文の話し手を引き継ぎ、話し手がなければ
/// ナレーションにする (#1298)。ノベルと `[イベント]` で共通。
#[derive(Default, PartialEq)]
pub(crate) struct Speaker {
    /// `None` はナレーション（場面・イベントの冒頭、`>` の後）
    pub(crate) character: Option<String>,
    pub(crate) expression: Option<String>,
    pub(crate) position: Option<String>,
    pub(crate) fit: bool,
    pub(crate) depth: Option<f32>,
}

impl Speaker {
    /// `>` の地の文の後。表情・位置は、この後の表情変更のために残す
    pub(crate) fn narrate(&mut self) {
        self.character = None;
    }
}

/// `[イベント]` 内のコマンドの前に、溜めている本文を確定する。本文が無ければ何もしない。
fn flush_pending_dialog(
    commands: &mut Vec<EventCommand>,
    speaker: &Speaker,
    lines: &mut Vec<String>,
) {
    if lines.is_empty() {
        return;
    }
    let text = std::mem::take(lines);
    commands.push(match &speaker.character {
        Some(character) => EventCommand::Dialog {
            character: Some(character.clone()),
            text,
        },
        None => EventCommand::Narration { text },
    });
}

/// `[イベント]` ブロック内でだけ解釈されるコロン付きコマンド（`[NPC移動: …]` `[戦闘: …]`）なら、その名前を返す。
/// コロンなしの `[戦闘 id]`（マスターデータのブロック）や `[NPC …]`（NPC ブロック）は含まない。
fn event_only_command(line: &str) -> Option<&'static str> {
    let rest = line.strip_prefix('[')?;
    // 値なしの裸の命令（`[フィールド終了]`、#1100）
    if line == "[フィールド終了]" {
        return Some("[フィールド終了]");
    }
    if line == "[仲間合流]" {
        return Some("[仲間合流]");
    }
    [
        ("NPC移動", "[NPC移動:]"),
        ("仲間移動", "[仲間移動:]"),
        ("仲間配置", "[仲間配置:]"),
        ("戦闘", "[戦闘:]"),
        ("買い物", "[買い物:]"),
        ("ワープ", "[ワープ:]"),
        ("場面移動", "[場面移動:]"),
    ]
    .into_iter()
    .find(|(name, _)| rest.strip_prefix(name).is_some_and(|r| r.starts_with(':')))
    .map(|(_, label)| label)
}

/// `[名前: …]` / `[/名前]` の名前部分（閉じタグは `/` 付きのまま）を返す。`[` 始まりでなければ空文字。
fn directive_head_name(line: &str) -> &str {
    let Some(rest) = line.strip_prefix('[') else {
        return "";
    };
    let end = rest
        .find(|c: char| c == ':' || c == ']' || c.is_whitespace())
        .unwrap_or(rest.len());
    &rest[..end]
}

/// 各行が markdown の書き込み（HTML コメント・`## ` 以外の `#` 見出し・コードフェンス）の中かを返す。
/// コメントとフェンスは閉じ行まで（中の `## ` 行は場面見出しのまま）。閉じていなければ開き行だけ。
fn markdown_note_lines(lines: &[&str]) -> Vec<bool> {
    let mut notes = vec![false; lines.len()];
    let mut pos = 0;
    while pos < lines.len() {
        let line = lines[pos].trim();
        let hashes = line.len() - line.trim_start_matches('#').len();
        let heading = (1..=6).contains(&hashes)
            && hashes != 2
            && line[hashes..]
                .chars()
                .next()
                .is_none_or(char::is_whitespace);
        let close = if line.starts_with("<!--") {
            (!line.contains("-->")).then_some("-->")
        } else {
            ["```", "~~~"]
                .into_iter()
                .find(|fence| line.starts_with(fence))
        };
        let end = close
            .and_then(|close| {
                lines[pos + 1..].iter().position(|l| {
                    if close == "-->" {
                        l.contains(close)
                    } else {
                        l.trim().starts_with(close)
                    }
                })
            })
            .map_or(pos, |offset| pos + 1 + offset);
        if heading || close.is_some() || line.starts_with("<!--") {
            notes[pos..=end].fill(true);
        }
        pos = end + 1;
    }
    notes
}

/// `[名前 …]` 〜 `[/名前]` で閉じるマスターブロックの名前
const MASTER_BLOCK_HEADS: &[&str] = &[
    "モンスター",
    "アイテム",
    "呪文",
    "特技",
    "状態",
    "戦闘",
    "魔石",
    "召喚獣",
    "ジョブ",
    "パーティ",
];

/// マスターブロックの開き行の形か（正しく読めるものは先に消費されている）。
/// `[戦闘: id]` のようなコロン付きの命令は含まない。
fn is_broken_master_opener(line: &str) -> bool {
    let name = directive_head_name(line);
    MASTER_BLOCK_HEADS.contains(&name) && !line[1 + name.len()..].starts_with(':')
}

/// `lines[pos]` が、知らないブロックかヘッダの壊れたマスターブロック（正しいものは先に読まれている）の
/// 開き行で、同じ場面の中で閉じていれば、対応する閉じ行の添字を返す。同じ名前の入れ子は数える。
/// 閉じていなければ `None`（開き行だけが読み捨てになる）。
fn unknown_block_end(lines: &[&str], pos: usize) -> Option<usize> {
    let open = lines[pos].trim();
    let name = directive_head_name(open);
    if name.is_empty() || name.starts_with('/') || !open.ends_with(']') {
        return None;
    }
    // `[戦闘: id]` のようなコロン付きの命令は、マスターブロックの開き行ではない
    let has_colon = |line: &str| line[1 + name.len()..].starts_with(':');
    let rejected = if MASTER_BLOCK_HEADS.contains(&name) {
        has_colon(open)
    } else {
        is_known_directive_head(open)
    };
    if rejected {
        return None;
    }
    let close = format!("[/{name}]");
    let mut depth = 1;
    for (i, line) in lines.iter().enumerate().skip(pos + 1) {
        let line = line.trim();
        if line.starts_with("## ") {
            break;
        }
        if line == close {
            depth -= 1;
            if depth == 0 {
                return Some(i);
            }
        } else if directive_head_name(line) == name
            && line.ends_with(']')
            && has_colon(line) == has_colon(open)
        {
            depth += 1;
        }
    }
    None
}

/// 選択肢行（`- はい → s2`）か。`[選択]` ブロックの選択肢行と同じ形（`- ` 始まりで `→` を含む）。
fn is_choice_option_line(line: &str) -> bool {
    line.strip_prefix("- ")
        .is_some_and(|rest| rest.contains('→'))
}

fn is_known_directive_head(line: &str) -> bool {
    let Some(rest) = line.strip_prefix('[') else {
        return false;
    };
    let rest = rest.strip_prefix('/').unwrap_or(rest);
    let head = rest
        .split(|c: char| c == ':' || c == ']' || c.is_whitespace())
        .next()
        .unwrap_or("");
    KNOWN_DIRECTIVE_HEADS.contains(&head)
}

/// 警告に載せる行の最大文字数（chars 単位。超えたら `…` で切る）。
const WARNING_LINE_MAX_CHARS: usize = 60;

fn truncate_for_warning(line: &str) -> String {
    if line.chars().count() <= WARNING_LINE_MAX_CHARS {
        line.to_string()
    } else {
        let head: String = line.chars().take(WARNING_LINE_MAX_CHARS).collect();
        format!("{head}…")
    }
}

/// 共通の warning 出力ヘルパー。
/// - native (`cfg(test)` なし): stderr に出力する
/// - native + test: stderr には出さず、スレッドローカルに溜める（`take_test_warnings` で取り出す）
/// - wasm32: `console.warn` へ流す
#[cfg(all(not(target_arch = "wasm32"), not(test)))]
pub(crate) fn emit_warning(msg: &str) {
    eprintln!("{msg}");
}

#[cfg(all(not(target_arch = "wasm32"), test))]
thread_local! {
    /// テスト中は stderr に出さず、スレッドごとに溜めて `take_test_warnings` で取り出せる。
    static TEST_WARNINGS: std::cell::RefCell<Vec<String>> = const { std::cell::RefCell::new(Vec::new()) };
}

#[cfg(all(not(target_arch = "wasm32"), test))]
pub(crate) fn emit_warning(msg: &str) {
    TEST_WARNINGS.with(|w| w.borrow_mut().push(msg.to_string()));
}

#[cfg(all(not(target_arch = "wasm32"), test))]
pub(crate) fn take_test_warnings() -> Vec<String> {
    TEST_WARNINGS.with(|w| std::mem::take(&mut *w.borrow_mut()))
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn emit_warning(msg: &str) {
    web_sys::console::warn_1(&msg.into());
}

/// `[エンカウント率:]` `[エンカウント群:]` の行 `pos` が、直前の Event に付けられず、かつ
/// 続く行（空行・他のエンカウント行を飛ばした先）が `[フィールドマップ …]` かを返す (#1100)。
/// 真のときだけ、その FieldMap の「直前」に書かれたものとして溜める（既存の警告挙動は変えない）。
fn encounter_precedes_field_map(events: &[Event], lines: &[&str], pos: usize) -> bool {
    if matches!(events.last(), Some(Event::RpgMap(_) | Event::FieldMap(_))) {
        return false;
    }
    for l in lines.iter().skip(pos + 1) {
        let t = l.trim();
        if t.is_empty() || t.starts_with("[エンカウント率:") || t.starts_with("[エンカウント群:")
        {
            continue;
        }
        return t.starts_with("[フィールドマップ") && t.ends_with(']');
    }
    false
}

/// 属性トークン `高さ=N`（`@` より後ろの空白区切り）を取り出す (#1100)。N は 1 以上の整数。
/// 値が不正ならその属性だけ無視し、行番号つきで警告する。`line_no` は 1 始まりの行番号。
fn scan_height_attr(header: &str, line_no: i64) -> Option<u32> {
    let after = &header[header.find('@')? + 1..];
    let raw = after
        .split_whitespace()
        .skip(1)
        .find_map(|t| t.strip_prefix("高さ="))?;
    match raw.parse::<u32>() {
        Ok(n) if n >= 1 => Some(n),
        _ => {
            emit_warning(&format!(
                "[name-name-parser] warning: {line_no} 行目の 高さ={raw} は 1 以上の整数でないため無視した"
            ));
            None
        }
    }
}

/// 属性トークン `絵=名前`（`@` より後ろの空白区切り）を取り出す (#1106)。NPC の歩行絵(4 方向 × 3 コマ)の
/// 名前の規則 1 語。値が空・`]` や `=` を含む・画像の拡張子で終わる(規則が `-walk-<向き>-<コマ>.webp` を足すため)ときは
/// その属性だけ無視し、行番号つきで警告する(NPC の行は読む)。2 つ目以降は無視して警告する。`line_no` は 1 始まり。
fn scan_walk_sprites_attr(header: &str, line_no: i64) -> Option<String> {
    let after = &header[header.find('@')? + 1..];
    let mut found: Option<String> = None;
    let mut seen = false;
    for raw in after
        .split_whitespace()
        .skip(1)
        .filter_map(|t| t.strip_prefix("絵="))
    {
        if seen {
            emit_warning(&format!(
                "[name-name-parser] warning: {line_no} 行目の 絵={raw} は 絵= が重複しているため無視した"
            ));
            continue;
        }
        seen = true;
        let lower = raw.to_ascii_lowercase();
        let why = if raw.is_empty() {
            Some("絵= の値が空のため無視した".to_string())
        } else if raw.contains([']', '=']) {
            Some(format!("絵={raw} は ] や = を含むため無視した"))
        } else if [".webp", ".png", ".jpg", ".jpeg", ".gif"]
            .iter()
            .any(|e| lower.ends_with(e))
        {
            Some(format!(
                "絵={raw} は 拡張子を含まない名前の規則 1 語でないため無視した(例: 絵=kid → kid-walk-up-1.webp …)"
            ))
        } else {
            None
        };
        match why {
            Some(w) => emit_warning(&format!("[name-name-parser] warning: {line_no} 行目の {w}")),
            None => found = Some(raw.to_string()),
        }
    }
    found
}

/// `[フィールドマップ …]` の属性部をパースする (#1100)。`背景=` `マスク=` は必須、`前面=` `戦闘背景=` は任意。
fn parse_field_map_line(inner: &str, line_no: i64, line: &str) -> Option<FieldMapData> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [フィールドマップ] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let mut background: Option<String> = None;
    let mut mask: Option<String> = None;
    let mut foreground: Option<String> = None;
    let mut battle_background: Option<String> = None;
    for tok in inner.split_whitespace() {
        let Some((key, val)) = tok.split_once('=') else {
            warn(&format!("属性 \"{tok}\" が キー=値 の形でない"));
            return None;
        };
        if val.is_empty() {
            warn(&format!("{key}= の値が空の"));
            return None;
        }
        let slot = match key {
            "背景" => &mut background,
            "マスク" => &mut mask,
            "前面" => &mut foreground,
            "戦闘背景" => &mut battle_background,
            _ => {
                warn(&format!("未知の属性 {key}= がある"));
                return None;
            }
        };
        *slot = Some(val.to_string());
    }
    let (Some(background), Some(mask)) = (background, mask) else {
        warn("必須の 背景= と マスク= がそろっていない");
        return None;
    };
    Some(FieldMapData {
        background,
        mask,
        foreground,
        battle_background,
        encounter_rate: None,
        encounter_groups: None,
    })
}

/// `[フィールド: 場面ID @x,y 向き=左]` の `:` 以降をパースする (#1100)。
/// 場面IDは必須。`@x,y`（u32 の対）と `向き=`（上下左右）は任意で順不同。不正なら警告して None（行を捨てる）。
fn parse_field_directive(rest: &str, line_no: i64, line: &str) -> Option<Event> {
    parse_field_target(rest, line_no, line, "[フィールド:]")
}

/// `[フィールド: …]` と `[場面移動: …]` に共通の「場面ID @x,y 向き=」の読み取り (#1072)。`label` は警告に出す記法名。
fn parse_field_target(rest: &str, line_no: i64, line: &str, label: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の {label} は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let mut toks = rest.split_whitespace();
    let scene = match toks.next() {
        Some(t) if !t.starts_with('@') && !t.contains('=') => t.to_string(),
        _ => {
            warn("場面IDがない");
            return None;
        }
    };
    let (mut x, mut y, mut direction) = (None, None, None);
    for tok in toks {
        if let Some(coord) = tok.strip_prefix('@') {
            let parsed = coord
                .split_once(',')
                .and_then(|(a, b)| Some((a.parse::<u32>().ok()?, b.parse::<u32>().ok()?)));
            let Some((px, py)) = parsed else {
                warn(&format!("座標 \"{tok}\" が @x,y（整数）でない"));
                return None;
            };
            x = Some(px);
            y = Some(py);
        } else if let Some(val) = tok.strip_prefix("向き=") {
            direction = Some(match val {
                "上" | "up" | "Up" => Direction::Up,
                "下" | "down" | "Down" => Direction::Down,
                "左" | "left" | "Left" => Direction::Left,
                "右" | "right" | "Right" => Direction::Right,
                _ => {
                    warn(&format!("向き={val} が 上/下/左/右 でない"));
                    return None;
                }
            });
        } else {
            warn(&format!("未知の指定 \"{tok}\" がある"));
            return None;
        }
    }
    Some(Event::Field {
        scene,
        x,
        y,
        direction,
    })
}

fn parse_direction_word(s: &str) -> Option<Direction> {
    match s {
        "上" | "up" | "Up" => Some(Direction::Up),
        "下" | "down" | "Down" => Some(Direction::Down),
        "左" | "left" | "Left" => Some(Direction::Left),
        "右" | "right" | "Right" => Some(Direction::Right),
        _ => None,
    }
}

/// 有限の数 (f64)。`inf` `nan` は不可 (#1102)。
fn parse_finite(s: &str) -> Option<f64> {
    s.trim().parse::<f64>().ok().filter(|v| v.is_finite())
}

/// `[端 方向 範囲=a..b → 場面ID]` の `[端` 以降（`]` なし）をパースする (#1102)。不正なら警告して None。
fn parse_field_edge(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [端] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let Some((before, after)) = inner.split_once('→') else {
        warn("行き先 → 場面ID がない");
        return None;
    };
    let target = after.trim();
    if target.is_empty() || target.contains(char::is_whitespace) || target.contains('=') {
        warn(&format!("行き先の場面ID \"{target}\" が不正な"));
        return None;
    }
    let mut toks = before.split_whitespace();
    let Some(dir_tok) = toks.next() else {
        warn("方向がない");
        return None;
    };
    let Some(direction) = parse_direction_word(dir_tok) else {
        warn(&format!("方向 {dir_tok} が 上/下/左/右 でない"));
        return None;
    };
    let mut range: Option<(u32, u32)> = None;
    for tok in toks {
        let Some(val) = tok.strip_prefix("範囲=") else {
            warn(&format!("未知の指定 \"{tok}\" がある"));
            return None;
        };
        let parsed = val
            .split_once("..")
            .and_then(|(a, b)| Some((a.parse::<u32>().ok()?, b.parse::<u32>().ok()?)));
        let Some((a, b)) = parsed else {
            warn(&format!("範囲={val} が a..b（整数）でない"));
            return None;
        };
        if a > b {
            warn(&format!("範囲={val} が 小≤大 でない"));
            return None;
        }
        range = Some((a, b));
    }
    let Some((range_from, range_to)) = range else {
        warn("範囲= がない");
        return None;
    };
    Some(Event::FieldEdge(FieldEdgeData {
        direction,
        range_from,
        range_to,
        target: target.to_string(),
    }))
}

/// `[ワープ 名前 → 場面ID @x,y 向き=左 演出=フラッシュ 時間=250/150/500]` の `[ワープ` 以降（`]` なし）を
/// パースする (#1102)。到着位置 `@x,y` は必須。不正なら警告して None。
fn parse_field_warp(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [ワープ] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let Some((before, after)) = inner.split_once('→') else {
        warn("行き先 → 場面ID がない");
        return None;
    };
    let name = before.trim();
    if name.is_empty()
        || name.contains(char::is_whitespace)
        || name.contains('=')
        || name.starts_with('@')
    {
        warn("名前がないか、空白・= を含む");
        return None;
    }
    let mut toks = after.split_whitespace();
    let target = match toks.next() {
        Some(t) if !t.starts_with('@') && !t.contains('=') => t.to_string(),
        _ => {
            warn("行き先の場面IDがない");
            return None;
        }
    };
    let mut at: Option<(u32, u32)> = None;
    let (mut direction, mut effect, mut timing_ms) = (None, None, None);
    for tok in toks {
        if let Some(coord) = tok.strip_prefix('@') {
            let parsed = coord
                .split_once(',')
                .and_then(|(a, b)| Some((a.parse::<u32>().ok()?, b.parse::<u32>().ok()?)));
            let Some(xy) = parsed else {
                warn(&format!("座標 \"{tok}\" が @x,y（整数）でない"));
                return None;
            };
            at = Some(xy);
        } else if let Some(val) = tok.strip_prefix("向き=") {
            let Some(d) = parse_direction_word(val) else {
                warn(&format!("向き={val} が 上/下/左/右 でない"));
                return None;
            };
            direction = Some(d);
        } else if let Some(val) = tok.strip_prefix("演出=") {
            effect = Some(match val {
                "フェード" | "fade" => WarpEffect::Fade,
                "フラッシュ" | "flash" => WarpEffect::Flash,
                _ => {
                    warn(&format!("演出={val} が フェード/フラッシュ でない"));
                    return None;
                }
            });
        } else if let Some(val) = tok.strip_prefix("時間=") {
            let parts: Vec<&str> = val.split('/').collect();
            let nums: Vec<u32> = parts.iter().filter_map(|p| p.parse::<u32>().ok()).collect();
            if parts.len() != 3 || nums.len() != 3 {
                warn(&format!(
                    "時間={val} が out/hold/in の ms（整数）3つを / で区切った形でない"
                ));
                return None;
            }
            timing_ms = Some([nums[0], nums[1], nums[2]]);
        } else {
            warn(&format!("未知の指定 \"{tok}\" がある"));
            return None;
        }
    }
    let Some((x, y)) = at else {
        warn("到着位置 @x,y がない");
        return None;
    };
    Some(Event::FieldWarp(FieldWarpData {
        name: name.to_string(),
        target,
        x,
        y,
        direction,
        effect,
        timing_ms,
    }))
}

/// `[揺れ: 縦=6, 周期=600]` の `:` 以降（`]` なし）をパースする (#1102)。縦=正の数（必須）、周期=ms の正の数（省略可）。
fn parse_field_shake(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [揺れ:] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let (mut amplitude_y, mut period_ms): (Option<f64>, Option<f64>) = (None, None);
    for tok in inner.split(',').map(str::trim) {
        let Some((key, val)) = tok.split_once('=') else {
            warn(&format!("指定 \"{tok}\" が キー=値 の形でない"));
            return None;
        };
        let key = key.trim();
        let Some(v) = parse_finite(val).filter(|v| *v > 0.0) else {
            warn(&format!("{key}={} が 0 より大きい数でない", val.trim()));
            return None;
        };
        match key {
            "縦" => amplitude_y = Some(v),
            "周期" => period_ms = Some(v),
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    let Some(amplitude_y) = amplitude_y else {
        warn("必須の 縦= がない");
        return None;
    };
    Some(Event::FieldShake {
        amplitude_y,
        period_ms,
    })
}

/// `[窓の景色: path, 速度=60, y=0]` の `:` 以降（`]` なし）をパースする (#1102)。path と 速度= は必須、y= は省略可。
fn parse_field_scroll(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [窓の景色:] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let mut toks = inner.split(',').map(str::trim);
    let image = toks.next().unwrap_or("");
    if image.is_empty() || image.contains('=') {
        warn("path がない");
        return None;
    }
    let (mut speed, mut y): (Option<f64>, Option<f64>) = (None, None);
    for tok in toks {
        let Some((key, val)) = tok.split_once('=') else {
            warn(&format!("指定 \"{tok}\" が キー=値 の形でない"));
            return None;
        };
        let key = key.trim();
        let Some(v) = parse_finite(val) else {
            warn(&format!("{key}={} が数でない", val.trim()));
            return None;
        };
        match key {
            "速度" => speed = Some(v),
            "y" => y = Some(v),
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    let Some(speed) = speed else {
        warn("必須の 速度= がない");
        return None;
    };
    Some(Event::FieldScroll {
        image: image.to_string(),
        speed,
        y,
    })
}

/// 一枚絵フィールドの警告文 `…行目の [X] は{why}ため読み捨てた` に埋める why の先頭を整える (#1104)。
/// why が半角英数字で始まるとき（`path がない` `y=abc が数でない` など）は、助詞「は」との間に空白を入れる。
/// why の末尾は「ない」「でない」「…の」「…な」など「ため」に自然につながる形で書く。
fn field_warn_why(why: &str) -> String {
    if why.starts_with(|c: char| c.is_ascii()) {
        format!(" {why}")
    } else {
        why.to_string()
    }
}

/// 型2 の属性部（空白区切りの `キー=値`）を (キー, 値) の列にする (#1104)。
/// `=` がない・値が空・キーの重複は警告して None。
fn field_attr_pairs<'a>(inner: &'a str, warn: &dyn Fn(&str)) -> Option<Vec<(&'a str, &'a str)>> {
    let mut out: Vec<(&str, &str)> = Vec::new();
    for tok in inner.split_whitespace() {
        let Some((key, val)) = tok.split_once('=').filter(|(k, _)| !k.is_empty()) else {
            warn(&format!("属性 \"{tok}\" が キー=値 の形でない"));
            return None;
        };
        if val.is_empty() {
            warn(&format!("{key}= の値が空の"));
            return None;
        }
        if out.iter().any(|(k, _)| *k == key) {
            warn(&format!("{key}= が重複している"));
            return None;
        }
        out.push((key, val));
    }
    Some(out)
}

/// フラグ名（`,` と空白を含まない1語）か (#1104)。
fn is_flag_word(s: &str) -> bool {
    !s.is_empty() && !s.contains(',') && !s.contains(char::is_whitespace)
}

/// `[補助通行 条件=a,b 除く=… 幽霊=… 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]` の `[補助通行` 以降（`]` なし）を
/// パースする (#1104)。`条件=` は必須。不正なら警告して None。
fn parse_field_assist(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [補助通行] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let pairs = field_attr_pairs(inner, &warn)?;
    let mut d = FieldAssistData {
        conditions: Vec::new(),
        except: None,
        ghost: None,
        speed_scale: None,
        opacity: None,
        behind_px: None,
        fade_ms: None,
    };
    for (key, val) in pairs {
        match key {
            "条件" => {
                let names: Vec<&str> = val.split(',').collect();
                if !names.iter().all(|n| is_flag_word(n)) {
                    warn(&format!("条件={val} が フラグ名を , で区切った形でない"));
                    return None;
                }
                d.conditions = names.into_iter().map(str::to_string).collect();
            }
            "除く" | "幽霊" => {
                if !is_flag_word(val) {
                    warn(&format!("{key}={val} が 1つのフラグ名でない"));
                    return None;
                }
                if key == "除く" {
                    d.except = Some(val.to_string());
                } else {
                    d.ghost = Some(val.to_string());
                }
            }
            "速度倍率" | "後ろ" => {
                let Some(v) = parse_finite(val).filter(|v| *v > 0.0) else {
                    warn(&format!("{key}={val} が 0 より大きい数でない"));
                    return None;
                };
                if key == "速度倍率" {
                    d.speed_scale = Some(v);
                } else {
                    d.behind_px = Some(v);
                }
            }
            "濃さ" => {
                let Some(v) = parse_finite(val).filter(|v| (0.0..=1.0).contains(v)) else {
                    warn(&format!("濃さ={val} が 0〜1 の数でない"));
                    return None;
                };
                d.opacity = Some(v);
            }
            "フェード" => {
                let Some(v) = parse_finite(val).filter(|v| *v >= 0.0) else {
                    warn(&format!("フェード={val} が 0 以上の数(ms)でない"));
                    return None;
                };
                d.fade_ms = Some(v);
            }
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    if d.conditions.is_empty() {
        warn("必須の 条件= がない");
        return None;
    }
    Some(Event::FieldAssist(d))
}

/// `[フィールド設定 速度=260 端のしきい値=6 端の接触=身体 文字間隔=30 刀の倍率=2]` の `[フィールド設定` 以降（`]` なし）を
/// パースする (#1104)。全部任意だが1つは書く。不正なら警告して None。
fn parse_field_settings(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [フィールド設定] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let pairs = field_attr_pairs(inner, &warn)?;
    if pairs.is_empty() {
        warn("指定が1つもない");
        return None;
    }
    let mut d = FieldSettingsData {
        speed: None,
        edge_threshold: None,
        edge_contact: None,
        ms_per_char: None,
        weapon_scale: None,
        share_armor: None,
    };
    for (key, val) in pairs {
        match key {
            "速度" | "端のしきい値" => {
                let Some(v) = parse_finite(val).filter(|v| *v > 0.0) else {
                    warn(&format!("{key}={val} が 0 より大きい数でない"));
                    return None;
                };
                if key == "速度" {
                    d.speed = Some(v);
                } else {
                    d.edge_threshold = Some(v);
                }
            }
            "端の接触" => {
                d.edge_contact = Some(match val {
                    "身体" | "body" => EdgeContact::Body,
                    "足元" | "foot" => EdgeContact::Foot,
                    _ => {
                        warn(&format!("端の接触={val} が 身体/足元 でない"));
                        return None;
                    }
                });
            }
            "文字間隔" => {
                let Some(v) = parse_finite(val).filter(|v| (0.0..=1000.0).contains(v)) else {
                    warn(&format!("文字間隔={val} が 0〜1000 の数(ms)でない"));
                    return None;
                };
                d.ms_per_char = Some(v);
            }
            "刀の倍率" => {
                let Some(v) = parse_finite(val).filter(|v| *v >= 1.0) else {
                    warn(&format!("刀の倍率={val} が 1 以上の数でない"));
                    return None;
                };
                d.weapon_scale = Some(v);
            }
            "防具の共有" => {
                d.share_armor = Some(match val {
                    "on" => true,
                    "off" => false,
                    _ => {
                        warn(&format!("防具の共有={val} が on/off でない"));
                        return None;
                    }
                });
            }
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    Some(Event::FieldSettings(d))
}

/// `[歩行絵 主人公|同行者 人物=… 形態=… 高さ=… コマ長=… 周期=0,1,2,1 停止=1 名前=…]` の `[歩行絵` 以降（`]` なし）を
/// パースする (#1104)。`名前=` は同行者だけ。NPC の歩行絵は `[NPC]` 側の規則で指定する。不正なら警告して None。
fn parse_field_walk_sprite(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [歩行絵] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let inner = inner.trim_start();
    let (kind_tok, rest) = inner.split_once(char::is_whitespace).unwrap_or((inner, ""));
    let kind = match kind_tok {
        "主人公" => WalkSpriteKind::Player,
        "同行者" => WalkSpriteKind::Companion,
        _ => {
            warn(&format!("対象 \"{kind_tok}\" が 主人公/同行者 でない"));
            return None;
        }
    };
    let pairs = field_attr_pairs(rest, &warn)?;
    if pairs.is_empty() {
        warn("指定が1つもない");
        return None;
    }
    let mut d = FieldWalkSpriteData {
        kind,
        character: None,
        form: None,
        height: None,
        frame_ms: None,
        cycle: None,
        idle_frame: None,
        name: None,
    };
    for (key, val) in pairs {
        match key {
            "人物" => d.character = Some(val.to_string()),
            "形態" => d.form = Some(val.to_string()),
            "高さ" | "コマ長" => {
                let Some(v) = parse_finite(val).filter(|v| *v > 0.0) else {
                    warn(&format!("{key}={val} が 0 より大きい数でない"));
                    return None;
                };
                if key == "高さ" {
                    d.height = Some(v);
                } else {
                    d.frame_ms = Some(v);
                }
            }
            "周期" => {
                let parts: Vec<&str> = val.split(',').collect();
                let nums: Vec<u32> = parts
                    .iter()
                    .filter_map(|p| p.parse::<u32>().ok())
                    .filter(|n| *n <= 2)
                    .collect();
                if parts.len() > 16 || nums.len() != parts.len() {
                    warn(&format!(
                        "周期={val} が 0〜2 の整数を 1〜16 個 , で区切った形でない"
                    ));
                    return None;
                }
                d.cycle = Some(nums);
            }
            "停止" => {
                let Some(n) = val.parse::<u32>().ok().filter(|n| *n <= 2) else {
                    warn(&format!("停止={val} が 0〜2 の整数でない"));
                    return None;
                };
                d.idle_frame = Some(n);
            }
            "名前" => {
                if kind != WalkSpriteKind::Companion {
                    warn("主人公に 名前= がある(同行者だけに書ける)");
                    return None;
                }
                d.name = Some(val.to_string());
            }
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    Some(Event::FieldWalkSprite(d))
}

/// `[人物の形態 目録=… 素材=… 刀素材=…]` の `[人物の形態` 以降（`]` なし）をパースする (#1104)。
/// `目録=` `素材=` は必須、`刀素材=` は任意。パスは中身を見ずに透過する。不正なら警告して None。
fn parse_character_forms(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [人物の形態] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let pairs = field_attr_pairs(inner, &warn)?;
    let (mut catalog, mut assets, mut weapon_assets) = (None, None, None);
    for (key, val) in pairs {
        match key {
            "目録" => catalog = Some(val.to_string()),
            "素材" => assets = Some(val.to_string()),
            "刀素材" => weapon_assets = Some(val.to_string()),
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    let (Some(catalog), Some(assets)) = (catalog, assets) else {
        warn("必須の 目録= と 素材= がそろっていない");
        return None;
    };
    Some(Event::CharacterForms(CharacterFormsDecl {
        catalog,
        assets,
        weapon_assets,
    }))
}

/// `[メニュー: どうぐ, まほう, …, 文字消え=80, 枠=140, 文字出現=80]` の `:` 以降（`]` なし）をパースする (#1108)。
/// `,` 区切りの語のうち `キー=値` でないものが項目 ID（空白を含まない1語）、`文字消え` `枠` `文字出現` が遷移の ms（0 以上の整数）。
/// 項目も遷移も1つも書かれていなければ警告。項目 ID の重複・既定の項目名との突き合わせはしない。
fn parse_field_menu(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [メニュー:] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    if inner.trim().is_empty() {
        warn("項目も遷移の指定も書かれていない");
        return None;
    }
    let mut items: Vec<String> = Vec::new();
    let (mut text_out, mut slide, mut text_in): (Option<u32>, Option<u32>, Option<u32>) =
        (None, None, None);
    for tok in inner.split(',').map(str::trim) {
        if tok.is_empty() {
            warn("空の項目がある");
            return None;
        }
        let Some((key, val)) = tok.split_once('=') else {
            if tok.contains(char::is_whitespace) {
                warn(&format!("項目 ID \"{tok}\" が空白を含む"));
                return None;
            }
            items.push(tok.to_string());
            continue;
        };
        let (key, val) = (key.trim(), val.trim());
        let slot = match key {
            "文字消え" => &mut text_out,
            "枠" => &mut slide,
            "文字出現" => &mut text_in,
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        };
        if slot.is_some() {
            warn(&format!("{key}= が重複している"));
            return None;
        }
        let Some(v) = parse_ms_u32(val) else {
            warn(&format!("{key}={val} が 0 以上の整数(ms)でない"));
            return None;
        };
        *slot = Some(v);
    }
    let transition = (text_out.is_some() || slide.is_some() || text_in.is_some()).then_some(
        FieldMenuTransition {
            text_out_ms: text_out,
            slide_ms: slide,
            text_in_ms: text_in,
        },
    );
    Some(Event::FieldMenu(FieldMenuData { items, transition }))
}

/// 数字だけの文字列を u32（ms）にする (#1108)。符号・小数・空は None。
fn parse_ms_u32(s: &str) -> Option<u32> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse::<u32>().ok()
}

/// `[メニュー項目 id ラベル=… 無効=true 理由=… 時間制限=不可 時間制限の理由=… 中身=path.json]` の `[メニュー項目` 以降（`]` なし）を
/// パースする (#1108)。最初の語が項目 ID（必須）。以降は全部任意だが1つは書く。`中身=` はパスを中身を見ずに透過する。不正なら警告して None。
fn parse_field_menu_item(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [メニュー項目] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let inner = inner.trim_start();
    let (id, rest) = inner.split_once(char::is_whitespace).unwrap_or((inner, ""));
    if id.is_empty() || id.contains('=') {
        warn("項目 ID がない");
        return None;
    }
    let pairs = field_attr_pairs(rest, &warn)?;
    if pairs.is_empty() {
        warn("指定が1つもない");
        return None;
    }
    let mut d = FieldMenuItemData {
        id: id.to_string(),
        label: None,
        disabled: None,
        reason: None,
        time_limit_allowed: None,
        time_limit_reason: None,
        content: None,
    };
    for (key, val) in pairs {
        match key {
            "ラベル" => d.label = Some(val.to_string()),
            "理由" => d.reason = Some(val.to_string()),
            "時間制限の理由" => d.time_limit_reason = Some(val.to_string()),
            "中身" => d.content = Some(val.to_string()),
            "無効" => {
                d.disabled = Some(match val {
                    "true" => true,
                    "false" => false,
                    _ => {
                        warn(&format!("無効={val} が true/false でない"));
                        return None;
                    }
                });
            }
            "時間制限" => {
                d.time_limit_allowed = Some(match val {
                    "可" => true,
                    "不可" => false,
                    _ => {
                        warn(&format!("時間制限={val} が 可/不可 でない"));
                        return None;
                    }
                });
            }
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    Some(Event::FieldMenuItem(d))
}

/// `[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]` の `[操作画像` 以降（`]` なし）をパースする (#1108)。
/// 全部任意だが1つは書く。パスは中身を見ずに透過し、倍率は 0 より大きい数。不正なら警告して None。
fn parse_field_ui_images(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let warn = |why: &str| {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [操作画像] は{}ため読み捨てた: {}",
            field_warn_why(why),
            truncate_for_warning(line)
        ));
    };
    let pairs = field_attr_pairs(inner, &warn)?;
    if pairs.is_empty() {
        warn("指定が1つもない");
        return None;
    }
    let mut d = UiImagesData {
        hand: None,
        select_mark: None,
        scale: None,
    };
    for (key, val) in pairs {
        match key {
            "手" => d.hand = Some(val.to_string()),
            "選択マーク" => d.select_mark = Some(val.to_string()),
            "倍率" => {
                let Some(v) = parse_finite(val).filter(|v| *v > 0.0) else {
                    warn(&format!("倍率={val} が 0 より大きい数でない"));
                    return None;
                };
                d.scale = Some(v);
            }
            _ => {
                warn(&format!("未知の指定 {key}= がある"));
                return None;
            }
        }
    }
    Some(Event::UiImages(d))
}

/// `[通貨名: 円]` の `:` 以降（`]` なし）をパースする (#1108)。空でない文字列（前後の空白は除く）。空なら警告して None。
fn parse_field_currency(inner: &str, line_no: i64, line: &str) -> Option<Event> {
    let name = inner.trim();
    if name.is_empty() {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [通貨名:] は通貨名が空のため読み捨てた: {}",
            truncate_for_warning(line)
        ));
        return None;
    }
    Some(Event::Currency(name.to_string()))
}

/// `[エンカウント率: ...]` のボディを u32 にパースする。
/// 受理形式:
///   "16"   → 16
///   "1/16" → 16  (分母を抽出)
///   "0"    → 0   (安全マップ、絶対にエンカウントしない)
///   "1"    → 1   (デバッグ用、毎歩エンカウント発火)
///
/// 不正値は None で破棄:
///   "1/0"  → None (分母 0 は無意味、安全マップ意図なら "0" を直接書く)
fn parse_encounter_rate(s: &str) -> Option<u32> {
    if let Some(denom) = s.strip_prefix("1/") {
        let n = denom.trim().parse::<u32>().ok()?;
        if n == 0 {
            emit_encounter_warning(
                "[エンカウント率: 1/0] は無意味（分母 0）。安全マップなら [エンカウント率: 0] を使ってください",
            );
            return None;
        }
        return Some(n);
    }
    s.parse::<u32>().ok()
}

fn inject_encounter_rate_into_last_map(events: &mut [Event], rate: u32) {
    match events.last_mut() {
        Some(Event::RpgMap(map)) => {
            map.encounter_rate = Some(rate);
        }
        Some(Event::FieldMap(map)) => {
            map.encounter_rate = Some(rate);
        }
        _ => {
            emit_encounter_warning(
                "[エンカウント率] の直前が [マップ] ではありません。破棄しました",
            );
        }
    }
}

fn inject_encounter_groups_into_last_map(events: &mut [Event], groups: Vec<String>) {
    match events.last_mut() {
        Some(Event::RpgMap(map)) => {
            map.encounter_groups = Some(groups);
        }
        Some(Event::FieldMap(map)) => {
            map.encounter_groups = Some(groups);
        }
        _ => {
            emit_encounter_warning(
                "[エンカウント群] の直前が [マップ] ではありません。破棄しました",
            );
        }
    }
}

fn emit_encounter_warning(msg: &str) {
    let full = format!("[name-name-parser] warning: {msg}");
    #[cfg(target_arch = "wasm32")]
    {
        web_sys::console::warn_1(&full.into());
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        eprintln!("{full}");
    }
}

/// `[NPC移動: <npc> → @x,y 速度=N 向き=<dir>]` の内部をパースする。
/// 形式: `<npc名> → @x,y [速度=N] [向き=<dir>]`
fn parse_npc_move_command(s: &str) -> Option<EventCommand> {
    // Split on → (arrow)
    let arrow_pos = s.find('→')?;
    let npc = s[..arrow_pos].trim().to_string();
    if npc.is_empty() {
        return None;
    }
    let rest = s[arrow_pos + '→'.len_utf8()..].trim();
    let at_pos = rest.find('@')?;
    let after_at = &rest[at_pos + 1..];
    let mut parts = after_at.split_whitespace();
    let coord = parts.next()?;
    let (x_str, y_str) = coord.split_once(',')?;
    let x: u32 = x_str.trim().parse().ok()?;
    let y: u32 = y_str.trim().parse().ok()?;
    let mut speed: u32 = 3;
    let mut direction: Option<Direction> = None;
    for p in parts {
        if let Some(val) = p.strip_prefix("速度=") {
            if let Ok(n) = val.trim().parse::<u32>() {
                speed = n;
            }
        } else if let Some(val) = p.strip_prefix("向き=") {
            direction = Some(parse_direction(val.trim()));
        }
    }
    Some(EventCommand::NpcMove {
        npc,
        x,
        y,
        speed,
        direction,
    })
}

/// 仲間の命令 (#1269)。仲間の命令でない行は `None`、仲間の命令だが使える中身が無い行は `Some(None)`（警告して捨てる）。
fn parse_party_command(line: &str, line_no: i64) -> Option<Option<EventCommand>> {
    if line == "[仲間合流]" {
        return Some(Some(EventCommand::PartyMerge));
    }
    let inner = line.strip_prefix('[')?.strip_suffix(']')?;
    let (head, rest) = inner.split_once(':')?;
    if head != "仲間移動" && head != "仲間配置" {
        return None;
    }
    let mut members: Vec<PartyPosition> = Vec::new();
    for entry in rest.split(['、', '/', '／']).map(str::trim) {
        if entry.is_empty() {
            continue;
        }
        match parse_npc_move_command(entry) {
            Some(EventCommand::NpcMove {
                npc,
                x,
                y,
                speed,
                direction,
            }) => members.push(PartyPosition {
                name: npc,
                x,
                y,
                speed,
                direction,
            }),
            _ => emit_warning(&format!(
                "[name-name-parser] warning: {line_no} 行目の [{head}:] の指定は「名前 → @x,y」でないため読み捨てた: {}",
                truncate_for_warning(entry)
            )),
        }
    }
    if members.is_empty() {
        emit_warning(&format!(
            "[name-name-parser] warning: {line_no} 行目の [{head}:] は使える指定が無いため捨てた: {}",
            truncate_for_warning(line)
        ));
        return Some(None);
    }
    Some(Some(if head == "仲間移動" {
        EventCommand::PartyMove { members }
    } else {
        EventCommand::PartyPlace { members }
    }))
}

/// `[トリガー ...]` の `半径=` が 1 以上の整数でなければ、その値の文字列を返す (#1072)。
fn invalid_trigger_radius(s: &str) -> Option<&str> {
    s.split_whitespace()
        .filter_map(|p| p.strip_prefix("半径="))
        .find(|v| !v.parse::<u32>().is_ok_and(|r| r >= 1))
}

/// `[トリガー ...]` の内部をパースする。
/// 座標トリガー: `@x,y scene=xxx [半径=N] [once=true]`（`半径=` は一枚絵フィールド用 #1072）
/// 自動トリガー: `auto scene=xxx [once=true]`
fn parse_trigger_line(s: &str) -> Option<Event> {
    let mut x: Option<u32> = None;
    let mut y: Option<u32> = None;
    let mut auto = false;
    let mut scene: Option<String> = None;
    let mut once = false;
    let mut radius: Option<u32> = None;

    let mut parts = s.split_whitespace();
    let first = parts.next()?;
    if first == "auto" {
        auto = true;
    } else {
        let coord = first.strip_prefix('@')?;
        let (x_str, y_str) = coord.split_once(',')?;
        x = Some(x_str.trim().parse().ok()?);
        y = Some(y_str.trim().parse().ok()?);
    }

    for p in parts {
        if let Some(val) = p.strip_prefix("scene=") {
            let v = val.trim().to_string();
            if !v.is_empty() {
                scene = Some(v);
            }
        } else if p == "once=true" {
            once = true;
        } else if let Some(val) = p.strip_prefix("半径=") {
            // 一枚絵フィールドの踏み込みの範囲 (#1072)。1 以上の整数でなければこの行は読まない（警告は invalid_trigger_radius）
            radius = Some(val.parse::<u32>().ok().filter(|r| *r >= 1)?);
        }
    }

    let scene = scene?;
    Some(Event::RpgTrigger {
        x,
        y,
        auto,
        scene,
        once,
        radius,
    })
}

fn unquote(s: &str) -> String {
    let s = s.trim();
    // len >= 2 ガード（#287 review）。単独の `"` や `'`（len 1）は starts_with と ends_with が
    // 同じ1文字で両方 true になり、`s[1..s.len()-1]` = `s[1..0]` で範囲アンダーフローして panic する。
    // 病的入力（`font_family: "` 等）でも全 frontmatter パースが落ちないようにする。
    if s.len() >= 2
        && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')))
    {
        s[1..s.len() - 1].to_string()
    } else {
        s.to_string()
    }
}

// マスターデータブロック (#174 / #175) のパース実装は master.rs に分離。
// `use crate::master::try_parse_master_data_block;` は parser.rs 冒頭に集約。

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_unquote_lone_quote_does_not_panic() {
        // 単独の `"` / `'`（len 1）でも panic しない（#287 review・len ガード）。
        assert_eq!(unquote("\""), "\"");
        assert_eq!(unquote("'"), "'");
        // 正常な引用は剥がれる。
        assert_eq!(unquote("\"\""), "");
        assert_eq!(unquote("\"x\""), "x");
        assert_eq!(unquote("'y'"), "y");
        assert_eq!(unquote("plain"), "plain");
    }

    #[test]
    fn test_parse_lone_quote_frontmatter_does_not_panic() {
        // 病的 frontmatter 値（閉じない引用符）でも parse が落ちないこと。
        let input = "---\nengine: name-name\nfont_family: \"\n---\n\n## 1-1: t\n\n**A**:\nx\n";
        let _doc = parse(input); // panic しなければ成功
    }

    #[test]
    fn test_parse_simple_dialog() {
        let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: テスト

**カコ** (suppin_1, 左):
こんにちは。
"#;
        let doc = parse(input);
        assert_eq!(doc.chapters.len(), 1);
        assert_eq!(doc.chapters[0].scenes.len(), 1);
        assert_eq!(doc.chapters[0].scenes[0].events.len(), 1);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Dialog {
                character,
                expression,
                position,
                text,
                ..
            } => {
                assert_eq!(character, &Some("カコ".to_string()));
                assert_eq!(expression, &Some("suppin_1".to_string()));
                assert_eq!(position, &Some("左".to_string()));
                assert_eq!(text, &vec!["こんにちは。".to_string()]);
            }
            _ => panic!("Expected Dialog event"),
        }
    }

    #[test]
    fn bubble_style_is_injected_into_the_next_text_event_and_round_trips() {
        let input = "## 1-1: 舞台\n\n[吹き出し: 叫び]\n**漫才師** (右, depth: 4):\nなんでやねん！\n\n[吹き出し: ナレーション]\n> 客席が沸いた。\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert!(
            matches!(&events[0], Event::Dialog { bubble_style: Some(style), .. } if style == "叫び")
        );
        assert!(
            matches!(&events[1], Event::Narration { bubble_style: Some(style), .. } if style == "ナレーション")
        );
        let emitted = crate::emitter::emit(&doc);
        assert!(emitted.contains("[吹き出し: 叫び]"));
        assert_eq!(parse(&emitted), doc);
    }

    #[test]
    fn bubble_styles_all_round_trip_and_only_attach_to_the_immediately_next_text_event() {
        let styles = ["通常", "静か", "叫び", "内心", "ナレーション"];
        for style in styles {
            let input = format!(
                "## 1-1: 舞台\n\n[吹き出し: {style}]\n**A** (右):\n台詞\n\n[吹き出し: {style}]\n> 地の文\n"
            );
            let doc = parse(&input);
            let events = &doc.chapters[0].scenes[0].events;
            assert!(
                matches!(&events[0], Event::Dialog { bubble_style: Some(actual), .. } if actual == style),
                "Dialog style {style} was not injected"
            );
            assert!(
                matches!(&events[1], Event::Narration { bubble_style: Some(actual), .. } if actual == style),
                "Narration style {style} was not injected"
            );
            assert_eq!(
                parse(&crate::emitter::emit(&doc)),
                doc,
                "style {style} did not round-trip"
            );
        }
    }

    #[test]
    fn bubble_style_and_voice_path_round_trip_for_dialog_and_narration() {
        // `[ボイス:]` は非本文ディレクティブなので、emitter はそれを `[吹き出し:]` より
        // 前に置かなければならない。一般ディレクティブで pending を破棄する契約を緩めず、
        // 音声付き Dialog / Narration の両方で正規出力を固定する。
        let input = "## 1-1: 舞台\n\n[ボイス: tsukkomi.ogg]\n[吹き出し: 叫び]\n**漫才師**:\nなんでやねん！\n\n[ボイス: narration.ogg]\n[吹き出し: ナレーション]\n> 客席が沸いた。\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert!(matches!(
            &events[0],
            Event::Dialog {
                voice_path: Some(voice),
                bubble_style: Some(style),
                ..
            } if voice == "tsukkomi.ogg" && style == "叫び"
        ));
        assert!(matches!(
            &events[1],
            Event::Narration {
                voice_path: Some(voice),
                bubble_style: Some(style),
                ..
            } if voice == "narration.ogg" && style == "ナレーション"
        ));

        let emitted = crate::emitter::emit(&doc);
        assert!(emitted.contains("[ボイス: tsukkomi.ogg]\n[吹き出し: 叫び]"));
        assert!(emitted.contains("[ボイス: narration.ogg]\n[吹き出し: ナレーション]"));
        assert_eq!(parse(&emitted), doc);
    }

    #[test]
    fn bubble_style_is_cleared_by_invalid_directives_and_scene_boundaries() {
        let input = "## 1-1: 一幕\n\n[吹き出し: 叫び]\n[吹き出し: 未定義]\n**A**:\n無効指定後\n\n[吹き出し: 静か]\n[背景: bg.png]\n**A**:\n背景後\n\n[吹き出し: 内心]\n## 1-2: 二幕\n\n**B**:\n次場面\n";
        let doc = parse(input);
        let first = &doc.chapters[0].scenes[0].events;
        let second = &doc.chapters[0].scenes[1].events;
        assert!(matches!(
            &first[0],
            Event::Dialog {
                bubble_style: None,
                ..
            }
        ));
        assert!(matches!(
            &first[2],
            Event::Dialog {
                bubble_style: None,
                ..
            }
        ));
        assert!(matches!(
            &second[0],
            Event::Dialog {
                bubble_style: None,
                ..
            }
        ));
    }

    #[test]
    fn bubble_style_is_cleared_by_all_non_text_boundaries_and_malformed_directives() {
        let input = "## 1-1: 舞台\n\n[吹き出し: 叫び]\n[吹き出し]\n**A**:\n壊れた指定後\n\n[吹き出し: 静か]\n[吹き出し: ]\n**A**:\n空指定後\n\n[吹き出し: 内心]\n[条件: known]\n> 条件内\n[/条件]\n**A**:\n条件後\n\n[吹き出し: 通常]\n[選択]\n- 選ぶ → next\n[/選択]\n**A**:\n選択後\n\n[吹き出し: ナレーション]\n**A** → angry:\n**A**:\n表情変更後\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        for event in events {
            if let Event::Dialog {
                text, bubble_style, ..
            } = event
            {
                assert!(
                    bubble_style.is_none(),
                    "non-text boundary leaked into {text:?}"
                );
            }
        }
    }

    #[test]
    fn test_parse_directives() {
        let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: テスト

[背景: radius/BG_COMMON_GRAD_3.png]
[BGM: amehure.ogg]
[暗転解除]
[SE: se_test.ogg]
[暗転]
[場面転換]
[退場: トモ]
[待機: 1000]
[BGM停止]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 9);
        assert_eq!(
            events[0],
            Event::Background {
                path: "radius/BG_COMMON_GRAD_3.png".to_string(),
                fade_top: None,
                fade_bottom: None,
                fade_left: None,
                fade_right: None,
                brightness: None,
            }
        );
        assert_eq!(
            events[1],
            Event::Bgm {
                path: Some("amehure.ogg".to_string()),
                action: BgmAction::Play,
                fade_ms: None,
            }
        );
        assert_eq!(
            events[2],
            Event::Blackout {
                action: BlackoutAction::Off
            }
        );
        assert_eq!(
            events[3],
            Event::Se {
                paths: vec!["se_test.ogg".to_string()],
                fade_ms: None,
                count: None,
                gap_min_ms: None,
                gap_max_ms: None,
            }
        );
        assert_eq!(
            events[4],
            Event::Blackout {
                action: BlackoutAction::On
            }
        );
        assert_eq!(events[5], Event::SceneTransition);
        assert_eq!(
            events[6],
            Event::Exit {
                character: "トモ".to_string(),
                fade_ms: None,
                exit_direction: None,
            }
        );
        assert_eq!(events[7], Event::Wait { ms: 1000 });
        assert_eq!(
            events[8],
            Event::Bgm {
                path: None,
                action: BgmAction::Stop,
                fade_ms: None,
            }
        );
    }

    #[test]
    fn test_parse_enter_directive() {
        // [登場: 名前 (sprite/表情, 位置)] は無言の Enter Event として parse される (#401)。
        // 複数並記で複数キャラを同時に立てられる。話者タグと同書式・本文なし。
        let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 登場テスト

[登場: せお (theo/normal, 左)]
[登場: スピノ (spino/normal, 右)]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 2);
        assert_eq!(
            events[0],
            Event::Enter {
                character: "せお".to_string(),
                expression: Some("theo/normal".to_string()),
                position: Some("左".to_string()),
                fit: false,
                enter_direction: None,
                depth: None,
            }
        );
        assert_eq!(
            events[1],
            Event::Enter {
                character: "スピノ".to_string(),
                expression: Some("spino/normal".to_string()),
                position: Some("右".to_string()),
                fit: false,
                enter_direction: None,
                depth: None,
            }
        );
    }

    #[test]
    fn test_parse_enter_directive_with_fit_and_roundtrip() {
        // 話者タグ (#294) と同じく末尾の `フィット` トークンを fit=true として読む。
        // emit は `[登場: 名前 (表情, 位置, フィット)]` に戻し、往復で安定する（#401）。
        let input = "[登場: せお (theo/akarame, 左, フィット)]\n";
        let event = parse_directive(input.trim(), EventImageTransition::Fade)
            .expect("登場 directive should parse");
        assert_eq!(
            event,
            Event::Enter {
                character: "せお".to_string(),
                expression: Some("theo/akarame".to_string()),
                position: Some("左".to_string()),
                fit: true,
                enter_direction: None,
                depth: None,
            }
        );

        // round-trip: Enter を含む最小 Document を emit → 同じディレクティブ行が出る。
        let doc = parse(&format!(
            "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n{input}"
        ));
        let emitted = crate::emitter::emit(&doc);
        assert!(
            emitted.contains("[登場: せお (theo/akarame, 左, フィット)]"),
            "emitted should contain the 登場 directive, got:\n{emitted}"
        );
    }

    // =================================================================================
    // #694: シアターモードのキャラクター奥行き配置 (`depth: N` / `depth=N`)。
    // parse_depth_token（is_fit_token の姉妹関数）の decision table を単体で固定し、
    // 話者タグ/登場ディレクティブでの実パース・継承・round-trip を確認する。
    // =================================================================================

    #[test]
    fn test_parse_depth_token_decision_table() {
        // Row1: key が "depth" でなければトークンとして扱わない（position 等の位置取りに残す）。
        assert_eq!(parse_depth_token("フィット"), None);
        assert_eq!(parse_depth_token("左"), None);
        // Row2: bare "depth"（値なし、コロンも `=` もない）は depth トークンだが値なし → Some(None)。
        assert_eq!(parse_depth_token("depth"), Some(None));
        // Row2 相当: "depth:" も値が空文字列でパース失敗 → Some(None)。
        assert_eq!(parse_depth_token("depth:"), Some(None));
        // key=value 区切りは `:` と `=` の両方に対応する。
        assert_eq!(parse_depth_token("depth: 3"), Some(Some(3.0)));
        assert_eq!(parse_depth_token("depth=3"), Some(Some(3.0)));
        // 境界値 0 はクランプなしでそのまま通る。
        assert_eq!(parse_depth_token("depth: 0"), Some(Some(0.0)));
        // 負値もクランプされない（フロント側/computeCameraProjection 側で最終防御する設計）。
        assert_eq!(parse_depth_token("depth: -0.001"), Some(Some(-0.001)));
        // Row3: 値はあるが f32 としてパース失敗 → Some(None)。
        assert_eq!(parse_depth_token("depth: abc"), Some(None));
        // Row4: パース自体は成功するが非有限（NaN/Infinity）→ is_finite() で弾かれ Some(None)。
        assert_eq!(parse_depth_token("depth: NaN"), Some(None));
        assert_eq!(parse_depth_token("depth: Infinity"), Some(None));
        // キー比較は大文字小文字を区別する。"Depth:" は depth トークンとして認識されない。
        assert_eq!(parse_depth_token("Depth: 3"), None);
        // 空文字列はキーが "depth" と一致しないので None。
        assert_eq!(parse_depth_token(""), None);
    }

    #[test]
    fn test_parse_character_attrs_depth_duplicate_last_wins() {
        // 同じ属性リスト内で depth: が複数回書かれた場合、最後の値が勝つ
        // （parse_character_attrs のフィルタが逐次代入するため、実装が最初勝ちに退行していないか確認）。
        let (_, _, _, depth) = parse_character_attrs("笑顔, 左, depth: 1, depth: 9");
        assert_eq!(depth, Some(9.0));
    }

    #[test]
    fn test_parse_character_attrs_fit_and_depth_order_independent() {
        // フィット / depth トークンの記述順序に依存しないことを確認する（どちらも位置取りから
        // フィルタで除外されるだけなので、順序が違っても結果は一致するはず）。
        let (expr_a, pos_a, fit_a, depth_a) = parse_character_attrs("笑顔, 左, フィット, depth: 3");
        let (expr_b, pos_b, fit_b, depth_b) = parse_character_attrs("笑顔, 左, depth: 3, フィット");
        assert_eq!(
            (expr_a, pos_a, fit_a, depth_a),
            (expr_b, pos_b, fit_b, depth_b)
        );
        assert!(fit_a);
        assert_eq!(depth_a, Some(3.0));
    }

    #[test]
    fn test_parse_character_attrs_depth_only_does_not_leak_into_positional() {
        // 位置トークンなしで depth: だけを書いても、positional 配列（expression/position 判定）に
        // 混ざらない（フィルタで除外されているので expression/position は両方 None のまま）。
        let (expression, position, fit, depth) = parse_character_attrs("depth: 5");
        assert_eq!(expression, None);
        assert_eq!(position, None);
        assert!(!fit);
        assert_eq!(depth, Some(5.0));
    }

    #[test]
    fn test_dialog_depth_parse_and_roundtrip() {
        // 話者タグの depth: N が Event::Dialog.depth にパースされる。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n**ボケ** (笑顔, 上手, depth: 3):\nなんでやねん\n";
        let doc = parse(input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Dialog {
                depth,
                position,
                expression,
                ..
            } => {
                assert_eq!(depth, &Some(3.0));
                assert_eq!(position, &Some("上手".to_string()));
                assert_eq!(expression, &Some("笑顔".to_string()));
            }
            other => panic!("Expected Dialog event, got {other:?}"),
        }

        // round-trip: emit → 再parse でも同じ depth が得られる。
        let emitted = crate::emitter::emit(&doc);
        let doc2 = parse(&emitted);
        match &doc2.chapters[0].scenes[0].events[0] {
            Event::Dialog { depth, .. } => assert_eq!(depth, &Some(3.0), "emit結果:\n{emitted}"),
            other => panic!("Expected Dialog event after roundtrip, got {other:?}"),
        }
    }

    #[test]
    fn test_dialog_depth_zero_vs_omitted_emit_distinction() {
        // #694: depth: 0 明示指定 (Some(0.0)) は emit でも省略されない
        // （None との区別を保つ。doc の主張の裏取り）。
        let doc_with_zero = parse(
            "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n**カコ** (笑顔, 左, depth: 0):\nセリフ\n",
        );
        match &doc_with_zero.chapters[0].scenes[0].events[0] {
            Event::Dialog { depth, .. } => assert_eq!(depth, &Some(0.0)),
            other => panic!("Expected Dialog event, got {other:?}"),
        }
        let emitted_with_zero = crate::emitter::emit(&doc_with_zero);
        assert!(
            emitted_with_zero.contains("depth: 0"),
            "明示指定の depth: 0 は emit で省略されない: {emitted_with_zero}"
        );

        // depth 省略の話者タグは depth==None、emit 結果にも depth トークンが出ない。
        let doc_omitted = parse(
            "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n**カコ** (笑顔, 左):\nセリフ\n",
        );
        match &doc_omitted.chapters[0].scenes[0].events[0] {
            Event::Dialog { depth, .. } => assert_eq!(depth, &None),
            other => panic!("Expected Dialog event, got {other:?}"),
        }
        let emitted_omitted = crate::emitter::emit(&doc_omitted);
        assert!(
            !emitted_omitted.contains("depth"),
            "depth 省略時は emit 結果に depth トークンが出ない: {emitted_omitted}"
        );
    }

    #[test]
    fn test_dialog_depth_continuation_inherits_last_speaker_depth() {
        // 話者行の depth: 3 の後、空行区切りの継続テキスト行（話者タグなし）も
        // last_depth 継承により depth: Some(3.0) を持つ。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n**カコ** (笑顔, 左, depth: 3):\nセリフ1\n\nセリフ2\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events.len(),
            2,
            "話者行 + 継続行で2つの Dialog になるはず: {events:?}"
        );
        for event in events {
            match event {
                Event::Dialog { depth, text, .. } => {
                    assert_eq!(
                        depth,
                        &Some(3.0),
                        "text={text:?} の depth が継承されていない"
                    );
                }
                other => panic!("Expected Dialog event, got {other:?}"),
            }
        }
    }

    #[test]
    fn test_dialog_depth_survives_expression_change_continuation() {
        // 表情チェンジ (`**キャラ** → 表情:`) は position/fit/depth を更新しないため、
        // その後の継続テキスト行は表情チェンジ前の depth をそのまま継承する。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n**カコ** (笑顔, 左, depth: 3):\nセリフ1\n\n**カコ** → 困り:\nセリフ2\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        // [Dialog(笑顔), ExpressionChange(困り), Dialog(困り)] の3イベント。
        assert_eq!(events.len(), 3, "events={events:?}");
        match &events[2] {
            Event::Dialog {
                depth,
                position,
                expression,
                ..
            } => {
                assert_eq!(depth, &Some(3.0));
                assert_eq!(position, &Some("左".to_string()));
                assert_eq!(expression, &Some("困り".to_string()));
            }
            other => panic!("Expected Dialog event, got {other:?}"),
        }
    }

    #[test]
    fn test_dialog_depth_resets_on_scene_heading_crossing() {
        // 新しい `## シーン` 見出しを跨ぐと last_depth（と last_position）は None にリセットされる。
        // 表情チェンジは position/fit/depth を更新しないため、新シーン最初の行が表情チェンジだと
        // シーン跨ぎのリセットが効いていない限り前シーンの depth/position が漏れてしまう
        // （last_character だけをリセットしても防げない、last_depth 自体のリセットを狙い撃つ回帰テスト）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s1: 1\n\n**カコ** (笑顔, 左, depth: 3):\nセリフ1\n\n## s2: 2\n\n**カコ** → 困り:\nセリフ2\n";
        let doc = parse(input);
        assert_eq!(doc.chapters[0].scenes.len(), 2);
        let scene2_events = &doc.chapters[0].scenes[1].events;
        // [ExpressionChange(困り), Dialog(困り)] の2イベント。
        assert_eq!(scene2_events.len(), 2, "events={scene2_events:?}");
        match &scene2_events[1] {
            Event::Dialog {
                depth, position, ..
            } => {
                assert_eq!(depth, &None, "前シーンの depth: 3 が漏れている");
                assert_eq!(position, &None, "前シーンの position が漏れている");
            }
            other => panic!("Expected Dialog event, got {other:?}"),
        }
    }

    #[test]
    fn test_enter_directive_depth_parse() {
        // [登場: 名前 (表情, 位置, depth: N)] の depth が Event::Enter.depth にパースされる。
        assert_eq!(
            parse_directive(
                "[登場: せお (theo/akarame, 左, depth: 5)]",
                EventImageTransition::Fade
            ),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: Some("theo/akarame".to_string()),
                position: Some("左".to_string()),
                fit: false,
                enter_direction: None,
                depth: Some(5.0),
            })
        );
    }

    #[test]
    fn test_parse_enter_directive_edge_cases() {
        // 登場ディレクティブのエッジケース (#401)。
        // 期待挙動は engine の実表示ガード（character && expression && position）と整合させる:
        // expression/position が揃わない指定は Enter を emit しても立ち絵は silent skip される。

        // 名前のみ（括弧なし）→ 名前だけの Enter（expression/position=None）。
        // engine 側で expression/position が無いため立ち絵は出ない（silent skip）。
        assert_eq!(
            parse_directive("[登場: せお]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );

        // 空（名前なし）→ None（Event を emit しない）。
        assert_eq!(parse_directive("[登場:]", EventImageTransition::Fade), None);

        // 位置省略（expression のみ）→ expression=Some, position=None。
        assert_eq!(
            parse_directive("[登場: せお (theo/normal)]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: Some("theo/normal".to_string()),
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );

        // 閉じ括弧なし（修正1）→ 属性を無視して名前のみ（expression/position=None）。
        // 話者タグと同じく「両括弧が揃う時だけ属性を読む」に揃えた結果。
        assert_eq!(
            parse_directive("[登場: せお (theo]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );

        // 開き括弧の直後が空・閉じ括弧なし → 同上（旧実装は expression=Some("") にしていた）。
        assert_eq!(
            parse_directive("[登場: せお (]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );
    }

    #[test]
    fn test_parse_enter_exit_stage_direction() {
        // #684: 任意の方向引数（上手/下手）。括弧なし・括弧ありの両方、Enter/Exit 両方を確認する。

        // 括弧なし + 方向引数（修正確認: 旧実装は character が "トモ, 上手から" に壊れていた）。
        assert_eq!(
            parse_directive("[登場: トモ, 上手から]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "トモ".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: Some(StageDirection::Kamite),
                depth: None,
            })
        );

        // 括弧あり + 方向引数（閉じ括弧より後ろを見る）。
        assert_eq!(
            parse_directive(
                "[登場: せお (theo/normal, 左), 下手から]",
                EventImageTransition::Fade
            ),
            Some(Event::Enter {
                character: "せお".to_string(),
                expression: Some("theo/normal".to_string()),
                position: Some("左".to_string()),
                fit: false,
                enter_direction: Some(StageDirection::Shimote),
                depth: None,
            })
        );

        // 未知の方向トークンは None にフォールバック（後方互換）。
        assert_eq!(
            parse_directive("[登場: トモ, 舞台裏から]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "トモ".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );

        // 引数なしは従来通り None（後方互換）。
        assert_eq!(
            parse_directive("[登場: トモ]", EventImageTransition::Fade),
            Some(Event::Enter {
                character: "トモ".to_string(),
                expression: None,
                position: None,
                fit: false,
                enter_direction: None,
                depth: None,
            })
        );

        // 退場: 方向引数とフェード kv は併記できる。
        assert_eq!(
            parse_directive("[退場: トモ, 下手へ]", EventImageTransition::Fade),
            Some(Event::Exit {
                character: "トモ".to_string(),
                fade_ms: None,
                exit_direction: Some(StageDirection::Shimote),
            })
        );
        assert_eq!(
            parse_directive(
                "[退場: トモ, フェード=500, 上手へ]",
                EventImageTransition::Fade
            ),
            Some(Event::Exit {
                character: "トモ".to_string(),
                fade_ms: Some(500),
                exit_direction: Some(StageDirection::Kamite),
            })
        );

        // round-trip: 方向引数ありは emit でも保持される。無しは従来通り non-破壊。
        let doc = parse(
            "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## s: t\n\n[登場: トモ, 上手から]\n[退場: トモ, 下手へ]\n",
        );
        let emitted = crate::emitter::emit(&doc);
        assert!(
            emitted.contains("[登場: トモ, 上手から]"),
            "emit 結果:\n{emitted}"
        );
        assert!(
            emitted.contains("[退場: トモ, 下手へ]"),
            "emit 結果:\n{emitted}"
        );
    }

    #[test]
    fn test_parse_animate_directive() {
        let input = r#"---
engine: name-name
chapter: 1
title: "アニメテスト"
---

## anim: アニメ

[アニメ: target=ナレーター, x=+500, rotation=360, duration=3000, easing=ease-out]
[アニメ: target=車, scale=1.5, duration=1500]
[アニメ: target=寿司, y=-200, duration=800, easing=ease-in]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        if let Event::Animate {
            target,
            dx,
            rotation,
            duration_ms,
            easing,
            ..
        } = &events[0]
        {
            assert_eq!(target, "ナレーター");
            assert_eq!(dx.as_deref(), Some("+500"));
            assert_eq!(rotation.as_deref(), Some("360"));
            assert_eq!(*duration_ms, 3000);
            assert_eq!(*easing, crate::models::Easing::EaseOut);
        } else {
            panic!("expected Animate, got {:?}", events[0]);
        }
        if let Event::Animate {
            target,
            scale,
            duration_ms,
            easing,
            ..
        } = &events[1]
        {
            assert_eq!(target, "車");
            assert_eq!(*scale, Some(1.5));
            assert_eq!(*duration_ms, 1500);
            assert_eq!(*easing, crate::models::Easing::Linear);
        } else {
            panic!("expected Animate, got {:?}", events[1]);
        }
        if let Event::Animate {
            target, dy, easing, ..
        } = &events[2]
        {
            assert_eq!(target, "寿司");
            assert_eq!(dy.as_deref(), Some("-200"));
            assert_eq!(*easing, crate::models::Easing::EaseIn);
        } else {
            panic!("expected Animate, got {:?}", events[2]);
        }
    }

    #[test]
    fn test_animate_directive_japanese_keys() {
        // 日本語キーの別名 (target=対象, rotation=回転, scale=拡縮, duration=時間) も受理する
        let input = r#"---
engine: name-name
chapter: 1
title: "JP"
---

## s: テスト

[アニメ: 対象=車, 回転=180, 拡縮=2, 時間=2000]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        if let Event::Animate {
            target,
            rotation,
            scale,
            duration_ms,
            ..
        } = &events[0]
        {
            assert_eq!(target, "車");
            assert_eq!(rotation.as_deref(), Some("180"));
            assert_eq!(*scale, Some(2.0));
            assert_eq!(*duration_ms, 2000);
        } else {
            panic!("expected Animate");
        }
    }

    #[test]
    fn test_animate_directive_missing_required() {
        // target / duration が欠けると Animate は生成されず directive は捨てられる
        let input = r#"---
engine: name-name
chapter: 1
title: "miss"
---

## s: テスト

[アニメ: x=+100, duration=1000]
[アニメ: target=車]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        // どちらも捨てられる
        assert_eq!(events.len(), 0);
    }

    #[test]
    fn test_parse_front_matter() {
        let input = r#"---
engine: name-name
chapter: 2
title: "第二章"
hidden: true
default_bgm: test.ogg
---

## 2-1: テスト
"#;
        let doc = parse(input);
        assert_eq!(doc.engine, "name-name");
        assert_eq!(doc.chapters[0].number, 2);
        assert_eq!(doc.chapters[0].title, "第二章");
        assert!(doc.chapters[0].hidden);
        assert_eq!(doc.chapters[0].default_bgm, Some("test.ogg".to_string()));
    }

    #[test]
    fn test_dialog_borderless() {
        let input = "## 1-1: テスト\n[枠なし]\n> こんにちは\n[枠あり]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        assert!(
            matches!(&events[0], Event::DialogBorderless { borderless: true }),
            "expected DialogBorderless(true), got {:?}",
            events[0]
        );
        assert!(
            matches!(&events[1], Event::Narration { .. }),
            "expected Narration, got {:?}",
            events[1]
        );
        assert!(
            matches!(&events[2], Event::DialogBorderless { borderless: false }),
            "expected DialogBorderless(false), got {:?}",
            events[2]
        );
    }

    // ===== Master data blocks (#174) =====

    #[test]
    fn parses_monster_block_with_all_fields() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター slime]
名前: スライム
HP: 10
MP: 0
ATK: 3
DEF: 1
AGI: 2
EXP: 2
GOLD: 1
スプライト: monsters/slime.png
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        match &events[0] {
            Event::Monster(m) => {
                assert_eq!(m.id, "slime");
                assert_eq!(m.name, "スライム");
                assert_eq!(m.hp, 10);
                assert_eq!(m.mp, 0);
                assert_eq!(m.atk, 3);
                assert_eq!(m.def_value, 1);
                assert_eq!(m.agi, 2);
                assert_eq!(m.exp, 2);
                assert_eq!(m.gold, 1);
                assert_eq!(m.sprite.as_deref(), Some("monsters/slime.png"));
                assert_eq!(m.builtin, None);
            }
            other => panic!("expected Monster, got {other:?}"),
        }
    }

    #[test]
    fn monster_block_collects_action_lines_as_raw_strings() {
        // 行動: は書いた順の生文字列で透過する（検証しない。不正な行は runtime が無視する）。空の行動: は捨てる
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター kraken]
名前: タコ
HP: 120
行動: 条件=初手 候補=墨
行動: 条件=HP<30%, 仲間<=1 候補=触手:2 | 墨:1
行動:
action: 候補=こうげき
行動: でたらめ ??
[/モンスター]

[モンスター plain]
名前: ふつう
HP: 5
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Monster(m) => assert_eq!(
                m.actions.as_deref(),
                Some(
                    &[
                        "条件=初手 候補=墨".to_string(),
                        "条件=HP<30%, 仲間<=1 候補=触手:2 | 墨:1".to_string(),
                        "候補=こうげき".to_string(),
                        "でたらめ ??".to_string(),
                    ][..]
                )
            ),
            other => panic!("expected Monster, got {other:?}"),
        }
        match &events[1] {
            Event::Monster(m) => assert_eq!(m.actions, None),
            other => panic!("expected Monster, got {other:?}"),
        }
    }

    #[test]
    fn monster_block_collects_counter_and_on_death_lines_as_raw_strings() {
        // 反撃: は書いた順の生文字列、死亡時: は最初の 1 行だけ。どちらも検証しない・空は捨てる (#837)
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター boss]
名前: ボス
HP: 50
反撃: 条件=受けた=系統:fire 候補=氷
counter: 条件=被弾>=3 候補=こうげき
反撃:
死亡時: 候補=自爆
onDeath: 候補=無視される
[/モンスター]

[モンスター plain]
名前: ふつう
HP: 5
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Monster(m) => {
                assert_eq!(
                    m.counters.as_deref(),
                    Some(
                        &[
                            "条件=受けた=系統:fire 候補=氷".to_string(),
                            "条件=被弾>=3 候補=こうげき".to_string(),
                        ][..]
                    )
                );
                assert_eq!(m.on_death.as_deref(), Some("候補=自爆"));
            }
            other => panic!("expected Monster, got {other:?}"),
        }
        match &events[1] {
            Event::Monster(m) => {
                assert_eq!(m.counters, None);
                assert_eq!(m.on_death, None);
            }
            other => panic!("expected Monster, got {other:?}"),
        }
    }

    #[test]
    fn monster_block_parses_affinity_and_roundtrips_through_emit() {
        // 弱点/半減/無効/吸収 (#872)。パース → emit → 再パースで同じ相性になる。書かない敵は None
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター boss]
名前: ボス
HP: 50
弱点: water, ice
半減: fire
無効: wind, death
吸収: thunder
[/モンスター]

[モンスター plain]
名前: ふつう
HP: 5
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Monster(m) => {
                let a = m.affinity.as_ref().expect("affinity");
                assert_eq!(a.weak, vec!["water", "ice"]);
                assert_eq!(a.halve, vec!["fire"]);
                assert_eq!(a.nullify, vec!["wind", "death"]);
                assert_eq!(a.absorb, vec!["thunder"]);
            }
            other => panic!("expected Monster, got {other:?}"),
        }
        match &events[1] {
            Event::Monster(m) => assert_eq!(m.affinity, None),
            other => panic!("expected Monster, got {other:?}"),
        }
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(
            doc.chapters[0].scenes[0].events,
            doc2.chapters[0].scenes[0].events
        );
    }

    #[test]
    fn monster_block_without_name_is_dropped() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター nameless]
HP: 5
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 0, "block without 名前 should be dropped");
    }

    #[test]
    fn parses_item_block_with_effect() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[アイテム やくそう]
名前: やくそう
種別: 回復
価格: 8
効果: heal 30
[/アイテム]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Item(it) => {
                assert_eq!(it.id, "やくそう");
                assert_eq!(it.name, "やくそう");
                assert_eq!(it.kind, "回復");
                assert_eq!(it.price, Some(8));
                assert_eq!(it.effect.as_deref(), Some("heal 30"));
                assert_eq!(it.builtin, None);
            }
            other => panic!("expected Item, got {other:?}"),
        }
    }

    #[test]
    fn parses_spell_block_with_builtin() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[呪文 ザラキ]
名前: ザラキ
MP: 8
対象: 敵全体
builtin: zaraki
[/呪文]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Spell(sp) => {
                assert_eq!(sp.id, "ザラキ");
                assert_eq!(sp.name, "ザラキ");
                assert_eq!(sp.mp, 8);
                assert_eq!(sp.target, "敵全体");
                assert_eq!(sp.builtin.as_deref(), Some("zaraki"));
                assert_eq!(sp.effect, None);
                assert_eq!(sp.school, None);
                assert!(!sp.multi_target);
            }
            other => panic!("expected Spell, got {other:?}"),
        }
    }

    #[test]
    fn parses_spell_multi_target_flag() {
        let spell = |extra: &str| {
            let input = format!(
                "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n## data: マスター\n\n[呪文 メラ]\n名前: メラ\nMP: 2\n対象: 敵単体\n{extra}効果: damage 8..14\n[/呪文]\n"
            );
            let doc = parse(&input);
            match &doc.chapters[0].scenes[0].events[0] {
                Event::Spell(sp) => sp.clone(),
                other => panic!("expected Spell, got {other:?}"),
            }
        };
        assert!(spell("全体化: 可\n").multi_target);
        assert!(spell("全体化: はい\n").multi_target);
        assert!(!spell("全体化: 不可\n").multi_target);
        assert!(!spell("全体化: ほげ\n").multi_target);
        assert!(!spell("").multi_target);
    }

    #[test]
    fn parses_spell_block_with_declarative_effect_and_school() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[呪文 メラ]
名前: メラ
MP: 2
対象: 敵単体
系統: fire
効果: damage 8..14 type=fire
[/呪文]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Spell(sp) => {
                assert_eq!(sp.school.as_deref(), Some("fire"));
                assert_eq!(sp.effect.as_deref(), Some("damage 8..14 type=fire"));
            }
            other => panic!("expected Spell, got {other:?}"),
        }
    }

    #[test]
    fn parses_skill_block_separately_from_spell() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[特技 ink]
名前: すみはき
対象: 相手全体
効果: damage 3..5
メッセージ: {user}は 墨を はいた！
予兆: 触手が ふるえている
[/特技]

[特技 mend]
name: いやし
builtin: some_builtin
[/特技]

[特技 noname]
対象: 自分
[/特技]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        // 名前の無いブロックは破棄される（[呪文] と同じ）
        let skills: Vec<&SkillDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Skill(s) => Some(s),
                _ => None,
            })
            .collect();
        assert_eq!(skills.len(), 2);
        assert!(!events.iter().any(|e| matches!(e, Event::Spell(_))));
        assert_eq!(skills[0].id, "ink");
        assert_eq!(skills[0].name, "すみはき");
        assert_eq!(skills[0].target, "相手全体");
        assert_eq!(skills[0].effect.as_deref(), Some("damage 3..5"));
        assert_eq!(skills[0].builtin, None);
        assert_eq!(skills[0].message.as_deref(), Some("{user}は 墨を はいた！"));
        assert_eq!(skills[0].telegraph.as_deref(), Some("触手が ふるえている"));
        // 対象の既定は相手単体、英語キーも受理
        assert_eq!(skills[1].target, "相手単体");
        assert_eq!(skills[1].builtin.as_deref(), Some("some_builtin"));
        assert_eq!(skills[1].message, None);
    }

    #[test]
    fn battle_script_block_parses_raw_rules_in_order() {
        // [戦闘] (#741): 敵・味方は専用欄、ルール行は書いた順に `キー: 値` の生文字列で透過。
        // 値が空のルール・未知のキーは捨てる。名前・敵・味方の英語キーも受理する
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[戦闘 noto]
名前: 能登の海
敵: boss, cell
味方: hero
味方: ally , ally2
にげる: 不可
台詞: 条件=開始 話者=水の召喚獣 文=……:こんにちは
参戦: 条件=HP[hero]<=1 対象=ally
付与: 味方=hero わざ=slash 魔法=fire,ice
強制: 条件=ターン>=2 対象=boss HP=50% 解除=poison 文=ボスが ふんばった
未知のキー: 何か
下限:
固定: 結果=敗北 上限ターン=8
勝利時: フラグ=won=true 次=after
[/戦闘]

[戦闘 minimal]
[/戦闘]

[戦闘 en]
party: a
enemies: x
[/戦闘]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let defs: Vec<&BattleScriptDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::BattleScript(b) => Some(b),
                _ => None,
            })
            .collect();
        assert_eq!(defs.len(), 3);
        assert_eq!(defs[0].id, "noto");
        assert_eq!(defs[0].name.as_deref(), Some("能登の海"));
        assert_eq!(defs[0].enemies.as_deref(), Some("boss, cell"));
        assert_eq!(
            defs[0].party.as_deref(),
            Some(&["hero".to_string(), "ally , ally2".to_string()][..])
        );
        assert_eq!(
            defs[0].rules,
            vec![
                "にげる: 不可".to_string(),
                "台詞: 条件=開始 話者=水の召喚獣 文=……:こんにちは".to_string(),
                "参戦: 条件=HP[hero]<=1 対象=ally".to_string(),
                "付与: 味方=hero わざ=slash 魔法=fire,ice".to_string(),
                "強制: 条件=ターン>=2 対象=boss HP=50% 解除=poison 文=ボスが ふんばった"
                    .to_string(),
                "固定: 結果=敗北 上限ターン=8".to_string(),
                "勝利時: フラグ=won=true 次=after".to_string(),
            ]
        );
        // 何も書かない [戦闘] も定義として残る（空のルール・敵なし。runtime が「敵なし」を警告する）
        assert_eq!(defs[1].id, "minimal");
        assert_eq!(defs[1].name, None);
        assert_eq!(defs[1].enemies, None);
        assert_eq!(defs[1].party, None);
        assert!(defs[1].rules.is_empty());
        // 英語キー
        assert_eq!(defs[2].enemies.as_deref(), Some("x"));
        assert_eq!(defs[2].party.as_deref(), Some(&["a".to_string()][..]));
    }

    #[test]
    fn battle_script_uses_only_first_enemy_line() {
        // 敵: が複数行あっても最初の 1 行だけを使う（残りは警告して捨てる。警告はテスト中は出ない）
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: m\n\n[戦闘 two]\n敵: a\n敵: b\n[/戦闘]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let def = events
            .iter()
            .find_map(|e| match e {
                Event::BattleScript(b) => Some(b),
                _ => None,
            })
            .expect("battle script");
        assert_eq!(def.enemies.as_deref(), Some("a"));
    }

    #[test]
    fn battle_script_header_requires_id() {
        // id が空の [戦闘 ] は捨てる（ヘッダとして成立しない）
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: m\n\n[戦闘 ]\n敵: x\n[/戦闘]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert!(!events.iter().any(|e| matches!(e, Event::BattleScript(_))));
    }

    #[test]
    fn rpg_event_battle_command_flushes_pending_dialog_and_keeps_order() {
        // [イベント] の `[戦闘: id]` (#741): 直前の台詞を確定してからコマンドにする。id が空なら捨てる
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[イベント go]
**衛兵**:
やる気か。
[戦闘: noto]
[戦闘: ]
ひとこと。
[戦闘: second ]
[/イベント]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::RpgEvent { commands, .. } => {
                assert_eq!(commands.len(), 4, "{commands:?}");
                assert!(
                    matches!(&commands[0], EventCommand::Dialog { character: Some(c), .. } if c == "衛兵")
                );
                assert!(matches!(&commands[1], EventCommand::Battle { id } if id == "noto"));
                assert!(
                    matches!(&commands[2], EventCommand::Dialog { character: Some(c), .. } if c == "衛兵")
                );
                assert!(matches!(&commands[3], EventCommand::Battle { id } if id == "second"));
            }
            other => panic!("expected RpgEvent, got {other:?}"),
        }
    }

    #[test]
    fn status_block_parses_raw_fields() {
        // [状態] (#870): 名前必須、ほかは生文字列で透過、空の値は未指定、英語キーも受理
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[状態 poison]
名前: どく
持続: 5
継続ダメージ: 1/16
解除: 被ダメージ
[/状態]

[状態 zombie]
名前: ゾンビ
反転: 回復, ダメージ
行動:
[/状態]

[状態 eng]
name: Eng
duration: 2
tick_damage: 3..4
action: 混乱
expire: 戦闘不能
[/状態]

[状態 noname]
持続: 3
[/状態]
"#;
        let doc = parse(input);
        let statuses: Vec<&StatusDef> = doc.chapters[0].scenes[0]
            .events
            .iter()
            .filter_map(|e| match e {
                Event::Status(s) => Some(s),
                _ => None,
            })
            .collect();
        assert_eq!(statuses.len(), 3, "名前の無いブロックは破棄される");
        assert_eq!(statuses[0].id, "poison");
        assert_eq!(statuses[0].name, "どく");
        assert_eq!(statuses[0].duration.as_deref(), Some("5"));
        assert_eq!(statuses[0].tick_damage.as_deref(), Some("1/16"));
        assert_eq!(statuses[0].cure.as_deref(), Some("被ダメージ"));
        assert_eq!(statuses[0].action, None);
        assert_eq!(statuses[1].reverse.as_deref(), Some("回復, ダメージ"));
        assert_eq!(statuses[1].action, None, "空の値は未指定");
        assert_eq!(statuses[2].name, "Eng");
        assert_eq!(statuses[2].duration.as_deref(), Some("2"));
        assert_eq!(statuses[2].tick_damage.as_deref(), Some("3..4"));
        assert_eq!(statuses[2].action.as_deref(), Some("混乱"));
        assert_eq!(statuses[2].expire.as_deref(), Some("戦闘不能"));
        // 出力して読み直しても同じ（状態ブロックは他のマスターに化けない）
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(
            doc.chapters[0].scenes[0].events,
            doc2.chapters[0].scenes[0].events
        );
    }

    #[test]
    fn magicite_block_parses_and_round_trips() {
        // [魔石] (#889): 名前必須、属性は正規化・重複排除・最大2つ、ボーナスは生文字列、空の値は未指定
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[魔石 sea]
名前: 日本海の石
召喚獣: 日本海の召喚獣
属性: ＷＡＴＥＲ, water, Ice
対象: 相手全体
消費MP: 6
効果: damage 20..30 type=water
メッセージ: {user}は 波を よびだした！
装備時: hp+20, def+3
成長: hp+2
装備可: hero, ally
[/魔石]

[魔石 plain]
名前: ただの石
属性:
装備時:
[/魔石]

[魔石 noname]
属性: fire
[/魔石]

[魔石 many]
名前: たくさん
属性: fire, ice, wind, 無属性
[/魔石]

[パーティ hero]
名前: 主人公
HP: 30
ATK: 5
DEF: 3
AGI: 4
魔石: sea, plain
魔石: sea，many
魔石枠: 2
[/パーティ]

[パーティ none]
名前: なし
HP: 1
ATK: 1
DEF: 1
AGI: 1
魔石枠: 0
[/パーティ]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let stones: Vec<&MagiciteDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Magicite(m) => Some(m),
                _ => None,
            })
            .collect();
        assert_eq!(stones.len(), 3, "名前の無いブロックは破棄される");
        let sea = stones[0];
        assert_eq!(sea.id, "sea");
        assert_eq!(sea.summon.as_deref(), Some("日本海の召喚獣"));
        assert_eq!(sea.elements, vec!["water", "ice"]);
        assert_eq!(sea.target, "相手全体");
        assert_eq!(sea.mp, 6);
        assert_eq!(sea.effect.as_deref(), Some("damage 20..30 type=water"));
        assert_eq!(sea.equip_bonus.as_deref(), Some("hp+20, def+3"));
        assert_eq!(sea.growth.as_deref(), Some("hp+2"));
        assert_eq!(
            sea.equippable_by.as_deref(),
            Some(&["hero".to_string(), "ally".to_string()][..])
        );
        let plain = stones[1];
        assert!(plain.elements.is_empty(), "空の属性は未指定");
        assert_eq!(plain.equip_bonus, None, "空の値は未指定");
        assert_eq!(plain.target, "相手単体", "対象の既定は相手単体");
        assert_eq!(plain.mp, 0);
        assert_eq!(plain.equippable_by, None);
        assert_eq!(
            stones[2].elements,
            vec!["fire", "ice"],
            "属性は最大2つ・無属性は書けない"
        );
        let members: Vec<&PartyMemberDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::PartyMember(p) => Some(p),
                _ => None,
            })
            .collect();
        assert_eq!(
            members[0].magicites.as_deref(),
            Some(&["sea".to_string(), "plain".to_string(), "many".to_string()][..]),
            "複数行・全角カンマ・重複排除"
        );
        assert_eq!(members[0].magicite_slots, Some(2));
        assert_eq!(members[1].magicites, None);
        assert_eq!(members[1].magicite_slots, Some(0), "枠 0 は有効な指定");
        // 出力して読み直しても同じ
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(*events, doc2.chapters[0].scenes[0].events);
    }

    #[test]
    fn summon_block_parses_and_round_trips() {
        // [召喚獣] (#750): 名前必須、属性は正規化・重複排除・最大2つ、想像は真偽（既定 偽・読めない値は偽）、空の値は未指定。
        // [魔石] / [特技] の 召喚獣id は参照の id（既存の 召喚獣: 表示名とは別）
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[召喚獣 S001]
名前: 日本海の召喚獣
属性: ＷＡＴＥＲ, water
画像: summons/S001.webp
向き: 左
効果音: se/wave.ogg
想像: はい
対象: 相手全体
効果: damage 20..30 type=water
メッセージ: {user}は 荒波を よんだ！
[/召喚獣]

[召喚獣 plain]
名前: ただの
画像:
想像: いいえ
[/召喚獣]

[召喚獣 odd]
名前: へんな
想像: たぶん
向き: 斜め
属性: fire, ice, wind
まぎれ: 1
[/召喚獣]

[召喚獣 noname]
画像: a.webp
[/召喚獣]

[魔石 sea]
名前: 日本海の石
召喚獣: 表示名のまま
召喚獣id: S001
[/魔石]

[魔石 old]
名前: 古い石
召喚獣: 表示名だけ
[/魔石]

[特技 wave]
名前: なみ
召喚獣id: S001
[/特技]

[特技 hit]
名前: たたく
召喚獣id:
[/特技]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let beasts: Vec<&SummonDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Summon(b) => Some(b),
                _ => None,
            })
            .collect();
        assert_eq!(beasts.len(), 3, "名前の無いブロックは破棄される");
        let s1 = beasts[0];
        assert_eq!(s1.id, "S001");
        assert_eq!(s1.elements, vec!["water"]);
        assert_eq!(s1.image.as_deref(), Some("summons/S001.webp"));
        assert_eq!(s1.facing.as_deref(), Some("left"));
        assert_eq!(s1.se.as_deref(), Some("se/wave.ogg"));
        assert!(s1.imaginary);
        assert_eq!(s1.target.as_deref(), Some("相手全体"));
        assert_eq!(s1.effect.as_deref(), Some("damage 20..30 type=water"));
        assert_eq!(s1.message.as_deref(), Some("{user}は 荒波を よんだ！"));
        let plain = beasts[1];
        assert_eq!(plain.image, None, "空の値は未指定");
        assert!(!plain.imaginary);
        assert_eq!(
            plain.target, None,
            "対象の既定は参照側が決める（parser は None）"
        );
        let odd = beasts[2];
        assert!(!odd.imaginary, "読めない想像は偽");
        assert_eq!(odd.facing, None, "読めない向きは未指定");
        assert_eq!(plain.facing, None);
        assert_eq!(odd.elements, vec!["fire", "ice"], "属性は最大2つ");
        let stones: Vec<&MagiciteDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Magicite(m) => Some(m),
                _ => None,
            })
            .collect();
        assert_eq!(stones[0].summon.as_deref(), Some("表示名のまま"));
        assert_eq!(stones[0].summon_id.as_deref(), Some("S001"));
        assert_eq!(stones[1].summon_id, None);
        let skills: Vec<&SkillDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Skill(k) => Some(k),
                _ => None,
            })
            .collect();
        assert_eq!(skills[0].summon_id.as_deref(), Some("S001"));
        assert_eq!(skills[1].summon_id, None, "空の召喚獣id は未指定");
        // 出力して読み直しても同じ
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(*events, doc2.chapters[0].scenes[0].events);
    }

    #[test]
    fn parses_equipment_items_and_party_slots() {
        // 装備品 (#207): `[アイテム]` の 装備時 / 装備可 / 属性 / わざ、`[パーティ]` の 装備: / 装備枠:
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[アイテム katana]
名前: かたな
種別: 武器
装備時: atk+5
装備可: hero，ally
わざ: slash
わざ: guard
[/アイテム]

[アイテム armor]
名前: ふく
種別: 防具
属性: ＦＩＲＥ, fire, ice, wind, 無属性
装備時:
[/アイテム]

[アイテム potion]
名前: くすり
種別: 回復
効果: heal 10
[/アイテム]

[パーティ hero]
名前: 主人公
HP: 30
ATK: 5
DEF: 3
AGI: 4
装備: katana, armor
装備: katana，sea
装備枠: 武器, 防具, 防具
[/パーティ]

[パーティ none]
名前: なし
HP: 1
ATK: 1
DEF: 1
AGI: 1
[/パーティ]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let items: Vec<&ItemDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Item(i) => Some(i),
                _ => None,
            })
            .collect();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].equip_bonus.as_deref(), Some("atk+5"));
        assert_eq!(
            items[0].equippable_by.as_deref(),
            Some(&["hero".to_string(), "ally".to_string()][..])
        );
        assert_eq!(
            items[0].abilities.as_deref(),
            Some(&["slash".to_string(), "guard".to_string()][..]),
            "わざは複数行・書いた順"
        );
        assert!(items[0].elements.is_empty());
        assert_eq!(
            items[1].elements,
            vec!["fire", "ice"],
            "属性は正規化・重複排除・最大2つ・無属性は書けない"
        );
        assert_eq!(items[1].equip_bonus, None, "空の値は未指定");
        assert_eq!(items[2].equip_bonus, None);
        assert_eq!(items[2].equippable_by, None);
        assert_eq!(items[2].abilities, None);
        let members: Vec<&PartyMemberDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::PartyMember(p) => Some(p),
                _ => None,
            })
            .collect();
        assert_eq!(
            members[0].equipment.as_deref(),
            Some(&["katana".to_string(), "armor".to_string(), "sea".to_string()][..]),
            "複数行・全角カンマ・重複排除"
        );
        assert_eq!(
            members[0].equipment_slots.as_deref(),
            Some(&["武器".to_string(), "防具".to_string(), "防具".to_string()][..]),
            "枠の種類は重複を残す（同じ種類を並べると複数枠）"
        );
        assert_eq!(members[1].equipment, None);
        assert_eq!(members[1].equipment_slots, None);
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(*events, doc2.chapters[0].scenes[0].events);
    }

    #[test]
    fn parses_job_blocks_and_party_jobs() {
        // ジョブ (#740): `[ジョブ]` の 名前 / 説明 / 属性 / 装備時、`[パーティ]` の ジョブ:
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[ジョブ nurse]
名前: 看護師
説明: 守りに強い
属性: ＷＡＴＥＲ, water, ice, wind, 無属性
装備時: def+3, hp+10
[/ジョブ]

[ジョブ lawyer]
名前: 弁護士
装備時:
[/ジョブ]

[ジョブ nameless]
装備時: atk+1
[/ジョブ]

[ジョブ ]
名前: 空
[/ジョブ]

[パーティ hero]
名前: 主人公
HP: 30
ATK: 5
DEF: 3
AGI: 4
ジョブ: nurse, lawyer
ジョブ: nurse，clerk
[/パーティ]

[パーティ none]
名前: なし
HP: 1
ATK: 1
DEF: 1
AGI: 1
[/パーティ]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let jobs: Vec<&JobDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::Job(j) => Some(j),
                _ => None,
            })
            .collect();
        assert_eq!(jobs.len(), 2, "名前の無いジョブ・id が空のジョブは捨てる");
        assert_eq!(jobs[0].id, "nurse");
        assert_eq!(jobs[0].name, "看護師");
        assert_eq!(jobs[0].description.as_deref(), Some("守りに強い"));
        assert_eq!(
            jobs[0].elements,
            vec!["water", "ice"],
            "属性は正規化・重複排除・最大2つ・無属性は書けない"
        );
        assert_eq!(jobs[0].equip_bonus.as_deref(), Some("def+3, hp+10"));
        assert_eq!(jobs[1].equip_bonus, None, "空の値は未指定");
        assert!(jobs[1].elements.is_empty());
        assert_eq!(jobs[1].description, None);
        let members: Vec<&PartyMemberDef> = events
            .iter()
            .filter_map(|e| match e {
                Event::PartyMember(p) => Some(p),
                _ => None,
            })
            .collect();
        assert_eq!(
            members[0].jobs.as_deref(),
            Some(
                &[
                    "nurse".to_string(),
                    "lawyer".to_string(),
                    "clerk".to_string()
                ][..]
            ),
            "複数行・全角カンマ・重複排除・書いた順"
        );
        assert_eq!(members[1].jobs, None);
        let doc2 = parse(&crate::emitter::emit(&doc));
        assert_eq!(*events, doc2.chapters[0].scenes[0].events);
    }

    #[test]
    fn english_keys_are_accepted() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[モンスター ghost]
name: ゴースト
hp: 14
atk: 5
def: 2
agi: 6
exp: 4
gold: 3
[/モンスター]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Monster(m) => {
                assert_eq!(m.name, "ゴースト");
                assert_eq!(m.hp, 14);
                assert_eq!(m.def_value, 2);
            }
            other => panic!("expected Monster, got {other:?}"),
        }
    }

    #[test]
    fn item_kind_defaults_to_その他() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[アイテム mystery]
名前: なぞの石
[/アイテム]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::Item(it) => {
                assert_eq!(it.kind, "その他");
                assert_eq!(it.price, None);
            }
            other => panic!("expected Item, got {other:?}"),
        }
    }

    // ===== Encounter directives (#172) =====

    #[test]
    fn parses_encounter_rate_and_groups_attached_to_map() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[マップ 5x5 タイル=32]
GGGGG
GGGGG
GGGGG
GGGGG
GGGGG
[/マップ]

[エンカウント率: 1/16]
[エンカウント群: slime, ghost, slime+ghost]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::RpgMap(m) => {
                assert_eq!(m.encounter_rate, Some(16));
                assert_eq!(
                    m.encounter_groups,
                    Some(vec!["slime".into(), "ghost".into(), "slime+ghost".into()])
                );
            }
            other => panic!("expected RpgMap, got {other:?}"),
        }
    }

    #[test]
    fn encounter_rate_accepts_bare_number() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[マップ 3x3 タイル=32]
GGG
GGG
GGG
[/マップ]

[エンカウント率: 32]
"#;
        let doc = parse(input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::RpgMap(m) => assert_eq!(m.encounter_rate, Some(32)),
            other => panic!("expected RpgMap, got {other:?}"),
        }
    }

    #[test]
    fn encounter_rate_zero_is_safe_map() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[マップ 3x3 タイル=32]
GGG
GGG
GGG
[/マップ]

[エンカウント率: 0]
"#;
        let doc = parse(input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::RpgMap(m) => assert_eq!(m.encounter_rate, Some(0)),
            other => panic!("expected RpgMap, got {other:?}"),
        }
    }

    // ===== Party member block (#175) =====

    #[test]
    fn parses_party_member_block_with_all_fields() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[パーティ hero]
名前: ゆうしゃ
スプライト: characters/hero.png
レベル: 1
HP: 20
MP: 0
ATK: 5
DEF: 3
AGI: 4
習得: Lv4 ホイミ
習得: Lv7 ギラ
[/パーティ]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::PartyMember(p) => {
                assert_eq!(p.id, "hero");
                assert_eq!(p.name, "ゆうしゃ");
                assert_eq!(p.sprite.as_deref(), Some("characters/hero.png"));
                assert_eq!(p.level, 1);
                assert_eq!(p.hp, 20);
                assert_eq!(p.atk, 5);
                assert_eq!(p.def_value, 3);
                assert_eq!(p.agi, 4);
                let learns = p.learns.as_ref().expect("learns 必須");
                assert_eq!(learns.len(), 2);
                assert_eq!(learns[0].level, 4);
                assert_eq!(learns[0].spell, "ホイミ");
                assert_eq!(learns[1].level, 7);
                assert_eq!(learns[1].spell, "ギラ");
            }
            other => panic!("expected PartyMember, got {other:?}"),
        }
    }

    #[test]
    fn party_learns_accepts_kv_form() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[パーティ hero]
名前: ゆうしゃ
HP: 20
ATK: 5
DEF: 3
AGI: 4
習得: level=4 spell=ホイミ
[/パーティ]
"#;
        let doc = parse(input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::PartyMember(p) => {
                let learns = p.learns.as_ref().expect("learns 必須");
                assert_eq!(learns[0].level, 4);
                assert_eq!(learns[0].spell, "ホイミ");
            }
            other => panic!("expected PartyMember, got {other:?}"),
        }
    }

    #[test]
    fn party_learns_preserves_order_and_skips_invalid_rows() {
        // 不正な習得行が混じっても、後続の正常行は取り込まれて順序が保たれる
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[パーティ hero]
名前: ゆうしゃ
HP: 20
ATK: 5
DEF: 3
AGI: 4
習得: Lv4 ホイミ
習得: invalid_no_level_number
習得: level=7 spell=
習得: Lv10 ベホマ
[/パーティ]
"#;
        let doc = parse(input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::PartyMember(p) => {
                let learns = p.learns.as_ref().expect("learns 必須");
                // 不正行 2 つはスキップされ、正常行 2 つが順序を保ったまま残る
                assert_eq!(learns.len(), 2);
                assert_eq!(learns[0].level, 4);
                assert_eq!(learns[0].spell, "ホイミ");
                assert_eq!(learns[1].level, 10);
                assert_eq!(learns[1].spell, "ベホマ");
            }
            other => panic!("expected PartyMember, got {other:?}"),
        }
    }

    #[test]
    fn party_member_without_name_is_dropped() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## data: マスター

[パーティ nameless]
HP: 20
[/パーティ]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 0);
    }

    #[test]
    fn npc_expressions_parse() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## scene: s

[マップ 5x5 テーマ=town]
[/マップ]
[プレイヤー開始 @2,2]
[NPC 長老 @1,1 色=#ffcc00 portrait=elder.png expressions=normal:normal.png,sad:sad.png]
こんにちは。
[/NPC]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let npc = events
            .iter()
            .find_map(|e| if let Event::Npc(n) = e { Some(n) } else { None });
        let npc = npc.expect("Npc event not found");
        assert_eq!(
            npc.expressions.get("normal"),
            Some(&"normal.png".to_string())
        );
        assert_eq!(npc.expressions.get("sad"), Some(&"sad.png".to_string()));
        assert_eq!(npc.expressions.len(), 2);
    }

    #[test]
    fn npc_expressions_roundtrip() {
        use crate::emitter::emit;
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## scene: s

[マップ 5x5 テーマ=town]
[/マップ]
[プレイヤー開始 @2,2]
[NPC 長老 @1,1 色=#ffcc00 portrait=elder.png expressions=normal:normal.png,sad:sad.png]
こんにちは。
[/NPC]
"#;
        let doc = parse(input);
        let emitted = emit(&doc);
        // emitter が expressions= を出力することを確認
        assert!(
            emitted.contains("expressions="),
            "emitter should include expressions= but got:\n{emitted}"
        );
        // ラウンドトリップ: 再パースしても同じ expressions が得られる
        let doc2 = parse(&emitted);
        let npc2 = doc2.chapters[0].scenes[0].events.iter().find_map(|e| {
            if let Event::Npc(n) = e {
                Some(n)
            } else {
                None
            }
        });
        let npc2 = npc2.expect("Npc event not found after roundtrip");
        assert_eq!(
            npc2.expressions.get("normal"),
            Some(&"normal.png".to_string())
        );
        assert_eq!(npc2.expressions.get("sad"), Some(&"sad.png".to_string()));
    }

    // ===== RpgEvent / RpgTrigger / NpcData.scene (#196) =====

    #[test]
    fn npc_scene_parse() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[NPC 衛兵 @3,3 色=#ff0000 scene=guard_talk]
警戒中だ。
[/NPC]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        let npc = events
            .iter()
            .find_map(|e| if let Event::Npc(n) = e { Some(n) } else { None })
            .expect("Npc not found");
        assert_eq!(npc.scene.as_deref(), Some("guard_talk"));
    }

    #[test]
    fn rpg_event_parse() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[イベント guard_talk]
[NPC移動: 衛兵 → @5,3 速度=1]
[待機: 500]
**衛兵**:
通れ。
[/イベント]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        match &events[0] {
            Event::RpgEvent { name, commands } => {
                assert_eq!(name, "guard_talk");
                assert_eq!(commands.len(), 3);
                match &commands[0] {
                    EventCommand::NpcMove {
                        npc, x, y, speed, ..
                    } => {
                        assert_eq!(npc, "衛兵");
                        assert_eq!(*x, 5);
                        assert_eq!(*y, 3);
                        assert_eq!(*speed, 1);
                    }
                    other => panic!("expected NpcMove, got {other:?}"),
                }
                match &commands[1] {
                    EventCommand::Wait { ms } => assert_eq!(*ms, 500),
                    other => panic!("expected Wait, got {other:?}"),
                }
                match &commands[2] {
                    EventCommand::Dialog { character, text } => {
                        assert_eq!(character.as_deref(), Some("衛兵"));
                        assert_eq!(text, &vec!["通れ。".to_string()]);
                    }
                    other => panic!("expected Dialog, got {other:?}"),
                }
            }
            other => panic!("expected RpgEvent, got {other:?}"),
        }
    }

    #[test]
    fn rpg_trigger_step_parse() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[トリガー @5,5 scene=foo once=true]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        match &events[0] {
            Event::RpgTrigger {
                x,
                y,
                auto,
                scene,
                once,
                ..
            } => {
                assert_eq!(*x, Some(5));
                assert_eq!(*y, Some(5));
                assert!(!auto);
                assert_eq!(scene, "foo");
                assert!(*once);
            }
            other => panic!("expected RpgTrigger, got {other:?}"),
        }
    }

    #[test]
    fn rpg_trigger_auto_parse() {
        let input = r#"---
engine: name-name
chapter: 1
title: "test"
---
## map: m

[トリガー auto scene=intro]
"#;
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        match &events[0] {
            Event::RpgTrigger {
                x,
                y,
                auto,
                scene,
                once,
                ..
            } => {
                assert_eq!(*x, None);
                assert_eq!(*y, None);
                assert!(*auto);
                assert_eq!(scene, "intro");
                assert!(!once);
            }
            other => panic!("expected RpgTrigger, got {other:?}"),
        }
    }

    #[test]
    fn rpg_event_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## map: m\n\n[イベント guard_talk]\n[NPC移動: 衛兵 → @5,3 速度=2]\n[待機: 300]\n**衛兵**:\n通れ。\n[/イベント]\n[トリガー @5,5 scene=guard_talk once=true]\n[トリガー auto scene=guard_talk]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "rpg event/trigger round-trip should be stable");
    }

    // ===== 背景色 / タイトル色 (#273) =====

    #[test]
    fn parses_background_color() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景色: #f5f0e8]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::BackgroundColor {
                color: "#f5f0e8".to_string(),
            }
        );
    }

    #[test]
    fn background_color_does_not_shadow_background() {
        // `[背景: …]` が `背景色` パスに吸われていないこと（プレフィックス衝突回避）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景: bg.png]\n[背景色: #f5f0e8]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 2);
        assert!(matches!(events[0], Event::Background { .. }));
        assert!(matches!(events[1], Event::BackgroundColor { .. }));
    }

    #[test]
    fn background_color_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景色: #f5f0e8]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "background color round-trip should be stable");
    }

    // ===== 舞台構造の背景板 (#683) =====

    #[test]
    fn parses_background_board_with_and_without_depth() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: sky.png]\n[背景板: mountain.png, depth: 7]\n[背景板: bogus.png, depth: not-a-number]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        assert_eq!(
            events[0],
            Event::BackgroundBoard {
                path: "sky.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[1],
            Event::BackgroundBoard {
                path: "mountain.png".to_string(),
                depth: 7.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        // 非数値な depth は 0.0 (最前面) にフォールバックする。
        assert_eq!(
            events[2],
            Event::BackgroundBoard {
                path: "bogus.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            }
        );
    }

    #[test]
    fn background_board_does_not_shadow_background() {
        // `[背景: …]` が `背景板` パスに吸われていないこと（プレフィックス衝突回避、背景色と同じ規約）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景: bg.png]\n[背景板: board.png, depth: 3]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 2);
        assert!(matches!(events[0], Event::Background { .. }));
        assert!(matches!(events[1], Event::BackgroundBoard { .. }));
    }

    #[test]
    fn background_board_multiple_accumulate_and_roundtrip() {
        // 1シーン内に複数の [背景板:] を書くと加算的に蓄積される（単一スロットの背景とは違う意味論）。
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: sky.png, depth: 10]\n[背景板: mountain.png, depth: 7]\n[背景板: tree.png, depth: 4]\n";
        let doc1 = parse(input);
        let events = &doc1.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3, "3枚とも独立したイベントとして蓄積される");
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "background board round-trip should be stable");
    }

    // テスト観点6: 負の有限 depth はパーサー側でクランプされずそのまま保持される。
    // parse_background_board_directive の `.filter(|n| n.is_finite())` は非有限値のみを弾き、
    // 符号やクランプ範囲は一切見ない（負値のクランプはフロント側 BackgroundBoardLayer.add() の
    // 描画時最終防御に委ねる、Issue #683 方針）。
    #[test]
    fn background_board_negative_depth_is_not_clamped_by_parser() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: front.png, depth: -3]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::BackgroundBoard {
                path: "front.png".to_string(),
                depth: -3.0,
                flip_from: None,
                flip_ms: None,
            },
            "負の depth はクランプされず -3.0 のまま保持される"
        );
    }

    // テスト観点8: f32 の表現範囲を超える depth（f32::MAX ≈ 3.4e38 を大きく超える 1e40）は
    // `"1e40".parse::<f32>()` が `Ok(f32::INFINITY)` を返す（Rust の float parse はオーバーフローを
    // エラーではなく無限大への丸めとして扱う）ため、後続の `is_finite()` フィルタに弾かれ
    // 0.0（最前面）にフォールバックする。
    #[test]
    fn background_board_f32_overflow_depth_falls_back_to_zero() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: huge.png, depth: 1e40]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::BackgroundBoard {
                path: "huge.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            },
            "f32 オーバーフロー値は 0.0 にフォールバックする"
        );
    }

    // テスト観点19（低優先度）: 負の depth も emit 時に kv を省略せず出力する（round-trip 安定性）。
    // emitter の `if *depth != 0.0` ガードは 0.0 以外なら符号を問わず出力するため、負値でも
    // kv 自体は落ちないはず——0.0 側の等値判定だけを見ている実装の負値経路を明示的に固定する。
    #[test]
    fn background_board_negative_depth_emits_kv_and_roundtrips() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: front.png, depth: -3]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        assert!(
            emitted.contains("depth: -3"),
            "負の depth も kv 出力が省略されない: {emitted}"
        );
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "negative depth round-trip should be stable");
    }

    // ===== 舞台構造の大道具 (#692) — 最小ラウンドトリップ =====
    // 本格的なテスト設計（境界値・エッジケース）は別サブエージェント担当。ここでは
    // parse_background_board_directive と対称のロジックであることの最小限確認のみ行う。

    #[test]
    fn parses_prop_with_and_without_depth() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: desk.png]\n[大道具: chair.png, depth: 3]\n[大道具: bogus.png, depth: not-a-number]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        assert_eq!(
            events[0],
            Event::Prop {
                path: "desk.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[1],
            Event::Prop {
                path: "chair.png".to_string(),
                depth: 3.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        // 非数値な depth は 0.0 (最前面) にフォールバックする。
        assert_eq!(
            events[2],
            Event::Prop {
                path: "bogus.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            }
        );
    }

    #[test]
    fn prop_multiple_accumulate_and_roundtrip() {
        // 1シーン内に複数の [大道具:] を書くと加算的に蓄積される（BackgroundBoard と同じ意味論）。
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: desk.png, depth: 3]\n[大道具: chair.png, depth: 2]\n";
        let doc1 = parse(input);
        let events = &doc1.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 2, "2点とも独立したイベントとして蓄積される");
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "prop round-trip should be stable");
    }

    #[test]
    fn prop_does_not_shadow_background_board() {
        // `[背景板: …]` が `大道具` パスに吸われていないこと（prefix 衝突回避）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: sky.png]\n[大道具: desk.png, depth: 3]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 2);
        assert!(matches!(events[0], Event::BackgroundBoard { .. }));
        assert!(matches!(events[1], Event::Prop { .. }));
    }

    // テスト観点4: 負の有限 depth はパーサー側でクランプされずそのまま保持される
    // （background_board_negative_depth_is_not_clamped_by_parser の対称版）。
    #[test]
    fn prop_negative_depth_is_not_clamped_by_parser() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: front.png, depth: -3]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "front.png".to_string(),
                depth: -3.0,
                flip_from: None,
                flip_ms: None,
            },
            "負の depth はクランプされず -3.0 のまま保持される"
        );
    }

    // テスト観点5: f32 の表現範囲を超える depth（1e40）は parse::<f32>() が Ok(Infinity) を返し、
    // is_finite() フィルタに弾かれて 0.0（最前面）にフォールバックする
    // （background_board_f32_overflow_depth_falls_back_to_zero の対称版）。
    #[test]
    fn prop_f32_overflow_depth_falls_back_to_zero() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: huge.png, depth: 1e40]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "huge.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            },
            "f32 オーバーフロー値は 0.0 にフォールバックする"
        );
    }

    // テスト観点6: `"NaN"` リテラルは Rust の f32 parse 自体は成功する（Ok(f32::NAN)）が、
    // 後続の `.filter(|n| n.is_finite())` で弾かれ 0.0 にフォールバックする。
    // parse 自体が失敗する非数値（"not-a-number" 等、観点A3相当）とは異なる経路であることの確認。
    #[test]
    fn prop_nan_literal_depth_falls_back_to_zero_via_is_finite_filter() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: weird.png, depth: NaN]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "weird.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            },
            "\"NaN\" リテラルは parse に成功するが is_finite フィルタで 0.0 に落ちる"
        );
    }

    // テスト観点7: 負の depth も emit 時に kv を省略せず出力する（round-trip 安定性）。
    // emitter の `if *depth != 0.0` ガードが `> 0.0` に取り違えられていないかの回帰確認
    // （background_board_negative_depth_emits_kv_and_roundtrips の対称版）。
    #[test]
    fn prop_negative_depth_emits_kv_and_roundtrips() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: front.png, depth: -3]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        assert!(
            emitted.contains("depth: -3"),
            "負の depth も kv 出力が省略されない: {emitted}"
        );
        let doc2 = parse(&emitted);
        assert_eq!(
            doc1, doc2,
            "negative prop depth round-trip should be stable"
        );
    }

    // テスト観点8: `depth:` キーが複数回出現した場合、kv ループは最後まで回るため最後の値が勝つ。
    #[test]
    fn prop_multiple_depth_keys_last_one_wins() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: desk.png, depth: 1, depth: 9]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "desk.png".to_string(),
                depth: 9.0,
                flip_from: None,
                flip_ms: None,
            },
            "depth: が複数回出現したら最後の値が勝つ"
        );
    }

    // テスト観点10: 大道具パスに日本語を使っても UTF-8 境界で壊れず正しく parse・round-trip する。
    #[test]
    fn prop_path_with_japanese_characters_roundtrips() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[大道具: 机.png, depth: 2]\n";
        let doc1 = parse(input);
        let events = &doc1.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "机.png".to_string(),
                depth: 2.0,
                flip_from: None,
                flip_ms: None,
            },
            "日本語パスも UTF-8 境界で壊れず正しく parse される"
        );
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "japanese prop path round-trip should be stable");
    }

    // テスト観点11: `[背景板:]` と `[大道具:]` が同一シーンに混在してもそれぞれ独立イベントとして
    // 蓄積される順序を維持する（片方が他方を上書き・吸収しない）。
    #[test]
    fn background_board_and_prop_coexist_and_preserve_order() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景板: sky.png, depth: 10]\n[大道具: desk.png, depth: 3]\n[背景板: mountain.png, depth: 7]\n[大道具: chair.png, depth: 1]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 4, "4件とも独立イベントとして蓄積される");
        assert_eq!(
            events[0],
            Event::BackgroundBoard {
                path: "sky.png".to_string(),
                depth: 10.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[1],
            Event::Prop {
                path: "desk.png".to_string(),
                depth: 3.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[2],
            Event::BackgroundBoard {
                path: "mountain.png".to_string(),
                depth: 7.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[3],
            Event::Prop {
                path: "chair.png".to_string(),
                depth: 1.0,
                flip_from: None,
                flip_ms: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_theater_and_novel() {
        // 基本形: シアター/ノベル、未知値・省略は Novel にフォールバック (#681)。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター]\n[カメラ: ノベル]\n[カメラ: 謎の値]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[1],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[2],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_orientation() {
        // 向き指定 (#681)。客席/省略/未知値は None、舞台のみ Some(Stage)。
        // Novel モードでは 向き: が付いていても無視される。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 客席]\n[カメラ: シアター, 向き: 舞台]\n[カメラ: ノベル, 向き: 舞台]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[1],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: Some(CameraOrientation::Stage),
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[2],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn camera_mode_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 舞台]\n[カメラ: ノベル]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "camera mode round-trip should be stable");
    }

    #[test]
    fn parses_camera_mode_unknown_orientation_falls_back_to_none() {
        // 未知の 向き 値（"天井"）は Some(Stage) 以外すべて None にフォールバックする (#681)。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 天井]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_empty_content_defaults_to_novel() {
        // `[カメラ:]`（mode 省略・空 content）は Novel にフォールバックする (#681)。
        let input =
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ:]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    // #681 QAレポート「3. 過去事故パターンとの照合結果で見つかった新規バグ候補」対応。
    //
    // emitter.rs の CameraMode 出力は元は orientation の値だけを見て `向き:` を出力するかを
    // 決めており、mode を見ていなかった。パーサー・エディタが通常は作らない組み合わせ
    // `{mode: Novel, orientation: Some(Stage)}` を直接構築して emit に渡すと
    // `[カメラ: ノベル, 向き: 舞台]` という不自然な行を出力していた。
    //
    // 注: `{Novel, Some(Stage)}` というタプル自体は「Novel モードでは 向き: を出力しない」
    // 設計上、reparse すると常に `{Novel, None}` に丸められる（正規形が Novel×Stage の組を
    // 表現できないのは意図どおりで、emitter 修正の前後で変わらない）。したがってこのテストは
    // `doc1 == doc2`（crafted event 自体の完全な往復）ではなく、emitter 修正が実際に保証する
    // 性質 — 「mode=Novel なら orientation の値に関わらず常に同じ（向き: を含まない）テキストを
    // 出力する」「その出力は1回目の emit の時点で既に安定形（reparse→再emit しても変化しない）」
    // — を固定する。修正前は先頭の等値チェックで FAILED することを確認済み。
    #[test]
    fn camera_mode_emitter_ignores_orientation_when_mode_is_not_theater() {
        use crate::emitter::emit;

        fn emit_single_camera_event(event: Event) -> String {
            let base =
                "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: ノベル]\n";
            let mut doc = parse(base);
            doc.chapters[0].scenes[0].events[0] = event;
            emit(&doc)
        }

        // パーサー・エディタが通常作らない組み合わせ。
        let text_with_bogus_orientation = emit_single_camera_event(Event::CameraMode {
            mode: CameraMode::Novel,
            orientation: Some(CameraOrientation::Stage),
            elevation: None,
            zoom: None,
            zoom_strength: None,
        });
        let text_with_none = emit_single_camera_event(Event::CameraMode {
            mode: CameraMode::Novel,
            orientation: None,
            elevation: None,
            zoom: None,
            zoom_strength: None,
        });

        assert_eq!(
            text_with_bogus_orientation, text_with_none,
            "mode=Novel の出力は orientation の値に関わらず同じテキストになるべき（向き: を出力しない）"
        );
        assert!(
            !text_with_bogus_orientation.contains("向き:"),
            "mode=Novel のときに 向き: が出力されてはいけない"
        );

        // reparse すると常に {Novel, None} に丸められ、そこから再度 emit した結果は
        // 最初の emit 結果と一致する（＝1回目の emit から既に安定形になっている）。
        let reparsed = parse(&text_with_bogus_orientation);
        assert_eq!(
            reparsed.chapters[0].scenes[0].events[0],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        let re_emitted = emit(&reparsed);
        assert_eq!(
            re_emitted, text_with_bogus_orientation,
            "修正後は1回目の emit の時点で既に安定形になっているため、再emit しても変化しない"
        );
    }

    #[test]
    fn parses_camera_mode_elevation() {
        // 仰角指定 (#682)。水平/省略/未知値は None、見上げ/見下ろしのみそれぞれ Some。
        // Novel モードでは 仰角: が付いていても無視される（向き: と同じ扱い）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 仰角: 水平]\n[カメラ: シアター, 仰角: 見上げ]\n[カメラ: シアター, 仰角: 見下ろし]\n[カメラ: ノベル, 仰角: 見上げ]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 4);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[1],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: Some(CameraElevation::LookUp),
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[2],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: Some(CameraElevation::LookDown),
                zoom: None,
                zoom_strength: None,
            }
        );
        assert_eq!(
            events[3],
            Event::CameraMode {
                mode: CameraMode::Novel,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_orientation_and_elevation_combined() {
        // 向き と 仰角 は独立した第2軸として同時指定できる (#682)。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 舞台, 仰角: 見上げ]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: Some(CameraOrientation::Stage),
                elevation: Some(CameraElevation::LookUp),
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_zoom() {
        // ズーム (#702)。全景・空値・Novel モードは None、強さは対象があるときだけ保持。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, ズーム: ミナ]\n[カメラ: シアター, ズーム: ミナ, 強さ: 2.5]\n[カメラ: シアター, ズーム: 全景, 強さ: 2]\n[カメラ: シアター, ズーム:]\n[カメラ: シアター, ズーム: ミナ, 強さ: 謎]\n[カメラ: ノベル, ズーム: ミナ]\n";
        let doc = parse(input);
        let got: Vec<_> = doc.chapters[0].scenes[0]
            .events
            .iter()
            .filter_map(|e| match e {
                Event::CameraMode {
                    zoom,
                    zoom_strength,
                    ..
                } => Some((zoom.clone(), *zoom_strength)),
                _ => None,
            })
            .collect();
        assert_eq!(
            got,
            vec![
                (Some("ミナ".to_string()), None),
                (Some("ミナ".to_string()), Some(2.5)),
                (None, None),
                (None, None),
                (Some("ミナ".to_string()), None),
                (None, None),
            ]
        );
    }

    #[test]
    fn camera_mode_zoom_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 仰角: 見上げ, ズーム: ミナ, 強さ: 1.5]\n[カメラ: シアター, ズーム: ミナ]\n[カメラ: シアター]\n";
        let doc1 = parse(input);
        let doc2 = parse(&emit(&doc1));
        assert_eq!(doc1, doc2, "camera zoom round-trip should be stable");
        assert!(emit(&doc1).contains("[カメラ: シアター]\n"), "全景は無出力");
    }

    #[test]
    fn camera_mode_elevation_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 舞台, 仰角: 見下ろし]\n[カメラ: シアター, 仰角: 見上げ]\n[カメラ: ノベル]\n";
        let doc1 = parse(input);
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "camera elevation round-trip should be stable");
    }

    // #682: emitter.rs は orientation と同じ非対称 round-trip パターンを踏襲する
    // （match (mode, elevation) で mode も併せて判定、#681 の教訓を最初から反映）。
    // mode=Novel なら elevation の値に関わらず 仰角: を出力しない。
    #[test]
    fn camera_mode_emitter_ignores_elevation_when_mode_is_not_theater() {
        use crate::emitter::emit;

        fn emit_single_camera_event(event: Event) -> String {
            let base =
                "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: ノベル]\n";
            let mut doc = parse(base);
            doc.chapters[0].scenes[0].events[0] = event;
            emit(&doc)
        }

        let text_with_bogus_elevation = emit_single_camera_event(Event::CameraMode {
            mode: CameraMode::Novel,
            orientation: None,
            elevation: Some(CameraElevation::LookUp),
            zoom: None,
            zoom_strength: None,
        });
        let text_with_none = emit_single_camera_event(Event::CameraMode {
            mode: CameraMode::Novel,
            orientation: None,
            elevation: None,
            zoom: None,
            zoom_strength: None,
        });

        assert_eq!(
            text_with_bogus_elevation, text_with_none,
            "mode=Novel の出力は elevation の値に関わらず同じテキストになるべき（仰角: を出力しない）"
        );
        assert!(
            !text_with_bogus_elevation.contains("仰角:"),
            "mode=Novel のときに 仰角: が出力されてはいけない"
        );
    }

    #[test]
    fn parses_camera_mode_both_orientation_and_elevation_unknown_fall_back_to_none() {
        // 向き/仰角がともに未知値のとき、それぞれ独立に None にフォールバックする (#682)。
        // 片方の未知値パースがもう片方の判定に巻き込まれない（相互に無関係な独立フィールド
        // であることの確認）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 謎, 仰角: 謎]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_empty_elevation_value_falls_back_to_none() {
        // `仰角:` の値が空文字（`仰角:` の直後に何もない）のとき None にフォールバックする
        // (#682)。`向き:` の空文字フォールバックと対の確認。
        let input =
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 仰角:]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::CameraMode {
                mode: CameraMode::Theater,
                orientation: None,
                elevation: None,
                zoom: None,
                zoom_strength: None,
            }
        );
    }

    #[test]
    fn parses_camera_mode_elevation_before_orientation_same_result() {
        // `仰角:` が `向き:` より前に書かれても同じ結果になる (#682)。parse_camera_mode_directive
        // は content を `,` split した各 part を独立に prefix 判定するため、書字順序に
        // 依存しないはず（実装がもし順序依存になっていたらここで検出する）。
        let elevation_first = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 仰角: 見上げ, 向き: 舞台]\n";
        let orientation_first = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 舞台, 仰角: 見上げ]\n";

        let doc_elevation_first = parse(elevation_first);
        let doc_orientation_first = parse(orientation_first);

        let expected = Event::CameraMode {
            mode: CameraMode::Theater,
            orientation: Some(CameraOrientation::Stage),
            elevation: Some(CameraElevation::LookUp),
            zoom: None,
            zoom_strength: None,
        };
        assert_eq!(
            doc_elevation_first.chapters[0].scenes[0].events[0],
            expected
        );
        assert_eq!(
            doc_orientation_first.chapters[0].scenes[0].events[0],
            expected
        );
    }

    // #682 優先度高観点5: emit した実際の文字列を直接 assert する（意味的往復だけでなく
    // 出力フォーマット固定を保証する）。camera_mode_elevation_roundtrip は doc1==doc2 の
    // 意味的往復のみを見ているため、`[カメラ: {mode}, 向き: {orientation}, 仰角: {elevation}]`
    // という順序・区切り文字・改行を含む出力フォーマット自体は別途固定する必要がある。
    #[test]
    fn camera_mode_emit_exact_string_with_orientation_and_elevation() {
        // `emit()` は Document 全体（frontmatter・シーン見出し込み）を返す公開関数のため、
        // 対象の1行だけを取り出してから完全一致 (`assert_eq!`) で比較する（`contains` による
        // 緩い包含チェックではなく、行そのものが期待する文字列と一字一句一致することを
        // 保証する。意味的往復だけを見る camera_mode_elevation_roundtrip と役割を分ける）。
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[カメラ: シアター, 向き: 舞台, 仰角: 見下ろし]\n";
        let doc = parse(input);
        let emitted = emit(&doc);
        let camera_line = emitted
            .lines()
            .find(|line| line.starts_with("[カメラ:"))
            .expect("emitted output should contain a camera line");
        assert_eq!(
            camera_line, "[カメラ: シアター, 向き: 舞台, 仰角: 見下ろし]",
            "emit の実際の出力が期待するフォーマットと完全一致するべき"
        );
    }

    #[test]
    fn parses_title_with_color() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber, 色=#1a4a7a]\n";
        let doc = parse(input);
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 1);
        assert_eq!(
            events[0],
            Event::TitleShow {
                text: "orber".to_string(),
                font_family: None,
                position: None,
                color: Some("#1a4a7a".to_string()),
                size: None,
                x: None,
                y: None,
            }
        );
    }

    #[test]
    fn title_color_roundtrip_with_and_without() {
        use crate::emitter::emit;
        // 色あり
        let with = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber, 色=#1a4a7a]\n";
        let d1 = parse(with);
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "title with color round-trip should be stable");
        // 色なし（既存挙動を壊さない）
        let without = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber]\n";
        let d3 = parse(without);
        let d4 = parse(&emit(&d3));
        assert_eq!(d3, d4, "title without color round-trip should be stable");
        // 色なしのとき color は None
        if let Event::TitleShow { color, .. } = &d3.chapters[0].scenes[0].events[0] {
            assert_eq!(*color, None);
        } else {
            panic!("expected TitleShow");
        }
    }

    // R6: 英語キー `color=` で受け、emit は日本語 `色=` に正規化する（入力英語→出力日本語の
    // 非対称 round-trip）。下線（#270）の color と同じく英語キーも受理する仕様を縛る。
    #[test]
    fn title_color_english_key_emits_japanese() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber, color=#1a4a7a]\n";
        let doc = parse(input);
        // 英語キーでも color に入る。
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::TitleShow {
                text: "orber".to_string(),
                font_family: None,
                position: None,
                color: Some("#1a4a7a".to_string()),
                size: None,
                x: None,
                y: None,
            }
        );
        // emit は常に日本語 `色=` で出す（英語キーは出力に残らない）。
        let emitted = emit(&doc);
        assert!(
            emitted.contains("色=#1a4a7a"),
            "emit should normalize to Japanese key `色=`, got: {emitted}"
        );
        assert!(
            !emitted.contains("color="),
            "emit should not keep English key `color=`, got: {emitted}"
        );
        // 意味的には再 parse で安定（color= → 色= の正規化は値を変えない）。
        let reparsed = parse(&emitted);
        assert_eq!(
            doc, reparsed,
            "color= input should round-trip via 色= output"
        );
    }

    // R7: `[背景色: ]`（値が空）の境界。実装は rest.trim() をそのまま保持するため空文字 color に
    // なる（描画では黒に倒すが文字列は保持＝spec の round-trip 保持）。parse→emit→再 parse が安定。
    #[test]
    fn background_color_empty_value_roundtrip() {
        use crate::emitter::emit;
        let input =
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[背景色: ]\n";
        let d1 = parse(input);
        // 空文字を保持する（None ではなく空文字列）。
        assert_eq!(
            d1.chapters[0].scenes[0].events[0],
            Event::BackgroundColor {
                color: "".to_string(),
            }
        );
        // emit は `[背景色: ]`（空値）で出し、再 parse しても同じ空文字に戻る。
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "empty background color round-trip should be stable");
    }

    // R8: `[タイトル: orber, 色=]`（色キーありで値が空）。タイトル色の kv は空値ガード
    // （`if !v.is_empty()`）を持つため、空値では color=None になる（背景色の空文字保持とは非対称）。
    #[test]
    fn title_empty_color_value_is_none() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber, 色=]\n";
        let doc = parse(input);
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::TitleShow {
                text: "orber".to_string(),
                font_family: None,
                position: None,
                color: None,
                size: None,
                x: None,
                y: None,
            }
        );
    }

    // R9: font / 位置 / 色 を同時指定した全属性 round-trip。属性が増えても emit→parse が安定する
    // ことを縛る（emit の属性出力順 font→位置→色 が parse で復元される）。
    #[test]
    fn title_all_attributes_roundtrip() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[タイトル: orber, font=bellpoke_font, 位置=中央, 色=#1a4a7a]\n";
        let d1 = parse(input);
        assert_eq!(
            d1.chapters[0].scenes[0].events[0],
            Event::TitleShow {
                text: "orber".to_string(),
                font_family: Some("bellpoke_font".to_string()),
                position: Some("中央".to_string()),
                color: Some("#1a4a7a".to_string()),
                size: None,
                x: None,
                y: None,
            }
        );
        let d2 = parse(&emit(&d1));
        assert_eq!(
            d1, d2,
            "title with all attributes round-trip should be stable"
        );
    }

    // ===== ラベル / 画像 (#274) =====

    #[test]
    fn parses_label_with_all_attributes() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[ラベル: Planning Div. 42, 色=#7a9abf, 位置=中上, サイズ=16, id=division, font=bellpoke_font]\n";
        let doc = parse(input);
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Label {
                text: "Planning Div. 42".to_string(),
                color: Some("#7a9abf".to_string()),
                position: Some("中上".to_string()),
                size: Some(16),
                id: Some("division".to_string()),
                font_family: Some("bellpoke_font".to_string()),
                align: None,
                after: None,
                x: None,
                y: None,
            }
        );
    }

    #[test]
    fn label_roundtrip_with_and_without() {
        use crate::emitter::emit;
        // 全属性
        let with = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[ラベル: kako-jun, 色=#2b6cb0, 位置=中, サイズ=22, id=name]\n";
        let d1 = parse(with);
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "label with attributes round-trip should be stable");
        // 属性なし（text のみ）
        let bare = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[ラベル: hi]\n";
        let d3 = parse(bare);
        assert_eq!(
            d3.chapters[0].scenes[0].events[0],
            Event::Label {
                text: "hi".to_string(),
                color: None,
                position: None,
                size: None,
                id: None,
                font_family: None,
                align: None,
                after: None,
                x: None,
                y: None,
            }
        );
        let d4 = parse(&emit(&d3));
        assert_eq!(d3, d4, "bare label round-trip should be stable");
    }

    // 英語キー `label:` / `color=` / `position=` / `size=` で受け、emit は日本語キーに正規化する。
    #[test]
    fn label_english_keys_emit_japanese() {
        use crate::emitter::emit;
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[label: title, color=#7a9abf, position=upper, size=16, id=division]\n";
        let doc = parse(input);
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Label {
                text: "title".to_string(),
                color: Some("#7a9abf".to_string()),
                position: Some("upper".to_string()),
                size: Some(16),
                id: Some("division".to_string()),
                font_family: None,
                align: None,
                after: None,
                x: None,
                y: None,
            }
        );
        let emitted = emit(&doc);
        assert!(emitted.contains("色=#7a9abf"), "got: {emitted}");
        assert!(emitted.contains("位置=upper"), "got: {emitted}");
        assert!(emitted.contains("サイズ=16"), "got: {emitted}");
        assert!(!emitted.contains("color="), "got: {emitted}");
        let reparsed = parse(&emitted);
        assert_eq!(
            doc, reparsed,
            "english-key label should round-trip via 日本語 output"
        );
    }

    #[test]
    fn parses_image_with_flag_circle() {
        // 円形を値なしフラグで指定する。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[画像: avatar.png, 位置=上, 円形, サイズ=160, id=avatar]\n";
        let doc = parse(input);
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "avatar.png".to_string(),
                position: Some("上".to_string()),
                shape: Some("円形".to_string()),
                size: Some(160),
                id: Some("avatar".to_string()),
                x: None,
                y: None,
                transition: EventImageTransition::Fade,
                fade_ms: None,
            }
        );
    }

    #[test]
    fn image_roundtrip_flag_and_kv_circle() {
        use crate::emitter::emit;
        // フラグ形 `円形` → emit は `形状=円形` の kv 形に正規化 → 再 parse で同じ shape に戻る。
        let flag = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[画像: avatar.png, 位置=上, 円形, サイズ=160, id=avatar]\n";
        let d1 = parse(flag);
        let emitted = emit(&d1);
        assert!(emitted.contains("形状=円形"), "got: {emitted}");
        let d2 = parse(&emitted);
        assert_eq!(
            d1, d2,
            "image with flag circle should round-trip via 形状=円形"
        );
        // kv 形 `形状=円形` でも shape は同じ。
        let kv = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[画像: avatar.png, 形状=円形]\n";
        let d3 = parse(kv);
        assert_eq!(
            d3.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "avatar.png".to_string(),
                position: None,
                shape: Some("円形".to_string()),
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Fade,
                fade_ms: None,
            }
        );
        // circle 英語フラグ。
        let en = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[image: a.png, circle]\n";
        let d4 = parse(en);
        if let Event::Image { shape, .. } = &d4.chapters[0].scenes[0].events[0] {
            assert_eq!(*shape, Some("円形".to_string()));
        } else {
            panic!("expected Image");
        }
    }

    #[test]
    fn image_without_path_is_dropped() {
        // path が空（先頭 bare 値なし）なら directive を捨てる（イベント 0 件）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[画像: , 円形]\n";
        let doc = parse(input);
        assert_eq!(doc.chapters[0].scenes[0].events.len(), 0);
    }

    #[test]
    fn image_natural_size_roundtrip() {
        use crate::emitter::emit;
        // サイズ・形状なし（自然サイズ・矩形）でも安定 round-trip。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n[画像: pic.png, 位置=中]\n";
        let d1 = parse(input);
        assert_eq!(
            d1.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "pic.png".to_string(),
                position: Some("中".to_string()),
                shape: None,
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Fade,
                fade_ms: None,
            }
        );
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "image natural-size round-trip should be stable");
    }

    // ===== #274 追加: u32 parse 境界 / 空値ガード / 未知キー / カンマ構造制約 =====

    // 共通ヘッダ。各テストの本文（## 以降）だけを差し替える。
    fn label_doc(body: &str) -> String {
        format!("---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n{body}\n")
    }

    // 23: サイズの u32 parse 境界。負値 / 小数 / 非数値はいずれも `value.parse::<u32>().ok()`
    //     が None になり silent drop される（size: None）。type-globe の size 直書きが壊れない縛り。
    //     `サイズ=0` も None に倒す（fontSize 0 で描画が潰れるのを防ぐガード、#275）。
    #[test]
    fn label_size_invalid_values_drop_to_none() {
        for raw in ["サイズ=-5", "サイズ=3.5", "サイズ=abc", "サイズ=0"] {
            let doc = parse(&label_doc(&format!("[ラベル: hi, {raw}]")));
            match &doc.chapters[0].scenes[0].events[0] {
                Event::Label { text, size, .. } => {
                    assert_eq!(text, "hi", "text should survive ({raw})");
                    assert_eq!(
                        *size, None,
                        "size should be None for `{raw}` (u32 parse / 0 guard)"
                    );
                }
                other => panic!("expected Label, got {other:?} for `{raw}`"),
            }
        }
    }

    // サイズ=0 ガード (#275): タイトルでも 0 は None に倒す（fontSize 0 で潰れるのを防ぐ）。
    // 正の値は通る（境界 1 が採用される）ことも併せて縛る。
    #[test]
    fn title_size_zero_is_none() {
        let doc = parse(&label_doc("[タイトル: orber, サイズ=0]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::TitleShow { size, .. } => assert_eq!(*size, None, "size=0 must drop to None"),
            other => panic!("expected TitleShow, got {other:?}"),
        }
        let doc = parse(&label_doc("[タイトル: orber, サイズ=1]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::TitleShow { size, .. } => assert_eq!(*size, Some(1), "positive size is kept"),
            other => panic!("expected TitleShow, got {other:?}"),
        }
    }

    // 24: 空値ガード。`色=`（= の右が空）は `if !value.is_empty()` で None に倒れる。
    //     位置= / id= / font= も同形だが、ここでは色の代表で空値ガードを縛る。
    #[test]
    fn label_empty_color_value_is_none() {
        let doc = parse(&label_doc("[ラベル: hi, 色=]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Label { text, color, .. } => {
                assert_eq!(text, "hi");
                assert_eq!(*color, None, "empty `色=` value must guard to None");
            }
            other => panic!("expected Label, got {other:?}"),
        }
    }

    // 25: 未知キーは silent skip し、Label 自体は成立する（謎=1 を無視して text を保持）。
    #[test]
    fn label_unknown_key_silently_skipped() {
        let doc = parse(&label_doc("[ラベル: x, 謎=1]"));
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Label {
                text: "x".to_string(),
                color: None,
                position: None,
                size: None,
                id: None,
                font_family: None,
                align: None,
                after: None,
                x: None,
                y: None,
            },
            "unknown key 謎= must be skipped, Label still parses"
        );
    }

    // 26: 画像の非円形 bare トークンは silent skip し、Image は path だけで成立する。
    #[test]
    fn image_unknown_bare_flag_silently_skipped() {
        let doc = parse(&label_doc("[画像: a.png, へんなbareフラグ]"));
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "a.png".to_string(),
                position: None,
                // `円形`/`circle` 以外の bare トークンは shape にならない。
                shape: None,
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Fade,
                fade_ms: None,
            },
            "non-circle bare token must be skipped, Image still parses"
        );
    }

    // 27: `フォント=`（日本語キー）入力の round-trip 安定。emitter は `font=` で出すが、
    //     parser は font/font_family/フォント を等価に受けるため再 parse で同じ値に戻る。
    #[test]
    fn label_font_japanese_key_roundtrips_via_english_emit() {
        use crate::emitter::emit;
        let d1 = parse(&label_doc("[ラベル: hi, フォント=bellpoke_font]"));
        // 入力時点で font_family が拾えている。
        match &d1.chapters[0].scenes[0].events[0] {
            Event::Label { font_family, .. } => {
                assert_eq!(*font_family, Some("bellpoke_font".to_string()));
            }
            other => panic!("expected Label, got {other:?}"),
        }
        let emitted = emit(&d1);
        // emit は font= に正規化する（フォント= では出さない）。
        assert!(emitted.contains("font=bellpoke_font"), "got: {emitted}");
        assert!(!emitted.contains("フォント="), "got: {emitted}");
        // それでも再 parse で d1 と同一に戻る（font/フォント は等価キー）。
        let d2 = parse(&emitted);
        assert_eq!(d1, d2, "フォント= input should round-trip via font= emit");
    }

    // 28: text/path に `,` を含む入力の現挙動を固定する（split(',') の構造的限界の明文化）。
    //     `[ラベル: a,b, 色=#fff]` は split(',') で ["a", "b", " 色=#fff"] になり、
    //     先頭 "a" だけが text、"b" は `=` を含まない bare → silent skip で LOST、
    //     "色=#fff" は color として拾われる。つまり text にカンマは入れられない（仕様制約）。
    #[test]
    fn label_comma_in_text_is_truncated_at_first_comma() {
        let doc = parse(&label_doc("[ラベル: a,b, 色=#fff]"));
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Label {
                // text は最初のカンマまで。"b" は構造的に脱落する（split(',') の限界）。
                text: "a".to_string(),
                color: Some("#fff".to_string()),
                position: None,
                size: None,
                id: None,
                font_family: None,
                align: None,
                after: None,
                x: None,
                y: None,
            },
            "comma in label text is truncated at first comma; trailing segment without `=` is dropped"
        );
    }

    // 28b: 画像 path のカンマも同様に最初のカンマで切れる（path にカンマは入れられない）。
    #[test]
    fn image_comma_in_path_is_truncated_at_first_comma() {
        let doc = parse(&label_doc("[画像: a,b.png, 位置=中]"));
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Image {
                // path は "a" まで。",b.png" は bare として skip される。
                path: "a".to_string(),
                position: Some("中".to_string()),
                shape: None,
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Fade,
                fade_ms: None,
            },
            "comma in image path is truncated at first comma (structural limit of split(','))"
        );
    }

    // ===== #275: 揃え / 後ろ / x / y / タイトル サイズ =====

    // 揃え=左/中央/右 と英語 align=left/center/right を正規化して保持する。日本語 `中`も中央扱い。
    #[test]
    fn label_align_normalizes_ja_and_en() {
        for (raw, want) in [
            ("揃え=左", "left"),
            ("揃え=中央", "center"),
            ("揃え=中", "center"),
            ("揃え=右", "right"),
            ("align=left", "left"),
            ("align=center", "center"),
            ("align=right", "right"),
        ] {
            let doc = parse(&label_doc(&format!("[ラベル: hi, {raw}]")));
            match &doc.chapters[0].scenes[0].events[0] {
                Event::Label { align, .. } => {
                    assert_eq!(*align, Some(want.to_string()), "for `{raw}`");
                }
                other => panic!("expected Label, got {other:?} for `{raw}`"),
            }
        }
    }

    // 未知の揃え値は None（中央扱い）に倒れる。
    #[test]
    fn label_align_unknown_value_is_none() {
        let doc = parse(&label_doc("[ラベル: hi, 揃え=斜め]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Label { align, .. } => assert_eq!(*align, None),
            other => panic!("expected Label, got {other:?}"),
        }
    }

    // 後ろ=id（after）を保持する。英語 after= も等価。
    #[test]
    fn label_after_ja_and_en() {
        for raw in ["後ろ=prompt", "after=prompt"] {
            let doc = parse(&label_doc(&format!("[ラベル: cmd, {raw}]")));
            match &doc.chapters[0].scenes[0].events[0] {
                Event::Label { after, .. } => {
                    assert_eq!(*after, Some("prompt".to_string()), "for `{raw}`")
                }
                other => panic!("expected Label, got {other:?} for `{raw}`"),
            }
        }
    }

    // x= / y= は 0..1 の float を採用し、範囲外・非数値はフォールバック（None）。
    #[test]
    fn label_xy_ratio_bounds() {
        // 採用される値。
        let doc = parse(&label_doc("[ラベル: hi, x=0.36, y=0.62]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Label { x, y, .. } => {
                assert_eq!(*x, Some(0.36));
                assert_eq!(*y, Some(0.62));
            }
            other => panic!("expected Label, got {other:?}"),
        }
        // 境界 0 / 1 は採用。
        let doc = parse(&label_doc("[ラベル: hi, x=0, y=1]"));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Label { x, y, .. } => {
                assert_eq!(*x, Some(0.0));
                assert_eq!(*y, Some(1.0));
            }
            other => panic!("expected Label, got {other:?}"),
        }
        // 範囲外・非数値はフォールバック。
        for raw in ["x=1.5", "x=-0.1", "x=abc", "y=2", "y=NaN"] {
            let doc = parse(&label_doc(&format!("[ラベル: hi, {raw}]")));
            match &doc.chapters[0].scenes[0].events[0] {
                Event::Label { x, y, .. } => {
                    assert!(
                        x.is_none() && y.is_none(),
                        "out-of-range/non-numeric `{raw}` must fall back to None"
                    );
                }
                other => panic!("expected Label, got {other:?} for `{raw}`"),
            }
        }
    }

    // ラベルの揃え/後ろ/x/y を全部指定した round-trip 安定（emit 順 ... → 揃え → 後ろ → x → y）。
    #[test]
    fn label_align_after_xy_roundtrip() {
        use crate::emitter::emit;
        let input = label_doc("[ラベル: cargo install orber, 色=#2b6cb0, id=cmd, 揃え=左, 後ろ=prompt, x=0.36, y=0.62]");
        let d1 = parse(&input);
        match &d1.chapters[0].scenes[0].events[0] {
            Event::Label {
                align, after, x, y, ..
            } => {
                assert_eq!(*align, Some("left".to_string()));
                assert_eq!(*after, Some("prompt".to_string()));
                assert_eq!(*x, Some(0.36));
                assert_eq!(*y, Some(0.62));
            }
            other => panic!("expected Label, got {other:?}"),
        }
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "label align/after/x/y round-trip should be stable");
    }

    // タイトル サイズ= / x= / y= を保持し round-trip 安定。英語 size= も等価。
    #[test]
    fn title_size_xy_roundtrip() {
        use crate::emitter::emit;
        let input = label_doc("[タイトル: gitpp, 色=#1a4a7a, サイズ=56, x=0.5, y=0.4]");
        let d1 = parse(&input);
        match &d1.chapters[0].scenes[0].events[0] {
            Event::TitleShow { size, x, y, .. } => {
                assert_eq!(*size, Some(56));
                assert_eq!(*x, Some(0.5));
                assert_eq!(*y, Some(0.4));
            }
            other => panic!("expected TitleShow, got {other:?}"),
        }
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "title size/x/y round-trip should be stable");
    }

    // 画像 x= / y= を保持し round-trip 安定。
    #[test]
    fn image_xy_roundtrip() {
        use crate::emitter::emit;
        let input = label_doc("[画像: avatar.png, 位置=上, 円形, サイズ=160, x=0.5, y=0.2]");
        let d1 = parse(&input);
        match &d1.chapters[0].scenes[0].events[0] {
            Event::Image { x, y, .. } => {
                assert_eq!(*x, Some(0.5));
                assert_eq!(*y, Some(0.2));
            }
            other => panic!("expected Image, got {other:?}"),
        }
        let d2 = parse(&emit(&d1));
        assert_eq!(d1, d2, "image x/y round-trip should be stable");
    }

    // #628: 画像の 遷移=/transition= と フェード= を解釈する。EventImage と同じヘルパーを
    // 再利用するが、frontmatter デフォルトは共有しない（未指定は常に Fade）。
    #[test]
    fn image_transition_and_fade_parsed() {
        let doc = parse(&label_doc(
            "[画像: avatar.png, 遷移=pixelate, フェード=800]",
        ));
        assert_eq!(
            doc.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "avatar.png".to_string(),
                position: None,
                shape: None,
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Pixelate,
                fade_ms: Some(800),
            }
        );

        // 英語キー transition= も等価。
        let doc_en = parse(&label_doc(
            "[image: avatar.png, transition=pixelate, fade=800]",
        ));
        assert_eq!(
            doc_en.chapters[0].scenes[0].events[0],
            Event::Image {
                path: "avatar.png".to_string(),
                position: None,
                shape: None,
                size: None,
                id: None,
                x: None,
                y: None,
                transition: EventImageTransition::Pixelate,
                fade_ms: Some(800),
            }
        );
    }

    // #628: `遷移=` 未指定時は常に既定 Fade（EventImage と違い frontmatter デフォルトは受けない）。
    #[test]
    fn image_transition_defaults_to_fade_without_frontmatter_influence() {
        let doc = parse(
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\nevent_image_transition: pixelate\n---\n\n## 1-1: t\n\n[画像: avatar.png]\n",
        );
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Image { transition, .. } => {
                assert_eq!(
                    *transition,
                    EventImageTransition::Fade,
                    "Image transition must stay Fade even when frontmatter event_image_transition is pixelate"
                );
            }
            other => panic!("expected Image, got {other:?}"),
        }
    }

    // #628: 遷移=pixelate / フェード= を伴う画像の round-trip 安定性。
    #[test]
    fn image_transition_roundtrip() {
        use crate::emitter::emit;
        let input = label_doc("[画像: avatar.png, 遷移=pixelate, フェード=800]");
        let d1 = parse(&input);
        let emitted = emit(&d1);
        assert!(emitted.contains("遷移=pixelate"), "got: {emitted}");
        assert!(emitted.contains("フェード=800"), "got: {emitted}");
        let d2 = parse(&emitted);
        assert_eq!(d1, d2, "image transition/fade round-trip should be stable");

        // 既定 Fade の場合は 遷移= を省略する（round-trip 安定・kv 肥大防止）。
        let fade_input = label_doc("[画像: avatar.png, フェード=300]");
        let d3 = parse(&fade_input);
        let emitted3 = emit(&d3);
        assert!(!emitted3.contains("遷移="), "got: {emitted3}");
        assert!(emitted3.contains("フェード=300"), "got: {emitted3}");
        let d4 = parse(&emitted3);
        assert_eq!(d3, d4, "default-transition image should round-trip");
    }

    // ED の 2 色インストール行が組める結合: プロンプト（灰・静止・左揃え・厳密配置）＋
    // コマンド（青・後ろ=prompt で隣接・自動左揃え）＋[文字演出: cmd, 効果=タイプ, カーソル=on]。
    // プロンプト記号は `"$ "` とクオートで囲み、末尾スペースを保持する (#275)。これが無いと
    // text が `$` に trim され、後続コマンドが `$` に密着して `$cargo` になる（機能の唯一の目的を損なう）。
    #[test]
    fn ed_two_color_install_line_parses() {
        let body = "[ラベル: \"$ \", id=prompt, 色=#7a9abf, 揃え=左, x=0.36, y=0.62]\n[ラベル: cargo install orber, id=cmd, 色=#2b6cb0, 後ろ=prompt]\n[文字演出: cmd, 効果=タイプ, カーソル=on]";
        let doc = parse(&label_doc(body));
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(events.len(), 3, "prompt + command + text-effect");
        match &events[0] {
            Event::Label {
                text, align, x, y, ..
            } => {
                // クオートで囲んだので末尾スペースが残る（trim されない）。
                assert_eq!(text, "$ ");
                assert_eq!(*align, Some("left".to_string()));
                assert_eq!(*x, Some(0.36));
                assert_eq!(*y, Some(0.62));
            }
            other => panic!("expected prompt Label, got {other:?}"),
        }
        match &events[1] {
            Event::Label { text, after, .. } => {
                assert_eq!(text, "cargo install orber");
                assert_eq!(*after, Some("prompt".to_string()));
            }
            other => panic!("expected command Label, got {other:?}"),
        }
        assert!(
            matches!(&events[2], Event::TextEffect { .. }),
            "third event should be a TextEffect (タイプ)"
        );
    }

    // ラベル text のダブルクオート対応 (#275): `"$ "` の前後スペースを保持し、round-trip でも
    // 失われない（emit は前後空白のある text を `"..."` で囲み直す）。クオート無し text は trim される。
    #[test]
    fn label_quoted_text_preserves_surrounding_spaces() {
        use crate::emitter::emit;
        // クオート内は trim しない。末尾スペース保持。
        let d1 = parse(&label_doc("[ラベル: \"$ \", id=prompt]"));
        match &d1.chapters[0].scenes[0].events[0] {
            Event::Label { text, .. } => assert_eq!(text, "$ "),
            other => panic!("expected Label, got {other:?}"),
        }
        // emit → 再 parse で前後スペースが保たれる（round-trip 安定）。
        let emitted = emit(&d1);
        assert!(
            emitted.contains("[ラベル: \"$ \""),
            "emitted should re-quote space-bearing text, got: {emitted}"
        );
        let d2 = parse(&emitted);
        assert_eq!(d1, d2, "quoted-text label round-trip should be stable");

        // クオート無しの通常 text は従来どおり trim される（前後スペースは保持しない）。
        let d3 = parse(&label_doc("[ラベル:  hi ]"));
        match &d3.chapters[0].scenes[0].events[0] {
            Event::Label { text, .. } => assert_eq!(text, "hi"),
            other => panic!("expected Label, got {other:?}"),
        }
        // 前後空白の無い通常 text はクオート無しで emit され round-trip 安定。
        let emitted3 = emit(&d3);
        assert!(
            emitted3.contains("[ラベル: hi"),
            "plain text emits without quotes, got: {emitted3}"
        );
        assert!(
            !emitted3.contains("\"hi\""),
            "plain text must not be quoted, got: {emitted3}"
        );
        let d4 = parse(&emitted3);
        assert_eq!(d3, d4, "plain-text label round-trip should be stable");
    }

    // ===== #364: character_height_ratios（キャラごとの立ち絵目標表示高さ比率 override）=====
    // expressions= と同じ「カンマ区切り key:value」書式。不正な値・空key・空valueはスキップする。
    fn height_ratios_doc(fm_extra: &str) -> String {
        format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n{fm_extra}---\n\n## 1-1: シーン\n\nナレ。\n"
        )
    }

    #[test]
    fn character_height_ratios_parses_multiple_keys() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo:0.65,hue:0.68,aristo:0.68\n",
        ));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.get("aristo"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 3);
    }

    #[test]
    fn character_height_ratios_absent_field_is_empty() {
        let doc = parse(&height_ratios_doc(""));
        assert!(doc.character_height_ratios.is_empty());
    }

    #[test]
    fn character_height_ratios_empty_value_is_empty() {
        let doc = parse(&height_ratios_doc("character_height_ratios:\n"));
        assert!(doc.character_height_ratios.is_empty());
    }

    #[test]
    fn character_height_ratios_empty_key_is_skipped() {
        // ":0.65" は key が空文字なので捨てる。hue だけが残る。
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: :0.65,hue:0.68\n",
        ));
        assert_eq!(doc.character_height_ratios.len(), 1);
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
    }

    #[test]
    fn character_height_ratios_empty_value_pair_is_skipped() {
        // "theo:" は value が空文字で f64 parse に失敗するので捨てる。
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo:,hue:0.68\n",
        ));
        assert!(!doc.character_height_ratios.contains_key("theo"));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 1);
    }

    #[test]
    fn character_height_ratios_pair_without_colon_is_skipped_without_panic() {
        // "theo"（コロン無し）は split_once(':') が None になり無視される（panic しない）。
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo,hue:0.68\n",
        ));
        assert!(!doc.character_height_ratios.contains_key("theo"));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 1);
    }

    #[test]
    fn character_height_ratios_trims_whitespace_around_keys_and_values() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratios:  theo : 0.65 , hue : 0.68 \n",
        ));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 2);
    }

    #[test]
    fn character_height_ratios_duplicate_key_last_wins() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo:0.5,theo:0.7\n",
        ));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.7));
        assert_eq!(doc.character_height_ratios.len(), 1);
    }

    #[test]
    fn character_height_ratios_non_numeric_value_is_skipped() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo:tall,hue:0.68\n",
        ));
        assert!(!doc.character_height_ratios.contains_key("theo"));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 1);
    }

    #[test]
    fn character_height_ratios_raw_values_pass_through_without_clamping() {
        // 範囲クランプは runtime 側（CharacterLayer）の責務。parser は生の数値を透過する。
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: theo:-5,hue:0\n",
        ));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&-5.0));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.0));
    }

    #[test]
    fn character_height_ratio_singular_and_plural_coexist_independently() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratio: 0.3\ncharacter_height_ratios: theo:0.65\n",
        ));
        assert_eq!(doc.character_height_ratio, Some(0.3));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
        assert_eq!(doc.character_height_ratios.len(), 1);
    }

    #[test]
    fn character_height_ratios_quoted_value_is_unquoted_before_parsing() {
        let doc = parse(&height_ratios_doc(
            "character_height_ratios: \"theo:0.65,hue:0.68\"\n",
        ));
        assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
        assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
        assert_eq!(doc.character_height_ratios.len(), 2);
    }

    // ===== 面の切り替え（回転）(#704) =====

    fn flip_doc(body: &str) -> Document {
        parse(&format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n{body}\n"
        ))
    }

    #[test]
    fn parses_prop_and_board_flip_args() {
        let doc = flip_doc(
            "[大道具: back.png, depth: 3, 回転: front.png, 時間: 900]\n[背景板: b2.png, 回転: b1.png]",
        );
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "back.png".to_string(),
                depth: 3.0,
                flip_from: Some("front.png".to_string()),
                flip_ms: Some(900),
            }
        );
        assert_eq!(
            events[1],
            Event::BackgroundBoard {
                path: "b2.png".to_string(),
                depth: 0.0,
                flip_from: Some("b1.png".to_string()),
                flip_ms: None,
            }
        );
    }

    #[test]
    fn flip_args_order_independent_and_invalid_values_ignored() {
        // 引数の順序は問わない。空の回転元・非数値/負の時間は None。未知キーは無視。
        let doc = flip_doc(
            "[大道具: a.png, 時間: 500, 回転: x.png, depth: 2]\n[大道具: b.png, 回転: , 時間: abc]\n[大道具: c.png, 回転: x.png, 時間: -5, foo: bar]",
        );
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events[0],
            Event::Prop {
                path: "a.png".to_string(),
                depth: 2.0,
                flip_from: Some("x.png".to_string()),
                flip_ms: Some(500),
            }
        );
        assert_eq!(
            events[1],
            Event::Prop {
                path: "b.png".to_string(),
                depth: 0.0,
                flip_from: None,
                flip_ms: None,
            }
        );
        assert_eq!(
            events[2],
            Event::Prop {
                path: "c.png".to_string(),
                depth: 0.0,
                flip_from: Some("x.png".to_string()),
                flip_ms: None,
            }
        );
    }

    #[test]
    fn flip_args_round_trip_and_defaults_emit_nothing() {
        let doc = flip_doc(
            "[大道具: back.png, depth: 3, 回転: front.png, 時間: 900]\n[背景板: b2.png, 回転: b1.png]\n[大道具: plain.png]\n[背景板: plain2.png, depth: 4]",
        );
        let emitted = crate::emitter::emit(&doc);
        assert!(emitted.contains("[大道具: back.png, depth: 3, 回転: front.png, 時間: 900]"));
        assert!(emitted.contains("[背景板: b2.png, 回転: b1.png]"));
        // 既定（回転なし）は無出力。
        assert!(emitted.contains("[大道具: plain.png]\n"));
        assert!(emitted.contains("[背景板: plain2.png, depth: 4]\n"));
        assert_eq!(parse(&emitted), doc);
    }

    #[test]
    fn flip_fields_absent_from_json_when_none() {
        let doc = flip_doc("[大道具: plain.png]");
        let json = serde_json::to_string(&doc.chapters[0].scenes[0].events[0]).unwrap();
        assert!(
            !json.contains("flip_from") && !json.contains("flip_ms"),
            "{json}"
        );
        // 旧 JSON（フィールドなし）も読める。
        let ev: Event = serde_json::from_str(r#"{"Prop":{"path":"a.png","depth":1.0}}"#).unwrap();
        assert_eq!(
            ev,
            Event::Prop {
                path: "a.png".to_string(),
                depth: 1.0,
                flip_from: None,
                flip_ms: None,
            }
        );
    }
}

#[cfg(test)]
mod discard_warning_tests {
    use super::*;

    /// #969: 話者行でも本文でもない行は 1 行だけ警告つきで読み捨てられ、後続は継続 Dialog になる。
    #[test]
    fn non_speaker_bold_line_emits_warning_with_line_number() {
        let _ = take_test_warnings();
        let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n**カコ** (a, 左):\nこんにちは\n\n**F5** キーで進む。\n\n[/選択]\n\n続き\n";
        let doc = parse(input);
        let w = take_test_warnings();
        assert!(
            w.iter()
                .any(|m| m.contains("12 行目") && m.contains("**F5**")),
            "{w:?}"
        );
        assert!(
            w.iter()
                .any(|m| m.contains("14 行目") && m.contains("[/選択]")),
            "{w:?}"
        );
        let events = &doc.chapters[0].scenes[0].events;
        assert!(events
            .iter()
            .any(|e| matches!(e, Event::Dialog { text, .. } if text == &vec!["続き".to_string()])));
    }

    #[test]
    fn warning_line_is_truncated_by_chars() {
        let long = "あ".repeat(100);
        let t = truncate_for_warning(&long);
        assert_eq!(t.chars().count(), WARNING_LINE_MAX_CHARS + 1);
        assert!(t.ends_with('…'));
        assert_eq!(truncate_for_warning("短い"), "短い");
    }
}

#[cfg(test)]
mod weather_warning_tests {
    use super::*;

    /// #706: 未知の天候の種類は警告つきで捨てる（typo が無言で消えない）。既知の種類・解除は警告しない。
    #[test]
    fn unknown_weather_kind_warns_but_known_kinds_do_not() {
        let _ = take_test_warnings();
        assert_eq!(parse_weather_directive(" 霧"), None);
        let w = take_test_warnings();
        assert!(
            w.iter().any(|m| m.contains("天候") && m.contains("霧")),
            "{w:?}"
        );
        for ok in [" 雨", " 雪, 強さ=2", " 桜", " なし"] {
            assert!(parse_weather_directive(ok).is_some(), "{ok}");
        }
        assert!(take_test_warnings().is_empty());
    }
}

#[cfg(test)]
mod body_escape_warning_tests {
    use super::*;

    /// #973: 手書きでエスケープした本文行は、警告なしで読み捨てられず、生の本文になる。
    /// 期待値は生の本文で直接書く（emit を経由しない）。
    #[test]
    fn escaped_body_lines_parse_to_raw_text_without_warnings() {
        let head = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";
        let cases: [(&str, &str); 12] = [
            ("\\**F5** で進む", "**F5** で進む"),
            ("\\**a** → b:", "**a** → b:"),
            ("\\[/選択]", "[/選択]"),
            ("\\[/条件]", "[/条件]"),
            ("\\[条件: f", "[条件: f"),
            ("\\[笑]", "[笑]"),
            ("\\[BGM: a]", "[BGM: a]"),
            ("\\## 見出し", "## 見出し"),
            ("\\> 引用", "> 引用"),
            ("\\>", ">"),
            ("\\---", "---"),
            ("\\\\x", "\\x"),
        ];
        for (src, raw) in cases {
            let _ = take_test_warnings();
            let doc = parse(&format!("{head}**カコ**:\n{src}\n"));
            let w = take_test_warnings();
            assert!(w.is_empty(), "{src:?}: {w:?}");
            let evs = &doc.chapters[0].scenes[0].events;
            assert_eq!(evs.len(), 1, "{src:?}: {evs:?}");
            match &evs[0] {
                Event::Dialog { text, .. } => assert_eq!(text, &vec![raw.to_string()], "{src:?}"),
                other => panic!("{src:?}: {other:?}"),
            }
        }
    }
}

#[cfg(test)]
mod unknown_directive_warning_tests {
    use super::*;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn unknown_warnings() -> Vec<String> {
        take_test_warnings()
            .into_iter()
            .filter(|m| m.contains("未知のディレクティブ"))
            .collect()
    }

    fn event_only_warnings() -> Vec<String> {
        take_test_warnings()
            .into_iter()
            .filter(|m| m.contains("ブロック内専用"))
            .collect()
    }

    /// #1001: トップレベルのコロン付き `[NPC移動: …]` `[戦闘: …]` は「未知」ではなく
    /// 「[イベント] ブロック内専用」の別文言で警告し、読み捨てる（二重警告なし・行番号つき・60 文字切り）。
    #[test]
    fn top_level_event_only_commands_warn_with_dedicated_message() {
        for (line, name) in [("[NPC移動: 村人 → @1,2]", "NPC移動"), ("[戦闘: g]", "戦闘")]
        {
            let _ = take_test_warnings();
            let doc = parse(&format!(
                "{HEAD}**カコ** (a, 左):\nこんにちは\n{line}\n続き\n[NPC 本物 @3,4]\nやあ\n[/NPC]\n"
            ));
            let all = take_test_warnings();
            assert_eq!(all.len(), 1, "{line}: {all:?}");
            assert!(
                all[0].contains("11 行目")
                    && all[0].contains(&format!("[イベント] ブロック内専用の [{name}:]"))
                    && all[0].contains(line)
                    && !all[0].contains("未知"),
                "{all:?}"
            );
            // イベント列そのものを検査する: 前後の Dialog が残り、専用警告の行は何も生まず、
            // 後続の本物の NPC ブロックが NPC として読める（NPC 判定が行を飲み込むと崩れる）。
            let evs = &doc.chapters[0].scenes[0].events;
            assert_eq!(evs.len(), 3, "{line}: {evs:?}");
            for (ev, want) in evs[..2].iter().zip(["こんにちは", "続き"]) {
                match ev {
                    Event::Dialog { text, .. } => {
                        assert_eq!(text, &vec![want.to_string()], "{line}")
                    }
                    other => panic!("{line}: {other:?}"),
                }
            }
            match &evs[2] {
                Event::Npc(npc) => {
                    assert_eq!((npc.name.as_str(), npc.x, npc.y), ("本物", 3, 4), "{line}");
                    assert_eq!(npc.message, vec!["やあ".to_string()], "{line}");
                }
                other => panic!("{line}: {other:?}"),
            }
        }
        // 話者行の前（本文位置でない所）でも同じ
        let _ = take_test_warnings();
        let _ = parse(&format!("{HEAD}[戦闘: g]\n"));
        let w = event_only_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("9 行目"), "{w:?}");
        // 60 文字切り
        let long = format!("[NPC移動: {}]", "あ".repeat(80));
        let _ = take_test_warnings();
        let _ = parse(&format!("{HEAD}{long}\n"));
        let w = event_only_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].ends_with(&format!("{}…", long.chars().take(60).collect::<String>())),
            "{w:?}"
        );
    }

    /// コロンなしの `[戦闘 id]`（マスターデータのブロック）・NPC ブロック・イベント内では出ない。
    #[test]
    fn event_only_warning_has_no_false_positives() {
        let blocks = [
            "[戦闘 g]\n敵: a\n味方: b\n[/戦闘]",
            "[NPC 村人 @1,1 sprite=a]\n[/NPC]",
            "[イベント e]\n[NPC移動: 村人 → @1,1 速度=2]\n[戦闘: g]\n[/イベント]",
            "[条件: f]\n[イベント e]\n[NPC移動: 村人 → @1,1]\n[戦闘: g]\n[/イベント]\n[/条件]",
        ];
        for b in blocks {
            let _ = take_test_warnings();
            let _ = parse(&format!("{HEAD}{b}\n"));
            let w = event_only_warnings();
            assert!(w.is_empty(), "{b}: {w:?}");
        }
    }

    /// `[条件:]` ブロック内のトップレベル相当の行は警告対象で、行番号は元ファイル基準（ネスト・pixelate でも）。
    #[test]
    fn event_only_warning_inside_condition_uses_original_line() {
        let src = format!("{HEAD}[条件: f]\n[条件: g]\n[戦闘: g]\n[/条件]\n[/条件]\n");
        let pix = src.replacen(
            "title: t\n",
            "title: t\nevent_image_transition: \"pixelate\"\n",
            1,
        );
        for (label, text, expect) in [("fade", src, "11 行目"), ("pixelate", pix, "12 行目")] {
            let _ = take_test_warnings();
            let _ = parse(&text);
            let w = event_only_warnings();
            assert_eq!(w.len(), 1, "{label}: {w:?}");
            assert!(w[0].contains(expect), "{label}: {w:?}");
        }
    }

    /// `[/イベント]` が無いとき、行番号つきの警告が emit_warning 経由で出る（条件ブロック内でも元ファイル基準）。
    #[test]
    fn missing_event_close_warns_with_line_number() {
        let _ = take_test_warnings();
        let _ = parse(&format!("{HEAD}[イベント e]\n> ナレ\n"));
        let w: Vec<_> = take_test_warnings()
            .into_iter()
            .filter(|m| m.contains("[/イベント]"))
            .collect();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].contains("9 行目") && w[0].contains("[イベント e]"),
            "{w:?}"
        );
        let _ = take_test_warnings();
        let _ = parse(&format!("{HEAD}[条件: f]\n[イベント e]\n> ナレ\n[/条件]\n"));
        let w: Vec<_> = take_test_warnings()
            .into_iter()
            .filter(|m| m.contains("[/イベント]"))
            .collect();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("10 行目"), "{w:?}");
    }

    /// #995: 未知の `[...]` は警告つきで読み捨てられる（行番号つき・挙動は従来どおり捨てる）。
    #[test]
    fn unknown_directives_warn_with_line_number_and_are_dropped() {
        for (line, shown) in [
            ("[笑]", "[笑]"),
            ("[foo: bar]", "[foo: bar]"),
            ("[/foo]", "[/foo]"),
            ("[笑] あとに文字が続く", "[笑] あとに文字が続く"),
        ] {
            let _ = take_test_warnings();
            let input = format!("{HEAD}**カコ** (a, 左):\nこんにちは\n{line}\n続き\n");
            let doc = parse(&input);
            let w = unknown_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(w[0].contains("11 行目") && w[0].contains(shown), "{w:?}");
            // 読み捨て: 台詞は「こんにちは」だけで、`[...]` 行は本文にもイベントにもならない
            let dump = format!("{:?}", doc.chapters[0].scenes[0].events);
            assert!(!dump.contains("笑") && !dump.contains("foo"), "{dump}");
        }
    }

    #[test]
    fn unknown_directive_at_top_level_before_speaker_also_warns() {
        let _ = take_test_warnings();
        let doc = parse(&format!("{HEAD}[笑]\n"));
        let w = unknown_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("9 行目"), "{w:?}");
        assert!(doc.chapters[0].scenes[0].events.is_empty());
    }

    #[test]
    fn unknown_directive_warning_truncates_to_60_chars() {
        let _ = take_test_warnings();
        let long = format!("[{}]", "あ".repeat(100));
        let _ = parse(&format!("{HEAD}{long}\n"));
        let w = unknown_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        let shown: String = long.chars().take(WARNING_LINE_MAX_CHARS).collect();
        assert!(w[0].ends_with(&format!("{shown}…")), "{w:?}");
        assert!(!w[0].contains(&long), "{w:?}");
    }

    /// 既知のディレクティブ（正しい書式）は警告なし。parse_directive が扱うもの・別経路で読むもの・
    /// ブロック系を網羅する。
    #[test]
    fn known_directives_do_not_warn() {
        let blocks: &[&str] = &[
            "[背景色: #f5f0e8]", "[背景板: a.png]", "[大道具: a.png]", "[背景: a.png]",
            "[感情: 主人公, びっくり]", "[壁: a.png]", "[舞台前面: a.png]", "[天候: 雨]", "[床: a.png]",
            "[動画退場]", "[動画: a.mp4]", "[イベント絵終了]", "[イベント絵: a.png]", "[テロップ: x]",
            "[BGM停止]", "[BGM: a.ogg]", "[SE: a.ogg]", "[暗転]", "[暗転解除]", "[カメラ: シアター]",
            "[場面転換]", "[登場: カコ (a, 左)]", "[退場: カコ]", "[待機: 500]", "[待機: 表示完了]",
            "[ジャンプ: 1-2]", "[フラグ: f=true]", "[アニメ: target=ナレーター, duration=100]",
            "[文字演出: Title, 効果=爆発]", "[下線: Title]", "[underline: Title]", "[ラベル: x]",
            "[label: x]", "[画像: a.png]", "[image: a.png]", "[タイトル: T]", "[枠なし]", "[枠あり]",
            "[シェイク: intensity=10, duration=500]", "[フラッシュ: duration=300]",
            "[フェード: duration=500]", "[スポットライト消灯]", "[スポットライト: 対象=カコ]",
            "[紙人形輪郭: オン]", "[幕: a.png]", "[ボイス: a.ogg]", "[フォント: serif]", "[フォント解除]",
            "[吹き出し: 叫び]",
            "[選択]\n- a → 1-2\n[/選択]",
            "[条件: f]\nx\n[/条件]",
            "[マップ 2x2 タイル=16]\n..\n..\n[/マップ]\n[壁高さ]\n1,1\n1,1\n[/壁高さ]",
            "[プレイヤー @1,1 向き=下]", "[トリガー auto scene=1-2]",
            "[NPC 村人 @1,1 sprite=a]\n[/NPC]",
            "[イベント e]\n[NPC移動: 村人 → @1,1 速度=2]\n[待機: 100]\n[戦闘: g]\n[感情: 村人, ？]\n[/イベント]",
            "[エンカウント率: 1/16]", "[エンカウント群: g]",
            "[モンスター m]\nname: x\nhp: 1\n[/モンスター]",
            "[アイテム i]\nname: x\n[/アイテム]",
        ];
        for b in blocks {
            let _ = take_test_warnings();
            let _ = parse(&format!("{HEAD}**カコ** (a, 左):\nこんにちは\n{b}\n続き\n"));
            let w = unknown_warnings();
            assert!(w.is_empty(), "{b}: {w:?}");
            let _ = parse(&format!("{HEAD}{b}\n"));
            let w = unknown_warnings();
            assert!(w.is_empty(), "{b} (top): {w:?}");
        }
    }

    /// 既知の名前で値が不正なもの（parse_directive が None を返す）は「未知」ではないので、
    /// この警告を重ねて出さない（二重警告・誤検出の防止）。
    #[test]
    fn known_head_with_bad_value_is_not_reported_as_unknown() {
        for line in [
            "[待機: abc]",
            "[ジャンプ: ]",
            "[フラグ: x]",
            "[感情: 主人公]",
            "[天候: 謎]",
            "[登場:]",
            "[トリガー foo",
            "[NPC移動: x",
            "[壁高さ",
            "[フォント: x",
            "[アニメ: target=x]",
            "[underline: 色=red]",
            "[label: x",
            "[image: ]",
            // `[ボイス: ]` はトップレベルでは `[ボイス:` 専用分岐が先に消費して KNOWN の判定まで届かないので
            // ここでは何も守らない。`ボイス` を一覧に残す保証はイベント内のテスト
            // （`known_directives_inside_event_block_do_not_warn`）が担う。
            "[フォント解除: x]",
        ] {
            let _ = take_test_warnings();
            let _ = parse(&format!("{HEAD}**カコ** (a, 左):\nこんにちは\n{line}\n"));
            assert!(unknown_warnings().is_empty(), "{line}");
        }
    }

    /// #1001: `[条件:]` ブロック内の警告の行番号は、ブロック基準でなく元ファイルの行番号で出る。
    #[test]
    fn warning_line_numbers_inside_condition_blocks_are_original_file_lines() {
        // HEAD は 8 行。9 話者 / 10 台詞 / 11 空 / 12 [条件: f] / 13 話者 / 14 台詞 / 15 [笑] / 16 [/条件]
        let src = format!(
            "{HEAD}**カコ** (a, 左):\nこんにちは\n\n[条件: f]\n**カコ** (a, 左):\nやあ\n[笑]\n[/条件]\n"
        );
        let pix = src.replacen(
            "title: t\n",
            "title: t\nevent_image_transition: \"pixelate\"\n",
            1,
        );
        // pixelate は frontmatter が 1 行増えるので元ファイルでは 16 行目
        for (label, text, expect) in [("fade", src, "15 行目"), ("pixelate", pix, "16 行目")] {
            let _ = take_test_warnings();
            let _ = parse(&text);
            let w = unknown_warnings();
            assert_eq!(w.len(), 1, "{label}: {w:?}");
            assert!(w[0].contains(expect), "{label}: {w:?}");
        }
    }

    #[test]
    fn warning_line_numbers_nested_and_odd_blocks_are_original_file_lines() {
        let cases: Vec<(&str, String, Vec<&str>)> = vec![
            // ネスト 2 段: 9 [条件: a] / 10 [条件: b] / 11 [笑]
            (
                "nest2",
                format!("{HEAD}[条件: a]\n[条件: b]\n[笑]\n[/条件]\n[/条件]\n"),
                vec!["11 行目"],
            ),
            // ネスト 3 段 + 外側にも未知行: 9 a / 10 外 / 11 b / 12 空 / 13 c / 14 奥
            (
                "nest3",
                format!("{HEAD}[条件: a]\n[外]\n[条件: b]\n\n[条件: c]\n[奥]\n[/条件]\n[/条件]\n[/条件]\n"),
                vec!["10 行目", "14 行目"],
            ),
            // 全角・タブ・空行: 9 [条件] / 10 空 / 11 全角台詞 / 12 空 / 13 [笑]
            (
                "wide",
                format!("{HEAD}[条件: f]\n\n\t全角　台詞\n\n\t[笑]\n[/条件]\n"),
                vec!["13 行目"],
            ),
            // 閉じタグなし: 9 [条件] / 10 空 / 11 [笑]
            (
                "unclosed",
                format!("{HEAD}[条件: f]\n\n[笑]\n"),
                vec!["11 行目"],
            ),
            // [選択] の後ろの条件: 9 [選択] / 10 / 11 [/選択] / 12 [条件] / 13 [笑]
            (
                "after_choice",
                format!("{HEAD}[選択]\n- A → x\n[/選択]\n[条件: f]\n[笑]\n[/条件]\n"),
                vec!["13 行目"],
            ),
            // #969 の警告（話者行でも本文でもない太字行）も条件ブロック内で元の行番号: 9 空 / 10 [条件] / 11 話者 / 12 台詞 / 13 空 / 14 **F5**
            (
                "stray_close",
                format!(
                    "{HEAD}\n[条件: f]\n**カコ** (a, 左):\nやあ\n\n**F5** キーで進む。\n[/条件]\n"
                ),
                vec!["14 行目"],
            ),
        ];
        for (label, text, expects) in cases {
            let _ = take_test_warnings();
            let _ = parse(&text);
            let w: Vec<String> = take_test_warnings()
                .into_iter()
                .filter(|m| m.contains("行目"))
                .collect();
            assert_eq!(w.len(), expects.len(), "{label}: {w:?}");
            for (m, e) in w.iter().zip(expects.iter()) {
                assert!(m.contains(e), "{label}: want {e} in {m}");
            }
        }
    }

    /// #1001: `[イベント 名前]` ブロック内の未知の `[...]` も警告つきで読み捨てる（元ファイルの行番号つき）。
    #[test]
    fn unknown_directive_inside_event_block_warns() {
        let _ = take_test_warnings();
        let doc = parse(&format!(
            "{HEAD}[イベント e]\n**カコ** (a, 左):\nやあ\n[笑]\n[/イベント]\n"
        ));
        let w = unknown_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("12 行目") && w[0].contains("[笑]"), "{w:?}");
        let dump = format!("{doc:?}");
        assert!(!dump.contains("笑"), "{dump}");
    }

    #[test]
    fn known_directives_inside_event_block_do_not_warn() {
        let _ = take_test_warnings();
        let _ = parse(&format!(
            "{HEAD}[イベント e]\n[NPC移動: x → @1,2]\n[待機: 500]\n[戦闘: g]\n[感情: 主人公, ？]\n[ジャンプ: z]\n[ボイス: a.wav]\n[フォント: x]\n[待機: abc]\n[NPC移動: x\n> ナレ\n**カコ** (a, 左):\nやあ\n[/イベント]\n"
        ));
        assert!(unknown_warnings().is_empty());
    }

    fn unsupported_warnings() -> Vec<String> {
        take_test_warnings()
            .into_iter()
            .filter(|m| m.contains("[イベント] 内では未対応"))
            .collect()
    }

    /// #1081: [イベント] 内の未対応記法 4 種は、行番号と記法名つきで警告し、コマンドにはならない。
    #[test]
    fn unsupported_syntax_inside_event_warns_with_line_and_name() {
        let _ = take_test_warnings();
        let doc = parse(&format!(
            "{HEAD}[イベント e]\n[BGM: a.ogg]\n[背景: k.png]\n[/条件]\n[/選択]\n- はい → s2\n[/イベント]\n"
        ));
        let w = unsupported_warnings();
        assert_eq!(w.len(), 5, "{w:?}");
        for (line, name) in [
            ("10 行目", "[BGM]"),
            ("11 行目", "[背景]"),
            ("12 行目", "[/条件]"),
            ("13 行目", "[/選択]"),
            ("14 行目", "選択肢行"),
        ] {
            assert!(
                w.iter().any(|m| m.contains(line) && m.contains(name)),
                "{line} {name} {w:?}"
            );
        }
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::RpgEvent { commands, .. } => assert!(commands.is_empty(), "{commands:?}"),
            other => panic!("expected RpgEvent, got {other:?}"),
        }
    }

    /// #1081: 選択肢行は直前の台詞本文に混ざらない。台詞はそのまま、選択肢行だけ警告で落ちる。
    #[test]
    fn choice_option_line_does_not_leak_into_dialog() {
        let _ = take_test_warnings();
        let doc = parse(&format!(
            "{HEAD}[イベント e]\n**カコ** (a, 左):\nどうする？\n- はい → s2\n- いいえ → s3\n[/イベント]\n"
        ));
        let w = unsupported_warnings();
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(
            w[0].contains("12 行目") && w[0].contains("- はい → s2"),
            "{w:?}"
        );
        let events = &doc.chapters[0].scenes[0].events;
        match &events[0] {
            Event::RpgEvent { commands, .. } => {
                assert_eq!(
                    commands,
                    &vec![EventCommand::Dialog {
                        character: Some("カコ".to_string()),
                        text: vec!["どうする？".to_string()],
                    }]
                );
            }
            other => panic!("expected RpgEvent, got {other:?}"),
        }
    }

    /// #1081: 閉じ `]` のない行は「未対応の記法」でなく閉じ括弧がない旨の警告になる。
    #[test]
    fn unclosed_bracket_inside_event_warns_missing_close() {
        let _ = take_test_warnings();
        let _ = parse(&format!(
            "{HEAD}[イベント e]\n[待機: 5\n[NPC移動: x → @1,2\n[/イベント]\n"
        ));
        let w = take_test_warnings();
        let w: Vec<_> = w.iter().filter(|m| m.contains("閉じ括弧")).collect();
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(
            w[0].contains("10 行目") && w[0].contains("[待機: 5"),
            "{w:?}"
        );
        assert!(w[1].contains("11 行目"), "{w:?}");
        assert!(unsupported_warnings().is_empty());
    }

    /// #1081: CRLF 入力でも警告の行番号は元ファイルの行番号と一致する。
    #[test]
    fn warning_line_numbers_are_correct_with_crlf() {
        let _ = take_test_warnings();
        let input = format!("{HEAD}[イベント e]\n[BGM: a.ogg]\n- はい → s2\n[/イベント]\n")
            .replace('\n', "\r\n");
        let _ = parse(&input);
        let w = unsupported_warnings();
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(w[0].contains("10 行目") && w[0].contains("[BGM]"), "{w:?}");
        assert!(w[1].contains("11 行目"), "{w:?}");
    }

    /// #1081: 正常な [イベント]（台詞・ナレーション・待機・NPC移動・戦闘・感情）は警告ゼロで不変。
    #[test]
    fn supported_event_commands_emit_no_unsupported_warning() {
        let _ = take_test_warnings();
        let _ = parse(&format!(
            "{HEAD}[イベント e]\n[NPC移動: x → @1,2]\n[待機: 500]\n[戦闘: g]\n[感情: 主人公, ？]\n> ナレ\n**カコ** (a, 左):\nやあ - ね\n[/イベント]\n"
        ));
        assert!(unsupported_warnings().is_empty());
    }

    /// #1069: `[/条件]` `[/選択]` を書き忘れても行番号つきで警告し、`[/イベント]` より先は読み込まない。
    #[test]
    fn unclosed_branch_block_warns_and_stays_inside_its_event() {
        for (open, inner, close) in [
            ("[条件: f]", "> x", "[/条件]"),
            ("[選択]", "- はい → s2", "[/選択]"),
        ] {
            let _ = take_test_warnings();
            let doc = parse(&format!(
                "{HEAD}[イベント a]\n{open}\n{inner}\n[/イベント]\n[イベント b]\n> y\n[/イベント]\n"
            ));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{w:?}");
            assert!(w[0].contains("10 行目") && w[0].contains(close), "{w:?}");
            let events = &doc.chapters[0].scenes[0].events;
            assert_eq!(events.len(), 2, "{events:?}");
            match &events[1] {
                Event::RpgEvent { name, commands } => {
                    assert_eq!(name, "b");
                    assert_eq!(commands.len(), 1, "{commands:?}");
                }
                other => panic!("expected RpgEvent, got {other:?}"),
            }
        }
    }

    /// 条件ブロック内のイベントブロックでも行番号は元ファイル基準。
    #[test]
    fn unknown_directive_inside_event_in_condition_uses_original_line() {
        let _ = take_test_warnings();
        let _ = parse(&format!(
            "{HEAD}[条件: f]\n[イベント e]\n[笑]\n[/イベント]\n[/条件]\n"
        ));
        let w = unknown_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(w[0].contains("11 行目"), "{w:?}");
    }

    /// 台詞本文の行頭エスケープ (#973/#989): `\[笑]` は警告なしで本文になり、
    /// emit が `[笑]` に付けた `\` で往復しても警告は出ない。
    #[test]
    fn escaped_unknown_directive_text_round_trips_without_warning() {
        let _ = take_test_warnings();
        let doc = parse(&format!("{HEAD}**カコ** (a, 左):\n\\[笑]\n"));
        assert!(unknown_warnings().is_empty());
        let events = &doc.chapters[0].scenes[0].events;
        assert!(events
            .iter()
            .any(|e| matches!(e, Event::Dialog { text, .. } if text == &vec!["[笑]".to_string()])));
        let emitted = crate::emitter::emit(&doc);
        assert!(emitted.contains("\n\\[笑]\n"), "{emitted}");
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert!(take_test_warnings().is_empty());
        assert_eq!(
            doc2.chapters[0].scenes[0].events,
            doc.chapters[0].scenes[0].events
        );
    }

    /// 一覧の同期チェック: spec に載っている行頭 `[名前` / `[/名前` はすべて既知の頭として登録されている。
    #[test]
    fn known_directive_heads_cover_spec() {
        let spec = std::fs::read_to_string(repo_root().join("docs/spec/markdown-v0.1.md")).unwrap();
        let mut missing = std::collections::BTreeSet::new();
        for line in spec.lines() {
            let t = line.trim();
            // NPC message 内の `[expression=…]` は NPC ブロック内の専用構文でトップレベルのディレクティブではない
            if t.starts_with('[') && !t.starts_with("[expression") && !is_known_directive_head(t) {
                // `[...]` を含む説明文（`[x]` など）は行全体が `[` で始まる場合のみ対象。
                // 見出しなどの文中の例は拾わない。
                if t.ends_with(']') {
                    missing.insert(t.to_string());
                }
            }
        }
        assert!(missing.is_empty(), "spec にあるが未登録の頭: {missing:?}");
    }

    fn repo_root() -> std::path::PathBuf {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .to_path_buf()
    }

    fn collect_md(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for e in rd.flatten() {
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            if p.is_dir() {
                if matches!(
                    name.as_str(),
                    "node_modules" | "target" | ".git" | "pkg" | "dist"
                ) {
                    continue;
                }
                collect_md(&p, out);
            } else if name.ends_with(".md") {
                out.push(p);
            }
        }
    }

    /// 誤検出がないことの一括検査: リポジトリ内で脚本（frontmatter に `engine: name-name`）として
    /// 書かれた .md 全件を parse して、未知ディレクティブ警告が 0 件であること。
    /// docs/ の説明文書は脚本ではない（散文中に `[…]` の記法例がある）ため対象外で、
    /// 代わりに spec と docs/guide の ``` フェンス内のうち脚本として完結しているもの
    /// （frontmatter つき）を同様に検査する。
    #[test]
    fn repo_scripts_and_doc_samples_have_no_unknown_directive_warnings() {
        let mut files = Vec::new();
        collect_md(&repo_root(), &mut files);
        let mut scripts = 0;
        let mut offenders = Vec::new();
        for f in &files {
            let Ok(text) = std::fs::read_to_string(f) else {
                continue;
            };
            let mut samples: Vec<String> = Vec::new();
            if text.trim_start().starts_with("---") && text.contains("engine: name-name") {
                samples.push(text.clone());
            }
            // フェンス内サンプル（frontmatter つきで始まるもの）
            let mut cur: Option<String> = None;
            for line in text.lines() {
                if line.trim_start().starts_with("```") {
                    if let Some(block) = cur.take() {
                        if block.trim_start().starts_with("---")
                            && block.contains("engine: name-name")
                        {
                            samples.push(block);
                        }
                    } else {
                        cur = Some(String::new());
                    }
                } else if let Some(b) = cur.as_mut() {
                    b.push_str(line);
                    b.push('\n');
                }
            }
            for s in samples {
                scripts += 1;
                let _ = take_test_warnings();
                let _ = parse(&s);
                // 「未知」と「[イベント] ブロック内専用」(#1001) のどちらの警告も 0 件であること
                let w: Vec<String> = take_test_warnings()
                    .into_iter()
                    .filter(|m| m.contains("未知のディレクティブ") || m.contains("ブロック内専用"))
                    .collect();
                if !w.is_empty() {
                    offenders.push(format!("{}: {w:?}", f.display()));
                }
            }
        }
        assert!(
            scripts >= 3,
            "対象の脚本が少なすぎる（探索が壊れている）: {scripts}"
        );
        assert!(offenders.is_empty(), "{offenders:#?}");
    }
}

/// 一枚絵フィールドの記法 N1〜N3 と `高さ=` (#1100)。
#[cfg(test)]
mod field_notation_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn events_of(body: &str) -> Vec<Event> {
        let _ = take_test_warnings();
        parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
            .events
            .clone()
    }

    #[test]
    fn field_map_parses_all_attributes() {
        let evs = events_of(
            "[フィールドマップ 背景=bg.webp マスク=mask.webp 前面=fg.webp 戦闘背景=b.webp]\n",
        );
        assert_eq!(
            evs,
            vec![Event::FieldMap(FieldMapData {
                background: "bg.webp".into(),
                mask: "mask.webp".into(),
                foreground: Some("fg.webp".into()),
                battle_background: Some("b.webp".into()),
                encounter_rate: None,
                encounter_groups: None,
            })]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn encounter_after_field_map_is_injected() {
        let evs = events_of(
            "[フィールドマップ 背景=a.webp マスク=m.webp]\n[エンカウント率: 1/16]\n[エンカウント群: g1, g2]\n",
        );
        match &evs[..] {
            [Event::FieldMap(fm)] => {
                assert_eq!(fm.encounter_rate, Some(16));
                assert_eq!(
                    fm.encounter_groups,
                    Some(vec!["g1".to_string(), "g2".to_string()])
                );
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn encounter_before_field_map_is_injected() {
        let evs = events_of(
            "[エンカウント率: 1/16]\n[エンカウント群: g1]\n\n[フィールドマップ 背景=a.webp マスク=m.webp]\n",
        );
        match &evs[..] {
            [Event::FieldMap(fm)] => {
                assert_eq!(fm.encounter_rate, Some(16));
                assert_eq!(fm.encounter_groups, Some(vec!["g1".to_string()]));
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn encounter_without_map_still_warns_as_before() {
        let evs = events_of("[エンカウント率: 1/16]\n");
        assert!(evs.is_empty());
        // 既存の警告は eprintln 経路（emit_encounter_warning）で、挙動は不変
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn field_map_invalid_lines_warn_with_line_number_and_are_dropped() {
        for (line, why) in [
            ("[フィールドマップ 背景=a.webp]", "必須"),
            ("[フィールドマップ マスク=m.webp]", "必須"),
            ("[フィールドマップ 背景= マスク=m.webp]", "値が空"),
            ("[フィールドマップ 背景=a マスク=m 空=x]", "未知の属性"),
            ("[フィールドマップ 背景=a マスク]", "キー=値"),
            ("[フィールドマップ]", "必須"),
        ] {
            let _ = take_test_warnings();
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目") && w[0].contains(why) && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(
                evs.iter().all(|e| !matches!(e, Event::FieldMap(_))),
                "{line}"
            );
            // 後続の行は読む
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn second_field_map_in_scene_is_dropped_with_warning() {
        let evs =
            events_of("[フィールドマップ 背景=a マスク=m]\n[フィールドマップ 背景=b マスク=n]\n");
        assert_eq!(evs.len(), 1);
        let w = take_test_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].contains("10 行目") && w[0].contains("場面に1つ"),
            "{w:?}"
        );
    }

    #[test]
    fn field_directive_parses_and_rejects_bad_values() {
        let evs = events_of("[フィールド: 寺町 @960,800 向き=下]\n[フィールド: 駅]\n");
        assert_eq!(
            evs,
            vec![
                Event::Field {
                    scene: "寺町".into(),
                    x: Some(960),
                    y: Some(800),
                    direction: Some(Direction::Down),
                },
                Event::Field {
                    scene: "駅".into(),
                    x: None,
                    y: None,
                    direction: None,
                },
            ]
        );
        assert!(take_test_warnings().is_empty());
        for line in [
            "[フィールド: ]",
            "[フィールド: @1,2]",
            "[フィールド: 寺町 @1]",
            "[フィールド: 寺町 @a,b]",
            "[フィールド: 寺町 向き=斜め]",
            "[フィールド: 寺町 速度=3]",
        ] {
            let _ = take_test_warnings();
            let evs = events_of(&format!("{line}\n"));
            assert!(evs.is_empty(), "{line}: {evs:?}");
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目の [フィールド:]") && w[0].contains(line),
                "{w:?}"
            );
        }
    }

    #[test]
    fn field_end_in_event_is_a_command() {
        let evs = events_of(
            "[イベント 出口]\n**カコ**:\nじゃあね\n[フィールド終了]\n[待機: 100]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => {
                assert!(matches!(commands[0], EventCommand::Dialog { .. }));
                assert_eq!(commands[1], EventCommand::FieldEnd);
                assert_eq!(commands[2], EventCommand::Wait { ms: 100 });
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn field_end_at_scene_top_level_gets_dedicated_warning() {
        let _ = take_test_warnings();
        let doc = parse(&format!("{HEAD}[フィールド終了]\n**カコ**:\nやあ\n"));
        let w = take_test_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].contains("9 行目")
                && w[0].contains("[イベント] ブロック内専用の [フィールド終了] のため読み捨てた")
                && !w[0].contains("未知"),
            "{w:?}"
        );
        let evs = &doc.chapters[0].scenes[0].events;
        assert_eq!(evs.len(), 1, "{evs:?}");
    }

    #[test]
    fn other_new_notations_in_event_warn_as_unsupported() {
        let _ = take_test_warnings();
        let evs = events_of(
            "[イベント e]\n[フィールドマップ 背景=a マスク=m]\n[フィールド: 駅]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => assert!(commands.is_empty()),
            other => panic!("{other:?}"),
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(
            w[0].contains("10 行目")
                && w[0].contains("[イベント] 内では未対応の記法 [フィールドマップ]"),
            "{w:?}"
        );
        assert!(
            w[1].contains("11 行目") && w[1].contains("未対応の記法 [フィールド]"),
            "{w:?}"
        );
    }

    #[test]
    fn height_attribute_on_player_and_npc() {
        let evs = events_of(
            "[プレイヤー @100,200 向き=左 高さ=96]\n[NPC 長老 @5,6 色=#ff0000 高さ=80]\nやあ\n[/NPC]\n[プレイヤー @1,2]\n",
        );
        match &evs[..] {
            [Event::PlayerStart(p), Event::Npc(n), Event::PlayerStart(q)] => {
                assert_eq!(p.height, Some(96));
                assert_eq!(n.height, Some(80));
                assert_eq!(n.message, vec!["やあ".to_string()]);
                assert_eq!(q.height, None);
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_height_is_ignored_with_line_number() {
        let evs = events_of("[プレイヤー @1,2 高さ=0]\n[NPC 長老 @5,6 高さ=abc]\nやあ\n[/NPC]\n");
        match &evs[..] {
            [Event::PlayerStart(p), Event::Npc(n)] => {
                assert_eq!(p.height, None);
                assert_eq!(n.height, None);
            }
            other => panic!("{other:?}"),
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(w[0].contains("9 行目") && w[0].contains("高さ=0"), "{w:?}");
        assert!(
            w[1].contains("10 行目") && w[1].contains("高さ=abc"),
            "{w:?}"
        );
    }

    #[test]
    fn npc_walk_sprites_attribute_parses_and_round_trips() {
        let _ = take_test_warnings();
        let body = "[NPC 長老 @5,6 色=#ff0000 絵=npc/kid 高さ=80]\nやあ\n[/NPC]\n[NPC 村人 @1,1]\nよう\n[/NPC]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        match &doc1.chapters[0].scenes[0].events[..] {
            [Event::Npc(a), Event::Npc(b)] => {
                assert_eq!(a.walk_sprites.as_deref(), Some("npc/kid"));
                assert_eq!(a.height, Some(80));
                assert_eq!(a.message, vec!["やあ".to_string()]);
                assert_eq!(b.walk_sprites, None);
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
        let emitted = emit(&doc1);
        assert!(emitted.contains(" 絵=npc/kid 高さ=80]"), "{emitted}");
        assert!(
            !emitted.contains("[NPC 村人 @1,1 色=#ff6b6b 絵="),
            "{emitted}"
        );
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_npc_walk_sprites_is_ignored_with_line_number() {
        let _ = take_test_warnings();
        let evs = events_of(
            "[NPC 空 @1,1 絵=]\nあ\n[/NPC]\n[NPC 拡張子 @2,2 絵=kid.webp]\nい\n[/NPC]\n[NPC 等号 @3,3 絵=a=b]\nう\n[/NPC]\n[NPC 重複 @4,4 絵=a 絵=b]\nえ\n[/NPC]\n",
        );
        let walk: Vec<(Option<String>, Vec<String>)> = evs
            .iter()
            .map(|e| match e {
                Event::Npc(n) => (n.walk_sprites.clone(), n.message.clone()),
                other => panic!("{other:?}"),
            })
            .collect();
        assert_eq!(
            walk,
            vec![
                (None, vec!["あ".to_string()]),
                (None, vec!["い".to_string()]),
                (None, vec!["う".to_string()]),
                (Some("a".to_string()), vec!["え".to_string()]),
            ]
        );
        let w = take_test_warnings();
        assert_eq!(w.len(), 4, "{w:?}");
        assert!(
            w[0].contains("9 行目の 絵= の値が空のため無視した"),
            "{w:?}"
        );
        assert!(
            w[1].contains("12 行目の 絵=kid.webp は 拡張子を含まない"),
            "{w:?}"
        );
        assert!(
            w[2].contains("15 行目の 絵=a=b は ] や = を含むため無視した"),
            "{w:?}"
        );
        assert!(
            w[3].contains("18 行目の 絵=b は 絵= が重複しているため無視した"),
            "{w:?}"
        );
    }

    #[test]
    fn round_trip_field_notations() {
        let body = "[エンカウント率: 1/16]\n[フィールドマップ 背景=a.webp マスク=m.webp 前面=f.webp 戦闘背景=b.webp]\n[プレイヤー @100,200 向き=左 高さ=96]\n[NPC 長老 @5,6 色=#ff0000 高さ=80]\nやあ\n[/NPC]\n[イベント 出口]\n**カコ**:\nじゃあね\n[フィールド終了]\n[/イベント]\n\n**カコ**:\nいくよ\n[フィールド: 寺町 @960,800 向き=下]\n[フィールド: 駅]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        // 直前に書いたエンカウントは FieldMap の直後に出る（正準形）
        assert!(
            emitted.contains("前面=f.webp 戦闘背景=b.webp]\n[エンカウント率: 1/16]\n"),
            "{emitted}"
        );
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        // 正準形は再 emit で不変
        assert_eq!(emitted, emit(&doc2));
    }
    #[test]
    fn malformed_field_lines_warn_instead_of_vanishing() {
        for (line, want) in [
            ("[フィールド]", "書式が違う"),
            ("[フィールド 寺町]", "書式が違う"),
            ("[フィールドマップ: x]", "書式が違う"),
            ("[フィールド終了: x]", "書式が違う"),
            ("[フィールドマップ 背景=a マスク=m", "閉じ括弧 ] がない"),
            ("[フィールド: x @1,2", "閉じ括弧 ] がない"),
            ("[フィールド終了", "閉じ括弧 ] がない"),
        ] {
            let _ = take_test_warnings();
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目") && w[0].contains(want) && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(evs
                .iter()
                .all(|e| !matches!(e, Event::FieldMap(_) | Event::Field { .. })));
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn encounter_before_unclosed_field_map_is_not_held() {
        let _ = take_test_warnings();
        let evs = events_of("[エンカウント率: 1/16]\n[フィールドマップ 背景=a マスク=m\n");
        assert!(evs.is_empty(), "{evs:?}");
        let w = take_test_warnings();
        assert!(w.iter().any(|m| m.contains("閉じ括弧 ] がない")), "{w:?}");
    }
}

/// 一枚絵フィールドの場面の中身 N4〜N8 (#1102)。
#[cfg(test)]
mod field_scene_notation_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn events_of(body: &str) -> Vec<Event> {
        let _ = take_test_warnings();
        parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
            .events
            .clone()
    }

    #[test]
    fn parses_all_notations() {
        let evs = events_of(
            "[端 右 範囲=200..400 → 寺町駅前]\n[ワープ 改札 → 駅 @100,200 向き=左 演出=フラッシュ 時間=250/150/500]\n[ワープ 扉 → 家 @1,2]\n[揺れ: 縦=6, 周期=600]\n[揺れ: 縦=2.5]\n[窓の景色: sky.webp, 速度=-60, y=12]\n[窓の景色: sky.webp, 速度=30]\n",
        );
        assert_eq!(
            evs,
            vec![
                Event::FieldEdge(FieldEdgeData {
                    direction: Direction::Right,
                    range_from: 200,
                    range_to: 400,
                    target: "寺町駅前".into()
                }),
                Event::FieldWarp(FieldWarpData {
                    name: "改札".into(),
                    target: "駅".into(),
                    x: 100,
                    y: 200,
                    direction: Some(Direction::Left),
                    effect: Some(WarpEffect::Flash),
                    timing_ms: Some([250, 150, 500]),
                }),
                Event::FieldWarp(FieldWarpData {
                    name: "扉".into(),
                    target: "家".into(),
                    x: 1,
                    y: 2,
                    direction: None,
                    effect: None,
                    timing_ms: None,
                }),
                Event::FieldShake {
                    amplitude_y: 6.0,
                    period_ms: Some(600.0)
                },
                Event::FieldShake {
                    amplitude_y: 2.5,
                    period_ms: None
                },
                Event::FieldScroll {
                    image: "sky.webp".into(),
                    speed: -60.0,
                    y: Some(12.0)
                },
                Event::FieldScroll {
                    image: "sky.webp".into(),
                    speed: 30.0,
                    y: None
                },
            ]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn edge_range_equal_and_english_words_ok() {
        let evs = events_of("[端 left 範囲=5..5 → a]\n[ワープ w → a @0,0 演出=fade]\n");
        assert_eq!(evs.len(), 2, "{evs:?}");
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_values_warn_and_drop_only_that_line() {
        for (line, why, tag) in [
            ("[端 右 範囲=400..200 → a]", "小≤大", "[端]"),
            ("[端 右 範囲=a..b → a]", "a..b", "[端]"),
            ("[端 斜め 範囲=1..2 → a]", "上/下/左/右", "[端]"),
            ("[端 右 → a]", "範囲= がない", "[端]"),
            ("[端 右 範囲=1..2]", "→ 場面ID", "[端]"),
            ("[端 右 範囲=1..2 →]", "場面ID", "[端]"),
            ("[端 右 範囲=1..2 速度=3 → a]", "未知の指定", "[端]"),
            ("[ワープ w → a @1,2 時間=1/2]", "3つ", "[ワープ]"),
            ("[ワープ w → a @1,2 時間=1/2/3/4]", "3つ", "[ワープ]"),
            ("[ワープ w → a @1,2 時間=1/x/3]", "3つ", "[ワープ]"),
            (
                "[ワープ w → a @1,2 演出=ぼかし]",
                "フェード/フラッシュ",
                "[ワープ]",
            ),
            ("[ワープ w → a @1,2 向き=斜め]", "上/下/左/右", "[ワープ]"),
            ("[ワープ w → a]", "@x,y", "[ワープ]"),
            ("[ワープ w → a @1]", "@x,y", "[ワープ]"),
            ("[ワープ → a @1,2]", "名前", "[ワープ]"),
            ("[ワープ w @1,2]", "→ 場面ID", "[ワープ]"),
            ("[ワープ w → @1,2]", "場面ID", "[ワープ]"),
            ("[ワープ w → a @1,2 置き場=3]", "未知の指定", "[ワープ]"),
            ("[揺れ: 周期=600]", "縦=", "[揺れ:]"),
            ("[揺れ: 縦=0]", "0 より大きい", "[揺れ:]"),
            ("[揺れ: 縦=-3]", "0 より大きい", "[揺れ:]"),
            ("[揺れ: 縦=abc]", "0 より大きい", "[揺れ:]"),
            ("[揺れ: 縦=6, 周期=0]", "0 より大きい", "[揺れ:]"),
            ("[揺れ: 縦=6, 幅=2]", "未知の指定", "[揺れ:]"),
            ("[揺れ: 6]", "キー=値", "[揺れ:]"),
            ("[揺れ: ]", "キー=値", "[揺れ:]"),
            ("[窓の景色: 速度=60]", "path", "[窓の景色:]"),
            ("[窓の景色: ]", "path", "[窓の景色:]"),
            ("[窓の景色: s.webp]", "速度=", "[窓の景色:]"),
            ("[窓の景色: s.webp, 速度=abc]", "数でない", "[窓の景色:]"),
            ("[窓の景色: s.webp, 速度=inf]", "数でない", "[窓の景色:]"),
            ("[窓の景色: s.webp, 速度=1, y=z]", "数でない", "[窓の景色:]"),
            (
                "[窓の景色: s.webp, 速度=1, 幅=2]",
                "未知の指定",
                "[窓の景色:]",
            ),
        ] {
            let _ = take_test_warnings();
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目の")
                    && w[0].contains(tag)
                    && w[0].contains(why)
                    && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(
                evs.iter().all(|e| !matches!(
                    e,
                    Event::FieldEdge(_)
                        | Event::FieldWarp(_)
                        | Event::FieldShake { .. }
                        | Event::FieldScroll { .. }
                )),
                "{line}"
            );
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn malformed_lines_warn_instead_of_vanishing() {
        for (line, want) in [
            ("[端]", "書式が違う"),
            ("[端: 右]", "書式が違う"),
            ("[ワープ]", "書式が違う"),
            ("[揺れ]", "書式が違う"),
            ("[揺れ 縦=6]", "書式が違う"),
            ("[窓の景色 s.webp]", "書式が違う"),
            ("[端 右 範囲=1..2 → a", "閉じ括弧 ] がない"),
            ("[ワープ w → a @1,2", "閉じ括弧 ] がない"),
            ("[ワープ: w", "閉じ括弧 ] がない"),
            ("[揺れ: 縦=6", "閉じ括弧 ] がない"),
            ("[窓の景色: s.webp, 速度=1", "閉じ括弧 ] がない"),
        ] {
            let _ = take_test_warnings();
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目") && w[0].contains(want) && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn warp_call_in_event_is_a_command_without_warning() {
        let evs = events_of(
            "[イベント 改札]\n**カコ**:\nいってきます\n[ワープ: 改札]\n[待機: 100]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => {
                assert!(matches!(commands[0], EventCommand::Dialog { .. }));
                assert_eq!(
                    commands[1],
                    EventCommand::Warp {
                        id: "改札".into()
                    }
                );
                assert_eq!(commands[2], EventCommand::Wait { ms: 100 });
            }
            other => panic!("{other:?}"),
        }
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn warp_call_with_bad_name_in_event_warns_and_is_dropped() {
        for line in ["[ワープ: ]", "[ワープ: a b]"] {
            let evs = events_of(&format!("[イベント e]\n{line}\n[待機: 100]\n[/イベント]\n"));
            match &evs[..] {
                [Event::RpgEvent { commands, .. }] => {
                    assert_eq!(commands, &vec![EventCommand::Wait { ms: 100 }], "{line}")
                }
                other => panic!("{other:?}"),
            }
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("10 行目の [ワープ:]") && w[0].contains(line),
                "{w:?}"
            );
        }
    }

    #[test]
    fn warp_call_at_scene_top_level_gets_dedicated_warning() {
        let _ = take_test_warnings();
        let doc = parse(&format!("{HEAD}[ワープ: 改札]\n**カコ**:\nやあ\n"));
        let w = take_test_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].contains("9 行目")
                && w[0].contains("[イベント] ブロック内専用の [ワープ:] のため読み捨てた")
                && !w[0].contains("未知"),
            "{w:?}"
        );
        assert_eq!(doc.chapters[0].scenes[0].events.len(), 1);
    }

    #[test]
    fn other_new_notations_in_event_warn_as_unsupported() {
        let evs = events_of(
            "[イベント e]\n[端 右 範囲=1..2 → a]\n[ワープ w → a @1,2]\n[揺れ: 縦=6]\n[窓の景色: s.webp, 速度=1]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => assert!(commands.is_empty()),
            other => panic!("{other:?}"),
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 4, "{w:?}");
        for (m, (n, head)) in
            w.iter()
                .zip([(10, "端"), (11, "ワープ"), (12, "揺れ"), (13, "窓の景色")])
        {
            assert!(
                m.contains(&format!("{n} 行目"))
                    && m.contains(&format!("[イベント] 内では未対応の記法 [{head}]")),
                "{w:?}"
            );
        }
    }

    #[test]
    fn round_trip() {
        let body = "[フィールドマップ 背景=a.webp マスク=m.webp]\n[端 右 範囲=200..400 → 駅前]\n[端 上 範囲=0..100 → 北]\n[ワープ 改札 → 駅 @100,200 向き=左 演出=フラッシュ 時間=250/150/500]\n[ワープ 扉 → 家 @1,2 演出=フェード]\n[揺れ: 縦=6, 周期=600]\n[窓の景色: sky.webp, 速度=-60, y=12.5]\n[イベント 改札]\n**カコ**:\nいくよ\n[ワープ: 改札]\n[/イベント]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        assert_eq!(emitted, emit(&doc2));
        assert!(
            emitted.contains("[端 右 範囲=200..400 → 駅前]\n"),
            "{emitted}"
        );
        assert!(emitted.contains("[揺れ: 縦=6, 周期=600]\n"), "{emitted}");
        assert!(
            emitted.contains("[窓の景色: sky.webp, 速度=-60, y=12.5]\n"),
            "{emitted}"
        );
        assert!(emitted.contains("[ワープ: 改札]\n"), "{emitted}");
    }
}

/// 一枚絵フィールドの作品設定 N9〜N12 と、S2a・S2b の警告文の日本語 (#1104)。
#[cfg(test)]
mod field_settings_notation_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn events_of(body: &str) -> Vec<Event> {
        let _ = take_test_warnings();
        parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
            .events
            .clone()
    }

    #[test]
    fn parses_all_notations() {
        let evs = events_of(
            "[補助通行 条件=買った,説得済 除く=説得中 幽霊=幽霊中 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]\n[フィールド設定 速度=260 端のしきい値=6 端の接触=足元 文字間隔=30 刀の倍率=2]\n[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]\n[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]\n[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]\n",
        );
        assert_eq!(
            evs,
            vec![
                Event::FieldAssist(FieldAssistData {
                    conditions: vec!["買った".into(), "説得済".into()],
                    except: Some("説得中".into()),
                    ghost: Some("幽霊中".into()),
                    speed_scale: Some(0.7),
                    opacity: Some(0.5),
                    behind_px: Some(40.0),
                    fade_ms: Some(200.0),
                }),
                Event::FieldSettings(FieldSettingsData {
                    speed: Some(260.0),
                    edge_threshold: Some(6.0),
                    edge_contact: Some(EdgeContact::Foot),
                    ms_per_char: Some(30.0),
                    weapon_scale: Some(2.0),
                    share_armor: None,
                }),
                Event::FieldWalkSprite(FieldWalkSpriteData {
                    kind: WalkSpriteKind::Player,
                    character: Some("C001".into()),
                    form: Some("elementary".into()),
                    height: Some(96.0),
                    frame_ms: Some(140.0),
                    cycle: Some(vec![0, 1, 2, 1]),
                    idle_frame: Some(1),
                    name: None,
                }),
                Event::FieldWalkSprite(FieldWalkSpriteData {
                    kind: WalkSpriteKind::Companion,
                    character: Some("C002".into()),
                    form: Some("adult".into()),
                    height: None,
                    frame_ms: None,
                    cycle: None,
                    idle_frame: None,
                    name: Some("ミナ".into()),
                }),
                Event::CharacterForms(CharacterFormsDecl {
                    catalog: "field/forms.json".into(),
                    assets: "chars/".into(),
                    weapon_assets: Some("weapons/".into()),
                }),
            ]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn share_armor_on_off_and_bad_value() {
        for (line, want) in [
            ("[フィールド設定 防具の共有=on]", Some(true)),
            ("[フィールド設定 防具の共有=off]", Some(false)),
        ] {
            let evs = events_of(&format!("{line}\n"));
            assert!(
                matches!(&evs[..], [Event::FieldSettings(d)] if d.share_armor == want),
                "{evs:?}"
            );
            assert!(take_test_warnings().is_empty());
            let doc = parse(&format!(
                "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## a: b\n\n{line}\n"
            ));
            assert!(crate::emitter::emit(&doc).contains(line));
        }
        assert!(events_of("[フィールド設定 防具の共有=yes]\n").is_empty());
        assert!(take_test_warnings()[0].contains("on/off"));
    }

    #[test]
    fn minimal_and_boundary_values_ok() {
        let evs = events_of(
            "[補助通行 条件=a]\n[補助通行 条件=a 濃さ=0 フェード=0]\n[補助通行 条件=a 濃さ=1]\n[フィールド設定 文字間隔=0]\n[フィールド設定 文字間隔=1000 刀の倍率=1 端の接触=body]\n[歩行絵 主人公 周期=2]\n[歩行絵 主人公 周期=0,1,2,0,1,2,0,1,2,0,1,2,0,1,2,0 停止=0]\n[人物の形態 目録=a.json 素材=c/]\n",
        );
        assert_eq!(evs.len(), 8, "{evs:?}");
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_values_warn_and_drop_only_that_line() {
        for (line, why, tag) in [
            ("[補助通行 除く=x]", "必須の 条件=", "[補助通行]"),
            ("[補助通行 条件=a,,b]", "フラグ名を ,", "[補助通行]"),
            ("[補助通行 条件=a, b]", "キー=値", "[補助通行]"),
            ("[補助通行 条件=a 除く=x,y]", "1つのフラグ名", "[補助通行]"),
            ("[補助通行 条件=a 速度倍率=0]", "0 より大きい", "[補助通行]"),
            ("[補助通行 条件=a 速度倍率=x]", "0 より大きい", "[補助通行]"),
            ("[補助通行 条件=a 濃さ=1.5]", "0〜1", "[補助通行]"),
            ("[補助通行 条件=a 濃さ=-0.1]", "0〜1", "[補助通行]"),
            ("[補助通行 条件=a 後ろ=0]", "0 より大きい", "[補助通行]"),
            ("[補助通行 条件=a フェード=-1]", "0 以上", "[補助通行]"),
            ("[補助通行 条件=a 条件=b]", "重複", "[補助通行]"),
            ("[補助通行 条件=a 幅=2]", "未知の指定", "[補助通行]"),
            ("[補助通行 条件=]", "値が空", "[補助通行]"),
            (
                "[フィールド設定 速度=0]",
                "0 より大きい",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 端のしきい値=-1]",
                "0 より大きい",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 端の接触=手]",
                "身体/足元",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 文字間隔=1001]",
                "0〜1000",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 文字間隔=-1]",
                "0〜1000",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 刀の倍率=0.9]",
                "1 以上",
                "[フィールド設定]",
            ),
            (
                "[フィールド設定 刀の倍率=inf]",
                "1 以上",
                "[フィールド設定]",
            ),
            ("[フィールド設定 幅=2]", "未知の指定", "[フィールド設定]"),
            ("[フィールド設定 速度]", "キー=値", "[フィールド設定]"),
            ("[歩行絵 NPC 人物=a]", "主人公/同行者", "[歩行絵]"),
            ("[歩行絵 人物=a]", "主人公/同行者", "[歩行絵]"),
            (
                "[歩行絵 主人公 名前=ミナ]",
                "同行者だけに書ける",
                "[歩行絵]",
            ),
            ("[歩行絵 主人公 高さ=0]", "0 より大きい", "[歩行絵]"),
            ("[歩行絵 主人公 コマ長=-5]", "0 より大きい", "[歩行絵]"),
            (
                "[歩行絵 主人公 周期=0,1,3]",
                "0〜2 の整数を 1〜16 個",
                "[歩行絵]",
            ),
            (
                "[歩行絵 主人公 周期=0,,1]",
                "0〜2 の整数を 1〜16 個",
                "[歩行絵]",
            ),
            (
                "[歩行絵 主人公 周期=a]",
                "0〜2 の整数を 1〜16 個",
                "[歩行絵]",
            ),
            (
                "[歩行絵 主人公 周期=0,1,2,0,1,2,0,1,2,0,1,2,0,1,2,0,1]",
                "0〜2 の整数を 1〜16 個",
                "[歩行絵]",
            ),
            ("[歩行絵 主人公 停止=3]", "0〜2 の整数", "[歩行絵]"),
            ("[歩行絵 主人公 停止=1.5]", "0〜2 の整数", "[歩行絵]"),
            ("[歩行絵 同行者 絵=mina]", "未知の指定", "[歩行絵]"),
            (
                "[人物の形態 素材=c/]",
                "必須の 目録= と 素材=",
                "[人物の形態]",
            ),
            (
                "[人物の形態 目録=a.json]",
                "必須の 目録= と 素材=",
                "[人物の形態]",
            ),
            (
                "[人物の形態 目録=a.json 素材=c/ 幅=2]",
                "未知の指定",
                "[人物の形態]",
            ),
        ] {
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目の")
                    && w[0].contains(tag)
                    && w[0].contains(why)
                    && w[0].contains(line)
                    && w[0].contains("ため読み捨てた"),
                "{line}: {w:?}"
            );
            assert!(
                evs.iter().all(|e| !matches!(
                    e,
                    Event::FieldAssist(_)
                        | Event::FieldSettings(_)
                        | Event::FieldWalkSprite(_)
                        | Event::CharacterForms(_)
                )),
                "{line}"
            );
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn empty_settings_and_sprite_warn() {
        for (line, tag) in [
            ("[フィールド設定 ]", "[フィールド設定]"),
            ("[歩行絵 主人公 ]", "[歩行絵]"),
            ("[歩行絵 主人公]", "[歩行絵]"),
        ] {
            let _ = events_of(&format!("{line}\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains(tag) && w[0].contains("指定が1つもないため"),
                "{w:?}"
            );
        }
    }

    #[test]
    fn malformed_lines_warn_instead_of_vanishing() {
        for (line, want) in [
            ("[補助通行]", "書式が違う"),
            ("[補助通行: 条件=a]", "書式が違う"),
            ("[フィールド設定]", "書式が違う"),
            ("[フィールド設定: 速度=1]", "書式が違う"),
            ("[歩行絵]", "書式が違う"),
            ("[人物の形態]", "書式が違う"),
            ("[人物の形態: 目録=a 素材=b]", "書式が違う"),
            ("[補助通行 条件=a", "閉じ括弧 ] がない"),
            ("[フィールド設定 速度=1", "閉じ括弧 ] がない"),
            ("[歩行絵 主人公 周期=0,1", "閉じ括弧 ] がない"),
            ("[人物の形態 目録=a 素材=b", "閉じ括弧 ] がない"),
        ] {
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目") && w[0].contains(want) && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn notations_in_event_warn_as_unsupported() {
        let evs = events_of(
            "[イベント e]\n[補助通行 条件=a]\n[フィールド設定 速度=1]\n[歩行絵 主人公 人物=a]\n[人物の形態 目録=a 素材=b]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => assert!(commands.is_empty()),
            other => panic!("{other:?}"),
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 4, "{w:?}");
        for (m, (n, head)) in w.iter().zip([
            (10, "補助通行"),
            (11, "フィールド設定"),
            (12, "歩行絵"),
            (13, "人物の形態"),
        ]) {
            assert!(
                m.contains(&format!("{n} 行目"))
                    && m.contains(&format!("[イベント] 内では未対応の記法 [{head}]")),
                "{w:?}"
            );
        }
    }

    #[test]
    fn party_keys_parse_emit_round_trip_and_absent_keys_are_not_emitted() {
        let body = "[パーティ p1]\n名前: ぼく\nHP: 10\nATK: 1\nDEF: 1\nAGI: 1\n人物: C001\n形態: elementary\n刀: blade_1\n[/パーティ]\n[パーティ p2]\n名前: きみ\nHP: 10\nATK: 1\nDEF: 1\nAGI: 1\n[/パーティ]\n";
        let _ = take_test_warnings();
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        assert!(
            emitted.contains("人物: C001\n形態: elementary\n刀: blade_1\n[/パーティ]\n"),
            "{emitted}"
        );
        assert_eq!(emitted.matches("人物:").count(), 1, "{emitted}");
        assert_eq!(emitted.matches("刀:").count(), 1, "{emitted}");
        let members: Vec<&PartyMemberDef> = doc1.chapters[0].scenes[0]
            .events
            .iter()
            .filter_map(|e| match e {
                Event::PartyMember(p) => Some(p),
                _ => None,
            })
            .collect();
        assert_eq!(members[0].character.as_deref(), Some("C001"));
        assert_eq!(members[0].form.as_deref(), Some("elementary"));
        assert_eq!(members[0].weapon.as_deref(), Some("blade_1"));
        assert_eq!(members[1].character, None);
        assert_eq!(members[1].weapon, None);
    }

    #[test]
    fn party_exp_table_and_growth_parse_and_round_trip() {
        let body = "[パーティ p1]\n名前: ぼく\nHP: 10\nATK: 1\nDEF: 1\nAGI: 1\n経験値表: 10, 30，70\n成長: hp+5, atk+1\n[/パーティ]\n[パーティ p2]\n名前: きみ\nHP: 10\nATK: 1\nDEF: 1\nAGI: 1\n[/パーティ]\n";
        let _ = take_test_warnings();
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        assert_eq!(emitted.matches("経験値表:").count(), 1, "{emitted}");
        assert_eq!(emitted.matches("成長:").count(), 1, "{emitted}");
        let members: Vec<&PartyMemberDef> = doc1.chapters[0].scenes[0]
            .events
            .iter()
            .filter_map(|e| match e {
                Event::PartyMember(p) => Some(p),
                _ => None,
            })
            .collect();
        assert_eq!(members[0].exp_table, Some(vec![10, 30, 70]));
        assert_eq!(members[0].growth.as_deref(), Some("hp+5, atk+1"));
        assert_eq!(members[1].exp_table, None);
        assert_eq!(members[1].growth, None);
    }

    /// [パーティ] を 1 人だけ書いた本文から、その人の定義と警告を取り出す (#206)
    fn exp_party(extra: &str) -> (PartyMemberDef, Vec<String>, String) {
        let body = format!(
            "[パーティ p1]\n名前: ぼく\nHP: 10\nATK: 1\nDEF: 1\nAGI: 1\n{extra}[/パーティ]\n"
        );
        let _ = take_test_warnings();
        let doc1 = parse(&format!("{HEAD}{body}"));
        let warnings = take_test_warnings();
        let emitted = emit(&doc1);
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "往復で変わった: {emitted}");
        let _ = take_test_warnings();
        let member = doc1.chapters[0].scenes[0]
            .events
            .iter()
            .find_map(|e| match e {
                Event::PartyMember(p) => Some(p.clone()),
                _ => None,
            })
            .expect("PartyMember");
        (member, warnings, emitted)
    }

    #[test]
    fn party_exp_table_drops_invalid_elements_with_warning() {
        // 非数・負数・小数・空要素: 整数でないものだけ警告して捨て、残りで表を作る（空要素は黙って捨てる）
        let (m, w, _) = exp_party("経験値表: 10, abc, -5, 1.5, , 30\n");
        assert_eq!(m.exp_table, Some(vec![10, 30]));
        assert_eq!(w.len(), 3, "{w:?}");
        assert!(w.iter().all(|x| x.contains("経験値表")), "{w:?}");
        assert!(w.iter().any(|x| x.contains("abc")));
        assert!(w.iter().any(|x| x.contains("-5")));
        assert!(w.iter().any(|x| x.contains("1.5")));
    }

    #[test]
    fn party_exp_table_all_invalid_or_empty_is_none() {
        let (m, w, emitted) = exp_party("経験値表: x, y\n");
        assert_eq!(m.exp_table, None);
        assert_eq!(w.len(), 2, "{w:?}");
        assert!(!emitted.contains("経験値表:"), "{emitted}");
        let (m, w, emitted) = exp_party("経験値表: \n");
        assert_eq!(m.exp_table, None);
        assert!(w.is_empty(), "{w:?}");
        assert!(!emitted.contains("経験値表:"), "{emitted}");
    }

    #[test]
    fn party_exp_table_keeps_descending_order_and_all_separators() {
        // 降順でも検査せずそのまま保つ（警告なし）。全角カンマ・読点・半角カンマ混在
        let (m, w, emitted) = exp_party("経験値表: 30，10、20, 5\n");
        assert_eq!(m.exp_table, Some(vec![30, 10, 20, 5]));
        assert!(w.is_empty(), "{w:?}");
        assert!(emitted.contains("経験値表: 30, 10, 20, 5"), "{emitted}");
    }

    #[test]
    fn party_exp_table_alias_and_multiline_concat() {
        let (m, w, _) = exp_party("経験値表: 10, 20\nexp_table: 30\n");
        assert_eq!(m.exp_table, Some(vec![10, 20, 30]));
        assert!(w.is_empty(), "{w:?}");
    }

    #[test]
    fn party_exp_table_only_and_growth_only_round_trip() {
        let (m, w, emitted) = exp_party("経験値表: 10, 30\n");
        assert_eq!(m.exp_table, Some(vec![10, 30]));
        assert_eq!(m.growth, None);
        assert!(w.is_empty(), "{w:?}");
        assert!(!emitted.contains("成長:"), "{emitted}");
        let (m, w, emitted) = exp_party("成長: hp+5\n");
        assert_eq!(m.exp_table, None);
        assert_eq!(m.growth.as_deref(), Some("hp+5"));
        assert!(w.is_empty(), "{w:?}");
        assert!(!emitted.contains("経験値表:"), "{emitted}");
        assert_eq!(emitted.matches("成長: hp+5").count(), 1, "{emitted}");
        // 空の成長は未指定
        let (m, _, emitted) = exp_party("成長: \n");
        assert_eq!(m.growth, None);
        assert!(!emitted.contains("成長:"), "{emitted}");
    }

    #[test]
    fn party_exp_table_huge_number_is_dropped_not_wrapped() {
        // u32 を超える値は捨てる（巻き戻って小さい値にならない）
        let (m, w, _) = exp_party("経験値表: 10, 99999999999\n");
        assert_eq!(m.exp_table, Some(vec![10]));
        assert_eq!(w.len(), 1, "{w:?}");
    }

    #[test]
    fn round_trip() {
        let body = "[補助通行 条件=買った,説得済 除く=説得中 幽霊=幽霊中 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]\n[フィールド設定 速度=260 端のしきい値=6 端の接触=足元 文字間隔=30 刀の倍率=2]\n[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]\n[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]\n[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]\n[人物の形態 目録=a.json 素材=c/]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        assert_eq!(emitted, emit(&doc2));
        for want in [
            "[補助通行 条件=買った,説得済 除く=説得中 幽霊=幽霊中 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]\n",
            "[フィールド設定 速度=260 端のしきい値=6 端の接触=足元 文字間隔=30 刀の倍率=2]\n",
            "[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]\n",
            "[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]\n",
            "[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]\n",
            "[人物の形態 目録=a.json 素材=c/]\n",
        ] {
            assert!(emitted.contains(want), "{want}: {emitted}");
        }
    }

    /// S2a・S2b で追加した警告の日本語 (#1104)。「…でないのため」「は path が」の空白欠けを直した。
    #[test]
    fn s2a_s2b_warning_grammar() {
        for line in [
            "[端 斜め 範囲=1..2 → a]",
            "[端 右 → a]",
            "[ワープ w → a @1,2 演出=ぼかし]",
            "[ワープ w → a]",
            "[揺れ: 縦=0]",
            "[揺れ: 周期=600]",
            "[窓の景色: s.webp]",
            "[窓の景色: s.webp, 速度=1, y=z]",
            "[窓の景色: ]",
            "[フィールドマップ 背景=a.webp]",
            "[フィールドマップ 背景=a.webp マスク=m.webp 幅=1]",
            "[フィールドマップ 背景=]",
            "[フィールド: ]",
            "[フィールド: a 向き=斜め]",
        ] {
            let _ = events_of(&format!("{line}\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                !w[0].contains("ないのため") && !w[0].contains("でないのため"),
                "{line}: {w:?}"
            );
            assert!(w[0].contains("ため読み捨てた"), "{line}: {w:?}");
        }
        let _ = events_of("[窓の景色: s.webp]\n");
        let w = take_test_warnings();
        assert!(
            w[0].contains("は必須の 速度= がないため読み捨てた"),
            "{w:?}"
        );
        let _ = events_of("[窓の景色: ]\n");
        let w = take_test_warnings();
        assert!(w[0].contains("は path がないため読み捨てた"), "{w:?}");
        let _ = events_of("[窓の景色: s.webp, 速度=1, y=z]\n");
        let w = take_test_warnings();
        assert!(w[0].contains("は y=z が数でないため読み捨てた"), "{w:?}");
        let _ = events_of("[フィールドマップ 背景=]\n");
        let w = take_test_warnings();
        assert!(w[0].contains("は背景= の値が空のため読み捨てた"), "{w:?}");
    }
}

/// 一枚絵フィールドのメニュー・操作画像・通貨名 N13〜N16 (#1108)。
#[cfg(test)]
mod field_menu_notation_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn events_of(body: &str) -> Vec<Event> {
        let _ = take_test_warnings();
        parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
            .events
            .clone()
    }

    fn is_menu_event(e: &Event) -> bool {
        matches!(
            e,
            Event::FieldMenu(_) | Event::FieldMenuItem(_) | Event::UiImages(_) | Event::Currency(_)
        )
    }

    #[test]
    fn parses_all_notations() {
        let evs = events_of(
            "[メニュー]\n[メニュー: どうぐ, まほう, セーブ, ロード, せってい]\n[メニュー: どうぐ, まほう, 文字消え=80, 枠=140, 文字出現=0]\n[メニュー: 枠=140]\n[メニュー項目 save ラベル=きろく 無効=true 理由=いまは使えない 時間制限=不可 時間制限の理由=急げ 中身=menu/save.json]\n[メニュー項目 item 時間制限=可]\n[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]\n[操作画像 倍率=0.5]\n[通貨名: 円]\n",
        );
        assert_eq!(
            evs,
            vec![
                Event::FieldMenu(FieldMenuData {
                    items: vec![],
                    transition: None
                }),
                Event::FieldMenu(FieldMenuData {
                    items: vec![
                        "どうぐ".into(),
                        "まほう".into(),
                        "セーブ".into(),
                        "ロード".into(),
                        "せってい".into()
                    ],
                    transition: None
                }),
                Event::FieldMenu(FieldMenuData {
                    items: vec!["どうぐ".into(), "まほう".into()],
                    transition: Some(FieldMenuTransition {
                        text_out_ms: Some(80),
                        slide_ms: Some(140),
                        text_in_ms: Some(0)
                    })
                }),
                Event::FieldMenu(FieldMenuData {
                    items: vec![],
                    transition: Some(FieldMenuTransition {
                        text_out_ms: None,
                        slide_ms: Some(140),
                        text_in_ms: None
                    })
                }),
                Event::FieldMenuItem(FieldMenuItemData {
                    id: "save".into(),
                    label: Some("きろく".into()),
                    disabled: Some(true),
                    reason: Some("いまは使えない".into()),
                    time_limit_allowed: Some(false),
                    time_limit_reason: Some("急げ".into()),
                    content: Some("menu/save.json".into()),
                }),
                Event::FieldMenuItem(FieldMenuItemData {
                    id: "item".into(),
                    label: None,
                    disabled: None,
                    reason: None,
                    time_limit_allowed: Some(true),
                    time_limit_reason: None,
                    content: None,
                }),
                Event::UiImages(UiImagesData {
                    hand: Some("hand.webp".into()),
                    select_mark: Some("cone.webp".into()),
                    scale: Some(2.0),
                }),
                Event::UiImages(UiImagesData {
                    hand: None,
                    select_mark: None,
                    scale: Some(0.5),
                }),
                Event::Currency("円".into()),
            ]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_values_warn_and_drop_only_that_line() {
        for (line, why, tag) in [
            (
                "[メニュー: ]",
                "項目も遷移の指定も書かれていない",
                "[メニュー:]",
            ),
            ("[メニュー: a,,b]", "空の項目がある", "[メニュー:]"),
            ("[メニュー: a,]", "空の項目がある", "[メニュー:]"),
            ("[メニュー: a b]", "空白を含む", "[メニュー:]"),
            ("[メニュー: a, 幅=1]", "未知の指定", "[メニュー:]"),
            ("[メニュー: 枠=-1]", "0 以上の整数(ms)", "[メニュー:]"),
            ("[メニュー: 枠=1.5]", "0 以上の整数(ms)", "[メニュー:]"),
            ("[メニュー: 枠=abc]", "0 以上の整数(ms)", "[メニュー:]"),
            ("[メニュー: 枠=]", "0 以上の整数(ms)", "[メニュー:]"),
            ("[メニュー: 枠=1, 枠=2]", "重複", "[メニュー:]"),
            ("[メニュー項目 =x]", "項目 ID がない", "[メニュー項目]"),
            ("[メニュー項目 id]", "指定が1つもない", "[メニュー項目]"),
            ("[メニュー項目 id ]", "指定が1つもない", "[メニュー項目]"),
            ("[メニュー項目 id ラベル]", "キー=値", "[メニュー項目]"),
            ("[メニュー項目 id ラベル=]", "値が空", "[メニュー項目]"),
            (
                "[メニュー項目 id ラベル=a ラベル=b]",
                "重複",
                "[メニュー項目]",
            ),
            ("[メニュー項目 id 無効=yes]", "true/false", "[メニュー項目]"),
            (
                "[メニュー項目 id 無効=True]",
                "true/false",
                "[メニュー項目]",
            ),
            (
                "[メニュー項目 id 時間制限=true]",
                "可/不可",
                "[メニュー項目]",
            ),
            ("[メニュー項目 id 種類=x]", "未知の指定", "[メニュー項目]"),
            ("[操作画像 倍率=0]", "0 より大きい", "[操作画像]"),
            ("[操作画像 倍率=-1]", "0 より大きい", "[操作画像]"),
            ("[操作画像 倍率=abc]", "0 より大きい", "[操作画像]"),
            ("[操作画像 手=]", "値が空", "[操作画像]"),
            ("[操作画像 色=x]", "未知の指定", "[操作画像]"),
            ("[操作画像 ]", "指定が1つもない", "[操作画像]"),
            ("[操作画像 手=a.webp 手=b.webp]", "重複", "[操作画像]"),
            ("[通貨名: ]", "通貨名が空の", "[通貨名:]"),
            ("[通貨名:]", "通貨名が空の", "[通貨名:]"),
        ] {
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目の")
                    && w[0].contains(tag)
                    && w[0].contains(why)
                    && w[0].contains(line)
                    && w[0].contains("ため読み捨てた"),
                "{line}: {w:?}"
            );
            assert!(
                !w[0].contains("ないのため") && !w[0].contains("でないのため"),
                "{line}: {w:?}"
            );
            assert!(evs.iter().all(|e| !is_menu_event(e)), "{line}");
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn stray_closing_bracket_in_value_warns_and_drops_line() {
        for (line, tag) in [
            ("[メニュー: a]]", "[メニュー:]"),
            ("[メニュー: a, b]c]", "[メニュー:]"),
            ("[メニュー項目 a 理由=b]c]", "[メニュー項目]"),
            ("[操作画像 手=a]b.webp]", "[操作画像]"),
            ("[通貨名: 円]]", "[通貨名:]"),
        ] {
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(
                w,
                vec![format!(
                    "[name-name-parser] warning: 9 行目の {tag} は値に ] を含むため読み捨てた: {line}"
                )],
                "{line}"
            );
            assert!(evs.iter().all(|e| !is_menu_event(e)), "{line}");
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn warning_text_is_fixed() {
        let _ = events_of("[メニュー項目 id 無効=yes]\n");
        let w = take_test_warnings();
        assert_eq!(
            w,
            vec![
                "[name-name-parser] warning: 9 行目の [メニュー項目] は無効=yes が true/false でないため読み捨てた: [メニュー項目 id 無効=yes]"
                    .to_string()
            ]
        );
        let _ = events_of("[通貨名: ]\n");
        let w = take_test_warnings();
        assert_eq!(
            w,
            vec![
                "[name-name-parser] warning: 9 行目の [通貨名:] は通貨名が空のため読み捨てた: [通貨名: ]"
                    .to_string()
            ]
        );
    }

    #[test]
    fn malformed_lines_warn_instead_of_vanishing() {
        for (line, want) in [
            ("[メニュー ]", "書式が違う"),
            ("[メニュー どうぐ]", "書式が違う"),
            ("[メニュー項目]", "書式が違う"),
            ("[メニュー項目: id 無効=true]", "書式が違う"),
            ("[操作画像]", "書式が違う"),
            ("[操作画像: 倍率=2]", "書式が違う"),
            ("[通貨名]", "書式が違う"),
            ("[通貨名 円]", "書式が違う"),
            ("[メニュー] 余分", "行末が ] でない"),
            ("[メニュー: a] // x", "行末が ] でない"),
            ("[メニュー項目 id 無効=true] x", "行末が ] でない"),
            ("[通貨名: 円] x", "行末が ] でない"),
            ("[メニュー: どうぐ", "閉じ括弧 ] がない"),
            ("[メニュー", "閉じ括弧 ] がない"),
            ("[メニュー項目 id 無効=true", "閉じ括弧 ] がない"),
            ("[操作画像 倍率=2", "閉じ括弧 ] がない"),
            ("[通貨名: 円", "閉じ括弧 ] がない"),
        ] {
            let evs = events_of(&format!("{line}\n**カコ**:\nこんにちは\n"));
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("9 行目") && w[0].contains(want) && w[0].contains(line),
                "{line}: {w:?}"
            );
            assert!(evs.iter().all(|e| !is_menu_event(e)), "{line}");
            assert!(
                evs.iter().any(|e| matches!(e, Event::Dialog { .. })),
                "{line}"
            );
        }
    }

    #[test]
    fn notations_in_event_warn_as_unsupported() {
        let evs = events_of(
            "[イベント e]\n[メニュー]\n[メニュー: どうぐ]\n[メニュー項目 id 無効=true]\n[操作画像 倍率=2]\n[通貨名: 円]\n[/イベント]\n",
        );
        match &evs[..] {
            [Event::RpgEvent { commands, .. }] => assert!(commands.is_empty()),
            other => panic!("{other:?}"),
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 5, "{w:?}");
        for (m, (n, head)) in w.iter().zip([
            (10, "メニュー"),
            (11, "メニュー"),
            (12, "メニュー項目"),
            (13, "操作画像"),
            (14, "通貨名"),
        ]) {
            assert!(
                m.contains(&format!("{n} 行目"))
                    && m.contains(&format!("[イベント] 内では未対応の記法 [{head}]")),
                "{w:?}"
            );
        }
    }

    #[test]
    fn round_trip() {
        let body = "[メニュー]\n[メニュー: どうぐ, まほう, セーブ]\n[メニュー: どうぐ, 文字消え=80, 枠=140, 文字出現=80]\n[メニュー: 枠=0]\n[メニュー項目 save ラベル=きろく 無効=true 理由=いまは使えない 時間制限=不可 時間制限の理由=急げ 中身=menu/save.json]\n[メニュー項目 item 時間制限=可]\n[メニュー項目 magic 無効=false]\n[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]\n[操作画像 倍率=0.5]\n[通貨名: 円]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        let _ = take_test_warnings();
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2, "{emitted}");
        assert!(take_test_warnings().is_empty());
        assert_eq!(emitted, emit(&doc2));
        for want in [
            "[メニュー]\n",
            "[メニュー: どうぐ, まほう, セーブ]\n",
            "[メニュー: どうぐ, 文字消え=80, 枠=140, 文字出現=80]\n",
            "[メニュー: 枠=0]\n",
            "[メニュー項目 save ラベル=きろく 無効=true 理由=いまは使えない 時間制限=不可 時間制限の理由=急げ 中身=menu/save.json]\n",
            "[メニュー項目 item 時間制限=可]\n",
            "[メニュー項目 magic 無効=false]\n",
            "[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]\n",
            "[操作画像 倍率=0.5]\n",
            "[通貨名: 円]\n",
        ] {
            assert!(emitted.contains(want), "{want}: {emitted}");
        }
    }

    #[test]
    fn emit_normalizes_attribute_order() {
        let doc = parse(&format!(
            "{HEAD}[メニュー: 文字出現=3, 枠=2, 文字消え=1, a]\n[メニュー項目 x 中身=p.json 時間制限=可 ラベル=l]\n[操作画像 倍率=3 選択マーク=c.webp 手=h.webp]\n"
        ));
        let emitted = emit(&doc);
        assert!(
            emitted.contains("[メニュー: a, 文字消え=1, 枠=2, 文字出現=3]\n"),
            "{emitted}"
        );
        assert!(
            emitted.contains("[メニュー項目 x ラベル=l 時間制限=可 中身=p.json]\n"),
            "{emitted}"
        );
        assert!(
            emitted.contains("[操作画像 手=h.webp 選択マーク=c.webp 倍率=3]\n"),
            "{emitted}"
        );
    }
}

/// #1111 S2e: アイテム・呪文のフィールドメニュー用キー（初期所持・説明・区分・フィールド使用・大切）。
#[cfg(test)]
mod master_menu_keys_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str =
        "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n## data: マスター\n\n";

    fn item(extra: &str) -> ItemDef {
        let doc = parse(&format!(
            "{HEAD}[アイテム やくそう]\n名前: やくそう\n種別: 回復\n{extra}[/アイテム]\n"
        ));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Item(it) => it.clone(),
            other => panic!("expected Item, got {other:?}"),
        }
    }

    fn spell(extra: &str) -> SpellDef {
        let doc = parse(&format!(
            "{HEAD}[呪文 ホイミ]\n名前: ホイミ\nMP: 3\n対象: 味方単体\n{extra}[/呪文]\n"
        ));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Spell(sp) => sp.clone(),
            other => panic!("expected Spell, got {other:?}"),
        }
    }

    #[test]
    fn unspecified_keys_leave_output_unchanged() {
        let _ = take_test_warnings();
        let body = "[アイテム やくそう]\n名前: やくそう\n種別: 回復\n価格: 8\n効果: heal 30\n[/アイテム]\n[呪文 ホイミ]\n名前: ホイミ\nMP: 3\n対象: 味方単体\n効果: heal 15..25\n[/呪文]\n";
        let doc = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc);
        assert!(emitted.ends_with(body), "{emitted}");
        assert!(take_test_warnings().is_empty());
        let json = serde_json::to_string(&doc).unwrap();
        for k in ["count", "description", "category", "fieldUse", "\"key\""] {
            assert!(!json.contains(k), "{k}: {json}");
        }
    }

    #[test]
    fn item_keys_parse_and_round_trip() {
        let _ = take_test_warnings();
        let body = "[アイテム やくそう]\n名前: やくそう\n種別: 回復\n価格: 8\n効果: heal 30\n初期所持: 3\n説明: HPを回復する。\n区分: 消耗品\nフィールド使用: 可\n大切: いいえ\n属性: fire\n[/アイテム]\n[アイテム かぎ]\n名前: かぎ\n種別: 鍵\n初期所持: 0\nフィールド使用: 不可\n大切: はい\n[/アイテム]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        assert!(emitted.ends_with(body), "{emitted}");
        let doc2 = parse(&emitted);
        assert_eq!(doc1, doc2);
        assert!(take_test_warnings().is_empty());
        let it = item(
            "初期所持: 3\n説明: せつめい: あり\n区分: なんでも\nフィールド使用: yes\n大切: はい\n",
        );
        assert_eq!(it.count, Some(3));
        assert_eq!(it.description.as_deref(), Some("せつめい: あり"));
        assert_eq!(it.category.as_deref(), Some("なんでも"));
        assert_eq!(it.field_use, Some(true));
        assert_eq!(it.key, Some(true));
        let json = serde_json::to_string(&it).unwrap();
        assert!(json.contains("\"fieldUse\":true") && json.contains("\"key\":true"));
        // 別名
        let it = item("count: 2\ndescription: d\ncategory: c\nfieldUse: false\nkey: false\n");
        assert_eq!(
            (it.count, it.field_use, it.key),
            (Some(2), Some(false), Some(false))
        );
    }

    #[test]
    fn spell_keys_parse_and_round_trip() {
        let _ = take_test_warnings();
        let body = "[呪文 ホイミ]\n名前: ホイミ\nMP: 3\n対象: 味方単体\n効果: heal 15..25\n説明: HPを回復する。\nフィールド使用: 可\n[/呪文]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        assert!(emitted.ends_with(body), "{emitted}");
        assert_eq!(doc1, parse(&emitted));
        assert!(take_test_warnings().is_empty());
        let sp = spell("説明: d\nフィールド使用: 不可\n");
        assert_eq!(sp.description.as_deref(), Some("d"));
        assert_eq!(sp.field_use, Some(false));
    }

    #[test]
    fn empty_values_are_unspecified_without_warning() {
        let _ = take_test_warnings();
        let it = item("初期所持:\n説明:\n区分:\nフィールド使用:\n大切:\n");
        assert_eq!(
            (it.count, it.description, it.category, it.field_use, it.key),
            (None, None, None, None, None)
        );
        let sp = spell("説明:\nフィールド使用:\n");
        assert_eq!((sp.description, sp.field_use), (None, None));
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn invalid_values_warn_and_fall_back() {
        let _ = take_test_warnings();
        for bad in ["-1", "１２", "1.5", "abc"] {
            assert_eq!(item(&format!("初期所持: {bad}\n")).count, None, "{bad}");
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 4, "{w:?}");
        assert_eq!(
            w[0],
            "[name-name-parser] warning: [アイテム やくそう] の 初期所持 `-1` は読めないため 未指定 にした（0 以上の整数）"
        );
        let it = item("フィールド使用: ほげ\n大切: ふが\n");
        assert_eq!((it.field_use, it.key), (None, Some(false)));
        let w = take_test_warnings();
        assert_eq!(
            w,
            vec![
                "[name-name-parser] warning: [アイテム やくそう] の フィールド使用 `ほげ` は読めないため 未指定 にした（可 / 不可）".to_string(),
                "[name-name-parser] warning: [アイテム やくそう] の 大切 `ふが` は読めないため いいえ にした（はい / いいえ）".to_string(),
            ]
        );
        assert_eq!(spell("フィールド使用: ほげ\n").field_use, None);
        let w = take_test_warnings();
        assert_eq!(
            w,
            vec!["[name-name-parser] warning: [呪文 ホイミ] の フィールド使用 `ほげ` は読めないため 未指定 にした（可 / 不可）".to_string()]
        );
    }
}

/// #1115 S2f: `[アイテム]` の売り物のキー（売り物・持ち主・基準額・解禁・画像・解禁前の文）。
#[cfg(test)]
mod master_gear_keys_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str =
        "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n## data: マスター\n\n";

    fn item(extra: &str) -> ItemDef {
        let doc = parse(&format!(
            "{HEAD}[アイテム katana]\n名前: 刀\n種別: 武器\n{extra}[/アイテム]\n"
        ));
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Item(it) => it.clone(),
            other => panic!("expected Item, got {other:?}"),
        }
    }

    #[test]
    fn unspecified_keys_leave_output_unchanged() {
        let _ = take_test_warnings();
        let body = "[アイテム やくそう]\n名前: やくそう\n種別: 回復\n価格: 8\n効果: heal 30\n[/アイテム]\n";
        let doc = parse(&format!("{HEAD}{body}"));
        assert!(emit(&doc).ends_with(body));
        assert!(take_test_warnings().is_empty());
        let json = serde_json::to_string(&doc).unwrap();
        for k in [
            "shopKind",
            "\"owner\"",
            "basePrice",
            "unlockFlag",
            "\"image\"",
            "lockedMessage",
        ] {
            assert!(!json.contains(k), "{k}: {json}");
        }
    }

    /// 決定値（刀の基準額 10,000 円・防具の固定 5,000 円）を含む例が parse -> emit -> parse で往復する。値の検査はしない。
    #[test]
    fn gear_keys_parse_and_round_trip_with_decided_values() {
        let _ = take_test_warnings();
        let body = "[アイテム kogarasu]\n名前: 小烏丸\n種別: 武器\n売り物: 刀\n持ち主: paco\n基準額: 10000\n画像: assets/blade/kogarasu.webp\n装備時: atk+5\nわざ: slash\n[/アイテム]\n[アイテム gi]\n名前: 胴着\n種別: 防具\n価格: 5000\n売り物: 防具\n解禁: shop_open\n画像: assets/armor/gi.webp\n解禁前の文: まだ買えません: 店が閉まっている\n[/アイテム]\n";
        let doc1 = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&doc1);
        assert!(emitted.ends_with(body), "{emitted}");
        assert_eq!(doc1, parse(&emitted));
        assert!(take_test_warnings().is_empty());
        let it = item("売り物: 刀\n持ち主: paco\n基準額: 10000\n解禁: f1\n画像: a/b.webp\n解禁前の文: せつ: めい\n");
        assert_eq!(it.shop_kind.as_deref(), Some("blade"));
        assert_eq!(it.owner.as_deref(), Some("paco"));
        assert_eq!(it.base_price, Some(10000));
        assert_eq!(it.unlock_flag.as_deref(), Some("f1"));
        assert_eq!(it.image.as_deref(), Some("a/b.webp"));
        assert_eq!(it.locked_message.as_deref(), Some("せつ: めい"));
        let json = serde_json::to_string(&it).unwrap();
        for k in [
            "\"shopKind\":\"blade\"",
            "\"basePrice\":10000",
            "\"unlockFlag\":\"f1\"",
            "\"lockedMessage\"",
        ] {
            assert!(json.contains(k), "{k}: {json}");
        }
        // 別名・防具
        let it = item("shop_kind: 防具\nowner: o\nbase_price: 0\nunlock_flag: u\nimage: i\nlocked_message: m\n");
        assert_eq!(it.shop_kind.as_deref(), Some("armor"));
        assert_eq!(it.base_price, Some(0));
    }

    #[test]
    fn empty_values_are_unspecified() {
        let _ = take_test_warnings();
        let it = item("売り物:\n基準額:\n解禁:\n画像:\n解禁前の文:\n");
        assert_eq!(
            (
                it.shop_kind,
                it.base_price,
                it.unlock_flag,
                it.image,
                it.locked_message
            ),
            (None, None, None, None, None)
        );
        assert!(take_test_warnings().is_empty());
        // 持ち主が空だけは警告する
        assert_eq!(item("持ち主:\n").owner, None);
        assert_eq!(
            take_test_warnings(),
            vec!["[name-name-parser] warning: [アイテム katana] の 持ち主 が空のため 未指定 にした（空白を含まない 1 語）".to_string()]
        );
    }

    #[test]
    fn invalid_values_warn_and_fall_back() {
        let _ = take_test_warnings();
        for bad in ["blade", "ARMOR"] {
            assert_eq!(item(&format!("売り物: {bad}\n")).shop_kind, None);
        }
        let w = take_test_warnings();
        assert_eq!(
            w,
            vec![
                "[name-name-parser] warning: [アイテム katana] の 売り物 `blade` は読めないため 未指定 にした（刀 / 防具）".to_string(),
                "[name-name-parser] warning: [アイテム katana] の 売り物 `ARMOR` は読めないため 未指定 にした（刀 / 防具）".to_string(),
            ]
        );
        assert_eq!(item("売り物: 槍\n").shop_kind, None);
        assert_eq!(
            take_test_warnings(),
            vec!["[name-name-parser] warning: [アイテム katana] の 売り物 `槍` は読めないため 未指定 にした（刀 / 防具）".to_string()]
        );
        for bad in ["-1", "１０００", "1.5", "abc", "99999999999"] {
            assert_eq!(item(&format!("基準額: {bad}\n")).base_price, None, "{bad}");
        }
        let w = take_test_warnings();
        assert_eq!(w.len(), 5, "{w:?}");
        assert_eq!(
            w[0],
            "[name-name-parser] warning: [アイテム katana] の 基準額 `-1` は読めないため 未指定 にした（0 以上の整数）"
        );
        let it = item("持ち主: a b\n解禁: x,y\n画像: a b.webp\n");
        assert_eq!((it.owner, it.unlock_flag, it.image), (None, None, None));
        assert_eq!(
            take_test_warnings(),
            vec![
                "[name-name-parser] warning: [アイテム katana] の 持ち主 `a b` は読めないため 未指定 にした（空白を含まない 1 語）".to_string(),
                "[name-name-parser] warning: [アイテム katana] の 解禁 `x,y` は読めないため 未指定 にした（空白を含まない 1 語）".to_string(),
                "[name-name-parser] warning: [アイテム katana] の 画像 `a b.webp` は読めないため 未指定 にした（空白と ] を含まない 1 語）".to_string(),
            ]
        );
        assert_eq!(item("持ち主: a,b\n").owner, None);
        assert_eq!(
            take_test_warnings(),
            vec!["[name-name-parser] warning: [アイテム katana] の 持ち主 `a,b` は読めないため 未指定 にした（空白を含まない 1 語）".to_string()]
        );
        assert_eq!(item("画像: a]b\n").image, None);
        let _ = take_test_warnings();
    }
}

/// #1072: 一枚絵フィールドの `[トリガー … 半径=N …]` と、イベント内 `[場面移動: 場面ID @x,y 向き=]`。
#[cfg(test)]
mod field_trigger_scene_move_tests {
    use super::*;
    use crate::emitter::emit;

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n";

    fn events_of(body: &str) -> Vec<Event> {
        let _ = take_test_warnings();
        parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
            .events
            .clone()
    }

    fn step_trigger(x: u32, y: u32, radius: Option<u32>, scene: &str, once: bool) -> Event {
        Event::RpgTrigger {
            x: Some(x),
            y: Some(y),
            auto: false,
            scene: scene.into(),
            once,
            radius,
        }
    }

    fn commands_of(body: &str) -> Vec<EventCommand> {
        match &events_of(body)[..] {
            [Event::RpgEvent { commands, .. }] => commands.clone(),
            other => panic!("{other:?}"),
        }
    }

    // ---- [買い物:] (#1085) ----

    #[test]
    fn shop_command_splits_ids_and_flushes_dialog() {
        let cmds = commands_of(
            "[イベント e]\n**店員**:\nいらっしゃい\n[買い物: potion, ether、 tent]\n[/イベント]\n",
        );
        assert!(matches!(&cmds[0], EventCommand::Dialog { .. }));
        assert_eq!(
            cmds[1],
            EventCommand::Shop {
                items: vec!["potion".into(), "ether".into(), "tent".into()],
            }
        );
    }

    #[test]
    fn shop_command_without_ids_is_dropped() {
        assert!(commands_of("[イベント e]\n[買い物: , ]\n[/イベント]\n").is_empty());
    }

    #[test]
    fn shop_command_round_trips() {
        let src = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n\n## map: m\n\n[イベント e]\n[買い物: potion, ether]\n[/イベント]\n";
        let out = crate::emitter::emit(&parse(src));
        assert!(out.contains("[買い物: potion, ether]\n"), "{out}");
    }

    // ---- [トリガー] の 半径= ----

    #[test]
    fn trigger_radius_is_parsed() {
        let evs = events_of("[トリガー @100,200 半径=48 scene=go]\n");
        assert_eq!(evs, vec![step_trigger(100, 200, Some(48), "go", false)]);
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn trigger_radius_omitted_is_none() {
        let evs = events_of("[トリガー @100,200 scene=go]\n");
        assert_eq!(evs, vec![step_trigger(100, 200, None, "go", false)]);
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn trigger_radius_one_is_accepted() {
        let evs = events_of("[トリガー @1,2 半径=1 scene=go]\n");
        assert_eq!(evs, vec![step_trigger(1, 2, Some(1), "go", false)]);
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn trigger_bad_radius_warns_once_and_drops_the_line() {
        for bad in ["0", "-5", "1.5", "", "abc"] {
            let line = format!("[トリガー @1,2 半径={bad} scene=go]");
            let evs = events_of(&format!("{line}\n[トリガー auto scene=next]\n"));
            // 不正な行だけ落ち、次の行は読む
            assert_eq!(
                evs,
                vec![Event::RpgTrigger {
                    x: None,
                    y: None,
                    auto: true,
                    scene: "next".into(),
                    once: false,
                    radius: None,
                }],
                "{bad:?}"
            );
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{bad:?}: {w:?}");
            assert!(
                w[0].contains("9 行目")
                    && w[0].contains("半径は 1 以上の整数")
                    && w[0].contains(&line),
                "{bad:?}: {w:?}"
            );
        }
    }

    #[test]
    fn trigger_radius_and_once_in_any_order() {
        let a = events_of("[トリガー @5,6 半径=20 scene=e once=true]\n");
        let b = events_of("[トリガー @5,6 once=true 半径=20 scene=e]\n");
        let c = events_of("[トリガー @5,6 scene=e once=true 半径=20]\n");
        let want = vec![step_trigger(5, 6, Some(20), "e", true)];
        assert_eq!(a, want);
        assert_eq!(b, want);
        assert_eq!(c, want);
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn trigger_auto_with_radius_keeps_auto_and_radius() {
        let evs = events_of("[トリガー auto 半径=30 scene=intro]\n");
        assert_eq!(
            evs,
            vec![Event::RpgTrigger {
                x: None,
                y: None,
                auto: true,
                scene: "intro".into(),
                once: false,
                radius: Some(30),
            }]
        );
        assert!(take_test_warnings().is_empty());
    }

    // ---- [場面移動:] ----

    #[test]
    fn scene_move_with_position_and_direction() {
        let cmds = commands_of("[イベント e]\n[場面移動: 本堂 @400,700 向き=上]\n[/イベント]\n");
        assert_eq!(
            cmds,
            vec![EventCommand::SceneMove {
                scene: "本堂".into(),
                x: Some(400),
                y: Some(700),
                direction: Some(Direction::Up),
            }]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn scene_move_scene_only() {
        let cmds = commands_of("[イベント e]\n[場面移動: 本堂]\n[/イベント]\n");
        assert_eq!(
            cmds,
            vec![EventCommand::SceneMove {
                scene: "本堂".into(),
                x: None,
                y: None,
                direction: None,
            }]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn scene_move_direction_only() {
        let cmds = commands_of("[イベント e]\n[場面移動: 本堂 向き=左]\n[/イベント]\n");
        assert_eq!(
            cmds,
            vec![EventCommand::SceneMove {
                scene: "本堂".into(),
                x: None,
                y: None,
                direction: Some(Direction::Left),
            }]
        );
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn scene_move_bad_values_warn_once_drop_the_line_and_keep_reading() {
        for line in [
            "[場面移動: ]",
            "[場面移動: @1,2]",
            "[場面移動: 本堂 @1]",
            "[場面移動: 本堂 @a,b]",
            "[場面移動: 本堂 向き=斜め]",
        ] {
            let cmds = commands_of(&format!("[イベント e]\n{line}\n[待機: 100]\n[/イベント]\n"));
            // 不正な行は捨て、後続の [待機:] は読む
            assert_eq!(cmds, vec![EventCommand::Wait { ms: 100 }], "{line}");
            let w = take_test_warnings();
            assert_eq!(w.len(), 1, "{line}: {w:?}");
            assert!(
                w[0].contains("10 行目の [場面移動:]") && w[0].contains(line),
                "{line}: {w:?}"
            );
        }
    }

    #[test]
    fn scene_move_outside_event_gets_dedicated_warning() {
        let _ = take_test_warnings();
        let doc = parse(&format!("{HEAD}[場面移動: 本堂]\n**カコ**:\nやあ\n"));
        let w = take_test_warnings();
        assert_eq!(w.len(), 1, "{w:?}");
        assert!(
            w[0].contains("9 行目")
                && w[0].contains("[イベント] ブロック内専用の [場面移動:] のため読み捨てた")
                && !w[0].contains("未知"),
            "{w:?}"
        );
        // 読み捨てても後続の会話は読む
        assert!(doc.chapters[0].scenes[0]
            .events
            .iter()
            .any(|e| matches!(e, Event::Dialog { .. })));
    }

    #[test]
    fn dialog_before_scene_move_is_committed_first() {
        let cmds = commands_of(
            "[イベント e]\n**カコ**:\nいってきます\n[場面移動: 本堂]\n[待機: 100]\n[/イベント]\n",
        );
        assert_eq!(cmds.len(), 3, "{cmds:?}");
        match &cmds[0] {
            EventCommand::Dialog { character, text } => {
                assert_eq!(character.as_deref(), Some("カコ"));
                assert_eq!(text, &vec!["いってきます".to_string()]);
            }
            other => panic!("{other:?}"),
        }
        assert!(matches!(cmds[1], EventCommand::SceneMove { .. }));
        assert_eq!(cmds[2], EventCommand::Wait { ms: 100 });
        assert!(take_test_warnings().is_empty());
    }

    #[test]
    fn narration_before_scene_move_is_committed_first() {
        let cmds = commands_of("[イベント e]\n> 夜になった。\n[場面移動: 本堂]\n[/イベント]\n");
        assert!(
            matches!(
                cmds.as_slice(),
                [
                    EventCommand::Narration { .. },
                    EventCommand::SceneMove { .. }
                ]
            ),
            "{cmds:?}"
        );
        assert!(take_test_warnings().is_empty());
    }

    // ---- emit / parse 往復 ----

    fn roundtrip_events(body: &str) -> (Vec<Event>, Vec<Event>) {
        let _ = take_test_warnings();
        let first = parse(&format!("{HEAD}{body}"));
        let emitted = emit(&first);
        let second = parse(&emitted);
        (
            first.chapters[0].scenes[0].events.clone(),
            second.chapters[0].scenes[0].events.clone(),
        )
    }

    #[test]
    fn scene_move_roundtrips_for_every_optional_combination() {
        for line in [
            "[場面移動: 本堂 @400,700 向き=上]",
            "[場面移動: 本堂 @400,700]",
            "[場面移動: 本堂 向き=右]",
            "[場面移動: 本堂]",
        ] {
            let (a, b) = roundtrip_events(&format!("[イベント e]\n{line}\n[/イベント]\n"));
            assert_eq!(a, b, "{line}");
            assert!(take_test_warnings().is_empty(), "{line}");
        }
    }

    #[test]
    fn scene_move_emit_writes_the_notation_back() {
        let _ = take_test_warnings();
        let doc = parse(&format!(
            "{HEAD}[イベント e]\n[場面移動: 本堂 @400,700 向き=上]\n[/イベント]\n"
        ));
        assert!(emit(&doc).contains("[場面移動: 本堂 @400,700 向き=上]"));
    }

    #[test]
    fn trigger_with_radius_roundtrips() {
        for line in [
            "[トリガー @100,200 半径=48 scene=go]",
            "[トリガー @100,200 半径=48 scene=go once=true]",
            "[トリガー @100,200 scene=go]",
            "[トリガー auto scene=intro once=true]",
            "[トリガー auto 半径=30 scene=intro]",
        ] {
            let (a, b) = roundtrip_events(&format!("{line}\n"));
            assert_eq!(a.len(), 1, "{line}");
            assert_eq!(a, b, "{line}");
            assert!(take_test_warnings().is_empty(), "{line}");
        }
    }

    #[test]
    fn trigger_radius_is_written_by_emit_and_omitted_when_absent() {
        let _ = take_test_warnings();
        let with = emit(&parse(&format!(
            "{HEAD}[トリガー @100,200 半径=48 scene=go]\n"
        )));
        assert!(
            with.contains("[トリガー @100,200 半径=48 scene=go]"),
            "{with}"
        );
        let without = emit(&parse(&format!("{HEAD}[トリガー @100,200 scene=go]\n")));
        assert!(
            without.contains("[トリガー @100,200 scene=go]"),
            "{without}"
        );
        assert!(!without.contains("半径"), "{without}");
    }
}

/// #1269: `[イベント]` 内の仲間の命令。
#[cfg(test)]
mod party_tests {
    use crate::models::{Direction, Event, EventCommand, PartyPosition};

    const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n\n## s: s\n\n";

    fn commands_of(body: &str) -> Vec<EventCommand> {
        let doc = super::parse(&format!("{HEAD}{body}"));
        for ev in &doc.chapters[0].scenes[0].events {
            if let Event::RpgEvent { commands, .. } = ev {
                return commands.clone();
            }
        }
        panic!("no event");
    }

    fn member(
        name: &str,
        x: u32,
        y: u32,
        speed: u32,
        direction: Option<Direction>,
    ) -> PartyPosition {
        PartyPosition {
            name: name.to_string(),
            x,
            y,
            speed,
            direction,
        }
    }

    #[test]
    fn party_commands_parse_and_flush_dialog() {
        let cmds = commands_of(
            "[イベント e]\n[仲間移動: ミナ → @600,420 向き=右、タオ → @700,420 速度=2 / レン → @1,2]\n**ミナ**:\nほら\n[仲間配置: ミナ → @5,6]\n[仲間合流]\n[/イベント]\n",
        );
        assert_eq!(
            cmds,
            vec![
                EventCommand::PartyMove {
                    members: vec![
                        member("ミナ", 600, 420, 3, Some(Direction::Right)),
                        member("タオ", 700, 420, 2, None),
                        member("レン", 1, 2, 3, None),
                    ]
                },
                EventCommand::Dialog {
                    character: Some("ミナ".to_string()),
                    text: vec!["ほら".to_string()]
                },
                EventCommand::PartyPlace {
                    members: vec![member("ミナ", 5, 6, 3, None)]
                },
                EventCommand::PartyMerge,
            ]
        );
    }

    #[test]
    fn broken_party_entries_are_dropped() {
        let cmds = commands_of(
            "[イベント e]\n[仲間移動: ミナ @1,2、タオ → @3,4]\n[仲間移動: ]\n[仲間配置: レン → 5,6]\n[/イベント]\n",
        );
        assert_eq!(
            cmds,
            vec![EventCommand::PartyMove {
                members: vec![member("タオ", 3, 4, 3, None)]
            }]
        );
    }

    #[test]
    fn party_commands_roundtrip() {
        let src = format!(
            "{HEAD}[イベント e]\n[仲間移動: ミナ → @600,420 速度=3 向き=右、タオ → @700,420 速度=2]\n[仲間配置: レン → @1,2 向き=上]\n[仲間合流]\n[/イベント]\n"
        );
        let doc = super::parse(&src);
        let out = crate::emitter::emit(&doc);
        assert!(
            out.contains("[仲間移動: ミナ → @600,420 速度=3 向き=右、タオ → @700,420 速度=2]"),
            "{out}"
        );
        assert!(out.contains("[仲間配置: レン → @1,2 向き=上]"), "{out}");
        assert!(out.contains("[仲間合流]"), "{out}");
        assert_eq!(super::parse(&out), doc);
    }

    #[test]
    fn party_commands_outside_event_do_not_become_text() {
        let doc = super::parse(&format!(
            "{HEAD}[仲間移動: ミナ → @1,2]\n[仲間配置: ミナ → @1,2]\n[仲間合流]\n"
        ));
        assert!(doc.chapters[0].scenes[0].events.is_empty());
    }

    #[test]
    fn party_place_speed_survives_round_trip() {
        let body = "[イベント e]\n[仲間配置: ミナ → @5,6 速度=2、タオ → @7,8]\n[/イベント]\n";
        let doc = super::parse(&format!("{HEAD}{body}"));
        let out = crate::emitter::emit(&doc);
        assert_eq!(
            super::parse(&out).chapters[0].scenes[0].events,
            doc.chapters[0].scenes[0].events,
            "{out}"
        );
        assert!(
            out.contains("[仲間配置: ミナ → @5,6 速度=2、タオ → @7,8]"),
            "{out}"
        );
    }
}
