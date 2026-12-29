export interface Viewport {
  x: number // パン位置 X
  y: number // パン位置 Y
  zoom: number // ズームレベル (0.1 ~ 5.0)
}

export type Mode = 'edit' | 'play'

// --- name-name Event model (synced with parser/src/models.rs) ---

export type BgmAction = 'Play' | 'Stop'
export type BlackoutAction = 'On' | 'Off'
/** カメラモード (#681)。既定は 'Novel'（正投影、奥行きによる縮小なし、既存描画と完全一致）。
 *  'Theater' は透視投影（奥行きに応じて縮小）を適用する演劇/漫才向けカメラ。
 *  `dialog_style`/`split_layout` と同じ独立の per-scene 設定軸（docs/architecture.md
 *  「シアターモード構想」）。実際の depth 値付与・縮小描画配線は別 Issue（#683）。 */
export type CameraMode = 'Novel' | 'Theater'
/** シアターモードのカメラの向き (#681)。既定は 'Audience'（客席視点）。'Stage' は逆転
 *  （演者の背中越しに客席が見える構図）。`CameraMode` が 'Novel' のときは意味を持たない。 */
export type CameraOrientation = 'Audience' | 'Stage'
/** 舞台方向（上手/下手） (#684)。入場・退場モーションの向き。客席から見て舞台向かって右側が
 *  「上手」(Kamite)、左側が「下手」(Shimote)。画面座標では 上手=画面右端の外側 /
 *  下手=画面左端の外側（`computeStageMotionOffset`（`game/novelLayout.ts`）が解釈する）。
 *  `[登場: 名前, 上手から]` / `[退場: 名前, 下手へ]` から流れる。 */
export type StageDirection = 'Kamite' | 'Shimote'
/** シアターモードのカメラ仰角 (#682)。既定は水平（null/undefined）。'LookUp' は見上げ
 *  （斜め下から見上げるアングル、力強さ・迫力）、'LookDown' は見下ろし（斜め上から見下ろす
 *  アングル、俯瞰・儚さ）。`向き`（客席/舞台）とは独立した第2軸。`CameraMode` が 'Novel'
 *  のときは意味を持たない。 */
export type CameraElevation = 'LookUp' | 'LookDown'
/** シアターモードのカメラズーム (#702)。`[カメラ: シアター, ズーム: キャラ名, 強さ: 1.5]` の settled state。
 *  `target` はズーム先のキャラ名、`strength` は拡大倍率（null = ランタイム既定倍率）。
 *  全景（ズームなし）は状態としては `null` で表す。`向き`・`仰角` とは独立した第3軸。 */
export interface CameraZoom {
  target: string
  strength: number | null
}
/** イベント絵の背面（背景・立ち絵）扱い (#351)。既定は 'Hide' */
export type EventImageBack = 'Hide' | 'Keep'
/** イベント絵の遷移モード (#583)。既定は 'Fade'（既存の透明度フェード、非回帰）。
 *  'Pixelate' はドットが段階的に荒くなる→切り替わる→段階的に細かく戻る。 */
export type EventImageTransition = 'Fade' | 'Pixelate'
/** 天候演出の種類 (#706)。`[天候: 雨|雪|桜]`。 */
export type WeatherKind = 'Rain' | 'Snow' | 'Sakura'
/** テロップ表示位置 (#674)。既定は 'BottomRight'（画面右下）。 */
export type TelopPosition = 'TopLeft' | 'TopRight' | 'BottomRight' | 'BottomLeft'

/**
 * フラッシュのエリア限定矩形 (#693)。画面全体を基準にした 0.0〜1.0 の比率
 * （x/y は左上原点、w/h は幅・高さ）。parser/src/models.rs::FlashArea と同形。
 * 実 px への変換は `computeFlashAreaRect`（frontend/src/game/screenEffects.ts）。
 */
export interface FlashArea {
  x: number
  y: number
  w: number
  h: number
}

/**
 * イベント絵のアンビエント演出フラグ (#582)。Gymnasia の「暗闇+オレンジ色のろうそく光+
 * ゆらぎ+ビネット」ルックを画像単位でオンにする。既定は全て false（画面全体への一律適用
 * ではなく画像ごとの明示オプトイン）。GUI（PixiJS フィルタチェーン）・TUI（RGBA ピクセル
 * 変換）の両ランタイムが同じ4フラグを解釈する。parser/src/models.rs::AmbientEffects と同形。
 */
export interface AmbientEffects {
  /** ゆらぎ。pixi.js core DisplacementFilter で画面全体に常時微妙な歪みをかける */
  wobble: boolean
  /** ビネット。周辺部の光量を落とす */
  vignette: boolean
  /** グロー/ブルーム。自身を blur して overlay 合成し、べた塗りをグラデーションに見せる（#316） */
  glow: boolean
  /** ろうそく光の数コマ揺れ。光量・影・グローを数コマ単位でゆらす */
  candle: boolean
}

export interface ChoiceOption {
  text: string
  jump: string
  /** 条件付きロック (#591)。未定義 = 常に選択可能（既存動作）。指定時は、そのフラグ名が
   *  真になるまでロック（表示はされるが選択不可）になる。真偽判定は checkFlag と同じ規則。
   *  parser/pkg の生成型（Tsify）に合わせて `string | undefined`（`null` は使わない）。 */
  condition?: string
  /** 完了(クリア済み)視覚状態 (#594、#596でキーワードを`完了`に改名)。`condition`
   *  （ロック）とは独立したフィールドで、同じオプションに両方指定できる。未定義 =
   *  完了しない（既存動作）。指定時は、そのフラグ名が真になると選択は可能なまま見た目
   *  だけ暗くなる。真偽判定は checkFlag と同じ規則。ロック中はロックの見た目が優先
   *  される（両方真になる想定は通常運用では無いが、防御的にロックを優先する）。 */
  cleared?: string
}

export type FlagValue = { Bool: boolean } | { String: string } | { Number: number }

export type Direction = 'Up' | 'Down' | 'Left' | 'Right'

export interface RpgMapData {
  width: number
  height: number
  tile_size: number
  tiles: number[][]
  /** タイル座標 [y][x] ごとの壁高さ。未指定なら null（Issue #90） */
  wall_heights?: number[][] | null
  /** タイル座標 [y][x] ごとの床高さ。未指定なら null（Issue #90） */
  floor_heights?: number[][] | null
  /** タイル座標 [y][x] ごとの天井高さ。未指定なら null（Issue #90） */
  ceiling_heights?: number[][] | null
  /** 確率エンカウントの分母（DQ4 式、`Math.random() < 1/N`）。0 = 街・室内 (#172) */
  encounter_rate?: number | null
  /** エンカウント抽選の敵グループ候補。各要素は monster_id か `+` 連結 (#172) */
  encounter_groups?: string[] | null
}

/**
 * NPC データ（parser / WASM 経由のスキーマ）。
 *
 * UI / runtime 側は `frontend/src/types/rpg.ts` の `UiNpcData` に変換される。
 * 主な差分は `message` の表現（parser は行配列、UI は 1 文字列）と portrait など。
 * フィールドを追加するときは parser 側 (`NpcData`) と UI 側 (`UiNpcData`) と
 * 変換層 (`rpgProjectFromDoc` / `applyRpgProjectToDoc`) の 3 箇所を必ず揃える (#103)。
 */
export interface NpcData {
  id: string
  name: string
  x: number
  y: number
  color: number
  message: string[]
  /** スプライトシートへの相対パス。未指定なら色付き四角で描画される */
  sprite?: string
  /** 一枚絵フィールドでの表示の高さ(px)。`高さ=96` (#1100) */
  height?: number
  /** 歩行絵(4 方向 × 3 コマ)の名前の規則 1 語。`絵=kid` (#1106)。`kid-walk-<up|down|left|right>-<1|2|3>.webp` の 12 枚を指す */
  walk_sprites?: string
  /** 歩行アニメのフレーム数（方向あたり）。未指定ならレンダラーのデフォルト（2） */
  frames?: number
  /** NPC が向いている方向。未指定ならレンダラーのデフォルト（Down） */
  direction?: Direction
  /**
   * 会話ダイアログに表示する顔画像（portrait）への相対パス。
   * Issue #73 Phase 1 で追加。未指定なら DialogBox に顔枠は出ず従来どおりの表示。
   * 動的表情切替は Phase 2 (#101) で別途対応。
   */
  portrait?: string
  /**
   * 表情差分マップ（#101 Phase 2）。
   * キーは表情名、値は portrait 画像パス。
   * WASM 側は `Map<string, string>` だが JSON ラウンドトリップで `Record` として扱う。
   */
  expressions?: Record<string, string>
  /** 「はなす」時に再生するイベント名 (#187)。指定時は message の代わりにこのイベントを再生する。 */
  scene?: string
}

/** モンスター定義 (#174)。`[モンスター <id>] ... [/モンスター]` ブロックでパースされる */
export interface MonsterDef {
  id: string
  name: string
  /** 体力。未指定時のデフォルトは 1（即死扱いを避けるための最低値、#174 設計判断） */
  hp: number
  /** マナ。`#[serde(default)]` 由来で optional（未指定 = 0 扱い、parser/pkg の d.ts と整合） */
  mp?: number
  atk: number
  def: number
  agi: number
  exp: number
  gold: number
  sprite?: string
  /** 戦闘ポーズ別スプライト (#745)。キー idle / ready / step / slash / hurt / down / victory / weak（部分指定可。weak は瀕死の待機姿 #1194）、値は画像パス。生で透過し、解釈は `normalizePoses` */
  poses?: Record<string, string>
  /** 専用関数 ID。指定時はランタイム実装に委譲（汎用 + 専用 builtin の二層設計、#176） */
  builtin?: string
  /** 敵の行動ルール (#835)。`行動:` の値を書いた順の生文字列で透過し、解釈は `enemyAi.ts`。無ければ通常攻撃だけ */
  actions?: string[]
  /** 敵の反撃ルール (#837)。`反撃:` の値を書いた順の生文字列で透過し、解釈は `enemyAi.ts`。無ければ反撃しない */
  counters?: string[]
  /** 敵の死亡時の行動 (#837)。`死亡時:` の値（最初の 1 行）の生文字列。解釈は `enemyAi.ts`。無ければ何もしない */
  onDeath?: string
  /** 敵のサイズ区分 (#839)。`サイズ:` の値（占有するセルの 幅x高さ）。parser が丸め済み（不正は警告して未指定＝1x1）。無ければ 1x1。`battle_enemy_grid` が有効なときだけ描画に効く */
  size?: { w: number; h: number }
  /** 敵の表示倍率 (#839)。`倍率:` の値（parser が 0.25〜1 に丸め済み。不正は警告して未指定＝1）。占有領域の中で絵を縮める比 */
  scale?: number
  /** 敵のレベル (#898)。`レベル: N`（別名 `level` / `Lv`。parser が 1〜99 に丸め済み。不正は警告して未指定）。無ければレベル無し。レベル条件の即死（`damage_full レベル倍数=N`）と調整（`level +N|-N|=N`）が使う */
  level?: number
  /** 属性相性 (#872)。`弱点:` / `半減:` / `無効:` / `吸収:` の属性 id（parser が小文字・半角に正規化済み。優先順位 吸収 > 無効 > 半減 > 弱点で重複排除済み）。4 欄とも空なら無い。解釈・倍率は `game/affinity.ts` */
  affinity?: { weak?: string[]; halve?: string[]; nullify?: string[]; absorb?: string[] }
  /** 戦利品の宣言 (#831)。`ドロップ:` `ぬすむ:` `ぬすむレア:` `ぬすむ回数:` のどれかを書いたときだけある。生文字列で透過し、解釈は `game/loot.ts` */
  loot?: MonsterLoot
}

