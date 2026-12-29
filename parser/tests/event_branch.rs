//! #1069 `[イベント]` の `[フラグ:]` `[条件:]` `[ジャンプ:]` `[選択]` の parse / emit。

use name_name_parser::emitter::emit;
use name_name_parser::models::*;
use name_name_parser::parser::parse;

const HEAD: &str = "---\nengine: name-name\nchapter: 1\ntitle: \"test\"\n---\n\n## 1-1: t\n\n";

fn commands(body: &str) -> Vec<EventCommand> {
    let doc = parse(&format!("{HEAD}[イベント e]\n{body}\n[/イベント]\n"));
    match &doc.chapters[0].scenes[0].events[0] {
        Event::RpgEvent { commands, .. } => commands.clone(),
        other => panic!("expected RpgEvent, got {other:?}"),
    }
}

fn say(character: Option<&str>, text: &str) -> EventCommand {
    EventCommand::Dialog {
        character: character.map(str::to_string),
        text: vec![text.to_string()],
    }
}

fn flag(name: &str, value: FlagValue) -> EventCommand {
    EventCommand::Flag {
        name: name.to_string(),
        value,
    }
}

fn option(text: &str, jump: &str, condition: Option<&str>, cleared: Option<&str>) -> ChoiceOption {
    ChoiceOption {
        text: text.to_string(),
        jump: jump.to_string(),
        condition: condition.map(str::to_string),
        cleared: cleared.map(str::to_string),
    }
}

const ALL: &str = "[フラグ: 許可 = true]
[条件: 許可]
[フラグ: 回数 = 2]
[条件: 回数]
[ジャンプ: 奥]
[/条件]
[フラグ: 名前 = \"ねこ\"]
[/条件]
[選択: 列=2]
- はい → 通行 [条件: 地図] [完了: 済]
- いいえ → 断る
[/選択]
[ジャンプ: 終り]";

#[test]
fn four_notations_become_commands_keeping_order_and_nesting() {
    assert_eq!(
        commands(ALL),
        vec![
            flag("許可", FlagValue::Bool(true)),
            EventCommand::Condition {
                flag: "許可".to_string(),
                commands: vec![
                    flag("回数", FlagValue::Number(2.0)),
                    EventCommand::Condition {
                        flag: "回数".to_string(),
                        commands: vec![EventCommand::Jump {
                            target: "奥".to_string()
                        }],
                    },
                    flag("名前", FlagValue::String("ねこ".to_string())),
                ],
            },
            EventCommand::Choice {
                options: vec![
                    option("はい", "通行", Some("地図"), Some("済")),
                    option("いいえ", "断る", None, None),
                ],
                columns: Some(2),
            },
            EventCommand::Jump {
                target: "終り".to_string()
            },
        ]
    );
}

#[test]
fn flag_line_closes_the_dialog_before_it() {
    assert_eq!(
        commands("**カコ**:\n前\n[フラグ: f = true]\n後"),
        vec![
            say(Some("カコ"), "前"),
            flag("f", FlagValue::Bool(true)),
            say(Some("カコ"), "後"),
        ]
    );
}

#[test]
fn choice_option_line_closes_the_dialog_before_it() {
    assert_eq!(
        commands("**カコ**:\n前\n- はい → s2\n後"),
        vec![say(Some("カコ"), "前"), say(Some("カコ"), "後")]
    );
}

#[test]
fn plain_line_after_flag_and_around_condition_keeps_the_speaker() {
    assert_eq!(
        commands("**カコ**:\n一\n[フラグ: f = true]\n二\n[条件: f]\n三\n[/条件]\n四"),
        vec![
            say(Some("カコ"), "一"),
            flag("f", FlagValue::Bool(true)),
            say(Some("カコ"), "二"),
            EventCommand::Condition {
                flag: "f".to_string(),
                commands: vec![say(Some("カコ"), "三")],
            },
            say(Some("カコ"), "四"),
        ]
    );
}

#[test]
fn plain_line_after_wait_keeps_the_speaker() {
    assert_eq!(
        commands("**カコ**:\n一\n[待機: 100]\n二"),
        vec![
            say(Some("カコ"), "一"),
            EventCommand::Wait { ms: 100 },
            say(Some("カコ"), "二"),
        ]
    );
}

#[test]
fn branch_commands_survive_parse_emit_parse() {
    let body = format!("**カコ**:\n一\n[フラグ: f = false]\n二\n[条件: f]\n三\n[/条件]\n四\n{ALL}");
    let first = parse(&format!("{HEAD}[イベント e]\n{body}\n[/イベント]\n"));
    let second = parse(&emit(&first));
    assert_eq!(
        second.chapters[0].scenes[0].events,
        first.chapters[0].scenes[0].events
    );
}

#[test]
fn expression_change_line_is_not_body_text_and_takes_over_the_speaker() {
    assert_eq!(
        commands("**カコ**:\n前\n**トモ** → 笑顔:\n後"),
        vec![say(Some("カコ"), "前"), say(Some("トモ"), "後")]
    );
}
