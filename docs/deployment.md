# デプロイ手順

> **対象 Issue**: #111
> **アーキテクチャ**: ADR `docs/adr/0001-hosting-architecture.md`

name-name は **CF Pages（フロント）+ CF Worker（API）+ GitHub REST API（永続化）** で公開する。

```
ブラウザ
  ↓
name-name.llll-ll.com   ← CF Pages（静的フロント、本ドキュメント）
  ↓ fetch
name-name-api.kako-jun.workers.dev   ← CF Worker（octokit プロキシ）
  ↓ GitHub REST API
github.com/kako-jun/<game>
```

## 1. CF Worker のデプロイ（先にこちら）

### 前提

- `worker/wrangler.toml` が設定済み
- Cloudflare アカウントで `wrangler login` 完了

### Secret 設定（初回のみ）

```bash
cd worker

# GitHub Fine-grained PAT（kako-jun のリポへの contents read/write 権限）
wrangler secret put GITHUB_TOKEN

# DEV_AUTH_TOKEN は本番不要（#110 で本実装に置き換える前のローカル開発用）
# 本番デプロイ時は設定しない、または空にする
```

### デプロイ

```bash
cd worker
npm install
npx wrangler deploy
```

成功すると `name-name-api.kako-jun.workers.dev` に publish される。

### 動作確認

```bash
curl https://name-name-api.kako-jun.workers.dev/api/projects
# → プロジェクト一覧が JSON で返る（正本は worker/src/projects.ts の固定配列。並びもその順で、先頭は sit-by-me）
```

## 2. CF Pages のデプロイ（フロント）

### CF Pages プロジェクト作成（初回のみ）

Cloudflare ダッシュボード → Workers & Pages → Create application → Pages → Connect to Git で `kako-jun/name-name` を接続。

### Build settings

| 項目 | 値 |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `cd frontend && npm ci && npm run build` |
| Build output directory | `frontend/dist` |
| Root directory | `/`（プロジェクトルート） |
| Node version | `20` |

WASM (`parser/pkg/`) はリポにコミット済（`parser/pkg/.gitignore` で `*` だが `git add -f` 済み）なので、CF Pages 側で `wasm-pack` を回す必要はない。

再生成時のビルド条件は rustc 1.97.1（リポ直下の `rust-toolchain.toml` が正本）・wasm-pack 0.14.0。wasm は OS/アーキテクチャで byte 一致しないため CI では byte 再現検査をしない（rustc の版だけは wasm に埋まる `/rustc/<hash>` で検査する）。生成した OS を問わず frontend のテストで検証する。

### Environment variables

| 変数 | 値 |
|---|---|
| `VITE_API_URL` | `https://name-name-api.kako-jun.workers.dev` |

CF Pages のダッシュボードで Production / Preview それぞれに設定。

### Custom domain

`name-name.llll-ll.com` を CF Pages に紐付ける:

1. CF Pages の `Custom domains` タブで `name-name.llll-ll.com` を追加
2. CF DNS に CNAME レコード（CF が自動生成）を追加（`llll-ll.com` 自体が CF 管理下なら自動）

### ゲーム専用サブドメイン

各ゲームを `<game>.llll-ll.com` で直接公開できる（`name-name.llll-ll.com/play/<game>` のショートカット）:

1. CF Pages の `Custom domains` で `ogurasia.llll-ll.com` (例) を追加
2. DNS が反映されると、そのサブドメインからどの path を叩いても `frontend/src/App.tsx` の `detectGameSubdomain()` が判定して `PlayerScreen` を直接マウントする
3. URL バーは `ogurasia.llll-ll.com` のまま（ブランディング用）
4. `name-name` / `www` / `admin` は予約語で、ゲーム名としては扱わない (`RESERVED_HOSTS` 参照)

### 存在しないファイルとチャンクの読み込み失敗 (#1302)

- 直下に `404.html` が無いので、Pages は無いパスへ `index.html` を 200 で返す（SPA。`/play/<game>` はこれで動く）
- `/assets/` だけは `frontend/public/assets/404.html` により 404 になる。**直下に `404.html` を置かない**（SPA が壊れる）
- `/assets/` の script / modulepreload / CSS や動的 import を読み込めなかったページは、`/assets/` をキャッシュを飛ばして取り直してから読み直す。同じパス＋検索文字列では 5 分以内に繰り返さない。オフラインでは何もしない（`frontend/src/utils/chunkRecovery.ts`。`vite.config.ts` が HTML にインラインで埋め込む）
- 復帰できない場合: `sessionStorage` がブロックされた iframe 埋め込み（ループを避けるため何もしない）。Safari はエラー文に失敗した URL が入らないので、取り直せるのはページ内のタグと読み込み記録にある URL だけ。CSS の URL に HTML が 200 で返った過去の誤応答は、Chromium では読み込みエラーにならず検知できない（ブラウザのキャッシュが切れるまで残る）

### デプロイ

`main` ブランチへの push で自動デプロイ。CI 完了後、約 1〜2 分で反映。

### 動作確認

| URL | 期待 |
|---|---|
| `https://name-name.llll-ll.com/` | ジャンプ風タイトル画面（ゲーム選択） |
| `https://name-name.llll-ll.com/play/friday-1930` | friday-1930 のノベル+RPGレイキャストが再生 |
| `https://name-name.llll-ll.com/edit/friday-1930` | 編集画面（#110 の認証実装後はログイン必須） |
| `https://name-name.llll-ll.com/admin` | 旧プロジェクト管理画面 |