/** 敵の戦利品の宣言 (#831)。各欄は値部分を書いた順の生文字列（1 行 = `<アイテムid> [確率=P] [個数=N]`）。解釈・不正行の無視は `game/loot.ts` の `parseLootSpec` */
export interface MonsterLoot {
  /** ドロップ。1 行 = 1 つの独立した抽選（勝利時） */
  drops?: string[]
  /** ぬすむの通常枠。先頭の行から順に判定する */
  steal?: string[]
  /** ぬすむのレア枠 */
  stealRare?: string[]
  /** 盗める回数（`2` / `無限`。最初の 1 行の生文字列）。無ければ 1 回 */
  stealLimit?: string
}

/** アイテム定義 (#174) */
export interface ItemDef {
  id: string
  name: string
  /** 種別（"回復" / "攻撃" / "武器" / "盾" / "鎧" / "兜" / "鍵" / "その他" 等） */
  kind: string
  price?: number
  /** 宣言的効果 DSL（"heal 30" 等）。`builtin` と排他 */
  effect?: string
  builtin?: string
  /** 装備している間だけ能力値に足す分 (#207。`装備時:` `atk+5, def+2`)。魔石の `equipBonus` と同じ書式・同じ解釈（`game/magicite.ts`） */
  equipBonus?: string
  /** 装備できる味方の id (#207)。省略は誰でも */
  equippableBy?: string[]
  /** 装備品が持つ属性防御 (#207。parser が小文字・半角に正規化・重複排除済み。最大 2 つ)。耐性の層に積まれる（魔石と合わせて 1 人 2 つまで）。通常攻撃の属性にはならない */
  elements?: string[]
  /** 装備すると「わざ」に現れる `[特技 id]` の id (#207。`わざ:` の行を書いた順)。特技マスターへの解決は runtime */
  abilities?: string[]
  /** 初期所持数 (#1111。`初期所持:` 0 以上の整数)。書かなければ無し */
  count?: number
  /** 説明文 (#1111。`説明:`) */
  description?: string
  /** 区分 (#1111。`区分:`)。生文字列で透過し、未知の値の扱いはフロント側 */
  category?: string
  /** フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は無し */
  fieldUse?: boolean
  /** 大切なものか (#1111。`大切: はい|いいえ`)。書かなければ無し、読めない値は false */
  key?: boolean
  /** 売り物の区分 (#1115。`売り物: 刀|防具`)。`gearShop.entries[].kind` の行き先。書かない・読めない値は無し */
  shopKind?: 'blade' | 'armor'
  /** 売り物の持ち主の人物 id (#1115。`持ち主:`) */
  owner?: string
  /** 刀の 1 本目の値段・円 (#1115。`基準額:` 0 以上の整数)。定義側の数値 */
  basePrice?: number
  /** 購入解禁のフラグ名 (#1115。`解禁:`) */
  unlockFlag?: string
  /** 一覧に出す画像のパス (#1115。`画像:` 空白と `]` を含まない 1 語) */
  image?: string
  /** 解禁前に出す文 (#1115。`解禁前の文:`) */
  lockedMessage?: string
}

/** パーティメンバー定義 (#175) */
export interface PartyMemberDef {
  id: string
  name: string
  sprite?: string
  /** 戦闘ポーズ別スプライト (#745)。`MonsterDef.poses` と同じ。生で透過し、解釈は `normalizePoses` */
  poses?: Record<string, string>
  /** 戦闘の隊列 (#747)。`'front'`（既定）/ `'back'`（後衛）。生文字列で透過し、解釈は `normalizeBattleRow` */
  row?: string
  /** 初期レベル（既定 1） */
  level?: number
  hp: number
  /** マナ。`#[serde(default)]` 由来で optional（未指定 = 0 扱い） */
  mp?: number
  atk: number
  def: number
  agi: number
  /** レベルアップで習得する呪文。Phase 1 ではデータとして保持するだけ */
  learns?: PartyLearns[]
  /** 戦闘コマンド「わざ」の候補 (#873)。`[特技 id]` の id（`わざ:` の行を書いた順）。特技マスターへの解決は runtime */
  abilities?: string[]
  /** 最初に装備している魔石 (#889)。`[魔石 id]` の id（`魔石:` を書いた順）。枠の数・定義の有無・`装備可` の検査は runtime（`game/magicite.ts`） */
  magicites?: string[]
  /** 魔石を装備できる枠の数 (#889。`魔石枠:`)。省略は 1 */
  magiciteSlots?: number
  /** 最初に装備している装備品 (#207)。`[アイテム id]` と `[魔石 id]` の id（`装備:` を書いた順。`魔石:` の後ろに続く）。解決・検査は runtime（`game/equipment.ts`） */
  equipment?: string[]
  /** 装備枠の種類の列 (#207。`装備枠: 武器, 防具`)。同じ種類を並べると複数枠。省略は 武器・防具・盾・兜 が各 1。種類の解釈は runtime */
  equipmentSlots?: string[]
  /** 就けるジョブ (#740)。`[ジョブ id]` の id（`ジョブ:` を書いた順。先頭が最初のジョブ）。現在のジョブは runtime の入力（`currentJobs`）で、無ければ先頭。解決・検査は `game/job.ts` */
  jobs?: string[]
  /** レベルアップに必要な累計経験値の表 (#206。`経験値表:`)。Lv1→2 から順。表の長さ + 1 が上限 Lv。解釈は `game/levelUp.ts` */
  expTable?: number[]
  /** レベルが 1 上がるごとに足す能力値 (#206。`成長:`)。魔石の `成長` と同じ書式の生文字列。解釈は `parseStatBonus` */
  growth?: string
  /** フィールドで歩く人物 (#1104。`人物:`)。台帳の人物 ID など。生文字列で透過し、解決は runtime */
  character?: string
  /** フィールドで歩くときの形態 (#1104。`形態:`)。生文字列で透過 */
  form?: string
  /** 持つ刀 (#1104。`刀:`)。生文字列で透過 */
  weapon?: string
}

/**
 * ジョブ（職業）定義 (#740)。`[ジョブ id]` ブロック。アビリティを変化させるパッシブで、アクティブなコマンドは持たない。
 * 就いている間だけ `装備時` が能力値に足され、`属性` が耐性の層に積まれる（魔石・装備品と合わせて 1 人 2 つまで。攻撃の属性にはならない）。
 * ボーナスは書いたままの文字列で、解釈は `game/magicite.ts` の `parseStatBonus`（魔石・装備品と共通）
 */
export interface JobDef {
  id: string
  name: string
  /** 説明文（メニュー等の表示用。エンジンは解釈しない） */
  description?: string
  /** このジョブの間だけ能力値に足す分（`装備時:` `atk+3, hp+20`） */
  equipBonus?: string
  /** このジョブの間だけ持つ属性防御の属性 id（parser が小文字・半角に正規化・重複排除済み。最大 2 つ） */
  elements?: string[]
  /** 変換ルール (#876。`変換: <タグ> => <効果の修飾トークン>` を書いた順の生文字列)。解釈・警告は `game/jobConversion.ts`。無ければ従来どおり */
  conversions?: string[]
}

/**
 * 魔石定義 (#889)。`[魔石 id]` ブロック。装備すると召喚獣を戦闘中に呼べ（1 人 1 バトル 1 回）、召喚獣の属性が
 * 攻撃（通常攻撃）と防御（耐性）に加わる。召喚の中身は特技と同書式。ボーナスは書いたままの文字列で、解釈は `game/magicite.ts`
 */
export interface MagiciteDef {
  id: string
  name: string
  /** 召喚獣の表示名（省略は `name`） */
  summon?: string
  /** 召喚獣の属性 id（parser が小文字・半角に正規化・重複排除済み。最大 2 つ）。無ければ属性を付けない魔石 */
  elements?: string[]
  /** 召喚の対象（使う側から見た相対表現。`SkillDef.target` と同じ。parser の既定は `相手単体`） */
  target: string
  /** 召喚の効果 DSL（`SkillDef.effect` と同書式）。`builtin` と排他 */
  effect?: string
  builtin?: string
  /** 召喚時の演出文（`{user}` は呼んだ側の名前）。省略は「{user} は {召喚獣} を よびだした！」 */
  message?: string
  /** 召喚の消費 MP（既定 0） */
  mp?: number
  /** 装備している間だけ能力値に足す分（`装備時:` `atk+3, hp+20`） */
  equipBonus?: string
  /** レベルアップのたびに恒久で足す分（`成長:`） */
  growth?: string
  /** 装備できる味方の id。省略は誰でも */
  equippableBy?: string[]
  /** 呼ぶ召喚獣 (#750。`召喚獣id:`)。`[召喚獣 id]` の id。表示名の `summon` とは別。解決は `game/summons.ts` */
  summonId?: string
  /** 解決済みの召喚獣の演出 (#750)。**parser は出さない**。`resolveSummonRefs` が `summonId` から作る */
  cue?: SummonCue
}

/** パーティメンバーの呪文習得スロット (#175) */
export interface PartyLearns {
  level: number
  spell: string
}

/** 呪文定義 (#174) */
export interface SpellDef {
  id: string
  name: string
  mp: number
  /** 対象（"味方単体" / "敵単体" / "味方全体" / "敵全体" / "自分" / "マップ" 等） */
  target: string
  effect?: string
  builtin?: string
  /** 系統（"fire" / "ice" / "holy" / "breath" 等、耐性計算用） */
  school?: string
  /** 全体化できるか (#895。`全体化: 可`)。対象が敵単体の呪文だけ、戦闘中の対象窓で「全体」に切り替えられる。書かなければ偽（従来どおり） */
  multiTarget?: boolean
  /** タグ (#876。`タグ: ぬすむ`)。ジョブの変換ルールが当てる目印。書かなければ無し */
  tags?: string[]
  /** 説明文 (#1111。`説明:`) */
  description?: string
  /** フィールドメニューから使えるか (#1111。`フィールド使用: 可|不可`)。書かない・読めない値は無し */
  fieldUse?: boolean
}

/**
 * 特技定義 (#834)。敵が使う技で、呪文とは別のマスターデータ。MP は持たない。
 * `target` は使う側から見た相対表現（"相手単体"（既定）/ "相手全体" / "自分" / "仲間単体" / "仲間全体"）
 */
export interface SkillDef {
  id: string
  name: string
  target: string
  /** 効果 DSL（呪文と同書式）。`builtin` と排他 */
  effect?: string
  builtin?: string
  /** 使用時の演出文（`{user}` は使った側の名前） */
  message?: string
  /** 予兆の文言（使用時に表示。`{user}` は使った側の名前。敵の行動パターン P2 #836） */
  telegraph?: string
  /** 使うと召喚獣の演出が付く (#750。`召喚獣id:`)。`[召喚獣 id]` の id。解決は `game/summons.ts` */
  summonId?: string
  /** 解決済みの召喚獣の演出 (#750)。**parser は出さない**。`resolveSummonRefs` が `summonId` から作る（宣言に無い id は付かない） */
  cue?: SummonCue
  /** タグ (#876。`タグ: ぬすむ`)。`SpellDef.tags` と同じ。書かなければ無し */
  tags?: string[]
  /** ラーニング (#882。`覚える: <呪文id>`)。味方が敵のこの特技を食らうと、その呪文をパーティ共通の習得済みに入れる。書かなければ何も覚えない */
  learns?: string
}

/**
 * 召喚獣の演出の元 (#750)。戦闘の行動の記録（`BattleActionEvent.summon`）に載り、画面が登場の演出に使う。
 * 画像・効果音は素材の相対パス（絵が無い／読めないときは、絵なしで演出する）。
 */
