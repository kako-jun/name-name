# デバッグガイド（決定論的デバッグ API）

Name×Name のノベルプレイヤーは、**任意のシーン・状態を URL 1 本／コード 1 行で再現**できる。
「フェードの途中」「タイプライタ表示中」のような演出の中間状態を持たない設計（[ADR 0002](../adr/0002-deterministic-state-and-debuggability.md)）なので、`sceneId` + フラグ + インデックスだけで局面が一意に決まる。バグ報告の再現・特定シーンの作業に使う。

エディタ／プレイヤーの基本操作は [操作ガイド](./controls.md)・[エディタガイド](./editor.md) を参照。

> **`?scene=` との違い**: このページで扱う `debug_scene` 系クエリは production ビルドでも常時
> 有効なデバッグ起点（#652）。sceneId 単体のみ指定できる production 向けの特定シーン直接
> ディープリンクは `?scene=<sceneId>`（#386）で、別系統・別パーサ（`sceneQuery.ts`）。
> `?scene=` は対象ファイル自身に confinement（在圏）されて hub 等の圏外へは「終劇」扱いになるが、
> `debug_scene` は confinement なしで任意のシーンへ遷移できる（1ルートが複数ファイルに分割された
> 構成の実機デバッグ用）。詳細は [`docs/architecture.md`](../architecture.md) の「production 向け
> シーン直接ディープリンク `?scene=`」セクションと
> [ADR 0002](../adr/0002-deterministic-state-and-debuggability.md) を参照。
>
> **隠蔽についての設計方針（#652）**: `debug_scene` 系クエリは有効化条件・認証を持たない。
> 「知らなければ踏まない URL パラメータ」自体が十分な隠蔽であるという kako-jun確定の判断による
> （過剰な設計を避ける）。

## URL クエリで起点を指定する（production ビルドでも常時有効）

`NovelPlayer` のマウント時の初期入場で解決される（`NovelPlayer.tsx`。#734 PR2 以降は `loadScenes`/`loadEvents` で文書を読み込んだ後の入場として動く）。#652 以前は
`import.meta.env.DEV` ガード付きで dev ビルド限定だったが、gymnasia のような1ルートが複数
ファイルに分割された構成の実機デバッグのため production ビルドでも常時有効化した。

開発サーバー（`npm run dev`）に限らず、本番デプロイ先の URL にも以下のクエリを付けられる。

`debug_scene`/`debug_script` を指定した起動はタイトル画面を出さず、指定した局面から直接開始する
（`PlayerScreen.tsx` の `hasDebugStart` 判定、#656）。

`debug_scene` が指すシーンがエントリ `script.md` に無く、脚本置き場所（`scriptsDirs`）配下のサブ MD にある場合も
動作する（#726）。`NovelPlayer` の初期入場が `startFrom` で入場し、その中でサブ MD を遅延ロード
（`missingSceneResolver`）して解決する（`PlayerScreen` は `debug_scene` を事前解決しない、#734）。
`debug_scene` は confinement なしで入場する。`debug_script` を指定した場合も、`?scene=` と併用したときの confinement は外れる（リプレイの選択肢が別ファイルへ移っても終劇にならない、#729）。`?scene=` と併用しても、`debug_scene` に入場できれば
confinement は外れる（後勝ち。別ファイルの `debug_scene` 内の選択肢ジャンプが終劇にならない）。
入場できなかった場合（存在しない ID）は `?scene=` の入場に進み、その confinement が保たれる。
`?scene=` も無ければエントリ先頭から開始し、デバッグ HUD に
`debug_scene: <id> → not found (fallback to entry)` と表示する（`?scene=` が解決済みなら
`not found (ignored)`）。デバッグ指定がある起動では、クイックセーブの自動ロードは行わない。

| クエリ | 意味 | 例 |
|---|---|---|
| `debug_scene` | 開始シーン ID（confinement なし。ファイル境界を無視して直接遷移） | `?debug_scene=1-2` |
| `debug_flags` | 開始時に立てるフラグ（`key:val` をカンマ区切り）。その訪問の `[条件:]` を入場時に評価する flags（入場時 flags）にもなる（#799）。ブロック内で `[フラグ:]` が同じフラグを変えても、入場済みのブロックの残りは流れる | `&debug_flags=saw_characters:true,gold:100` |
| `debug_eventIndex` | 開始イベント index（省略時 0）。`[ジャンプ:]` を指すと、そこから遷移を再予約して先へ進む（遷移先不在なら警告して停止、#733） | `&debug_eventIndex=3` |
| `debug_textIndex` | 開始テキスト index（省略時 0） | `&debug_textIndex=2` |
| `debug_script` | クリック操作列を自動再生（カンマ区切り） | `?debug_script=advance,advance,choice:2-1` |
| `debug_unlock_all` | `1` で全選択肢の `[条件: flag]` ロックを強制解放（#652） | `?debug_unlock_all=1` |

### 全ルート強制解放（`debug_unlock_all`）

`?debug_unlock_all=1` を付けると、選択肢の `[条件: flag]` ロック判定（`NovelRenderer.ts` の
Choice 分岐）が `option.condition` を一切見ずに全選択肢を選択可能にする。個別のフラグを
`debug_flags=route01_cleared:true,route02_cleared:true,...` のように積んでも同じ効果を得られる
ケースもあるが、どのフラグが必要かを事前に把握せずに全ルートを一括解放できるため、gymnasia の
ような未知/大量のルートフラグを扱う実機デバッグではこちらの方が使い勝手が良い。
`debug_scene`/`debug_flags`/`debug_script` とは独立して評価されるため、通常のハブ経由フロー
（`debug_scene` を使わない起動）でも併用できる。

```
# ハブから通常起動しつつ、以降出会う全選択肢のロックを解除する
http://localhost:5173/play/<id>?debug_unlock_all=1
```

### フラグ値の型推論（`debug_flags`）

`debug_flags` の各値は文字列から自動で型付けされる（`debugQuery.ts` の `toFlagValue`）。

- `true` / `false` → 真偽値（Bool）
- 数値文字列（`100`、`-3` 等） → 数値（Number）
- それ以外 → 文字列（String）。空文字は `0` に化けるのを避けて String 扱い

### `debug_script` のトークン

クリック相当の操作を順に自動再生する。`startFrom`（状態指定）より**優先**される。ただし空・全トークン無効で 0 件になった場合は `debug_scene` 指定にフォールスルーする（空 script が有効な scene 指定を握り潰さない）。

| トークン | 動作 |
|---|---|
| `advance` | 次のテキスト／次のイベントへ進む（クリック1回相当） |
| `choice:<jump>` | 選択肢表示をスキップして `<jump>` 先シーンへ直接遷移。未ロードのサブ MD のシーンなら、遅延ロードの完了を待ってから次のトークンへ進む。遷移できなかったら（不在・ロード失敗など）残りのトークンは実行せず打ち切る |
| `wait:<ms>` | `<ms>` ミリ秒待つ（将来の非同期イベント用） |

