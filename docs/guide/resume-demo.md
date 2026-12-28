# 状態を用意して起動する（セーブから途中再開）

任意の局面（パーティ・所持品・装備・所持金・フィールドの現在地・戦闘中の状態）を**セーブデータとして先に用意し、そこから再開して起動する**ための手順。デモ・不具合の再現・見た目の確認は、すべてこの一通りで行う（専用のサンプルマップや状態の作り方は持たない。#1021）。

- デモはマップ以外 sit-by-me の実ゲームと同じ内容。台帳に定義が無い機能はデモを作らず、自動テスト（ハーネス・vitest）で確認する。確認は、sit-by-me の `/play/sit-by-me`（#1144。name-name の worker が sit-by-me の `play/` を読む）を、`?save=<再開点ID>` で開く 1 本が現行の経路。入口は sit-by-me の [`play/README.md`](https://github.com/kako-jun/sit-by-me/blob/main/play/README.md)（台帳から生成。再開点の一覧と手順の正本）、サンプルのマップ（`sample_field`）の仕様の入口は sit-by-me の [`docs/demo/README.md`](https://github.com/kako-jun/sit-by-me/blob/main/docs/demo/README.md)。本ガイドの `field.html?resume=0&config=<URL>` と `teramachi-bathhouse-battle.save.json` は**旧経路**（`?config=` で世界設定を渡す形。同梱の設定は #1066 で削除済みで、寺町の世界設定は現在どこにも無いので、そのままでは動かない）。セーブの書式・持ち越しの規則・未対応事項は、どちらの経路でも同じ
- フィールドメニューの「ロード」（セーブの隣。#1131）は、内部で同じ `?resume=<スロット>` の入口に乗る（field.html はその付いた URL にリロードする）。`?resume=` は開発者向けの裏技のまま残る。メニューの「セーブ」で書いたスロットを「ロード」で読み戻す往復が、手で確かめる一番短い手順（`window.field.rpg()` で保存位置に戻ったことを見る）
- 従来のデモの入口（`?fixture=dummy`）は無い
- 状態の与え方は **セーブ（JSON）を先に作ってから、そこから再開して開く** の一通り。読み元は、ゲームのリポの再開点（`?save=`）か、localStorage のスロット（`?resume=`）
- セーブ形式が正（`frontend/src/game/rpgSave.ts` の `RpgSaveState`）。`startFrom({ rpg })` も同じ形式を受ける（[デバッガガイド](./debugger.md) / [ADR 0002 §6](../adr/0002-deterministic-state-and-debuggability.md)）
- 再開できるのは一枚絵フィールド（`field.html`）。ノベル側（`NovelRenderer`）は `rpg` を解釈せず持ち回すだけ

## 手順（`/play/sit-by-me`。現行）

1. sit-by-me の再開点（`play/saves/<再開点ID>.save.json`。一覧は `play/README.md`）を選ぶ
2. `/play/sit-by-me?save=<再開点ID>` を開く（例: `?save=playroom_walk`）。スマホでもこの URL を開くだけでよく、コンソール操作は要らない
3. `window.field.rpg()` などでの確認は旧経路の 4 と同じ

`?save=` の規則（#1265。`field/repoSave.ts`）:

- 読み元は、脚本の置き場所（`scriptsDirs` の `fallbackLang` のもの）の 1 つ上の `saves/<ID>.save.json`（`play/ja` なら `play/saves/`）。脚本と同じ Worker の contents API で、公開ブランチ（`main`）から取得する
- 復元・検証は `?resume=` と同じ（`fieldResume.ts`）。localStorage のセーブスロットは読み書きしない。両方指定したら `?save=` が優先
- ID は英数字・`_`・`-`（64 文字まで）。不正な ID・無い再開点・壊れたセーブは、理由を画面に出して設定の開始位置から始める。一部だけ反映できないとき（シーン・味方・アイテム・敵が設定に無い、刀・魔石の不整合、戦闘を通常の戦闘として再開）も画面に出す
- メニューの「ロード」は従来どおり localStorage のスロットから読む（URL は書き換えないので、ページを再読み込みすると再開点からに戻る）
- `/play` の一枚絵フィールド作品だけで効く（`field.html`・ノベル・RPG では読まない）

