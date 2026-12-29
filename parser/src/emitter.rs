use crate::models::*;
use crate::parser::npc_base_slug;
use std::fmt::Write as _;

/// Emit a Document back to Markdown format.
pub fn emit(doc: &Document) -> String {
    let mut out = String::new();

    for chapter in &doc.chapters {
        // YAML front matter
        out.push_str("---\n");
        out.push_str(&format!("engine: {}\n", doc.engine));
        // Emit aspect_ratio only when non-default
        if doc.aspect_ratio != "16:9" {
            out.push_str(&format!("aspect_ratio: \"{}\"\n", doc.aspect_ratio));
        }
        // Emit choice_style only when present (#146)
        if let Some(ref style) = doc.choice_style {
            out.push_str(&format!("choice_style: \"{style}\"\n"));
        }
        // Emit font_family only when present (#147)。
        // CSS の font-family 文字列はカンマや空白を含み得るので必ず double-quote で包む。
        // family 名に `"` が含まれる場合は emit 時に取り除く（unquote が escape を解釈しないため
        // round-trip で壊れるのを防ぐ）。実用上 `"` を含む family 名は無いので影響なし (#147 R1 N2)。
        if let Some(ref family) = doc.font_family {
            let sanitized = family.replace('"', "");
            out.push_str(&format!("font_family: \"{sanitized}\"\n"));
        }
        // Emit font_size only when present (#283 補遺)。数値なので quote 不要。
        if let Some(size) = doc.font_size {
            out.push_str(&format!("font_size: {size}\n"));
        }
        // Emit dialog_style only when present (#283)。adv / novel の対等 2 択で
        // 「正規デフォルト」を持たないため、aspect_ratio のような「非デフォルト時のみ」では
        // なく choice_style と同じ「Some のときだけ出す」流儀にする（明示指定をそのまま保持）。
        if let Some(ref style) = doc.dialog_style {
            out.push_str(&format!("dialog_style: \"{style}\"\n"));
        }
        // Emit raycast_palette only when present (#1287)。dialog_style と同じく
        // Some のときだけ出す流儀（明示指定をそのまま保持）。
        if let Some(ref palette) = doc.raycast_palette {
            out.push_str(&format!("raycast_palette: \"{palette}\"\n"));
        }
        // Emit protagonist only when present (#286)。dialog_style と同じく Some のときだけ出す。
        // 話者名はカンマや空白を含み得るので double-quote で包む（font_family と同方針）。
        if let Some(ref name) = doc.protagonist {
            let sanitized = name.replace('"', "");
            out.push_str(&format!("protagonist: \"{sanitized}\"\n"));
        }
        // Emit character_y_ratio only when present (#308)。数値なので quote 不要（font_size と同じ）。
        if let Some(ratio) = doc.character_y_ratio {
            out.push_str(&format!("character_y_ratio: {ratio}\n"));
        }
        // Emit character_height_ratio only when present (#360)。数値なので quote 不要（character_y_ratio と同じ）。
        if let Some(ratio) = doc.character_height_ratio {
            out.push_str(&format!("character_height_ratio: {ratio}\n"));
        }
        // Emit character_height_ratios only when non-empty (#364)。expressions= と同じく
        // キーでソートして決定的な出力にする（保存のたびに diff が出るのを防ぐ）。
        if !doc.character_height_ratios.is_empty() {
            let mut pairs: Vec<_> = doc.character_height_ratios.iter().collect();
            pairs.sort_by_key(|(k, _)| k.as_str());
            let joined = pairs
                .iter()
                .map(|(k, v)| format!("{k}:{v}"))
                .collect::<Vec<_>>()
                .join(",");
            out.push_str(&format!("character_height_ratios: {joined}\n"));
        }
        // Emit character_scale only when present (#378)。元絵基準スケール。数値なので quote 不要。
        if let Some(scale) = doc.character_scale {
            out.push_str(&format!("character_scale: {scale}\n"));
        }
        if let Some(ms) = doc.character_fade_ms {
            out.push_str(&format!("character_fade_ms: {ms}\n"));
        }
        // Emit character_move_ms only when present (#684)。character_fade_ms と同じ流儀（数値・quote 不要）。
        if let Some(ms) = doc.character_move_ms {
            out.push_str(&format!("character_move_ms: {ms}\n"));
        }
        // Emit background_fade_ms only when present。character_fade_ms と同じ流儀（数値・quote 不要）。
        if let Some(ms) = doc.background_fade_ms {
            out.push_str(&format!("background_fade_ms: {ms}\n"));
        }
        if let Some(ms) = doc.event_image_fade_ms {
            out.push_str(&format!("event_image_fade_ms: {ms}\n"));
        }
        // Emit event_image_transition only when non-default (#599)。back/transition の kv 省略と
        // 同じ流儀（既定 Fade は後方互換の暗黙値なので出さない、pixelate のときだけ明示する）。
        if doc.event_image_transition == EventImageTransition::Pixelate {
            out.push_str("event_image_transition: \"pixelate\"\n");
        }
        // Emit background_color only when present (#409)。下地ベタの既定色。#rrggbb 前提だが
        // font_family と同じく double-quote で包んで round-trip を安定させる（`"` は除去）。
        if let Some(ref color) = doc.background_color {
            let sanitized = color.replace('"', "");
            out.push_str(&format!("background_color: \"{sanitized}\"\n"));
        }
        // Emit skip_enabled / debug_enabled only when present (#310)。bool なので Some のときだけ
        // `true` / `false` を素で出す（None は省略＝runtime 既定にフォールバック）。
        if let Some(enabled) = doc.skip_enabled {
            out.push_str(&format!("skip_enabled: {enabled}\n"));
        }
        if let Some(enabled) = doc.debug_enabled {
            out.push_str(&format!("debug_enabled: {enabled}\n"));
        }
        // Emit speaker_nudge only when present (#382)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(enabled) = doc.speaker_nudge {
            out.push_str(&format!("speaker_nudge: {enabled}\n"));
        }
        // Emit auto_play only when present (#436)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.auto_play {
            out.push_str(&format!("auto_play: {v}\n"));
        }
        // Emit seekbar_color only when present (#440)。background_color と同じく double-quote で
        // 包んで round-trip を安定させる（`"` は除去）。#rrggbb 前提だが色解決は runtime 側。
        if let Some(ref color) = doc.seekbar_color {
            let sanitized = color.replace('"', "");
            out.push_str(&format!("seekbar_color: \"{sanitized}\"\n"));
        }
        // Emit fullscreen_toggle / fullscreen_toggle_color only when present (#1246)。
        if let Some(v) = doc.fullscreen_toggle {
            out.push_str(&format!("fullscreen_toggle: {v}\n"));
        }
        if let Some(ref color) = doc.fullscreen_toggle_color {
            let sanitized = color.replace('"', "");
            out.push_str(&format!("fullscreen_toggle_color: \"{sanitized}\"\n"));
        }
        // Emit split_layout only when present (#442)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.split_layout {
            out.push_str(&format!("split_layout: {v}\n"));
        }
        // Emit sentence_per_page only when present (#448)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.sentence_per_page {
            out.push_str(&format!("sentence_per_page: {v}\n"));
        }
        // Emit pixel_art only when present (#466)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.pixel_art {
            out.push_str(&format!("pixel_art: {v}\n"));
        }
        // Emit header only when present (#519)。dialog_style と同じく文字列 enum で
        // 「Some のときだけ出す」流儀（明示指定をそのまま保持）。
        if let Some(ref h) = doc.header {
            out.push_str(&format!("header: \"{h}\"\n"));
        }
        // Emit fullscreen_image only when present (#530)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.fullscreen_image {
            out.push_str(&format!("fullscreen_image: {v}\n"));
        }
        // Emit telop_reserve only when present (#674)。skip_enabled / debug_enabled と同じ流儀。
        if let Some(v) = doc.telop_reserve {
            out.push_str(&format!("telop_reserve: {v}\n"));
        }
        // Emit battle_layout / battle_background only when present (#736)。header と同じ流儀で
        // double-quote で包む。値内の `"` は background_color と同じく除去して出力を壊さない
        // （battle_background はパス、battle_layout は enum 値で、どちらも `"` を含む正当値がない）。
        if let Some(ref v) = doc.battle_layout {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_layout: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_background {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_background: \"{sanitized}\"\n"));
        }
        // sprite_style (#737)。battle_layout と同じ流儀で `"` を除去して double-quote で包む
        if let Some(ref v) = doc.sprite_style {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("sprite_style: \"{sanitized}\"\n"));
        }
        // sprite_style_base_back_edge (#1187)。同じ流儀
        if let Some(ref v) = doc.sprite_style_base_back_edge {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("sprite_style_base_back_edge: \"{sanitized}\"\n"));
        }
        // window_style (#744)。sprite_style と同じ流儀
        if let Some(ref v) = doc.window_style {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("window_style: \"{sanitized}\"\n"));
        }
        // battle_background_tone (#753)。window_style と同じ流儀
        if let Some(ref v) = doc.battle_background_tone {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_background_tone: \"{sanitized}\"\n"));
        }
        // battle_background_dof (#753)。同じ流儀
        if let Some(ref v) = doc.battle_background_dof {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_background_dof: \"{sanitized}\"\n"));
        }
        // battle_log_typewriter (#755)。同じ流儀
        if let Some(ref v) = doc.battle_log_typewriter {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_log_typewriter: \"{sanitized}\"\n"));
        }
        // battle_presentation (#745)。同じ流儀
        if let Some(ref v) = doc.battle_presentation {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_presentation: \"{sanitized}\"\n"));
        }
        // field_emotions (#943)。同じ流儀
        if let Some(ref v) = doc.field_emotions {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("field_emotions: \"{sanitized}\"\n"));
        }
        // battle_effects (#941)。同じ流儀
        if let Some(ref v) = doc.battle_effects {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_effects: \"{sanitized}\"\n"));
        }
        // battle_horizon / battle_perspective / battle_foreground (#747)。同じ流儀
        if let Some(ref v) = doc.battle_horizon {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_horizon: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_perspective {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_perspective: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_foreground {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_foreground: \"{sanitized}\"\n"));
        }
        // battle_atb / battle_atb_mode (#205)。同じ流儀
        if let Some(ref v) = doc.battle_atb {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_atb: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_atb_mode {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_atb_mode: \"{sanitized}\"\n"));
        }
        // battle_command_layout / battle_command_labels (#204)。同じ流儀
        if let Some(ref v) = doc.battle_command_layout {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_command_layout: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_command_labels {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_command_labels: \"{sanitized}\"\n"));
        }
        // battle_commands (#873)。同じ流儀
        if let Some(ref v) = doc.battle_commands {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_commands: \"{sanitized}\"\n"));
        }
        // battle_transition (#830)。同じ流儀
        if let Some(ref v) = doc.battle_transition {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_transition: \"{sanitized}\"\n"));
        }
        // battle_motion (#956)。同じ流儀
        if let Some(ref v) = doc.battle_motion {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_motion: \"{sanitized}\"\n"));
        }
        // battle_enemy_list (#954)。同じ流儀
        if let Some(ref v) = doc.battle_enemy_list {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_enemy_list: \"{sanitized}\"\n"));
        }
        // battle_enemy_grid / battle_enemy_window_overlap (#839)。同じ流儀
        if let Some(ref v) = doc.battle_enemy_grid {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_enemy_grid: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_enemy_window_overlap {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_enemy_window_overlap: \"{sanitized}\"\n"));
        }
        // field_menu_use_message (#1185)。同じ流儀
        if let Some(ref v) = doc.field_menu_use_message {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("field_menu_use_message: \"{sanitized}\"\n"));
        }
        // field_menu_status_layout (#1191)。同じ流儀
        if let Some(ref v) = doc.field_menu_status_layout {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("field_menu_status_layout: \"{sanitized}\"\n"));
        }
        // field_menu_exp (#1186)。同じ流儀
        if let Some(ref v) = doc.field_menu_exp {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("field_menu_exp: \"{sanitized}\"\n"));
        }
        // battle_enemy_grid_align (#1178)。同じ流儀
        if let Some(ref v) = doc.battle_enemy_grid_align {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_enemy_grid_align: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_enemy_grid_extent {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_enemy_grid_extent: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_enemy_window_overlap_bottom {
            let sanitized = v.replace('"', "");
            out.push_str(&format!(
                "battle_enemy_window_overlap_bottom: \"{sanitized}\"\n"
            ));
        }
        if let Some(ref v) = doc.dialog_font_size {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("dialog_font_size: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.dialog_window_height {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("dialog_window_height: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.dialog_name_style {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("dialog_name_style: \"{sanitized}\"\n"));
        }
        if let Some(ref v) = doc.battle_party_layout {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_party_layout: \"{sanitized}\"\n"));
        }
        // battle_text_overflow (#1183)。同じ流儀
        if let Some(ref v) = doc.battle_text_overflow {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_text_overflow: \"{sanitized}\"\n"));
        }
        // trace (#1197)。同じ流儀
        if let Some(ref v) = doc.trace {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("trace: \"{sanitized}\"\n"));
        }
        // battle_atb_switch (#1195)。同じ流儀
        if let Some(ref v) = doc.battle_atb_switch {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_atb_switch: \"{sanitized}\"\n"));
        }
        // battle_target_cursor (#1189)。同じ流儀
        if let Some(ref v) = doc.battle_target_cursor {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_target_cursor: \"{sanitized}\"\n"));
        }
        // battle_weak_threshold (#1194)。同じ流儀
        if let Some(ref v) = doc.battle_weak_threshold {
            let sanitized = v.replace('"', "");
            out.push_str(&format!("battle_weak_threshold: \"{sanitized}\"\n"));
        }
        out.push_str(&format!("chapter: {}\n", chapter.number));
        out.push_str(&format!("title: \"{}\"\n", chapter.title));
        // Emit `hidden` only when true; it's a boolean flag and the default (false) is silent.
        if chapter.hidden {
            out.push_str("hidden: true\n");
        }
        if let Some(ref bgm) = chapter.default_bgm {
            out.push_str(&format!("default_bgm: {bgm}\n"));
        }
        out.push_str("---\n");

        for scene in &chapter.scenes {
            out.push('\n');
            let view_suffix = match scene.view {
                SceneView::Raycast => " [view=raycast]",
                SceneView::TopDown => "",
            };
            out.push_str(&format!(
                "## {}: {}{}\n",
                scene.id, scene.title, view_suffix
            ));
            out.push('\n');

            emit_events(&mut out, &scene.events, doc.event_image_transition);
        }
    }

    // Remove trailing newlines, then add exactly one
    let trimmed = out.trim_end().to_string();
    trimmed + "\n"
}

