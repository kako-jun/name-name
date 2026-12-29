//! #1298: 話者を書かない行は直前の文の話し手を引き継ぎ、なければナレーション。
//!
//! | 直前の文 \ 区切り | 改行 | 空行 | `---` | 指示行 |
//! |---|---|---|---|---|
//! | なし（場面・イベントの冒頭） | 地の文 | 地の文 | 地の文 | 地の文 |
//! | 話者の台詞 | その話者 | その話者 | その話者 | その話者 |
//! | `>` の地の文 | 地の文 | 地の文 | 地の文 | 地の文 |
//!
//! 場所はノベル本文・`[条件:]` の中と後・`[イベント]`。

use name_name_parser::{
    emitter::emit,
    models::{Event, EventCommand},
    parser::parse,
};

const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: t\n\n";

fn events(body: &str) -> Vec<Event> {
    parse(&format!("{HEAD}{body}")).chapters[0].scenes[0]
        .events
        .clone()
}

/// 本文を `話者:本文` にして原稿の順に並べる（地の文の話者は `-`。条件の中も展開する）
fn lines(events: &[Event]) -> Vec<String> {
    events
        .iter()
        .flat_map(|e| match e {
            Event::Dialog {
                character, text, ..
            } => vec![format!(
                "{}:{}",
                character.as_deref().unwrap_or("?"),
                text.join("/")
            )],
            Event::Narration { text, .. } => vec![format!("-:{}", text.join("/"))],
            Event::Condition { events, .. } => lines(events),
            _ => vec![],
        })
        .collect()
}

fn command_lines(commands: &[EventCommand]) -> Vec<String> {
    commands
        .iter()
        .flat_map(|c| match c {
            EventCommand::Dialog { character, text } => vec![format!(
                "{}:{}",
                character.as_deref().unwrap_or("?"),
                text.join("/")
            )],
            EventCommand::Narration { text } => vec![format!("-:{}", text.join("/"))],
            EventCommand::Condition { commands, .. } => command_lines(commands),
            _ => vec![],
        })
        .collect()
}

/// 最初の `[イベント]` の本文
fn event_lines(body: &str) -> Vec<String> {
    events(body)
        .iter()
        .find_map(|e| match e {
            Event::RpgEvent { commands, .. } => Some(command_lines(commands)),
            _ => None,
        })
        .expect("イベントがある")
}

#[test]
fn scene_head_line_is_narration() {
    assert_eq!(lines(&events("一\n")), ["-:一"]);
}

#[test]
fn new_scene_does_not_inherit_the_speaker() {
    let doc = parse(&format!("{HEAD}**A**:\n一\n\n## 1-2: u\n\n二\n"));
    assert_eq!(lines(&doc.chapters[0].scenes[1].events), ["-:二"]);
}

#[test]
fn line_right_after_narration_line_is_narration() {
    assert_eq!(
        lines(&events("**A**:\n一\n\n> 二\n三\n")),
        ["A:一", "-:二", "-:三"]
    );
}

#[test]
fn blank_line_continuation_keeps_position_fit_and_depth() {
    let evs = events("**A** (x, 左, フィット, depth: 2):\n一\n\n二\n");
    assert!(matches!(
        &evs[1],
        Event::Dialog { expression: Some(x), position: Some(p), fit: true, depth: Some(d), .. }
            if x == "x" && p == "左" && *d == 2.0
    ));
}

#[test]
fn page_break_keeps_the_speaker() {
    assert_eq!(lines(&events("**A**:\n一\n---\n二\n")), ["A:一", "A:二"]);
}

#[test]
fn entrance_line_does_not_change_the_speaker() {
    assert_eq!(
        lines(&events("**A**:\n一\n\n[登場: B]\n二\n")),
        ["A:一", "A:二"]
    );
}

#[test]
fn narration_inside_condition_carries_past_the_closing_tag() {
    assert_eq!(
        lines(&events("**A**:\n一\n[条件: f]\n> 二\n[/条件]\n三\n")),
        ["A:一", "-:二", "-:三"]
    );
}

#[test]
fn nested_condition_carries_the_speaker_in_and_out() {
    assert_eq!(
        lines(&events(
            "**A**:\n一\n[条件: f]\n[条件: g]\n二\n**B**:\n三\n[/条件]\n四\n[/条件]\n五\n"
        )),
        ["A:一", "A:二", "B:三", "B:四", "B:五"]
    );
}