手元で書き換えたセーブを試すときは、localStorage のキー `name-name-save-sit-by-me-<スロット>`（`name-name-save-<プロジェクト名>-<スロット>`。`0`〜`2`・`quick`）に `setItem` して `?resume=<スロット>` で開く。

## 手順（旧経路。`field.html?resume=0&config=`）

1. セーブ JSON を用意する（下の「セーブの書き方」。寺町の例: [`examples/teramachi-bathhouse-battle.save.json`](./examples/teramachi-bathhouse-battle.save.json)）
2. 開く URL と同じオリジンで、ブラウザの開発者ツールのコンソールから localStorage に書く（キーは `name-name-save-field-<スロット>`。スロットは `0`〜`2`、クイックは `quick`）

   ```js
   localStorage.setItem(
     "name-name-save-field-0",
     JSON.stringify(/* セーブ JSON */),
   );
   ```

   自動操作（playwright など）ならページを開く前に同じオリジンの任意のページで `localStorage.setItem` してから `field.html?resume=0&config=<URL>` へ移動する

3. `field.html?resume=0&config=<世界設定のURL>`（旧経路。`?config=` は必須で、同梱の既定設定は無い。設定は「世界」、セーブは「状態」で別物）を開く
4. 画面下の表示（`scene=… foot=… facing=… gold=… party=…`）と、`window.field.rpg()`（今の局面をセーブ形式で返す）で復元を確かめる。`window.field.saveRpg(1)` で今の局面をスロットに書け、同じ形式で読み戻せる
5. 失敗したとき（スロットが空・`rpg` が無い・検証に落ちた）は理由を画面に出し、設定の開始位置から始める。パーティが設定に 1 人もいないセーブも同じ扱い

## セーブの書き方

localStorage に入れるのは通常のセーブ（`SaveSlotData`）で、RPG 状態は `rpg` キーに入る。ノベル側の必須キー（`slot` `sceneId` `eventIndex` `textIndex` `flags` `backgroundPath` `isBlackout` `characters` `currentBgmPath` `savedAt` `sceneName`）は一枚絵フィールドでは使わないので中立の値でよい（`buildRpgSaveSlot(rpg)` がそれを埋めて返す）。

