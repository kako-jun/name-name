# ADR 0004: 脚本は言語ごとの置き場所に置き、全言語を対等に扱う

- 起票日: 2026-12-17
- ステータス: Accepted（2026-12-17。worker/frontend 対応は本 ADR の PR A。name-name 自身の UI 文言の辞書化は PR B、各リポの脚本の移動は別 PR）
- 関連 Issue: #1247

## Context（背景）

name-name は「ハード」で、脚本は各ゲームリポの `.md` に置く。これまでは日本語 1 言語前提で、プロジェクトごとに
`scriptsDir`（脚本の置き場所）を 1 つだけ持つか、未指定ならリポ直下の `.md` を列挙していた。
英語など別言語の脚本を同じプロジェクトで出したいが、次の制約があった。

- 置き場所が 1 つしか宣言できない
- 列挙の上限（500 本）が置き場所単位で、`name.ja.md` のような隣置きだと 370 本 × 言語数で上限を超える
- 日本語の置き場所を既存のまま残して英語だけ別名にすると、日本語が特別扱いになる（kako-jun 指摘）

## Decision（決定）

1. **置き場所を言語ごとに宣言する**。`Project.scriptsDirs: Record<lang, dir>`（例 `{ ja: "content/scripts/ja", en: "content/scripts/en" }`）と
   `Project.fallbackLang`。脚本を持つ全プロジェクトが必須で宣言する。`scriptsDir` とリポ直下 `.md` の列挙経路は**削除**し、後方互換は持たない
2. **言語ごとの置き場所の中は従来どおり**「直下＋サブディレクトリ 1 段」。上限 500 は**言語ごと**に数える
3. **`?lang=<lang>` で選ぶ**。未指定・未宣言の言語は `fallbackLang`。ブラウザ言語の自動判定は入れない
4. **訳が無い脚本は `fallbackLang` の同じ相対パス（`relPath`）で代替**する。同じ `relPath` は 1 本にマージ（選んだ言語が勝つ）。
   各 `ScriptInfo.lang` に実際の言語を入れる
5. **シーン ID は言語間で同一**。`?scene=`・confinement・ジャンプ・栞・既読は言語によらず不変。並びは `relPath` で決める
6. キャッシュキー（`scripts:<owner>/<repo>:<ref>:<lang>`）に言語を含め、`.md` の PUT は宣言された全言語分を無効化する

## Consequences（結果）

- 列挙の仕組み・上限・サブディレクトリ規則がそのまま使え、シーン ID が不変なので再生側（`PlayerScreen` の遅延ロード・confinement）は変更不要
- 部分訳で公開でき、未訳は 2 つのディレクトリの差分で出せる
- **移行コスト**: worker は GitHub 上の各リポの `main` を実行時に読むため、各リポの脚本を `<置き場所>/ja/` へ移す PR と
  worker のデプロイは**同じ窓で連続して**行う（間は該当プロジェクトが開けない）。入口の sit-by-me は最後に
- **本文 peek の廃止による挙動差**: 旧「リポ直下」経路だけが frontmatter（`engine: name-name`・`hidden`・`title`）を読んでいた。
  以後は全プロジェクトが listing のみ（`title=null`, `hidden=false`）。リポ直下の非脚本 `.md`（README 以外）が置き場所に混ざると
  再生対象に入るため、置き場所には脚本だけを置く
- 編集（`/edit/<game>?lang=en`）で `fallbackLang` 代替の脚本を開いて保存すると、書き込み先は代替元のパス（`fallbackLang` 側）になる
- 不採用: `name.ja.md` 流の隣置き（上限超過・列挙に他言語が混ざる）、日本語を既存パスのままにして英語だけ別フォルダ（日本語の特別扱い）
