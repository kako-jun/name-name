/* tslint:disable */
/* eslint-disable */
/**
 * RPG イベントのコマンド単体 (#187 / #196)。
 * RpgEvent の commands に列挙され、EventRunner が順に実行する。
 */
export type EventCommand = { type: "NpcMove"; npc: string; x: number; y: number; speed?: number; direction?: Direction } | { type: "Wait"; ms: number } | { type: "PartyMove"; members: PartyPosition[] } | { type: "PartyPlace"; members: PartyPosition[] } | { type: "PartyMerge" } | { type: "Flag"; name: string; value: FlagValue } | { type: "Condition"; flag: string; commands: EventCommand[] } | { type: "Jump"; target: string } | { type: "Choice"; options: ChoiceOption[]; columns?: number } | { type: "Dialog"; character: string | undefined; text: string[] } | { type: "Narration"; text: string[] } | { type: "Battle"; id: string } | { type: "Shop"; items: string[] } | { type: "Emotion"; target: string; kind: string; duration_ms?: number } | { type: "FieldEnd" } | { type: "Warp"; id: string } | { type: "SceneMove"; scene: string; x?: number; y?: number; direction?: Direction };

/**
 * `[仲間移動:]` `[仲間配置:]` の 1 人分 (#1269)。`名前 → @x,y 速度=N 向き=D`。座標は背景ピクセル。
 */
export interface PartyPosition {
    name: string;
    x: number;
    y: number;
    /**
     * `[NPC移動:]` と同じ単位。既定 3。`[仲間配置:]` では使わない。
     */
    speed?: number;
    direction?: Direction;
}

/**
 * `[文字演出]` の名前付きプリセット (#268)。
 *
 * プリセット → プリミティブ（dy/scale/alpha/間隔/duration/easing）の展開は
 * **TS ランタイム側** (`frontend/src/game/textEffect.ts`) で行い、既定値の正本も
 * そこに 1 箇所だけ置く。parser はどのプリセットが指定されたかを enum として記録するだけ。
 * 個別プリミティブ（dy= 等）は TextEffect の各フィールドで上書きできる。
 */
export type TextEffectPreset = "Explode" | "Typewriter";

/**
 * アイテム定義 (#174)。
 */
export interface ItemDef {
    id: string;
    name: string;
    /**
     * 種別（\"回復\" / \"攻撃\" / \"武器\" / \"盾\" / \"鎧\" / \"兜\" / \"鍵\" / \"その他\" 等）。
     * runtime が文字列を解釈する。parser は値を透過するだけ。
     */
    kind: string;
    price?: number;
    /**
     * 宣言的効果 DSL（\"heal 30\" / \"damage 8..14 type=fire\" 等）。`builtin` と排他。
     */
    effect?: string;
    /**
     * 専用関数 ID（\"world_tree_drop\" / \"wing_of_chimera\" 等）。`effect` と排他。
     */
    builtin?: string;
    /**
     * 装備している間だけ能力値に足す分 (#207。`装備時:` `atk+5, def+2`)。`[魔石]` の `装備時` と同じ書式・同じ解釈器。
     * 装備できる種別（`武器` / `防具` / `盾` / `兜`）のアイテムだけが意味を持つ。JSON / TS 側のキーは `equipBonus`。
     */
    equipBonus?: string;
    /**
     * 装備できる味方の id (#207。`装備可:` カンマ区切り)。省略は誰でも装備できる。JSON / TS 側のキーは `equippableBy`。
     */
    equippableBy?: string[];
    /**
     * 装備品が持つ属性防御 (#207。`属性:`。parser が小文字・半角に正規化済み・重複排除済み)。最大 2 つ。
     * 持ち主の耐性の層に積まれ（魔石と合わせて 1 人 2 つまで）、通常攻撃の属性にはならない。
     */
    elements?: string[];
    /**
     * 装備すると戦闘コマンド「わざ」に現れる `[特技 id]` の id (#207。`わざ:` を複数行書ける)。
     * 値は生文字列のまま透過し、特技マスターへの解決は runtime 側。
     */
    abilities?: string[];
    /**
     * 初期所持数 (#1111。`初期所持:` 0 以上の整数)。書かない・読めない値は None。
     */
    count?: number;
    /**
     * 説明文 (#1111。`説明:`)。生文字列で透過する。
     */
    description?: string;
    /**
     * 区分 (#1111。`区分:`)。生文字列で透過し、未知の値の扱いはフロント側。
     */
    category?: string;
    /**
     * フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は None。JSON / TS 側のキーは `fieldUse`。
     */
    fieldUse?: boolean;
    /**
     * 大切なものか (#1111。`大切: はい|いいえ`)。書かないは None、読めない値は false。JSON / TS 側のキーは `key`。
     */
    key?: boolean;
    /**
     * 売り物の区分 (#1115。`売り物: 刀|防具`)。値は `\"blade\"` / `\"armor\"` に正規化して透過する。書かない・読めない値は None。JSON / TS 側のキーは `shopKind`。
     */
    shopKind?: string;
    /**
     * 売り物の持ち主の人物 id (#1115。`持ち主:`)。空白・`,` を含まない 1 語。読めない値は None。
     */
    owner?: string;
    /**
     * 刀の 1 本目の値段・円 (#1115。`基準額:` 0 以上の整数)。書かない・読めない値は None。JSON / TS 側のキーは `basePrice`。
     */
    basePrice?: number;
    /**
     * 購入解禁のフラグ名 (#1115。`解禁:`)。空白・`,` を含まない 1 語。JSON / TS 側のキーは `unlockFlag`。
     */
    unlockFlag?: string;
    /**
     * 一覧に出す画像のパス (#1115。`画像:`)。空白と `]` を含まない 1 語。読めない値は None。
     */
    image?: string;
    /**
     * 解禁前に出す文 (#1115。`解禁前の文:`)。生文字列で透過する。JSON / TS 側のキーは `lockedMessage`。
     */
    lockedMessage?: string;
}

/**
 * イベント絵のアンビエント演出フラグ (#582)。Gymnasia の「暗闇+オレンジ色のろうそく光+
 * ゆらぎ+ビネット」ルックを画像単位でオンにするための宣言的フラグ集合。既定は全て `false`
 * （既存脚本は非回帰・#582 適用方式: 画面全体への一律適用ではなく画像ごとの明示オプトイン）。
 *
 * GUI（PixiJS フィルタチェーン）・TUI（`tui::ambient_effects` の RGBA ピクセル変換）の
 * 両ランタイムが同じ4フラグを解釈する。アニメーション位相（ゆらぎ・ろうそく揺れの時間変化）
 * はこの構造体には持たせない — それは settled state ではなく描画側の一時状態
 * （ADR-0002 / dev-doctrine 規律1）。
 */
export interface AmbientEffects {
    /**
     * ゆらぎ。画面（このイベント絵）全体に常時微妙な歪みをかける
     * （GUI: pixi.js core `DisplacementFilter`。TUI: 行単位の sine 波オフセットで近似）。
     */
    wobble?: boolean;
    /**
     * ビネット。周辺部の光量を落とす（TUI は暗部沈み込みも合わせて表現する）。
     */
    vignette?: boolean;
    /**
     * グロー/ブルーム。自身を blur して overlay 合成し、べた塗りの平坦な領域を
     * グラデーションに見せて高解像度に見せる（#316 で確定した moderate 強度の技法。
     * 明るい点を光らせる用途ではない。暖色 tint は使わない = 背景への色被りを避ける）。
     */
    glow?: boolean;
    /**
     * ろうそく光の数コマ揺れ。光量・影・グローを常に数コマ単位でゆらす
     * （画像素材に焼き込まず表示時エフェクトとして実装する）。
     */
    candle?: boolean;
}

/**
 * イベント絵の背面（背景・立ち絵）扱い (#351)。既定は `Hide`。
 */
export type EventImageBack = "Hide" | "Keep";

/**
 * イベント絵の遷移モード (#583)。この型自体の Rust 既定は `Fade`（既存の透明度フェード、非回帰）
 * だが、`[イベント絵:]` タグの実効デフォルト（`遷移=` 未指定時にどちらへ倒れるか）は
 * `Document::event_image_transition`（frontmatter `event_image_transition:`、#599）が
 * プロジェクト単位で上書きできる。タグ側で `遷移=fade`/`遷移=pixelate` を明示すれば、
 * そちらが常に frontmatter デフォルトより優先される。
 * `Pixelate`: 表示中の絵のドットを段階的に荒くしてから次の絵に切り替え、また段階的に
 * 細かく戻す。狙いは、一度粗いドットを見せることで切り替わった後の絵が相対的に細かく
 * 見える錯覚を作ること。所要時間は新規パラメータを追加せず既存の `fade_ms` を「遷移全体の
 * 所要時間」として流用する（GUI/TUI 共通、下記 `EventImage::transition` 参照）。
 */
export type EventImageTransition = "Fade" | "Pixelate";

/**
 * カメラモード (#681)。既定は `Novel`（正投影＝カメラ正面固定、奥行きによる縮小なし、
 * 既存のノベル/ADV描画と完全一致・非回帰）。`Theater` は透視投影（奥行きに応じて縮小）を
 * 適用する演劇/漫才向けカメラ。`dialog_style`/`split_layout` と同じく、既存の描画モードを
 * 置き換えず積み重なる独立の per-scene 設定軸（docs/architecture.md「シアターモード構想」）。
 * `[カメラ: シアター]` / `[カメラ: ノベル]` でシーン単位に切り替える。台本フォーマット・
 * キャラ配置・大道具/小道具・BGM/SE/立ち絵/背景はモード非依存で共通のまま（#681 スコープ）。
 * 実際の depth 値付与とそれを使った縮小描画の配線は別 Issue（#683）。
 */
export type CameraMode = "Novel" | "Theater";

/**
 * シアターモードのカメラの向き (#681)。既定は `Audience`（客席視点、通常の観客視点で
 * 舞台を見る構図）。`Stage` は逆転（演者の背中越しに客席が見える構図。客席用の背景絵が
 * 別途要る）。`CameraMode::Novel` では意味を持たない（常に無視される）。
 * `[カメラ: シアター, 向き: 客席]` / `[カメラ: シアター, 向き: 舞台]`。
 */
export type CameraOrientation = "Audience" | "Stage";

/**
 * シアターモードのカメラ仰角 (#682)。既定は水平（`None`、正面固定・従来通り）。`LookUp` は
 * 見上げ（斜め下から見上げるアングル、力強さ・迫力）、`LookDown` は見下ろし（斜め上から
 * 見下ろすアングル、俯瞰・儚さ）。`CameraMode::Novel` では意味を持たない（常に無視される）。
 * `向き`（客席/舞台）とは独立した第2軸（docs/architecture.md「シアターモード構想」）。
 * `[カメラ: シアター, 仰角: 見上げ]` / `[カメラ: シアター, 仰角: 見下ろし]`。
 */
export type CameraElevation = "LookUp" | "LookDown";

/**
 * ジョブ（職業）定義 (#740)。`[ジョブ <id>] ... [/ジョブ]` ブロックで書く。
 *
 * ジョブは「アビリティを変化させるパッシブ」で、アクティブなコマンドを持たない。就いている間だけ `equip_bonus` が能力値に足され、
 * `elements` が持ち主の耐性の層に積まれる（魔石・装備品と合わせて 1 人 2 つまで。攻撃の属性にはならない）。
 * ボーナスは `atk+3, hp+20` のような生文字列で透過し、解釈と不正値の警告は runtime（`magicite.ts` と共有）が行う。
 */
