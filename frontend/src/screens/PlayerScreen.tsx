import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import NovelPlayer, { type NovelPlayerHandle } from '../components/NovelPlayer'
import RPGPlayer from '../components/RPGPlayer'
import FieldPlayer from '../components/FieldPlayer'
import type { Event, EventDocument, EventScene, FlagValue } from '../types'
import type { RPGProject } from '../types/rpg'
import { parseMarkdown } from '../wasm/parser'
import { findRpgSceneIndex, rpgProjectFromDoc } from '../game/rpgProjectFromDoc'
import { collectPreRpgNovelEvents, hasPlayableNovelEvent } from '../game/preRpgNovel'
import { fieldEntryOfDoc } from '../field/fieldEntryOfDoc'
import { docsOf } from '../field/fieldPlayDeps'
import { repoSavePath } from '../field/repoSave'
import type { FieldSourceDoc } from '../field/fieldNotation'
import { ApiError, createApiClient, type ProjectInfo, type ScriptInfo } from '../api/client'
import { clearReadProgress, hasAnyReadProgress } from '../game/readProgress'
import { useT } from '../i18n/useT'
import { createTranslator } from '../i18n'
import {
  intermissionCandidatePaths,
  parseLangQuery,
  resolveProjectLang,
  scriptsDirFor,
} from '../game/langQuery'
import { parseSceneQuery } from '../game/sceneQuery'
import { parseThemeQuery } from '../game/themeQuery'
import { parseDebugQuery } from '../game/debugQuery'
import type { InitialEntryReport } from '../game/initialEntry'
import { useVisualViewportHeight } from '../utils/useVisualViewportHeight'
import { isEmbedded } from '../utils/isEmbedded'
import {
  getCachedParsedScriptDocument,
  getCachedScriptContent,
  putCachedParsedScriptDocument,
  putCachedScriptContent,
} from '../game/scriptContentCache'
import {
  basename,
  buildSceneIndex,
  buildSceneLangIndex,
  flattenDocumentScenes,
  resolveMissingSceneAcrossDocs,
  withInheritedEventImageTransition,
  warnDuplicateSceneIds,
} from '../game/crossFileScenes'

// kako-jun/name-name#108: 一般ユーザー向けの再生専用画面。
//   - 編集 UI / 保存 / アセット管理 / デバッグは一切表示しない
//   - スクリプトは **main ブランチ**を参照する
//     （ADR #105: 一般ユーザーは未完成原稿（develop）を見ない）
//   - 戻るボタンとタイトル表示のみのシンプルなヘッダー
//   - データ取得失敗時は「ゲームデータが見つかりません」を表示
//
// #284: エントリ MD の解決規則。
//   listScripts で全 .md を列挙し、**path の basename が `script.md` のもの**を
//   エントリ（開始 MD）とする。これでハブが直下 `script.md` でも
//   `content/scripts/ja/script.md`（theo-hayami の言語別置き場所）でも解決できる。
//   basename 一致が無ければ sort 済み先頭をエントリにする。
//
// #1247: 脚本は言語ごとの置き場所（scriptsDirs）にある。`?lang=en` を listScripts に渡すと、
//   その言語の脚本が優先され、訳が無いものは fallbackLang の同じ相対パスで代替される。
//   `?lang=` 未指定は fallbackLang（ブラウザ言語は見ない）。シーン ID は言語間で同一なので、
//   `?scene=`・confinement・ジャンプは言語によらず同じ。並び順は置き場所からの相対パス
//   （relPath）で決めるので、言語が混ざってもエントリ・遅延ロード順は変わらない。
const SCRIPT_BASENAME = 'script.md'
const PUBLIC_BRANCH = 'main'

/** standalone 再生時のプレイヤーヘッダの出し方 (#519)。iframe 埋め込み判定（isEmbedded()）とは
 *  独立の軸で、`!embedded` のときだけ意味を持つ（embedded は本設定に関係なく常にヘッダ非表示）。 */
type HeaderMode = 'visible' | 'hidden' | 'collapsed'

/**
 * frontmatter `header:` の生文字列を HeaderMode に正規化する (#519)。
 * `dialog_style` と同じ後方互換パターン: parser は値をバリデーションせず透過するため、
 * 不正値・未指定（null/undefined）はここで `visible`（既定・従来どおりヘッダを出す）に倒す。
 */
function normalizeHeaderMode(value: string | null | undefined): HeaderMode {
  if (value === 'hidden' || value === 'collapsed') return value
  return 'visible'
}

interface PlayerScreenProps {
  projectName: string
  apiBaseUrl: string
  onBack: () => void
}

/**
 * EventDocument を NovelPlayer 用のフラット Event[] に変換する。
 * EditorScreen の同名関数と同じ整形（最初のシーン以外の前に SceneTransition を挟む）。
 * #108 の本格統合時に共通化予定。
 *
 * #284: これがエントリ MD の **通常再生ストリーム**。全シーンを 1 本に線形連結する
 * ことで、advance() が scene1 → scene2 → … と自動進行する（多シーン作品の線形再生を
 * 維持する経路。M2 退行修正の本体）。クロスファイルのシーンジャンプ索引は別建ての
 * `flattenDocumentScenes`（jumpSceneIndex）で供給する。
 */
function flattenDocumentEvents(doc: EventDocument): Event[] {
  const events: Event[] = []
  let first = true
  for (const chapter of doc.chapters) {
    for (const scene of chapter.scenes) {
      if (!first) {
        events.push('SceneTransition')
      }
      first = false
      events.push(...scene.events)
    }
  }
  return events
}

/**
 * 対象 sceneId が属する doc（script ファイル）自身のシーンID一覧を返す (#386 confinement)。
 *
 * `?scene=` ディープリンク単独埋め込みでは、対象ファイル外（hub・他ファイル）への choice
 * ジャンプが埋め込みの外側の内容を漏らしてしまう（theo-hayami #20 の「他ファイルへは
 * HTML リンクで、埋め込み内の choice では遷移しない」という設計と矛盾する）。この一覧を
 * `startFrom({ confinedSceneIds })` に渡し、圏外へのジャンプを終劇として扱わせる。
 *
 * entry doc（hub。`entryPath` が指すファイル）は候補から除外する (#386 修正2)。
 * `?scene=` が hub 自身の sceneId を指した場合、confinement を hub のシーン集合に
 * してしまうと、hub → 各お題への通常 choice 遷移まで軒並み「圏外」＝即終劇になり、
 * 汎用フローを壊す。hub 自身が指定された場合は null を返し、呼び出し側は confinement を
 * 有効化しない（無制限フロー扱い）という割り切りにする。
 *
 * それ以外で見つからなければ null（呼び出し側は confinement を有効化しない＝無制限のまま）。
 * sceneId は全 MD でグローバル一意が前提（warnDuplicateSceneIds 参照）なので、
 * 最初に見つかった（entry 以外の）doc をそのまま採用する。
 */
function findConfinedSceneIds(
  targetSceneId: string,
  docs: Map<string, EventDocument>,
  entryPath: string | null
): string[] | null {
  for (const [path, doc] of docs) {
    if (path === entryPath) continue // hub 自身は confinement の対象にしない
    const ids = flattenDocumentScenes(doc).map((s) => s.id)
    if (ids.includes(targetSceneId)) return ids
  }
  return null
}