```jsonc
{
  "slot": 0,
  "sceneId": null,
  "eventIndex": 0,
  "textIndex": 0,
  "flags": {},
  "backgroundPath": null,
  "isBlackout": false,
  "characters": [],
  "currentBgmPath": null,
  "savedAt": "2026-11-04T00:00:00.000Z",
  "sceneName": "bathhouse",
  "rpg": {
    "version": 1,
    // パーティ: 設定のパーティの id（無指定の id は party1, party2, …）。書いたキーだけ設定に上書きする。書いた順が並び順、書かなかった者は離脱
    // form（任意）: 人物の形態＝時期＋車椅子（例 "elementary-wheelchair"）。設定の既定を上書きし、その形態の戦闘ポーズ・歩行絵を使う（下の「人物の形態」）
    "party": [
      { "id": "party1", "hp": 22, "mp": 4, "form": "elementary-wheelchair" },
      { "id": "party4", "hp": 0 },
    ],
    // 所持品: 設定の items の id → 個数（寺町の例は空）。書かなかった id は 0 個
    "items": { "<アイテム id>": 1 },
    // 装備: メンバー id → アイテム id と魔石 id の配列。gearShop の売り物の equipBonus（装備時）と魔石の装備時が戦闘とステータスの能力値に足される（#1234 / #1235。party には装備を含まない素の値を書く）
    "equipment": { "<メンバー id>": ["<装備品 id>"] },
    "gold": 120,
    // フィールドの現在地（省略は設定の開始位置）。x / y は足元（背景ピクセル）。facing は 8 方向
    "field": {
      "sceneId": "bathhouse",
      "x": 768,
      "y": 716,
      "facing": "up",
      "flags": {},
    },
    // 戦闘中（省略はフィールドを歩いている局面）
    "battle": {
      // 敵: モンスターのマスター id（同じ id が複数いてよい）＋マスターと違うキー。hp <= 0 は倒れた状態で残す
      "enemies": [
        { "id": "M149", "hp": 21 },
        { "id": "M147", "hp": 20, "status": { "<状態 id>": 2 } },
      ],
      // ATB（ターン制の設定なら省略）: ゲージは 0〜1000、queue はコマンド待ちの味方の並び順（party の添字。溜まった順）
      "atb": {
        "partyGauge": [1000, 620, 300, 0],
        "enemyGauge": [400, 150],
        "queue": [0],
      },
      // 脚本制御の戦闘のときだけ (#1233): 戦闘の id（`[戦闘 id]`）と進行。id があれば脚本・結果の フラグ=/次= ごと戻る。普通の戦闘は省略
      // "script": { "id": "opening_battle", "turn": 1, "fired": [], "joined": [], "fled": [] },
      // 敵の記憶: `行動:` を持つ敵がいる戦闘にだけ効く（無い戦闘では書いても無視される。寺町の例の敵は持たないので書いていない）
      "enemyMemory": [{ "acted": 2 }, { "acted": 0 }],
      "background": "…戦闘背景の URL（省略は場面の battleBackground → encounter.background → 設定の battle.background の順）",
      // この戦闘中に使い切ったアイテムの id (#1266)。再開した戦闘の どうぐ に ×0 で残る。無ければ省略
      // "usedUp": ["potion"],
    },
  },
}
```

- 敵の `id` は設定の `monsters` のキー。寺町セーブの敵は sit-by-me の台帳の敵（`M108` 蓋の開いたマンホール・`M148` 凍った水たまり＝用水の合流、`M145` 割れた酒瓶・`M147` 扇風機の羽根・`M149` 石油ストーブ・`M150` ライター・`M151` 古いたこ足配線＝銭湯）
- 状態異常は `status`（名前 → 残ターン）、強化・弱体は `buffs`。味方も敵も `BattleEntity` のキーをそのまま書ける
- ATB のゲージは戦闘が起きている間の「安定した状態」だけを持つ（ダメージ数字・モーションなど演出の中間状態は持たない。ADR 0002）。戦闘開始のログ（「…があらわれた！」）は再開時にも出る
- 戦闘中に復元したセーブは遷移の演出（暗転・ズーム）を挟まず戦闘画面を開く

## 人物の形態（時期・車椅子）(#1020)

味方の `form`（例 `elementary-wheelchair` / `elementary` / `uniform` / `teen-wheelchair`。時期＋車椅子の有無）をセーブに書くと、再開した局面でその形態の絵になる。

- 戦闘ポーズ（待機・構え・踏み出し・斬る・詠唱・被弾・倒れ・勝利）と歩行絵は、sit-by-me の命名規則 `{人物}-{形態}-{ポーズ}.webp` から**導く**（絵を設定やセーブに並べない）。仕組み・優先ルール（人物単体版 `-character` の優先）・ポーズが無いときの動作は [デバッガガイド](./debugger.md)「人物の形態から絵を導く」
- 形態を書かなければ設定の既定（寺町は ナム=`elementary-wheelchair`・ほか 3 人=`elementary`）
- `form` は設定の `party[].form`（既定）を持つ味方にだけ効く。形態が目録に無いときは警告して既定に戻る。セーブで指定した `form` は `window.field.rpg()` にも出る（指定の無い味方は出さない）
- 歩行絵は、先頭から数えて同じ人物の味方の形態に従う（ナムの `form` を `teen-wheelchair` にすると、歩く主人公もその時期の車椅子になる）