export interface JobDef {
    id: string;
    name: string;
    /**
     * 説明文（`説明:`）。メニュー等の表示用で、エンジンは解釈しない。
     */
    description?: string;
    /**
     * このジョブの間だけ能力値に足す分（`装備時:` `atk+3, hp+20`。魔石・装備品と同じ書式）。JSON / TS 側のキーは `equipBonus`。
     */
    equipBonus?: string;
    /**
     * このジョブの間だけ持つ属性防御の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。
     */
    elements?: string[];
    /**
     * 変換ルール (#876。`変換: ぬすむ => 回数=2`)。書いた順の生文字列（`<タグ> => <効果の修飾トークン>`）で、解釈と不正な行の警告は runtime（`jobConversion.ts`）。
     * このジョブの間、そのタグの特技・呪文の効果にトークンを足す・上書きする。書かないジョブは None（従来どおり）。
     */
    conversions?: string[];
}

/**
 * テロップ表示位置 (#674)。既定は `BottomRight`（画面右下）。
 * Markdown 側の日本語トークン（右下/左下/右上/左上）・英語 alias
 * （bottom-right/bottom-left/top-right/top-left）どちらでも指定できる（parser 側で正規化）。
 */
export type TelopPosition = "TopLeft" | "TopRight" | "BottomRight" | "BottomLeft";

/**
 * パーティメンバーの呪文習得スロット (#175)
 */
export interface PartyLearns {
    level: number;
    spell: string;
}

/**
 * パーティメンバー定義 (#175)。
 *
 * `[パーティ <id>]` ブロックで定義。プレイヤー側の戦闘エンティティ初期値を持つ。
 * レベルアップ後の状態はセーブデータ側で管理する想定で、ここは「Lv1 開始時」の値。
 */
export interface PartyMemberDef {
    id: string;
    name: string;
    /**
     * 立ち絵 / 戦闘スプライト相対パス
     */
    sprite?: string;
    /**
     * 戦闘ポーズ別スプライト (#745)。`MonsterDef.poses` と同じ書式・意味（`ポーズ: idle=a.png, step=b.png`）。
     */
    poses?: Map<string, string>;
    /**
     * 戦闘の隊列 (#747)。`\"front\"`（既定）/ `\"back\"`（後衛）。値は parser でバリデーションせず生文字列で透過し、
     * 解釈（`後衛` 等の別名・未知値は front）は runtime 側。
     */
    row?: string;
    /**
     * 初期レベル（既定 1）
     */
    level?: number;
    hp: number;
    mp?: number;
    atk: number;
    /**
     * `def` は Rust 予約語のため Rust 側は `def_value`、JSON / TS 側は `def` で透過する。
     */
    def: number;
    agi: number;
    /**
     * レベルアップで習得する呪文（順不同）。`{ level: 4, spell: \"ホイミ\" }` 形式。
     * Phase 1 ではデータとして保持するだけ、ランタイム評価は #175 follow-up。
     */
    learns?: PartyLearns[];
    /**
     * 戦闘コマンド「わざ」の候補 (#873)。`[特技 id]` の id を書いた順に持つ（`わざ:` を複数行書ける）。
     * 値は生文字列のまま透過し、特技マスターへの解決は runtime 側。
     */
    abilities?: string[];
    /**
     * 最初に装備している魔石 (#889)。`[魔石 id]` の id を書いた順に持つ（`魔石:` はカンマ区切り・複数行可）。
     * 枠の数（`magiciteSlots`）を超える分や、定義の無い id は runtime が警告して捨てる。
     */
    magicites?: string[];
    /**
     * 魔石を装備できる枠の数 (#889。`魔石枠:`)。省略は 1（runtime の既定）。JSON / TS 側のキーは `magiciteSlots`。
     */
    magiciteSlots?: number;
    /**
     * 最初に装備している装備品 (#207)。`[アイテム id]` と `[魔石 id]` の id を書いた順に持つ（`装備:` はカンマ区切り・複数行可）。
     * `魔石:` と同じ入口で、どちらの宣言かは runtime が引き当てる。枠を超える分・装備できない種別・定義の無い id は runtime が警告して捨てる。
     */
    equipment?: string[];
    /**
     * 装備枠の種類の列 (#207。`装備枠: 武器, 防具`)。同じ種類を並べると複数枠。省略は runtime の既定（武器・防具・盾・兜 が各 1）。
     * 値は生文字列のまま透過し、種類の別名の解釈は runtime 側。JSON / TS 側のキーは `equipmentSlots`。
     */
    equipmentSlots?: string[];
    /**
     * 就けるジョブ (#740)。`[ジョブ id]` の id を書いた順に持つ（`ジョブ:` はカンマ区切り・複数行可）。先頭が最初のジョブ。
     * 現在のジョブは runtime の入力（`currentJobs`）で、無ければ先頭。定義の無い id・候補に無いジョブは runtime が警告して無視する。
     */
    jobs?: string[];
    /**
     * レベルアップに必要な累計経験値の表 (#206。`経験値表:`)。Lv1→2 に要る累計 exp から順にカンマ区切りで書く（例 `10, 30, 70`）。
     * 表の長さ + 1 がレベルの上限。キャラごとに持つ。JSON / TS 側のキーは `expTable`。
     */
    expTable?: number[];
    /**
     * レベルが 1 上がるたびに能力値へ足すボーナス (#206。`成長:`)。魔石の `成長` と同じ書式（`hp+5, atk+1`）を生文字列で透過し、解釈は runtime 側（`parseStatBonus`）。
     */
    growth?: string;
    /**
     * フィールドで歩く人物 (#1104。`人物:`)。台帳の人物 ID など。生文字列で透過し、解決は runtime 側。
     */
    character?: string;
    /**
     * フィールドで歩くときの形態 (#1104。`形態:`)。生文字列で透過。
     */
    form?: string;
    /**
     * 持つ刀 (#1104。`刀:`)。生文字列で透過。
     */
    weapon?: string;
}

/**
 * フィールドの共通設定 (#1104)。`[フィールド設定 速度=260 端のしきい値=6 端の接触=身体 文字間隔=30 刀の倍率=2 防具の共有=on]`（作品に1つ）。
 * 全項目が省略可（ただし1つは書く）。省略 = runtime の既定。
 */
export interface FieldSettingsData {
    /**
     * 歩く速さ（`速度=`。0 より大きい）
     */
    speed?: number;
    /**
     * 端の出口に反応する距離（`端のしきい値=`。0 より大きい）
     */
    edge_threshold?: number;
    /**
     * 端に触れたとみなす部位（`端の接触=`）
     */
    edge_contact?: EdgeContact;
    /**
     * 会話窓の 1 文字あたり ms（`文字間隔=`。0..=1000）
     */
    ms_per_char?: number;
    /**
     * 刀の倍率（`刀の倍率=`。1 以上）
     */
    weapon_scale?: number;
    /**
     * 防具の共有（`防具の共有=on/off`。on = 持ち主の無い防具を全員で共有する。#1240）
     */
    share_armor?: boolean;
}

/**
 * フィールドメニューの画面遷移の速さ (#1108)。`[メニュー: …, 文字消え=80, 枠=140, 文字出現=80]`。
 * 全項目が省略可（省略 = runtime の既定）。値は ms の 0 以上の整数。
 */
export interface FieldMenuTransition {
    /**
     * 文字が消える時間（`文字消え=`。ms）
     */
    text_out_ms?: number;
    /**
     * 枠が動く時間（`枠=`。ms）
     */
    slide_ms?: number;
    /**
     * 文字が現れる時間（`文字出現=`。ms）
     */
    text_in_ms?: number;
}

/**
 * フィールドメニューの項目の並びと遷移 (#1108)。`[メニュー: どうぐ, まほう, …, セーブ]` と、裸の `[メニュー]`（既定）。
 * `items` が空 = 既定の項目（裸の `[メニュー]`、または遷移だけを書いた `[メニュー: 文字消え=80]`）。
 * 項目 ID の重複・既定の項目名との突き合わせは parser では見ない（配線の段階）。
 */
export interface FieldMenuData {
    /**
     * 項目 ID の列（空 = 既定の項目）
     */
    items?: string[];
    /**
     * 画面遷移の速さ（書かれたときだけ）
     */
    transition?: FieldMenuTransition;
}

/**
 * フラッシュのエリア限定矩形 (#693)。画面全体を基準にした `0.0`〜`1.0` の比率
 * （`x`/`y` は左上原点、`w`/`h` は幅・高さ）。範囲外・負値のクランプはここでは行わず、
 * フロント側の描画時変換（`computeFlashAreaRect`、frontend/src/game/screenEffects.ts）に
 * 委ねる（`BackgroundBoard`/`Prop` の depth と同じ「パーサーは緩く受け取りフロントで防御」方針）。
 */
export interface FlashArea {
    x: number;
    y: number;
    w: number;
    h: number;
}

/**
 * メニュー項目の上書き (#1108)。`[メニュー項目 id ラベル=… 無効=true 理由=… 時間制限=不可 時間制限の理由=… 中身=path.json]`。
 * 上書きしたい項目だけ書く（`id` 以外は全部省略可。ただし1つは書く）。文字列は空白を含まない1語。
 */
export interface FieldMenuItemData {
    /**
     * 項目 ID
     */
    id: string;
    /**
     * 表示名（`ラベル=`）
     */
    label?: string;
    /**
     * true = 選べない（`無効=true`）
     */
    disabled?: boolean;
    /**
     * 選べないときの理由（`理由=`）
     */
    reason?: string;
    /**
     * 時間制限中に選べるか（`時間制限=可` が true、`不可` が false）
     */
    time_limit_allowed?: boolean;
    /**
     * 時間制限中に選んだときの理由（`時間制限の理由=`）
     */
    time_limit_reason?: string;
    /**
     * 項目画面の中身の JSON パス（`中身=`。中身は parser が読まず、パスを透過する。`field_emotions` と同じ流儀）
     */
    content?: string;
}

/**
 * モンスターの属性相性 (#872)。各欄は属性 id（`fire` / `ice` / `thunder` / `death` 等。小文字・半角に正規化済み）を書いた順に持つ。
 * 同じ属性は 1 つの欄にしか入らない（複数欄に書いたら優先順位 吸収 > 無効 > 半減 > 弱点 の高い欄が勝つ）。
 * JSON / TS 側のキーは `weak` / `halve` / `nullify` / `absorb`。空の欄は出力しない。
 */
export interface MonsterAffinity {
    weak?: string[];
    halve?: string[];
    nullify?: string[];
    absorb?: string[];
}

/**
 * モンスター定義 (#174)。
 *
 * 各章の `## data: マスター` シーン内に `[モンスター <id>] ... [/モンスター]` で書く。
 * 効果（特殊行動）が単純な式で書ききれない場合は `builtin: <slug>` でランタイム実装に委譲する。
 * 詳細は kako-jun と合意した「汎用関数 + 専用 builtin」二層設計を参照（#176）。
 */
