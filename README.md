# Name×Name

[![CI](https://github.com/kako-jun/name-name/actions/workflows/ci.yml/badge.svg)](https://github.com/kako-jun/name-name/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

<p>
  <a href="https://nostalgic.llll-ll.com"><img src="https://api.nostalgic.llll-ll.com/visit?action=increment&id=github-1b4fe2f7&format=image&theme=github" alt="Visitors" align="middle"></a>
  <a href="https://nostalgic.llll-ll.com/yokoso"><img src="https://api.nostalgic.llll-ll.com/yokoso?action=get&id=github-1b4fe2f7&format=image" alt="Welcome" align="middle"></a>
</p>

<p>
  <a href="https://idle-agent-hub.llll-ll.com/"><img src="https://idle-agent-hub.llll-ll.com/badge/orange.webp" width="160" alt="Help me out! (idle-agent-hub)"></a>
</p>

ビジュアルノベル制作・実行ツール

Markdownで原稿を書き、PixiJSで美しいノベルゲームとして実行できます。
原稿とアセットはGitで自動管理され、PCでもスマホでも常に最新の原稿を編集できます。

## 特徴

### 📝 直感的なエディタ
- キャンバス上でドラッグ&ドロップ
- 章・シーン構造で整理
- リアルタイムプレビュー

### 🎮 美しいゲーム実行
- PixiJSによるノベルプレイヤー
- スムーズなアニメーション・演出（暗転、場面転換、立ち絵表情変更）
- BGM・SE再生（Web Audio API）
- セーブ/ロード、バックログ、シークバー
- マルチデバイス対応

### 🔄 自動バージョン管理
- 原稿の変更を自動保存（ワーキングディレクトリ）
- セーブボタンでGitコミット・プッシュ
- PC・スマホから同じ原稿を編集
- ブランチで開発版と本番版を分離

### 🎨 アセット管理
- 画像・音声・動画・アイデアをまとめて管理
- サムネイル表示と検索機能
- プレビュー機能（画像・音声・動画）
- ドラッグ&ドロップでアップロード
- セーブボタンでGitコミット

## インストール

### 必要なもの

- Node.js 20以上
- Python 3.11以上
- Rust（パーサーのビルドに必要）
- Git
- （Linuxのみ）ALSA開発パッケージ: TUI版の音声再生（rodio/cpal）が内部でALSAを使うため、`sudo apt-get install -y libasound2-dev pkg-config` が必要

### クイックスタート

```bash
# リポジトリをクローン
git clone https://github.com/kako-jun/name-name.git
cd name-name

# Docker Composeで起動（推奨）
docker compose up
```

ブラウザで以下にアクセス：
- フロントエンド: http://localhost:5173
- バックエンドAPI: http://localhost:7373

### 個別セットアップ

**パーサー（Rust → WASM）:**
```bash
cd parser
wasm-pack build --target web
```

コミット済み wasm の再現性のため、ビルド条件は rustc 1.97.1（リポ直下の `rust-toolchain.toml` が正本）・wasm-pack 0.14.0 に揃えます。wasm は OS/アーキテクチャで byte 一致しないため CI では byte 再現検査をせず（rustc の版だけは wasm に埋まるハッシュで検査）、生成した OS を問わず frontend のテストで検証します。

**フロントエンド:**
```bash
cd frontend
npm install
npm run dev
```

**バックエンド:**
```bash
cd backend
uv venv
uv sync
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 7373
```

## 使い方

### 1. ゲームプロジェクトの作成

**新規作成:**
```bash
curl -X POST http://localhost:7373/api/projects/init \
  -H "Content-Type: application/json" \
  -d '{"name": "my-game"}'
```

**既存プロジェクトをクローン:**
```bash
curl -X POST http://localhost:7373/api/projects/clone \
  -H "Content-Type: application/json" \
  -d '{
    "name": "my-game",
    "repo_url": "https://github.com/user/my-game.git"
  }'
```

### 2. 原稿の編集

フロントエンドのエディタを開いて、キャンバス上で編集：
1. プロジェクトを選択
2. シーンを作成
3. ダイアログ（台詞）を入力
4. 保存（自動的にGitコミット）

### 3. ゲームの実行

「プレイモード」に切り替えて、作成したゲームを実行・確認できます。

#### 多言語（`?lang=`）

脚本は言語ごとの置き場所（`worker/src/projects.ts` の `scriptsDirs`。例 `content/scripts/ja/`・`content/scripts/en/`）に置きます。
プレイ URL に `?lang=en` を付けるとその言語の脚本で再生します（例 `/play/<game>?lang=en`）。未指定は `fallbackLang`（現状は `ja`）。
訳が無い脚本は、同じ相対パスの `fallbackLang` のファイルで代替されます。シーン ID は言語間で同じにしてください（`?scene=` と併用できます）。
**name-name 自身の画面文言（タイトルのボタン・設定パネル・操作ボタン・セーブ通知・エラー等）も同じ言語に切り替わります**（辞書は `frontend/src/i18n/`。現在 `ja`・`en`）。言語は「実際に読み込んだエントリ脚本の言語」で決まるため、英語脚本が無く日本語で代替されたときは画面も日本語です。
詳細は [ADR 0004](docs/adr/0004-multilang-script-dirs.md)・[architecture.md](docs/architecture.md) の「多言語の脚本」。

### 4. 操作方法

#### GUI版

| 操作 | 動作 |
|---|---|
| Space / Enter / → | 次のテキストへ |
| ← | 前のテキストへ |
| S | セーブメニュー |
| L | ロードメニュー |
| B | バックログ表示/非表示 |
| Escape | オーバーレイを閉じる |
| クリック/タップ | 次のテキストへ |
| シークバー | クリックで任意位置にジャンプ |

#### TUI版（`name-name-tui`）

| 操作 | 動作 |
|---|---|
| Space / Enter | 次のテキストへ（選択肢表示中は確定、オーバーレイ表示中は閉じる） |
| ↑ / ↓ | 選択肢のカーソル移動（バックログ表示中はスクロール、設定画面表示中はフォーカス行の値を調整） |
| ← / → | 設定画面表示中のみ: フォーカス行の切り替え（テキスト速度/BGM音量/SE音量/ボイス音量） |
| a / A | オートモード（自動ページ送り）切り替え |
| s / S | スキップモード（既読テキスト早送り）切り替え |
| b / B | バックログ表示/非表示（表示中は↑/↓でスクロール） |
| c / C | 設定画面の表示/非表示（表示中は←/→で項目切替、↑/↓でテキスト速度またはBGM/SE/ボイス音量を調整） |
| q / Escape | 終了（オーバーレイ表示中は閉じる） |

※ GUI版とTUI版で`S`キーの意味が異なる（GUI: セーブメニュー / TUI: スキップモード）。`B`（バックログ）はGUI/TUI共通。

### 5. アセットの追加

フロントエンドのアセット管理画面から：
1. プロジェクトを開く
2. 右上の「アセット」ボタンをクリック
3. タブ（画像・音声・動画・アイデア）を選択
4. 検索で既存アセットを絞り込み
5. 画面下部のアップロード領域にドラッグ&ドロップ
6. セーブボタンでコミット・プッシュ

## Markdown v0.1 フォーマット

原稿はMarkdownの拡張形式で記述します。

```markdown
---
engine: name-name
chapter: 1
title: "出会い"
default_bgm: amehure.ogg
---

## 1-1: 教室の朝

[背景: radius/BG_COMMON_GRAD_3.png]
[BGM: amehure.ogg]
[暗転解除]

**主人公** (suppin_1, 左):
今日も平和な一日が始まる。

**ヒロイン** (smile_1, 右):
おはよう！
```

詳しい構文は [docs/spec/markdown-v0.1.md](./docs/spec/markdown-v0.1.md) を参照してください。

## プロジェクト構造

```
my-game/                # ゲームプロジェクト（別リポジトリ）
├── .git/
├── .gitignore
├── .name-name.json    # ローカル設定（gitignore対象）
├── chapters/
│   └── all.md         # 原稿（Markdown形式）
└── assets/
    ├── images/        # 画像ファイル
    ├── sounds/        # 音声ファイル
    ├── movies/        # 動画ファイル
    └── ideas/         # アイデアファイル（テキスト等）
```

## 技術スタック

### フロントエンド
- React 18 + TypeScript
- Vite 6
- Tailwind CSS 4
- PixiJS（ノベルプレイヤー）

### パーサー
- Rust（wasm-bindgen, tsify-next）
- Markdown → Event[] の双方向変換

### TUI版
- Rust（ratatui, crossterm）
- parserクレートをネイティブに流用（WASM経由ではない）

### バックエンド
- FastAPI (Python)
- GitPython
- Pydantic

### インフラ
- Docker Compose
- Cloudflare Pages（フロント） + Cloudflare Workers（API） + GitHub REST API（永続化）
- ※ 旧計画の GCP デプロイは破棄。詳細は [docs/adr/0001-hosting-architecture.md](./docs/adr/0001-hosting-architecture.md)

## ドキュメント

- [docs/adr/0001-hosting-architecture.md](./docs/adr/0001-hosting-architecture.md) - **ホスティングアーキテクチャ ADR（2026-05-08 確定）**
- [docs/deployment.md](./docs/deployment.md) - **CF Pages + CF Worker デプロイ手順**
- [docs/spec/markdown-v0.1.md](./docs/spec/markdown-v0.1.md) - Markdown v0.1 構文仕様
- [docs/architecture.md](./docs/architecture.md) - アーキテクチャ設計書（旧 FastAPI 前提、`worker/` 移行完了後に書き直し予定）
- [docs/guide/controls.md](./docs/guide/controls.md) - 操作ガイド
- [docs/guide/script-parity.md](./docs/guide/script-parity.md) - 言語別脚本の構造検査
- [CLAUDE.md](./CLAUDE.md) - 開発ガイド（Claude Code用）
- [worker/README.md](./worker/README.md) - **CF Worker バックエンド（新方針、#106）**

## コントリビューション

Issue とプルリクエストを歓迎します。コントリビューションは MIT License の下で提供されます。

## 作者

kako-jun

- https://llll-ll.com
- https://github.com/kako-jun

## ライセンス

[MIT](LICENSE)

第三者の素材（コード・フォント・画像・データ）には、それぞれのライセンスが適用されます。