## 3. CORS 確認

Worker の `wrangler.toml` の `ALLOWED_ORIGIN` が `https://name-name.llll-ll.com` になっていること:

```toml
[vars]
ALLOWED_ORIGIN = "https://name-name.llll-ll.com"
DEFAULT_OWNER = "kako-jun"
```

dev 環境では `npm run dev` （`worker/scripts/dev.mjs` 経由）が起動時に `GITHUB_API_BASE` を立てるため、Worker は `localhost` / `127.x` / `10.x` / `172.16-31.x` / `192.168.x` の dev origin を自動で CORS 許可する。production の `ALLOWED_ORIGIN` 値はそのままで良く、CF Worker 本番では `GITHUB_API_BASE` 未設定なので dev origin は通らない。

## 4. ローカル開発（dev）

```bash
cd worker && npm install && npm run dev -- --ip 0.0.0.0   # → http://localhost:8787
cd frontend && VITE_API_URL=http://<host>:8787 npm run dev -- --host  # → http://localhost:7374
```

`worker/scripts/dev.mjs` が wrangler を spawn する際の振る舞い:

- ルーティングは Hono (`hono` + `hono/cors`) で構成
- shell に `HTTPS_PROXY` / `HTTP_PROXY` が入っていれば、host 側 Node の `scripts/github-proxy.mjs` を `127.0.0.1:9091` に立て、Worker には `--var GITHUB_API_BASE=http://127.0.0.1:9091` を渡す。Worker は plain fetch でこの中継を叩くため、workerd 内に proxy/undici を埋め込む必要がない
- wrangler CLI 自身の env からは proxy を消す。`HTTPS_PROXY` が見えていると wrangler は内部の loopback 接続まで proxy しようとして全リクエストが 500 "Connection error" になる
- proxy 値そのものはコード・wrangler.toml にも書かない
- SIGINT / SIGTERM で子プロセス群 (github-proxy / local-fs-proxy / wrangler / workerd) をプロセスグループごとまとめて落とす

### ローカル fs モード（push 前のシナリオ確認用）

シナリオを毎回 push してから `/play/<game>` で確認するのは効率が悪いので、Worker が GitHub の代わりに **ローカル作業ツリー** を読み書きするモードを用意した。

```bash
# 例: ogurasia / friday-1930 / skirts-colour / gymnasia をローカルクローンから読む
LOCAL_REPOS_BASE=~/repos/2025:~/repos/private \
  npm run dev -- --local --ip 0.0.0.0
```

- `--local` (or `NAME_NAME_LOCAL=1`) で local-fs-proxy.mjs (`127.0.0.1:9092`) が立つ
- Worker は `GITHUB_API_BASE` 経由でこの中継を叩くため Worker 側コードは変更不要
- `/edit/<game>` で保存 → ローカル作業ツリーに即書き込み（git commit/push は kako-jun が手動）
- `/play/<game>` も同じローカルツリーから読む
- 動作 OK なら `git push` で本番反映、production CF Worker は GitHub から読む（経路は変わらない）
- proxy モードと local-fs モードは排他、`--local` が優先
- リポ直下の一覧（`GET /repos/:o/:r/contents/`、パスなし）にも対応（#1135）。GitHub の挙動に合わせた汎用エミュレーションで、脚本の列挙自体はもう使わない（#1247 で `scriptsDirs` のみになった）
- 脚本置き場所（`scriptsDirs`）を持つプロジェクト（theo-hayami 等）は `git/trees` エミュレーションにも対応済み（#371）。`/play/<game>` `/edit/<game>` のファイル一覧取得もローカルツリーから正しく返る

## 4. トラブルシューティング

### CF Pages のビルドが落ちる

- `parser/pkg/*.wasm` がコミットされているか確認（`git ls-files parser/pkg/`）
- `node_modules/.bin/tsc` が見つからない場合は `npm ci` のキャッシュをクリア

### `/play/<game>` で「ゲームデータが見つかりません」

- Worker の `GITHUB_TOKEN` が設定されているか
- `wrangler tail` でリクエストログを観察
- 対象ゲームリポの `main` ブランチの脚本置き場所（`worker/src/projects.ts` の `scriptsDirs`。例 `content/scripts/ja/`）に `script.md` が存在するか

### `/edit/<game>` で 401 / 403

- #110 の認証実装後はログインが必須。CF Access の設定を確認
- 暫定（#110 未実装期間）は `localStorage.setItem('dev_auth_token', '<DEV_AUTH_TOKEN>')` で開発トークンをセット

### CORS エラー

- Worker `ALLOWED_ORIGIN` と CF Pages のドメインが一致しているか
- preview デプロイ（PR ごとの一時 URL）は別 origin になるので CORS から漏れる。preview を使うなら `ALLOWED_ORIGINS` 配列化が要る（フォローアップ Issue 候補）

## 5. ロールバック

- CF Pages: ダッシュボードの `Deployments` から過去ビルドを `Rollback`
- CF Worker: `wrangler rollback` で直前バージョンに戻す

---

## 関連 Issue

- #105 ホスティング ADR
- #106 Worker 新設（マージ済）
- #107 frontend API 切替（マージ済）
- #108 ルーティング (`/play` `/edit`)（マージ済）
- #109 ジャンプ風トップ（マージ済）
- #110 CF Access or GitHub OAuth 認証（暫定 read-only 運用で保留）
- #111 CF Pages デプロイ（完了、`https://name-name.llll-ll.com`）
- #112 旧 backend 削除（本 PR で完了）