export interface MonsterDef {
    id: string;
    name: string;
    hp: number;
    mp?: number;
    atk: number;
    /**
     * `def` は Rust 予約語のため Rust 側は `def_value`、JSON / TS 側は `def` で透過する。
     */
    def: number;
    agi: number;
    exp: number;
    gold: number;
    /**
     * スプライトシートへの相対パス（`monsters/slime.png` 等）。未指定なら色塗り四角。
     */
    sprite?: string;
    /**
     * 戦闘ポーズ別スプライト (#745)。キーは `idle` / `ready` / `step` / `slash` / `hurt` / `down` / `victory`（部分指定可）。
     * 値は画像の相対パス。parser はキーも値も検証せず透過する（解釈は runtime 側）。未指定なら 1 枚の `sprite` のまま。
     * Markdown は `ポーズ: idle=a.png, step=b.png` の 1 行（カンマ区切り `キー=パス`）。
     */
    poses?: Map<string, string>;
    /**
     * 専用関数 ID（\"darkness_breath\" 等）。指定時は通常攻撃以外の挙動が当該関数で完結する。
     */
    builtin?: string;
    /**
     * 敵の行動ルール (#835、敵の行動パターン P1 / 親 #832)。`行動: 条件=初手 候補=墨` の値部分を、書いた順の生文字列で持つ。
     * parser は検証せず透過する（効果 DSL と同じ流儀）。解釈・不正な行の無視は runtime（`enemyAi.ts`）が行う。
     * 1 行も無ければ None（`行動:` を書かない敵は従来どおり通常攻撃だけ）。
     */
    actions?: string[];
    /**
     * 敵の反撃ルール (#837、敵の行動パターン P3 / 親 #832)。`反撃: 条件=受けた=系統:fire 候補=氷` の値部分を、書いた順の生文字列で持つ。
     * `actions` と同じく parser は検証せず透過する（解釈は runtime の `enemyAi.ts`）。1 行も無ければ None。
     */
    counters?: string[];
    /**
     * 敵の死亡時の行動 (#837)。`死亡時: 候補=自爆` の値部分の生文字列。倒されたとき 1 度だけ行う専用の 1 行
     * （複数書いたときは最初の 1 行だけを持つ）。無ければ None。JSON / TS 側のキーは `onDeath`。
     */
    onDeath?: string;
    /**
     * 敵のサイズ区分 (#839)。`サイズ: 2x1`（占有するセルの 幅x高さ。整数 1 以上、大小・全角× 可）。
     * 書かない・不正値（警告を出す）は None＝1x1（従来どおり）。`battle_enemy_grid` が有効なときだけ描画に効く。
     */
    size?: MonsterSize;
    /**
     * 敵の表示倍率 (#839)。`倍率: 0.8`。占有領域の中で絵を縮める比（0.25〜1 に丸める）。
     * 書かない・不正値（警告を出す）は None＝1。
     */
    scale?: number;
    /**
     * 敵のレベル (#898)。`レベル: 5`（別名 `level` / `Lv`、全角数字可）。**1〜99 に丸める**。レベル条件の即死（効果 DSL `damage_full レベル倍数=N`）と
     * レベル調整（`level +N|-N|=N`）が使う。書かない・空・不正値（警告を出す）は None＝レベル無し（条件付き即死は効かず、調整も効かない）。
     */
    level?: number;
    /**
     * 属性相性 (#872)。`弱点:` / `半減:` / `無効:` / `吸収:` の 4 欄に書いた属性 id。
     * 4 欄すべて空（1 つも書かない）なら None＝従来どおり相性なし。倍率は持たない（解釈・倍率は runtime の `resolveAffinity`）。
     */
    affinity?: MonsterAffinity;
    /**
     * 敵の戦利品 (#831)。`ドロップ:` `ぬすむ:` `ぬすむレア:` `ぬすむ回数:` のどれかを書いたときだけ Some（`Box` は `Event` の大きさを抑えるため）。
     * 全部書かない敵は None＝従来どおり何も起きない。
     */
    loot?: MonsterLoot;
}

/**
 * ワープの演出 (#1102)。`演出=フェード` / `演出=フラッシュ`（`fade` / `flash` も可）。
 */
export type WarpEffect = "Fade" | "Flash";

/**
 * ワープ先の宣言 (#1102)。`[ワープ 名前 → 場面ID @x,y 向き=左 演出=フラッシュ 時間=250/150/500]`。
 * 置き場所（踏んで発火）は持たない。`[イベント]` 内の `[ワープ: 名前]` から呼ぶ。
 */
export interface FieldWarpData {
    name: string;
    target: string;
    x: number;
    y: number;
    direction?: Direction;
    effect?: WarpEffect;
    /**
     * out / hold / in の ms。省略 = 演出ごとの既定
     */
    timing_ms?: [number, number, number];
}

/**
 * 一枚絵フィールドの地図宣言 (#1100)。`[フィールドマップ 背景=… マスク=… 前面=… 戦闘背景=…]` で書く（場面に1つ）。
 * 画像は生のパス文字列で透過する（解決はレンダラー側）。`[エンカウント率: …]` `[エンカウント群: …]` は
 * この行の直前・直後どちらでも `encounter_rate` / `encounter_groups` に入る。
 */
export interface FieldMapData {
    background: string;
    mask: string;
    foreground?: string;
    battle_background?: string;
    encounter_rate?: number;
    encounter_groups?: string[];
}

/**
 * 一枚絵フィールドの端の出口 (#1102)。`[端 右 範囲=200..400 → 場面ID]`。
 * `direction` の端の `range_from..=range_to`（u32、小≤大。背景 px）を越えたら `target` の場面へ。
 */
export interface FieldEdgeData {
    direction: Direction;
    range_from: number;
    range_to: number;
    target: string;
}

/**
 * 主人公・同行者の歩行絵の指定 (#1104)。
 * `[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]` /
 * `[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]`。全項目が省略可（ただし1つは書く）。
 */
export interface FieldWalkSpriteData {
    kind: WalkSpriteKind;
    /**
     * 人物（`人物=`。台帳の人物 ID など。生文字列で透過）
     */
    character?: string;
    /**
     * 形態（`形態=`。生文字列で透過）
     */
    form?: string;
    /**
     * 高さ（`高さ=`。背景 px、0 より大きい）
     */
    height?: number;
    /**
     * 1 コマの長さ（`コマ長=`。ms、0 より大きい）
     */
    frame_ms?: number;
    /**
     * 歩行周期（`周期=0,1,2,1`。0..=2 の整数を 1〜16 個）
     */
    cycle?: number[];
    /**
     * 停止コマ（`停止=`。0..=2）
     */
    idle_frame?: number;
    /**
     * 同行者の名前（`名前=`。`[感情:]` の対象名。同行者のみ）
     */
    name?: string;
}

/**
 * 人物の形態の宣言 (#1104)。`[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]`（作品に1つ）。
 * 目録は台帳生成物のパス参照（`field_emotions` と同じく中身は parser が読まず、パスを透過する）。
 */
export interface CharacterFormsDecl {
    /**
     * 目録の JSON パス（`目録=`）
     */
    catalog: string;
    /**
     * 人物の素材のルート（`素材=`）
     */
    assets: string;
    /**
     * 刀の素材のルート（`刀素材=`。任意）
     */
    weapon_assets?: string;
}

/**
 * 召喚獣定義 (#750)。`[召喚獣 <id>] ... [/召喚獣]` ブロックで書く。
 *
 * 魔石（`[魔石]`）の石そのものとは独立した「召喚獣の像」の宣言で、魔石や味方の「わざ」（特技）が `召喚獣id:` で参照する。敵は召喚獣を呼ばない。
 * 画像・効果音は素材の相対パスを透過するだけ（素材の有無・読み込みは runtime 側。絵が無いときは絵なしで演出する）。
 * `想像` は「主人公の想像の層」として、登場の間だけ戦場を沈める演出を付けるか（既定 false）。
 * `target` / `effect` / `builtin` / `message` は参照する魔石・特技が自分の `効果`/`builtin` を持たないときの既定（`[特技]` と同書式）。
 */
export interface SummonDef {
    id: string;
    name: string;
    /**
     * 召喚獣の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。参照する魔石に属性が無いときの既定。
     */
    elements?: string[];
    /**
     * 召喚獣の絵（`画像:`。素材の相対パスを透過）。
     */
    image?: string;
    /**
     * 絵が向いている向き（`向き:` 右 / 左。parser が `right` / `left` に正規化。読めない値は警告して None）。省略は右向き（runtime の既定）。
     * 画面は召喚獣が相手陣営を向くよう、絵の向き（呼ぶのは味方＝サイドビューの右側）から左右反転の要否を決める。
     */
    facing?: string;
    /**
     * 登場の効果音（`効果音:`。素材の相対パスを透過。再生はホストの領分）。
     */
    se?: string;
    /**
     * 想像の層か（`想像:` はい/いいえ。既定 いいえ）。はいなら登場の間だけ戦場を暗い寒色に沈める。
     */
    imaginary?: boolean;
    /**
     * 召喚の対象の既定（使う側から見た相対表現）。書かなければ None（参照側の既定 `相手単体`）。
     */
    target?: string;
    /**
     * 召喚の効果 DSL の既定（`[特技]` と同書式）。`builtin` と排他。
     */
    effect?: string;
    /**
     * 専用関数 ID の既定（`SpellDef.builtin` と同じレジストリ）。
     */
    builtin?: string;
    /**
     * 召喚時の演出文の既定（`{user}` は呼んだ側の名前）。
     */
    message?: string;
}

/**
 * 呪文定義 (#174)。
 */
export interface SpellDef {
    id: string;
    name: string;
    mp: number;
    /**
     * 対象（\"味方単体\" / \"敵単体\" / \"味方全体\" / \"敵全体\" / \"自分\" / \"マップ\" 等）。
     */
    target: string;
    /**
     * 宣言的効果 DSL（\"heal 15..25\" / \"damage 30..50 type=ice\" 等）。`builtin` と排他。
     */
    effect?: string;
    /**
     * 専用関数 ID（\"zaraki\" / \"ruula\" / \"rariho\" 等）。
     */
    builtin?: string;
    /**
     * 系統（\"fire\" / \"ice\" / \"holy\" / \"breath\" 等、耐性計算用）。
     */
    school?: string;
    /**
     * 全体化できるか（`全体化: 可`、#895）。対象が `敵単体` の呪文だけ、戦闘中の対象窓で「全体」に切り替えられる。
     * 書かない・`不可` は偽（従来どおり）。
     */
    multiTarget?: boolean;
    /**
     * タグ (#876。`タグ: ぬすむ, 物理`)。ジョブの変換ルール（`[ジョブ]` の `変換:`）が「このタグの特技・呪文」に当てるための目印で、
     * それ以外の意味は無い。カンマ区切り・複数行可・重複なし。書かない呪文は None（タグ無し＝従来どおり）。
     */
    tags?: string[];
    /**
     * 説明文 (#1111。`説明:`)。生文字列で透過する。
     */
    description?: string;
    /**
     * フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は None。JSON / TS 側のキーは `fieldUse`。
     */
    fieldUse?: boolean;
}

/**
 * 天候演出の種類 (#706)。`[天候: 雨]` / `[天候: 雪]` / `[天候: 桜]`。
 * 粒は物理演算せず、経過時間から決定論的に位置を出す（描画側の責務。保存状態は種類と強さだけ）。
 */
export type WeatherKind = "Rain" | "Snow" | "Sakura";

/**
 * 操作画像の指定 (#1108)。`[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]`（作品に1つ）。
 * 全項目が省略可（ただし1つは書く）。パスは空白を含まない文字列で、中身は見ずに透過する。
 */
export interface UiImagesData {
    /**
     * 手のカーソルの画像（`手=`）
     */
    hand?: string;
    /**
     * 選択マークの画像（`選択マーク=`）
     */
    select_mark?: string;
    /**
     * 選択マークの倍率（`倍率=`。0 より大きい数）
     */
    scale?: number;
}

/**
 * 敵のサイズ区分 (#839)。占有するセルの幅 x 高さ（どちらも 1 以上）。
 */
export interface MonsterSize {
    w: number;
    h: number;
}

/**
 * 敵の戦利品の宣言 (#831)。各欄は値部分を書いた順の生文字列で持ち、parser は検証せず透過する
 * （効果 DSL・`行動:` と同じ流儀）。解釈・不正な行の無視は runtime（`loot.ts`）が行う。
 * 1 行 = `<アイテムid> [確率=P] [個数=N]`。id は呼び出し側（ゲーム）が決める不透明な文字列。
 */