## 持ち越しの規則（戦闘後）

- 所持品の残数・所持金（勝利時の獲得分）・味方の HP / MP / 状態異常は戦闘のあとも持ち越す（以前の「戦闘のたびに設定へ戻る」ことはしない）
- 戦利品（`result.items`。ドロップは勝利時のみ、ぬすむは戦闘中に確定）は所持品へ加算する。敗北・逃走でも、戦闘中に盗めた品などは加算されたまま戻さない
- 敗北のときだけ味方を戦闘前（その戦闘を始めた時点。戦闘中のセーブから再開した戦闘ではセーブ時点）に戻す（全滅のまま次へ進めなくなるのを防ぐ）。所持品・所持金は戻さない

## 刀の確認（味方の刀。#1035）

味方（C001〜C004）は、目録から導いた刀を手元に持つ（導き方は [デバッガガイド](./debugger.md) の「刀の指定を目録から導く」）。戦闘中セーブ再開で、通常攻撃の ready → windup → slash → followthrough → ready の 5 段に刀が付くことを確かめる手順。**旧経路（`field.html?config=`）の手順で、寺町セーブの読み込み先の世界設定が現在無い（#1066 で同梱の設定を削除）ので、そのままでは成り立たない**。現行の `/play/sit-by-me` では、再開点のセーブ（`play/README.md`）で戦闘中の再開ができる（劇戦闘など、旧セーブとは別の戦闘）。旧経路で設定が用意できたときの流れ:

1. sit-by-me のルートを CORS（`Access-Control-Allow-Origin: *`）付きで配信する
2. `cd frontend && npx vite build --outDir <出力先>` の本番ビルドを静的配信する（`field.html`）
3. [`examples/teramachi-bathhouse-battle.save.json`](./examples/teramachi-bathhouse-battle.save.json) を localStorage（`name-name-save-field-0`）に入れ、`field.html?resume=0&config=<世界設定のURL>` を開く。味方の並びは party1=ナム C002（車椅子）・party2=オットン C001・party3=シャー C003・party4=ペー子 C004（HP 0 なので、確かめるときはセーブの `party4` の `hp` を上げ、`battle.atb.partyGauge` を確かめたい者だけ 1000・`queue` をその添字にする）
4. **「たたかう」をクリックする前に**仮想時計（`requestAnimationFrame` / `performance.now` の差し替え。playwright なら `addInitScript` で入れ、ページ読み込み後に仮想へ切り替えてからクリックする）を入れる。クリック時点でターゲットが自動決定され攻撃が即始まるので、後から時計を差し替えると最初のコマで既にヒット後になる。「たたかう」を選ぶ（攻撃は数百 ms で終わるので、目視では追えない。playwright なら `requestAnimationFrame` / `performance.now` を差し替えた仮想時計で 30 ms ずつ進めてコマ撮りする）。5 段で、手元に刀が付き、ready の構え・windup の振りかぶり・slash の突き出し・followthrough の振り抜きに追従すること

実測（2026-11-04、寺町の同梱設定があった当時、本番ビルド・chromium + swiftshader のコマ撮り）: C001〜C004 の 4 人とも 5 段で刀が手元に付き、読み込み警告なし。C001 の swing も巨大表示にならない（#165 解消後）。被弾の傾き・死亡の回転への追従はこの手順では確かめていない（同じ container の子なので追従する設計。#1027 で確認済み）。刀の位置・見た目の最終判断は人の実機で行う。

## 勝利リザルトの確認（ff。#1039）

ff の勝利で、先頭の「戦いに勝った！」に続けて結果のメッセージが 1 件ずつ出ることを確かめる手順。デモ専用の仕組みは無く、「刀の確認」と同じ既存の手順（戦闘中セーブ再開）を流用する。