export interface SummonCue {
  /** `[召喚獣 id]` の id */
  id: string
  /** 召喚獣の表示名 */
  name: string
  /** 絵の相対パス */
  image?: string
  /** 絵が左向きのとき `'left'`（右向きは既定で付けない）。画面は召喚獣が相手陣営を向くよう、絵の向き（呼ぶのは味方）から左右反転の要否を決める */
  faces?: 'left'
  /** 登場の効果音の相対パス（再生はホストの領分） */
  se?: string
  /** 想像の層か。true なら登場の間だけ戦場を暗い寒色に沈める */
  imaginary?: boolean
}

/**
 * 召喚獣定義 (#750)。`[召喚獣 id]` ブロック。魔石・特技が `召喚獣id:` で参照する。画像・効果音・属性・想像の層を持ち、
 * `target` / `effect` / `builtin` / `message` は参照側が自分の `効果`/`builtin` を持たないときの召喚の中身の既定（`[特技]` と同書式）
 */
export interface SummonDef {
  id: string
  name: string
  /** 召喚獣の属性 id（parser が小文字・半角に正規化・重複排除済み。最大 2 つ）。参照する魔石に属性が無いときの既定 */
  elements?: string[]
  image?: string
  /** 絵が向いている向き（`向き: 右 / 左`。parser が `right` / `left` に正規化。省略は右向き） */
  facing?: 'right' | 'left'
  se?: string
  /** 想像の層か（`想像: はい`）。parser は偽のとき出さない */
  imaginary?: boolean
  target?: string
  effect?: string
  builtin?: string
  message?: string
}

/**
 * 状態定義 (#870、状態異常システム)。`[状態 id]` ブロック。毒・混乱・回復の反転などを宣言で足す。
 * 名前以外は書いたままの文字列で、解釈と不正値の警告は `game/statusEffects.ts` が行う。
 */
export interface StatusDef {
  id: string
  /** 表示名（戦闘の状態表示・ログに出る） */
  name: string
  /** 既定の持続ターン数（`持続:`）。効果 DSL の `duration=` が優先 */
  duration?: string
  /** 手番の終わりの継続ダメージ（`継続ダメージ:` `1/16` / `5..8` / `5`） */
  tickDamage?: string
  /** 行動の乱れ（`行動:` `不能` / `混乱` / `通常`） */
  action?: string
  /** 回復・ダメージの反転（`反転:` `回復` / `ダメージ` をカンマ区切り） */
  reverse?: string
  /** 解ける条件（`解除:` `被ダメージ`） */
  cure?: string
  /** 持続が尽きたときの効果（`満了:` `戦闘不能`） */
  expire?: string
}

/**
 * 脚本制御の戦闘の定義 (#741、拡張 #863)。`[戦闘 id]` ブロック。勝敗の固定・戦闘中の台詞・途中参戦・復活・強制（生きている者の HP/MP/状態の書き換え）・逃走・中断・結果のフラグを宣言する。
 * `enemies` は敵グループと同じ書式の生文字列、`party` は初期編成の味方 id（`味方:` の行ごとの生文字列。カンマ区切りは runtime が分ける）、
 * `rules` は書いた順の `キー: 値` の生の行。解釈と不正行の警告は `game/battleScript.ts` が行う。
 */
export interface BattleScriptDef {
  id: string
  name?: string
  enemies?: string
  party?: string[]
  rules: string[]
}

export interface PlayerStartData {
  x: number
  y: number
  direction: Direction
  /** 一枚絵フィールドでの表示の高さ(px)。`[プレイヤー @x,y 高さ=96]` (#1100)。未指定なら省略 */
  height?: number
}

/**
 * 一枚絵フィールドの地図宣言 (#1100)。`[フィールドマップ 背景=… マスク=… 前面=… 戦闘背景=…]`（場面に1つ）。
 * 画像は生のパス文字列（解決はレンダラー側）。デコードのみで、フィールドを動かす配線は後続の段階。
 */
export interface FieldMapData {
  background: string
  mask: string
  foreground?: string
  battle_background?: string
  /** `[エンカウント率: 1/N]` の N（FieldMap の直前・直後どちらに書かれても入る） */
  encounter_rate?: number
  encounter_groups?: string[]
}

/** ワープの演出 (#1102)。`演出=フェード` / `演出=フラッシュ` */
export type WarpEffect = 'Fade' | 'Flash'

/** 一枚絵フィールドの端の出口 (#1102)。`[端 右 範囲=200..400 → 場面ID]`。範囲は背景 px で range_from ≤ range_to */
export interface FieldEdgeData {
  direction: Direction
  range_from: number
  range_to: number
  target: string
}

/** 一枚絵フィールドのワープ先の宣言 (#1102)。`[ワープ 名前 → 場面ID @x,y 向き=左 演出=フラッシュ 時間=250/150/500]`。置き場所は持たない */
export interface FieldWarpData {
  name: string
  target: string
  x: number
  y: number
  direction?: Direction
  effect?: WarpEffect
  /** out / hold / in の ms。省略 = 演出ごとの既定 */
  timing_ms?: [number, number, number]
}

/** 補助通行の設定 (#1104)。`[補助通行 条件=a,b 除く=… 幽霊=… 速度倍率=0.7 濃さ=0.5 後ろ=40 フェード=200]`。条件以外は省略 = runtime の既定 */
export interface FieldAssistData {
  /** すべて真のとき橙のセルを通れる（`条件=`。1 個以上） */
  conditions: string[]
  /** 真の間は通れない（`除く=`） */
  except?: string
  /** 真の間は同行者が半透明で一人で通る（`幽霊=`） */
  ghost?: string
  /** 押されている間の速さの倍率（`速度倍率=`。> 0） */
  speed_scale?: number
  /** ghost のときの同行者の不透明度（`濃さ=`。0..=1） */
  opacity?: number
  /** 同行者が主人公の後ろに立つ距離（`後ろ=`。背景 px、> 0） */
  behind_px?: number
  /** 現れる・消えるのにかかる時間（`フェード=`。ms、≥ 0） */
  fade_ms?: number
}

/** 端に触れたとみなす部位 (#1104)。`端の接触=身体` / `足元` */
export type EdgeContact = 'Body' | 'Foot'

/** フィールドの共通設定 (#1104)。`[フィールド設定 速度=260 端のしきい値=6 端の接触=身体 文字間隔=30 刀の倍率=2]`。全項目が省略可（省略 = runtime の既定） */
export interface FieldSettingsData {
  speed?: number
  edge_threshold?: number
  edge_contact?: EdgeContact
  /** 会話窓の 1 文字あたり ms（0..=1000） */
  ms_per_char?: number
  /** 刀の倍率（≥ 1） */
  weapon_scale?: number
  /** 防具の共有（#1240）。true = 持ち主の無い防具を全員で共有する */
  share_armor?: boolean
}

/** 歩行絵の対象 (#1104)。`主人公` / `同行者` */
export type WalkSpriteKind = 'Player' | 'Companion'

/** 主人公・同行者の歩行絵の指定 (#1104)。`[歩行絵 主人公 人物=C001 形態=elementary 高さ=96 コマ長=140 周期=0,1,2,1 停止=1]` / `[歩行絵 同行者 … 名前=ミナ]` */
export interface FieldWalkSpriteData {
  kind: WalkSpriteKind
  character?: string
  form?: string
  height?: number
  frame_ms?: number
  /** 歩行周期（0..=2 の整数を 1〜16 個） */
  cycle?: number[]
  /** 停止コマ（0..=2） */
  idle_frame?: number
  /** 同行者の名前（同行者のみ） */
  name?: string
}

/** 人物の形態の宣言 (#1104)。`[人物の形態 目録=… 素材=… 刀素材=…]`。パスは中身を見ずに透過 */
export interface CharacterFormsDecl {
  catalog: string
  assets: string
  weapon_assets?: string
}

/** フィールドメニューの画面遷移の速さ (#1108)。`[メニュー: …, 文字消え=80, 枠=140, 文字出現=80]`。ms の 0 以上の整数 */
export interface FieldMenuTransition {
  text_out_ms?: number
  slide_ms?: number
  text_in_ms?: number
}

/** フィールドメニューの項目の並びと遷移 (#1108)。`items` が空 = 既定の項目（裸の `[メニュー]`） */
export interface FieldMenuData {
  items?: string[]
  transition?: FieldMenuTransition
}

/** メニュー項目の上書き (#1108)。`[メニュー項目 id ラベル=… 無効=true 理由=… 時間制限=不可 時間制限の理由=… 中身=path.json]` */
export interface FieldMenuItemData {
  id: string
  label?: string
  disabled?: boolean
  reason?: string
  /** `時間制限=可` が true、`不可` が false */
  time_limit_allowed?: boolean
  time_limit_reason?: string
  /** 項目画面の中身の JSON パス（中身は読まずに透過） */
  content?: string
}

/** 操作画像の指定 (#1108)。`[操作画像 手=hand.webp 選択マーク=cone.webp 倍率=2]` */
export interface UiImagesData {
  hand?: string
  select_mark?: string
  /** 選択マークの倍率（0 より大きい） */
  scale?: number
}

