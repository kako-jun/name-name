use serde::{Deserialize, Serialize};
#[cfg(target_arch = "wasm32")]
use tsify_next::Tsify;

/// RPG イベントのコマンド単体 (#187 / #196)。
/// RpgEvent の commands に列挙され、EventRunner が順に実行する。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
#[serde(tag = "type")]
pub enum EventCommand {
    /// NPC をタイル単位でアニメ移動させる。
    /// `[NPC移動: 長老 → @5,3 速度=1]`
    NpcMove {
        npc: String,
        x: u32,
        y: u32,
        /// タイル/秒。既定 3。
        #[serde(default = "default_npc_move_speed")]
        speed: u32,
        /// 移動後の向き。未指定なら移動方向に自動設定。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        direction: Option<Direction>,
    },
    /// 指定 ms 待機する。`[待機: 500]`
    Wait { ms: u32 },
    /// 一枚絵フィールドの仲間を同時に歩かせる (#1269)。`[仲間移動: ミナ → @600,420 向き=右、タオ → @700,420]`。
    /// まだ出ていない仲間は主人公に重なった位置から出る。全員が着くまで待つ。
    PartyMove { members: Vec<PartyPosition> },
    /// 仲間を歩かせず立ち位置に置く (#1269)。`[仲間配置: …]`（場面転換型のイベント。分離・合流しない）。
    PartyPlace { members: Vec<PartyPosition> },
    /// 出ている仲間が主人公へ歩いて重なり、消える (#1269)。`[仲間合流]`。着くまで待つ。
    PartyMerge,
    /// フラグを立てる (#1069)。`[フラグ: name = value]`。ノベルの `Event::Flag` と同じ書式・意味。
    Flag { name: String, value: FlagValue },
    /// 条件分岐 (#1069)。`[条件: flag] … [/条件]`（入れ子可）。実行がここに来たときのフラグで判定する。
    Condition {
        flag: String,
        commands: Vec<EventCommand>,
    },
    /// 別の `[イベント 名前]` へ移る (#1069)。`[ジャンプ: 名前]`。現在のイベントの残りは捨てる。
    Jump { target: String },
    /// 選択肢 (#1069)。`[選択] … [/選択]`。`ChoiceOption::jump` は `[イベント 名前]` の名前。
    Choice {
        options: Vec<ChoiceOption>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        columns: Option<u32>,
    },
    /// 台詞を表示する。既存 Dialog イベントに対応。
    Dialog {
        character: Option<String>,
        text: Vec<String>,
    },
    /// ナレーションを表示する。
    Narration { text: Vec<String> },
    /// 脚本制御の戦闘 (`[戦闘 <id>]`、#741) を始め、終わるまで待つ。`[戦闘: noto_water]`
    Battle { id: String },
    /// 一枚絵フィールドで店を開き、閉じるまで待つ (#1085)。`[買い物: potion, ether]`（`[イベント]` 内専用）。
    /// 中身は `[アイテム]` の id の列で、値段はそのアイテムの `価格`。
    Shop { items: Vec<String> },
    /// フィールドの感情吹き出し (#946)。`[感情: 対象, 種類(, 持続=ms)]`。`Event::Emotion` (#943) と同じ中身で、
    /// 表示後すぐ次のコマンドへ進む（待たない）。対象・種類は生文字列で透過し、解決は frontend の `emotionHost` 側。
    Emotion {
        target: String,
        kind: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u32>,
    },
    /// フィールドを終える (#1100)。`[フィールド終了]`（`[イベント]` 内専用）。
    /// 呼び出し位置へ戻るのではなく、`[フィールド: …]` の次の行へ進むだけ。
    FieldEnd,
    /// ワープ先を呼ぶ (#1102)。`[ワープ: 名前]`（`[イベント]` 内専用）。`[ワープ 名前 → …]` の宣言を名前で指す。
    Warp { id: String },
    /// 一枚絵フィールドの別の場面へ移る (#1072)。`[場面移動: 場面ID @x,y 向き=左]`（`[イベント]` 内専用）。
    /// 書式は `Event::Field`（`[フィールド:]`）と同じ。`向き=` 省略 = 向きを変えない。`@x,y` は parser では任意だが、フィールドの実行では必須（省略は警告して移動しない）。
    SceneMove {
        scene: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        direction: Option<Direction>,
    },
}

/// `[仲間移動:]` `[仲間配置:]` の 1 人分 (#1269)。`名前 → @x,y 速度=N 向き=D`。座標は背景ピクセル。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct PartyPosition {
    pub name: String,
    pub x: u32,
    pub y: u32,
    /// `[NPC移動:]` と同じ単位。既定 3。`[仲間配置:]` では使わない。
    #[serde(default = "default_npc_move_speed")]
    pub speed: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<Direction>,
}

fn default_npc_move_speed() -> u32 {
    3
}

/// serde の既定値 `true`（`Event::Wall` のループ・ミュート)。
fn default_true() -> bool {
    true
}

/// serde の `skip_serializing_if` 用。既定値 `true` のときは JSON に出さない。
fn is_true(value: &bool) -> bool {
    *value
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum BgmAction {
    Play,
    Stop,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum BlackoutAction {
    On,
    Off,
}

/// カメラモード (#681)。既定は `Novel`（正投影＝カメラ正面固定、奥行きによる縮小なし、
/// 既存のノベル/ADV描画と完全一致・非回帰）。`Theater` は透視投影（奥行きに応じて縮小）を
/// 適用する演劇/漫才向けカメラ。`dialog_style`/`split_layout` と同じく、既存の描画モードを
/// 置き換えず積み重なる独立の per-scene 設定軸（docs/architecture.md「シアターモード構想」）。
/// `[カメラ: シアター]` / `[カメラ: ノベル]` でシーン単位に切り替える。台本フォーマット・
/// キャラ配置・大道具/小道具・BGM/SE/立ち絵/背景はモード非依存で共通のまま（#681 スコープ）。
/// 実際の depth 値付与とそれを使った縮小描画の配線は別 Issue（#683）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum CameraMode {
    #[default]
    Novel,
    Theater,
}

/// シアターモードのカメラの向き (#681)。既定は `Audience`（客席視点、通常の観客視点で
/// 舞台を見る構図）。`Stage` は逆転（演者の背中越しに客席が見える構図。客席用の背景絵が
/// 別途要る）。`CameraMode::Novel` では意味を持たない（常に無視される）。
/// `[カメラ: シアター, 向き: 客席]` / `[カメラ: シアター, 向き: 舞台]`。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum CameraOrientation {
    Audience,
    Stage,
}

/// 舞台方向（上手/下手） (#684)。入場・退場モーションの向きを表す。
/// 客席から見て舞台向かって右側が「上手」、左側が「下手」（伝統的な演劇/歌舞伎の慣習語彙。
/// dev-doctrine 規律7「Markdown構文キーワードは汎用名にする」の対象外＝特定ゲームの世界観語彙ではない）。
/// 画面座標の対応（runtime 側の解釈）: 上手 = 画面右端の外側、下手 = 画面左端の外側。
/// `[登場: 名前, 上手から]` / `[退場: 名前, 下手へ]` で指定する。省略時は `None`（従来通りの
/// 瞬間表示/フェード、後方互換）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum StageDirection {
    Kamite,
    Shimote,
}

/// シアターモードのカメラ仰角 (#682)。既定は水平（`None`、正面固定・従来通り）。`LookUp` は
/// 見上げ（斜め下から見上げるアングル、力強さ・迫力）、`LookDown` は見下ろし（斜め上から
/// 見下ろすアングル、俯瞰・儚さ）。`CameraMode::Novel` では意味を持たない（常に無視される）。
/// `向き`（客席/舞台）とは独立した第2軸（docs/architecture.md「シアターモード構想」）。
/// `[カメラ: シアター, 仰角: 見上げ]` / `[カメラ: シアター, 仰角: 見下ろし]`。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum CameraElevation {
    LookUp,
    LookDown,
}

/// イベント絵の背面（背景・立ち絵）扱い (#351)。既定は `Hide`。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum EventImageBack {
    /// 表示中は背景・立ち絵を隠す（本物のイベント絵用途）。
    #[default]
    Hide,
    /// 背景・立ち絵は裏で維持したまま前面画像だけ出す（物証アップ/一時ズーム用途）。
    Keep,
}

/// イベント絵の遷移モード (#583)。この型自体の Rust 既定は `Fade`（既存の透明度フェード、非回帰）
/// だが、`[イベント絵:]` タグの実効デフォルト（`遷移=` 未指定時にどちらへ倒れるか）は
/// `Document::event_image_transition`（frontmatter `event_image_transition:`、#599）が
/// プロジェクト単位で上書きできる。タグ側で `遷移=fade`/`遷移=pixelate` を明示すれば、
/// そちらが常に frontmatter デフォルトより優先される。
/// `Pixelate`: 表示中の絵のドットを段階的に荒くしてから次の絵に切り替え、また段階的に
/// 細かく戻す。狙いは、一度粗いドットを見せることで切り替わった後の絵が相対的に細かく
/// 見える錯覚を作ること。所要時間は新規パラメータを追加せず既存の `fade_ms` を「遷移全体の
/// 所要時間」として流用する（GUI/TUI 共通、下記 `EventImage::transition` 参照）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum EventImageTransition {
    /// 既存の透明度フェード（非回帰）。
    #[default]
    Fade,
    /// ドットが段階的に荒くなる→切り替わる→段階的に細かく戻る。
    Pixelate,
}

/// 天候演出の種類 (#706)。`[天候: 雨]` / `[天候: 雪]` / `[天候: 桜]`。
/// 粒は物理演算せず、経過時間から決定論的に位置を出す（描画側の責務。保存状態は種類と強さだけ）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum WeatherKind {
    /// 雨。速い直線落下の細長い線。
    Rain,
    /// 雪。ゆっくり落下しながら周期的に左右へ揺れる丸い粒。
    Snow,
    /// 桜吹雪。ゆっくり落下・大きめの左右揺れ・回転する花びら。
    Sakura,
}

/// 天候の強さ（粒の密度の倍率）の既定値 (#706)。
pub const WEATHER_INTENSITY_DEFAULT: f32 = 1.0;
/// 天候の強さの下限・上限 (#706)。範囲外はこの範囲へクランプする。
pub const WEATHER_INTENSITY_MIN: f32 = 0.1;
pub const WEATHER_INTENSITY_MAX: f32 = 3.0;

/// 床の帯の高さ（画面高さに対する比）の既定値 (#706 第2弾)。
pub const FLOOR_HEIGHT_DEFAULT: f32 = 0.25;
/// 床の帯の高さ比の下限・上限 (#706 第2弾)。範囲外はこの範囲へクランプする。
pub const FLOOR_HEIGHT_MIN: f32 = 0.05;
pub const FLOOR_HEIGHT_MAX: f32 = 1.0;

/// 回転舞台 `[舞台回転]` の所要時間の上限（ms）(#704 第2弾)。
pub const STAGE_TURN_MAX_MS: u32 = 5000;

fn default_floor_height() -> f32 {
    FLOOR_HEIGHT_DEFAULT
}

/// serde の `skip_serializing_if` 用。既定の高さ（0.25）のときは JSON に出さない。
fn is_default_floor_height(value: &f32) -> bool {
    *value == FLOOR_HEIGHT_DEFAULT
}

fn default_weather_intensity() -> f32 {
    WEATHER_INTENSITY_DEFAULT
}

/// serde の `skip_serializing_if` 用。既定の強さ（1.0）のときは JSON に出さない。
fn is_default_weather_intensity(value: &f32) -> bool {
    *value == WEATHER_INTENSITY_DEFAULT
}

/// イベント絵のアンビエント演出フラグ (#582)。Gymnasia の「暗闇+オレンジ色のろうそく光+
/// ゆらぎ+ビネット」ルックを画像単位でオンにするための宣言的フラグ集合。既定は全て `false`
/// （既存脚本は非回帰・#582 適用方式: 画面全体への一律適用ではなく画像ごとの明示オプトイン）。
///
/// GUI（PixiJS フィルタチェーン）・TUI（`tui::ambient_effects` の RGBA ピクセル変換）の
/// 両ランタイムが同じ4フラグを解釈する。アニメーション位相（ゆらぎ・ろうそく揺れの時間変化）
/// はこの構造体には持たせない — それは settled state ではなく描画側の一時状態
/// （ADR-0002 / dev-doctrine 規律1）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct AmbientEffects {
    /// ゆらぎ。画面（このイベント絵）全体に常時微妙な歪みをかける
    /// （GUI: pixi.js core `DisplacementFilter`。TUI: 行単位の sine 波オフセットで近似）。
    #[serde(default)]
    pub wobble: bool,
    /// ビネット。周辺部の光量を落とす（TUI は暗部沈み込みも合わせて表現する）。
    #[serde(default)]
    pub vignette: bool,
    /// グロー/ブルーム。自身を blur して overlay 合成し、べた塗りの平坦な領域を
    /// グラデーションに見せて高解像度に見せる（#316 で確定した moderate 強度の技法。
    /// 明るい点を光らせる用途ではない。暖色 tint は使わない = 背景への色被りを避ける）。
    #[serde(default)]
    pub glow: bool,
    /// ろうそく光の数コマ揺れ。光量・影・グローを常に数コマ単位でゆらす
    /// （画像素材に焼き込まず表示時エフェクトとして実装する）。
    #[serde(default)]
    pub candle: bool,
}

/// テロップ表示位置 (#674)。既定は `BottomRight`（画面右下）。
/// Markdown 側の日本語トークン（右下/左下/右上/左上）・英語 alias
/// （bottom-right/bottom-left/top-right/top-left）どちらでも指定できる（parser 側で正規化）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum TelopPosition {
    TopLeft,
    TopRight,
    #[default]
    BottomRight,
    BottomLeft,
}

/// フラッシュのエリア限定矩形 (#693)。画面全体を基準にした `0.0`〜`1.0` の比率
/// （`x`/`y` は左上原点、`w`/`h` は幅・高さ）。範囲外・負値のクランプはここでは行わず、
/// フロント側の描画時変換（`computeFlashAreaRect`、frontend/src/game/screenEffects.ts）に
/// 委ねる（`BackgroundBoard`/`Prop` の depth と同じ「パーサーは緩く受け取りフロントで防御」方針）。
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FlashArea {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct ChoiceOption {
    pub text: String,
    pub jump: String,
    /// 条件付きロック (#591)。`- text → jump [条件: flag]` の `flag` をそのまま保持する。
    /// `None` = 常に選択可能（既存動作）。`Some(flag)` は、`flag` が未定義または `false`
    /// の間は表示はされるが選択できない「ロック」状態になる（既存の `[条件:]` ブロックと
    /// 同じ真偽判定規則。フロント/TUI どちらもこのフィールドだけを見て判定する）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub condition: Option<String>,
    /// 完了(クリア済み)視覚状態 (#594、#596でキーワードを`完了`に改名)。
    /// `- text → jump [完了: flag]` の `flag` をそのまま保持する。`condition`（ロック）
    /// とは独立したフィールドで、同じ行に併記できる
    /// （例: `- 異邦 → r02-01-last-rites [条件: route01_cleared] [完了: route02_cleared]`）。
    /// `None` = 完了しない（既存動作）。`Some(flag)` は `flag` が真のとき選択は可能なまま
    /// 見た目だけ暗くする「完了」状態になる（`condition` と同じ真偽判定規則）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cleared: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum FlagValue {
    Bool(bool),
    String(String),
    Number(f64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum Direction {
    Up,
    Down,
    Left,
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct RpgMapData {
    pub width: u32,
    pub height: u32,
    pub tile_size: u32,
    pub tiles: Vec<Vec<u8>>,
    /// タイル座標 [y][x] ごとの壁高さ（1.0 = 標準、0.5 = 半壁、2.0 = 二階建て等）。
    /// 未指定時は None。ランタイム fallback は 1.0。
    /// Issue #90 で Markdown `[壁高さ]` ブロックから読み込み可能にした。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wall_heights: Option<Vec<Vec<f64>>>,
    /// タイル座標 [y][x] ごとの床高さ（0.0 = 地面標準、0.5 = 半段、1.0 = 1タイル分上）。
    /// 未指定時は None。ランタイム fallback は 0.0。
    /// Issue #90 で Markdown `[床高さ]` ブロックから読み込み可能にした。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub floor_heights: Option<Vec<Vec<f64>>>,
    /// タイル座標 [y][x] ごとの天井高さ（1.0 = 標準、0.5 = 低天井トンネル等）。
    /// 未指定時は None。ランタイム fallback は 1.0。
    /// Issue #90 で Markdown `[天井高さ]` ブロックから読み込み可能にした。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ceiling_heights: Option<Vec<Vec<f64>>>,
    /// 確率エンカウントの分母（DQ4 式、`Math.random() < 1/N`）。
    /// `[エンカウント率: 1/16]` または `[エンカウント率: 16]` で指定。
    /// `0` は「絶対にエンカウントしない安全マップ」（街・室内向け）。未指定 = エンカウントなし。
    /// Issue #172 で追加。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encounter_rate: Option<u32>,
    /// エンカウント時に抽選される敵グループ名のリスト（重み指定が無ければ均等）。
    /// `[エンカウント群: slime, ghost, slime+skeleton]` で指定。
    /// 各要素は単体モンスター ID または `+` 連結の複合（同時出現）。
    /// 修飾子 `@C1`（配置）`*3` `*1..3`（個数）末尾 `:3`（重み）は生文字列のまま透過し、
    /// TS 側 (enemyGroup.ts) が解釈する（#839）。
    /// 未指定の場合 encounter_rate が設定されていてもエンカウントしない。
    /// Issue #172 で追加。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encounter_groups: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct NpcData {
    pub id: String,
    pub name: String,
    pub x: u32,
    pub y: u32,
    pub color: u32,
    pub message: Vec<String>,
    /// スプライトシートへの相対パス（例: `character.png`）。
    /// 未指定の場合は従来どおり色付き四角で描画される。
    /// parser は値を生文字列として透過する（パス存在や形式の検証はレンダラー側の責務）。
    /// Markdown 属性は空白区切りのためパスに空白を含められない（引用記法は未対応）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sprite: Option<String>,
    /// 歩行アニメーションのフレーム数（方向あたり）。
    /// ドラクエ式の 2 フレーム（足踏み）が標準。未指定の場合はレンダラー側のデフォルト（= 2）を使う。
    /// parser は `>= 1` の整数を受理するだけ（上限チェックなし）。
    /// 実用上の妥当範囲 1〜4 はレンダラー側で clamp する想定。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frames: Option<u32>,
    /// NPC が向いている方向。`向き=下` のように指定する。
    /// 未指定の場合はレンダラーのデフォルト（= `Down`）で描画される。
    /// 自律移動は未対応のためアイドル中はこの向きのまま。将来の「話しかけ時にプレイヤーを向く」拡張はレンダラー側で上書きする想定。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<Direction>,
    /// 会話ダイアログに表示する顔画像（portrait）への相対パス（例: `elder_portrait.png`）。
    /// 未指定の場合は DialogBox に顔枠が表示されず従来どおり名前＋本文のみの表示になる。
    /// Issue #73 Phase 1 で追加。VN 風の固定顔枠のみで、動的表情切替（Phase 2 / #101）は別フィールド。
    /// parser は値を生文字列として透過する（パス存在や形式の検証はレンダラー側の責務）。
    /// Markdown 属性は空白区切りのためパスに空白を含められない（引用記法は未対応）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub portrait: Option<String>,
    /// 表情差分マップ（#101 Phase 2）。
    /// キーは表情名（例: "normal" / "sad" / "angry"）、値は portrait 画像への相対パス。
    /// Markdown 属性は `expressions=normal:normal.png,sad:sad.png` の形式で指定する。
    /// NPC の message 内の `[expression=sad]` で実行時に portrait が切り替わる。
    #[serde(default, skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub expressions: std::collections::HashMap<String, String>,
    /// 「はなす」時に再生するイベント名（#187）。
    /// 指定時は `message` の代わりにこのイベントを EventRunner で再生する。
    /// 未指定の場合は従来通り `message` を DialogBox に表示。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scene: Option<String>,
    /// 一枚絵フィールドでの表示の高さ(px)。`高さ=96` (#1100)。未指定は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    /// 一枚絵フィールドの歩行絵(4 方向 × 3 コマ)の名前の規則 1 語。`絵=kid` (#1106)。
    /// 展開は `<値>-walk-<up|down|left|right>-<1|2|3>.webp` の 12 枚(展開は配線の段階)。未指定は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub walk_sprites: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct PlayerStartData {
    pub x: u32,
    pub y: u32,
    pub direction: Direction,
    /// 一枚絵フィールドでの表示の高さ(px)。`[プレイヤー @x,y 高さ=96]` (#1100)。未指定は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
}

/// 一枚絵フィールドの地図宣言 (#1100)。`[フィールドマップ 背景=… マスク=… 前面=… 戦闘背景=…]` で書く（場面に1つ）。
/// 画像は生のパス文字列で透過する（解決はレンダラー側）。`[エンカウント率: …]` `[エンカウント群: …]` は
/// この行の直前・直後どちらでも `encounter_rate` / `encounter_groups` に入る。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldMapData {
    pub background: String,
    pub mask: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub foreground: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_background: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encounter_rate: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encounter_groups: Option<Vec<String>>,
}

/// 一枚絵フィールドの端の出口 (#1102)。`[端 右 範囲=200..400 → 場面ID]`。
/// `direction` の端の `range_from..=range_to`（u32、小≤大。背景 px）を越えたら `target` の場面へ。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldEdgeData {
    pub direction: Direction,
    pub range_from: u32,
    pub range_to: u32,
    pub target: String,
}

/// ワープの演出 (#1102)。`演出=フェード` / `演出=フラッシュ`（`fade` / `flash` も可）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum WarpEffect {
    Fade,
    Flash,
}

/// ワープ先の宣言 (#1102)。`[ワープ 名前 → 場面ID @x,y 向き=左 演出=フラッシュ 時間=250/150/500]`。
/// 置き場所（踏んで発火）は持たない。`[イベント]` 内の `[ワープ: 名前]` から呼ぶ。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldWarpData {
    pub name: String,
    pub target: String,
    pub x: u32,
    pub y: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<Direction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<WarpEffect>,
    /// out / hold / in の ms。省略 = 演出ごとの既定
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timing_ms: Option<[u32; 3]>,
}

