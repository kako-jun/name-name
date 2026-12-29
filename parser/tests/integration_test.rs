use name_name_parser::emitter;
use name_name_parser::models::*;
use name_name_parser::parser;

const SAMPLE_MARKDOWN: &str = r#"---
engine: name-name
chapter: 1
title: "プロローグ"
hidden: false
default_bgm: amehure.ogg
---

## 1-1: はじまり

[背景: radius/BG_COMMON_GRAD_3.png]
[BGM: amehure.ogg]
[暗転解除]

**カコ** (suppin_1, 左):
ちくしょう……。
なんで！

[SE: se_maoudamashii_onepoint26.ogg]

こうなるんだよぅ……ッ！

**トモ** (laugh_1, 右):
あなたを信じることはできない……。
だって……
そんなの絶対おかしいよ！

**トモ** → angry_1:
くけけけけけけけけけ。

[背景: radius/BG_KAKO_1_2.png]

それでよい。

[退場: トモ]
[場面転換]
[背景: radius/BG_COMMON_GRAD_3.png]

**カコ** (suppin_1, 左):
私は……

[BGM: snowsnow.ogg]
[暗転]
"#;

#[test]
fn test_parse_sample() {
    let doc = parser::parse(SAMPLE_MARKDOWN);

    assert_eq!(doc.engine, "name-name");
    assert_eq!(doc.chapters.len(), 1);

    let chapter = &doc.chapters[0];
    assert_eq!(chapter.number, 1);
    assert_eq!(chapter.title, "プロローグ");
    assert!(!chapter.hidden);
    assert_eq!(chapter.default_bgm, Some("amehure.ogg".to_string()));
    assert_eq!(chapter.scenes.len(), 1);

    let scene = &chapter.scenes[0];
    assert_eq!(scene.id, "1-1");
    assert_eq!(scene.title, "はじまり");

    let events = &scene.events;

    // [背景: radius/BG_COMMON_GRAD_3.png]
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
    // [BGM: amehure.ogg]
    assert_eq!(
        events[1],
        Event::Bgm {
            path: Some("amehure.ogg".to_string()),
            action: BgmAction::Play,
            fade_ms: None,
        }
    );
    // [暗転解除]
    assert_eq!(
        events[2],
        Event::Blackout {
            action: BlackoutAction::Off
        }
    );

    // **カコ** (suppin_1, 左): ちくしょう……。 / なんで！
    match &events[3] {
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
            assert_eq!(
                text,
                &vec!["ちくしょう⋯⋯。".to_string(), "なんで！".to_string()]
            );
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }

    // [SE: ...]
    assert_eq!(
        events[4],
        Event::Se {
            paths: vec!["se_maoudamashii_onepoint26.ogg".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );

    // こうなるんだよぅ……ッ！ (continuation of カコ)
    match &events[5] {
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
            assert_eq!(text, &vec!["こうなるんだよぅ⋯⋯ッ！".to_string()]);
        }
        other => panic!("Expected Dialog continuation, got {other:?}"),
    }

    // **トモ** (laugh_1, 右): ...
    match &events[6] {
        Event::Dialog {
            character,
            expression,
            position,
            text,
            ..
        } => {
            assert_eq!(character, &Some("トモ".to_string()));
            assert_eq!(expression, &Some("laugh_1".to_string()));
            assert_eq!(position, &Some("右".to_string()));
            assert_eq!(
                text,
                &vec![
                    "あなたを信じることはできない⋯⋯。".to_string(),
                    "だって⋯⋯".to_string(),
                    "そんなの絶対おかしいよ！".to_string(),
                ]
            );
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }

    // **トモ** → angry_1:
    assert_eq!(
        events[7],
        Event::ExpressionChange {
            character: "トモ".to_string(),
            expression: "angry_1".to_string(),
        }
    );

    // くけけけけけけけけけ。 (after expression change, uses トモ angry_1)
    match &events[8] {
        Event::Dialog {
            character,
            expression,
            position: _,
            text,
            ..
        } => {
            assert_eq!(character, &Some("トモ".to_string()));
            assert_eq!(expression, &Some("angry_1".to_string()));
            assert_eq!(text, &vec!["くけけけけけけけけけ。".to_string()]);
        }
        other => panic!("Expected Dialog after expression change, got {other:?}"),
    }

    // [背景: radius/BG_KAKO_1_2.png]
    assert_eq!(
        events[9],
        Event::Background {
            path: "radius/BG_KAKO_1_2.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );

    // それでよい。 (continuation of トモ)
    match &events[10] {
        Event::Dialog {
            character, text, ..
        } => {
            assert_eq!(character, &Some("トモ".to_string()));
            assert_eq!(text, &vec!["それでよい。".to_string()]);
        }
        other => panic!("Expected Dialog continuation, got {other:?}"),
    }

    // [退場: トモ]
    assert_eq!(
        events[11],
        Event::Exit {
            character: "トモ".to_string(),
            fade_ms: None,
            exit_direction: None,
        }
    );
    // [場面転換]
    assert_eq!(events[12], Event::SceneTransition);
    // [背景: ...]
    assert_eq!(
        events[13],
        Event::Background {
            path: "radius/BG_COMMON_GRAD_3.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );

    // **カコ** (suppin_1, 左): 私は……
    match &events[14] {
        Event::Dialog {
            character, text, ..
        } => {
            assert_eq!(character, &Some("カコ".to_string()));
            assert_eq!(text, &vec!["私は⋯⋯".to_string()]);
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }

    // [BGM: snowsnow.ogg]
    assert_eq!(
        events[15],
        Event::Bgm {
            path: Some("snowsnow.ogg".to_string()),
            action: BgmAction::Play,
            fade_ms: None,
        }
    );
    // [暗転]
    assert_eq!(
        events[16],
        Event::Blackout {
            action: BlackoutAction::On
        }
    );
}

#[test]
fn test_wait_display_complete_parse_and_round_trip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "表示完了待機"
---

## 1-1: シーン

[背景: bg.png]
[待機: 表示完了]
[待機: 700]
ナレ。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;

    assert!(matches!(events[1], Event::WaitDisplayComplete));
    assert_eq!(events[2], Event::Wait { ms: 700 });

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[待機: 表示完了]"),
        "emit に `[待機: 表示完了]` が含まれること: {emitted}"
    );
    assert!(
        emitted.contains("[待機: 700]"),
        "既存 `[待機: N]` が維持されること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc, doc2,
        "WaitDisplayComplete を含む round-trip が安定する"
    );
}

#[test]
fn test_roundtrip() {
    let doc = parser::parse(SAMPLE_MARKDOWN);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    // The documents should be structurally equal
    assert_eq!(doc, doc2);
}

#[test]
fn test_choice() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 選択テスト

[選択]
- 信じる → 1-3
- 信じない → 1-4
[/選択]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Choice { options, columns } => {
            assert_eq!(options.len(), 2);
            assert_eq!(options[0].text, "信じる");
            assert_eq!(options[0].jump, "1-3");
            assert_eq!(options[1].text, "信じない");
            assert_eq!(options[1].jump, "1-4");
            assert_eq!(*columns, None);
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    // Roundtrip
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// 選択肢オプションに任意で `[条件: flag]` を付けて条件付きロックを表現できる (#591)。
/// `[条件: flag]` を付けないオプションは従来どおり `condition: None`。
#[test]
fn test_choice_with_condition() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件付き選択テスト

[選択]
- 異邦 → r02-01-last-rites [条件: route01_cleared]
- いつもの道 → r02-01-normal
[/選択]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Choice { options, columns } => {
            assert_eq!(options.len(), 2);
            assert_eq!(options[0].text, "異邦");
            assert_eq!(options[0].jump, "r02-01-last-rites");
            assert_eq!(options[0].condition.as_deref(), Some("route01_cleared"));
            assert_eq!(options[1].text, "いつもの道");
            assert_eq!(options[1].jump, "r02-01-normal");
            assert_eq!(options[1].condition, None);
            assert_eq!(*columns, None);
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    // Roundtrip: 条件付きロックも emit → parse で保持される。
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[条件: route01_cleared]"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// #591 テスト観点整理フェーズ 中優先8: i18n。flag名に日本語+空白混在（内部に半角スペースを
/// 含む日本語フラグ名）を指定しても、外側の trim だけが効いて内部の空白は保持されたまま
/// parse→emit→parseの往復で一致することを確認する。
#[test]
fn test_choice_with_condition_flag_name_containing_japanese_and_internal_space_roundtrips() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件flag名i18nテスト

[選択]
- 進む → next [条件: ルート01 クリア済み]
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].condition.as_deref(),
                Some("ルート01 クリア済み"),
                "日本語+内部空白混在のflag名がそのまま(内部空白を保ったまま)保持されるはず"
            );
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc, doc2,
        "parse→emit→parseで日本語+内部空白混在flag名が往復一致するはず"
    );
}

/// #591 テスト観点整理フェーズ 低優先11（異常系・現状挙動の固定）: `[条件: ]`
/// （コロン直後が空白のみ）は `condition == Some("")` としてパースされる。空文字列を
/// 「条件なし」(`None`) と区別せず保持する現状の実装挙動をそのまま固定する回帰テスト
/// （後述のstrip_prefix/strip_suffix/trimの組み合わせにより自然に導かれる挙動であり、
/// 意図して設計されたものではないため仕様確定はしない）。
#[test]
fn test_choice_with_condition_empty_flag_name_parses_as_some_empty_string() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件空文字テスト

[選択]
- 進む → next [条件: ]
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].condition.as_deref(),
                Some(""),
                "[条件: ]（空白のみ）はcondition==Some(\"\")としてパースされる現状の挙動"
            );
            assert_eq!(options[0].jump, "next");
        }
        other => panic!("Expected Choice, got {other:?}"),
    }
}

/// #591 テスト観点整理フェーズ 低優先12（異常系・現状挙動の固定、仕様確定ではない）:
/// `[条件: flag`（閉じ`]`が無い）は、現状実装どおり `condition == None` へサイレントに
/// フォールバックする。これは仕様として確定したものではなく、現状のパーサ実装の挙動を
/// 記録するテストである。閉じ括弧欠落を検知してエラーにすべきという判断もあり得るが、
/// 本Issue（#591）のスコープ外として現状維持とする。
#[test]
fn test_choice_with_condition_missing_closing_bracket_silently_falls_back_to_none() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件閉じ括弧欠落テスト

[選択]
- 進む → next [条件: flag
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].condition, None,
                "閉じ括弧が無い[条件:]はサイレントにNoneへフォールバックする現状の挙動 \
                 （仕様確定ではない、本Issueのスコープ外として現状維持）"
            );
            assert_eq!(
                options[0].jump, "next",
                "閉じ括弧欠落の[条件:...]テキスト自体はjumpに混入せず切り捨てられるはず"
            );
        }
        other => panic!("Expected Choice, got {other:?}"),
    }
}

// ---- #594: 選択肢オプションの「完了(クリア済み)」視覚状態のテスト（#596でキーワード改名） ----

/// 選択肢オプションに任意で `[完了: flag]` を付けて完了(クリア済み)視覚状態を表現できる
/// (#594)。`[完了: flag]` を付けないオプションは従来どおり `cleared: None`。
#[test]
fn test_choice_with_cleared() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 完了選択テスト

[選択]
- 異邦 → r02-01-last-rites [完了: route01_cleared]
- いつもの道 → r02-01-normal
[/選択]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Choice { options, columns } => {
            assert_eq!(options.len(), 2);
            assert_eq!(options[0].text, "異邦");
            assert_eq!(options[0].jump, "r02-01-last-rites");
            assert_eq!(options[0].cleared.as_deref(), Some("route01_cleared"));
            assert_eq!(options[0].condition, None);
            assert_eq!(options[1].text, "いつもの道");
            assert_eq!(options[1].jump, "r02-01-normal");
            assert_eq!(options[1].cleared, None);
            assert_eq!(*columns, None);
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    // Roundtrip: 完了視覚状態も emit → parse で保持される。
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[完了: route01_cleared]"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// `[条件: a]` と `[完了: b]` が両方付いた選択肢オプション (#594)。emit と同じ並び
/// （`[条件:]` → `[完了:]`）で書いた場合に両方が独立してパースされることを確認する。
#[test]
fn test_choice_with_condition_and_cleared_both_present_condition_first() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件+完了併記テスト

[選択]
- 異邦 → r02-01-last-rites [条件: route01_cleared] [完了: route02_cleared]
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(options[0].condition.as_deref(), Some("route01_cleared"));
            assert_eq!(options[0].cleared.as_deref(), Some("route02_cleared"));
            assert_eq!(options[0].jump, "r02-01-last-rites");
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// #594 テスト観点整理フェーズ 中優先13: `[条件:]`/`[完了:]` の併記順は逆順
/// （`[完了:]` → `[条件:]`）でも同じ結果になる（parser側は順序を問わない設計、
/// parser.rs の `cond_pos`/`cleared_pos` 併用コメント参照）。
#[test]
fn test_choice_with_condition_and_cleared_both_present_cleared_first() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 完了+条件併記テスト(逆順)

[選択]
- 異邦 → r02-01-last-rites [完了: route02_cleared] [条件: route01_cleared]
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].condition.as_deref(),
                Some("route01_cleared"),
                "併記順が逆でもconditionは正しく抽出されるはず"
            );
            assert_eq!(
                options[0].cleared.as_deref(),
                Some("route02_cleared"),
                "併記順が逆でもclearedは正しく抽出されるはず"
            );
            assert_eq!(
                options[0].jump, "r02-01-last-rites",
                "jumpは[条件:]/[完了:]どちらが先でも正しく切り出されるはず"
            );
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    // 逆順で書いてもemitは正順([条件:]→[完了:])に正規化される(emitter.rsのコメント参照)
    // ため、emit→parseの往復ではdocそのものは一致する。
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// #594 テスト観点整理フェーズ 低優先15（異常系・現状挙動の固定、仕様確定ではない）:
/// `[完了: ]`（コロン直後が空白のみ）は `cleared == Some("")` としてパースされる。
/// #591 の `test_choice_with_condition_empty_flag_name_parses_as_some_empty_string` と対になる
/// `[完了:]` 版。空文字列を「完了なし」(`None`) と区別せず保持する現状の実装挙動をそのまま
/// 固定する回帰テスト（意図して設計されたものではないため仕様確定はしない）。
#[test]
fn test_choice_with_cleared_empty_flag_name_parses_as_some_empty_string() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 完了空文字テスト

[選択]
- 進む → next [完了: ]
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].cleared.as_deref(),
                Some(""),
                "[完了: ]（空白のみ）はcleared==Some(\"\")としてパースされる現状の挙動"
            );
            assert_eq!(options[0].jump, "next");
        }
        other => panic!("Expected Choice, got {other:?}"),
    }
}

/// #594 テスト観点整理フェーズ 低優先16（異常系・現状挙動の固定、仕様確定ではない）:
/// `[完了: flag`（閉じ`]`が無い）は、現状実装どおり `cleared == None` へサイレントに
/// フォールバックする。#591 の
/// `test_choice_with_condition_missing_closing_bracket_silently_falls_back_to_none` と対になる
/// `[完了:]` 版。閉じ括弧欠落を検知してエラーにすべきという判断もあり得るが、本Issue（#594）の
/// スコープ外として現状維持とする。
#[test]
fn test_choice_with_cleared_missing_closing_bracket_silently_falls_back_to_none() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 完了閉じ括弧欠落テスト

[選択]
- 進む → next [完了: flag
[/選択]
"#;
    let doc = parser::parse(input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Choice { options, .. } => {
            assert_eq!(
                options[0].cleared, None,
                "閉じ括弧が無い[完了:]はサイレントにNoneへフォールバックする現状の挙動 \
                 （仕様確定ではない、本Issueのスコープ外として現状維持）"
            );
            assert_eq!(
                options[0].jump, "next",
                "閉じ括弧欠落の[完了:...]テキスト自体はjumpに混入せず切り捨てられるはず"
            );
        }
        other => panic!("Expected Choice, got {other:?}"),
    }
}

/// `[選択: 列=N]` でグリッド列数を指定できる (#508)。
/// `列=` 未指定時は None のまま（既存の縦一列表示、上の test_choice で確認済み）。
#[test]
fn test_choice_grid_columns() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: グリッド選択テスト

[選択: 列=5]
- A → a
- B → b
- C → c
- D → d
- E → e
- F → f
- G → g
- H → h
- I → i
- J → j
[/選択]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Choice { options, columns } => {
            assert_eq!(options.len(), 10);
            assert_eq!(*columns, Some(5));
        }
        other => panic!("Expected Choice, got {other:?}"),
    }

    // Roundtrip: 列数指定も emit → parse で保持される。
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[選択: 列=5]"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// `[選択: 列=5, 列=3]` のように `列=` が複数指定された場合、
/// 最初の1件（列=5）のみが採用される (#508)。
#[test]
fn test_choice_grid_columns_duplicate_takes_first() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 重複列数テスト

[選択: 列=5, 列=3]
- A → a
- B → b
[/選択]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    match &events[0] {
        Event::Choice { columns, .. } => {
            assert_eq!(*columns, Some(5));
        }
        other => panic!("Expected Choice, got {other:?}"),
    }
}

#[test]
fn test_flag() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: フラグテスト

[フラグ: トモを信じた = true]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    assert_eq!(
        events[0],
        Event::Flag {
            name: "トモを信じた".to_string(),
            value: FlagValue::Bool(true),
        }
    );

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_condition() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 条件テスト

[条件: トモを信じた]
**カコ** (suppin_1, 左):
ありがとう。
[/条件]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Condition {
            flag,
            events: inner,
        } => {
            assert_eq!(flag, "トモを信じた");
            assert_eq!(inner.len(), 1);
            match &inner[0] {
                Event::Dialog {
                    character, text, ..
                } => {
                    assert_eq!(character, &Some("カコ".to_string()));
                    assert_eq!(text, &vec!["ありがとう。".to_string()]);
                }
                other => panic!("Expected Dialog inside condition, got {other:?}"),
            }
        }
        other => panic!("Expected Condition, got {other:?}"),
    }
}

#[test]
fn test_narration() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 地の文テスト

> 静かな朝だった。
> 誰もいない教室。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Narration { text, .. } => {
            assert_eq!(
                text,
                &vec![
                    "静かな朝だった。".to_string(),
                    "誰もいない教室。".to_string()
                ]
            );
        }
        other => panic!("Expected Narration, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_empty_scene() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 空のシーン

## 1-2: 次のシーン

**カコ** (suppin_1, 左):
こんにちは。
"#;
    let doc = parser::parse(input);
    let scenes = &doc.chapters[0].scenes;
    assert_eq!(scenes.len(), 2);
    assert_eq!(scenes[0].id, "1-1");
    assert_eq!(scenes[0].events.len(), 0);
    assert_eq!(scenes[1].id, "1-2");
    assert_eq!(scenes[1].events.len(), 1);

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_expression_change_without_text() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: 表情変更テスト

**トモ** (laugh_1, 右):
最初の台詞。

**トモ** → angry_1:

[暗転]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    match &events[0] {
        Event::Dialog {
            character, text, ..
        } => {
            assert_eq!(character, &Some("トモ".to_string()));
            assert_eq!(text, &vec!["最初の台詞。".to_string()]);
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }
    assert_eq!(
        events[1],
        Event::ExpressionChange {
            character: "トモ".to_string(),
            expression: "angry_1".to_string(),
        }
    );
    assert_eq!(
        events[2],
        Event::Blackout {
            action: BlackoutAction::On
        }
    );
}

#[test]
fn test_rpg_map_only() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村

[マップ 5x3 タイル=32]
GGGGG
GRRRG
GGGGG
[/マップ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::RpgMap(map) => {
            assert_eq!(map.width, 5);
            assert_eq!(map.height, 3);
            assert_eq!(map.tile_size, 32);
            assert_eq!(map.tiles.len(), 3);
            assert_eq!(map.tiles[0], vec![0, 0, 0, 0, 0]);
            assert_eq!(map.tiles[1], vec![0, 1, 1, 1, 0]);
            assert_eq!(map.tiles[2], vec![0, 0, 0, 0, 0]);
        }
        other => panic!("Expected RpgMap, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_npc_block() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村

[NPC 長老 @5,3 色=#ff0000]
こんにちは、旅人さん。
村へようこそ。
[/NPC]

[NPC 子ども @7,5 色=#00aaff]
ねえねえ遊ぼうよ！
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    match &events[0] {
        Event::Npc(npc) => {
            assert_eq!(npc.name, "長老");
            assert_eq!(npc.x, 5);
            assert_eq!(npc.y, 3);
            assert_eq!(npc.color, 0xff0000);
            assert_eq!(
                npc.message,
                vec![
                    "こんにちは、旅人さん。".to_string(),
                    "村へようこそ。".to_string(),
                ]
            );
        }
        other => panic!("Expected Npc, got {other:?}"),
    }
    match &events[1] {
        Event::Npc(npc) => {
            assert_eq!(npc.name, "子ども");
            assert_eq!(npc.color, 0x00aaff);
        }
        other => panic!("Expected Npc, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_player_start() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村

[プレイヤー @10,7 向き=下]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::PlayerStart(p) => {
            assert_eq!(p.x, 10);
            assert_eq!(p.y, 7);
            assert_eq!(p.direction, Direction::Down);
        }
        other => panic!("Expected PlayerStart, got {other:?}"),
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_full_scene_with_novel_mixed() {
    // RPG elements and novel Dialog in the same scene
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村の広場

[マップ 4x3 タイル=32]
TTTT
T..T
TTTT
[/マップ]

[プレイヤー @1,1 向き=下]

[NPC 長老 @2,1 色=#ff0000]
こんにちは。
[/NPC]

**カコ** (suppin_1, 左):
この村に着いたみたいね。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    // RpgMap, PlayerStart, Npc, Dialog
    assert_eq!(events.len(), 4);
    assert!(matches!(events[0], Event::RpgMap(_)));
    assert!(matches!(events[1], Event::PlayerStart(_)));
    assert!(matches!(events[2], Event::Npc(_)));
    assert!(matches!(events[3], Event::Dialog { .. }));

    // Map should have grass (from .) in middle
    if let Event::RpgMap(map) = &events[0] {
        assert_eq!(map.tiles[0], vec![2, 2, 2, 2]);
        assert_eq!(map.tiles[1], vec![2, 0, 0, 2]);
    }

    // NPC id should be generated from name (non-ASCII → npc1)
    if let Event::Npc(npc) = &events[2] {
        assert_eq!(npc.name, "長老");
        assert!(!npc.id.is_empty());
    }

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_direction_variants() {
    let cases = vec![
        ("上", Direction::Up),
        ("下", Direction::Down),
        ("左", Direction::Left),
        ("右", Direction::Right),
    ];
    for (ja, expected) in cases {
        let input = format!(
            r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: map

[プレイヤー @0,0 向き={ja}]
"#
        );
        let doc = parser::parse(&input);
        match &doc.chapters[0].scenes[0].events[0] {
            Event::PlayerStart(p) => assert_eq!(p.direction, expected),
            other => panic!("Expected PlayerStart, got {other:?}"),
        }
    }
}

#[test]
fn test_rpg_direction_unknown_falls_back_to_down_with_warning() {
    // 未知の向き値は `Down` にフォールバック（既存挙動を維持）し、stderr に warning を出す。
    // ここでは挙動（=Down）のみを assert。warning 出力は副作用で、手動で stderr を読んで確認する。
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: map

[プレイヤー @0,0 向き=大きい]

[NPC a @1,1 色=#ff0000 向き=さいきょう]
hi
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    match &events[0] {
        Event::PlayerStart(p) => assert_eq!(p.direction, Direction::Down),
        other => panic!("Expected PlayerStart, got {other:?}"),
    }
    match &events[1] {
        Event::Npc(npc) => assert_eq!(npc.direction, Some(Direction::Down)),
        other => panic!("Expected Npc, got {other:?}"),
    }
}

#[test]
fn test_rpg_npc_message_preserves_leading_indent() {
    // Leading whitespace in NPC message must be preserved (e.g. for code snippets,
    // ASCII art, or poem-style indentation). Only trailing whitespace is trimmed.
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"RPG\"\n---\n\n## map: m\n\n[NPC elder @0,0 色=#ff0000]\n  インデント付きの台詞\n通常の台詞\n\t空白タブ\n[/NPC]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    match &events[0] {
        Event::Npc(npc) => {
            assert_eq!(npc.message[0], "  インデント付きの台詞");
            assert_eq!(npc.message[1], "通常の台詞");
            assert_eq!(npc.message[2], "\t空白タブ");
        }
        other => panic!("Expected Npc, got {other:?}"),
    }

    // Round-trip must also preserve indentation.
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
    if let Event::Npc(npc2) = &doc2.chapters[0].scenes[0].events[0] {
        assert_eq!(npc2.message[0], "  インデント付きの台詞");
    }
}

#[test]
fn test_rpg_npc_explicit_id_round_trip() {
    // An explicit `id=...` in the NPC header must be preserved through
    // parse → emit → parse (so flag conditions can reference it stably).
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC 長老 @5,3 色=#ff0000 id=village-elder]
こんにちは。
[/NPC]
"#;
    let doc = parser::parse(input);
    if let Event::Npc(npc) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(npc.id, "village-elder");
    } else {
        panic!("Expected Npc");
    }

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("id=village-elder"),
        "emit must write explicit id that differs from auto-slug: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_npc_id_matching_slug_is_omitted_on_emit() {
    // If the explicit id happens to equal the slug of the name, the emitter
    // should omit `id=...` so the markup stays visually short.
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC elder @0,0 色=#ff0000 id=elder]
hi
[/NPC]
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("id="),
        "emit should omit id= when it matches the slug: {emitted}"
    );
    // But round-trip must still yield the same id.
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_npc_explicit_id_collision_gets_suffix() {
    // If an NPC with the same explicit id is already present, the new one
    // gets a `-2` suffix (same behavior as the slug path).
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC a @0,0 色=#ff0000 id=dup]
one
[/NPC]

[NPC b @1,1 色=#00ff00 id=dup]
two
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let (Event::Npc(n1), Event::Npc(n2)) = (&events[0], &events[1]) {
        assert_eq!(n1.id, "dup");
        assert_eq!(n2.id, "dup-2");
    } else {
        panic!("Expected two Npc events");
    }
}

#[test]
fn test_rpg_npc_sprite_and_frames() {
    // `sprite=` と `frames=` の双方向変換。未指定の既存 NPC は None のまま維持される。
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC elder @5,3 色=#ff0000 sprite=elder.png frames=2]
hi
[/NPC]

[NPC kid @2,2 色=#00aaff sprite=kid.png]
hey
[/NPC]

[NPC plain @0,0 色=#888888]
default square
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    if let Event::Npc(n) = &events[0] {
        assert_eq!(n.sprite.as_deref(), Some("elder.png"));
        assert_eq!(n.frames, Some(2));
    } else {
        panic!("Expected Npc");
    }
    if let Event::Npc(n) = &events[1] {
        assert_eq!(n.sprite.as_deref(), Some("kid.png"));
        assert_eq!(n.frames, None, "frames absent when not specified");
    } else {
        panic!("Expected Npc");
    }
    if let Event::Npc(n) = &events[2] {
        assert_eq!(n.sprite, None);
        assert_eq!(n.frames, None);
    } else {
        panic!("Expected Npc");
    }

    // Round-trip
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("sprite=elder.png"));
    assert!(emitted.contains("frames=2"));
    // plain NPC should NOT gain sprite/frames after round-trip
    let plain_line = emitted
        .lines()
        .find(|l| l.contains("[NPC plain "))
        .expect("plain NPC header should exist");
    assert!(
        !plain_line.contains("sprite="),
        "plain NPC should not emit sprite=: {plain_line}"
    );
    assert!(
        !plain_line.contains("frames="),
        "plain NPC should not emit frames=: {plain_line}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_npc_direction_round_trip() {
    // `向き=` 属性の双方向変換。未指定の NPC は direction None のまま維持される。
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC a @0,0 色=#ff0000 向き=左]
hi
[/NPC]

[NPC b @1,1 色=#00ff00 向き=右]
hey
[/NPC]

[NPC c @2,2 色=#0000ff 向き=上]
ho
[/NPC]

[NPC d @3,3 色=#ffff00]
default
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 4);
    if let Event::Npc(n) = &events[0] {
        assert_eq!(n.direction, Some(Direction::Left));
    }
    if let Event::Npc(n) = &events[1] {
        assert_eq!(n.direction, Some(Direction::Right));
    }
    if let Event::Npc(n) = &events[2] {
        assert_eq!(n.direction, Some(Direction::Up));
    }
    if let Event::Npc(n) = &events[3] {
        assert_eq!(n.direction, None);
    }

    // Round-trip: emit must include 向き= for specified NPCs, omit for default
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("向き=左"));
    assert!(emitted.contains("向き=右"));
    assert!(emitted.contains("向き=上"));
    let default_line = emitted
        .lines()
        .find(|l| l.contains("[NPC d "))
        .expect("default NPC header");
    assert!(
        !default_line.contains("向き="),
        "default NPC must not emit 向き=: {default_line}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_npc_invalid_frames_is_ignored() {
    // `frames=0` や非数値は無効扱い（None のまま）。NPC 自体はパースされる。
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC a @0,0 色=#ff0000 frames=0]
hi
[/NPC]

[NPC b @1,1 色=#ff0000 frames=abc]
hi
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    if let Event::Npc(n) = &events[0] {
        assert_eq!(n.frames, None, "frames=0 is invalid");
    }
    if let Event::Npc(n) = &events[1] {
        assert_eq!(n.frames, None, "non-numeric frames is invalid");
    }
}

#[test]
fn test_rpg_npc_portrait_round_trip() {
    // Issue #73 Phase 1: `portrait=` 属性の双方向変換。
    // 未指定の NPC は portrait = None のまま維持される。
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[NPC elder @5,3 色=#ff0000 portrait=elder_portrait.png]
hi
[/NPC]

[NPC kid @2,2 色=#00aaff sprite=kid.png portrait=kid_portrait.png]
hey
[/NPC]

[NPC plain @0,0 色=#888888]
no portrait
[/NPC]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    if let Event::Npc(n) = &events[0] {
        assert_eq!(n.portrait.as_deref(), Some("elder_portrait.png"));
    } else {
        panic!("Expected Npc");
    }
    if let Event::Npc(n) = &events[1] {
        assert_eq!(n.portrait.as_deref(), Some("kid_portrait.png"));
        assert_eq!(n.sprite.as_deref(), Some("kid.png"));
    } else {
        panic!("Expected Npc");
    }
    if let Event::Npc(n) = &events[2] {
        assert_eq!(n.portrait, None, "portrait absent when not specified");
    } else {
        panic!("Expected Npc");
    }

    // Round-trip
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("portrait=elder_portrait.png"));
    assert!(emitted.contains("portrait=kid_portrait.png"));
    // plain NPC should NOT gain portrait after round-trip
    let plain_line = emitted
        .lines()
        .find(|l| l.contains("[NPC plain "))
        .expect("plain NPC header should exist");
    assert!(
        !plain_line.contains("portrait="),
        "plain NPC should not emit portrait=: {plain_line}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_rpg_map_dimension_mismatch_row_count_short() {
    // Declared 5x4, actual 2 rows: parser tolerantly pads to 4 with zero rows,
    // and a warning is emitted to stderr. The panic-free behavior is what we
    // assert here; the warning is a side-effect verified manually.
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: m

[マップ 5x4 タイル=32]
GGGGG
GRRRG
[/マップ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.width, 5);
        assert_eq!(map.height, 4);
        assert_eq!(map.tiles.len(), 4); // padded
        assert_eq!(map.tiles[2], vec![0, 0, 0, 0, 0]);
        assert_eq!(map.tiles[3], vec![0, 0, 0, 0, 0]);
    } else {
        panic!("Expected RpgMap");
    }
}

#[test]
fn test_rpg_map_dimension_mismatch_row_count_long() {
    // Declared 3x2, actual 4 rows: parser truncates to 2.
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: m

[マップ 3x2 タイル=32]
GGG
RRR
TTT
WWW
[/マップ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.tiles.len(), 2);
        assert_eq!(map.tiles[0], vec![0, 0, 0]);
        assert_eq!(map.tiles[1], vec![1, 1, 1]);
    } else {
        panic!("Expected RpgMap");
    }
}

#[test]
fn test_rpg_map_dimension_mismatch_column_short() {
    // Row is shorter than declared width: zero-padded to width.
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: m

[マップ 5x2 タイル=32]
GG
RRRRR
[/マップ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.tiles[0], vec![0, 0, 0, 0, 0]); // "GG" + pad
        assert_eq!(map.tiles[1], vec![1, 1, 1, 1, 1]);
    } else {
        panic!("Expected RpgMap");
    }
}

#[test]
fn test_rpg_map_dimension_mismatch_column_long() {
    // Row is longer than declared width: truncated to width.
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## m: m

[マップ 3x2 タイル=32]
GGGRRR
RRR
[/マップ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.tiles[0], vec![0, 0, 0]); // truncated from 6 chars
        assert_eq!(map.tiles[1], vec![1, 1, 1]);
    } else {
        panic!("Expected RpgMap");
    }
}

#[test]
fn test_emit_omits_hidden_false() {
    // hidden: false is the default; emitter should not write it.
    let doc = parser::parse("---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n\n## 1-1: s\n");
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("hidden:"),
        "hidden: false should be omitted: {emitted}"
    );
    // Round-trip equivalence.
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_emit_keeps_hidden_true() {
    let input = r#"---
engine: name-name
chapter: 1
title: "t"
hidden: true
---

## 1-1: s
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("hidden: true"),
        "hidden: true must round-trip: {emitted}"
    );
}

#[test]
fn test_scene_view_raycast_round_trip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村の広場 [view=raycast]

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]
"#;
    let doc = parser::parse(input);
    let scene = &doc.chapters[0].scenes[0];
    assert_eq!(scene.id, "map-village");
    assert_eq!(scene.title, "村の広場");
    assert_eq!(scene.view, SceneView::Raycast);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("## map-village: 村の広場 [view=raycast]"),
        "emit must write [view=raycast] directive: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_scene_view_default_topdown_is_omitted_on_emit() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村の広場

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.chapters[0].scenes[0].view, SceneView::TopDown);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("[view="),
        "TopDown is default and must not be emitted: {emitted}"
    );
}

#[test]
fn test_scene_view_topdown_explicit_is_normalized() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村 [view=topdown]
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.chapters[0].scenes[0].title, "村");
    assert_eq!(doc.chapters[0].scenes[0].view, SceneView::TopDown);
    // emit drops the explicit topdown
    let emitted = emitter::emit(&doc);
    assert!(!emitted.contains("[view="), "got: {emitted}");
}

#[test]
fn test_scene_view_unknown_falls_back_to_topdown() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map-village: 村 [view=bogus]
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.chapters[0].scenes[0].view, SceneView::TopDown);
}

/// タイトル自体が `]` で終わるケース（例: `## 1-1: テスト [重要]`）では
/// `[重要]` は `view=` プレフィックスを持たないため、タイトルの一部として
/// そのまま保持され、unknown view の warning も出ない。
#[test]
fn test_scene_title_ending_with_bracket_is_not_view() {
    let input = r#"---
engine: name-name
chapter: 1
title: "t"
---

## 1-1: テスト [重要]

**カコ** (suppin_1, 左):
hi
"#;
    let doc = parser::parse(input);
    let scene = &doc.chapters[0].scenes[0];
    // タイトルは `[重要]` を含めてそのまま保持される
    assert_eq!(scene.title, "テスト [重要]");
    // view は未指定なのでデフォルトの TopDown
    assert_eq!(scene.view, SceneView::TopDown);

    // round-trip: emit してもタイトルが壊れない
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("## 1-1: テスト [重要]"),
        "title with trailing [重要] must be preserved: {emitted}"
    );
    // view=... 指定がないので [view=...] も emit されない
    assert!(
        !emitted.contains("[view="),
        "no view directive should be emitted: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// Issue #90: [マップ] の後ろに [壁高さ] ブロックを置くと、直前の RpgMap
/// に wall_heights として注入される。往復で値が保持される。
#[test]
fn test_rpg_map_with_wall_heights() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[壁高さ]
1 2 1
1 1 1
[/壁高さ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::RpgMap(map) => {
            assert_eq!(
                map.wall_heights.as_ref().expect("wall_heights present"),
                &vec![vec![1.0, 2.0, 1.0], vec![1.0, 1.0, 1.0]]
            );
            assert_eq!(map.floor_heights, None);
            assert_eq!(map.ceiling_heights, None);
        }
        other => panic!("Expected RpgMap, got {other:?}"),
    }
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[壁高さ]"),
        "emit must write [壁高さ]: {emitted}"
    );
    assert!(
        !emitted.contains("[床高さ]"),
        "missing floor block should not be emitted: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// 列数不揃いな高さブロックでも parser は受理して保持する。
/// 寸法整合は `validateMapHeights` 側で検証する責務であり、
/// parser は警告だけ出して値はそのまま `Vec<Vec<f64>>` に載せる。
#[test]
fn test_rpg_map_height_jagged_rows() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
TGT
[/マップ]

[壁高さ]
1 2 3
4 5
[/壁高さ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::RpgMap(map) => {
            // ジャグ配列でも Vec<Vec<f64>> としてそのまま保持される（破棄しない）。
            assert_eq!(
                map.wall_heights.as_ref().expect("wall_heights present"),
                &vec![vec![1.0, 2.0, 3.0], vec![4.0, 5.0]]
            );
            assert_eq!(map.floor_heights, None);
            assert_eq!(map.ceiling_heights, None);
        }
        other => panic!("Expected RpgMap, got {other:?}"),
    }
}

/// [マップ] + [壁高さ] + [床高さ] + [天井高さ] の 4 ブロックが揃った場合の往復。
#[test]
fn test_rpg_map_with_all_heights() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[壁高さ]
1 2 1
1 1 1
[/壁高さ]

[床高さ]
0 0 0
0 0.5 0
[/床高さ]

[天井高さ]
1 1 1
1 2 1
[/天井高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(
            map.wall_heights.as_ref().unwrap(),
            &vec![vec![1.0, 2.0, 1.0], vec![1.0, 1.0, 1.0]]
        );
        assert_eq!(
            map.floor_heights.as_ref().unwrap(),
            &vec![vec![0.0, 0.0, 0.0], vec![0.0, 0.5, 0.0]]
        );
        assert_eq!(
            map.ceiling_heights.as_ref().unwrap(),
            &vec![vec![1.0, 1.0, 1.0], vec![1.0, 2.0, 1.0]]
        );
    } else {
        panic!("Expected RpgMap");
    }
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// 小数値（0.25, 1.5 など）も正確に往復する。
#[test]
fn test_rpg_map_heights_roundtrip_decimals() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[床高さ]
0 0.25 0
1.5 0 0
[/床高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        let floor = map.floor_heights.as_ref().unwrap();
        assert_eq!(floor[0], vec![0.0, 0.25, 0.0]);
        assert_eq!(floor[1], vec![1.5, 0.0, 0.0]);
    } else {
        panic!("Expected RpgMap");
    }
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("0.25"),
        "decimal 0.25 must survive emit: {emitted}"
    );
    assert!(
        emitted.contains("1.5"),
        "decimal 1.5 must survive emit: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// 高さブロックの記述順は [壁高さ]→[床高さ]→[天井高さ] を推奨するが、
/// parser は順不同で受理する（ここでは [天井高さ]→[床高さ]→[壁高さ] の順で書く）。
#[test]
fn test_rpg_map_heights_order_independent() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[天井高さ]
1 1 1
1 2 1
[/天井高さ]

[床高さ]
0 0 0
0 0.5 0
[/床高さ]

[壁高さ]
1 2 1
1 1 1
[/壁高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(
            map.wall_heights.as_ref().unwrap(),
            &vec![vec![1.0, 2.0, 1.0], vec![1.0, 1.0, 1.0]]
        );
        assert_eq!(
            map.floor_heights.as_ref().unwrap(),
            &vec![vec![0.0, 0.0, 0.0], vec![0.0, 0.5, 0.0]]
        );
        assert_eq!(
            map.ceiling_heights.as_ref().unwrap(),
            &vec![vec![1.0, 1.0, 1.0], vec![1.0, 2.0, 1.0]]
        );
    } else {
        panic!("Expected RpgMap");
    }
    // 往復しても内容は同じ（emit は推奨順で出し直す）
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

/// Issue #90 レビュー指摘 #6-a: 空の高さブロック `[壁高さ]\n[/壁高さ]` は
/// `Some(vec![])` として保持せず、None のまま残す（空ブロックは警告を出して無視）。
#[test]
fn test_rpg_map_height_empty_block() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[壁高さ]
[/壁高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.wall_heights, None);
    } else {
        panic!("Expected RpgMap");
    }
}

/// Issue #90 レビュー指摘 #6-b: `[マップ]` より前に高さブロックが現れた場合、
/// 直前に RpgMap がないので破棄される。後続の `[マップ]` には注入されない。
#[test]
fn test_rpg_map_height_before_map() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[壁高さ]
1 1 1
1 1 1
[/壁高さ]

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(map.wall_heights, None);
    } else {
        panic!("Expected RpgMap");
    }
}

/// Issue #90 レビュー指摘 #6-c + #11: 同じ種別の高さブロックが重複した場合、
/// 「最後勝ち」で上書きする（エディタで書き換えたとき後者が勝つ方が直感的）。
#[test]
fn test_rpg_map_height_duplicate_block() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 2x2 タイル=32]
TT
TT
[/マップ]

[壁高さ]
1 1
1 1
[/壁高さ]

[壁高さ]
2 2
2 2
[/壁高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        assert_eq!(
            map.wall_heights.as_ref().unwrap(),
            &vec![vec![2.0, 2.0], vec![2.0, 2.0]]
        );
    } else {
        panic!("Expected RpgMap");
    }
}

/// Issue #90 レビュー指摘 #6-d + #2: 数値でないトークンが 1 つでもあれば
/// その行を丸ごと破棄して警告を出す（silent drop 禁止）。他の行は採用される。
#[test]
fn test_rpg_map_height_non_numeric_token() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 4x2 タイル=32]
TTTT
TTTT
[/マップ]

[壁高さ]
1 2 abc 4
1 1 1 1
[/壁高さ]
"#;
    let doc = parser::parse(input);
    if let Event::RpgMap(map) = &doc.chapters[0].scenes[0].events[0] {
        // 1 行目 ("1 2 abc 4") は破棄され、2 行目 ("1 1 1 1") のみ採用される。
        assert_eq!(
            map.wall_heights.as_ref().unwrap(),
            &vec![vec![1.0, 1.0, 1.0, 1.0]]
        );
    } else {
        panic!("Expected RpgMap");
    }
}

/// Issue #90 レビュー指摘 #6-e + #4: 高さブロックは **直前の** RpgMap にしか
/// 紐付けない（`last_mut()` 方針）。`[マップ]→[プレイヤー]→[壁高さ]` では高さは破棄される。
#[test]
fn test_rpg_map_height_block_not_immediately_after_map() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
T.T
[/マップ]

[プレイヤー @0,0 向き=下]

[壁高さ]
1 1 1
1 1 1
[/壁高さ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::RpgMap(map) = &events[0] {
        assert_eq!(
            map.wall_heights, None,
            "直前が PlayerStart なので壁高さは破棄される"
        );
    } else {
        panic!("Expected RpgMap at [0]");
    }
    // PlayerStart は保持されている
    assert!(
        matches!(&events[1], Event::PlayerStart(_)),
        "PlayerStart should be preserved"
    );
}

/// Issue #90 レビュー指摘 #6-f + #1: `[/マップ]` 欠落時、次のブロック（`[壁高さ]`）
/// が突入したらマップ収集を break + 警告。その `[壁高さ]` は独立ブロックとして解釈され、
/// ただし直前が RpgMap であれば注入される（このケースは RpgMap が last なので注入される）。
#[test]
fn test_rpg_map_close_missing() {
    let input = r#"---
engine: name-name
chapter: 1
title: "RPG"
---

## map: m

[マップ 3x2 タイル=32]
TTT
TGT
[壁高さ]
1 1 1
1 1 1
[/壁高さ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    // [/マップ] が無いまま [壁高さ] が来たため、マップは 2 行分収集されて RpgMap になる。
    // 続く [壁高さ] は独立ブロックとして解釈され、直前の RpgMap に注入される。
    assert_eq!(events.len(), 1, "RpgMap 一つだけ（高さは inject される）");
    if let Event::RpgMap(map) = &events[0] {
        assert_eq!(map.width, 3);
        assert_eq!(map.height, 2);
        assert_eq!(
            map.wall_heights.as_ref().unwrap(),
            &vec![vec![1.0, 1.0, 1.0], vec![1.0, 1.0, 1.0]]
        );
    } else {
        panic!("Expected RpgMap");
    }
}

#[test]
fn test_no_front_matter() {
    let input = r#"## 1-1: テスト

**カコ** (suppin_1, 左):
こんにちは。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.engine, "name-name");
    assert_eq!(doc.chapters[0].number, 1);
    assert_eq!(doc.chapters[0].title, "");
    assert_eq!(doc.chapters[0].scenes.len(), 1);
    assert_eq!(doc.chapters[0].scenes[0].events.len(), 1);
}

// ---- #143 画面効果: shake / flash / fade ----

#[test]
fn test_shake_default_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: シェイク

[シェイク:]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Shake {
        intensity_px,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(*intensity_px, 10);
        assert_eq!(*duration_ms, 500);
    } else {
        panic!("Expected Shake, got {:?}", events[0]);
    }
}

#[test]
fn test_shake_custom_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: シェイク

[シェイク: intensity=20, duration=1000]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Shake {
        intensity_px,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(*intensity_px, 20);
        assert_eq!(*duration_ms, 1000);
    } else {
        panic!("Expected Shake, got {:?}", events[0]);
    }
}

#[test]
fn test_shake_ja_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: シェイク

[シェイク: 強度=15, 時間=800]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Shake {
        intensity_px,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(*intensity_px, 15);
        assert_eq!(*duration_ms, 800);
    } else {
        panic!("Expected Shake, got {:?}", events[0]);
    }
}

#[test]
fn test_flash_default_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フラッシュ

[フラッシュ:]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Flash {
        color,
        alpha,
        duration_ms,
        area,
        strobe,
        interval_ms,
    } = &events[0]
    {
        assert_eq!(color, "#ffffff");
        assert!((alpha - 0.8).abs() < 1e-5);
        assert_eq!(*duration_ms, 300);
        // #693 拡張フィールドの後方互換デフォルト（未指定時）
        assert_eq!(*area, None);
        assert_eq!(*strobe, 1);
        assert_eq!(*interval_ms, None);
    } else {
        panic!("Expected Flash, got {:?}", events[0]);
    }
}

#[test]
fn test_flash_custom_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フラッシュ

[フラッシュ: color=#ff0000, alpha=1.0, duration=200]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Flash {
        color,
        alpha,
        duration_ms,
        ..
    } = &events[0]
    {
        assert_eq!(color, "#ff0000");
        assert!((alpha - 1.0).abs() < 1e-5);
        assert_eq!(*duration_ms, 200);
    } else {
        panic!("Expected Flash, got {:?}", events[0]);
    }
}

#[test]
fn test_fade_default_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フェード

[フェード:]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Fade {
        target,
        color,
        from_alpha,
        to_alpha,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(target, "all");
        assert_eq!(color, "#000000");
        assert!((from_alpha - 0.0).abs() < 1e-5);
        assert!((to_alpha - 1.0).abs() < 1e-5);
        assert_eq!(*duration_ms, 500);
    } else {
        panic!("Expected Fade, got {:?}", events[0]);
    }
}

#[test]
fn test_fade_custom_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フェード

[フェード: target=bg, color=#000000, from=1.0, to=0.0, duration=1500]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Fade {
        target,
        color,
        from_alpha,
        to_alpha,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(target, "bg");
        assert_eq!(color, "#000000");
        assert!((from_alpha - 1.0).abs() < 1e-5);
        assert!((to_alpha - 0.0).abs() < 1e-5);
        assert_eq!(*duration_ms, 1500);
    } else {
        panic!("Expected Fade, got {:?}", events[0]);
    }
}

#[test]
fn test_fade_ja_params() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フェード

[フェード: 対象=all, 色=#000000, 開始=0, 終了=1, 時間=600]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Fade {
        target,
        color,
        from_alpha,
        to_alpha,
        duration_ms,
    } = &events[0]
    {
        assert_eq!(target, "all");
        assert_eq!(color, "#000000");
        assert!((from_alpha - 0.0).abs() < 1e-5);
        assert!((to_alpha - 1.0).abs() < 1e-5);
        assert_eq!(*duration_ms, 600);
    } else {
        panic!("Expected Fade, got {:?}", events[0]);
    }
}

#[test]
fn test_shake_flash_fade_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: 全効果

[シェイク: intensity=20, duration=1000]
[フラッシュ: color=#ffffff, alpha=1.0, duration=200]
[フェード: target=all, color=#000000, from=0, to=1, duration=500]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    // emitter でシリアライズして再パースしても同じになること
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.chapters[0].scenes[0].events.len(), 3);
    assert_eq!(events[0], doc2.chapters[0].scenes[0].events[0]);
    assert_eq!(events[1], doc2.chapters[0].scenes[0].events[1]);
    assert_eq!(events[2], doc2.chapters[0].scenes[0].events[2]);
}

// ---- #693 フラッシュ area/strobe/interval 拡張 + 追うスポットライト ----

/// `[フラッシュ: ...]` 1 行だけを含む最小ドキュメントをパースし、最初の Event を取り出すヘルパ (#693)。
fn parse_single_flash(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## s1: フラッシュテスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

/// `[スポットライト: ...]` / `[スポットライト消灯]` 1 行だけを含む最小ドキュメントをパースし、
/// 最初の Event を取り出すヘルパ (#693)。
fn parse_single_spotlight(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## s1: スポットライトテスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_flash_area_4_values_parses_as_rect() {
    // 境界: ちょうど4値 → FlashArea が設定される。
    let event = parse_single_flash("[フラッシュ: area=0.2,0.3,0.3,0.4]");
    if let Event::Flash { area, .. } = event {
        assert_eq!(
            area,
            Some(FlashArea {
                x: 0.2,
                y: 0.3,
                w: 0.3,
                h: 0.4
            })
        );
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_3_values_is_not_set_boundary_minus_1() {
    // 境界-1: 3値しか無い → area は設定されない（None のまま）。panic もしない。
    let event = parse_single_flash("[フラッシュ: area=0.2,0.3,0.3]");
    if let Event::Flash {
        area, duration_ms, ..
    } = event
    {
        assert_eq!(area, None);
        // 消費されなかった残りのbareトークンは無視され、他のデフォルト値は壊れない。
        assert_eq!(duration_ms, 300);
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_5_values_uses_first_4_and_drops_extra_boundary_plus_1() {
    // 境界+1: 5値 → 先頭4値だけを使い、5個目の余剰トークンは黙って捨てられる。
    let event = parse_single_flash("[フラッシュ: area=0.1,0.2,0.3,0.4,0.5]");
    if let Event::Flash { area, .. } = event {
        assert_eq!(
            area,
            Some(FlashArea {
                x: 0.1,
                y: 0.2,
                w: 0.3,
                h: 0.4
            })
        );
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_token_scan_stops_before_next_kv_pair() {
    // area= の bare トークン走査が `=` を含む次の kv ペア(strobe=3)を飲み込まず、
    // area は4値ちょうどで確定し、strobe は別途正しくパースされることを縛る
    // （このIssueの核心ロジック: 単純な split(',') では壊れる箇所）。
    let event = parse_single_flash("[フラッシュ: area=0.1,0.2,0.3,0.4, strobe=3]");
    if let Event::Flash { area, strobe, .. } = event {
        assert_eq!(
            area,
            Some(FlashArea {
                x: 0.1,
                y: 0.2,
                w: 0.3,
                h: 0.4
            })
        );
        assert_eq!(strobe, 3);
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_ja_key_alias() {
    // 日本語キー「エリア」でも area と同じく解釈される。
    let event = parse_single_flash("[フラッシュ: エリア=0.05,0.1,0.2,0.25]");
    if let Event::Flash { area, .. } = event {
        assert_eq!(
            area,
            Some(FlashArea {
                x: 0.05,
                y: 0.1,
                w: 0.2,
                h: 0.25
            })
        );
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_non_numeric_values_not_set() {
    // 4値そろっていても数値変換に失敗すれば area は設定されない（panic もしない）。
    let event = parse_single_flash("[フラッシュ: area=a,b,c,d]");
    if let Event::Flash { area, strobe, .. } = event {
        assert_eq!(area, None);
        assert_eq!(strobe, 1); // 他のフィールドは既定値のまま壊れない
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_area_negative_and_out_of_range_values_pass_through_unclamped() {
    // parser 側は area の値域チェックをしない（クランプはフロント側 computeFlashAreaRect の
    // 責務、models.rs のドキュメントコメント参照）。範囲外・負値もそのまま保持される。
    let event = parse_single_flash("[フラッシュ: area=-0.5,0,1.5,2]");
    if let Event::Flash { area, .. } = event {
        assert_eq!(
            area,
            Some(FlashArea {
                x: -0.5,
                y: 0.0,
                w: 1.5,
                h: 2.0
            })
        );
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_strobe_zero_clamps_to_one_boundary_minus_1() {
    // 境界-1: strobe=0 は `.max(1)` により 1 にクランプされる。
    let event = parse_single_flash("[フラッシュ: strobe=0]");
    if let Event::Flash { strobe, .. } = event {
        assert_eq!(strobe, 1);
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_strobe_one_stays_one_boundary_ja_alias() {
    // 境界: strobe=1（日本語キー「ストロボ」でも同じ）はクランプの影響を受けずそのまま1。
    let event = parse_single_flash("[フラッシュ: ストロボ=1]");
    if let Event::Flash { strobe, .. } = event {
        assert_eq!(strobe, 1);
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_strobe_two_stays_two_boundary_plus_1() {
    // 境界+1: strobe=2 はクランプされず2のまま
    // （`.max(1)` を `.min(1)` 等と取り違えていないかを検出する）。
    let event = parse_single_flash("[フラッシュ: strobe=2]");
    if let Event::Flash { strobe, .. } = event {
        assert_eq!(strobe, 2);
    } else {
        panic!("Expected Flash, got {event:?}");
    }
}

#[test]
fn test_flash_interval_explicit_value_and_ja_alias() {
    let event = parse_single_flash("[フラッシュ: interval=150]");
    if let Event::Flash { interval_ms, .. } = event {
        assert_eq!(interval_ms, Some(150));
    } else {
        panic!("Expected Flash, got {event:?}");
    }

    let event_ja = parse_single_flash("[フラッシュ: 間隔=200]");
    if let Event::Flash { interval_ms, .. } = event_ja {
        assert_eq!(interval_ms, Some(200));
    } else {
        panic!("Expected Flash, got {event_ja:?}");
    }
}

#[test]
fn test_spotlight_off_parses() {
    let event = parse_single_spotlight("[スポットライト消灯]");
    assert_eq!(event, Event::SpotlightOff);
}

#[test]
fn test_spotlight_all_omitted_uses_defaults() {
    // 全キー省略時: target=None（画面中央固定）、白、既定半径 0.2。
    let event = parse_single_spotlight("[スポットライト:]");
    if let Event::Spotlight {
        target,
        color,
        radius,
    } = event
    {
        assert_eq!(target, None);
        assert_eq!(color, "#ffffff");
        assert!((radius - 0.2).abs() < 1e-6);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_spotlight_en_keys() {
    let event = parse_single_spotlight("[スポットライト: target=Alice, color=#00ff00, radius=0.5]");
    if let Event::Spotlight {
        target,
        color,
        radius,
    } = event
    {
        assert_eq!(target, Some("Alice".to_string()));
        assert_eq!(color, "#00ff00");
        assert!((radius - 0.5).abs() < 1e-6);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_spotlight_ja_keys() {
    let event = parse_single_spotlight("[スポットライト: 対象=カコ, 色=#ff0000, 半径=0.3]");
    if let Event::Spotlight {
        target,
        color,
        radius,
    } = event
    {
        assert_eq!(target, Some("カコ".to_string()));
        assert_eq!(color, "#ff0000");
        assert!((radius - 0.3).abs() < 1e-6);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_spotlight_empty_target_value_is_not_set() {
    // 対象= の値が空文字の場合は target を設定しない（None のまま、フロント側は画面中央）。
    let event = parse_single_spotlight("[スポットライト: 対象=, color=#ffffff]");
    if let Event::Spotlight { target, .. } = event {
        assert_eq!(target, None);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_spotlight_radius_non_numeric_falls_back_to_default() {
    let event = parse_single_spotlight("[スポットライト: radius=abc]");
    if let Event::Spotlight { radius, .. } = event {
        assert!((radius - 0.2).abs() < 1e-6);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_spotlight_unknown_key_ignored_others_still_parsed() {
    let event = parse_single_spotlight("[スポットライト: foo=bar, color=#123456]");
    if let Event::Spotlight {
        target,
        color,
        radius,
    } = event
    {
        assert_eq!(target, None);
        assert_eq!(color, "#123456");
        assert!((radius - 0.2).abs() < 1e-6);
    } else {
        panic!("Expected Spotlight, got {event:?}");
    }
}

#[test]
fn test_flash_area_strobe_interval_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: フラッシュ拡張

[フラッシュ: color=#ffffff, alpha=1.0, duration=200, area=0.1,0.2,0.3,0.4, strobe=3, interval=150]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(events[0], doc2.chapters[0].scenes[0].events[0]);
    if let Event::Flash {
        area,
        strobe,
        interval_ms,
        ..
    } = &events[0]
    {
        assert_eq!(
            *area,
            Some(FlashArea {
                x: 0.1,
                y: 0.2,
                w: 0.3,
                h: 0.4
            })
        );
        assert_eq!(*strobe, 3);
        assert_eq!(*interval_ms, Some(150));
    } else {
        panic!("Expected Flash, got {:?}", events[0]);
    }
}

#[test]
fn test_flash_default_extension_fields_omitted_in_emit() {
    // 後方互換: area/strobe/interval が既定値のときは emit 結果に一切出さない
    // （既存スクリプトの emit 結果を変えない、emitter.rs のコメント参照）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## s1: フラッシュ\n\n[フラッシュ: color=#ffffff, alpha=0.8, duration=300]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("area="),
        "emit結果にareaが出てはいけない: {emitted}"
    );
    assert!(
        !emitted.contains("strobe="),
        "emit結果にstrobeが出てはいけない: {emitted}"
    );
    assert!(
        !emitted.contains("interval="),
        "emit結果にintervalが出てはいけない: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc.chapters[0].scenes[0].events[0],
        doc2.chapters[0].scenes[0].events[0]
    );
}

#[test]
fn test_spotlight_and_spotlight_off_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: スポットライト

[スポットライト: 対象=カコ, color=#ff0000, radius=0.3]
[スポットライト消灯]
[スポットライト: color=#00ff00, radius=0.6]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    let emitted = emitter::emit(&doc);
    // target 省略時（3個目）は emit 結果にも「対象=」が出ない（後方互換の対称形）。
    assert!(emitted.contains("[スポットライト消灯]\n"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.chapters[0].scenes[0].events.len(), 3);
    assert_eq!(events[0], doc2.chapters[0].scenes[0].events[0]);
    assert_eq!(events[1], doc2.chapters[0].scenes[0].events[1]);
    assert_eq!(events[2], doc2.chapters[0].scenes[0].events[2]);
    if let Event::Spotlight { target, .. } = &events[2] {
        assert_eq!(*target, None);
    } else {
        panic!("Expected Spotlight, got {:?}", events[2]);
    }
}

// ---- #699 紙人形輪郭 ----

/// `[紙人形輪郭: ...]` 1 行だけを含む最小ドキュメントをパースし、最初の Event を取り出すヘルパ (#699)。
fn parse_single_paper_doll_outline(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## s1: 紙人形輪郭テスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_paper_doll_outline_on_omitted_color_width_are_none() {
    // オンのみ・color/width 省略 → 両方 None（runtime 側が既定値 #ffffff/2 にフォールバックする）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_off_parses() {
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オフ]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: false,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_unknown_first_token_falls_back_to_off() {
    // dialog_style/Blackout と同じ後方互換パターン: 未知値・空はオフ扱い。
    let event = parse_single_paper_doll_outline("[紙人形輪郭:]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: false,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_on_with_en_keys() {
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, color=#000000, width=3]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: Some("#000000".to_string()),
            thickness: Some(3.0),
        }
    );
}

#[test]
fn test_paper_doll_outline_on_with_ja_keys() {
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, 色=#123456, 太さ=1.5]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: Some("#123456".to_string()),
            thickness: Some(1.5),
        }
    );
}

#[test]
fn test_paper_doll_outline_off_ignores_color_and_width() {
    // オフ指定時は color=/width= が書かれていても無視する（emit も素の [紙人形輪郭: オフ] に正規化する）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オフ, color=#ff0000, width=5]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: false,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_on_off_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "効果テスト"
---

## s1: 紙人形輪郭

[紙人形輪郭: オン, color=#000000, width=3]
[紙人形輪郭: オフ]
[紙人形輪郭: オン]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[紙人形輪郭: オン, color=#000000, width=3]\n"));
    assert!(emitted.contains("[紙人形輪郭: オフ]\n"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.chapters[0].scenes[0].events.len(), 3);
    assert_eq!(events[0], doc2.chapters[0].scenes[0].events[0]);
    assert_eq!(events[1], doc2.chapters[0].scenes[0].events[1]);
    assert_eq!(events[2], doc2.chapters[0].scenes[0].events[2]);
    if let Event::PaperDollOutline {
        color, thickness, ..
    } = &events[2]
    {
        // 3個目（[紙人形輪郭: オン] のみ）は color/width 省略なので None のまま。
        assert_eq!(*color, None);
        assert_eq!(*thickness, None);
    } else {
        panic!("Expected PaperDollOutline, got {:?}", events[2]);
    }
}

#[test]
fn test_paper_doll_outline_empty_color_value_is_none() {
    // color= の値が空文字 → 未指定と同じ扱いで None（空文字を色として保持しない）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, color=]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_non_numeric_width_is_none() {
    // width= が数値としてパースできない → None（不正値は無視して既定値フォールバックに委ねる）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, width=abc]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: None,
            thickness: None,
        }
    );
}

#[test]
fn test_paper_doll_outline_width_zero_is_accepted() {
    // width=0 はパース可能な数値なのでそのまま Some(0.0) として通る（0固有の弾きは無い）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, width=0]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: None,
            thickness: Some(0.0),
        }
    );
}

#[test]
fn test_paper_doll_outline_negative_width_is_accepted() {
    // width=-1 も同様に負数チェックが無いためそのまま Some(-1.0) として通る
    // （クランプは runtime 側の責務ではなく、parser はパースできる数値をそのまま透過する）。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, width=-1]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: None,
            thickness: Some(-1.0),
        }
    );
}

#[test]
fn test_paper_doll_outline_mixed_en_ja_keys() {
    // 英語キー(color)と日本語キー(太さ)が同じ行に混在しても、それぞれ独立に解釈される。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, color=#111111, 太さ=4]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: Some("#111111".to_string()),
            thickness: Some(4.0),
        }
    );
}

#[test]
fn test_paper_doll_outline_duplicate_color_key_last_wins() {
    // 同じキーが複数回指定された場合、for ループが後勝ちで上書きする。
    let event = parse_single_paper_doll_outline("[紙人形輪郭: オン, color=#111111, color=#222222]");
    assert_eq!(
        event,
        Event::PaperDollOutline {
            enabled: true,
            color: Some("#222222".to_string()),
            thickness: None,
        }
    );
}

// ---- #697 幕（舞台演出） ----

/// `[幕: ...]` 1 行だけを含む最小ドキュメントをパースし、最初の Event を取り出すヘルパ (#697)。
fn parse_single_curtain(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## s1: 幕テスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_curtain_lowers_with_path_only() {
    let event = parse_single_curtain("[幕: caution.png]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "caution.png".to_string(),
            characters_in_front: false,
        }
    );
}

#[test]
fn test_curtain_characters_in_front_for_curtain_call() {
    let event = parse_single_curtain("[幕: caution.png, 手前にキャラ]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "caution.png".to_string(),
            characters_in_front: true,
        }
    );
}

#[test]
fn test_curtain_up_parses() {
    let event = parse_single_curtain("[幕: 上げる]");
    assert_eq!(event, Event::CurtainUp);
}

#[test]
fn test_curtain_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "幕テスト"
---

## s1: 幕

[幕: caution.png]
[幕: caution.png, 手前にキャラ]
[幕: 上げる]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[幕: caution.png]\n"));
    assert!(emitted.contains("[幕: caution.png, 手前にキャラ]\n"));
    assert!(emitted.contains("[幕: 上げる]\n"));
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.chapters[0].scenes[0].events.len(), 3);
    assert_eq!(events[0], doc2.chapters[0].scenes[0].events[0]);
    assert_eq!(events[1], doc2.chapters[0].scenes[0].events[1]);
    assert_eq!(events[2], doc2.chapters[0].scenes[0].events[2]);
}

// ---- #697 幕: パーサー側エッジケース ----

/// path が空文字（`[幕: ]`）でもパニックせず、空文字の path として通す
/// （BackgroundBoardLayer.add() 側の同種テスト「15: path が空文字でも例外を投げず」と対称の
/// 契約。パーサーは空文字バリデーションを行わず、値をそのまま通す一貫した挙動）。
#[test]
fn test_curtain_empty_path_does_not_panic() {
    let event = parse_single_curtain("[幕: ]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "".to_string(),
            characters_in_front: false,
        }
    );
}

/// `手前にキャラ` トークンが重複しても冪等（true のまま、パニックしない）。
#[test]
fn test_curtain_duplicate_characters_in_front_token_is_idempotent() {
    let event = parse_single_curtain("[幕: a.png, 手前にキャラ, 手前にキャラ]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "a.png".to_string(),
            characters_in_front: true,
        }
    );
}

/// 未知トークンは無視される（`手前にキャラ` と併記した場合、無視されつつ既知トークンは反映される）。
#[test]
fn test_curtain_unknown_token_ignored_alongside_known_token() {
    let event = parse_single_curtain("[幕: a.png, 手前にキャラ, 謎トークン]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "a.png".to_string(),
            characters_in_front: true,
        }
    );
}

/// 未知トークン単体（`手前にキャラ` 無し）は無視され、characters_in_front は既定 false のまま。
#[test]
fn test_curtain_unknown_token_alone_ignored() {
    let event = parse_single_curtain("[幕: a.png, 謎トークン]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "a.png".to_string(),
            characters_in_front: false,
        }
    );
}

/// コロン直後にスペースが無くても（`[幕:a.png]`）通常どおりパースできる。
#[test]
fn test_curtain_no_space_after_colon() {
    let event = parse_single_curtain("[幕:a.png]");
    assert_eq!(
        event,
        Event::Curtain {
            path: "a.png".to_string(),
            characters_in_front: false,
        }
    );
}

/// コロン直後スペース無し版の `[幕:上げる]` も CurtainUp としてパースできる。
#[test]
fn test_curtain_up_no_space_after_colon() {
    let event = parse_single_curtain("[幕:上げる]");
    assert_eq!(event, Event::CurtainUp);
}

// ---- #268 [文字演出] グリフ単位の文字アニメ ----

#[test]
fn test_text_effect_preset_explode() {
    // プリセット (効果=爆発) + 間隔上書き。プリミティブ既定値は TS 側で展開するので
    // parser は effect/stagger を素直に持つだけ。bare 先頭値 (Title) を target にする。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: 爆発

[タイトル: orber]
[文字演出: Title, 効果=爆発, 間隔=80]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    if let Event::TextEffect {
        target,
        effect,
        stagger_ms,
        ms_per_char,
        dy,
        ..
    } = &events[1]
    {
        assert_eq!(target, "Title");
        assert_eq!(*effect, Some(TextEffectPreset::Explode));
        assert_eq!(*stagger_ms, Some(80));
        // プリセット既定値 (dy 等) は parser では展開しない
        assert_eq!(*ms_per_char, None);
        assert_eq!(*dy, None);
    } else {
        panic!("expected TextEffect, got {:?}", events[1]);
    }
}

#[test]
fn test_text_effect_preset_typewriter_english_keys() {
    // 英語エイリアス (effect=typewriter, speed=) も受理する
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: タイプ

[文字演出: target=Title, effect=typewriter, speed=70]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::TextEffect {
        target,
        effect,
        ms_per_char,
        ..
    } = &events[0]
    {
        assert_eq!(target, "Title");
        assert_eq!(*effect, Some(TextEffectPreset::Typewriter));
        assert_eq!(*ms_per_char, Some(70));
    } else {
        panic!("expected TextEffect, got {:?}", events[0]);
    }
}

#[test]
fn test_text_effect_raw_primitives_with_overshoot() {
    // 上級者は素のプリミティブで書ける。easing=オーバーシュート を EaseOutBack に解釈する。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: 素

[文字演出: Title, dy=+60, scale=0.5, 間隔=50, easing=オーバーシュート]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::TextEffect {
        target,
        effect,
        dy,
        scale,
        stagger_ms,
        easing,
        ..
    } = &events[0]
    {
        assert_eq!(target, "Title");
        assert_eq!(*effect, None);
        assert_eq!(dy.as_deref(), Some("+60"));
        assert_eq!(*scale, Some(0.5));
        assert_eq!(*stagger_ms, Some(50));
        assert_eq!(*easing, Some(Easing::EaseOutBack));
    } else {
        panic!("expected TextEffect, got {:?}", events[0]);
    }
}

#[test]
fn test_text_effect_missing_target_dropped() {
    // target 欠落時は directive を捨てる (Animate の作法に揃える)
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: 欠落

[文字演出: 効果=爆発, 間隔=80]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 0);
}

#[test]
fn test_text_effect_roundtrip() {
    // parse → emit → parse で同一になること（プリセット + 素プリミティブ + EaseOutBack）
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: roundtrip

[文字演出: Title, 効果=爆発, 間隔=80]
[文字演出: target=Title, dy=+60, scale=0.5, 間隔=50, easing=オーバーシュート]
[文字演出: Title, 効果=タイプ, 速度=70]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    let events2 = &doc2.chapters[0].scenes[0].events;
    assert_eq!(events2.len(), 3);
    assert_eq!(events[0], events2[0]);
    assert_eq!(events[1], events2[1]);
    assert_eq!(events[2], events2[2]);
}

// ---- #268 [文字演出] フェーズ1ギャップ: エイリアス / 異常系 / フィールド網羅 / emit 形 ----

#[test]
fn test_text_effect_explode_english_and_typewriter_japanese_aliases() {
    // 既存テストは爆発(日)・typewriter(英) のみ。残る組み合わせ
    // effect=explode(英) / 効果=タイプ(日) もプリセットに解決することを守る。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: alias

[文字演出: target=Title, effect=explode]
[文字演出: Title, 効果=タイプ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    match &events[0] {
        Event::TextEffect { effect, .. } => assert_eq!(*effect, Some(TextEffectPreset::Explode)),
        other => panic!("expected TextEffect, got {other:?}"),
    }
    match &events[1] {
        Event::TextEffect { effect, .. } => assert_eq!(*effect, Some(TextEffectPreset::Typewriter)),
        other => panic!("expected TextEffect, got {other:?}"),
    }
}

#[test]
fn test_text_effect_unknown_effect_is_silently_dropped_but_directive_kept() {
    // 未知プリセット名は effect=None に倒すが、target があれば directive 自体は生かす
    // （素のプリミティブとして解釈される余地を残す）。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: unknown_effect

[文字演出: Title, 効果=きらきら]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::TextEffect { target, effect, .. } => {
            assert_eq!(target, "Title");
            assert_eq!(*effect, None); // 未知は silent skip
        }
        other => panic!("expected TextEffect, got {other:?}"),
    }
}

#[test]
fn test_text_effect_unknown_key_is_silently_skipped() {
    // 未知キーは無視し、既知キーだけ拾う。directive は壊れず残る。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: unknown_key

[文字演出: Title, 効果=爆発, きらめき=999, 間隔=80]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::TextEffect {
            target,
            effect,
            stagger_ms,
            ..
        } => {
            assert_eq!(target, "Title");
            assert_eq!(*effect, Some(TextEffectPreset::Explode));
            assert_eq!(*stagger_ms, Some(80)); // 既知キーは未知キーに邪魔されず拾える
        }
        other => panic!("expected TextEffect, got {other:?}"),
    }
}

#[test]
fn test_text_effect_all_primitive_fields_parsed() {
    // 既存 raw テストは dy/scale/間隔/easing のみ。残る dx/rotation/alpha/duration/速度 を網羅する。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: fields

[文字演出: Title, dx=-30, rotation=180, alpha=0.5, duration=600, speed=40]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::TextEffect {
            dx,
            rotation,
            alpha,
            duration_ms,
            ms_per_char,
            ..
        } => {
            assert_eq!(dx.as_deref(), Some("-30"));
            assert_eq!(rotation.as_deref(), Some("180"));
            assert_eq!(*alpha, Some(0.5));
            assert_eq!(*duration_ms, Some(600));
            assert_eq!(*ms_per_char, Some(40));
        }
        other => panic!("expected TextEffect, got {other:?}"),
    }
}

#[test]
fn test_text_effect_second_bare_value_ignored_target_stays_first() {
    // bare 値は先頭のみ target。2 つ目以降の bare 値は silent skip され、target は先頭のまま。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: bare

[文字演出: Title, Foo, 効果=爆発]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::TextEffect { target, .. } => assert_eq!(target, "Title"),
        other => panic!("expected TextEffect, got {other:?}"),
    }
}

#[test]
fn test_text_effect_emit_uses_english_keywords() {
    // emit は effect=explode / easing=ease-out-back の英語キーワード形に正規化する
    // （round-trip 一致のため parse_easing が受理する綴りに揃える）。文字列形を直接守る。
    let input = r#"---
engine: name-name
chapter: 1
title: "文字演出"
---

## s1: emit

[文字演出: Title, 効果=爆発, easing=オーバーシュート]
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("effect=explode"),
        "emit should normalize 効果=爆発 to effect=explode, got:\n{emitted}"
    );
    assert!(
        emitted.contains("easing=ease-out-back"),
        "emit should normalize オーバーシュート to easing=ease-out-back, got:\n{emitted}"
    );
}

// ---- #271 [文字演出: 効果=タイプ] カーソル ----

#[test]
fn test_text_effect_cursor_japanese_keys() {
    // 日本語キー カーソル=on / 点滅 / カーソル色 をパースする。
    let input = r#"---
engine: name-name
chapter: 1
title: "カーソル"
---

## s1: cursor

[文字演出: Title, 効果=タイプ, 速度=70, カーソル=on, 点滅=600, カーソル色=#2b6cb0]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::TextEffect {
        target,
        effect,
        cursor,
        blink_ms,
        cursor_color,
        ..
    } = &events[0]
    {
        assert_eq!(target, "Title");
        assert_eq!(*effect, Some(TextEffectPreset::Typewriter));
        assert_eq!(*cursor, Some(true));
        assert_eq!(*blink_ms, Some(600));
        assert_eq!(cursor_color.as_deref(), Some("#2b6cb0"));
    } else {
        panic!("expected TextEffect, got {:?}", events[0]);
    }
}

#[test]
fn test_text_effect_cursor_english_keys_and_off() {
    // 英語キー cursor=off / blink / cursor_color を受理する。off は Some(false)。
    let input = r#"---
engine: name-name
chapter: 1
title: "カーソル"
---

## s1: cursor_en

[文字演出: target=Title, effect=typewriter, cursor=off, blink=400, cursor_color=#ffffff]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::TextEffect {
        cursor,
        blink_ms,
        cursor_color,
        ..
    } = &events[0]
    {
        assert_eq!(*cursor, Some(false));
        assert_eq!(*blink_ms, Some(400));
        assert_eq!(cursor_color.as_deref(), Some("#ffffff"));
    } else {
        panic!("expected TextEffect, got {:?}", events[0]);
    }
}

#[test]
fn test_text_effect_cursor_unset_when_not_specified() {
    // カーソル系を書かなければ全フィールド None（既存 directive と後方互換）。
    let input = r#"---
engine: name-name
chapter: 1
title: "カーソル"
---

## s1: no_cursor

[文字演出: Title, 効果=タイプ, 速度=70]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::TextEffect {
        cursor,
        blink_ms,
        cursor_color,
        ..
    } = &events[0]
    {
        assert_eq!(*cursor, None);
        assert_eq!(*blink_ms, None);
        assert_eq!(*cursor_color, None);
    } else {
        panic!("expected TextEffect, got {:?}", events[0]);
    }
}

#[test]
fn test_text_effect_cursor_roundtrip() {
    // parse → emit → parse でカーソル系が保たれる。emit は英語キー (cursor=on) に正規化。
    let input = r#"---
engine: name-name
chapter: 1
title: "カーソル"
---

## s1: roundtrip

[文字演出: Title, 効果=タイプ, 速度=70, カーソル=on, 点滅=600, カーソル色=#2b6cb0]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("cursor=on"),
        "emit should normalize カーソル=on to cursor=on, got:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    let events2 = &doc2.chapters[0].scenes[0].events;
    assert_eq!(events2.len(), 1);
    assert_eq!(events[0], events2[0]);
}

// ---- #270 [下線] 下線ビーム ----

#[test]
fn test_underline_bare_target_only() {
    // bare 先頭値 (Title) を target にする。色/太さ等は未指定 = None（既定値は TS 側）。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: underline

[タイトル: orber]
[下線: Title]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    if let Event::Underline {
        target,
        color,
        thickness,
        duration_ms,
        offset,
        easing,
    } = &events[1]
    {
        assert_eq!(target, "Title");
        assert_eq!(*color, None);
        assert_eq!(*thickness, None);
        assert_eq!(*duration_ms, None);
        assert_eq!(*offset, None);
        assert_eq!(*easing, None);
    } else {
        panic!("expected Underline, got {:?}", events[1]);
    }
}

#[test]
fn test_underline_japanese_keys() {
    // 日本語キー 色/太さ/時間/余白 をパースする。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: underline_ja

[下線: Title, 色=#1a4a7a, 太さ=3, 時間=700, 余白=8]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Underline {
        target,
        color,
        thickness,
        duration_ms,
        offset,
        ..
    } = &events[0]
    {
        assert_eq!(target, "Title");
        assert_eq!(color.as_deref(), Some("#1a4a7a"));
        assert_eq!(*thickness, Some(3));
        assert_eq!(*duration_ms, Some(700));
        assert_eq!(*offset, Some(8));
    } else {
        panic!("expected Underline, got {:?}", events[0]);
    }
}

#[test]
fn test_underline_english_alias_directive_and_keys() {
    // 英語ディレクティブ [underline:] と英語キー color/thickness/duration/offset/easing。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: underline_en

[underline: target=Title, color=#222, thickness=5, duration=500, offset=10, easing=ease-out-back]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Underline {
        target,
        color,
        thickness,
        duration_ms,
        offset,
        easing,
    } = &events[0]
    {
        assert_eq!(target, "Title");
        assert_eq!(color.as_deref(), Some("#222"));
        assert_eq!(*thickness, Some(5));
        assert_eq!(*duration_ms, Some(500));
        assert_eq!(*offset, Some(10));
        assert_eq!(*easing, Some(Easing::EaseOutBack));
    } else {
        panic!("expected Underline, got {:?}", events[0]);
    }
}

#[test]
fn test_underline_missing_target_dropped() {
    // target 欠落時は directive を捨てる (Animate / TextEffect の作法に揃える)。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: drop

[下線: 色=#1a4a7a, 太さ=3]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 0);
}

#[test]
fn test_underline_second_bare_value_ignored() {
    // bare 値は先頭のみ target。2 つ目以降の bare 値は silent skip。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: bare

[下線: Title, Foo, 色=#1a4a7a]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Underline { target, .. } => assert_eq!(target, "Title"),
        other => panic!("expected Underline, got {other:?}"),
    }
}

#[test]
fn test_underline_unknown_key_silently_skipped() {
    // 未知キーは無視し、既知キーだけ拾う。directive は壊れず残る。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: unknown

[下線: Title, きらめき=999, 太さ=3]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    match &events[0] {
        Event::Underline {
            target, thickness, ..
        } => {
            assert_eq!(target, "Title");
            assert_eq!(*thickness, Some(3));
        }
        other => panic!("expected Underline, got {other:?}"),
    }
}

#[test]
fn test_underline_roundtrip() {
    // parse → emit → parse で同一になること。emit は英語キーに正規化する。
    let input = r#"---
engine: name-name
chapter: 1
title: "下線"
---

## s1: roundtrip

[下線: Title]
[下線: target=Title, 色=#1a4a7a, 太さ=3, 時間=700, 余白=8, easing=オーバーシュート]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[下線: target=Title]"),
        "bare underline should emit target only, got:\n{emitted}"
    );
    assert!(
        emitted.contains("easing=ease-out-back"),
        "emit should normalize オーバーシュート to ease-out-back, got:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    let events2 = &doc2.chapters[0].scenes[0].events;
    assert_eq!(events2.len(), 2);
    assert_eq!(events[0], events2[0]);
    assert_eq!(events[1], events2[1]);
}

// ---- #144 per-line voice ----

#[test]
fn test_voice_injected_into_dialog() {
    let input = r#"---
engine: name-name
chapter: 1
title: "ボイステスト"
---

## s1: ボイス

[ボイス: voice/line01.mp3]
**カコ** (suppin_1, 左):
こんにちは。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog {
        voice_path, text, ..
    } = &events[0]
    {
        assert_eq!(voice_path.as_deref(), Some("voice/line01.mp3"));
        assert_eq!(text, &vec!["こんにちは。".to_string()]);
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }
}

#[test]
fn test_voice_injected_into_narration() {
    let input = r#"---
engine: name-name
chapter: 1
title: "ボイステスト"
---

## s1: ボイス

[ボイス: voice/narr01.mp3]
> 静かな朝だった。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Narration {
        voice_path, text, ..
    } = &events[0]
    {
        assert_eq!(voice_path.as_deref(), Some("voice/narr01.mp3"));
        assert_eq!(text, &vec!["静かな朝だった。".to_string()]);
    } else {
        panic!("Expected Narration, got {:?}", events[0]);
    }
}

#[test]
fn test_voice_not_set_without_directive() {
    let input = r#"---
engine: name-name
chapter: 1
title: "ボイステスト"
---

## s1: ボイスなし

**カコ**:
おはよう。
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Dialog { voice_path, .. } = &events[0] {
        assert!(voice_path.is_none());
    } else {
        panic!("Expected Dialog");
    }
}

#[test]
fn test_voice_roundtrip() {
    let input = r#"---
engine: name-name
chapter: 1
title: "ボイステスト"
---

## s1: ボイス

[ボイス: voice/line01.mp3]
**カコ**:
こんにちは。

[ボイス: voice/narr01.mp3]
> 静かな朝だった。
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    let events1 = &doc.chapters[0].scenes[0].events;
    let events2 = &doc2.chapters[0].scenes[0].events;
    assert_eq!(events1.len(), events2.len());
    // voice_path が roundtrip で保持されること
    if let Event::Dialog { voice_path, .. } = &events1[0] {
        assert_eq!(voice_path.as_deref(), Some("voice/line01.mp3"));
    }
    if let Event::Narration { voice_path, .. } = &events1[1] {
        assert_eq!(voice_path.as_deref(), Some("voice/narr01.mp3"));
    }
    assert_eq!(events1[0], events2[0]);
    assert_eq!(events1[1], events2[1]);
}

#[test]
fn test_voice_dropped_when_non_text_directive_intervenes() {
    // [ボイス:] の後に非テキストディレクティブが挟まると pending_voice_path はクリアされ、
    // その後の Dialog/Narration には voice が注入されないこと (#144)
    let input = "## s: テスト\n\n[ボイス: wrong.mp3]\n[背景: bg01.png]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    // Background + Dialog の 2 イベント
    assert_eq!(events.len(), 2);
    if let Event::Dialog { voice_path, .. } = &events[1] {
        assert_eq!(
            *voice_path, None,
            "非テキストを越えて voice が注入されてはいけない"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[1]);
    }
}

#[test]
fn test_bgm_play_with_fade_in() {
    // [BGM: path, フェード=500] で fade-in 時間が parse される (#145)
    let input = "## s: テスト\n\n[BGM: bgm/main.ogg, フェード=500]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    assert_eq!(
        events[0],
        Event::Bgm {
            path: Some("bgm/main.ogg".to_string()),
            action: BgmAction::Play,
            fade_ms: Some(500),
        }
    );
}

#[test]
fn test_bgm_play_with_fade_alias_ascii() {
    // 英語 alias `fade=N` も受理する (#145)
    let input = "## s: テスト\n\n[BGM: bgm/main.ogg, fade=750]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Bgm {
            path: Some("bgm/main.ogg".to_string()),
            action: BgmAction::Play,
            fade_ms: Some(750),
        }
    );
}

#[test]
fn test_bgm_stop_bare_number() {
    // [BGM停止: 2000] — bare 数字を fade-out ms とみなす (#145)
    let input = "## s: テスト\n\n[BGM停止: 2000]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    assert_eq!(
        events[0],
        Event::Bgm {
            path: None,
            action: BgmAction::Stop,
            fade_ms: Some(2000),
        }
    );
}

#[test]
fn test_bgm_stop_with_fade_kv() {
    // [BGM停止: フェード=2000] — 明示 kv (#145)
    let input = "## s: テスト\n\n[BGM停止: フェード=2000]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Bgm {
            path: None,
            action: BgmAction::Stop,
            fade_ms: Some(2000),
        }
    );
}

#[test]
fn test_bgm_stop_no_args_keeps_default() {
    // [BGM停止] (引数なし) は fade_ms = None で後方互換 (#145)
    let input = "## s: テスト\n\n[BGM停止]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Bgm {
            path: None,
            action: BgmAction::Stop,
            fade_ms: None,
        }
    );
}

#[test]
fn test_se_with_fade_in() {
    // [SE: path, フェード=200] で fade-in 時間が parse される (#145)
    let input = "## s: テスト\n\n[SE: se/door.ogg, フェード=200]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["se/door.ogg".to_string()],
            fade_ms: Some(200),
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_multi_file_shuffle_random_gap_parses_and_round_trips() {
    // [SE: p1,p2,..., 選択数=K, 間隔=min-max] (#672)
    // カンマ区切りで複数パスを列挙すると SE 候補プールとして蓄積され、
    // 選択数/間隔 kv 修飾子も併せて parse される。emit → parse で全フィールドが保持される。
    let input = "## s: テスト\n\n\
        [SE: cloth-lift-v1.wav,cloth-lift-v2.wav,cloth-shift-small-v1.wav, 選択数=2, 間隔=50-200]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "cloth-lift-v1.wav".to_string(),
                "cloth-lift-v2.wav".to_string(),
                "cloth-shift-small-v1.wav".to_string(),
            ],
            fade_ms: None,
            count: Some(2),
            gap_min_ms: Some(50),
            gap_max_ms: Some(200),
        }
    );

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc, doc2,
        "emit → parse でSE候補プール/選択数/間隔が保持される (#672)"
    );
}

#[test]
fn test_se_multi_file_english_alias_count_and_gap() {
    // count=/gap= の英語 alias も 選択数=/間隔= と同じ意味で受理される (#672)
    let input = "## s: テスト\n\n[SE: a.wav,b.wav,c.wav, count=1, gap=100-300]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "a.wav".to_string(),
                "b.wav".to_string(),
                "c.wav".to_string()
            ],
            fade_ms: None,
            count: Some(1),
            gap_min_ms: Some(100),
            gap_max_ms: Some(300),
        }
    );
}

#[test]
fn test_se_multi_file_omitted_count_and_gap_default_to_none() {
    // 選択数/間隔省略時は None のまま（ランタイム側が既定値を適用する契約、#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_count_zero_parses_to_some_zero() {
    // 選択数=0 は Some(0) として parse される（K=0=無音はランタイム側の責務、#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 選択数=0]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: Some(0),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_count_exceeding_pool_size_not_clamped_by_parser() {
    // 選択数がpool超過（N=3にK=10）でも、パーサー段階ではclampせずそのまま保持する
    // （clampはランタイム責務、#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav,c.wav, 選択数=10]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "a.wav".to_string(),
                "b.wav".to_string(),
                "c.wav".to_string()
            ],
            fade_ms: None,
            count: Some(10),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_gap_min_greater_than_max_not_swapped_by_parser() {
    // 間隔=200-50（min>max）はパーサー段階ではswapせずそのまま保持する
    // （正規化はランタイム責務、#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 間隔=200-50]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: Some(200),
            gap_max_ms: Some(50),
        }
    );
}

#[test]
fn test_se_gap_min_equals_max_parses_as_is() {
    // 間隔=100-100（min=max）はそのままparseされる（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 間隔=100-100]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: Some(100),
            gap_max_ms: Some(100),
        }
    );
}

#[test]
fn test_se_gap_without_hyphen_falls_back_to_none() {
    // 間隔=100（ハイフン無し、不正形式）はNoneにfallbackする（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 間隔=100]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_gap_non_numeric_falls_back_to_none() {
    // 間隔=abc-xyz（非数値）はNoneにfallbackする（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 間隔=abc-xyz]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_count_non_numeric_falls_back_to_none() {
    // 選択数=abc（非数値）はNoneにfallbackする（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 選択数=abc]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_unknown_kv_key_ignored_and_not_mixed_into_paths() {
    // 未知のkvキー（音量=50）は無視され、pathsにも混入しない（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 音量=50]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_kv_only_with_no_paths_falls_back_to_single_empty_path() {
    // [SE: 選択数=1] のようにkvのみでパス0件の記述ミスは、
    // 空文字列1件へフォールバックする（paths が空配列にならない防御、#672）
    let input = "## s: テスト\n\n[SE: 選択数=1]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["".to_string()],
            fade_ms: None,
            count: Some(1),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_english_alias_round_trips_through_emit() {
    // count=/gap= 英語aliasで書いたSEも、emit → parse で内容が保持される（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav,c.wav, count=1, gap=100-300]\n";
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "count=/gap= 英語aliasのSEもemit→parseで保持される (#672): {emitted}"
    );
}

#[test]
fn test_se_gap_min_greater_than_max_round_trips_without_normalization() {
    // 間隔min>max（200-50）がparse段階ではswapされずそのまま保持されることを、
    // emit → parse でも維持されることまで確認する（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav, 間隔=200-50]\n";
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "間隔min>maxはemit→parseでもswapされず保持される (#672): {emitted}"
    );
    let events = &doc2.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: Some(200),
            gap_max_ms: Some(50),
        }
    );
}

#[test]
fn test_se_count_exceeding_pool_size_round_trips_without_clamp() {
    // 選択数>N（pool超過）がparse段階ではclampされずそのまま保持されることを、
    // emit → parse でも維持されることまで確認する（#672）
    let input = "## s: テスト\n\n[SE: a.wav,b.wav,c.wav, 選択数=10]\n";
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "選択数のpool超過はemit→parseでもclampされず保持される (#672): {emitted}"
    );
    let events = &doc2.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "a.wav".to_string(),
                "b.wav".to_string(),
                "c.wav".to_string()
            ],
            fade_ms: None,
            count: Some(10),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_multi_path_with_fade_count_and_gap_round_trips() {
    // 複数path+フェード+選択数+間隔を全部同時指定した記述がemit→parseで保持される（#672）
    let input = "## s: テスト\n\n\
        [SE: cloth-lift-v1.wav,cloth-lift-v2.wav,cloth-shift-small-v1.wav, フェード=150, 選択数=2, 間隔=50-200]\n";
    let doc1 = parser::parse(input);
    let events = &doc1.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "cloth-lift-v1.wav".to_string(),
                "cloth-lift-v2.wav".to_string(),
                "cloth-shift-small-v1.wav".to_string(),
            ],
            fade_ms: Some(150),
            count: Some(2),
            gap_min_ms: Some(50),
            gap_max_ms: Some(200),
        }
    );

    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "フェード+選択数+間隔の全同時指定がemit→parseで保持される (#672): {emitted}"
    );
}

#[test]
fn test_se_single_path_with_count_exceeding_one_not_clamped() {
    // 単一path+選択数=2（記述ミス相当）でも、パーサー段階ではclampしない（#672）
    let input = "## s: テスト\n\n[SE: a.wav, 選択数=2]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string()],
            fade_ms: None,
            count: Some(2),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_multi_file_with_japanese_filenames_parses() {
    // 日本語ファイル名を含む複数候補もそのままparseされる（#672）
    let input = "## s: テスト\n\n[SE: 布擦れ1.wav,布擦れ2.wav,衣擦れ.wav, 選択数=2]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec![
                "布擦れ1.wav".to_string(),
                "布擦れ2.wav".to_string(),
                "衣擦れ.wav".to_string(),
            ],
            fade_ms: None,
            count: Some(2),
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_se_empty_token_between_commas_not_mixed_into_paths() {
    // [SE: a.wav,,b.wav] のように空トークンが混入しても、空要素がpathsに混入しない（#672）
    let input = "## s: テスト\n\n[SE: a.wav,,b.wav]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events[0],
        Event::Se {
            paths: vec!["a.wav".to_string(), "b.wav".to_string()],
            fade_ms: None,
            count: None,
            gap_min_ms: None,
            gap_max_ms: None,
        }
    );
}

#[test]
fn test_audio_fade_round_trip() {
    // emit → parse で fade_ms が保持される (#145)
    let input = r#"---
engine: name-name
chapter: 1
title: "fade"
---

## s: テスト

[BGM: bgm/main.ogg, フェード=500]
[SE: se/door.ogg, フェード=200]
[BGM停止: フェード=2000]
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3);
    assert!(matches!(
        &events[0],
        Event::Bgm {
            fade_ms: Some(500),
            action: BgmAction::Play,
            ..
        }
    ));
    assert!(matches!(
        &events[1],
        Event::Se {
            fade_ms: Some(200),
            ..
        }
    ));
    assert!(matches!(
        &events[2],
        Event::Bgm {
            fade_ms: Some(2000),
            action: BgmAction::Stop,
            path: None,
        }
    ));
}

#[test]
fn test_audio_fade_invalid_values_silently_skipped() {
    // 不正な fade 値は silent skip され fade_ms: None のまま (#145)
    // - フェード=abc (parse 失敗)
    // - フェード= (空文字)
    // - 不明=100 (未知のキー)
    // - 前後空白の許容
    let input = r#"## s: テスト

[BGM: bgm/a.ogg, フェード=abc]
[BGM: bgm/b.ogg, フェード=]
[BGM: bgm/c.ogg, 不明=100]
[BGM: bgm/d.ogg,    フェード   =   500   ]
[BGM停止: -100]
[BGM停止:]
[SE: se/x.ogg, フェード=xyz]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 7);
    // 1. フェード=abc → None
    assert!(matches!(&events[0], Event::Bgm { fade_ms: None, .. }));
    // 2. フェード= (空) → None
    assert!(matches!(&events[1], Event::Bgm { fade_ms: None, .. }));
    // 3. 未知のキー → None
    assert!(matches!(&events[2], Event::Bgm { fade_ms: None, .. }));
    // 4. 前後空白でも parse 成功
    assert!(matches!(
        &events[3],
        Event::Bgm {
            fade_ms: Some(500),
            ..
        }
    ));
    // 5. 負数 (u32 で弾かれる) → None で BGM停止 既定挙動
    assert!(matches!(
        &events[4],
        Event::Bgm {
            action: BgmAction::Stop,
            fade_ms: None,
            ..
        }
    ));
    // 6. 引数空 → None
    assert!(matches!(
        &events[5],
        Event::Bgm {
            action: BgmAction::Stop,
            fade_ms: None,
            ..
        }
    ));
    // 7. SE 不正値 → None
    assert!(matches!(&events[6], Event::Se { fade_ms: None, .. }));
}

#[test]
fn test_bgm_play_bare_number_is_not_fade() {
    // Play 系では path との曖昧さを避けるため bare 数字を fade_ms として受理しない (#145)
    // `[BGM: x.ogg, 500]` の "500" は kv ではないので silent skip され fade_ms: None
    let input = "## s: テスト\n\n[BGM: bgm/a.ogg, 500]\n[SE: se/x.ogg, 300]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2);
    assert!(matches!(&events[0], Event::Bgm { fade_ms: None, .. }));
    assert!(matches!(&events[1], Event::Se { fade_ms: None, .. }));
}

#[test]
fn test_document_choice_style_parses_from_frontmatter() {
    // frontmatter `choice_style: soft` が Some("soft") で parse されること (#146)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style: soft
---

## 1-1: シーン

ナレーションです。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.choice_style.as_deref(),
        Some("soft"),
        "frontmatter の choice_style が parse されること"
    );

    // 引用符付きでも同じく読めること
    let input_quoted = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style: "monochrome"
---

## 1-1: シーン

ナレーションです。
"#;
    let doc_quoted = parser::parse(input_quoted);
    assert_eq!(doc_quoted.choice_style.as_deref(), Some("monochrome"));

    // 未指定なら None
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレーションです。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.choice_style, None);
}

#[test]
fn test_document_choice_style_round_trip() {
    // parse → emit → parse で choice_style が保持されること (#146)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style: soft
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("choice_style:"),
        "emit 出力に choice_style が含まれること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.choice_style, doc2.choice_style);
    assert_eq!(doc2.choice_style.as_deref(), Some("soft"));

    // None の場合は emit に出ないこと
    let mut doc_none = doc1.clone();
    doc_none.choice_style = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("choice_style:"),
        "choice_style が None なら emit に含まれないこと: {emitted_none}"
    );
}

#[test]
fn test_document_choice_style_edge_cases() {
    // 空文字 → None (#146 R1 N3)
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style:
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input_empty);
    assert_eq!(
        doc.choice_style, None,
        "choice_style が空なら None として parse される"
    );

    // 未知値 → Some("foo") で透過（runtime 側でフォールバック判定する設計）
    let input_unknown = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style: foo
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input_unknown);
    assert_eq!(
        doc.choice_style.as_deref(),
        Some("foo"),
        "未知値も生文字列で透過する（runtime 側で default フォールバック）"
    );

    // クォート付き + 前後空白
    let input_quoted = r#"---
engine: name-name
chapter: 1
title: "テスト"
choice_style:   "monochrome"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input_quoted);
    assert_eq!(
        doc.choice_style.as_deref(),
        Some("monochrome"),
        "前後空白とクォートを剥がして parse される"
    );
}

// --- #283: dialog_style (adv / novel の対等 2 択) ---

#[test]
fn test_document_dialog_style_parses_from_frontmatter() {
    // frontmatter `dialog_style: novel` が Some("novel") で parse されること (#283)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: novel
---

## 1-1: シーン

ナレーションです。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.dialog_style.as_deref(),
        Some("novel"),
        "frontmatter の dialog_style が parse されること"
    );

    // 未指定なら None（runtime で adv フォールバック）
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.dialog_style, None);
}

// --- #1287: raycast_palette (gb / fc の 2 択) ---

#[test]
fn test_document_raycast_palette_parses_from_frontmatter() {
    // frontmatter `raycast_palette: gb` が Some("gb") で parse されること (#1287)。
    // parser はバリデーションせず生文字列を透過する（dialog_style と同じ流儀）
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
raycast_palette: gb
---

## 1-1: シーン

ナレーションです。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.raycast_palette.as_deref(),
        Some("gb"),
        "frontmatter の raycast_palette が parse されること"
    );

    // 未知値も parser は透過する（runtime 側で警告して無視する）
    let input_unknown = input.replace("raycast_palette: gb", "raycast_palette: sfc");
    let doc_unknown = parser::parse(&input_unknown);
    assert_eq!(doc_unknown.raycast_palette.as_deref(), Some("sfc"));

    // 未指定・空なら None（runtime で従来描画フォールバック）
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.raycast_palette, None);
    let input_empty = input.replace("raycast_palette: gb", "raycast_palette:");
    let doc_empty = parser::parse(&input_empty);
    assert_eq!(doc_empty.raycast_palette, None);
}

#[test]
fn test_document_raycast_palette_round_trip() {
    // parse → emit → parse で raycast_palette が保持されること (#1287)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
raycast_palette: fc
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("raycast_palette:"),
        "emit 出力に raycast_palette が含まれること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.raycast_palette, doc2.raycast_palette);
    assert_eq!(doc2.raycast_palette.as_deref(), Some("fc"));

    // None なら emit に出ないこと（dialog_style と同じく Some のときだけ出す）
    let mut doc_none = doc1.clone();
    doc_none.raycast_palette = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("raycast_palette:"),
        "raycast_palette が None なら emit に含まれないこと: {emitted_none}"
    );
}

#[test]
fn test_document_dialog_style_round_trip() {
    // parse → emit → parse で dialog_style が保持されること (#283)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: novel
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("dialog_style:"),
        "emit 出力に dialog_style が含まれること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.dialog_style, doc2.dialog_style);
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));

    // None なら emit に出ないこと（adv / novel に「正規デフォルト」が無いので Some のときだけ出す）
    let mut doc_none = doc1.clone();
    doc_none.dialog_style = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("dialog_style:"),
        "dialog_style が None なら emit に含まれないこと: {emitted_none}"
    );
}

#[test]
fn test_document_dialog_style_edge_cases() {
    // 空文字 → None（choice_style と同じ規約）
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style:
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input_empty);
    assert_eq!(
        doc.dialog_style, None,
        "dialog_style が空なら None として parse される"
    );

    // adv も生文字列で透過すること（adv / novel は対等）
    let input_adv = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: "adv"
---

## 1-1: シーン

ナレ。
"#;
    let doc_adv = parser::parse(input_adv);
    assert_eq!(
        doc_adv.dialog_style.as_deref(),
        Some("adv"),
        "adv も明示指定はクォートを剥がして透過する"
    );
}

// #283 設計32: 未知値の透過
#[test]
fn test_document_dialog_style_unknown_value_passes_through() {
    // 未知値（adv / novel 以外）も parser はバリデーションせず生文字列で透過する
    // （choice_style と同じ流儀。runtime 側で未知値を adv にフォールバックする）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: toheart
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.dialog_style.as_deref(),
        Some("toheart"),
        "parser は未知の dialog_style 値もバリデーションせず Some(生文字列) で透過する"
    );
}

// #283 設計33: adv 明示の round-trip で emit に出る
#[test]
fn test_document_dialog_style_adv_round_trip_emits_explicitly() {
    // adv を明示指定 → emit に `dialog_style: "adv"` が出る（None だけが省略され、
    // 明示 adv は黙殺されない）。round-trip で adv 指定が保持される。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: "adv"
---

## 1-1: シーン

ナレ。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("dialog_style: \"adv\""),
        "adv 明示指定は emit に dialog_style: \"adv\" として出ること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.dialog_style.as_deref(), Some("adv"));
}

// --- #286: protagonist (novel スタイルの左右配置に使う質問役の話者名) ---

#[test]
fn test_document_protagonist_parses_from_frontmatter() {
    // frontmatter `protagonist: せお` が Some("せお") で parse されること (#286)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: novel
protagonist: せお
---

## 1-1: シーン

ナレーションです。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.protagonist.as_deref(),
        Some("せお"),
        "frontmatter の protagonist が parse されること"
    );
    // 他 frontmatter（dialog_style）と共存できること
    assert_eq!(doc.dialog_style.as_deref(), Some("novel"));

    // 未指定なら None（従来配置 = 後方互換）
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.protagonist, None);
}

#[test]
fn test_document_protagonist_round_trip() {
    // parse → emit → parse で protagonist が保持されること (#286)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
dialog_style: novel
protagonist: せお
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("protagonist:"),
        "emit 出力に protagonist が含まれること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.protagonist, doc2.protagonist);
    assert_eq!(doc2.protagonist.as_deref(), Some("せお"));
    // dialog_style と共存して round-trip で両方残ること
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));

    // None なら emit に出ないこと（dialog_style と同じ Some のときだけ出す流儀）
    let mut doc_none = doc1.clone();
    doc_none.protagonist = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("protagonist:"),
        "protagonist が None なら emit に含まれないこと: {emitted_none}"
    );
}

#[test]
fn test_document_protagonist_empty_is_none() {
    // 空文字 → None（choice_style / dialog_style と同じ規約）
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
protagonist:
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input_empty);
    assert_eq!(
        doc.protagonist, None,
        "protagonist が空なら None として parse される"
    );
}

#[test]
fn test_voice_overwritten_by_later_directive() {
    // [ボイス:] が連続した場合、後者で前者を上書きし最後のものが注入されること (#144)
    let input =
        "## s: テスト\n\n[ボイス: first.mp3]\n[ボイス: second.mp3]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog { voice_path, .. } = &events[0] {
        assert_eq!(
            voice_path.as_deref(),
            Some("second.mp3"),
            "後から指定した voice が優先されること"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }
}

// --- #147: フォント切替 (per-game / per-line) ---

#[test]
fn test_document_font_family_parses_from_frontmatter() {
    // frontmatter `font_family:` が Some(...) で parse されること (#147)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_family: "Klee One, cursive"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.font_family.as_deref(),
        Some("Klee One, cursive"),
        "frontmatter の font_family が parse されること"
    );

    // 引用符なしでも読めること（カンマ・空白を含む値もそのまま透過）
    let input_unquoted = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_family: Hina Mincho, serif
---

## 1-1: シーン

ナレ。
"#;
    let doc_unquoted = parser::parse(input_unquoted);
    assert_eq!(
        doc_unquoted.font_family.as_deref(),
        Some("Hina Mincho, serif")
    );

    // 未指定なら None
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.font_family, None);

    // 空文字なら None（choice_style と同じ規約）
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_family:
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty = parser::parse(input_empty);
    assert_eq!(doc_empty.font_family, None);
}

#[test]
fn test_dialog_font_directive_inject_pending() {
    // [フォント: family] が次の Dialog/Narration の font_family に注入されること (#147)
    let dialog_input = "## s: テスト\n\n[フォント: Klee One, cursive]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(dialog_input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog {
        font_family, text, ..
    } = &events[0]
    {
        assert_eq!(font_family.as_deref(), Some("Klee One, cursive"));
        assert_eq!(text, &vec!["こんにちは。".to_string()]);
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }

    // Narration にも注入されること
    let narration_input = "## s: テスト\n\n[フォント: Hina Mincho, serif]\n> 静かな朝。\n";
    let doc = parser::parse(narration_input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Narration { font_family, .. } = &events[0] {
        assert_eq!(font_family.as_deref(), Some("Hina Mincho, serif"));
    } else {
        panic!("Expected Narration, got {:?}", events[0]);
    }

    // [フォント:] なしの場合は None
    let bare_input = "## s: テスト\n\n**カコ**:\nふつう。\n";
    let doc = parser::parse(bare_input);
    let events = &doc.chapters[0].scenes[0].events;
    if let Event::Dialog { font_family, .. } = &events[0] {
        assert!(font_family.is_none(), "directive なしなら None");
    } else {
        panic!("Expected Dialog");
    }
}

#[test]
fn test_dialog_font_round_trip() {
    // parse → emit → parse で font_family（per-game / per-line）が両方保持されること (#147)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_family: "Klee One, cursive"
---

## 1-1: シーン

[フォント: Hina Mincho, serif]
**カコ**:
こんにちは。

[フォント: Yusei Magic, sans-serif]
> 静かな朝だった。
"#;
    let doc1 = parser::parse(input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("font_family:"),
        "emit 出力に font_family が含まれること: {emitted}"
    );
    assert!(
        emitted.contains("[フォント: Hina Mincho, serif]"),
        "per-line [フォント:] が emit されること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1, doc2, "round-trip で完全一致すること");
    assert_eq!(doc2.font_family.as_deref(), Some("Klee One, cursive"));

    // None の場合は emit に出ないこと
    let mut doc_none = doc1.clone();
    doc_none.font_family = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("font_family:"),
        "font_family が None なら emit に含まれないこと: {emitted_none}"
    );
}

#[test]
fn test_font_directive_is_overwritten_by_later() {
    // [フォント:] が連続した場合、後者で前者を上書きし最後のものが注入されること (#147)
    let input =
        "## s: テスト\n\n[フォント: First, sans-serif]\n[フォント: Second, serif]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog { font_family, .. } = &events[0] {
        assert_eq!(
            font_family.as_deref(),
            Some("Second, serif"),
            "後から指定した font が優先されること"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }
}

#[test]
fn test_font_dropped_when_non_text_directive_intervenes() {
    // [フォント:] の後に非テキストディレクティブが挟まると pending_font_family はクリアされ、
    // その後の Dialog/Narration には font が注入されないこと (#147 voice と同じ動作)
    let input = "## s: テスト\n\n[フォント: wrong, sans-serif]\n[背景: bg01.png]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2); // Background + Dialog
    if let Event::Dialog { font_family, .. } = &events[1] {
        assert!(
            font_family.is_none(),
            "非テキストを越えて font が注入されてはいけない"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[1]);
    }
}

#[test]
fn test_font_release_clears_pending() {
    // [フォント解除] で pending がクリアされ、次の Dialog は base に戻ること (#147)
    let input =
        "## s: テスト\n\n[フォント: Klee One, cursive]\n[フォント解除]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog { font_family, .. } = &events[0] {
        assert!(
            font_family.is_none(),
            "[フォント解除] の後の Dialog には font が注入されないこと"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }
}

#[test]
fn test_font_directive_empty_value_is_ignored() {
    // [フォント:   ] のように空白のみの値は pending に空文字を残さない (#147 R1 M2)。
    // 直後の Dialog は font_family: None のままで base に戻る。
    let input = "## s: テスト\n\n[フォント:   ]\n**カコ**:\nこんにちは。\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 1);
    if let Event::Dialog { font_family, .. } = &events[0] {
        assert!(
            font_family.is_none(),
            "空 [フォント:] は pending に空文字を残さず、Dialog の font_family は None"
        );
    } else {
        panic!("Expected Dialog, got {:?}", events[0]);
    }
}

#[test]
fn test_font_family_emit_strips_inner_quotes_to_protect_round_trip() {
    // family 名に `"` が含まれた場合、emit 時に取り除いて round-trip で壊れないようにする (#147 R1 N2)。
    // 実用上は `"` を含む font-family 名は存在しないため影響なし。
    let mut doc = Document {
        engine: "name-name".to_string(),
        aspect_ratio: "16:9".to_string(),
        choice_style: None,
        font_family: Some(r#"My "Quoted" Font, sans-serif"#.to_string()),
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
            title: "tmp".to_string(),
            hidden: false,
            default_bgm: None,
            scenes: vec![Scene {
                id: "s".to_string(),
                title: "テスト".to_string(),
                view: SceneView::default(),
                events: vec![],
            }],
        }],
    };
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("\\\""),
        "emit には backslash escape を出さない: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    // sanitized 後の family と一致
    assert_eq!(
        doc2.font_family.as_deref(),
        Some("My Quoted Font, sans-serif")
    );

    // 反対側もチェック: None なら emit に含まれないこと
    doc.font_family = None;
    let emitted_none = emitter::emit(&doc);
    assert!(
        !emitted_none.contains("font_family:"),
        "font_family が None なら emit に出ない"
    );
}

#[test]
fn test_document_font_size_parses_from_frontmatter() {
    // frontmatter `font_size:` が Some(u32) で parse されること (#283 補遺)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_size: 26
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.font_size,
        Some(26),
        "frontmatter の font_size が数値で parse されること"
    );

    // 未指定なら None（runtime 既定 40 にフォールバック）
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.font_size, None);

    // 空文字なら None（font_family と同じ規約）
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_size:
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty = parser::parse(input_empty);
    assert_eq!(doc_empty.font_size, None);

    // 非数値なら None（parse 失敗を握りつぶす）
    let input_bad = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_size: large
---

## 1-1: シーン

ナレ。
"#;
    let doc_bad = parser::parse(input_bad);
    assert_eq!(doc_bad.font_size, None);

    // 空引用（`font_size: ""`）でも None（#286 follow-up nit / PR #289 独立レビュー）。
    // unquote("\"\"") は空文字を返し、空文字の parse::<u32>() が失敗して None に倒れる。
    // バレ empty（`font_size:`）とは別経路（quote 剥がし後に空になる）なので明示的に固定する。
    let input_empty_quote = r#"---
engine: name-name
chapter: 1
title: "テスト"
font_size: ""
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty_quote = parser::parse(input_empty_quote);
    assert_eq!(
        doc_empty_quote.font_size, None,
        "font_size: \"\" は unquote 後に空文字となり parse 失敗で None になること"
    );

    // None なら emit に font_size 行が出ないこと（既存規約の再確認 / 空引用入力の往復）。
    let emitted_empty_quote = emitter::emit(&doc_empty_quote);
    assert!(
        !emitted_empty_quote.contains("font_size:"),
        "font_size が None なら emit に出ない（空引用入力でも）: {emitted_empty_quote}"
    );
}

#[test]
fn test_font_size_round_trip_with_other_frontmatter() {
    // parse → emit → parse で font_size が保持され、他フィールドと共存すること (#283 補遺)。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
font_family: "Hina Mincho, serif"
font_size: 26
dialog_style: "novel"
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.font_size, Some(26));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("font_size: 26"),
        "emit 出力に font_size が含まれること（quote なしの数値）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.font_size,
        Some(26),
        "round-trip で font_size が保持される"
    );
    // 共存フィールドも壊れていないこと
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.font_family.as_deref(), Some("Hina Mincho, serif"));
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));

    // None なら emit に含まれないこと
    let mut doc_none = doc;
    doc_none.font_size = None;
    let emitted_none = emitter::emit(&doc_none);
    assert!(
        !emitted_none.contains("font_size:"),
        "font_size が None なら emit に出ない: {emitted_none}"
    );
}

#[test]
fn test_document_character_y_ratio_parses_from_frontmatter() {
    // frontmatter `character_y_ratio:` が Some(f64) で parse されること (#308)。
    // 値は parser では生のまま透過し、範囲クランプは runtime（CharacterLayer）で行う。

    // R-1: 正常な数値は Some(1.05)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: 1.05
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.character_y_ratio,
        Some(1.05),
        "frontmatter の character_y_ratio が数値で parse されること"
    );

    // R-2: 未指定なら None（runtime 既定 1.0 にフォールバック）。
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.character_y_ratio, None);

    // R-3: 空文字（`character_y_ratio:`）なら None（font_size と同じ規約）。
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio:
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty = parser::parse(input_empty);
    assert_eq!(doc_empty.character_y_ratio, None);

    // R-4: 空引用（`character_y_ratio: ""`）でも None（unquote 後に空で parse 失敗）。
    let input_empty_quote = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: ""
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty_quote = parser::parse(input_empty_quote);
    assert_eq!(
        doc_empty_quote.character_y_ratio, None,
        "character_y_ratio: \"\" は unquote 後に空文字となり parse 失敗で None になること"
    );

    // R-5: 非数値（`character_y_ratio: tall`）なら None（parse 失敗を握りつぶす）。
    let input_bad = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: tall
---

## 1-1: シーン

ナレ。
"#;
    let doc_bad = parser::parse(input_bad);
    assert_eq!(doc_bad.character_y_ratio, None);
}

#[test]
fn test_character_y_ratio_round_trip_with_other_frontmatter() {
    // R-6: parse → emit → parse で character_y_ratio が保持され、他フィールドと共存すること (#308)。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
font_family: "Hina Mincho, serif"
font_size: 26
dialog_style: "novel"
character_y_ratio: 1.05
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_y_ratio, Some(1.05));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("character_y_ratio: 1.05"),
        "emit 出力に character_y_ratio が含まれること（quote なしの数値）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.character_y_ratio,
        Some(1.05),
        "round-trip で character_y_ratio が保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.font_family.as_deref(), Some("Hina Mincho, serif"));
    assert_eq!(doc2.font_size, Some(26));
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));
}

#[test]
fn test_document_character_height_ratio_parses_from_frontmatter() {
    // frontmatter `character_height_ratio:` が Some(f64) で parse されること (#360)。
    // character_y_ratio(#308) と同型。値は parser では生のまま透過し、範囲クランプは runtime で行う。

    // 正常な数値は Some(0.8)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_height_ratio: 0.8
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.character_height_ratio,
        Some(0.8),
        "frontmatter の character_height_ratio が数値で parse されること"
    );

    // 未指定なら None（runtime 側で原寸にフォールバック）。
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.character_height_ratio, None);

    // 空文字（`character_height_ratio:`）なら None（character_y_ratio と同じ規約）。
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_height_ratio:
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty = parser::parse(input_empty);
    assert_eq!(doc_empty.character_height_ratio, None);

    // 非数値（`character_height_ratio: tall`）なら None（parse 失敗を握りつぶす）。
    let input_bad = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_height_ratio: tall
---

## 1-1: シーン

ナレ。
"#;
    let doc_bad = parser::parse(input_bad);
    assert_eq!(doc_bad.character_height_ratio, None);
}

#[test]
fn test_character_height_ratio_round_trip_with_other_frontmatter() {
    // parse → emit → parse で character_height_ratio が保持され、character_y_ratio と共存すること (#360)。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
character_y_ratio: 1.05
character_height_ratio: 0.8
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_height_ratio, Some(0.8));
    assert_eq!(doc.character_y_ratio, Some(1.05));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("character_height_ratio: 0.8"),
        "emit 出力に character_height_ratio が含まれること（quote なしの数値）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.character_height_ratio,
        Some(0.8),
        "round-trip で character_height_ratio が保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.aspect_ratio, "9:16");
}

#[test]
fn test_character_height_ratio_none_omits_emit_line() {
    // character_height_ratio が None なら emit に `character_height_ratio:` 行が出ないこと (#360)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("character_height_ratio:"),
        "character_height_ratio が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_document_character_height_ratios_parses_from_frontmatter() {
    // frontmatter `character_height_ratios:` がキャラごとの HashMap<String, f64> で parse
    // されること (#364)。expressions= と同じ「カンマ区切り key:value」書式。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_height_ratios: theo:0.65,hue:0.68,aristo:0.68
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
    assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
    assert_eq!(doc.character_height_ratios.get("aristo"), Some(&0.68));
    assert_eq!(doc.character_height_ratios.len(), 3);

    // 未指定なら空 HashMap（character_height_ratio / 原寸へのフォールバックは runtime 側の責務）。
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert!(doc_none.character_height_ratios.is_empty());
}

#[test]
fn test_character_height_ratios_round_trip_with_other_frontmatter() {
    // parse → emit → parse で character_height_ratios が保持され、character_y_ratio /
    // character_height_ratio（単数形）と共存すること (#364)。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
character_y_ratio: 1.05
character_height_ratio: 0.3
character_height_ratios: theo:0.65,hue:0.68
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_height_ratios.get("theo"), Some(&0.65));
    assert_eq!(doc.character_height_ratios.get("hue"), Some(&0.68));
    assert_eq!(doc.character_height_ratio, Some(0.3));
    assert_eq!(doc.character_y_ratio, Some(1.05));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("character_height_ratios: hue:0.68,theo:0.65"),
        "emit 出力にキーでソートされた character_height_ratios が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc, doc2,
        "character_height_ratios round-trip should be stable"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.character_height_ratio, Some(0.3));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.aspect_ratio, "9:16");
}

#[test]
fn test_character_height_ratios_empty_map_omits_emit_line() {
    // character_height_ratios が空 HashMap のとき emit に `character_height_ratios:` 行が
    // 出ないこと (#364)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert!(doc.character_height_ratios.is_empty());
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("character_height_ratios:"),
        "character_height_ratios が空なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_document_character_scale_parses_from_frontmatter() {
    // frontmatter `character_scale:` が Some(f64) で parse されること (#378)。
    // character_height_ratio(#360) と同型（数値のみ・生値透過、範囲クランプは runtime）。
    // character_scale は元絵基準（sprite.scale = 値）で、画面基準の character_height_ratio と対照的。

    // 正常な数値は Some(0.5)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_scale: 0.5
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.character_scale,
        Some(0.5),
        "frontmatter の character_scale が数値で parse されること"
    );

    // 未指定なら None（runtime 側で下位優先順位／原寸へフォールバック）。
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc_none = parser::parse(input_none);
    assert_eq!(doc_none.character_scale, None);

    // 空文字（`character_scale:`）なら None（character_height_ratio と同じ規約）。
    let input_empty = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_scale:
---

## 1-1: シーン

ナレ。
"#;
    let doc_empty = parser::parse(input_empty);
    assert_eq!(doc_empty.character_scale, None);

    // 非数値（`character_scale: abc`）なら None（parse 失敗を握りつぶす）。
    let input_bad = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_scale: abc
---

## 1-1: シーン

ナレ。
"#;
    let doc_bad = parser::parse(input_bad);
    assert_eq!(doc_bad.character_scale, None);
}

#[test]
fn test_character_scale_round_trip_with_other_frontmatter() {
    // parse → emit → parse で character_scale が保持され、character_y_ratio /
    // character_height_ratio（画面基準・別軸）と共存すること (#378)。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
character_y_ratio: 1.05
character_height_ratio: 0.3
character_scale: 0.5
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_scale, Some(0.5));
    assert_eq!(doc.character_height_ratio, Some(0.3));
    assert_eq!(doc.character_y_ratio, Some(1.05));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("character_scale: 0.5"),
        "emit 出力に character_scale が含まれること（quote なしの数値）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.character_scale,
        Some(0.5),
        "round-trip で character_scale が保持される"
    );
    // 共存フィールドも壊れていないこと（元絵基準の scale と画面基準の height_ratio が両立）。
    assert_eq!(doc2.character_height_ratio, Some(0.3));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.aspect_ratio, "9:16");
}

#[test]
fn test_character_scale_none_omits_emit_line() {
    // character_scale が None なら emit に `character_scale:` 行が出ないこと (#378)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_scale, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("character_scale:"),
        "character_scale が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_character_y_ratio_integer_round_trips_as_float() {
    // R-7: 整数値 `1` は Some(1.0) で parse され、emit → 再 parse でも Some(1.0) を保つこと (#308)。
    //   Rust の f64 Display は 1.0 → "1" なので emit 行は `character_y_ratio: 1` になり、
    //   再 parse で "1".parse::<f64>() = Some(1.0) に戻る（整数表記でも比率は f64 として一貫する）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: 1
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_y_ratio, Some(1.0));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.character_y_ratio,
        Some(1.0),
        "整数 1 は round-trip で Some(1.0) を保つ"
    );
}

#[test]
fn test_character_y_ratio_none_omits_emit_line() {
    // R-8: character_y_ratio が None なら emit に `character_y_ratio:` 行が出ないこと (#308)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_y_ratio, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("character_y_ratio:"),
        "character_y_ratio が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_character_y_ratio_passes_through_special_values_without_clamping() {
    // R-9: 責務分界 (#308)。parser は範囲クランプ・非有限の neutralize を一切しない。
    //   `nan` → Some(NaN)（is_nan）/ `inf` → Some(inf)（is_infinite）/ `-0.5` → Some(-0.5)。
    //   安全側フォールバック（NaN/Inf → 1.0、範囲外 → [0,2] クランプ）は runtime（CharacterLayer）の
    //   責務。parser がここで丸めると一元所有が崩れるため、生の数値を透過する設計を固定する。

    // nan → Some(NaN)。
    let input_nan = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: nan
---

## 1-1: シーン

ナレ。
"#;
    let doc_nan = parser::parse(input_nan);
    let v_nan = doc_nan
        .character_y_ratio
        .expect("nan は Some(NaN) で parse される（parser はクランプしない）");
    assert!(v_nan.is_nan(), "character_y_ratio: nan は NaN を透過する");

    // inf → Some(inf)。
    let input_inf = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: inf
---

## 1-1: シーン

ナレ。
"#;
    let doc_inf = parser::parse(input_inf);
    let v_inf = doc_inf
        .character_y_ratio
        .expect("inf は Some(inf) で parse される（parser はクランプしない）");
    assert!(
        v_inf.is_infinite(),
        "character_y_ratio: inf は Infinity を透過する"
    );

    // -0.5 → Some(-0.5)（範囲外でも parser は透過する）。
    let input_neg = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_y_ratio: -0.5
---

## 1-1: シーン

ナレ。
"#;
    let doc_neg = parser::parse(input_neg);
    assert_eq!(
        doc_neg.character_y_ratio,
        Some(-0.5),
        "character_y_ratio: -0.5 は範囲外でも parser がクランプせず透過する"
    );
}

// --- #310: skip_enabled / debug_enabled (再生 UI ボタンの per-game 出し分け) ---
//
// frontmatter `skip_enabled:` / `debug_enabled:` を Option<bool> で透過する。
// `parse_bool_kv` 再利用で `true`/`false`（大文字小文字無視）のみ受理し、空・不正値・
// coerce 系（yes/1/on）は None（runtime 既定: skip=true / debug=false にフォールバック）。
// parser は private な parse_bool_kv を直接公開しないため、parse() 経由で doc フィールドを縛る。

/// `skip_enabled: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn skip_enabled_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nskip_enabled:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_skip_enabled_parses_true_false() {
    // DT3-1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&skip_enabled_doc(" true"));
    assert_eq!(
        doc_true.skip_enabled,
        Some(true),
        "skip_enabled: true は Some(true)"
    );

    let doc_false = parser::parse(&skip_enabled_doc(" false"));
    assert_eq!(
        doc_false.skip_enabled,
        Some(false),
        "skip_enabled: false は Some(false)"
    );
}

#[test]
fn test_document_skip_enabled_is_case_insensitive() {
    // DT3-2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&skip_enabled_doc(" TRUE"));
    assert_eq!(
        doc_upper.skip_enabled,
        Some(true),
        "skip_enabled: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&skip_enabled_doc(" False"));
    assert_eq!(
        doc_mixed.skip_enabled,
        Some(false),
        "skip_enabled: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_skip_enabled_unspecified_is_none() {
    // DT3-3: frontmatter にキーが無ければ None（runtime 既定 true=出すにフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.skip_enabled, None,
        "skip_enabled 未指定は None（既定 true にフォールバック）"
    );
}

#[test]
fn test_document_skip_enabled_empty_is_none() {
    // DT3-4: 空 `skip_enabled:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。character_y_ratio の空文字規約と同じ向き）。
    let doc_empty = parser::parse(&skip_enabled_doc(""));
    assert_eq!(doc_empty.skip_enabled, None, "空 skip_enabled: は None");

    let doc_empty_quote = parser::parse(&skip_enabled_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.skip_enabled, None,
        "skip_enabled: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_skip_enabled_does_not_coerce_truthy_values() {
    // DT3-5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    //   YAML 緩い真偽（yes/on/1）を受けると frontmatter の意味が曖昧になるため、parse_bool_kv は
    //   `true`/`false` だけを真偽として扱い、それ以外は「未指定」と同じ None にする。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&skip_enabled_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.skip_enabled, None,
            "skip_enabled: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_skip_enabled_garbage_is_none() {
    // DT3-6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&skip_enabled_doc(" maybe-later"));
    assert_eq!(
        doc.skip_enabled, None,
        "skip_enabled: maybe-later（garbage）は None"
    );
}

#[test]
fn test_document_debug_enabled_parses_true_false() {
    // DT3-debug: debug_enabled も skip_enabled と同型（parse_bool_kv 共有）。最低 1 本で
    //   `true`→Some(true) / `false`→Some(false) / 未指定→None / 緩い真偽 `1`→None を縛る。
    let make = |value: &str| {
        format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ndebug_enabled:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
        )
    };

    let doc_true = parser::parse(&make(" true"));
    assert_eq!(
        doc_true.debug_enabled,
        Some(true),
        "debug_enabled: true は Some(true)"
    );

    let doc_false = parser::parse(&make(" false"));
    assert_eq!(
        doc_false.debug_enabled,
        Some(false),
        "debug_enabled: false は Some(false)"
    );

    // 未指定は None（runtime 既定 false=出さないにフォールバック）。
    let input_none = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    assert_eq!(
        parser::parse(input_none).debug_enabled,
        None,
        "debug_enabled 未指定は None（既定 false にフォールバック）"
    );

    // `1`（緩い真偽）は coerce されず None。
    assert_eq!(
        parser::parse(&make(" 1")).debug_enabled,
        None,
        "debug_enabled: 1 は coerce されず None（厳格）"
    );
}

#[test]
fn test_skip_enabled_false_round_trips() {
    // E1: skip_enabled: false → emit に `skip_enabled: false` を含み、再 parse で Some(false)。
    //   E5 も兼ねる: falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）。
    let doc = parser::parse(&skip_enabled_doc(" false"));
    assert_eq!(doc.skip_enabled, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("skip_enabled: false"),
        "emit に `skip_enabled: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.skip_enabled,
        Some(false),
        "round-trip で skip_enabled: false が保持される"
    );
}

#[test]
fn test_debug_enabled_true_round_trips() {
    // E2: debug_enabled: true → emit に `debug_enabled: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
debug_enabled: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.debug_enabled, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("debug_enabled: true"),
        "emit に `debug_enabled: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.debug_enabled,
        Some(true),
        "round-trip で debug_enabled: true が保持される"
    );
}

#[test]
fn test_skip_and_debug_enabled_none_omit_emit_lines() {
    // E3: 両方 None なら emit にどちらのキーも出ない（skip_serializing_if = Option::is_none）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.skip_enabled, None);
    assert_eq!(doc.debug_enabled, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("skip_enabled:"),
        "skip_enabled が None なら emit に出ない: {emitted}"
    );
    assert!(
        !emitted.contains("debug_enabled:"),
        "debug_enabled が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_skip_debug_enabled_round_trip_with_other_frontmatter() {
    // E4: skip_enabled / debug_enabled / character_y_ratio / dialog_style / aspect_ratio を
    //   1 ドキュメントに同居させ、parse → emit → parse で全フィールドが保持されること。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "novel"
character_y_ratio: 1.05
character_fade_ms: 700
skip_enabled: false
debug_enabled: true
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.skip_enabled, Some(false));
    assert_eq!(doc.debug_enabled, Some(true));
    assert_eq!(doc.character_fade_ms, Some(700));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    // 真偽 2 フィールドが保持される。
    assert_eq!(
        doc2.skip_enabled,
        Some(false),
        "skip_enabled が round-trip で保持される"
    );
    assert_eq!(
        doc2.debug_enabled,
        Some(true),
        "debug_enabled が round-trip で保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.character_fade_ms, Some(700));
    // ドキュメント全体が安定（parse → emit → parse が冪等）。
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

// --- #407: background_fade_ms (背景クロスフェード・退場フェード時間の per-game 設定) ---
//
// frontmatter `background_fade_ms:` を Option<u32> で透過する。character_fade_ms と対称の流儀で
// `unquote(val.trim()).parse::<u32>().ok()` を通し、数値（引用符許容）のみ受理する。空・非数値・
// 負値・小数は None（runtime 既定: BACKGROUND_CROSSFADE_MS=700ms にフォールバック）にする。
// parser は内部変数を直接公開しないため、parse() 経由で doc.background_fade_ms を縛る。

/// `background_fade_ms: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn background_fade_ms_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nbackground_fade_ms:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_background_fade_ms_parses_number() {
    // A1: 数値はそのまま Some(N)（ms・u32）。character_fade_ms と同じ流儀。
    let doc = parser::parse(&background_fade_ms_doc(" 2000"));
    assert_eq!(
        doc.background_fade_ms,
        Some(2000),
        "background_fade_ms: 2000 は Some(2000)"
    );
}

#[test]
fn test_document_background_fade_ms_unspecified_is_none() {
    // A2: frontmatter にキーが無ければ None（runtime 既定 700ms=BACKGROUND_CROSSFADE_MS にフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.background_fade_ms, None,
        "background_fade_ms 未指定は None（既定 700ms にフォールバック）"
    );
}

#[test]
fn test_document_background_fade_ms_empty_is_none() {
    // A3: 空 `background_fade_ms:`（値なし）・空引用 `""` はどちらも None（parse::<u32> 失敗を握りつぶす）。
    let doc_empty = parser::parse(&background_fade_ms_doc(""));
    assert_eq!(
        doc_empty.background_fade_ms, None,
        "空 background_fade_ms: は None"
    );

    let doc_empty_quote = parser::parse(&background_fade_ms_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.background_fade_ms, None,
        "background_fade_ms: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_background_fade_ms_non_numeric_is_none() {
    // A4: 非数値（garbage）・負値・小数・全角数字は u32 parse 失敗で None（character_fade_ms と対称）。
    for garbage in ["fast", "2000ms", "-1", "1.5", "２０００"] {
        let doc = parser::parse(&background_fade_ms_doc(&format!(" {garbage}")));
        assert_eq!(
            doc.background_fade_ms, None,
            "background_fade_ms: {garbage}（非 u32）は None"
        );
    }
}

#[test]
fn test_document_background_fade_ms_quoted_number_parses() {
    // A5: 引用符付き数値は unquote されて Some(N)（character_fade_ms と同じ unquote 経路）。
    let doc = parser::parse(&background_fade_ms_doc(" \"2000\""));
    assert_eq!(
        doc.background_fade_ms,
        Some(2000),
        "background_fade_ms: \"2000\" は unquote 後に Some(2000)"
    );
}

#[test]
fn test_background_fade_ms_round_trip() {
    // B1: parse → emit → parse で値が保持され、emit に `background_fade_ms: 2000` が出る（emitter 対称）。
    let doc = parser::parse(&background_fade_ms_doc(" 2000"));
    assert_eq!(doc.background_fade_ms, Some(2000));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("background_fade_ms: 2000"),
        "emit に `background_fade_ms: 2000` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.background_fade_ms,
        Some(2000),
        "round-trip で background_fade_ms が保持される"
    );
}

#[test]
fn test_background_fade_ms_none_omits_emit_line() {
    // B2: None なら emit に `background_fade_ms:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.background_fade_ms, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("background_fade_ms:"),
        "background_fade_ms が None なら emit に出ない: {emitted}"
    );
}

// --- character_move_ms (入場・退場の方向モーション徒歩移動所要時間の per-game 設定, #684) ---

#[test]
fn test_character_move_ms_round_trip() {
    // parse → emit → parse で値が保持され、emit に `character_move_ms: 1800` が出る（emitter 対称）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_move_ms: 1800\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.character_move_ms, Some(1800));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("character_move_ms: 1800"),
        "emit に `character_move_ms: 1800` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.character_move_ms,
        Some(1800),
        "round-trip で character_move_ms が保持される"
    );
}

#[test]
fn test_character_move_ms_none_omits_emit_line() {
    // None なら emit に `character_move_ms:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.character_move_ms, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("character_move_ms:"),
        "character_move_ms が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_character_move_ms_coexists_with_character_fade_ms() {
    // character_fade_ms と対称・独立に共存する（片方の値がもう片方へ混ざらない）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\ncharacter_fade_ms: 500\ncharacter_move_ms: 1800\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.character_fade_ms, Some(500));
    assert_eq!(doc.character_move_ms, Some(1800));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.character_fade_ms, Some(500));
    assert_eq!(doc2.character_move_ms, Some(1800));
}

// --- event_image_fade_ms (イベント絵フェード時間の per-game 設定) ---

fn event_image_fade_ms_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nevent_image_fade_ms:{value}\n---\n\n## 1-1: シーン\n\n[イベント絵: story/x.webp]\n本文。\n[イベント絵終了]\n"
    )
}

#[test]
fn test_document_event_image_fade_ms_parses_number() {
    let doc = parser::parse(&event_image_fade_ms_doc(" 700"));
    assert_eq!(doc.event_image_fade_ms, Some(700));
}

#[test]
fn test_document_event_image_fade_ms_invalid_values_are_none() {
    for garbage in ["", "\"\"", "slow", "-1", "1.5", "７００"] {
        let doc = parser::parse(&event_image_fade_ms_doc(&format!(" {garbage}")));
        assert_eq!(
            doc.event_image_fade_ms, None,
            "event_image_fade_ms: {garbage}（非 u32）は None"
        );
    }
}

#[test]
fn test_event_image_fade_ms_round_trip() {
    let doc = parser::parse(&event_image_fade_ms_doc(" \"1400\""));
    assert_eq!(doc.event_image_fade_ms, Some(1400));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("event_image_fade_ms: 1400"),
        "emit に `event_image_fade_ms: 1400` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.event_image_fade_ms, Some(1400));
}

#[test]
fn test_event_image_fade_ms_coexists_with_character_and_background_fade_ms() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_fade_ms: 500
background_fade_ms: 2000
event_image_fade_ms: 700
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.character_fade_ms, Some(500));
    assert_eq!(doc.background_fade_ms, Some(2000));
    assert_eq!(doc.event_image_fade_ms, Some(700));

    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.character_fade_ms, Some(500));
    assert_eq!(doc2.background_fade_ms, Some(2000));
    assert_eq!(doc2.event_image_fade_ms, Some(700));
}

#[test]
fn test_background_fade_ms_coexists_with_character_fade_ms() {
    // B3: character_fade_ms と対称・独立に共存する（片方の値がもう片方へ混ざらない）。#407 の
    //   「背景フェードと立ち絵フェードを別々の per-game 数値で持つ」対称性を縛る。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
character_fade_ms: 500
background_fade_ms: 2000
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.character_fade_ms,
        Some(500),
        "character_fade_ms は独立に Some(500)"
    );
    assert_eq!(
        doc.background_fade_ms,
        Some(2000),
        "background_fade_ms は独立に Some(2000)"
    );

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.character_fade_ms, Some(500));
    assert_eq!(doc2.background_fade_ms, Some(2000));
    assert_eq!(doc, doc2, "両フェード時間共存の round-trip が安定する");
}

// --- #409: background_color (下地ベタ＝bgGraphics の既定色の per-game 設定) ---
//
// frontmatter `background_color:` を Option<String> で透過する。font_family と同じく
// `unquote(val.trim())` を通し、空なら None（runtime で既定の黒 #000000 にフォールバック）にする。
// 色解決（#rrggbb → 数値）は runtime 側の責務で、parser は文字列をそのまま素通しする（不正 hex も保持）。
// parser は内部変数を直接公開しないため、parse() 経由で doc.background_color を縛る。

/// `background_color: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn background_color_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nbackground_color:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_background_color_parses_quoted_hex() {
    // A1: `background_color: "#334455"` は unquote されて Some("#334455")。
    let doc = parser::parse(&background_color_doc(" \"#334455\""));
    assert_eq!(
        doc.background_color,
        Some("#334455".to_string()),
        "background_color: \"#334455\" は unquote 後に Some(\"#334455\")"
    );
}

#[test]
fn test_document_background_color_parses_unquoted_hex() {
    // A1': 引用符なし `#334455` もそのまま Some("#334455")（font_family と同じ生透過）。
    let doc = parser::parse(&background_color_doc(" #334455"));
    assert_eq!(
        doc.background_color,
        Some("#334455".to_string()),
        "引用符なし background_color も Some(\"#334455\")"
    );
}

#[test]
fn test_document_background_color_unspecified_is_none() {
    // A2: frontmatter にキーが無ければ None（runtime 既定の黒 #000000 にフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.background_color, None,
        "background_color 未指定は None（既定の黒にフォールバック）"
    );
}

#[test]
fn test_document_background_color_empty_is_none() {
    // A3: 空 `background_color:`（値なし）・空引用 `""` はどちらも None（unquote 後に空文字→None）。
    let doc_empty = parser::parse(&background_color_doc(""));
    assert_eq!(
        doc_empty.background_color, None,
        "空 background_color: は None"
    );

    let doc_empty_quote = parser::parse(&background_color_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.background_color, None,
        "background_color: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_background_color_preserves_invalid_string() {
    // A4: 不正 hex（garbage）も文字列としてそのまま保持する（色解決は runtime、描画は黒に倒れる）。
    let doc = parser::parse(&background_color_doc(" \"#zzz\""));
    assert_eq!(
        doc.background_color,
        Some("#zzz".to_string()),
        "不正 hex #zzz も文字列として Some(\"#zzz\") で保持（round-trip 保持）"
    );
}

#[test]
fn test_background_color_round_trip_quoted() {
    // B1: parse → emit → parse で値が保持され、emit に `background_color: "#334455"` が
    //   （font_family 同様 double-quote 付きで）出る（emitter 対称）。
    let doc = parser::parse(&background_color_doc(" \"#334455\""));
    assert_eq!(doc.background_color, Some("#334455".to_string()));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("background_color: \"#334455\""),
        "emit に `background_color: \"#334455\"`（double-quote 付き）が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.background_color,
        Some("#334455".to_string()),
        "round-trip で background_color が保持される"
    );
}

#[test]
fn test_background_color_none_omits_emit_line() {
    // B2: None なら emit に `background_color:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.background_color, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("background_color:"),
        "background_color が None なら emit に出ない: {emitted}"
    );
}

// #440: seekbar_color（SeekBar のフィル／つまみ色）— background_color と同じ流儀。
fn seekbar_color_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nseekbar_color:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_seekbar_color_parses_quoted_hex() {
    // seekbar_color: "#b8934f" は unquote されて Some("#b8934f")。
    let doc = parser::parse(&seekbar_color_doc(" \"#b8934f\""));
    assert_eq!(
        doc.seekbar_color,
        Some("#b8934f".to_string()),
        "seekbar_color: \"#b8934f\" は unquote 後に Some(\"#b8934f\")"
    );
}

#[test]
fn test_document_seekbar_color_parses_unquoted_hex() {
    // 引用符なし #b8934f もそのまま Some("#b8934f")。
    let doc = parser::parse(&seekbar_color_doc(" #b8934f"));
    assert_eq!(doc.seekbar_color, Some("#b8934f".to_string()));
}

#[test]
fn test_document_seekbar_color_unspecified_is_none() {
    // 未指定は None（runtime 既定の水色 #a8dadc にフォールバック）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(
        doc.seekbar_color, None,
        "seekbar_color 未指定は None（既定の水色にフォールバック）"
    );
}

#[test]
fn test_document_seekbar_color_empty_is_none() {
    // 空 seekbar_color:（値なし）・空引用 "" はどちらも None。
    assert_eq!(parser::parse(&seekbar_color_doc("")).seekbar_color, None);
    assert_eq!(
        parser::parse(&seekbar_color_doc(" \"\"")).seekbar_color,
        None
    );
}

#[test]
fn test_seekbar_color_round_trip_quoted() {
    // parse → emit → parse で値が保持され、emit に double-quote 付きで出る。
    let doc = parser::parse(&seekbar_color_doc(" \"#b8934f\""));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("seekbar_color: \"#b8934f\""),
        "emit に `seekbar_color: \"#b8934f\"` が含まれること: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.seekbar_color, Some("#b8934f".to_string()));
}

#[test]
fn test_seekbar_color_none_omits_emit_line() {
    // None なら emit に `seekbar_color:` 行が出ない。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("seekbar_color:"),
        "seekbar_color が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_background_color_coexists_with_fade_ms_fields() {
    // B3: character_fade_ms / background_fade_ms と独立・対称に共存する（値が互いに混ざらない）。
    //   #409 の「下地色・立ち絵フェード・背景フェードを別々の per-game 値で持つ」独立性を縛る。
    // 値に `"#...` を含むため raw string は `r##"..."##`（`"#` が区切りに化けるのを防ぐ）。
    let input = r##"---
engine: name-name
chapter: 1
title: "テスト"
character_fade_ms: 500
background_fade_ms: 2000
background_color: "#112233"
---

## 1-1: シーン

ナレ。
"##;
    let doc = parser::parse(input);
    assert_eq!(
        doc.character_fade_ms,
        Some(500),
        "character_fade_ms は独立に Some(500)"
    );
    assert_eq!(
        doc.background_fade_ms,
        Some(2000),
        "background_fade_ms は独立に Some(2000)"
    );
    assert_eq!(
        doc.background_color,
        Some("#112233".to_string()),
        "background_color は独立に Some(\"#112233\")"
    );

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.character_fade_ms, Some(500));
    assert_eq!(doc2.background_fade_ms, Some(2000));
    assert_eq!(doc2.background_color, Some("#112233".to_string()));
    assert_eq!(doc, doc2, "3 フィールド共存の round-trip が安定する");
}

#[test]
fn test_background_color_emit_strips_inner_quotes_to_protect_round_trip() {
    // B4: 値に `"` が混じっても emit 時に取り除き round-trip を壊さない（font_family と同じ流儀）。
    //   実用上 `"` を含む色文字列は無いが、emitter の double-quote 包みが破れない保証を固定する。
    let doc = parser::parse(&background_color_doc(" #33\"44\"55"));
    // unquote は「両端が同じ引用符のとき」だけ剥がすため、内側 `"` を含むこの値は素通しで保持される。
    assert_eq!(doc.background_color, Some("#33\"44\"55".to_string()));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("background_color: \"#334455\""),
        "emit は内側の `\"` を除去して `background_color: \"#334455\"` を出す: {emitted}"
    );
    // 除去後の値で round-trip が安定する（emit → parse で double-quote が破れない）。
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.background_color, Some("#334455".to_string()));
}

// --- #382: speaker_nudge (話者交代 nudge の per-game 出し分け) ---
//
// frontmatter `speaker_nudge:` を Option<bool> で透過する。skip_enabled / debug_enabled と同型で
// `parse_bool_kv` を共有し、`true`/`false`（大文字小文字無視）のみ受理、空・不正値・coerce 系
//（yes/1/on）は None（runtime 既定: true=発火＝#286 後方互換）にフォールバックする。
// parser は private な parse_bool_kv を直接公開しないため、parse() 経由で doc フィールドを縛る。

/// `speaker_nudge: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn speaker_nudge_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nspeaker_nudge:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_speaker_nudge_parses_true_false() {
    // A1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&speaker_nudge_doc(" true"));
    assert_eq!(
        doc_true.speaker_nudge,
        Some(true),
        "speaker_nudge: true は Some(true)"
    );

    let doc_false = parser::parse(&speaker_nudge_doc(" false"));
    assert_eq!(
        doc_false.speaker_nudge,
        Some(false),
        "speaker_nudge: false は Some(false)"
    );
}

#[test]
fn test_document_speaker_nudge_is_case_insensitive() {
    // A2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&speaker_nudge_doc(" TRUE"));
    assert_eq!(
        doc_upper.speaker_nudge,
        Some(true),
        "speaker_nudge: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&speaker_nudge_doc(" False"));
    assert_eq!(
        doc_mixed.speaker_nudge,
        Some(false),
        "speaker_nudge: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_speaker_nudge_unspecified_is_none() {
    // A3: frontmatter にキーが無ければ None（runtime 既定 false＝非発火にフォールバック＝opt-in）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.speaker_nudge, None,
        "speaker_nudge 未指定は None（既定 false にフォールバック）"
    );
}

#[test]
fn test_document_speaker_nudge_empty_is_none() {
    // A4: 空 `speaker_nudge:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。skip_enabled の空文字規約と同じ向き）。
    let doc_empty = parser::parse(&speaker_nudge_doc(""));
    assert_eq!(doc_empty.speaker_nudge, None, "空 speaker_nudge: は None");

    let doc_empty_quote = parser::parse(&speaker_nudge_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.speaker_nudge, None,
        "speaker_nudge: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_speaker_nudge_does_not_coerce_truthy_values() {
    // A5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    //   YAML 緩い真偽を受けると frontmatter の意味が曖昧になるため、parse_bool_kv は `true`/`false`
    //   だけを真偽として扱い、それ以外は「未指定」と同じ None にする（既定 false にフォールバック）。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&speaker_nudge_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.speaker_nudge, None,
            "speaker_nudge: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_speaker_nudge_garbage_is_none() {
    // A6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&speaker_nudge_doc(" maybe-later"));
    assert_eq!(
        doc.speaker_nudge, None,
        "speaker_nudge: maybe-later（garbage）は None"
    );
}

#[test]
fn test_speaker_nudge_false_round_trips() {
    // B1: speaker_nudge: false → emit に `speaker_nudge: false` を含み、再 parse で Some(false)。
    //   falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    //   これが抜けると「false を書いたのに round-trip で消える＝抑制が効かなくなる」事故になる。
    let doc = parser::parse(&speaker_nudge_doc(" false"));
    assert_eq!(doc.speaker_nudge, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("speaker_nudge: false"),
        "emit に `speaker_nudge: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.speaker_nudge,
        Some(false),
        "round-trip で speaker_nudge: false が保持される"
    );
}

#[test]
fn test_speaker_nudge_true_round_trips() {
    // B2: speaker_nudge: true → emit に `speaker_nudge: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
speaker_nudge: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.speaker_nudge, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("speaker_nudge: true"),
        "emit に `speaker_nudge: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.speaker_nudge,
        Some(true),
        "round-trip で speaker_nudge: true が保持される"
    );
}

#[test]
fn test_speaker_nudge_none_omits_emit_line() {
    // B3: None なら emit に `speaker_nudge:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.speaker_nudge, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("speaker_nudge:"),
        "speaker_nudge が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_speaker_nudge_round_trip_with_other_frontmatter() {
    // B4: speaker_nudge を他の per-game frontmatter（skip_enabled / dialog_style / aspect_ratio 等）と
    //   同居させ、parse → emit → parse で全フィールドが保持されること。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "novel"
character_y_ratio: 1.05
character_fade_ms: 700
skip_enabled: false
debug_enabled: true
speaker_nudge: false
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.speaker_nudge, Some(false));
    assert_eq!(doc.skip_enabled, Some(false));
    assert_eq!(doc.debug_enabled, Some(true));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    // speaker_nudge が保持される。
    assert_eq!(
        doc2.speaker_nudge,
        Some(false),
        "speaker_nudge が round-trip で保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.skip_enabled, Some(false));
    assert_eq!(doc2.debug_enabled, Some(true));
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.character_fade_ms, Some(700));
    // ドキュメント全体が安定（parse → emit → parse が冪等）。
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

#[test]
fn test_auto_play_true_false_round_trips() {
    // #436: auto_play: true / false が parse → emit → parse で保持される。
    //   false（falsy）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    for (val, expected) in [(" true", Some(true)), (" false", Some(false))] {
        let input = format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nauto_play:{val}\n---\n\n## 1-1: シーン\n\nナレ。\n"
        );
        let doc = parser::parse(&input);
        assert_eq!(doc.auto_play, expected, "auto_play:{val} が parse される");

        let emitted = emitter::emit(&doc);
        let want = format!("auto_play: {}", expected.unwrap());
        assert!(
            emitted.contains(&want),
            "emit に `{want}` が含まれること: {emitted}"
        );

        let doc2 = parser::parse(&emitted);
        assert_eq!(
            doc2.auto_play, expected,
            "round-trip で auto_play が保持される"
        );
    }
}

#[test]
fn test_auto_play_unspecified_is_none_and_omitted() {
    // #436: 未指定なら None（runtime 既定 false＝手送り）。emit にも `auto_play:` 行は出ない。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.auto_play, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("auto_play:"),
        "None のとき emit に `auto_play:` 行が出ない: {emitted}"
    );
}

// --- #442: split_layout（画像/テキストを左右・上下に分割配置するモード） ---
//
// frontmatter `split_layout:` を Option<bool> で透過する。skip_enabled / speaker_nudge と同型で
// `parse_bool_kv` を共有し、`true`/`false`（大文字小文字無視）のみ受理、空・不正値・coerce 系
//（yes/1/on）は None（runtime 既定: false=従来の全面+オーバーレイ）にフォールバックする。
// このリポで繰り返し起きている事故パターン（#310/#378/#436/#440＝新フィールドが parser か
// normalizeDocument のどちらかで黙って消える）の parser 側生存確認。

/// `split_layout: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn split_layout_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nsplit_layout:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_split_layout_parses_true_false() {
    // G1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&split_layout_doc(" true"));
    assert_eq!(
        doc_true.split_layout,
        Some(true),
        "split_layout: true は Some(true)"
    );

    let doc_false = parser::parse(&split_layout_doc(" false"));
    assert_eq!(
        doc_false.split_layout,
        Some(false),
        "split_layout: false は Some(false)"
    );
}

#[test]
fn test_document_split_layout_is_case_insensitive() {
    // G2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&split_layout_doc(" TRUE"));
    assert_eq!(
        doc_upper.split_layout,
        Some(true),
        "split_layout: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&split_layout_doc(" False"));
    assert_eq!(
        doc_mixed.split_layout,
        Some(false),
        "split_layout: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_split_layout_unspecified_is_none() {
    // G3: frontmatter にキーが無ければ None（runtime 既定 false＝従来の全面+オーバーレイにフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.split_layout, None,
        "split_layout 未指定は None（既定 false にフォールバック）"
    );
}

#[test]
fn test_document_split_layout_empty_is_none() {
    // G4: 空 `split_layout:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。skip_enabled / speaker_nudge と同じ向き）。
    let doc_empty = parser::parse(&split_layout_doc(""));
    assert_eq!(doc_empty.split_layout, None, "空 split_layout: は None");

    let doc_empty_quote = parser::parse(&split_layout_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.split_layout, None,
        "split_layout: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_split_layout_does_not_coerce_truthy_values() {
    // G5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    //   YAML 緩い真偽（yes/on/1）を受けると frontmatter の意味が曖昧になるため、parse_bool_kv は
    //   `true`/`false` だけを真偽として扱い、それ以外は「未指定」と同じ None にする。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&split_layout_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.split_layout, None,
            "split_layout: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_split_layout_garbage_is_none() {
    // G6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&split_layout_doc(" maybe-later"));
    assert_eq!(
        doc.split_layout, None,
        "split_layout: maybe-later（garbage）は None"
    );
}

#[test]
fn test_split_layout_false_round_trips() {
    // G7: split_layout: false → emit に `split_layout: false` を含み、再 parse で Some(false)。
    //   falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    //   これが抜けると「false を書いたのに round-trip で消える＝分割配置の抑制が効かなくなる」事故になる。
    let doc = parser::parse(&split_layout_doc(" false"));
    assert_eq!(doc.split_layout, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("split_layout: false"),
        "emit に `split_layout: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.split_layout,
        Some(false),
        "round-trip で split_layout: false が保持される"
    );
}

#[test]
fn test_split_layout_true_round_trips() {
    // G8: split_layout: true → emit に `split_layout: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
split_layout: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.split_layout, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("split_layout: true"),
        "emit に `split_layout: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.split_layout,
        Some(true),
        "round-trip で split_layout: true が保持される"
    );
}

#[test]
fn test_split_layout_none_omits_emit_line() {
    // G9: None なら emit に `split_layout:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.split_layout, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("split_layout:"),
        "split_layout が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_split_layout_unspecified_stays_none_through_round_trip() {
    // G9b: 未指定 → emit されない → 再 parse でも None のまま（往復で false 等に化けない）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.split_layout, None,
        "未指定の round-trip は None のまま（false へ化けない）"
    );
}

#[test]
fn test_split_layout_round_trip_with_other_per_game_frontmatter() {
    // G10: split_layout を他の per-game frontmatter（skip_enabled / dialog_style / aspect_ratio 等）と
    //   同居させ、parse → emit → parse で全フィールドが保持され、互いに値が潰れないこと。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "novel"
character_y_ratio: 1.05
character_fade_ms: 700
skip_enabled: false
debug_enabled: true
speaker_nudge: false
split_layout: true
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.split_layout, Some(true));
    assert_eq!(doc.speaker_nudge, Some(false));
    assert_eq!(doc.skip_enabled, Some(false));
    assert_eq!(doc.debug_enabled, Some(true));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    // split_layout が round-trip で保持される。
    assert_eq!(
        doc2.split_layout,
        Some(true),
        "split_layout が round-trip で保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.speaker_nudge, Some(false));
    assert_eq!(doc2.skip_enabled, Some(false));
    assert_eq!(doc2.debug_enabled, Some(true));
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.dialog_style.as_deref(), Some("novel"));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.character_fade_ms, Some(700));
    // ドキュメント全体が安定（parse → emit → parse が冪等）。
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

// --- #448: sentence_per_page（文単位の厳密改頁を dialog_style と独立に有効化） ---
//
// frontmatter `sentence_per_page:` を Option<bool> で透過する。skip_enabled / speaker_nudge /
// split_layout と同型で `parse_bool_kv` を共有し、`true`/`false`（大文字小文字無視）のみ受理、
// 空・不正値・coerce 系（yes/1/on）は None（runtime 既定: false=従来どおり複数文が1ページに
// 同居しうる）にフォールバックする。このリポで繰り返し起きている事故パターン（#310/#378/#436/
// #440/#442＝新フィールドが parser か normalizeDocument のどちらかで黙って消える）の parser 側生存確認。

/// `sentence_per_page: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn sentence_per_page_doc(value: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nsentence_per_page:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_document_sentence_per_page_parses_true_false() {
    // I1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&sentence_per_page_doc(" true"));
    assert_eq!(
        doc_true.sentence_per_page,
        Some(true),
        "sentence_per_page: true は Some(true)"
    );

    let doc_false = parser::parse(&sentence_per_page_doc(" false"));
    assert_eq!(
        doc_false.sentence_per_page,
        Some(false),
        "sentence_per_page: false は Some(false)"
    );
}

#[test]
fn test_document_sentence_per_page_is_case_insensitive() {
    // I2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&sentence_per_page_doc(" TRUE"));
    assert_eq!(
        doc_upper.sentence_per_page,
        Some(true),
        "sentence_per_page: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&sentence_per_page_doc(" False"));
    assert_eq!(
        doc_mixed.sentence_per_page,
        Some(false),
        "sentence_per_page: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_sentence_per_page_unspecified_is_none() {
    // I3: frontmatter にキーが無ければ None（runtime 既定 false＝従来動作にフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.sentence_per_page, None,
        "sentence_per_page 未指定は None（既定 false にフォールバック）"
    );
}

#[test]
fn test_document_sentence_per_page_empty_is_none() {
    // I4: 空 `sentence_per_page:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。skip_enabled / split_layout と同じ向き）。
    let doc_empty = parser::parse(&sentence_per_page_doc(""));
    assert_eq!(
        doc_empty.sentence_per_page, None,
        "空 sentence_per_page: は None"
    );

    let doc_empty_quote = parser::parse(&sentence_per_page_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.sentence_per_page, None,
        "sentence_per_page: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_sentence_per_page_does_not_coerce_truthy_values() {
    // I5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&sentence_per_page_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.sentence_per_page, None,
            "sentence_per_page: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_sentence_per_page_garbage_is_none() {
    // I6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&sentence_per_page_doc(" maybe-later"));
    assert_eq!(
        doc.sentence_per_page, None,
        "sentence_per_page: maybe-later（garbage）は None"
    );
}

#[test]
fn test_sentence_per_page_false_round_trips() {
    // I7: sentence_per_page: false → emit に `sentence_per_page: false` を含み、再 parse で Some(false)。
    //   falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    let doc = parser::parse(&sentence_per_page_doc(" false"));
    assert_eq!(doc.sentence_per_page, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("sentence_per_page: false"),
        "emit に `sentence_per_page: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.sentence_per_page,
        Some(false),
        "round-trip で sentence_per_page: false が保持される"
    );
}

#[test]
fn test_sentence_per_page_true_round_trips() {
    // I8: sentence_per_page: true → emit に `sentence_per_page: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
sentence_per_page: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.sentence_per_page, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("sentence_per_page: true"),
        "emit に `sentence_per_page: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.sentence_per_page,
        Some(true),
        "round-trip で sentence_per_page: true が保持される"
    );
}

#[test]
fn test_sentence_per_page_none_omits_emit_line() {
    // I9: None なら emit に `sentence_per_page:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.sentence_per_page, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("sentence_per_page:"),
        "sentence_per_page が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_sentence_per_page_unspecified_stays_none_through_round_trip() {
    // I9b: 未指定 → emit されない → 再 parse でも None のまま（往復で false 等に化けない）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.sentence_per_page, None,
        "未指定の round-trip は None のまま（false へ化けない）"
    );
}

#[test]
fn test_sentence_per_page_round_trip_with_other_per_game_frontmatter() {
    // I10: sentence_per_page を他の per-game frontmatter（skip_enabled / dialog_style / split_layout 等）と
    //   同居させ、parse → emit → parse で全フィールドが保持され、互いに値が潰れないこと。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "adv"
character_y_ratio: 1.05
character_fade_ms: 700
skip_enabled: false
debug_enabled: true
speaker_nudge: false
split_layout: true
sentence_per_page: true
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.sentence_per_page, Some(true));
    assert_eq!(doc.split_layout, Some(true));
    assert_eq!(doc.speaker_nudge, Some(false));
    assert_eq!(doc.skip_enabled, Some(false));
    assert_eq!(doc.debug_enabled, Some(true));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    // sentence_per_page が round-trip で保持される。
    assert_eq!(
        doc2.sentence_per_page,
        Some(true),
        "sentence_per_page が round-trip で保持される"
    );
    // 共存フィールドも壊れていないこと。
    assert_eq!(doc2.split_layout, Some(true));
    assert_eq!(doc2.speaker_nudge, Some(false));
    assert_eq!(doc2.skip_enabled, Some(false));
    assert_eq!(doc2.debug_enabled, Some(true));
    assert_eq!(doc2.aspect_ratio, "9:16");
    assert_eq!(doc2.dialog_style.as_deref(), Some("adv"));
    assert_eq!(doc2.character_y_ratio, Some(1.05));
    assert_eq!(doc2.character_fade_ms, Some(700));
    // ドキュメント全体が安定（parse → emit → parse が冪等）。
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

// --- #466: pixel_art（テクスチャ拡大縮小フィルタを nearest-neighbor にするか） ---
//
// frontmatter `pixel_art:` を Option<bool> で透過する。sentence_per_page / split_layout と同型で
// `parse_bool_kv` を共有し、`true`/`false`（大文字小文字無視）のみ受理、空・不正値・coerce 系
// （yes/1/on）は None（runtime 既定: false=従来どおり linear、theo-hayami 等の塗り絵向け）に
// フォールバックする。このリポで繰り返し起きている事故パターン（#310/#378/#436/#440/#442＝
// 新フィールドが parser か normalizeDocument のどちらかで黙って消える）の parser 側生存確認。

/// `pixel_art: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn pixel_art_doc(value: &str) -> String {
    format!("---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\npixel_art:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n")
}

#[test]
fn test_document_pixel_art_parses_true_false() {
    // P1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&pixel_art_doc(" true"));
    assert_eq!(
        doc_true.pixel_art,
        Some(true),
        "pixel_art: true は Some(true)"
    );

    let doc_false = parser::parse(&pixel_art_doc(" false"));
    assert_eq!(
        doc_false.pixel_art,
        Some(false),
        "pixel_art: false は Some(false)"
    );
}

#[test]
fn test_document_pixel_art_is_case_insensitive() {
    // P2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&pixel_art_doc(" TRUE"));
    assert_eq!(
        doc_upper.pixel_art,
        Some(true),
        "pixel_art: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&pixel_art_doc(" False"));
    assert_eq!(
        doc_mixed.pixel_art,
        Some(false),
        "pixel_art: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_pixel_art_unspecified_is_none() {
    // P3: frontmatter にキーが無ければ None（runtime 既定 false＝従来どおり linear にフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.pixel_art, None,
        "pixel_art 未指定は None（既定 false にフォールバック）"
    );
}

#[test]
fn test_document_pixel_art_empty_is_none() {
    // P4: 空 `pixel_art:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。sentence_per_page / split_layout と同じ向き）。
    let doc_empty = parser::parse(&pixel_art_doc(""));
    assert_eq!(doc_empty.pixel_art, None, "空 pixel_art: は None");

    let doc_empty_quote = parser::parse(&pixel_art_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.pixel_art, None,
        "pixel_art: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_pixel_art_does_not_coerce_truthy_values() {
    // P5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&pixel_art_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.pixel_art, None,
            "pixel_art: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_pixel_art_garbage_is_none() {
    // P6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&pixel_art_doc(" maybe-later"));
    assert_eq!(
        doc.pixel_art, None,
        "pixel_art: maybe-later（garbage）は None"
    );
}

#[test]
fn test_pixel_art_false_round_trips() {
    // P7: pixel_art: false → emit に `pixel_art: false` を含み、再 parse で Some(false)。
    //   falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    let doc = parser::parse(&pixel_art_doc(" false"));
    assert_eq!(doc.pixel_art, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("pixel_art: false"),
        "emit に `pixel_art: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.pixel_art,
        Some(false),
        "round-trip で pixel_art: false が保持される"
    );
}

#[test]
fn test_pixel_art_true_round_trips() {
    // P8: pixel_art: true → emit に `pixel_art: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
pixel_art: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.pixel_art, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("pixel_art: true"),
        "emit に `pixel_art: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.pixel_art,
        Some(true),
        "round-trip で pixel_art: true が保持される"
    );
}

#[test]
fn test_pixel_art_none_omits_emit_line() {
    // P9: None なら emit に `pixel_art:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.pixel_art, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("pixel_art:"),
        "pixel_art が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_pixel_art_round_trip_with_other_per_game_frontmatter() {
    // P10: pixel_art を他の per-game frontmatter（split_layout / sentence_per_page 等）と
    //   同時に true で指定し、parse → emit → parse で全フィールドが独立して正しく保持されること。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "adv"
split_layout: true
sentence_per_page: true
pixel_art: true
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.pixel_art, Some(true));
    assert_eq!(doc.split_layout, Some(true));
    assert_eq!(doc.sentence_per_page, Some(true));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    assert_eq!(
        doc2.pixel_art,
        Some(true),
        "pixel_art が round-trip で保持される"
    );
    assert_eq!(doc2.split_layout, Some(true));
    assert_eq!(doc2.sentence_per_page, Some(true));
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

// --- #530/#547: fullscreen_image（フルキャンバス画像表示モード） ---
//
// frontmatter `fullscreen_image:` を Option<bool> で透過する。pixel_art / sentence_per_page /
// split_layout と同型で `parse_bool_kv` を共有し、`true`/`false`（大文字小文字無視）のみ受理、
// 空・不正値・coerce 系（yes/1/on）は None（runtime 既定: false=従来どおりテキストウィンドウを
// 隠さない）にフォールバックする。#547 must2: このリポで繰り返し起きている事故パターン
// （#310/#378/#436/#440/#442/#448/#466＝新フィールドが parser か normalizeDocument のどちらかで
// 黙って消える）の parser 側生存確認。`fullscreen_image` は #530 の初回実装時にこのクラスの
// 専用テストが一本も追加されておらず、独立レビュー（#547）で規約逸脱として指摘された。

/// `fullscreen_image: <value>` だけを frontmatter に持つ最小ドキュメントを組み立てる。
fn fullscreen_image_doc(value: &str) -> String {
    format!("---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\nfullscreen_image:{value}\n---\n\n## 1-1: シーン\n\nナレ。\n")
}

#[test]
fn test_document_fullscreen_image_parses_true_false() {
    // FI1: `true` → Some(true) / `false` → Some(false)（厳格な真偽の素直な往復）。
    let doc_true = parser::parse(&fullscreen_image_doc(" true"));
    assert_eq!(
        doc_true.fullscreen_image,
        Some(true),
        "fullscreen_image: true は Some(true)"
    );

    let doc_false = parser::parse(&fullscreen_image_doc(" false"));
    assert_eq!(
        doc_false.fullscreen_image,
        Some(false),
        "fullscreen_image: false は Some(false)"
    );
}

#[test]
fn test_document_fullscreen_image_is_case_insensitive() {
    // FI2: `TRUE` / `False` → 大文字小文字を無視して Some に倒す（parse_bool_kv の to_ascii_lowercase）。
    let doc_upper = parser::parse(&fullscreen_image_doc(" TRUE"));
    assert_eq!(
        doc_upper.fullscreen_image,
        Some(true),
        "fullscreen_image: TRUE は大文字無視で Some(true)"
    );

    let doc_mixed = parser::parse(&fullscreen_image_doc(" False"));
    assert_eq!(
        doc_mixed.fullscreen_image,
        Some(false),
        "fullscreen_image: False は大文字小文字無視で Some(false)"
    );
}

#[test]
fn test_document_fullscreen_image_unspecified_is_none() {
    // FI3: frontmatter にキーが無ければ None（runtime 既定 false にフォールバック）。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.fullscreen_image, None,
        "fullscreen_image 未指定は None（既定 false にフォールバック）"
    );
}

#[test]
fn test_document_fullscreen_image_empty_is_none() {
    // FI4: 空 `fullscreen_image:`（値なし）・空引用 `""` はどちらも None
    //   （parse_bool_kv が trim 後の空文字を弾く。pixel_art / sentence_per_page と同じ向き）。
    let doc_empty = parser::parse(&fullscreen_image_doc(""));
    assert_eq!(
        doc_empty.fullscreen_image, None,
        "空 fullscreen_image: は None"
    );

    let doc_empty_quote = parser::parse(&fullscreen_image_doc(" \"\""));
    assert_eq!(
        doc_empty_quote.fullscreen_image, None,
        "fullscreen_image: \"\" は unquote 後に空文字となり None"
    );
}

#[test]
fn test_document_fullscreen_image_does_not_coerce_truthy_values() {
    // FI5（重要）: `yes` / `1` / `on` は coerce せず None に倒す（厳格＝true/false 以外は無効）。
    for truthy in ["yes", "1", "on"] {
        let doc = parser::parse(&fullscreen_image_doc(&format!(" {truthy}")));
        assert_eq!(
            doc.fullscreen_image, None,
            "fullscreen_image: {truthy} は coerce されず None（厳格）"
        );
    }
}

#[test]
fn test_document_fullscreen_image_garbage_is_none() {
    // FI6: 完全に無関係なゴミ文字列も None（parse 失敗を握りつぶす）。
    let doc = parser::parse(&fullscreen_image_doc(" maybe-later"));
    assert_eq!(
        doc.fullscreen_image, None,
        "fullscreen_image: maybe-later（garbage）は None"
    );
}

#[test]
fn test_fullscreen_image_false_round_trips() {
    // FI7: fullscreen_image: false → emit に `fullscreen_image: false` を含み、再 parse で Some(false)。
    //   falsy（false）でも Some なら emit から消えないこと（skip_serializing は None だけ）を縛る。
    let doc = parser::parse(&fullscreen_image_doc(" false"));
    assert_eq!(doc.fullscreen_image, Some(false));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("fullscreen_image: false"),
        "emit に `fullscreen_image: false` が含まれること（false を落とさない）: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.fullscreen_image,
        Some(false),
        "round-trip で fullscreen_image: false が保持される"
    );
}

#[test]
fn test_fullscreen_image_true_round_trips() {
    // FI8: fullscreen_image: true → emit に `fullscreen_image: true` を含み、再 parse で Some(true)。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
fullscreen_image: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.fullscreen_image, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("fullscreen_image: true"),
        "emit に `fullscreen_image: true` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.fullscreen_image,
        Some(true),
        "round-trip で fullscreen_image: true が保持される"
    );
}

#[test]
fn test_fullscreen_image_none_omits_emit_line() {
    // FI9: None なら emit に `fullscreen_image:` 行が出ない（skip_serializing_if = Option::is_none）。
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.fullscreen_image, None);

    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("fullscreen_image:"),
        "fullscreen_image が None なら emit に出ない: {emitted}"
    );
}

#[test]
fn test_fullscreen_image_round_trip_with_other_per_game_frontmatter() {
    // FI10: fullscreen_image を他の per-game frontmatter（split_layout / sentence_per_page /
    //   pixel_art 等）と同時に true で指定し、parse → emit → parse で全フィールドが独立して
    //   正しく保持されること。
    let input = r#"---
engine: name-name
aspect_ratio: "9:16"
dialog_style: "adv"
split_layout: true
sentence_per_page: true
pixel_art: true
fullscreen_image: true
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.fullscreen_image, Some(true));
    assert_eq!(doc.pixel_art, Some(true));
    assert_eq!(doc.split_layout, Some(true));
    assert_eq!(doc.sentence_per_page, Some(true));

    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);

    assert_eq!(
        doc2.fullscreen_image,
        Some(true),
        "fullscreen_image が round-trip で保持される"
    );
    assert_eq!(doc2.pixel_art, Some(true));
    assert_eq!(doc2.split_layout, Some(true));
    assert_eq!(doc2.sentence_per_page, Some(true));
    assert_eq!(doc, doc2, "全 frontmatter 共存の round-trip が安定する");
}

// --- #442: aspect_ratio に "auto"（fluid モード）を追加受理する ---
//
// 既存 3 値（16:9/4:3/9:16）と対等に受理し、大文字 "AUTO" や不正値は従来どおり既定 "16:9" へ
// フォールバックする（大文字小文字を区別する厳密一致・既存挙動の非回帰）。

#[test]
fn test_document_aspect_ratio_accepts_all_four_values_including_auto() {
    // H1: 16:9 / 4:3 / 9:16 / auto の 4 値すべてがそのまま parse される。
    for v in ["16:9", "4:3", "9:16", "auto"] {
        let input = format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\naspect_ratio: \"{v}\"\n---\n\n## 1-1: シーン\n\nナレ。\n"
        );
        let doc = parser::parse(&input);
        assert_eq!(
            doc.aspect_ratio, v,
            "aspect_ratio: {v} がそのまま保持される"
        );
    }
}

#[test]
fn test_document_aspect_ratio_uppercase_auto_falls_back_to_default() {
    // H2: "AUTO"（大文字）は非受理値として既定 "16:9" にフォールバックする（大文字小文字を区別する）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\naspect_ratio: \"AUTO\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(
        doc.aspect_ratio, "16:9",
        "aspect_ratio: AUTO（大文字）は既定 16:9 にフォールバック"
    );
}

#[test]
fn test_document_aspect_ratio_invalid_value_falls_back_to_default() {
    // H3: 未知の値（21:9 等）・空文字は既定 "16:9" にフォールバックする（既存挙動の非回帰）。
    for bad in ["21:9", "1:1", "bad", ""] {
        let input = format!(
            "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\naspect_ratio: \"{bad}\"\n---\n\n## 1-1: シーン\n\nナレ。\n"
        );
        let doc = parser::parse(&input);
        assert_eq!(
            doc.aspect_ratio, "16:9",
            "aspect_ratio: {bad:?} は既定 16:9 にフォールバック"
        );
    }
}

#[test]
fn test_aspect_ratio_auto_round_trips() {
    // H4: aspect_ratio: auto は emit → 再 parse でも "auto" のまま保持される（非デフォルト値として emit）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\naspect_ratio: \"auto\"\n---\n\n## 1-1: シーン\n\nナレ。\n";
    let doc = parser::parse(input);
    assert_eq!(doc.aspect_ratio, "auto");

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("aspect_ratio: \"auto\""),
        "emit に `aspect_ratio: \"auto\"` が含まれること: {emitted}"
    );

    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.aspect_ratio, "auto",
        "round-trip で aspect_ratio: auto が保持される"
    );
}

#[test]
fn test_ruby_markup_passthrough_in_dialog_text() {
    // ルビ記法 (#148) は parser/Rust 側ではスキーマを拡張せず、
    // Dialog/Narration の text フィールドに生 markdown のまま透過する設計。
    // frontend が描画直前に parseRubyText でランに分解する。
    // ここでは「《》/｜ を含む text 行が壊れずに parse される」ことを確認する。
    let markdown = r#"---
engine: name-name
chapter: 1
title: "ルビテスト"
hidden: false
---

## 1-1: ルビ確認

**子供** (suppin_1, 左):
これは漢字《かんじ》です。
｜美少女《びしょうじょ》戦士。

> ナレーター《narrator》は語る。
"#;

    let doc = parser::parse(markdown);
    let events = &doc.chapters[0].scenes[0].events;

    // Dialog: 2 行のテキストにそれぞれ《》/｜ がそのまま残る
    let dialog_text = match &events[0] {
        Event::Dialog { text, .. } => text.clone(),
        other => panic!("Dialog を期待したが {other:?}"),
    };
    assert_eq!(dialog_text.len(), 2);
    assert_eq!(dialog_text[0], "これは漢字《かんじ》です。");
    assert_eq!(dialog_text[1], "｜美少女《びしょうじょ》戦士。");

    // Narration も同様に透過される
    let narration_text = match &events[1] {
        Event::Narration { text, .. } => text.clone(),
        other => panic!("Narration を期待したが {other:?}"),
    };
    assert_eq!(
        narration_text,
        vec!["ナレーター《narrator》は語る。".to_string()]
    );

    // round-trip: emit してパースし直しても保持されること
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    let dialog_text2 = match &doc2.chapters[0].scenes[0].events[0] {
        Event::Dialog { text, .. } => text.clone(),
        _ => panic!("Dialog を期待"),
    };
    assert_eq!(dialog_text2, dialog_text);
}

// ============================================================================
// #250 背景の端フェードマスク (フェード上/下/左/右) のパーサー / エミッターテスト
// ============================================================================

/// `[背景: ...]` 1 行だけを含む最小ドキュメントをパースし、最初の Event を取り出すヘルパ。
fn parse_single_background(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_bgfade_all_four_edges_specified() {
    // 観点1: 4 端すべて指定 → 全 Some 正値
    let event = parse_single_background(
        "[背景: bg.png, フェード上=40, フェード下=60, フェード左=10, フェード右=10]",
    );
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: Some(60),
            fade_left: Some(10),
            fade_right: Some(10),
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_only_one_edge_others_none() {
    // 観点2: 片端のみ → top=Some、他は None
    let event = parse_single_background("[背景: bg.png, フェード上=40]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_zero_is_treated_as_none() {
    // 観点3: 値=0 は無効 → None（フェードなし）
    let event = parse_single_background("[背景: bg.png, フェード上=0, フェード下=0]");
    match event {
        Event::Background {
            fade_top,
            fade_bottom,
            ..
        } => {
            assert_eq!(fade_top, None);
            assert_eq!(fade_bottom, None);
        }
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgfade_non_integer_values_are_none() {
    // 観点4: 負 / 小数 / 非数文字列はパース不能 → None
    let event =
        parse_single_background("[背景: bg.png, フェード上=-5, フェード下=3.5, フェード左=abc]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_no_kv_is_backward_compatible() {
    // 観点5: kv 無し → 全 None（後方互換）
    let event = parse_single_background("[背景: bg.png]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_u32_max_accepted_overflow_rejected() {
    // 観点6: u32 max は Some、max 超は parse 不能 → None
    let event =
        parse_single_background("[背景: bg.png, フェード上=4294967295, フェード下=4294967296]");
    match event {
        Event::Background {
            fade_top,
            fade_bottom,
            ..
        } => {
            assert_eq!(fade_top, Some(4294967295));
            assert_eq!(fade_bottom, None);
        }
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgfade_english_alias_equals_japanese() {
    // 観点7: 英語 alias は日本語指定と同一 Event
    let en = parse_single_background(
        "[背景: bg.png, fade_top=40, fade_bottom=60, fade_left=10, fade_right=20]",
    );
    let ja = parse_single_background(
        "[背景: bg.png, フェード上=40, フェード下=60, フェード左=10, フェード右=20]",
    );
    assert_eq!(en, ja);
}

#[test]
fn test_bgfade_mixed_japanese_and_english_keys() {
    // 観点8: 日英混在 → 両方反映される
    let event = parse_single_background("[背景: bg.png, フェード上=40, fade_bottom=60]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: Some(60),
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_unknown_key_silently_skipped() {
    // 観点9: 未知キーは silent skip、path 正常・全 None
    let event = parse_single_background("[背景: bg.png, フェード斜め=40]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_empty_kv_elements_skipped() {
    // 観点10: 連続カンマ / 末尾カンマの空要素は skip し、有効分だけ反映
    let event = parse_single_background("[背景: bg.png, , フェード上=40, , フェード下=60,]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: Some(60),
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_kv_without_equals_skipped() {
    // 観点11: `=` を含まない kv 片は skip される
    let event = parse_single_background("[背景: bg.png, フェード上, フェード下=60]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: Some(60),
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_path_is_trimmed() {
    // 観点12: path 前後のスペースは trim される
    let event = parse_single_background("[背景:   bg.png  , フェード上=40]");
    match event {
        Event::Background { path, .. } => assert_eq!(path, "bg.png"),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgfade_duplicate_key_last_wins() {
    // 観点13: 同一キー重複は「後勝ち」（実装は split(',') を順に代入するため）
    let event = parse_single_background("[背景: bg.png, フェード上=40, フェード上=99]");
    match event {
        Event::Background { fade_top, .. } => assert_eq!(fade_top, Some(99)),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgfade_emit_outputs_in_top_bottom_left_right_order() {
    // 観点14: emit は入力の kv 順に関わらず 上→下→左→右 の順で出力する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, フェード右=20, フェード左=10, フェード下=60, フェード上=40]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted
        .contains("[背景: bg.png, フェード上=40, フェード下=60, フェード左=10, フェード右=20]"));
}

#[test]
fn test_bgfade_emit_normalizes_english_alias_to_japanese() {
    // 観点15: 英語 alias 入力でも emit は日本語キーに正規化する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, fade_top=40, fade_left=10]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("フェード上=40"));
    assert!(emitted.contains("フェード左=10"));
    assert!(!emitted.contains("fade_top"));
    assert!(!emitted.contains("fade_left"));
}

#[test]
fn test_bgfade_emit_omits_none_edges() {
    // 観点16: None の端は emit 出力に現れない
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, フェード上=40]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[背景: bg.png, フェード上=40]"));
    assert!(!emitted.contains("フェード下"));
    assert!(!emitted.contains("フェード左"));
    assert!(!emitted.contains("フェード右"));
}

#[test]
fn test_bgfade_emit_all_none_has_no_kv() {
    // 観点17: 全 None → emit は kv 無しの `[背景: path]`
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[背景: bg.png]"));
    assert!(!emitted.contains("フェード"));
}

#[test]
fn test_bgfade_roundtrip_all_edges() {
    // 観点18: 4 端指定 → emit → parse で一致する
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, フェード上=40, フェード下=60, フェード左=10, フェード右=20]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
}

#[test]
fn test_bgfade_roundtrip_english_alias_preserves_values() {
    // 観点19: 英語 alias → emit(日本語化) → parse で値が一致する
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, fade_top=40, fade_bottom=60, fade_left=10, fade_right=20]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc2.chapters[0].scenes[0].events[0],
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: Some(60),
            fade_left: Some(10),
            fade_right: Some(20),
            brightness: None,
        }
    );
}

#[test]
fn test_bgfade_roundtrip_none_no_regression() {
    // 観点20: fade が全 None の背景でも round-trip が回帰しない
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
    assert_eq!(
        doc2.chapters[0].scenes[0].events[0],
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: None,
        }
    );
}

// ============================================================================
// 背景の明るさ (brightness / 明るさ) のパーサー / エミッターテスト
// 同一画像をシーン毎に減光する持続プロパティ。レンダラー側で tint 乗算する。
// ============================================================================

#[test]
fn test_bgbrightness_specified_is_some() {
    // 観点1: 明るさ=0.6 → Some(0.6)、fade は全 None
    let event = parse_single_background("[背景: bg.png, 明るさ=0.6]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: Some(0.6),
        }
    );
}

#[test]
fn test_bgbrightness_omitted_is_none() {
    // 観点2: 明るさ未指定 → None（＝原画のまま＝後方互換）
    let event = parse_single_background("[背景: bg.png]");
    match event {
        Event::Background { brightness, .. } => assert_eq!(brightness, None),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgbrightness_one_is_none() {
    // 観点3: 明るさ=1.0（原画と同義）→ None（tint=白 と区別がないため kv を出さない）
    let event = parse_single_background("[背景: bg.png, 明るさ=1.0]");
    match event {
        Event::Background { brightness, .. } => assert_eq!(brightness, None),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgbrightness_zero_is_some_zero() {
    // 観点4: 明るさ=0.0（真っ黒）は有効値 → Some(0.0)。fade の 0=None とは非対称。
    let event = parse_single_background("[背景: bg.png, 明るさ=0]");
    match event {
        Event::Background { brightness, .. } => assert_eq!(brightness, Some(0.0)),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgbrightness_out_of_range_clamped() {
    // 観点5: 範囲外は 0.0..=1.0 にクランプ。負値は 0.0、1.0 超は 1.0→None（原画）に倒れる。
    let neg = parse_single_background("[背景: bg.png, 明るさ=-0.5]");
    match neg {
        Event::Background { brightness, .. } => assert_eq!(brightness, Some(0.0)),
        other => panic!("Background を期待したが {other:?}"),
    }
    let over = parse_single_background("[背景: bg.png, 明るさ=1.5]");
    match over {
        Event::Background { brightness, .. } => assert_eq!(brightness, None),
        other => panic!("Background を期待したが {other:?}"),
    }
}

#[test]
fn test_bgbrightness_non_numeric_and_empty_are_none() {
    // 観点6: 非数値 / 空 / 非有限は None（指定なし）
    for line in [
        "[背景: bg.png, 明るさ=abc]",
        "[背景: bg.png, 明るさ=]",
        "[背景: bg.png, 明るさ=NaN]",
        "[背景: bg.png, 明るさ=inf]",
    ] {
        let event = parse_single_background(line);
        match event {
            Event::Background { brightness, .. } => {
                assert_eq!(brightness, None, "入力 {line} は None になるべき")
            }
            other => panic!("Background を期待したが {other:?}"),
        }
    }
}

#[test]
fn test_bgbrightness_english_alias_equals_japanese() {
    // 観点7: 英語 alias `brightness` は日本語 `明るさ` と同一 Event
    let en = parse_single_background("[背景: bg.png, brightness=0.6]");
    let ja = parse_single_background("[背景: bg.png, 明るさ=0.6]");
    assert_eq!(en, ja);
}

#[test]
fn test_bgbrightness_coexists_with_fade() {
    // 観点8: フェード端と明るさは独立に共存する
    let event = parse_single_background("[背景: bg.png, フェード上=40, 明るさ=0.6]");
    assert_eq!(
        event,
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: Some(0.6),
        }
    );
}

#[test]
fn test_bgbrightness_emit_after_fades() {
    // 観点9: emit は フェード上→下→左→右→明るさ の順、日本語キーで出力する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, 明るさ=0.6, フェード上=40]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[背景: bg.png, フェード上=40, 明るさ=0.6]"));
}

#[test]
fn test_bgbrightness_emit_normalizes_english_alias_to_japanese() {
    // 観点10: 英語 alias 入力でも emit は日本語キー `明るさ` に正規化する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, brightness=0.6]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("明るさ=0.6"));
    assert!(!emitted.contains("brightness"));
}

#[test]
fn test_bgbrightness_emit_omits_when_none() {
    // 観点11: 未指定（None）の背景は emit に明るさ kv が現れない（後方互換）
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[背景: bg.png]"));
    assert!(!emitted.contains("明るさ"));
}

#[test]
fn test_bgbrightness_roundtrip() {
    // 観点12: 明るさ指定 → emit → parse で一致する
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, フェード上=40, 明るさ=0.6]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
    assert_eq!(
        doc2.chapters[0].scenes[0].events[0],
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: Some(40),
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: Some(0.6),
        }
    );
}

#[test]
fn test_bgbrightness_roundtrip_zero() {
    // 観点13: 明るさ=0（真っ黒）も round-trip で保持される
    let input =
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 背景テスト\n\n[背景: bg.png, 明るさ=0]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2);
    assert_eq!(
        doc2.chapters[0].scenes[0].events[0],
        Event::Background {
            path: "bg.png".to_string(),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
            brightness: Some(0.0),
        }
    );
}

// ============================================================================
// #252 動画入力レイヤ ([動画: ...] / [動画退場]) のパーサー / エミッターテスト
// ============================================================================

/// `[動画: ...]` 1 行だけを含む最小ドキュメントをパースし、最初の Event を取り出すヘルパ。
fn parse_single_video(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 動画テスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_video_full_kv() {
    // 観点1: 全 kv 指定 → 全フィールドが反映される
    let event = parse_single_video(
        "[動画: capture.webm, 位置=中央, スケール=1.0, ループ=true, ミュート=false, フェード上=40, フェード下=60, フェード左=10, フェード右=10]",
    );
    assert_eq!(
        event,
        Event::Video {
            path: "capture.webm".to_string(),
            position: Some("中央".to_string()),
            scale: Some(1.0),
            loop_: Some(true),
            mute: Some(false),
            fade_top: Some(40),
            fade_bottom: Some(60),
            fade_left: Some(10),
            fade_right: Some(10),
        }
    );
}

#[test]
fn test_video_path_only_is_all_none() {
    // 観点2: path のみ → 他は全 None（既定: 中央 / cover-fit / 非ループ / ミックス）
    let event = parse_single_video("[動画: capture.webm]");
    assert_eq!(
        event,
        Event::Video {
            path: "capture.webm".to_string(),
            position: None,
            scale: None,
            loop_: None,
            mute: None,
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_english_alias_equals_japanese() {
    // 観点3: 英語 alias は日本語指定と同一 Event
    let en = parse_single_video(
        "[動画: c.webm, position=右, scale=2.0, loop=true, mute=true, fade_top=5, fade_bottom=6, fade_left=7, fade_right=8]",
    );
    let ja = parse_single_video(
        "[動画: c.webm, 位置=右, スケール=2.0, ループ=true, ミュート=true, フェード上=5, フェード下=6, フェード左=7, フェード右=8]",
    );
    assert_eq!(en, ja);
}

#[test]
fn test_video_invalid_values_are_none() {
    // 観点4: 不正値の扱い — フェード 0/非数値は None、bool 非 true/false は None、scale 非数値は None
    let event =
        parse_single_video("[動画: c.webm, スケール=abc, ループ=yes, ミュート=1, フェード上=0]");
    assert_eq!(
        event,
        Event::Video {
            path: "c.webm".to_string(),
            position: None,
            scale: None,
            loop_: None,
            mute: None,
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_exit_parsed() {
    // 観点5: [動画退場] → VideoExit
    let event = parse_single_video("[動画退場]");
    assert_eq!(event, Event::VideoExit);
}

#[test]
fn test_video_roundtrip_normalized_order() {
    // 観点6: emit は 位置→スケール→ループ→ミュート→フェード上/下/左/右 の順、日本語キーに正規化。
    // 英語 alias + 順序バラバラで与え、parse → emit が正規化形になることを確認する（round-trip 安定）。
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 動画テスト\n\n{}\n",
        "[動画: capture.webm, fade_right=10, loop=true, position=中央, fade_top=40, mute=false, scale=1.5]"
    );
    let doc = parser::parse(&input);
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[動画: capture.webm, 位置=中央, スケール=1.5, ループ=true, ミュート=false, フェード上=40, フェード右=10]"),
        "emit 結果:\n{md}"
    );
    // re-parse して同一 Event に戻ることを確認
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        doc.chapters[0].scenes[0].events[0]
    );
    assert_eq!(
        doc.chapters[0].scenes[0].events[0],
        Event::Video {
            path: "capture.webm".to_string(),
            position: Some("中央".to_string()),
            scale: Some(1.5),
            loop_: Some(true),
            mute: Some(false),
            fade_top: Some(40),
            fade_bottom: None,
            fade_left: None,
            fade_right: Some(10),
        }
    );
}

#[test]
fn test_video_exit_roundtrip() {
    // 観点7: [動画退場] の emit / re-parse round-trip
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 動画テスト\n\n[動画退場]\n";
    let doc = parser::parse(input);
    let md = emitter::emit(&doc);
    assert!(md.contains("[動画退場]"), "emit 結果:\n{md}");
    let reparsed = parser::parse(&md);
    assert_eq!(reparsed.chapters[0].scenes[0].events[0], Event::VideoExit);
}

// --- #252 既存7件の不足を埋める追加ケース ---------------------------------

#[test]
fn test_video_path_is_trimmed() {
    // 観点8: path 前後の空白は trim される
    let event = parse_single_video("[動画:   capture.webm   ]");
    match event {
        Event::Video { path, .. } => assert_eq!(path, "capture.webm"),
        other => panic!("Video を期待したが {other:?}"),
    }
}

#[test]
fn test_video_unknown_key_and_malformed_kv_are_skipped() {
    // 観点9: 未知キー・空 kv 要素・`=` なし要素は silent skip され、既知キーだけ反映される
    let event = parse_single_video("[動画: c.webm, なぞ=99, , 位置のみ, スケール=1.0, =値だけ]");
    assert_eq!(
        event,
        Event::Video {
            path: "c.webm".to_string(),
            position: None,
            scale: Some(1.0),
            loop_: None,
            mute: None,
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_bool_false_is_retained_not_dropped() {
    // 観点10: ループ=false / ミュート=false は None ではなく Some(false) として保持される
    let event = parse_single_video("[動画: c.webm, ループ=false, ミュート=false]");
    assert_eq!(
        event,
        Event::Video {
            path: "c.webm".to_string(),
            position: None,
            scale: None,
            loop_: Some(false),
            mute: Some(false),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_bool_english_false_and_case_insensitive() {
    // 観点11: 英語 alias loop=False（大文字混在）も bool として解釈される
    let event = parse_single_video("[動画: c.webm, loop=False, mute=TRUE]");
    assert_eq!(
        event,
        Event::Video {
            path: "c.webm".to_string(),
            position: None,
            scale: None,
            loop_: Some(false),
            mute: Some(true),
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_scale_rejects_non_finite_and_keeps_fraction() {
    // 観点12: scale は有限の小数を採用、Infinity/NaN は None
    let frac = parse_single_video("[動画: c.webm, スケール=1.5]");
    match frac {
        Event::Video { scale, .. } => assert_eq!(scale, Some(1.5)),
        other => panic!("Video を期待したが {other:?}"),
    }
    let inf = parse_single_video("[動画: c.webm, スケール=inf]");
    match inf {
        Event::Video { scale, .. } => assert_eq!(scale, None),
        other => panic!("Video を期待したが {other:?}"),
    }
    let nan = parse_single_video("[動画: c.webm, スケール=NaN]");
    match nan {
        Event::Video { scale, .. } => assert_eq!(scale, None),
        other => panic!("Video を期待したが {other:?}"),
    }
}

#[test]
fn test_video_fade_non_numeric_is_none() {
    // 観点13: フェードに非数値（abc）を渡すと None（#250 と同じ規則。既存は =0 のみ検証）
    let event = parse_single_video("[動画: c.webm, フェード上=abc, フェード下=-5]");
    assert_eq!(
        event,
        Event::Video {
            path: "c.webm".to_string(),
            position: None,
            scale: None,
            loop_: None,
            mute: None,
            fade_top: None,
            fade_bottom: None,
            fade_left: None,
            fade_right: None,
        }
    );
}

#[test]
fn test_video_all_none_emits_path_only() {
    // 観点14: 全フィールド None の Video は kv なしの `[動画: path]` に emit される
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 動画テスト\n\n[動画: capture.webm]\n",
    );
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[動画: capture.webm]\n"),
        "kv なしで emit されるべき:\n{md}"
    );
    assert!(
        !md.contains("[動画: capture.webm,"),
        "kv が付いてはいけない:\n{md}"
    );
}

#[test]
fn test_video_only_partial_fade_roundtrip() {
    // 観点15: 一部のフェードのみ指定 → 指定したものだけ emit され、round-trip で安定する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 動画テスト\n\n[動画: c.webm, フェード下=60]\n",
    );
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[動画: c.webm, フェード下=60]\n"),
        "フェード下だけが emit されるべき:\n{md}"
    );
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        doc.chapters[0].scenes[0].events[0]
    );
}

// ============================================================================
// #351 イベント絵レイヤー ([イベント絵: ...] / [イベント絵終了]) のパーサー / エミッターテスト
// ============================================================================

/// `[イベント絵: ...]` / `[イベント絵終了...]` 1 行だけを含む最小ドキュメントをパースし、
/// 最初の Event を取り出すヘルパ。
fn parse_single_event_image(directive_line: &str) -> Event {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events[0].clone()
}

#[test]
fn test_event_image_path_only_defaults_to_hide_and_no_fade() {
    // 観点1: path のみ → back は既定 Hide、fade_ms は None
    let event = parse_single_event_image("[イベント絵: story/act1/x.webp]");
    assert_eq!(
        event,
        Event::EventImage {
            path: "story/act1/x.webp".to_string(),
            back: EventImageBack::Hide,
            fade_ms: None,
            transition: EventImageTransition::Fade,
            effects: AmbientEffects::default(),
        }
    );
}

#[test]
fn test_event_image_full_kv() {
    // 観点2: 全 kv 指定 → 全フィールドが反映される
    let event =
        parse_single_event_image("[イベント絵: story/act2/y.webp, 背面=keep, フェード=1400]");
    assert_eq!(
        event,
        Event::EventImage {
            path: "story/act2/y.webp".to_string(),
            back: EventImageBack::Keep,
            fade_ms: Some(1400),
            transition: EventImageTransition::Fade,
            effects: AmbientEffects::default(),
        }
    );
}

#[test]
fn test_event_image_english_alias_equals_japanese() {
    // 観点3: 英語 alias（back/fade）は日本語指定と同一 Event
    let en = parse_single_event_image("[イベント絵: x.webp, back=keep, fade=300]");
    let ja = parse_single_event_image("[イベント絵: x.webp, 背面=keep, フェード=300]");
    assert_eq!(en, ja);
}

#[test]
fn test_event_image_back_unknown_value_defaults_to_hide() {
    // 観点4: 未知の背面値は既定 Hide に倒れる（enum 慣例: 未知→既定）
    let event = parse_single_event_image("[イベント絵: x.webp, 背面=overlay]");
    match event {
        Event::EventImage { back, .. } => assert_eq!(back, EventImageBack::Hide),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_back_case_insensitive() {
    // 観点5: 背面値は大小無視（KEEP も keep として解釈される）
    let event = parse_single_event_image("[イベント絵: x.webp, 背面=KEEP]");
    match event {
        Event::EventImage { back, .. } => assert_eq!(back, EventImageBack::Keep),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_exit_bare() {
    // 観点6: [イベント絵終了] → fade_ms なしの EventImageExit
    let event = parse_single_event_image("[イベント絵終了]");
    assert_eq!(event, Event::EventImageExit { fade_ms: None });
}

#[test]
fn test_event_image_exit_with_fade() {
    // 観点7: [イベント絵終了: フェード=700] → fade_ms=Some(700)
    let event = parse_single_event_image("[イベント絵終了: フェード=700]");
    assert_eq!(event, Event::EventImageExit { fade_ms: Some(700) });
}

#[test]
fn test_event_image_exit_with_english_fade_alias() {
    // 観点8: [イベント絵終了: fade=700] も同じ Event に解釈される
    let event = parse_single_event_image("[イベント絵終了: fade=700]");
    assert_eq!(event, Event::EventImageExit { fade_ms: Some(700) });
}

#[test]
fn test_event_image_hide_default_is_omitted_in_emit() {
    // 観点9: back=Hide（既定）は emit されない。fade_ms も未指定なら kv なしの `[イベント絵: path]`。
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: story/x.webp]\n",
    );
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[イベント絵: story/x.webp]\n"),
        "kv なしで emit されるべき:\n{md}"
    );
    assert!(
        !md.contains("[イベント絵: story/x.webp,"),
        "既定値 Hide で kv が付いてはいけない:\n{md}"
    );
}

#[test]
fn test_event_image_roundtrip_normalized_order() {
    // 観点10: emit は 背面→フェード の順、日本語キーに正規化される。
    // 英語 alias で与え、parse → emit が正規化形になることを確認する（round-trip 安定）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: story/x.webp, fade=1400, back=keep]\n";
    let doc = parser::parse(input);
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[イベント絵: story/x.webp, 背面=keep, フェード=1400]\n"),
        "emit 結果:\n{md}"
    );
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        doc.chapters[0].scenes[0].events[0]
    );
    assert_eq!(
        doc.chapters[0].scenes[0].events[0],
        Event::EventImage {
            path: "story/x.webp".to_string(),
            back: EventImageBack::Keep,
            fade_ms: Some(1400),
            transition: EventImageTransition::Fade,
            effects: AmbientEffects::default(),
        }
    );
}

#[test]
fn test_event_image_exit_roundtrip() {
    // 観点11: [イベント絵終了: フェード=700] の emit / re-parse round-trip
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵終了: フェード=700]\n";
    let doc = parser::parse(input);
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[イベント絵終了: フェード=700]\n"),
        "emit 結果:\n{md}"
    );
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        Event::EventImageExit { fade_ms: Some(700) }
    );
}

#[test]
fn test_event_image_exit_bare_roundtrip() {
    // 観点12: [イベント絵終了]（fade_ms 無し）の emit / re-parse round-trip
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵終了]\n";
    let doc = parser::parse(input);
    let md = emitter::emit(&doc);
    assert!(md.contains("[イベント絵終了]\n"), "emit 結果:\n{md}");
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        Event::EventImageExit { fade_ms: None }
    );
}

#[test]
fn test_event_image_path_is_trimmed() {
    // 観点13: path 前後の空白は trim される
    let event = parse_single_event_image("[イベント絵:   story/x.webp   ]");
    match event {
        Event::EventImage { path, .. } => assert_eq!(path, "story/x.webp"),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_unknown_key_and_malformed_kv_are_skipped() {
    // 観点14: 未知キー・空 kv 要素・`=` なし要素は silent skip され、既知キーだけ反映される
    let event =
        parse_single_event_image("[イベント絵: x.webp, なぞ=99, , 背面のみ, 背面=keep, =値だけ]");
    assert_eq!(
        event,
        Event::EventImage {
            path: "x.webp".to_string(),
            back: EventImageBack::Keep,
            fade_ms: None,
            transition: EventImageTransition::Fade,
            effects: AmbientEffects::default(),
        }
    );
}

#[test]
fn test_event_image_exit_does_not_collide_with_event_image_prefix() {
    // 観点15: 「イベント絵終了」は「イベント絵:」の prefix 一致に巻き込まれず、専用分岐で処理される
    // （動画退場/動画: と同じ順序規約。parser.rs のコメント参照）。
    let event = parse_single_event_image("[イベント絵終了]");
    assert_eq!(event, Event::EventImageExit { fade_ms: None });
    let event_with_fade = parse_single_event_image("[イベント絵終了: フェード=300]");
    assert_eq!(
        event_with_fade,
        Event::EventImageExit { fade_ms: Some(300) }
    );
}

// ============================================================================
// #582 イベント絵アンビエント演出フラグ (ゆらぎ/ビネット/グロー/ろうそく) のパーサー / エミッターテスト
// ============================================================================

#[test]
fn test_event_image_ambient_effects_all_four_flags_true() {
    // 観点1: 4フラグ全部 true が正しくパースされる
    let event = parse_single_event_image(
        "[イベント絵: x.webp, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true]",
    );
    match event {
        Event::EventImage { effects, .. } => {
            assert_eq!(
                effects,
                AmbientEffects {
                    wobble: true,
                    vignette: true,
                    glow: true,
                    candle: true,
                }
            );
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_flags_are_independent() {
    // 観点2: 4フラグを1つずつ単独 true にしたとき、他3つは既定 false のまま
    // （フラグの独立性。1つの kv パーサ内で相互に影響しないことをロックする）。
    let wobble_only = parse_single_event_image("[イベント絵: x.webp, ゆらぎ=true]");
    match wobble_only {
        Event::EventImage { effects, .. } => assert_eq!(
            effects,
            AmbientEffects {
                wobble: true,
                ..AmbientEffects::default()
            }
        ),
        other => panic!("EventImage を期待したが {other:?}"),
    }

    let vignette_only = parse_single_event_image("[イベント絵: x.webp, ビネット=true]");
    match vignette_only {
        Event::EventImage { effects, .. } => assert_eq!(
            effects,
            AmbientEffects {
                vignette: true,
                ..AmbientEffects::default()
            }
        ),
        other => panic!("EventImage を期待したが {other:?}"),
    }

    let glow_only = parse_single_event_image("[イベント絵: x.webp, グロー=true]");
    match glow_only {
        Event::EventImage { effects, .. } => assert_eq!(
            effects,
            AmbientEffects {
                glow: true,
                ..AmbientEffects::default()
            }
        ),
        other => panic!("EventImage を期待したが {other:?}"),
    }

    let candle_only = parse_single_event_image("[イベント絵: x.webp, ろうそく=true]");
    match candle_only {
        Event::EventImage { effects, .. } => assert_eq!(
            effects,
            AmbientEffects {
                candle: true,
                ..AmbientEffects::default()
            }
        ),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_english_alias_equals_japanese() {
    // 観点3: 英語キー (wobble/vignette/glow/candle) が日本語キーと同じ結果になる
    let en = parse_single_event_image(
        "[イベント絵: x.webp, wobble=true, vignette=true, glow=true, candle=true]",
    );
    let ja = parse_single_event_image(
        "[イベント絵: x.webp, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true]",
    );
    assert_eq!(en, ja);
}

#[test]
fn test_event_image_ambient_effects_value_case_insensitive() {
    // 観点4: 値の大文字小文字は無視される（TRUE/False も true/false と同じ解釈）
    let event = parse_single_event_image("[イベント絵: x.webp, ゆらぎ=TRUE, ビネット=False]");
    match event {
        Event::EventImage { effects, .. } => assert_eq!(
            effects,
            AmbientEffects {
                wobble: true,
                vignette: false,
                ..AmbientEffects::default()
            }
        ),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_key_name_is_case_sensitive_unknown_key_skipped() {
    // 観点5: `WOBBLE=true`（キー名の大文字化）は未知キーとして silent skip され、
    // wobble は既定 false のまま（キー名は大文字小文字を区別するという設計の明示ロック）。
    let event = parse_single_event_image("[イベント絵: x.webp, WOBBLE=true]");
    match event {
        Event::EventImage { effects, .. } => {
            assert_eq!(effects, AmbientEffects::default());
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_invalid_value_is_skipped() {
    // 観点6: `ゆらぎ=1`（無効値、true/false 以外）は silent skip され、
    // wobble は既定 false のまま変化しない。
    let event = parse_single_event_image("[イベント絵: x.webp, ゆらぎ=1]");
    match event {
        Event::EventImage { effects, .. } => {
            assert_eq!(effects, AmbientEffects::default());
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_duplicate_key_invalid_second_does_not_overwrite() {
    // 観点7: `ゆらぎ=true, ゆらぎ=maybe`（同キー2回目が無効値）→ 無効値は上書きせず、
    // wobble は最初に設定された true のまま維持される。
    let event = parse_single_event_image("[イベント絵: x.webp, ゆらぎ=true, ゆらぎ=maybe]");
    match event {
        Event::EventImage { effects, .. } => {
            assert!(effects.wobble, "無効な2回目の値で上書きされてはいけない");
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_duplicate_key_last_valid_wins() {
    // 観点8: `ゆらぎ=true, ゆらぎ=false`（同キー重複、両方有効値）→ 最後の値が勝ち false になる。
    let event = parse_single_event_image("[イベント絵: x.webp, ゆらぎ=true, ゆらぎ=false]");
    match event {
        Event::EventImage { effects, .. } => {
            assert!(!effects.wobble, "同キー重複時は最後の有効値が勝つ");
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_ambient_effects_mixed_with_existing_kv_out_of_order() {
    // 観点9: `[イベント絵: a.webp, ろうそく=true, 背面=keep, ゆらぎ=true, フェード=500]`
    // のように既存 kv（背面/フェード）と演出 kv が順不同で混在しても全部正しくパースされる。
    let event = parse_single_event_image(
        "[イベント絵: a.webp, ろうそく=true, 背面=keep, ゆらぎ=true, フェード=500]",
    );
    assert_eq!(
        event,
        Event::EventImage {
            path: "a.webp".to_string(),
            back: EventImageBack::Keep,
            fade_ms: Some(500),
            transition: EventImageTransition::Fade,
            effects: AmbientEffects {
                wobble: true,
                candle: true,
                ..AmbientEffects::default()
            },
        }
    );
}

#[test]
fn test_event_image_ambient_effects_emit_roundtrip_normalized_order_all_true() {
    // 観点10: 全フラグ true で emit した文字列が正規化された順序
    // (ゆらぎ→ビネット→グロー→ろうそく) で出力され、再パースで元の構造体と一致する (round-trip 安定性)。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: x.webp, candle=true, wobble=true, glow=true, vignette=true]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains(
            "[イベント絵: x.webp, ゆらぎ=true, ビネット=true, グロー=true, ろうそく=true]\n"
        ),
        "emit 結果:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2, "round-trip で元の構造体と一致する");
}

#[test]
fn test_event_image_ambient_effects_emit_omits_all_false_default() {
    // 観点11: 全フラグ false（既定）は emit 結果に演出 kv が一切出力されない。
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: x.webp]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[イベント絵: x.webp]\n"),
        "kv なしで emit されるべき:\n{emitted}"
    );
    for kv in ["ゆらぎ", "ビネット", "グロー", "ろうそく"] {
        assert!(
            !emitted.contains(kv),
            "既定値(全false)では演出 kv が出力されてはいけない ({kv}):\n{emitted}"
        );
    }
}

#[test]
fn test_event_image_ambient_effects_emit_partial_flags_only_present_ones() {
    // 観点12: `wobble=true, glow=true` のみ有効な場合、出力にその2つだけが現れ他は出力されない。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: x.webp, wobble=true, glow=true]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[イベント絵: x.webp, ゆらぎ=true, グロー=true]\n"),
        "emit 結果:\n{emitted}"
    );
    assert!(
        !emitted.contains("ビネット"),
        "vignette=false は出力されない:\n{emitted}"
    );
    assert!(
        !emitted.contains("ろうそく"),
        "candle=false は出力されない:\n{emitted}"
    );
}

// ============================================================================
// #583 イベント絵のピクセレート遷移 (`遷移`/`transition`) のパーサー / エミッターテスト
// ============================================================================

#[test]
fn test_event_image_transition_pixelate_parses() {
    // 観点A-1: 遷移=pixelate が正しく EventImageTransition::Pixelate にパースされる
    let event = parse_single_event_image("[イベント絵: x.webp, 遷移=pixelate]");
    match event {
        Event::EventImage { transition, .. } => {
            assert_eq!(transition, EventImageTransition::Pixelate)
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_omitted_defaults_to_fade() {
    // 観点A-2: 遷移未指定 → 既定 Fade
    let event = parse_single_event_image("[イベント絵: x.webp]");
    match event {
        Event::EventImage { transition, .. } => assert_eq!(transition, EventImageTransition::Fade),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_unknown_value_falls_back_to_fade() {
    // 観点A-3: 未知の遷移値は既定 Fade に倒れる（enum 慣例: 未知→既定、背面と同じ流儀）
    let event = parse_single_event_image("[イベント絵: x.webp, 遷移=zoom]");
    match event {
        Event::EventImage { transition, .. } => assert_eq!(transition, EventImageTransition::Fade),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_value_case_insensitive() {
    // 観点A-4: 値は大小無視（PIXELATE も pixelate として解釈される）
    let event = parse_single_event_image("[イベント絵: x.webp, 遷移=PIXELATE]");
    match event {
        Event::EventImage { transition, .. } => {
            assert_eq!(transition, EventImageTransition::Pixelate)
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_key_name_is_case_sensitive_unknown_key_skipped() {
    // 観点A-5: `TRANSITION=pixelate`（キー名の大文字化）は未知キーとして silent skip され、
    // transition は既定 Fade のまま（#582 の `WOBBLE=` と同じキー名大小区別ロック）。
    let event = parse_single_event_image("[イベント絵: x.webp, TRANSITION=pixelate]");
    match event {
        Event::EventImage { transition, .. } => assert_eq!(transition, EventImageTransition::Fade),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_combines_with_ambient_effects_and_back_and_fade() {
    // 観点A-6: 背面/演出(#582)/フェードと順不同で混在しても全て正しくパースされる
    let event = parse_single_event_image(
        "[イベント絵: a.webp, ろうそく=true, 遷移=pixelate, 背面=keep, ゆらぎ=true, フェード=500]",
    );
    assert_eq!(
        event,
        Event::EventImage {
            path: "a.webp".to_string(),
            back: EventImageBack::Keep,
            fade_ms: Some(500),
            transition: EventImageTransition::Pixelate,
            effects: AmbientEffects {
                wobble: true,
                candle: true,
                ..AmbientEffects::default()
            },
        }
    );
}

#[test]
fn test_event_image_transition_pixelate_roundtrip() {
    // 観点A-7: 遷移=pixelate の emit → 再parse round-trip
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: イベント絵テスト\n\n[イベント絵: x.webp, 遷移=pixelate, フェード=800]\n";
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[イベント絵: x.webp, 遷移=pixelate, フェード=800]\n"),
        "emit 結果:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2, "round-trip で元の構造体と一致する");
}

#[test]
fn test_event_image_transition_emit_omission_boundary_explicit_fade_vs_pixelate_vs_omitted() {
    // 観点A-8: 遷移の emit 省略判定の境界。既定値 `fade` を明示指定した場合は省略され、
    // `pixelate` は明示出力され、そもそも省略した場合も同じく省略される（明示fade指定と
    // 省略が同じ emit 結果に正規化されることまで確認する）。
    let explicit_fade = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: t\n\n[イベント絵: x.webp, 遷移=fade]\n",
    );
    let explicit_pixelate = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: t\n\n[イベント絵: x.webp, 遷移=pixelate]\n",
    );
    let omitted = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: t\n\n[イベント絵: x.webp]\n",
    );

    let emitted_fade = emitter::emit(&explicit_fade);
    let emitted_pixelate = emitter::emit(&explicit_pixelate);
    let emitted_omitted = emitter::emit(&omitted);

    assert!(
        !emitted_fade.contains("遷移="),
        "明示的な 遷移=fade（既定値）は emit で省略される: {emitted_fade}"
    );
    assert!(
        emitted_pixelate.contains("遷移=pixelate"),
        "遷移=pixelate は emit で明示出力される: {emitted_pixelate}"
    );
    assert!(
        !emitted_omitted.contains("遷移="),
        "遷移省略時も emit で 遷移= は出力されない: {emitted_omitted}"
    );
    assert_eq!(
        emitted_fade, emitted_omitted,
        "遷移=fade の明示指定と省略は同じ emit 結果になる"
    );
}

// ============================================================================
// #599 イベント絵の遷移方式のプロジェクト単位デフォルト (`event_image_transition:`)
// ============================================================================

/// `event_image_transition:` frontmatter 行（`None` は行自体を省略）と、本文 1 行を
/// 組み合わせた最小ドキュメントを組み立てるヘルパ。
fn event_image_transition_default_doc(frontmatter_value: Option<&str>, body: &str) -> String {
    let frontmatter_line = match frontmatter_value {
        Some(v) => format!("event_image_transition: \"{v}\"\n"),
        None => String::new(),
    };
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n{frontmatter_line}---\n\n## 1-1: t\n\n{body}\n"
    )
}

#[test]
fn test_event_image_transition_default_unspecified_frontmatter_is_fade() {
    // 観点B-1: event_image_transition: 未指定 → Document.event_image_transition は既定 Fade
    // （既存作品は非回帰。#583 単体テストの test_event_image_transition_omitted_defaults_to_fade
    // はタグ側だけを見ているので、Document 側のデフォルト値自体をここで確認する）。
    let doc = parser::parse(&event_image_transition_default_doc(
        None,
        "[イベント絵: x.webp]",
    ));
    assert_eq!(doc.event_image_transition, EventImageTransition::Fade);
}

#[test]
fn test_event_image_transition_default_frontmatter_pixelate_applies_to_omitted_tag() {
    // 観点B-2: event_image_transition: "pixelate" のとき、遷移未指定タグはハードコード
    // Fade ではなく、このプロジェクトデフォルトへ解決される。
    let doc = parser::parse(&event_image_transition_default_doc(
        Some("pixelate"),
        "[イベント絵: x.webp]",
    ));
    assert_eq!(doc.event_image_transition, EventImageTransition::Pixelate);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::EventImage { transition, .. } => {
            assert_eq!(*transition, EventImageTransition::Pixelate)
        }
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_default_frontmatter_invalid_value_falls_back_to_fade() {
    // 観点B-3: 不正値（未知トークン）は既定 Fade にフォールバックする
    // （header/dialog_style と同じ後方互換パターン）。
    let doc = parser::parse(&event_image_transition_default_doc(
        Some("zoom"),
        "[イベント絵: x.webp]",
    ));
    assert_eq!(doc.event_image_transition, EventImageTransition::Fade);
}

#[test]
fn test_event_image_transition_default_frontmatter_case_insensitive() {
    // 観点B-4: frontmatter 値も大小無視（タグ側の `遷移=PIXELATE` と同じ規則）。
    let doc = parser::parse(&event_image_transition_default_doc(
        Some("PIXELATE"),
        "[イベント絵: x.webp]",
    ));
    assert_eq!(doc.event_image_transition, EventImageTransition::Pixelate);
}

#[test]
fn test_event_image_transition_tag_explicit_overrides_frontmatter_pixelate_default() {
    // 観点B-5: frontmatter デフォルトが pixelate でも、タグ側で明示 `遷移=fade` すれば
    // そちらが優先される（「タグ最優先」原則、header/dialog_style と同じ）。
    let doc = parser::parse(&event_image_transition_default_doc(
        Some("pixelate"),
        "[イベント絵: x.webp, 遷移=fade]",
    ));
    match &doc.chapters[0].scenes[0].events[0] {
        Event::EventImage { transition, .. } => assert_eq!(*transition, EventImageTransition::Fade),
        other => panic!("EventImage を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_default_propagates_into_condition_block() {
    // 観点B-6: `[条件:]` ブロック内部（parse_events_only の再帰パース経路）にも
    // frontmatter デフォルトが伝播する（内側だけ Fade に逆戻りしない）。
    let body = "[条件: route01_cleared]\n[イベント絵: x.webp]\n[/条件]";
    let doc = parser::parse(&event_image_transition_default_doc(Some("pixelate"), body));
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Condition { events, .. } => match &events[0] {
            Event::EventImage { transition, .. } => {
                assert_eq!(*transition, EventImageTransition::Pixelate)
            }
            other => panic!("EventImage を期待したが {other:?}"),
        },
        other => panic!("Condition を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_default_propagates_into_nested_condition_blocks() {
    // 観点B-6続き（nit 対応・#600 セルフレビュー）: `[条件:]` が2段ネストしていても
    // parse_events_only の再帰呼び出しがそれぞれ同じ default_transition を引き継ぐため、
    // 最内側の `[イベント絵:]`（遷移未指定）まで frontmatter デフォルトが伝播し続けることを確認する。
    let body =
        "[条件: route01_cleared]\n[条件: route02_cleared]\n[イベント絵: x.webp]\n[/条件]\n[/条件]";
    let doc = parser::parse(&event_image_transition_default_doc(Some("pixelate"), body));
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Condition { events, .. } => match &events[0] {
            Event::Condition { events, .. } => match &events[0] {
                Event::EventImage { transition, .. } => {
                    assert_eq!(*transition, EventImageTransition::Pixelate)
                }
                other => panic!("EventImage を期待したが {other:?}"),
            },
            other => panic!("内側 Condition を期待したが {other:?}"),
        },
        other => panic!("外側 Condition を期待したが {other:?}"),
    }
}

#[test]
fn test_event_image_transition_default_frontmatter_fade_omitted_on_emit() {
    // 観点B-7: Document.event_image_transition が既定 Fade のときは frontmatter に
    // event_image_transition: 行を出さない（後方互換の暗黙値、他の per-game 設定と同じ流儀）。
    let doc = parser::parse(&event_image_transition_default_doc(
        None,
        "[イベント絵: x.webp]",
    ));
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("event_image_transition"),
        "emit 結果:\n{emitted}"
    );
}

#[test]
fn test_event_image_transition_emit_omission_reverses_with_frontmatter_pixelate_default() {
    // 観点B-8: frontmatter デフォルトが pixelate のとき、emit の省略判定が逆転する——
    // 実効値が pixelate（デフォルトと一致）のタグは `遷移=` を省略し、実効値が fade
    // （デフォルトと不一致）のタグだけ明示 `遷移=fade` を出力する。
    let body = "[イベント絵: a.webp]\n[イベント絵: b.webp, 遷移=fade]\n[イベント絵: c.webp, 遷移=pixelate]";
    let doc = parser::parse(&event_image_transition_default_doc(Some("pixelate"), body));
    let emitted = emitter::emit(&doc);

    assert!(
        emitted.contains("event_image_transition: \"pixelate\""),
        "frontmatter に event_image_transition: \"pixelate\" が出力される: {emitted}"
    );
    assert!(
        emitted.contains("[イベント絵: a.webp]\n"),
        "デフォルトと一致する暗黙 pixelate は 遷移= を省略する: {emitted}"
    );
    assert!(
        emitted.contains("[イベント絵: b.webp, 遷移=fade]\n"),
        "デフォルトと異なる明示 fade は emit で明示出力される: {emitted}"
    );
    assert!(
        emitted.contains("[イベント絵: c.webp]\n"),
        "デフォルトと一致する明示 pixelate も 遷移= を省略する（明示/暗黙で emit 結果が正規化される）: {emitted}"
    );
}

#[test]
fn test_event_image_transition_frontmatter_pixelate_round_trip() {
    // 観点B-9: frontmatter event_image_transition: "pixelate" ＋ 遷移未指定/明示混在タグの
    // full round-trip（parse → emit → reparse で構造体が一致する）。
    let body = "[イベント絵: a.webp]\n[イベント絵: b.webp, 遷移=fade, フェード=500]";
    let doc = parser::parse(&event_image_transition_default_doc(Some("pixelate"), body));
    let emitted = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc, doc2, "round-trip で元の構造体と一致する");
}

#[test]
fn test_character_exit_with_fade_roundtrip() {
    // 退場ごとのフェード指定。未指定時は従来どおり runtime の character_fade_ms を使う。
    // 英語 alias は他フェード系と同じく parse し、emit では日本語キーに正規化する。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 退場テスト\n\n[退場: ヴィンチア, fade=2100]\n";
    let doc = parser::parse(input);
    assert_eq!(
        doc.chapters[0].scenes[0].events[0],
        Event::Exit {
            character: "ヴィンチア".to_string(),
            fade_ms: Some(2100),
            exit_direction: None,
        }
    );
    let md = emitter::emit(&doc);
    assert!(
        md.contains("[退場: ヴィンチア, フェード=2100]\n"),
        "emit 結果:\n{md}"
    );
    let reparsed = parser::parse(&md);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events[0],
        Event::Exit {
            character: "ヴィンチア".to_string(),
            fade_ms: Some(2100),
            exit_direction: None,
        }
    );
}

#[test]
fn test_character_exit_without_fade_stays_legacy_shape_on_emit() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: 退場テスト\n\n[退場: トモ]\n";
    let doc = parser::parse(input);
    assert_eq!(
        doc.chapters[0].scenes[0].events[0],
        Event::Exit {
            character: "トモ".to_string(),
            fade_ms: None,
            exit_direction: None,
        }
    );
    let md = emitter::emit(&doc);
    assert!(md.contains("[退場: トモ]\n"), "emit 結果:\n{md}");
    assert!(
        !md.contains("[退場: トモ,"),
        "未指定 fade を emit してはいけない:\n{md}"
    );
}

// =====================================================================================
// #294: 立ち絵の明示フィット指定 `フィット` / `fit`。
//   話者行オプションに `フィット` を書いたときだけ Dialog.fit=true（既定 false）。
//   サイズ・位置では自動分岐しない。フロント側はこの fit を見て旧 fit-down を適用する。
// =====================================================================================
fn first_dialog_fit(doc: &Document) -> bool {
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Dialog { fit, .. } => *fit,
        other => panic!("Expected Dialog, got {other:?}"),
    }
}

const FIT_HEADER: &str =
    "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: テスト\n\n";

#[test]
fn test_fit_default_false() {
    let input = format!("{FIT_HEADER}**カコ** (suppin_1, 左):\nこんにちは。\n");
    assert!(
        !first_dialog_fit(&parser::parse(&input)),
        "fit 未指定は false"
    );
}

#[test]
fn test_fit_japanese_token() {
    // 表情・位置に続けて `フィット` を置く。
    let input = format!("{FIT_HEADER}**カコ** (suppin_1, 左, フィット):\nこんにちは。\n");
    let doc = parser::parse(&input);
    assert!(first_dialog_fit(&doc), "フィット トークンで fit=true");
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Dialog {
            expression,
            position,
            ..
        } => {
            // フィット を抜いても expression / position の位置取りが保たれる。
            assert_eq!(expression, &Some("suppin_1".to_string()));
            assert_eq!(position, &Some("左".to_string()));
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }
}

#[test]
fn test_fit_token_position_does_not_shift_expr_pos() {
    // 契約: `フィット` / `fit` トークンは「オプションの末尾に書く」前提だが、
    // 実装は positional 解釈の前に fit トークンを全位置から除外する。そのため
    // 先頭・中間に書いても残る positional トークンの順序は崩れず、expression=先頭 /
    // position=2 番目 の割り当ては保たれる。emitter は常に fit を末尾へ出すので
    // round-trip は安全。ここでは「どこに書いても expr/pos がずれない」現挙動を固定する。
    let cases = [
        // (脚本のオプション部, 期待 expression, 期待 position)
        ("フィット, suppin_1, 左", "suppin_1", "左"), // 先頭
        ("suppin_1, フィット, 左", "suppin_1", "左"), // 中間
        ("suppin_1, 左, フィット", "suppin_1", "左"), // 末尾（規約どおり）
    ];
    for (attrs, want_expr, want_pos) in cases {
        let input = format!("{FIT_HEADER}**カコ** ({attrs}):\nこんにちは。\n");
        let doc = parser::parse(&input);
        assert!(first_dialog_fit(&doc), "`{attrs}` で fit=true");
        match &doc.chapters[0].scenes[0].events[0] {
            Event::Dialog {
                expression,
                position,
                ..
            } => {
                assert_eq!(
                    expression,
                    &Some(want_expr.to_string()),
                    "`{attrs}`: expression は fit の位置に依らない"
                );
                assert_eq!(
                    position,
                    &Some(want_pos.to_string()),
                    "`{attrs}`: position は fit の位置に依らない"
                );
            }
            other => panic!("Expected Dialog, got {other:?}"),
        }
    }
}

#[test]
fn test_fit_english_alias_and_kv() {
    // 英語エイリアス `fit`、および `fit=true` / `fit=false`。
    let on = format!("{FIT_HEADER}**カコ** (suppin_1, fit):\nやあ。\n");
    assert!(first_dialog_fit(&parser::parse(&on)), "fit 単独で true");
    let kv_on = format!("{FIT_HEADER}**カコ** (suppin_1, fit=true):\nやあ。\n");
    assert!(first_dialog_fit(&parser::parse(&kv_on)), "fit=true で true");
    let kv_off = format!("{FIT_HEADER}**カコ** (suppin_1, fit=false):\nやあ。\n");
    assert!(
        !first_dialog_fit(&parser::parse(&kv_off)),
        "fit=false で false"
    );
}

#[test]
fn test_fit_only_no_expression() {
    // `フィット` だけ（表情・位置なし）。fit=true、expr/pos は None。
    let input = format!("{FIT_HEADER}**カコ** (フィット):\nやあ。\n");
    let doc = parser::parse(&input);
    match &doc.chapters[0].scenes[0].events[0] {
        Event::Dialog {
            fit,
            expression,
            position,
            ..
        } => {
            assert!(*fit);
            assert_eq!(expression, &None);
            assert_eq!(position, &None);
        }
        other => panic!("Expected Dialog, got {other:?}"),
    }
}

#[test]
fn test_fit_inherited_by_continuation() {
    // 話者行の fit は、空行を挟まない継続行 Dialog にも引き継がれる。
    let input = format!("{FIT_HEADER}**カコ** (suppin_1, 左, フィット):\n一行目。\n\n二行目。\n");
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 2, "話者行 Dialog + 継続行 Dialog");
    for (i, e) in events.iter().enumerate() {
        match e {
            Event::Dialog { fit, .. } => assert!(*fit, "events[{i}] は fit=true を継承する"),
            other => panic!("Expected Dialog, got {other:?}"),
        }
    }
}

#[test]
fn test_fit_roundtrip() {
    // フィット あり / なし の両方を含む脚本が round-trip で構造的に等しい。
    let input = format!(
        "{FIT_HEADER}**カコ** (suppin_1, 左, フィット):\n大きい立ち絵。\n\n\
         **トモ** (laugh_1, 右):\n普通の立ち絵。\n\n\
         **カコ** (フィット):\n表情なしフィット。\n"
    );
    let doc = parser::parse(&input);
    let emitted = emitter::emit(&doc);
    // emit に フィット トークンが現れる。
    assert!(
        emitted.contains("フィット"),
        "emit に フィット が出る:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc, doc2,
        "fit を含む round-trip が構造的に等しい\n{emitted}"
    );
}

// ===== 手動改頁 `---` (#292 Phase 2) =====
//
// 本文中の単独行 `---` を改頁センチネル（Event::PageBreak）として扱う。frontmatter 区切りの
// `---`（先頭ブロックのみ）とは区別する。`---` を挟んだ同一話者のセリフは話者名を再掲しない
// 継続行として扱い（1 つのセリフを 2 ページに割る意味論）、往復で `---` が保たれる。

/// 本文 `---` から既定 HEADER（FIT_HEADER と同じ構造）を組み立てるための前置き。
const PB_HEADER: &str =
    "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: テスト\n\n";

#[test]
fn pagebreak_body_dash_becomes_marker() {
    // 話者セリフの途中（空行を挟まず）に置いた単独 `---` は PageBreak になり、
    // セリフを 2 つの Dialog に割る。継続側は話者名を再掲しないので character/位置を継承する。
    let input = format!("{PB_HEADER}**カコ** (suppin_1, 左):\n最初の文。\n---\n続きの文。\n");
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events.len(),
        3,
        "Dialog + PageBreak + Dialog の 3 イベント: {events:?}"
    );
    match &events[0] {
        Event::Dialog {
            character,
            position,
            text,
            ..
        } => {
            assert_eq!(character.as_deref(), Some("カコ"));
            assert_eq!(position.as_deref(), Some("左"));
            assert_eq!(text, &vec!["最初の文。".to_string()]);
        }
        other => panic!("events[0] は Dialog のはず: {other:?}"),
    }
    assert_eq!(events[1], Event::PageBreak, "events[1] は PageBreak");
    match &events[2] {
        Event::Dialog {
            character,
            position,
            expression,
            text,
            ..
        } => {
            assert_eq!(character.as_deref(), Some("カコ"), "継続行は同一話者を継承");
            assert_eq!(position.as_deref(), Some("左"), "位置も継承");
            assert_eq!(expression.as_deref(), Some("suppin_1"), "表情も継承");
            assert_eq!(text, &vec!["続きの文。".to_string()]);
        }
        other => panic!("events[2] は Dialog のはず: {other:?}"),
    }
}

#[test]
fn pagebreak_frontmatter_dash_is_not_marker() {
    // frontmatter 区切りの `---`（先頭ブロックの開始/終了）は従来どおりで PageBreak にならない。
    let input = format!("{PB_HEADER}**カコ** (左):\n本文だけ。\n");
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events.len(),
        1,
        "frontmatter の --- は PageBreak を生まない"
    );
    assert!(
        !events.iter().any(|e| matches!(e, Event::PageBreak)),
        "PageBreak は 1 つも無い: {events:?}"
    );
    // frontmatter 自体は従来どおりパースされる（エンジン・タイトル等が壊れていない）。
    assert_eq!(doc.engine, "name-name");
    assert_eq!(doc.chapters[0].title, "テスト");
}

#[test]
fn pagebreak_with_blank_lines_around_dash() {
    // `---` の前後に空行がある書き方（より一般的）でも PageBreak になり、
    // 同一話者の継続として 2 Dialog に割れる。
    let input = format!("{PB_HEADER}**カコ** (左):\n最初の文。\n\n---\n\n続きの文。\n");
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(events.len(), 3, "Dialog + PageBreak + Dialog: {events:?}");
    assert_eq!(events[1], Event::PageBreak);
}

#[test]
fn pagebreak_between_narration_blocks() {
    // ナレーション間の `---` も PageBreak になる（次の `>` ブロックが新ページになる）。
    let input = format!("{PB_HEADER}> 一つ目のナレーション。\n---\n> 二つ目のナレーション。\n");
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events.len(),
        3,
        "Narration + PageBreak + Narration: {events:?}"
    );
    assert!(matches!(events[0], Event::Narration { .. }));
    assert_eq!(events[1], Event::PageBreak);
    assert!(matches!(events[2], Event::Narration { .. }));
}

#[test]
fn pagebreak_roundtrip_stable() {
    // parse → emit → parse が構造的に等しい（往復で `---` が保たれる）。
    let input = format!(
        "{PB_HEADER}**カコ** (suppin_1, 左):\n最初の文。\n---\n続きの文。\n\n\
         **トモ** (laugh_1, 右):\n別の話者。\n"
    );
    let doc1 = parser::parse(&input);
    let emitted = emitter::emit(&doc1);
    assert!(
        emitted.contains("\n---\n"),
        "emit に単独 --- 行が出る:\n{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "PageBreak を含む round-trip が等しい:\n{emitted}"
    );
}

#[test]
fn pagebreak_roundtrip_does_not_duplicate_speaker() {
    // `---` で割られた同一話者の継続セリフは emit で話者名を再掲しない
    // （needs_speaker_line が PageBreak を透過する）。話者行 `**カコ**` は 1 度だけ。
    let input = format!("{PB_HEADER}**カコ** (左):\n最初の文。\n---\n続きの文。\n");
    let doc = parser::parse(&input);
    let emitted = emitter::emit(&doc);
    let speaker_count = emitted.matches("**カコ**").count();
    assert_eq!(
        speaker_count, 1,
        "話者名 **カコ** は 1 度だけ（継続行で再掲しない）:\n{emitted}"
    );
}

#[test]
fn pagebreak_consecutive_dashes() {
    // 連続する `---`（空ページ相当）も全て PageBreak になり、round-trip で保たれる。
    let input = format!("{PB_HEADER}**カコ** (左):\nA。\n---\n---\nB。\n");
    let doc1 = parser::parse(&input);
    let events = &doc1.chapters[0].scenes[0].events;
    let pb_count = events
        .iter()
        .filter(|e| matches!(e, Event::PageBreak))
        .count();
    assert_eq!(pb_count, 2, "PageBreak が 2 つ: {events:?}");
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(
        doc1, doc2,
        "連続 PageBreak の round-trip が等しい:\n{emitted}"
    );
}

#[test]
fn pagebreak_absent_is_unchanged() {
    // `---` を含まない脚本は PageBreak を一切生まず、従来と完全に同じ（非回帰）。
    let input = format!(
        "{PB_HEADER}**カコ** (suppin_1, 左):\n一行目。\n二行目。\n\n\
         **トモ** (laugh_1, 右):\nやあ。\n"
    );
    let doc = parser::parse(&input);
    let events = &doc.chapters[0].scenes[0].events;
    assert!(
        !events.iter().any(|e| matches!(e, Event::PageBreak)),
        "--- が無ければ PageBreak は生まれない: {events:?}"
    );
    // 往復も従来どおり安定。
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc, doc2, "--- 無しの round-trip は不変");
}

// --- #519: header (standalone 再生時のプレイヤーヘッダ出し方) ---
//
// dialog_style / choice_style と同じ流儀: parser は visible/hidden/collapsed をバリデーション
// せず生文字列で透過し、未知値・空文字は None のまま（フォールバック解釈は runtime 側）。

#[test]
fn test_document_header_round_trip_visible() {
    // header: visible の parse → emit → parse で値が保持されること (#519)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
header: visible
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    assert_eq!(doc1.header.as_deref(), Some("visible"));
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.header, doc2.header);
    assert_eq!(doc2.header.as_deref(), Some("visible"));
}

#[test]
fn test_document_header_round_trip_hidden() {
    // header: hidden の parse → emit → parse で値が保持されること (#519)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
header: hidden
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    assert_eq!(doc1.header.as_deref(), Some("hidden"));
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.header, doc2.header);
    assert_eq!(doc2.header.as_deref(), Some("hidden"));
}

#[test]
fn test_document_header_round_trip_collapsed() {
    // header: collapsed の parse → emit → parse で値が保持されること (#519)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
header: collapsed
---

## 1-1: シーン

ナレーションです。
"#;
    let doc1 = parser::parse(input);
    assert_eq!(doc1.header.as_deref(), Some("collapsed"));
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1.header, doc2.header);
    assert_eq!(doc2.header.as_deref(), Some("collapsed"));
}

#[test]
fn test_document_header_absent_omits_key_on_emit() {
    // header: 未指定の入力を parse → emit すると、出力 markdown に header: 行自体が
    // 現れないこと (#519)。choice_style/dialog_style と同じく None は明示行を作らない。
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.header, None, "header 未指定は None として parse される");
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("header:"),
        "header が None なら emit 出力に header: 行が現れないこと: {emitted}"
    );
}

#[test]
fn test_document_header_empty_string_parses_to_none() {
    // header: ""（空文字）を parse すると Document.header が None になること (#519)
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
header: ""
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(
        doc.header, None,
        "header が空文字なら None として parse される"
    );
}

// --- #674 [テロップ:] ディレクティブ -----------------------------------------

fn parse_single_telop(directive_line: &str) -> Option<Event> {
    let input = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: テロップテスト\n\n{directive_line}\n"
    );
    let doc = parser::parse(&input);
    doc.chapters[0].scenes[0].events.first().cloned()
}

#[test]
fn test_telop_defaults() {
    // 本文のみ指定 → 位置=BottomRight(既定)・秒=4(既定)・種別=None
    let event = parse_single_telop("[テロップ: 到着から3日後]").expect("Telop を期待");
    match event {
        Event::Telop {
            text,
            position,
            seconds,
            kind,
        } => {
            assert_eq!(text, "到着から3日後");
            assert_eq!(position, TelopPosition::BottomRight);
            assert_eq!(seconds, 4);
            assert_eq!(kind, None);
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_full_kv_japanese() {
    let event =
        parse_single_telop("[テロップ: 栞, 位置=左上, 秒=6, 種別=しおり]").expect("Telop を期待");
    match event {
        Event::Telop {
            text,
            position,
            seconds,
            kind,
        } => {
            assert_eq!(text, "栞");
            assert_eq!(position, TelopPosition::TopLeft);
            assert_eq!(seconds, 6);
            assert_eq!(kind, Some("しおり".to_string()));
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_english_alias_keys_and_positions() {
    let event = parse_single_telop("[テロップ: hint, position=bottom-left, sec=10, kind=note]")
        .expect("Telop を期待");
    match event {
        Event::Telop {
            text,
            position,
            seconds,
            kind,
        } => {
            assert_eq!(text, "hint");
            assert_eq!(position, TelopPosition::BottomLeft);
            assert_eq!(seconds, 10);
            assert_eq!(kind, Some("note".to_string()));
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_top_right_position() {
    let event = parse_single_telop("[テロップ: 実績解除, 位置=右上]").expect("Telop を期待");
    match event {
        Event::Telop { position, .. } => assert_eq!(position, TelopPosition::TopRight),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_seconds_clamped_to_range() {
    let over = parse_single_telop("[テロップ: 長め, 秒=100]").expect("Telop を期待");
    match over {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 30, "上限 30 にクランプされる"),
        other => panic!("Telop を期待したが {other:?}"),
    }

    let under = parse_single_telop("[テロップ: 短め, 秒=0]").expect("Telop を期待");
    match under {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 1, "下限 1 にクランプされる"),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_seconds_non_numeric_falls_back_to_default() {
    let event = parse_single_telop("[テロップ: 不正な秒, 秒=abc]").expect("Telop を期待");
    match event {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 4, "非数値は既定 4 にフォールバック"),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_unknown_position_falls_back_to_default() {
    let event = parse_single_telop("[テロップ: 不明位置, 位置=中央]").expect("Telop を期待");
    match event {
        Event::Telop { position, .. } => {
            assert_eq!(
                position,
                TelopPosition::BottomRight,
                "未知の位置は既定にフォールバック"
            )
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_body_with_ascii_comma_is_preserved() {
    // 本文に ASCII カンマが混じっても、kv に一致しない断片は本文へ戻して連結される (#674)
    let event = parse_single_telop("[テロップ: A,B, 位置=右下]").expect("Telop を期待");
    match event {
        Event::Telop { text, position, .. } => {
            assert_eq!(text, "A,B");
            assert_eq!(position, TelopPosition::BottomRight);
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_empty_body_is_ignored() {
    // 空本文はディレクティブごと無視される（不正ディレクティブの既存扱いに合わせる）
    assert_eq!(parse_single_telop("[テロップ:]"), None);
    assert_eq!(parse_single_telop("[テロップ:   ]"), None);
    assert_eq!(parse_single_telop("[テロップ: , 位置=右上]"), None);
}

#[test]
fn test_telop_roundtrip_defaults_omit_kv() {
    // 既定値（位置=右下・秒=4・種別未指定）は emit で省略される
    let event = parse_single_telop("[テロップ: 既定確認]").expect("Telop を期待");
    let doc = Document {
        chapters: vec![Chapter {
            number: 1,
            title: "テスト".to_string(),
            hidden: false,
            default_bgm: None,
            scenes: vec![Scene {
                id: "s".to_string(),
                title: "テスト".to_string(),
                view: SceneView::default(),
                events: vec![event.clone()],
            }],
        }],
        ..telop_test_doc_base()
    };
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[テロップ: 既定確認]\n"),
        "既定値の kv は省略される: {emitted}"
    );
    let reparsed = parser::parse(&emitted);
    assert_eq!(reparsed.chapters[0].scenes[0].events[0], event);
}

#[test]
fn test_telop_roundtrip_with_all_kv() {
    let event = parse_single_telop("[テロップ: 全指定, 位置=左上, 秒=6, 種別=しおり]")
        .expect("Telop を期待");
    let doc = Document {
        chapters: vec![Chapter {
            number: 1,
            title: "テスト".to_string(),
            hidden: false,
            default_bgm: None,
            scenes: vec![Scene {
                id: "s".to_string(),
                title: "テスト".to_string(),
                view: SceneView::default(),
                events: vec![event.clone()],
            }],
        }],
        ..telop_test_doc_base()
    };
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[テロップ: 全指定, 位置=左上, 秒=6, 種別=しおり]\n"),
        "全指定 kv が日本語キーで round-trip: {emitted}"
    );
    let reparsed = parser::parse(&emitted);
    assert_eq!(reparsed.chapters[0].scenes[0].events[0], event);
}

fn telop_test_doc_base() -> Document {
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
        chapters: vec![],
    }
}

#[test]
fn test_telop_reserve_true_round_trips() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
telop_reserve: true
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.telop_reserve, Some(true));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("telop_reserve: true"),
        "emit に telop_reserve: true が含まれる: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.telop_reserve, Some(true));
}

#[test]
fn test_telop_reserve_unspecified_is_none_and_omitted() {
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

ナレ。
"#;
    let doc = parser::parse(input);
    assert_eq!(doc.telop_reserve, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("telop_reserve"),
        "未指定なら emit にキー自体が出ない: {emitted}"
    );
}

// ---- #736: battle_layout / battle_background (frontmatter 透過) ----

fn battle_doc(extra_frontmatter: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n{extra_frontmatter}---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_battle_layout_side_parses() {
    let doc = parser::parse(&battle_doc("battle_layout: \"side\"\n"));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
}

#[test]
fn test_battle_layout_unquoted_value_parses() {
    let doc = parser::parse(&battle_doc("battle_layout: side\n"));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
}

#[test]
fn test_battle_layout_unknown_value_passes_through_parser() {
    // バリデーションは runtime 側 (normalizeBattleLayout) の責務。parser は素通し。
    let doc = parser::parse(&battle_doc("battle_layout: foo\n"));
    assert_eq!(doc.battle_layout.as_deref(), Some("foo"));
}

#[test]
fn test_battle_layout_surrounding_whitespace_is_trimmed() {
    let doc = parser::parse(&battle_doc("battle_layout:    side   \n"));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    let doc = parser::parse(&battle_doc("battle_background:   \"bg/x.webp\"  \n"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/x.webp"));
}

#[test]
fn test_battle_layout_empty_is_none() {
    let doc = parser::parse(&battle_doc("battle_layout:\n"));
    assert_eq!(doc.battle_layout, None);
    let doc = parser::parse(&battle_doc("battle_layout: \"\"\n"));
    assert_eq!(doc.battle_layout, None);
}

#[test]
fn test_battle_background_empty_is_none() {
    let doc = parser::parse(&battle_doc("battle_background:\n"));
    assert_eq!(doc.battle_background, None);
    let doc = parser::parse(&battle_doc("battle_background: \"\"\n"));
    assert_eq!(doc.battle_background, None);
}

#[test]
fn test_battle_layout_round_trips() {
    let doc = parser::parse(&battle_doc("battle_layout: \"side\"\n"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_layout: \"side\""),
        "emit に battle_layout が含まれる: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_layout.as_deref(), Some("side"));
}

#[test]
fn test_battle_background_round_trips() {
    let doc = parser::parse(&battle_doc("battle_background: \"bg/forest.webp\"\n"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/forest.webp"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_background: \"bg/forest.webp\""),
        "emit に battle_background が含まれる: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_background.as_deref(), Some("bg/forest.webp"));
}

#[test]
fn test_battle_fields_both_specified_do_not_mix() {
    let doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/cave.webp\n",
    ));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/cave.webp"));
}

#[test]
fn test_battle_fields_unspecified_are_none_and_omitted_from_emit() {
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.battle_layout, None);
    assert_eq!(doc.battle_background, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("battle_layout") && !emitted.contains("battle_background"),
        "未指定なら emit にキー自体が出ない: {emitted}"
    );
}

#[test]
fn test_battle_fields_coexist_with_header_without_interference() {
    let doc = parser::parse(&battle_doc(
        "header: \"none\"\nbattle_layout: side\nbattle_background: bg/a.webp\ntelop_reserve: true\n",
    ));
    assert_eq!(doc.header.as_deref(), Some("none"));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/a.webp"));
    assert_eq!(doc.telop_reserve, Some(true));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.header, doc.header);
    assert_eq!(doc2.battle_layout, doc.battle_layout);
    assert_eq!(doc2.battle_background, doc.battle_background);
    assert_eq!(doc2.telop_reserve, doc.telop_reserve);
}

#[test]
fn test_battle_fields_survive_emit_with_multiple_chapters() {
    // emit は章ごとに frontmatter を出す。各章の frontmatter から再 parse しても壊れず、値が保持される。
    let mut doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/a.webp\n",
    ));
    let mut ch2 = doc.chapters[0].clone();
    ch2.number = 2;
    ch2.title = "二章".to_string();
    doc.chapters.push(ch2);
    let emitted = emitter::emit(&doc);
    assert_eq!(
        emitted.matches("battle_layout: \"side\"").count(),
        2,
        "章ごとの frontmatter に出る: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc2.battle_background.as_deref(), Some("bg/a.webp"));
    let emitted2 = emitter::emit(&doc2);
    let doc3 = parser::parse(&emitted2);
    assert_eq!(doc3.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc3.battle_background.as_deref(), Some("bg/a.webp"));
}

#[test]
fn test_battle_background_path_with_inner_quote_is_stripped_on_emit() {
    // emit は background_color と同じく値内の `"` を除去する（出力 frontmatter を壊さない）。
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_background = Some("bg/a\"b.webp".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_background: \"bg/ab.webp\"\n"),
        "`\"` が除去されて出力される: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_background.as_deref(), Some("bg/ab.webp"));
}

#[test]
fn test_battle_layout_inner_quote_is_stripped_on_emit() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_layout = Some("si\"de".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_layout: \"side\"\n"),
        "`\"` が除去されて出力される: {emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).battle_layout.as_deref(),
        Some("side")
    );
}

// ---- #737: sprite_style (frontmatter 透過。battle_layout と同じ流儀) ----

#[test]
fn test_sprite_style_acrylic_parses() {
    let doc = parser::parse(&battle_doc("sprite_style: \"acrylic\"\n"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
}

#[test]
fn test_sprite_style_unquoted_value_parses() {
    let doc = parser::parse(&battle_doc("sprite_style: acrylic\n"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
}

#[test]
fn test_sprite_style_unknown_value_passes_through_parser() {
    // バリデーションは runtime 側 (normalizeSpriteStyle) の責務。parser は素通し。
    let doc = parser::parse(&battle_doc("sprite_style: foo\n"));
    assert_eq!(doc.sprite_style.as_deref(), Some("foo"));
}

#[test]
fn test_sprite_style_surrounding_whitespace_is_trimmed() {
    let doc = parser::parse(&battle_doc("sprite_style:    acrylic   \n"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
    let doc = parser::parse(&battle_doc("sprite_style:   \"acrylic\"  \n"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
}

#[test]
fn test_sprite_style_empty_is_none() {
    let doc = parser::parse(&battle_doc("sprite_style:\n"));
    assert_eq!(doc.sprite_style, None);
    let doc = parser::parse(&battle_doc("sprite_style: \"\"\n"));
    assert_eq!(doc.sprite_style, None);
}

#[test]
fn test_sprite_style_round_trips() {
    let doc = parser::parse(&battle_doc("sprite_style: \"acrylic\"\n"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("sprite_style: \"acrylic\"\n"),
        "emit に sprite_style が含まれる: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.sprite_style.as_deref(), Some("acrylic"));
}

#[test]
fn test_sprite_style_inner_quote_is_stripped_on_emit() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.sprite_style = Some("acr\"ylic".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("sprite_style: \"acrylic\"\n"),
        "`\"` が除去されて出力される: {emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).sprite_style.as_deref(),
        Some("acrylic")
    );
}

#[test]
fn test_sprite_style_unspecified_is_none_and_omitted_from_emit() {
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.sprite_style, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("sprite_style"),
        "未指定なら emit にキー自体が出ない: {emitted}"
    );
}

#[test]
fn test_sprite_style_coexists_with_battle_fields() {
    let doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/cave.webp\nsprite_style: acrylic\n",
    ));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/cave.webp"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_layout, doc.battle_layout);
    assert_eq!(doc2.battle_background, doc.battle_background);
    assert_eq!(doc2.sprite_style, doc.sprite_style);
    // sprite_style だけ指定したとき、他の戦闘フィールドに値が漏れない
    let only = parser::parse(&battle_doc("sprite_style: acrylic\n"));
    assert_eq!(only.battle_layout, None);
    assert_eq!(only.battle_background, None);
}

#[test]
fn test_sprite_style_survives_emit_with_multiple_chapters() {
    let mut doc = parser::parse(&battle_doc("sprite_style: acrylic\n"));
    let mut ch2 = doc.chapters[0].clone();
    ch2.number = 2;
    ch2.title = "二章".to_string();
    doc.chapters.push(ch2);
    let emitted = emitter::emit(&doc);
    assert_eq!(
        emitted.matches("sprite_style: \"acrylic\"").count(),
        2,
        "章ごとの frontmatter に出る: {emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.sprite_style.as_deref(), Some("acrylic"));
    let doc3 = parser::parse(&emitter::emit(&doc2));
    assert_eq!(doc3.sprite_style.as_deref(), Some("acrylic"));
}

// ---- #1187: sprite_style_base_back_edge (frontmatter 透過。sprite_style と同じ流儀) ----

#[test]
fn test_sprite_style_base_back_edge_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc("sprite_style_base_back_edge: thin\n"));
    assert_eq!(doc.sprite_style_base_back_edge.as_deref(), Some("thin"));
    // sprite_style とは別キー（互いに漏れない）
    assert_eq!(doc.sprite_style, None);
    // 値は検証せず生文字列で透過する。空は None
    let weird = parser::parse(&battle_doc("sprite_style_base_back_edge: \"faint\"\n"));
    assert_eq!(weird.sprite_style_base_back_edge.as_deref(), Some("faint"));
    let empty = parser::parse(&battle_doc("sprite_style_base_back_edge:\n"));
    assert_eq!(empty.sprite_style_base_back_edge, None);
    let none = parser::parse(&battle_doc("sprite_style: acrylic\n"));
    assert_eq!(none.sprite_style_base_back_edge, None);
    assert_eq!(none.sprite_style.as_deref(), Some("acrylic"));

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("sprite_style_base_back_edge: \"thin\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(
        re.sprite_style_base_back_edge,
        doc.sprite_style_base_back_edge
    );
    // 未指定ならキーを出さない（従来の出力と同一）
    let none_out = emitter::emit(&none);
    assert!(
        !none_out.contains("sprite_style_base_back_edge"),
        "{none_out}"
    );
}

// ---- #744: window_style (frontmatter 透過。sprite_style と同じ流儀) ----

#[test]
fn test_window_style_ff_blue_parses() {
    let doc = parser::parse(&battle_doc("window_style: \"ff-blue\"\n"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
}

#[test]
fn test_window_style_unquoted_value_parses() {
    let doc = parser::parse(&battle_doc("window_style: ff-blue\n"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
}

#[test]
fn test_window_style_dark_passes_through() {
    let doc = parser::parse(&battle_doc("window_style: dark\n"));
    assert_eq!(doc.window_style.as_deref(), Some("dark"));
}

#[test]
fn test_window_style_unknown_value_passes_through_parser() {
    // parser はバリデーションしない。runtime 側で dark にフォールバックする
    let doc = parser::parse(&battle_doc("window_style: foo\n"));
    assert_eq!(doc.window_style.as_deref(), Some("foo"));
}

#[test]
fn test_window_style_uppercase_passes_through_parser() {
    // 大文字小文字の正規化は runtime の責務。parser は生文字列を保つ
    let doc = parser::parse(&battle_doc("window_style: FF-BLUE\n"));
    assert_eq!(doc.window_style.as_deref(), Some("FF-BLUE"));
}

#[test]
fn test_window_style_surrounding_whitespace_is_trimmed() {
    let doc = parser::parse(&battle_doc("window_style:    ff-blue   \n"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
    let doc = parser::parse(&battle_doc("window_style:   \"ff-blue\"  \n"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
}

#[test]
fn test_window_style_no_value_is_none() {
    let doc = parser::parse(&battle_doc("window_style:\n"));
    assert_eq!(doc.window_style, None);
}

#[test]
fn test_window_style_empty_quotes_is_none() {
    let doc = parser::parse(&battle_doc("window_style: \"\"\n"));
    assert_eq!(doc.window_style, None);
}

#[test]
fn test_window_style_unspecified_is_none_and_omitted_from_emit() {
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.window_style, None);
    let emitted = emitter::emit(&doc);
    assert!(
        !emitted.contains("window_style"),
        "未指定なら emit にキー自体が出ない: {emitted}"
    );
}

#[test]
fn test_window_style_emitted_with_quotes() {
    let doc = parser::parse(&battle_doc("window_style: ff-blue\n"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("window_style: \"ff-blue\"\n"),
        "emit に window_style が含まれる: {emitted}"
    );
}

#[test]
fn test_window_style_emit_parse_is_idempotent() {
    let doc = parser::parse(&battle_doc("window_style: \"ff-blue\"\n"));
    let emitted1 = emitter::emit(&doc);
    let doc2 = parser::parse(&emitted1);
    assert_eq!(doc2.window_style.as_deref(), Some("ff-blue"));
    let emitted2 = emitter::emit(&doc2);
    assert_eq!(emitted1, emitted2);
}

#[test]
fn test_window_style_inner_quote_is_stripped_on_emit() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.window_style = Some("ff\"-blue".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("window_style: \"ff-blue\"\n"),
        "`\"` が除去されて出力される: {emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).window_style.as_deref(),
        Some("ff-blue")
    );
}

#[test]
fn test_window_style_coexists_with_battle_fields() {
    let doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/cave.webp\nsprite_style: acrylic\nwindow_style: ff-blue\n",
    ));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/cave.webp"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_layout, doc.battle_layout);
    assert_eq!(doc2.battle_background, doc.battle_background);
    assert_eq!(doc2.sprite_style, doc.sprite_style);
    assert_eq!(doc2.window_style, doc.window_style);
}

#[test]
fn test_window_style_alone_does_not_leak_into_other_fields() {
    let only = parser::parse(&battle_doc("window_style: ff-blue\n"));
    assert_eq!(only.battle_layout, None);
    assert_eq!(only.battle_background, None);
    assert_eq!(only.sprite_style, None);
}

#[test]
fn test_sprite_style_line_does_not_match_window_style() {
    let doc = parser::parse(&battle_doc("sprite_style: acrylic\n"));
    assert_eq!(doc.window_style, None);
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
}

#[test]
fn test_window_style_none_is_omitted_from_json() {
    let doc = parser::parse(&battle_doc(""));
    let json = serde_json::to_value(&doc).unwrap();
    assert!(
        json.get("window_style").is_none(),
        "None は JSON から省略される: {json}"
    );
    let doc = parser::parse(&battle_doc("window_style: ff-blue\n"));
    let json = serde_json::to_value(&doc).unwrap();
    assert_eq!(json["window_style"], serde_json::json!("ff-blue"));
}

#[test]
fn test_telop_bottom_left_japanese_token_alone() {
    // 位置=左下 単独指定（他の位置トークンは既存テストで網羅済み）
    let event = parse_single_telop("[テロップ: 左下確認, 位置=左下]").expect("Telop を期待");
    match event {
        Event::Telop { position, .. } => assert_eq!(position, TelopPosition::BottomLeft),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_seconds_boundary_1_30_31() {
    // 境界値 -1/境界/+1 を1テストにまとめる（クランプ範囲 [1, 30] の下限・上限・超過）
    let at_min = parse_single_telop("[テロップ: 下限, 秒=1]").expect("Telop を期待");
    match at_min {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 1, "下限ちょうどはそのまま"),
        other => panic!("Telop を期待したが {other:?}"),
    }

    let at_max = parse_single_telop("[テロップ: 上限, 秒=30]").expect("Telop を期待");
    match at_max {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 30, "上限ちょうどはそのまま"),
        other => panic!("Telop を期待したが {other:?}"),
    }

    let over_max = parse_single_telop("[テロップ: 上限超え, 秒=31]").expect("Telop を期待");
    match over_max {
        Event::Telop { seconds, .. } => assert_eq!(seconds, 30, "上限+1 は 30 にクランプされる"),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_negative_seconds_falls_back_to_default() {
    // 秒=-5 は u32::parse が Err になる経路（非数値 "abc" とは別の入力形で同経路を確認）
    let event = parse_single_telop("[テロップ: 負の秒, 秒=-5]").expect("Telop を期待");
    match event {
        Event::Telop { seconds, .. } => {
            assert_eq!(
                seconds, 4,
                "負値は u32 パース失敗経路で既定 4 にフォールバック"
            )
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_empty_kind_value_is_none() {
    let event = parse_single_telop("[テロップ: 本文, 種別=]").expect("Telop を期待");
    match event {
        Event::Telop { kind, .. } => assert_eq!(kind, None, "空文字の種別は None"),
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_unknown_key_absorbed_into_body() {
    // 既知キー（位置/秒/種別）に一致しない断片は本文へ吸収されて再結合される
    let event = parse_single_telop("[テロップ: 本文, foo=bar]").expect("Telop を期待");
    match event {
        Event::Telop { text, .. } => {
            assert_eq!(text, "本文, foo=bar", "未知キーは本文へ吸収される")
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_body_fragment_matching_known_key_name_is_consumed_as_kv() {
    // 本文断片が既知キー名（位置/秒/種別）と衝突する場合、値の妥当性に関わらずキーとして
    // 消費される（本文としては戻らない）。models.rs の doc コメント
    // 「既知キーと衝突しない限り本文として保持される」の裏側の挙動を固定する。

    // 「位置=100」は 位置キーとして消費され、値 100 は未知トークンなので既定にフォールバック。
    // 本文が残らないためディレクティブ自体が無視される。
    assert_eq!(
        parse_single_telop("[テロップ: 位置=100]"),
        None,
        "位置キーとして消費され本文が残らないため無視される"
    );

    // 「本文, 秒=abc」は 秒キーとして消費され、値 abc は非数値なので既定 4 にフォールバック。
    // 本文は「本文」のみが残る。
    let event = parse_single_telop("[テロップ: 本文, 秒=abc]").expect("Telop を期待");
    match event {
        Event::Telop { text, seconds, .. } => {
            assert_eq!(text, "本文", "秒キーとして消費され本文側には残らない");
            assert_eq!(seconds, 4, "非数値は既定 4 にフォールバック");
        }
        other => panic!("Telop を期待したが {other:?}"),
    }
}

#[test]
fn test_telop_kv_only_no_body_is_ignored() {
    // 本文なし・kv のみの指定はディレクティブごと無視される（空本文の既存扱いと同じ結論）
    assert_eq!(
        parse_single_telop("[テロップ: 位置=右上]"),
        None,
        "本文がないディレクティブは無視される"
    );
}

#[test]
fn test_telop_after_dialog_emit_reparse_roundtrip() {
    // Dialog 直後に Telop を置いた文書が emit→reparse で events を保持する
    let input = r#"---
engine: name-name
chapter: 1
title: "テスト"
---

## 1-1: シーン

**カコ** (suppin_1, 左):
やっほー。

[テロップ: 到着, 位置=左上]
"#;
    let doc = parser::parse(input);
    let emitted = emitter::emit(&doc);
    let reparsed = parser::parse(&emitted);
    assert_eq!(
        reparsed.chapters[0].scenes[0].events, doc.chapters[0].scenes[0].events,
        "Dialog 直後の Telop が emit→reparse で保持される: {emitted}"
    );
}

#[test]
fn test_telop_multiple_events_preserve_order_and_fields() {
    // 同一シーンに複数の [テロップ:] を連続配置しても、events の順序と各フィールドが保たれる
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: テロップ複数\n\n[テロップ: 一つ目, 位置=左上, 秒=5]\n[テロップ: 二つ目, 位置=右下, 秒=3, 種別=note]\n";
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events.len(),
        2,
        "2件のテロップが両方 events に入る: {events:?}"
    );
    match (&events[0], &events[1]) {
        (
            Event::Telop {
                text: t1,
                position: p1,
                seconds: s1,
                kind: k1,
            },
            Event::Telop {
                text: t2,
                position: p2,
                seconds: s2,
                kind: k2,
            },
        ) => {
            assert_eq!(t1, "一つ目");
            assert_eq!(*p1, TelopPosition::TopLeft);
            assert_eq!(*s1, 5);
            assert_eq!(*k1, None);
            assert_eq!(t2, "二つ目");
            assert_eq!(*p2, TelopPosition::BottomRight);
            assert_eq!(*s2, 3);
            assert_eq!(*k2, Some("note".to_string()));
        }
        other => panic!("2件とも Telop を期待したが {other:?}"),
    }
}

// ===== #725: 無条件ジャンプ [ジャンプ: シーンID] =====

fn jump_doc(body: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"jump\"\n---\n\n## 1-1: a\n\n{body}\n\n## 1-2: b\n\n**B**:\nb\n"
    )
}

#[test]
fn test_jump_target_is_trimmed_and_colon_spacing_is_free() {
    for line in [
        "[ジャンプ: 2-1]",
        "[ジャンプ:2-1]",
        "[ジャンプ:   2-1   ]",
        "[ジャンプ:\u{3000}2-1\u{3000}]",
    ] {
        let doc = parser::parse(&jump_doc(&format!("**A**:\nx\n\n{line}")));
        let events = &doc.chapters[0].scenes[0].events;
        assert_eq!(
            events.last(),
            Some(&Event::Jump {
                target: "2-1".to_string()
            }),
            "{line:?} は target=2-1 の Jump になる"
        );
    }
}

#[test]
fn test_jump_with_empty_target_is_ignored_and_not_emitted_as_text() {
    for line in ["[ジャンプ: ]", "[ジャンプ:]", "[ジャンプ:   ]"] {
        let doc = parser::parse(&jump_doc(&format!("**A**:\nx\n\n{line}")));
        let events = &doc.chapters[0].scenes[0].events;
        assert!(
            !events.iter().any(|e| matches!(e, Event::Jump { .. })),
            "{line:?} は Jump を生成しない: {events:?}"
        );
        let has_text_leak = events.iter().any(|e| match e {
            Event::Dialog { text, .. } | Event::Narration { text, .. } => {
                text.iter().any(|t| t.contains("ジャンプ"))
            }
            _ => false,
        });
        assert!(!has_text_leak, "{line:?} が本文に漏れない: {events:?}");
        // 空 Jump を含んでいても emit -> parse が安定する
        let emitted = emitter::emit(&doc);
        assert!(!emitted.contains("[ジャンプ"), "emit に空 Jump は出ない");
        assert_eq!(parser::parse(&emitted), doc);
    }
}

#[test]
fn test_jump_does_not_swallow_following_lines_and_keeps_order() {
    let doc = parser::parse(&jump_doc(
        "**A**:\nx\n\n[ジャンプ: 1-2]\n[BGM: a.ogg]\n\n**A**:\ny",
    ));
    let events = &doc.chapters[0].scenes[0].events;
    let jump_idx = events
        .iter()
        .position(|e| matches!(e, Event::Jump { .. }))
        .expect("Jump がある");
    assert!(matches!(events[jump_idx + 1], Event::Bgm { .. }));
    assert!(matches!(events[jump_idx + 2], Event::Dialog { .. }));
}

#[test]
fn test_jump_target_is_not_canonicalized_and_survives_round_trip() {
    // canonicalize は表示本文にだけ掛かる。ID（全角/半角混在・記号含む）は不変で往復する。
    let doc = parser::parse(&jump_doc("**A**:\nx\n\n[ジャンプ: シーン_１-2.final]"));
    let events = &doc.chapters[0].scenes[0].events;
    assert_eq!(
        events.last(),
        Some(&Event::Jump {
            target: "シーン_１-2.final".to_string()
        })
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[ジャンプ: シーン_１-2.final]\n"));
    assert_eq!(parser::parse(&emitted), doc);
}

#[test]
fn test_jump_in_condition_with_following_dialog_round_trips_with_blank_line_rules() {
    let input = jump_doc(
        "[フラグ: seen = true]\n\n**A**:\nx\n\n[条件: seen]\n**A**:\n分岐内\n[ジャンプ: 1-2]\n[/条件]\n\n**A**:\n続き",
    );
    let doc1 = parser::parse(&input);
    let events = &doc1.chapters[0].scenes[0].events;
    let cond = events
        .iter()
        .find_map(|e| match e {
            Event::Condition { events, .. } => Some(events),
            _ => None,
        })
        .expect("Condition がある");
    assert!(matches!(cond.last(), Some(Event::Jump { target }) if target == "1-2"));
    let emitted = emitter::emit(&doc1);
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc1, doc2, "emit: {emitted}");
    // emit は冪等
    assert_eq!(emitter::emit(&doc2), emitted);
}

#[test]
fn test_jump_serializes_as_externally_tagged_json_for_wasm_consumers() {
    // frontend の `{ Jump: { target } }` 型（types.ts）と serde 表現が一致していること。
    let doc = parser::parse(&jump_doc("**A**:\nx\n\n[ジャンプ: 1-2]"));
    let json = serde_json::to_value(&doc.chapters[0].scenes[0].events).unwrap();
    let last = json.as_array().unwrap().last().unwrap().clone();
    assert_eq!(last, serde_json::json!({ "Jump": { "target": "1-2" } }));
}

// ---- #753: battle_background_tone (frontmatter 透過。window_style と同じ流儀) ----

#[test]
fn test_battle_background_tone_off_parses() {
    let doc = parser::parse(&battle_doc("battle_background_tone: \"off\"\n"));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("off"));
}

#[test]
fn test_battle_background_dof_on_parses() {
    let doc = parser::parse(&battle_doc("battle_background_dof: \"on\"\n"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("on"));
}

#[test]
fn test_battle_background_dof_unset_is_none() {
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.battle_background_dof, None);
}

#[test]
fn test_battle_background_tone_unset_is_none() {
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.battle_background_tone, None);
}

// ---- #753: battle_background_tone / dof の追加観点 ----

#[test]
fn test_battle_background_tone_dof_unquoted_values_parse() {
    let doc = parser::parse(&battle_doc(
        "battle_background_tone: off\nbattle_background_dof: on\n",
    ));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("on"));
}

#[test]
fn test_battle_background_tone_dof_empty_or_missing_value_is_none() {
    for fm in [
        "battle_background_tone:\nbattle_background_dof:\n",
        "battle_background_tone: \"\"\nbattle_background_dof: \"\"\n",
    ] {
        let doc = parser::parse(&battle_doc(fm));
        assert_eq!(doc.battle_background_tone, None, "{fm}");
        assert_eq!(doc.battle_background_dof, None, "{fm}");
    }
}

#[test]
fn test_battle_background_tone_dof_surrounding_whitespace_is_trimmed() {
    let doc = parser::parse(&battle_doc(
        "battle_background_tone:    off   \nbattle_background_dof:   \"on\"  \n",
    ));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("on"));
}

#[test]
fn test_battle_background_tone_dof_unknown_and_uppercase_pass_through() {
    let doc = parser::parse(&battle_doc(
        "battle_background_tone: FOO\nbattle_background_dof: ON\n",
    ));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("FOO"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("ON"));
}

#[test]
fn test_battle_background_tone_dof_emit_roundtrip_keeps_values() {
    let doc = parser::parse(&battle_doc(
        "battle_background_tone: off\nbattle_background_dof: on\n",
    ));
    let emitted1 = emitter::emit(&doc);
    assert!(
        emitted1.contains("battle_background_tone: \"off\"\n"),
        "{emitted1}"
    );
    assert!(
        emitted1.contains("battle_background_dof: \"on\"\n"),
        "{emitted1}"
    );
    let doc2 = parser::parse(&emitted1);
    assert_eq!(doc2.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(doc2.battle_background_dof.as_deref(), Some("on"));
    assert_eq!(emitted1, emitter::emit(&doc2));
}

#[test]
fn test_battle_background_tone_dof_none_emits_neither_key() {
    let doc = parser::parse(&battle_doc(""));
    let emitted = emitter::emit(&doc);
    assert!(!emitted.contains("battle_background_tone"), "{emitted}");
    assert!(!emitted.contains("battle_background_dof"), "{emitted}");
}

#[test]
fn test_battle_background_tone_dof_inner_quote_is_stripped_on_emit() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_background_tone = Some("o\"n".to_string());
    doc.battle_background_dof = Some("o\"ff".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_background_tone: \"on\"\n"),
        "{emitted}"
    );
    assert!(
        emitted.contains("battle_background_dof: \"off\"\n"),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_background_tone.as_deref(), Some("on"));
    assert_eq!(doc2.battle_background_dof.as_deref(), Some("off"));
}

#[test]
fn test_battle_background_tone_and_dof_are_independent() {
    let only_tone = parser::parse(&battle_doc("battle_background_tone: off\n"));
    assert_eq!(only_tone.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(only_tone.battle_background_dof, None);
    let only_dof = parser::parse(&battle_doc("battle_background_dof: on\n"));
    assert_eq!(only_dof.battle_background_tone, None);
    assert_eq!(only_dof.battle_background_dof.as_deref(), Some("on"));
}

#[test]
fn test_battle_background_tone_dof_coexist_with_other_battle_fields() {
    let doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/cave.webp\nsprite_style: acrylic\nwindow_style: ff-blue\nbattle_background_tone: off\nbattle_background_dof: on\n",
    ));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/cave.webp"));
    assert_eq!(doc.sprite_style.as_deref(), Some("acrylic"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("on"));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_background.as_deref(), Some("bg/cave.webp"));
    assert_eq!(doc2.battle_background_tone, doc.battle_background_tone);
    assert_eq!(doc2.battle_background_dof, doc.battle_background_dof);
}

#[test]
fn test_battle_background_prefix_does_not_collide_with_tone_dof() {
    // `battle_background:` はパス、`battle_background_tone:` は別キー。互いに値を奪わない
    let doc = parser::parse(&battle_doc("battle_background_tone: off\n"));
    assert_eq!(doc.battle_background, None);
    let doc = parser::parse(&battle_doc("battle_background_dof: on\n"));
    assert_eq!(doc.battle_background, None);
    let doc = parser::parse(&battle_doc("battle_background: bg/a.webp\n"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/a.webp"));
    assert_eq!(doc.battle_background_tone, None);
    assert_eq!(doc.battle_background_dof, None);
}

#[test]
fn test_battle_background_tone_dof_in_body_are_not_parsed() {
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nbattle_background_tone: off\nbattle_background_dof: on\n";
    let doc = parser::parse(src);
    assert_eq!(doc.battle_background_tone, None);
    assert_eq!(doc.battle_background_dof, None);
}

// ---- #755: battle_log_typewriter ----

#[test]
fn test_battle_log_typewriter_on_parses() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter: \"on\"\n"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("on"));
}

#[test]
fn test_battle_log_typewriter_unset_or_empty_is_none() {
    assert_eq!(parser::parse(&battle_doc("")).battle_log_typewriter, None);
    let doc = parser::parse(&battle_doc("battle_log_typewriter: \"\"\n"));
    assert_eq!(doc.battle_log_typewriter, None);
}

// ---- #755: battle_log_typewriter の追加観点 ----

#[test]
fn test_battle_log_typewriter_unquoted_value_parses() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter: on\n"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("on"));
}

#[test]
fn test_battle_log_typewriter_missing_value_is_none() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter:\n"));
    assert_eq!(doc.battle_log_typewriter, None);
    let doc = parser::parse(&battle_doc("battle_log_typewriter:    \n"));
    assert_eq!(doc.battle_log_typewriter, None);
}

#[test]
fn test_battle_log_typewriter_surrounding_whitespace_is_trimmed() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter:    \"on\"  \n"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("on"));
}

#[test]
fn test_battle_log_typewriter_unknown_and_uppercase_pass_through_raw() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter: FOO\n"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("FOO"));
    let doc = parser::parse(&battle_doc("battle_log_typewriter: ON\n"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("ON"));
}

#[test]
fn test_battle_log_typewriter_emit_roundtrip_keeps_value() {
    let doc = parser::parse(&battle_doc("battle_log_typewriter: on\n"));
    let emitted1 = emitter::emit(&doc);
    assert!(
        emitted1.contains("battle_log_typewriter: \"on\"\n"),
        "{emitted1}"
    );
    let doc2 = parser::parse(&emitted1);
    assert_eq!(doc2.battle_log_typewriter.as_deref(), Some("on"));
    assert_eq!(emitted1, emitter::emit(&doc2));
}

#[test]
fn test_battle_log_typewriter_none_emits_no_key() {
    let doc = parser::parse(&battle_doc(""));
    let emitted = emitter::emit(&doc);
    assert!(!emitted.contains("battle_log_typewriter"), "{emitted}");
}

#[test]
fn test_battle_log_typewriter_inner_quote_is_stripped_on_emit() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_log_typewriter = Some("o\"n".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_log_typewriter: \"on\"\n"),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_log_typewriter.as_deref(), Some("on"));
}

#[test]
fn test_battle_log_typewriter_coexists_with_other_battle_fields() {
    let doc = parser::parse(&battle_doc(
        "battle_layout: side\nbattle_background: bg/cave.webp\nwindow_style: ff-blue\nbattle_background_tone: off\nbattle_background_dof: on\nbattle_log_typewriter: on\n",
    ));
    assert_eq!(doc.battle_layout.as_deref(), Some("side"));
    assert_eq!(doc.battle_background.as_deref(), Some("bg/cave.webp"));
    assert_eq!(doc.window_style.as_deref(), Some("ff-blue"));
    assert_eq!(doc.battle_background_tone.as_deref(), Some("off"));
    assert_eq!(doc.battle_background_dof.as_deref(), Some("on"));
    assert_eq!(doc.battle_log_typewriter.as_deref(), Some("on"));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_log_typewriter, doc.battle_log_typewriter);
    assert_eq!(doc2.battle_background_dof, doc.battle_background_dof);
    assert_eq!(doc2.window_style, doc.window_style);
}

#[test]
fn test_battle_log_typewriter_does_not_steal_or_leak_into_other_keys() {
    let only_tw = parser::parse(&battle_doc("battle_log_typewriter: on\n"));
    assert_eq!(only_tw.battle_background, None);
    assert_eq!(only_tw.battle_background_tone, None);
    assert_eq!(only_tw.battle_background_dof, None);
    assert_eq!(only_tw.window_style, None);
    let others = parser::parse(&battle_doc(
        "battle_background_tone: off\nbattle_background_dof: on\nwindow_style: ff-blue\n",
    ));
    assert_eq!(others.battle_log_typewriter, None);
}

#[test]
fn test_battle_log_typewriter_in_body_is_not_parsed() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nbattle_log_typewriter: on\n";
    let doc = parser::parse(input);
    assert_eq!(doc.battle_log_typewriter, None);
}

// ---- #747: battle_horizon / battle_perspective / battle_foreground / パーティ row ----

#[test]
fn test_battle_depth_keys_parse_and_round_trip() {
    let doc = parser::parse(&battle_doc(
        "battle_horizon: \"0.3\"\nbattle_perspective: 0.8\nbattle_foreground: bg/fg.png\n",
    ));
    assert_eq!(doc.battle_horizon.as_deref(), Some("0.3"));
    assert_eq!(doc.battle_perspective.as_deref(), Some("0.8"));
    assert_eq!(doc.battle_foreground.as_deref(), Some("bg/fg.png"));
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_horizon, doc.battle_horizon);
    assert_eq!(doc2.battle_perspective, doc.battle_perspective);
    assert_eq!(doc2.battle_foreground, doc.battle_foreground);
}

#[test]
fn test_battle_depth_keys_unset_or_empty_is_none() {
    let doc = parser::parse(&battle_doc("battle_horizon: \"\"\nbattle_perspective:\n"));
    assert_eq!(doc.battle_horizon, None);
    assert_eq!(doc.battle_perspective, None);
    assert_eq!(doc.battle_foreground, None);
}

#[test]
fn test_party_member_row_parses_and_round_trips() {
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n[パーティ hero]\n名前: ゆうしゃ\nHP: 20\nATK: 5\nDEF: 3\nAGI: 4\n隊列: back\n[/パーティ]\n";
    let doc = parser::parse(src);
    let row = doc
        .chapters
        .iter()
        .flat_map(|c| c.scenes.iter())
        .flat_map(|s| s.events.iter())
        .find_map(|e| match e {
            Event::PartyMember(p) => Some(p.row.clone()),
            _ => None,
        })
        .expect("PartyMember が見つかる");
    assert_eq!(row.as_deref(), Some("back"));
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("隊列: back"), "{emitted}");
}

fn party_row_of(src: &str) -> Option<String> {
    let doc = parser::parse(src);
    doc.chapters
        .iter()
        .flat_map(|c| c.scenes.iter())
        .flat_map(|s| s.events.iter())
        .find_map(|e| match e {
            Event::PartyMember(p) => Some(p.row.clone()),
            _ => None,
        })
        .expect("PartyMember が見つかる")
}

fn party_src(row_line: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n[パーティ hero]\n名前: ゆうしゃ\nHP: 20\nATK: 5\nDEF: 3\nAGI: 4\n{row_line}[/パーティ]\n"
    )
}

#[test]
fn test_battle_horizon_in_body_is_not_parsed() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nbattle_horizon: 0.3\n";
    assert_eq!(parser::parse(input).battle_horizon, None);
}

#[test]
fn test_battle_perspective_in_body_is_not_parsed() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nbattle_perspective: 0.8\n";
    assert_eq!(parser::parse(input).battle_perspective, None);
}

#[test]
fn test_battle_foreground_in_body_is_not_parsed() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\nbattle_foreground: fg.png\n";
    assert_eq!(parser::parse(input).battle_foreground, None);
}

#[test]
fn test_battle_perspective_quote_styles_are_equivalent() {
    let dq = parser::parse(&battle_doc("battle_perspective: \"0.8\"\n"));
    let bare = parser::parse(&battle_doc("battle_perspective: 0.8\n"));
    let sq = parser::parse(&battle_doc("battle_perspective: '0.8'\n"));
    assert_eq!(dq.battle_perspective.as_deref(), Some("0.8"));
    assert_eq!(bare.battle_perspective.as_deref(), Some("0.8"));
    assert_eq!(sq.battle_perspective.as_deref(), Some("0.8"));
}

#[test]
fn test_battle_horizon_quote_styles_are_equivalent() {
    for fm in [
        "battle_horizon: \"0.3\"\n",
        "battle_horizon: 0.3\n",
        "battle_horizon: '0.3'\n",
    ] {
        assert_eq!(
            parser::parse(&battle_doc(fm)).battle_horizon.as_deref(),
            Some("0.3"),
            "{fm}"
        );
    }
}

#[test]
fn test_battle_foreground_empty_is_none() {
    assert_eq!(
        parser::parse(&battle_doc("battle_foreground: \"\"\n")).battle_foreground,
        None
    );
    assert_eq!(
        parser::parse(&battle_doc("battle_foreground:\n")).battle_foreground,
        None
    );
}

#[test]
fn test_battle_foreground_japanese_path_with_spaces_round_trips() {
    let doc = parser::parse(&battle_doc("battle_foreground: \"背景/前景 草むら.png\"\n"));
    assert_eq!(
        doc.battle_foreground.as_deref(),
        Some("背景/前景 草むら.png")
    );
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(
        doc2.battle_foreground.as_deref(),
        Some("背景/前景 草むら.png")
    );
}

#[test]
fn test_battle_depth_keys_emit_quoted() {
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_horizon = Some("0.3".to_string());
    doc.battle_perspective = Some("0.8".to_string());
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("battle_horizon: \"0.3\"\n"), "{emitted}");
    assert!(
        emitted.contains("battle_perspective: \"0.8\"\n"),
        "{emitted}"
    );
}

#[test]
fn test_battle_depth_keys_not_emitted_when_unset() {
    let emitted = emitter::emit(&parser::parse(&battle_doc("")));
    assert!(!emitted.contains("battle_horizon"), "{emitted}");
    assert!(!emitted.contains("battle_perspective"), "{emitted}");
    assert!(!emitted.contains("battle_foreground"), "{emitted}");
}

#[test]
fn test_party_row_empty_value_is_none_and_not_emitted() {
    for line in ["隊列:\n", "隊列: \n", "row:\n"] {
        let src = party_src(line);
        assert_eq!(party_row_of(&src), None, "{line:?}");
        let emitted = emitter::emit(&parser::parse(&src));
        assert!(!emitted.contains("隊列"), "{line:?}: {emitted}");
    }
}

#[test]
fn test_party_row_english_key_is_passed_through() {
    assert_eq!(
        party_row_of(&party_src("row: back\n")).as_deref(),
        Some("back")
    );
}

#[test]
fn test_party_row_japanese_value_is_passed_through_raw() {
    assert_eq!(
        party_row_of(&party_src("隊列: 後衛\n")).as_deref(),
        Some("後衛")
    );
}

#[test]
fn test_party_row_unknown_value_is_passed_through_raw() {
    assert_eq!(
        party_row_of(&party_src("隊列: foo\n")).as_deref(),
        Some("foo")
    );
}

#[test]
fn test_party_row_absent_is_none() {
    assert_eq!(party_row_of(&party_src("")), None);
}

#[test]
fn test_party_row_japanese_value_round_trips() {
    let doc = parser::parse(&party_src("隊列: 後衛\n"));
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("隊列: 後衛"), "{emitted}");
    assert_eq!(party_row_of(&emitted).as_deref(), Some("後衛"));
}

#[test]
fn test_party_without_row_emit_has_no_row_line() {
    let emitted = emitter::emit(&parser::parse(&party_src("")));
    assert!(emitted.contains("[パーティ hero]"), "{emitted}");
    assert!(!emitted.contains("隊列"), "{emitted}");
}

// ---- #205: battle_atb / battle_atb_mode ----

#[test]
fn test_battle_atb_parses_and_defaults_none() {
    let doc = parser::parse(&battle_doc("battle_atb: \"on\"\nbattle_atb_mode: active\n"));
    assert_eq!(doc.battle_atb.as_deref(), Some("on"));
    assert_eq!(doc.battle_atb_mode.as_deref(), Some("active"));
    let doc = parser::parse(&battle_doc(""));
    assert_eq!(doc.battle_atb, None);
    assert_eq!(doc.battle_atb_mode, None);
    let doc = parser::parse(&battle_doc("battle_atb: \"\"\nbattle_atb_mode:\n"));
    assert_eq!(doc.battle_atb, None);
    assert_eq!(doc.battle_atb_mode, None);
}

#[test]
fn test_battle_atb_emit_roundtrip_keeps_value() {
    let doc = parser::parse(&battle_doc("battle_atb: on\nbattle_atb_mode: wait\n"));
    let emitted1 = emitter::emit(&doc);
    assert!(emitted1.contains("battle_atb: \"on\"\n"), "{emitted1}");
    assert!(
        emitted1.contains("battle_atb_mode: \"wait\"\n"),
        "{emitted1}"
    );
    let doc2 = parser::parse(&emitted1);
    assert_eq!(doc2.battle_atb.as_deref(), Some("on"));
    assert_eq!(doc2.battle_atb_mode.as_deref(), Some("wait"));
    assert_eq!(emitted1, emitter::emit(&doc2));
    let none = emitter::emit(&parser::parse(&battle_doc("")));
    assert!(!none.contains("battle_atb"), "{none}");
}

#[test]
fn test_battle_atb_value_variants_pass_through_raw() {
    // 未知値・大文字・引用符つきも生のまま透過する（正規化は frontend の責務）
    let doc = parser::parse(&battle_doc("battle_atb: 'ON'\nbattle_atb_mode: Maybe\n"));
    assert_eq!(doc.battle_atb.as_deref(), Some("ON"));
    assert_eq!(doc.battle_atb_mode.as_deref(), Some("Maybe"));
}

#[test]
fn test_battle_atb_mode_alone_does_not_set_battle_atb() {
    // battle_atb_mode: は battle_atb: の前方一致で誤って拾われない（逆も同様）
    let doc = parser::parse(&battle_doc("battle_atb_mode: active\n"));
    assert_eq!(doc.battle_atb, None);
    assert_eq!(doc.battle_atb_mode.as_deref(), Some("active"));
    let doc = parser::parse(&battle_doc("battle_atb: on\n"));
    assert_eq!(doc.battle_atb.as_deref(), Some("on"));
    assert_eq!(doc.battle_atb_mode, None);
}

#[test]
fn test_battle_atb_emit_only_set_fields() {
    let doc = parser::parse(&battle_doc("battle_atb_mode: active\n"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_atb_mode: \"active\"\n"),
        "{emitted}"
    );
    assert!(!emitted.contains("battle_atb: "), "{emitted}");
}

// ---- #204: battle_command_layout / battle_command_labels ----

#[test]
fn test_battle_command_keys_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_command_layout: cross\nbattle_command_labels: \"attack=斬る, spell=魔石\"\n",
    ));
    assert_eq!(doc.battle_command_layout.as_deref(), Some("cross"));
    assert_eq!(
        doc.battle_command_labels.as_deref(),
        Some("attack=斬る, spell=魔石")
    );
    let doc0 = parser::parse(&battle_doc(
        "battle_command_layout:\nbattle_command_labels: \"\"\n",
    ));
    assert_eq!(doc0.battle_command_layout, None);
    assert_eq!(doc0.battle_command_labels, None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_command_layout: \"cross\"\n"),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_command_layout, doc.battle_command_layout);
    assert_eq!(doc2.battle_command_labels, doc.battle_command_labels);
}

#[test]
fn test_battle_command_labels_mixed_commas_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_command_labels: \"attack=斬る，spell=魔石, item=道具\"\n",
    ));
    assert_eq!(
        doc.battle_command_labels.as_deref(),
        Some("attack=斬る，spell=魔石, item=道具")
    );
    let doc2 = parser::parse(&emitter::emit(&doc));
    assert_eq!(doc2.battle_command_labels, doc.battle_command_labels);
}

#[test]
fn test_battle_command_labels_inner_quote_is_stripped_on_emit() {
    // emit は内側の `"` を除去して往復を守る (他の battle_* と同じ流儀)。その挙動を固定する
    let mut doc = parser::parse(&battle_doc(""));
    doc.battle_command_labels = Some("attack=\"斬る\"".to_string());
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_command_labels: \"attack=斬る\"\n"),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.battle_command_labels.as_deref(), Some("attack=斬る"));
}

#[test]
fn test_battle_command_emit_only_set_fields() {
    let only_layout = parser::parse(&battle_doc("battle_command_layout: cross\n"));
    let emitted = emitter::emit(&only_layout);
    assert!(
        emitted.contains("battle_command_layout: \"cross\"\n"),
        "{emitted}"
    );
    assert!(!emitted.contains("battle_command_labels"), "{emitted}");

    let only_labels = parser::parse(&battle_doc("battle_command_labels: \"attack=斬る\"\n"));
    let emitted = emitter::emit(&only_labels);
    assert!(
        emitted.contains("battle_command_labels: \"attack=斬る\"\n"),
        "{emitted}"
    );
    assert!(!emitted.contains("battle_command_layout"), "{emitted}");
}

// ---- #873: battle_commands / パーティの「わざ」 ----

#[test]
fn test_battle_commands_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_commands: \"skill, spell, item, escape\"\n",
    ));
    assert_eq!(
        doc.battle_commands.as_deref(),
        Some("skill, spell, item, escape")
    );
    let doc0 = parser::parse(&battle_doc("battle_commands:\n"));
    assert_eq!(doc0.battle_commands, None);
    let doc_unset = parser::parse(&battle_doc("battle_command_layout: cross\n"));
    assert_eq!(doc_unset.battle_commands, None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_commands: \"skill, spell, item, escape\"\n"),
        "{emitted}"
    );
    assert_eq!(parser::parse(&emitted).battle_commands, doc.battle_commands);
    // 未指定のときは出力にキーを出さない
    assert!(!emitter::emit(&doc_unset).contains("battle_commands"));
}

#[test]
fn test_party_abilities_parse_in_order_skip_empty_and_roundtrip() {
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
わざ: sumihaki
わざ:
わざ: slash
[/パーティ]

[パーティ mage]
名前: まほうつかい
HP: 10
ATK: 2
DEF: 1
AGI: 3
[/パーティ]
"#;
    let doc = parser::parse(input);
    let events = &doc.chapters[0].scenes[0].events;
    let abilities = |i: usize| match &events[i] {
        Event::PartyMember(p) => p.abilities.clone(),
        other => panic!("PartyMember ではない: {other:?}"),
    };
    assert_eq!(
        abilities(0),
        Some(vec!["sumihaki".to_string(), "slash".to_string()])
    );
    assert_eq!(abilities(1), None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("わざ: sumihaki\nわざ: slash\n"),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.chapters[0].scenes[0].events[0], events[0]);
}

// ---- #745: battle_presentation / ポーズ（戦闘ポーズ別スプライト）----

#[test]
fn test_battle_presentation_parses_default_none_and_roundtrips() {
    let doc = parser::parse(&battle_doc("battle_presentation: ff\n"));
    assert_eq!(doc.battle_presentation.as_deref(), Some("ff"));
    assert_eq!(
        parser::parse(&battle_doc("battle_presentation:\n")).battle_presentation,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).battle_presentation, None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_presentation: \"ff\"\n"),
        "{emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).battle_presentation,
        doc.battle_presentation
    );
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("battle_presentation"));
}

#[test]
fn test_party_and_monster_poses_parse_partial_and_roundtrip() {
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n[パーティ hero]\n名前: ゆうしゃ\nHP: 20\nATK: 5\nDEF: 3\nAGI: 4\nポーズ: idle=a.png, step = b.png, bad, =x.png, hurt=\n[/パーティ]\n\n[モンスター slime]\n名前: スライム\nHP: 5\nATK: 1\nDEF: 1\nAGI: 1\nEXP: 1\nGOLD: 1\nposes: down=s-down.png\n[/モンスター]\n";
    let doc = parser::parse(src);
    let events: Vec<&Event> = doc
        .chapters
        .iter()
        .flat_map(|c| c.scenes.iter())
        .flat_map(|s| s.events.iter())
        .collect();
    let party_poses = events
        .iter()
        .find_map(|e| match e {
            Event::PartyMember(p) => Some(p.poses.clone()),
            _ => None,
        })
        .expect("PartyMember");
    let pp = party_poses.expect("poses");
    assert_eq!(pp.len(), 2, "{pp:?}");
    assert_eq!(pp.get("idle").map(String::as_str), Some("a.png"));
    assert_eq!(pp.get("step").map(String::as_str), Some("b.png"));
    let mon = events
        .iter()
        .find_map(|e| match e {
            Event::Monster(m) => Some(m.poses.clone()),
            _ => None,
        })
        .expect("Monster")
        .expect("poses");
    assert_eq!(mon.get("down").map(String::as_str), Some("s-down.png"));
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("ポーズ: idle=a.png, step=b.png\n"),
        "{emitted}"
    );
    assert!(emitted.contains("ポーズ: down=s-down.png\n"), "{emitted}");
    // ポーズ未指定なら行自体を出さない
    let none = emitter::emit(&parser::parse(&party_src("")));
    assert!(!none.contains("ポーズ"), "{none}");
}

// ---- #830: battle_transition ----

#[test]
fn test_battle_transition_parses_default_none_and_roundtrips() {
    let doc = parser::parse(&battle_doc("battle_transition: ff\n"));
    assert_eq!(doc.battle_transition.as_deref(), Some("ff"));
    assert_eq!(
        parser::parse(&battle_doc("battle_transition:\n")).battle_transition,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).battle_transition, None);
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("battle_transition: \"ff\"\n"), "{emitted}");
    assert_eq!(
        parser::parse(&emitted).battle_transition,
        doc.battle_transition
    );
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("battle_transition"));
}

// ---- #839: battle_enemy_grid / battle_enemy_window_overlap / モンスターの サイズ・倍率 ----

#[test]
fn test_battle_enemy_grid_and_window_overlap_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_enemy_grid: 6x2\nbattle_enemy_window_overlap: 0.3\n",
    ));
    // 値は検証せず生文字列で透過する（丸めは runtime）
    assert_eq!(doc.battle_enemy_grid.as_deref(), Some("6x2"));
    assert_eq!(doc.battle_enemy_window_overlap.as_deref(), Some("0.3"));
    let weird = parser::parse(&battle_doc(
        "battle_enemy_grid: \"６×２\"\nbattle_enemy_window_overlap: abc\n",
    ));
    assert_eq!(weird.battle_enemy_grid.as_deref(), Some("６×２"));
    assert_eq!(weird.battle_enemy_window_overlap.as_deref(), Some("abc"));
    let empty = parser::parse(&battle_doc(
        "battle_enemy_grid:\nbattle_enemy_window_overlap:\n",
    ));
    assert_eq!(empty.battle_enemy_grid, None);
    assert_eq!(empty.battle_enemy_window_overlap, None);
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_enemy_grid, None);
    assert_eq!(none.battle_enemy_window_overlap, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_enemy_grid: \"6x2\"\n"),
        "{emitted}"
    );
    assert!(
        emitted.contains("battle_enemy_window_overlap: \"0.3\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_enemy_grid, doc.battle_enemy_grid);
    assert_eq!(
        re.battle_enemy_window_overlap,
        doc.battle_enemy_window_overlap
    );
    let none_out = emitter::emit(&none);
    assert!(!none_out.contains("battle_enemy"), "{none_out}");
}

#[test]
fn test_battle_enemy_grid_align_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_enemy_grid: 6x2\nbattle_enemy_grid_align: center\n",
    ));
    // `battle_enemy_grid:` と前方一致で取り違えない。値は検証せず生文字列で透過する
    assert_eq!(doc.battle_enemy_grid.as_deref(), Some("6x2"));
    assert_eq!(doc.battle_enemy_grid_align.as_deref(), Some("center"));
    let weird = parser::parse(&battle_doc("battle_enemy_grid_align: \"middle\"\n"));
    assert_eq!(weird.battle_enemy_grid_align.as_deref(), Some("middle"));
    assert_eq!(weird.battle_enemy_grid, None);
    let empty = parser::parse(&battle_doc("battle_enemy_grid_align:\n"));
    assert_eq!(empty.battle_enemy_grid_align, None);
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_enemy_grid_align, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_enemy_grid_align: \"center\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_enemy_grid_align, doc.battle_enemy_grid_align);
    let none_out = emitter::emit(&none);
    assert!(!none_out.contains("battle_enemy"), "{none_out}");
}

#[test]
fn test_field_menu_use_message_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc("field_menu_use_message: off\n"));
    assert_eq!(doc.field_menu_use_message.as_deref(), Some("off"));
    // 値は検証せず生文字列で透過する。空は None
    let weird = parser::parse(&battle_doc("field_menu_use_message: \"maybe\"\n"));
    assert_eq!(weird.field_menu_use_message.as_deref(), Some("maybe"));
    let empty = parser::parse(&battle_doc("field_menu_use_message:\n"));
    assert_eq!(empty.field_menu_use_message, None);
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.field_menu_use_message, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("field_menu_use_message: \"off\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.field_menu_use_message, doc.field_menu_use_message);
    // 未指定ならキーを出さない（従来の出力と同一）
    let none_out = emitter::emit(&none);
    assert!(!none_out.contains("field_menu_use_message"), "{none_out}");
}

#[test]
fn test_field_menu_status_layout_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc("field_menu_status_layout: ff\n"));
    assert_eq!(doc.field_menu_status_layout.as_deref(), Some("ff"));
    // 値は検証せず生文字列で透過する。空は None
    let weird = parser::parse(&battle_doc("field_menu_status_layout: \"grid\"\n"));
    assert_eq!(weird.field_menu_status_layout.as_deref(), Some("grid"));
    let empty = parser::parse(&battle_doc("field_menu_status_layout:\n"));
    assert_eq!(empty.field_menu_status_layout, None);
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.field_menu_status_layout, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("field_menu_status_layout: \"ff\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.field_menu_status_layout, doc.field_menu_status_layout);
    // 未指定ならキーを出さない（従来の出力と同一）
    let none_out = emitter::emit(&none);
    assert!(!none_out.contains("field_menu_status_layout"), "{none_out}");
}

#[test]
fn test_field_menu_exp_parse_default_none_and_roundtrip() {
    let doc = parser::parse(&battle_doc("field_menu_exp: on\n"));
    assert_eq!(doc.field_menu_exp.as_deref(), Some("on"));
    // 値は検証せず生文字列で透過する。空は None
    let weird = parser::parse(&battle_doc("field_menu_exp: \"maybe\"\n"));
    assert_eq!(weird.field_menu_exp.as_deref(), Some("maybe"));
    let empty = parser::parse(&battle_doc("field_menu_exp:\n"));
    assert_eq!(empty.field_menu_exp, None);
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.field_menu_exp, None);

    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("field_menu_exp: \"on\"\n"), "{emitted}");
    let re = parser::parse(&emitted);
    assert_eq!(re.field_menu_exp, doc.field_menu_exp);
    // 未指定ならキーを出さない（従来の出力と同一）
    let none_out = emitter::emit(&none);
    assert!(!none_out.contains("field_menu_exp"), "{none_out}");
}

fn monster_with(extra_body: &str) -> name_name_parser::models::MonsterDef {
    let src = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n[モンスター m]\n名前: M\nHP: 5\n{extra_body}[/モンスター]\n"
    );
    let doc = parser::parse(&src);
    match &doc.chapters[0].scenes[0].events[0] {
        name_name_parser::models::Event::Monster(m) => m.clone(),
        other => panic!("expected Monster, got {other:?}"),
    }
}

#[test]
fn test_monster_size_and_scale_parse() {
    use name_name_parser::models::MonsterSize;
    // 未指定は None（従来どおり 1x1・倍率 1）
    let m = monster_with("");
    assert_eq!(m.size, None);
    assert_eq!(m.scale, None);
    // 書式: 別名・大小・全角
    for (line, w, h) in [
        ("サイズ: 2x1\n", 2, 1),
        ("size: 1x2\n", 1, 2),
        ("サイズ: 2X2\n", 2, 2),
        ("サイズ: 3×2\n", 3, 2),
        ("サイズ: ２ｘ１\n", 2, 1),
        ("サイズ: 1x1\n", 1, 1),
        ("サイズ: 12 x 4\n", 12, 4),
    ] {
        assert_eq!(
            monster_with(line).size,
            Some(MonsterSize { w, h }),
            "{line}"
        );
    }
    // 不正は警告して None（1x1）
    for line in [
        "サイズ: 0x1\n",
        "サイズ: 2x0\n",
        "サイズ: big\n",
        "サイズ: 2\n",
        "サイズ: -1x2\n",
        "サイズ: 1.5x2\n",
        "サイズ: 99999999999x1\n",
        "サイズ:\n",
    ] {
        assert_eq!(monster_with(line).size, None, "{line}");
    }
    // 倍率: 0.25〜1 に丸める
    assert_eq!(monster_with("倍率: 0.8\n").scale, Some(0.8));
    assert_eq!(monster_with("scale: 0.5\n").scale, Some(0.5));
    assert_eq!(monster_with("倍率: 0.1\n").scale, Some(0.25));
    assert_eq!(monster_with("倍率: 3\n").scale, Some(1.0));
    assert_eq!(monster_with("倍率: -2\n").scale, Some(0.25));
    assert_eq!(monster_with("倍率: 1\n").scale, Some(1.0));
    for line in ["倍率: abc\n", "倍率: NaN\n", "倍率: inf\n", "倍率:\n"] {
        assert_eq!(monster_with(line).scale, None, "{line}");
    }
}

#[test]
fn test_monster_size_and_scale_roundtrip() {
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n[モンスター m]\n名前: M\nHP: 5\nサイズ: 2x2\n倍率: 0.75\n[/モンスター]\n";
    let doc = parser::parse(src);
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("サイズ: 2x2\n倍率: 0.75\n"), "{emitted}");
    assert_eq!(
        parser::parse(&emitted).chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
    let plain = emitter::emit(&parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n[モンスター m]\n名前: M\nHP: 5\n[/モンスター]\n",
    ));
    assert!(
        !plain.contains("サイズ") && !plain.contains("倍率"),
        "{plain}"
    );
}

#[test]
fn test_monster_loot_lines_are_raw_strings_and_roundtrip() {
    // 戦利品 (#831): ドロップ / ぬすむ / ぬすむレア は書いた順の生文字列、ぬすむ回数は最初の 1 行だけ。検証しない・空は捨てる
    let m = monster_with(
        "ドロップ: potion 確率=25\ndrop: ether 個数=2\nドロップ:\nぬすむ: potion 確率=80\nsteal: bomb\nぬすむレア: elixir\nぬすむ回数: 無限\nstealLimit: 3\n",
    );
    assert_eq!(
        m.loot.as_ref().unwrap().drops.as_deref(),
        Some(&["potion 確率=25".to_string(), "ether 個数=2".to_string()][..])
    );
    assert_eq!(
        m.loot.as_ref().unwrap().steal.as_deref(),
        Some(&["potion 確率=80".to_string(), "bomb".to_string()][..])
    );
    assert_eq!(
        m.loot.as_ref().unwrap().steal_rare.as_deref(),
        Some(&["elixir".to_string()][..])
    );
    assert_eq!(
        m.loot.as_ref().unwrap().steal_limit.as_deref(),
        Some("無限")
    );
    // 書かない敵は全部 None（従来どおり）
    let plain = monster_with("");
    assert_eq!(plain.loot, None);
    // JSON のキー（TS 側）は stealRare / stealLimit。書かないものは出力しない
    let json = serde_json::to_value(&m).unwrap();
    assert!(json["loot"].get("stealRare").is_some());
    assert!(json["loot"].get("stealLimit").is_some());
    let json_plain = serde_json::to_value(&plain).unwrap();
    assert!(json_plain.get("loot").is_none());
    // パース → emit → 再パースで同じ内容になる
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n[モンスター m]\n名前: M\nHP: 5\nドロップ: potion 確率=25\nぬすむ: potion\nぬすむレア: elixir\nぬすむ回数: 2\n[/モンスター]\n";
    let doc = parser::parse(src);
    let doc2 = parser::parse(&name_name_parser::emitter::emit(&doc));
    assert_eq!(
        doc.chapters[0].scenes[0].events,
        doc2.chapters[0].scenes[0].events
    );
}

// ---- #941: battle_effects ----

#[test]
fn test_battle_effects_frontmatter_parses_and_roundtrips() {
    let doc = parser::parse(&battle_doc("battle_effects: \"data/effects.json\"\n"));
    assert_eq!(doc.battle_effects.as_deref(), Some("data/effects.json"));
    assert_eq!(
        parser::parse(&battle_doc("battle_effects:\n")).battle_effects,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).battle_effects, None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_effects: \"data/effects.json\"\n"),
        "{emitted}"
    );
    assert_eq!(parser::parse(&emitted).battle_effects, doc.battle_effects);
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("battle_effects"));
}

// ---- #943: field_emotions / [感情:] ----

fn emotion_events(body: &str) -> Vec<Event> {
    let src = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n{body}\n"
    );
    parser::parse(&src).chapters[0].scenes[0].events.clone()
}

#[test]
fn test_field_emotions_frontmatter_parses_and_roundtrips() {
    let doc = parser::parse(&battle_doc("field_emotions: \"data/emotions.json\"\n"));
    assert_eq!(doc.field_emotions.as_deref(), Some("data/emotions.json"));
    assert_eq!(
        parser::parse(&battle_doc("field_emotions:\n")).field_emotions,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).field_emotions, None);
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("field_emotions: \"data/emotions.json\"\n"),
        "{emitted}"
    );
    assert_eq!(parser::parse(&emitted).field_emotions, doc.field_emotions);
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("field_emotions"));
}

#[test]
fn test_emotion_directive_parses_and_roundtrips() {
    let src = "[感情: 主人公, びっくり]\n\n[感情: 花子, ？, 持続=1200]\n";
    let events = emotion_events(src);
    assert!(events.contains(&Event::Emotion {
        target: "主人公".into(),
        kind: "びっくり".into(),
        duration_ms: None,
    }));
    assert!(events.contains(&Event::Emotion {
        target: "花子".into(),
        kind: "？".into(),
        duration_ms: Some(1200),
    }));
    let doc = parser::parse(&format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n{src}"
    ));
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[感情: 主人公, びっくり]\n"), "{emitted}");
    assert!(
        emitted.contains("[感情: 花子, ？, 持続=1200]\n"),
        "{emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
}

#[test]
fn test_emotion_directive_invalid_is_not_an_event() {
    for bad in ["[感情: 主人公]", "[感情: , びっくり]", "[感情: 主人公, ]"] {
        assert!(
            !emotion_events(bad)
                .iter()
                .any(|e| matches!(e, Event::Emotion { .. })),
            "{bad}"
        );
    }
    // 持続の不正値（0・非数値）は None
    for bad in ["持続=0", "持続=abc", "持続=-5", "持続="] {
        let ev = emotion_events(&format!("[感情: 花子, ？, {bad}]"));
        assert!(
            ev.contains(&Event::Emotion {
                target: "花子".into(),
                kind: "？".into(),
                duration_ms: None,
            }),
            "{bad}"
        );
    }
}

#[test]
fn test_emotion_directive_fullwidth_separators_and_boundaries() {
    let ev = |t: &str, k: &str, d: Option<u32>| Event::Emotion {
        target: t.into(),
        kind: k.into(),
        duration_ms: d,
    };
    // 全角「，」「、」区切り
    let events = emotion_events("[感情: 花子，？，持続=1200]\n\n[感情: 主人公、びっくり]");
    assert!(events.contains(&ev("花子", "？", Some(1200))));
    assert!(events.contains(&ev("主人公", "びっくり", None)));
    // 正規化されて半角区切りで emit され、round-trip する
    let doc = parser::parse(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n[感情: 花子，？，持続=1200]\n",
    );
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("[感情: 花子, ？, 持続=1200]\n"),
        "{emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
    // u32 を超える持続は None
    assert!(emotion_events("[感情: 花子, ？, 持続=99999999999]").contains(&ev("花子", "？", None)));
    // 未知キーは無視、前後の空白は許す
    assert!(
        emotion_events("[感情: 花子, ？, 持続=1200, 余分=1]").contains(&ev(
            "花子",
            "？",
            Some(1200)
        ))
    );
    assert!(
        emotion_events("[感情: 花子, ？, 持続 = 1200]").contains(&ev("花子", "？", Some(1200)))
    );
    // 不正行は本文にもならず捨てられる
    let bad = emotion_events("[感情: 主人公]");
    assert!(
        bad.iter()
            .all(|e| !matches!(e, Event::Dialog { .. } | Event::Narration { .. })),
        "{bad:?}"
    );
}

// ---- #956: battle_motion ----

#[test]
fn test_battle_motion_parses_default_none_and_roundtrips() {
    let doc = parser::parse(&battle_doc("battle_motion: snappy\n"));
    assert_eq!(doc.battle_motion.as_deref(), Some("snappy"));
    assert_eq!(
        parser::parse(&battle_doc("battle_motion:\n")).battle_motion,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).battle_motion, None);
    // 不正値もそのまま透過する（runtime 側で default に倒す）
    assert_eq!(
        parser::parse(&battle_doc("battle_motion: bogus\n"))
            .battle_motion
            .as_deref(),
        Some("bogus")
    );
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("battle_motion: \"snappy\"\n"), "{emitted}");
    assert_eq!(parser::parse(&emitted).battle_motion, doc.battle_motion);
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("battle_motion"));
}

// ---- #954: battle_enemy_list ----

#[test]
fn test_battle_enemy_list_parses_default_none_and_roundtrips() {
    let doc = parser::parse(&battle_doc("battle_enemy_list: window\n"));
    assert_eq!(doc.battle_enemy_list.as_deref(), Some("window"));
    assert_eq!(
        parser::parse(&battle_doc("battle_enemy_list:\n")).battle_enemy_list,
        None
    );
    assert_eq!(parser::parse(&battle_doc("")).battle_enemy_list, None);
    // 不正値もそのまま透過する（runtime 側で無効に倒す）
    assert_eq!(
        parser::parse(&battle_doc("battle_enemy_list: bogus\n"))
            .battle_enemy_list
            .as_deref(),
        Some("bogus")
    );
    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_enemy_list: \"window\"\n"),
        "{emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).battle_enemy_list,
        doc.battle_enemy_list
    );
    assert!(!emitter::emit(&parser::parse(&battle_doc(""))).contains("battle_enemy_list"));
}

// ---- #946: [イベント] 内の [感情:] → EventCommand::Emotion ----

fn rpg_event_commands(body: &str) -> Vec<EventCommand> {
    let events = emotion_events(&format!("[イベント talk]\n{body}\n[/イベント]"));
    events
        .into_iter()
        .find_map(|e| match e {
            Event::RpgEvent { commands, .. } => Some(commands),
            _ => None,
        })
        .expect("rpg event")
}

#[test]
fn test_rpg_event_emotion_command_parses_in_order_and_flushes_dialog() {
    let cmds = rpg_event_commands(
        "**子**:\nあっ！\n[感情: 子, びっくり]\nなに？\n[感情: 主人公, ？, 持続=1200]\n[待機: 100]",
    );
    assert_eq!(cmds.len(), 5, "{cmds:?}");
    assert!(
        matches!(&cmds[0], EventCommand::Dialog { character: Some(c), text } if c == "子" && text == &vec!["あっ！".to_string()])
    );
    assert_eq!(
        cmds[1],
        EventCommand::Emotion {
            target: "子".into(),
            kind: "びっくり".into(),
            duration_ms: None
        }
    );
    // 感情のあとに続く台詞も同じ話者のまま（話者を保持する）
    assert!(
        matches!(&cmds[2], EventCommand::Dialog { character: Some(c), text } if c == "子" && text == &vec!["なに？".to_string()])
    );
    assert_eq!(
        cmds[3],
        EventCommand::Emotion {
            target: "主人公".into(),
            kind: "？".into(),
            duration_ms: Some(1200)
        }
    );
    assert!(matches!(&cmds[4], EventCommand::Wait { ms: 100 }));
}

#[test]
fn test_rpg_event_emotion_command_roundtrips() {
    let src = String::from(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n---\n\n## 1-1: シーン\n\n[イベント talk]\n[感情: 子, びっくり]\n[感情: 主人公, ？, 持続=1200]\n[/イベント]\n"
    );
    let doc = parser::parse(&src);
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("[感情: 子, びっくり]\n"), "{emitted}");
    assert!(
        emitted.contains("[感情: 主人公, ？, 持続=1200]\n"),
        "{emitted}"
    );
    assert_eq!(
        parser::parse(&emitted).chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
}

#[test]
fn test_rpg_event_emotion_command_invalid_is_dropped_and_duration_fullwidth() {
    for bad in ["[感情: 子]", "[感情: , びっくり]", "[感情: 子, ]"] {
        let cmds = rpg_event_commands(&format!("{bad}\n[待機: 1]"));
        assert_eq!(cmds, vec![EventCommand::Wait { ms: 1 }], "{bad}");
    }
    // 全角 ＝ と全角数字は受理する (#943 nit)。0・非数値は None
    for (kv, want) in [
        ("持続＝１２００", Some(1200)),
        ("持続 ＝ 300", Some(300)),
        ("持続=１２", Some(12)),
        ("持続＝０", None),
        ("持続＝あ", None),
    ] {
        let cmds = rpg_event_commands(&format!("[感情: 子, ？, {kv}]"));
        assert_eq!(
            cmds,
            vec![EventCommand::Emotion {
                target: "子".into(),
                kind: "？".into(),
                duration_ms: want
            }],
            "{kv}"
        );
        // シーン直下の Event::Emotion も同じ規則
        assert!(
            emotion_events(&format!("[感情: 子, ？, {kv}]")).contains(&Event::Emotion {
                target: "子".into(),
                kind: "？".into(),
                duration_ms: want
            })
        );
    }
}

#[test]
fn test_rpg_event_emotion_keeps_speaker_for_following_lines() {
    // 話者行の直後・台詞の途中・連続する感情のいずれでも、続きの台詞の話者は消えない
    let cmds = rpg_event_commands(
        "**近所の子**:\nあっ！\n[感情: 近所の子, びっくり]\nなに？\n[感情: 主人公, ？]\n[感情: 主人公, ？]\nまだ？",
    );
    let dialogs: Vec<_> = cmds
        .iter()
        .filter_map(|c| match c {
            EventCommand::Dialog { character, text } => Some((character.clone(), text.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(
        dialogs,
        vec![
            (Some("近所の子".to_string()), vec!["あっ！".to_string()]),
            (Some("近所の子".to_string()), vec!["なに？".to_string()]),
            (Some("近所の子".to_string()), vec!["まだ？".to_string()]),
        ]
    );
    // 話者行の直後に感情が来ても、その次の台詞は話者つき
    let cmds = rpg_event_commands("**子**:\n[感情: 子, ？]\nやあ");
    assert!(
        matches!(&cmds[1], EventCommand::Dialog { character: Some(c), .. } if c == "子"),
        "{cmds:?}"
    );
}

#[test]
fn test_emotion_duration_rejects_plus_sign() {
    for kv in [
        "持続=+1200",
        "持続＝＋１２００",
        "持続=1200ms",
        "持続=12 00",
    ] {
        let want = None;
        assert!(
            emotion_events(&format!("[感情: 子, ？, {kv}]")).contains(&Event::Emotion {
                target: "子".into(),
                kind: "？".into(),
                duration_ms: want
            }),
            "{kv}"
        );
        assert_eq!(
            rpg_event_commands(&format!("[感情: 子, ？, {kv}]")),
            vec![EventCommand::Emotion {
                target: "子".into(),
                kind: "？".into(),
                duration_ms: want
            }],
            "{kv}"
        );
    }
}

/// #969: 話者行の後に、話者行ではない `**太字**` 始まりの行（docs の説明文など）が来ても、
/// パーサが無限ループせず終わること。ワーカースレッドで走らせ、5 秒で戻らなければ失敗にする。
#[test]
fn test_non_speaker_bold_line_after_dialog_does_not_hang() {
    use std::sync::mpsc;
    use std::time::Duration;

    // `**F5**` 始まりの非話者行に加え、単独の `[/選択]` `[/条件]` と未閉じの `[条件: f` も、
    // 継続行の蓄積ループが進まず無限ループになりうる行（修正前は全てハング）。
    let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: s\n\n**カコ** (a, 左):\nこんにちは\n\n**F5** キーで進む。\n\n[/選択]\n\n[/条件]\n\n[条件: f\n\n続きの本文\n";
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let doc = parser::parse(input);
        let _ = tx.send(doc);
    });
    let doc = rx
        .recv_timeout(Duration::from_secs(5))
        .expect("parse が 5 秒以内に戻ること (#969 無限ループ)");
    let events = &doc.chapters[0].scenes[0].events;
    assert!(
        matches!(&events[0], Event::Dialog { text, .. } if text == &vec!["こんにちは".to_string()])
    );
    // 読み捨ては各 1 行で止まり、後続の「続きの本文」は継続 Dialog として拾われる
    assert!(
        events.iter().any(
            |e| matches!(e, Event::Dialog { text, .. } if text == &vec!["続きの本文".to_string()])
        ),
        "{events:?}"
    );
}

/// #969: 説明用 Markdown（docs/guide/controls.md 全文）が一定時間内に parse できること。
#[test]
fn test_parse_controls_guide_finishes() {
    use std::sync::mpsc;
    use std::time::Duration;

    let input = include_str!("../../docs/guide/controls.md");
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(parser::parse(input));
    });
    rx.recv_timeout(Duration::from_secs(10))
        .expect("controls.md の parse が 10 秒以内に戻ること (#969)");
}

// ---- #898: モンスターの レベル ----

#[test]
fn test_monster_level_parse_and_roundtrip() {
    assert_eq!(monster_with("").level, None);
    assert_eq!(monster_with("レベル: 25\n").level, Some(25));
    assert_eq!(monster_with("level: 5\n").level, Some(5));
    assert_eq!(monster_with("Lv: ９\n").level, Some(9));
    // 丸め・空・不正値
    assert_eq!(monster_with("レベル: 0\n").level, Some(1));
    assert_eq!(monster_with("レベル: 150\n").level, Some(99));
    assert_eq!(monster_with("レベル:\n").level, None);
    assert_eq!(monster_with("レベル: 高い\n").level, None);
    // 味方の level とは別（敵だけの項目）。往復
    let src = "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n[モンスター m]\n名前: M\nHP: 5\nレベル: 15\n[/モンスター]\n";
    let out = emitter::emit(&parser::parse(src));
    assert!(out.contains("レベル: 15\n"), "{out}");
}

// ---- #876: タグ / 変換 ----

fn master_blocks(body: &str) -> name_name_parser::models::Document {
    let src = format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"t\"\n---\n## data: マスター\n\n{body}"
    );
    parser::parse(&src)
}

#[test]
fn test_tags_and_job_conversions_parse_and_roundtrip() {
    use name_name_parser::models::Event;
    let doc = master_blocks(
        "[特技 steal1]\n名前: ぬすむ\n効果: steal\nタグ: ぬすむ, 物理\nタグ: ぬすむ, 技\n[/特技]\n\n[呪文 fire]\n名前: ファイア\nMP: 3\n効果: damage 5..9\ntags: 火\n[/呪文]\n\n[ジョブ thief]\n名前: 盗賊\n変換: ぬすむ => 回数=2\n変換: 火 => type=fire 確率=50\n変換:\n[/ジョブ]\n\n[特技 plain]\n名前: たいあたり\n効果: damage 1..2\n[/特技]\n",
    );
    let events = &doc.chapters[0].scenes[0].events;
    let skill = events
        .iter()
        .find_map(|e| match e {
            Event::Skill(s) if s.id == "steal1" => Some(s),
            _ => None,
        })
        .unwrap();
    assert_eq!(
        skill.tags.as_deref(),
        Some(&["ぬすむ".to_string(), "物理".to_string(), "技".to_string()][..])
    );
    let plain = events
        .iter()
        .find_map(|e| match e {
            Event::Skill(s) if s.id == "plain" => Some(s),
            _ => None,
        })
        .unwrap();
    assert_eq!(plain.tags, None);
    let spell = events
        .iter()
        .find_map(|e| match e {
            Event::Spell(s) => Some(s),
            _ => None,
        })
        .unwrap();
    assert_eq!(spell.tags.as_deref(), Some(&["火".to_string()][..]));
    let job = events
        .iter()
        .find_map(|e| match e {
            Event::Job(j) => Some(j),
            _ => None,
        })
        .unwrap();
    assert_eq!(
        job.conversions.as_deref(),
        Some(
            &[
                "ぬすむ => 回数=2".to_string(),
                "火 => type=fire 確率=50".to_string()
            ][..]
        )
    );
    let out = emitter::emit(&doc);
    assert!(out.contains("タグ: ぬすむ, 物理, 技\n"), "{out}");
    assert!(
        out.contains("変換: ぬすむ => 回数=2\n変換: 火 => type=fire 確率=50\n"),
        "{out}"
    );
    let again = parser::parse(&out);
    assert_eq!(
        again.chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
}

// ---- #882: 特技の 覚える ----

#[test]
fn test_skill_learns_parse_and_roundtrip() {
    use name_name_parser::models::Event;
    let doc = master_blocks(
        "[特技 breath]\n名前: ほのおのいき\n効果: damage 5..9\n覚える: flame\n[/特技]\n\n[特技 en]\n名前: x\nlearns: ice\n[/特技]\n\n[特技 plain]\n名前: たいあたり\n[/特技]\n\n[特技 empty]\n名前: e\n覚える:\n[/特技]\n",
    );
    let get = |id: &str| {
        doc.chapters[0].scenes[0]
            .events
            .iter()
            .find_map(|e| match e {
                Event::Skill(s) if s.id == id => Some(s.clone()),
                _ => None,
            })
            .unwrap()
    };
    assert_eq!(get("breath").learns.as_deref(), Some("flame"));
    assert_eq!(get("en").learns.as_deref(), Some("ice"));
    assert_eq!(get("plain").learns, None);
    assert_eq!(get("empty").learns, None);
    let out = emitter::emit(&doc);
    assert!(out.contains("覚える: flame\n"), "{out}");
    assert_eq!(
        parser::parse(&out).chapters[0].scenes[0].events,
        doc.chapters[0].scenes[0].events
    );
}

#[test]
fn test_battle_party_layout_and_grid_extent_and_overlap_bottom_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "battle_enemy_grid: 6x2\nbattle_enemy_grid_extent: wide\nbattle_enemy_window_overlap: 0.5\nbattle_enemy_window_overlap_bottom: 0.4\nbattle_party_layout: tall\n",
    ));
    // 前方一致で取り違えない（`battle_enemy_window_overlap:` と `_bottom:` は別キー）
    assert_eq!(doc.battle_enemy_grid_extent.as_deref(), Some("wide"));
    assert_eq!(doc.battle_enemy_window_overlap.as_deref(), Some("0.5"));
    assert_eq!(
        doc.battle_enemy_window_overlap_bottom.as_deref(),
        Some("0.4")
    );
    assert_eq!(doc.battle_party_layout.as_deref(), Some("tall"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_enemy_grid_extent, None);
    assert_eq!(none.battle_enemy_window_overlap_bottom, None);
    assert_eq!(none.battle_party_layout, None);
    let empty = parser::parse(&battle_doc("battle_party_layout:\n"));
    assert_eq!(empty.battle_party_layout, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_party_layout: \"tall\"\n"),
        "{emitted}"
    );
    assert!(
        emitted.contains("battle_enemy_window_overlap_bottom: \"0.4\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_enemy_grid_extent, doc.battle_enemy_grid_extent);
    assert_eq!(re.battle_party_layout, doc.battle_party_layout);
    assert_eq!(
        re.battle_enemy_window_overlap_bottom,
        doc.battle_enemy_window_overlap_bottom
    );
}

#[test]
fn test_battle_text_overflow_roundtrip() {
    let doc = parser::parse(&battle_doc("battle_text_overflow: scroll\n"));
    assert_eq!(doc.battle_text_overflow.as_deref(), Some("scroll"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_text_overflow, None);
    let empty = parser::parse(&battle_doc("battle_text_overflow:\n"));
    assert_eq!(empty.battle_text_overflow, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_text_overflow: \"scroll\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_text_overflow, doc.battle_text_overflow);
    // 未指定のときは emit しない（既定の出力を変えない）
    assert!(!emitter::emit(&none).contains("battle_text_overflow"));
}

#[test]
fn test_trace_roundtrip() {
    let doc = parser::parse(&battle_doc("trace: on\n"));
    assert_eq!(doc.trace.as_deref(), Some("on"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.trace, None);
    let empty = parser::parse(&battle_doc("trace:\n"));
    assert_eq!(empty.trace, None);

    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("trace: \"on\"\n"), "{emitted}");
    let re = parser::parse(&emitted);
    assert_eq!(re.trace, doc.trace);
    // 未指定のときは emit しない（既定の出力を変えない）
    assert!(!emitter::emit(&none).contains("trace"));
}

#[test]
fn test_battle_target_cursor_roundtrip() {
    let doc = parser::parse(&battle_doc("battle_target_cursor: ff\n"));
    assert_eq!(doc.battle_target_cursor.as_deref(), Some("ff"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_target_cursor, None);
    let empty = parser::parse(&battle_doc("battle_target_cursor:\n"));
    assert_eq!(empty.battle_target_cursor, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_target_cursor: \"ff\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_target_cursor, doc.battle_target_cursor);
    // 未指定のときは emit しない（既定の出力を変えない）
    assert!(!emitter::emit(&none).contains("battle_target_cursor"));
}

#[test]
fn test_battle_atb_switch_roundtrip() {
    let doc = parser::parse(&battle_doc("battle_atb_switch: on\n"));
    assert_eq!(doc.battle_atb_switch.as_deref(), Some("on"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_atb_switch, None);
    let empty = parser::parse(&battle_doc("battle_atb_switch:\n"));
    assert_eq!(empty.battle_atb_switch, None);

    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("battle_atb_switch: \"on\"\n"), "{emitted}");
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_atb_switch, doc.battle_atb_switch);
    // 未指定のときは emit しない（既定の出力を変えない）
    assert!(!emitter::emit(&none).contains("battle_atb_switch"));
}

#[test]
fn test_battle_weak_threshold_roundtrip() {
    let doc = parser::parse(&battle_doc("battle_weak_threshold: 0.25\n"));
    assert_eq!(doc.battle_weak_threshold.as_deref(), Some("0.25"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.battle_weak_threshold, None);
    let empty = parser::parse(&battle_doc("battle_weak_threshold:\n"));
    assert_eq!(empty.battle_weak_threshold, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("battle_weak_threshold: \"0.25\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.battle_weak_threshold, doc.battle_weak_threshold);
    // 未指定のときは emit しない（既定の出力を変えない）
    assert!(!emitter::emit(&none).contains("battle_weak_threshold"));
}

#[test]
fn test_dialog_font_size_window_height_name_style_roundtrip() {
    let doc = parser::parse(&battle_doc(
        "dialog_style: ff\ndialog_font_size: battle\ndialog_window_height: 0.36\ndialog_name_style: plate\n",
    ));
    // 前方一致で取り違えない（`dialog_style:` と `dialog_*` は別キー）
    assert_eq!(doc.dialog_style.as_deref(), Some("ff"));
    assert_eq!(doc.dialog_font_size.as_deref(), Some("battle"));
    assert_eq!(doc.dialog_window_height.as_deref(), Some("0.36"));
    assert_eq!(doc.dialog_name_style.as_deref(), Some("plate"));
    let none = parser::parse(&battle_doc(""));
    assert_eq!(none.dialog_font_size, None);
    assert_eq!(none.dialog_window_height, None);
    assert_eq!(none.dialog_name_style, None);
    let empty = parser::parse(&battle_doc("dialog_name_style:\n"));
    assert_eq!(empty.dialog_name_style, None);

    let emitted = emitter::emit(&doc);
    assert!(
        emitted.contains("dialog_font_size: \"battle\"\n"),
        "{emitted}"
    );
    assert!(
        emitted.contains("dialog_window_height: \"0.36\"\n"),
        "{emitted}"
    );
    assert!(
        emitted.contains("dialog_name_style: \"plate\"\n"),
        "{emitted}"
    );
    let re = parser::parse(&emitted);
    assert_eq!(re.dialog_font_size, doc.dialog_font_size);
    assert_eq!(re.dialog_window_height, doc.dialog_window_height);
    assert_eq!(re.dialog_name_style, doc.dialog_name_style);
    assert_eq!(re.dialog_style, doc.dialog_style);
}

// #1246: fullscreen_toggle（表示/非表示）と fullscreen_toggle_color（塗り色）は直交する別キー。
fn fullscreen_toggle_doc(extra: &str) -> String {
    format!(
        "---\nengine: name-name\nchapter: 1\ntitle: \"テスト\"\n{extra}---\n\n## 1-1: シーン\n\nナレ。\n"
    )
}

#[test]
fn test_fullscreen_toggle_false_parses() {
    let doc = parser::parse(&fullscreen_toggle_doc("fullscreen_toggle: false\n"));
    assert_eq!(doc.fullscreen_toggle, Some(false));
    assert_eq!(
        doc.fullscreen_toggle_color, None,
        "色は表示キーに引きずられない"
    );
}

#[test]
fn test_fullscreen_toggle_unspecified_and_invalid_are_none() {
    assert_eq!(
        parser::parse(&fullscreen_toggle_doc("")).fullscreen_toggle,
        None
    );
    assert_eq!(
        parser::parse(&fullscreen_toggle_doc("fullscreen_toggle: maybe\n")).fullscreen_toggle,
        None
    );
    assert_eq!(
        parser::parse(&fullscreen_toggle_doc("fullscreen_toggle:\n")).fullscreen_toggle,
        None
    );
}

#[test]
fn test_fullscreen_toggle_color_parses_independently() {
    let doc = parser::parse(&fullscreen_toggle_doc(
        "fullscreen_toggle_color: \"#112233\"\nseekbar_color: \"#b8934f\"\n",
    ));
    assert_eq!(doc.fullscreen_toggle_color, Some("#112233".to_string()));
    assert_eq!(
        doc.fullscreen_toggle, None,
        "色だけ指定しても表示状態は変わらない"
    );
    assert_eq!(doc.seekbar_color, Some("#b8934f".to_string()));
    // 空は None
    assert_eq!(
        parser::parse(&fullscreen_toggle_doc("fullscreen_toggle_color: \"\"\n"))
            .fullscreen_toggle_color,
        None
    );
}

#[test]
fn test_fullscreen_toggle_round_trip_and_omit() {
    let doc = parser::parse(&fullscreen_toggle_doc(
        "fullscreen_toggle: false\nfullscreen_toggle_color: \"#112233\"\n",
    ));
    let emitted = emitter::emit(&doc);
    assert!(emitted.contains("fullscreen_toggle: false"), "{emitted}");
    assert!(
        emitted.contains("fullscreen_toggle_color: \"#112233\""),
        "{emitted}"
    );
    let doc2 = parser::parse(&emitted);
    assert_eq!(doc2.fullscreen_toggle, Some(false));
    assert_eq!(doc2.fullscreen_toggle_color, Some("#112233".to_string()));

    let none = emitter::emit(&parser::parse(&fullscreen_toggle_doc("")));
    assert!(
        !none.contains("fullscreen_toggle"),
        "None なら emit に出ない: {none}"
    );
}

/// #1298: 表情変更の直後に別の話者の台詞があるとき、話者行を省かない。
#[test]
fn speaker_line_after_another_characters_expression_change_survives_roundtrip() {
    let input = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: t\n\n**A** → 笑顔:\n\n**B**:\nやあ\n";
    let first = parser::parse(input);
    let second = parser::parse(&emitter::emit(&first));
    assert_eq!(
        first.chapters[0].scenes[0].events,
        second.chapters[0].scenes[0].events
    );
}

/// #1298: 閉じた知らないブロックの中身は本文にしない。閉じていなければ広げない。
#[test]
fn body_of_a_closed_unknown_block_is_not_text() {
    let head = "---\nengine: name-name\nchapter: 1\ntitle: t\n---\n\n## 1-1: t\n\n";
    let texts = |body: &str| -> Vec<String> {
        parser::parse(&format!("{head}{body}")).chapters[0].scenes[0]
            .events
            .iter()
            .filter_map(|e| match e {
                Event::Narration { text, .. } => Some(text.join("/")),
                _ => None,
            })
            .collect()
    };
    assert_eq!(
        texts("[キャラ a]\n名前: A\n\nメモ\n[/キャラ]\n後\n"),
        ["後"]
    );
    assert_eq!(texts("[キャラ a]\n名前: A\n"), ["名前: A"]);
}