1. 「刀の確認」の手順 1〜3 と同じく（旧経路の手順で、世界設定が現在無いのでそのままでは成り立たない。現行は `/play/sit-by-me` の再開点）、`~/repos/private/sit-by-me` のルートを CORS 付きで配信し、本番ビルドを静的配信して、[`examples/teramachi-bathhouse-battle.save.json`](./examples/teramachi-bathhouse-battle.save.json) を localStorage（`name-name-save-field-0`）に入れ `field.html?resume=0&config=<世界設定のURL>` を開く（設定が `battle_presentation: ff` であること）
2. 勝ちやすいよう、セーブの敵の `hp` を 1 にして敵を倒す。最後の敵を倒したあと、最後の演出（のけぞり・倒れ・数字）が終わってから窓に結果が順に出る
3. 出るもの: 「戦いに勝った！」（常に先頭。お金・経験値が 0 でも出る）→「○○（通貨名） てにいれた」（通貨名は `battle.currencyName` / `[通貨名:]`、省略時は『ギル』）→「○○ けいけんち かくとく」→（フィールドで `[パーティ]` に `経験値表:` を書いた味方が上がったときだけ、1 人につき 1 行）「レベルアップ」→（レベルで覚えた呪文、続いてこの戦闘で新しく覚えた呪文〔ラーニング〕があれば）「○○をおぼえた！」→（戦利品があれば最後に）「○○を てにいれた」。0 のものは出ない。1 件約 1 秒の自動送り。**field の設定では敵の `loot`（#1118）を書けば戦利品の行も出る**。戦利品は戦闘後にフィールドの所持品へ加算され（定義に無い id も新規に持つ）、ログ・結果には id でなく `items` の `name` が出る (#1126)（呪文の行は vitest の `BattleScreenResultMessages.test.ts` で担保）。生き残りの味方は通常と victory を約 0.4 秒ごとに交互に繰り返す
4. 窓に出ている間に Enter か画面タップをすると、残りを飛ばして戦闘画面が閉じる（待機の開始直後の約 0.25 秒は受け付けない）。dq 式・全滅・逃走は従来どおり

**暫定の確認点（#1039）**: 自動送りの間隔・キャラ名なし・数字の桁区切りなし・省略時の既定の通貨単位「ギル」は仮の値（通貨名は設定で差し替えられる）で、sit-by-me の決定台帳（U-2929）が未決。確定の正本は `sit-by-me` リポの docs/systems.md「戦闘後のリザルト(FF5 式)」。見た目の最終判断は KJ の実機で行う。

## 実際の設定＋実際のセーブでの確認（#1051。旧経路）

確認は「`?config=<URL>` で指定する世界設定 ＋ [`teramachi-bathhouse-battle.save.json`](./examples/teramachi-bathhouse-battle.save.json)」をロードする 1 本だけ。手順は「刀の確認」の 1〜3 と同じ（`field.html?resume=0&config=<URL>`。旧経路）。寺町セーブの読み込み先の世界設定は現在無いため、そのままでは成り立たない（現行は `/play/sit-by-me` の再開点）。味方は実際の 4 人、敵は台帳の敵（M149・M147）、背景は BG011（sit-by-me の戦闘背景台帳。BG001 は退役済みで、BG012 は薄雪の道。例の save.json は BG011 を指す）。書式は [デバッガガイド](./debugger.md)。

- 見えるもの: 横スライド登場（`default` でも `snappy` でも出る）・`battle.motion: "snappy"` のキビキビした踏み出し、`battle.effects` の `cast` / `magic`・`slash` / `impact`、`battle.enemyList: "window"` の敵名窓（コマンド窓の右隣に敵名が縦に並び、同名はまとまる。台帳の決定）
- 操作可能までは 登場で約 4〜5 秒（それ以前の入力は効かない）。`cross` が有効なので矢印キーが効く
- 状態異常・敵レベル・装備・刀のアビリティなど、台帳に内容が無い機能はデモを作らず vitest で確認する（`battleOptions.test.ts`・`enemyLevel.test.ts`・`gearShop.test.ts` など）