/// 補助通行の設定 (#1104)。`[補助通行 条件=a,b 除く=… 幽霊=… 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]`（作品に1つ）。
/// 条件以外は省略可（省略 = runtime の既定）。フラグ名は生文字列のまま透過し、解決は runtime 側。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldAssistData {
    /// すべて真のとき橙のセルを通れる（`条件=`。`,` 区切り、1個以上）
    pub conditions: Vec<String>,
    /// 真の間は条件が成り立っていても通れない（`除く=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub except: Option<String>,
    /// 真の間は同行者が半透明で一人で通る（`幽霊=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ghost: Option<String>,
    /// 押されている間の速さの倍率（`速度倍率=`。0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed_scale: Option<f64>,
    /// ghost のときの同行者の不透明度（`濃さ=`。0..=1）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<f64>,
    /// 同行者が主人公の後ろに立つ距離（`後ろ=`。背景 px、0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub behind_px: Option<f64>,
    /// 現れる・消えるのにかかる時間（`フェード=`。ms、0 以上）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fade_ms: Option<f64>,
}

/// 端に触れたとみなす部位 (#1104)。`端の接触=身体` / `端の接触=足元`（`body` / `foot` も可）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum EdgeContact {
    Body,
    Foot,
}

/// フィールドの共通設定 (#1104)。`[フィールド設定 速度=260 端のしきい値=6 端の接触=身体 文字間隔=30 刀の倍率=2 防具の共有=on]`（作品に1つ）。
/// 全項目が省略可（ただし1つは書く）。省略 = runtime の既定。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldSettingsData {
    /// 歩く速さ（`速度=`。0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    /// 端の出口に反応する距離（`端のしきい値=`。0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edge_threshold: Option<f64>,
    /// 端に触れたとみなす部位（`端の接触=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edge_contact: Option<EdgeContact>,
    /// 会話窓の 1 文字あたり ms（`文字間隔=`。0..=1000）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ms_per_char: Option<f64>,
    /// 刀の倍率（`刀の倍率=`。1 以上）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon_scale: Option<f64>,
    /// 防具の共有（`防具の共有=on/off`。on = 持ち主の無い防具を全員で共有する。#1240）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub share_armor: Option<bool>,
}

/// 歩行絵の対象 (#1104)。`主人公` / `同行者`（NPC は `[NPC]` 側の規則で指定する）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum WalkSpriteKind {
    Player,
    Companion,
}

/// 主人公・同行者の歩行絵の指定 (#1104)。
/// `[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]` /
/// `[歩行絵 同行者 人物=C002 形態=adult 名前=ミナ]`。全項目が省略可（ただし1つは書く）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldWalkSpriteData {
    pub kind: WalkSpriteKind,
    /// 人物（`人物=`。台帳の人物 ID など。生文字列で透過）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character: Option<String>,
    /// 形態（`形態=`。生文字列で透過）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<String>,
    /// 高さ（`高さ=`。背景 px、0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
    /// 1 コマの長さ（`コマ長=`。ms、0 より大きい）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frame_ms: Option<f64>,
    /// 歩行周期（`周期=0,1,2,1`。0..=2 の整数を 1〜16 個）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cycle: Option<Vec<u32>>,
    /// 停止コマ（`停止=`。0..=2）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub idle_frame: Option<u32>,
    /// 同行者の名前（`名前=`。`[感情:]` の対象名。同行者のみ）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// 人物の形態の宣言 (#1104)。`[人物の形態 目録=field/forms.json 素材=chars/ 刀素材=weapons/]`（作品に1つ）。
/// 目録は台帳生成物のパス参照（`field_emotions` と同じく中身は parser が読まず、パスを透過する）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct CharacterFormsDecl {
    /// 目録の JSON パス（`目録=`）
    pub catalog: String,
    /// 人物の素材のルート（`素材=`）
    pub assets: String,
    /// 刀の素材のルート（`刀素材=`。任意）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon_assets: Option<String>,
}

/// フィールドメニューの画面遷移の速さ (#1108)。`[メニュー: …, 文字消え=80, 枠=140, 文字出現=80]`。
/// 全項目が省略可（省略 = runtime の既定）。値は ms の 0 以上の整数。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldMenuTransition {
    /// 文字が消える時間（`文字消え=`。ms）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_out_ms: Option<u32>,
    /// 枠が動く時間（`枠=`。ms）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slide_ms: Option<u32>,
    /// 文字が現れる時間（`文字出現=`。ms）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_in_ms: Option<u32>,
}

/// フィールドメニューの項目の並びと遷移 (#1108)。`[メニュー: どうぐ, まほう, …, セーブ]` と、裸の `[メニュー]`（既定）。
/// `items` が空 = 既定の項目（裸の `[メニュー]`、または遷移だけを書いた `[メニュー: 文字消え=80]`）。
/// 項目 ID の重複・既定の項目名との突き合わせは parser では見ない（配線の段階）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldMenuData {
    /// 項目 ID の列（空 = 既定の項目）
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<String>,
    /// 画面遷移の速さ（書かれたときだけ）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transition: Option<FieldMenuTransition>,
}

/// メニュー項目の上書き (#1108)。`[メニュー項目 id ラベル=… 無効=true 理由=… 時間制限=不可 時間制限の理由=… 中身=path.json]`。
/// 上書きしたい項目だけ書く（`id` 以外は全部省略可。ただし1つは書く）。文字列は空白を含まない1語。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct FieldMenuItemData {
    /// 項目 ID
    pub id: String,
    /// 表示名（`ラベル=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// true = 選べない（`無効=true`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disabled: Option<bool>,
    /// 選べないときの理由（`理由=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    /// 時間制限中に選べるか（`時間制限=可` が true、`不可` が false）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_limit_allowed: Option<bool>,
    /// 時間制限中に選んだときの理由（`時間制限の理由=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time_limit_reason: Option<String>,
    /// 項目画面の中身の JSON パス（`中身=`。中身は parser が読まず、パスを透過する。`field_emotions` と同じ流儀）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
}

/// 操作画像の指定 (#1108)。`[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]`（作品に1つ）。
/// 全項目が省略可（ただし1つは書く）。パスは空白を含まない文字列で、中身は見ずに透過する。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct UiImagesData {
    /// 手のカーソルの画像（`手=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hand: Option<String>,
    /// 選択マークの画像（`選択マーク=`）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub select_mark: Option<String>,
    /// 選択マークの倍率（`倍率=`。0 より大きい数）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
}

/// モンスター定義 (#174)。
///
/// 各章の `## data: マスター` シーン内に `[モンスター <id>] ... [/モンスター]` で書く。
/// 効果（特殊行動）が単純な式で書ききれない場合は `builtin: <slug>` でランタイム実装に委譲する。
/// 詳細は kako-jun と合意した「汎用関数 + 専用 builtin」二層設計を参照（#176）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct MonsterDef {
    pub id: String,
    pub name: String,
    pub hp: u32,
    #[serde(default)]
    pub mp: u32,
    pub atk: u32,
    /// `def` は Rust 予約語のため Rust 側は `def_value`、JSON / TS 側は `def` で透過する。
    #[serde(rename = "def")]
    pub def_value: u32,
    pub agi: u32,
    pub exp: u32,
    pub gold: u32,
    /// スプライトシートへの相対パス（`monsters/slime.png` 等）。未指定なら色塗り四角。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sprite: Option<String>,
    /// 戦闘ポーズ別スプライト (#745)。キーは `idle` / `ready` / `step` / `slash` / `hurt` / `down` / `victory`（部分指定可）。
    /// 値は画像の相対パス。parser はキーも値も検証せず透過する（解釈は runtime 側）。未指定なら 1 枚の `sprite` のまま。
    /// Markdown は `ポーズ: idle=a.png, step=b.png` の 1 行（カンマ区切り `キー=パス`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub poses: Option<std::collections::BTreeMap<String, String>>,
    /// 専用関数 ID（"darkness_breath" 等）。指定時は通常攻撃以外の挙動が当該関数で完結する。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 敵の行動ルール (#835、敵の行動パターン P1 / 親 #832)。`行動: 条件=初手 候補=墨` の値部分を、書いた順の生文字列で持つ。
    /// parser は検証せず透過する（効果 DSL と同じ流儀）。解釈・不正な行の無視は runtime（`enemyAi.ts`）が行う。
    /// 1 行も無ければ None（`行動:` を書かない敵は従来どおり通常攻撃だけ）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actions: Option<Vec<String>>,
    /// 敵の反撃ルール (#837、敵の行動パターン P3 / 親 #832)。`反撃: 条件=受けた=系統:fire 候補=氷` の値部分を、書いた順の生文字列で持つ。
    /// `actions` と同じく parser は検証せず透過する（解釈は runtime の `enemyAi.ts`）。1 行も無ければ None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub counters: Option<Vec<String>>,
    /// 敵の死亡時の行動 (#837)。`死亡時: 候補=自爆` の値部分の生文字列。倒されたとき 1 度だけ行う専用の 1 行
    /// （複数書いたときは最初の 1 行だけを持つ）。無ければ None。JSON / TS 側のキーは `onDeath`。
    #[serde(default, rename = "onDeath", skip_serializing_if = "Option::is_none")]
    pub on_death: Option<String>,
    /// 敵のサイズ区分 (#839)。`サイズ: 2x1`（占有するセルの 幅x高さ。整数 1 以上、大小・全角× 可）。
    /// 書かない・不正値（警告を出す）は None＝1x1（従来どおり）。`battle_enemy_grid` が有効なときだけ描画に効く。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<MonsterSize>,
    /// 敵の表示倍率 (#839)。`倍率: 0.8`。占有領域の中で絵を縮める比（0.25〜1 に丸める）。
    /// 書かない・不正値（警告を出す）は None＝1。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    /// 敵のレベル (#898)。`レベル: 5`（別名 `level` / `Lv`、全角数字可）。**1〜99 に丸める**。レベル条件の即死（効果 DSL `damage_full レベル倍数=N`）と
    /// レベル調整（`level +N|-N|=N`）が使う。書かない・空・不正値（警告を出す）は None＝レベル無し（条件付き即死は効かず、調整も効かない）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<u32>,
    /// 属性相性 (#872)。`弱点:` / `半減:` / `無効:` / `吸収:` の 4 欄に書いた属性 id。
    /// 4 欄すべて空（1 つも書かない）なら None＝従来どおり相性なし。倍率は持たない（解釈・倍率は runtime の `resolveAffinity`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub affinity: Option<MonsterAffinity>,
    /// 敵の戦利品 (#831)。`ドロップ:` `ぬすむ:` `ぬすむレア:` `ぬすむ回数:` のどれかを書いたときだけ Some（`Box` は `Event` の大きさを抑えるため）。
    /// 全部書かない敵は None＝従来どおり何も起きない。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub loot: Option<Box<MonsterLoot>>,
}

/// 敵の戦利品の宣言 (#831)。各欄は値部分を書いた順の生文字列で持ち、parser は検証せず透過する
/// （効果 DSL・`行動:` と同じ流儀）。解釈・不正な行の無視は runtime（`loot.ts`）が行う。
/// 1 行 = `<アイテムid> [確率=P] [個数=N]`。id は呼び出し側（ゲーム）が決める不透明な文字列。
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct MonsterLoot {
    /// ドロップ（`ドロップ: potion 確率=25 個数=1`）。1 行 = 1 つの独立した抽選（勝利時）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drops: Option<Vec<String>>,
    /// ぬすむの通常枠（`ぬすむ: potion 確率=80`）。先頭の行から順に判定する。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub steal: Option<Vec<String>>,
    /// ぬすむのレア枠（`ぬすむレア: elixir`）。JSON / TS 側のキーは `stealRare`。
    #[serde(default, rename = "stealRare", skip_serializing_if = "Option::is_none")]
    pub steal_rare: Option<Vec<String>>,
    /// 敵から盗める回数（`ぬすむ回数: 2` / `無限`）の生文字列（複数書いたら最初の 1 行）。JSON / TS 側のキーは `stealLimit`。
    /// 無ければ None（runtime の既定は 1 回＝盗むと空になる）。
    #[serde(
        default,
        rename = "stealLimit",
        skip_serializing_if = "Option::is_none"
    )]
    pub steal_limit: Option<String>,
}

impl MonsterLoot {
    /// 4 欄すべて空か
    pub fn is_empty(&self) -> bool {
        self.drops.is_none()
            && self.steal.is_none()
            && self.steal_rare.is_none()
            && self.steal_limit.is_none()
    }
}

/// モンスターの属性相性 (#872)。各欄は属性 id（`fire` / `ice` / `thunder` / `death` 等。小文字・半角に正規化済み）を書いた順に持つ。
/// 同じ属性は 1 つの欄にしか入らない（複数欄に書いたら優先順位 吸収 > 無効 > 半減 > 弱点 の高い欄が勝つ）。
/// JSON / TS 側のキーは `weak` / `halve` / `nullify` / `absorb`。空の欄は出力しない。
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct MonsterAffinity {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub weak: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub halve: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub nullify: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub absorb: Vec<String>,
}

/// 敵のサイズ区分 (#839)。占有するセルの幅 x 高さ（どちらも 1 以上）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct MonsterSize {
    pub w: u32,
    pub h: u32,
}

/// アイテム定義 (#174)。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct ItemDef {
    pub id: String,
    pub name: String,
    /// 種別（"回復" / "攻撃" / "武器" / "盾" / "鎧" / "兜" / "鍵" / "その他" 等）。
    /// runtime が文字列を解釈する。parser は値を透過するだけ。
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price: Option<u32>,
    /// 宣言的効果 DSL（"heal 30" / "damage 8..14 type=fire" 等）。`builtin` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// 専用関数 ID（"world_tree_drop" / "wing_of_chimera" 等）。`effect` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 装備している間だけ能力値に足す分 (#207。`装備時:` `atk+5, def+2`)。`[魔石]` の `装備時` と同じ書式・同じ解釈器。
    /// 装備できる種別（`武器` / `防具` / `盾` / `兜`）のアイテムだけが意味を持つ。JSON / TS 側のキーは `equipBonus`。
    #[serde(
        default,
        rename = "equipBonus",
        skip_serializing_if = "Option::is_none"
    )]
    pub equip_bonus: Option<String>,
    /// 装備できる味方の id (#207。`装備可:` カンマ区切り)。省略は誰でも装備できる。JSON / TS 側のキーは `equippableBy`。
    #[serde(
        default,
        rename = "equippableBy",
        skip_serializing_if = "Option::is_none"
    )]
    pub equippable_by: Option<Vec<String>>,
    /// 装備品が持つ属性防御 (#207。`属性:`。parser が小文字・半角に正規化済み・重複排除済み)。最大 2 つ。
    /// 持ち主の耐性の層に積まれ（魔石と合わせて 1 人 2 つまで）、通常攻撃の属性にはならない。
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub elements: Vec<String>,
    /// 装備すると戦闘コマンド「わざ」に現れる `[特技 id]` の id (#207。`わざ:` を複数行書ける)。
    /// 値は生文字列のまま透過し、特技マスターへの解決は runtime 側。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub abilities: Option<Vec<String>>,
    /// 初期所持数 (#1111。`初期所持:` 0 以上の整数)。書かない・読めない値は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
    /// 説明文 (#1111。`説明:`)。生文字列で透過する。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// 区分 (#1111。`区分:`)。生文字列で透過し、未知の値の扱いはフロント側。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    /// フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は None。JSON / TS 側のキーは `fieldUse`。
    #[serde(default, rename = "fieldUse", skip_serializing_if = "Option::is_none")]
    pub field_use: Option<bool>,
    /// 大切なものか (#1111。`大切: はい|いいえ`)。書かないは None、読めない値は false。JSON / TS 側のキーは `key`。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<bool>,
    /// 売り物の区分 (#1115。`売り物: 刀|防具`)。値は `"blade"` / `"armor"` に正規化して透過する。書かない・読めない値は None。JSON / TS 側のキーは `shopKind`。
    #[serde(default, rename = "shopKind", skip_serializing_if = "Option::is_none")]
    pub shop_kind: Option<String>,
    /// 売り物の持ち主の人物 id (#1115。`持ち主:`)。空白・`,` を含まない 1 語。読めない値は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner: Option<String>,
    /// 刀の 1 本目の値段・円 (#1115。`基準額:` 0 以上の整数)。書かない・読めない値は None。JSON / TS 側のキーは `basePrice`。
    #[serde(default, rename = "basePrice", skip_serializing_if = "Option::is_none")]
    pub base_price: Option<u32>,
    /// 購入解禁のフラグ名 (#1115。`解禁:`)。空白・`,` を含まない 1 語。JSON / TS 側のキーは `unlockFlag`。
    #[serde(
        default,
        rename = "unlockFlag",
        skip_serializing_if = "Option::is_none"
    )]
    pub unlock_flag: Option<String>,
    /// 一覧に出す画像のパス (#1115。`画像:`)。空白と `]` を含まない 1 語。読めない値は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// 解禁前に出す文 (#1115。`解禁前の文:`)。生文字列で透過する。JSON / TS 側のキーは `lockedMessage`。
    #[serde(
        default,
        rename = "lockedMessage",
        skip_serializing_if = "Option::is_none"
    )]
    pub locked_message: Option<String>,
}