export interface MonsterLoot {
    /**
     * ドロップ（`ドロップ: potion 確率=25 個数=1`）。1 行 = 1 つの独立した抽選（勝利時）。
     */
    drops?: string[];
    /**
     * ぬすむの通常枠（`ぬすむ: potion 確率=80`）。先頭の行から順に判定する。
     */
    steal?: string[];
    /**
     * ぬすむのレア枠（`ぬすむレア: elixir`）。JSON / TS 側のキーは `stealRare`。
     */
    stealRare?: string[];
    /**
     * 敵から盗める回数（`ぬすむ回数: 2` / `無限`）の生文字列（複数書いたら最初の 1 行）。JSON / TS 側のキーは `stealLimit`。
     * 無ければ None（runtime の既定は 1 回＝盗むと空になる）。
     */
    stealLimit?: string;
}

/**
 * 歩行絵の対象 (#1104)。`主人公` / `同行者`（NPC は `[NPC]` 側の規則で指定する）。
 */
export type WalkSpriteKind = "Player" | "Companion";

/**
 * 特技定義 (#834、敵の行動パターン P0 / 親 #832)。
 *
 * 敵の技のためのマスターデータで、`[呪文]` とは別のブロック・別の語彙にする。MP は持たない
 * （消費しない）。効果の書式（`effect` の DSL / `builtin`）だけは呪文と同じ評価器を内部で共有する。
 * `target` は「使う側から見た相対表現」（`相手単体` / `相手全体` / `自分` / `仲間単体` / `仲間全体`）で、
 * 解釈は runtime が行う（parser は生文字列で透過する）。
 */
export interface SkillDef {
    id: string;
    name: string;
    /**
     * 対象（使う側から見た相対表現。既定 `相手単体`）。
     */
    target: string;
    /**
     * 宣言的効果 DSL（`SpellDef.effect` と同書式）。`builtin` と排他。
     */
    effect?: string;
    /**
     * 専用関数 ID（`SpellDef.builtin` と同じレジストリ）。
     */
    builtin?: string;
    /**
     * 使用時に出す演出文（`{user}` は使った側の名前に置き換わる）。
     */
    message?: string;
    /**
     * 予兆の文言（生文字列で透過。解釈は P2 #836）。
     */
    telegraph?: string;
    /**
     * 使うと召喚獣の演出（登場・名前・想像の層）が付く (#750。`召喚獣id:`)。`[召喚獣 <id>]` の id。味方の「わざ」で使う（敵は召喚獣を呼ばない。敵が使うと演出は付かない）。
     * 特技が自分の `効果`/`builtin` を持たないときは、召喚獣の中身を使う。解決は runtime（`summons.ts`）。JSON / TS 側のキーは `summonId`。
     */
    summonId?: string;
    /**
     * タグ (#876。`タグ: ぬすむ`)。`SpellDef.tags` と同じ。書かない特技は None。
     */
    tags?: string[];
    /**
     * ラーニング (#882。`覚える: <呪文id>`)。味方が敵のこの特技を食らうと、その呪文を戦闘終了時にパーティ共通の習得済みに入れる（次の戦闘から全員の呪文の候補に出る）。
     * `[呪文 id]` の id を書いた生文字列で、解決は runtime。書かない特技は None（従来どおり何も覚えない）。
     */
    learns?: string;
}

/**
 * 状態定義 (#870、状態異常システム)。`[状態 <id>] ... [/状態]` ブロックで書く。
 *
 * 毒・混乱・ゾンビ相当など、戦闘中に者へ付く状態を**宣言**で足すための土台。効果 DSL の
 * `status <id>` が付け、ここに書いた内容（継続ダメージ・行動の乱れ・回復の反転など）が戦闘エンジンで働く。
 * 定義の無い id の `status` は従来どおり「印が付くだけ」。
 * 名前以外は生文字列で透過し、解釈と不正値の警告は runtime（`statusEffects.ts`）が行う（効果 DSL と同じ流儀）。
 */
export interface StatusDef {
    id: string;
    /**
     * 表示名（戦闘の状態表示・ログに出る）。
     */
    name: string;
    /**
     * 既定の持続ターン数（`持続:`）。効果 DSL の `duration=` が優先。
     */
    duration?: string;
    /**
     * 手番の終わりの継続ダメージ（`継続ダメージ:` `1/16` / `5..8` / `5`）。JSON / TS 側のキーは `tickDamage`。
     */
    tickDamage?: string;
    /**
     * 行動の乱れ（`行動:` `不能` / `混乱` / `通常`）。
     */
    action?: string;
    /**
     * 回復・ダメージの反転（`反転:` `回復` / `ダメージ` をカンマ区切り）。
     */
    reverse?: string;
    /**
     * 解ける条件（`解除:` `被ダメージ`）。
     */
    cure?: string;
    /**
     * 持続が尽きたときの効果（`満了:` `戦闘不能`）。省略は単に解ける。
     */
    expire?: string;
}

/**
 * 端に触れたとみなす部位 (#1104)。`端の接触=身体` / `端の接触=足元`（`body` / `foot` も可）。
 */
export type EdgeContact = "Body" | "Foot";

/**
 * 脚本制御の戦闘の定義 (#741、拡張 #863)。`[戦闘 <id>] ... [/戦闘]` ブロックで書く。
 *
 * 勝敗の固定・戦闘中の台詞・途中参戦・復活・逃走・中断・結果のフラグを**宣言**で書く。`enemies`（`敵:`、
 * 敵グループと同じ書式）・`party`（`味方:`、初期編成のパーティ id）以外は `rules` に、書いた順の生文字列
 * （`台詞: 条件=開始 話者=… 文=…` のように、キー込みの 1 行）で透過する。解釈と不正行の警告は runtime
 * （`battleScript.ts`）が行う（`行動:` と同じ流儀）。
 */
export interface BattleScriptDef {
    id: string;
    /**
     * 表示用の名前（任意）。
     */
    name?: string;
    /**
     * 敵の構成（`敵:`。エンカウント群と同じ書式の生文字列。1 つ目の行だけを使う）。
     */
    enemies?: string;
    /**
     * 初期編成（`味方:`。`[パーティ id]` の id をカンマ区切りで、複数行可）。省略は従来のパーティ。
     */
    party?: string[];
    /**
     * 脚本のルール行（書いた順。`キー: 値` の生文字列）。
     */
    rules?: string[];
}

/**
 * 舞台方向（上手/下手） (#684)。入場・退場モーションの向きを表す。
 * 客席から見て舞台向かって右側が「上手」、左側が「下手」（伝統的な演劇/歌舞伎の慣習語彙。
 * dev-doctrine 規律7「Markdown構文キーワードは汎用名にする」の対象外＝特定ゲームの世界観語彙ではない）。
 * 画面座標の対応（runtime 側の解釈）: 上手 = 画面右端の外側、下手 = 画面左端の外側。
 * `[登場: 名前, 上手から]` / `[退場: 名前, 下手へ]` で指定する。省略時は `None`（従来通りの
 * 瞬間表示/フェード、後方互換）。
 */
export type StageDirection = "Kamite" | "Shimote";

/**
 * 補助通行の設定 (#1104)。`[補助通行 条件=a,b 除く=… 幽霊=… 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]`（作品に1つ）。
 * 条件以外は省略可（省略 = runtime の既定）。フラグ名は生文字列のまま透過し、解決は runtime 側。
 */
export interface FieldAssistData {
    /**
     * すべて真のとき橙のセルを通れる（`条件=`。`,` 区切り、1個以上）
     */
    conditions: string[];
    /**
     * 真の間は条件が成り立っていても通れない（`除く=`）
     */
    except?: string;
    /**
     * 真の間は同行者が半透明で一人で通る（`幽霊=`）
     */
    ghost?: string;
    /**
     * 押されている間の速さの倍率（`速度倍率=`。0 より大きい）
     */
    speed_scale?: number;
    /**
     * ghost のときの同行者の不透明度（`濃さ=`。0..=1）
     */
    opacity?: number;
    /**
     * 同行者が主人公の後ろに立つ距離（`後ろ=`。背景 px、0 より大きい）
     */
    behind_px?: number;
    /**
     * 現れる・消えるのにかかる時間（`フェード=`。ms、0 以上）
     */
    fade_ms?: number;
}

/**
 * 魔石定義 (#889)。`[魔石 <id>] ... [/魔石]` ブロックで書く。
 *
 * 装備すると、戦闘中にその召喚獣を呼べる（1 人が 1 バトルで 1 回）。召喚獣の属性は、持ち主の攻撃（通常攻撃）と
 * 防御（耐性）に加わる。装備している間は `equip_bonus` が能力値に足され、レベルアップのたびに `growth` が恒久で足される。
 * 召喚の中身（`target` / `effect` / `builtin` / `message`）は `[特技]` と同じ書式・解釈で、MP は `mp`（既定 0）。
 * ボーナスは `atk+3, hp+20` のような生文字列で透過し、解釈と不正値の警告は runtime（`magicite.ts`）が行う（効果 DSL と同じ流儀）。
 */
export interface MagiciteDef {
    id: string;
    name: string;
    /**
     * 召喚獣の表示名（`召喚獣:`）。省略は `name`。
     */
    summon?: string;
    /**
     * 召喚獣の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。
     */
    elements?: string[];
    /**
     * 召喚の対象（使う側から見た相対表現。`[特技]` と同じ。既定 `相手単体`）。
     */
    target: string;
    /**
     * 召喚の効果 DSL（`[特技]` と同書式）。`builtin` と排他。
     */
    effect?: string;
    /**
     * 専用関数 ID（`SpellDef.builtin` と同じレジストリ）。
     */
    builtin?: string;
    /**
     * 召喚時に出す演出文（`{user}` は呼んだ側の名前）。省略は「{user} は {召喚獣} を よびだした！」。
     */
    message?: string;
    /**
     * 召喚の消費 MP（`消費MP:`。既定 0）。
     */
    mp?: number;
    /**
     * 装備している間だけ能力値に足す分（`装備時:` `atk+3, hp+20`）。JSON / TS 側のキーは `equipBonus`。
     */
    equipBonus?: string;
    /**
     * レベルアップのたびに恒久で足す分（`成長:` `atk+1`）。魔石を外しても上がった分は残る。
     */
    growth?: string;
    /**
     * 装備できる味方の id（`装備可:` カンマ区切り）。省略は誰でも装備できる。JSON / TS 側のキーは `equippableBy`。
     */
    equippableBy?: string[];
    /**
     * この魔石が呼ぶ召喚獣 (#750。`召喚獣id:`)。`[召喚獣 <id>]` の id。召喚の演出（画像・効果音・想像の層）と、
     * 魔石が自分の `効果`/`builtin` を持たないときの召喚の中身を引く。`召喚獣:`（表示名）とは別のキー。JSON / TS 側のキーは `summonId`。
     */
    summonId?: string;
}

export interface Chapter {
    number: number;
    title: string;
    hidden: boolean;
    default_bgm: string | undefined;
    scenes: Scene[];
}

export interface ChoiceOption {
    text: string;
    jump: string;
    /**
     * 条件付きロック (#591)。`- text → jump [条件: flag]` の `flag` をそのまま保持する。
     * `None` = 常に選択可能（既存動作）。`Some(flag)` は、`flag` が未定義または `false`
     * の間は表示はされるが選択できない「ロック」状態になる（既存の `[条件:]` ブロックと
     * 同じ真偽判定規則。フロント/TUI どちらもこのフィールドだけを見て判定する）。
     */
    condition?: string;
    /**
     * 完了(クリア済み)視覚状態 (#594、#596でキーワードを`完了`に改名)。
     * `- text → jump [完了: flag]` の `flag` をそのまま保持する。`condition`（ロック）
     * とは独立したフィールドで、同じ行に併記できる
     * （例: `- 異邦 → r02-01-last-rites [条件: route01_cleared] [完了: route02_cleared]`）。
     * `None` = 完了しない（既存動作）。`Some(flag)` は `flag` が真のとき選択は可能なまま
     * 見た目だけ暗くする「完了」状態になる（`condition` と同じ真偽判定規則）。
     */
    cleared?: string;
}