**見た目の最終判断は KJ の実機で行う**。

## 保存先の判断（localStorage のまま・IndexedDB へは移さない）

実測（`frontend/src` の型どおりに組んだ JSON の文字数。localStorage の上限は 1 オリジン 5 MiB ≒ UTF-16 で約 262 万文字を安全側に採用）:

| 項目                                                                             | 文字数    | 上限に対する割合 |
| -------------------------------------------------------------------------------- | --------- | ---------------- |
| 現行のノベルのセーブ 1 件（フラグ 40・入場時フラグ 40・立ち絵 4・背景/BGM あり） | 約 4,400  | 0.17 %           |
| 寺町の例の RPG 状態（4 人・敵 2 体・戦闘中 ATB 込み）                            | 563       | 0.02 %           |
| RPG 状態の最大級（6 人全項目・所持品 60・敵 8 体・ATB・敵の記憶）                | 約 4,900  | 0.19 %           |
| 1 スロット最大（ノベル 4,400 + RPG 4,900）                                       | 約 9,300  | 0.36 %           |
| 全セーブ最大（3 スロット + クイック = 4 件）                                     | 約 37,000 | **1.4 %**        |

- 余裕は 70 倍以上（上限の 1/4 以下という基準を大きく下回る）。`scriptContentCache` はすでに IndexedDB（localStorage ではない）。同じオリジンの localStorage を使う他の項目（設定・既読・エディタの下書き）を数百 KB 見込んでも、セーブが占めるのは 1 割に届かない
- 味方・敵はマスターとの差分だけを書くため、絵のデータ URI などでセーブが太らない（絵まで全部埋めると 1 エンティティ数 KB に膨らむ。差分方式にした理由）
- `SaveManager` は同期 API 前提で、IndexedDB へ移すと呼び出し箇所すべてが非同期になる。余裕が十分なので移さない（旧セーブの移行も不要）。上限が問題になったら、そのとき移す（セーブ形式 `RpgSaveState` は保存先に依存しない）

## 再開直後に場面開始トリガーを起こす (#1155)

通常、再開した直後の最初の場面では `[トリガー auto]` を起こさない（始まりの演出を再生し直さないため）。任意の場面のイベント（会話・戦闘）から始めたい再開用セーブは、`field` に `"fireAuto": true` を足す。

```json
"field": { "sceneId": "bathhouse", "x": 768, "y": 716, "facing": "up", "fireAuto": true }
```

- 再開直後にその場面の `auto: true` のトリガーが、書いた順に起こる。`once` の記録はセーブに入らず再開直後は空なので、`once` の auto もまだ起こしていない扱いで起こる
- 省略・`false` は従来どおり起こさない。ゲーム内のセーブ（メニューの「セーブ」・`saveRpg`）は `fireAuto` を書かないので、そこから読み戻す通常のロードは不変
- 踏み込みトリガー（`auto: false`）は影響しない（再開地点が円の中でも起こさない）
- 戦闘中のセーブ（`battle`）と併用すると、戦闘が先に開き、戦闘中はトリガー処理が止まるので auto は戦闘が終わってから起こる（同時には走らない）

## 未対応・注意