function PlayerScreen({ projectName, apiBaseUrl, onBack }: PlayerScreenProps) {
  const viewportHeight = useVisualViewportHeight()
  // iframe 埋め込み表示か (#392)。マウント中は不変なので state 化せずレンダー時に一度評価する。
  const embedded = isEmbedded()
  // プレイヤーの見た目テーマ (#394)。App の darkMode（エディタ UI 用トグル）ではなく
  // `?theme=` で決める。既定は dark で、キャンバスの黒 (0x000000) にロード画面を継ぎ目なく
  // 繋ぐ。theo-hayami のようなライトな埋め込み先だけが `?theme=light` を明示する。
  // isEmbedded() 同様マウント中は不変なのでレンダー時に一度評価する。
  const playerDark = parseThemeQuery(window.location.search) === 'dark'
  // #656: `?debug_scene=`/`?debug_script=`（#652 のデバッグ起点。`?scene=` の confinement 付き
  // 解決とは別経路で、NovelPlayer 側の mount effect が独自に `parseDebugQuery` → `startFrom`/
  // `playScript` する）が指定されている場合もタイトル画面を出さない。従来は `startSceneId`
  // （`?scene=` 専用・下記 #386）だけを見ていたため、`?debug_scene=` 単独指定時にタイトル画面が
  // 誤って表示され、「つづきから」（hasQuickSave()=false 時）/「はじめから」の
  // startFrom({}) が NovelPlayer 側で既に startFrom 済みのデバッグ位置を握りつぶしていた
  // （#656 の実機報告: つづきからが常に10択のハブから始まる／読書中に突然 to be continued になる）。
  // debug_scene/debug_script の値は startSceneId には混ぜない。`?debug_scene=` が解決できた場合に
  // confinement が外れる（#726、後勝ち。#652 の設計どおり debug は confinement なし）のは、NovelPlayer の
  // 初期入場（`resolveInitialEntry`）が `?debug_scene=` を `confinedSceneIds: null` で先に試すため (#734)。
  // ここでは「タイトル画面を出すか」の判定だけを分離して拡張する。isEmbedded()/playerDark と同じく
  // マウント中は不変なのでレンダー時に一度評価する。
  const hasDebugStart = parseDebugQuery(window.location.search) !== null
  const api = useMemo(() => createApiClient({ baseUrl: apiBaseUrl }), [apiBaseUrl])
  // doc: エントリ MD のドキュメント。通常再生ストリーム（線形 events）の供給元であり、
  // かつ RPG 判定・aspect_ratio / choice_style / font_family 等の per-game 設定の
  // 供給元でもある (#284 S1)。これらは作品単位の設定なので **エントリ MD に従う**。
  // サブ MD 側の frontmatter 設定は採用しない。RPG シーンも既定では採用しないが、
  // `?scene=` で名指しされた RPG シーンだけは対象 doc から導出する (#1284、下記 deepLinkRpgScene)。
  const [doc, setDoc] = useState<EventDocument | null>(null)
  // allScenes: 全 .md（エントリ + 各シナリオ）の全シーンを連結したもの (#284)。
  // NovelPlayer に jumpSceneIndex= で渡すと NovelRenderer.allScenes が埋まり、
  // 通常再生（events= の線形ストリーム）を変えないまま、クロスファイルのシーンジャンプ
  // （→ シーンID）・セーブ復元・debug startFrom がファイル横断で解決する。
  // #667: 初回ロード後にプレイ中 resolveMissingScene() が遅延ロードした追加ルートも、
  // ここ（React state）へ同時に反映する。fluid（aspect_ratio: auto）プロジェクトで
  // NovelPlayer が再マウントされる際、渡す props はこの state のスナップショットに
  // なるため、遅延ロード分を反映し忘れると新レンダラーが現在ルートを見失う。
  const [allScenes, setAllScenes] = useState<EventScene[]>([])
  // シーン ID → そのシーンが属する脚本ファイルの言語 (#1255)。本文のテキスト規則
  // （折り返し・文分割）はエントリ言語ではなくシーンの言語で決まるため、allScenes と
  // 同じタイミングで再構築して NovelPlayer へ渡す。
  const [sceneLangs, setSceneLangs] = useState<Record<string, string>>({})
  const [projectInfo, setProjectInfo] = useState<ProjectInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadDebugInfo, setLoadDebugInfo] = useState<string[]>([])
  // script.md がまだリポに無い「未投入」状態。エラーではなく案内として扱う。
  const [unpopulated, setUnpopulated] = useState(false)
  // `?scene=<sceneId>` の解決結果 (#386)。対象 sceneId が属する script を事前ロードして
  // allScenes に反映できた場合だけ sceneId を保持する。見つからない/未指定は null＝
  // NovelPlayer には initialSceneId を渡さず、現行どおりエントリ（ハブ）から開始する。
  const [startSceneId, setStartSceneId] = useState<string | null>(null)
  // confinement（在圏）一覧 (#386)。startSceneId が解決できた（＝?scene= ディープリンク単独
  // 埋め込みモード）ときだけ、対象 script ファイル自身の sceneId 一覧を持つ。null は
  // 制限なし＝通常のハブ経由フロー（listScripts 不能の単一ファイルフォールバックも、
  // 元々ファイルをまたげないため null のままでよい）。
  const [confinedSceneIds, setConfinedSceneIds] = useState<string[] | null>(null)
  // `?scene=` が RPG シーンを名指しした場合の RPG 導出対象 (#1284)。そのシーンを含む
  // doc（エントリとは限らない）と sceneId を保持する。null（未指定・ノベルシーン指定・
  // 未解決）は従来どおりエントリ doc の最初の RPG シーンから導出する。設定されるのは
  // ロード中の非同期継続内で、setStartSceneId と同じタイミング（loading=false の
  // 最初のレンダー時点で確定済み）。
  const [deepLinkRpgScene, setDeepLinkRpgScene] = useState<{
    doc: EventDocument
    sceneId: string
  } | null>(null)
  // 初期入場の結果を HUD に出す (#734)。`?debug_scene=` の解決は NovelPlayer の初期入場
  // （`startFrom` の遅延ロード）が行うので、ここでは結果の通知を受けて1行足すだけ。
  const handleInitialEntry = useCallback(
    (report: InitialEntryReport) => {
      const debugScene = report.debugScene
      if (!debugScene) return
      const outcome = debugScene.entered
        ? 'resolved'
        : startSceneId
          ? 'not found (ignored)'
          : 'not found (fallback to entry)'
      setLoadDebugInfo((prev) => [
        ...prev.filter((line) => !line.startsWith('debug_scene:')),
        `debug_scene: ${debugScene.sceneId} → ${outcome}`,
      ])
    },
    [startSceneId]
  )
  const sortedPlayablePathsRef = useRef<string[]>([])
  const scriptInfoByPathRef = useRef<Map<string, ScriptInfo>>(new Map())
  // hidden を含む全 .md の一覧 (#1135)。フィールド作品の設定(data.md など hidden)を読むために持つ。
  // sortedPlayablePathsRef(ノベルの遅延ロード候補)には混ぜない = ノベルの解決順を変えない
  const allScriptsRef = useRef<ScriptInfo[]>([])
  const entryPathRef = useRef<string | null>(null)
  const loadedDocsRef = useRef<Map<string, EventDocument>>(new Map())
  const loadingDocsRef = useRef<Map<string, Promise<EventDocument | null>>>(new Map())
  // タイトル画面の「設定」ボタン (#643): NovelPlayer が公開する命令的 API（openSettings）を
  // 呼ぶための ref。ゲーム内 ⚙ ボタンと同じ設定パネルをタイトルを閉じずに開く。
  const novelPlayerRef = useRef<NovelPlayerHandle>(null)

  // タイトル画面の表示状態 (#141)
  const [titleDismissed, setTitleDismissed] = useState(false)
  // 「つづきから」で開始した場合 true: ゲーム開始直後にスキップモードで未読位置まで進める
  const [startWithSkip, setStartWithSkip] = useState(false)

  // intermission.md 専用シーン (#404)。`assets/scripts/intermission.md`（配置していないプロジェクトは
  // 404 で黙ってスキップ＝完全オプトイン）を取得・parse できた場合だけ非 null になる。
  // NovelPlayer に渡し、NovelRenderer.setIntermissionScene 経由で endStory() の消去後に一度だけ
  // 描画されるタブローとして使われる。
  const [intermissionScene, setIntermissionScene] = useState<{
    events: Event[]
    backgroundFadeMs: number | null
    characterFadeMs: number | null
    eventImageFadeMs: number | null
  } | null>(null)

  const loadScriptDoc = useCallback(
    async (path: string): Promise<EventDocument | null> => {
      const cached = loadedDocsRef.current.get(path)
      if (cached) return cached
      const inFlight = loadingDocsRef.current.get(path)
      if (inFlight) return inFlight

      const promise = (async () => {
        const scriptInfo = scriptInfoByPathRef.current.get(path)
        const cacheKey = scriptInfo?.sha
          ? {
              projectName,
              ref: PUBLIC_BRANCH,
              path,
              sha: scriptInfo.sha,
            }
          : null
        let markdown: string | null = null
        let loadedFromPersistentCache = false

        if (cacheKey) {
          const cachedDoc = await getCachedParsedScriptDocument(cacheKey)
          if (cachedDoc) {
            loadedDocsRef.current.set(path, cachedDoc)
            return cachedDoc
          }

          markdown = await getCachedScriptContent(cacheKey)
          loadedFromPersistentCache = markdown !== null
        }

        if (markdown === null) {
          const contents = await api.getContents(projectName, path, PUBLIC_BRANCH)
          markdown = contents.content || ''
          const sha = cacheKey?.sha ?? contents.sha
          if (sha) {
            void putCachedScriptContent(
              {
                projectName,
                ref: PUBLIC_BRANCH,
                path,
                sha,
              },
              markdown
            )
          }
        }

        // kako-jun/name-name#607: エントリ以外のドキュメントは、自身が `event_image_transition:`
        // を宣言していない限りエントリの実効値を継承させる（withInheritedEventImageTransition
        // 参照）。エントリ自身（path === entryPathRef.current）は対象外
        // （自分自身の frontmatter が既にその値そのものなので注入不要、かつロード中で
        // まだ loadedDocsRef に無い可能性がある）。
        const inheritedTransition =
          path === entryPathRef.current
            ? null
            : (loadedDocsRef.current.get(entryPathRef.current ?? '')?.event_image_transition ??
              null)

        try {
          const parsed = await parseMarkdown(
            withInheritedEventImageTransition(markdown, inheritedTransition)
          )
          loadedDocsRef.current.set(path, parsed)
          if (cacheKey) void putCachedParsedScriptDocument(cacheKey, parsed)
          return parsed
        } catch (err) {
          if (!loadedFromPersistentCache) throw err

          console.warn(`PlayerScreen: cached script ${path} failed to parse; refetching`, err)
          const contents = await api.getContents(projectName, path, PUBLIC_BRANCH)
          const freshMarkdown = contents.content || ''
          const sha = cacheKey?.sha ?? contents.sha
          if (sha) {
            void putCachedScriptContent(
              {
                projectName,
                ref: PUBLIC_BRANCH,
                path,
                sha,
              },
              freshMarkdown
            )
          }
          const parsed = await parseMarkdown(
            withInheritedEventImageTransition(freshMarkdown, inheritedTransition)
          )
          loadedDocsRef.current.set(path, parsed)
          if (cacheKey) void putCachedParsedScriptDocument(cacheKey, parsed)
          return parsed
        }
      })()
        .catch((err) => {
          console.warn(`PlayerScreen: failed to load script ${path}:`, err)
          return null
        })
        .finally(() => {
          loadingDocsRef.current.delete(path)
        })
      loadingDocsRef.current.set(path, promise)
      return promise
    },
    [api, projectName]
  )

  const resolveMissingScene = useCallback(
    (sceneId: string): Promise<EventScene[] | null> =>
      // 遅延ロードの本体はエディタのプレビューと共通（game/crossFileScenes.ts, #778）。
      resolveMissingSceneAcrossDocs({
        sceneId,
        entryPath: entryPathRef.current,
        sortedPaths: sortedPlayablePathsRef.current,
        // 毎回 ref を読む（プロジェクト再読込で loadedDocsRef が差し替わっても空回りしない）
        docs: () => loadedDocsRef.current,
        loadDoc: loadScriptDoc,
        onIndexUpdated: (scenes) => {
          // #667: loadedDocsRef が新しい遅延ロード済みルートで更新された直後、React state
          // 側の allScenes もここで同時に更新する。allScenes は NovelPlayer へ
          // jumpSceneIndex= として渡され、aspect_ratio:auto（fluid）プロジェクトで
          // 画面幅リサイズが向きカテゴリ境界を跨ぐと NovelPlayer が再マウントされ、
          // その時点の props（＝この state）でゼロから初期化される新 NovelRenderer に
          // 渡る。ここを更新し忘れると、再マウント後の新レンダラーは遅延ロード済みの
          // 現在ルートを知らないまま起動し、findSceneById がシーンを見失う。
          // 索引は毎回 loadedDocsRef.current から全件再構築されるため、複数呼び出しが
          // 並行してもここで setAllScenes する値は常に非減少（ref はロード済み doc を
          // 削除しないため、後から解決したものほど同等以上に完全）。
          setAllScenes(scenes)
          setSceneLangs(
            buildSceneLangIndex(
              entryPathRef.current,
              sortedPlayablePathsRef.current,
              loadedDocsRef.current,
              new Map(
                [...scriptInfoByPathRef.current].map(
                  (entry): [string, string | null | undefined] => [entry[0], entry[1].lang]
                )
              )
            )
          )
          setLoadDebugInfo((prev) => [
            ...prev.filter((line) => !line.startsWith('lazy loaded docs:')),
            `lazy loaded docs: ${loadedDocsRef.current.size}/${sortedPlayablePathsRef.current.length}`,
          ])
        },
      }),
    [loadScriptDoc]
  )

  // UI 文言の言語 (#1251)。<html lang> と同じ値（実際に読み込んだエントリ脚本の言語）に追従する。
  // 言語が確定するまでは null で、その間は文字を出さない（仮の言語を一瞬でも見せない）。
  // 読み込み失敗・未投入で脚本の言語が決まらないときは、`?lang=` が宣言済みならそれ、無ければ fallbackLang で確定する。
  // 読み込みのたび（projectName が変わったとき含む）に null へ戻す。
  const [contentLang, setContentLang] = useState<string | null>(null)
  const [uiFallbackLang, setUiFallbackLang] = useState<string | null>(null)
  const t = useT(contentLang, uiFallbackLang)

  // <html lang> は読み込んだ脚本の言語に合わせて設定する (#1247)。離れるときは元の値に戻す。
  useEffect(() => {
    const previous = document.documentElement.lang
    return () => {
      document.documentElement.lang = previous
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setContentLang(null)
      setUiFallbackLang(null)
      setError(null)
      setUnpopulated(false)
      setLoadDebugInfo([])
      setStartSceneId(null)
      setConfinedSceneIds(null)
      setDeepLinkRpgScene(null)
      sortedPlayablePathsRef.current = []
      scriptInfoByPathRef.current = new Map()
      allScriptsRef.current = []
      entryPathRef.current = null
      loadedDocsRef.current = new Map()
      loadingDocsRef.current = new Map()
      // `?scene=<sceneId>` ディープリンク (#386)。production でも常時有効（`?debug_scene=`
      // も #652 で同じく本番ビルドで常時有効になったが、confinement の有無等の性質が
      // 異なる別系統）。読み込み完了まで NovelPlayer はマウントされないため、
      // ここで一度読めば十分（マウント後のクエリ変化への追従は対象外）。
      const sceneParam = parseSceneQuery(window.location.search)
      // `?lang=<lang>` (#1247)。未指定なら送らず、worker が fallbackLang を既定にする。
      const langParam = parseLangQuery(window.location.search)
      let foundForError: ProjectInfo | null = null
      try {
        // 1. プロジェクト情報と scripts 一覧は独立しているので並列に開始する (#314)。
        //    hard reload の cold path で、project metadata 待ちが entry MD 取得開始を
        //    不要に遅らせないようにする。
        const projectsPromise = api.listProjects()
        const scriptsPromise = (async (): Promise<Awaited<
          ReturnType<typeof api.listScripts>
        > | null> => {
          try {
            return await (langParam
              ? api.listScripts(projectName, PUBLIC_BRANCH, langParam)
              : api.listScripts(projectName, PUBLIC_BRANCH))
          } catch (err) {
            // listScripts 自体が使えない/失敗（旧 Worker・テストスタブ等）
            //   → 従来の単一 `script.md` 直接取得にフォールバックする。
            console.warn('PlayerScreen: listScripts unavailable, single-script mode:', err)
            return null
          }
        })()

        // 2. プロジェクト情報を取得（タイトル表示・assets ベース URL 解決用）。
        const projects = await projectsPromise
        const found = projects.find((p) => p.name === projectName) ?? null
        if (cancelled) return
        foundForError = found
        setProjectInfo(found)
        setUiFallbackLang(found?.fallbackLang ?? null)

        // external_url が設定されているプロジェクトはゲームサイトに直接リダイレクト
        // （PlayerScreen はノベル/RPG 専用。外部ゲームはここを経由しない）
        if (found?.external_url) {
          window.location.replace(found.external_url)
          return
        }

        // 3. main ブランチの .md を列挙して **エントリ MD を解決する** (#284 M1)。
        //    エントリ = path の basename が `script.md` のもの。無ければ sort 済み先頭。
        //    listScripts が 0 件 or 取得不能のときだけ「準備中(unpopulated)」/単一
        //    フォールバックに分岐する（直下 script.md 固定だと言語別置き場所構成の
        //    theo-hayami 等が永久に再生できない退行になるため）。
        const scripts = await scriptsPromise
        if (cancelled) return

        // 再生対象の .md パス一覧（hidden は除外）。
        const playableScripts = (scripts ?? []).filter((s) => !s.hidden)
        const playablePaths = playableScripts.map((s) => s.path)

        if (scripts === null) {
          // --- listScripts 不能フォールバック: 単一 script.md だけで再生 ---
          //     404 はリポにまだ script.md が無い「未投入」状態として扱う。
          // 脚本は言語の置き場所の下にある。選択言語の script.md が未訳なら
          // fallbackLang の同名ファイルを試す（一覧取得成功時と同じ規則）。
          const selectedLang = resolveProjectLang(found, langParam)
          const selectedDir = scriptsDirFor(found, selectedLang)
          const fallbackDir = scriptsDirFor(found, found?.fallbackLang ?? null)
          const selectedPath = selectedDir ? `${selectedDir}/${SCRIPT_BASENAME}` : SCRIPT_BASENAME
          const fallbackPath = fallbackDir ? `${fallbackDir}/${SCRIPT_BASENAME}` : SCRIPT_BASENAME
          const candidatePaths = [...new Set([selectedPath, fallbackPath])]
          let singlePath = selectedPath
          let data: Awaited<ReturnType<typeof api.getContents>> | null = null
          for (const path of candidatePaths) {
            try {
              data = await api.getContents(projectName, path, PUBLIC_BRANCH)
              singlePath = path
              break
            } catch (e) {
              if (!(e instanceof ApiError && e.status === 404)) throw e
            }
          }
          if (!data) {
            if (!cancelled) {
              setContentLang(resolveProjectLang(found, langParam) ?? langParam)
              setUnpopulated(true)
              setDoc(null)
              setAllScenes([])
            }
            return
          }
          if (cancelled) return
          // 一覧を取得できなかった場合も、実際に読んだ脚本の言語を HTML に反映する。
          const actualLang = singlePath === fallbackPath ? found?.fallbackLang : selectedLang
          if (actualLang) {
            document.documentElement.lang = actualLang
            setContentLang(actualLang)
          }
          const entryDoc = await parseMarkdown(data.content || '')
          if (cancelled) return
          const entryScenes = flattenDocumentScenes(entryDoc)
          loadedDocsRef.current.set(singlePath, entryDoc)
          setDoc(entryDoc)
          setAllScenes(entryScenes)
          if (actualLang) {
            setSceneLangs(Object.fromEntries(entryScenes.map((sc) => [sc.id, actualLang])))
          }
          // #386: listScripts 不能時はクロスファイル解決ができないため、entry 自身の
          // シーンに含まれる場合だけ resolve する（無ければエントリ開始にフォールバック）。
          const resolvedStartSceneId =
            sceneParam && entryScenes.some((s) => s.id === sceneParam) ? sceneParam : null
          setStartSceneId(resolvedStartSceneId)
          // #1284: 単一ファイルでも、`?scene=` が RPG シーンを名指しすればそのシーンを
          // RPG 導出対象にする（クロスファイル解決はできないため entry 内に限る）。
          const singleRpgDeepLink =
            resolvedStartSceneId && findRpgSceneIndex(entryDoc, resolvedStartSceneId)
              ? { doc: entryDoc, sceneId: resolvedStartSceneId }
              : null
          setDeepLinkRpgScene(singleRpgDeepLink)
          setLoadDebugInfo([
            'mode: single script fallback',
            `entry: ${singlePath}`,
            'scripts listed: unavailable',
            'loaded docs: 1',
            `scenes: ${entryScenes.length}`,
            `events: ${flattenDocumentEvents(entryDoc).length}`,
            ...(sceneParam
              ? [
                  `scene param: ${sceneParam} → ${resolvedStartSceneId ? 'resolved' : 'not found (fallback to entry)'}`,
                ]
              : []),
            ...(singleRpgDeepLink ? [`rpg scene: ${singleRpgDeepLink.sceneId} → deep link`] : []),
          ])
          return
        }

        if (playablePaths.length === 0) {
          // listScripts は応答したが再生対象 .md が 0 件 → 未投入案内。
          if (!cancelled) {
            setContentLang(resolveProjectLang(found, langParam) ?? langParam)
            setUnpopulated(true)
            setDoc(null)
            setAllScenes([])
          }
          return
        }

        // エントリ MD を解決: basename === 'script.md' を優先、無ければ sort 済み先頭。
        // 並びは置き場所からの相対パス（relPath）で決める。言語の置き場所が違っても、
        // 同じ脚本は同じ位置に並ぶ (#1247)。relPath の無い応答は path で並べる。
        const sortKey = (s: ScriptInfo) => s.relPath ?? s.path
        const sortedPaths = [...playableScripts]
          .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0))
          .map((s) => s.path)
        const entryPath = sortedPaths.find((p) => basename(p) === SCRIPT_BASENAME) ?? sortedPaths[0]
        sortedPlayablePathsRef.current = sortedPaths
        // <html lang> は実際に読む（開始シーンを持つ）エントリ脚本の言語に合わせる (#1247)。
        {
          const entryLang = scripts.find((s) => s.path === entryPath)?.lang
          const htmlLang = entryLang ?? resolveProjectLang(found, langParam)
          if (htmlLang) {
            document.documentElement.lang = htmlLang
            setContentLang(htmlLang)
          }
        }
        // hidden も入れる(sha つきの取得キャッシュのため)。ノベルの再生順・遅延ロード候補には影響しない
        scriptInfoByPathRef.current = new Map(scripts.map((s) => [s.path, s]))
        allScriptsRef.current = scripts
        entryPathRef.current = entryPath

        // 4. 初期表示は entry MD だけを取得・parse する (#314 Phase 1)。
        //    サブ MD は選択先 sceneId が未ロードだった時点で resolver が差分取得する。
        const entryDoc = await loadScriptDoc(entryPath)
        if (cancelled) return

        if (!entryDoc) {
          // エントリ MD だけは必須。取得・parse できなければ再生不能。
          throw new Error(`PlayerScreen: entry script not loadable: ${entryPath}`)
        }

        // 5. RPG 判定・aspect_ratio / choice_style / font_family・通常再生ストリームの
        //    供給元はエントリ doc (#284 S1)。
        setDoc(entryDoc)

        // #386: `?scene=` 指定があれば、対象 sceneId が属する script を NovelPlayer
        // マウント前に事前解決・ロードする。resolveMissingScene（#314）をそのまま再利用し、
        // sceneId→script のマッピングロジック（inferScriptPathsForSceneId）を重複実装しない。
        // 見つかった場合は loadedDocsRef が更新済みなので、直後の buildSceneIndex に自然に乗る。
        // 見つからない/無効な sceneId は null のまま＝現行どおりエントリから開始する。
        let resolvedStartSceneId: string | null = null
        if (sceneParam) {
          const scenesWithTarget = await resolveMissingScene(sceneParam)
          if (cancelled) return
          if (scenesWithTarget && scenesWithTarget.some((s) => s.id === sceneParam)) {
            resolvedStartSceneId = sceneParam
          }
        }
        setStartSceneId(resolvedStartSceneId)

        // #1284: `?scene=` が RPG シーンを名指しした場合は、そのシーンを含む doc を
        // RPG 導出元にする。対象 doc はエントリとは限らず、#386 の事前解決で
        // loadedDocsRef にロード済みのものから探す。探索順は buildSceneIndex と
        // 同じ規則（エントリ先頭 + sortedPaths 順）に揃え、シーン ID が万一重複した
        // 場合も索引側の先勝ちと一致させる（前提はグローバル一意）。名指しが
        // ノベルシーン／未解決の場合は null のままで、RPG 導出は従来どおり
        // エントリ doc の最初の RPG シーンになる。
        let rpgDeepLink: { doc: EventDocument; sceneId: string } | null = null
        if (resolvedStartSceneId) {
          const orderedDocs: EventDocument[] = [
            entryDoc,
            ...sortedPaths
              .filter((p) => p !== entryPath)
              .map((p) => loadedDocsRef.current.get(p))
              .filter((d): d is EventDocument => d != null),
          ]
          for (const loadedDoc of orderedDocs) {
            if (findRpgSceneIndex(loadedDoc, resolvedStartSceneId)) {
              rpgDeepLink = { doc: loadedDoc, sceneId: resolvedStartSceneId }
              break
            }
          }
        }
        setDeepLinkRpgScene(rpgDeepLink)

        // confinement（在圏）一覧 (#386)。対象 sceneId が属する doc 自身の sceneId 一覧に
        // 限定する（entry/hub 自身は候補から除外・修正2）。これにより NovelRenderer.jumpToScene
        // がこの集合外（hub・他ファイル）への choice ジャンプを終劇として扱い、単独埋め込みに
        // hub の内容が漏れるのを防ぐ（theo-hayami #20: 他ファイルへは HTML リンクで、埋め込み
        // 内の choice では遷移しない）。`?scene=` が hub 自身の sceneId を指した場合は
        // findConfinedSceneIds が null を返す＝無制限フローにフォールバックする。
        // `?debug_scene=` との併用で confinement を外すかどうかは、ここでは決めない。初期入場
        // （NovelPlayer の `resolveInitialEntry`）が `?debug_scene=` を先に試し、解決できればその入場が
        // confinement なしで始まる。解決できなければ `?scene=` の入場がこの一覧で始まる (#734, #726)。
        // `?debug_scene=` 自体の遅延ロードも `startFrom` が解決するので、ここでの事前解決は要らない。
        // `?debug_script=` を併用するときも、初期入場が confinement を外す（`resolveInitialEntry`、#729）。
        const confinedIds = resolvedStartSceneId
          ? findConfinedSceneIds(resolvedStartSceneId, loadedDocsRef.current, entryPath)
          : null
        setConfinedSceneIds(confinedIds)

        // 初期ジャンプ解決索引は entry のシーン + #386 で事前ロードした対象 script のシーン。
        // 未ロード target は NovelRenderer の missingSceneResolver が必要時に追加する (#314)。
        const scenes = buildSceneIndex(entryPath, sortedPaths, loadedDocsRef.current)
        warnDuplicateSceneIds(scenes)
        if (cancelled) return
        setAllScenes(scenes)
        setSceneLangs(
          buildSceneLangIndex(
            entryPath,
            sortedPaths,
            loadedDocsRef.current,
            new Map(
              scripts.map((info): [string, string | null | undefined] => [info.path, info.lang])
            )
          )
        )
        setLoadDebugInfo([
          `entry: ${entryPath}`,
          `scripts listed: ${scripts.length}`,
          `playable paths: ${playablePaths.length}`,
          `initial loaded docs: ${loadedDocsRef.current.size}`,
          `persistent cache: enabled`,
          `lazy loading: enabled`,
          `scenes: ${scenes.length}`,
          ...(sceneParam
            ? [
                `scene param: ${sceneParam} → ${resolvedStartSceneId ? 'resolved' : 'not found (fallback to entry)'}`,
              ]
            : []),
          ...(rpgDeepLink ? [`rpg scene: ${rpgDeepLink.sceneId} → deep link`] : []),
          `events: ${flattenDocumentEvents(entryDoc).length}`,
        ])
      } catch (e) {
        console.error('PlayerScreen: failed to load project:', e)
        if (!cancelled) {
          // 確定した脚本の言語が無いので、`?lang=` が宣言済みの言語ならそれ、無ければ fallbackLang。
          const errLang = resolveProjectLang(foundForError, langParam) ?? langParam
          setContentLang(errLang)
          setError(createTranslator(errLang, foundForError?.fallbackLang)('screen.loadFailed'))
          setDoc(null)
          setAllScenes([])
          setLoadDebugInfo([String(e instanceof Error ? e.message : e)])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [api, loadScriptDoc, projectName, resolveMissingScene])

  // 通常再生ストリーム = エントリ doc を線形に flatten した Event[] (#284 M2)。
  // これを NovelPlayer に events= で渡すことで多シーンの線形自動進行が成立する。
  // クロスファイルのジャンプ索引は別建ての allScenes（jumpSceneIndex=）で供給する。
  const novelEvents = useMemo(() => (doc ? flattenDocumentEvents(doc) : []), [doc])

  // RPG シーン（既定は最初の RPG シーンのみ採用 — 編集と違いプレイヤーは選択 UI を出さない）。
  // #284 S1: RPG 判定は **エントリ doc 限定**が既定。ただし #1284 で、`?scene=` が
  // RPG シーンを名指しした場合だけ、そのシーンを含む doc（サブ MD を含む）を導出元に
  // して当該シーンを採用する。frontmatter 等の per-game 設定は引き続きエントリ doc に
  // 従う（RPGPlayer への dialogStyle 転送など）。
  const rpgSourceDoc = deepLinkRpgScene?.doc ?? doc
  const rpgScenePos = useMemo(() => {
    if (!rpgSourceDoc) return null
    return deepLinkRpgScene
      ? findRpgSceneIndex(rpgSourceDoc, deepLinkRpgScene.sceneId)
      : findRpgSceneIndex(rpgSourceDoc)
  }, [rpgSourceDoc, deepLinkRpgScene])
  const rpgProject: RPGProject | null = useMemo(() => {
    if (!rpgSourceDoc || !rpgScenePos) return null
    const sceneId =
      rpgSourceDoc.chapters[rpgScenePos.chapterIndex]?.scenes[rpgScenePos.sceneIndex]?.id ??
      undefined
    return rpgProjectFromDoc(rpgSourceDoc, sceneId, projectName)
  }, [rpgSourceDoc, rpgScenePos, projectName])
  // RPG 前ノベル (#1277) の切り出し位置は常にエントリ doc の既定 RPG シーン基準にする。
  // deep-link 時は showPreRpgNovel 自体が無効（startSceneId 非 null）だが、rpgScenePos
  // （対象 doc 内の位置）をエントリ doc に当てると無関係な位置で切り出してしまうため、
  // 位置は分け持ちする。
  const defaultRpgScenePos = useMemo(() => (doc ? findRpgSceneIndex(doc) : null), [doc])

  // RPG シーンより前のノベルパート (#1277、#1070 の片道ハンドオフ)。
  // 再生可能なノベルイベントが RPG シーンより前にあれば、まず NovelPlayer で
  // その部分だけを再生し、終劇したら RPGPlayer へ切り替える。deep-link
  // (?scene=) / debug 起点では従来どおり即 RPGPlayer。RPG シーン後のノベル
  // シーン（エンディング等）への復帰は #1070 本体で扱う（本対応の対象外）。
  const preRpgEvents = useMemo(
    () => (doc && defaultRpgScenePos ? collectPreRpgNovelEvents(doc, defaultRpgScenePos) : []),
    [doc, defaultRpgScenePos]
  )
  const [preRpgDone, setPreRpgDone] = useState(false)
  // ノベルパートで立てたフラグ。続く RPG の `[条件:]` が見る (#1069)
  const [preRpgFlags, setPreRpgFlags] = useState<Record<string, FlagValue>>()
  useEffect(() => {
    setPreRpgDone(false)
    setPreRpgFlags(undefined)
  }, [doc])
  const showPreRpgNovel =
    rpgProject !== null &&
    !preRpgDone &&
    startSceneId === null &&
    !hasDebugStart &&
    hasPlayableNovelEvent(preRpgEvents)

  // 一枚絵フィールド作品 (#1135): エントリ md の最初の再生イベントが `[フィールド: …]`。
  // RPG(rpgProject)を先に評価する(RpgMap と Field が同居する md は RPG のまま。同居は #1070)
  const fieldEntry = useMemo(
    () => (doc && rpgProject === null ? fieldEntryOfDoc(doc) : null),
    [doc, rpgProject]
  )

  // フィールド作品用: hidden を含む全 md を読んで返す(取得に失敗した md は警告して欠けたまま進む)
  const loadAllFieldDocs = useCallback(async (): Promise<FieldSourceDoc[]> => {
    const paths = allScriptsRef.current.map((s) => s.path)
    const loaded = await Promise.all(paths.map(async (p) => [p, await loadScriptDoc(p)] as const))
    for (const [p, d] of loaded) if (!d) console.warn(`field: md を読めません: ${p}`)
    return docsOf(loadedDocsRef.current)
  }, [loadScriptDoc])

  // フィールド作品用: 場面 ID を含む md を探してロードし、ロード済みの全 md を返す。見つからなければ null
  const resolveFieldScene = useCallback(
    async (sceneId: string): Promise<FieldSourceDoc[] | null> => {
      const scenes = await resolveMissingScene(sceneId)
      return scenes ? docsOf(loadedDocsRef.current) : null
    },
    [resolveMissingScene]
  )

  // フィールド作品用: `?save=` の再開点セーブ (#1265)。脚本と同じ contents API・公開ブランチで読む
  const readRepoSave = useCallback(
    async (id: string): Promise<string> => {
      const dir = scriptsDirFor(projectInfo, projectInfo?.fallbackLang ?? null)
      const path = repoSavePath(dir, id)
      return (await api.getContents(projectName, path, PUBLIC_BRANCH)).content
    },
    [api, projectName, projectInfo]
  )

  // assets のベース URL は Worker proxy 経由（private repo でも動作する）
  // /api/projects/:name/assets/raw/:path で GitHub Contents API を経由して取得する
  const assetBaseUrl = `${apiBaseUrl}/api/projects/${projectName}/assets/raw`

  // intermission.md 専用シーン (#404) の取得・parse。title.png（TitleOverlay）と同じ assets/raw
  // 経路で試みる。配置していないプロジェクトは黙ってスキップする（未配置の任意アセットは
  // Worker が 404 でなく 204 を返すため本文が空になり、parse 結果のイベント0件でスキップされる。
  // 旧 Worker の 404 でも従来どおりスキップする。#1306。PixiJS
  // `endingOverlay` の "to be continued..." 表示 (#630) にフォールバック。完全後方互換・
  // オプトイン。新規追加の worker 側 mimeMap 'md' エントリで text として取得できる）。
  // 取得先は脚本言語に追随する (#1258): `intermissionCandidatePaths` の候補を順に試し、
  // 最初に成功した候補だけを parse する。言語別ファイルが無いプロジェクトは共通版に落ち、
  // 全候補が失敗すれば従来どおり黙ってスキップする。
  // 取得はマウント時から開始し、重複は候補キーで抑える (#1260): contentLang /
  // uiFallbackLang は脚本ロード中に段階的に確定するため、言語 state の変化で effect が
  // 再実行されても、候補リストが同じなら再 fetch しないよう、直近の実行の候補キーを
  // ref に記録し、キー一致のみで dedupe する（進行中・完了済みを区別しない。判定の
  // 実態は intermissionRunRef 側のコメント参照）。
  // 日本語プロジェクトでは共通版 fetch は1回だけ、英語プロジェクトでは effect の
  // 実行（run）がマウント時（言語未確定→共通版）と contentLang 確定時（英語版候補）の
  // 最大2回になる。run 回数と fetch 回数は別で、英語版が 404/reject の場合は第2 run で
  // 英語版＋共通版を試すため、共通版 fetch は通算2回になり得る。
  // **取得開始を脚本ロード完了後まで遅らせてはいけない**: #1258 レビュー S1 で入れた
  // loading ゲート（ロード完了まで開始しない）は、タブローが NovelPlayer 初期化時に
  // renderer へ届かなくなる回帰を招いたことが #1260 の A/B 検証で確認された
  // （ゲート有りでは fetch は発生するのにタブローが再生されず、フォールバックの
  // 中央 "to be continued..." 表示になる）。開始タイミングを遅らせる最適化は再導入禁止。
  // 実行状態（候補キー・キャンセル）を ref で共有する。dedupe の判定はキー一致のみ:
  // ref に残る直近の実行とキーが同じなら、その実行が進行中でも完了済みでも再 fetch
  // しない（完了かどうかを表すフィールドは持たない）。
  // 進行中の同一キー実行も dedupe 対象に含める: 言語 state の変化による effect 再実行は
  // 先行 cleanup で進行中実行へ cancelled を立てるが、cleanup と再実行は同一コミット内で
  // 同期的に続くため、再実行側が同じキーなら cancelled を取り消して（revive）そのまま
  // 続行させる。完了済みキーだけの dedupe では、言語確定が fetch 完了より先に来た場合に
  // 進行中実行が打ち切られて再 fetch され「共通版は1回だけ」が守れないための措置。
  // 同一キーの再実行では setIntermissionScene(null) もしない（完了済みシーンを消して
  // 取り直しもしない、にならないようにする）。キーが変わった場合だけ null リセットし、
  // 先行実行は revive されず cancelled のまま打ち切られる（#404-6 の stale 防止）。
  // 割り切り (N2): 全候補失敗（ネットワーク reject の一過性失敗を含む）で終わった実行も
  // キーが ref に残るため、同一キーでは再試行されない。これは仕様として明示済みの割り切りで、
  // 再試行が起きるのは候補キー（言語・assetBaseUrl）が変わったときだけ。
  const intermissionRunRef = useRef<{
    key: string
    cancelled: boolean
  } | null>(null)
  useEffect(() => {
    const candidates = intermissionCandidatePaths(contentLang, uiFallbackLang)
    const candidatesKey = `${assetBaseUrl}|${candidates.join('\n')}`
    const existing = intermissionRunRef.current
    if (existing && existing.key === candidatesKey) {
      // 完了済み or 進行中（cleanup で cancelled が立った直後でも revive して続行）。
      existing.cancelled = false
      return () => {
        existing.cancelled = true
      }
    }
    setIntermissionScene(null)
    const run = { key: candidatesKey, cancelled: false }
    intermissionRunRef.current = run
    ;(async () => {
      try {
        let markdown: string | null = null
        for (const candidate of candidates) {
          if (run.cancelled) return
          let text: string | null = null
          try {
            const res = await fetch(`${assetBaseUrl}/${candidate}`)
            if (res.ok) text = await res.text()
          } catch {
            // ネットワーク例外は「その候補は使えない」として次候補へ進む (#1258 レビュー N2)。
            text = null
          }
          if (run.cancelled) return
          if (text === null || text === '') continue // 404 等・例外・204 空本文 (#1306: 未配置の任意アセット) = その候補は未配置/取得不能。次の候補へ。
          markdown = text
          break
        }
        if (markdown === null) {
          // 全候補失敗。404 全滅と同じくエラー扱いにしない（無言スキップ）。
          if (run.cancelled) return
          return
        }
        const parsed = await parseMarkdown(markdown)
        if (run.cancelled) return
        const events = flattenDocumentEvents(parsed)
        if (events.length === 0) {
          return
        }
        setIntermissionScene({
          events,
          backgroundFadeMs: parsed.background_fade_ms ?? null,
          characterFadeMs: parsed.character_fade_ms ?? null,
          eventImageFadeMs: parsed.event_image_fade_ms ?? null,
        })
      } catch (err) {
        if (run.cancelled) return
        // ここに来るのは parse 失敗のみ（取得失敗は候補ループ内で次候補/無言スキップに処理済み）。
        // parse 失敗時に次候補へは進まない。致命ではないので、PixiJS `endingOverlay` の表示に
        // フォールバックするだけとして warn に留め、ゲーム自体は続行する。
        console.warn(
          'PlayerScreen: intermission.md の取得/解析に失敗しました（"to be continued..." の PixiJS 表示にフォールバック）:',
          err
        )
      }
    })()
    return () => {
      run.cancelled = true
    }
  }, [assetBaseUrl, contentLang, uiFallbackLang])

  const title = projectInfo?.title || projectName

  // 「つづきから」ボタンの有効判定: 既読データが存在するか (#141)
  const [hasSaveData, setHasSaveData] = useState(() => hasAnyReadProgress(projectName))

  // standalone 再生時のプレイヤーヘッダ出し方 (#519)。isEmbedded() とは独立の軸で、
  // embedded のときは headerMode に関係なく従来どおり非表示（下の JSX で `!embedded &&` を維持）。
  const headerMode = normalizeHeaderMode(doc?.header)
  // `collapsed` (#519) のときだけ使う、折りたたみハンドルの展開状態。
  const [headerExpanded, setHeaderExpanded] = useState(false)
  // collapsed ヘッダを展開したら、放置で自動的に折りたたむ（「普段は隠れている」を維持するため）。
  // タップで再度閉じることもできる（下のハンドル onClick）。
  useEffect(() => {
    if (headerMode !== 'collapsed' || !headerExpanded) return
    const timer = window.setTimeout(() => setHeaderExpanded(false), 3000)
    return () => window.clearTimeout(timer)
  }, [headerMode, headerExpanded])

  const headerContent = (
    <div className="px-6 py-2 flex items-center gap-3">
      <button
        onClick={onBack}
        aria-label={t('screen.backToList')}
        className={`w-8 h-8 flex items-center justify-center rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
          playerDark
            ? 'text-gray-300 hover:bg-gray-800 focus-visible:ring-white/70 focus-visible:ring-offset-gray-900'
            : 'text-gray-600 hover:bg-gray-100 focus-visible:ring-blue-500 focus-visible:ring-offset-blue-50'
        }`}
        title={t('screen.backToList')}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>
      <h1 className={`text-lg font-semibold ${playerDark ? 'text-white' : 'text-gray-900'}`}>
        {title}
      </h1>
    </div>
  )

  return (
    <div
      // #394: プレイヤーの見た目デフォルトは黒。dark 時はキャンバスの背景色 (0x000000) に
      // 一致する bg-black にして、ロード画面（黒）→キャンバス（黒）を継ぎ目なく繋ぐ。
      // relative (#519): collapsed ヘッダのハンドル/オーバーレイの絶対配置の基準にする。
      className={`relative flex flex-col overflow-hidden ${playerDark ? 'dark bg-black' : 'bg-white'}`}
      style={{ height: viewportHeight, minHeight: viewportHeight }}
    >
      {/* プレイヤーヘッダ（戻る＋タイトル）(#392):
          iframe 埋め込み表示時（isEmbedded()）は描画しない。theo-hayami 等の埋め込み側が
          既に HTML 額縁とタイトルを出しており、name-name トップへ戻る導線は埋め込み文脈で
          無意味・タイトル二重・没入破壊になるため（delivery ショーケースモード）。
          埋め込み条件は「iframe 内か」であって `?scene=` の有無ではない。`?scene=` は #388 の
          タイトル飛ばし（startSceneId）の条件であり、ヘッダ抑制の条件ではない。
          standalone タブで name-name.llll-ll.com/play/... を直接開いたときは name-name 自身の
          サイトなので従来どおりヘッダを出す（後方互換）。
          （#388 の TitleOverlay ゲートは deep-link 意図で startSceneId のまま。こちらは
          埋め込み文脈判定で isEmbedded()。関心が別なのでゲートも別。）
          ヘッダを外しても外枠は flex-col、<main> が flex-1 で全高を埋める（viewportHeight は
          visual viewport 全高で header 高さ前提を持たない）。

          #519: 上記の isEmbedded() 抑制とは独立に、frontmatter `header:` で standalone 再生でも
          ヘッダを抑制できる。`visible`（既定・後方互換）はここで従来どおりのヘッダを描画し、
          `hidden`/`collapsed` は下の別ブロックに委ねる（`hidden` は何も描画しない、`collapsed` は
          折りたたみハンドル＋タップ展開のオーバーレイヘッダ）。
          `!loading &&`（#519 セルフレビュー should）: headerMode は `normalizeHeaderMode(doc?.header)`
          で doc 未取得（初期値 null）の間は既定の 'visible' を返すため、これが無いと
          `hidden`/`collapsed` 設定時も doc 取得完了までの一瞬だけ従来のフルヘッダーが表示されて
          しまう（FOUC）。`hidden` を選ぶ動機（外部に name-name だと気づかせない・戻れなくする）
          と矛盾するため、loading 中は headerMode を問わずヘッダーを一切出さない。
          `doc !== null` ではなく `!loading` にしているのは、doc 取得失敗時（error 表示）でも
          エントリ MD ロード中と違って `!loading` は true になり、`visible`（既定）ならヘッダー
          の「戻る」導線を維持できるため（<main> のエラー表示自体には戻るボタンが無い）。 */}
      {!loading && !embedded && headerMode === 'visible' && (
        <header
          // #394: ヘッダも playerDark に合わせる。ルート背景が黒（dark 既定）なのに
          // ヘッダだけ light 配色だと食い違うため、プレイヤーテーマに一致させる。
          className={`border-b ${playerDark ? 'border-gray-700 bg-gray-900' : 'border-blue-200 bg-blue-50'}`}
        >
          {headerContent}
        </header>
      )}

      {/* #519: header: "collapsed" — 普段はヘッダを隠し、画面上部中央の小さなハンドルをタップすると
          一時的にヘッダ（戻る＋タイトル）が現れる。レイアウトを押し下げない absolute オーバーレイに
          して <main> の高さは変えない（visible のときと違い、展開中も他要素とサイズが食い違わない）。
          3秒放置で自動的に折りたたむ（普段は隠れている状態を維持）。再タップでも閉じられる。 */}
      {!loading && !embedded && headerMode === 'collapsed' && (
        <>
          <button
            onClick={() => setHeaderExpanded((v) => !v)}
            aria-label={headerExpanded ? t('screen.headerClose') : t('screen.headerShow')}
            aria-expanded={headerExpanded}
            className={`absolute top-0 left-1/2 -translate-x-1/2 z-20 w-12 h-4 flex items-center justify-center rounded-b-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              playerDark
                ? 'bg-gray-900/70 text-gray-400 hover:bg-gray-800 focus-visible:ring-white/70 focus-visible:ring-offset-gray-900'
                : 'bg-blue-50/80 text-gray-500 hover:bg-blue-100 focus-visible:ring-blue-500 focus-visible:ring-offset-blue-50'
            }`}
          >
            <svg
              className={`w-3 h-3 transition-transform ${headerExpanded ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </button>
          {headerExpanded && (
            <header
              className={`absolute top-0 left-0 right-0 z-10 border-b ${
                playerDark ? 'border-gray-700 bg-gray-900' : 'border-blue-200 bg-blue-50'
              }`}
            >
              {headerContent}
            </header>
          )}
        </>
      )}

      <main className="flex-1 overflow-hidden relative">
        {loading ? (
          // #394: ローディングはルート背景（dark 既定=黒）に乗るので playerDark で分岐。
          // dark 時は明色（text-gray-400）で黒地に可読、その後キャンバスの黒へ継ぎ目なく繋ぐ。
          // #1251: 言語が確定するまで文字は出さない（仮の言語を見せない）ため、文字ではなく無言のスピナー。
          <div
            role="status"
            aria-busy="true"
            className={`flex items-center justify-center h-full ${playerDark ? 'text-gray-400' : 'text-gray-600'}`}
          >
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent" />
          </div>
        ) : error !== null ? (
          // #394: エラー文言もルート背景に乗るので playerDark で分岐（isDark のままだと黒地に
          // 暗文字で読めなくなる）。
          <div
            className={`flex items-center justify-center h-full ${playerDark ? 'text-gray-300' : 'text-gray-700'}`}
          >
            <p role="alert">{error}</p>
          </div>
        ) : unpopulated ? (
          // #394: 未投入案内もルート背景に乗るので playerDark で分岐。
          <div
            className={`flex flex-col items-center justify-center h-full gap-2 px-6 text-center ${
              playerDark ? 'text-gray-300' : 'text-gray-700'
            }`}
          >
            <p className="text-lg font-semibold">{t('screen.notReadyTitle', title)}</p>
            <p className={`text-sm ${playerDark ? 'text-gray-400' : 'text-gray-500'}`}>
              {t('screen.notReadyBody')}
            </p>
          </div>
        ) : rpgProject !== null && !showPreRpgNovel ? (
          // RPG シーンを含むプロジェクトは RPGPlayer を優先する。
          // ただし RPG シーンより前に再生可能なノベルパートがある場合は
          // 先に NovelPlayer で再生する (#1277)。ノベル+RPG の双方向遷移は #1070。
          <RPGPlayer
            gameData={rpgProject}
            view={rpgProject.view}
            initialFlags={preRpgFlags}
            assetBaseUrl={assetBaseUrl}
            dialogStyle={doc?.dialog_style ?? null}
            choiceStyle={doc?.choice_style ?? null}
            raycastPalette={doc?.raycast_palette ?? null}
          />
        ) : fieldEntry !== null && entryPathRef.current !== null && !showPreRpgNovel ? (
          // エントリ md が `[フィールド: …]` で始まる作品は FieldPlayer (#1135)。
          <FieldPlayer
            entry={fieldEntry}
            entryPath={entryPathRef.current}
            docKey={projectName}
            assetBaseUrl={assetBaseUrl}
            loadAllDocs={loadAllFieldDocs}
            resolveScene={resolveFieldScene}
            readRepoSave={readRepoSave}
          />
        ) : (
          <NovelPlayer
            ref={novelPlayerRef}
            uiLang={contentLang}
            uiFallbackLang={uiFallbackLang}
            // タイトル画面 (#628 フェーズ2b): 旧 DOM `TitleOverlay.tsx`（<img>+<button> 4つ）を
            // PixiJS 実装（NovelRenderer.showTitleScreen/hideTitleScreen 経由の
            // TitleScreenOverlay）に置き換えたため、NovelPlayer への渡し方は「表示すべき状態」を
            // 表す小さなオブジェクトに変わった（表示自体は NovelPlayer/NovelRenderer の責務）。
            // #388: `?scene=` ディープリンク解決時（startSceneId 非 null＝deep-link モード）は
            // タイトルを一切出さず、NovelPlayer が startFrom(initialSceneId) で開始した該当シーンを
            // そのまま見せる。startSceneId はスクリプトロード後に非同期解決されるが、
            // setStartSceneId と setLoading(false) は同一の非同期継続内でバッチされるため、
            // loading=false になる最初のレンダー時点で startSceneId は確定済み。ここで
            // render gate として直接判定すれば effect 同期のような 1 フレームのタイトルちらつきが
            // 出ない。deep-link モードでは titleScreen 自体を渡さない（null）ので、onNewGame の
            // 副作用（clearReadProgress / startFrom({})）が発火することも構造的にあり得ず、
            // startFrom(initialSceneId) の開始位置が保たれる。
            // 通常フロー（`?scene=` 無し＝startSceneId null）は従来どおりタイトルを出す（後方互換）。
            //
            // #656: `hasDebugStart`（`?debug_scene=`/`?debug_script=`）も同じ理由でタイトルを
            // 出さないゲートに加える。こちらは startSceneId を経由しない別経路（NovelPlayer の
            // mount effect が独自に startFrom/playScript する、上の hasDebugStart 宣言部参照）
            // なので、startSceneId 自体には影響させない（confinedSceneIds は debug_scene 解決時に null になる、#726）。
            //
            // onNewGame/onContinue/onOpenSettings/onBack の副作用ロジック自体は #141/#620 の
            // 実装から一切変更していない（表示だけを PixiJS 化する、#628 フェーズ2b のスコープ）。
            titleScreen={
              startSceneId === null && !hasDebugStart && !titleDismissed
                ? {
                    title,
                    hasSaveData,
                    onNewGame: () => {
                      // はじめから: 既読データをクリアして最初から
                      clearReadProgress(projectName)
                      setHasSaveData(false)
                      setStartWithSkip(false)
                      setTitleDismissed(true)
                      // user gesture を使って AudioContext を起動する (#issue-pending)。
                      // autoMode で進行する動画モードでは handleAdvance / handleKeyDown が呼ばれず
                      // AudioContext が永久 null になるため、ここで明示的に起動する
                      // さらに scenario は TitleOverlay 表示中に既に最初の text event まで進行している
                      // ため、AudioContext 起動後に setEvents で再リセットして最初から走らせる
                      // (これをしないと冒頭の voice 付き Narration/Dialog が AudioContext null のまま
                      // 発火済みで再生されない)。
                      // #637: 「はじめから」は gameState(flags)/currentSceneId を旧セーブから
                      // 完全に切り離す必要がある。新規開始（startFrom({})）が flags の置換・
                      // 終劇の解除・currentSceneId のエントリへの揃えを行う (#734 PR5, ADR 0003)。
                      // 新規開始の自動セーブは最初の本文が表示されてから行われるので、それまでに
                      // リロードされても旧クイックセーブが復活しないよう、明示的に
                      // clearQuickSave() を呼ぶ。
                      // 以前は window.__renderer をダックタイプで読んでいた。NovelPlayerHandle
                      // 経由の型付き呼び出しにして、API の変更を型検査で検出する。
                      const player = novelPlayerRef.current
                      player?.setDocKey(projectName)
                      player?.ensureAudioContext()
                      player?.clearQuickSave()
                      void player?.startFrom({})
                    },
                    onContinue: () => {
                      // つづきから (#620): #578 の自動クイックロードにより、renderer は
                      // マウント時点で既に直前セッションの正確な最終位置まで quickLoad() 済み。
                      // hasQuickSave() が真の場合は startFrom({}) を呼んではいけない
                      // （最初のシーンへ巻き戻り、quickLoad 済みの位置を握りつぶしてしまう）。
                      // startWithSkip も立てない（正しい位置から不要な既読スキップが再開し、
                      // 未読内容を飛ばしかねないため）。タイトルを閉じるだけでよい。
                      // hasQuickSave() が偽の場合（#578 以前のセーブデータ等、quickSave が
                      // 存在しないレガシーケース）は、既存の「スキップモードで未読位置まで
                      // 高速進行」（#140 readProgress ベース）にフォールバックする。
                      const player = novelPlayerRef.current
                      player?.ensureAudioContext()
                      if (player?.hasQuickSave()) {
                        setTitleDismissed(true)
                      } else {
                        setStartWithSkip(true)
                        setTitleDismissed(true)
                        void player?.startFrom({})
                      }
                    },
                    onOpenSettings: () => {
                      // #643: タイトルは閉じず、ゲーム内 ⚙ ボタンと同じ設定パネル
                      // （SettingsOverlay）を novelPlayerRef 経由で開く。SettingsOverlay は
                      // `absolute inset-0 z-50` の DOM オーバーレイなのでタイトル画面の上に
                      // 自然に重なり、閉じればタイトルへそのまま戻る。
                      novelPlayerRef.current?.openSettings()
                    },
                    onBack,
                    // #643: header: hidden プロジェクト（Gymnasia 等、name-name 自身の存在を
                    // プレイヤーに見せたくない構成）では、タイトル画面から name-name トップへ
                    // 戻る「終了」ボタン自体を出さない（ヘッダを隠す意図と矛盾するため）。
                    // visible/collapsed（ヘッダ側に戻る導線がある/展開できる）では従来どおり表示。
                    // セルフレビュー should（#647）: embedded（iframe 埋め込み、L762-771 の
                    // ヘッダ抑制と同軸）も見る。embedded 時は headerMode に関係なく常にヘッダを
                    // 出さない（theo-hayami 等の埋め込み文脈では name-name トップへの導線自体が
                    // 無意味・没入破壊）ため、ヘッダ非表示と終了ボタンの条件を一致させないと、
                    // embedded かつ headerMode が visible/collapsed のプロジェクトでヘッダは無い
                    // のに終了ボタンだけ残り、押すと埋め込み文脈から離脱してしまう。
                    showExitButton: headerMode !== 'hidden' && !embedded,
                  }
                : null
            }
            // #553: title.png（assets/images/title.png）もイベント絵/立ち絵と同じ pixel_art
            // 規約に従わせる（従来どおり pixelArt prop で流す、NovelRenderer.showTitleScreen が
            // characterLayer.showImage 経由でロードする際に characterLayer 側の pixelArt 設定
            // （setPixelArt、下の pixelArt prop で反映済み）がそのまま効く）。
            // #394: タイトル画面もプレイヤーテーマ（playerDark）に揃える。他の chrome
            // （ルート/ヘッダ/ローディング/エラー/未投入）が playerDark に移った中で、
            // ここだけ App の darkMode トグルに追従すると、同一 URL でエディタ側
            // トグルにより色が動く不整合になり、docs の「プレイヤーの見た目は ?theme
            // （既定 dark）だけで決まる」に反する。ヘッダ bg-gray-900 とも整合する。
            dark={playerDark}
            // #284: 通常再生は events=（エントリ doc の線形ストリーム）で行い、
            // 多シーンの自動進行（scene1→scene2→…）を維持する（M2 退行修正）。
            // jumpSceneIndex= には全 MD の全シーンを渡し、NovelRenderer.allScenes を
            // 全 MD 横断で埋めることでクロスファイルのシーンジャンプ（→ シーンID）・
            // セーブ復元・debug startFrom を解決する（再生ストリームは置換しない）。
            // ※ scenes= は使わない（setScenes は再生を scenes[0] だけに差し替えてしまう）。
            events={showPreRpgNovel ? preRpgEvents : novelEvents}
            onStoryEndedChange={
              showPreRpgNovel
                ? (ended, flags) => {
                    if (ended) setPreRpgFlags(flags)
                    if (ended) setPreRpgDone(true)
                  }
                : undefined
            }
            jumpSceneIndex={allScenes}
            sceneLangs={sceneLangs}
            onResolveMissingScene={resolveMissingScene}
            // #386: `?scene=<sceneId>` ディープリンク。事前解決できた場合のみ渡し、
            // NovelPlayer マウント時に startFrom で該当シーンから開始する。
            // null（未指定/未解決）なら渡さず、現行どおりエントリから開始する。
            initialSceneId={startSceneId}
            // #386: 対象 script ファイル自身の sceneId 一覧。hub 等その集合外への choice
            // ジャンプは通常のシーン遷移ではなく終劇として扱われる（NovelPlayer 経由で
            // startFrom({ confinedSceneIds }) に渡る）。null（未指定/未解決）は無制限。
            confinedSceneIds={confinedSceneIds}
            assetBaseUrl={assetBaseUrl}
            aspectRatio={doc?.aspect_ratio}
            choiceStyle={doc?.choice_style ?? null}
            fontFamily={doc?.font_family ?? null}
            fontSize={doc?.font_size ?? null}
            dialogStyle={doc?.dialog_style ?? null}
            protagonist={doc?.protagonist ?? null}
            characterYRatio={doc?.character_y_ratio ?? null}
            characterHeightRatio={doc?.character_height_ratio ?? null}
            characterHeightRatios={doc?.character_height_ratios}
            characterScale={doc?.character_scale ?? null}
            characterFadeMs={doc?.character_fade_ms ?? null}
            characterMoveMs={doc?.character_move_ms ?? null}
            backgroundFadeMs={doc?.background_fade_ms ?? null}
            eventImageFadeMs={doc?.event_image_fade_ms ?? null}
            eventImageTransitionDefault={doc?.event_image_transition ?? null}
            backgroundColor={doc?.background_color ?? null}
            seekbarColor={doc?.seekbar_color ?? null}
            fullscreenToggle={doc?.fullscreen_toggle ?? null}
            fullscreenToggleColor={doc?.fullscreen_toggle_color ?? null}
            telopReserve={doc?.telop_reserve ?? null}
            intermissionEvents={intermissionScene?.events ?? null}
            intermissionBackgroundFadeMs={intermissionScene?.backgroundFadeMs ?? null}
            intermissionCharacterFadeMs={intermissionScene?.characterFadeMs ?? null}
            intermissionEventImageFadeMs={intermissionScene?.eventImageFadeMs ?? null}
            skipEnabled={doc?.skip_enabled ?? null}
            debugEnabled={doc?.debug_enabled ?? null}
            speakerNudge={doc?.speaker_nudge ?? null}
            autoPlay={doc?.auto_play ?? null}
            splitLayout={doc?.split_layout ?? null}
            fullscreenImage={doc?.fullscreen_image ?? null}
            sentencePerPage={doc?.sentence_per_page ?? null}
            pixelArt={doc?.pixel_art ?? null}
            debugInfo={loadDebugInfo}
            onInitialEntry={handleInitialEntry}
            docKey={projectName}
            initialSkipMode={startWithSkip}
          />
        )}
      </main>
    </div>
  )
}

export default PlayerScreen