/// パーティメンバー定義 (#175)。
///
/// `[パーティ <id>]` ブロックで定義。プレイヤー側の戦闘エンティティ初期値を持つ。
/// レベルアップ後の状態はセーブデータ側で管理する想定で、ここは「Lv1 開始時」の値。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct PartyMemberDef {
    pub id: String,
    pub name: String,
    /// 立ち絵 / 戦闘スプライト相対パス
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sprite: Option<String>,
    /// 戦闘ポーズ別スプライト (#745)。`MonsterDef.poses` と同じ書式・意味（`ポーズ: idle=a.png, step=b.png`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub poses: Option<std::collections::BTreeMap<String, String>>,
    /// 戦闘の隊列 (#747)。`"front"`（既定）/ `"back"`（後衛）。値は parser でバリデーションせず生文字列で透過し、
    /// 解釈（`後衛` 等の別名・未知値は front）は runtime 側。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub row: Option<String>,
    /// 初期レベル（既定 1）
    #[serde(default = "default_level")]
    pub level: u32,
    pub hp: u32,
    #[serde(default)]
    pub mp: u32,
    pub atk: u32,
    /// `def` は Rust 予約語のため Rust 側は `def_value`、JSON / TS 側は `def` で透過する。
    #[serde(rename = "def")]
    pub def_value: u32,
    pub agi: u32,
    /// レベルアップで習得する呪文（順不同）。`{ level: 4, spell: "ホイミ" }` 形式。
    /// Phase 1 ではデータとして保持するだけ、ランタイム評価は #175 follow-up。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub learns: Option<Vec<PartyLearns>>,
    /// 戦闘コマンド「わざ」の候補 (#873)。`[特技 id]` の id を書いた順に持つ（`わざ:` を複数行書ける）。
    /// 値は生文字列のまま透過し、特技マスターへの解決は runtime 側。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub abilities: Option<Vec<String>>,
    /// 最初に装備している魔石 (#889)。`[魔石 id]` の id を書いた順に持つ（`魔石:` はカンマ区切り・複数行可）。
    /// 枠の数（`magiciteSlots`）を超える分や、定義の無い id は runtime が警告して捨てる。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub magicites: Option<Vec<String>>,
    /// 魔石を装備できる枠の数 (#889。`魔石枠:`)。省略は 1（runtime の既定）。JSON / TS 側のキーは `magiciteSlots`。
    #[serde(
        default,
        rename = "magiciteSlots",
        skip_serializing_if = "Option::is_none"
    )]
    pub magicite_slots: Option<u32>,
    /// 最初に装備している装備品 (#207)。`[アイテム id]` と `[魔石 id]` の id を書いた順に持つ（`装備:` はカンマ区切り・複数行可）。
    /// `魔石:` と同じ入口で、どちらの宣言かは runtime が引き当てる。枠を超える分・装備できない種別・定義の無い id は runtime が警告して捨てる。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub equipment: Option<Vec<String>>,
    /// 装備枠の種類の列 (#207。`装備枠: 武器, 防具`)。同じ種類を並べると複数枠。省略は runtime の既定（武器・防具・盾・兜 が各 1）。
    /// 値は生文字列のまま透過し、種類の別名の解釈は runtime 側。JSON / TS 側のキーは `equipmentSlots`。
    #[serde(
        default,
        rename = "equipmentSlots",
        skip_serializing_if = "Option::is_none"
    )]
    pub equipment_slots: Option<Vec<String>>,
    /// 就けるジョブ (#740)。`[ジョブ id]` の id を書いた順に持つ（`ジョブ:` はカンマ区切り・複数行可）。先頭が最初のジョブ。
    /// 現在のジョブは runtime の入力（`currentJobs`）で、無ければ先頭。定義の無い id・候補に無いジョブは runtime が警告して無視する。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jobs: Option<Vec<String>>,
    /// レベルアップに必要な累計経験値の表 (#206。`経験値表:`)。Lv1→2 に要る累計 exp から順にカンマ区切りで書く（例 `10, 30, 70`）。
    /// 表の長さ + 1 がレベルの上限。キャラごとに持つ。JSON / TS 側のキーは `expTable`。
    #[serde(default, rename = "expTable", skip_serializing_if = "Option::is_none")]
    pub exp_table: Option<Vec<u32>>,
    /// レベルが 1 上がるたびに能力値へ足すボーナス (#206。`成長:`)。魔石の `成長` と同じ書式（`hp+5, atk+1`）を生文字列で透過し、解釈は runtime 側（`parseStatBonus`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub growth: Option<String>,
    /// フィールドで歩く人物 (#1104。`人物:`)。台帳の人物 ID など。生文字列で透過し、解決は runtime 側。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character: Option<String>,
    /// フィールドで歩くときの形態 (#1104。`形態:`)。生文字列で透過。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<String>,
    /// 持つ刀 (#1104。`刀:`)。生文字列で透過。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon: Option<String>,
}

/// パーティメンバーの呪文習得スロット (#175)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct PartyLearns {
    pub level: u32,
    pub spell: String,
}

fn default_level() -> u32 {
    1
}

/// 呪文定義 (#174)。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct SpellDef {
    pub id: String,
    pub name: String,
    pub mp: u32,
    /// 対象（"味方単体" / "敵単体" / "味方全体" / "敵全体" / "自分" / "マップ" 等）。
    pub target: String,
    /// 宣言的効果 DSL（"heal 15..25" / "damage 30..50 type=ice" 等）。`builtin` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// 専用関数 ID（"zaraki" / "ruula" / "rariho" 等）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 系統（"fire" / "ice" / "holy" / "breath" 等、耐性計算用）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub school: Option<String>,
    /// 全体化できるか（`全体化: 可`、#895）。対象が `敵単体` の呪文だけ、戦闘中の対象窓で「全体」に切り替えられる。
    /// 書かない・`不可` は偽（従来どおり）。
    #[serde(
        default,
        rename = "multiTarget",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub multi_target: bool,
    /// タグ (#876。`タグ: ぬすむ, 物理`)。ジョブの変換ルール（`[ジョブ]` の `変換:`）が「このタグの特技・呪文」に当てるための目印で、
    /// それ以外の意味は無い。カンマ区切り・複数行可・重複なし。書かない呪文は None（タグ無し＝従来どおり）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<String>>,
    /// 説明文 (#1111。`説明:`)。生文字列で透過する。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は None。JSON / TS 側のキーは `fieldUse`。
    #[serde(default, rename = "fieldUse", skip_serializing_if = "Option::is_none")]
    pub field_use: Option<bool>,
}

/// 特技定義 (#834、敵の行動パターン P0 / 親 #832)。
///
/// 敵の技のためのマスターデータで、`[呪文]` とは別のブロック・別の語彙にする。MP は持たない
/// （消費しない）。効果の書式（`effect` の DSL / `builtin`）だけは呪文と同じ評価器を内部で共有する。
/// `target` は「使う側から見た相対表現」（`相手単体` / `相手全体` / `自分` / `仲間単体` / `仲間全体`）で、
/// 解釈は runtime が行う（parser は生文字列で透過する）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct SkillDef {
    pub id: String,
    pub name: String,
    /// 対象（使う側から見た相対表現。既定 `相手単体`）。
    pub target: String,
    /// 宣言的効果 DSL（`SpellDef.effect` と同書式）。`builtin` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// 専用関数 ID（`SpellDef.builtin` と同じレジストリ）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 使用時に出す演出文（`{user}` は使った側の名前に置き換わる）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// 予兆の文言（生文字列で透過。解釈は P2 #836）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub telegraph: Option<String>,
    /// 使うと召喚獣の演出（登場・名前・想像の層）が付く (#750。`召喚獣id:`)。`[召喚獣 <id>]` の id。味方の「わざ」で使う（敵は召喚獣を呼ばない。敵が使うと演出は付かない）。
    /// 特技が自分の `効果`/`builtin` を持たないときは、召喚獣の中身を使う。解決は runtime（`summons.ts`）。JSON / TS 側のキーは `summonId`。
    #[serde(default, rename = "summonId", skip_serializing_if = "Option::is_none")]
    pub summon_id: Option<String>,
    /// タグ (#876。`タグ: ぬすむ`)。`SpellDef.tags` と同じ。書かない特技は None。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<String>>,
    /// ラーニング (#882。`覚える: <呪文id>`)。味方が敵のこの特技を食らうと、その呪文を戦闘終了時にパーティ共通の習得済みに入れる（次の戦闘から全員の呪文の候補に出る）。
    /// `[呪文 id]` の id を書いた生文字列で、解決は runtime。書かない特技は None（従来どおり何も覚えない）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub learns: Option<String>,
}

/// 召喚獣定義 (#750)。`[召喚獣 <id>] ... [/召喚獣]` ブロックで書く。
///
/// 魔石（`[魔石]`）の石そのものとは独立した「召喚獣の像」の宣言で、魔石や味方の「わざ」（特技）が `召喚獣id:` で参照する。敵は召喚獣を呼ばない。
/// 画像・効果音は素材の相対パスを透過するだけ（素材の有無・読み込みは runtime 側。絵が無いときは絵なしで演出する）。
/// `想像` は「主人公の想像の層」として、登場の間だけ戦場を沈める演出を付けるか（既定 false）。
/// `target` / `effect` / `builtin` / `message` は参照する魔石・特技が自分の `効果`/`builtin` を持たないときの既定（`[特技]` と同書式）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct SummonDef {
    pub id: String,
    pub name: String,
    /// 召喚獣の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。参照する魔石に属性が無いときの既定。
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub elements: Vec<String>,
    /// 召喚獣の絵（`画像:`。素材の相対パスを透過）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// 絵が向いている向き（`向き:` 右 / 左。parser が `right` / `left` に正規化。読めない値は警告して None）。省略は右向き（runtime の既定）。
    /// 画面は召喚獣が相手陣営を向くよう、絵の向き（呼ぶのは味方＝サイドビューの右側）から左右反転の要否を決める。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub facing: Option<String>,
    /// 登場の効果音（`効果音:`。素材の相対パスを透過。再生はホストの領分）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub se: Option<String>,
    /// 想像の層か（`想像:` はい/いいえ。既定 いいえ）。はいなら登場の間だけ戦場を暗い寒色に沈める。
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub imaginary: bool,
    /// 召喚の対象の既定（使う側から見た相対表現）。書かなければ None（参照側の既定 `相手単体`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    /// 召喚の効果 DSL の既定（`[特技]` と同書式）。`builtin` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// 専用関数 ID の既定（`SpellDef.builtin` と同じレジストリ）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 召喚時の演出文の既定（`{user}` は呼んだ側の名前）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// 魔石定義 (#889)。`[魔石 <id>] ... [/魔石]` ブロックで書く。
///
/// 装備すると、戦闘中にその召喚獣を呼べる（1 人が 1 バトルで 1 回）。召喚獣の属性は、持ち主の攻撃（通常攻撃）と
/// 防御（耐性）に加わる。装備している間は `equip_bonus` が能力値に足され、レベルアップのたびに `growth` が恒久で足される。
/// 召喚の中身（`target` / `effect` / `builtin` / `message`）は `[特技]` と同じ書式・解釈で、MP は `mp`（既定 0）。
/// ボーナスは `atk+3, hp+20` のような生文字列で透過し、解釈と不正値の警告は runtime（`magicite.ts`）が行う（効果 DSL と同じ流儀）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct MagiciteDef {
    pub id: String,
    pub name: String,
    /// 召喚獣の表示名（`召喚獣:`）。省略は `name`。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summon: Option<String>,
    /// 召喚獣の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub elements: Vec<String>,
    /// 召喚の対象（使う側から見た相対表現。`[特技]` と同じ。既定 `相手単体`）。
    pub target: String,
    /// 召喚の効果 DSL（`[特技]` と同書式）。`builtin` と排他。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// 専用関数 ID（`SpellDef.builtin` と同じレジストリ）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin: Option<String>,
    /// 召喚時に出す演出文（`{user}` は呼んだ側の名前）。省略は「{user} は {召喚獣} を よびだした！」。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// 召喚の消費 MP（`消費MP:`。既定 0）。
    #[serde(default)]
    pub mp: u32,
    /// 装備している間だけ能力値に足す分（`装備時:` `atk+3, hp+20`）。JSON / TS 側のキーは `equipBonus`。
    #[serde(
        default,
        rename = "equipBonus",
        skip_serializing_if = "Option::is_none"
    )]
    pub equip_bonus: Option<String>,
    /// レベルアップのたびに恒久で足す分（`成長:` `atk+1`）。魔石を外しても上がった分は残る。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub growth: Option<String>,
    /// 装備できる味方の id（`装備可:` カンマ区切り）。省略は誰でも装備できる。JSON / TS 側のキーは `equippableBy`。
    #[serde(
        default,
        rename = "equippableBy",
        skip_serializing_if = "Option::is_none"
    )]
    pub equippable_by: Option<Vec<String>>,
    /// この魔石が呼ぶ召喚獣 (#750。`召喚獣id:`)。`[召喚獣 <id>]` の id。召喚の演出（画像・効果音・想像の層）と、
    /// 魔石が自分の `効果`/`builtin` を持たないときの召喚の中身を引く。`召喚獣:`（表示名）とは別のキー。JSON / TS 側のキーは `summonId`。
    #[serde(default, rename = "summonId", skip_serializing_if = "Option::is_none")]
    pub summon_id: Option<String>,
}

/// ジョブ（職業）定義 (#740)。`[ジョブ <id>] ... [/ジョブ]` ブロックで書く。
///
/// ジョブは「アビリティを変化させるパッシブ」で、アクティブなコマンドを持たない。就いている間だけ `equip_bonus` が能力値に足され、
/// `elements` が持ち主の耐性の層に積まれる（魔石・装備品と合わせて 1 人 2 つまで。攻撃の属性にはならない）。
/// ボーナスは `atk+3, hp+20` のような生文字列で透過し、解釈と不正値の警告は runtime（`magicite.ts` と共有）が行う。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct JobDef {
    pub id: String,
    pub name: String,
    /// 説明文（`説明:`）。メニュー等の表示用で、エンジンは解釈しない。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// このジョブの間だけ能力値に足す分（`装備時:` `atk+3, hp+20`。魔石・装備品と同じ書式）。JSON / TS 側のキーは `equipBonus`。
    #[serde(
        default,
        rename = "equipBonus",
        skip_serializing_if = "Option::is_none"
    )]
    pub equip_bonus: Option<String>,
    /// このジョブの間だけ持つ属性防御の属性 id（`属性:`。parser が小文字・半角に正規化済み・重複排除済み）。最大 2 つ。
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub elements: Vec<String>,
    /// 変換ルール (#876。`変換: ぬすむ => 回数=2`)。書いた順の生文字列（`<タグ> => <効果の修飾トークン>`）で、解釈と不正な行の警告は runtime（`jobConversion.ts`）。
    /// このジョブの間、そのタグの特技・呪文の効果にトークンを足す・上書きする。書かないジョブは None（従来どおり）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conversions: Option<Vec<String>>,
}

/// 状態定義 (#870、状態異常システム)。`[状態 <id>] ... [/状態]` ブロックで書く。
///
/// 毒・混乱・ゾンビ相当など、戦闘中に者へ付く状態を**宣言**で足すための土台。効果 DSL の
/// `status <id>` が付け、ここに書いた内容（継続ダメージ・行動の乱れ・回復の反転など）が戦闘エンジンで働く。
/// 定義の無い id の `status` は従来どおり「印が付くだけ」。
/// 名前以外は生文字列で透過し、解釈と不正値の警告は runtime（`statusEffects.ts`）が行う（効果 DSL と同じ流儀）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct StatusDef {
    pub id: String,
    /// 表示名（戦闘の状態表示・ログに出る）。
    pub name: String,
    /// 既定の持続ターン数（`持続:`）。効果 DSL の `duration=` が優先。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<String>,
    /// 手番の終わりの継続ダメージ（`継続ダメージ:` `1/16` / `5..8` / `5`）。JSON / TS 側のキーは `tickDamage`。
    #[serde(
        default,
        rename = "tickDamage",
        skip_serializing_if = "Option::is_none"
    )]
    pub tick_damage: Option<String>,
    /// 行動の乱れ（`行動:` `不能` / `混乱` / `通常`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
    /// 回復・ダメージの反転（`反転:` `回復` / `ダメージ` をカンマ区切り）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reverse: Option<String>,
    /// 解ける条件（`解除:` `被ダメージ`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cure: Option<String>,
    /// 持続が尽きたときの効果（`満了:` `戦闘不能`）。省略は単に解ける。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expire: Option<String>,
}

