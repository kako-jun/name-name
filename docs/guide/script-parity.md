# 言語別脚本の構造検査

`node scripts/check-script-parity.mjs <ja-dir> <en-dir>` は、同じ相対パスにある日本語と英語の脚本を Rust/WASM パーサーで読み、制御構造を比較する。英語のファイルが無ければ日本語への fallback を許可し、英語側だけの孤立ファイルは拒否する。`README.md` と `data.md` は脚本ではないため対象外。

比較するのは章番号・順序・既定 BGM、シーン ID・順序・表示モード、制御イベントの種類・引数・順序、選択肢の個数・順序・ジャンプ先・条件。日本語ファイルは対応する英語ファイルが無くても解析し、空またはシーンを持たない文書を拒否する。シーン題名、選択肢ラベル、会話と地の文の文数・分割は訳文に合わせて変えてよい。`[イベント]` 内の会話・地の文も同じ扱いにし、待機・場面移動など制御コマンドの順序と引数は比較する。本文に付く明示的な声・表示指定は比較する。

キャラの表示名は話者名と同じ性質のラベルとして扱い、構造比較の対象から外す。対象は会話の話者名に加え、`[登場:]`（Enter）・`[退場:]`（Exit）・表情変更（ExpressionChange）の `character` と、`[アニメ:]`（Animate）・`[スポットライト:]`（Spotlight）・`[感情:]`（Emotion）の `target` である。表示名以外の舞台指定は従来どおり比較する: 登場の expression / position / fit / enter_direction / depth、退場の fade_ms / exit_direction、表情変更の expression、アニメの移動量・回転・拡縮・所要時間・イージング、スポットライトの color / radius、感情の kind / duration_ms が異なれば不一致になる。`[イベント]`（RpgEvent）内にネストした `[感情:]` コマンドの対象名も同じ扱いで外す。

## 作品側の運用: キャラ名を訳すとき

キャラ名はランタイムでは名前文字列をキーとして管理され、登場・退場・表情変更・話者名、アニメ・スポットライト・感情の対象名と、入口脚本（エントリ）の frontmatter の `protagonist` が一致していないと、立ち絵と話者が別キャラとして扱われたり、役割配置（左/右）が壊れたりする。parity 検査が表示名を比較しないのは「訳してよい」という意味であり、「混ぜてよい」という意味ではない。

そのため、ある言語でキャラ名を訳名へ切り替えるときは、その言語の全脚本（登場・退場・表情変更・話者名、アニメ・スポットライト・感情の対象名）と入口脚本の `protagonist` を、同じバッチで一斉に揃えること。一部の脚本だけ先に訳名へ変えるなど、中途半端に混ぜた状態で公開しない。

各作品リポの PR でも検査するには、次の caller workflow を `.github/workflows/script-parity.yml` に置く。`scripts_root` は作品ごとの言語ディレクトリの親を指定する（`scripts`、`content/scripts`、`docs/scripts/drafts`、`play`）。name-name 自身の CI はチェッカーの単体 fixture だけを検査するため、作品リポに caller を置く必要がある。

```yaml
name: Script parity
on:
  pull_request:
  push:
    branches: [main]
jobs:
  check:
    uses: kako-jun/name-name/.github/workflows/script-parity.yml@main
    with:
      scripts_root: scripts
```

この検査は `data.md` のマスター定義や、別言語間で訳語が同等かどうかは判断しない。