export type Event =
  | {
      Dialog: {
        character: string | null
        expression: string | null
        position: string | null
        text: string[]
        /** per-line voice ファイルパス (#144) */
        voice_path?: string | null
        /** per-line フォント上書き (#147)。CSS の font-family 文字列 */
        font_family?: string | null
        /** `[吹き出し: 種別]` の per-line 本文表示スタイル (#698) */
        bubble_style?: string | null
        /**
         * 立ち絵の明示フィット指定 (#294)。話者行に `フィット` / `fit` を書くと true。
         * true のときだけ「論理画面より大きい立ち絵を画面内に収める」旧 fit-down を適用する。
         * 未指定 / false は原寸（scale=1）で表示する。サイズ・位置では自動分岐しない。
         */
        fit?: boolean
        /**
         * シアターモードのキャラクター奥行き配置 (#694)。話者行のオプションに `depth: N` /
         * `depth=N` を書くと `computeCameraProjection`（cameraProjection.ts）の
         * scale/verticalOffset を立ち絵に適用する。未指定/null は 0（最前面）扱い。
         * ノベルモード（既定）では常に scale=1/verticalOffset=0 になるため、既存の見た目は無変化。
         */
        depth?: number | null
      }
    }
  | {
      Narration: {
        text: string[]
        voice_path?: string | null
        /** per-line フォント上書き (#147) */
        font_family?: string | null
        /** `[吹き出し: 種別]` の per-line 本文表示スタイル (#698) */
        bubble_style?: string | null
      }
    }
  | {
      Background: {
        path: string
        /** #250 端フェードマスク（px）。各端から内側へのフェード帯幅。0/未指定はフェードなし */
        fade_top?: number | null
        fade_bottom?: number | null
        fade_left?: number | null
        fade_right?: number | null
        /**
         * 背景の明るさ（brightness）。同一画像をシーン毎に減光する持続プロパティ。
         * 0.0〜1.0（1.0=原画のまま＝既定、0.6=60%の明るさ＝暗め）。
         * レンダラー側で背景スプライトの tint = rgb(b*255, b*255, b*255) として乗算適用する。
         * null/未指定は原画のまま（tint=白）＝後方互換。
         */
        brightness?: number | null
      }
    }
  | {
      /**
       * 舞台構造の背景板 (#683)。`Background`（単一スロット・新しいものが古いものを置換）とは
       * 独立した加算的な仕組み: 1シーン内に複数書けば、それぞれ別の板として蓄積される。
       * シアターモードでは depth が大きいほど縮小表示され（`computeCameraProjection`）、
       * 舞台の書割のような多層の奥行きを表現する。ノベルモードでは常に scale=1 で正面に
       * 重なるだけになる（#681 の設計により後方互換）。クリアは `[場面転換]`
       * （`Event::SceneTransition`）にまとめる（専用のクリアディレクティブは無い）。
       */
      BackgroundBoard: {
        path: string
        /** 非負の任意単位。シアターモードの基準距離は `THEATER_CAMERA_REFERENCE_DEPTH`。
         *  wasm は #[serde(default)] のため型上は optional だが、実際の parse_markdown()
         *  出力では常に数値が入る（省略/非数値は parser 側で 0.0 にフォールバック済み）。 */
        depth?: number
        /** 面の切り替え (#704)。同じ depth の `flip_from` の板をこの板へ差し替える（加算しない）。
         *  シアターは Y 軸回転、ノベル等は即時。該当する板が無ければ通常の追加。 */
        flip_from?: string | null
        /** 回転の所要時間（ms）の上書き (#704)。未指定は `character_fade_ms`。 */
        flip_ms?: number | null
      }
    }
  | {
      /**
       * 舞台構造の大道具 (#692)。`BackgroundBoard`（背景板）と対称的な仕組みだが、独立した
       * PixiJS レイヤーとしてキャラより手前・イベント絵/UIより奥に固定される点が異なる
       * （docs/architecture.md「シアターモード構想」→「レイヤーモデル」節参照）。
       * 1シーン内に複数書けば、それぞれ別の大道具として蓄積される（加算的）。
       */
      Prop: {
        path: string
        /** 非負の任意単位。BackgroundBoard.depth と同じ規約。 */
        depth?: number
        /** 面の切り替え (#704)。`BackgroundBoard.flip_from` と同じ。 */
        flip_from?: string | null
        /** 回転の所要時間（ms）の上書き (#704)。 */
        flip_ms?: number | null
      }
    }
  | {
      /**
       * 舞台の壁 (#703)。背景板（`BackgroundBoard`）よりさらに奥に置く、画面いっぱいの単一スロットの
       * 画像または動画（照明の模様・プロジェクションマッピング風の映像）。新しい `Wall` は前の壁を置換する。
       * 画像と動画は path の拡張子で判別する（`isWallVideoPath`）。解除は `'WallExit'`（`[壁: なし]`）。
       */
      Wall: {
        path: string
        /** 動画をループ再生するか。wasm は既定値（true）を出力に載せないため型上は optional。
         *  `parseMarkdown()` の正規化（wasm/parser.ts）が後で必ず boolean に揃える。 */
        loop?: boolean
        /** 動画の音声をミュートするか。既定 true（`loop` と同様に正規化される）。 */
        mute?: boolean
      }
    }
  | 'WallExit'
  | {
      /**
       * 舞台前面 (#705)。画面最下部に下端揃え・画面の横幅に合わせて置く単一スロットの透過画像
       * （舞台エプロンの段差や手前の客席を作者が1枚に描く）。新しい `StageFront` は前の舞台前面を置換する。
       * 解除は `'StageFrontExit'`（`[舞台前面: なし]`）。画像のみ（動画は対象外）。
       */
      StageFront: { path: string }
    }
  | 'StageFrontExit'
  | {
      /**
       * 天候演出 (#706)。雨・雪・桜吹雪の粒を画面空間のオーバーレイとして降らせる単一スロット。
       * 新しい `Weather` は前の天候を置換する。解除は `'WeatherExit'`（`[天候: なし]`）。
       */
      Weather: {
        kind: WeatherKind
        /** 粒の密度の倍率。wasm は既定値（1.0）を出力に載せないため型上は optional。
         *  `parseMarkdown()` の正規化（wasm/parser.ts）が後で必ず number に揃える。 */
        intensity?: number
      }
    }
  | 'WeatherExit'
  | {
      /**
       * 床材質 (#706 第2弾)。画面の下部に下端揃え・横幅フィットで置く単一スロットのタイル画像の帯。
       * 新しい `Floor` は前の床を置換する。解除は `'FloorExit'`（`[床: なし]`）。画像のみ。
       */
      Floor: {
        path: string
        /** 画面高さに対する帯の比。wasm は既定値（0.25）を出力に載せないため型上は optional。
         *  `parseMarkdown()` の正規化（wasm/parser.ts）が後で必ず number に揃える。 */
        height?: number
      }
    }
  | 'FloorExit'
  | {
      /**
       * 回転舞台 (#704 第2弾)。直後から次の「進行を止めるイベント」（台詞・ナレーション・選択肢・待機・ジャンプ）
       * までに書かれた `Wall` / `BackgroundBoard` / `Prop` / `Floor`（`WallExit` / `FloorExit` を含む）が
       * 裏側の舞台になり（途中で `[場面転換]` が来たら範囲ごと捨てる）、それまでの壁・背景板・大道具・床の全体が画面中央の鉛直軸まわりに回って切り替わる。
       * シアター限定の演出（ノベル・スキップ・復元・書き出し・動きを減らす設定では最終状態へ即時）。
       */
      StageTurn: {
        /** 回転の所要時間（ms、0〜5000）。省略時は `character_fade_ms`。wasm は未指定を出力に載せない。 */
        duration_ms?: number | null
      }
    }
  | {
      Video: {
        path: string
        /** #252 配置位置（左/中央/右、英語 alias left/center/right）。未指定は中央 */
        position?: string | null
        /** #252 拡大率。未指定は cover-fit 相当（画面いっぱい） */
        scale?: number | null
        /** #252 ループ再生するか。未指定/false は 1 回再生 */
        loop?: boolean | null
        /** #252 音声をミュートするか。未指定/false はミックス再生 */
        mute?: boolean | null
        /** #252 端フェードマスク（px）。#250 背景フェードと同義。0/未指定はフェードなし */
        fade_top?: number | null
        fade_bottom?: number | null
        fade_left?: number | null
        fade_right?: number | null
      }
    }
  | 'VideoExit'
  | {
      /**
       * イベント絵レイヤー (#351)。テキストより背面・背景/立ち絵より前面に出る画面ぴったりの
       * 単一スロット画像。`back` (既定 'Hide') は表示中、背景・立ち絵を隠す「本物のイベント絵」用途。
       * 'Keep' は背景・立ち絵を裏で維持したまま前面画像だけ出す（物証アップ/一時ズーム用途）。
       */
      EventImage: {
        path: string
        /** #351 背面（背景・立ち絵）扱い。wasm は #[serde(default)] のため型上は optional だが、
         *  実際の parse_markdown() 出力では常に 'Hide'/'Keep' のどちらかが入る（parser.ts で正規化）。 */
        back?: EventImageBack
        /** 表示フェードイン時間 ms。未指定/null は `event_image_fade_ms` または runtime 既定 700ms。
         *  `transition` が 'Pixelate' の場合は遷移全体（コルセン+リファイン）の所要時間として使う。 */
        fade_ms?: number | null
        /** #583 遷移モード。wasm は #[serde(default)] のため型上は optional だが、実際の
         *  parse_markdown() 出力では常に 'Fade'/'Pixelate' のどちらかが入る（parser.ts で正規化）。 */
        transition?: EventImageTransition
        /** #582 アンビエント演出フラグ。wasm は #[serde(default)] のため型上は optional だが、
         *  実際の parse_markdown() 出力では常に全フィールドが入る（parser.ts で正規化）。 */
        effects?: AmbientEffects
      }
    }
  | {
      /** イベント絵レイヤーをクリアする (#351)。`[イベント絵終了: フェード=700]` */
      EventImageExit: {
        /** 退場フェードアウト時間 ms。未指定/null は `event_image_fade_ms` または runtime 既定 700ms */
        fade_ms?: number | null
      }
    }
  | {
      /**
       * 汎用テロップ (#674)。画面隅に短文を数秒表示して消える演出。エンジンは text/kind の
       * 中身を解釈しない。`[テロップ: 本文]` / `[テロップ: 本文, 位置=右下, 秒=4, 種別=しおり]`。
       * runtime は非同期でスライドイン→seconds 秒保持→フェードアウトし、本文の reveal や
       * クリック待ちをブロックしない。復元中・スキップ中は表示しない（GameState には持たせない、
       * ADR 0002）。重なり回避は動的にしない（`telop_reserve` frontmatter で本文領域側を予約する）。
       */
      Telop: {
        text: string
        /** wasm は #[serde(default)] のため型上は optional だが、実際の parse_markdown() 出力では
         *  常に 4 種のいずれかが入る（parser.ts で正規化）。 */
        position?: TelopPosition
        /** 表示秒数。[1, 30] にクランプ済み。wasm は #[serde(default)] のため型上は optional だが
         *  実際の出力では常に数値が入る（parser.ts で正規化）。 */
        seconds?: number
        /** 任意の識別子。作品側の見た目上書きフック。未指定は null。 */
        kind?: string | null
      }
    }
  | {
      /** フィールドの感情吹き出し (#943)。`[感情: 主人公, びっくり]` / `[感情: 花子, ？, 持続=1200]`。
       *  target は話者名か `主人公`、kind は frontmatter `field_emotions` の設定 JSON のキー（どちらも生文字列）。
       *  フィールドに届く実行文脈が無い場面（通常ノベル）では何も起きない（開発ビルドで警告）。 */
      Emotion: {
        target: string
        kind: string
        /** 表示時間の上書き（ms）。未指定は設定の durationMs。 */
        duration_ms?: number | null
      }
    }
  | {
      /** 単色の地色 (#273)。`[背景色: #f5f0e8]`。背景画像 (Background) と同じ永続状態として
       *  NovelGameState に持たせ、snapshot / applyState / セーブ復元で復元する。 */
      BackgroundColor: {
        color: string
      }
    }
  | {
      Bgm: {
        path: string | null
        action: BgmAction
        /** BGM フェード時間 ms (#145)。Play なら fade-in、Stop なら fade-out */
        fade_ms?: number | null
      }
    }
  | {
      Se: {
        /** SE 候補ファイルパスの一覧 (#672)。通常は1件（従来通りの単発再生、後方互換）。
         *  複数件の場合はランダム抽出+シャッフル再生のプールとして扱う（`count`/`gap_min_ms`/`gap_max_ms` 参照）。 */
        paths: string[]
        /** SE fade-in 時間 ms (#145)。選択された全ファイルの再生に同じ値を適用する。 */
        fade_ms?: number | null
        /** 選択数 K (#672)。`paths` から重複無しでランダム抽出する件数。null/undefined は全件(K=paths.length)。 */
        count?: number | null
        /** ランダム間隔レンジ下限 ms (#672)。null/undefined 時のランタイム既定は 50ms。 */
        gap_min_ms?: number | null
        /** ランダム間隔レンジ上限 ms (#672)。null/undefined 時のランタイム既定は 200ms。 */
        gap_max_ms?: number | null
      }
    }
  | { Blackout: { action: BlackoutAction } }
  | 'SceneTransition'
  /**
   * 手動改頁マーカー (#292 Phase 2)。本文中の単独行 `---` から生成される unit variant
   *（serde では文字列 `"PageBreak"`）。`dialog_style: novel` の自動改頁（文がページに収まる
   * 範囲で貪欲に詰める #283/#292）の上に乗る、人間が明示的に入れる強制ページ境界。
   * runtime は非テキストイベントとして読み飛ばす（getTextEvent は null・processDirective は no-op）。
   * 各 text イベントは独立にページ分割されるため、`---` で割られたイベントの切れ目が
   * そのまま強制ページ境界になる。`---` を含まない脚本は従来挙動と完全に同じ（非回帰）。 */
  | 'PageBreak'
  | {
      Exit: {
        character: string
        /** この退場だけのフェードアウト時間 ms。未指定/null は character_fade_ms または runtime 既定 */
        fade_ms?: number | null
        /** 退場の方向モーション (#684)。指定時は舞台上を指定方向へ歩いて去る演出になる。
         *  未指定/null は従来通りのフェード退場（後方互換）。ノベルモードでは無視してフェードに
         *  フォールバックする。 */
        exit_direction?: StageDirection | null
      }
    }
  /**
   * 無言の立ち絵登場 (#401)。`[登場: 名前 (sprite/表情, 位置)]` で本文を伴わず立ち絵を出す。
   * 話者タグ（Dialog の立ち絵指定）と同じ属性書式・意味論だが text を持たない非テキストイベント。
   * runtime は CharacterLayer.show を本文なしで呼ぶ（processDirective / processUntilNextTextEvent
   * で冒頭実行される）。冪等（同一 name/expression/position/fit の再宣言は show 側の no-op ガードで無効）。
   * fit は Dialog.fit と同義（#294）。
   */
  | {
      Enter: {
        character: string
        expression?: string | null
        position?: string | null
        fit?: boolean
        /** 登場の方向モーション (#684)。指定時は舞台上を指定方向から歩いて入る演出になる。
         *  未指定/null は従来通りの瞬間表示/フェード登場（後方互換）。ノベルモードでは無視して
         *  フェードにフォールバックする。 */
        enter_direction?: StageDirection | null
        /** シアターモードのキャラクター奥行き配置 (#694)。`Dialog.depth` と同義。 */
        depth?: number | null
      }
    }
  | { Wait: { ms: number } }
  /**
   * `[待機: 表示完了]`。その時点で進行中の視覚要素（背景・立ち絵など）の
   * ロード/フェード/移動が落ち着くまで待つ unit variant。
   */
  | 'WaitDisplayComplete'
  /**
   * グリッド配置の列数 (#508)。`[選択: 列=N]` で指定。未指定 or 1 は従来の縦一列表示。
   * 2 以上で ChoiceOverlay が `i % columns` 列目・`i / columns` 行目にボタンを並べる。
   */
  | { Choice: { options: ChoiceOption[]; columns?: number | null } }
  | { Flag: { name: string; value: FlagValue } }
  | { Condition: { flag: string; events: Event[] } }
  /** 無条件ジャンプ (#725)。`[ジャンプ: シーンID]`。選択肢なしで target のシーンへ遷移する。 */
  | { Jump: { target: string } }
  | { ExpressionChange: { character: string; expression: string } }
  | { RpgMap: RpgMapData }
  /** 一枚絵フィールドの地図 (#1100)。`[フィールドマップ …]` */
  | { FieldMap: FieldMapData }
  /** 一枚絵フィールドへ入る命令 (#1100)。`[フィールド: 場面ID @x,y 向き=左]`。現在行で待ち、終わったら次の行へ（スタックなし） */
  | { Field: { scene: string; x?: number; y?: number; direction?: Direction } }
  /** 一枚絵フィールドの端の出口 (#1102)。`[端 右 範囲=200..400 → 場面ID]` */
  | { FieldEdge: FieldEdgeData }
  /** 一枚絵フィールドのワープ先の宣言 (#1102)。`[ワープ 名前 → 場面ID @x,y …]` */
  | { FieldWarp: FieldWarpData }
  /** 一枚絵フィールドの揺れ (#1102)。`[揺れ: 縦=6, 周期=600]`。period_ms 省略 = 600 */
  | { FieldShake: { amplitude_y: number; period_ms?: number } }
  /** 一枚絵フィールドの窓の景色 (#1102)。`[窓の景色: path, 速度=60, y=0]`。speed は px/秒（負で左）、y 省略 = 0 */
  | { FieldScroll: { image: string; speed: number; y?: number } }
  /** 補助通行の設定 (#1104)。`[補助通行 条件=a,b …]`（作品に1つ） */
  | { FieldAssist: FieldAssistData }
  /** フィールドの共通設定 (#1104)。`[フィールド設定 速度=260 …]`（作品に1つ） */
  | { FieldSettings: FieldSettingsData }
  /** 主人公・同行者の歩行絵の指定 (#1104)。`[歩行絵 主人公|同行者 …]` */
  | { FieldWalkSprite: FieldWalkSpriteData }
  /** 人物の形態の宣言 (#1104)。`[人物の形態 目録=… 素材=… 刀素材=…]`（作品に1つ） */
  | { CharacterForms: CharacterFormsDecl }
  /** フィールドメニューの項目の並びと遷移 (#1108)。`[メニュー: …]` / 裸の `[メニュー]` */
  | { FieldMenu: FieldMenuData }
  /** メニュー項目の上書き (#1108)。`[メニュー項目 id ラベル=… …]` */
  | { FieldMenuItem: FieldMenuItemData }
  /** 操作画像の指定 (#1108)。`[操作画像 手=… 選択マーク=… 倍率=2]`（作品に1つ） */
  | { UiImages: UiImagesData }
  /** 通貨名 (#1108)。`[通貨名: 円]` */
  | { Currency: string }
  | { PlayerStart: PlayerStartData }
  | { Npc: NpcData }
  | { Monster: MonsterDef }
  | { Item: ItemDef }
  | { Spell: SpellDef }
  | { Skill: SkillDef }
  | { Status: StatusDef }
  | { BattleScript: BattleScriptDef }
  | { Magicite: MagiciteDef }
  | { Summon: SummonDef }
  | { Job: JobDef }
  | { PartyMember: PartyMemberDef }
  | { RpgEvent: { name: string; commands: EventCommand[] } }
  | {
      RpgTrigger: {
        x?: number
        y?: number
        auto?: boolean
        scene: string
        once?: boolean
        /** 一枚絵フィールドの踏み込みの範囲 (#1072)。`@x,y` を中心にした円の半径（背景 px） */
        radius?: number
      }
    }
  | {
      Animate: {
        target: string
        dx?: string
        dy?: string
        rotation?: string
        scale?: number
        duration_ms: number
        easing?: Easing
      }
    }
  | {
      /** グリフ単位の文字アニメ (#268)。`[アニメ]` のグリフ単位版。
       *  プリセット (effect) → プリミティブ既定値の展開は textEffect.ts で行う。
       *  ここでは parser が持たせた生の値（未指定は undefined）をそのまま受け取る。 */
      TextEffect: {
        target: string
        effect?: TextEffectPreset
        stagger_ms?: number
        ms_per_char?: number
        dx?: string
        dy?: string
        rotation?: string
        scale?: number
        alpha?: number
        duration_ms?: number
        easing?: Easing
        /** `効果=タイプ` 専用: タイプ末尾の点滅カーソルを出すか (#271)。reveal 以外では無視。 */
        cursor?: boolean
        /** カーソル点滅周期 (ms)。半周期で表示/非表示。未指定は既定 600 (#271)。 */
        blink_ms?: number
        /** カーソル色 (CSS カラー文字列)。未指定は文字色を流用 (#271)。 */
        cursor_color?: string
      }
    }
  | {
      /** 下線ビーム (#270)。`[文字演出]` とは別系統の図形プリミティブ。
       *  対象テキストの実 measure 幅にフィットする横線を直下に置き scaleX 0→1 で左から伸ばす。
       *  プリセット既定値の展開は underline.ts / CharacterLayer で行う。 */
      Underline: {
        target: string
        color?: string
        thickness?: number
        duration_ms?: number
        offset?: number
        easing?: Easing
      }
    }
  | {
      /** 動画タイトル中央表示 (llll-ll-media 用)。`[タイトル: TEXT, 色=#1a4a7a]`。
       *  color (#273) はタイトル文字色。グリフ演出 (爆発)・カーソルにも波及する。
       *  未指定なら CharacterLayer 側で白 (TITLE_FILL) にフォールバック。 */
      TitleShow: {
        text: string
        font_family?: string
        position?: string
        color?: string
        /** 文字サイズ (px) (#275)。未指定は CharacterLayer 既定 64。グリフ演出のグリフも同 size。 */
        size?: number
        /** 横位置の比率 override (0..1) (#275)。指定時は position トークンより優先。範囲外は無視。 */
        x?: number
        /** 縦位置の比率 override (0..1) (#275)。 */
        y?: number
      }
    }
  | {
      /** 単独の色付きラベル (#274)。`[ラベル: text, 色=#7a9abf, 位置=中上, サイズ=16, id=division]`。
       *  立ち絵に紐付かない単独テキストを 2D 位置に出す。CharacterLayer に id（既定 "Label"）で
       *  登録され `[文字演出: id]` / `[下線: id]` / `[アニメ: target=id]` の対象になれる。
       *  render-only（NovelGameState.characters には漏らさない）。 */
      Label: {
        text: string
        color?: string
        position?: string
        size?: number
        id?: string
        font_family?: string
        /** テキスト揃え (#275)。`left`/`center`/`right`（正規化済み）。未指定は中央。
         *  左揃え時はグリフ演出（タイプ等）がラベル左端から右へ並ぶ（ED の install-line）。 */
        align?: string
        /** 隣接配置 (#275)。参照ラベル id の右端にこのラベルの左端を接続（同 y）。
         *  指定時このラベルは自動で左揃え。参照が無ければ通常配置にフォールバック。 */
        after?: string
        /** 横位置の比率 override (0..1) (#275)。指定時は position トークンより優先。 */
        x?: number
        /** 縦位置の比率 override (0..1) (#275)。 */
        y?: number
      }
    }
  | {
      /** 単独の画像 (#274)。`[画像: avatar.png, 位置=上, 円形, サイズ=160, id=avatar]`。
       *  立ち絵（show）に紐付かない単独画像を 2D 位置に出す。アセットパスは背景画像と同じく
       *  `assetBaseUrl + '/images/' + path`。shape="円形" で円形マスク。render-only。
       *
       *  `transition`/`fade_ms` (#628): EventImage (#583) と同じ `Pixelate` 遷移機構を持つ。
       *  ただし `EventImage.transition` と異なり frontmatter デフォルト（`event_image_transition`,
       *  #599）の解決は受けない — 未指定時は parser 側で常に 'Fade' が焼き込まれる。 */
      Image: {
        path: string
        position?: string
        shape?: string
        size?: number
        id?: string
        /** 横位置の比率 override (0..1) (#275)。指定時は position トークンより優先。 */
        x?: number
        /** 縦位置の比率 override (0..1) (#275)。 */
        y?: number
        /** #628 遷移モード。wasm は #[serde(default)] のため型上は optional だが、実際の
         *  parse_markdown() 出力では常に 'Fade'/'Pixelate' のどちらかが入る（parser.ts で正規化）。
         *  frontmatter event_image_transition の影響は受けない（常に未指定時は 'Fade'）。 */
        transition?: EventImageTransition
        /** #628 表示フェードイン時間 ms。未指定/null は GUI/TUI レンダラ側の既定に委ねる。
         *  `transition` が 'Pixelate' の場合は遷移全体の所要時間として使う
         *  （EventImage.fade_ms と同じ流儀）。 */
        fade_ms?: number | null
      }
    }
  | { DialogBorderless: { borderless: boolean } }
  | { Shake: { intensity_px: number; duration_ms: number } }
  | {
      /** フラッシュ演出 (#143)。エリア限定・ストロボ拡張 (#693)。
       *  `area` 省略は全画面（既定・後方互換）。`strobe` 省略は 1（単発、後方互換）。
       *  `interval_ms` 省略は `duration_ms` と同じ値にフォールバック（ScreenEffectsController.startFlash）。 */
      Flash: {
        color: string
        alpha: number
        duration_ms: number
        area?: FlashArea
        strobe: number
        interval_ms?: number
      }
    }
  | {
      Fade: {
        target: string
        color: string
        from_alpha: number
        to_alpha: number
        duration_ms: number
      }
    }
  | {
      /** 追うスポットライト (#693)。永続ライティング要素。`NovelGameState.spotlight` に
       *  settled state として保持される（`Flash` と違い fire-and-forget ではない）。
       *  `target` 省略は画面中央固定（キャラに追従しない）。 */
      Spotlight: {
        target?: string
        color: string
        radius: number
      }
    }
  | 'SpotlightOff'
  | {
      /** カメラモード切り替え (#681/#682)。`[カメラ: シアター]` / `[カメラ: ノベル]`。
       *  `orientation` は `mode === 'Theater'` のときだけ意味を持つ（`向き: 客席|舞台`）。
       *  null/undefined = 客席（既定）。'Stage' を明示指定したときだけそれ以外の値になる。
       *  `elevation` も同様に `mode === 'Theater'` のときだけ意味を持つ（`仰角: 水平|見上げ|見下ろし`）。
       *  null/undefined = 水平（既定）。'LookUp'/'LookDown' を明示指定したときだけそれ以外の値になる。 */
      CameraMode: {
        mode: CameraMode
        orientation?: CameraOrientation | null
        elevation?: CameraElevation | null
        /** ズーム対象のキャラ名 (#702)。`ズーム: キャラ名`。null/undefined = 全景（既定）。
         *  `mode === 'Theater'` のときだけ意味を持つ。存在しないキャラ名は全景扱い＋警告。 */
        zoom?: string | null
        /** ズームの強さ（拡大倍率）(#702)。null/undefined = ランタイム既定倍率。 */
        zoom_strength?: number | null
      }
    }
  | {
      /** 紙人形風の輪郭 (#699)。`[紙人形輪郭: オン]` / `[紙人形輪郭: オフ]`。
       *  スコープはキャラクター個別ではなくシナリオ（.md）全体: `enabled: true` にした時点
       *  以降、そのシナリオ内で表示される全てのキャラクター・大道具に輪郭が付く
       *  （`NovelGameState.paperDollOutline` に settled state として保持される）。
       *  `color`/`thickness` は `enabled: true` のときだけ意味を持つ。未指定は runtime 側の
       *  既定値（白 #ffffff・太さ2）にフォールバックする。 */
      PaperDollOutline: {
        enabled: boolean
        color?: string
        thickness?: number
      }
    }
  | {
      /** 幕を降ろす (#697)。`[幕: path]` / `[幕: path, 手前にキャラ]`。
       *  `NovelGameState.curtain` に settled state として保持される（単一スロット、
       *  Prop/BackgroundBoard のような加算的な蓄積はしない）。
       *  `characters_in_front: true`（カーテンコール用）は幕をキャラクター・大道具より奥
       *  （キャラより手前に立てる配置）にする。既定 `false` は舞台全体を覆う通常の閉幕。 */
      Curtain: {
        path: string
        characters_in_front: boolean
      }
    }
  | 'CurtainUp'

