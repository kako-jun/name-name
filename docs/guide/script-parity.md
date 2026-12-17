# 言語別脚本の構造検査

`node scripts/check-script-parity.mjs <ja-dir> <en-dir>` は、同じ相対パスにある日本語と英語の脚本を Rust/WASM パーサーで読み、制御構造を比較する。英語のファイルが無ければ日本語への fallback を許可し、英語側だけの孤立ファイルは拒否する。`README.md` と `data.md` は脚本ではないため対象外。

比較するのは章番号・順序・既定 BGM、シーン ID・順序・表示モード、制御イベントの種類・引数・順序、選択肢の個数・順序・ジャンプ先・条件。日本語ファイルは対応する英語ファイルが無くても解析し、空またはシーンを持たない文書を拒否する。シーン題名、選択肢ラベル、会話と地の文の文数・分割は訳文に合わせて変えてよい。`[イベント]` 内の会話・地の文も同じ扱いにし、待機・場面移動など制御コマンドの順序と引数は比較する。本文に付く明示的な声・表示指定は比較する。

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