/// 脚本制御の戦闘の定義 (#741、拡張 #863)。`[戦闘 <id>] ... [/戦闘]` ブロックで書く。
///
/// 勝敗の固定・戦闘中の台詞・途中参戦・復活・逃走・中断・結果のフラグを**宣言**で書く。`enemies`（`敵:`、
/// 敵グループと同じ書式）・`party`（`味方:`、初期編成のパーティ id）以外は `rules` に、書いた順の生文字列
/// （`台詞: 条件=開始 話者=… 文=…` のように、キー込みの 1 行）で透過する。解釈と不正行の警告は runtime
/// （`battleScript.ts`）が行う（`行動:` と同じ流儀）。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct BattleScriptDef {
    pub id: String,
    /// 表示用の名前（任意）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// 敵の構成（`敵:`。エンカウント群と同じ書式の生文字列。1 つ目の行だけを使う）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enemies: Option<String>,
    /// 初期編成（`味方:`。`[パーティ id]` の id をカンマ区切りで、複数行可）。省略は従来のパーティ。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub party: Option<Vec<String>>,
    /// 脚本のルール行（書いた順。`キー: 値` の生文字列）。
    #[serde(default)]
    pub rules: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum Event {
    Dialog {
        character: Option<String>,
        expression: Option<String>,
        position: Option<String>,
        text: Vec<String>,
        /// per-line voice ファイルへの相対パス (#144)。
        /// `[ボイス: voice/line01.mp3]` ディレクティブで直後の Dialog/Narration に注入される。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        voice_path: Option<String>,
        /// per-line フォント上書き (#147)。CSS の font-family 文字列。
        /// `[フォント: Klee One, cursive]` ディレクティブで直後の Dialog/Narration に注入される。
        /// 未指定の場合は Document.font_family（per-game 既定）→ runtime 既定の順でフォールバック。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_family: Option<String>,
        /// 次の本文を吹き出しとして描画する per-line 指定 (#698)。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        bubble_style: Option<String>,
        /// 立ち絵の明示フィット指定 (#294)。話者行のオプションに `フィット` / `fit` を書くと true。
        /// `true` のときだけ「論理画面より大きい立ち絵を画面内に収める」旧 fit-down を適用する
        /// （大きい時だけ縮小・小さい時は原寸）。既定（`false`）は原寸（scale=1）で表示する。
        /// サイズや位置で自動分岐はしない（明示指定だけが縮小のトリガ）。novel/adv で分けない。
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        fit: bool,
        /// シアターモードのキャラクター奥行き配置 (#694)。話者行のオプションに `depth: N` /
        /// `depth=N` を書くと `computeCameraProjection`（フロント側 cameraProjection.ts）の
        /// scale/verticalOffset を立ち絵に適用する。`None`（省略）は 0.0（最前面）扱い
        /// （`BackgroundBoard`/`Prop` の depth と同じ意味論だが、こちらは話者タグごとに毎回
        /// 明示されるとは限らないため plain f32 ではなく Option にして「未指定」を区別する）。
        /// ノベルモード（既定）では `computeCameraProjection` が常に scale=1/verticalOffset=0 を
        /// 返すため、値の有無に関わらず既存の見た目は無変化（後方互換）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        depth: Option<f32>,
    },
    Narration {
        text: Vec<String>,
        /// per-line voice ファイルへの相対パス (#144)。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        voice_path: Option<String>,
        /// per-line フォント上書き (#147)。詳細は Dialog::font_family を参照。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_family: Option<String>,
        /// `[吹き出し: 種別]` で注入される本文表示スタイル (#698)。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        bubble_style: Option<String>,
    },
    Background {
        path: String,
        /// #250 端フェードマスク（px）— 各端から内側へのフェード帯の幅をスクリーン座標系の px で指定。
        /// 帯の最外端（画面端）で alpha=0（完全透明）、内側境界で alpha=1（不透明）。線形。
        /// `None` または 0 はフェードなし。端末キャプチャの余白隠し / 手紙風オーバーレイ用。
        /// Markdown 構文: `[背景: path, フェード上=40, フェード下=60, フェード左=0, フェード右=0]`
        /// 英語 alias: `fade_top` / `fade_bottom` / `fade_left` / `fade_right`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_top: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_bottom: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_left: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_right: Option<u32>,
        /// 背景の明るさ（brightness）。同一画像をシーン毎に減光して「暗いシーンは背景も暗くする」
        /// 演出に使う。`0.0`〜`1.0`（`1.0` = 原画のまま＝既定、`0.6` = 60% の明るさ＝暗め）。
        /// レンダラー側で背景スプライトの `tint = rgb(b*255, b*255, b*255)` として乗算適用する。
        /// `None`（未指定）は `1.0` 扱い＝原画のまま（後方互換: 既存背景は不変）。
        /// パーサーは `0.0..=1.0` にクランプし、`1.0` ちょうど・不正値・空は `None` に倒す
        /// （`tint=白` の原画と同義になるため round-trip でも kv を出さない）。
        /// Markdown 構文: `[背景: path, 明るさ=0.6]`。英語 alias: `brightness`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        brightness: Option<f32>,
    },
    /// フィールドの感情吹き出し (#943)。人物の頭上に「！」「？」などの絵を一定時間出す、見た目だけの演出。
    /// `target` は話者名か `主人公`、`kind` は frontmatter `field_emotions` の設定 JSON のキー（どちらも生文字列で透過し、
    /// 解決・未宣言種類の警告は frontend）。`duration_ms` は表示時間の上書き（ms。未指定は設定の `durationMs`）。
    /// フィールドに届く実行文脈が無い場面（通常ノベル）では何も起きない。
    /// Markdown 構文: `[感情: 主人公, びっくり]` / `[感情: 花子, ？, 持続=1200]`。日本語ディレクティブのみ（EN エイリアスなし）。
    Emotion {
        target: String,
        kind: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u32>,
    },
    /// 舞台構造の背景板 (#683)。`Background`（単一スロット・新しいものが古いものを置換）とは
    /// 独立した加算的な仕組み: 1シーン内に複数書けば、それぞれ別の板として蓄積される
    /// （runtime 側のリスト状態管理。パーサーは単に複数の `BackgroundBoard` イベントを
    /// 順番どおり emit するだけで、集約自体には関与しない）。
    ///
    /// シアターモードでは `depth` に応じてカメラから遠いほど縮小表示され
    /// （`computeCameraProjection`、#681/#682）、舞台の書割のような多層の奥行きを表現する。
    /// ノベルモードでは常に scale=1 で正面に重なるだけになる（#681 の設計により自動的に
    /// 後方互換、追加の分岐は不要）。
    ///
    /// クリアは既存 `Event::SceneTransition`（`[場面転換]`）にまとめる。専用のクリア
    /// ディレクティブは持たない（ランタイム側の状態管理で背景板リストを一括クリアする）。
    ///
    /// Markdown 構文: `[背景板: 空.png]` / `[背景板: 空.png, depth: 10]`。`depth` キーは
    /// コロン区切り（`parse_camera_mode_directive` の `向き:`/`仰角:` と同じ記法。
    /// docs/architecture.md のシアターモード構想節の例に合わせる）。値は非負の任意単位
    /// （シアターモードの基準距離は runtime 側の `THEATER_CAMERA_REFERENCE_DEPTH`）。
    /// 省略/非数値/NaN は `0.0`（最前面）にフォールバックする。厳密なバリデーション
    /// （負値クランプ等）はここでは行わずフロント側の描画時クランプに委ねる（Issue #683 方針）。
    BackgroundBoard {
        path: String,
        #[serde(default)]
        depth: f32,
        /// 面の切り替え (#704)。`Some(旧パス)` のとき、同じ depth で `旧パス` の背景板を新しい
        /// `path` に差し替える（加算せず置換）。シアターモードでは板の Y 軸回転で見せ、ノベルでは
        /// 即時に入れ替える。該当する板が無ければ通常の追加として扱う。
        /// Markdown 構文: `[背景板: 裏.png, depth: 3, 回転: 表.png]`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        flip_from: Option<String>,
        /// 回転の所要時間（ms）の上書き (#704)。未指定は `character_fade_ms`。`flip_from` があるときだけ意味を持つ。
        /// Markdown 構文: `[背景板: 裏.png, 回転: 表.png, 時間: 1000]`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        flip_ms: Option<u32>,
    },
    /// 舞台構造の大道具 (#692)。`BackgroundBoard`（背景板）と対称的な仕組みだが、独立した
    /// PixiJS レイヤーとしてキャラより手前・イベント絵/UIより奥に固定される点が異なる（数値 depth
    /// を背景板と共有する空間ではなく、レイヤー自体の描画順でグループ分けする——
    /// `奥 ← 背景板（depth複数）← キャラ ← 大道具（depth複数）← 手前`、
    /// docs/architecture.md「シアターモード構想」→「レイヤーモデル」節参照）。
    /// 1シーン内に複数書けば、それぞれ別の大道具として蓄積される（加算的、`BackgroundBoard`
    /// と同じ意味論）。
    ///
    /// シアターモードでは `depth` に応じてカメラから遠いほど縮小表示され
    /// （`computeCameraProjection`、#681/#682）、大道具どうしの奥行きを表現する。
    /// ノベルモードでは常に scale=1 で正面に重なるだけになる（`BackgroundBoard` と同じ設計）。
    ///
    /// クリアは既存 `Event::SceneTransition`（`[場面転換]`）にまとめる。専用のクリア
    /// ディレクティブは持たない。
    ///
    /// Markdown 構文: `[大道具: 机.png]` / `[大道具: 机.png, depth: 3]`。`depth` キーは
    /// `BackgroundBoard` と同じくコロン区切り。値は非負の任意単位（シアターモードの基準距離は
    /// runtime 側の `THEATER_CAMERA_REFERENCE_DEPTH`）。省略/非数値/NaN は `0.0`（最前面）に
    /// フォールバックする。厳密なバリデーション（負値クランプ等）はここでは行わずフロント側の
    /// 描画時クランプに委ねる（`BackgroundBoard` と同じ方針、Issue #692）。
    Prop {
        path: String,
        #[serde(default)]
        depth: f32,
        /// 面の切り替え (#704)。`BackgroundBoard::flip_from` と同じ意味（同じ depth の `旧パス` の大道具を差し替える）。
        /// Markdown 構文: `[大道具: 裏.png, depth: 3, 回転: 表.png]`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        flip_from: Option<String>,
        /// 回転の所要時間（ms）の上書き (#704)。`BackgroundBoard::flip_ms` と同じ。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        flip_ms: Option<u32>,
    },
    /// 舞台の壁 (#703)。背景板（`BackgroundBoard`）よりさらに奥に置く、画面いっぱいの単一スロットの
    /// 画像または動画。照明の模様やプロジェクションマッピング風の映像を流す用途。
    /// 新しい `[壁:]` は前の壁を置換する（単一スロット）。解除は [`Event::WallExit`]（`[壁: なし]`）。
    ///
    /// 画像と動画は拡張子で判別する（動画: `mp4`/`webm`/`ogv`/`mov`/`m4v`。それ以外は画像）。判別は
    /// フロント側が行う。画像は `images/`、動画は `videos/` 以下から読む（背景板・`[動画:]` と同じ）。
    ///
    /// Markdown 構文: `[壁: 光.webp]` / `[壁: 星空.webm]` / `[壁: 映像.webm, ループ=false, ミュート=false]`。
    /// kv は `[動画:]` と同じ `=` 区切りで、`ループ`/`loop` と `ミュート`/`mute` だけを受ける
    /// （動画のときだけ意味を持つ。未知のキーは無視）。**既定はループ・ミュート**（`true`）。
    /// `[場面転換]` でクリアされる。
    Wall {
        path: String,
        /// 動画をループ再生するか。既定 `true`。
        #[serde(
            rename = "loop",
            default = "default_true",
            skip_serializing_if = "is_true"
        )]
        loop_: bool,
        /// 動画の音声をミュートするか。既定 `true`（壁は映像のみ）。
        #[serde(default = "default_true", skip_serializing_if = "is_true")]
        mute: bool,
    },
    /// 壁をクリアする (#703)。Markdown 構文: `[壁: なし]`。
    WallExit,
    /// 舞台前面 (#705)。画面最下部に下端揃え・画面の横幅に合わせて置く、単一スロットの透過画像。
    /// 舞台エプロンの段差や、手前にちらっと見える観客席（会場の手前側）を作者が1枚の透過 PNG に描いて指定する。
    /// 会場（芝生公園・ホール・お笑いライブ会場・寄席）の組み込みプリセットは持たず、絵は path で切り替える。
    /// 新しい `[舞台前面:]` は前の舞台前面を置換する（単一スロット）。解除は [`Event::StageFrontExit`]。
    ///
    /// 画像のみ（動画は対象外）。パスは `images/` 以下（背景・背景板と同じ慣例）。
    /// Markdown 構文: `[舞台前面: 客席.png]`。path の後ろのカンマ区切りの kv は受けない（無視する）。
    /// キャラ・小道具・イベント絵・幕より手前、テロップ・会話窓より奥。カメラのズーム・射影は受けない。
    /// `[舞台前面: なし]`・`[場面転換]`・新規開始・終劇でクリアされる。
    StageFront {
        path: String,
    },
    /// 舞台前面をクリアする (#705)。Markdown 構文: `[舞台前面: なし]`。
    StageFrontExit,
    /// 天候演出 (#706)。雨・雪・桜吹雪の粒を画面空間のオーバーレイとして降らせる単一スロット。
    /// 新しい `[天候:]` は前の天候を置換する。解除は [`Event::WeatherExit`]（`[天候: なし]`）。
    ///
    /// Markdown 構文: `[天候: 雨]` / `[天候: 雪, 強さ=1.5]` / `[天候: 桜]`。種類は `雨`/`雪`/`桜`
    /// （英語 alias `rain`/`snow`/`sakura`、`桜吹雪` も可）。未知の種類は警告つきで読み捨てる。
    /// `強さ`（alias `intensity`）は粒の密度の倍率で、既定 1.0。0.1〜3.0 にクランプし、
    /// 数値でない・0 以下・非有限は無視する（有効な値が無ければ既定）。複数指定は最後の有効値が勝つ。既定の強さは JSON にも emit にも出ない。
    /// 粒の位置は保存せず、描画側が経過時間から決定論的に出す（ADR 0002）。
    Weather {
        kind: WeatherKind,
        #[serde(
            default = "default_weather_intensity",
            skip_serializing_if = "is_default_weather_intensity"
        )]
        intensity: f32,
    },
    /// 天候をクリアする (#706)。Markdown 構文: `[天候: なし]`。
    WeatherExit,
    /// 床材質 (#706 第2弾)。画面の下部に下端揃え・横幅フィットの帯として置く、単一スロットのタイル画像。
    /// 画像は帯の高さに合わせて横方向にタイル（継ぎ目なしのテクスチャを想定）。新しい `[床:]` は前の床を置換する。
    /// 解除は [`Event::FloorExit`]（`[床: なし]`）。
    ///
    /// Markdown 構文: `[床: 木目.png]` / `[床: 木目.png, 高さ=0.3]`。画像のみ（パスは `images/` 以下）。
    /// `高さ`（alias `height`）は画面高さに対する帯の比で、既定 0.25。0.05〜1.0 にクランプし、
    /// 数値でない・0 以下・非有限は無視する（有効な値が無ければ既定）。複数指定は最後の有効値が勝つ。
    /// 既定の高さは JSON にも emit にも出ない。背景板より手前・大道具とキャラより奥。ズームは受け、射影は受けない。
    /// `[床: なし]`・`[場面転換]`・新規開始・終劇でクリアされる。
    Floor {
        path: String,
        #[serde(
            default = "default_floor_height",
            skip_serializing_if = "is_default_floor_height"
        )]
        height: f32,
    },
    /// 床をクリアする (#706 第2弾)。Markdown 構文: `[床: なし]`。
    FloorExit,
    /// 回転舞台 (#704 第2弾)。舞台全体（壁・背景板・大道具・床）を画面中央の鉛直軸まわりに回し、
    /// それまでの舞台（旧面）から「裏側の舞台」（新面）へ一斉に切り替える。
    ///
    /// Markdown 構文: `[舞台回転]` / `[舞台回転: 時間=900]`。直後から、次の「進行を止めるイベント」
    /// （台詞・ナレーション・選択肢・待機・ジャンプ）が来るまでに書かれた `[壁:]` `[背景板:]`
    /// `[大道具:]` `[床:]`（`なし` を含む）が裏側の舞台になる（途中で `[場面転換]` が来たら範囲ごと捨てる）。
    /// `duration_ms`（`時間` / `duration`）は 0〜5000 にクランプし（桁あふれする巨大値も 5000）、省略・不正値は `None`（実行時に `character_fade_ms` を使う）。
    /// 立ち絵・舞台前面・天候・照明・幕は回さない。シアター限定の演出で、ノベル・スキップ・復元・
    /// 書き出し・動きを減らす設定では最終状態へ即時に切り替わる。
    StageTurn {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u32>,
    },
    /// 動画入力レイヤ (#252)。立ち絵/背景と同じ枠組みで動画ファイルをレイヤとして配置・再生する。
    /// 背景と同じく単一スロット意味論: 新しい `[動画:]` は前の動画を置換する。
    /// 音声トラックがある動画は既定でミックス再生する（`mute=true` で無音化）。
    /// Markdown 構文:
    /// `[動画: capture.webm, 位置=中央, スケール=1.0, ループ=true, ミュート=false, フェード上=40, フェード下=60]`
    /// 英語 alias: `position` / `scale` / `loop` / `mute` / `fade_top` 等。
    /// アセットパスは `assetBaseUrl + '/videos/' + path`。
    Video {
        path: String,
        /// 配置位置（`左` / `中央` / `右`、英語 alias `left` / `center` / `right`）。`None` は中央扱い。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<String>,
        /// 拡大率（f32）。`None` は cover-fit 相当（画面いっぱいに敷く）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        scale: Option<f32>,
        /// ループ再生するか。`None`/`false` は 1 回再生。serde は予約語回避のため `loop` 名で出力。
        #[serde(rename = "loop", default, skip_serializing_if = "Option::is_none")]
        loop_: Option<bool>,
        /// 音声をミュートするか。`None`/`false` はミックス再生（音声トラックがあれば鳴る）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mute: Option<bool>,
        /// 端フェードマスク（px）— #250 の背景フェードと同義。`None`/0 はフェードなし。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_top: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_bottom: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_left: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_right: Option<u32>,
    },
    /// 動画レイヤをクリアする (#252)。Markdown 構文: `[動画退場]`。
    VideoExit,
    /// イベント絵レイヤー (#351)。テキストより背面・背景/立ち絵より前面に出る、画面ぴったりの
    /// 単一スロット画像。背景/動画と同じ単一スロット意味論で、新しい `[イベント絵:]` は前の
    /// イベント絵を置換する。
    ///
    /// `back` (既定 `Hide`): 表示中は背景・立ち絵を隠す「本物のイベント絵」用途。
    /// `Keep`: 背景・立ち絵は裏で維持したまま前面画像だけ出す（物証アップ/一時ズーム用途）。
    /// 可視性トグルは NovelRenderer 側で `back` 値に応じて毎回宣言的に行う（一回限りの
    /// アニメーションにはしない。ADR-0002: スナップショットは常に settled 状態のみを持つ）。
    ///
    /// Markdown 構文: `[イベント絵: story/act2/spino-empty-seat.webp, 背面=hide, フェード=1400]`。
    /// キーは日本語 `背面` / 英語 alias `back`（値は英語トークン固定 `hide`/`keep`、大小無視、
    /// 未知値は既定 `Hide` に倒す）。`フェード` / `fade` は表示フェードイン時間 (ms)。
    ///
    /// `transition` (#583, 既定 `Fade`): `[イベント絵: path, 遷移=pixelate, フェード=800]` で
    /// `Pixelate` 遷移（ドットが段階的に荒くなる→切り替わる→段階的に細かく戻る）を選べる。
    /// 所要時間は新規パラメータを追加せず、上記の `fade_ms` を「遷移全体の所要時間」として
    /// 流用する（`fade_ms` 未指定時は runtime 側の event_image_fade_ms 既定に委ねるのも同じ）。
    EventImage {
        path: String,
        #[serde(default)]
        back: EventImageBack,
        /// 個別の表示フェードイン時間 (ms)。`None` は runtime 側の event_image_fade_ms 既定に委ねる。
        /// `Some(0)` は即時表示。`transition` が `Pixelate` の場合は遷移全体の所要時間として
        /// 再解釈される（GUI/TUI レンダラ側の裁量で荒く→切替→細かく戻るへ配分する）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_ms: Option<u32>,
        /// 遷移モード (#583)。タグに `遷移=` が明示されなかった場合、parser がここで
        /// `Document::event_image_transition`（frontmatter デフォルト、既定 `Fade`、#599）を
        /// 解決済みの値として焼き込む。GUI/TUI はこのフィールドをそのまま読めばよく、
        /// 自前でデフォルト解決をやり直す必要はない。
        #[serde(default)]
        transition: EventImageTransition,
        /// アンビエント演出フラグ (#582)。既定は全て false（既存脚本は非回帰）。
        /// `back` と同じく skip_serializing_if は付けない（wasm 経由で常に値が入る前提を保つ、
        /// #351 の back フィールドと同じ round-trip 方針）。emit 時の kv 省略判定
        /// （フラグごとに false なら出力しない）は emitter 側で個別に判定する。
        #[serde(default)]
        effects: AmbientEffects,
    },
    /// イベント絵レイヤーをクリアする (#351)。Markdown 構文:
    /// `[イベント絵終了]` / `[イベント絵終了: フェード=700]`。
    /// `back=Hide` で表示していた場合、クリアと同時に背景・立ち絵の可視性トグルも
    /// （NovelRenderer 側で）宣言的に戻る。`フェード` / `fade` は退場フェードアウト時間 (ms)。
    EventImageExit {
        /// 個別の退場フェードアウト時間 (ms)。`None` は runtime 側の event_image_fade_ms 既定に委ねる。
        /// `Some(0)` は即時消去。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_ms: Option<u32>,
    },
    /// 汎用テロップ (#674)。画面隅に短文を数秒表示して消える演出。エンジンは `text`/`kind` の
    /// 中身を解釈しない（用途は作品側が決める：地名/日時、用語補足、実績解除、技名、引用元 等）。
    ///
    /// Markdown 構文: `[テロップ: 本文]` / `[テロップ: 本文, 位置=右下, 秒=4, 種別=しおり]`。
    /// runtime（NovelRenderer/TelopLayer）は直前の話者ブロック（または演出）表示直後、指定位置へ
    /// **横から非同期でスライドイン**（右側配置なら右から、左側なら左から）→ `seconds` 秒保持 →
    /// フェードアウト（既定 700ms＝`character_fade_ms` と同じ既定値の流儀）する。本文の reveal や
    /// クリック待ちはブロックしない（`[待機: 表示完了]` は従来どおりテロップを待たない）。
    /// 復元（セーブ/ロード・シーク・任意局面起動）・スキップ中は表示しない（ADR 0002:
    /// 演出の中間状態を GameState に持たない・NovelGameState には一切保持しない）。
    /// 複数出現時は縦に積む（新しいものが下）、同時最大 3、超過は古いものから消す。
    ///
    /// 本文との重なり回避は動的にしない（kako-jun 2026-09-07 方針）。`Document::telop_reserve`
    /// が `true` の作品だけ、本文領域の下端をテロップ帯 1 段ぶん上げて確保する。
    Telop {
        /// 表示文字列。空文字は parser 側でディレクティブ自体を無視する（不正ディレクティブと
        /// 同じ扱い）ため、ここに来る値は常に非空。trim 済み。
        text: String,
        #[serde(default)]
        position: TelopPosition,
        /// 表示秒数。`[1, 30]` にクランプ済み（parser 側で解決、runtime は再クランプ不要）。
        /// 未指定・非数値・範囲外は既定 4 にフォールバック/クランプする。
        #[serde(default = "default_telop_seconds")]
        seconds: u32,
        /// 任意の識別子（CSS クラス相当）。作品側の設定で見た目を上書きするためのフック。
        /// エンジンは意味を解釈せず保持のみ。未指定は None（既定装飾）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        kind: Option<String>,
    },
    /// 単色の地色 (#273)。背景画像 (`Background`) と同じ永続状態として扱う。
    /// `[背景色: #f5f0e8]` で画面全面を 1 色で塗る。NovelGameState に持たせ、
    /// snapshot / applyState / セーブ復元の全経路で復元可能（doctrine 規律3）。
    /// 色文字列は trim してそのまま保持する生 CSS hex（`#f5f0e8` 等）。
    /// ディレクティブ名は日本語 `背景色` のみ（`背景` と同じく EN エイリアスなし）。
    BackgroundColor {
        color: String,
    },
    Bgm {
        path: Option<String>,
        action: BgmAction,
        /// BGM フェード時間 ms (#145)。
        /// `Play` のときは fade-in、`Stop` のときは fade-out 時間。
        /// `None` の場合: Play は fade-in なし（即時フル音量）、Stop はランタイム実装依存のフォールバック値
        /// （現在の AudioManager 既定値は 1000ms）。
        /// Markdown 構文: `[BGM: path, フェード=500]` / `[BGM停止: 2000]` / `[BGM停止: フェード=2000]`
        /// emit 時は `[BGM停止: 2000]` も `[BGM停止: フェード=2000]` の形式に正規化される。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_ms: Option<u32>,
    },
    Se {
        /// SE 候補ファイルパスの一覧 (#672)。
        /// 通常は1件（従来通りの単発再生、後方互換）。カンマ区切りで複数列挙すると
        /// ランダム抽出+シャッフル再生のプールとして扱う（`count`/`gap_min_ms`/`gap_max_ms` 参照）。
        /// パーサーは常に1件以上を保証する（空配列は作らない）。
        /// Markdown 構文: `[SE: path]` / `[SE: p1,p2,..., 選択数=5, 間隔=50-200]`
        paths: Vec<String>,
        /// SE fade-in 時間 ms (#145)。
        /// `None` なら fade-in なし（従来通り即時再生）。選択された全ファイルの再生に
        /// 同じ値を適用する（#672、シンプルさ優先）。
        /// Markdown 構文: `[SE: path, フェード=200]`
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_ms: Option<u32>,
        /// 選択数 K (#672)。`paths` から重複無しでランダム抽出する件数。
        /// `選択数=`/`count=` で指定。`None` は全件（K = paths.len()）を使う。
        /// `paths` が1件のみの場合は無関係（常にその1件を単発再生）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        count: Option<u32>,
        /// ランダム間隔レンジ下限 ms (#672)。`間隔=min-max`/`gap=min-max` の min。
        /// `count`（実質K）が1以下、または `paths` が1件のみのときは無関係
        /// （待機を挟む相手がいない）。省略時のランタイム既定は 50ms。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        gap_min_ms: Option<u32>,
        /// ランダム間隔レンジ上限 ms (#672)。省略時のランタイム既定は 200ms。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        gap_max_ms: Option<u32>,
    },
    Blackout {
        action: BlackoutAction,
    },
    /// カメラモード切り替え (#681/#682)。`[カメラ: シアター]` / `[カメラ: ノベル]`。
    /// `orientation` は `mode == Theater` のときだけ意味を持つ（`向き: 客席` / `向き: 舞台`）。
    /// `None` = 客席（既定・orientation 省略/未知値/`Novel` モード時の正規形）、
    /// `Some(Stage)` = 明示的に舞台向き（逆転）を指定したときだけ。
    /// `elevation` も同様に `mode == Theater` のときだけ意味を持つ（`仰角: 見上げ` / `仰角: 見下ろし`）。
    /// `None` = 水平（既定・仰角省略/未知値/`Novel` モード時の正規形）、
    /// `Some(LookUp)`/`Some(LookDown)` = 明示的に見上げ/見下ろしを指定したときだけ。
    /// 未知値・省略は Novel/客席/水平にフォールバックする（`dialog_style`/`Blackout` と同じ
    /// 後方互換パターン）。
    CameraMode {
        mode: CameraMode,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        orientation: Option<CameraOrientation>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        elevation: Option<CameraElevation>,
        /// ズーム対象のキャラ名 (#702)。`[カメラ: シアター, ズーム: ミナ]`。`mode == Theater` の
        /// ときだけ意味を持つ。`None` = 全景（既定・省略/`全景`/空値/`Novel` モード時の正規形）。
        /// 存在しないキャラ名はパーサでは判定せず保持し、ランタイム側が全景扱い＋警告にフォールバックする。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        zoom: Option<String>,
        /// ズームの強さ（拡大倍率、`強さ: 1.5`）(#702)。`zoom` が `Some` のときだけ保持する
        /// （`zoom == None` なら常に `None`）。`None` = ランタイム既定倍率。有限かつ正の値のみ受理し、
        /// 範囲のクランプはランタイム側で行う。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        zoom_strength: Option<f32>,
    },
    SceneTransition,
    /// 手動改頁マーカー (#292 Phase 2)。本文中の単独行 `---` から生成される。
    ///
    /// `dialog_style: novel` で「自動改頁（文がページに収まる範囲で貪欲に詰める #283/#292）」の
    /// 上に乗る**人間が明示的に入れる強制ページ境界**。「もっと早く改頁したい」ときだけ書く。
    /// frontmatter 区切りの `---`（ファイル先頭ブロックのみ）とは別物で、本文（frontmatter
    /// 終了後）の単独 `---` 行だけがこれになる。
    ///
    /// 型表現の方針: text 配列に魔法の文字列を混ぜるのは脆い（doctrine 規律2「型を先に確定」）。
    /// 代わりに一級の unit variant にし、parser は本文 `---` でセリフ（Dialog/Narration）の
    /// text 蓄積を打ち切り、その間に `PageBreak` を挟む（＝Dialog を分割する）。各 text イベントは
    /// runtime 側で独立にページ分割される（`getNovelPages`）ため、イベントの切れ目がそのまま
    /// 強制ページ境界になり、`paginateSentencesByLines`（#283/#292）に手を入れず非回帰を保てる。
    /// emitter は単独 `---` 行に戻すので往復で保たれる。serde の unit variant は文字列
    /// `"PageBreak"` として表現され、TS 側は非テキストイベントとして単に読み飛ばす。
    /// adv（`dialog_style` 未指定/adv）では runtime が描画イベントを持たないため実害なく無視される。
    PageBreak,
    Exit {
        character: String,
        /// 個別の退場フェードアウト時間 (ms)。`None` は runtime 側の character_fade_ms 既定に委ねる。
        ///
        /// Markdown 構文: `[退場: ヒロイン, フェード=2100]` / `[退場: ヒロイン, fade=2100]`。
        /// 既存の `[退場: ヒロイン]` は `None` のままなので後方互換。
        fade_ms: Option<u32>,
        /// 退場の方向モーション (#684)。`Some` のときだけ舞台上を指定方向へ歩いて去る演出になる。
        /// `None`（省略/未知値）は従来通りのフェード退場（後方互換）。
        /// Markdown 構文: `[退場: ヒロイン, 上手へ]` / `[退場: ヒロイン, 下手へ]`。
        /// ノベルモードでは runtime 側がこの値を無視してフェード退場にフォールバックする。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        exit_direction: Option<StageDirection>,
    },
    /// 無言の立ち絵登場 (#401)。`[登場: 名前 (sprite/表情, 位置)]` で本文を伴わず立ち絵を表示する。
    /// 話者タグ（`Dialog` の立ち絵指定 `名前 (sprite/表情, 位置)`）と同じ属性書式・意味論だが、
    /// テキストを持たない（誰も喋る前に舞台へキャストを立てる冒頭用途 #399 と組む）。
    /// runtime は `CharacterLayer.show` を本文なしで呼ぶ。冪等（同一 name/expression/position/fit の
    /// 再宣言は show 側の no-op ガードで何もしない）。話者継続状態（`last_*`）は更新しない
    /// ＝直後の素テキストをこのキャラのセリフに紐付けない（無言のまま立たせるだけ）。
    Enter {
        character: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        expression: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<String>,
        /// 立ち絵の明示フィット指定 (#294)。`Dialog::fit` と同じ意味論
        /// （true のときだけ論理画面より大きい立ち絵を画面内に収める旧 fit-down を適用）。
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        fit: bool,
        /// 登場の方向モーション (#684)。`Some` のときだけ舞台上を指定方向から歩いて入る演出になる。
        /// `None`（省略/未知値）は従来通りの瞬間表示/フェード登場（後方互換）。
        /// Markdown 構文: `[登場: 名前 (sprite/表情, 位置), 上手から]`（括弧なしの `[登場: 名前, 上手から]` も可）。
        /// ノベルモードでは runtime 側がこの値を無視してフェード登場にフォールバックする。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        enter_direction: Option<StageDirection>,
        /// シアターモードのキャラクター奥行き配置 (#694)。`Dialog::depth` と同じ意味論。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        depth: Option<f32>,
    },
    Wait {
        ms: u32,
    },
    /// その時点で進行中の視覚要素（背景・立ち絵など）のロード/フェード/移動が落ち着くまで待つ。
    /// Markdown では `[待機: 表示完了]`。
    WaitDisplayComplete,
    Choice {
        options: Vec<ChoiceOption>,
        /// グリッド配置の列数 (#508)。`[選択: 列=N]` で指定。
        /// 未指定 or 1 は従来どおりの縦一列表示（非破壊）。2 以上で `i % columns` 列目・
        /// `i / columns` 行目にボタンを並べるグリッドレイアウトになる（ChoiceOverlay 側の解釈）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        columns: Option<u32>,
    },
    Flag {
        name: String,
        value: FlagValue,
    },
    Condition {
        flag: String,
        events: Vec<Event>,
    },
    /// 無条件ジャンプ (#725)。`[ジャンプ: シーンID]` で書く。選択肢なしで `target` のシーンへ遷移する。
    /// `[条件:]` ブロック内にも書ける（条件付き自動遷移）。
    Jump {
        target: String,
    },
    ExpressionChange {
        character: String,
        expression: String,
    },
    RpgMap(RpgMapData),
    /// 一枚絵フィールドの地図 (#1100)。`[フィールドマップ 背景=… マスク=…]`。
    FieldMap(FieldMapData),
    /// 一枚絵フィールドへ入る命令 (#1100)。`[フィールド: 場面ID @x,y 向き=左]`。
    /// 現在行で待ち、終わったら次の行へ進む（呼び出しスタックなし）。
    Field {
        scene: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        direction: Option<Direction>,
    },
    /// 一枚絵フィールドの端の出口 (#1102)。`[端 右 範囲=200..400 → 場面ID]`。
    FieldEdge(FieldEdgeData),
    /// 一枚絵フィールドのワープ先の宣言 (#1102)。`[ワープ 名前 → 場面ID @x,y …]`。
    FieldWarp(FieldWarpData),
    /// 一枚絵フィールドの揺れ (#1102)。`[揺れ: 縦=6, 周期=600]`。`period_ms` 省略 = 600。
    FieldShake {
        amplitude_y: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        period_ms: Option<f64>,
    },
    /// 一枚絵フィールドの窓の景色 (#1102)。`[窓の景色: path, 速度=60, y=0]`。`speed` は px/秒（負で左）、`y` 省略 = 0。
    FieldScroll {
        image: String,
        speed: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<f64>,
    },
    /// 補助通行の設定 (#1104)。`[補助通行 条件=a,b …]`（作品に1つ）。
    FieldAssist(FieldAssistData),
    /// フィールドの共通設定 (#1104)。`[フィールド設定 速度=260 …]`（作品に1つ）。
    FieldSettings(FieldSettingsData),
    /// 主人公・同行者の歩行絵の指定 (#1104)。`[歩行絵 主人公|同行者 …]`。
    FieldWalkSprite(FieldWalkSpriteData),
    /// 人物の形態の宣言 (#1104)。`[人物の形態 目録=… 素材=… 刀素材=…]`（作品に1つ）。
    CharacterForms(CharacterFormsDecl),
    /// フィールドメニューの項目の並びと遷移 (#1108)。`[メニュー: …]` / 裸の `[メニュー]`。
    FieldMenu(FieldMenuData),
    /// メニュー項目の上書き (#1108)。`[メニュー項目 id ラベル=… …]`。
    FieldMenuItem(FieldMenuItemData),
    /// 操作画像の指定 (#1108)。`[操作画像 手=… 選択マーク=… 倍率=2]`（作品に1つ）。
    UiImages(UiImagesData),
    /// 通貨名 (#1108)。`[通貨名: 円]`。
    Currency(String),
    PlayerStart(PlayerStartData),
    Npc(NpcData),
    /// モンスター定義 (#174)。`[モンスター <id>] ... [/モンスター]` ブロックで書く。
    /// シナリオシーンからは ID 参照（`[エンカウント群: slime, ghost]` 等）で利用する。
    Monster(MonsterDef),
    /// アイテム定義 (#174)。`[アイテム <id>] ... [/アイテム]` ブロックで書く。
    Item(ItemDef),
    /// 呪文定義 (#174)。`[呪文 <id>] ... [/呪文]` ブロックで書く。
    Spell(SpellDef),
    /// 特技定義 (#834)。`[特技 <id>] ... [/特技]` ブロックで書く。敵が使う技で、`[呪文]` とは別のマスターデータ。
    Skill(SkillDef),
    /// 状態定義 (#870)。`[状態 <id>] ... [/状態]` ブロックで書く。毒・混乱・回復の反転などを宣言で足す。
    Status(StatusDef),
    /// 脚本制御の戦闘の定義 (#741)。`[戦闘 <id>] ... [/戦闘]` ブロックで書く。勝敗の固定・戦闘中の台詞・途中参戦・復活・逃走・中断を宣言する。
    BattleScript(BattleScriptDef),
    /// 魔石定義 (#889)。`[魔石 <id>] ... [/魔石]` ブロックで書く。装備すると召喚獣を呼べ、属性・能力値のボーナスがつく。
    Magicite(MagiciteDef),
    /// 召喚獣定義 (#750)。`[召喚獣 <id>] ... [/召喚獣]` ブロックで書く。魔石・特技が `召喚獣id:` で参照する。画像・効果音・属性・想像の層を持つ。
    Summon(SummonDef),
    /// ジョブ（職業）定義 (#740)。`[ジョブ <id>] ... [/ジョブ]` ブロックで書く。就いている間だけ能力値と属性防御に効くパッシブ。
    Job(JobDef),
    /// パーティメンバー定義 (#175)。`[パーティ <id>] ... [/パーティ]` ブロックで書く。
    PartyMember(PartyMemberDef),
    /// RPG イベント定義 (#187)。
    /// `[イベント <name>] ... [/イベント]` ブロックで書く。
    /// トリガーから scene 名で参照される。
    RpgEvent {
        name: String,
        commands: Vec<EventCommand>,
    },
    /// RPG トリガー定義 (#187)。
    /// タイル踏み込み: `[トリガー @x,y scene=xxx once=true]`
    /// マップ進入時: `[トリガー auto scene=xxx]`
    RpgTrigger {
        /// 踏み込みトリガーの座標。auto トリガーの場合は None。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<u32>,
        /// true のときマップ進入時に自動発火。x/y と排他。
        #[serde(default)]
        auto: bool,
        /// 実行するイベント名。
        scene: String,
        /// true のとき初回のみ発火（SaveManager でフラグ管理）。
        #[serde(default)]
        once: bool,
        /// 一枚絵フィールドの踏み込みの範囲 (#1072)。`半径=N`（背景 px）。`@x,y` を中心に、足元がこの円に入ったとき発火する。
        /// タイルのマップ（TopDown）では使わない。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        radius: Option<u32>,
    },
    /// 立ち絵 / オブジェクトのアニメーション (#134)。
    ///
    /// 子供向け動画用途で「車が回転しながら横移動」「寿司が空から降ってくる」等の
    /// 表現を可能にする。target は表示中のキャラ名 (CharacterLayer 上の identifier)。
    /// fire-and-forget 方式: animation 開始と同時に次イベントへ進める。
    /// 動画 export 時の決定論的な再生は別 Issue で対応。
    Animate {
        /// アニメさせる対象。立ち絵の character 名 (例: "ナレーター", "車")
        target: String,
        /// X 軸の移動量 (px)。先頭 + / - で相対、なし or 数値のみで絶対座標。None で変更なし。
        /// 文字列で持つのは "+500" / "-200" / "400" のように相対/絶対を区別するため。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dx: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dy: Option<String>,
        /// 回転量 (degrees)。+ で相対加算、なしで絶対 (現在 = 0 起点)。None で変更なし。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rotation: Option<String>,
        /// スケール (1.0 = 等倍)。None で変更なし。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        scale: Option<f32>,
        /// アニメ全体の所要時間 (ms)。
        duration_ms: u32,
        /// イージング関数。未指定は Linear。
        #[serde(default)]
        easing: Easing,
    },
    /// グリフ単位の文字アニメ (#268)。`[アニメ]` のグリフ単位版。
    ///
    /// 対象テキスト（CharacterLayer 上の identifier。例 "Title"）をグリフに分解し、
    /// 各グリフが「開始オフセット → 整列位置」へ stagger 付きで入る enter アニメ。
    /// 合成可能なプリミティブ（dx/dy/scale/rotation/alpha + 間隔/duration/easing）と、
    /// 名前付きプリセット（爆発/タイプ）の 2 層構成。
    ///
    /// プリセット → プリミティブ既定値の展開は **TS ランタイム側** で行う（単一責務）。
    /// parser は指定された値を素直に持たせるだけで、未指定は serde で skip する。
    /// fire-and-forget 方式: 開始と同時に次イベントへ進む（Animate と同じ）。
    /// 全タイミングは TimeController 駆動で決定論的（Math.random 不使用）。
    TextEffect {
        /// 効果をかける対象。CharacterLayer 上の identifier（例 "Title"）。
        target: String,
        /// 名前付きプリセット。未指定なら素のプリミティブのみ。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        effect: Option<TextEffectPreset>,
        /// グリフ間の開始遅延 (ms)。グリフ i は `i * stagger_ms` 遅れて開始する。
        /// 日本語キー `間隔` / 英語 `stagger`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stagger_ms: Option<u32>,
        /// `効果=タイプ` の 1 文字あたり表示時間 (ms)。日本語キー `速度` / 英語 `speed`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        ms_per_char: Option<u32>,
        /// 開始オフセット（最終整列位置を 0 とする相対開始値）。Animate と同じく相対/絶対を
        /// 区別するため文字列で持つ。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dx: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dy: Option<String>,
        /// 開始時の回転 (degrees)。最終整列位置を 0 とする相対開始値。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rotation: Option<String>,
        /// 開始時のスケール（最終は 1.0 = 等倍）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        scale: Option<f32>,
        /// 開始時のアルファ（最終は 1.0 = 不透明）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        alpha: Option<f32>,
        /// 各グリフのアニメ所要時間 (ms)。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u32>,
        /// イージング関数。未指定なら TS 側でプリセット既定 → Linear に倒す。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        easing: Option<Easing>,
        /// `効果=タイプ` 専用: タイプ末尾の点滅カーソルを出すか (#271)。
        /// 日本語キー `カーソル` / 英語 `cursor`（on/off）。`Some(true)` で表示。
        /// reveal 以外の効果では TS 側で無視される。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cursor: Option<bool>,
        /// カーソルの点滅周期 (ms)。半周期で表示/非表示が切り替わる (#271)。
        /// 日本語キー `点滅` / 英語 `blink`。未指定なら TS 側で既定 600ms。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        blink_ms: Option<u32>,
        /// カーソル色 (CSS カラー文字列、例 "#2b6cb0") (#271)。
        /// 日本語キー `カーソル色` / 英語 `cursor_color`。未指定なら TS 側で文字色を流用。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cursor_color: Option<String>,
    },
    /// 下線ビーム (#270)。
    ///
    /// orber 宣伝動画の OP タイトルカード（opening.html の `drawLine` / scaleX 0→1）の
    /// 忠実再現。対象テキスト（CharacterLayer 上の identifier。例 "Title"）の
    /// レンダリング済み幅に自動フィットする横線を直下に置き、左から伸ばす。
    ///
    /// `[文字演出]` とは別系統の「図形プリミティブ」。グリフ効果ではなく線なので
    /// 独立ディレクティブとして新設した（kako-jun 承認）。
    /// プリセット既定値の展開は **TS ランタイム側** で行い、parser は値を素直に持つ。
    /// fire-and-forget 方式: 開始と同時に次イベントへ進む（Animate と同じ）。
    /// 全タイミングは TimeController 駆動で決定論的（Math.random 不使用）。
    /// ADR0002 準拠: 伸び途中の中間状態は持たず、復元/skip は伸び切った静止線に畳む。
    Underline {
        /// 下線をかける対象。CharacterLayer 上の identifier（例 "Title"）。
        target: String,
        /// 線の色 (CSS カラー文字列)。日本語キー `色` / 英語 `color`。未指定は TS 既定 `#1a4a7a`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        color: Option<String>,
        /// 線の太さ (px)。日本語キー `太さ` / 英語 `thickness`。未指定は TS 既定 3。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thickness: Option<u32>,
        /// 伸長アニメ所要 (ms)。日本語キー `時間` / 英語 `duration`。未指定は TS 既定 700。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        duration_ms: Option<u32>,
        /// テキスト下端からの距離 (px)。日本語キー `余白` / 英語 `offset`。
        /// 未指定なら TS 側で測定値から自動算出する。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        offset: Option<u32>,
        /// イージング関数。未指定なら TS 側で既定 EaseIn に倒す。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        easing: Option<Easing>,
    },
    /// 動画タイトル表示 (llll-ll-media 用、#TBD)。
    /// `[タイトル: TEXT]` で画面中央に Text オーバーレイを出す。
    /// `target=Title` で [アニメ] のターゲットになれるよう、CharacterLayer に
    /// 名前 "Title" の text-only キャラとして登録される。
    /// 既に Title が表示されているときは text を差し替える。空文字なら退場。
    TitleShow {
        text: String,
        /// font 指定。未指定なら chapter の font_family を使う。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_family: Option<String>,
        /// 初期位置 (右外 / 中央 / 左外 等)。未指定なら center。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<String>,
        /// タイトル文字色 (CSS カラー文字列、例 "#1a4a7a") (#273)。
        /// 未指定なら TS 側で白 (`CharacterLayer.TITLE_FILL`) にフォールバック。
        /// 色はグリフ演出 (爆発) とカーソルにも波及する（OP の "orber" を紺で爆発させる）。
        /// 日本語キー `色` / 英語 `color`（`Underline` の color と同形）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        color: Option<String>,
        /// 文字サイズ (px) (#275)。日本語キー `サイズ` / 英語 `size`。未指定は TS 既定 64
        /// （closing の tool-name は 56、opening は 64）。グリフ演出のグリフも同 size。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        size: Option<u32>,
        /// 横位置の比率 override (0..1 の float) (#275)。日本語/英語とも `x`。
        /// 指定時は `position` トークンより優先して xRatio に使う（テンプレ厳密配置用）。
        /// 範囲外・非数値は TS 側で無視してトークンにフォールバックする。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<f64>,
        /// 縦位置の比率 override (0..1 の float) (#275)。日本語/英語とも `y`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<f64>,
    },
    /// 単独の色付きラベル (#274)。orber OP タイトルカードの肩書 / 名前のような、
    /// 立ち絵に紐付かない単独テキストを任意の 2D 位置に出す。
    /// `[ラベル: kako-jun, 色=#2b6cb0, 位置=中, サイズ=22, id=name]`。
    /// `[タイトル]`（TitleShow）と同様、CharacterLayer に id（既定 "Label"）名で登録される
    /// ため `[文字演出: id, …]` / `[下線: id, …]` / `[アニメ: target=id, …]` の対象になれる。
    /// 演出表示（render-only）であり `NovelGameState.characters` には漏らさない（doctrine 規律3）。
    Label {
        /// ラベル本文。
        text: String,
        /// 文字色 (CSS カラー文字列、例 "#7a9abf")。日本語キー `色` / 英語 `color`。
        /// 未指定なら TS 側で白にフォールバック。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        color: Option<String>,
        /// 2D 位置トークン（縦+横、例 "中上" / "左下" / "中"）。日本語キー `位置` / 英語 `position`。
        /// 解釈は TS 側の `resolveLayoutPosition` 純関数。未指定は中央。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<String>,
        /// 文字サイズ (px)。日本語キー `サイズ` / 英語 `size`。未指定は TS 既定 24。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        size: Option<u32>,
        /// 演出対象 identifier。日本語/英語とも `id`。未指定は TS 側で既定 "Label"。
        /// 複数ラベル共存のため id 指定を推奨（id ごとに別スロットになる）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<String>,
        /// フォント上書き (CSS の font-family)。日本語キー `font` / `フォント` / 英語 `font_family`。
        /// 未指定は per-game 既定 → runtime 既定へフォールバック（TitleShow と同形）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_family: Option<String>,
        /// テキスト揃え (#275)。日本語キー `揃え`（`左`/`中央`/`右`）/ 英語 `align`（`left`/`center`/`right`）。
        /// 値は `left` / `center` / `right` に正規化して保持する。未指定は中央（現状維持）。
        /// 左揃え時はグリフ演出（タイプ等）のグリフがラベル左端から右へ並ぶ（ED の install-line 用）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        align: Option<String>,
        /// 隣接配置 (#275)。日本語キー `後ろ` / 英語 `after`。参照ラベル <id> の右端に
        /// このラベルの左端を接続する（同 y）。指定時このラベルは自動で左揃えになる。
        /// 参照が存在しない場合は通常配置にフォールバック（落ちない）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        after: Option<String>,
        /// 横位置の比率 override (0..1 の float) (#275)。日本語/英語とも `x`。
        /// 指定時は `position` トークンより優先して xRatio に使う。範囲外・非数値は TS 側で無視。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<f64>,
        /// 縦位置の比率 override (0..1 の float) (#275)。日本語/英語とも `y`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<f64>,
    },
    /// 単独の画像 (#274)。orber OP タイトルカードのアバターのような、立ち絵（show）に
    /// 紐付かない単独画像を任意の 2D 位置に出す。
    /// `[画像: avatar.png, 位置=上, 円形, サイズ=160, id=avatar]`。
    /// アセットパスは背景画像と同じく `assetBaseUrl + '/images/' + path`。
    /// `[タイトル]` と同様 CharacterLayer に id（既定 "Image"）名で登録され、`[アニメ]` 等の
    /// 対象になれる。render-only で `NovelGameState.characters` には漏らさない（doctrine 規律3）。
    ///
    /// `transition` (#628): `[画像: path, 遷移=pixelate, フェード=800]` で `EventImage`
    /// （#583）と同じ `Pixelate` 遷移（ドットが段階的に荒くなる→切り替わる→段階的に細かく戻る）
    /// を選べる。`EventImage` の `transition` はフロントマター `Document::event_image_transition`
    /// （#599）のデフォルト解決を parser 側で受けるが、`Image` はこの仕組みを共有しない —
    /// `遷移=` 未指定時は常に `EventImageTransition::Fade` 固定にする。イベント絵用の
    /// フロントマターデフォルトと汎用画像の遷移挙動が意図せず連動しないようにするための
    /// 独立した設計判断。`フェード` / `fade` は表示フェードイン時間 (ms)、または
    /// `transition` が `Pixelate` の場合は遷移全体の所要時間として再解釈される
    /// （`EventImage.fade_ms` と同じ流儀）。
    Image {
        /// 画像の相対パス（`assets/images/` 起点）。
        path: String,
        /// 2D 位置トークン（縦+横）。日本語キー `位置` / 英語 `position`。未指定は中央。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<String>,
        /// 形状。`円形` / `circle` を値なしフラグでも `形状=円形` でも指定できる。
        /// 値は `円形` に正規化して保持する。未指定は矩形（マスクなし）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        shape: Option<String>,
        /// 表示サイズ (px、論理座標)。日本語キー `サイズ` / 英語 `size`。
        /// 指定時はその幅にアスペクト維持でスケール。未指定はテクスチャ自然サイズ。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        size: Option<u32>,
        /// 演出対象 identifier。日本語/英語とも `id`。未指定は TS 側で既定 "Image"。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<String>,
        /// 横位置の比率 override (0..1 の float) (#275)。日本語/英語とも `x`。
        /// 指定時は `position` トークンより優先して xRatio に使う。範囲外・非数値は TS 側で無視。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        x: Option<f64>,
        /// 縦位置の比率 override (0..1 の float) (#275)。日本語/英語とも `y`。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        y: Option<f64>,
        /// 遷移モード (#628)。`EventImage.transition` と同じ `EventImageTransition` 型を再利用する。
        /// タグに `遷移=` が明示されなかった場合は常に `Fade`（frontmatter デフォルトは受けない、
        /// 型 doc の設計判断を参照）。
        #[serde(default)]
        transition: EventImageTransition,
        /// 個別の表示フェードイン時間 (ms)。`None` は GUI/TUI レンダラ側の既定に委ねる。
        /// `Some(0)` は即時表示。`transition` が `Pixelate` の場合は遷移全体の所要時間として
        /// 再解釈される（`EventImage.fade_ms` と同じ流儀）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fade_ms: Option<u32>,
    },
    /// 文字ウィンドウ枠の ON/OFF を切り替える (#135)。
    ///
    /// `[枠なし]` で枠なしナレ風モードを ON、`[枠あり]` で元に戻す。
    /// per-game デフォルトは NovelRenderer 側の config で設定し、
    /// このイベントで per-scene 上書きできる。
    DialogBorderless {
        /// true = 枠なし、false = 枠あり
        borderless: bool,
    },
    /// 画面シェイク演出 (#143)。
    ///
    /// `[シェイク: intensity=10, duration=500]`
    /// intensity: 揺れ幅 px（デフォルト 10）、duration: 継続時間 ms（デフォルト 500）。
    /// 決定論的再現のため sin 波ベースで進捗率から位置を計算する。
    Shake {
        /// 揺れ幅 px
        #[serde(default = "default_shake_intensity")]
        intensity_px: u32,
        /// 継続時間 ms
        #[serde(default = "default_effect_duration")]
        duration_ms: u32,
    },
    /// フラッシュ演出 (#143)。エリア限定・ストロボ拡張 (#693)。
    ///
    /// `[フラッシュ: color=#ffffff, alpha=0.8, duration=300]`
    /// 指定色のオーバーレイを瞬時に表示し、duration かけてアルファ 0 へ fade out する。
    ///
    /// `area=x,y,w,h`（#693。`FlashArea`、`0.0`〜`1.0` の比率で画面全体を基準にした矩形。
    /// カンマ区切り4値、`x,y` は左上原点）を指定すると、オーバーレイの描画範囲をその矩形に
    /// 限定する（キャラのスポットライトと違い追従はしない静止矩形）。省略時は全画面
    /// （既定・後方互換）。
    ///
    /// `strobe=N`（回数、`>= 1`。省略時 1 回=後方互換の単発フラッシュ）+ `interval=ms`
    /// （パルス開始間隔。省略時は `duration` と同じ値にフォールバックする）を指定すると、
    /// 同じフラッシュを断続的に N 回繰り返すストロボ演出になる。
    ///
    /// Markdown 構文例:
    /// `[フラッシュ: color=#ffffff, alpha=0.8, duration=300, area=0.2,0.3,0.3,0.4, strobe=3, interval=150]`
    Flash {
        /// 色コード（例: "#ffffff"）
        #[serde(default = "default_flash_color")]
        color: String,
        /// ピーク時の不透明度 0.0〜1.0
        #[serde(default = "default_flash_alpha")]
        alpha: f32,
        /// フェードアウト時間 ms
        #[serde(default = "default_effect_duration")]
        duration_ms: u32,
        /// エリア限定矩形 (#693)。`None` = 全画面（既定・後方互換）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        area: Option<FlashArea>,
        /// ストロボ回数 (#693)。既定 `1`（後方互換、単発フラッシュ）。
        #[serde(default = "default_flash_strobe")]
        strobe: u32,
        /// ストロボのパルス開始間隔 ms (#693)。`None` は `duration_ms` と同じ値に
        /// フォールバックする（フロント側 `startFlash` が解決する）。
        #[serde(default, skip_serializing_if = "Option::is_none")]
        interval_ms: Option<u32>,
    },
    /// フェード演出 (#143)。
    ///
    /// `[フェード: target=all, color=#000000, from=0, to=1, duration=500]`
    /// target: "bg"（背景のみ）または "all"（全画面）。
    /// from/to: アルファ値 0.0〜1.0。指定色のオーバーレイを from→to に補間する。
    Fade {
        /// "bg" or "all"
        #[serde(default = "default_fade_target")]
        target: String,
        /// 色コード（例: "#000000"）
        #[serde(default = "default_fade_color")]
        color: String,
        /// 開始アルファ 0.0〜1.0
        #[serde(default)]
        from_alpha: f32,
        /// 終了アルファ 0.0〜1.0
        #[serde(default = "default_fade_to_alpha")]
        to_alpha: f32,
        /// 継続時間 ms
        #[serde(default = "default_effect_duration")]
        duration_ms: u32,
    },
    /// 追うスポットライト (#693)。舞台照明の一種だが `Flash`（一過性の fire-and-forget 演出）
    /// とは異なり、新規の永続ライティング要素として `NovelGameState.spotlight`（settled state、
    /// save/seek/任意局面起動で復元可能）に持たせる。
    ///
    /// `target`（対象キャラ名）を指定すると、そのキャラの現在の表示位置（depth・カメラ射影
    /// (`computeCameraProjection`) 適用後の実座標。`CharacterLayer` が入場退場モーション・
    /// 将来の立ち位置変更後も毎フレーム追従して問い合わせに答える——`CharacterLayer` 側に
    /// 現在座標を返すメソッドを追加する形で実装）へ円形グラデーションの光を重ねる
    /// （`LightingLayer`、frontend/src/game/LightingLayer.ts）。`target` 省略時は画面中央に
    /// 固定表示する（キャラに追従しない）。
    ///
    /// カメラモード非依存（`CameraMode::Novel`/`Theater` どちらでも機能する、#693 方針）。
    ///
    /// Markdown 構文: `[スポットライト: 対象=キャラ名, color=#ffffff, radius=0.2]`。
    /// 日本語キー `対象` / 英語 `target`、`色` / `color`、`半径` / `radius`。全て省略可能
    /// （`[スポットライト:]` は画面中央に白・`radius=0.2` で点灯）。消灯は `SpotlightOff`。
    Spotlight {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target: Option<String>,
        #[serde(default = "default_flash_color")]
        color: String,
        #[serde(default = "default_spotlight_radius")]
        radius: f32,
    },
    /// スポットライトを消灯する (#693)。Markdown 構文: `[スポットライト消灯]`。
    SpotlightOff,
    /// 紙人形風の輪郭 (#699)。`[紙人形輪郭: オン]` / `[紙人形輪郭: オフ]`。
    ///
    /// スコープはキャラクター個別ではなく**シナリオ（.md）全体**: `enabled: true` にした時点
    /// 以降、そのシナリオ内で表示される全てのキャラクター（`CharacterLayer`）・大道具
    /// （`PropLayer`）に輪郭が付く（話者ごとの指定ではない）。`CameraMode` と同じく
    /// `NovelGameState.paperDollOutline` に settled state として持たせるが、`CameraMode`/
    /// `Spotlight` と異なり場面転換（シーン間ジャンプ）や終劇では自動クリアしない
    /// （runtime 側 `NovelRenderer.resetAndStartEvents` の non-preserve 経路——新しい
    /// エントリ文書の開始・新規開始（`startFrom({})`）——でのみリセットする）。
    ///
    /// `color`/`thickness` は `enabled: true` のときだけ意味を持つ。`None` は runtime 側の
    /// 既定値（白 `#ffffff`・太さ `2`）にフォールバックする。`enabled: false` のときは
    /// 両方とも無視され、emitter は `[紙人形輪郭: オフ]` のみを書き戻す（round-trip 安定化）。
    ///
    /// Markdown 構文: `[紙人形輪郭: オン, color=#ffffff, width=2]`。
    PaperDollOutline {
        enabled: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        color: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thickness: Option<f32>,
    },
    /// 幕 (#697)。舞台演出の一種として、指定画像でスライドダウン演出しながら幕を降ろす。
    /// `Spotlight`/`SpotlightOff` と同じ「オン系は設定値を持つ、オフ系は専用の空イベント」
    /// パターンに倣い、上げる方は [`Event::CurtainUp`] という別 variant にする。
    ///
    /// `NovelGameState.curtain`（settled state、save/seek/任意局面起動で復元可能）に持たせる。
    /// `BackgroundBoard`/`Prop` と同じく `[場面転換]`（`Event::SceneTransition`）でクリアし、
    /// 専用のクリアディレクティブは持たない。それらと異なり単一スロット（幕は1枚のみ、加算的な
    /// 蓄積はしない）。
    ///
    /// `characters_in_front`（カーテンコール用）: `true` のとき、幕はキャラクター・大道具より
    /// **奥**（キャラより手前に立てる配置）になる。既定 `false` のときは舞台全体を覆う通常の
    /// 閉幕として最前面に配置される（`frontend/src/game/CurtainLayer.ts` が
    /// `stage.setChildIndex()` で2つの z 位置を切り替える）。
    ///
    /// Markdown 構文: `[幕: caution.png]` / `[幕: caution.png, 手前にキャラ]`。
    Curtain {
        path: String,
        characters_in_front: bool,
    },
    /// 幕を上げる (#697)。Markdown 構文: `[幕: 上げる]`。`SpotlightOff` と同じ専用の空イベント。
    CurtainUp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum Easing {
    #[default]
    Linear,
    EaseIn,
    EaseOut,
    EaseInOut,
    /// 一度行き過ぎてから戻る "ポップ" 系イージング (#268)。
    /// 標準的な easeOutBack（overshoot 係数 s=1.70158）。`[文字演出]` の `効果=爆発` 等で使う。
    /// Markdown キーワード: `オーバーシュート` / `EaseOutBack`。`[アニメ]` でも使える。
    EaseOutBack,
}