#[test]
fn scene_head_condition_line_is_narration() {
    assert_eq!(lines(&events("[条件: f]\n一\n[/条件]\n")), ["-:一"]);
}

#[test]
fn event_head_does_not_inherit_the_novel_speaker() {
    assert_eq!(
        event_lines("**A**:\n一\n\n[イベント e]\n二\n[/イベント]\n"),
        ["-:二"]
    );
}

#[test]
fn event_speaker_does_not_leak_into_the_novel() {
    assert_eq!(
        lines(&events(
            "**A**:\n一\n\n[イベント e]\n**B**:\n二\n[/イベント]\n三\n"
        )),
        ["A:一", "A:三"]
    );
}

#[test]
fn line_after_narration_in_event_is_narration() {
    assert_eq!(
        event_lines("[イベント e]\n**A**:\n一\n> 二\n三\n[/イベント]\n"),
        ["A:一", "-:二", "-:三"]
    );
}

#[test]
fn nested_condition_in_event_carries_the_speaker_in_and_out() {
    assert_eq!(
        event_lines(
            "[イベント e]\n**A**:\n一\n[条件: f]\n[条件: g]\n二\n> 三\n[/条件]\n四\n[/条件]\n五\n[/イベント]\n"
        ),
        ["A:一", "A:二", "-:三", "-:四", "-:五"]
    );
}

// --- 公開済みの脚本を壊さない側 ---

#[test]
fn line_before_the_first_scene_is_not_body_text() {
    let doc = parse("---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\nメモ\n\n## 1-1: t\n");
    assert_eq!(doc.chapters[0].scenes[0].events, vec![]);
}

#[test]
fn frontmatter_only_document_has_no_text() {
    let doc = parse("---\nengine: name-name\nchapter: 1\ntitle: t\n---\n");
    assert!(doc
        .chapters
        .iter()
        .flat_map(|c| &c.scenes)
        .all(|s| s.events.is_empty()));
}

#[test]
fn master_block_body_is_not_text() {
    assert_eq!(
        lines(&events(
            "[モンスター m]\n名前: M\nHP: 1\n[/モンスター]\n後\n"
        )),
        ["-:後"]
    );
}

#[test]
fn master_block_missing_a_required_key_is_dropped_whole() {
    assert_eq!(
        lines(&events("[モンスター m]\nHP: 1\n[/モンスター]\n後\n")),
        ["-:後"]
    );
}

#[test]
fn known_directive_with_a_closing_tag_keeps_the_lines_between() {
    assert_eq!(lines(&events("[背景: a.webp]\n一\n[/背景]\n")), ["-:一"]);
}

#[test]
fn unknown_block_is_not_closed_across_a_scene_heading() {
    let doc = parse(&format!("{HEAD}[ホゲ a]\n一\n\n## 1-2: u\n\n[/ホゲ]\n"));
    assert_eq!(lines(&doc.chapters[0].scenes[0].events), ["-:一"]);
}

#[test]
fn unknown_block_containing_another_unknown_block_is_dropped_whole() {
    assert_eq!(
        lines(&events(
            "[ホゲ a]\n[フガ b]\n一\n[/フガ]\n二\n[/ホゲ]\n三\n"
        )),
        ["-:三"]
    );
}

#[test]
fn unknown_block_inside_condition_is_dropped_whole() {
    assert_eq!(
        lines(&events("[条件: f]\n[ホゲ a]\n一\n[/ホゲ]\n二\n[/条件]\n")),
        ["-:二"]
    );
}

#[test]
fn unknown_block_inside_event_is_dropped_whole() {
    assert_eq!(
        event_lines("[イベント e]\n[ホゲ a]\n**B**:\n一\n[/ホゲ]\n二\n[/イベント]\n"),
        ["-:二"]
    );
}

// --- parse → emit → parse ---

/// 依存を足さないための線形合同法
struct Rng(u64);

impl Rng {
    fn next(&mut self, n: u64) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1);
        (self.0 >> 33) % n
    }
}