`[ジャンプ:]` (#725) に到達した `advance`／`choice` の直後は、遷移（次の macrotask）を、Jump のみの中継シーンを含めて自動で待ち切ってから次のトークンへ進むので、Jump の後に `wait` を挟む必要はない（遷移先が見つからず停止した場合は、以降の `advance` は無視される）。

不正トークン（未知の種別、`choice:` で jump 空、`wait:` で数値にならない等）は黙ってスキップされる。

### 例

```
# シーン 1-2 を、saw_characters フラグを立てた状態で開く
http://localhost:5173/play/<id>?debug_scene=1-2&debug_flags=saw_characters:true

# 冒頭から2回クリックして選択肢 2-1 を選んだ局面まで自動で進める
http://localhost:5173/play/<id>?debug_script=advance,advance,choice:2-1

# シーン 3-1 のイベント index 3・テキスト index 2 から再開
http://localhost:5173/play/<id>?debug_scene=3-1&debug_eventIndex=3&debug_textIndex=2
```

> URL のテンプレートは実際のルーティングに合わせて読み替える。重要なのは query string（`?debug_*=...`）の部分。

## コードから使う（テスト・自動操作）

URL クエリは、内部的に `NovelRenderer` の 2 つの public API を呼ぶだけのパーサ（`debugQuery.ts` の `parseDebugQuery`）。同じことをテストや任意のコードから直接呼べる。

### `playScript(steps: Step[]): Promise<void>`

クリック操作列を決定論的に再生する。再生中は `msPerChar=0`（タイプライタ演出を飛ばす）、再入ガードつき。完了・例外時に状態を復元する。

```ts
import type { Step } from '../game/GameState'

const steps: Step[] = [
  { type: 'advance' },
  { type: 'advance' },
  { type: 'choice', jump: '2-1' },
]
await renderer.playScript(steps)
```

`Step` は `GameState.ts` 定義の判別共用体:

```ts
type Step =
  | { type: 'advance' }            // 次のテキスト／イベントへ
  | { type: 'choice'; jump: string } // jump 先シーンへ
  | { type: 'wait'; ms: number }   // ms ミリ秒待つ
```

### `startFrom(opts: StartFromOptions): Promise<SceneEntryResult>`

**新規開始**の入口。文脈を捨てて、任意のシーン・フラグ・インデックスから起動する。URL の `?scene=` / `?debug_scene=` もこれを呼んでいる。

- `sceneId` を**省略**すると、エントリ文書（ハブ）の先頭から始める。指定したシーンがまだ読み込まれていなければ、遅延ロード（`missingSceneResolver`）で解決してから入場する。サブ MD のシーンを直接指定してもよい
- 既定では、指定したシーンの events だけを流して末尾で終劇する（`?scene=`・`?debug_scene=` もこれ。エントリ文書のシーンでも他ファイルのシーンでも同じ）。`linear: true` を渡したときだけ、指定したシーンがエントリ文書でシーンが順に続く並び（線形ストリーム）にあれば、そのシーンの末尾で止まらず続くシーンもそのまま再生される（シーンを越えるたびに `onSceneChange` が発火する。動画書き出しの範囲指定が使う）。閉じ込め外のシーン境界に入ったら終劇にする処理は防御として残してある。ジャンプ先のシーンや `eventIndex` 指定の開始は、`linear` でもそのシーンの末尾で終わる。再生位置のシーンは `getPlayheadSceneId()` で読める（`getCurrentSceneId()` はストリームの持ち主で、線形ストリームの再生中は変わらない）
- flags は**置換**（省略時は空でクリア）。`confinedSceneIds`（`?scene=` 埋め込みの在圏一覧）も置き換える（省略時は解除）。終劇中に呼べば終劇は解除される
- 直前の文脈は持ち込まない。BGM・背景・背景板・壁・床・舞台前面・天候・大道具・幕・立ち絵・イベント絵・テロップはクリアされる（進行中の `[舞台回転]` の回転も最終状態へ畳まれる）。開始シーンの冒頭に `[背景:]` が無いと、背景は地色から始まる（開発ビルドでは警告が出る）
- 結果は Promise で返る。`{ status: 'entered', sceneId }`（入場した）、`{ status: 'failed', reason }`（不在・遅延ロード失敗。この場合は flags・位置・confinement など状態が**一切変わらない**）、`{ status: 'superseded' }`（待っている間により新しい入場が始まった）。`await` すると入場が確定したあとの状態を読める
- 遅延ロードの往復中は、`advance`・セーブ・ロード・`goBack` などが受け付けられない（入場中ゲート）

```ts
import type { StartFromOptions } from '../game/GameState'

const result = await renderer.startFrom({
  sceneId: '1-2',
  flags: { saw_characters: { Bool: true } },
  eventIndex: 0,
  textIndex: 0,
})
if (result.status !== 'entered') console.warn('入場できなかった', result)

// エントリ（ハブ）の先頭から。進めたルートの flags を保って始め直すなら flags を渡す
await renderer.startFrom({ flags: savedFlags })
```

```ts
interface StartFromOptions {
  sceneId?: string                         // 開始シーン ID（省略するとエントリ文書の先頭から）
  flags?: Record<string, FlagValue>        // 置換セマンティクス（省略時クリア）
  eventIndex?: number                      // 省略時 0
  textIndex?: number                       // 省略時 0
  sentenceIndex?: number                   // 省略時 0（novel の現ページ内の文）
  confinedSceneIds?: string[] | null       // 在圏一覧（省略・null は解除）
  rpg?: RpgSaveState                       // RPG 状態（#1021。セーブの `rpg` と同じ形。ノベル側は解釈せず持ち回す。省略は持たない）
}
```

**RPG 状態（#1021）**: パーティ・所持品・装備・所持金・フィールド現在地（絵・座標・向き）・戦闘中状態は `SaveSlotData.rpg`（型は `game/rpgSave.ts` の `RpgSaveState`）に載る。ノベルのレンダラは中身を解釈せず、セーブ/ロード/`startFrom({ rpg })` で持ち回すだけ（入場が確定したあと `getSnapshot().rpg` で読める。`startFrom` に渡さなければ持ち越さない）。この状態を消費して再開するのは一枚絵フィールド（下の「セーブから再開」）で、手順は [状態を用意して起動する](./resume-demo.md) にまとめてある。

URL からの初期入場は1回だけで、`?debug_scene=` → `?scene=` → クイックセーブの自動ロード（debug 指定も `?scene=` も無いときだけ）→ エントリの順に、入場できなかったときだけ次へ進む（詳細は仕様書の「初期入場」）。`?debug_scene=` が存在しない ID を指していても、`?scene=` の在圏はそのまま保たれる。

## TUI 版（`--debug-scene` / `--debug-unlock-all`）（#652）

Web 版の `debug_scene`/`debug_unlock_all` と対称の CLI フラグを TUI 版にも用意している
（[操作ガイド](./controls.md) の起動オプション一覧も参照）。

| フラグ | 意味 | 例 |
|---|---|---|
| `--debug-scene <sceneId>` | 開始シーン ID（confinement 概念自体が TUI に無いため常にファイル境界を無視して直接遷移） | `--debug-scene 1-2` |
| `--debug-unlock-all` | 選択肢の `[条件: flag]` ロックを強制解放（値を取らないブールフラグ） | `--debug-unlock-all` |

```bash
# シーン 1-2 から、全選択肢のロックを解除した状態で起動する
cargo run -p name-name-tui -- --debug-scene 1-2 --debug-unlock-all
```

`--debug-scene` は**新規開始**で、クイックセーブを読まず、書きもしない（Web 版の `debug_scene` と対称、#734）。
`Playback::start_fresh_at(sceneId, 空の flags)` で、直前の flags・BGM・イベント絵を持ち込まずに指定シーンから
始める。シーン切替ごとの自動クイックセーブも止まるので、デバッグ中にクイックセーブファイルが書き換わらない。
クイックロードをしないため、既読位置（`read_positions`）も復元されない。`--new-game` のセーブ削除だけは
従来どおり行うため、`--debug-scene` + `--new-game` で起動すると、起動後はクイックセーブが1つも残らない（自動セーブも止まるため）。存在しない sceneId は何も変えず、stderr に警告を出してエントリから始まる（fail-soft）。
シーンの遅延ロードと confinement は Web 版だけの概念で、TUI にはない。

`--debug-unlock-all` は `Playback::with_debug_unlock_all` で `Playback` 内部の
`is_option_locked` を bypass する——`current_choice_locked()`（UI 描画）と
`select_current_choice()`（選択確定）の両方に効くため、ロック中の選択肢も見た目・
選択可否ともに解放される（Web 版 `NovelRenderer.setDebugUnlockAllChoices` と同じ設計）。

> **例外（中継ゲートは `--debug-unlock-all` の影響を受けない）**: 単一選択肢＋`[条件: flag]`の
> シーンを意思決定不要な中継とみなして自動で素通りする機能（中継シーン自動継続、
> `jump_to_scene_idx`、#574）は、条件未達の判定に `is_option_locked` ではなく専用の
> `is_option_condition_unmet` ヘルパーを使う。`is_option_locked` は `--debug-unlock-all`
> 有効時に常に `false`（未達なし）を返すため、これで判定すると本来一度止めて表示す
> べき条件付き未達ゲートまで誤って自動継続してしまう。そのため中継ゲートは
> `--debug-unlock-all` の有無に関わらず、条件未達なら必ず一度止まる。停止後に表示される
> 選択肢自体は引き続き `is_option_locked` 経由で `--debug-unlock-all` の効果を受け、見た目・
> 選択可否ともに解放される（#652 セルフレビュー must 指摘対応）。

## 設計背景

- `startFrom`（途中局面指定・`eventIndex>0`）とセーブ復元は、共通コア `restoreToScene(scene, state)` を経由して状態を宣言的に組み立てる（[#256](https://github.com/kako-jun/name-name/issues/256)）。復元ロジックは 1 本に集約されている。復元後の `eventIndex` が `[ジャンプ:]` を指す場合は、`applyState` が Jump の遷移を再予約する（#733）。ただし `startFrom` の `eventIndex=0`（本番 `?scene=` 埋め込みの既定）だけは通常入場と同じ経路（`startScene` → `resetAndStartEvents`）に乗り、冒頭の `[背景:]`/`[BGM:]` を実行し最初の話者の立ち絵を出す（[#399](https://github.com/kako-jun/name-name/issues/399)）。どちらも入場の種類は「新規開始」で、持ち越しなし・遅延ロード・flags の置換は共通である（[ADR 0003](../adr/0003-scene-entry-kinds.md)、#734）。
- 「任意の state から起動・再開できる」ことは、状態と描画が分離できている**機械的な証明**でもある。新しいレンダラ／モードを足すときは、この API で任意局面を再現できることを完了条件にする。
- 詳しい設計判断は [ADR 0002 — 決定論的状態とデバッグ容易性](../adr/0002-deterministic-state-and-debuggability.md) を参照。

## 戦闘設定 JSON の書式（`src/battle/config.ts`）

戦闘の設定 JSON（`layout` / `spells` / `enemies` など）の検証・補完・URL 解決は `frontend/src/battle/config.ts` の純粋関数で、一枚絵フィールドの戦闘設定（下の field 節）と共有している。かつて戦闘画面だけを単独で開く開発用ページがあったが、削除した（#1051）。この書式の入力例は `frontend/src/battle/__fixtures__/*.json` にあり、`config*.test.ts` が `parseConfigText` に通して検証している。

### 書式の例

```json
{
  "layout": "side",
  "spriteStyle": "acrylic",
  "windowStyle": "ff-blue",
  "backgroundTone": "on",
  "backgroundDof": "off",
  "pixelArt": "off",
  "logTypewriter": "off",
  "presentation": "dq",
  "motion": "default",
  "atb": "off",
  "atbMode": "wait",
  "commandLayout": "grid",
  "commandLabels": { "spell": "魔石" },
  "spells": [
    { "id": "fire", "name": "ほのお", "mp": 3, "target": "敵単体", "effect": "damage 8..14 type=fire" },
    { "id": "heal", "name": "ヒール", "mp": 2, "target": "味方単体", "effect": "heal 15..25" }
  ],
  "items": [{ "id": "potion", "name": "ポーション", "effect": "heal 20..30", "count": 3 }],
  "horizon": 0.3,
  "perspective": 0.8,
  "foreground": "battle/foreground.png",
  "background": "battle/background.png",
  "party": [
    { "id": "a", "name": "アリス", "hp": 30, "maxHp": 30, "mp": 8, "maxMp": 8, "atk": 8, "def": 4, "agi": 6, "sprite": "battle/party-a.png",
      "poses": { "idle": "battle/a-idle.png", "step": "battle/a-step.png", "slash": "battle/a-slash.png", "hurt": "battle/a-hurt.png", "down": "battle/a-down.png", "victory": "battle/a-victory.png" } },
    { "id": "b", "name": "ボブ", "hp": 28, "maxHp": 28, "mp": 4, "maxMp": 4, "atk": 9, "def": 5, "agi": 4, "sprite": "battle/party-b.png" }
  ],
  "enemies": [
    { "id": "dragon", "name": "ドラゴン", "hp": 120, "maxHp": 120, "mp": 0, "maxMp": 0, "atk": 14, "def": 8, "agi": 5, "sprite": "battle/enemy-dragon.png" }
  ]
}
```

- トップレベルの項目（`layout` / `spriteStyle` / `windowStyle` / `backgroundTone` / `backgroundDof` / `pixelArt` / `logTypewriter` / `presentation` / `atb` / `atbMode` / `commandLayout` / `commandLabels` / `spells` / `items` / `horizon` / `perspective` / `foreground` / `background` / `skills` / `party` / `enemies`）と、各キャラのフィールド（`row` は `front` / `back`、`actions` は敵の行動ルール、`counters` / `onDeath` は敵の反撃・死亡時の行動）はすべて省略可。省略は内蔵既定で補う
- `motion`（`"default"` / `"snappy"`）と `enemyList`（`"off"` / `"window"`）は、戦闘設定 JSON では不正値が読み込みエラー。一枚絵フィールドの `battle.motion` / `battle.enemyList` も同じ値で、不正値は読み込みエラー（`field/config.ts`）。どちらも `presentation: "ff"` かつ `layout: "side"` のときだけ効く。条件外で書いたとき、戦闘設定 JSON（`battle/config.ts`）は読み込みに成功して効かないだけ（警告なし）。一枚絵フィールドの `battle.motion` と `battle.enemyList: "window"` は警告して無視する。
- 次はエラー（赤表示のうえ起動しない（内蔵の既定設定は無い））: JSON として読めない・ルートがオブジェクトでない、`layout` が `front`/`side` 以外、`spriteStyle` が `none`/`acrylic` 以外、`windowStyle` が `dark`/`ff-blue` 以外、`backgroundTone` が `on`/`off` 以外、`backgroundDof` が `on`/`off` 以外、`pixelArt` が `on`/`off` 以外、`logTypewriter` が `on`/`off` 以外、`presentation` が `dq`/`ff` 以外、`atb` が `on`/`off` 以外、`atbMode` が `wait`/`active` 以外、`commandLayout` が `grid`/`cross` 以外、`commandLabels` がオブジェクトでない・キーが `attack`/`spell`/`item`/`escape` 以外・値が空でない文字列でない、`spells` / `items` が配列でない・要素がオブジェクトでない・`name` が空でない文字列でない・`id` / `effect` / `builtin` / `target` が文字列でない、`horizon` / `perspective` が 0〜1 の数値以外、`foreground` が null・空文字以外の非文字列、各キャラの `row` が文字列でない、`actions` が文字列の配列でない、`skills` が配列でない・要素がオブジェクトでない・`id` が空でない文字列でない・`name` / `target` / `effect` / `builtin` / `message` が文字列でない、`party` / `enemies` が配列でない、または空配列（`[]`）、要素がオブジェクトでない、各キャラの `name` / `sprite` が文字列でない、`enemies[].affinity` がオブジェクトでない・各欄（`weak` / `halve` / `nullify` / `absorb`）が文字列の配列でない、`party[].affinity` を指定した（味方側の相性は未対応）、`background` が null・空文字以外の非文字列、URL を解決できない
- `spells`（#204）は `{ "id", "name", "mp", "target", "effect" | "builtin" }` の配列で、`target` は `敵単体`（省略時）/ `敵全体` / `味方単体` / `味方全体` / `自分` / `マップ`。味方全員が同じ一覧を使う。`items` は `{ "id", "name", "effect" | "builtin", "count" }` で、`count` は所持数で、使うたびに 1 減り（戦闘後も残数を持ち越す。#1021。初期値は設定の値、`?resume=` ではセーブの値）、0 でグレーになる（0 のものを決定すると窓は閉じず「もっていない！」。省略した場合は管理なしで減らない。一枚絵フィールドは、戦闘開始の時点で 0 の品を並べない #1266）。対象がいない（手の指す者が倒れている等）ときは「たいしょうがいない！」が出て減らない。アイテムの対象は味方単体のみ
- 各キャラの `poses`（#745）は `{ "idle": URL, "ready": URL, "step": URL, "slash": URL, "cast": URL, "special": URL, "swing-windup": URL, "swing-followthrough": URL, "hurt": URL, "down": URL, "victory": URL, "weak": URL }`（部分指定可）。`presentation=ff` のときだけ使う。オブジェクトでない・値が文字列でない・URL を解決できないときはエラー。未知のキーは無視する。無いポーズは近い絵に落ち（`slash`→`step`→`ready`→`idle`、`cast`→`ready`→`idle`、`special`→`cast`→`ready`→`idle`、`swing-windup`→`ready`→`idle`、`swing-followthrough`→`slash`→`step`→`ready`→`idle` など）。通常攻撃は `swing-windup` / `swing-followthrough` の絵を持つ者だけ ready→swing-windup→slash→swing-followthrough→ready の 5 段で再生する（無い段は飛ばし、どちらも無ければ従来の step→slash→step。段の長さは `MotionTiming.attackWindupMs` / `attackFollowthroughMs`＝踏み出し・戻りの内側で切り替えるので行動の長さ・命中時刻は不変。sit-by-me の `battle-layers.json` の `slash_animation.sequence`＝ready/swing-windup/slash/swing-followthrough/ready と同じ並び）。`special` は特技・わざ・召喚獣（`kind: skill`）の構え（呪文は `cast`、アイテムは `ready` のまま。special が無ければ従来どおり `cast`。呪文・わざ・アイテムは構えの間、通常攻撃と同じ距離だけ前へ踏み出し、最初の効果が着くまで前に出たまま、行動の終わりまでに戻る。行動の長さ・命中時刻は不変。自己モザイクが有効な敵は踏み出さない #1222）、`weak` は瀕死の待機姿（`battle.weakThreshold` を書いたときだけ使い、無ければ `idle` #1194）、`down` が無ければ沈み込み、全部無ければ `sprite` の 1 枚のまま動きだけ付く。`pixelArt` の切り替えではポーズの画像も unload して読み直す
- 武器レイヤー（#1027）は `poses` に予約キーを足して指定する: `"weapon": 刀の絵 URL, "weapon-layers": layers JSON, "weapon-catalog": 刀カタログ JSON, "weapon-overrides": 刀ごとの変換の上書き JSON（任意）, "weapon-structure": "standing"|"wheelchair", "weapon-anchor": "0.82 0.82"`（`weapon` 省略＋`weapon-catalog` で catalog の先頭の刀、`weapon-anchor` 省略で catalog の `handle_center_normalized`）。`presentation=ff` のときだけ、人物の上に刀を重ね、layers JSON の `pose_layers` / `ready_weapon_transform` に従ってポーズごとに高さ比・回転・柄ターゲット・左右反転を当てる（刀なしのポーズ: idle/hurt/down/cast/victory と車椅子の step。変換が無い構えは ready に倒れる）。アクスタでは人物と同じ container の子なので板・台座・影・傾き・倒れに追従し、板の生成には刀を含めない（板の前面に重なる）。読み込めない・柄アンカー不明は警告して刀なし。詳細は `docs/architecture.md` の「武器レイヤー」（変換値の契約の正本は sit-by-me の `docs/assets-policy.md`「戦闘人物と刀の合成」）。`cast` の絵が無いと ready の絵に代替され、ready の刀が出る（`cast` の絵を用意すると刀なし）。layers JSON が読めないときは警告して刀なし。
  - **C001 を使うとき（C002〜C004 は layers だけで足りる）**: C001 は ready / slash / special の変換値がパディング付きキャンバス基準で見切れ未検証（swing は sit-by-me #165 / PR #226 でクロップ済みの絵に合わせて再導出済み）。slash の刀別 override は `C001-blade-candidates.json` 側にだけあるので、`weapon-overrides` にそれを指し、柄アンカーは刀ごとに違うので `weapon` と `weapon-catalog` を揃える。`slash_animation.frame_files` の解決は未実装（swing の絵は `poses` に手で書く）。設定例:
    ```json
    "poses": {
      "idle": "chars/C001/poses/C001-elementary-character-idle.webp",
      "swing-windup": "chars/C001/poses/C001-elementary-character-swing-windup.webp",
      "weapon": "weapons/C001/C001-onimaru-kunitsuna-candidate.webp",
      "weapon-catalog": "weapons/C001/C001-blade-candidates.json",
      "weapon-layers": "chars/C001/battle-layers.json",
      "weapon-overrides": "weapons/C001/C001-blade-candidates.json"
    }
    ```
- 敵の行動パターン (#835): `enemies[].actions` に `[モンスター]` の `行動:` と同じ書式の文字列を書いた順に並べ（条件は上から評価、最初に成立した行の候補から重み付き抽選。書式は spec の「敵の行動（`行動:`）」）、候補が使う特技はトップレベルの `skills`（`[{ "id", "name", "target", "effect", "message" }]`。`target` は `相手単体`〈既定〉/ `相手全体` / `自分` / `仲間単体` / `仲間全体`）に書く。入力例は `frontend/src/battle/__fixtures__/enemy-actions.json`。不正な行はブラウザのコンソールに警告が出て、その行だけ無視される。P2 (#836): `順番=A > B > C`・`予兆=`・`上限=N` と回数・周期・使用・状態の条件も同じ書式で書け、`skills` の各特技に `telegraph`（予兆）を持たせられる。入力例は `frontend/src/battle/__fixtures__/enemy-order-omen.json`。P3 (#837): `enemies[].counters`（`反撃:` と同じ書式の文字列の配列）と `enemies[].onDeath`（`死亡時:` の 1 行の文字列）で、被弾後の反撃と倒れたときの行動を書ける。入力例は `frontend/src/battle/__fixtures__/enemy-counter.json`。受けたダメージの値の条件 (#871): `counters` / `actions` / `onDeath` の条件に `ダメージ=奇数` `ダメージ=偶数` `ダメージ=3の倍数` `ダメージ>=100` `ダメージ桁数>=3` を書ける（直前の被弾で受けたダメージ＝画面に出る数字の合計。数字が出ない被弾は不成立）。固定ダメージは効果 DSL の `damage 8`（= `damage 8..8`）で書ける。入力例は `frontend/src/battle/__fixtures__/enemy-damage-parity.json`。属性相性 (#872): `enemies[].affinity`（`{ "weak": [...], "halve": [...], "nullify": [...], "absorb": [...] }`。各欄は属性 id の文字列の配列）で `[モンスター]` の `弱点:` `半減:` `無効:` `吸収:` と同じ相性を持たせられる。**`affinity` は `enemies` のみ**で、`party[].affinity` を書くと読み込みエラー（味方側の属性は未対応）。JSON 経路は `[モンスター]` の parser と違い欄をまたぐ重複や `無属性` / `none` を検査せず、`resolveAffinity` の優先順位（吸収 > 無効 > 半減 > 弱点）でそのまま解決し、無属性（`type=` なし）は相性の対象外。入力例は `frontend/src/battle/__fixtures__/enemy-affinity.json`。複数ヒット (#879): 効果 DSL の `damage … 回数=N` を書ける。FF 式（`presentation: ff`）では `round` ごとに時間差（`MULTI_HIT_INTERVAL_MS`＝100ms・暫定。最大 round が 20 を超えると総時間が約 2 秒に収まるよう間隔が自動で縮む）で順に再生され、ヒットごとにのけぞりが再トリガし、同じ対象への数字は縦にずれて積まれる（このサンプルは既定 `presentation: dq` なので、FF 式で見るには JSON の `presentation` を `"ff"` にする）。実ブラウザでの目視は kako-jun の確認待ち。状態異常 (#870): トップレベルの `statuses`（`[{ "id", "name", "duration", "tickDamage", "action", "reverse", "cure", "expire" }]`。値は `[状態]` ブロックと同じ書式の文字列〈`duration` は数値でも可〉）で状態を宣言でき、呪文・特技の効果 DSL `status {id} [duration=N] [確率=P]` / `cure {id|all}` で付与・解除できる。戦闘画面では、味方は状態が付くと名前の前に `[どく]` のように状態名が出て、敵は名前の後ろに先頭の 1 つだけ出る（複数なら `[どく…]` と「…」で略す）。継続ダメージは FF 式でダメージ数字だけが出る。耐性は `enemies[].affinity` の欄に状態 id を書く。`party[].status` / `enemies[].status` は読み込まれない（戦闘中に付ける）。入力例は `frontend/src/battle/__fixtures__/status-effects.json`。
- 敵のグリッド・最前列 (#839 / #896): トップレベルの `enemyGrid`（`"3x2"` 形式。不正値は読み込みエラー。`layout: side` のときだけ BattleScreen とエンジンに渡る）と、`enemies[].at`（`"C1"` 形式の配置指定。不正値は読み込みエラー）を書ける。味方に `at` は書けない。**グリッドがある side の戦闘では、設定なしで、最前列（その時点で生きている敵のうち、占有セルの右端の列が最も右の敵。グリッドの右端の列とは限らず、生きている敵が 1 体なら常にその敵）にいない敵への通常攻撃のダメージが半分**になる（呪文・特技・アイテムは影響しない。最前列は動的で、倒れたら繰り上がる）。詳しくは [敵の隊形ガイド](./enemy-formation.md) の「最前列」
- 敵のレベル (#898): `enemies[].level`（整数。1〜99 に丸める。整数でない値は読み込みエラー。味方には書けない）を書ける。呪文の `effect` に `damage_full レベル倍数=5`（レベル 5 の倍数の敵だけ倒れる）や `level +1` / `level -1` / `level =25`（敵のレベル調整）を書いて、レベルの合わない敵への MISS → レベル調整 → 同じ即死が通る、を確かめられる。仕様は spec の `レベル` と効果 DSL の `damage_full` / `level`
- 脚本の一時付与 (#875): `script.rules` に `付与: 味方=hero わざ=slash` と書くと、設定 JSON の `skills` の id が対象の味方の「わざ」の候補に足される（`commands` に `skill` を入れる）。書いた味方だけに出る。魔法は味方全員が同じ呪文を使うので足すものが無い。仕様は spec の `[戦闘]` の `付与`
- ジョブの変換 (#876): `jobs[].conversions`（`[ジョブ]` の `変換:` と同じ書式の文字列の配列。例 `"ぬすむ => 回数=2"`）、`skills[].tags` / `spells[].tags`（変換の目印）を書くと、`party[].job` で就いているジョブの変換が、わざ・呪文の候補の効果に足される（効いたときのログに「(〇〇ジョブの 効果)」）。`party[].job: ""` はジョブ無し（従来どおり）。仕様は spec の `[ジョブ]` の `変換`
- ラーニング (#882): `skills[].learns`（`[特技]` の `覚える:` と同じ。呪文 id）を書くと、敵がその特技で味方に当たったとき、その呪文が戦闘終了時の結果の `習得済み`（`BattleResult.learnedSpells`）に入る。次の戦闘は、設定 JSON の `learnedSpells`（前の結果をそのまま書く。`FieldBattleRoster.learnedSpells` の入力に相当）に書いた呪文が全員の「じゅもん」に出る（`learns` に書かれた呪文は、`learnedSpells` にあるときだけ候補に出る）。無属性の基本攻撃は属性（`type=`）を書かない `spells` の `damage` で表せる。仕様は spec の `[特技]` の `覚える`
- 魔石 (#889): トップレベルの `magicites` は `[魔石]` と同じキーの配列（`{ "id", "name", "summon", "elements": ["water"], "target", "effect" | "builtin", "message", "mp", "equipBonus": "hp+30", "growth": "hp+3", "equippableBy": ["hero"] }`。`id` と `name` は必須、`elements` は最大 2 つ・属性は小文字・半角に正規化、`target` の既定は `相手単体`）。`party[]` の `magicites`（装備する魔石の id の配列）と `magiciteSlots`（枠の数。0 か 1、既定 1。他はエラー）で装備すると、本編と同じ規則（魔石は 1 人 1 つ・同じ石は `party` の先の味方だけ・装備可・宣言の有無の検査。違反は警告して装備されない）で能力値・耐性（1 層 = 半減、同属性 2 層 = 吸収）・通常攻撃の属性が付き、候補窓の「しょうかん」に並ぶ。トップレベルの `commands`（`attack` / `skill` / `summon` / `spell` / `item` / `escape` を重複なく並べた配列。4 つなら `cross` の矢印キーが位置で決まる）に `summon` を書くと「しょうかん」コマンドが出る。入力例は `frontend/src/battle/__fixtures__/magicite.json`。`party[].affinity`（味方に直接耐性を書く）は従来どおりエラー。装備 (#207) は次の項。
- 一枚絵フィールドの設定の状態異常 (#1051): 設定のトップレベルに `statuses` を書くと、戦闘設定 JSON（上の節）の `statuses`（#870）と同じ書式・同じ意味で戦闘（BattleEngine）に渡る（`[{ "id", "name", "duration", "tickDamage", "action", "reverse", "cure", "expire" }]`。不正な値は読み込みエラー、未指定は空＝従来どおり）。戦闘中のセーブの `status`（残ターン）は `?resume=` の再開時に、宣言した状態として働く。台帳に状態異常の定義が無いのでデモは作らず、自動テスト（`config.test.ts`・`battleOptions.test.ts`）で確認する。motion・`battle.effects`・`battle.enemyList` は実際のセーブ [`teramachi-bathhouse-battle.save.json`](./examples/teramachi-bathhouse-battle.save.json) と、`?config=` で指定する設定でロードして確認する（旧経路。現行は `/play/sit-by-me` の再開点。手順は [resume-demo.md](./resume-demo.md)）
- 魔法の全体化 (#895): `spells[]` の呪文に `"multiTarget": true`（`[呪文]` の `全体化: 可` と同じ。真偽以外はエラー）を書くと、対象が `敵単体` のその呪文だけ、対象窓に「たんたい / ぜんたい」の窓が出て ←→・タップで全体に切り替えられる（全体化すると基礎値・即死/状態付与の成功率を生きている敵の数で割る。詳細は spec の「呪文」）。書かない呪文・`敵全体` は従来どおり。入力例は `frontend/src/battle/__fixtures__/multi-target.json`。
- 召喚獣 (#750): トップレベルの `beasts` は `[召喚獣]` と同じキーの配列（`{ "id", "name", "elements": ["water"], "image": "summon-wave.svg", "facing": "right", "se", "imaginary": true, "target", "effect" | "builtin", "message" }`。`id` と `name` は必須、`imaginary` は真偽値で既定 false〔想像の層＝登場の間だけ全面を暗い寒色で沈める〕、`facing` は `right`（既定）/ `left`、`image` / `se` は設定 JSON の位置からの相対 URL）。`magicites[]` と `skills[]` の `summonId`（`beasts` の id）で参照すると、召喚（しょうかん）・味方の「わざ」の使用時に（敵は召喚獣を呼ばない。敵の特技に書いても出ない）、味方が立っていた位置の中心あたりへ絵（フェードイン → 保つ → フェードアウト。右向きの絵は反転）が出る（`presentation=ff` のとき。絵の下に名前は出さない。絵が無い・読めないときだけ、絵の代わりに名前の札を出し、読み込み中はどちらも出さない）。効果も `builtin` も無い魔石・特技は召喚獣の `target` / `effect` / `message`（魔石は `elements` と表示名も）を引き継ぐ。宣言の無い `summonId` は警告して無視。入力例は `frontend/src/battle/__fixtures__/summon.json`。
- 戦闘のエフェクト重ね (#936): トップレベルの `effects`（種類 `cast` / `summon` / `impact` / `slash` / `magic` ごとに `{ "image", "frames", "columns", "frameMs", "anchor", "scale" }`。`image` と `frames` は必須、`columns` は省略すると横一列、`anchor` は `hand` / `center` / `foot` / `screen`、`scale` 1 = セルの幅が枠の一辺。不正な種類はコンソールに警告が出てその種類だけ無視）。`presentation=ff` のとき、じゅもんの発動で `cast`、通常攻撃の命中で味方なら `slash`・敵なら `impact`、じゅもんの命中で `magic`（未宣言なら `impact`）が対象の位置に重なる。書式は spec の「戦闘のエフェクト重ね (#936)」。実際のゲームの設定での確認は [resume-demo.md](./resume-demo.md) の「実際の設定＋実際のセーブでの確認（#1051）」。入力例は `frontend/src/battle/__fixtures__/effects.json`。
- 装備 (#207): トップレベルの `gear` は `[アイテム]` の装備品と同じキーの配列（`{ "id", "name", "kind": "武器", "equipBonus": "atk+8", "equippableBy": ["hero"], "elements": ["water"], "abilities": ["slash"] }`。`id` と `name` は必須、`kind` の既定は `武器`〔`武器` / `防具` / `盾` / `兜`〕、`elements` は最大 2 つ）。`party[]` の `equipment`（装備する id の配列。`gear` と `magicites` の id を混在で書ける）・`equipmentSlots`（枠の種類の列。`["武器", "防具"]`。同じ種類を並べれば複数枠、省略は 武器・防具・盾・兜 が各 1）で装備すると、本編と同じ規則（枠・種別・装備可・宣言の有無・重複の検査。違反は警告して装備されない）で能力値・耐性（防具・盾・兜の属性は耐性だけで通常攻撃には乗らない。武器の `elements` は予約で、いまは警告して無視する）が付き、装備中の装備品の `abilities`（特技 id。武器でも防具でも。トップレベルの `skills` から引く）が候補窓の「わざ」に並ぶ。`party[].abilities`（固定のわざの特技 id）も書け、武器のわざはその後ろに足される。トップレベルの `commands` に `skill` を書くと「わざ」コマンドが出る。入力例は `frontend/src/battle/__fixtures__/equipment.json`。
- ジョブ (#740): トップレベルの `jobs` は `[ジョブ]` と同じキーの配列（`{ "id", "name", "description", "equipBonus": "def+3, hp+20", "elements": ["water"] }`。`id` と `name` は必須、`elements` は最大 2 つ）。`party[]` の `jobs`（就けるジョブの id の配列。先頭が最初のジョブ）・`job`（いま就いているジョブの id。`""` はジョブ無し、省略は `jobs` の先頭）で持たせると、本編と同じ規則（宣言の有無・就けるジョブの検査。違反は警告してジョブ無し）で `equipBonus` が能力値に、`elements` が耐性（通常攻撃には乗らない。魔石・装備品と合わせて 2 層まで）に付く。ジョブはコマンドを増やさない。入力例は `frontend/src/battle/__fixtures__/jobs.json`。
- 敵の戦利品 (#831): `enemies[].loot` に `{ "drops": ["potion 確率=25"], "steal": ["potion"], "stealRare": ["elixir"], "stealLimit": "2" }`（`[モンスター]` の `ドロップ:` `ぬすむ:` `ぬすむレア:` `ぬすむ回数:` と同じ書式。`drops` / `steal` / `stealRare` は文字列の配列、`stealLimit` は数か `無限`。書式は spec の「戦利品」）を書く。味方側（`party[].loot`）はエラー。盗む手段はトップレベルの `spells` に `"effect": "steal 確率=60 枠=レア"` のように書く（書式は spec の「ぬすむ（`steal`）」。MP を 0 にすれば消費なし）。トップレベルの `itemNames`（`{ "potion": "ポーション" }`）は戦利品のログの表示名（無い id は id のまま）。戦闘が終わると、ホストへ渡る `BattleResult`（経験値・ゴールド・獲得した戦利品）に載る。入力例は `frontend/src/battle/__fixtures__/loot.json`。
- `party` / `enemies` は最大 4 件（超えた分は無視）。`maxHp` 省略時は `hp` を最大値とする。`sprite` を省くとその枠は色四角
- `background` / `sprite` の URL は、設定 JSON の URL を基準に解決される（絶対 URL も可）
- 設定 JSON と画像が別オリジンの場合、そのオリジンが CORS を許可している必要がある
- 計算部（検証・補完・URL 解決）は `frontend/src/battle/config.ts` の純粋関数

## 一枚絵フィールドページ（開発用・#807）

一枚絵の上を主人公が歩き、絵の端で隣の絵へ移る「一枚絵フィールド」の試作を確認する独立ページ。ビルド成果物の `field.html` として出力される（本編からはリンクしない・既存の `TopDownRenderer` とは別モードで、MD パイプラインにも組み込んでいない。設定は JSON で持つ）。

- 描画解像度 (sit-by-me#53): `Application.init` に `resolution=devicePixelRatio`（実用上限 2。大きいシーンは裏バッファ長辺が 8192px に収まるよう頭打ち。純関数は `field/renderResolution.ts`）＋`autoDensity: true`。本編の RPG レンダラ（`TopDownRenderer` / `RaycastRenderer`）は `resolution` 未指定＝1 のまま。DPR は起動時（と起動シーンの大きさ）で固定し、実行中のモニター移動・ブラウザのズームには追随しない（再読み込みで反映）。戦闘も同じ `Application` に載るため、戦闘の canvas も DPR 倍の裏バッファになる（CSS 表示サイズは変わらない）。
- 開発サーバー: `http://localhost:7374/field.html`。ビルド後は `dist/field.html` を静的配信して開く
- 設定 JSON は `?config=<URL>` で指定する（必須）。同梱の既定設定は無い（#1066）。`?config=` が無い・取得に失敗した・設定が不正なときは、赤いエラー表示を出して起動しない。素材（背景・マスク・歩行絵・戦闘素材）は設定 JSON に URL で書き、画像はコピーせず URL で指す。画像は fetch で取得するので、素材を配るサーバーは CORS（`Access-Control-Allow-Origin: *`）付きで配信すること
- 操作: 矢印キー / WASD（斜めを含む 8 方向）、またはキャンバスを押し続ける（ドラッグ）と足元から指の方向へ連続した向きで歩く。操作の案内は画面に常に出る。「歩行マスクと足元を表示」で歩ける領域（緑）と足元の点（赤）を重ねる
- 歩行マスク: 背景と同じ大きさの画像（白=歩ける・黒=歩けない・橙=条件付き #862。橙は下の「条件付き通行」）。判定は足元 1 点。壁にぶつかったときは通れる軸だけ滑る。斜めの向きの絵が無いとき、向きは移動ベクトルの支配軸（きっちり斜めのときは直前の向きを保つ）。歩行スプライトは向きごとに 3 コマ（上下左右の 4 方向が必須。斜めも持つ 8 方向にもできる。斜めは下の「斜め 4 方向の歩行絵」の項を参照）
- 端のリンク: キャラが端のしきい値（`edgeThreshold`）内に触れ（`edgeContact` が `"body"`（既定）なら身体の外縁＝top は頭、left / right は左右の縁、bottom は足元。`"foot"` なら足元 1 点）、足元が `links` の `range` に入り、その端へ向かって進むと遷移する（フェード）。遷移先では、遷移先シーンの「元のシーンへ戻るリンク」の `range` に、出た位置の相対位置を写して端から少し内側に出る（歩けなければ近い歩ける点へずらす）。到着直後は、その端へ向かう入力が途切れるまでそのリンクを無効にし、折り返しを防ぐ。**接触の取り方は設定 `edgeContact`**（sit-by-me#61）: `"body"`（既定）はキャラの身体の外縁で判定する＝top は頭（足元 y − 表示高さ）、left / right は左右の縁（足元 x ∓ 表示幅/2）、bottom は足元。表示高さは `player.height`（シーンの `playerHeight` を含む）、幅はスプライトの縦横比から求める。端への距離がしきい値以内になった時点で発火するので、絵が画面外へ消えるまで押し込む必要はない。`range` は従来どおり足元の辺に沿った座標で見る。遷移先では、身体の分だけさらに内側に置く（top なら頭が画面内に収まる位置）ので、着地直後にキャラが見え、逆遷移も起きない。`"foot"` を書くと従来の足元 1 点の判定に戻る（**既定が `"foot"` から `"body"` に変わったので、従来の挙動が必要な設定は `"foot"` を明記する**）。`"foot"` では、歩行マスクの白が画像の端から `edgeThreshold` より内側で終わる列は発火しないので、白を端まで伸ばす。`"body"` は、身体の外縁が端に触れる位置まで白があることが前提。端の帯そのものが黒でも、白が身体の高さ（left / right は半幅）+ `edgeThreshold` 以内まで来ていれば発火する（黒い帯が身体より薄いとき。`range` の作り方で避ける）。半幅はテクスチャ全体の幅から取るので、透明な余白のぶん左右の発火がわずかに早い。未対応: 橙（assist）を絡めた端リンクの着地の細部と、リンクが画像の内側の縁にある（体内マップのような）マップ
- 前面レイヤー（#866、optional）: `scenes.<id>.foreground` に、背景と同じ大きさの**透明 PNG**（手前に描きたい部分だけ不透明）の URL を指すと、主人公より手前に重ねて描く。天井から吊ったブラウン管の下を歩くと、体が隠れる、という使い方（sit-by-me の `*-foreground.png` と同じ素材）。ピクセル単位で重なるので足元が通路上でも頭〜体が隠れ、足元の位置による特例分岐は無い。**見た目だけ**で、歩行マスク・端のリンク・エンカウント・移動速度には関与しない（前面に隠れる地面も歩ける。隠れて動けなくなることはない。半透明化はしない）。未指定は従来どおり。背景と大きさが違えば読み込みエラー。「歩行マスクと足元を表示」を入れると、情報欄に主人公の矩形が前面に覆われている割合（`前面に隠れる=NN%`）が出る
- ワープ（#864、optional）: 最上位の `warps: { <id>: { to, at: {x,y}, facing?, effect?, outMs?, holdMs?, inMs? } }` が**ワープ先の固定**（遷移先シーン・出現位置・到着後の向き `up|down|left|right`・演出）。`effect` は `fade`（既定。暗転）/ `flash`（白）で、時間（ms。既定は fade 400/200/400・flash 250/150/500。0 でその区間を飛ばす）は out（覆うまで）→ hold（覆ったまま。この間にシーンを切り替える）→ in（外す）。`at` が歩けない点なら近い歩ける点へずらし、無ければワープを中止してエラー表示。ワープ中は入力・移動・エンカウントを止める（ツールバーの「今すぐエンカウント」も効かない）。遷移先シーンの読み込みが 15 秒（`WARP_LOAD_TIMEOUT_MS`、`game/fieldWarp.ts`）以内に終わらなければ、暗転のまま待ち続けずワープを中止して元のシーンへ戻り、読み込み失敗と同じエラーを表示する（中止後は覆いの色も黒に戻す）。端のリンク（`links`）とは別系統で、`links` は不変。**発火は呼び出し口から**: ページの `window.field.warp("<id>")`（脚本・出口ゾーン #842・テストが id だけで起こす。始められたら true、戦闘・遷移・別のワープ中や未知の id は false）と、ツールバーの「ワープ: <id>」ボタン。`window.field.state()` で現在の scene・足元・向き・`warping`・`flags`（フラグの現在値）・`assist`（橙のラッチ `latched` と歩いた距離 `walked`）・`companion`（`visible`・現れる進み具合 `alpha`・画面の不透明度 `displayAlpha`）を読める。時間計算は `game/fieldWarp.ts`（`sampleWarp`）
- 電車内など動く背景（#864、optional）: 電車内は「普通の歩行マスクのシーン」に次の 2 つを足して表す（電車専用の分岐は無い）。`scenes.<id>.shake: { amplitudeY, periodMs }` は走行中の揺れで、**描画だけ**を上下に揺らす（足元・マスク判定・移動は揺れない。`periodMs` 既定 600。揺れた分、画面の上下端に背景の外の黒が最大 `amplitudeY` px 見える。見せたくなければ、拡張点として揺れ中だけ背景の scale を `amplitudeY` 分だけ少し上げる／オフセットを背景の端でクランプする、のいずれかで隠せる（現状は挙動を変えていない））。`scenes.<id>.scroll: { image, speed, y? }` は窓の外の流れる景色で、背景より**奥**に横へタイル敷きして `speed`（背景ピクセル/秒。負で左へ・0 で止まる）で流す（`y` は景色の上端、既定 0）。背景画像の窓の部分を透明にしておくと窓から見える。エンカウントは他のシーンと同じ `scenes.<id>.encounter` を書けば電車内でも出る（どのマップでも常に敵が出る）。計算は `game/fieldMotion.ts`（`shakeOffset` / `scrollOffset`）
- 条件付き通行（#862、optional）: 歩行マスクは**3 値**で、白=誰でも通れる・黒=誰も通れない・**橙（#FF9D00。R≥192・96≤G≤224・B≤96）=条件付き（車椅子だけ通れない）**。橙が無いマスク（既存）は従来どおり。橙のセルは、最上位の `assist` の `requires`（フラグ名。配列なら全部真）が成り立つ間だけ通れる（②が③として扱われる）。成り立たなければ黒と同じ。通れるようになった橙へ進もうとする（足元が橙の上、または進行方向 12px 先が橙）と、`companion`（`sprites` に `up|down|left|right` 各 3 コマ・`height` 任意・`cycle` / `idleFrame` 任意＝主人公とは別に書く歩行周期、番号の数え方と書式は設定 JSON の主なキーの `player` の項を参照。未指定は `[0, 1, 2]`・停止 0。歩行絵のスプライト。最上位 `spriteStyle: "acrylic"` なら主人公と同じくアクスタ。NPC（#861）も同様）が主人公の**後ろ**（向きの反対側に `offset` px。既定 40）へフェードイン（`fadeMs`、既定 200）して押す向きで付き添い、橙を抜けるとフェードアウトする。橙の上は押されて遅い（`speedFactor`、既定 0.7）。通行の「例外の場所」は設けない（通したくない所はマスクを黒にする）。橙の上では通行の状態が渡り切るまで固定される（詳細は下の「橙の上でのラッチ」）。`companion` を省略すると、同行者は出さず、通れるだけ（立って歩ける時期など）
  - **実体／半透明**: `assist.ghostWhen`（フラグ名）が真の間、同行者は半透明（`ghostAlpha`、既定 0.5）で出て、押されず通常の速さで一人で通れる（相方の死後。演出の有無を別フラグにせず、表示の指定で表す。`requires` は成り立ったままにする）
  - **拒否→説得→通過への差し替え**: `assist.unless`（フラグ名）が真の間は、`requires` が成り立っていても橙は通れない。橙へ進もうとした瞬間（通れない状態の端リンクが断られたときも。下の「端リンクの到着」）に `window` へ `CustomEvent("field:assist-blocked", { detail: { scene, pos, reason: "held" | "locked" } })` が 1 回出る（押しっぱなしでは繰り返さず、入力が止まるか、出した場所から離れたら再び出る）。脚本はこれを受けて「拒否→説得」の会話を出し、`unless` を下ろして通す（通常の自動で押す動きを、直前に `unless` を立てるだけで差し替えられる）。`reason` は `held`（unless に止められた）/ `locked`（requires が未成立）
  - **橙の上でのラッチ（渡り切るまで固定）**: 橙へ入れるのは**通れる状態（`requires` が真かつ `unless` が偽）のときだけ**。通れない間は橙を壁として扱い、入ろうとした瞬間に上の `assist-blocked` が 1 回出る。一度橙に入ったら、橙を抜けるまで通行の状態を**固定（ラッチ）**する。橙の途中でフラグ（`requires` / `unless`）が変わっても、渡り切るまで同行者・通行は変わらず、`assist-blocked` も出ない。**脚本は「橙に入る前にフラグを決める」**（橙の途中でフラグを変えても、渡り切るまで反映されない）。`ghostWhen` は固定の対象外なので、橙の途中で切り替えると速度（ghost で倍率なし）と同行者の透明度がその場で変わる。ラッチ中は、橙から 4px 以内の白でも速度倍率がかかる。ラッチ中は橙の中で戻ることもでき、詰まらない。ワープの `at`・開始位置で最初から橙の上に置かれたときも、同じラッチで抜けるまで歩ける（通れない状態の `at`・開始位置が橙の上だと、近い白へずらされるので、コンソールに警告を出す。橙を避けた位置にする）。判定は `game/fieldAssist.ts` の `stepAssistFrame`
    - **ラッチが解けるとき**: 足元が橙でなく、かつ橙から `ASSIST_LATCH_REACH`（4px）以内にも橙が無いとき。さらに、最後に橙を踏んでから、橙に挟まれていない白の上を `ASSIST_LATCH_WALK`（8px）を超えて歩いたとき（橙の縁に沿った白を歩き続けて、別の面から橙に入って渡る、ができないように）。橙を踏むと歩いた距離は 0 に戻る。渡り切って橙から離れたあとに通れない状態にすると、橙には再び入れない。橙の縁のすぐそば（8px 以内）では、渡り切った直後に限り別の面から入れることがある
    - **橙に挟まれた白**: 同じ軸の両側 8 セル以内に橙がある白（橙と橙の間の白が 8px 以下の隙間・踊り場）は、橙の一部として扱い、ラッチを保つ（歩いた距離も数えない）。橙の間の細い白で閉じ込められない
    - **橙からしか入れない白（踊り場・橙に囲まれた島）**: 白（橙を壁にした 4 近傍）の連結成分のうち、start・ワープの `at`・リンクの帯のどれにも通じていず、(a) 橙の向こうで通じている別の白の成分が 2 つ以上ある（橙と橙の間の踊り場。手すりで橙が割れた 1 本の階段や、同じ広場へ下りる 2 本の階段は、向こうの白が 1 つなので数えない）か、(b) 橙にしか接しない（黒・画像の端に接しない。橙に囲まれた島）もの（広さに依らない）は、シーンの読み込み時に求め（`findLatchHoldWhite`）、ラッチ中はその上でラッチを保つ（歩いた距離も数えない）。そこへは橙を通ってしか入れないので、橙の途中で通れない状態に切り替わっても、まっすぐ歩けば橙の続きとして渡り切れる（または元に戻れる）。橙で塗る必要はなく、警告も出さない。橙の向こうの白が 1 つだけで黒にも接する白（橙の先の行き止まりの広場。階段の途中に黒い手すりがあって橙が複数に割れていても同じ）は対象外で、渡り切った後は通れない状態では橙へ戻れない。橙を通って出た先の白では従来どおりラッチが解ける。薄い橙（数 px）を 1 フレームで飛び越えて足元が橙に乗らないまま保持の白に入っても、保持の白の上にいる間はラッチ中として扱う（拒否にしても閉じ込められない）。保持の白の上では橙の上と同じく速度が 0.7 倍になり、同行者が出続けるので、広い保持の白では見た目に出る。リンクの帯の判定は `whiteReachableFromEdge` と同じく橙で止まり（帯の中の薄い橙の向こうの白は安全な白にしない）、戻りリンクの無い片道リンクの到着点（画面中心）も安全な白に含める
    - **残る限界**: start・ワープの `at`・リンクの帯のどれかに通じている白は保持の対象外で、橙の縁沿いの白と同じ扱い（橙から 4px 以内、または最後に橙を踏んでから 8px 以内を超えると解ける）。踊り場に start・ワープの `at`・リンクの帯が通じていると、その踊り場は保持されず、橙に挟まれた幅 9px 以上の白では途中で通れない状態にすると留まることがある（橙に挟まれた幅 8px 以下の白は従来どおり保たれる）
    - **シーンをまたぐ階段**: 端リンクで橙の階段が次のシーンへ続くときも、ラッチは渡り切るまで保たれる。ただし引き継ぐのは、足元が橙・橙に挟まれた白・橙からしか入れない白にいるときだけで、渡り切った後の白（橙の脇でラッチが残っているだけ）では引き継がない（B 側で通れない状態なら橙の向こうに置かれず、下の「端リンクの到着」の判定になる）。A の階段の途中で通れない状態にして上端まで進むと、B 側は橙の上に着地して続きを渡り切れる（着地は新しいラッチ。歩いた距離は 0。ワープではラッチを持ち越さない）。ラッチしていない通れない状態の着地は、下の「端リンクの到着」のとおり。配置上の注意: A 側の橙が端から `edgeThreshold` より手前で終わっていると、階段の途中で通れない状態にして端へ出ても、渡り切った白（橙の脇）は引き継がれず、B 側で断られることがある（橙は端まで伸ばすか、端から `edgeThreshold` 以内で終わらせる）
  - **端リンクの到着**: 戻りリンクがある端リンクの着地点は、**通れる状態**なら橙も歩ける扱いのマスクで探す（橙の階段が端に接していても白へずらされない）。橙の上に着いたら、押されて渡る状態でラッチして続ける。**通れない状態**（橙を含むマスクのとき。橙の途中でラッチ中なら通れる状態として扱うので、上のとおり橙の上に着く）は、橙を除いたマスクで着地点を探し、その点が「来た端の帯（端から `edgeThreshold` の幅）の白から、橙を通らずに（4 近傍で）たどれる白」に入らなければ（帯の白のうち、端から垂直な一直線に橙があるものは、橙の向こう側なので起点にしない。黒い縁は越えてよい）、帯から辿れる白のうち予定点に最も近い所へ置く。辿れる白がひとつも無いときだけ、**移動自体を断る**: 同じリンクを無効化して（その端へ向かう入力が途切れるまで再発火しない）元のシーンに残り、`assist-blocked` を 1 回出す（`reason` は `unless` が真なら `held`、そうでなければ `locked`）。橙で隔てられた向こう側の白へは置かない。来た端の帯に歩ける白が無い（橙だけ・黒い縁が帯より厚い）ときも断る。この判定の都合で、橙を含むシーンへ渡る端は、端から `edgeThreshold` の幅に歩ける白を残しておく。戻りリンクの無い片道リンクは「来た端」が決まらないので、この判定はかけず、画面の中心の近くを、通れる状態なら橙込み・通れなければ橙を除いて探す。橙を含まないマスクは従来どおり（判定なし）。断る場合も、シーンの読み込みの暗転が 1 回かかる。判定は `resolveEdgeArrival`（純関数）、後始末は `refuseEdgeLink`
  - **到着位置**: ワープの `at` と開始位置は、橙を通れる状態なら橙も歩ける扱いのマスク（`arrivalMask`）で近い歩ける点を探す（橙の階段が画像の端に接していても、白へずらされない）。通れない状態では橙を除いて探す。端リンクの到着点は上の「端リンクの到着」のとおり
  - **フラグ**: 最上位の `flags: { <name>: true|false }` が名前と初期値の宣言（名前は任意の文字列。`"` 等を含んでも動く）。`assist` の `requires` / `unless` / `ghostWhen` は宣言済みの名前だけ指せる（誤記は読み込みエラー）。脚本が変える口は `window.field.setFlag(name, bool)`（未宣言は false を返して何もしない）・`getFlags()`、手で試すツールバーの「フラグ: <name>」チェック。`afterEvent` を入れると、押されて通れる
  - 計算は `game/fieldAssist.ts`（`evalAssist` / `stepAssistFrame`（1 フレーム分の判定）/ `resolveEdgeArrival`（端リンクの着地。通れない状態では来た端の帯から辿れる白かを判定し、辿れなければ最寄りの辿れる白へ置き直し、辿れる白が無いときだけ断る）/ `edgeArrivalPassable`（端リンクの着地を通れる状態として扱うか。ラッチ中は足元が橙・橙に挟まれた白・保持の白のときだけ引き継ぐ）/ `findLatchHoldWhite`（橙からしか入れない白）/ `isPinched`（橙に挟まれた白）/ `whiteReachableFromEdge` / `refuseEdgeLink` / `arrivalMask` / `companionWanted` / `blockedAttempt` / `companionPosition` / `stepCompanionAlpha` ほか）と、`fieldWalk.ts` の `maskFromRgba`（3 値）・`maskWithAssist`。「歩行マスクと足元を表示」で橙のセルは半透明の橙で出る
- エラー表示: 背景とマスクの大きさが違うシーンは読み込み失敗としてエラーを画面に出す。`start` の近くに歩ける点がなければ警告を出す。遷移先に歩ける点がない、またはシーンの読み込みに失敗したときは、遷移を中止して元のシーンに留まり、エラーを出す（その端へ向かう入力が途切れるまで同じリンクは再試行しない）。画像の fetch が失敗したときは URL と CORS（`Access-Control-Allow-Origin`）の可能性を添えて表示する。モンスター・味方の `hp` は 1 以上
- 戦闘の演出（`battle`、#883）: `presentation`（`dq`/`ff`。`ff` は踏み出して斬る・のけぞり・ダメージ数字・技名だけのメッセージ窓。`layout: "side"` のときだけ効く。呪文・アイテムは下の「戦闘の候補窓」で設定できる。わざ（`skills`）は設定 JSON に書けば出る）・`windowStyle`（`dark`/`ff-blue`）・`commandLayout`（`grid`/`cross`。`cross` は `side` のときだけ）・`atb`（`"on"`/`"off"`）・`atbMode`（`wait`/`active`。`atb: "on"` のときだけ使う、既定 `wait`）。`transition`（`none`/`ff`/`ff-mosaic`。エンジンの `battle_transition` と同じ戦闘の開始・終了の画面遷移 (sit-by-me#55)。エンカウントでズーム・暗転して戦闘へ、終了は黒を経由してフィールドへ戻る。演出中は歩行・タップ・決定キー（会話）・ワープ・吹き出し・二重エンカウントを無視。不正値は読み込みエラー、未指定は `none`＝従来どおり即切替。時間・ズーム量は #803 待ちの仮値）。`motion`（`default`/`snappy`。戦闘設定 JSON（上の節）の `motion` と同じプリセット (#956)。`presentation: "ff"` かつ `layout: "side"` のときだけ効き、`snappy` は 2 桁以上のダメージ数字の桁バウンス・候補窓の開閉の動きなどが付く。効かない組（`dq`、または `layout: "front"`）で書くと警告。未指定は `default`＝従来どおり）。`enemyList`（`off`/`window`。本編の `battle_enemy_list` と同じ敵名ウィンドウ (#954)。`presentation: "ff"` かつ `layout: "side"` のときだけ効き、`window` を効かない組で書くと警告。不正値は読み込みエラー、未指定は `off`＝従来の足元ラベル）。設定 JSON で `ff` / `ff-blue` / `cross`（`commands` は たたかう・じゅもん・どうぐ・にげる、`spells` / `items` を持つ）/ `atb: "on"` / `transition: "ff-mosaic"` / `enemyGrid: "4x2"`（`monsters.<id>.size` つき）/ `motion: "snappy"` などを有効にできる (sit-by-me#54 / sit-by-me#56 / sit-by-me#57 / sit-by-me#62 / sit-by-me#65)。`commands` に `skill` を入れるときは設定 JSON に `skills` を足す。値は本編の `battle_presentation` / `window_style` / `battle_command_layout` / `battle_atb` / `battle_atb_mode` / `battle_transition` と同じ。不正値は読み込みエラー。`layout: "front"` で `presentation: "ff"`／`commandLayout: "cross"` を書くと、効かない組として画面とコンソールに警告が出る（読み込みは成功）。未指定は従来どおり（`dq`・`dark`・`grid`・ターン制）。`logicalSize`（`"1920x1080"`・sit-by-me#52）: 戦闘をフィールドと同じ 1920×1080（16:9）の論理キャンバスに固定する（`width` / `height` は 1920 / 1080 に上書き。UI は高さ 450 基準の設計値を 2.4 倍、表示は 16:9 の等比 contain で戦闘中はツールバーを隠す）。不正値は読み込みエラー、未指定は従来どおり `width` × `height`（既定 800×450）の可変レイアウト。
- 戦闘のエフェクト重ね（RPG モードの frontmatter `battle_effects: <JSONパス>`、#941）: JSON は戦闘設定 JSON（上の節）の `effects` と同じ書式（トップレベルが種類名 → シート宣言）。パスは `assetBaseUrl` 直下からの相対で、読めない・不正は警告（`[name-name] battle_effects: …`）して無視する。`battle_layout: side` と `battle_presentation: ff` のときだけ出る。JSON は `load()` から非同期に読むので、直後に始まる戦闘にはまだ出ないことがある
- 戦闘のエフェクト重ね（`battle.effects`、#936）: 戦闘設定 JSON（上の節）の `effects` と同じ書式（画像の相対 URL は `assetBaseUrl` の images 配下）。`presentation: "ff"` のときだけ効き、`dq` で書くと効かない警告が出る。不正な種類は警告して無視（読み込みは成功）
- 感情吹き出し（トップレベルの `emotions`、#937）: 種類名（`"!"` `"?"` `"..."` など自由。1〜16 文字。絵文字は 1 文字）ごとに `{ "image", "frames", "columns", "frameMs", "durationMs", "offset", "scale", "motion" }`。`image` だけ必須（`frames` 既定 1 = 1 枚絵。コマ割りシートは `frames` と `columns` で切り出し、`frameMs` ごとにコマを送り、表示時間のほうが長ければ繰り返す）。`durationMs` 既定 1200（経つと消える）、`offset` 既定 `{ "x": 0, "y": 0 }`（人物の頭の真上に吹き出しの下端中央を置いた位置からのずらし。y が負で上）、`scale` 既定 1（1 = 画像のコマの大きさのまま）、`motion` は `none`（既定）/ `pop`（小さい所から跳ねて大きくなる）/ `fade`（表示時間の最後の 300ms で薄くなって消える #943）。画像の相対 URL は `assetBaseUrl` の images 配下。種類は別ファイルの JSON にも書け、設定のトップレベル `emotionsUrl`（`field_emotions` と同じ形。相対パスは他のアセットと同じ規則）に指すと起動時に読み込んでインラインの `emotions` とマージする（同名は**インライン優先**。取得失敗・不正は警告して無視、未指定は従来どおり）。不正な種類は警告して無視、画像が読めない種類は警告して出さない（フィールドは止まらない）。見た目だけで歩行・エンカウントには関与しない。出す口は、ツールバーの種類ボタン（同行者がいれば「同行者 …」も）と、ブラウザのコンソールから `window.field.showEmotion("player" | "companion" | "npc:<id>", "!", 300)`（第 3 引数の持続 ms は任意で、その 1 回だけ宣言の `durationMs` を上書き。小数は切り捨てて 1 以上のときだけ採用し、10000 を超えれば 10000 に収め、0 以下・0 超 1 未満・非数・省略は宣言どおり。出せたら true。同行者が出ていないとき・未宣言の種類・戦闘中は false。同じ人物に続けて出すと置き換わる。同行者の吹き出しは同行者の不透明度に合わせて薄くなる。シーン遷移・ワープでは、主人公・同行者の吹き出しは消えず持ち越す（NPC の吹き出しは遷移で消える。別シーンの同 id の NPC に乗り移らない）。同行者が消えている間は見えず時間だけ進み、再び現れたときに残り時間があれば出る）。`window.field.emotions()` で進行中の吹き出しを読める。脚本からは、NPC の `[イベント]` の中の `[感情: 対象, 種類(, 持続=ms)]`（#946）でも出せる（対象は `主人公` / 同行者〔設定 `companion.name` か固定名 `同行者`〕/ そのシーンの NPC の話者名。未宣言の種類・対象不明はコンソールに警告して無視。台詞は止まらず出したらすぐ次へ進む）。`showEmotion` の第 1 引数に NPC は `"npc:<id>"`（設定の NPC の `id`）で指せる。通常のノベル再生では `[感情:]` は無視され、開発ビルドではコンソールに警告が出る
- 設定 JSON の主なキー: `startScene` / `start`（初期の足元）/ `speed`（背景ピクセル/秒）/ `edgeThreshold` / `edgeContact`（`"body"` 既定 | `"foot"`）/ `assetBaseUrl`（指定時は RPG の画像と同じく `${base}/images/...` に解決 #746）/ `player.sprites`（`up|down|left|right` それぞれ 3 コマの URL。斜めの `upLeft|upRight|downLeft|downRight` と `mirrorOf` は optional、下の項）・`height`（主人公の表示高さ・背景ピクセル。既定 96。足元＝スプライト下端中心は大きさで変わらない）・`frameMs` / `cycle`（主人公の歩行周期。コマ番号 0〜2（0 始まり。0=1 コマ目・1=2 コマ目・2=3 コマ目）を 1〜16 個並べた配列。既定 `[0, 1, 2]`。1・3 コマ目（番号 0・2）が接地、2 コマ目（番号 1）が通過の立位素材は `[0, 1, 2, 1]` で左右交互になる。車椅子の主人公のようにこぐ 3 コマの素材には書かない。sit-by-me#59）/ `idleFrame`（止まっているときのコマ番号 0〜2、同じく 0 始まり。既定 0＝1 コマ目。立位は 1＝通過コマの 2 コマ目。2 にすると 3 コマ目の接地Bで止まるので注意。`cycle` と `idleFrame` は組で書く＝`cycle` だけだと停止は 0 のままなので警告が出る。不正な値は警告して既定に戻す。同行者には引き継がれず、同行者は `companion.cycle` / `companion.idleFrame` に同じ書式で別に書く）/ `scenes.<id>`（`background`・`mask`・`foreground`＝前面レイヤー（#866）・`shake` / `scroll`（#864）・`links[]`＝`{ edge, range, to }`・`playerHeight`＝そのシーンだけの表示高さ。未指定は全体の `player.height`。大きさを変えても足元・歩行マスク判定・端リンク判定（`edgeContact` が `"foot"` のとき。`"body"` では表示高さが身体の範囲として効く）・移動速度は変わらない #810）
- NPC の脚本（#841 段階2、optional）: トップレベル `scriptUrl`（脚本 `.md` の URL。相対パスは `emotionsUrl` と同じ規則）と、NPC の `scene`（`[イベント <name>]` の名前）。起動時に脚本を fetch → wasm の `parseMarkdown`（`scriptUrl` があるときだけ動的 import）→ `[イベント]` を集め、話しかけた NPC の `scene` のイベントを `EventRunner` で実行する（台詞・ナレーション・待機。`[NPC移動:]` `[戦闘:]` と仲間の命令も実行できる）。複数行の台詞は Enter / Space / Z かタップで 1 行ずつ送り、最後で閉じて移動再開（`[待機:]` の間も会話中）。`scene` 未指定・脚本やイベントが無い・取得失敗の NPC は固定の `line`（読めないときはコンソールに警告）。`scriptUrl` / `scene` が無ければ従来と同一。`scene` と脚本の照合は起動時（脚本の読み込み後）に 1 回だけ行い、見つからない `scene`・台詞（Dialog / Narration）が 1 つも無いイベント・`scriptUrl` が無いのに `scene` を書いた NPC を、コンソールと画面上部の通知に警告する（話しかけるたびには出さない）。脚本は起動時に（歩行絵・背景などと並行して）読み込み、タイムアウトは無い（画像の読み込み `loadBitmap` と同じ方針）。書式は spec の「脚本 `.md` で書く」、純粋関数は `game/fieldScript.ts`、設定の検証は `config.ts`（`scriptUrl` / `parseNpcs` の `scene`）。
- イベントの仲間（#1269）: 脚本の `[仲間移動:]` `[仲間配置:]` `[仲間合流]`（書式と扱いは spec の「仲間が分かれて歩く」）。手書きの設定 JSON では味方の `party[].walk: { sprites: { up, down, left, right }, cycle?, idleFrame? }` が歩行絵（`characterForms` があれば `character` / `form` から自動で入る）。`window.field.state().party` で出ている仲間の `id`・足元・向き・`moving` を読める。実行の状態は `field/fieldParty.ts`、命令の順序は `game/eventRunner.ts`。
- 設定の受け口の拡張（#1118、親 #1096。これらのキーを書かない既存の `?config=` は出力・挙動・警告とも不変。既存 JSON に書かれていた `party[].id` と `monsters.*.actions` / `loot` などは、従来は黙って無視されていた＝書いてあれば今後は効く）: `party[].id`（非空文字列。無ければ従来の `party1`, `party2`, …。`characterForms` の既定 ID と同じ規則）、`monsters.<id>` の `actions` / `counters` / `onDeath` / `affinity` / `loot`（型だけ見て敵へ透過。解釈は `enemyAi.ts` / `affinity.ts` / `loot.ts`。型が合わないものは出さない）、最上位 `startFacing`（`up` / `down` / `left` / `right`。開始時の主人公の向き。セーブ復帰が優先。不正は警告して無視）。呼び出し側の口として `parseConfig(raw, baseUrl, { scriptProvided: true })`（脚本を設定の外から渡すとき「scriptUrl がありません」の警告を出さない）と `startFieldGame({ scriptEvents })`（あれば `scriptUrl` の取得をせずこの `[イベント]` を使う。起動時の `scene` 照合もこちらに対して行う）。脚本を設定の外から渡すときは、呼び出し側が `parseConfig` の `scriptProvided` と `startFieldGame` の `scriptEvents` の両方を渡す（片方だけだと警告が残る・脚本が使われない）。型が合わない `monsters.*` の上記キーは警告して無視し、`party[].id` の重複は読み込みエラー（id はセーブ・形態・刀の owner のキー）。純粋関数は `field/scriptSource.ts`。`dispose` は `window.field` が自分の置いたものであるときだけ消す（`field/windowField.ts`）。
- 会話窓のスタイル（#840 1本目、optional）: トップレベル `dialogStyle`（`"ff"` のみ）と `dialogMsPerChar`（1 文字あたり ms。0 = 即時表示、上限 1000）。`ff` は窓を画面上部（上端 4%・高さ 34%＝上半分に収まる。画面サイズに追従）に固定し、戦闘窓と同じ ff-blue（帯状グラデーション・白枠・黒い影の文字）で 1 文字ずつ出す。ただし `battle.windowStyle` を書いた作品は、この上部固定ではなく設計どおりの窓になる（下記）。発話者名は表示しない（名札もインライン名も無し。台詞本文だけ）。会話中は感情吹き出しを窓より手前に出す。窓に入りきらない台詞は改ページする（#840 2本目）: 窓の高さ・文字サイズから 1 ページの行数を決め、ページ末で右下の ▼ を点滅して止まり、決定操作で次のページへ（最終ページに ▼ は出ない・自動送りなし）。台詞は改行で段落に分けてから折り返す（従来の窓の折り返しは変えない）。速度の既定は戦闘ログと同じ 30ms。未指定は従来の下部の窓（変化なし）。不正な値は警告して無視。`window.field.state().dialog` に `typing`（文字送り中か）と `rect`（窓の矩形）、`page` / `pages`（台詞の何ページ目か・全部で何ページか。1 始まり、ff 以外・会話外は 0/0）、`awaitingPage`（次のページを待って ▼ を点滅中か）が加わる。`state().emotionHost` は感情吹き出しの層の置き先（ff の窓の会話中だけ `'stage'`＝窓の手前、それ以外は `'world'`）。`dialogStyle` を書かなければ従来の窓（A/B は設定を書き換えて確認）。**設計どおりの会話窓 (#1153)**: `window_style` を書いた一枚絵フィールド作品の会話窓は、`dialogStyle` の有無に関わらず、`ff-blue`（戦闘窓と同じ青の帯状グラデーション）または `dark`（黒単色）・白枠・白文字で、幅94%W・高さ28%H・画面端から3%H。主人公の足元 y が H/2 より下なら上側、それ以外（ちょうど中央を含む）は下側に出る（アクスタと重なる側は反対側へ）。上下は会話の開始時に決めて固定し、イベントで主人公が動いたあとのページ送りでだけ再判定して0.15秒でスライドする。話者名は窓内の左上に1行（外側タブにしない。時間制限中に上側へ出るときは左の残り時間を避けて16%W以降から）。窓の表示中は感情吹き出しを出さない。1文字ずつ・改ページは ff と同じ。`window_style` 未指定の作品、`dialogStyle: ff` だけの作品（上部固定・名前なし・ff-blue）、ノベル・adv・RPG モードは従来どおり。`state().dialog.rect` は上下どちらでも、いま見えている窓の矩形（スライド中は途中の値）。
- 会話窓の文字サイズ・高さ・話者名の見せ方（#1184、optional）: トップレベル `dialogFontSize`（`"battle"` = 戦闘のメッセージ窓と同じ大きさ。`"normal"` は未指定と同じ）、`dialogWindowHeight`（画面高さ比。上限 0.6・下限は文字サイズで決まる（normal ≒ 0.154・battle ≒ 0.202）。既定 0.28）、`dialogNameStyle`（`"large"` / `"plate"`。`"inline"` は未指定と同じ）。`battle.windowStyle` を書いた作品の設計どおりの窓だけに効き、互いに独立。不正な値は警告して無視。
- 歩行スプライトのアクスタ化（sit-by-me#58 / #861 の一部、optional）: 最上位 `spriteStyle: "acrylic"`（`"none"` または未指定 = 従来の歩行絵そのまま。それ以外は警告して無視。**戦闘の `battle.spriteStyle` とは独立**で、どちらも指定できる）で、**主人公・同行者・NPC**の足元に、戦闘と同じ透明アクリルの板・台座・地面の影を付ける。絵の Sprite は従来どおり足元（スプライト下端中心）基準で置いたまま、その**下**に板・台座・影を同じ足元へ重ねる追加の層なので、足元座標・歩行マスク判定・端リンク・移動速度・前面レイヤーとの前後・同行者の前後は変わらない（見た目だけ）。台座は足元から下（手前）へ広がり、左右反転する向き（`mirrorOf`）では板・台座も同じ足元で反転する（影は光の向き＝右へ倒れたまま）。表示高さ（`player.height` / `playerHeight` / `companion.height`）は絵の高さのまま（板と台座はその外側に付く）。**台座・影の大きさは表示高さだけで決まり**、横長の絵やコマ送りで縦横比が変わる素材でも伸び縮みしない（絵が台座より横へはみ出すだけ）。解像度は DPR 対応（`resolution = min(dpr, 2)`）にそのまま乗る。**NPC にも効く**（NPC は向きで立ち絵が変わっても板・影が差し変わり、別シーンの NPC の分は隠れる）。板・影は絵ごとに 1 回だけ作って共有する（canvas が使えない環境では板・影なしで台座だけ Graphics で描く）。部品の生成と配置は戦闘と共通（`game/acrylicParts.ts`）。試すには設定 JSON に `spriteStyle: "acrylic"` を書いて開く（同行者・NPC も含めて有効）
- 最終合成の上下チルトシフト（#885、optional）: 最上位 `tiltShift: "on"`（`"off"` または未指定 = 従来の描画のまま。それ以外は警告して無視）で、背景・キャラ・前景・感情吹き出しをすべて描いた最終合成（`world`）へ上下のチルトシフトを 1 回だけ掛ける。画面中央の操作域は鮮明のまま、上端・下端へ向かうほど強くぼかす（上下対称。端のキャラもぼける）。会話窓・フェード・戦闘画面はぼかさず、戦闘背景の DoF（`backgroundDof`）にも影響しない。揺れ（`world.y`）で領域がずれないよう、フィルタは `world` を束ねた外側の箱に画面固定で掛ける。鮮明域・最大ぼかし半径は `frontend/src/game/tiltShift.ts` の `TILT_SHIFT_*` 定数、シェーダは `TiltShiftFilter.ts`。試すなら設定 JSON に `tiltShift: "on"` を書いて開く
- UI 部品の画像（#1067・#1087、optional）: 最上位 `ui: { handImage, selectMarkImage, markScale }`。`handImage` = 手のカーソルの画像（右向き。フィールドメニューと戦闘メニュー共通。高さは従来のドット手に合わせ縦横比を保つ）、`selectMarkImage` = 戦闘の「選択中」の印の円錐の画像（頂点が下。従来の白い三角の枠に収めて `markScale` 倍。既定 2、0 超〜10）。URL は他の画像と同じく `assetBaseUrl` 基準。未指定は従来のドット手・白い三角。不正な値は警告して無視、読み込み失敗は警告して従来の描画に戻る。拡大率を撮り比べるなら `markScale` だけを 1.5 / 2 / 3 に変えて開く 画像の手（`ui.handImage`）は、絵から指の位置を検出できないため、指の先を画像の高さの 0.25 と仮定して置く（#1188）。実際の白い手袋の指は高さの約 0.135 にあり、文字の縦中心より約 0.11×手の高さ上に来るが、文字の範囲内に収まる。
- アクスタの台座の奥側の縁（#1187、optional）: 最上位 `spriteBaseBackEdge: "same" | "thin"` と `battle.spriteBaseBackEdge`（歩行・NPC・メニューと戦闘で別々に指定。frontmatter `sprite_style_base_back_edge` は両方へ同じ値を出す）。`"thin"` のとき、アクスタの台座の丸の奥側の弧を手前より薄い線にする。`"same"`・未指定は従来（キーが出ない）。不正値は、最上位では警告して無視、`battle.` では設定エラー（hard error）。`spriteStyle` とは独立
- フィールドメニューの使用成功の文（#1185、optional）: 最上位 `menuUseMessage: "on" | "off"`。`"off"` のとき、メニューでどうぐ・まほうを使って**成功した**ときの文（説明バー・案内帯）を出さず、HP/MP の数字の更新だけで見せる。失敗の文（MP 不足など）と、そうび・アプリストアの成功の文は対象外で常に出る。未指定・`"on"` は従来どおり出す。不正な値は警告して無視（出す）。frontmatter では `field_menu_use_message: on|off`
- フィールドメニューのステータス画面の配置（#1191、optional）: 最上位 `menuStatusLayout: "line" | "ff"`。`"ff"` のとき、ステータス画面を FF5・FF6 風に領域へ分けて並べる（左に人物の絵の枠、右に名前・Lv / HP・MP の大きな数字 / 能力値の 2 列の表 / 追加行）。未指定・`"line"` は従来の 1 列。不正な値は警告して無視（1 列）。ほかの画面・キーには影響しない。frontmatter では `field_menu_status_layout: line|ff`
- フィールドメニューの経験値の表示（#1186、optional）: 最上位 `menuExp: "on" | "off"`。`"on"` のとき、左のパーティ枠の各人に「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」を出す（経験値表 `party[].levelUp.expTable` を持つ人物だけ）。未指定・`"off"` は従来どおり何も足さない。不正な値は警告して無視（off）。他のキー（`menuStatusLayout` など）とは独立。frontmatter では `field_menu_exp: on|off`
- NPC（#841 段階1、optional）: シーンの `npcs: [{ id, name, x, y, sprite | sprites, height?, facing?, line, scene? }]`（`scene` は段階2の脚本。上の項目）。`x` / `y` は足元（背景ピクセル）。見た目は `sprite`（単一画像。向きで絵は変わらない）か `sprites`（`player.sprites` と同じ `up/down/left/right` × 3 コマの歩行絵。立ち止まりは 1 コマ目で、向きに応じて切り替わる）のどちらか 1 つ（両方・どちらも無しは不正）。`height`（背景ピクセル。省略 = そのシーンの主人公と同じ高さ）、`facing`（`up/down/left/right`。省略 = `down`）、`line` は話しかけたとき DialogBox に出す**固定の 1 行**（空は不正）、`id` はシーン内で一意、`name` は DialogBox の名前欄。不正な NPC は読み込みを止めず、画面とコンソールに警告を出してその NPC だけ無視する（`npcs` が配列でない場合は全体を無視）。**未知のキー**（スペルミス。例 `heigth`）は警告して無視するが NPC は残す。**足元が歩行マスク外**（歩けない位置）の NPC は、そのシーンに初めて入ったときコンソールに警告するだけで残す（話しかけが届かない・近づけない恐れがあるため位置を見直す）。`npcs` を書かなければ従来と完全に同じ。**描画**: 主人公・同行者・NPC は**足元 y の同じ式**（`feetDepthZ`）で前後が決まる（主人公は z=10 固定。足元が主人公より下なら 10.5〜10.9、同じか上なら 9.5〜9.9。同じ側では足元 y が大きいほど手前。前面レイヤー #866=z 20 より常に奥）。**当たり判定**: NPC の足元を中心とする半径 32（背景ピクセル）の円に主人公の足元は入れず、斜めに押しつけると円周へ射影されて円に沿って滑り（止まらない・円の中には入らない。正面でも円周ぴったりまで寄れる）、射影先が歩行マスク外・別の NPC の円内ならその歩みだけ止まる（歩行マスクの判定と併用。「歩行マスクと足元を表示」でシアンの円で見える）。**話しかけ**: 決定キー（Space / Enter / Z）で、向いた方向（左右 60 度以内）の足元どうし 90 以内の最寄りの NPC に話しかける（円錐内の最寄りを優先。円錐内に誰もいなければ、NPC の円に触れていれば向きによらず）。NPC をクリック・タップすると、その NPC の 72 以内まで近づいてから話しかける（途中でキー入力・別の場所のクリックをすると取り消し、阻まれて 0.6 秒動けなければ、届く距離なら話しかけ、届かなければ諦める）。話しかけると主人公と NPC が向き合う。**会話中**: 既存の `DialogBox`（TopDown と同じ見た目）で名前と台詞を表示し、Enter / Space / Z かタップで、表示中なら全文表示・済んでいれば閉じる（開いた直後の同じタップでは閉じない）。会話中は歩行入力（キー・ポインタ）・クリックで近づく動き・エンカウント・端リンク・ワープ（`window.field.warp` は false）・ツールバーの「今すぐエンカウント」を止め、閉じると移動を再開する。`window.field.state()` の `talking`（会話中の NPC の id・無ければ null）・`dialog`（会話窓の `showing`〔表示中か〕/ `bgVisible`〔背景の箱が見えているか〕/ `text`〔いま見えている本文〕）・`npcs`（このシーンの NPC の足元・向き）で読める。**段階1の範囲外**: 分岐・NPC への感情吹き出しは段階3以降（#841。脚本の接続は上の段階2）。parser・wasm は変えない。純粋関数は `frontend/src/game/fieldNpc.ts`（当たり `stepMoveAroundNpcs`・話しかけ対象 `nearestTalkableNpc`・決定キーの判定 `decideTalkKey`〔npcs 無し・向いた先に NPC がいないときは `ignore` で、フォーカス中のボタンを Space で押せる。話しかけ成立・会話中だけフォーカスを外す〕・クリックで近づく途中の取り消し/着いた/stuck 判定 `approachBeforeMove` / `approachAfterMove`・入力停止の判定 `acceptsWalkInput` / `canStartTalk` / `canStartWarp`・会話窓の大きさ `dialogMetricsFor`・置き場所の点検 `npcPlacementWarnings`。奥行きの `feetDepthZ`〔`npcZ` / `companionZ`〕は `field/layers.ts`）、設定の検証は `field/config.ts` の `parseNpcs`、配線は `startFieldGame.ts`。
- 斜め 4 方向の歩行絵（#811、optional）: `player.sprites` に `upLeft` / `upRight` / `downLeft` / `downRight`（それぞれ 3 コマの URL）を足すと、向きを 8 方向で選ぶ。`player.sprites.mirrorOf`（例 `{ "upLeft": "upRight" }`）で、斜めの向きを、左右の相方（`upLeft`↔`upRight`、`downLeft`↔`downRight` のどちらか向き合う側だけ。上下違いは不可）の画像の左右反転で済ませられる（反転元は自前の画像を持つ向きで、同じ向きに自前の画像と `mirrorOf` は併記できない）。斜めの 4 方向が、自前の画像か `mirrorOf` のどちらかで全部揃っているときだけ 8 方向になり、1〜3 方向だけだと読み込みエラー。1 つも無ければ従来どおり 4 方向（移動ベクトルの支配軸）で、挙動は変わらない。8 方向の選択は移動ベクトルの角度を 45 度ずつに分け、直前の向きの区画だけ境界を 8 度広げて（ヒステリシス）、境界付近でチラつかないようにしている。`mirrorOf` の挙動（左側の斜め 2 方向を左右反転して描く）は、テスト用フィクスチャ `frontend/src/field/__fixtures__/dummyFixture.ts` を使う単体テストで確認する）
- 純粋関数は `frontend/src/game/fieldWalk.ts`（マスク判定・移動・向き・歩行アニメ・端のリンク・出現位置・前面レイヤーの覆い率）、`fieldWarp.ts`（ワープ演出の時間）、`fieldNpc.ts`（NPC の当たり・話しかけ・奥行き #841）、`fieldMotion.ts`（揺れ・景色の流れ）、`fieldAssist.ts`（条件付き通行・同行者）、設定の検証は `frontend/src/field/config.ts`、world の描画順・z（景色→背景→オーバーレイ→同行者→主人公→前面→感情吹き出し→マーカー。同行者は足元が主人公より下なら主人公の手前に入れ替わる）は `frontend/src/field/layers.ts` に定数で持ちテストで固定。**NPC 層（#841）**: NPC は独立した層でなく world の直下に置き、同行者と同じ `feetDepthZ`（足元 y の式）で z を付ける。主人公=10 を挟んで奥 9.5〜9.9／手前 10.5〜10.9 の範囲に収まり、前面レイヤー（20）・感情吹き出し（25）・マーカー（30）より常に奥、背景・オーバーレイ（1〜2）より常に手前、ブラウザ API 部は `startFieldGame.ts`

### ランダムエンカウント（#809）

一枚絵フィールドは、歩いた距離でランダムエンカウントし、既存の `BattleEngine` / `BattleScreen` で戦って、終わると同じ位置に戻る。

- 設定 JSON: `encounter`（`stepDistance`＝抽選 1 回分の歩行距離（既定 80）、`minSteps`＝戦闘後に飛ばす抽選回数（既定 3））/ `monsters`（id → `name`・`hp`・`atk`・`def`・`agi`・`exp`・`gold`・`sprite`・`poses`）/ `party`（戦闘に出す味方。`sprite` に主人公のポーズ画像、`poses` に戦闘ポーズ別の画像）/ `spells` / `items` / `skills`（戦闘の候補窓、下の節）/ `battle`（`layout`・`spriteStyle`・`background`・`width`・`height`、ほかに `motion`（sit-by-me#62）、`enemyGrid`・`enemyWindowOverlap`（#839）、`presentation`・`windowStyle`・`commandLayout`・`atb`・`atbMode`（#883、上の項））/ `scenes.<id>.encounter`（`rate`・`groups`。`background` は手書き JSON 互換で読み続ける）/ `scenes.<id>.battleBackground`（その場面の戦闘背景 URL。エンカウントの有無に依存せず、劇戦闘 `[戦闘: id]` でもエンカウント戦闘でも使う。解決順は `scenes.<id>.battleBackground` → `scenes.<id>.encounter.background` → `battle.background`。`[フィールドマップ … 戦闘背景=…]` から生成した設定はこのキーに出る #1168）
- 人物の形態から絵を導く (#1020。刀の指定も #1035 で導く。下の「刀の指定を目録から導く」): 設定の最上位 `characterForms: { root, manifestUrl }`（`root`＝人物素材のディレクトリ URL。`manifestUrl`＝目録 JSON の URL、相対は `scriptUrl` と同じ規則）があると、`party[].character`（人物 ID。例 `C002`）と `form`（形態。例 `elementary-wheelchair`＝時期 + 車椅子）を持つ味方の `poses` を、読み込み前に命名規則 `{root}/{C}/poses/{C}-{form}[-character]-{pose}.webp` から埋める（手書きの `sprite` / `poses` は導出で置き換える）。`player.character`（と `form`）を持ち `player.sprites` が無ければ、同じ人物の味方の形態で歩行絵 `{root}/{C}/walk/{C}-{form}-walk-{向き}-{1..3}.webp`（8 方向）も導く。立位の形態は歩行周期 `[0, 1, 2, 1]`・止まり 1、車椅子の形態は既定のまま（`player.cycle` を書けばそちらが優先）。**絵のファイル名を設定に並べない**。目録は `frontend/public/field/sit-character-forms.json`（sit-by-me の人物素材から `frontend/scripts/gen_sit_character_forms.py` が生成する。手で編集しない。素材が増えたら `cd frontend && uv run python3 scripts/gen_sit_character_forms.py <sit-by-me のルート>` で差し替える）。目録に無い形態は警告（console）して導出しない。純粋関数は `frontend/src/field/characterForms.ts`
  - **セーブの `rpg.party[].form` が設定の `form` に優先する**。時期・車椅子が違う局面（例 `teen-wheelchair`・`uniform`）から再開すると、その形態の戦闘ポーズと歩行絵になる（`?resume=` を読む前に形態だけ先に読む）。セーブの `form` が目録に無ければ警告して設定の既定へ戻す。セーブで `form` を指定した味方は、`window.field.rpg()` にも `form` が出る（指定の無い味方は設定の既定のまま出さない）
  - **版の優先ルール（人物単体版 `-character`）**: 形態ごとに版を丸ごと 1 つ選ぶ。(1) 基本 8 ポーズ（idle / ready / step / slash / cast / hurt / down / victory。weak は#1194 で追加、special・swing-windup・swing-followthrough は#1026 で受理され、絵があれば導出に含めるが、揃っている判定には使わない）が揃った `-character`（人物単体版。刀・斬撃の演出を含まない絵。演出は戦闘エフェクト `battle.effects`、刀の重ねは #1027）、(2) 基本 8 ポーズが揃った plain、(3) どちらも不完全なら実在ポーズの多い方（同数は plain）。版を混ぜない。**ただし目録で `plainBaked: true` の人物（C001）は plain へ降格しない**: C001 の plain には刀・斬撃の軌跡を絵へ焼き込んだ版が混じり得るので、`-character` が 8 ポーズ揃った形態だけ導出し、揃っていない形態（現状は `adult-wheelchair` / `midlife-wheelchair` / `teen-wheelchair`。plain だけが残る）は警告して導出しない（手書きの `poses` / `sprite` が残る）。C002〜C004 の plain は人物のみなので従来どおり plain を使う。`plainBaked` は目録の人物ごとの注記で、`gen_sit_character_forms.py` の `PLAIN_BAKED` が付ける。
  - **刀の指定を目録から導く (#1035)**: 設定の `characterForms.weaponRoot`（刀素材のディレクトリ URL。sit-by-me の `assets/images/weapons`）があり、目録の人物が `weapon`（`gen_sit_character_forms.py` の `DEFAULT_WEAPON` が書く既定の刀と候補の一覧）を持つと、`party[]` の `poses` に刀の予約キーが入る（`deriveWeaponKeys`）: `weapon`＝`{weaponRoot}/{C}/{刀の絵}`、`weapon-layers`＝`{root}/{C}/battle-layers.json`、`weapon-catalog`＝`{weaponRoot}/{C}/{C}-blade-candidates.json`、`weapon-structure`＝形態名に `wheelchair` を含めば wheelchair・それ以外は standing（車椅子の step が刀なしになるのは layers 側）。`weapon-overrides` は目録で `catalogOverrides: true` の人物（C001 の slash の刀別上書き）だけカタログを指す。刀の絵・layers・カタログのパスを設定に並べない。`party[].weapon` に刀の slug（例 `honebami`）かファイル名を書くと候補から選べる（候補名に `-slug-` を含むものの**最初の一致**を採る。部分一致で複数当たる slug は曖昧なので、ファイル名で書く。候補に無ければ警告して既定へ）。既定は C001=odenta-mitsuyo・C002=muramasa・C003=nagasone-kotetsu・C004=shichishito（最終割り当ては未決）。時期に依らず刀の絵は同じで、存在しない時期（目録に無い形態）は poses ごと導出せず刀も付かない。`party[].poses` の刀キーは設定の読み取りで `BattleEntity.weapon` に分かれる（`config.ts`）。C001 の swing 2 コマも他の人物と同じく導出し、除外はしない（#165 解消済み。C001 の刀も指定する。ready / slash / special の変換値がパディング基準で見切れ未検証な点は上の「C001 を使うとき」）。確認の手順は [状態を用意して起動する](./resume-demo.md) の「刀の確認」
  - **目録の再生成**: sit-by-me の人物素材が変わったら（例: 旧一体版 24 枚の削除 PR #223）、`cd frontend && uv run python3 scripts/gen_sit_character_forms.py <sit-by-me のルート>` で目録を再生成してコミットする（絵が消えた形態を導出し続けて 404 になるのを防ぐ）。入力は sit-by-me の人物素材のファイル名だけ（`assets/images/characters/C00x/{poses,walk}/`、刀は `assets/images/weapons/C00x/` と `characters/C00x/battle-layers.json`）で、絵の中身は読まない。出力は `frontend/public/field/sit-character-forms.json`（引数で出力先も指せる）。生成のあと `frontend/` で `npx prettier --write public/field/sit-character-forms.json` を実行して整形する(生成物は 80 桁を超える配列が prettier で複数行になる。同梱 JSON はこの整形後の形)。**`POSES`（ポーズの並び）は `battleMotion.ts` の `BATTLE_POSES` と、sit-by-me 側 `scripts/field_md.py` の `poses_order` と同じ並びにそろえる**（`weak` は #1206 で追加。`characterForms.test.ts` が `POSES` と `BATTLE_POSES` の一致を検査する）。sit-by-me の目録（`assets/field/sit-character-forms.json`）とは、`_generated`・`_provenance` の印、`weapon` の項（name-name だけが持つ）、配列の改行を除き、人物・形態・ポーズ・歩行の値が一致すること。ファイル名に形態名が無い幼稚園の通常形態（FORM-016・024・029）は目録の対象外（sit-by-me の台帳の方針）
  - **歩行絵が無い形態**: 目録の `walk: false`（歩行 8 方向×3 コマが揃っていない）の形態を `player` にすると、警告して歩行絵を導出しない。現状 C001 の `kindergarten` / `uniform` がそう（戦闘ポーズは導出できる）。主人公には歩行絵のある形態を使う
  - **ポーズが無いときの動作**: 目録にないポーズはキーを作らず、ポーズ画像が読めなかったとき（404 など）も、そのポーズは「無いもの」として扱い、エンジンが近い絵（`slash`→`step`→`ready`→`idle`）に落とす（`idle` も無ければ `sprite`）。実機で `hurt` / `down` を 404 にして、戦闘が止まらず `idle` のまま進むことを確認済み
  - **`hurt` / `down` の絵と #953 の傾き・倒れの関係**: `hurt` の絵があれば被弾でその絵に切り替わり（のけぞりは従来どおり）、`down` の絵があれば倒れはその絵への差し替えで表す（傾けない・味方は倒れたまま残る）。`down` の絵が無い者だけ、アクスタ表示では足元を支点に回転して倒れる（#953）。敵は `battle.spriteStyle: "acrylic"` なら倒れ切ったあとモザイクで消える。つまり絵がある方が優先で、傾き・モザイクはそれを置き換えず、絵が無い者の見せ方として働く
- `rate` は `rollEncounter`（#172）と同じ: `0` = エンカウントなし、`N` = 抽選のたび 1/N、`1` = 毎回。`groups` は `"slime+slime"` のようにモンスター id を `+` で連結（`monsters` にない id は設定エラー）
- 歩いた距離だけが進む。壁に押しつけて動けていないときは進まない。エンカウントなしのシーンでは貯めない。当選したら貯めた距離を捨て、戦闘後 `minSteps` 回の抽選を飛ばす
- 戦闘中は歩きの入力は無視される（戦闘側は戦闘画面が自前で入力を受ける）。戦闘後は `sceneId` / 足元 / 向きを保ったまま復帰する。ツールバーの「今すぐエンカウント」は確認用で、抽選を 1 回で必ず当てる
- 敵のレベル (#1043): `monsters.<id>.level`（整数。1〜99 に丸める。`レベル:` 相当。レベル条件の即死 `damage_full レベル倍数=N`・調整 `level +N|-N|=N` が使う。#898）。台帳に敵のレベルが無いのでデモは作らず、自動テスト（`enemyLevel.test.ts`）で確認する
- 敵の大きさと隊形 (#839): `monsters.<id>` に `size`（`"2x1"` 形式の幅x高さ、整数 1 以上。不正値は設定エラー）と `scale`（数値、0.25〜1 に丸める）、`battle` に `enemyGrid`（`"6x2"` 形式、不正値は無効＝従来の配置）と `enemyWindowOverlap`（0〜0.5）を書ける。`enemyGrid` が有効なときは、読み込み時に全シーンの `groups` を検証し、敵グリッドに収まらない群を抽選から外して `console.error` と画面のエラー表示に一覧を出す（書式と意味は [敵の隊形ガイド](./enemy-formation.md)）
- 画面下の表示（`encounter=貯めた距離/刻み 抑制=経過/最低`、`lastBattle`）で状態を確認できる
- 素材の先読み (#1241): 場面に入るたび、その場面の `groups` に出る全種類の敵・戦闘背景・いまの味方の絵（とエフェクト・UI の絵）を、戦闘になる前に読んでおく（初めての敵が読み込み前の色の四角で登場しないように）。続けて端の出口（`links`）でつながる隣の場面の背景・マスク・前面と、その場面の敵の絵も読む（隣より先は読まない。ワープの行き先は対象外）。読めなかったものは `[field] … を先読みできません` と警告して続け、戦闘・場面の移動のときに読み直す。それでも絵が間に合わないとき（場面に入ってすぐのエンカウント・低速回線）は、戦闘画面（ff の登場スライド）が絵のそろうまで最大 10 秒、敵・味方を画面外で待たせる（背景・窓は先に出る。読み込み中の案内は出ない）。登場スライドの無い表示方式（dq・front）は先読みだけが対策で、間に合わなければ従来どおり色の四角から始まる。仕組みは architecture.md の「フィールドのエンカウントと隣の場面の先読み (#1241)」
- 純粋関数は `frontend/src/game/fieldEncounter.ts`（`advanceEncounter`・`initialEncounterState`・`afterBattleState`。乱数は注入）

### 戦闘の候補窓・ポーズの確認（#890）

- `monsters.<id>.poses` / `party[].poses`: 戦闘ポーズ別スプライト。`{ "idle": "...", "hurt": "...", "down": "..." }` のように URL 文字列で部分指定できる（戦闘設定 JSON と同じ検証。未知のポーズ名は無視し、空白だけの URL は読み飛ばす。値が文字列でない・URL を解決できないときは `monsters.slime.poses.idle` のような path つきの読み込みエラー）。`presentation: "ff"` で表示に使われる
- `spells`: 味方全員が使える呪文の配列。書式は戦闘設定 JSON と同じ（`name` 必須・`id` 省略は連番・`mp`・`target`・`effect` / `builtin`）。`items`: 試作用の所持品の配列（`name` 必須・`effect` / `builtin`・`count`）。`count` は所持数で、小数は切り捨て・負数は 0、省略すると所持数の管理なし（無限・「×」表示なし）。戦闘開始の時点で `count` が 0 のアイテムは「どうぐ」に並ばない（全部 0 なら空の窓。#1266）。戦闘中に使い切ったアイテムは、その戦闘の間は `×0` のグレーで残り（戦闘中セーブから再開しても残る）、決定すると「もっていない！」と出て窓は閉じない。使うたびに 1 減り、戦闘が終わると残数を持ち越す（#1021。初期値は設定の `count`、`?resume=` で再開したときはセーブの値。本編の inventory とは連動しない）
- `skills`（#873）: 「わざ」の候補の配列（味方全員共通。`name` 必須・`id` 省略は連番・`target`〔特技の相対表現: `相手単体`（既定）/ `相手全体` / `仲間単体` / `仲間全体` / `自分`〕・`effect` / `builtin`）。MP は持たない。`battle.commands`: `["skill", "spell", "item", "escape"]` のようにコマンドの構成と順序を指定する（id は `attack` / `skill` / `spell` / `item` / `escape`。重複・未知の id・空配列は読み込みエラー。未指定は従来の attack / spell / item / escape）。順序が配置順で、`cross` の十字キーも位置で決まる
- 候補窓は `layout: "side"` のとき `battle.commandLayout` が `grid` でも `cross` でも出る（コマンドの矢印キー決定は `cross` のときだけ）。十字キーは並びの位置で決まる（既定の並びなら 上=たたかう・左=じゅもん・右=どうぐ・下=にげる）。未指定は空＝じゅもん・どうぐの窓は開かない（従来どおり）。MP 不足の呪文はグレーで、決定すると「MPが たりない！」。指せる対象がいない（敵が全員倒れている・手の指す敵が倒れている）ときは「たいしょうがいない！」と出て、窓は閉じず MP・所持数も減らない
- リポの再開点から始める (#1265): `/play/<game>?save=<再開点ID>`（[resume-demo.md](./resume-demo.md)）。復元は下の `?resume=` と同じ
- セーブから再開する (#1021): `field.html?resume=<0|1|2|quick>`（旧経路。現行は `/play/sit-by-me?resume=<slot>` で、キーは `name-name-save-sit-by-me-<slot>`）。localStorage のセーブ（キー `name-name-save-field-<slot>`）の `rpg` を読み、パーティ・所持品・所持金・現在地（絵・座標・向き・フラグ）・戦闘中状態（敵・HP・状態異常・ATB ゲージ・コマンド待ちの順・敵の記憶・脚本制御の戦闘の進行と `[戦闘 id]` の id）をその局面から再開する（`script.id` があれば脚本と結果の `フラグ=`/`次=` も戻る。id の無い旧セーブは通常の戦闘として続き警告を出す。#1233）。書き方・例・実機の手順は [状態を用意して起動する](./resume-demo.md)。`window.field.rpg()` が今の局面をセーブ形式で返し、`saveRpg(slot)` が書き込む（同じ形式で読み戻せる）
- 構成: 候補窓データの組み立ては `frontend/src/field/battleMenu.ts`（`buildBattleMenu`）。テスト用フィクスチャは `frontend/src/field/__fixtures__/dummyFixture.ts`（`?fixture=dummy` の入口は #1051 で廃止）

## 内部トレースログ（`trace: on`、#1197）

「実機で何が起きたか」を後から追うための、**ユーザーに見せない**記録の仕組み。#1182（HP 0 でも立ったまま）のように、再現手順が分からず合成データでも再現しない不具合を、実機の記録から調べるために作った。

### 使い方

- frontmatter に `trace: on` を書く（既定 `off`。未指定・不正値は `off` ＝ 何も記録せず、挙動は従来と完全に同じ）。他のキーとは独立で、`trace` を足しても他のキーの値や見た目は変わらない
- 取り出し（どれも端末の中だけで完結。自動送信しない）
  - URL に `?trace` を付けて開く: 前回（再読み込み前）と今回の記録を `name-name-trace-<id>.json` として保存する
  - コンソール: `window.nameNameTrace.dump()`（JSON 文字列）/ `.json()`（オブジェクト）/ `.copy()`（クリップボード）/ `.download()`（ファイル）/ `.clear()`（記録を全部捨てる）
- Issue に貼るときは JSON をそのまま（長いときはファイルを添付）

### 記録の形式

`{ version: 1, prev: Session | null, session: Session }`。`prev` は直前までのセッション（再読み込みしても直前の分が残る）、`session` はこのページ表示。`Session` は `{ id, game, startedAt, savedAt, total, entries[] }`。`entries` の 1 件は `{ n: 通し番号, t: 記録開始からの ms, k: 種別, d: 要点 }`。**固定長のリングバッファ**（直近 2000 件。溢れたら古い方から捨てる。`total` は捨てた分も含む総数）。

自由文のキー（`name` `text` `label` `message` `password` `input` `line` `title` `email`）は値ごと落とす（名前入力・台詞・合言葉は記録しない）。文字列は 120 字で切る。画像パス・マスターの技名など、ゲームの資産側の識別子は記録する。

### 記録点

| 種別 | 内容 |
| --- | --- |
| `b.start` | 戦闘の開始。`bid`（戦闘の通し番号）・乱数の種 `seed`・味方/敵の数値（名前は除く）・ATB の方式と開始時のゲージ・コマンド待ちの順（セーブからの再開も再現できる） |
| `b.cmd` | コマンド選択（エンジンへの入力）。`c`（selectAttack/selectSpell…）・`ref`（呪文・技・道具のマスター名）・`tg`（対象）・`actor`（入力した味方の index）・`ph`（その時のフェーズ） |
| `b.adv` | 経過時間の合算（`ms`）。毎フレームは取らず、250ms ごと・入力の直前にまとめる |
| `b.hold` / `b.scope` | 候補窓による ATB 停止、停止範囲 |
| `b.act` | 行動 1 件。`a`（actor `[side,index]`）・`k`（attack/spell/…）・`ref`（呪文・道具・技のマスター名。脚本の台詞・知らせ〈notice〉の本文は入れない）・`hits`（`[side, index, d/h/m, 量, HP前, HP後, 旗(1=即死,2=反転), round]`） |
| `b.hp` | HP が変わった全部（`s` 0=味方/1=敵、`i`、`from`、`to`）。行動以外の経路（脚本・復活）も拾う |
| `b.ko` / `b.rev` | 倒れた（HP が 0 を割った）/ 復活した |
| `b.st` | 状態異常の付け外し |
| `b.phase` / `b.actor` | フェーズの変化 / コマンド入力権の移動（`cur` = 今コマンドを出す味方、`q` = ATB の待ちキュー） |
| `b.fire` | 演出の発火。命中の瞬間に**表示 HP（hpOverride）が確定値へ進む**こと（`hits` と、その時点の `ov`、`since` = 命中から何 ms 経ったか）。`clear` = 演出が追いつき控えを捨てた |
| `b.pose` | 絵のポーズの解決。`req`（要求したポーズ）→ `res`（実際に使ったポーズ）・`img`（画像パス）・`look`（倒れの絵が無い者の見せ方。`sink` = 沈み込み / `tilt` = 傾き）。変わったときだけ。dq 方式は絵の差し替えが無いので idle / down（HP 0）だけ |
| `b.switch` | 番の入れ替え（`battle_atb_switch` の `switchAtbActor`。`from` → `to`）。**切り替えが効いたときだけ**記録（ターン制・コマンド待ちでない・対象が不適格の呼び出しは出ない）。再実行は `switchAtbActor(to)` を呼ぶ（`ReplayResolvers.switchActor` で差し替え可） |
| `b.load` | ポーズ絵（`base` は 1 枚絵）の読み込みの成否（`ok`、`img`） |
| `b.win` | 候補窓の開閉（`open`/`close`/`move`、`stack`） |
| `b.in` | 画面が受けた入力（`src`: key/tap/cmd、`v`。味方のタップは `party:<index>`、座標は入れない）。ブロックされたコマンドは `v` が `<id>:blocked` |
| `b.snap` | 全員の `[HP, 表示HP]`・ゲージ・キュー・窓の段数・演出中か。状態が変わったときと、戦闘中 1 秒ごと |
| `b.end` | 戦闘の終了（結果、終了時の HP） |
| `f.scene` / `f.move` / `f.warp` | 場面に入った / 32px のマスをまたいだ移動（毎フレームは取らない）/ ワープ |
| `f.talk` / `f.event` | 会話・イベントの開始（`open: 1`）と終了（`open: 0`）。戦闘中セーブからの脚本制御の戦闘の再開では `resume: 1` が付く。台詞の本文は記録しない |
| `f.menu` / `f.save` / `f.load` / `f.battle` | メニューの開閉、セーブ、ロード要求、戦闘の入退場 |
| `err` | window の `error` / `unhandledrejection`（直後に同期で保存） |

### 保存

メモリのリングバッファに積み、変更があれば 3 秒ごとに IndexedDB へ、ページを離れる（`pagehide` / 非表示）・例外のときは localStorage にも同期で書く。起動時に前回分を `prev` として読み戻す（読み戻しが済むまで保存は保留し、保存済みの前回分を潰さない）。起動のたびに必ず出る記録（`trace.on` `f.scene` `f.move`、場面の auto トリガーが起こすイベント＝`f.event` の `auto: 1`）だけのセッションは「前回」とみなさず、操作由来の記録（戦闘・会話・メニュー・セーブ/ロードなど）が 1 件以上あるセッションだけを `prev` に残す（戦闘 → 再読み込み → 再読み込み → 取り出し でも戦闘が残る）。別のゲームの記録は混ぜない（セッションに `game` の識別を持つ）。同じページで on のゲームから off（または別のゲーム）に替えると、コンソール API とイベント受け口を外す。例外起因の同期保存は 2 秒に 1 回まで。前回分の JSON は 1 回だけ文字列化して保存のたびに継ぎ足す。

### 性能（常時 on でも軽い）

固定長・小さな記録・フレームごとに取らない、で抑える。`trace: on` のときだけ、戦闘の乱数が `Math.random` から種付きの乱数（種を `b.start` に記録）に替わる。`off` では何も付かない。計測値は #1197 のコメントを参照。

### トレースから戦闘を再実行する（再現テストの足場）

`frontend/src/trace/traceReplay.ts`。取り出した JSON から `extractBattles(dump)` で戦闘ごとに開始・入力・結果を取り出し、`replayBattle(battle, resolvers, engineOptions)` が `b.start`（編成・種・開始ゲージ）と `b.cmd` / `b.adv` / `b.hold` / `b.scope` / `b.switch` から `BattleEngine` を再実行する。`firstMismatch(battle.expected, result.produced)` が記録した結果（`b.act` `b.hp` `b.ko` `b.rev` `b.phase` `b.actor` `b.st` `b.join`）との最初のずれを返す（一致なら null）。実画面なしで「実機で起きたこと」を再現するのに使う。使用例は `src/game/battleTrace.test.ts`。

- 呪文・技・道具の中身（効果式）は記録しない。`resolvers` に `ref`（マスター名）から実行内容を返す関数を渡す。`[状態]` や敵 AI の技、脚本などのエンジンオプションも呼び出し側が渡す
- 画面側の演出（hpOverride・ポーズ解決）は再実行しない。エンジンの結果が対象。画面側は `b.fire` / `b.pose` / `b.snap` の記録を直接読む
- 開始時の編成はエンジン構築後の値。構築時に乱数を使う戦闘（脚本の開始など）では乱数列が 1 つずれうる
- `rng` を注入した戦闘（テスト）は種が無いので再実行できない（明示して失敗する）
- 戦闘が `end` されないまま取り出した記録（詰まり・クラッシュ・ページ離脱・戦闘中の `nameNameTrace.dump()`）でも、最後の 250ms 未満の経過時間（端数）は載る。保存（3 秒ごと・`pagehide` / `visibilitychange` / 例外。`beforeunload` は pagehide で足りる上、Firefox の bfcache を妨げ二重保存になるので使わない）と取り出し（`dump()` など）の直前に、未書き出しの端数を `b.adv` として書き足すため（`traceOnPreFlush`。`end` または画面の破棄で解除される）。端数が 0 のときは何も足さない。`tick` の途中で例外が出ても経過時間は先に足されるので、落ちた tick の分も丸ごと `b.adv` に載る。これを入れる前は再実行が最後の行動の手前で止まった（Issue #1215）。新しい設定キーは無い