- **装備の能力値は `gearShop` の売り物と魔石が効く**（#1234 / #1235）: `equipment` にある売り物（`gearShop.entries`）の `equipBonus` は、戦闘とステータスの能力値（hp / mp / atk / def / agi）に足される。セーブの `party` は**装備を含まない素の値**で書く（戦闘中のセーブも素の値で書かれ、再開時に足し直す）。ただし一枚絵フィールド（`gearShop` の装備か魔石あり）に限り、現在の `hp` / `mp` は絶対値で、装備込みの最大値まで回復した値が素の `maxHp` / `maxMp` を超えることがある（そのときは `maxHp` / `maxMp` も書かれ、再開時に持ち上げない。`hp` だけ書いて `maxHp` を書かないセーブは従来どおり `maxHp` を `hp` まで持ち上げる）。売り物でも魔石でもない id は能力値に効かない。魔石は `[魔石]` の id を同じ列に書く。魔石は 1 人 1 つ・同じ石は 1 人だけで、重複や超過は先の人物を残して外し警告する。人物のキーを書かなければ `魔石:` の初期装備が入り、空の配列なら何も装備しない（能力値の現在値は書いたまま。満たし直さない）。防具の属性防御は未対応（#1240）
- **`gearShop` があるゲームで、手書きの resume セーブに `gear` が無いと、装備列にある店の刀は未購入扱いで外れる**（警告を画面とコンソールに出す。`equipment` にだけ書いても店の刀は残らない。`gear.owned` / `gear.blade` も書く）
- 所持品は設定の `items` に宣言されたものだけ（セーブにあって設定に無い id は警告して無視）
- 戦闘中状態は、敵の id がマスターに 1 つでも無ければ丸ごと無視して警告する（ATB の添字がずれるため）
- **脚本制御の戦闘（`[戦闘 id]`）の再開 (#1233)**: 戦闘中のセーブの `battle.script` は進行（`turn` / `fired` / `joined` / `fled`）に加えて、戦闘の id（`id`。ゲーム内のセーブは書く）を持つ。`id` が設定の脚本の `[戦闘 id]` 宣言にあれば、通常の `[戦闘: id]` と同じ経路で戦闘を開き直す（脚本の `固定` `台詞` `参戦` などのルール・初期編成は宣言から、敵・味方の値・ATB・経過ターン・発動済みルール・参戦済みの味方・敵の記憶・背景はセーブから戻す）。そのため結果の `フラグ=` と `次=` も通常どおり働く（例: `固定: 結果=中断 上限ターン=3` の途中でセーブして再開しても、残りのターンの後に中断で終わり `中断時: 次=…` のイベントへ進む）。**戦闘を始めたイベントの `[戦闘: id]` より後ろの行は戻らない**（そのイベントの残りは保存していない。`次=` は戻る）。`id` が無い旧セーブ・宣言に無い `id` は、通常の戦闘として再開し（脚本・`フラグ=`・`次=` は働かない）、コンソールと画面の再開通知に警告を出す（宣言が 1 つだけでも当て推量はしない）。手書きのセーブで脚本制御の戦闘を再開したいときは `battle.script` に `id`・`turn`・`fired`・`joined`・`fled` を書く
- **エンカウントの歩数（`encState`）は保存しない**: 再開直後は「戦闘後」と同じ初期状態（貯めた歩数 0・抑制あり）から数え直す
- **ATB の `wait` でもゲージは進む**: コマンド待ちの味方がいても、設定の ATB 方式（`wait` の停止範囲）に従って他の者のゲージは進みうる。再開直後に `rpg()` を読むと、保存した値から時間分だけ進んでいる（完全一致は保存した瞬間の値だけ）
- 戦闘中のセーブを `?resume=` で再開しても、`battle_motion` の登場スライドが有効（`ff` ＋ `side` なら `default` でも有効）なら戦闘画面を作り直すので、再開のたびに開始時のスライド登場をやり直す
- 戦闘中に保存して `?resume=` で再開した場合、敗北時に戻る「戦闘前」はそのセーブ時点（戦闘中の HP のまま始めた戦闘）の味方。脚本制御の戦闘の再開 (#1233) でも同じで、`敗北時: 次=` へ進むときもセーブ時点の値
- ノベル本編の再生（`NovelPlayer`）はこの `rpg` を使って戦闘へ入らない（本編パイプラインへの統合は別の話）