/// `options` が true なら話者行に表情・位置を付ける（話者ごとに固定）。false なら表情変更の行を混ぜる。
/// 両方の混在と、本文の無い話者行の連続は、往復で崩れる組み合わせがあるため作らない。
fn random_body(rng: &mut Rng, depth: u32, options: bool, out: &mut String) {
    for i in 0..(2 + rng.next(6)) {
        match rng.next(8) {
            0 if options => out.push_str("**A** (x, 左):\nあ\n"),
            0 => out.push_str("**A**:\nあ\n"),
            1 if options => out.push_str("**B** (z, 右, フィット):\nい\n"),
            1 => out.push_str("**B**:\nい\n"),
            2 => out.push_str(&format!("> 地{i}\n")),
            3 => out.push('\n'),
            4 => out.push_str("[フラグ: f = true]\n"),
            5 if depth < 2 => {
                out.push_str("[条件: f]\n");
                random_body(rng, depth + 1, options, out);
                out.push_str("[/条件]\n");
            }
            6 if !options => out.push_str("**A** → y:\n"),
            _ => out.push_str(&format!("本文{i}\n")),
        }
    }
}

fn assert_round_trip(body: &str) {
    let first = parse(&format!("{HEAD}{body}"));
    let second = parse(&emit(&first));
    assert_eq!(
        second.chapters[0].scenes, first.chapters[0].scenes,
        "{body}"
    );
}

#[test]
fn random_novel_scripts_survive_round_trip() {
    for seed in 0..300 {
        let mut body = String::new();
        random_body(&mut Rng(seed), 0, seed % 2 == 0, &mut body);
        assert_round_trip(&body);
    }
}

#[test]
fn random_event_scripts_survive_round_trip() {
    for seed in 0..300 {
        let mut body = String::from("[イベント e]\n");
        random_body(&mut Rng(seed), 0, false, &mut body);
        body.push_str("[/イベント]\n");
        assert_round_trip(&body);
    }
}

// --- markdown の書き込み・壊れたブロック・往復 ---

#[test]
fn markdown_notes_without_a_speaker_are_not_text() {
    assert_eq!(
        lines(&events(
            "<!--\nメモ\n-->\n### 見出し\n```\ncode\n```\n一\n<!-- c -->\n二\n"
        )),
        ["-:一", "-:二"]
    );
}

#[test]
fn master_block_with_a_broken_header_is_dropped_whole() {
    assert_eq!(
        lines(&events("[モンスター ]\n名前: M\n[/モンスター]\n後\n")),
        ["-:後"]
    );
}

#[test]
fn nested_blocks_of_the_same_name_are_dropped_to_the_matching_close() {
    assert_eq!(
        lines(&events(
            "[ホゲ a]\n[ホゲ b]\n一\n[/ホゲ]\n二\n[/ホゲ]\n三\n"
        )),
        ["-:三"]
    );
}

#[test]
fn position_fit_and_depth_survive_round_trip() {
    assert_round_trip("**A** (x, 左, フィット, depth: 2):\n一\n\n**A** (x, 左):\n二\n");
}

#[test]
fn bodyless_speaker_line_survives_round_trip() {
    assert_round_trip("**A**:\n一\n\n**A**:\n\n**A**:\n");
}

#[test]
fn unreadable_master_block_without_a_close_drops_only_its_opening_line() {
    let doc = parse(&format!(
        "{HEAD}[モンスター m]\nHP: 1\n後\n\n## 1-2: u\n\n次\n"
    ));
    let scenes = &doc.chapters[0].scenes;
    assert_eq!(lines(&scenes[0].events), ["-:HP: 1/後"]);
    assert_eq!(lines(&scenes[1].events), ["-:次"]);
}

#[test]
fn event_body_with_an_arrow_is_not_an_expression_change() {
    assert_eq!(
        event_lines("[イベント e]\n**A**:\n**A→B** の順\n**十字キー** → 移動する\n[/イベント]\n"),
        ["A:**A→B** の順/**十字キー** → 移動する"]
    );
}

#[test]
fn comment_containing_a_scene_heading_shows_nothing() {
    for head in ["", "**A**:\n一\n\n"] {
        let doc = parse(&format!("{HEAD}{head}<!--\n## 1-2: u\n中身\n\n-->\n"));
        assert_eq!(
            lines(&doc.chapters[0].scenes[1].events),
            Vec::<String>::new()
        );
    }
}