export interface Document {
    engine: string;
    /**
     * 画面比率。\"16:9\" / \"4:3\" / \"9:16\" / \"auto\"。未指定時は \"16:9\"。
     * \"auto\" (#442) は固定比率にロックせず、実ビューポートの向き（横長/縦長）に runtime 側
     * （NovelPlayer）が都度 \'16:9\'（横長・正方形）/ \'9:16\'（縦長）を選び直す fluid モード。
     * 既存作品（明示的に 16:9/4:3/9:16 を指定）は対象外・非破壊（runtime 側で分岐）。
     */
    aspect_ratio?: string;
    /**
     * 選択肢スタイル名 (#146)。`default` / `soft` / `monochrome` を想定。
     * 未指定時は `None`（runtime で `default` 扱い）。
     * frontmatter `choice_style: soft` で per-game 切替可能。
     */
    choice_style?: string;
    /**
     * per-game デフォルトフォント (#147)。CSS の font-family 文字列を生で受け取る。
     * 例: \"Klee One, cursive\" / \"Hina Mincho, serif\"。
     * 未指定時は runtime 既定 (`\'Noto Sans JP\', sans-serif`)。
     * 個別行で上書きしたい場合は [フォント: ...] ディレクティブで Dialog/Narration 直前に指定。
     */
    font_family?: string;
    /**
     * per-game デフォルトの本文フォントサイズ (px) (#283 補遺)。
     * 例: 9:16 ノベルでは小さめ (26)、16:9 ADV では大きめ (40)。
     * 未指定は runtime 既定 40（font_family と同じく per-game 単位の上書き）。
     */
    font_size?: number;
    /**
     * 会話の描画スタイル (#283)。`adv` / `novel` の対等 2 択。
     * `adv` = 下部 ADV 箱（話者名札あり）、`novel` = 全画面ノベル（ToHeart 式・名札なし・スクリム）。
     * frontmatter `dialog_style:` から流す。デフォルト値という概念は持たせず、作品ごとに明示指定する。
     * 未指定の既存作品は壊さないため runtime 側で `adv` にフォールバックするが、それは
     * 「正規デフォルト」ではなく未指定時の挙動。空文字は None 扱い（choice_style と同じ規約）。
     */
    dialog_style?: string;
    /**
     * Raycast 描画のパレット (#1287)。frontmatter `raycast_palette:` から流す。
     * `gb` = Game Boy 古典4色、\'fc\' = FC (NES) 系パレット。ピクセルアートテクスチャ
     * （壁・空・床）のインデックスデータをどちらのパレットで描くかの選択で、絵自体は共通。
     * 値は parser ではバリデーションせず生文字列で透過する（dialog_style と同じ流儀。
     * runtime 側で `gb` / `fc` 以外は警告して無視し、未指定・不正値の作品は従来描画のまま）。
     * 空文字は None 扱い（choice_style と同じ規約）。
     */
    raycast_palette?: string;
    /**
     * 質問役（主人公）の話者名 (#286)。`dialog_style: novel` の左右配置に使う per-game 設定。
     * 名札を出さない novel スタイルで、話者がこの名前と一致したら質問役＝左、それ以外（住人）は
     * 回答役＝右に振る。未指定なら従来配置（position トークン）のままで後方互換。
     * frontmatter `protagonist:` から流す。空文字は None 扱い（choice_style と同じ規約）。
     */
    protagonist?: string;
    /**
     * 立ち絵の足元アンカー Y 比率 (#308)。`characterY = screenHeight * character_y_ratio`。
     * 内部定数 `CHARACTER_Y_RATIO`（runtime 既定 1.0）と 1:1 対応する per-game 設定。
     * 1.0 = 足が画面下端 / >1.0（例 1.05）= 足が下端より下＝靴が画面外に切れる（ToHeart 式）。
     * 足元位置をどこに置くかはゲームごとに違うため、グローバル定数でなく作品ごとに明示指定する。
     * 未指定の既存作品は壊さないため runtime 側で 1.0 にフォールバックする（後方互換）。
     * dialog_style: novel/adv 非依存（両モードで同じ足元）。font_size と同じ per-game 数値設定だが
     * 比率なので f64。空・非数値は None 扱い（runtime 既定 1.0 にフォールバック）。
     */
    character_y_ratio?: number;
    /**
     * 立ち絵の目標表示高さ比率 (#360)。sprite 高さ = screenHeight * character_height_ratio。未指定は原寸。
     * character_y_ratio(#308) と同じ per-game 数値設定で、立ち絵をゲームごとに拡大・縮小して
     * 画面高さに対する見た目の大きさを揃えるための比率。character_y_ratio が足元位置なのに対し、
     * こちらは表示サイズ。未指定の既存作品は原寸のままで後方互換（runtime 側でフォールバック）。
     * dialog_style: novel/adv 非依存。比率なので f64。空・非数値は None 扱い。
     */
    character_height_ratio?: number;
    /**
     * キャラごとの立ち絵目標表示高さ比率 override (#364)。
     * `character_height_ratio`（#360）はスクリプト単位の単一値のため、1つのスクリプトに登場する
     * 全キャラの表示高さがテクスチャの縦pxに関わらず同一値に強制収束してしまう（身長差が潰れる）。
     * #360 では「大半は override 不要」としてこの per-character 対応を先送りしたが、
     * theo-hayami の10人キャストのように身長差を意図的に持たせるケースで必要になったため追加。
     * キーはキャラクター表示名、値は character_height_ratio と同じ意味の比率。
     * このマップに該当キャラがいなければ character_height_ratio（スクリプト単位）にフォールバックし、
     * どちらにも該当しなければ原寸（scale=1）にフォールバックする。
     * frontmatter `character_height_ratios: theo:0.65,hue:0.68,...` の形式（expressions= と同じ
     * カンマ区切り key:value 書式）から流す。
     */
    character_height_ratios?: Map<string, number>;
    /**
     * 立ち絵の元絵基準の一律スケール (#378)。`sprite.scale = character_scale`（uniform、幅もアスペクト比で追従）。
     * `character_height_ratio`（#360）/`character_height_ratios`（#364）は**画面基準**で
     * 表示高さ = 値 × screenHeight となり、元絵の縦px（texH）を割り消すため、身長差を焼き込んだ
     * 立ち絵の身長差が潰れる。それに対し character_scale は**元絵基準**で 表示px = 値 × textureHeight。
     * 元絵に焼き込んだ縦px差（身長差）をそのまま画面に出す。
     * 優先順位（runtime 側）: フィット/fit(#294) → character_scale(#378) → character_height_ratios(#364)
     * → character_height_ratio(#360) → 原寸 scale=1。両方指定なら character_scale を採用。
     * 対象は立ち絵（show）のみ。範囲クランプ・非有限/非正の未設定扱いは runtime 側（CharacterLayer）。
     * 空・非数値は None 扱い（後方互換）。frontmatter `character_scale:` から流す。
     */
    character_scale?: number;
    /**
     * 立ち絵の新規表示・退場フェード時間（ms）。frontmatter `character_fade_ms:` から流す。
     * 未指定なら runtime 既定 700ms（後方互換）。作品ごとに ToHeart 式のじわっとした登場へ
     * 調整するための per-game 数値設定。空・非数値は None 扱い。
     */
    character_fade_ms?: number;
    /**
     * 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間（ms） (#684)。
     * frontmatter `character_move_ms:` から流す。`character_fade_ms` と同系統の per-game 数値設定だが、
     * 方向引数を指定した `[登場:]`/`[退場:]`（`enter_direction`/`exit_direction` が `Some`）にだけ効き、
     * 従来の瞬間表示/フェードには影響しない。未指定なら runtime 既定 1400ms。空・非数値は None 扱い。
     */
    character_move_ms?: number;
    /**
     * 背景クロスフェード・退場（終劇）フェード時間（ms）。frontmatter `background_fade_ms:` から流す。
     * 未指定なら runtime 既定 700ms（現行 `BACKGROUND_CROSSFADE_MS`＝後方互換）。`character_fade_ms`
     * と対称の per-game 数値設定で、背景の表示（イン）・切り替え（クロスフェード）・退場（アウト）を
     * 作品ごとにゆっくり／速くして余韻を調整する。空・非数値は None 扱い。
     */
    background_fade_ms?: number;
    /**
     * イベント絵の表示・退場フェード時間（ms）。frontmatter `event_image_fade_ms:` から流す。
     * 個別の `[イベント絵: ..., フェード=N]` / `[イベント絵終了: フェード=N]` がある場合は
     * そちらを優先し、未指定時だけ runtime がこの値を使う。未指定なら runtime 既定 700ms。
     * 空・非数値は None 扱い。
     */
    event_image_fade_ms?: number;
    /**
     * イベント絵の遷移モード (#583) のプロジェクト単位デフォルト (#599)。
     * `[イベント絵: path, 遷移=...]` の `遷移`/`transition` が明示されていないタグは、
     * ハードコードされた `Fade` ではなくこの値をデフォルトとして使う（タグ側の明示指定は
     * 引き続きこのデフォルトより優先する = `dialog_style`/`header` と同じ「タグ最優先」原則）。
     * frontmatter `event_image_transition:` から流す。値は英語トークン固定 `\"fade\"`/`\"pixelate\"`
     * （大小無視）で、不正値・未指定は既定 `Fade` にフォールバックする（`header`/`normalizeHeaderMode`
     * と同じ後方互換パターン）。既存作品（本キー未指定）は `遷移` 未指定タグが従来どおり `Fade` に
     * 解決されるため非回帰。Gymnasia のような `遷移=pixelate` 多用作品はこのキーを
     * `\"pixelate\"` にすることで個別タグ付けを不要にできる。
     */
    event_image_transition?: EventImageTransition;
    /**
     * 下地ベタ（ステージ最背面の全面塗り＝`bgGraphics`）の既定色（`#rrggbb`）(#409)。
     * frontmatter `background_color:` から流す per-game 設定で、最初の背景絵がこの色から
     * `background_fade_ms` でフェードインする（未指定なら黒 `#000000`）。シーン単位の
     * `[背景色:]`（#273）の上書きとは別スロットで、上書きが無いときの戻り先＝地色になる。
     * 空文字は None 扱い（＝既定の黒）。文字列としてそのまま透過させる（色解決は runtime）。
     */
    background_color?: string;
    /**
     * Skip(S) ボタンを再生 UI に出すか (#310)。`true` = 出す（既定・後方互換）。
     * `false` で Skip(S) ボタンを描画しない（読み物として既読スキップを使わせたくない作品向け）。
     * skip-read-only ロジック（未読は解除）自体は変えない。ボタンの有無だけを制御する。
     * frontmatter `skip_enabled:` から流す。未指定なら None（runtime で true 扱い＝後方互換）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）は None（既定 true）にフォールバック。
     */
    skip_enabled?: boolean;
    /**
     * デバッグ HUD（D ボタン）を `/play`（PlayerScreen）に出すか (#310)。
     * `true` = 出す / 未指定・`false` = 出さない（本番非表示が既定）。
     * `/edit`（EditorScreen）は frontmatter に関係なく常時出す（編集者用＝別経路）ため、
     * この設定は再生専用画面の出し分けにのみ効く。
     * frontmatter `debug_enabled:` から流す。未指定なら None（runtime で false 扱い＝本番非表示）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外は None（既定 false）にフォールバック。
     */
    debug_enabled?: boolean;
    /**
     * 話者交代 nudge（ぴょこ）を novel で発火させるか (#382)。`true` = 発火（opt-in）。
     * `false` / 未指定で話者交代時のポーズ変化（nudgePose）を発火させない（既定オフ）。
     * 標準は話者交代時のポーズ差し替え（#337 クロスフェード）が「今この人」の合図を担うため nudge は不要。
     * nudge は開発中の稀な合図で、欲しい作品だけ `speaker_nudge: true` で opt-in する（theo-hayami は未指定）。
     * #286 の nudge ロジック自体は変えない。novel かつ話者交代かつ非スキップの発火条件に AND するだけ。
     * frontmatter `speaker_nudge:` から流す。未指定なら None（runtime で false 扱い＝nudge は opt-in）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
     */
    speaker_nudge?: boolean;
    /**
     * オート再生を最初からONにするか (#436)。frontmatter `auto_play:` から流す。
     * 未指定なら None（runtime で false 扱い＝手送り既定）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
     */
    auto_play?: boolean;
    /**
     * SeekBar（シナリオスライダ）のフィル／つまみ色（`#rrggbb`）(#440)。`background_color:` と同じ
     * 流儀で文字列を生透過し、色解決は runtime 側（未指定なら既定の水色 `#a8dadc`）。トラック背景
     * （暗いグレー）は据え置き。theo-hayami の金色トグルにスライダを揃えるための per-game 設定で、
     * SeekBar は全ゲーム共有部品ゆえグローバル変更せず frontmatter で作品ごとに指定する。
     * 空文字は None 扱い（＝既定色）。frontmatter `seekbar_color:` から流す。
     */
    seekbar_color?: string;
    /**
     * name-name 内部の全画面トグル（右上の三角）を表示するか。frontmatter `fullscreen_toggle:` から流す。
     * `false` のみ非表示、未指定・`true`・不正値は None/表示（従来どおり）。埋め込み先サイトが外側に
     * 同種のトグルを持つとき二重表示になるのを避ける用途。`fullscreen_toggle_color` とは直交（色だけ指定しても
     * 表示状態は変わらず、表示/非表示だけで他の UI 色は変わらない）。Novel モードのみ適用。
     */
    fullscreen_toggle?: boolean;
    /**
     * 全画面トグル三角の塗り色（`#rrggbb`）。frontmatter `fullscreen_toggle_color:` から流す。
     * `seekbar_color` と同じく文字列を生透過し、色解決は runtime 側（未指定・不正値は既定の金 `#b8934f`）。
     * 空文字は None 扱い。`fullscreen_toggle`（表示/非表示）とは直交。
     */
    fullscreen_toggle_color?: string;
    /**
     * 画面比率に応じて画像/テキストを左右・上下に分割配置する split_layout モード (#442)。
     * `true` = 横長ではキャラ画像を左半分・テキストウィンドウを右半分、縦長では画像を上半分・
     * テキストを下半分に固定配置する（Gymnasia 向け）。既存の `dialog_style`（adv/novel、
     * テキスト送りの挙動）とは独立の軸で、両者は併用できる。
     * 未指定・`false` は従来どおり（画像全面 + テキストオーバーレイ、後方互換）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
     * frontmatter `split_layout:` から流す。
     */
    split_layout?: boolean;
    /**
     * 文単位の厳密改頁 (#448)。`true` = ADV/novel どちらの `dialog_style` でも 1 ページ＝厳密に 1 文
     * に固定する。novel は既存の `paginateSentencesByLines` オーバーフロー安全策（1 文だけで
     * `maxLinesPerPage` を超える場合はその文単独で 1 ページ＝文途中改頁を避ける）はそのまま維持し、
     * その上に「1 ページに詰め込める文の上限を常に 1 文に固定する」制約を重ねるだけ（自動改ページ
     * 自体は常時 ON・オフ不可）。adv は現行の「Markdown 行単位で `text[]` を 1 ページとする」動作を
     * やめ、Dialog/Narration の `text[]` を連結して `splitIntoSentences` で分割し、1 文＝1 ページにする。
     * `dialog_style`（adv/novel の送り挙動）とは独立の軸で、両者と併用できる。
     * 未指定・`false` は従来どおり（後方互換）。`\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）
     * は None（既定 false）にフォールバック。frontmatter `sentence_per_page:` から流す。
     */
    sentence_per_page?: boolean;
    /**
     * テクスチャの拡大縮小フィルタを nearest-neighbor（ドット絵向け）にするか (#466)。
     * `true` = イベント絵・立ち絵（EventImageLayer / CharacterLayer が読み込む全テクスチャ）を
     * `texture.source.scaleMode = \'nearest\'` で拡大表示し、ブロック状のドットを保つ
     * （Gymnasia の 128x128 ドット絵イベント絵向け）。未指定・`false` は従来どおり
     * `\'linear\'`（滑らか、theo-hayami 等の塗り絵向け・後方互換）。
     * `\"true\"` / `\"false\"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
     * frontmatter `pixel_art:` から流す。
     */
    pixel_art?: boolean;
    /**
     * standalone 再生（埋め込みでない `/play/...` 直接オープン）時のプレイヤーヘッダ（戻る＋タイトル）
     * の出し方 (#519)。`\"visible\"`（既定・後方互換＝ヘッダを出す）/ `\"hidden\"`（完全非表示。戻る手段が
     * 無くなる想定なので原稿作者の判断に委ねる）/ `\"collapsed\"`（折りたたみ。普段は隠れているが
     * タップ等の操作で一時的に展開できる）の3択。iframe 埋め込み判定（`isEmbedded()`、#392）とは
     * **独立の軸**——埋め込み時は本設定に関係なく従来どおりヘッダを出さない。standalone でも
     * 戻られたくない作品（せおはやみ等の delivery ショーケースを埋め込み以外の経路で見せる場合）向け。
     * 値は parser でバリデーションせず生文字列で透過する（`dialog_style` / `choice_style` と同じ流儀）。
     * 未知値・空文字は None 扱いとし、runtime 側で `\"visible\"` にフォールバックする（後方互換）。
     * frontmatter `header:` から流す。
     */
    header?: string;
    /**
     * フルキャンバス画像表示モード (#530)。`true` = テキストウィンドウ（DialogBox/ChoiceOverlay）を
     * 完全に隠し、イベント絵をアスペクト比を保ったままキャンバス全幅で contain 表示する
     * （cover-fit のクロップはしない）。画像の高さが画面の表示可能高さを超える場合は追加の縮小を
     * せず縦スクロールで見せる（`split_layout` の左右/上下 50/50 固定・`EventImage.back = Hide`
     * の背景/立ち絵のみ隠す、とは別軸のレイアウトモード）。TUI版の `logo_image` スプラッシュ
     * （`tui/src/config.rs` `SplashConfig`）と同じ用途を GUI 側で担う。
     * 未指定・`false` は従来どおり（後方互換）。`\"true\"` / `\"false\"` のみ受け、それ以外
     * （空・非真偽値）は None（既定 false）にフォールバック。frontmatter `fullscreen_image:` から流す。
     */
    fullscreen_image?: boolean;
    /**
     * テロップ帯の予約 (#674)。**重なり回避は動的にしない**（kako-jun 2026-09-07 方針:
     * 「1段ずらす等の小細工をするくらいなら、最終行に本文がいかないようにしてもいい」）。
     * `true` のとき、`dialog_style: novel` の本文領域の下端をテロップ帯1段ぶん
     * （`computeTelopBandHeight(font_size)`、文字サイズ×0.7×行間1.4＋余白）上げ、改頁計算も
     * その縮小後の領域で行う。`位置=右上|左上` のテロップのみを使う作品は予約不要（`false` のまま）。
     * `false`（既定）の作品では、テロップは本文の上に半透明で重なる（それで構わない作品向け）。
     * 未指定・非真偽値は None（既定 false 相当、後方互換）。frontmatter `telop_reserve:` から流す。
     */
    telop_reserve?: boolean;
    /**
     * RPG 戦闘画面のレイアウト (#736)。`\"front\"`（既定・後方互換＝Undertale 風の正面配置）/
     * `\"side\"`（FF 系サイドビュー＝敵群が左・味方パーティが右・下にコマンドと HP パネル）の2択。
     * 値は parser でバリデーションせず生文字列で透過する（`dialog_style` / `header` と同じ流儀）。
     * 未知値・空文字は None 扱いとし、runtime 側で `\"front\"` にフォールバックする（後方互換）。
     * frontmatter `battle_layout:` から流す。
     */
    battle_layout?: string;
    /**
     * RPG 戦闘画面の背景画像パス (#736)。assets 相対パスを生文字列で透過する。
     * 未指定・空文字は None（従来どおりフィールドを半透明黒で暗くして残す、後方互換）。
     * frontmatter `battle_background:` から流す。
     */
    battle_background?: string;
    /**
     * RPG 戦闘スプライトの表示スタイル (#737)。`\"none\"`（既定・後方互換＝素材そのまま）/ `\"acrylic\"`
     * （アクリルスタンド風の後処理）の2択。値は parser でバリデーションせず生文字列で透過する
     * （`battle_layout` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `\"none\"` に
     * フォールバックする。GUI 専用（TUI は読まない）。frontmatter `sprite_style:` から流す。
     */
    sprite_style?: string;
    /**
     * アクスタ（`sprite_style: acrylic`）の台座の丸の、奥側の縁の見せ方 (#1187)。`\"same\"`（既定・手前と同じ濃さ＝従来どおり）/
     * `\"thin\"`（奥側を薄い線にして、透明な台座の向こう側が透けて見える表現にする）の2択。値は生文字列で透過し、runtime 側で
     * 不正値を `same` にする。`sprite_style` とは直交（アクスタの有無はそちら、本キーは台座の縁だけ）。GUI 専用。frontmatter `sprite_style_base_back_edge:` から流す。
     */
    sprite_style_base_back_edge?: string;
    /**
     * RPG 戦闘画面のウィンドウ配色テーマ (#744)。`\"dark\"`（既定・後方互換＝現行の半透明黒）/ `\"ff-blue\"`
     * （FF 風の青い帯状グラデーション＋白文字に黒い影）の2択。値は parser でバリデーションせず生文字列で
     * 透過する（`sprite_style` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `\"dark\"` に
     * フォールバックする。GUI 専用（TUI は読まない）。frontmatter `window_style:` から流す。
     */
    window_style?: string;
    /**
     * RPG 戦闘背景の彩度・明度を表示時のフィルタで落とすか (#753)。`\"on\"`（既定）/ `\"off\"` の2択。
     * 値は parser でバリデーションせず生文字列で透過する（`window_style` と同じ流儀）。未知値・空文字は
     * None 扱いとし、runtime 側で `\"on\"` にフォールバックする。GUI 専用（TUI は読まない）。
     * frontmatter `battle_background_tone:` から流す。
     */
    battle_background_tone?: string;
    /**
     * RPG 戦闘背景の被写界深度（DoF）風の手前ぼかし (#753)。`\"on\"` / `\"off\"`（既定）の2択。
     * 値は parser でバリデーションせず生文字列で透過する（`battle_background_tone` と同じ流儀）。未知値・空文字は
     * None 扱いとし、runtime 側で `\"off\"` にフォールバックする。GUI 専用（TUI は読まない）。
     * frontmatter `battle_background_dof:` から流す。
     */
    battle_background_dof?: string;
    /**
     * RPG 戦闘ログ（メッセージ）の 1 文字ずつ表示 (#755)。`\"on\"` / `\"off\"`（既定）の2択。
     * 値は parser でバリデーションせず生文字列で透過する（`battle_background_dof` と同じ流儀）。未知値・空文字は
     * None 扱いとし、runtime 側で `\"off\"` にフォールバックする。GUI 専用（TUI は読まない）。
     * frontmatter `battle_log_typewriter:` から流す。
     */
    battle_log_typewriter?: string;
    /**
     * RPG 戦闘の演出方式 (#745)。`\"dq\"`（既定・現行の見た目と挙動）/ `\"ff\"`（FF 式: 攻撃モーション・ダメージ数字の
     * ポップアップ・技名だけの中央寄せメッセージ窓）。値は parser でバリデーションせず生文字列で透過する
     * （`battle_log_typewriter` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `\"dq\"` にフォールバックする。
     * GUI 専用（TUI は読まない）。frontmatter `battle_presentation:` から流す。
     */
    battle_presentation?: string;
    /**
     * RPG 戦闘画面の地平線の高さ (#747)。画面高さに対する比（0.0〜1.0 の数値文字列。例 `\"0.3\"`）。
     * 値は parser でバリデーションせず生文字列で透過する。数値でない・範囲外は runtime 側で扱う。
     * `battle_perspective` が 0 超のときだけ効く。GUI 専用（TUI は読まない）。frontmatter `battle_horizon:` から流す。
     */
    battle_horizon?: string;
    /**
     * RPG 戦闘画面の遠近の強さ (#747)。0.0（既定・平面）〜1.0 の数値文字列。0 超で奥行き（行ごとの縮尺）が有効になる。
     * 値は parser でバリデーションせず生文字列で透過する。GUI 専用。frontmatter `battle_perspective:` から流す。
     */
    battle_perspective?: string;
    /**
     * RPG 戦闘画面の前景レイヤー画像パス (#747)。スプライトより手前（パネルより奥）に描く。
     * GUI 専用。frontmatter `battle_foreground:` から流す。
     */
    battle_foreground?: string;
    /**
     * RPG 戦闘の ATB 方式（FF5 風）の有効化 (#205)。`\"on\"` / `\"off\"`（既定）の2択。`on` のとき味方・敵ともゲージが
     * AGI に比例して溜まり、満タンの順に行動する（未指定・`off` は従来ターン制）。
     * 値は parser でバリデーションせず生文字列で透過する（`battle_log_typewriter` と同じ流儀）。GUI 専用（TUI は読まない）。
     * frontmatter `battle_atb:` から流す。
     */
    battle_atb?: string;
    /**
     * RPG 戦闘の ATB の進行方式 (#205)。`\"wait\"`（既定・コマンド選択中は時間停止）/ `\"active\"`（止めない）。
     * `battle_atb: on` のときだけ効く。値は生文字列で透過し、不正値・未指定は runtime 側で `\"wait\"` にフォールバックする。
     * GUI 専用。frontmatter `battle_atb_mode:` から流す。
     */
    battle_atb_mode?: string;
    /**
     * RPG 戦闘のコマンド窓の配置 (#204)。`\"grid\"`（既定・2x2）/ `\"cross\"`（FF6 の「短縮」風の十字）。
     * 値は生文字列で透過し、不正値・未指定は runtime 側で `\"grid\"` にフォールバックする。GUI 専用。
     * frontmatter `battle_command_layout:` から流す。
     */
    battle_command_layout?: string;
    /**
     * RPG 戦闘のコマンド表示名の上書き (#204)。`attack=斬る, spell=魔石` のように `id=表示名` をカンマ区切りで並べる
     * （id は attack / spell / item / escape。部分指定可）。値は生文字列で透過し、runtime 側で解釈する。GUI 専用。
     * frontmatter `battle_command_labels:` から流す。
     */
    battle_command_labels?: string;
    /**
     * RPG 戦闘のコマンドの構成と順序 (#873)。`skill, spell, item, escape` のように id をカンマ区切りで並べる
     * （id は attack / skill / spell / item / escape。未指定は既定の attack, spell, item, escape）。
     * 値は生文字列で透過し、runtime 側で解釈する。GUI 専用。frontmatter `battle_commands:` から流す。
     */
    battle_commands?: string;
    /**
     * RPG 戦闘の開始・終了の画面遷移 (#830)。`\"none\"`（既定・現行の挙動）/ `\"ff\"`（開始=操作キャラ付近を2段でズームして暗転、
     * 終了=黒を経由してフェードで戻る）/ `\"ff-mosaic\"`（`ff` に暗さ連動のモザイクを足す）。値は parser でバリデーションせず生文字列で透過し、runtime 側で未知値・空文字は
     * `\"none\"` にフォールバックする。GUI 専用（TUI は読まない）。frontmatter `battle_transition:` から流す。
     */
    battle_transition?: string;
    /**
     * RPG 戦闘モーションの時間・距離のプリセット (#956)。`\"default\"`（現行）/ `\"snappy\"`（キビキビ）。値は parser でバリデーションせず
     * 生文字列で透過し、runtime 側で未知値・空文字は警告して `\"default\"` にフォールバックする。`battle_presentation: ff` のときだけ効く。
     * GUI 専用（TUI は読まない）。frontmatter `battle_motion:` から流す。
     */
    battle_motion?: string;
    /**
     * RPG 戦闘の敵名ウィンドウ (#954)。`\"window\"` のとき、FF 風戦闘（`battle_layout: side` + `battle_presentation: ff`）で
     * コマンド窓の右隣に敵名の窓を出す。未指定・空は None（無効）。値は parser でバリデーションせず生文字列で透過し、
     * runtime 側で未知値は警告して無効にする。GUI 専用（TUI は読まない）。frontmatter `battle_enemy_list:` から流す。
     */
    battle_enemy_list?: string;
    /**
     * フィールドの感情吹き出しの設定 JSON のパス (#943)。assets 相対パスを生文字列で透過する（`battle_background` と
     * 同じ流儀）。読み込み・検証は frontend（一枚絵フィールドの `emotions` と同じ検証。不正は警告して無視）。
     * 未指定・空は None（従来どおり吹き出しなし）。GUI 専用（TUI は読まない）。frontmatter `field_emotions:` から流す。
     */
    field_emotions?: string;
    /**
     * 戦闘のエフェクト重ね (#936) の設定 JSON のパス (#941)。assets 相対パスを生文字列で透過する（`field_emotions` と
     * 同じ流儀）。読み込み・検証は frontend（`parseBattleEffects`。不正は警告して無視）。
     * 未指定・空は None（従来どおりエフェクトなし）。GUI 専用（TUI は読まない）。frontmatter `battle_effects:` から流す。
     */
    battle_effects?: string;
    /**
     * RPG 戦闘（`battle_layout: side`）の敵の見えないグリッド (#839)。`列数x行数`（例 `6x2`、半角 x / × 可）。
     * 値は parser でバリデーションせず生文字列で透過し、runtime 側（`normalizeEnemyGrid`）で列 1〜12・行 1〜4 に丸める。
     * 不正値・未指定は無効＝従来の配置。GUI 専用（TUI は読まない）。frontmatter `battle_enemy_grid:` から流す。
     */
    battle_enemy_grid?: string;
    /**
     * 敵の絵とメッセージ窓の重なり許容量 (#838 / #839)。0〜0.5 の数値文字列（既定 0.25）。
     * 値は生文字列で透過し、runtime 側で丸める（不正は既定）。GUI 専用。frontmatter `battle_enemy_window_overlap:` から流す。
     */
    battle_enemy_window_overlap?: string;
    /**
     * フィールドメニューでどうぐ・まほうを使って成功したときの文 (#1185)。`on`（既定）/ `off`（文を出さず HP の数字などの変化だけで見せる）。
     * 値は生文字列で透過し、runtime 側で不正値を警告して on にする。失敗の文（MP 不足など）は対象外。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_use_message:` から流す。
     */
    field_menu_use_message?: string;
    /**
     * フィールドメニューのステータス画面の配置 (#1191)。`line`（既定・従来の 1 列）/ `ff`（FF5・FF6 風に領域へ分けて並べる）。
     * 値は生文字列で透過し、runtime 側で不正値を警告して line にする。他のキーとは結合しない。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_status_layout:` から流す。
     */
    field_menu_status_layout?: string;
    /**
     * フィールドメニューの経験値の表示 (#1186)。`off`（既定・従来）/ `on`（左のパーティ枠の各キャラに「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」を出す）。
     * 値は生文字列で透過し、runtime 側で不正値を警告して off にする。経験値表（`経験値表:`）を持たないキャラには出さない。他のキーとは結合しない。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_exp:` から流す。
     */
    field_menu_exp?: string;
    /**
     * 敵グリッドの縦位置 (#1178)。`center`（領域の縦中央）/ `bottom`（下端そろえ・既定）。
     * 値は生文字列で透過し、runtime 側（`normalizeEnemyGridAlign`）で不正値を警告して bottom にする。GUI 専用。frontmatter `battle_enemy_grid_align:` から流す。
     */
    battle_enemy_grid_align?: string;
    /**
     * 敵グリッドの水平の広がり (#1178)。`normal`（既定）/ `wide`。値は生文字列で透過し、runtime 側（`normalizeEnemyGridExtent`）で不正値を警告して normal にする。GUI 専用。
     * frontmatter `battle_enemy_grid_extent:` から流す。
     */
    battle_enemy_grid_extent?: string;
    /**
     * 足元が下のパネルに隠れてよい量 (#1178)。0〜0.5 の数値（各敵の枠の高さに対する比）。値は生文字列で透過し、runtime 側で丸める（不正は 0＝従来）。GUI 専用。
     * frontmatter `battle_enemy_window_overlap_bottom:` から流す。
     */
    battle_enemy_window_overlap_bottom?: string;
    /**
     * 味方の斜め一列の並び (#1178)。`default`（既定）/ `tall`。値は生文字列で透過し、runtime 側（`normalizePartyLayout`）で不正値を警告して default にする。GUI 専用。
     * frontmatter `battle_party_layout:` から流す。
     */
    battle_party_layout?: string;
    /**
     * 戦闘の窓で入り切らない文字の扱い (#1183)。`ellipsis`（既定・末尾を「…」で省略）/ `scroll`（窓の幅でクリップしてゆっくり横スクロール）。
     * 値は生文字列で透過し、runtime 側（`normalizeBattleTextOverflow`）で不正値を警告して ellipsis にする。GUI 専用。frontmatter `battle_text_overflow:` から流す。
     */
    battle_text_overflow?: string;
    /**
     * 内部トレースログ (#1197)。`on`（端末の中だけに直近の出来事を記録する）/ `off`（既定・何も記録しない）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
     * frontmatter `trace:` から流す。
     */
    trace?: string;
    /**
     * ATB で満タンの味方が複数いるとき、味方のタップで入力キャラを切り替える (#1195)。`off`（既定・従来）/ `on`。
     * 値は生文字列で透過し、runtime 側（`normalizeBattleAtbSwitch`）で `on` 以外を `off` にする。ターン制（ATB でない戦闘）では何もしない。GUI 専用。frontmatter `battle_atb_switch:` から流す。
     */
    battle_atb_switch?: string;
    /**
     * 戦闘の対象選択・番の印の出し方 (#1189)。`off`（既定・従来）/ `ff`（FF 式: 対象は手のカーソルだけで指し〔手は敵の左から右向き〕、敵名窓の対象の行は明るい帯で強調して手は出さない。番は頭上の ▼ と名前の左の ▶ で示し、▷ は出さない。side のみ）。
     * 値は生文字列で透過し、runtime 側（`normalizeBattleTargetCursor`）で不正値を警告して `off` にする。GUI 専用。frontmatter `battle_target_cursor:` から流す。
     */
    battle_target_cursor?: string;
    /**
     * 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。0〜1 の数値の生文字列（HP 割合がこの値**未満**のとき待機姿を weak にする）。未指定は出さない（従来）。
     * 値は生文字列で透過し、runtime 側（`normalizeWeakThreshold`）で検証する。GUI 専用。frontmatter `battle_weak_threshold:` から流す。
     */
    battle_weak_threshold?: string;
    /**
     * 一枚絵フィールドの会話窓の文字サイズ (#1184)。`normal`（既定＝従来）/ `battle`（戦闘のメッセージ窓と同じ大きさ）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
     * frontmatter `dialog_font_size:` から流す。
     */
    dialog_font_size?: string;
    /**
     * 一枚絵フィールドの会話窓（`window_style` を書いた作品の窓）の高さ (#1184)。画面高さに対する比（上限 0.6・下限は文字サイズで決まる）（既定 0.28＝従来）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
     * frontmatter `dialog_window_height:` から流す。
     */
    dialog_window_height?: string;
    /**
     * 一枚絵フィールドの会話窓（`window_style` を書いた作品の窓）の話者名の見せ方 (#1184)。`inline`（既定＝従来）/ `large` / `plate`。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
     * frontmatter `dialog_name_style:` から流す。
     */
    dialog_name_style?: string;
    chapters: Chapter[];
}