/// `[文字演出]` の名前付きプリセット (#268)。
///
/// プリセット → プリミティブ（dy/scale/alpha/間隔/duration/easing）の展開は
/// **TS ランタイム側** (`frontend/src/game/textEffect.ts`) で行い、既定値の正本も
/// そこに 1 箇所だけ置く。parser はどのプリセットが指定されたかを enum として記録するだけ。
/// 個別プリミティブ（dy= 等）は TextEffect の各フィールドで上書きできる。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum TextEffectPreset {
    /// `効果=爆発` / `explode`。1 文字ずつ下から飛び出す explodeUp 相当。
    Explode,
    /// `効果=タイプ` / `typewriter`。typewriter.ts の reveal を再利用し 1 文字ずつ表示。
    Typewriter,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub enum SceneView {
    #[default]
    TopDown,
    Raycast,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct Scene {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub view: SceneView,
    pub events: Vec<Event>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct Chapter {
    pub number: u32,
    pub title: String,
    pub hidden: bool,
    pub default_bgm: Option<String>,
    pub scenes: Vec<Scene>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[cfg_attr(target_arch = "wasm32", tsify(into_wasm_abi, from_wasm_abi))]
pub struct Document {
    pub engine: String,
    /// 画面比率。"16:9" / "4:3" / "9:16" / "auto"。未指定時は "16:9"。
    /// "auto" (#442) は固定比率にロックせず、実ビューポートの向き（横長/縦長）に runtime 側
    /// （NovelPlayer）が都度 '16:9'（横長・正方形）/ '9:16'（縦長）を選び直す fluid モード。
    /// 既存作品（明示的に 16:9/4:3/9:16 を指定）は対象外・非破壊（runtime 側で分岐）。
    #[serde(default = "default_aspect_ratio")]
    pub aspect_ratio: String,
    /// 選択肢スタイル名 (#146)。`default` / `soft` / `monochrome` を想定。
    /// 未指定時は `None`（runtime で `default` 扱い）。
    /// frontmatter `choice_style: soft` で per-game 切替可能。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub choice_style: Option<String>,
    /// per-game デフォルトフォント (#147)。CSS の font-family 文字列を生で受け取る。
    /// 例: "Klee One, cursive" / "Hina Mincho, serif"。
    /// 未指定時は runtime 既定 (`'Noto Sans JP', sans-serif`)。
    /// 個別行で上書きしたい場合は [フォント: ...] ディレクティブで Dialog/Narration 直前に指定。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font_family: Option<String>,
    /// per-game デフォルトの本文フォントサイズ (px) (#283 補遺)。
    /// 例: 9:16 ノベルでは小さめ (26)、16:9 ADV では大きめ (40)。
    /// 未指定は runtime 既定 40（font_family と同じく per-game 単位の上書き）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font_size: Option<u32>,
    /// 会話の描画スタイル (#283)。`adv` / `novel` の対等 2 択。
    /// `adv` = 下部 ADV 箱（話者名札あり）、`novel` = 全画面ノベル（ToHeart 式・名札なし・スクリム）。
    /// frontmatter `dialog_style:` から流す。デフォルト値という概念は持たせず、作品ごとに明示指定する。
    /// 未指定の既存作品は壊さないため runtime 側で `adv` にフォールバックするが、それは
    /// 「正規デフォルト」ではなく未指定時の挙動。空文字は None 扱い（choice_style と同じ規約）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dialog_style: Option<String>,
    /// Raycast 描画のパレット (#1287)。frontmatter `raycast_palette:` から流す。
    /// `gb` = Game Boy 古典4色、'fc' = FC (NES) 系パレット。ピクセルアートテクスチャ
    /// （壁・空・床）のインデックスデータをどちらのパレットで描くかの選択で、絵自体は共通。
    /// 値は parser ではバリデーションせず生文字列で透過する（dialog_style と同じ流儀。
    /// runtime 側で `gb` / `fc` 以外は警告して無視し、未指定・不正値の作品は従来描画のまま）。
    /// 空文字は None 扱い（choice_style と同じ規約）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub raycast_palette: Option<String>,
    /// 質問役（主人公）の話者名 (#286)。`dialog_style: novel` の左右配置に使う per-game 設定。
    /// 名札を出さない novel スタイルで、話者がこの名前と一致したら質問役＝左、それ以外（住人）は
    /// 回答役＝右に振る。未指定なら従来配置（position トークン）のままで後方互換。
    /// frontmatter `protagonist:` から流す。空文字は None 扱い（choice_style と同じ規約）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub protagonist: Option<String>,
    /// 立ち絵の足元アンカー Y 比率 (#308)。`characterY = screenHeight * character_y_ratio`。
    /// 内部定数 `CHARACTER_Y_RATIO`（runtime 既定 1.0）と 1:1 対応する per-game 設定。
    /// 1.0 = 足が画面下端 / >1.0（例 1.05）= 足が下端より下＝靴が画面外に切れる（ToHeart 式）。
    /// 足元位置をどこに置くかはゲームごとに違うため、グローバル定数でなく作品ごとに明示指定する。
    /// 未指定の既存作品は壊さないため runtime 側で 1.0 にフォールバックする（後方互換）。
    /// dialog_style: novel/adv 非依存（両モードで同じ足元）。font_size と同じ per-game 数値設定だが
    /// 比率なので f64。空・非数値は None 扱い（runtime 既定 1.0 にフォールバック）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_y_ratio: Option<f64>,
    /// 立ち絵の目標表示高さ比率 (#360)。sprite 高さ = screenHeight * character_height_ratio。未指定は原寸。
    /// character_y_ratio(#308) と同じ per-game 数値設定で、立ち絵をゲームごとに拡大・縮小して
    /// 画面高さに対する見た目の大きさを揃えるための比率。character_y_ratio が足元位置なのに対し、
    /// こちらは表示サイズ。未指定の既存作品は原寸のままで後方互換（runtime 側でフォールバック）。
    /// dialog_style: novel/adv 非依存。比率なので f64。空・非数値は None 扱い。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_height_ratio: Option<f64>,
    /// キャラごとの立ち絵目標表示高さ比率 override (#364)。
    /// `character_height_ratio`（#360）はスクリプト単位の単一値のため、1つのスクリプトに登場する
    /// 全キャラの表示高さがテクスチャの縦pxに関わらず同一値に強制収束してしまう（身長差が潰れる）。
    /// #360 では「大半は override 不要」としてこの per-character 対応を先送りしたが、
    /// theo-hayami の10人キャストのように身長差を意図的に持たせるケースで必要になったため追加。
    /// キーはキャラクター表示名、値は character_height_ratio と同じ意味の比率。
    /// このマップに該当キャラがいなければ character_height_ratio（スクリプト単位）にフォールバックし、
    /// どちらにも該当しなければ原寸（scale=1）にフォールバックする。
    /// frontmatter `character_height_ratios: theo:0.65,hue:0.68,...` の形式（expressions= と同じ
    /// カンマ区切り key:value 書式）から流す。
    #[serde(default, skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub character_height_ratios: std::collections::HashMap<String, f64>,
    /// 立ち絵の元絵基準の一律スケール (#378)。`sprite.scale = character_scale`（uniform、幅もアスペクト比で追従）。
    /// `character_height_ratio`（#360）/`character_height_ratios`（#364）は**画面基準**で
    /// 表示高さ = 値 × screenHeight となり、元絵の縦px（texH）を割り消すため、身長差を焼き込んだ
    /// 立ち絵の身長差が潰れる。それに対し character_scale は**元絵基準**で 表示px = 値 × textureHeight。
    /// 元絵に焼き込んだ縦px差（身長差）をそのまま画面に出す。
    /// 優先順位（runtime 側）: フィット/fit(#294) → character_scale(#378) → character_height_ratios(#364)
    /// → character_height_ratio(#360) → 原寸 scale=1。両方指定なら character_scale を採用。
    /// 対象は立ち絵（show）のみ。範囲クランプ・非有限/非正の未設定扱いは runtime 側（CharacterLayer）。
    /// 空・非数値は None 扱い（後方互換）。frontmatter `character_scale:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_scale: Option<f64>,
    /// 立ち絵の新規表示・退場フェード時間（ms）。frontmatter `character_fade_ms:` から流す。
    /// 未指定なら runtime 既定 700ms（後方互換）。作品ごとに ToHeart 式のじわっとした登場へ
    /// 調整するための per-game 数値設定。空・非数値は None 扱い。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_fade_ms: Option<u32>,
    /// 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間（ms） (#684)。
    /// frontmatter `character_move_ms:` から流す。`character_fade_ms` と同系統の per-game 数値設定だが、
    /// 方向引数を指定した `[登場:]`/`[退場:]`（`enter_direction`/`exit_direction` が `Some`）にだけ効き、
    /// 従来の瞬間表示/フェードには影響しない。未指定なら runtime 既定 1400ms。空・非数値は None 扱い。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub character_move_ms: Option<u32>,
    /// 背景クロスフェード・退場（終劇）フェード時間（ms）。frontmatter `background_fade_ms:` から流す。
    /// 未指定なら runtime 既定 700ms（現行 `BACKGROUND_CROSSFADE_MS`＝後方互換）。`character_fade_ms`
    /// と対称の per-game 数値設定で、背景の表示（イン）・切り替え（クロスフェード）・退場（アウト）を
    /// 作品ごとにゆっくり／速くして余韻を調整する。空・非数値は None 扱い。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background_fade_ms: Option<u32>,
    /// イベント絵の表示・退場フェード時間（ms）。frontmatter `event_image_fade_ms:` から流す。
    /// 個別の `[イベント絵: ..., フェード=N]` / `[イベント絵終了: フェード=N]` がある場合は
    /// そちらを優先し、未指定時だけ runtime がこの値を使う。未指定なら runtime 既定 700ms。
    /// 空・非数値は None 扱い。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event_image_fade_ms: Option<u32>,
    /// イベント絵の遷移モード (#583) のプロジェクト単位デフォルト (#599)。
    /// `[イベント絵: path, 遷移=...]` の `遷移`/`transition` が明示されていないタグは、
    /// ハードコードされた `Fade` ではなくこの値をデフォルトとして使う（タグ側の明示指定は
    /// 引き続きこのデフォルトより優先する = `dialog_style`/`header` と同じ「タグ最優先」原則）。
    /// frontmatter `event_image_transition:` から流す。値は英語トークン固定 `"fade"`/`"pixelate"`
    /// （大小無視）で、不正値・未指定は既定 `Fade` にフォールバックする（`header`/`normalizeHeaderMode`
    /// と同じ後方互換パターン）。既存作品（本キー未指定）は `遷移` 未指定タグが従来どおり `Fade` に
    /// 解決されるため非回帰。Gymnasia のような `遷移=pixelate` 多用作品はこのキーを
    /// `"pixelate"` にすることで個別タグ付けを不要にできる。
    #[serde(default)]
    pub event_image_transition: EventImageTransition,
    /// 下地ベタ（ステージ最背面の全面塗り＝`bgGraphics`）の既定色（`#rrggbb`）(#409)。
    /// frontmatter `background_color:` から流す per-game 設定で、最初の背景絵がこの色から
    /// `background_fade_ms` でフェードインする（未指定なら黒 `#000000`）。シーン単位の
    /// `[背景色:]`（#273）の上書きとは別スロットで、上書きが無いときの戻り先＝地色になる。
    /// 空文字は None 扱い（＝既定の黒）。文字列としてそのまま透過させる（色解決は runtime）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background_color: Option<String>,
    /// Skip(S) ボタンを再生 UI に出すか (#310)。`true` = 出す（既定・後方互換）。
    /// `false` で Skip(S) ボタンを描画しない（読み物として既読スキップを使わせたくない作品向け）。
    /// skip-read-only ロジック（未読は解除）自体は変えない。ボタンの有無だけを制御する。
    /// frontmatter `skip_enabled:` から流す。未指定なら None（runtime で true 扱い＝後方互換）。
    /// `"true"` / `"false"` のみ受け、それ以外（空・非真偽値）は None（既定 true）にフォールバック。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skip_enabled: Option<bool>,
    /// デバッグ HUD（D ボタン）を `/play`（PlayerScreen）に出すか (#310)。
    /// `true` = 出す / 未指定・`false` = 出さない（本番非表示が既定）。
    /// `/edit`（EditorScreen）は frontmatter に関係なく常時出す（編集者用＝別経路）ため、
    /// この設定は再生専用画面の出し分けにのみ効く。
    /// frontmatter `debug_enabled:` から流す。未指定なら None（runtime で false 扱い＝本番非表示）。
    /// `"true"` / `"false"` のみ受け、それ以外は None（既定 false）にフォールバック。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub debug_enabled: Option<bool>,
    /// 話者交代 nudge（ぴょこ）を novel で発火させるか (#382)。`true` = 発火（opt-in）。
    /// `false` / 未指定で話者交代時のポーズ変化（nudgePose）を発火させない（既定オフ）。
    /// 標準は話者交代時のポーズ差し替え（#337 クロスフェード）が「今この人」の合図を担うため nudge は不要。
    /// nudge は開発中の稀な合図で、欲しい作品だけ `speaker_nudge: true` で opt-in する（theo-hayami は未指定）。
    /// #286 の nudge ロジック自体は変えない。novel かつ話者交代かつ非スキップの発火条件に AND するだけ。
    /// frontmatter `speaker_nudge:` から流す。未指定なら None（runtime で false 扱い＝nudge は opt-in）。
    /// `"true"` / `"false"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speaker_nudge: Option<bool>,
    /// オート再生を最初からONにするか (#436)。frontmatter `auto_play:` から流す。
    /// 未指定なら None（runtime で false 扱い＝手送り既定）。
    /// `"true"` / `"false"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auto_play: Option<bool>,
    /// SeekBar（シナリオスライダ）のフィル／つまみ色（`#rrggbb`）(#440)。`background_color:` と同じ
    /// 流儀で文字列を生透過し、色解決は runtime 側（未指定なら既定の水色 `#a8dadc`）。トラック背景
    /// （暗いグレー）は据え置き。theo-hayami の金色トグルにスライダを揃えるための per-game 設定で、
    /// SeekBar は全ゲーム共有部品ゆえグローバル変更せず frontmatter で作品ごとに指定する。
    /// 空文字は None 扱い（＝既定色）。frontmatter `seekbar_color:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seekbar_color: Option<String>,
    /// name-name 内部の全画面トグル（右上の三角）を表示するか。frontmatter `fullscreen_toggle:` から流す。
    /// `false` のみ非表示、未指定・`true`・不正値は None/表示（従来どおり）。埋め込み先サイトが外側に
    /// 同種のトグルを持つとき二重表示になるのを避ける用途。`fullscreen_toggle_color` とは直交（色だけ指定しても
    /// 表示状態は変わらず、表示/非表示だけで他の UI 色は変わらない）。Novel モードのみ適用。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fullscreen_toggle: Option<bool>,
    /// 全画面トグル三角の塗り色（`#rrggbb`）。frontmatter `fullscreen_toggle_color:` から流す。
    /// `seekbar_color` と同じく文字列を生透過し、色解決は runtime 側（未指定・不正値は既定の金 `#b8934f`）。
    /// 空文字は None 扱い。`fullscreen_toggle`（表示/非表示）とは直交。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fullscreen_toggle_color: Option<String>,
    /// 画面比率に応じて画像/テキストを左右・上下に分割配置する split_layout モード (#442)。
    /// `true` = 横長ではキャラ画像を左半分・テキストウィンドウを右半分、縦長では画像を上半分・
    /// テキストを下半分に固定配置する（Gymnasia 向け）。既存の `dialog_style`（adv/novel、
    /// テキスト送りの挙動）とは独立の軸で、両者は併用できる。
    /// 未指定・`false` は従来どおり（画像全面 + テキストオーバーレイ、後方互換）。
    /// `"true"` / `"false"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
    /// frontmatter `split_layout:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub split_layout: Option<bool>,
    /// 文単位の厳密改頁 (#448)。`true` = ADV/novel どちらの `dialog_style` でも 1 ページ＝厳密に 1 文
    /// に固定する。novel は既存の `paginateSentencesByLines` オーバーフロー安全策（1 文だけで
    /// `maxLinesPerPage` を超える場合はその文単独で 1 ページ＝文途中改頁を避ける）はそのまま維持し、
    /// その上に「1 ページに詰め込める文の上限を常に 1 文に固定する」制約を重ねるだけ（自動改ページ
    /// 自体は常時 ON・オフ不可）。adv は現行の「Markdown 行単位で `text[]` を 1 ページとする」動作を
    /// やめ、Dialog/Narration の `text[]` を連結して `splitIntoSentences` で分割し、1 文＝1 ページにする。
    /// `dialog_style`（adv/novel の送り挙動）とは独立の軸で、両者と併用できる。
    /// 未指定・`false` は従来どおり（後方互換）。`"true"` / `"false"` のみ受け、それ以外（空・非真偽値）
    /// は None（既定 false）にフォールバック。frontmatter `sentence_per_page:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sentence_per_page: Option<bool>,
    /// テクスチャの拡大縮小フィルタを nearest-neighbor（ドット絵向け）にするか (#466)。
    /// `true` = イベント絵・立ち絵（EventImageLayer / CharacterLayer が読み込む全テクスチャ）を
    /// `texture.source.scaleMode = 'nearest'` で拡大表示し、ブロック状のドットを保つ
    /// （Gymnasia の 128x128 ドット絵イベント絵向け）。未指定・`false` は従来どおり
    /// `'linear'`（滑らか、theo-hayami 等の塗り絵向け・後方互換）。
    /// `"true"` / `"false"` のみ受け、それ以外（空・非真偽値）は None（既定 false）にフォールバック。
    /// frontmatter `pixel_art:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pixel_art: Option<bool>,
    /// standalone 再生（埋め込みでない `/play/...` 直接オープン）時のプレイヤーヘッダ（戻る＋タイトル）
    /// の出し方 (#519)。`"visible"`（既定・後方互換＝ヘッダを出す）/ `"hidden"`（完全非表示。戻る手段が
    /// 無くなる想定なので原稿作者の判断に委ねる）/ `"collapsed"`（折りたたみ。普段は隠れているが
    /// タップ等の操作で一時的に展開できる）の3択。iframe 埋め込み判定（`isEmbedded()`、#392）とは
    /// **独立の軸**——埋め込み時は本設定に関係なく従来どおりヘッダを出さない。standalone でも
    /// 戻られたくない作品（せおはやみ等の delivery ショーケースを埋め込み以外の経路で見せる場合）向け。
    /// 値は parser でバリデーションせず生文字列で透過する（`dialog_style` / `choice_style` と同じ流儀）。
    /// 未知値・空文字は None 扱いとし、runtime 側で `"visible"` にフォールバックする（後方互換）。
    /// frontmatter `header:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<String>,
    /// フルキャンバス画像表示モード (#530)。`true` = テキストウィンドウ（DialogBox/ChoiceOverlay）を
    /// 完全に隠し、イベント絵をアスペクト比を保ったままキャンバス全幅で contain 表示する
    /// （cover-fit のクロップはしない）。画像の高さが画面の表示可能高さを超える場合は追加の縮小を
    /// せず縦スクロールで見せる（`split_layout` の左右/上下 50/50 固定・`EventImage.back = Hide`
    /// の背景/立ち絵のみ隠す、とは別軸のレイアウトモード）。TUI版の `logo_image` スプラッシュ
    /// （`tui/src/config.rs` `SplashConfig`）と同じ用途を GUI 側で担う。
    /// 未指定・`false` は従来どおり（後方互換）。`"true"` / `"false"` のみ受け、それ以外
    /// （空・非真偽値）は None（既定 false）にフォールバック。frontmatter `fullscreen_image:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fullscreen_image: Option<bool>,
    /// テロップ帯の予約 (#674)。**重なり回避は動的にしない**（kako-jun 2026-09-07 方針:
    /// 「1段ずらす等の小細工をするくらいなら、最終行に本文がいかないようにしてもいい」）。
    /// `true` のとき、`dialog_style: novel` の本文領域の下端をテロップ帯1段ぶん
    /// （`computeTelopBandHeight(font_size)`、文字サイズ×0.7×行間1.4＋余白）上げ、改頁計算も
    /// その縮小後の領域で行う。`位置=右上|左上` のテロップのみを使う作品は予約不要（`false` のまま）。
    /// `false`（既定）の作品では、テロップは本文の上に半透明で重なる（それで構わない作品向け）。
    /// 未指定・非真偽値は None（既定 false 相当、後方互換）。frontmatter `telop_reserve:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub telop_reserve: Option<bool>,
    /// RPG 戦闘画面のレイアウト (#736)。`"front"`（既定・後方互換＝Undertale 風の正面配置）/
    /// `"side"`（FF 系サイドビュー＝敵群が左・味方パーティが右・下にコマンドと HP パネル）の2択。
    /// 値は parser でバリデーションせず生文字列で透過する（`dialog_style` / `header` と同じ流儀）。
    /// 未知値・空文字は None 扱いとし、runtime 側で `"front"` にフォールバックする（後方互換）。
    /// frontmatter `battle_layout:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_layout: Option<String>,
    /// RPG 戦闘画面の背景画像パス (#736)。assets 相対パスを生文字列で透過する。
    /// 未指定・空文字は None（従来どおりフィールドを半透明黒で暗くして残す、後方互換）。
    /// frontmatter `battle_background:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_background: Option<String>,
    /// RPG 戦闘スプライトの表示スタイル (#737)。`"none"`（既定・後方互換＝素材そのまま）/ `"acrylic"`
    /// （アクリルスタンド風の後処理）の2択。値は parser でバリデーションせず生文字列で透過する
    /// （`battle_layout` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `"none"` に
    /// フォールバックする。GUI 専用（TUI は読まない）。frontmatter `sprite_style:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sprite_style: Option<String>,
    /// アクスタ（`sprite_style: acrylic`）の台座の丸の、奥側の縁の見せ方 (#1187)。`"same"`（既定・手前と同じ濃さ＝従来どおり）/
    /// `"thin"`（奥側を薄い線にして、透明な台座の向こう側が透けて見える表現にする）の2択。値は生文字列で透過し、runtime 側で
    /// 不正値を `same` にする。`sprite_style` とは直交（アクスタの有無はそちら、本キーは台座の縁だけ）。GUI 専用。frontmatter `sprite_style_base_back_edge:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sprite_style_base_back_edge: Option<String>,
    /// RPG 戦闘画面のウィンドウ配色テーマ (#744)。`"dark"`（既定・後方互換＝現行の半透明黒）/ `"ff-blue"`
    /// （FF 風の青い帯状グラデーション＋白文字に黒い影）の2択。値は parser でバリデーションせず生文字列で
    /// 透過する（`sprite_style` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `"dark"` に
    /// フォールバックする。GUI 専用（TUI は読まない）。frontmatter `window_style:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window_style: Option<String>,
    /// RPG 戦闘背景の彩度・明度を表示時のフィルタで落とすか (#753)。`"on"`（既定）/ `"off"` の2択。
    /// 値は parser でバリデーションせず生文字列で透過する（`window_style` と同じ流儀）。未知値・空文字は
    /// None 扱いとし、runtime 側で `"on"` にフォールバックする。GUI 専用（TUI は読まない）。
    /// frontmatter `battle_background_tone:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_background_tone: Option<String>,
    /// RPG 戦闘背景の被写界深度（DoF）風の手前ぼかし (#753)。`"on"` / `"off"`（既定）の2択。
    /// 値は parser でバリデーションせず生文字列で透過する（`battle_background_tone` と同じ流儀）。未知値・空文字は
    /// None 扱いとし、runtime 側で `"off"` にフォールバックする。GUI 専用（TUI は読まない）。
    /// frontmatter `battle_background_dof:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_background_dof: Option<String>,
    /// RPG 戦闘ログ（メッセージ）の 1 文字ずつ表示 (#755)。`"on"` / `"off"`（既定）の2択。
    /// 値は parser でバリデーションせず生文字列で透過する（`battle_background_dof` と同じ流儀）。未知値・空文字は
    /// None 扱いとし、runtime 側で `"off"` にフォールバックする。GUI 専用（TUI は読まない）。
    /// frontmatter `battle_log_typewriter:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_log_typewriter: Option<String>,
    /// RPG 戦闘の演出方式 (#745)。`"dq"`（既定・現行の見た目と挙動）/ `"ff"`（FF 式: 攻撃モーション・ダメージ数字の
    /// ポップアップ・技名だけの中央寄せメッセージ窓）。値は parser でバリデーションせず生文字列で透過する
    /// （`battle_log_typewriter` と同じ流儀）。未知値・空文字は None 扱いとし、runtime 側で `"dq"` にフォールバックする。
    /// GUI 専用（TUI は読まない）。frontmatter `battle_presentation:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_presentation: Option<String>,
    /// RPG 戦闘画面の地平線の高さ (#747)。画面高さに対する比（0.0〜1.0 の数値文字列。例 `"0.3"`）。
    /// 値は parser でバリデーションせず生文字列で透過する。数値でない・範囲外は runtime 側で扱う。
    /// `battle_perspective` が 0 超のときだけ効く。GUI 専用（TUI は読まない）。frontmatter `battle_horizon:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_horizon: Option<String>,
    /// RPG 戦闘画面の遠近の強さ (#747)。0.0（既定・平面）〜1.0 の数値文字列。0 超で奥行き（行ごとの縮尺）が有効になる。
    /// 値は parser でバリデーションせず生文字列で透過する。GUI 専用。frontmatter `battle_perspective:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_perspective: Option<String>,
    /// RPG 戦闘画面の前景レイヤー画像パス (#747)。スプライトより手前（パネルより奥）に描く。
    /// GUI 専用。frontmatter `battle_foreground:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_foreground: Option<String>,
    /// RPG 戦闘の ATB 方式（FF5 風）の有効化 (#205)。`"on"` / `"off"`（既定）の2択。`on` のとき味方・敵ともゲージが
    /// AGI に比例して溜まり、満タンの順に行動する（未指定・`off` は従来ターン制）。
    /// 値は parser でバリデーションせず生文字列で透過する（`battle_log_typewriter` と同じ流儀）。GUI 専用（TUI は読まない）。
    /// frontmatter `battle_atb:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_atb: Option<String>,
    /// RPG 戦闘の ATB の進行方式 (#205)。`"wait"`（既定・コマンド選択中は時間停止）/ `"active"`（止めない）。
    /// `battle_atb: on` のときだけ効く。値は生文字列で透過し、不正値・未指定は runtime 側で `"wait"` にフォールバックする。
    /// GUI 専用。frontmatter `battle_atb_mode:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_atb_mode: Option<String>,
    /// RPG 戦闘のコマンド窓の配置 (#204)。`"grid"`（既定・2x2）/ `"cross"`（FF6 の「短縮」風の十字）。
    /// 値は生文字列で透過し、不正値・未指定は runtime 側で `"grid"` にフォールバックする。GUI 専用。
    /// frontmatter `battle_command_layout:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_command_layout: Option<String>,
    /// RPG 戦闘のコマンド表示名の上書き (#204)。`attack=斬る, spell=魔石` のように `id=表示名` をカンマ区切りで並べる
    /// （id は attack / spell / item / escape。部分指定可）。値は生文字列で透過し、runtime 側で解釈する。GUI 専用。
    /// frontmatter `battle_command_labels:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_command_labels: Option<String>,
    /// RPG 戦闘のコマンドの構成と順序 (#873)。`skill, spell, item, escape` のように id をカンマ区切りで並べる
    /// （id は attack / skill / spell / item / escape。未指定は既定の attack, spell, item, escape）。
    /// 値は生文字列で透過し、runtime 側で解釈する。GUI 専用。frontmatter `battle_commands:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_commands: Option<String>,
    /// RPG 戦闘の開始・終了の画面遷移 (#830)。`"none"`（既定・現行の挙動）/ `"ff"`（開始=操作キャラ付近を2段でズームして暗転、
    /// 終了=黒を経由してフェードで戻る）/ `"ff-mosaic"`（`ff` に暗さ連動のモザイクを足す）。値は parser でバリデーションせず生文字列で透過し、runtime 側で未知値・空文字は
    /// `"none"` にフォールバックする。GUI 専用（TUI は読まない）。frontmatter `battle_transition:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_transition: Option<String>,
    /// RPG 戦闘モーションの時間・距離のプリセット (#956)。`"default"`（現行）/ `"snappy"`（キビキビ）。値は parser でバリデーションせず
    /// 生文字列で透過し、runtime 側で未知値・空文字は警告して `"default"` にフォールバックする。`battle_presentation: ff` のときだけ効く。
    /// GUI 専用（TUI は読まない）。frontmatter `battle_motion:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_motion: Option<String>,
    /// RPG 戦闘の敵名ウィンドウ (#954)。`"window"` のとき、FF 風戦闘（`battle_layout: side` + `battle_presentation: ff`）で
    /// コマンド窓の右隣に敵名の窓を出す。未指定・空は None（無効）。値は parser でバリデーションせず生文字列で透過し、
    /// runtime 側で未知値は警告して無効にする。GUI 専用（TUI は読まない）。frontmatter `battle_enemy_list:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_list: Option<String>,
    /// フィールドの感情吹き出しの設定 JSON のパス (#943)。assets 相対パスを生文字列で透過する（`battle_background` と
    /// 同じ流儀）。読み込み・検証は frontend（一枚絵フィールドの `emotions` と同じ検証。不正は警告して無視）。
    /// 未指定・空は None（従来どおり吹き出しなし）。GUI 専用（TUI は読まない）。frontmatter `field_emotions:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field_emotions: Option<String>,
    /// 戦闘のエフェクト重ね (#936) の設定 JSON のパス (#941)。assets 相対パスを生文字列で透過する（`field_emotions` と
    /// 同じ流儀）。読み込み・検証は frontend（`parseBattleEffects`。不正は警告して無視）。
    /// 未指定・空は None（従来どおりエフェクトなし）。GUI 専用（TUI は読まない）。frontmatter `battle_effects:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_effects: Option<String>,
    /// RPG 戦闘（`battle_layout: side`）の敵の見えないグリッド (#839)。`列数x行数`（例 `6x2`、半角 x / × 可）。
    /// 値は parser でバリデーションせず生文字列で透過し、runtime 側（`normalizeEnemyGrid`）で列 1〜12・行 1〜4 に丸める。
    /// 不正値・未指定は無効＝従来の配置。GUI 専用（TUI は読まない）。frontmatter `battle_enemy_grid:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_grid: Option<String>,
    /// 敵の絵とメッセージ窓の重なり許容量 (#838 / #839)。0〜0.5 の数値文字列（既定 0.25）。
    /// 値は生文字列で透過し、runtime 側で丸める（不正は既定）。GUI 専用。frontmatter `battle_enemy_window_overlap:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_window_overlap: Option<String>,
    /// フィールドメニューでどうぐ・まほうを使って成功したときの文 (#1185)。`on`（既定）/ `off`（文を出さず HP の数字などの変化だけで見せる）。
    /// 値は生文字列で透過し、runtime 側で不正値を警告して on にする。失敗の文（MP 不足など）は対象外。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_use_message:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field_menu_use_message: Option<String>,
    /// フィールドメニューのステータス画面の配置 (#1191)。`line`（既定・従来の 1 列）/ `ff`（FF5・FF6 風に領域へ分けて並べる）。
    /// 値は生文字列で透過し、runtime 側で不正値を警告して line にする。他のキーとは結合しない。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_status_layout:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field_menu_status_layout: Option<String>,
    /// フィールドメニューの経験値の表示 (#1186)。`off`（既定・従来）/ `on`（左のパーティ枠の各キャラに「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」を出す）。
    /// 値は生文字列で透過し、runtime 側で不正値を警告して off にする。経験値表（`経験値表:`）を持たないキャラには出さない。他のキーとは結合しない。GUI 専用（一枚絵フィールド）。frontmatter `field_menu_exp:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field_menu_exp: Option<String>,
    /// 敵グリッドの縦位置 (#1178)。`center`（領域の縦中央）/ `bottom`（下端そろえ・既定）。
    /// 値は生文字列で透過し、runtime 側（`normalizeEnemyGridAlign`）で不正値を警告して bottom にする。GUI 専用。frontmatter `battle_enemy_grid_align:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_grid_align: Option<String>,
    /// 敵グリッドの水平の広がり (#1178)。`normal`（既定）/ `wide`。値は生文字列で透過し、runtime 側（`normalizeEnemyGridExtent`）で不正値を警告して normal にする。GUI 専用。
    /// frontmatter `battle_enemy_grid_extent:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_grid_extent: Option<String>,
    /// 足元が下のパネルに隠れてよい量 (#1178)。0〜0.5 の数値（各敵の枠の高さに対する比）。値は生文字列で透過し、runtime 側で丸める（不正は 0＝従来）。GUI 専用。
    /// frontmatter `battle_enemy_window_overlap_bottom:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_enemy_window_overlap_bottom: Option<String>,
    /// 味方の斜め一列の並び (#1178)。`default`（既定）/ `tall`。値は生文字列で透過し、runtime 側（`normalizePartyLayout`）で不正値を警告して default にする。GUI 専用。
    /// frontmatter `battle_party_layout:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_party_layout: Option<String>,
    /// 戦闘の窓で入り切らない文字の扱い (#1183)。`ellipsis`（既定・末尾を「…」で省略）/ `scroll`（窓の幅でクリップしてゆっくり横スクロール）。
    /// 値は生文字列で透過し、runtime 側（`normalizeBattleTextOverflow`）で不正値を警告して ellipsis にする。GUI 専用。frontmatter `battle_text_overflow:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_text_overflow: Option<String>,
    /// 内部トレースログ (#1197)。`on`（端末の中だけに直近の出来事を記録する）/ `off`（既定・何も記録しない）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
    /// frontmatter `trace:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trace: Option<String>,
    /// ATB で満タンの味方が複数いるとき、味方のタップで入力キャラを切り替える (#1195)。`off`（既定・従来）/ `on`。
    /// 値は生文字列で透過し、runtime 側（`normalizeBattleAtbSwitch`）で `on` 以外を `off` にする。ターン制（ATB でない戦闘）では何もしない。GUI 専用。frontmatter `battle_atb_switch:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_atb_switch: Option<String>,
    /// 戦闘の対象選択・番の印の出し方 (#1189)。`off`（既定・従来）/ `ff`（FF 式: 対象は手のカーソルだけで指し〔手は敵の左から右向き〕、敵名窓の対象の行は明るい帯で強調して手は出さない。番は頭上の ▼ と名前の左の ▶ で示し、▷ は出さない。side のみ）。
    /// 値は生文字列で透過し、runtime 側（`normalizeBattleTargetCursor`）で不正値を警告して `off` にする。GUI 専用。frontmatter `battle_target_cursor:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_target_cursor: Option<String>,
    /// 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。0〜1 の数値の生文字列（HP 割合がこの値**未満**のとき待機姿を weak にする）。未指定は出さない（従来）。
    /// 値は生文字列で透過し、runtime 側（`normalizeWeakThreshold`）で検証する。GUI 専用。frontmatter `battle_weak_threshold:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub battle_weak_threshold: Option<String>,
    /// 一枚絵フィールドの会話窓の文字サイズ (#1184)。`normal`（既定＝従来）/ `battle`（戦闘のメッセージ窓と同じ大きさ）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
    /// frontmatter `dialog_font_size:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dialog_font_size: Option<String>,
    /// 一枚絵フィールドの会話窓（`window_style` を書いた作品の窓）の高さ (#1184)。画面高さに対する比（上限 0.6・下限は文字サイズで決まる）（既定 0.28＝従来）。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
    /// frontmatter `dialog_window_height:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dialog_window_height: Option<String>,
    /// 一枚絵フィールドの会話窓（`window_style` を書いた作品の窓）の話者名の見せ方 (#1184)。`inline`（既定＝従来）/ `large` / `plate`。値は生文字列で透過し、runtime 側で検証する。GUI 専用。
    /// frontmatter `dialog_name_style:` から流す。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dialog_name_style: Option<String>,
    pub chapters: Vec<Chapter>,
}

fn default_aspect_ratio() -> String {
    "16:9".to_string()
}

/// `Event::Telop::seconds` の既定値 (#674)。
fn default_telop_seconds() -> u32 {
    4
}

fn default_shake_intensity() -> u32 {
    10
}

fn default_effect_duration() -> u32 {
    500
}

fn default_flash_color() -> String {
    "#ffffff".to_string()
}

fn default_flash_alpha() -> f32 {
    0.8
}

fn default_fade_target() -> String {
    "all".to_string()
}

fn default_fade_color() -> String {
    "#000000".to_string()
}

fn default_fade_to_alpha() -> f32 {
    1.0
}

/// `Event::Flash::strobe` の既定値 (#693)。1 回=後方互換の単発フラッシュ。
fn default_flash_strobe() -> u32 {
    1
}

/// `Event::Spotlight::radius` の既定値 (#693)。画面幅比 0.2（Markdown 構文例と同じ値）。
fn default_spotlight_radius() -> f32 {
    0.2
}