/// 台詞本文の行頭が構文記号 (`**` `[` `## ` `> ` `>` 単独 `---`) か `\` のとき、行頭に `\` を
/// 1 つ前置する (#973)。parser の `unescape_body_line` が 1 つ剥がして生の本文に戻す。
/// parser は行を `trim()`（半角・全角空白・タブ）してから判定するので、危険判定も `trim()` 後の
/// 文字列で行う。危険な行は前後の空白も落として `\` + trim 後の本文で出す（parser が落とす分を
/// 先に落とすことで、消えない・別構文に化けない・emit が冪等になる）。
/// 対象外の本文は 1 バイトも変えない。
fn escape_body_line(line: &str) -> std::borrow::Cow<'_, str> {
    let t = line.trim();
    let dangerous = t.starts_with("**")
        || t.starts_with('[')
        || t.starts_with("## ")
        || t.starts_with("> ")
        || t == ">"
        || t == "---"
        || t.starts_with('\\');
    if dangerous {
        std::borrow::Cow::Owned(format!("\\{t}"))
    } else {
        std::borrow::Cow::Borrowed(line)
    }
}

fn emit_choice(out: &mut String, options: &[ChoiceOption], columns: Option<u32>) {
    // 列数指定 (#508) があるときだけ `[選択: 列=N]`、無指定時は従来どおり `[選択]`。
    match columns {
        Some(n) => out.push_str(&format!("[選択: 列={n}]\n")),
        None => out.push_str("[選択]\n"),
    }
    for opt in options {
        // 条件付きロック (#591) と完了(クリア済み)視覚状態 (#594、#596でキーワード改名)。
        // それぞれ `Some` のときだけ末尾に `[条件: flag]`/`[完了: flag]` を付ける。両方指定時は
        // `[条件:]` → `[完了:]` の順で併記する（parser 側は順序を問わず両方読める）。
        let mut suffix = String::new();
        if let Some(flag) = &opt.condition {
            suffix.push_str(&format!(" [条件: {flag}]"));
        }
        if let Some(flag) = &opt.cleared {
            suffix.push_str(&format!(" [完了: {flag}]"));
        }
        out.push_str(&format!("- {} → {}{suffix}\n", opt.text, opt.jump));
    }
    out.push_str("[/選択]\n");
}

fn emit_flag(out: &mut String, name: &str, value: &FlagValue) {
    let val_str = match value {
        FlagValue::Bool(b) => b.to_string(),
        FlagValue::String(s) => format!("\"{s}\""),
        FlagValue::Number(n) => format_number(*n),
    };
    out.push_str(&format!("[フラグ: {name} = {val_str}]\n"));
}

/// `[イベント]` の中身を書き出す。`[条件:]` の中は再帰する。
fn emit_event_commands(out: &mut String, commands: &[EventCommand]) {
    for (i, cmd) in commands.iter().enumerate() {
        match cmd {
            EventCommand::Flag { name, value } => emit_flag(out, name, value),
            EventCommand::Condition {
                flag,
                commands: inner,
            } => {
                out.push_str(&format!("[条件: {flag}]\n"));
                emit_event_commands(out, inner);
                out.push_str("[/条件]\n");
            }
            EventCommand::Jump { target } => {
                out.push_str(&format!("[ジャンプ: {target}]\n"));
            }
            EventCommand::Choice { options, columns } => emit_choice(out, options, *columns),
            EventCommand::NpcMove {
                npc,
                x,
                y,
                speed,
                direction,
            } => {
                let dir_part = match direction {
                    Some(d) => format!(" 向き={}", direction_ja(*d)),
                    None => String::new(),
                };
                out.push_str(&format!(
                    "[NPC移動: {npc} → @{x},{y} 速度={speed}{dir_part}]\n"
                ));
            }
            EventCommand::Wait { ms } => {
                out.push_str(&format!("[待機: {ms}]\n"));
            }
            EventCommand::PartyMove { members } => {
                out.push_str(&format!("[仲間移動: {}]\n", party_list(members, true)));
            }
            EventCommand::PartyPlace { members } => {
                out.push_str(&format!("[仲間配置: {}]\n", party_list(members, false)));
            }
            EventCommand::PartyMerge => {
                out.push_str("[仲間合流]\n");
            }
            // 話者のない台詞は素の行で書くと直前の話者に付くので、地の文で書く (#1298)
            EventCommand::Dialog {
                character: None,
                text,
            }
            | EventCommand::Narration { text } => {
                // 地の文が続くときは空行で区切る（詰めると1つにまとまる）
                if i > 0
                    && matches!(
                        commands[i - 1],
                        EventCommand::Narration { .. }
                            | EventCommand::Dialog {
                                character: None,
                                ..
                            }
                    )
                {
                    out.push('\n');
                }
                for line in text {
                    out.push_str(&format!("> {line}\n"));
                }
            }
            EventCommand::Dialog {
                character: Some(ch),
                text,
            } => {
                out.push_str(&format!("**{ch}**:\n"));
                for line in text {
                    out.push_str(line);
                    out.push('\n');
                }
            }
            EventCommand::Battle { id } => {
                out.push_str(&format!("[戦闘: {id}]\n"));
            }
            EventCommand::Shop { items } => {
                out.push_str(&format!("[買い物: {}]\n", items.join(", ")));
            }
            EventCommand::Emotion {
                target,
                kind,
                duration_ms,
            } => {
                let kv = match duration_ms {
                    Some(n) => format!(", 持続={n}"),
                    None => String::new(),
                };
                out.push_str(&format!("[感情: {target}, {kind}{kv}]\n"));
            }
            EventCommand::FieldEnd => {
                out.push_str("[フィールド終了]\n");
            }
            EventCommand::Warp { id } => {
                out.push_str(&format!("[ワープ: {id}]\n"));
            }
            EventCommand::SceneMove {
                scene,
                x,
                y,
                direction,
            } => {
                let mut line = format!("[場面移動: {scene}");
                if let (Some(px), Some(py)) = (x, y) {
                    line.push_str(&format!(" @{px},{py}"));
                }
                if let Some(d) = direction {
                    line.push_str(&format!(" 向き={}", direction_ja(*d)));
                }
                line.push_str("]\n");
                out.push_str(&line);
            }
        }
    }
}