export interface NpcData {
    id: string;
    name: string;
    x: number;
    y: number;
    color: number;
    message: string[];
    /**
     * スプライトシートへの相対パス（例: `character.png`）。
     * 未指定の場合は従来どおり色付き四角で描画される。
     * parser は値を生文字列として透過する（パス存在や形式の検証はレンダラー側の責務）。
     * Markdown 属性は空白区切りのためパスに空白を含められない（引用記法は未対応）。
     */
    sprite?: string;
    /**
     * 歩行アニメーションのフレーム数（方向あたり）。
     * ドラクエ式の 2 フレーム（足踏み）が標準。未指定の場合はレンダラー側のデフォルト（= 2）を使う。
     * parser は `>= 1` の整数を受理するだけ（上限チェックなし）。
     * 実用上の妥当範囲 1〜4 はレンダラー側で clamp する想定。
     */
    frames?: number;
    /**
     * NPC が向いている方向。`向き=下` のように指定する。
     * 未指定の場合はレンダラーのデフォルト（= `Down`）で描画される。
     * 自律移動は未対応のためアイドル中はこの向きのまま。将来の「話しかけ時にプレイヤーを向く」拡張はレンダラー側で上書きする想定。
     */
    direction?: Direction;
    /**
     * 会話ダイアログに表示する顔画像（portrait）への相対パス（例: `elder_portrait.png`）。
     * 未指定の場合は DialogBox に顔枠が表示されず従来どおり名前＋本文のみの表示になる。
     * Issue #73 Phase 1 で追加。VN 風の固定顔枠のみで、動的表情切替（Phase 2 / #101）は別フィールド。
     * parser は値を生文字列として透過する（パス存在や形式の検証はレンダラー側の責務）。
     * Markdown 属性は空白区切りのためパスに空白を含められない（引用記法は未対応）。
     */
    portrait?: string;
    /**
     * 表情差分マップ（#101 Phase 2）。
     * キーは表情名（例: \"normal\" / \"sad\" / \"angry\"）、値は portrait 画像への相対パス。
     * Markdown 属性は `expressions=normal:normal.png,sad:sad.png` の形式で指定する。
     * NPC の message 内の `[expression=sad]` で実行時に portrait が切り替わる。
     */
    expressions?: Map<string, string>;
    /**
     * 「はなす」時に再生するイベント名（#187）。
     * 指定時は `message` の代わりにこのイベントを EventRunner で再生する。
     * 未指定の場合は従来通り `message` を DialogBox に表示。
     */
    scene?: string;
    /**
     * 一枚絵フィールドでの表示の高さ(px)。`高さ=96` (#1100)。未指定は None。
     */
    height?: number;
    /**
     * 一枚絵フィールドの歩行絵(4 方向 × 3 コマ)の名前の規則 1 語。`絵=kid` (#1106)。
     * 展開は `<値>-walk-<up|down|left|right>-<1|2|3>.webp` の 12 枚(展開は配線の段階)。未指定は None。
     */
    walk_sprites?: string;
}