export type Easing = 'Linear' | 'EaseIn' | 'EaseOut' | 'EaseInOut' | 'EaseOutBack'

/** `[文字演出]` の名前付きプリセット (#268)。parser の TextEffectPreset と同期する。 */
export type TextEffectPreset = 'Explode' | 'Typewriter'

export type SceneView = 'TopDown' | 'Raycast'

export interface EventScene {
  id: string
  title: string
  view: SceneView
  events: Event[]
}

export interface EventChapter {
  number: number
  title: string
  hidden: boolean
  default_bgm: string | null
  scenes: EventScene[]
}

export interface EventDocument {
  engine: string
  /** 画面比率。省略時は "16:9" がデフォルト (Issue #136)。
   *  "auto" (#442) は固定比率にロックせず、実ビューポートの向き（横長/縦長）に runtime 側
   *  （NovelPlayer）が都度 '16:9'/'9:16' を選び直す fluid モード。既存作品は対象外・非破壊。 */
  aspect_ratio?: string
  /** 選択肢スタイル名。`default` / `soft` / `monochrome` (#146) / `pixel` (#562)。
   *  null/undefined のときは runtime で `default` 扱い。 */
  choice_style?: string | null
  /** per-game デフォルトフォント (#147)。CSS の font-family 文字列。
   *  null/undefined のときは runtime 既定 (`'Noto Sans JP', sans-serif`) を使う。 */
  font_family?: string | null
  /** per-game デフォルトの本文フォントサイズ (px) (#283 補遺)。
   *  null/undefined のときは runtime 既定 40 を使う。frontmatter `font_size:` から流す。 */
  font_size?: number | null
  /** 会話の描画スタイル (#283)。`adv` / `novel` の対等 2 択。
   *  `adv` = 下部 ADV 箱（話者名札あり）、`novel` = 全画面ノベル（名札なし・スクリム・改頁）。
   *  null/undefined のときは runtime で `adv` 相当にフォールバックする（未指定時の挙動であって
   *  「正規デフォルト」ではない）。frontmatter `dialog_style:` から流す。 */
  dialog_style?: string | null
  /** Raycast 描画のパレット (#1287)。`gb` = Game Boy 古典4色 / `fc` = FC (NES) 系。
   *  ピクセルアートテクスチャ（壁・空・床）のパレット差し替えに使う。
   *  null/undefined・未知値はパレット無効（従来描画）。frontmatter `raycast_palette:` から流す。 */
  raycast_palette?: string | null
  /** 質問役（主人公）の話者名 (#286)。`dialog_style: novel` の左右配置に使う per-game 設定。
   *  話者がこの名前と一致したら質問役＝左、それ以外（住人）は回答役＝右に振る。
   *  null/undefined のときは従来配置（後方互換）。frontmatter `protagonist:` から流す。 */
  protagonist?: string | null
  /** 立ち絵の足元アンカー Y 比率 (#308)。`characterY = screenHeight * character_y_ratio`。
   *  内部定数 `CHARACTER_Y_RATIO`（runtime 既定 1.0）と 1:1 対応する per-game 設定。
   *  1.0 = 足が画面下端 / >1.0（例 1.05）= 足が下端より下＝靴が画面外に切れる（ToHeart 式）。
   *  null/undefined のときは runtime 既定 1.0（後方互換）。frontmatter `character_y_ratio:` から流す。
   *  dialog_style: novel/adv 非依存（両モードで同じ足元）。 */
  character_y_ratio?: number | null
  /** 立ち絵の目標表示高さ比率 (#360)。`resting scale = (character_height_ratio × screenHeight) / texture.height`。
   *  高解像度化した立ち絵（例: 2倍リサイズ 696×1396px）を原寸 scale=1 で置くと巨大化するため、
   *  「画面高に対する立ち絵高さの割合」(0..1) を指定すると、元画像が 2 倍でも 4 倍でも画面上の
   *  大きさが不変になるよう自動スケールする（幅はアスペクト比で追従）。runtime で [0.05, 2.0] にクランプ。
   *  null/undefined のときは原寸 scale=1（後方互換の絶対条件）。frontmatter `character_height_ratio:` から流す。
   *  対象は show() の立ち絵のみ（Title/Label/Image は非対象）。fit(#294) 指定時は fit を優先する。 */
  character_height_ratio?: number | null
  /** キャラごとの立ち絵目標表示高さ比率 override (#364)。
   *  `character_height_ratio`（#360）はスクリプト単位の単一値のため、1つのスクリプトに登場する
   *  全キャラの表示高さがテクスチャの縦pxに関わらず同一値に強制収束してしまう（身長差が潰れる）。
   *  キーはキャラクター表示名、値は character_height_ratio と同じ意味の比率。
   *  このマップに該当キャラがいなければ character_height_ratio（スクリプト単位）にフォールバックし、
   *  どちらにも該当しなければ原寸（scale=1）にフォールバックする。
   *  未指定時は空オブジェクト（後方互換）。frontmatter `character_height_ratios:` から流す。 */
  character_height_ratios?: Record<string, number>
  /** 立ち絵の元絵基準の一律スケール (#378)。`sprite.scale = character_scale`（uniform・幅もアスペクト比で追従）。
   *  `character_height_ratio`(#360)/`character_height_ratios`(#364) は**画面基準**で
   *  表示高さ = 値 × screenHeight となり元絵の縦px（texture.height）を割り消すため、身長差を焼き込んだ
   *  立ち絵の身長差が潰れる。character_scale は**元絵基準**で 表示px = 値 × texture.height となり、
   *  元絵の縦px差（身長差）をそのまま出す。runtime で [0.05, 4] にクランプ。非有限/非正は未設定扱い。
   *  優先順位: fit(#294) > character_scale(#378) > character_height_ratios(#364) > character_height_ratio(#360)
   *  > 原寸 scale=1。両方指定なら character_scale を採用。null/undefined で未設定＝下位優先順位へフォールバック
   *  （後方互換）。対象は show() の立ち絵のみ（Title/Label/Image は非対象）。frontmatter `character_scale:` から流す。 */
  character_scale?: number | null
  /** 立ち絵の新規表示・退場フェード時間 (ms)。
   *  null/undefined のときは runtime 既定 700ms（後方互換）。frontmatter `character_fade_ms:` から流す。 */
  character_fade_ms?: number | null
  /** 入場・退場の方向モーション（上手/下手）の徒歩移動所要時間 (ms) (#684)。
   *  `[登場: 名前, 上手から]` / `[退場: 名前, 下手へ]` で方向引数を指定したときだけ使う
   *  （方向引数なしの従来の瞬間表示/フェードには影響しない）。character_fade_ms と同系統の
   *  per-game 設定だが、徒歩移動はフェードより長めが自然なため既定値は別（runtime 既定 1400ms）。
   *  null/undefined のときは runtime 既定。runtime では [0, 5000] にクランプする。
   *  引用符なしの数値で書く（`character_move_ms: 1400`）。frontmatter `character_move_ms:` から流す。 */
  character_move_ms?: number | null
  /** 背景クロスフェード・退場（終劇）フェード時間 (ms) (#407)。character_fade_ms と対称の per-game 設定。
   *  背景の表示（イン）・切り替え（クロスフェード）・退場（アウト）すべてこの時間で動く。
   *  null/undefined のときは runtime 既定 700ms（現行 BACKGROUND_CROSSFADE_MS＝後方互換）。
   *  frontmatter `background_fade_ms:` から流す。 */
  background_fade_ms?: number | null
  /** イベント絵の表示・退場フェード時間 (ms)。
   *  個別の `フェード=` が無い `[イベント絵:]` / `[イベント絵終了]` に使う。
   *  null/undefined のときは runtime 既定 700ms。frontmatter `event_image_fade_ms:` から流す。 */
  event_image_fade_ms?: number | null
  /** イベント絵の遷移モードのプロジェクト単位デフォルト (#599)。`[イベント絵: path, 遷移=...]` の
   *  `遷移`/`transition` kv が明示されていないタグは、ハードコードされた `'Fade'` ではなく
   *  この値をデフォルトとして使う（parser がタグ解析時に解決済みなので、各 `Event.EventImage.transition`
   *  には常にこのデフォルトが反映済みの値が入っている＝GUI/TUI 側で改めて解決し直す必要はない）。
   *  タグ側の明示指定は常にこのデフォルトより優先される。不正値・未指定は既定 `'Fade'`。
   *  frontmatter `event_image_transition:` から流す。Gymnasia のような `遷移=pixelate` 多用作品は
   *  このキーを `"pixelate"` にすることで個別タグ付けを不要にできる。 */
  event_image_transition?: EventImageTransition
  /** 下地ベタ（ステージ最背面 `bgGraphics`）の既定色 (#409)。`#rrggbb`。
   *  最初の背景絵がこの色から `background_fade_ms` でフェードインする（未指定＝黒 `#000000`）。
   *  シーン単位の `[背景色:]`（#273）の上書きとは別スロットで、上書きが無いときの戻り先＝地色。
   *  null/undefined のときは黒。frontmatter `background_color:` から流す per-game 設定。 */
  background_color?: string | null
  /** Skip(S) ボタンを再生 UI に出すか (#310)。true=出す（既定・後方互換）/ false=描画しない。
   *  skip-read-only ロジック（未読は解除）自体は不変。ボタンの有無だけを制御する。
   *  null/undefined のときは runtime 既定 true（出す）。frontmatter `skip_enabled:` から流す。 */
  skip_enabled?: boolean | null
  /** デバッグ HUD（D ボタン）を `/play`（PlayerScreen）に出すか (#310)。
   *  true=出す / null/undefined・false=出さない（本番非表示が既定）。
   *  `/edit`（EditorScreen）は frontmatter 非依存で常時出す（別経路）。
   *  frontmatter `debug_enabled:` から流す。 */
  debug_enabled?: boolean | null
  /** 話者交代 nudge（ぴょこ）を novel で発火させるか (#382)。既定 false＝非発火（opt-in）。`true` で発火。
   *  標準は話者交代時のポーズ差し替えが「今この人」の合図を担うため nudge は不要。欲しい作品だけ
   *  `speaker_nudge: true` で opt-in する。null/undefined/未指定は false 扱い（非発火）。
   *  frontmatter `speaker_nudge:` から流す。 */
  speaker_nudge?: boolean | null
  /** オート再生を最初から ON にするか (#436)。既定 false＝手送り。`true` で起動時からオート ON。
   *  llll-ll-media 等の動画用途では `auto_play: true` を明示する。null/undefined/未指定は false 扱い。
   *  frontmatter `auto_play:` から流す。 */
  auto_play?: boolean | null
  /** SeekBar（シナリオスライダ）のフィル／つまみ色 (#440)。`#rrggbb`。null/undefined/未指定・不正値は
   *  既定の水色 `#a8dadc` にフォールバック。トラック背景（暗いグレー）は据え置き。SeekBar は全ゲーム共有
   *  部品ゆえグローバル変更せず、theo-hayami の金トグル等に揃えたい作品だけ frontmatter で指定する。
   *  frontmatter `seekbar_color:` から流す per-game 設定。 */
  seekbar_color?: string | null
  /** name-name 内部の全画面トグル（右上の三角）の表示 (#1246)。`false` で非表示。null/undefined/未指定は
   *  従来どおり表示（後方互換）。埋め込み先サイトが外側に同種のトグルを持つ作品向け。Novel モードのみ適用。
   *  frontmatter `fullscreen_toggle:` から流す。`fullscreen_toggle_color` とは直交。 */
  fullscreen_toggle?: boolean | null
  /** 全画面トグル三角の塗り色 (#1246)。`#rrggbb`。null/undefined/不正値は既定の金 `#b8934f`。
   *  表示/非表示（`fullscreen_toggle`）・`seekbar_color` とは独立。frontmatter `fullscreen_toggle_color:` から流す。 */
  fullscreen_toggle_color?: string | null
  /** 画面比率に応じて画像/テキストを左右・上下に分割配置する split_layout モード (#442)。
   *  `true` = 横長ではキャラ画像を左半分・テキストウィンドウを右半分、縦長では画像を上半分・
   *  テキストを下半分に固定配置する（Gymnasia 向け）。既存の `dialog_style`（adv/novel、
   *  テキスト送りの挙動）とは独立の軸で、両者は併用できる。
   *  null/undefined・false は従来どおり（画像全面 + テキストオーバーレイ、後方互換）。
   *  frontmatter `split_layout:` から流す。 */
  split_layout?: boolean | null
  /** 文単位の厳密改頁 (#448)。`true` = adv/novel どちらの `dialog_style` でも 1 ページ＝厳密に 1 文に
   *  固定する。novel は既存の行数キャップ式オーバーフロー安全策（1 文だけで maxLinesPerPage を超える
   *  場合はその文単独で1ページ）はそのまま、追加で「1 ページ最大 1 文」を重ねる。adv は markdown 行
   *  単位の `text[]` をやめ、splitIntoSentences 由来の 1 文＝1 ページに切り替える。`dialog_style`
   *  （adv/novel、テキスト送りの挙動）とは独立の軸で、両者は併用できる。
   *  null/undefined・false は従来どおり（後方互換）。frontmatter `sentence_per_page:` から流す。 */
  sentence_per_page?: boolean | null
  /** テクスチャの拡大縮小フィルタを nearest-neighbor（ドット絵向け）にするか (#466)。
   *  `true` = イベント絵・立ち絵（EventImageLayer / CharacterLayer が読み込む全テクスチャ）を
   *  `texture.source.scaleMode = 'nearest'` で拡大表示し、ブロック状のドットを保つ
   *  （Gymnasia の 128x128 ドット絵イベント絵向け）。タイトル画面・終劇オーバーレイの
   *  title.png（TitleOverlay / NovelPlayer が DOM `<img>` で表示する分、#553）にも同じ狙いで
   *  `image-rendering: pixelated` を適用する（PixiJS の scaleMode とは別経路の CSS 側実装）。
   *  null/undefined・false は従来どおり `'linear'`（滑らか、theo-hayami 等の塗り絵向け・後方互換）。
   *  frontmatter `pixel_art:` から流す。 */
  pixel_art?: boolean | null
  /** standalone 再生（埋め込みでない `/play/...` 直接オープン）時のプレイヤーヘッダ（戻る＋タイトル）
   *  の出し方 (#519)。`"visible"`（既定・後方互換＝ヘッダを出す）/ `"hidden"`（完全非表示）/
   *  `"collapsed"`（折りたたみ。普段は隠れているが操作で一時的に展開できる）の3択。
   *  iframe 埋め込み判定（`isEmbedded()`、#392）とは独立の軸——埋め込み時は本設定に関係なく
   *  従来どおりヘッダを出さない。null/undefined・未知値は `"visible"` にフォールバック
   *  （`dialog_style` と同じ後方互換パターン）。frontmatter `header:` から流す。 */
  header?: string | null
  /** フルキャンバス画像表示モード (#530)。`true` = テキストウィンドウ（DialogBox/ChoiceOverlay）を
   *  完全に隠し、イベント絵をアスペクト比を保ったままキャンバス全幅で contain 表示する
   *  （cover-fit のクロップはしない）。画像の高さが表示可能高さを超える場合は追加の縮小をせず
   *  縦スクロールで見せる（スクロール可能なときは画面下端に小さなヒントを表示する、#547 must1）。
   *  `split_layout`（左右/上下 50/50 固定）や `EventImage.back = Hide`（背景/立ち絵のみ隠す）
   *  とは別軸のレイアウトモード。
   *
   *  **TUI版との関係に注意（#547 should3）**: TUI版にも `fullscreen_image` という語が出てくる
   *  機構（`Config.splash.logo_image` 由来のスプラッシュ画面専用描画、`tui/src/ui.rs`）がある
   *  が、これは script.md frontmatter 由来のこのフィールドとは疎結合の別物で「対になる実装」
   *  ではない。TUI 側はこのフィールド（共有 parser クレートの `Document.fullscreen_image`）を
   *  一切参照しない（TUI にとっては死んだフィールド）。このフィールドは GUI 側だけが読み、
   *  document 単位で script.md 中のあらゆる `[イベント絵:]` に効く（起動時スプラッシュに
   *  限らない）。
   *
   *  null/undefined・false は従来どおり（後方互換）。frontmatter `fullscreen_image:` から流す。 */
  fullscreen_image?: boolean | null
  /** テロップ帯の予約 (#674)。重なり回避は動的にしない方針（kako-jun 2026-09-07）。`true` のとき
   *  `dialog_style: novel` の本文領域の下端をテロップ帯1段ぶん＋下部丸ボタン行ぶん
   *  （`computeTelopBottomReserveHeight(font_size)`、#677）上げ、改頁計算もその縮小後の領域で行う。
   *  `位置=右上|左上` のテロップのみを使う作品は不要（`false`のまま）。
   *  null/undefined・false は従来どおり（テロップは本文の上に半透明で重なる）。
   *  frontmatter `telop_reserve:` から流す。 */
  telop_reserve?: boolean | null
  /** RPG 戦闘画面のレイアウト (#736)。`"front"`（既定・後方互換）/ `"side"`（FF 系サイドビュー）。
   *  null/undefined・未知値は `"front"` にフォールバック（`header` と同じ後方互換パターン）。
   *  frontmatter `battle_layout:` から流す。 */
  battle_layout?: string | null
  /** RPG 戦闘画面の背景画像パス (#736)。null/undefined は従来どおりフィールドを暗くして残す。
   *  frontmatter `battle_background:` から流す。 */
  battle_background?: string | null
  /** RPG 戦闘スプライトの表示スタイル (#737)。`"none"`（既定・素材そのまま）/ `"acrylic"`（アクリルスタンド風）。
   *  null/undefined・未知値は `"none"` にフォールバック。GUI 専用（TUI は読まない）。
   *  frontmatter `sprite_style:` から流す。 */
  sprite_style?: string | null
  /** アクスタの台座の丸の奥側の縁 (#1187)。`"same"`（既定・手前と同じ濃さ）/ `"thin"`（奥側を薄い線にして透けて見せる）。frontmatter `sprite_style_base_back_edge:` から流す。GUI 専用。 */
  sprite_style_base_back_edge?: string | null
  /** RPG 戦闘画面のウィンドウ配色テーマ (#744)。`"dark"`（既定・現行の半透明黒）/ `"ff-blue"`（FF 風の青い帯状グラデーション＋白文字に黒い影）。
   *  null/undefined・未知値は `"dark"` にフォールバック。GUI 専用（TUI は読まない）。
   *  frontmatter `window_style:` から流す。 */
  window_style?: string | null
  /** RPG 戦闘背景の彩度・明度を表示時のフィルタで落とすか (#753)。`"on"`（既定）/ `"off"`。
   *  null/undefined・未知値は `"on"` にフォールバック。GUI 専用（TUI は読まない）。
   *  frontmatter `battle_background_tone:` から流す。 */
  battle_background_tone?: string | null
  /** RPG 戦闘背景の被写界深度（DoF）風の手前ぼかし (#753)。`"on"` / `"off"`（既定）。
   *  null/undefined・未知値は `"off"` にフォールバック。GUI 専用（TUI は読まない）。
   *  frontmatter `battle_background_dof:` から流す。 */
  battle_background_dof?: string | null
  /** RPG 戦闘ログの 1 文字ずつ表示 (#755)。`"on"` / `"off"`（既定）。
   *  null/undefined・未知値は `"off"` にフォールバック。GUI 専用（TUI は読まない）。
   *  frontmatter `battle_log_typewriter:` から流す。 */
  battle_log_typewriter?: string | null
  /** RPG 戦闘画面の地平線の高さ (#747)。画面高さに対する比（0〜1 の数値文字列）。`battle_perspective` が 0 超のときだけ効く。
   *  GUI 専用（TUI は読まない）。frontmatter `battle_horizon:` から流す。 */
  battle_horizon?: string | null
  /** RPG 戦闘画面の遠近の強さ (#747)。0（既定・平面）〜1 の数値文字列。0 超で奥行きが有効。
   *  frontmatter `battle_perspective:` から流す。 */
  battle_perspective?: string | null
  /** RPG 戦闘画面の前景レイヤー画像パス (#747)。frontmatter `battle_foreground:` から流す。 */
  battle_foreground?: string | null
  /** RPG 戦闘の ATB 方式の有効化 (#205)。`"on"` / `"off"`（既定）。frontmatter `battle_atb:` から流す。GUI 専用（TUI は読まない）。 */
  battle_atb?: string | null
  /** RPG 戦闘の ATB の進行方式 (#205)。`"wait"`（既定）/ `"active"`。`battle_atb: on` のときだけ効く。frontmatter `battle_atb_mode:` から流す。 */
  battle_atb_mode?: string | null
  /** RPG 戦闘（`battle_layout: side`）の敵の見えないグリッド (#839)。`列数x行数`（例 `6x2`）の生文字列。frontmatter `battle_enemy_grid:` から流す。不正値・未指定は無効（従来の配置）。解釈は `enemyGrid.ts` の `normalizeEnemyGrid`。GUI 専用。 */
  battle_enemy_grid?: string | null
  /** 敵の絵とメッセージ窓の重なり許容量 (#838 / #839)。0〜0.5 の数値文字列。frontmatter `battle_enemy_window_overlap:` から流す。不正値・未指定は既定 0.25。GUI 専用。 */
  battle_enemy_window_overlap?: string | null
  /** 敵グリッドの縦位置 (#1178)。`"center"`（領域の縦中央）/ `"bottom"`（下端そろえ・既定）。frontmatter `battle_enemy_grid_align:` から流す。不正値・未指定は bottom。`battle_enemy_grid` が有効なときだけ効く。GUI 専用。 */
  battle_enemy_grid_align?: string | null
  /** 敵グリッドの水平の広がり (#1178)。`"normal"`（既定）/ `"wide"`。frontmatter `battle_enemy_grid_extent:` から流す。不正値・未指定は normal。GUI 専用。 */
  battle_enemy_grid_extent?: string | null
  /** 足元が下のパネルに隠れてよい量 (#1178)。0〜0.5 の数値文字列。frontmatter `battle_enemy_window_overlap_bottom:` から流す。不正値・未指定は 0。GUI 専用。 */
  battle_enemy_window_overlap_bottom?: string | null
  /** 味方の斜め一列の並び (#1178)。`"default"`（既定）/ `"tall"`。frontmatter `battle_party_layout:` から流す。不正値・未指定は default。GUI 専用。 */
  battle_party_layout?: string | null
  /** 戦闘の窓で入り切らない文字の扱い (#1183)。`"ellipsis"`（既定・末尾を「…」で省略）/ `"scroll"`（窓の幅でクリップしてゆっくり横スクロール）。frontmatter `battle_text_overflow:` から流す。不正値・未指定は ellipsis。GUI 専用。 */
  battle_text_overflow?: string | null
  /** 内部トレースログ (#1197)。`"on"`（端末の中だけに直近の出来事を記録する。取り出しはコンソール `window.nameNameTrace.dump()` か URL の `?trace`）/ `"off"`（既定・何も記録しない）。frontmatter `trace:` から流す。不正値・未指定は off。他のキーとは独立。GUI 専用。 */
  trace?: string | null
  /** ATB で満タンの味方が複数のとき、味方のタップで入力キャラを切り替える (#1195)。`"off"`（既定）/ `"on"`。frontmatter `battle_atb_switch:` から流す。`battle_atb: on` のときだけ効く。不正値・未指定は off。GUI 専用。 */
  battle_atb_switch?: string | null
  /** 戦闘の対象選択・番の印の出し方 (#1189)。`"off"`（既定＝従来）/ `"ff"`（対象は手だけで指し〔手は敵の左から右向き〕、敵名窓の対象の行は明るい帯で強調して手は出さない。番は頭上の ▼ と名前の左の ▶ で示し、▷ は出さない。side のみ）。frontmatter `battle_target_cursor:` から流す。不正値・未指定は off。GUI 専用。 */
  battle_target_cursor?: string | null
  /** 味方の瀕死ポーズ（weak）に切り替える HP 割合の閾値 (#1194)。0〜1 の数値（生文字列。HP 割合がこの値未満のとき待機姿を weak に）。frontmatter `battle_weak_threshold:` から流す。不正値・未指定は出さない（従来）。GUI 専用。 */
  battle_weak_threshold?: string | null
  /** 一枚絵フィールドの会話窓の文字サイズ (#1184)。`"normal"`（既定＝従来）/ `"battle"`（戦闘のメッセージ窓と同じ大きさ）。frontmatter `dialog_font_size:` から流す。`window_style` を書いた作品の窓だけに効く。GUI 専用。 */
  dialog_font_size?: string | null
  /** 一枚絵フィールドの会話窓の高さ (#1184)。画面高さに対する比（上限 0.6・下限は文字サイズで決まる）（既定 0.28）。frontmatter `dialog_window_height:` から流す。GUI 専用。 */
  dialog_window_height?: string | null
  /** 一枚絵フィールドの会話窓の話者名の見せ方 (#1184)。`"inline"`（既定＝従来）/ `"large"` / `"plate"`。frontmatter `dialog_name_style:` から流す。GUI 専用。 */
  dialog_name_style?: string | null
  /** RPG 戦闘の演出方式 (#745)。`"dq"`（既定・現行の見た目と挙動）/ `"ff"`（FF 式: 攻撃モーション・ダメージ数字・技名だけのメッセージ窓）。frontmatter `battle_presentation:` から流す。GUI 専用（TUI は読まない）。 */
  battle_presentation?: string | null
  /** フィールドメニューでどうぐ・まほうを使って成功したときの文 (#1185)。`"on"`（既定）/ `"off"`。frontmatter `field_menu_use_message:` から流す。失敗の文は対象外。GUI 専用（一枚絵フィールド）。 */
  field_menu_use_message?: string | null
  /** フィールドメニューのステータス画面の配置 (#1191)。`"line"`（既定・従来の 1 列）/ `"ff"`（FF5・FF6 風に領域へ分ける）。frontmatter `field_menu_status_layout:` から流す。GUI 専用（一枚絵フィールド）。 */
  field_menu_status_layout?: string | null
  /** フィールドメニューの経験値の表示 (#1186)。`"off"`（既定・従来）/ `"on"`（左のパーティ枠に「次のレベルまで」を常に、ステータス画面に「けいけんち」「次のレベルまで」）。経験値表を持たないキャラには出さない。frontmatter `field_menu_exp:` から流す。GUI 専用（一枚絵フィールド）。不正な値は警告して off */
  field_menu_exp?: string | null
  /** フィールドの感情吹き出しの設定 JSON のパス (#943)。frontmatter `field_emotions:` から流す。中身は種類名 → 絵の宣言（一枚絵フィールドの `emotions` と同じ検証）。不正は警告して無視、未指定は吹き出しなし。GUI 専用。 */
  field_emotions?: string | null
  /** 戦闘のエフェクト重ね (#936) の設定 JSON のパス (#941)。frontmatter `battle_effects:` から流す。中身は種類名 → シート宣言（戦闘の設定 JSON の `effects` と同じ検証）。不正は警告して無視、未指定はエフェクトなし。GUI 専用。 */
  battle_effects?: string | null
  /** RPG 戦闘のコマンド窓の配置 (#204)。`"grid"`（既定・2x2）/ `"cross"`（十字）。frontmatter `battle_command_layout:` から流す。GUI 専用。 */
  battle_command_layout?: string | null
  /** RPG 戦闘のコマンド表示名の上書き (#204)。`attack=斬る, spell=魔石` 形式の生文字列。frontmatter `battle_command_labels:` から流す。GUI 専用。 */
  battle_command_labels?: string | null
  /** RPG 戦闘のコマンドの構成と順序 (#873)。`skill, spell, item, escape` 形式の生文字列。frontmatter `battle_commands:` から流す。GUI 専用。 */
  battle_commands?: string | null
  /** RPG 戦闘の開始・終了の画面遷移 (#830)。`"none"`（既定・現行の挙動）/ `"ff"`（開始=操作キャラ付近を2段でズームして暗転、終了=黒を経由してフェードで戻る）/ `"ff-mosaic"`（`ff` に暗さ連動のモザイクを足す）。frontmatter `battle_transition:` から流す。GUI 専用（TUI は読まない）。 */
  battle_transition?: string | null
  /** RPG 戦闘モーションのプリセット (#956)。`"default"`（現行）/ `"snappy"`（キビキビ）。生文字列で透過し、不正値は frontend が警告して default に倒す。`battle_presentation: ff` のときだけ効く。frontmatter `battle_motion:` から流す。GUI 専用。 */
  battle_motion?: string | null
  /** RPG 戦闘の敵名ウィンドウ (#954)。`"window"` のとき、FF 風戦闘（`battle_layout: side` + `battle_presentation: ff`）でコマンド窓の右隣に敵名の窓を出す（同名は「名前 ×N」）。生文字列で透過し、不正値は frontend が警告して無効にする。frontmatter `battle_enemy_list:` から流す。GUI 専用。 */
  battle_enemy_list?: string | null
  chapters: EventChapter[]
}