/// `default_transition` は frontmatter `event_image_transition`（#599）の実効デフォルト。
/// `Event::EventImage.transition` がこれと一致する場合は `遷移=` kv を省略する（round-trip 安定。
/// 既定 Fade のプロジェクトでは従来どおり `遷移=pixelate` のときだけ出力し、既定 Pixelate の
/// プロジェクトでは逆に `遷移=fade` のときだけ出力する）。
fn emit_events(out: &mut String, events: &[Event], default_transition: EventImageTransition) {
    let mut prev_was_dialog_or_text = false;

    for (i, event) in events.iter().enumerate() {
        match event {
            Event::Dialog {
                character,
                expression,
                position,
                text,
                voice_path,
                font_family,
                bubble_style,
                fit,
                depth,
            } => {
                // Add blank line before dialog if previous was also dialog (new speech block)
                if prev_was_dialog_or_text && i > 0 {
                    out.push('\n');
                }

                // Emit [フォント: family] before the dialog block (#147)。
                // 連続する Dialog/Narration で同値が続く場合もスキップしない（明示記述を保つ）。
                if let Some(ref ff) = font_family {
                    out.push_str(&format!("[フォント: {ff}]\n"));
                }
                // Emit [ボイス: path] before the dialog block
                if let Some(ref vp) = voice_path {
                    out.push_str(&format!("[ボイス: {vp}]\n"));
                }
                // `[吹き出し:]` は「直後の本文」にだけ掛かる。`[ボイス:]` は本文ではなく
                // 直前のテキストイベントへ注入するディレクティブなので、先に出力する。
                // 逆順だと parser の「非本文ディレクティブで pending を破棄する」契約により
                // emit → parse で bubble_style が失われる (#698)。
                if let Some(ref style) = bubble_style {
                    out.push_str(&format!("[吹き出し: {style}]\n"));
                }

                // Check if we need to emit a speaker line
                let need_speaker = needs_speaker_line(events, i);
                if need_speaker {
                    if let Some(ref ch) = character {
                        out.push_str(&format!("**{ch}**"));
                        // 話者行オプションを位置取りで組み立てる: expression=先頭 / position=2 番目、
                        // フィット (#294) は真偽フラグなので末尾に `フィット` トークンとして付ける。
                        // depth (#694) も同じく位置取りに参加しないオプショントークンとして、fit の
                        // 直後に `depth: N` を付ける。parser 側は両トークンとも位置取りから除外して
                        // から expr/pos を読むので round-trip で安定する。fit=false かつ depth=None
                        // かつ expr/pos なしのときは従来どおり `:` だけ。
                        let expr = expression.as_deref().unwrap_or("");
                        let pos = position.as_deref().unwrap_or("");
                        let mut attrs: Vec<&str> = Vec::new();
                        if !pos.is_empty() {
                            // position があれば expression が空でも位置取りを保つため両方積む。
                            attrs.push(expr);
                            attrs.push(pos);
                        } else if !expr.is_empty() {
                            attrs.push(expr);
                        }
                        if *fit {
                            attrs.push("フィット");
                        }
                        // 未指定 (None) は round-trip でも省略したまま保つ（Some(0.0) 明示指定と
                        // 区別する。Prop/BackgroundBoard の plain f32 とは違い Option なので、
                        // 値ではなく Some/None の有無で出力可否を決める）。
                        let depth_str = depth.map(|d| format!("depth: {d}"));
                        if let Some(ref ds) = depth_str {
                            attrs.push(ds.as_str());
                        }
                        if attrs.is_empty() {
                            out.push_str(":\n");
                        } else {
                            out.push_str(&format!(" ({}):\n", attrs.join(", ")));
                        }
                    }
                }

                for line in text {
                    if character.is_some() {
                        out.push_str(&escape_body_line(line));
                    } else {
                        // 素の行は直前の話者に付くので、地の文で書く (#1298)
                        out.push_str("> ");
                        out.push_str(line);
                    }
                    out.push('\n');
                }

                prev_was_dialog_or_text = true;
            }
            Event::Narration {
                text,
                voice_path,
                font_family,
                bubble_style,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                if let Some(ref ff) = font_family {
                    out.push_str(&format!("[フォント: {ff}]\n"));
                }
                if let Some(ref vp) = voice_path {
                    out.push_str(&format!("[ボイス: {vp}]\n"));
                }
                // Dialog と同じく、本文直前に置いて pending の対象を固定する。
                if let Some(ref style) = bubble_style {
                    out.push_str(&format!("[吹き出し: {style}]\n"));
                }
                for line in text {
                    out.push_str(&format!("> {line}\n"));
                }
                prev_was_dialog_or_text = true;
            }
            Event::Background {
                path,
                fade_top,
                fade_bottom,
                fade_left,
                fade_right,
                brightness,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #250 端フェード kv を 上→下→左→右、続けて 明るさ の順、日本語キーで正規化出力する。
                let mut kv = String::new();
                if let Some(n) = fade_top {
                    kv.push_str(&format!(", フェード上={n}"));
                }
                if let Some(n) = fade_bottom {
                    kv.push_str(&format!(", フェード下={n}"));
                }
                if let Some(n) = fade_left {
                    kv.push_str(&format!(", フェード左={n}"));
                }
                if let Some(n) = fade_right {
                    kv.push_str(&format!(", フェード右={n}"));
                }
                if let Some(b) = brightness {
                    kv.push_str(&format!(", 明るさ={b}"));
                }
                out.push_str(&format!("[背景: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::Emotion {
                target,
                kind,
                duration_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut kv = String::new();
                if let Some(n) = duration_ms {
                    kv.push_str(&format!(", 持続={n}"));
                }
                out.push_str(&format!("[感情: {target}, {kind}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::BackgroundBoard {
                path,
                depth,
                flip_from,
                flip_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #683: depth はコロン kv 記法（CameraMode の 向き:/仰角: と同じ）。
                // 既定値 0.0（最前面）は round-trip 安定のため無出力にする。
                let mut kv = String::new();
                if *depth != 0.0 {
                    kv.push_str(&format!(", depth: {depth}"));
                }
                push_flip_kv(&mut kv, flip_from, flip_ms);
                out.push_str(&format!("[背景板: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::Prop {
                path,
                depth,
                flip_from,
                flip_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #692: BackgroundBoard と同じ round-trip 規約（既定値 0.0 は無出力）。
                let mut kv = String::new();
                if *depth != 0.0 {
                    kv.push_str(&format!(", depth: {depth}"));
                }
                push_flip_kv(&mut kv, flip_from, flip_ms);
                out.push_str(&format!("[大道具: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::BackgroundColor { color } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[背景色: {color}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::Wall { path, loop_, mute } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #703: 既定値（ループ・ミュートとも true）は round-trip 安定のため無出力にする。
                let mut kv = String::new();
                if !*loop_ {
                    kv.push_str(", ループ=false");
                }
                if !*mute {
                    kv.push_str(", ミュート=false");
                }
                out.push_str(&format!("[壁: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::WallExit => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[壁: なし]\n");
                prev_was_dialog_or_text = false;
            }
            Event::StageFront { path } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[舞台前面: {path}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::StageFrontExit => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[舞台前面: なし]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Weather { kind, intensity } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let name = match kind {
                    WeatherKind::Rain => "雨",
                    WeatherKind::Snow => "雪",
                    WeatherKind::Sakura => "桜",
                };
                // #706: 既定の強さ（1.0）は round-trip 安定のため無出力にする。
                let kv = if *intensity == WEATHER_INTENSITY_DEFAULT {
                    String::new()
                } else {
                    format!(", 強さ={intensity}")
                };
                out.push_str(&format!("[天候: {name}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::WeatherExit => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[天候: なし]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Floor { path, height } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #706 第2弾: 既定の高さ（0.25）は round-trip 安定のため無出力にする。
                let kv = if *height == FLOOR_HEIGHT_DEFAULT {
                    String::new()
                } else {
                    format!(", 高さ={height}")
                };
                out.push_str(&format!("[床: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::FloorExit => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[床: なし]\n");
                prev_was_dialog_or_text = false;
            }
            Event::StageTurn { duration_ms } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #704 第2弾: 時間の既定（None）は round-trip 安定のため無出力にする。
                match duration_ms {
                    Some(ms) => out.push_str(&format!("[舞台回転: 時間={ms}]\n")),
                    None => out.push_str("[舞台回転]\n"),
                }
                prev_was_dialog_or_text = false;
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
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #252 kv を 位置→スケール→ループ→ミュート→フェード上/下/左/右 の順、
                // 日本語キーで正規化出力する（Some のものだけ。round-trip 安定）。
                let mut kv = String::new();
                if let Some(p) = position {
                    kv.push_str(&format!(", 位置={p}"));
                }
                if let Some(s) = scale {
                    kv.push_str(&format!(", スケール={s}"));
                }
                if let Some(l) = loop_ {
                    kv.push_str(&format!(", ループ={l}"));
                }
                if let Some(m) = mute {
                    kv.push_str(&format!(", ミュート={m}"));
                }
                if let Some(n) = fade_top {
                    kv.push_str(&format!(", フェード上={n}"));
                }
                if let Some(n) = fade_bottom {
                    kv.push_str(&format!(", フェード下={n}"));
                }
                if let Some(n) = fade_left {
                    kv.push_str(&format!(", フェード左={n}"));
                }
                if let Some(n) = fade_right {
                    kv.push_str(&format!(", フェード右={n}"));
                }
                out.push_str(&format!("[動画: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::VideoExit => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[動画退場]\n");
                prev_was_dialog_or_text = false;
            }
            Event::EventImage {
                path,
                back,
                fade_ms,
                transition,
                effects,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #351/#582/#583/#599 kv を 背面→遷移→演出(ゆらぎ/ビネット/グロー/ろうそく)→フェード
                // の順、日本語キーで正規化出力する（Some/非既定のものだけ。round-trip 安定。
                // back=Hide・effects 全 false は既定値なので省略する＝brightness=1.0 と同じ流儀）。
                // 遷移 (#599): タグの実効値が frontmatter デフォルト（default_transition）と
                // 一致する場合だけ省略する。既定 Fade のプロジェクトでは従来どおり
                // `遷移=pixelate` のときだけ出力し、既定 Pixelate のプロジェクトでは逆に
                // `遷移=fade` のときだけ出力する（明示指定を保った round-trip）。
                let mut kv = String::new();
                if *back == EventImageBack::Keep {
                    kv.push_str(", 背面=keep");
                }
                if *transition != default_transition {
                    let token = match transition {
                        EventImageTransition::Fade => "fade",
                        EventImageTransition::Pixelate => "pixelate",
                    };
                    kv.push_str(&format!(", 遷移={token}"));
                }
                if effects.wobble {
                    kv.push_str(", ゆらぎ=true");
                }
                if effects.vignette {
                    kv.push_str(", ビネット=true");
                }
                if effects.glow {
                    kv.push_str(", グロー=true");
                }
                if effects.candle {
                    kv.push_str(", ろうそく=true");
                }
                if let Some(ms) = fade_ms {
                    kv.push_str(&format!(", フェード={ms}"));
                }
                out.push_str(&format!("[イベント絵: {path}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::EventImageExit { fade_ms } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                match fade_ms {
                    Some(ms) => out.push_str(&format!("[イベント絵終了: フェード={ms}]\n")),
                    None => out.push_str("[イベント絵終了]\n"),
                }
                prev_was_dialog_or_text = false;
            }
            Event::Telop {
                text,
                position,
                seconds,
                kind,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #674: 既定値の引数は省略して round-trip を安定させる（位置=BottomRight・秒=4 は無出力）。
                let mut kv = String::new();
                if *position != TelopPosition::BottomRight {
                    let token = match position {
                        TelopPosition::TopLeft => "左上",
                        TelopPosition::TopRight => "右上",
                        TelopPosition::BottomLeft => "左下",
                        TelopPosition::BottomRight => unreachable!(),
                    };
                    kv.push_str(&format!(", 位置={token}"));
                }
                if *seconds != 4 {
                    kv.push_str(&format!(", 秒={seconds}"));
                }
                if let Some(k) = kind {
                    kv.push_str(&format!(", 種別={k}"));
                }
                out.push_str(&format!("[テロップ: {text}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::Bgm {
                path,
                action,
                fade_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                match action {
                    BgmAction::Play => {
                        if let Some(ref p) = path {
                            match fade_ms {
                                Some(ms) => out.push_str(&format!("[BGM: {p}, フェード={ms}]\n")),
                                None => out.push_str(&format!("[BGM: {p}]\n")),
                            }
                        }
                    }
                    BgmAction::Stop => match fade_ms {
                        Some(ms) => out.push_str(&format!("[BGM停止: フェード={ms}]\n")),
                        None => out.push_str("[BGM停止]\n"),
                    },
                }
                prev_was_dialog_or_text = false;
            }
            Event::Se {
                paths,
                fade_ms,
                count,
                gap_min_ms,
                gap_max_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #672: paths を "," 結合（1件のみなら従来通りの単発表記）。
                // 選択数/間隔/フェードは指定されたものだけを付加する（round-trip 保持）。
                let joined = paths.join(",");
                let mut kv = String::new();
                if let Some(k) = count {
                    kv.push_str(&format!(", 選択数={k}"));
                }
                if let (Some(min), Some(max)) = (gap_min_ms, gap_max_ms) {
                    kv.push_str(&format!(", 間隔={min}-{max}"));
                }
                if let Some(ms) = fade_ms {
                    kv.push_str(&format!(", フェード={ms}"));
                }
                out.push_str(&format!("[SE: {joined}{kv}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::Blackout { action } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                match action {
                    BlackoutAction::On => out.push_str("[暗転]\n"),
                    BlackoutAction::Off => out.push_str("[暗転解除]\n"),
                }
                prev_was_dialog_or_text = false;
            }
            Event::CameraMode {
                mode,
                orientation,
                elevation,
                zoom,
                zoom_strength,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mode_token = match mode {
                    CameraMode::Novel => "ノベル",
                    CameraMode::Theater => "シアター",
                };
                // #681: orientation は既定（客席 = None）のときは無出力にして round-trip を
                // 安定させる（#674 テロップの位置=既定省略と同じ流儀）。舞台指定のときだけ出す。
                // mode も併せて見る: orientation の値だけで判定すると、パーサーが通常は作らない
                // 組み合わせ {mode: Novel, orientation: Some(Stage)} を直接構築して渡した場合に
                // `[カメラ: ノベル, 向き: 舞台]` という不自然な行を出力してしまい、再パースで
                // {Novel, None} に戻る非対称 round-trip になる（QAテストで検出・固定済み）。
                let orientation_suffix = match (mode, orientation) {
                    (CameraMode::Theater, Some(CameraOrientation::Stage)) => ", 向き: 舞台",
                    _ => "",
                };
                // #682: elevation も orientation と同じ非対称 round-trip パターン。値だけでなく
                // mode も match のタプルに含めて判定する（#681 の教訓を最初から反映、同じ轍を踏まない）。
                let elevation_suffix = match (mode, elevation) {
                    (CameraMode::Theater, Some(CameraElevation::LookUp)) => ", 仰角: 見上げ",
                    (CameraMode::Theater, Some(CameraElevation::LookDown)) => ", 仰角: 見下ろし",
                    _ => "",
                };
                // #702: ズームも同じ非対称 round-trip 対策（mode と zoom の組で判定）。全景（None）は
                // 無出力。強さは対象があるときだけ、指定されたときだけ出力する。空文字・`全景`・
                // カンマや前後空白を含む名前は再パースで同一に戻らないので、出力しない側に倒す。
                let zoom_suffix = match (mode, zoom.as_deref()) {
                    (CameraMode::Theater, Some(name))
                        if !name.is_empty()
                            && name.trim() == name
                            && name != "全景"
                            && !name.contains(',') =>
                    {
                        match zoom_strength {
                            Some(s) if s.is_finite() && *s > 0.0 => {
                                format!(", ズーム: {name}, 強さ: {s}")
                            }
                            _ => format!(", ズーム: {name}"),
                        }
                    }
                    _ => String::new(),
                };
                out.push_str(&format!(
                    "[カメラ: {mode_token}{orientation_suffix}{elevation_suffix}{zoom_suffix}]\n"
                ));
                prev_was_dialog_or_text = false;
            }
            Event::SceneTransition => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[場面転換]\n");
                prev_was_dialog_or_text = false;
            }
            Event::PageBreak => {
                // 手動改頁マーカー (#292 Phase 2)。本文中の単独 `---` 行に戻す。
                // 直前がセリフ/テキストなら空行を 1 つ挟んでから `---` を出す（front matter の
                // 区切りと視覚的に揃え、前のセリフ行に貼り付かないようにする）。
                // prev_was_dialog_or_text は true のまま据え置く: `---` を挟んでも次の同一話者
                // セリフは継続行（話者名なし）として emit したいので、間に PageBreak があっても
                // 「直前はセリフ」という連続性を崩さない（needs_speaker_line も PageBreak を透過する）。
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("---\n");
            }
            Event::Exit {
                character,
                fade_ms,
                exit_direction,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // フェード指定 (#145) と方向モーション指定 (#684) は独立の kv として併記できる。
                // どちらも None（従来の `[退場: 名前]`）は非破壊で round-trip を保つ。
                let mut kv: Vec<String> = Vec::new();
                if let Some(ms) = fade_ms {
                    kv.push(format!("フェード={ms}"));
                }
                if let Some(dir) = exit_direction {
                    kv.push(stage_direction_token(*dir, "へ"));
                }
                if kv.is_empty() {
                    out.push_str(&format!("[退場: {character}]\n"));
                } else {
                    out.push_str(&format!("[退場: {character}, {}]\n", kv.join(", ")));
                }
                prev_was_dialog_or_text = false;
            }
            Event::Enter {
                character,
                expression,
                position,
                fit,
                enter_direction,
                depth,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // 話者タグの `(表情, 位置, フィット, depth: N)` と同じ位置取りで属性を組み立てる
                // (#401 / #694)。話者行 (`emit_events` の Dialog 分岐) と同じく: position があれば
                // expression が空でも位置取りを保つため両方積む。フィット (#294) は末尾に
                // `フィット` トークン、depth (#694) はその直後に `depth: N` トークン。
                let expr = expression.as_deref().unwrap_or("");
                let pos = position.as_deref().unwrap_or("");
                let mut attrs: Vec<&str> = Vec::new();
                if !pos.is_empty() {
                    attrs.push(expr);
                    attrs.push(pos);
                } else if !expr.is_empty() {
                    attrs.push(expr);
                }
                if *fit {
                    attrs.push("フィット");
                }
                let depth_str = depth.map(|d| format!("depth: {d}"));
                if let Some(ref ds) = depth_str {
                    attrs.push(ds.as_str());
                }
                // 方向モーション (#684) は括弧の外側（属性の後ろ）に `, 上手から`/`, 下手から` として
                // 付く。括弧なし（属性が空）の登場でも `[登場: 名前, 上手から]` の形で付けられる。
                let direction_token = enter_direction.map(|dir| stage_direction_token(dir, "から"));
                match (attrs.is_empty(), &direction_token) {
                    (true, None) => out.push_str(&format!("[登場: {character}]\n")),
                    (true, Some(dir)) => out.push_str(&format!("[登場: {character}, {dir}]\n")),
                    (false, None) => {
                        out.push_str(&format!("[登場: {character} ({})]\n", attrs.join(", ")));
                    }
                    (false, Some(dir)) => {
                        out.push_str(&format!(
                            "[登場: {character} ({}), {dir}]\n",
                            attrs.join(", ")
                        ));
                    }
                }
                prev_was_dialog_or_text = false;
            }
            Event::Wait { ms } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[待機: {ms}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::WaitDisplayComplete => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[待機: 表示完了]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Choice { options, columns } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                emit_choice(out, options, *columns);
                prev_was_dialog_or_text = false;
            }
            Event::Flag { name, value } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                emit_flag(out, name, value);
                prev_was_dialog_or_text = false;
            }
            Event::Condition {
                flag,
                events: inner,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[条件: {flag}]\n"));
                emit_events(out, inner, default_transition);
                out.push_str("[/条件]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Jump { target } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[ジャンプ: {target}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::ExpressionChange {
                character,
                expression,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("**{character}** → {expression}:\n"));
                prev_was_dialog_or_text = false;
            }
            Event::RpgMap(map) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!(
                    "[マップ {}x{} タイル={}]\n",
                    map.width, map.height, map.tile_size
                ));
                for row in &map.tiles {
                    let mut line = String::with_capacity(map.width as usize);
                    for (i, t) in row.iter().enumerate() {
                        if i >= map.width as usize {
                            break;
                        }
                        line.push(tile_char(*t));
                    }
                    // pad if short
                    while line.chars().count() < map.width as usize {
                        line.push('G');
                    }
                    out.push_str(&line);
                    out.push('\n');
                }
                out.push_str("[/マップ]\n");

                // Height blocks (Issue #90): emit after the map in order wall/floor/ceiling.
                // Each block uses the 日本語 tag and space-separated f64 rows.
                if let Some(heights) = &map.wall_heights {
                    emit_height_block(out, "壁高さ", heights);
                }
                if let Some(heights) = &map.floor_heights {
                    emit_height_block(out, "床高さ", heights);
                }
                if let Some(heights) = &map.ceiling_heights {
                    emit_height_block(out, "天井高さ", heights);
                }

                // エンカウント設定 (#172)
                if let Some(rate) = map.encounter_rate {
                    if rate == 0 {
                        out.push_str("[エンカウント率: 0]\n");
                    } else {
                        out.push_str(&format!("[エンカウント率: 1/{rate}]\n"));
                    }
                }
                if let Some(groups) = &map.encounter_groups {
                    if !groups.is_empty() {
                        out.push_str(&format!("[エンカウント群: {}]\n", groups.join(", ")));
                    }
                }

                prev_was_dialog_or_text = false;
            }
            Event::FieldMap(fm) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!(
                    "[フィールドマップ 背景={} マスク={}",
                    fm.background, fm.mask
                );
                if let Some(v) = &fm.foreground {
                    line.push_str(&format!(" 前面={v}"));
                }
                if let Some(v) = &fm.battle_background {
                    line.push_str(&format!(" 戦闘背景={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                // エンカウント設定は直後に出す（直前に書かれていても同じ正準形）
                if let Some(rate) = fm.encounter_rate {
                    if rate == 0 {
                        out.push_str("[エンカウント率: 0]\n");
                    } else {
                        out.push_str(&format!("[エンカウント率: 1/{rate}]\n"));
                    }
                }
                if let Some(groups) = &fm.encounter_groups {
                    if !groups.is_empty() {
                        out.push_str(&format!("[エンカウント群: {}]\n", groups.join(", ")));
                    }
                }
                prev_was_dialog_or_text = false;
            }
            Event::Field {
                scene,
                x,
                y,
                direction,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[フィールド: {scene}");
                if let (Some(x), Some(y)) = (x, y) {
                    line.push_str(&format!(" @{x},{y}"));
                }
                if let Some(d) = direction {
                    line.push_str(&format!(" 向き={}", direction_ja(*d)));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldEdge(e) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!(
                    "[端 {} 範囲={}..{} → {}]\n",
                    direction_ja(e.direction),
                    e.range_from,
                    e.range_to,
                    e.target
                ));
                prev_was_dialog_or_text = false;
            }
            Event::FieldWarp(w) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[ワープ {} → {} @{},{}", w.name, w.target, w.x, w.y);
                if let Some(d) = w.direction {
                    line.push_str(&format!(" 向き={}", direction_ja(d)));
                }
                if let Some(e) = w.effect {
                    let name = match e {
                        WarpEffect::Fade => "フェード",
                        WarpEffect::Flash => "フラッシュ",
                    };
                    line.push_str(&format!(" 演出={name}"));
                }
                if let Some([a, b, c]) = w.timing_ms {
                    line.push_str(&format!(" 時間={a}/{b}/{c}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldShake {
                amplitude_y,
                period_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[揺れ: 縦={amplitude_y}");
                if let Some(p) = period_ms {
                    line.push_str(&format!(", 周期={p}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldScroll { image, speed, y } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[窓の景色: {image}, 速度={speed}");
                if let Some(y) = y {
                    line.push_str(&format!(", y={y}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldAssist(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[補助通行 条件={}", d.conditions.join(","));
                if let Some(v) = &d.except {
                    line.push_str(&format!(" 除く={v}"));
                }
                if let Some(v) = &d.ghost {
                    line.push_str(&format!(" 幽霊={v}"));
                }
                if let Some(v) = d.speed_scale {
                    line.push_str(&format!(" 速度倍率={v}"));
                }
                if let Some(v) = d.opacity {
                    line.push_str(&format!(" 濃さ={v}"));
                }
                if let Some(v) = d.behind_px {
                    line.push_str(&format!(" 後ろ={v}"));
                }
                if let Some(v) = d.fade_ms {
                    line.push_str(&format!(" フェード={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldSettings(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = String::from("[フィールド設定");
                if let Some(v) = d.speed {
                    line.push_str(&format!(" 速度={v}"));
                }
                if let Some(v) = d.edge_threshold {
                    line.push_str(&format!(" 端のしきい値={v}"));
                }
                if let Some(c) = d.edge_contact {
                    let name = match c {
                        EdgeContact::Body => "身体",
                        EdgeContact::Foot => "足元",
                    };
                    line.push_str(&format!(" 端の接触={name}"));
                }
                if let Some(v) = d.ms_per_char {
                    line.push_str(&format!(" 文字間隔={v}"));
                }
                if let Some(v) = d.weapon_scale {
                    line.push_str(&format!(" 刀の倍率={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldWalkSprite(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let kind = match d.kind {
                    WalkSpriteKind::Player => "主人公",
                    WalkSpriteKind::Companion => "同行者",
                };
                let mut line = format!("[歩行絵 {kind}");
                if let Some(v) = &d.character {
                    line.push_str(&format!(" 人物={v}"));
                }
                if let Some(v) = &d.form {
                    line.push_str(&format!(" 形態={v}"));
                }
                if let Some(v) = d.height {
                    line.push_str(&format!(" 高さ={v}"));
                }
                if let Some(v) = d.frame_ms {
                    line.push_str(&format!(" コマ長={v}"));
                }
                if let Some(c) = &d.cycle {
                    let list: Vec<String> = c.iter().map(u32::to_string).collect();
                    line.push_str(&format!(" 周期={}", list.join(",")));
                }
                if let Some(v) = d.idle_frame {
                    line.push_str(&format!(" 停止={v}"));
                }
                if let Some(v) = &d.name {
                    line.push_str(&format!(" 名前={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::CharacterForms(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[人物の形態 目録={} 素材={}", d.catalog, d.assets);
                if let Some(v) = &d.weapon_assets {
                    line.push_str(&format!(" 刀素材={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::FieldMenu(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut parts: Vec<String> = d.items.clone();
                if let Some(t) = &d.transition {
                    if let Some(v) = t.text_out_ms {
                        parts.push(format!("文字消え={v}"));
                    }
                    if let Some(v) = t.slide_ms {
                        parts.push(format!("枠={v}"));
                    }
                    if let Some(v) = t.text_in_ms {
                        parts.push(format!("文字出現={v}"));
                    }
                }
                if parts.is_empty() {
                    out.push_str("[メニュー]\n");
                } else {
                    out.push_str(&format!("[メニュー: {}]\n", parts.join(", ")));
                }
                prev_was_dialog_or_text = false;
            }
            Event::FieldMenuItem(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[メニュー項目 {}", d.id);
                if let Some(v) = &d.label {
                    line.push_str(&format!(" ラベル={v}"));
                }
                if let Some(v) = d.disabled {
                    line.push_str(&format!(" 無効={v}"));
                }
                if let Some(v) = &d.reason {
                    line.push_str(&format!(" 理由={v}"));
                }
                if let Some(v) = d.time_limit_allowed {
                    line.push_str(&format!(" 時間制限={}", if v { "可" } else { "不可" }));
                }
                if let Some(v) = &d.time_limit_reason {
                    line.push_str(&format!(" 時間制限の理由={v}"));
                }
                if let Some(v) = &d.content {
                    line.push_str(&format!(" 中身={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::UiImages(d) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = String::from("[操作画像");
                if let Some(v) = &d.hand {
                    line.push_str(&format!(" 手={v}"));
                }
                if let Some(v) = &d.select_mark {
                    line.push_str(&format!(" 選択マーク={v}"));
                }
                if let Some(v) = d.scale {
                    line.push_str(&format!(" 倍率={v}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::Currency(name) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[通貨名: {name}]\n"));
                prev_was_dialog_or_text = false;
            }
            Event::PlayerStart(p) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let height_suffix = match p.height {
                    Some(h) => format!(" 高さ={h}"),
                    None => String::new(),
                };
                out.push_str(&format!(
                    "[プレイヤー @{},{} 向き={}{}]\n",
                    p.x,
                    p.y,
                    direction_ja(p.direction),
                    height_suffix
                ));
                prev_was_dialog_or_text = false;
            }
            Event::Npc(npc) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // Emit `id=...` only when the stored id differs from what the
                // slugger would produce from the name (so names that slugify
                // cleanly keep the markup visually short).
                let id_suffix = match npc_base_slug(&npc.name) {
                    Some(slug) if slug == npc.id => String::new(),
                    _ => format!(" id={}", npc.id),
                };
                let sprite_suffix = match &npc.sprite {
                    Some(path) if !path.is_empty() => format!(" sprite={path}"),
                    _ => String::new(),
                };
                let walk_sprites_suffix = match &npc.walk_sprites {
                    Some(name) if !name.is_empty() => format!(" 絵={name}"),
                    _ => String::new(),
                };
                let frames_suffix = match npc.frames {
                    Some(n) => format!(" frames={n}"),
                    None => String::new(),
                };
                let direction_suffix = match npc.direction {
                    Some(d) => format!(" 向き={}", direction_ja(d)),
                    None => String::new(),
                };
                let portrait_suffix = match &npc.portrait {
                    Some(path) if !path.is_empty() => format!(" portrait={path}"),
                    _ => String::new(),
                };
                let expressions_suffix = if npc.expressions.is_empty() {
                    String::new()
                } else {
                    // BTreeMap でソートして順序を安定化（保存のたびに diff が出るのを防ぐ）
                    let mut pairs: Vec<_> = npc.expressions.iter().collect();
                    pairs.sort_by_key(|(k, _)| k.as_str());
                    format!(
                        " expressions={}",
                        pairs
                            .iter()
                            .map(|(k, v)| format!("{k}:{v}"))
                            .collect::<Vec<_>>()
                            .join(",")
                    )
                };
                let scene_suffix = match &npc.scene {
                    Some(s) if !s.is_empty() => format!(" scene={s}"),
                    _ => String::new(),
                };
                let height_suffix = match npc.height {
                    Some(h) => format!(" 高さ={h}"),
                    None => String::new(),
                };
                out.push_str(&format!(
                    "[NPC {} @{},{} 色=#{:06x}{}{}{}{}{}{}{}{}{}]\n",
                    npc.name,
                    npc.x,
                    npc.y,
                    npc.color,
                    id_suffix,
                    sprite_suffix,
                    walk_sprites_suffix,
                    frames_suffix,
                    direction_suffix,
                    portrait_suffix,
                    expressions_suffix,
                    scene_suffix,
                    height_suffix
                ));
                for line in &npc.message {
                    out.push_str(line);
                    out.push('\n');
                }
                out.push_str("[/NPC]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Monster(m) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[モンスター {}]\n", m.id));
                out.push_str(&format!("名前: {}\n", m.name));
                out.push_str(&format!("HP: {}\n", m.hp));
                if m.mp > 0 {
                    out.push_str(&format!("MP: {}\n", m.mp));
                }
                out.push_str(&format!("ATK: {}\n", m.atk));
                out.push_str(&format!("DEF: {}\n", m.def_value));
                out.push_str(&format!("AGI: {}\n", m.agi));
                out.push_str(&format!("EXP: {}\n", m.exp));
                out.push_str(&format!("GOLD: {}\n", m.gold));
                if let Some(s) = &m.sprite {
                    out.push_str(&format!("スプライト: {s}\n"));
                }
                emit_poses(out, &m.poses);
                if let Some(actions) = &m.actions {
                    for a in actions {
                        out.push_str(&format!("行動: {a}\n"));
                    }
                }
                if let Some(counters) = &m.counters {
                    for c in counters {
                        out.push_str(&format!("反撃: {c}\n"));
                    }
                }
                if let Some(d) = &m.on_death {
                    out.push_str(&format!("死亡時: {d}\n"));
                }
                if let Some(sz) = &m.size {
                    out.push_str(&format!("サイズ: {}x{}\n", sz.w, sz.h));
                }
                if let Some(sc) = m.scale {
                    out.push_str(&format!("倍率: {sc}\n"));
                }
                if let Some(l) = m.level {
                    out.push_str(&format!("レベル: {l}\n"));
                }
                if let Some(a) = &m.affinity {
                    for (label, ids) in [
                        ("弱点", &a.weak),
                        ("半減", &a.halve),
                        ("無効", &a.nullify),
                        ("吸収", &a.absorb),
                    ] {
                        if !ids.is_empty() {
                            out.push_str(&format!("{label}: {}\n", ids.join(", ")));
                        }
                    }
                }
                if let Some(loot) = &m.loot {
                    for (label, lines) in [
                        ("ドロップ", &loot.drops),
                        ("ぬすむ", &loot.steal),
                        ("ぬすむレア", &loot.steal_rare),
                    ] {
                        if let Some(lines) = lines {
                            for l in lines {
                                out.push_str(&format!("{label}: {l}\n"));
                            }
                        }
                    }
                    if let Some(l) = &loot.steal_limit {
                        out.push_str(&format!("ぬすむ回数: {l}\n"));
                    }
                }
                if let Some(b) = &m.builtin {
                    out.push_str(&format!("builtin: {b}\n"));
                }
                out.push_str("[/モンスター]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Item(it) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[アイテム {}]\n", it.id));
                out.push_str(&format!("名前: {}\n", it.name));
                out.push_str(&format!("種別: {}\n", it.kind));
                if let Some(p) = it.price {
                    out.push_str(&format!("価格: {p}\n"));
                }
                if let Some(e) = &it.effect {
                    out.push_str(&format!("効果: {e}\n"));
                }
                if let Some(b) = &it.builtin {
                    out.push_str(&format!("builtin: {b}\n"));
                }
                if let Some(n) = it.count {
                    out.push_str(&format!("初期所持: {n}\n"));
                }
                if let Some(d) = &it.description {
                    out.push_str(&format!("説明: {d}\n"));
                }
                if let Some(c) = &it.category {
                    out.push_str(&format!("区分: {c}\n"));
                }
                if let Some(f) = it.field_use {
                    out.push_str(&format!(
                        "フィールド使用: {}\n",
                        if f { "可" } else { "不可" }
                    ));
                }
                if let Some(k) = it.key {
                    out.push_str(&format!("大切: {}\n", if k { "はい" } else { "いいえ" }));
                }
                if let Some(k) = &it.shop_kind {
                    out.push_str(&format!(
                        "売り物: {}\n",
                        if k == "armor" { "防具" } else { "刀" }
                    ));
                }
                if let Some(o) = &it.owner {
                    out.push_str(&format!("持ち主: {o}\n"));
                }
                if let Some(n) = it.base_price {
                    out.push_str(&format!("基準額: {n}\n"));
                }
                if let Some(f) = &it.unlock_flag {
                    out.push_str(&format!("解禁: {f}\n"));
                }
                if let Some(i) = &it.image {
                    out.push_str(&format!("画像: {i}\n"));
                }
                if let Some(m) = &it.locked_message {
                    out.push_str(&format!("解禁前の文: {m}\n"));
                }
                if !it.elements.is_empty() {
                    out.push_str(&format!("属性: {}\n", it.elements.join(", ")));
                }
                if let Some(v) = &it.equip_bonus {
                    out.push_str(&format!("装備時: {v}\n"));
                }
                if let Some(v) = &it.equippable_by {
                    out.push_str(&format!("装備可: {}\n", v.join(", ")));
                }
                if let Some(abilities) = &it.abilities {
                    for a in abilities {
                        out.push_str(&format!("わざ: {a}\n"));
                    }
                }
                out.push_str("[/アイテム]\n");
                prev_was_dialog_or_text = false;
            }
            Event::PartyMember(p) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[パーティ {}]\n", p.id));
                out.push_str(&format!("名前: {}\n", p.name));
                if let Some(s) = &p.sprite {
                    out.push_str(&format!("スプライト: {s}\n"));
                }
                emit_poses(out, &p.poses);
                if let Some(r) = &p.row {
                    out.push_str(&format!("隊列: {r}\n"));
                }
                if p.level > 1 {
                    out.push_str(&format!("レベル: {}\n", p.level));
                }
                out.push_str(&format!("HP: {}\n", p.hp));
                if p.mp > 0 {
                    out.push_str(&format!("MP: {}\n", p.mp));
                }
                out.push_str(&format!("ATK: {}\n", p.atk));
                out.push_str(&format!("DEF: {}\n", p.def_value));
                out.push_str(&format!("AGI: {}\n", p.agi));
                if let Some(learns) = &p.learns {
                    for l in learns {
                        out.push_str(&format!("習得: Lv{} {}\n", l.level, l.spell));
                    }
                }
                if let Some(t) = &p.exp_table {
                    let t: Vec<String> = t.iter().map(|n| n.to_string()).collect();
                    out.push_str(&format!("経験値表: {}\n", t.join(", ")));
                }
                if let Some(g) = &p.growth {
                    out.push_str(&format!("成長: {g}\n"));
                }
                if let Some(abilities) = &p.abilities {
                    for a in abilities {
                        out.push_str(&format!("わざ: {a}\n"));
                    }
                }
                if let Some(m) = &p.magicites {
                    out.push_str(&format!("魔石: {}\n", m.join(", ")));
                }
                if let Some(n) = p.magicite_slots {
                    out.push_str(&format!("魔石枠: {n}\n"));
                }
                if let Some(e) = &p.equipment {
                    out.push_str(&format!("装備: {}\n", e.join(", ")));
                }
                if let Some(e) = &p.equipment_slots {
                    out.push_str(&format!("装備枠: {}\n", e.join(", ")));
                }
                if let Some(j) = &p.jobs {
                    out.push_str(&format!("ジョブ: {}\n", j.join(", ")));
                }
                if let Some(v) = &p.character {
                    out.push_str(&format!("人物: {v}\n"));
                }
                if let Some(v) = &p.form {
                    out.push_str(&format!("形態: {v}\n"));
                }
                if let Some(v) = &p.weapon {
                    out.push_str(&format!("刀: {v}\n"));
                }
                out.push_str("[/パーティ]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Spell(sp) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[呪文 {}]\n", sp.id));
                out.push_str(&format!("名前: {}\n", sp.name));
                out.push_str(&format!("MP: {}\n", sp.mp));
                out.push_str(&format!("対象: {}\n", sp.target));
                if let Some(s) = &sp.school {
                    out.push_str(&format!("系統: {s}\n"));
                }
                if sp.multi_target {
                    out.push_str("全体化: 可\n");
                }
                if let Some(e) = &sp.effect {
                    out.push_str(&format!("効果: {e}\n"));
                }
                if let Some(b) = &sp.builtin {
                    out.push_str(&format!("builtin: {b}\n"));
                }
                if let Some(d) = &sp.description {
                    out.push_str(&format!("説明: {d}\n"));
                }
                if let Some(f) = sp.field_use {
                    out.push_str(&format!(
                        "フィールド使用: {}\n",
                        if f { "可" } else { "不可" }
                    ));
                }
                if let Some(t) = &sp.tags {
                    out.push_str(&format!("タグ: {}\n", t.join(", ")));
                }
                out.push_str("[/呪文]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Skill(sk) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[特技 {}]\n", sk.id));
                out.push_str(&format!("名前: {}\n", sk.name));
                out.push_str(&format!("対象: {}\n", sk.target));
                if let Some(e) = &sk.effect {
                    out.push_str(&format!("効果: {e}\n"));
                }
                if let Some(b) = &sk.builtin {
                    out.push_str(&format!("builtin: {b}\n"));
                }
                if let Some(m) = &sk.message {
                    out.push_str(&format!("メッセージ: {m}\n"));
                }
                if let Some(t) = &sk.telegraph {
                    out.push_str(&format!("予兆: {t}\n"));
                }
                if let Some(v) = &sk.summon_id {
                    out.push_str(&format!("召喚獣id: {v}\n"));
                }
                if let Some(t) = &sk.tags {
                    out.push_str(&format!("タグ: {}\n", t.join(", ")));
                }
                if let Some(l) = &sk.learns {
                    out.push_str(&format!("覚える: {l}\n"));
                }
                out.push_str("[/特技]\n");
                prev_was_dialog_or_text = false;
            }
            Event::BattleScript(b) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[戦闘 {}]\n", b.id));
                if let Some(n) = &b.name {
                    out.push_str(&format!("名前: {n}\n"));
                }
                if let Some(e) = &b.enemies {
                    out.push_str(&format!("敵: {e}\n"));
                }
                if let Some(p) = &b.party {
                    for line in p {
                        out.push_str(&format!("味方: {line}\n"));
                    }
                }
                for rule in &b.rules {
                    out.push_str(rule);
                    out.push('\n');
                }
                out.push_str("[/戦闘]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Magicite(mg) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[魔石 {}]\n", mg.id));
                out.push_str(&format!("名前: {}\n", mg.name));
                if let Some(s) = &mg.summon {
                    out.push_str(&format!("召喚獣: {s}\n"));
                }
                if !mg.elements.is_empty() {
                    out.push_str(&format!("属性: {}\n", mg.elements.join(", ")));
                }
                out.push_str(&format!("対象: {}\n", mg.target));
                if mg.mp > 0 {
                    out.push_str(&format!("消費MP: {}\n", mg.mp));
                }
                if let Some(e) = &mg.effect {
                    out.push_str(&format!("効果: {e}\n"));
                }
                if let Some(b) = &mg.builtin {
                    out.push_str(&format!("builtin: {b}\n"));
                }
                if let Some(m) = &mg.message {
                    out.push_str(&format!("メッセージ: {m}\n"));
                }
                if let Some(v) = &mg.equip_bonus {
                    out.push_str(&format!("装備時: {v}\n"));
                }
                if let Some(v) = &mg.growth {
                    out.push_str(&format!("成長: {v}\n"));
                }
                if let Some(v) = &mg.equippable_by {
                    out.push_str(&format!("装備可: {}\n", v.join(", ")));
                }
                if let Some(v) = &mg.summon_id {
                    out.push_str(&format!("召喚獣id: {v}\n"));
                }
                out.push_str("[/魔石]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Summon(sm) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[召喚獣 {}]\n", sm.id));
                out.push_str(&format!("名前: {}\n", sm.name));
                if !sm.elements.is_empty() {
                    out.push_str(&format!("属性: {}\n", sm.elements.join(", ")));
                }
                if let Some(v) = &sm.image {
                    out.push_str(&format!("画像: {v}\n"));
                }
                if let Some(v) = &sm.facing {
                    out.push_str(&format!(
                        "向き: {}\n",
                        if v == "left" { "左" } else { "右" }
                    ));
                }
                if let Some(v) = &sm.se {
                    out.push_str(&format!("効果音: {v}\n"));
                }
                if sm.imaginary {
                    out.push_str("想像: はい\n");
                }
                if let Some(v) = &sm.target {
                    out.push_str(&format!("対象: {v}\n"));
                }
                if let Some(v) = &sm.effect {
                    out.push_str(&format!("効果: {v}\n"));
                }
                if let Some(v) = &sm.builtin {
                    out.push_str(&format!("builtin: {v}\n"));
                }
                if let Some(v) = &sm.message {
                    out.push_str(&format!("メッセージ: {v}\n"));
                }
                out.push_str("[/召喚獣]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Job(j) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[ジョブ {}]\n", j.id));
                out.push_str(&format!("名前: {}\n", j.name));
                if let Some(d) = &j.description {
                    out.push_str(&format!("説明: {d}\n"));
                }
                if !j.elements.is_empty() {
                    out.push_str(&format!("属性: {}\n", j.elements.join(", ")));
                }
                if let Some(v) = &j.equip_bonus {
                    out.push_str(&format!("装備時: {v}\n"));
                }
                if let Some(c) = &j.conversions {
                    for line in c {
                        out.push_str(&format!("変換: {line}\n"));
                    }
                }
                out.push_str("[/ジョブ]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Status(st) => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[状態 {}]\n", st.id));
                out.push_str(&format!("名前: {}\n", st.name));
                for (label, value) in [
                    ("持続", &st.duration),
                    ("継続ダメージ", &st.tick_damage),
                    ("行動", &st.action),
                    ("反転", &st.reverse),
                    ("解除", &st.cure),
                    ("満了", &st.expire),
                ] {
                    if let Some(v) = value {
                        out.push_str(&format!("{label}: {v}\n"));
                    }
                }
                out.push_str("[/状態]\n");
                prev_was_dialog_or_text = false;
            }
            Event::RpgEvent { name, commands } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!("[イベント {name}]\n"));
                emit_event_commands(out, commands);
                out.push_str("[/イベント]\n");
                prev_was_dialog_or_text = false;
            }
            Event::RpgTrigger {
                x,
                y,
                auto,
                scene,
                once,
                radius,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let pos_part = if *auto {
                    "auto".to_string()
                } else if let (Some(tx), Some(ty)) = (x, y) {
                    format!("@{tx},{ty}")
                } else {
                    eprintln!(
                        "[name-name] 警告: RpgTrigger に auto=false かつ x/y=None の不正データ"
                    );
                    "auto".to_string()
                };
                let radius_part = match radius {
                    Some(r) => format!(" 半径={r}"),
                    None => String::new(),
                };
                let once_part = if *once { " once=true" } else { "" };
                out.push_str(&format!(
                    "[トリガー {pos_part}{radius_part} scene={scene}{once_part}]\n"
                ));
                prev_was_dialog_or_text = false;
            }
            Event::Animate {
                target,
                dx,
                dy,
                rotation,
                scale,
                duration_ms,
                easing,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut parts: Vec<String> = vec![format!("target={}", target)];
                if let Some(v) = dx {
                    parts.push(format!("x={v}"));
                }
                if let Some(v) = dy {
                    parts.push(format!("y={v}"));
                }
                if let Some(v) = rotation {
                    parts.push(format!("rotation={v}"));
                }
                if let Some(v) = scale {
                    parts.push(format!("scale={v}"));
                }
                parts.push(format!("duration={duration_ms}"));
                if *easing != crate::models::Easing::Linear {
                    parts.push(format!("easing={}", easing_keyword(*easing)));
                }
                out.push_str(&format!("[アニメ: {}]\n", parts.join(", ")));
                prev_was_dialog_or_text = false;
            }
            Event::TextEffect {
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
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut parts: Vec<String> = vec![format!("target={}", target)];
                if let Some(e) = effect {
                    let effect_str = match e {
                        crate::models::TextEffectPreset::Explode => "explode",
                        crate::models::TextEffectPreset::Typewriter => "typewriter",
                    };
                    parts.push(format!("effect={effect_str}"));
                }
                if let Some(v) = stagger_ms {
                    parts.push(format!("stagger={v}"));
                }
                if let Some(v) = ms_per_char {
                    parts.push(format!("speed={v}"));
                }
                if let Some(v) = dx {
                    parts.push(format!("x={v}"));
                }
                if let Some(v) = dy {
                    parts.push(format!("y={v}"));
                }
                if let Some(v) = rotation {
                    parts.push(format!("rotation={v}"));
                }
                if let Some(v) = scale {
                    parts.push(format!("scale={v}"));
                }
                if let Some(v) = alpha {
                    parts.push(format!("alpha={v}"));
                }
                if let Some(v) = duration_ms {
                    parts.push(format!("duration={v}"));
                }
                if let Some(e) = easing {
                    parts.push(format!("easing={}", easing_keyword(*e)));
                }
                // #271: カーソル系。round-trip のため英語キー (cursor=on/off) に正規化する。
                if let Some(c) = cursor {
                    parts.push(format!("cursor={}", if *c { "on" } else { "off" }));
                }
                if let Some(v) = blink_ms {
                    parts.push(format!("blink={v}"));
                }
                if let Some(v) = cursor_color {
                    parts.push(format!("cursor_color={v}"));
                }
                out.push_str(&format!("[文字演出: {}]\n", parts.join(", ")));
                prev_was_dialog_or_text = false;
            }
            Event::Underline {
                target,
                color,
                thickness,
                duration_ms,
                offset,
                easing,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // round-trip のため英語キーに正規化する（parse_underline_directive が受理する綴り）。
                let mut parts: Vec<String> = vec![format!("target={}", target)];
                if let Some(v) = color {
                    parts.push(format!("color={v}"));
                }
                if let Some(v) = thickness {
                    parts.push(format!("thickness={v}"));
                }
                if let Some(v) = duration_ms {
                    parts.push(format!("duration={v}"));
                }
                if let Some(v) = offset {
                    parts.push(format!("offset={v}"));
                }
                if let Some(e) = easing {
                    parts.push(format!("easing={}", easing_keyword(*e)));
                }
                out.push_str(&format!("[下線: {}]\n", parts.join(", ")));
                prev_was_dialog_or_text = false;
            }
            Event::TitleShow {
                text,
                font_family,
                position,
                color,
                size,
                x,
                y,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[タイトル: ");
                out.push_str(text);
                if let Some(f) = font_family {
                    out.push_str(", font=");
                    out.push_str(f);
                }
                if let Some(p) = position {
                    out.push_str(", 位置=");
                    out.push_str(p);
                }
                // タイトル文字色 (#273)。日本語キー `色=` で round-trip 出力する。
                if let Some(c) = color {
                    out.push_str(", 色=");
                    out.push_str(c);
                }
                // タイトル文字サイズ・位置 override (#275)。日本語キーに正規化して出力。
                if let Some(s) = size {
                    out.push_str(&format!(", サイズ={s}"));
                }
                if let Some(xv) = x {
                    out.push_str(&format!(", x={xv}"));
                }
                if let Some(yv) = y {
                    out.push_str(&format!(", y={yv}"));
                }
                out.push_str("]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Label {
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
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // round-trip のため日本語キーに正規化する（英語キー入力も日本語で出す）。
                out.push_str("[ラベル: ");
                // 前後スペース等、parser の trim で失われる内容を持つ text は `"..."` で囲って
                // round-trip を安定させる (#275)。通常 text はクオート無しのまま出す。
                out.push_str(&quote_label_text_if_needed(text));
                if let Some(c) = color {
                    out.push_str(", 色=");
                    out.push_str(c);
                }
                if let Some(p) = position {
                    out.push_str(", 位置=");
                    out.push_str(p);
                }
                if let Some(s) = size {
                    out.push_str(&format!(", サイズ={s}"));
                }
                if let Some(i) = id {
                    out.push_str(", id=");
                    out.push_str(i);
                }
                if let Some(f) = font_family {
                    out.push_str(", font=");
                    out.push_str(f);
                }
                // 揃え・隣接・位置 override (#275)。日本語キーに正規化して出力。
                // align は正規化済み英語値（left/center/right）をそのまま値に書く。
                if let Some(a) = align {
                    out.push_str(", 揃え=");
                    out.push_str(a);
                }
                if let Some(af) = after {
                    out.push_str(", 後ろ=");
                    out.push_str(af);
                }
                if let Some(xv) = x {
                    out.push_str(&format!(", x={xv}"));
                }
                if let Some(yv) = y {
                    out.push_str(&format!(", y={yv}"));
                }
                out.push_str("]\n");
                prev_was_dialog_or_text = false;
            }
            Event::Image {
                path,
                position,
                shape,
                size,
                id,
                x,
                y,
                transition,
                fade_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // round-trip のため日本語キーに正規化する。円形は `形状=円形` の kv 形で出す
                // （値なしフラグ入力 `円形` も `形状=円形` に正規化）。
                out.push_str("[画像: ");
                out.push_str(path);
                if let Some(p) = position {
                    out.push_str(", 位置=");
                    out.push_str(p);
                }
                if let Some(s) = shape {
                    out.push_str(", 形状=");
                    out.push_str(s);
                }
                if let Some(sz) = size {
                    out.push_str(&format!(", サイズ={sz}"));
                }
                if let Some(i) = id {
                    out.push_str(", id=");
                    out.push_str(i);
                }
                // 位置 override (#275)。日本語キーは無く x/y で round-trip。
                if let Some(xv) = x {
                    out.push_str(&format!(", x={xv}"));
                }
                if let Some(yv) = y {
                    out.push_str(&format!(", y={yv}"));
                }
                // 遷移 (#628)。`Image` はフロントマターデフォルトを受けないため、固定で
                // `EventImageTransition::Fade` と一致する場合だけ省略する（EventImage の
                // `default_transition` 比較とは異なる、models.rs の doc 参照）。
                if *transition != EventImageTransition::Fade {
                    let token = match transition {
                        EventImageTransition::Fade => "fade",
                        EventImageTransition::Pixelate => "pixelate",
                    };
                    out.push_str(&format!(", 遷移={token}"));
                }
                if let Some(ms) = fade_ms {
                    out.push_str(&format!(", フェード={ms}"));
                }
                out.push_str("]\n");
                prev_was_dialog_or_text = false;
            }
            Event::DialogBorderless { borderless } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(if *borderless {
                    "[枠なし]\n"
                } else {
                    "[枠あり]\n"
                });
                prev_was_dialog_or_text = false;
            }
            Event::Shake {
                intensity_px,
                duration_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!(
                    "[シェイク: intensity={intensity_px}, duration={duration_ms}]\n"
                ));
                prev_was_dialog_or_text = false;
            }
            Event::Flash {
                color,
                alpha,
                duration_ms,
                area,
                strobe,
                interval_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line =
                    format!("[フラッシュ: color={color}, alpha={alpha}, duration={duration_ms}");
                // area/strobe/interval は #693 拡張。既定値（全画面・単発）のときは出さず、
                // 既存スクリプトの emit 結果を変えない（後方互換）。
                if let Some(a) = area {
                    line.push_str(&format!(", area={},{},{},{}", a.x, a.y, a.w, a.h));
                }
                if *strobe != 1 {
                    line.push_str(&format!(", strobe={strobe}"));
                }
                if let Some(iv) = interval_ms {
                    line.push_str(&format!(", interval={iv}"));
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::Fade {
                target,
                color,
                from_alpha,
                to_alpha,
                duration_ms,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str(&format!(
                    "[フェード: target={target}, color={color}, from={from_alpha}, to={to_alpha}, duration={duration_ms}]\n"
                ));
                prev_was_dialog_or_text = false;
            }
            Event::Spotlight {
                target,
                color,
                radius,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = String::from("[スポットライト: ");
                if let Some(t) = target {
                    line.push_str(&format!("対象={t}, "));
                }
                line.push_str(&format!("color={color}, radius={radius}]\n"));
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::SpotlightOff => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[スポットライト消灯]\n");
                prev_was_dialog_or_text = false;
            }
            Event::PaperDollOutline {
                enabled,
                color,
                thickness,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                // #699: enabled=false のとき color/thickness は無視して素の
                // `[紙人形輪郭: オフ]` に正規化する（parser 側も enabled=false のときは
                // color=/width= を解釈しないため、往復で値が失われても非対称にならない）。
                let mut line = format!("[紙人形輪郭: {}", if *enabled { "オン" } else { "オフ" });
                if *enabled {
                    if let Some(c) = color {
                        line.push_str(&format!(", color={c}"));
                    }
                    if let Some(t) = thickness {
                        line.push_str(&format!(", width={t}"));
                    }
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::Curtain {
                path,
                characters_in_front,
            } => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                let mut line = format!("[幕: {path}");
                if *characters_in_front {
                    line.push_str(", 手前にキャラ");
                }
                line.push_str("]\n");
                out.push_str(&line);
                prev_was_dialog_or_text = false;
            }
            Event::CurtainUp => {
                if prev_was_dialog_or_text {
                    out.push('\n');
                }
                out.push_str("[幕: 上げる]\n");
                prev_was_dialog_or_text = false;
            }
        }
    }
}

/// 背景板・大道具の面の切り替え (#704) の kv を `kv` に足す。既定（None）は無出力にして round-trip を安定させる。
fn push_flip_kv(kv: &mut String, flip_from: &Option<String>, flip_ms: &Option<u32>) {
    if let Some(from) = flip_from {
        kv.push_str(&format!(", 回転: {from}"));
    }
    if let Some(ms) = flip_ms {
        kv.push_str(&format!(", 時間: {ms}"));
    }
}

/// ラベル本文を round-trip 安定に emit する (#275)。
///
/// parser は bare な text を `trim()` する（`extract_label_text`）。そのため前後スペースを
/// 持つ text（`"$ "` のプロンプト記号など）はクオート無しで出すと再 parse で消える。
/// 前後に空白がある場合だけ `"..."` で囲んで前後スペースを保持する。通常 text（前後空白なし）
/// はクオート無しのまま出す。クオート内カンマは非対応（parser の `split(',')` 制約）。
fn quote_label_text_if_needed(text: &str) -> String {
    let needs_quote = text != text.trim();
    if needs_quote {
        format!("\"{text}\"")
    } else {
        text.to_string()
    }
}

/// Easing を Markdown キーワードに変換する (#134 / #268)。
/// parse_easing が受理する英語表記に揃える（round-trip 一致）。
fn easing_keyword(easing: crate::models::Easing) -> &'static str {
    match easing {
        crate::models::Easing::Linear => "linear",
        crate::models::Easing::EaseIn => "ease-in",
        crate::models::Easing::EaseOut => "ease-out",
        crate::models::Easing::EaseInOut => "ease-in-out",
        crate::models::Easing::EaseOutBack => "ease-out-back",
    }
}

/// `StageDirection` を送り仮名付きの Markdown トークンに変換する (#684)。
/// `suffix` は登場 `"から"` / 退場 `"へ"` を呼び出し側が渡す（`parse_stage_direction_token` は
/// 逆側の送り仮名も受理するが、emit は常に文法的に自然な組み合わせで出力する）。
fn stage_direction_token(dir: StageDirection, suffix: &str) -> String {
    let word = match dir {
        StageDirection::Kamite => "上手",
        StageDirection::Shimote => "下手",
    };
    format!("{word}{suffix}")
}

fn tile_char(t: u8) -> char {
    match t {
        0 => 'G',
        1 => 'R',
        2 => 'T',
        3 => 'W',
        _ => 'G',
    }
}

/// `[仲間移動:]` `[仲間配置:]` の中身 (#1269)。
fn party_list(members: &[PartyPosition], with_speed: bool) -> String {
    members
        .iter()
        .map(|m| {
            let mut s = format!("{} → @{},{}", m.name, m.x, m.y);
            // `[仲間配置:]` は速度を使わないので、書いてあった（既定 3 でない）ときだけ残す
            if with_speed || m.speed != 3 {
                s.push_str(&format!(" 速度={}", m.speed));
            }
            if let Some(d) = m.direction {
                s.push_str(&format!(" 向き={}", direction_ja(d)));
            }
            s
        })
        .collect::<Vec<_>>()
        .join("、")
}

fn direction_ja(d: Direction) -> &'static str {
    match d {
        Direction::Up => "上",
        Direction::Down => "下",
        Direction::Left => "左",
        Direction::Right => "右",
    }
}

/// Determine if a Dialog event needs a speaker line emitted.
/// A speaker line is needed if:
/// - It's the first dialog, OR
/// - The character/expression/position changed from previous dialog, OR
/// - There was a non-dialog event in between
fn needs_speaker_line(events: &[Event], idx: usize) -> bool {
    if idx == 0 {
        return true;
    }
    // 直前イベントを探すとき、手動改頁マーカー (#292) は透過する。
    // `---` で割られた同一話者の継続セリフは、`---` を挟んでも話者名を再掲しない
    // （`セリフ。\n---\nセリフ。` を 1 話者の 2 ページとして round-trip させる）。
    // PageBreak だけが連続するケース（`---\n---`）も遡って最初の非 PageBreak まで見る。
    let mut prev_idx = idx;
    while prev_idx > 0 {
        prev_idx -= 1;
        if !matches!(events[prev_idx], Event::PageBreak) {
            break;
        }
    }
    // 遡った先がまだ PageBreak（＝先頭から PageBreak しかなかった）なら話者行が要る。
    if matches!(events[prev_idx], Event::PageBreak) {
        return true;
    }
    // Look at previous event
    let prev = &events[prev_idx];
    let curr = &events[idx];

    match (prev, curr) {
        (
            Event::Dialog {
                character: prev_ch,
                expression: prev_ex,
                position: prev_pos,
                ..
            },
            Event::Dialog {
                character: curr_ch,
                expression: curr_ex,
                position: curr_pos,
                ..
            },
        ) => {
            // Same speaker continuation: no speaker line needed
            !(prev_ch == curr_ch && prev_ex == curr_ex && prev_pos == curr_pos)
        }
        (
            Event::ExpressionChange {
                character: changed,
                expression: changed_to,
            },
            Event::Dialog {
                character,
                expression,
                position,
                fit,
                depth,
                ..
            },
        ) => {
            // 表情変更の行が話者と表情を示す。位置などは直前の台詞から引き継がれるので、
            // 4つとも一致するときだけ話者行を省く。違えば省くと別人の台詞に化ける (#1298)
            let inherited = events[..prev_idx]
                .iter()
                .rev()
                .find_map(|e| match e {
                    Event::Dialog {
                        position,
                        fit,
                        depth,
                        ..
                    } => Some((position.as_ref(), *fit, *depth)),
                    _ => None,
                })
                .unwrap_or((None, false, None));
            !(character.as_ref() == Some(changed)
                && expression.as_ref() == Some(changed_to)
                && (position.as_ref(), *fit, *depth) == inherited)
        }
        _ => true,
    }
}

// 注: f64 演算結果（例: 0.1 + 0.2 = 0.30000000000000004）をそのまま書き戻すと
// 冗長桁が出る。現状は parser 入力由来の値しか通らないので問題ないが、エディタ側で
// 演算結果を書き戻す場合は整数または 0.25 刻みを推奨。必要なら ryu 等で丸める。
fn format_number(n: f64) -> String {
    if n == n.floor() && n.is_finite() {
        format!("{}", n as i64)
    } else {
        format!("{n}")
    }
}

/// 戦闘ポーズ別スプライト (#745) を `ポーズ: idle=a.png, step=b.png` の 1 行で出す。空・None は何も出さない。
fn emit_poses(out: &mut String, poses: &Option<std::collections::BTreeMap<String, String>>) {
    if let Some(map) = poses {
        if !map.is_empty() {
            let joined: Vec<String> = map.iter().map(|(k, v)| format!("{k}={v}")).collect();
            out.push_str(&format!("ポーズ: {}\n", joined.join(", ")));
        }
    }
}

/// 高さブロックを emit する。各値は `1.0 → "1"`, `0.25 → "0.25"` で書く。
/// 行頭で空行を一つ挟み、ブロック終端の後は改行のみ残す（他ブロックのスタイルに合わせる）。
fn emit_height_block(out: &mut String, tag: &str, rows: &[Vec<f64>]) {
    out.push('\n');
    writeln!(out, "[{tag}]").unwrap();
    for row in rows {
        let mut first = true;
        for v in row {
            if !first {
                out.push(' ');
            }
            out.push_str(&format_number(*v));
            first = false;
        }
        out.push('\n');
    }
    writeln!(out, "[/{tag}]").unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_emit_simple() {
        let doc = Document {
            engine: "name-name".to_string(),
            aspect_ratio: "16:9".to_string(),
            choice_style: None,
            font_family: None,
            font_size: None,
            dialog_style: None,
            raycast_palette: None,
            protagonist: None,
            character_y_ratio: None,
            character_height_ratio: None,
            character_height_ratios: std::collections::HashMap::new(),
            character_scale: None,
            character_fade_ms: None,
            character_move_ms: None,
            background_fade_ms: None,
            event_image_fade_ms: None,
            event_image_transition: EventImageTransition::default(),
            background_color: None,
            skip_enabled: None,
            debug_enabled: None,
            speaker_nudge: None,
            auto_play: None,
            seekbar_color: None,
            fullscreen_toggle: None,
            fullscreen_toggle_color: None,
            split_layout: None,
            sentence_per_page: None,
            pixel_art: None,
            header: None,
            fullscreen_image: None,
            telop_reserve: None,
            battle_layout: None,
            battle_background: None,
            sprite_style: None,
            sprite_style_base_back_edge: None,
            window_style: None,
            battle_background_tone: None,
            battle_background_dof: None,
            battle_log_typewriter: None,
            battle_presentation: None,
            battle_horizon: None,
            battle_perspective: None,
            battle_foreground: None,
            battle_atb: None,
            battle_atb_mode: None,
            battle_command_layout: None,
            battle_command_labels: None,
            battle_commands: None,
            battle_transition: None,
            battle_motion: None,
            battle_enemy_list: None,
            field_emotions: None,
            battle_effects: None,
            battle_enemy_grid: None,
            battle_enemy_window_overlap: None,
            battle_enemy_grid_align: None,
            field_menu_use_message: None,
            field_menu_status_layout: None,
            field_menu_exp: None,
            battle_enemy_grid_extent: None,
            battle_enemy_window_overlap_bottom: None,
            battle_party_layout: None,
            battle_text_overflow: None,
            trace: None,
            battle_atb_switch: None,
            battle_target_cursor: None,
            battle_weak_threshold: None,
            dialog_font_size: None,
            dialog_window_height: None,
            dialog_name_style: None,
            chapters: vec![Chapter {
                number: 1,
                title: "テスト".to_string(),
                hidden: false,
                default_bgm: None,
                scenes: vec![Scene {
                    id: "1-1".to_string(),
                    title: "テスト".to_string(),
                    view: SceneView::TopDown,
                    events: vec![Event::Dialog {
                        character: Some("カコ".to_string()),
                        expression: Some("suppin_1".to_string()),
                        position: Some("左".to_string()),
                        text: vec!["こんにちは。".to_string()],
                        voice_path: None,
                        font_family: None,
                        bubble_style: None,
                        fit: false,
                        depth: None,
                    }],
                }],
            }],
        };

        let output = emit(&doc);
        assert!(output.contains("**カコ** (suppin_1, 左):"));
        assert!(output.contains("こんにちは。"));
    }

    // ===== Master data blocks (#174) =====

    #[test]
    fn emits_monster_block() {
        let doc = make_doc_with_event(Event::Monster(MonsterDef {
            id: "slime".to_string(),
            name: "スライム".to_string(),
            hp: 10,
            mp: 0,
            atk: 3,
            def_value: 1,
            agi: 2,
            exp: 2,
            gold: 1,
            sprite: Some("monsters/slime.png".to_string()),
            poses: Some(std::collections::BTreeMap::from([(
                "hurt".to_string(),
                "monsters/slime-hurt.png".to_string(),
            )])),
            builtin: None,
            actions: Some(vec![
                "条件=初手 候補=こうげき".to_string(),
                "候補=こうげき:3 | 墨:1".to_string(),
            ]),
            counters: Some(vec!["条件=受けた=物理 候補=こうげき".to_string()]),
            on_death: Some("候補=自爆".to_string()),
            size: Some(MonsterSize { w: 2, h: 1 }),
            scale: Some(0.5),
            level: Some(25),
            affinity: Some(MonsterAffinity {
                weak: vec!["ice".to_string(), "water".to_string()],
                halve: vec![],
                nullify: vec!["wind".to_string()],
                absorb: vec!["thunder".to_string()],
            }),
            loot: Some(Box::new(MonsterLoot {
                drops: Some(vec!["potion 確率=25".to_string(), "ether".to_string()]),
                steal: Some(vec!["potion 確率=80".to_string()]),
                steal_rare: Some(vec!["elixir".to_string()]),
                steal_limit: Some("2".to_string()),
            })),
        }));
        let out = emit(&doc);
        assert!(out.contains("ドロップ: potion 確率=25\nドロップ: ether\nぬすむ: potion 確率=80\nぬすむレア: elixir\nぬすむ回数: 2\n"));
        assert!(out.contains("行動: 条件=初手 候補=こうげき\n行動: 候補=こうげき:3 | 墨:1\n"));
        assert!(out.contains("反撃: 条件=受けた=物理 候補=こうげき\n死亡時: 候補=自爆\n"));
        assert!(out.contains("ポーズ: hurt=monsters/slime-hurt.png"));
        assert!(out.contains("サイズ: 2x1\n倍率: 0.5\nレベル: 25\n"));
        assert!(out.contains("弱点: ice, water\n無効: wind\n吸収: thunder\n"));
        assert!(!out.contains("半減:"));
        assert!(out.contains("[モンスター slime]"));
        assert!(out.contains("名前: スライム"));
        assert!(out.contains("HP: 10"));
        assert!(out.contains("ATK: 3"));
        assert!(out.contains("DEF: 1"));
        assert!(out.contains("スプライト: monsters/slime.png"));
        assert!(out.contains("[/モンスター]"));
        // MP は 0 のとき省略
        assert!(!out.contains("MP: 0"));
    }

    #[test]
    fn emits_item_block_with_effect() {
        let doc = make_doc_with_event(Event::Item(ItemDef {
            id: "やくそう".to_string(),
            name: "やくそう".to_string(),
            kind: "回復".to_string(),
            price: Some(8),
            effect: Some("heal 30".to_string()),
            builtin: None,
            equip_bonus: None,
            equippable_by: None,
            elements: vec![],
            abilities: None,
            count: None,
            description: None,
            category: None,
            field_use: None,
            key: None,
            shop_kind: None,
            owner: None,
            base_price: None,
            unlock_flag: None,
            image: None,
            locked_message: None,
        }));
        let out = emit(&doc);
        assert!(out.contains("[アイテム やくそう]"));
        assert!(out.contains("名前: やくそう"));
        assert!(out.contains("種別: 回復"));
        assert!(out.contains("価格: 8"));
        assert!(out.contains("効果: heal 30"));
        assert!(out.contains("[/アイテム]"));
    }

    #[test]
    fn emits_equipment_item_block() {
        let doc = make_doc_with_event(Event::Item(ItemDef {
            id: "katana".to_string(),
            name: "かたな".to_string(),
            kind: "武器".to_string(),
            price: None,
            effect: None,
            builtin: None,
            equip_bonus: Some("atk+5".to_string()),
            equippable_by: Some(vec!["hero".to_string(), "ally".to_string()]),
            elements: vec!["fire".to_string(), "ice".to_string()],
            abilities: Some(vec!["slash".to_string(), "guard".to_string()]),
            count: None,
            description: None,
            category: None,
            field_use: None,
            key: None,
            shop_kind: None,
            owner: None,
            base_price: None,
            unlock_flag: None,
            image: None,
            locked_message: None,
        }));
        let out = emit(&doc);
        assert!(out.contains(
            "[アイテム katana]\n名前: かたな\n種別: 武器\n属性: fire, ice\n装備時: atk+5\n装備可: hero, ally\nわざ: slash\nわざ: guard\n[/アイテム]"
        ));
    }

    #[test]
    fn emits_spell_block_with_builtin() {
        let doc = make_doc_with_event(Event::Spell(SpellDef {
            id: "ザラキ".to_string(),
            name: "ザラキ".to_string(),
            mp: 8,
            target: "敵全体".to_string(),
            effect: None,
            builtin: Some("zaraki".to_string()),
            school: None,
            multi_target: false,
            tags: None,
            description: None,
            field_use: None,
        }));
        let out = emit(&doc);
        assert!(out.contains("[呪文 ザラキ]"));
        assert!(out.contains("MP: 8"));
        assert!(out.contains("対象: 敵全体"));
        assert!(out.contains("builtin: zaraki"));
        assert!(out.contains("[/呪文]"));
    }

    #[test]
    fn emits_spell_block_with_multi_target() {
        let doc = make_doc_with_event(Event::Spell(SpellDef {
            id: "メラ".to_string(),
            name: "メラ".to_string(),
            mp: 2,
            target: "敵単体".to_string(),
            effect: Some("damage 8..14".to_string()),
            builtin: None,
            school: None,
            multi_target: true,
            tags: Some(vec!["火".to_string(), "魔法".to_string()]),
            description: None,
            field_use: None,
        }));
        let out = emit(&doc);
        assert!(
            out.contains("対象: 敵単体\n全体化: 可\n効果: damage 8..14\nタグ: 火, 魔法\n[/呪文]")
        );
    }

    #[test]
    fn emits_skill_block() {
        let doc = make_doc_with_event(Event::Skill(SkillDef {
            id: "ink".to_string(),
            name: "すみはき".to_string(),
            target: "相手全体".to_string(),
            effect: Some("damage 3..5".to_string()),
            builtin: None,
            message: Some("{user}は 墨を はいた！".to_string()),
            telegraph: None,
            summon_id: Some("ink_beast".to_string()),
            tags: Some(vec!["ぬすむ".to_string()]),
            learns: Some("flame".to_string()),
        }));
        let out = emit(&doc);
        assert!(out.contains("[特技 ink]"));
        assert!(out.contains("名前: すみはき"));
        assert!(out.contains("対象: 相手全体"));
        assert!(out.contains("効果: damage 3..5"));
        assert!(out.contains("メッセージ: {user}は 墨を はいた！"));
        assert!(out.contains("召喚獣id: ink_beast\nタグ: ぬすむ\n覚える: flame\n[/特技]"));
        assert!(!out.contains("MP:"));
        assert!(out.contains("[/特技]"));
    }

    #[test]
    fn emits_job_block() {
        let doc = make_doc_with_event(Event::Job(JobDef {
            id: "nurse".to_string(),
            name: "看護師".to_string(),
            description: Some("守りに強い".to_string()),
            equip_bonus: Some("def+3".to_string()),
            elements: vec!["water".to_string()],
            conversions: Some(vec![
                "ぬすむ => 回数=2".to_string(),
                "火 => type=fire".to_string(),
            ]),
        }));
        let out = emit(&doc);
        assert!(out.contains(
            "[ジョブ nurse]\n名前: 看護師\n説明: 守りに強い\n属性: water\n装備時: def+3\n変換: ぬすむ => 回数=2\n変換: 火 => type=fire\n[/ジョブ]"
        ));
    }

    #[test]
    fn emits_magicite_block() {
        let doc = make_doc_with_event(Event::Magicite(MagiciteDef {
            id: "sea".to_string(),
            name: "日本海の石".to_string(),
            summon: Some("日本海の召喚獣".to_string()),
            elements: vec!["water".to_string(), "ice".to_string()],
            target: "相手全体".to_string(),
            effect: Some("damage 20..30 type=water".to_string()),
            builtin: None,
            message: None,
            mp: 6,
            equip_bonus: Some("hp+20".to_string()),
            growth: Some("hp+2".to_string()),
            equippable_by: Some(vec!["hero".to_string(), "ally".to_string()]),
            summon_id: Some("S001".to_string()),
        }));
        let out = emit(&doc);
        assert!(out
            .contains("[魔石 sea]\n名前: 日本海の石\n召喚獣: 日本海の召喚獣\n属性: water, ice\n"));
        assert!(out.contains("対象: 相手全体\n消費MP: 6\n効果: damage 20..30 type=water\n"));
        assert!(
            out.contains("装備時: hp+20\n成長: hp+2\n装備可: hero, ally\n召喚獣id: S001\n[/魔石]")
        );
        assert!(!out.contains("メッセージ:"));
    }

    #[test]
    fn emits_summon_block() {
        let doc = make_doc_with_event(Event::Summon(SummonDef {
            id: "S001".to_string(),
            name: "日本海の召喚獣".to_string(),
            elements: vec!["water".to_string()],
            image: Some("summons/S001.webp".to_string()),
            facing: Some("left".to_string()),
            se: Some("se/wave.ogg".to_string()),
            imaginary: true,
            target: Some("相手全体".to_string()),
            effect: Some("damage 20..30 type=water".to_string()),
            builtin: None,
            message: None,
        }));
        let out = emit(&doc);
        assert!(out.contains(
            "[召喚獣 S001]\n名前: 日本海の召喚獣\n属性: water\n画像: summons/S001.webp\n向き: 左\n効果音: se/wave.ogg\n想像: はい\n"
        ));
        assert!(out.contains("対象: 相手全体\n効果: damage 20..30 type=water\n[/召喚獣]"));
        // 省略できる欄・偽の想像は出さない
        let plain = make_doc_with_event(Event::Summon(SummonDef {
            id: "p".to_string(),
            name: "ただの".to_string(),
            elements: vec![],
            image: None,
            facing: None,
            se: None,
            imaginary: false,
            target: None,
            effect: None,
            builtin: None,
            message: None,
        }));
        let out2 = emit(&plain);
        assert!(out2.contains("[召喚獣 p]\n名前: ただの\n[/召喚獣]"));
        assert!(!out2.contains("想像"));
    }

    #[test]
    fn emits_status_block() {
        let doc = make_doc_with_event(Event::Status(StatusDef {
            id: "poison".to_string(),
            name: "どく".to_string(),
            duration: Some("5".to_string()),
            tick_damage: Some("1/16".to_string()),
            action: None,
            reverse: Some("回復, ダメージ".to_string()),
            cure: Some("被ダメージ".to_string()),
            expire: Some("戦闘不能".to_string()),
        }));
        let out = emit(&doc);
        assert!(out.contains("[状態 poison]\n名前: どく\n持続: 5\n継続ダメージ: 1/16\n"));
        assert!(out.contains("反転: 回復, ダメージ\n解除: 被ダメージ\n満了: 戦闘不能\n[/状態]"));
        assert!(!out.contains("行動:"));
    }

    #[test]
    fn round_trip_master_blocks() {
        // parse → emit → parse がフィールド一致で安定することを確認
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## data: マスター\n\n[モンスター slime]\n名前: スライム\nHP: 10\nATK: 3\nDEF: 1\nAGI: 2\nEXP: 2\nGOLD: 1\n[/モンスター]\n\n[呪文 ホイミ]\n名前: ホイミ\nMP: 4\n対象: 味方単体\n効果: heal 15..25\n[/呪文]\n\n[アイテム やくそう]\n名前: やくそう\n種別: 回復\n価格: 8\n効果: heal 30\n[/アイテム]\n\n[特技 ink]\n名前: すみはき\n対象: 相手全体\n効果: damage 3..5\nメッセージ: {user}は 墨を はいた！\n予兆: ふるえている\n[/特技]\n\n[状態 poison]\n名前: どく\n持続: 4\n継続ダメージ: 1/16\n反転: 回復\n解除: 被ダメージ\n満了: 戦闘不能\n[/状態]\n";
        let doc1 = crate::parser::parse(input);
        let emitted = emit(&doc1);
        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(doc1, doc2, "master data round-trip should be stable");
    }

    #[test]
    fn round_trip_battle_script_block_and_event_command() {
        // [戦闘] (#741): 敵・味方・ルール行（書いた順）と、[イベント] の [戦闘: id] が parse → emit → parse で安定する
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## data: マスター\n\n[戦闘 noto]\n名前: 能登の海\n敵: boss\n味方: hero\n味方: ally, ally2\n強制: 条件=ターン>=2 対象=boss HP=50% 付与=doom 文=ふんばった\n固定: 結果=敗北 上限ターン=8\n台詞: 条件=開始 話者=水 文=……\n勝利時: フラグ=won=true 次=after\n[/戦闘]\n\n## map: m\n\n[イベント go]\n開始だ。\n[戦闘: noto]\n終わった。\n[/イベント]\n";
        let doc1 = crate::parser::parse(input);
        let emitted = emit(&doc1);
        assert!(emitted.contains("[戦闘 noto]\n名前: 能登の海\n敵: boss\n味方: hero\n味方: ally, ally2\n強制: 条件=ターン>=2 対象=boss HP=50% 付与=doom 文=ふんばった\n固定: 結果=敗北 上限ターン=8\n台詞: 条件=開始 話者=水 文=……\n勝利時: フラグ=won=true 次=after\n[/戦闘]"));
        assert!(emitted.contains("[戦闘: noto]\n"));
        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(doc1, doc2, "battle script round-trip should be stable");
    }

    #[test]
    fn round_trip_character_height_ratio() {
        // frontmatter の character_height_ratio (#360) が parse → emit → parse で保持されること。
        // character_y_ratio(#308) と同型の per-game 数値設定。emit は quote なしの数値行で出す。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_height_ratio: 0.8\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc1 = crate::parser::parse(input);
        assert_eq!(
            doc1.character_height_ratio,
            Some(0.8),
            "frontmatter の character_height_ratio が数値で parse されること"
        );

        let emitted = emit(&doc1);
        assert!(
            emitted.contains("character_height_ratio: 0.8"),
            "emit 出力に character_height_ratio が含まれること（quote なしの数値）: {emitted}"
        );

        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(
            doc2.character_height_ratio,
            Some(0.8),
            "round-trip で character_height_ratio が保持される"
        );
        assert_eq!(
            doc1, doc2,
            "character_height_ratio round-trip should be stable"
        );
    }

    #[test]
    fn round_trip_character_height_ratios() {
        // frontmatter の character_height_ratios (#364) が parse → emit → parse で保持されること。
        // expressions= と同じ「カンマ区切り key:value」書式。emit はキーでソートして決定的に出す。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_height_ratios: theo:0.65,hue:0.68\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc1 = crate::parser::parse(input);
        assert_eq!(
            doc1.character_height_ratios.get("theo"),
            Some(&0.65),
            "frontmatter の character_height_ratios から theo の比率が parse されること"
        );
        assert_eq!(
            doc1.character_height_ratios.get("hue"),
            Some(&0.68),
            "frontmatter の character_height_ratios から hue の比率が parse されること"
        );
        assert_eq!(doc1.character_height_ratios.len(), 2);

        let emitted = emit(&doc1);
        assert!(
            emitted.contains("character_height_ratios: hue:0.68,theo:0.65"),
            "emit 出力はキーでソートされた character_height_ratios を含むこと: {emitted}"
        );

        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(
            doc1, doc2,
            "character_height_ratios round-trip should be stable"
        );
    }

    #[test]
    fn character_height_ratios_emit_sorts_by_utf8_byte_order_including_japanese_keys() {
        // #364: 3 キー以上、日本語キー混在でも UTF-8 バイト順で決定的にソートされること。
        // ASCII "theo"(0x74..) < ひらがな "あ"(E3 81 82) < 漢字 "長老"(E9 95 B7) の順。
        // 入力の記述順はあえて期待ソート順と違えて、単なる echo でなく実ソートを縛る。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_height_ratios: 長老:0.5,theo:0.7,あ:0.6\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc = crate::parser::parse(input);
        assert_eq!(doc.character_height_ratios.len(), 3);
        let emitted = emit(&doc);
        assert!(
            emitted.contains("character_height_ratios: theo:0.7,あ:0.6,長老:0.5"),
            "emit should sort keys by UTF-8 byte order (ASCII < あ < 長老): {emitted}"
        );
    }

    #[test]
    fn character_height_ratios_emit_omits_singular_line_when_only_plural_set() {
        // #364: character_height_ratio（単数形）が None・character_height_ratios（複数形）のみ
        // 設定されているとき、単数形の行は出さず複数形の行だけを出す。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_height_ratios: theo:0.65\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc = crate::parser::parse(input);
        assert_eq!(doc.character_height_ratio, None);
        let emitted = emit(&doc);
        assert!(
            !emitted.contains("character_height_ratio: "),
            "singular line must not appear when unset: {emitted}"
        );
        assert!(emitted.contains("character_height_ratios: theo:0.65"));
    }

    #[test]
    fn character_height_ratios_emit_omits_line_when_map_empty() {
        // #364: character_height_ratios が空マップのとき frontmatter に行を出さない。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc = crate::parser::parse(input);
        assert!(doc.character_height_ratios.is_empty());
        let emitted = emit(&doc);
        assert!(
            !emitted.contains("character_height_ratios:"),
            "empty map must not emit a line: {emitted}"
        );
    }

    #[test]
    fn character_height_ratios_emit_integer_value_formats_without_decimal_and_round_trips() {
        // #364: 整数値 (1.0) は "theo:1"（小数点なし）で emit され、round-trip でも 1.0 に戻ること。
        // Rust の f64 Display は 1.0 → "1"（character_y_ratio の整数値 emit テストと同じ規約）。
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_height_ratios: theo:1\n---\n\n## 1-1: シーン\n\nナレ。\n";
        let doc1 = crate::parser::parse(input);
        assert_eq!(doc1.character_height_ratios.get("theo"), Some(&1.0));
        let emitted = emit(&doc1);
        assert!(
            emitted.contains("character_height_ratios: theo:1"),
            "whole-number ratio should emit without decimal point: {emitted}"
        );
        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(
            doc1, doc2,
            "integer-valued character_height_ratios round-trip should be stable"
        );
    }

    fn make_doc_with_event(event: Event) -> Document {
        Document {
            engine: "name-name".to_string(),
            aspect_ratio: "16:9".to_string(),
            choice_style: None,
            font_family: None,
            font_size: None,
            dialog_style: None,
            raycast_palette: None,
            protagonist: None,
            character_y_ratio: None,
            character_height_ratio: None,
            character_height_ratios: std::collections::HashMap::new(),
            character_scale: None,
            character_fade_ms: None,
            character_move_ms: None,
            background_fade_ms: None,
            event_image_fade_ms: None,
            event_image_transition: EventImageTransition::default(),
            background_color: None,
            skip_enabled: None,
            debug_enabled: None,
            speaker_nudge: None,
            auto_play: None,
            seekbar_color: None,
            fullscreen_toggle: None,
            fullscreen_toggle_color: None,
            split_layout: None,
            sentence_per_page: None,
            pixel_art: None,
            header: None,
            fullscreen_image: None,
            telop_reserve: None,
            battle_layout: None,
            battle_background: None,
            sprite_style: None,
            sprite_style_base_back_edge: None,
            window_style: None,
            battle_background_tone: None,
            battle_background_dof: None,
            battle_log_typewriter: None,
            battle_presentation: None,
            battle_horizon: None,
            battle_perspective: None,
            battle_foreground: None,
            battle_atb: None,
            battle_atb_mode: None,
            battle_command_layout: None,
            battle_command_labels: None,
            battle_commands: None,
            battle_transition: None,
            battle_motion: None,
            battle_enemy_list: None,
            field_emotions: None,
            battle_effects: None,
            battle_enemy_grid: None,
            battle_enemy_window_overlap: None,
            battle_enemy_grid_align: None,
            field_menu_use_message: None,
            field_menu_status_layout: None,
            field_menu_exp: None,
            battle_enemy_grid_extent: None,
            battle_enemy_window_overlap_bottom: None,
            battle_party_layout: None,
            battle_text_overflow: None,
            trace: None,
            battle_atb_switch: None,
            battle_target_cursor: None,
            battle_weak_threshold: None,
            dialog_font_size: None,
            dialog_window_height: None,
            dialog_name_style: None,
            chapters: vec![Chapter {
                number: 1,
                title: "test".to_string(),
                hidden: false,
                default_bgm: None,
                scenes: vec![Scene {
                    id: "data".to_string(),
                    title: "マスター".to_string(),
                    view: SceneView::TopDown,
                    events: vec![event],
                }],
            }],
        }
    }

    // ===== Encounter (#172) =====

    #[test]
    fn emits_encounter_rate_and_groups_after_map() {
        let map = RpgMapData {
            width: 3,
            height: 3,
            tile_size: 32,
            tiles: vec![vec![0; 3]; 3],
            wall_heights: None,
            floor_heights: None,
            ceiling_heights: None,
            encounter_rate: Some(16),
            encounter_groups: Some(vec!["slime".into(), "slime+ghost".into()]),
        };
        let doc = make_doc_with_event(Event::RpgMap(map));
        let out = emit(&doc);
        assert!(out.contains("[エンカウント率: 1/16]"));
        assert!(out.contains("[エンカウント群: slime, slime+ghost]"));
    }

    #[test]
    fn encounter_rate_zero_emits_zero_form() {
        let map = RpgMapData {
            width: 3,
            height: 3,
            tile_size: 32,
            tiles: vec![vec![0; 3]; 3],
            wall_heights: None,
            floor_heights: None,
            ceiling_heights: None,
            encounter_rate: Some(0),
            encounter_groups: None,
        };
        let doc = make_doc_with_event(Event::RpgMap(map));
        let out = emit(&doc);
        assert!(out.contains("[エンカウント率: 0]"));
        assert!(!out.contains("1/0"));
    }

    #[test]
    fn round_trip_encounter() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## m: m\n\n[マップ 3x3 タイル=32]\nGGG\nGGG\nGGG\n[/マップ]\n[エンカウント率: 1/16]\n[エンカウント群: slime, ghost]\n";
        let doc1 = crate::parser::parse(input);
        let emitted = emit(&doc1);
        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(doc1, doc2, "encounter round-trip should be stable");
    }

    #[test]
    fn round_trip_jump() {
        let input = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: a\n\n**主人公**:\nおわり。\n\n[条件: f]\n[ジャンプ: 2-1]\n[/条件]\n[ジャンプ: 1-2]\n";
        let doc1 = crate::parser::parse(input);
        let events = &doc1.chapters[0].scenes[0].events;
        assert_eq!(
            events[1],
            Event::Condition {
                flag: "f".to_string(),
                events: vec![Event::Jump {
                    target: "2-1".to_string()
                }]
            }
        );
        assert_eq!(
            events[2],
            Event::Jump {
                target: "1-2".to_string()
            }
        );
        let emitted = emit(&doc1);
        assert!(emitted.contains("[ジャンプ: 1-2]\n"));
        let doc2 = crate::parser::parse(&emitted);
        assert_eq!(doc1, doc2, "jump round-trip should be stable");
    }
}