export interface PlayerStartData {
    x: number;
    y: number;
    direction: Direction;
    /**
     * 一枚絵フィールドでの表示の高さ(px)。`[プレイヤー @x,y 高さ=96]` (#1100)。未指定は None。
     */
    height?: number;
}

export interface RpgMapData {
    width: number;
    height: number;
    tile_size: number;
    tiles: number[][];
    /**
     * タイル座標 [y][x] ごとの壁高さ（1.0 = 標準、0.5 = 半壁、2.0 = 二階建て等）。
     * 未指定時は None。ランタイム fallback は 1.0。
     * Issue #90 で Markdown `[壁高さ]` ブロックから読み込み可能にした。
     */
    wall_heights?: number[][];
    /**
     * タイル座標 [y][x] ごとの床高さ（0.0 = 地面標準、0.5 = 半段、1.0 = 1タイル分上）。
     * 未指定時は None。ランタイム fallback は 0.0。
     * Issue #90 で Markdown `[床高さ]` ブロックから読み込み可能にした。
     */
    floor_heights?: number[][];
    /**
     * タイル座標 [y][x] ごとの天井高さ（1.0 = 標準、0.5 = 低天井トンネル等）。
     * 未指定時は None。ランタイム fallback は 1.0。
     * Issue #90 で Markdown `[天井高さ]` ブロックから読み込み可能にした。
     */
    ceiling_heights?: number[][];
    /**
     * 確率エンカウントの分母（DQ4 式、`Math.random() < 1/N`）。
     * `[エンカウント率: 1/16]` または `[エンカウント率: 16]` で指定。
     * `0` は「絶対にエンカウントしない安全マップ」（街・室内向け）。未指定 = エンカウントなし。
     * Issue #172 で追加。
     */
    encounter_rate?: number;
    /**
     * エンカウント時に抽選される敵グループ名のリスト（重み指定が無ければ均等）。
     * `[エンカウント群: slime, ghost, slime+skeleton]` で指定。
     * 各要素は単体モンスター ID または `+` 連結の複合（同時出現）。
     * 修飾子 `@C1`（配置）`*3` `*1..3`（個数）末尾 `:3`（重み）は生文字列のまま透過し、
     * TS 側 (enemyGroup.ts) が解釈する（#839）。
     * 未指定の場合 encounter_rate が設定されていてもエンカウントしない。
     * Issue #172 で追加。
     */
    encounter_groups?: string[];
}