/** エディタでの編集位置を示す参照（章インデックス、シーンインデックス、イベントインデックス） */
export interface EventRef {
  chapterIdx: number
  sceneIdx: number
  eventIdx: number
}

export type EditableDialogField = 'character' | 'expression' | 'text'
export type EditableNarrationField = 'text'

/** `[仲間移動:]` `[仲間配置:]` の 1 人分 (#1269)。parser の PartyPosition と同期する。座標は背景 px */
export interface PartyPosition {
  name: string
  x: number
  y: number
  speed?: number
  direction?: Direction
}

/**
 * RPG イベントコマンド (#197)。parser の EventCommand と同期する。
 */
export type EventCommand =
  | { type: 'NpcMove'; npc: string; x: number; y: number; speed?: number; direction?: Direction }
  | { type: 'Wait'; ms: number }
  /** 一枚絵フィールドの仲間を同時に歩かせる (#1269)。`[仲間移動: …]`。全員が着くまで待つ */
  | { type: 'PartyMove'; members: PartyPosition[] }
  /** 仲間を歩かせず置く (#1269)。`[仲間配置: …]`（場面転換型） */
  | { type: 'PartyPlace'; members: PartyPosition[] }
  /** 仲間が主人公へ歩いて重なり消える (#1269)。`[仲間合流]` */
  | { type: 'PartyMerge' }
  | { type: 'Dialog'; character?: string; text: string[] }
  | { type: 'Narration'; text: string[] }
  /** フラグを立てる (#1069)。`[フラグ: name = value]`（ノベルと同じ） */
  | { type: 'Flag'; name: string; value: FlagValue }
  /** 条件分岐 (#1069)。`[条件: flag] … [/条件]`。実行がここに来たときのフラグで判定する */
  | { type: 'Condition'; flag: string; commands: EventCommand[] }
  /** 別の `[イベント 名前]` へ移る (#1069)。`[ジャンプ: 名前]` */
  | { type: 'Jump'; target: string }
  /** 選択肢 (#1069)。`[選択] … [/選択]`。行き先は `[イベント 名前]` の名前 */
  | { type: 'Choice'; options: ChoiceOption[]; columns?: number | null }
  /** 脚本制御の戦闘 (`[戦闘 id]`、#741) を始めて、終わるまで待つ。`[戦闘: id]` */
  | { type: 'Battle'; id: string }
  /** 一枚絵フィールドで店を開き、閉じるまで待つ (#1085)。`[買い物: id, id]`。items は `[アイテム]` の id */
  | { type: 'Shop'; items: string[] }
  /** フィールドの感情吹き出し (#946)。`[感情: 対象, 種類(, 持続=ms)]`。表示後すぐ次へ進む（待たない） */
  | { type: 'Emotion'; target: string; kind: string; duration_ms?: number }
  /** フィールドを終える (#1100)。`[フィールド終了]`。呼び出し位置へ戻らず、`[フィールド: …]` の次の行へ進むだけ */
  | { type: 'FieldEnd' }
  /** ワープ先を呼ぶ (#1102)。`[ワープ: 名前]`（`[イベント]` 内専用）。`[ワープ 名前 → …]` の宣言を名前で指す */
  | { type: 'Warp'; id: string }
  /** 一枚絵フィールドの別の場面へ移る (#1072)。`[場面移動: 場面ID @x,y 向き=左]`（`[イベント]` 内専用）。x,y は parser では任意だが、フィールドの実行では必須（x か y が無ければ警告して移動しない） */
  | { type: 'SceneMove'; scene: string; x?: number; y?: number; direction?: Direction }