export interface Scene {
    id: string;
    title: string;
    view?: SceneView;
    events: Event[];
}

export type BgmAction = "Play" | "Stop";

export type BlackoutAction = "On" | "Off";

export type Direction = "Up" | "Down" | "Left" | "Right";

export type Easing = "Linear" | "EaseIn" | "EaseOut" | "EaseInOut" | "EaseOutBack";

export type Event = { Dialog: { character: string | undefined; expression: string | undefined; position: string | undefined; text: string[]; voice_path?: string; font_family?: string; bubble_style?: string; fit?: boolean; depth?: number } } | { Narration: { text: string[]; voice_path?: string; font_family?: string; bubble_style?: string } } | { Background: { path: string; fade_top?: number; fade_bottom?: number; fade_left?: number; fade_right?: number; brightness?: number } } | { Emotion: { target: string; kind: string; duration_ms?: number } } | { BackgroundBoard: { path: string; depth?: number; flip_from?: string; flip_ms?: number } } | { Prop: { path: string; depth?: number; flip_from?: string; flip_ms?: number } } | { Wall: { path: string; loop?: boolean; mute?: boolean } } | "WallExit" | { StageFront: { path: string } } | "StageFrontExit" | { Weather: { kind: WeatherKind; intensity?: number } } | "WeatherExit" | { Floor: { path: string; height?: number } } | "FloorExit" | { StageTurn: { duration_ms?: number } } | { Video: { path: string; position?: string; scale?: number; loop?: boolean; mute?: boolean; fade_top?: number; fade_bottom?: number; fade_left?: number; fade_right?: number } } | "VideoExit" | { EventImage: { path: string; back?: EventImageBack; fade_ms?: number; transition?: EventImageTransition; effects?: AmbientEffects } } | { EventImageExit: { fade_ms?: number } } | { Telop: { text: string; position?: TelopPosition; seconds?: number; kind?: string } } | { BackgroundColor: { color: string } } | { Bgm: { path: string | undefined; action: BgmAction; fade_ms?: number } } | { Se: { paths: string[]; fade_ms?: number; count?: number; gap_min_ms?: number; gap_max_ms?: number } } | { Blackout: { action: BlackoutAction } } | { CameraMode: { mode: CameraMode; orientation?: CameraOrientation; elevation?: CameraElevation; zoom?: string; zoom_strength?: number } } | "SceneTransition" | "PageBreak" | { Exit: { character: string; fade_ms: number | undefined; exit_direction?: StageDirection } } | { Enter: { character: string; expression?: string; position?: string; fit?: boolean; enter_direction?: StageDirection; depth?: number } } | { Wait: { ms: number } } | "WaitDisplayComplete" | { Choice: { options: ChoiceOption[]; columns?: number } } | { Flag: { name: string; value: FlagValue } } | { Condition: { flag: string; events: Event[] } } | { Jump: { target: string } } | { ExpressionChange: { character: string; expression: string } } | { RpgMap: RpgMapData } | { FieldMap: FieldMapData } | { Field: { scene: string; x?: number; y?: number; direction?: Direction } } | { FieldEdge: FieldEdgeData } | { FieldWarp: FieldWarpData } | { FieldShake: { amplitude_y: number; period_ms?: number } } | { FieldScroll: { image: string; speed: number; y?: number } } | { FieldAssist: FieldAssistData } | { FieldSettings: FieldSettingsData } | { FieldWalkSprite: FieldWalkSpriteData } | { CharacterForms: CharacterFormsDecl } | { FieldMenu: FieldMenuData } | { FieldMenuItem: FieldMenuItemData } | { UiImages: UiImagesData } | { Currency: string } | { PlayerStart: PlayerStartData } | { Npc: NpcData } | { Monster: MonsterDef } | { Item: ItemDef } | { Spell: SpellDef } | { Skill: SkillDef } | { Status: StatusDef } | { BattleScript: BattleScriptDef } | { Magicite: MagiciteDef } | { Summon: SummonDef } | { Job: JobDef } | { PartyMember: PartyMemberDef } | { RpgEvent: { name: string; commands: EventCommand[] } } | { RpgTrigger: { x?: number; y?: number; auto?: boolean; scene: string; once?: boolean; radius?: number } } | { Animate: { target: string; dx?: string; dy?: string; rotation?: string; scale?: number; duration_ms: number; easing?: Easing } } | { TextEffect: { target: string; effect?: TextEffectPreset; stagger_ms?: number; ms_per_char?: number; dx?: string; dy?: string; rotation?: string; scale?: number; alpha?: number; duration_ms?: number; easing?: Easing; cursor?: boolean; blink_ms?: number; cursor_color?: string } } | { Underline: { target: string; color?: string; thickness?: number; duration_ms?: number; offset?: number; easing?: Easing } } | { TitleShow: { text: string; font_family?: string; position?: string; color?: string; size?: number; x?: number; y?: number } } | { Label: { text: string; color?: string; position?: string; size?: number; id?: string; font_family?: string; align?: string; after?: string; x?: number; y?: number } } | { Image: { path: string; position?: string; shape?: string; size?: number; id?: string; x?: number; y?: number; transition?: EventImageTransition; fade_ms?: number } } | { DialogBorderless: { borderless: boolean } } | { Shake: { intensity_px?: number; duration_ms?: number } } | { Flash: { color?: string; alpha?: number; duration_ms?: number; area?: FlashArea; strobe?: number; interval_ms?: number } } | { Fade: { target?: string; color?: string; from_alpha?: number; to_alpha?: number; duration_ms?: number } } | { Spotlight: { target?: string; color?: string; radius?: number } } | "SpotlightOff" | { PaperDollOutline: { enabled: boolean; color?: string; thickness?: number } } | { Curtain: { path: string; characters_in_front: boolean } } | "CurtainUp";

export type FlagValue = { Bool: boolean } | { String: string } | { Number: number };

export type SceneView = "TopDown" | "Raycast";


export function emit_markdown(input: any): string;

export function parse_markdown(input: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly emit_markdown: (a: any) => [number, number, number, number];
    readonly parse_markdown: (a: number, b: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
