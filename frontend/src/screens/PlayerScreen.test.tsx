// kako-jun/name-name#108: PlayerScreen の単体テスト。
//
// 検証ポイント:
//   - listProjects / getContents が main ブランチ指定で呼ばれる
//   - 取得した script.md が WASM パーサに渡され、結果が NovelPlayer
//     (またはRPGシーン含有時 RPGPlayer) に流し込まれる
//   - 編集系 UI（保存・破棄・タブなど）が一切描画されない
//   - データ取得失敗時にエラーメッセージが表示される

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forwardRef, useImperativeHandle, type Ref } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
// #284: NovelRenderer.jumpToScene が使う実シーン解決プリミティブ。
// PlayerScreen が連結した scenes に対してクロスファイルのジャンプが解決することを、
// 実装で実際に使われるこの純粋関数で確認する（Pixi/NovelRenderer は jsdom で init 不可）。
import { findSceneById } from '../game/novelLayout'
import type { EventScene } from '../types'
import type { NovelPlayerHandle } from '../components/NovelPlayer'
import type { SceneEntryResult } from '../game/sceneEntry'

// API クライアントをモック化
const listProjectsMock = vi.fn()
const listScriptsMock = vi.fn()
const getContentsMock = vi.fn()
vi.mock('../api/client', async (importOriginal) => {
  // ApiError 等の本物のクラスは使い回したいので importOriginal で取り出す。
  const orig = await importOriginal<typeof import('../api/client')>()
  return {
    ...orig,
    createApiClient: () => ({
      listProjects: listProjectsMock,
      // #284: マルチ MD ロードで PlayerScreen が呼ぶ。既定は空配列
      //   （エントリ script.md だけの単一 script 相当）。個別テストで上書きする。
      listScripts: listScriptsMock,
      getContents: getContentsMock,
      putContents: vi.fn(),
      listAssets: vi.fn(),
      uploadAsset: vi.fn(),
      getStatus: vi.fn(),
      commit: vi.fn(),
      discard: vi.fn(),
      getTags: vi.fn(),
    }),
  }
})

// WASM パーサをモック化（jsdom で WASM 初期化はしたくない）
const parseMarkdownMock = vi.fn()
vi.mock('../wasm/parser', () => ({
  parseMarkdown: (md: string) => parseMarkdownMock(md),
  emitMarkdown: vi.fn(),
}))

const {
  getCachedParsedScriptDocumentMock,
  getCachedScriptContentMock,
  putCachedParsedScriptDocumentMock,
  putCachedScriptContentMock,
} = vi.hoisted(() => ({
  getCachedParsedScriptDocumentMock: vi.fn(),
  getCachedScriptContentMock: vi.fn(),
  putCachedParsedScriptDocumentMock: vi.fn(),
  putCachedScriptContentMock: vi.fn(),
}))
vi.mock('../game/scriptContentCache', () => ({
  getCachedParsedScriptDocument: getCachedParsedScriptDocumentMock,
  getCachedScriptContent: getCachedScriptContentMock,
  putCachedParsedScriptDocument: putCachedParsedScriptDocumentMock,
  putCachedScriptContent: putCachedScriptContentMock,
}))

// NovelPlayer / RPGPlayer は PixiJS に依存し、jsdom では init できないため
// props だけ確認できる軽い擬似コンポーネントに差し替える。
//
// #284: PlayerScreen は通常再生を events=（エントリ doc の線形ストリーム）で、
//   クロスファイルのジャンプ索引を jumpSceneIndex=（全 MD の全シーン）で渡す。
//   data-scene-* は jumpSceneIndex から読む（旧 scenes= 経路は使わない）。
const novelPlayerProps = vi.fn()
// #643: タイトル画面「設定」ボタン → NovelPlayer.openSettings()（ref経由）の配線確認用スパイ。
// PlayerScreen 側の novelPlayerRef.current?.openSettings() 呼び出しをここで捕捉する
// （実際の SettingsOverlay 開閉は PixiJS 依存で jsdom 検証不可、実体は NovelPlayer.test.tsx が担う）。
const openSettingsMock = vi.fn()
// #734 PR5: 「はじめから」「つづきから」は window.__renderer のダックタイプをやめ、NovelPlayerHandle
// （型付き）経由で renderer を呼ぶ。NovelPlayer のモックは、ハンドルの全メソッドをこのスパイで公開する。
// 型は実体の NovelPlayerHandle から取るので、ハンドルの API が変わるとこのモックが型検査で落ちる。
const handleMocks = {
  ensureAudioContext: vi.fn(),
  setDocKey: vi.fn(),
  hasQuickSave: vi.fn(() => false),
  clearQuickSave: vi.fn(),
  startFrom: vi.fn(() => Promise.resolve<SceneEntryResult>({ status: 'entered', sceneId: null })),
} satisfies Omit<NovelPlayerHandle, 'openSettings'>
// #643: novelPlayerRef.current が null の異常系（下記 15番）を再現するための切替フラグ。
// 既定 true（NovelPlayer が正常に ref を公開する）。false のときはモック側の
// useImperativeHandle の factory が null を返し、novelPlayerRef.current が null のまま維持される。
let novelPlayerRefAttached = true
function setNovelPlayerRefAttached(attached: boolean): void {
  novelPlayerRefAttached = attached
}
// タイトル画面 (#628 フェーズ2b): 旧 DOM `TitleOverlay.tsx` は PlayerScreen の兄弟要素として
// 実体レンダーされていたが、`NovelRenderer.showTitleScreen`（PixiJS 描画、jsdom で検証不可）に
// 置き換わったのに伴い NovelPlayer の `titleScreen` prop へ移動した。NovelPlayer 自体は元々
// この mock で軽量スタブ化されている（PixiJS 依存のため）ため、`titleScreen` が非 null の間は
// 旧 `TitleOverlay.tsx` と同じ testid/role/文言の DOM を最小限描画し、既存テストの「タイトルが
// 出る/消える・ボタン押下で副作用が発火する」という検証意図をそのまま保つ（PixiJS 描画そのものの
// 正しさは TitleScreenOverlay/NovelRenderer 側の別テストが担う）。
vi.mock('../components/NovelPlayer', () => ({
  // #643: 実装が forwardRef 化され PlayerScreen から ref を受け取るようになったのに合わせ、
  // モックも forwardRef 化する（ただの function component だと「refを渡せない」警告が出る）。
  // openSettings() 自体は PixiJS 依存の実 SettingsOverlay 開閉を持たないこの軽量スタブでは
  // 検証対象外（jsdom で verify 不可、実体は NovelPlayer.test.tsx が担う）だが、呼べても
  // 無害な no-op として公開しておく。
  default: forwardRef(function NovelPlayerMock(
    props: {
      events: unknown
      scenes?: unknown
      jumpSceneIndex?: unknown
      onResolveMissingScene?: (sceneId: string) => Promise<EventScene[] | null>
      assetBaseUrl?: string
      pixelArt?: boolean | null
      titleScreen?: {
        title: string
        hasSaveData: boolean
        onNewGame: () => void
        onContinue: () => void
        onOpenSettings: () => void
        onBack: () => void
        showExitButton?: boolean
      } | null
    },
    ref: Ref<NovelPlayerHandle>
  ) {
    useImperativeHandle(
      ref,
      () =>
        novelPlayerRefAttached
          ? { openSettings: openSettingsMock, ...handleMocks }
          : (null as unknown as NovelPlayerHandle),
      []
    )
    novelPlayerProps(props)
    return (
      <div
        data-testid="novel-player"
        data-event-count={Array.isArray(props.events) ? props.events.length : 0}
        data-scene-count={Array.isArray(props.jumpSceneIndex) ? props.jumpSceneIndex.length : 0}
        data-scene-ids={
          Array.isArray(props.jumpSceneIndex)
            ? (props.jumpSceneIndex as Array<{ id: string }>).map((s) => s.id).join(',')
            : ''
        }
        data-asset-base-url={props.assetBaseUrl ?? ''}
      >
        {props.titleScreen && (
          <div data-testid="title-screen-stub">
            <img
              src="title.png"
              alt={props.titleScreen.title}
              style={props.pixelArt ? { imageRendering: 'pixelated' } : undefined}
            />
            <button onClick={props.titleScreen.onNewGame}>はじめから</button>
            <button
              onClick={props.titleScreen.onContinue}
              disabled={!props.titleScreen.hasSaveData}
            >
              つづきから
            </button>
            <button onClick={props.titleScreen.onOpenSettings}>設定</button>
            <button onClick={props.titleScreen.onBack}>終了</button>
          </div>
        )}
      </div>
    )
  }),
}))

const rpgPlayerProps = vi.fn()
vi.mock('../components/RPGPlayer', () => ({
  default: (props: { gameData?: unknown; view?: string }) => {
    rpgPlayerProps(props)
    return <div data-testid="rpg-player" data-view={props.view ?? ''} />
  },
}))

// FieldPlayer も PixiJS(startFieldGame)に依存するので props だけ確認できる擬似コンポーネントに差し替える (#1135)
const fieldPlayerProps = vi.fn()
vi.mock('../components/FieldPlayer', () => ({
  default: (props: { entry: unknown }) => {
    fieldPlayerProps(props)
    return <div data-testid="field-player" />
  },
}))

// #392: iframe 埋め込み検知 isEmbedded() を stub する。純粋関数なので true/false を
// 切り替えるだけでヘッダ抑制ゲート（PlayerScreen: const embedded = isEmbedded() →
// {!embedded && <header>...}）を分岐できる（window.top 差し替えより堅牢）。既定値は
// 下の global beforeEach で false（standalone）に固定し、埋め込みテストだけ true に上書きする。
const { isEmbeddedMock } = vi.hoisted(() => ({ isEmbeddedMock: vi.fn() }))
vi.mock('../utils/isEmbedded', () => ({
  isEmbedded: isEmbeddedMock,
}))

import PlayerScreen from './PlayerScreen'
import { ApiError } from '../api/client'
import { loadRepoSave } from '../field/repoSave'

/**
 * 最後に NovelPlayer へ渡された jumpSceneIndex（= NovelRenderer.allScenes に乗る索引）を取り出す。
 * （`Array.prototype.at` はビルドの lib(ES2020) 外なので index アクセスで末尾を取る）
 */
function lastJumpSceneIndex(): EventScene[] {
  const calls = novelPlayerProps.mock.calls
  const lastCall = calls[calls.length - 1]
  expect(lastCall).toBeDefined()
  return (lastCall[0] as { jumpSceneIndex: EventScene[] }).jumpSceneIndex
}

/**
 * 最後に NovelPlayer へ渡された props 全体を取り出す（#310: skipEnabled / debugEnabled の転送確認用）。
 */
function lastNovelPlayerProps(): Record<string, unknown> {
  const calls = novelPlayerProps.mock.calls
  const lastCall = calls[calls.length - 1]
  expect(lastCall).toBeDefined()
  return lastCall[0] as Record<string, unknown>
}

/** NovelPlayer の初期入場の結果通知（HUD の debug_scene 行の元）を模して呼ぶ (#734)。 */
function reportDebugSceneEntry(sceneId: string, entered: boolean): void {
  const onInitialEntry = lastNovelPlayerProps().onInitialEntry as (report: {
    debugScene: { sceneId: string; entered: boolean } | null
  }) => void
  act(() => onInitialEntry({ debugScene: { sceneId, entered } }))
}

async function resolveMissingScene(sceneId: string): Promise<EventScene[] | null> {
  const resolver = lastNovelPlayerProps().onResolveMissingScene
  expect(typeof resolver).toBe('function')
  let result: EventScene[] | null = null
  await act(async () => {
    result = await (resolver as (id: string) => Promise<EventScene[] | null>)(sceneId)
  })
  return result
}

function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
} {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  listProjectsMock.mockReset()
  listScriptsMock.mockReset()
  // 既定: エントリ script.md だけ（= 従来の単一 script 再生と等価）
  listScriptsMock.mockResolvedValue([
    { path: 'script.md', sha: 's', size: 1, title: null, hidden: false },
  ])
  getContentsMock.mockReset()
  getCachedParsedScriptDocumentMock.mockReset()
  getCachedParsedScriptDocumentMock.mockResolvedValue(null)
  getCachedScriptContentMock.mockReset()
  getCachedScriptContentMock.mockResolvedValue(null)
  putCachedParsedScriptDocumentMock.mockReset()
  putCachedParsedScriptDocumentMock.mockResolvedValue(undefined)
  putCachedScriptContentMock.mockReset()
  putCachedScriptContentMock.mockResolvedValue(undefined)
  parseMarkdownMock.mockReset()
  novelPlayerProps.mockReset()
  openSettingsMock.mockReset()
  handleMocks.ensureAudioContext.mockReset()
  handleMocks.setDocKey.mockReset()
  handleMocks.hasQuickSave.mockReset()
  handleMocks.hasQuickSave.mockReturnValue(false)
  handleMocks.clearQuickSave.mockReset()
  handleMocks.startFrom.mockClear()
  setNovelPlayerRefAttached(true)
  rpgPlayerProps.mockReset()
  fieldPlayerProps.mockReset()
  isEmbeddedMock.mockReset()
  // 既定は standalone（非 iframe）。jsdom の本物 isEmbedded() も self===top で false を
  // 返すので後方互換。埋め込みを検証するテストだけ mockReturnValue(true) で上書きする。
  isEmbeddedMock.mockReturnValue(false)
  // #404: intermission.md 取得（assets/raw 経由の生 fetch）を 404（未配置）で既定応答させる。
  // title.png と違い <img> ではなく fetch() を直接叩くため、モックしないと jsdom で実ネットワーク
  // アクセスが発生して失敗し、無関係なテストの console.warn 検証を汚染する。intermission.md の
  // 取得/parse 自体を検証するテストは個別に上書きする。
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404 } as Response)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PlayerScreen', () => {
  it('#341: visualViewport.height を PlayerScreen の高さに使う', () => {
    const originalVisualViewport = window.visualViewport
    listProjectsMock.mockReturnValue(new Promise(() => {}))

    const visualViewport = new EventTarget() as VisualViewport
    Object.defineProperty(visualViewport, 'height', {
      configurable: true,
      value: 615,
    })
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: visualViewport,
    })

    const { container } = render(
      <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    const root = container.firstElementChild as HTMLElement
    expect(root.style.height).toBe('615px')
    expect(root.style.minHeight).toBe('615px')

    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: originalVisualViewport,
    })
  })

  it('main ブランチから章データを取得して NovelPlayer に渡す', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'friday-1930', title: '友達 1930', repo: 'kako-jun/friday-1930' },
    ])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha1',
      content: '# chapter\n\n## scene\n\n- dialog: hello',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          id: 'c1',
          title: 'chapter',
          default_bgm: null,
          scenes: [
            {
              id: 's1',
              title: 'scene',
              events: [
                {
                  Dialog: {
                    character: null,
                    expression: null,
                    position: null,
                    text: 'hello',
                  },
                },
              ],
            },
          ],
        },
      ],
    })

    render(
      <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    // main ブランチ指定で取得していること
    expect(getContentsMock).toHaveBeenCalledWith('friday-1930', 'script.md', 'main')

    // パース結果が NovelPlayer に流れていること（dialog 1件→1イベント）
    const player = screen.getByTestId('novel-player')
    expect(player.getAttribute('data-event-count')).toBe('1')
    // assets ベース URL は Worker proxy 経由
    expect(player.getAttribute('data-asset-base-url')).toBe(
      'http://api.test/api/projects/friday-1930/assets/raw'
    )

    // タイトル表示（ヘッダーの h1 とタイトルオーバーレイの h1 の両方に表示される）
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings.some((h) => h.textContent === '友達 1930')).toBe(true)

    // 編集 UI が描画されていないこと（編集モード固有の文字列が無い）
    expect(screen.queryByText('保存')).toBeNull()
    expect(screen.queryByText('破棄')).toBeNull()
    expect(screen.queryByText('アセット管理')).toBeNull()
    expect(screen.queryByRole('button', { name: 'ノベル' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'RPG' })).toBeNull()
  })

  it('#314: hard reload の cold path を短くするため project 情報待ちと scripts 一覧取得を並列に始める', async () => {
    const projects = deferred<Array<{ name: string; title: string; repo: string }>>()
    listProjectsMock.mockReturnValue(projects.promise)
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 'entry-sha', size: 1, title: null, hidden: false },
    ])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'entry-sha',
      content: 'entry-markdown',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: 'entry-scene', title: 'entry', view: 'TopDown', events: [] }],
        },
      ],
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(listScriptsMock).toHaveBeenCalledWith('theo-hayami', 'main')
    })
    expect(screen.getByRole('status')).toBeInTheDocument()

    await act(async () => {
      projects.resolve([{ name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' }])
    })

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
  })

  it('#314: 初期ロードでは entry MD だけを取得して NovelPlayer に渡す', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // listScripts: エントリ + サブ MD 2 本（hidden は除外される）
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
      { path: 'content/scripts/free/a.md', sha: 's1', size: 1, title: null, hidden: false },
      { path: 'content/scripts/main/b.md', sha: 's2', size: 1, title: null, hidden: false },
      { path: 'content/scripts/secret.md', sha: 's3', size: 1, title: null, hidden: true },
    ])

    // getContents は path ごとに別の内容を返す
    getContentsMock.mockImplementation(async (_name: string, path: string) => ({
      path,
      sha: 'x',
      content: path,
    }))

    // parseMarkdown は path 文字列をシーン id にしてドキュメントを返す
    parseMarkdownMock.mockImplementation(async (md: string) => ({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [
            { id: `hub-${md}`, title: 't', view: 'TopDown', events: [] },
            { id: `scene2-${md}`, title: 't2', view: 'TopDown', events: [] },
          ],
        },
      ],
    }))

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    const player = screen.getByTestId('novel-player')
    // 初期表示では entry(script.md) の 2 シーンだけ。サブ MD は選択後に lazy load する。
    expect(player.getAttribute('data-scene-count')).toBe('2')

    // 連結順: エントリ script.md のシーンが先頭
    const ids = (player.getAttribute('data-scene-ids') ?? '').split(',')
    expect(ids[0]).toBe('hub-script.md')
    expect(ids[1]).toBe('scene2-script.md')
    expect(ids).not.toContain('hub-content/scripts/free/a.md')
    expect(ids).not.toContain('hub-content/scripts/main/b.md')
    // hidden=true の secret.md とサブ MD は初期取得されない
    expect(getContentsMock).not.toHaveBeenCalledWith(
      'theo-hayami',
      'content/scripts/secret.md',
      'main'
    )
    expect(getContentsMock).not.toHaveBeenCalledWith(
      'theo-hayami',
      'content/scripts/free/a.md',
      'main'
    )
  })

  it('#314 Phase 2: entry MD が IndexedDB cache hit なら contents API を呼ばない', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    listScriptsMock.mockResolvedValue([
      { path: 'content/scripts/script.md', sha: 'entry-sha', size: 1, title: null, hidden: false },
      { path: 'content/scripts/free/a.md', sha: 'a-sha', size: 1, title: null, hidden: false },
    ])
    getCachedScriptContentMock.mockImplementation(async ({ path }: { path: string }) =>
      path === 'content/scripts/script.md' ? 'cached-entry-markdown' : null
    )
    getContentsMock.mockResolvedValue({
      path: 'content/scripts/script.md',
      sha: 'entry-sha',
      content: 'network-entry-markdown',
    })
    parseMarkdownMock.mockImplementation(async (md: string) => ({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: `scene-${md}`, title: md, view: 'TopDown', events: [] }],
        },
      ],
    }))

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    expect(getCachedScriptContentMock).toHaveBeenCalledWith({
      projectName: 'theo-hayami',
      ref: 'main',
      path: 'content/scripts/script.md',
      sha: 'entry-sha',
    })
    expect(getContentsMock).not.toHaveBeenCalled()
    expect(putCachedScriptContentMock).not.toHaveBeenCalled()
    expect(parseMarkdownMock).toHaveBeenCalledWith('cached-entry-markdown')
    expect(screen.getByTestId('novel-player').getAttribute('data-scene-ids')).toBe(
      'scene-cached-entry-markdown'
    )
  })

  it('#314 Phase 3: parse済み entry MD cache hit なら contents API も parseMarkdown も呼ばない', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    listScriptsMock.mockResolvedValue([
      { path: 'content/scripts/script.md', sha: 'entry-sha', size: 1, title: null, hidden: false },
    ])
    getCachedParsedScriptDocumentMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: 'scene-parsed-cache', title: 'cached', view: 'TopDown', events: [] }],
        },
      ],
    })
    getContentsMock.mockResolvedValue({
      path: 'content/scripts/script.md',
      sha: 'entry-sha',
      content: 'network-entry-markdown',
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    expect(getCachedParsedScriptDocumentMock).toHaveBeenCalledWith({
      projectName: 'theo-hayami',
      ref: 'main',
      path: 'content/scripts/script.md',
      sha: 'entry-sha',
    })
    expect(getCachedScriptContentMock).not.toHaveBeenCalled()
    expect(getContentsMock).not.toHaveBeenCalled()
    expect(parseMarkdownMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('novel-player').getAttribute('data-scene-ids')).toBe(
      'scene-parsed-cache'
    )
  })

  it('#314 Phase 2: cache miss なら contents API から取得して sha 付きで保存する', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 'listed-sha', size: 1, title: null, hidden: false },
    ])
    getCachedScriptContentMock.mockResolvedValue(null)
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'contents-sha',
      content: 'network-markdown',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: 'scene-network', title: 'network', view: 'TopDown', events: [] }],
        },
      ],
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    expect(getContentsMock).toHaveBeenCalledWith('theo-hayami', 'script.md', 'main')
    expect(putCachedScriptContentMock).toHaveBeenCalledWith(
      {
        projectName: 'theo-hayami',
        ref: 'main',
        path: 'script.md',
        sha: 'listed-sha',
      },
      'network-markdown'
    )
    expect(putCachedParsedScriptDocumentMock).toHaveBeenCalled()
  })

  it('#314 Phase 2: cache hit した lazy MD も contents API を呼ばずに解決する', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 'entry-sha', size: 1, title: null, hidden: false },
      { path: 'content/scripts/free/a.md', sha: 'a-sha', size: 1, title: null, hidden: false },
    ])
    getCachedScriptContentMock.mockImplementation(async ({ path }: { path: string }) => {
      if (path === 'script.md') return 'entry'
      if (path === 'content/scripts/free/a.md') return 'cached-a'
      return null
    })
    getContentsMock.mockResolvedValue({
      path: 'unused.md',
      sha: 'unused',
      content: 'unused',
    })
    parseMarkdownMock.mockImplementation(async (md: string) => ({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes:
            md === 'entry'
              ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
              : [{ id: 'far-scene', title: 'far', view: 'TopDown', events: [] }],
        },
      ],
    }))

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
    expect(getContentsMock).not.toHaveBeenCalled()

    const loadedScenes = await resolveMissingScene('far-scene')

    expect(loadedScenes?.some((s) => s.id === 'far-scene')).toBe(true)
    expect(getCachedScriptContentMock).toHaveBeenCalledWith({
      projectName: 'theo-hayami',
      ref: 'main',
      path: 'content/scripts/free/a.md',
      sha: 'a-sha',
    })
    expect(getContentsMock).not.toHaveBeenCalled()
  })

  it('#314: 未ロード scene へのジャンプ時に別 MD を追加取得して解決する', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // エントリ + 別 MD 1 本
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
      { path: 'content/scripts/free/a.md', sha: 's1', size: 1, title: null, hidden: false },
    ])
    getContentsMock.mockImplementation(async (_name: string, path: string) => ({
      path,
      sha: 'x',
      content: path,
    }))
    // エントリ script.md には開始シーン entry-hub、別 MD には別シーン far-scene を持たせる。
    parseMarkdownMock.mockImplementation(async (md: string) => {
      const isEntry = md === 'script.md'
      return {
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: isEntry
              ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
              : [{ id: 'far-scene', title: 'far', view: 'TopDown', events: [] }],
          },
        ],
      }
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    // 初期索引は entry のみ。
    const scenes = lastJumpSceneIndex()
    expect(scenes[0]?.id).toBe('entry-hub')
    expect(findSceneById(scenes, 'far-scene')).toBeUndefined()

    const loadedScenes = await resolveMissingScene('far-scene')
    expect(loadedScenes).not.toBeNull()
    expect(getContentsMock).toHaveBeenCalledWith('theo-hayami', 'content/scripts/free/a.md', 'main')

    const jumped = findSceneById(loadedScenes ?? [], 'far-scene')
    expect(jumped).toBeDefined()
    expect(jumped?.title).toBe('far')
    // 逆方向（別 MD → エントリ）も解決できる
    expect(findSceneById(loadedScenes ?? [], 'entry-hub')?.title).toBe('hub')

    // #667: resolveMissingScene が返す値だけでなく、NovelPlayer へ渡す React state
    // 側（jumpSceneIndex= props）にも同時に反映されていること。fluid remount 時は
    // この props のスナップショットでレンダラーがゼロから再初期化されるため、ここが
    // 古いままだと再マウント後に遅延ロード済みルートを見失う。
    expect(findSceneById(lastJumpSceneIndex(), 'far-scene')).toBeDefined()

    getContentsMock.mockClear()
    const cachedScenes = await resolveMissingScene('far-scene')
    expect(cachedScenes).not.toBeNull()
    expect(getContentsMock).not.toHaveBeenCalled()
  })

  describe('#667: fluid remount 時の allScenes staleness（resolveMissingScene の複数回・失敗系・並行呼び出し）', () => {
    // entry(script.md) + routeA.md + routeB.md の3ファイル構成。#314 の2ファイル構成テストを
    // 3ファイルに拡張し、「複数回の異なるファイルの lazy load が累積する」ことを検証する。
    function mockThreeFileProject(): void {
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'content/scripts/routeA.md', sha: 's1', size: 1, title: null, hidden: false },
        { path: 'content/scripts/routeB.md', sha: 's2', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md === 'script.md'
        const isRouteA = md === 'content/scripts/routeA.md'
        return {
          engine: 'name-name',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              scenes: isEntry
                ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
                : isRouteA
                  ? [{ id: 'sceneA', title: 'a', view: 'TopDown', events: [] }]
                  : [{ id: 'sceneB', title: 'b', view: 'TopDown', events: [] }],
            },
          ],
        }
      })
    }

    it('複数回の異なるファイルの lazy load が累積して allScenes に反映される（先に解決した sceneA が後続の sceneB 解決で消えない）', async () => {
      mockThreeFileProject()

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      await resolveMissingScene('sceneA')
      const afterA = lastJumpSceneIndex()
      expect(findSceneById(afterA, 'entry-hub')).toBeDefined()
      expect(findSceneById(afterA, 'sceneA')).toBeDefined()

      await resolveMissingScene('sceneB')
      const afterB = lastJumpSceneIndex()
      // 本題: sceneB を解決した後も、先に解決していた entry-hub / sceneA が
      // 消えていない（3件とも揃っている＝非減少で累積する）こと。
      expect(findSceneById(afterB, 'entry-hub')).toBeDefined()
      expect(findSceneById(afterB, 'sceneA')).toBeDefined()
      expect(findSceneById(afterB, 'sceneB')).toBeDefined()
    })

    it('lazy load 候補が全滅（全取得失敗）した場合、resolveMissingScene は null を返し allScenes は変化しない（setAllScenes が一度も呼ばれない）', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'content/scripts/bad1.md', sha: 's1', size: 1, title: null, hidden: false },
        { path: 'content/scripts/bad2.md', sha: 's2', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => {
        if (path !== 'script.md') {
          throw new Error(`failed to fetch ${path}`)
        }
        return { path, sha: 'x', content: path }
      })
      parseMarkdownMock.mockImplementation(async () => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }],
          },
        ],
      }))

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      const callsBefore = novelPlayerProps.mock.calls.length
      expect(lastJumpSceneIndex().map((s) => s.id)).toEqual(['entry-hub'])

      const resolved = await resolveMissingScene('missing-scene')
      expect(resolved).toBeNull()

      // 失敗経路では setAllScenes が呼ばれない＝再レンダーで NovelPlayer に新しい
      // props が渡されることも無い。allScenes の内容も初期状態のまま。
      expect(novelPlayerProps.mock.calls.length).toBe(callsBefore)
      expect(lastJumpSceneIndex().map((s) => s.id)).toEqual(['entry-hub'])
    })

    it('重複IDが無いファイルの lazy load では warning を出さず、重複IDが実際に生じた lazy load でだけ正しく発火する', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'content/scripts/routeA.md', sha: 's1', size: 1, title: null, hidden: false },
        { path: 'content/scripts/routeB.md', sha: 's2', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md === 'script.md'
        const isRouteA = md === 'content/scripts/routeA.md'
        return {
          engine: 'name-name',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              // routeA は重複無し。routeB は entry と同じ id 'entry-hub' を持ち、
              // routeB を lazy load した時点で初めて重複が生じる。
              scenes: isEntry
                ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
                : isRouteA
                  ? [{ id: 'sceneA', title: 'a', view: 'TopDown', events: [] }]
                  : [
                      { id: 'sceneB', title: 'b', view: 'TopDown', events: [] },
                      { id: 'entry-hub', title: 'dup-hub', view: 'TopDown', events: [] },
                    ],
            },
          ],
        }
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      await resolveMissingScene('sceneA')
      expect(warnSpy).not.toHaveBeenCalled()

      await resolveMissingScene('sceneB')
      expect(warnSpy).toHaveBeenCalled()
      const warned = warnSpy.mock.calls.some(
        (call) => typeof call[0] === 'string' && call[0].includes('entry-hub')
      )
      expect(warned).toBe(true)
    })

    it('並行 resolveMissingScene 呼び出し（sceneA/sceneB を同時開始し、後発の sceneB を先に確定させる）でも allScenes が退行しない', async () => {
      mockThreeFileProject()

      const deferredA = deferred<{ path: string; sha: string; content: string }>()
      const deferredB = deferred<{ path: string; sha: string; content: string }>()
      getContentsMock.mockImplementation(async (_name: string, path: string) => {
        if (path === 'script.md') return { path, sha: 'x', content: path }
        if (path === 'content/scripts/routeA.md') return deferredA.promise
        if (path === 'content/scripts/routeB.md') return deferredB.promise
        throw new Error(`unexpected path ${path}`)
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      const resolver = lastNovelPlayerProps().onResolveMissingScene as (
        id: string
      ) => Promise<EventScene[] | null>

      let resultA: EventScene[] | null = null
      let resultB: EventScene[] | null = null
      await act(async () => {
        const pA = resolver('sceneA').then((r) => {
          resultA = r
        })
        const pB = resolver('sceneB').then((r) => {
          resultB = r
        })
        // sceneB 側（後発）の fetch を先に解決し、その後で sceneA 側（先発）を解決する。
        // 「後から確定した方が state を巻き戻さない」ことを確認するため、あえて
        // 呼び出し順とは逆に解決順を操作する。
        deferredB.resolve({
          path: 'content/scripts/routeB.md',
          sha: 'x',
          content: 'content/scripts/routeB.md',
        })
        await Promise.resolve()
        await Promise.resolve()
        deferredA.resolve({
          path: 'content/scripts/routeA.md',
          sha: 'x',
          content: 'content/scripts/routeA.md',
        })
        await Promise.all([pA, pB])
      })

      expect(resultA).not.toBeNull()
      expect(resultB).not.toBeNull()

      const finalScenes = lastJumpSceneIndex()
      expect(findSceneById(finalScenes, 'entry-hub')).toBeDefined()
      expect(findSceneById(finalScenes, 'sceneA')).toBeDefined()
      expect(findSceneById(finalScenes, 'sceneB')).toBeDefined()
    })
  })

  describe('#607: event_image_transition のマルチファイル継承（サブMD自身が宣言していない場合、エントリの実効値をparse前に注入する）', () => {
    const entryMarkdown =
      '---\nengine: name-name\nevent_image_transition: "pixelate"\n---\n\n## entry-hub: hub\n'

    it('サブMDが event_image_transition を宣言していなければ、エントリの実効値(pixelate)が注入されてparseされる', async () => {
      listProjectsMock.mockResolvedValue([
        { name: 'gymnasia-like', title: 'g', repo: 'kako-jun/gymnasia-like' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'route07/01.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      const subMarkdown = '---\nengine: name-name\n---\n\n## far-scene: far\n'
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path === 'script.md' ? entryMarkdown : subMarkdown,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md.includes('## entry-hub')
        return {
          engine: 'name-name',
          // normalizeDocument（実運用）は常に具体値を埋めるので、モックでもそれに揃える。
          event_image_transition: isEntry ? 'Pixelate' : 'Fade',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              scenes: isEntry
                ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
                : [{ id: 'far-scene', title: 'far', view: 'TopDown', events: [] }],
            },
          ],
        }
      })

      render(
        <PlayerScreen projectName="gymnasia-like" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      await resolveMissingScene('far-scene')

      const subCallArg = parseMarkdownMock.mock.calls
        .map((c) => c[0] as string)
        .find((md) => md.includes('## far-scene'))
      expect(subCallArg).toBeDefined()
      expect(subCallArg).toContain('event_image_transition: "pixelate"')
    })

    it('サブMDが自身で event_image_transition を宣言していれば、エントリの実効値で上書き注入しない', async () => {
      listProjectsMock.mockResolvedValue([
        { name: 'gymnasia-like', title: 'g', repo: 'kako-jun/gymnasia-like' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'route07/01.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      const subMarkdown =
        '---\nengine: name-name\nevent_image_transition: "fade"\n---\n\n## far-scene: far\n'
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path === 'script.md' ? entryMarkdown : subMarkdown,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md.includes('## entry-hub')
        return {
          engine: 'name-name',
          event_image_transition: isEntry ? 'Pixelate' : 'Fade',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              scenes: isEntry
                ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
                : [{ id: 'far-scene', title: 'far', view: 'TopDown', events: [] }],
            },
          ],
        }
      })

      render(
        <PlayerScreen projectName="gymnasia-like" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      await resolveMissingScene('far-scene')

      const subCallArg = parseMarkdownMock.mock.calls
        .map((c) => c[0] as string)
        .find((md) => md.includes('## far-scene'))
      expect(subCallArg).toBeDefined()
      // 元の宣言（fade）のまま。二重注入・上書きが起きていない。
      expect(subCallArg).toBe(subMarkdown)
      expect(subCallArg?.match(/event_image_transition/g)?.length).toBe(1)
    })

    it('エントリの実効値が既定(fade)のときはサブMDへ注入しない(no-op)', async () => {
      listProjectsMock.mockResolvedValue([
        { name: 'plain-project', title: 'p', repo: 'kako-jun/plain-project' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'route07/01.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      const plainEntryMarkdown = '---\nengine: name-name\n---\n\n## entry-hub: hub\n'
      const subMarkdown = '---\nengine: name-name\n---\n\n## far-scene: far\n'
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path === 'script.md' ? plainEntryMarkdown : subMarkdown,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md.includes('## entry-hub')
        return {
          engine: 'name-name',
          event_image_transition: 'Fade',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              scenes: isEntry
                ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
                : [{ id: 'far-scene', title: 'far', view: 'TopDown', events: [] }],
            },
          ],
        }
      })

      render(
        <PlayerScreen projectName="plain-project" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      await resolveMissingScene('far-scene')

      const subCallArg = parseMarkdownMock.mock.calls
        .map((c) => c[0] as string)
        .find((md) => md.includes('## far-scene'))
      expect(subCallArg).toBe(subMarkdown)
    })
  })

  it('#284: listScripts が失敗したら単一 script.md 再生にフォールバックする', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // listScripts が使えない / 失敗（旧 Worker・テストスタブ等）
    listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
    // エントリ script.md だけは取得できる
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha-entry',
      content: 'script.md',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: 'only-scene', title: 'only', view: 'TopDown', events: [] }],
        },
      ],
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    const player = screen.getByTestId('novel-player')
    // エントリ 1 本のシーンだけで再生継続（エラーにならない）
    expect(player.getAttribute('data-scene-count')).toBe('1')
    expect(player.getAttribute('data-scene-ids')).toBe('only-scene')
    // エラー表示は出ない
    expect(screen.queryByRole('alert')).toBeNull()
    // エントリ script.md は main で取得済み
    expect(getContentsMock).toHaveBeenCalledWith('theo-hayami', 'script.md', 'main')
  })

  it('#284: 個別 MD の取得/parse 失敗時は残りの MD で再生継続する', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // エントリ + 壊れた MD(bad) + 正常な MD(good)
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
      { path: 'content/scripts/bad.md', sha: 's1', size: 1, title: null, hidden: false },
      { path: 'content/scripts/good.md', sha: 's2', size: 1, title: null, hidden: false },
    ])
    // bad.md の getContents は失敗、それ以外は成功
    getContentsMock.mockImplementation(async (_name: string, path: string) => {
      if (path === 'content/scripts/bad.md') {
        throw new Error('failed to fetch bad.md')
      }
      return { path, sha: 'x', content: path }
    })
    parseMarkdownMock.mockImplementation(async (md: string) => ({
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'c',
          hidden: false,
          default_bgm: null,
          scenes: [{ id: `scene-${md}`, title: md, view: 'TopDown', events: [] }],
        },
      ],
    }))

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    const player = screen.getByTestId('novel-player')
    const ids = (player.getAttribute('data-scene-ids') ?? '').split(',')
    // 初期表示では entry のみ。bad/good はまだ取得しない。
    expect(ids).toEqual(['scene-script.md'])
    expect(player.getAttribute('data-scene-count')).toBe('1')

    const loadedScenes = await resolveMissingScene('scene-content/scripts/good.md')
    const loadedIds = (loadedScenes ?? []).map((s) => s.id)
    // lazy fallback で bad.md の失敗を飛ばし、good.md を読み込む。
    expect(loadedIds).toContain('scene-script.md')
    expect(loadedIds).toContain('scene-content/scripts/good.md')
    expect(loadedIds).not.toContain('scene-content/scripts/bad.md')
    // 全体としてエラー表示にはならない
    expect(screen.queryByRole('alert')).toBeNull()

    // #667: resolveMissingScene の戻り値だけでなく、NovelPlayer へ渡す React state
    // （jumpSceneIndex= props）も good.md 由来のシーンぶんだけ増分しており、
    // 取得に失敗した bad.md 由来のシーンで汚染されていないこと。
    const jumpIds = lastJumpSceneIndex().map((s) => s.id)
    expect(jumpIds).toContain('scene-script.md')
    expect(jumpIds).toContain('scene-content/scripts/good.md')
    expect(jumpIds).not.toContain('scene-content/scripts/bad.md')
  })

  it('#284: シーン ID 重複時は先勝ち + warning を出す', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // エントリと別 MD で同じシーン ID 'dup' を持つ
    listScriptsMock.mockResolvedValue([
      { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
      { path: 'content/scripts/later.md', sha: 's1', size: 1, title: null, hidden: false },
    ])
    getContentsMock.mockImplementation(async (_name: string, path: string) => ({
      path,
      sha: 'x',
      content: path,
    }))
    parseMarkdownMock.mockImplementation(async (md: string) => {
      const isEntry = md === 'script.md'
      return {
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            // 両方が id 'dup' を持つ。later は lazy load の target も併せ持つ。
            scenes: isEntry
              ? [{ id: 'dup', title: 'entry-dup', view: 'TopDown', events: [] }]
              : [
                  { id: 'dup', title: 'later-dup', view: 'TopDown', events: [] },
                  { id: 'later-only', title: 'later-only', view: 'TopDown', events: [] },
                ],
          },
        ],
      }
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })

    // 初期表示は entry のみなので、まだ重複は検出されない。
    expect(warnSpy).not.toHaveBeenCalled()

    const loadedScenes = await resolveMissingScene('later-only')

    // lazy load で later.md を足した時点で重複 ID を検出して warning を出す
    expect(warnSpy).toHaveBeenCalled()
    const warned = warnSpy.mock.calls.some(
      (call) => typeof call[0] === 'string' && call[0].includes('dup')
    )
    expect(warned).toBe(true)

    // 先勝ち: findSceneById は先頭（エントリ）のシーンを返す
    expect(findSceneById(loadedScenes ?? [], 'dup')?.title).toBe('entry-dup')
  })

  it('RPG シーンを含むドキュメントは RPGPlayer に渡す', async () => {
    listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha2',
      content: '# rpg',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          id: 'c1',
          title: 'rpg chapter',
          default_bgm: null,
          scenes: [
            {
              id: 'rpg-map',
              title: 'rpg scene',
              events: [
                {
                  RpgMap: {
                    width: 3,
                    height: 2,
                    tile_size: 16,
                    tiles: [
                      [0, 0, 0],
                      [0, 0, 0],
                    ],
                    wall_heights: null,
                    floor_heights: null,
                    ceiling_heights: null,
                  },
                },
              ],
            },
          ],
        },
      ],
    })

    render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)

    await waitFor(() => {
      expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
    })

    // NovelPlayer は描画されないこと
    expect(screen.queryByTestId('novel-player')).toBeNull()
    // #746: アセットのベース URL が RPGPlayer に渡る
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ assetBaseUrl: 'http://api.test/api/projects/demo/assets/raw' })
    )
  })

  it('RPG シーンより前にノベルパートがある作品は先に NovelPlayer で再生し、終劇で RPGPlayer へ切り替える (#1277)', async () => {
    listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha3',
      content: '# mixed',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          id: 'c1',
          title: 'mixed chapter',
          default_bgm: null,
          scenes: [
            {
              id: 'opening',
              title: 'opening',
              events: [{ Narration: { text: ['1930年代、とある町。'] } }],
            },
            {
              id: 'rpg-map',
              title: 'rpg scene',
              events: [
                {
                  RpgMap: {
                    width: 3,
                    height: 2,
                    tile_size: 16,
                    tiles: [
                      [0, 0, 0],
                      [0, 0, 0],
                    ],
                    wall_heights: null,
                    floor_heights: null,
                    ceiling_heights: null,
                  },
                },
              ],
            },
          ],
        },
      ],
    })

    render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)

    // 最初は RPG ではなくノベルパート (opening の 1 イベントだけ) が出る
    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('rpg-player')).toBeNull()
    expect(screen.getByTestId('novel-player')).toHaveAttribute('data-event-count', '1')
    const novelProps = novelPlayerProps.mock.lastCall?.[0] as {
      onStoryEndedChange?: (ended: boolean) => void
    }
    expect(typeof novelProps.onStoryEndedChange).toBe('function')

    // 終劇通知で RPGPlayer へ切り替わる
    await act(async () => {
      novelProps.onStoryEndedChange?.(true)
    })
    await waitFor(() => {
      expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('novel-player')).toBeNull()
  })

  it('前のノベルパートで立てたフラグを RPGPlayer に渡す (#1069)', async () => {
    listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
    getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'sha3', content: '# mixed' })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      chapters: [
        {
          id: 'c1',
          title: 'c',
          default_bgm: null,
          scenes: [
            { id: 'opening', title: 'o', events: [{ Narration: { text: ['前'] } }] },
            {
              id: 'rpg-map',
              title: 'r',
              events: [{ RpgMap: { width: 1, height: 1, tile_size: 16, tiles: [[0]] } }],
            },
          ],
        },
      ],
    })
    render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)
    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
    const novelProps = novelPlayerProps.mock.lastCall?.[0] as {
      onStoryEndedChange?: (ended: boolean, flags?: Record<string, unknown>) => void
    }
    const flags = { f: { Bool: true } }
    await act(async () => {
      novelProps.onStoryEndedChange?.(true, flags)
    })
    await waitFor(() => {
      expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
    })
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ initialFlags: flags })
    )
  })

  // --- #1284: `?scene=` で RPG シーン（サブ MD 含む）を直接開く ---
  //
  // エントリ = ノベル opening + RPG シーン2つ（town-a 幅3 / town-b 幅4）、
  // サブ MD (dq-town.md) = マスター定義シーン dq-data + RPG シーン dq-town（幅5・Raycast）
  // という friday-1930 + dq-town.md 相当の構成で、`?scene=` の RPG 選択を検証する。
  // RPGPlayer へ渡る gameData（RPGProject）を rpgPlayerProps 経由で観測する。
  describe('#1284: ?scene= で RPG シーンを直接開く', () => {
    beforeEach(() => {
      window.history.pushState({}, '', '/')
    })
    afterEach(() => {
      window.history.pushState({}, '', '/')
    })

    const rpgMapEvent = (width: number) => ({
      RpgMap: {
        width,
        height: 2,
        tile_size: 16,
        tiles: Array.from({ length: 2 }, () => Array.from({ length: width }, () => 0)),
        wall_heights: null,
        floor_heights: null,
        ceiling_heights: null,
        encounter_rate: null,
        encounter_groups: null,
      },
    })

    const entryDoc = {
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'entry chapter',
          hidden: false,
          default_bgm: null,
          scenes: [
            {
              id: 'opening',
              title: 'opening',
              view: 'TopDown',
              events: [{ Narration: { text: ['1930年代、とある町。'] } }],
            },
            {
              id: 'town-a',
              title: 'town a',
              view: 'TopDown',
              events: [rpgMapEvent(3)],
            },
            {
              id: 'town-b',
              title: 'town b',
              view: 'TopDown',
              events: [rpgMapEvent(4)],
            },
          ],
        },
      ],
    }

    const dqDoc = {
      engine: 'name-name',
      chapters: [
        {
          number: 1,
          title: 'dq chapter',
          hidden: false,
          default_bgm: null,
          scenes: [
            {
              id: 'dq-data',
              title: 'dq data',
              view: 'TopDown',
              events: [{ Monster: { id: 'dqslime', name: 'DQスライム' } }],
            },
            {
              id: 'dq-town',
              title: 'dq town',
              view: 'Raycast',
              events: [
                rpgMapEvent(5),
                { PlayerStart: { x: 1, y: 1, direction: 'Down' } },
                {
                  Npc: {
                    id: 'dq-guide',
                    name: 'ガイド',
                    x: 2,
                    y: 1,
                    color: '#88ccff',
                    message: ['dq の町へようこそ。'],
                    sprite: null,
                    frames: null,
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    function mockDqProject() {
      listProjectsMock.mockResolvedValue([
        { name: 'friday-1930', title: 'Friday 19:30', repo: 'kako-jun/friday-1930' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'dq-town.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === 'dq-town.md') return dqDoc
        if (md === 'script.md') return entryDoc
        return { engine: 'name-name', chapters: [] }
      })
    }

    function lastRpgGameData(): {
      map: { width: number }
      view: string
      monsters: Record<string, unknown>
      npcs: unknown[]
    } {
      const calls = rpgPlayerProps.mock.calls
      const lastCall = calls[calls.length - 1]
      expect(lastCall).toBeDefined()
      return (lastCall[0] as { gameData: never }).gameData
    }

    it('?scene=dq-town: サブ MD の RPG シーンを直接 RPGPlayer で開く（その doc のマスター・NPC が適用され、ノベルは挟まない）', async () => {
      window.history.pushState({}, '', '?scene=dq-town')
      mockDqProject()
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
      })
      // ノベル（opening）もタイトルも挟まず直接 RPG に入る
      expect(screen.queryByTestId('novel-player')).toBeNull()
      expect(screen.getByTestId('rpg-player')).toHaveAttribute('data-view', 'raycast')
      const gameData = lastRpgGameData()
      // dq-town のマップ（幅5）が選ばれている（エントリの town-a 幅3 ではない）
      expect(gameData.map.width).toBe(5)
      expect(gameData.view).toBe('raycast')
      // dq-town.md 自身のマスター定義・NPC が適用される
      expect(Object.keys(gameData.monsters)).toEqual(['dqslime'])
      expect(gameData.npcs).toHaveLength(1)
    })

    it('?scene=town-b: エントリ doc の2番目の RPG シーンが選ばれる（最初の RPG シーンではない）', async () => {
      window.history.pushState({}, '', '?scene=town-b')
      mockDqProject()
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('novel-player')).toBeNull()
      expect(lastRpgGameData().map.width).toBe(4)
    })

    it('?scene=<存在しない>: 従来挙動にフォールバックし、RPG 前ノベルから始まる', async () => {
      window.history.pushState({}, '', '?scene=no-such-scene')
      mockDqProject()
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('rpg-player')).toBeNull()
      // opening の 1 イベントだけが RPG 前ノベルとして渡る (#1277 の既定経路)
      expect(screen.getByTestId('novel-player')).toHaveAttribute('data-event-count', '1')
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('?scene= 未指定: 従来どおり RPG 前ノベル → 最初の RPG シーン (town-a) へ進む (#1277 回帰)', async () => {
      mockDqProject()
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('rpg-player')).toBeNull()
      const novelProps = novelPlayerProps.mock.lastCall?.[0] as {
        onStoryEndedChange?: (ended: boolean) => void
      }
      await act(async () => {
        novelProps.onStoryEndedChange?.(true)
      })
      await waitFor(() => {
        expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
      })
      // ハンドオフ先はエントリの最初の RPG シーン town-a（幅3）
      expect(lastRpgGameData().map.width).toBe(3)
    })

    it('?scene=opening: RPG を含む作品でノベルシーンを名指しした場合は従来どおり（deep-link 扱いで RPG 前ノベルを挟まず、最初の RPG シーンを直接開く）', async () => {
      window.history.pushState({}, '', '?scene=opening')
      mockDqProject()
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('novel-player')).toBeNull()
      // 名指しがノベルシーンなので RPG 導出は従来どおりエントリの最初の RPG シーン town-a（幅3）
      expect(lastRpgGameData().map.width).toBe(3)
    })

    it('listScripts 失敗（単一ファイルフォールバック）でも ?scene=town-b でエントリ内の2番目の RPG シーンが選ばれる', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      window.history.pushState({}, '', '?scene=town-b')
      listProjectsMock.mockResolvedValue([
        { name: 'friday-1930', title: 'Friday 19:30', repo: 'kako-jun/friday-1930' },
      ])
      listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
      getContentsMock.mockResolvedValue({
        path: 'script.md',
        sha: 'sha-entry',
        content: 'script.md',
      })
      parseMarkdownMock.mockImplementation(async (md: string) =>
        md === 'script.md' ? entryDoc : { engine: 'name-name', chapters: [] }
      )
      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByTestId('rpg-player')).toBeInTheDocument()
      })
      expect(screen.queryByTestId('novel-player')).toBeNull()
      expect(lastRpgGameData().map.width).toBe(4)
    })
  })

  describe('一枚絵フィールド作品の分岐 (#1135)', () => {
    const docOf = (events: unknown[]) => ({
      engine: 'name-name',
      chapters: [
        { id: 'c1', title: 'c', default_bgm: null, scenes: [{ id: 's1', title: 's', events }] },
      ],
    })
    const fieldDoc = docOf([{ Field: { scene: 'scene-a', x: 10, y: 20, direction: 'Left' } }])
    const rpgMap = {
      RpgMap: {
        width: 1,
        height: 1,
        tile_size: 16,
        tiles: [[0]],
        wall_heights: null,
        floor_heights: null,
        ceiling_heights: null,
      },
    }
    const open = async () => {
      listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
      render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)
    }

    it('先頭が [フィールド:] の作品は FieldPlayer(NovelPlayer・RPGPlayer は出さない)', async () => {
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'a', content: '# f' })
      parseMarkdownMock.mockResolvedValue(fieldDoc)
      await open()
      expect(await screen.findByTestId('field-player')).toBeInTheDocument()
      expect(screen.queryByTestId('novel-player')).toBeNull()
      expect(screen.queryByTestId('rpg-player')).toBeNull()
      expect(fieldPlayerProps).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entry: { sceneId: 'scene-a', x: 10, y: 20, facing: 'left' },
          entryPath: 'script.md',
          docKey: 'demo',
          assetBaseUrl: 'http://api.test/api/projects/demo/assets/raw',
        })
      )
    })

    const readerFor = async (search: string) => {
      window.history.replaceState(null, '', `/play/demo${search}`)
      listProjectsMock.mockResolvedValue([
        {
          name: 'demo',
          title: 'demo',
          repo: 'kako-jun/demo',
          scriptsDirs: { ja: 'play/ja', en: 'other/en' },
          fallbackLang: 'ja',
        },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'play/ja/script.md', sha: 's', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockResolvedValue({ path: 'x', sha: 'a', content: '# f' })
      parseMarkdownMock.mockResolvedValue(fieldDoc)
      render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)
      await screen.findByTestId('field-player')
      const calls = fieldPlayerProps.mock.calls
      return (calls[calls.length - 1][0] as { readRepoSave(id: string): Promise<string> })
        .readRepoSave
    }

    it.each(['', '?lang=en'])(
      '再開点は fallbackLang の置き場所の親の saves/ を main から読む%s (#1265)',
      async (search) => {
        const read = await readerFor(search)
        getContentsMock.mockClear()
        getContentsMock.mockResolvedValue({ path: 'x', sha: 'a', content: '{"a":1}' })
        await expect(read('x')).resolves.toBe('{"a":1}')
        expect(getContentsMock).toHaveBeenCalledWith('demo', 'play/saves/x.save.json', 'main')
        window.history.replaceState(null, '', '/')
      }
    )

    it('再開点が 404 なら「再開点（x）がありません」 (#1265)', async () => {
      const read = await readerFor('?save=x')
      getContentsMock.mockRejectedValue(new ApiError(404, undefined, 'Not Found'))
      const save = await loadRepoSave('?save=x', read)
      expect(save?.error).toBe('再開点（x）がありません')
      window.history.replaceState(null, '', '/')
    })

    it('ノベル作品は NovelPlayer のまま(台詞が先で Field が後ろでも)', async () => {
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'a', content: '# n' })
      parseMarkdownMock.mockResolvedValue(
        docOf([{ Narration: { text: 'こんにちは' } }, { Field: { scene: 'scene-a' } }])
      )
      await open()
      expect(await screen.findByTestId('novel-player')).toBeInTheDocument()
      expect(screen.queryByTestId('field-player')).toBeNull()
    })

    it('RpgMap と Field が同居する作品は RPGPlayer のまま', async () => {
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'a', content: '# r' })
      parseMarkdownMock.mockResolvedValue(docOf([{ Field: { scene: 'scene-a' } }, rpgMap]))
      await open()
      expect(await screen.findByTestId('rpg-player')).toBeInTheDocument()
      expect(screen.queryByTestId('field-player')).toBeNull()
    })

    it('loadAllDocs は hidden な md も読む。resolveScene は別 md の場面を見つけてロード済み全部を返す', async () => {
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'maps.md', sha: 's1', size: 1, title: null, hidden: false },
        { path: 'data.md', sha: 's2', size: 1, title: null, hidden: true },
      ])
      const mapsDoc = docOf([{ Narration: { text: 'm' } }])
      mapsDoc.chapters[0].scenes[0].id = 'scene-b'
      getContentsMock.mockImplementation((_p: string, path: string) =>
        Promise.resolve({ path, sha: 'x', content: `# ${path}` })
      )
      parseMarkdownMock.mockImplementation((md: string) =>
        Promise.resolve(md === '# maps.md' ? mapsDoc : md === '# data.md' ? docOf([]) : fieldDoc)
      )
      await open()
      await screen.findByTestId('field-player')
      // 初期はエントリだけ
      expect(getContentsMock).toHaveBeenCalledTimes(1)
      const props = fieldPlayerProps.mock.calls[0][0] as {
        loadAllDocs(): Promise<{ path: string }[]>
        resolveScene(id: string): Promise<{ path: string }[] | null>
      }
      let all: { path: string }[] = []
      await act(async () => {
        all = await props.loadAllDocs()
      })
      expect(all.map((d) => d.path)).toEqual(['data.md', 'maps.md', 'script.md'])
      expect(getContentsMock.mock.calls.map((c) => c[1]).sort()).toEqual([
        'data.md',
        'maps.md',
        'script.md',
      ])
      let found: { path: string }[] | null = null
      let missing: { path: string }[] | null = []
      await act(async () => {
        found = await props.resolveScene('scene-b')
        missing = await props.resolveScene('nowhere')
      })
      expect((found as { path: string }[] | null)?.map((d) => d.path)).toEqual([
        'data.md',
        'maps.md',
        'script.md',
      ])
      expect(missing).toBeNull()
    })

    it('ノベル作品では hidden な md を読まない(ノベルの遅延ロード候補に混ぜない)', async () => {
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'data.md', sha: 's2', size: 1, title: null, hidden: true },
      ])
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'a', content: '# n' })
      parseMarkdownMock.mockResolvedValue(docOf([{ Narration: { text: 'x' } }]))
      await open()
      await screen.findByTestId('novel-player')
      const props = novelPlayerProps.mock.calls[0][0] as {
        onResolveMissingScene: (id: string) => Promise<unknown>
      }
      let result: unknown = 'unset'
      await act(async () => {
        result = await props.onResolveMissingScene('nowhere')
      })
      expect(result).toBeNull()
      expect(getContentsMock.mock.calls.map((c) => c[1])).toEqual(['script.md'])
    })
  })

  it('#840: frontmatter dialog_style: ff の RPG 作品は RPGPlayer に dialogStyle="ff" が渡る（未指定は null）', async () => {
    const rpgDoc = (extra: Record<string, unknown>) => ({
      engine: 'name-name',
      ...extra,
      chapters: [
        {
          id: 'c1',
          title: 'rpg chapter',
          default_bgm: null,
          scenes: [
            {
              id: 'rpg-map',
              title: 'rpg scene',
              events: [
                {
                  RpgMap: {
                    width: 1,
                    height: 1,
                    tile_size: 16,
                    tiles: [[0]],
                    wall_heights: null,
                    floor_heights: null,
                    ceiling_heights: null,
                  },
                },
              ],
            },
          ],
        },
      ],
    })
    listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
    getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'sha2', content: '# rpg' })
    parseMarkdownMock.mockResolvedValue(rpgDoc({ dialog_style: 'ff' }))
    const { unmount } = render(
      <PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />
    )
    await waitFor(() => expect(screen.getByTestId('rpg-player')).toBeInTheDocument())
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(expect.objectContaining({ dialogStyle: 'ff' }))
    unmount()

    rpgPlayerProps.mockReset()
    parseMarkdownMock.mockResolvedValue(rpgDoc({}))
    render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)
    await waitFor(() => expect(screen.getByTestId('rpg-player')).toBeInTheDocument())
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(expect.objectContaining({ dialogStyle: null }))
  })

  it('#1287: frontmatter raycast_palette: gb の RPG 作品は RPGPlayer に raycastPalette="gb" が渡る（未指定は null）', async () => {
    const rpgDoc = (extra: Record<string, unknown>) => ({
      engine: 'name-name',
      ...extra,
      chapters: [
        {
          id: 'c1',
          title: 'rpg chapter',
          default_bgm: null,
          scenes: [
            {
              id: 'rpg-map',
              title: 'rpg scene',
              events: [
                {
                  RpgMap: {
                    width: 1,
                    height: 1,
                    tile_size: 16,
                    tiles: [[0]],
                    wall_heights: null,
                    floor_heights: null,
                    ceiling_heights: null,
                  },
                },
              ],
            },
          ],
        },
      ],
    })
    listProjectsMock.mockResolvedValue([{ name: 'demo', title: 'demo', repo: 'kako-jun/demo' }])
    getContentsMock.mockResolvedValue({ path: 'script.md', sha: 'sha2', content: '# rpg' })
    parseMarkdownMock.mockResolvedValue(rpgDoc({ raycast_palette: 'gb' }))
    const { unmount } = render(
      <PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />
    )
    await waitFor(() => expect(screen.getByTestId('rpg-player')).toBeInTheDocument())
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ raycastPalette: 'gb' })
    )
    unmount()

    rpgPlayerProps.mockReset()
    parseMarkdownMock.mockResolvedValue(rpgDoc({}))
    render(<PlayerScreen projectName="demo" apiBaseUrl="http://api.test" onBack={() => {}} />)
    await waitFor(() => expect(screen.getByTestId('rpg-player')).toBeInTheDocument())
    expect(rpgPlayerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ raycastPalette: null })
    )
  })

  it('#284: listScripts が 0 件のときは「準備中」案内を表示する', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'missing', title: 'まだ無いゲーム', repo: 'kako-jun/missing' },
    ])
    // listScripts は応答するが再生対象 .md が 1 つも無い（= まだ原稿が投入されていない）。
    listScriptsMock.mockResolvedValue([])

    render(<PlayerScreen projectName="missing" apiBaseUrl="http://api.test" onBack={() => {}} />)

    expect(await screen.findByText('まだ無いゲーム はまだ準備中です')).toBeInTheDocument()
    // エラー扱いではないので alert role は出ない
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('novel-player')).toBeNull()
    expect(screen.queryByTestId('rpg-player')).toBeNull()
    // 0 件なので個別 .md の取得には進まない
    expect(getContentsMock).not.toHaveBeenCalled()
  })

  it('#284: listScripts 不能 + 単一 script.md が 404 のときは「準備中」案内を表示する', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ApiError } = await import('../api/client')
    listProjectsMock.mockResolvedValue([
      { name: 'missing', title: 'まだ無いゲーム', repo: 'kako-jun/missing' },
    ])
    // listScripts 自体が使えない（旧 Worker 等）→ 単一 script.md 直接取得にフォールバック。
    listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
    // その単一 script.md も 404（リポにまだ原稿が無い）→ 準備中扱い。
    getContentsMock.mockRejectedValue(new ApiError(404, { error: 'not found' }, 'Not Found'))

    render(<PlayerScreen projectName="missing" apiBaseUrl="http://api.test" onBack={() => {}} />)

    expect(await screen.findByText('まだ無いゲーム はまだ準備中です')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('novel-player')).toBeNull()
    // フォールバックは直下 script.md を取りに行く
    expect(getContentsMock).toHaveBeenCalledWith('missing', 'script.md', 'main')
  })

  it('#284: theo-hayami 実構成（直下 script.md 無し・content/scripts/script.md がエントリ）で再生に入る', async () => {
    listProjectsMock.mockResolvedValue([
      { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
    ])
    // theo-hayami の実ファイル構成: リポ直下に script.md は無い。
    //   ハブ = content/scripts/script.md、各話 = content/scripts/free|main/*.md
    listScriptsMock.mockResolvedValue([
      { path: 'content/scripts/script.md', sha: 's0', size: 1, title: null, hidden: false },
      {
        path: 'content/scripts/free/netami__makiya.md',
        sha: 's1',
        size: 1,
        title: null,
        hidden: false,
      },
      { path: 'content/scripts/main/ep2.md', sha: 's2', size: 1, title: null, hidden: false },
    ])
    getContentsMock.mockImplementation(async (_name: string, path: string) => ({
      path,
      sha: 'x',
      content: path,
    }))
    // エントリ（basename === script.md）は開始シーン entry-hub を持つ。
    parseMarkdownMock.mockImplementation(async (md: string) => {
      const isEntry = md === 'content/scripts/script.md'
      const isMakiyaNetami = md === 'content/scripts/free/netami__makiya.md'
      return {
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: isEntry
              ? [{ id: 'entry-hub', title: 'hub', view: 'TopDown', events: [] }]
              : [
                  {
                    id: isMakiyaNetami ? 'makiya-netami' : `scene-${md}`,
                    title: md,
                    view: 'TopDown',
                    events: [],
                  },
                ],
          },
        ],
      }
    })

    render(
      <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    // 「準備中」ではなく再生（NovelPlayer）に入る
    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
    expect(screen.queryByText('せおはやみ はまだ準備中です')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    // 直下 script.md は取りに行かない（解決は listScripts の basename ベース）
    expect(getContentsMock).not.toHaveBeenCalledWith('theo-hayami', 'script.md', 'main')
    // 初期ロードではエントリ（content/scripts/script.md）だけを main で取得する
    expect(getContentsMock).toHaveBeenCalledWith('theo-hayami', 'content/scripts/script.md', 'main')
    expect(getContentsMock).not.toHaveBeenCalledWith(
      'theo-hayami',
      'content/scripts/free/netami__makiya.md',
      'main'
    )

    // ジャンプ索引: 初期はエントリ（content/scripts/script.md）のシーンだけ
    const scenes = lastJumpSceneIndex()
    expect(scenes[0]?.id).toBe('entry-hub')
    expect(findSceneById(scenes, 'makiya-netami')).toBeUndefined()
    // エントリは flatten された events= でも線形再生される（最低 1 シーン分のストリーム）
    const player = screen.getByTestId('novel-player')
    expect(player.getAttribute('data-scene-count')).toBe('1')

    const loadedScenes = await resolveMissingScene('makiya-netami')
    expect(getContentsMock).toHaveBeenCalledWith(
      'theo-hayami',
      'content/scripts/free/netami__makiya.md',
      'main'
    )
    expect(findSceneById(loadedScenes ?? [], 'makiya-netami')).toBeDefined()
  })

  // #556: `routeNN/NN-slug.md` 命名規則（Gymnasia等）の候補パス解決。
  //
  // 検証の要点（旧実装でも brute-force フォールバックで最終的には解決していたため、
  // 「解決される」だけでは偽陰性になる）:
  //   - 正しい候補パスが**最初の試行で直接** fetch されること（getContents 呼び出し
  //     回数・呼び出し引数まで assert する）
  //   - 同名 basename を持つ他 route のファイルが誤って fetch されないこと
  //     （route01/02/05/06 の 02-life.md 衝突ケースが最重要）
  describe('PlayerScreen inferScriptPathsForSceneId: routeNN/NN-slug.md 命名規則の候補解決 (#556)', () => {
    const ROUTE_PROJECT_NAME = 'gymnasia-route-fixture'

    // sceneId → 実ファイルの対応表。02-life.md は route01/02/05/06 の 4 route に同名で
    // 存在する（Gymnasia 実データの同名 basename 衝突ケースを再現）。route9/x.md は
    // route 番号が 1 桁のケース、free/netami__makiya.md は route 形式(`r\d+-slug`)に
    // 一致しない theo-hayami パターンの decoy（デシジョンテーブル行5 用）。
    const SCENE_ID_BY_PATH: Record<string, string> = {
      'script.md': 'entry-hub',
      'route01/02-life.md': 'r01-02-life',
      'route02/02-life.md': 'r02-02-life',
      'route05/02-life.md': 'r05-02-life',
      'route06/02-life.md': 'r06-02-life',
      'route09/01-eyes-in-the-dark.md': 'r09-01-eyes-in-the-dark',
      'route9/x.md': 'r9-x',
      'free/netami__makiya.md': 'makiya-netami',
    }

    function mockRouteProject() {
      listProjectsMock.mockResolvedValue([
        { name: ROUTE_PROJECT_NAME, title: 'ルート検証', repo: 'kako-jun/gymnasia' },
      ])
      listScriptsMock.mockResolvedValue(
        Object.keys(SCENE_ID_BY_PATH).map((path, i) => ({
          path,
          sha: `s${i}`,
          size: 1,
          title: null,
          hidden: false,
        }))
      )
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: SCENE_ID_BY_PATH[md], title: md, view: 'TopDown', events: [] }],
          },
        ],
      }))
    }

    /** ルート構成をレンダーして NovelPlayer マウントまで待ち、初期ロード（entry 取得）分の
     *  getContents 呼び出し履歴をクリアする。以降 resolveMissingScene() 経由の呼び出しだけを
     *  対象にアサーションできるようにする。 */
    async function renderRouteProject() {
      mockRouteProject()
      render(
        <PlayerScreen
          projectName={ROUTE_PROJECT_NAME}
          apiBaseUrl="http://api.test"
          onBack={() => {}}
        />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      getContentsMock.mockClear()
    }

    it('r09-01-eyes-in-the-dark は route09/01-eyes-in-the-dark.md に一発で解決される（呼び出し回数1・スラッグ内の複数ハイフンも正しく分割）', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('r09-01-eyes-in-the-dark')

      expect(getContentsMock).toHaveBeenCalledTimes(1)
      expect(getContentsMock).toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route09/01-eyes-in-the-dark.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'r09-01-eyes-in-the-dark')).toBeDefined()
    })

    it('r02-02-life は route02/02-life.md にのみ解決され、同名basenameを持つ他routeの02-life.mdはfetchされない（同名basename排他）', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('r02-02-life')

      expect(getContentsMock).toHaveBeenCalledTimes(1)
      expect(getContentsMock).toHaveBeenCalledWith(ROUTE_PROJECT_NAME, 'route02/02-life.md', 'main')
      expect(getContentsMock).not.toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route01/02-life.md',
        'main'
      )
      expect(getContentsMock).not.toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route05/02-life.md',
        'main'
      )
      expect(getContentsMock).not.toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route06/02-life.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'r02-02-life')).toBeDefined()
    })

    it('route形式(r\\d+-slug)に一致しないsceneIdはroute候補を増やさずbasenameパターンのみで解決される（デシジョンテーブル行5）', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('makiya-netami')

      expect(getContentsMock).toHaveBeenCalledTimes(1)
      expect(getContentsMock).toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'free/netami__makiya.md',
        'main'
      )
      // route 候補が誤って混ざっていないこと（decoy の 02-life.md 群が fetch されない）
      expect(getContentsMock).not.toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route02/02-life.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'makiya-netami')).toBeDefined()
    })

    it('slugが空（r09-）のときは正規表現マッチ失敗としてroute候補を生成せずbasenameのみのbrute-forceフォールバックになる（境界値）', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('r09-')

      // route 候補が1つも成立しないため、未ロードの全 path (7件) を順に brute-force する
      expect(getContentsMock).toHaveBeenCalledTimes(7)
      expect(scenes).toBeNull()
    })

    it('route番号が1桁（r9-x）でもゼロ埋めせず正しくroute9/x.mdにマッチする（境界値）', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('r9-x')

      expect(getContentsMock).toHaveBeenCalledTimes(1)
      expect(getContentsMock).toHaveBeenCalledWith(ROUTE_PROJECT_NAME, 'route9/x.md', 'main')
      // ゼロ埋めして route09 と誤混同していないこと
      expect(getContentsMock).not.toHaveBeenCalledWith(
        ROUTE_PROJECT_NAME,
        'route09/01-eyes-in-the-dark.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'r9-x')).toBeDefined()
    })

    it('route候補のgetContentsが404で失敗しても、次の候補（basename一致）に継続して解決する（catch→continueの回帰確認）', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { ApiError } = await import('../api/client')
      const FALLBACK_PROJECT_NAME = 'gymnasia-route-fallback-fixture'

      listProjectsMock.mockResolvedValue([
        { name: FALLBACK_PROJECT_NAME, title: 't', repo: 'kako-jun/gymnasia' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        // route 候補（route02/somefile.md）は 404 する想定。実体は basename 一致の
        // somefile__r02.md 側にある（route 推測が外れても basename 救済で解決できることを示す）。
        { path: 'route02/somefile.md', sha: 's1', size: 1, title: null, hidden: false },
        { path: 'somefile__r02.md', sha: 's2', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => {
        if (path === 'route02/somefile.md') {
          throw new ApiError(404, { error: 'not found' }, 'Not Found')
        }
        return { path, sha: 'x', content: path }
      })
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [
              {
                id: md === 'script.md' ? 'entry-hub' : 'r02-somefile',
                title: md,
                view: 'TopDown',
                events: [],
              },
            ],
          },
        ],
      }))

      render(
        <PlayerScreen
          projectName={FALLBACK_PROJECT_NAME}
          apiBaseUrl="http://api.test"
          onBack={() => {}}
        />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      getContentsMock.mockClear()

      const scenes = await resolveMissingScene('r02-somefile')

      expect(getContentsMock).toHaveBeenCalledWith(
        FALLBACK_PROJECT_NAME,
        'route02/somefile.md',
        'main'
      )
      expect(getContentsMock).toHaveBeenCalledWith(
        FALLBACK_PROJECT_NAME,
        'somefile__r02.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'r02-somefile')).toBeDefined()
    })

    it('sceneIdが空文字でもクラッシュせず解決失敗(null)を返す', async () => {
      await renderRouteProject()

      const scenes = await resolveMissingScene('')

      expect(scenes).toBeNull()
    })

    it('listScripts不能フォールバック時（sortedPaths=[]）にresolveMissingSceneを呼んでもクラッシュせずnullを返す（paths配列が空の境界値）', async () => {
      listProjectsMock.mockResolvedValue([
        { name: 'gymnasia-single-fixture', title: 'single', repo: 'kako-jun/gymnasia' },
      ])
      listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
      getContentsMock.mockResolvedValue({
        path: 'script.md',
        sha: 'sha-entry',
        content: 'script.md',
      })
      parseMarkdownMock.mockResolvedValue({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: 'only-scene', title: 'only', view: 'TopDown', events: [] }],
          },
        ],
      })

      render(
        <PlayerScreen
          projectName="gymnasia-single-fixture"
          apiBaseUrl="http://api.test"
          onBack={() => {}}
        />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      getContentsMock.mockClear()

      const scenes = await resolveMissingScene('unreachable-scene')

      expect(scenes).toBeNull()
      // sortedPaths が空のため候補探索・brute-force フォールバックとも発火しない
      expect(getContentsMock).not.toHaveBeenCalled()
    })

    it('route候補による解決が成功したケースで、予期しないconsole.warn/errorが発生しない', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      await renderRouteProject()

      await resolveMissingScene('r09-01-eyes-in-the-dark')

      expect(warnSpy).not.toHaveBeenCalled()
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('routeサフィックスの単純endsWith一致だとディレクトリ境界を無視して誤マッチする（subroute02/notroute02のようなフォルダ名の decoy がfetchされないこと。#556 self-review S1）', async () => {
      const BOUNDARY_PROJECT_NAME = 'gymnasia-route-boundary-fixture'
      // route02 を末尾に含むが別フォルダである decoy（subroute02, notroute02）を並べる。
      // 単純な `path.endsWith(routeSuffix)` だとこれらも 'route02/02-life.md' 扱いで
      // 誤マッチしてしまう（ディレクトリ境界を認識しないため）。
      const BOUNDARY_SCENE_ID_BY_PATH: Record<string, string> = {
        'script.md': 'entry-hub',
        'route02/02-life.md': 'r02-02-life',
        'subroute02/02-life.md': 'decoy-subroute',
        'notroute02/02-life.md': 'decoy-notroute',
      }

      listProjectsMock.mockResolvedValue([
        { name: BOUNDARY_PROJECT_NAME, title: 't', repo: 'kako-jun/gymnasia' },
      ])
      listScriptsMock.mockResolvedValue(
        Object.keys(BOUNDARY_SCENE_ID_BY_PATH).map((path, i) => ({
          path,
          sha: `b${i}`,
          size: 1,
          title: null,
          hidden: false,
        }))
      )
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: BOUNDARY_SCENE_ID_BY_PATH[md], title: md, view: 'TopDown', events: [] }],
          },
        ],
      }))

      render(
        <PlayerScreen
          projectName={BOUNDARY_PROJECT_NAME}
          apiBaseUrl="http://api.test"
          onBack={() => {}}
        />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      getContentsMock.mockClear()

      const scenes = await resolveMissingScene('r02-02-life')

      expect(getContentsMock).toHaveBeenCalledTimes(1)
      expect(getContentsMock).toHaveBeenCalledWith(
        BOUNDARY_PROJECT_NAME,
        'route02/02-life.md',
        'main'
      )
      expect(getContentsMock).not.toHaveBeenCalledWith(
        BOUNDARY_PROJECT_NAME,
        'subroute02/02-life.md',
        'main'
      )
      expect(getContentsMock).not.toHaveBeenCalledWith(
        BOUNDARY_PROJECT_NAME,
        'notroute02/02-life.md',
        'main'
      )
      expect(findSceneById(scenes ?? [], 'r02-02-life')).toBeDefined()
    })
  })

  it('404 以外のデータ取得失敗はエラーメッセージを表示する', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    listProjectsMock.mockResolvedValue([
      { name: 'broken', title: 'broken', repo: 'kako-jun/broken' },
    ])
    getContentsMock.mockRejectedValue(new Error('network down'))

    render(<PlayerScreen projectName="broken" apiBaseUrl="http://api.test" onBack={() => {}} />)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('ゲームデータの読み込みに失敗しました')
    })

    expect(screen.queryByTestId('novel-player')).toBeNull()
    expect(screen.queryByTestId('rpg-player')).toBeNull()
  })

  it('戻るボタンを押すと onBack が呼ばれる', async () => {
    listProjectsMock.mockResolvedValue([])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha3',
      content: '',
    })
    parseMarkdownMock.mockResolvedValue({ engine: 'name-name', chapters: [] })

    const onBack = vi.fn()
    render(<PlayerScreen projectName="x" apiBaseUrl="http://api.test" onBack={onBack} />)

    const backButton = await screen.findByLabelText('プロジェクト一覧に戻る')
    backButton.click()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  // --- #310: skip_enabled / debug_enabled を NovelPlayer に転送する ---

  /** skip_enabled / debug_enabled を持つ最小ドキュメントで NovelPlayer 再生に入らせる共通セットアップ。 */
  async function renderWithFrontmatter(frontmatter: {
    skip_enabled?: boolean | null
    debug_enabled?: boolean | null
    speaker_nudge?: boolean | null
    // standalone 再生時のプレイヤーヘッダ出し方 (#519)。normalizeHeaderMode の入力そのままを
    // 渡せるよう string | null | undefined を許容する（不正値・未指定のフォールバック検証用）。
    header?: string | null
    // ドット絵プロジェクトか (#553)。タイトル画面（#628 フェーズ2b で PixiJS 化。ここでは
    // NovelPlayer mock 内の title-screen-stub の <img>）に image-rendering: pixelated が
    // 伝播することの検証用。
    pixel_art?: boolean | null
  }) {
    listProjectsMock.mockResolvedValue([
      { name: 'friday-1930', title: '友達 1930', repo: 'kako-jun/friday-1930' },
    ])
    getContentsMock.mockResolvedValue({
      path: 'script.md',
      sha: 'sha1',
      content: '# chapter',
    })
    parseMarkdownMock.mockResolvedValue({
      engine: 'name-name',
      // PlayerScreen は entry doc をそのまま doc state に置く（#284）。frontmatter フィールドが
      // doc に乗り、doc?.skip_enabled / doc?.debug_enabled として NovelPlayer に転送される。
      ...frontmatter,
      chapters: [
        {
          id: 'c1',
          title: 'chapter',
          default_bgm: null,
          scenes: [{ id: 's1', title: 'scene', events: [] }],
        },
      ],
    })

    render(
      <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
    )

    await waitFor(() => {
      expect(screen.getByTestId('novel-player')).toBeInTheDocument()
    })
  }

  it('#310: doc.skip_enabled / debug_enabled を NovelPlayer に転送する（true/false）', async () => {
    await renderWithFrontmatter({ skip_enabled: false, debug_enabled: true })
    const props = lastNovelPlayerProps()
    expect(props.skipEnabled).toBe(false)
    expect(props.debugEnabled).toBe(true)
  })

  it('#310: doc に skip_enabled / debug_enabled が無ければ null を転送する（?? null）', async () => {
    // frontmatter にキーが無い = undefined → PlayerScreen は `?? null` で null に正規化する。
    await renderWithFrontmatter({})
    const props = lastNovelPlayerProps()
    expect(props.skipEnabled).toBeNull()
    expect(props.debugEnabled).toBeNull()
  })

  // --- #553: doc.pixel_art をタイトル画面のロゴ画像に反映する ---
  //
  // #628 フェーズ2b: 実装本体は DOM `<img>` から PixiJS（`NovelRenderer.showTitleScreen` →
  // `characterLayer.showImage()`）に置き換わった（PixiJS の実描画は jsdom で検証不可）。
  // ここでは PlayerScreen が pixelArt を NovelPlayer へ正しく転送していることを、
  // NovelPlayer mock（title-screen-stub）が描画する <img> の style（image-rendering）
  // 経由で間接的に確認する。EventImageLayer/CharacterLayer の setPixelArt（#466）と
  // 同じ frontmatter 由来の値。

  it('#553: doc.pixel_art が true のとき、タイトル画面のロゴ画像に image-rendering: pixelated が付く', async () => {
    await renderWithFrontmatter({ pixel_art: true })
    const img = document.querySelector('img') as HTMLImageElement
    expect(img).not.toBeNull()
    expect(img.style.imageRendering).toBe('pixelated')
  })

  it('#553: doc.pixel_art が false/未指定のとき、タイトル画面のロゴ画像に image-rendering は付かない（従来どおり補間あり）', async () => {
    await renderWithFrontmatter({ pixel_art: false })
    const imgFalse = document.querySelector('img') as HTMLImageElement
    expect(imgFalse).not.toBeNull()
    expect(imgFalse.style.imageRendering).toBe('')

    await renderWithFrontmatter({})
    const imgUnset = document.querySelector('img') as HTMLImageElement
    expect(imgUnset).not.toBeNull()
    expect(imgUnset.style.imageRendering).toBe('')
  })

  // --- #382: speaker_nudge を NovelPlayer に転送する ---

  it('#382: doc.speaker_nudge を NovelPlayer に speakerNudge として転送する（true/false）', async () => {
    await renderWithFrontmatter({ speaker_nudge: false })
    expect(lastNovelPlayerProps().speakerNudge).toBe(false)

    // 別レンダーで true も確認（doc.speaker_nudge がそのまま流れること）。
    await renderWithFrontmatter({ speaker_nudge: true })
    expect(lastNovelPlayerProps().speakerNudge).toBe(true)
  })

  it('#382: doc に speaker_nudge が無ければ null を転送する（?? null）', async () => {
    // frontmatter にキーが無い = undefined → PlayerScreen は `?? null` で null に正規化する。
    await renderWithFrontmatter({})
    expect(lastNovelPlayerProps().speakerNudge).toBeNull()
  })

  // --- #620: 「つづきから」は hasQuickSave() の真偽で startFrom({}) 呼び出しを分岐する ---
  //
  // #578 の自動 quickLoad により、renderer はマウント時点で既にクイックセーブの最終位置
  // まで復元済み。hasQuickSave()=true なら startFrom({}) を呼んではいけない（呼ぶと最初の
  // シーンへ巻き戻り、復元済みの位置を握りつぶす）。タイトルを閉じるだけでよい。
  // hasQuickSave()=false（#578 以前のレガシーセーブ等）は従来どおり startWithSkip を立てて
  // startFrom({}) する。
  // #734 PR5: renderer は window.__renderer のダックタイプではなく NovelPlayerHandle（型付き）経由で呼ぶ。
  // NovelPlayer のモックがハンドルの各メソッドを handleMocks のスパイで公開しているので、それを検証する。
  describe('#620: 「つづきから」の hasQuickSave() 分岐', () => {
    function setQuickSave(hasQuickSave: boolean): void {
      handleMocks.hasQuickSave.mockReturnValue(hasQuickSave)
    }

    // renderWithFrontmatter は常に projectName="friday-1930" で render する（docKey もこれ）。
    // hasSaveData（つづきからボタンの活性/非活性）は PlayerScreen マウント時に
    // hasAnyReadProgress(projectName) の localStorage 読み取りで一度だけ決まるため、
    // render 前に既読データを仕込んでおく必要がある。
    const READ_PROGRESS_KEY = 'name-name:read-progress:friday-1930'

    afterEach(() => {
      localStorage.removeItem(READ_PROGRESS_KEY)
    })

    it('hasQuickSave()=true なら startFrom({}) を呼ばずタイトルを閉じるだけ（quickLoad 済み位置を保つ）', async () => {
      localStorage.setItem(READ_PROGRESS_KEY, JSON.stringify([1]))
      setQuickSave(true)

      await renderWithFrontmatter({})

      const continueButton = screen.getByRole('button', { name: 'つづきから' })
      expect(continueButton).toBeEnabled()
      fireEvent.click(continueButton)

      expect(handleMocks.ensureAudioContext).toHaveBeenCalledTimes(1)
      expect(handleMocks.hasQuickSave).toHaveBeenCalledTimes(1)
      expect(handleMocks.startFrom).not.toHaveBeenCalled()
      // タイトルが閉じる（タイトル画面固有の「はじめから」ボタンが消える）
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      // 復元済み位置を保つため、既読スキップモードは立てない
      expect(lastNovelPlayerProps().initialSkipMode).toBe(false)
    })

    it('hasQuickSave()=false なら従来どおり startWithSkip + startFrom({}) にフォールバックする', async () => {
      localStorage.setItem(READ_PROGRESS_KEY, JSON.stringify([1]))
      setQuickSave(false)

      await renderWithFrontmatter({})

      const continueButton = screen.getByRole('button', { name: 'つづきから' })
      fireEvent.click(continueButton)

      expect(handleMocks.hasQuickSave).toHaveBeenCalledTimes(1)
      expect(handleMocks.startFrom).toHaveBeenCalledTimes(1)
      expect(handleMocks.startFrom).toHaveBeenCalledWith({})
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      expect(lastNovelPlayerProps().initialSkipMode).toBe(true)
    })

    it('NovelPlayer のハンドルが無くても（ref が null）例外にならず、フォールバック分岐で安全にタイトルを閉じる（optional chaining）', async () => {
      localStorage.setItem(READ_PROGRESS_KEY, JSON.stringify([1]))
      setNovelPlayerRefAttached(false)

      await renderWithFrontmatter({})

      const continueButton = screen.getByRole('button', { name: 'つづきから' })
      expect(() => fireEvent.click(continueButton)).not.toThrow()
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      expect(lastNovelPlayerProps().initialSkipMode).toBe(true)
    })

    it('onNewGame は非退行: 常に startFrom({}) を呼ぶ（クイックセーブの有無に依らない）', async () => {
      setQuickSave(true)

      await renderWithFrontmatter({})

      const newGameButton = screen.getByRole('button', { name: 'はじめから' })
      fireEvent.click(newGameButton)

      expect(handleMocks.ensureAudioContext).toHaveBeenCalledTimes(1)
      expect(handleMocks.startFrom).toHaveBeenCalledTimes(1)
      expect(handleMocks.startFrom).toHaveBeenCalledWith({})
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
    })

    it('onNewGame は docKey（projectName）を設定する', async () => {
      await renderWithFrontmatter({})

      fireEvent.click(screen.getByRole('button', { name: 'はじめから' }))

      expect(handleMocks.setDocKey).toHaveBeenCalledWith('friday-1930')
    })

    // --- #637: 「はじめから」は clearQuickSave() を呼び、旧クイックセーブを消去する ---
    //
    // 新規開始の自動セーブは最初の本文が表示されてから行われる。entry から一度もシーン遷移して
    // いない状態でリロードすると旧クイックセーブがそのまま復元されてしまうので、onNewGame から
    // 明示的に clearQuickSave() を呼ぶことを検証する。
    describe('#637: 「はじめから」は clearQuickSave() を呼ぶ', () => {
      it('10: 「はじめから」押下で clearQuickSave() が呼ばれる', async () => {
        setQuickSave(true)

        await renderWithFrontmatter({})

        fireEvent.click(screen.getByRole('button', { name: 'はじめから' }))

        expect(handleMocks.clearQuickSave).toHaveBeenCalledTimes(1)
      })

      it('11: 「はじめから」押下で clearQuickSave() と startFrom({}) が両方呼ばれる（片方欠落の回帰防止）', async () => {
        setQuickSave(true)

        await renderWithFrontmatter({})

        fireEvent.click(screen.getByRole('button', { name: 'はじめから' }))

        expect(handleMocks.clearQuickSave).toHaveBeenCalledTimes(1)
        expect(handleMocks.startFrom).toHaveBeenCalledTimes(1)
        // 消去してから新規開始する（新規開始が先に自動セーブを積んでも消さない順序）
        expect(handleMocks.clearQuickSave.mock.invocationCallOrder[0]).toBeLessThan(
          handleMocks.startFrom.mock.invocationCallOrder[0]
        )
      })

      it('12: NovelPlayer のハンドルが無くても「はじめから」押下は例外を投げず、タイトルは閉じる', async () => {
        setNovelPlayerRefAttached(false)

        await renderWithFrontmatter({})

        const newGameButton = screen.getByRole('button', { name: 'はじめから' })
        expect(() => fireEvent.click(newGameButton)).not.toThrow()
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      })

      it('13: onContinue のレガシーフォールバック（hasQuickSave()=false）では clearQuickSave() は呼ばれず、startFrom({}) 経由のフォールバックは従来どおり動く（非退行）', async () => {
        localStorage.setItem(READ_PROGRESS_KEY, JSON.stringify([1]))
        setQuickSave(false)

        await renderWithFrontmatter({})

        fireEvent.click(screen.getByRole('button', { name: 'つづきから' }))

        // clearQuickSave() は onNewGame 専用。onContinue のレガシーフォールバックからは呼ばれない
        // （新規開始が flags/currentSceneId をリセットしても、つづきからの skip 再生フローには影響しない）。
        expect(handleMocks.clearQuickSave).not.toHaveBeenCalled()
        expect(handleMocks.startFrom).toHaveBeenCalledTimes(1)
        expect(lastNovelPlayerProps().initialSkipMode).toBe(true)
      })
    })
  })

  // --- #386: `?scene=<sceneId>` ディープリンク + confinement ---
  //
  // マルチ MD 構成（エントリ = hub、別 MD = 個別セル）で `?scene=` を解決し、
  // NovelPlayer に initialSceneId / confinedSceneIds として渡る配線を検証する。
  // findConfinedSceneIds は PlayerScreen 内の非公開関数なので、直接ではなく
  // lastNovelPlayerProps() 経由で観測する（既存の #310/#382 転送テストと同じ流儀）。
  describe('PlayerScreen `?scene=` ディープリンク + confinement (#386)', () => {
    beforeEach(() => {
      window.history.pushState({}, '', '/')
    })
    afterEach(() => {
      window.history.pushState({}, '', '/')
    })

    // マルチ MD 構成のプロジェクトタイトル。mock（listProjects）と #392 のヘッダ h1
    // アサーションで同じ定数を参照し、期待値の直書き・二重管理を避ける。
    const MULTI_DOC_TITLE = 'せおはやみ'

    /** hub(script.md) 1 シーン + 別 MD(cell) 2 シーンの標準的なマルチ MD 構成をセットアップする。 */
    function mockMultiDocProject() {
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: MULTI_DOC_TITLE, repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'content/scripts/free/a.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => {
        const isEntry = md === 'script.md'
        return {
          engine: 'name-name',
          chapters: [
            {
              number: 1,
              title: 'c',
              hidden: false,
              default_bgm: null,
              scenes: isEntry
                ? [{ id: 'hub-scene', title: 'hub', view: 'TopDown', events: [] }]
                : [
                    { id: 'cell-scene-1', title: 'cell1', view: 'TopDown', events: [] },
                    { id: 'cell-scene-2', title: 'cell2', view: 'TopDown', events: [] },
                  ],
            },
          ],
        }
      })
    }

    async function renderMultiDocProject() {
      mockMultiDocProject()
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
    }

    it('40: ?scene=<別MDのcell sceneId> 指定時、initialSceneId が解決済み sceneId になる', async () => {
      window.history.pushState({}, '', '?scene=cell-scene-1')
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
    })

    it('41: 上記と同条件で、confinedSceneIds はその cell ファイル自身の sceneId 一覧のみ（hub の sceneId を含まない）', async () => {
      window.history.pushState({}, '', '?scene=cell-scene-1')
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().confinedSceneIds).toEqual(['cell-scene-1', 'cell-scene-2'])
    })

    it('42: ?scene= 未指定時、initialSceneId/confinedSceneIds はともに null のまま', async () => {
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBeNull()
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
    })

    it('43: ?scene=<存在しない sceneId> 指定時、initialSceneId/confinedSceneIds ともに null にフォールバックする', async () => {
      window.history.pushState({}, '', '?scene=no-such-scene')
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBeNull()
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
      // フォールバックであってエラー扱いにはならない
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('44【修正2】: ?scene=<entry(hub)自身の sceneId> 指定時、initialSceneId は解決されるが confinedSceneIds は null のまま（無制限フローへフォールバック）', async () => {
      window.history.pushState({}, '', '?scene=hub-scene')
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBe('hub-scene')
      // hub 自身を confinement にすると hub→各お題への通常遷移まで即終劇になってしまうため、
      // findConfinedSceneIds は entry doc を候補から除外して null を返す（無制限フロー）。
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
    })

    it('45: listScripts 失敗（単一 script.md フォールバック）時、?scene= が entry 内で解決できても confinedSceneIds は常に null のままである', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      window.history.pushState({}, '', '?scene=only-scene')
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
      getContentsMock.mockResolvedValue({
        path: 'script.md',
        sha: 'sha-entry',
        content: 'script.md',
      })
      parseMarkdownMock.mockResolvedValue({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: 'only-scene', title: 'only', view: 'TopDown', events: [] }],
          },
        ],
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      expect(lastNovelPlayerProps().initialSceneId).toBe('only-scene')
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
    })

    it('45b: 単一 script.md フォールバックでも、NovelPlayer の初期入場の結果通知で HUD に debug_scene → resolved が出る', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      window.history.pushState({}, '', '?debug_scene=only-scene')
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockRejectedValue(new Error('listScripts unavailable'))
      getContentsMock.mockResolvedValue({
        path: 'script.md',
        sha: 'sha-entry',
        content: 'script.md',
      })
      parseMarkdownMock.mockResolvedValue({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: 'only-scene', title: 'only', view: 'TopDown', events: [] }],
          },
        ],
      })
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      reportDebugSceneEntry('only-scene', true)
      expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
        'debug_scene: only-scene → resolved'
      )
    })

    it('46: ?scene= 解決に必要な別 MD の取得が失敗しても（resolveMissingScene が内部で catch して null を返す）クラッシュせず entry 再生にフォールバックする', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      window.history.pushState({}, '', '?scene=unreachable-scene')
      listProjectsMock.mockResolvedValue([
        { name: 'theo-hayami', title: 'せおはやみ', repo: 'kako-jun/theo-hayami' },
      ])
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
        { path: 'content/scripts/broken.md', sha: 's1', size: 1, title: null, hidden: false },
      ])
      getContentsMock.mockImplementation(async (_name: string, path: string) => {
        if (path === 'content/scripts/broken.md') {
          throw new Error('network down')
        }
        return { path, sha: 'x', content: path }
      })
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [
              {
                id: md === 'script.md' ? 'hub-scene' : 'unreachable-scene',
                title: md,
                view: 'TopDown',
                events: [],
              },
            ],
          },
        ],
      }))

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })

      expect(screen.queryByRole('alert')).toBeNull()
      expect(lastNovelPlayerProps().initialSceneId).toBeNull()
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
    })

    it('47a: ?scene= 解決成功時、debugInfo に "scene param: ... → resolved" の行が入る', async () => {
      window.history.pushState({}, '', '?scene=cell-scene-1')
      await renderMultiDocProject()
      const debugInfo = lastNovelPlayerProps().debugInfo as string[]
      expect(debugInfo).toContain('scene param: cell-scene-1 → resolved')
    })

    it('47b: ?scene= 解決失敗時、debugInfo に "scene param: ... → not found (fallback to entry)" の行が入る', async () => {
      window.history.pushState({}, '', '?scene=no-such-scene')
      await renderMultiDocProject()
      const debugInfo = lastNovelPlayerProps().debugInfo as string[]
      expect(debugInfo).toContain('scene param: no-such-scene → not found (fallback to entry)')
    })

    // #388: ディープリンク解決時は タイトル画面を出さず該当シーンへ直行する。
    // タイトル画面の存在は「はじめから」ボタン（タイトル画面固有の文言）で判定する。
    it('48【#388】: ?scene= 解決時（deep-link モード）は タイトル画面（はじめからボタン）を出さない', async () => {
      window.history.pushState({}, '', '?scene=cell-scene-1')
      await renderMultiDocProject()
      // 前提: deep-link が解決されている（initialSceneId 非 null）
      expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
      // タイトルは出ない＝startFrom(initialSceneId) の該当シーンをそのまま見せる
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
    })

    it('49【#388】: ?scene= 未指定時（通常フロー）は従来どおり タイトル画面（はじめからボタン）を出す', async () => {
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBeNull()
      expect(screen.getByRole('button', { name: 'はじめから' })).toBeInTheDocument()
    })

    it('50【#388】: ?scene=<entry(hub)自身の sceneId> でも解決されれば deep-link モードとして タイトル画面を出さない', async () => {
      // hub 自身指定は confinedSceneIds=null（無制限）にフォールバックするが、
      // initialSceneId は解決される（#386 修正2）。deep-link モード判定は startSceneId 非 null なので
      // この場合もタイトルは出さない（startFrom(hub-scene) の位置を保つ）。
      window.history.pushState({}, '', '?scene=hub-scene')
      await renderMultiDocProject()
      expect(lastNovelPlayerProps().initialSceneId).toBe('hub-scene')
      expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
    })

    // --- #392: iframe 埋め込み表示時はプレイヤーヘッダ（戻る＋タイトル）を描画しない ---
    //
    // 抑制ゲートは iframe 埋め込み検知 isEmbedded()（PlayerScreen.tsx:
    // `const embedded = isEmbedded()` → `{!embedded && <header>...}`）。
    // isEmbedded は純粋関数なのでファイル先頭で vi.mock し、true/false を切り替えて分岐させる
    // （window.top 差し替えより堅牢）。既定は global beforeEach で false（standalone）に固定。
    // ヘッダの有無はユーザー可視要素で判定する:
    //   - 戻るボタン: aria-label='プロジェクト一覧に戻る'（ヘッダ固有。タイトル画面の
    //     終了ボタンは text '終了' で aria-label を持たないため衝突しない）
    //   - <header> 要素（暗黙 role=banner）内のタイトル h1
    // 埋め込み(true)で消え、standalone(false)で出ることを否定・肯定の両側で担保する。
    // ヘッダ抑制は `?scene=`（#388 の startSceneId ゲート）と直交する。
    describe('プレイヤーヘッダ（戻る/タイトル）の表示制御 (#392)', () => {
      it('standalone（isEmbedded()===false）は戻るボタンとタイトル h1 を持つヘッダを描画する', async () => {
        // 既定 false のまま（global beforeEach の mockReturnValue(false)）
        await renderMultiDocProject()
        // ヘッダ固有の戻るボタンが存在する
        expect(screen.queryByLabelText('プロジェクト一覧に戻る')).not.toBeNull()
        // <header>（banner）内にプロジェクトタイトルの h1 が出る（title.png は jsdom で
        // 読み込まれないため タイトル画面側にも h1 は出るが、banner スコープ内の 1 本を見る）
        const banner = screen.getByRole('banner')
        expect(within(banner).getByRole('heading', { level: 1 }).textContent).toBe(MULTI_DOC_TITLE)
      })

      it('埋め込み（isEmbedded()===true）はヘッダ（戻るボタン/banner）を描画しない', async () => {
        isEmbeddedMock.mockReturnValue(true)
        await renderMultiDocProject()
        expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
        expect(screen.queryByRole('banner')).toBeNull()
      })

      it('埋め込み時は ?scene=<cell の sceneId> ディープリンク有りでもヘッダを描画しない（?scene= 有無に依存しない＝直交の担保）', async () => {
        isEmbeddedMock.mockReturnValue(true)
        window.history.pushState({}, '', '?scene=cell-scene-1')
        await renderMultiDocProject()
        // 前提: ?scene= は実際に解決している（scene param が効いていることの確認）。
        // それでもヘッダ抑制は isEmbedded() が担い、startSceneId には依存しない。
        // 注: 旧 startSceneId 設計の回帰そのものは、この embedded×scene 条件では新旧どちらも
        // ヘッダが隠れて弁別しない。旧設計を射抜くのは embedded×no-scene の上の2ケース
        // （旧設計なら startSceneId===null でヘッダが出てしまい赤くなる）。本ケースの価値は
        // 「埋め込みなら ?scene= が有ってもヘッダを再表示させない」＝直交の担保。
        expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
        expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
        expect(screen.queryByRole('banner')).toBeNull()
      })

      it('standalone は ?scene=<cell の sceneId> ディープリンク有りでもヘッダを描画する（抑制は isEmbedded が担い ?scene= は無関係・4象限を閉じる）', async () => {
        // 既定 false（standalone）のまま。architecture.md の約束＝`?scene=` 標準タブ直開きは
        // ヘッダ有。抑制ゲートが isEmbedded() であり startSceneId/?scene= に依存しないことを
        // standalone 方向でも固定する（embedded×scene と対を成す）。
        window.history.pushState({}, '', '?scene=cell-scene-1')
        await renderMultiDocProject()
        // ?scene= は解決している（deep-link だが standalone なのでヘッダは出る）
        expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
        expect(screen.queryByLabelText('プロジェクト一覧に戻る')).not.toBeNull()
        const banner = screen.getByRole('banner')
        expect(within(banner).getByRole('heading', { level: 1 }).textContent).toBe(MULTI_DOC_TITLE)
      })

      it('埋め込み判定は #388 の タイトル画面ゲート（startSceneId）と直交する（埋め込みでヘッダは消えるが ?scene= 未指定なら タイトル画面のはじめからは従来どおり出る）', async () => {
        isEmbeddedMock.mockReturnValue(true)
        await renderMultiDocProject()
        // ヘッダは isEmbedded()===true で消える
        expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
        expect(screen.queryByRole('banner')).toBeNull()
        // 一方 タイトル画面は startSceneId===null（?scene= 未指定）なので従来どおり出る。
        // ＝ヘッダ抑制ゲート（isEmbedded）が タイトル画面表示ゲート（startSceneId）に
        // 影響しないことの担保。
        expect(lastNovelPlayerProps().initialSceneId).toBeNull()
        expect(screen.getByRole('button', { name: 'はじめから' })).toBeInTheDocument()
      })
    })

    // --- #656: `?debug_scene=`（#652 のデバッグ起点）指定時もタイトル画面をスキップする ---
    //
    // 従来は `startSceneId`（`?scene=` 専用の #386 解決結果）だけを タイトル画面ゲートに
    // 使っていたため、`?debug_scene=` 単独指定時にタイトル画面が誤って表示され、
    // 「つづきから」（hasQuickSave()=false 時）/「はじめから」の startFrom({}) が
    // NovelPlayer 側で既に startFrom 済みのデバッグ位置を握りつぶしていた（実機報告:
    // つづきからが常に10択のハブから始まる／読書中に突然 to be continued になる）。
    // `?debug_scene=` の値自体は NovelPlayer 側の mount effect が独自に
    // parseDebugQuery→startFrom するため、PlayerScreen 側の initialSceneId/confinedSceneIds
    // （`?scene=` 専用の confinement 付き解決ロジック）には一切混ぜていないことも合わせて確認する。
    describe('PlayerScreen `?debug_scene=` はタイトル画面をスキップする (#656)', () => {
      it('56: ?debug_scene=<sceneId> 単体でも タイトル画面（はじめからボタン）を出さない', async () => {
        window.history.pushState({}, '', '?debug_scene=cell-scene-1')
        await renderMultiDocProject()
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      })

      it('57: ?debug_scene=<sceneId>&debug_unlock_all=1 の組み合わせでも タイトル画面を出さない', async () => {
        window.history.pushState({}, '', '?debug_scene=cell-scene-1&debug_unlock_all=1')
        await renderMultiDocProject()
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      })

      it('58: 既読データ（つづきから相当のセーブ）が既にある状態で ?debug_scene= を指定しても タイトル画面を出さない（「つづきから」が debug 位置を握りつぶす経路が構造的に発生しない）', async () => {
        // hasSaveData（「つづきから」活性判定）は hasAnyReadProgress(projectName) の
        // localStorage 読み取りでマウント時に一度だけ決まる（#620 節と同じ流儀）。
        // 実際の renderer.hasQuickSave()（PixiJS 内部状態）はこのテストではモック対象外だが、
        // タイトル画面自体が render されない（titleScreen=null）ため、onContinue の
        // startFrom({}) 分岐に到達し得ないことが本質的な確認ポイント。
        localStorage.setItem('name-name:read-progress:theo-hayami', JSON.stringify([1]))
        window.history.pushState({}, '', '?debug_scene=cell-scene-1')
        await renderMultiDocProject()
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'つづきから' })).toBeNull()
        localStorage.removeItem('name-name:read-progress:theo-hayami')
      })

      it('59: ?debug_scene=<sceneId> 指定時、initialSceneId/confinedSceneIds は null のまま（`?scene=` 用の confinement 解決ロジックと混線しない）', async () => {
        // cell-scene-1 は実在する sceneId（?scene= なら解決される、test 40 参照）だが、
        // debug_scene 経由ではこの値を startSceneId/confinedSceneIds の計算に一切混ぜない。
        window.history.pushState({}, '', '?debug_scene=cell-scene-1')
        await renderMultiDocProject()
        expect(lastNovelPlayerProps().initialSceneId).toBeNull()
        expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
      })

      it('60: ?debug_scene= 未指定・?scene= 未指定の通常フローは従来どおり タイトル画面を出す（非回帰）', async () => {
        await renderMultiDocProject()
        expect(screen.getByRole('button', { name: 'はじめから' })).toBeInTheDocument()
      })

      it('61: ?scene=<cell sceneId> ディープリンク（confinement あり）は本修正後も従来どおり confinedSceneIds が解決される（?debug_scene= 側の変更が ?scene= の confinement 挙動を変えていないことの回帰確認）', async () => {
        window.history.pushState({}, '', '?scene=cell-scene-1')
        await renderMultiDocProject()
        expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
        expect(lastNovelPlayerProps().confinedSceneIds).toEqual(['cell-scene-1', 'cell-scene-2'])
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
      })
    })

    // --- #726 → #734: `?debug_scene=` の遅延ロードは NovelPlayer の初期入場（startFrom）が解決する ---
    // PlayerScreen は debug_scene を事前解決しない（`?scene=` の事前解決は confinement の算出と
    // タイトル判定のために残る）。HUD の debug_scene 行は初期入場の結果通知（onInitialEntry）で出る。
    describe('PlayerScreen `?debug_scene=` は事前解決せず、結果通知で HUD に出す (#734)', () => {
      const CELL_PATH = 'content/scripts/free/a.md'
      const CELL_B_PATH = 'content/scripts/free/b.md'

      function cellFetchCount(path: string): number {
        return getContentsMock.mock.calls.filter((c) => c[1] === path).length
      }

      function sceneIds(): string[] {
        return lastJumpSceneIndex().map((sc) => sc.id)
      }

      /** mockMultiDocProject に b.md（cell-b-1）を足した 3 ファイル構成にする。 */
      async function renderTwoCellProject() {
        mockMultiDocProject()
        listScriptsMock.mockResolvedValue([
          { path: 'script.md', sha: 's0', size: 1, title: null, hidden: false },
          { path: CELL_PATH, sha: 's1', size: 1, title: null, hidden: false },
          { path: CELL_B_PATH, sha: 's2', size: 1, title: null, hidden: false },
        ])
        const base = parseMarkdownMock.getMockImplementation()!
        parseMarkdownMock.mockImplementation(async (md: string, ...rest: unknown[]) => {
          if (md === CELL_B_PATH) {
            return {
              engine: 'name-name',
              chapters: [
                {
                  number: 1,
                  title: 'c',
                  hidden: false,
                  default_bgm: null,
                  scenes: [{ id: 'cell-b-1', title: 'b1', view: 'TopDown', events: [] }],
                },
              ],
            }
          }
          return (base as (m: string, ...r: unknown[]) => Promise<unknown>)(md, ...rest)
        })
        render(
          <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
        )
        await waitFor(() => {
          expect(screen.getByTestId('novel-player')).toBeInTheDocument()
        })
      }

      it('62: エントリ外サブ MD のシーンを debug_scene 指定しても事前解決せず（サブ MD を fetch しない）、タイトル非表示・initialSceneId/confinedSceneIds は null のまま', async () => {
        window.history.pushState({}, '', '?debug_scene=cell-scene-1')
        await renderMultiDocProject()
        expect(sceneIds()).not.toContain('cell-scene-1')
        expect(cellFetchCount(CELL_PATH)).toBe(0)
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
        expect(lastNovelPlayerProps().initialSceneId).toBeNull()
        expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
        expect(typeof lastNovelPlayerProps().onInitialEntry).toBe('function')
      })

      it('63: 入場できなかった（不在 id）通知で HUD に not found が出る（エントリ先頭のまま・クラッシュしない）', async () => {
        window.history.pushState({}, '', '?debug_scene=no-such-scene')
        await renderMultiDocProject()
        reportDebugSceneEntry('no-such-scene', false)
        expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
          'debug_scene: no-such-scene → not found (fallback to entry)'
        )
        expect(lastNovelPlayerProps().initialSceneId).toBeNull()
        expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
        expect(screen.queryByRole('alert')).toBeNull()
      })

      it('64: 入場できた通知で HUD に resolved が出る（エントリ内の id は追加 fetch もしない）', async () => {
        window.history.pushState({}, '', '?debug_scene=hub-scene')
        await renderMultiDocProject()
        expect(cellFetchCount(CELL_PATH)).toBe(0)
        reportDebugSceneEntry('hub-scene', true)
        expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
          'debug_scene: hub-scene → resolved'
        )
      })

      it('65: ?scene= と debug_scene 併用（別ファイル）は ?scene= だけ事前解決し、confinement は ?scene= の一覧のまま渡す（debug が入場できたときの解除は NovelPlayer の初期入場が行う）', async () => {
        window.history.pushState({}, '', '?scene=cell-scene-1&debug_scene=cell-b-1')
        await renderTwoCellProject()
        expect(sceneIds()).toContain('cell-scene-1')
        expect(sceneIds()).not.toContain('cell-b-1')
        expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
        expect(lastNovelPlayerProps().confinedSceneIds).toEqual(['cell-scene-1', 'cell-scene-2'])
        expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
          'scene param: cell-scene-1 → resolved'
        )
        reportDebugSceneEntry('cell-b-1', true)
        expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
          'debug_scene: cell-b-1 → resolved'
        )
      })

      it('66: debug_script のみ（scene キー無し）では debug_scene の事前解決を行わず、サブ MD も fetch しない', async () => {
        window.history.pushState({}, '', '?debug_script=advance')
        await renderMultiDocProject()
        expect(cellFetchCount(CELL_PATH)).toBe(0)
        expect(sceneIds()).not.toContain('cell-scene-1')
        const debugInfo = lastNovelPlayerProps().debugInfo as string[]
        expect(debugInfo.some((l) => l.startsWith('debug_scene:'))).toBe(false)
      })

      it('67: 同一 sceneId を ?scene= と debug_scene 両方に指定しても冪等（索引に重複なし・サブ MD は 1 回だけ fetch）', async () => {
        window.history.pushState({}, '', '?scene=cell-scene-1&debug_scene=cell-scene-1')
        await renderMultiDocProject()
        const ids = sceneIds()
        expect(ids.filter((id) => id === 'cell-scene-1')).toHaveLength(1)
        expect(cellFetchCount(CELL_PATH)).toBe(1)
      })

      it('68: debug 系クエリが無い通常フローでは debug_scene 行が debugInfo に出ず、サブ MD も fetch しない（非回帰）', async () => {
        await renderMultiDocProject()
        expect(cellFetchCount(CELL_PATH)).toBe(0)
        const debugInfo = lastNovelPlayerProps().debugInfo as string[]
        expect(debugInfo.some((l) => l.startsWith('debug_scene:'))).toBe(false)
      })

      it('69: ?scene= 解決済みで debug_scene が見つからない場合、confinement と initialSceneId は ?scene= のまま・HUD は not found (ignored)', async () => {
        window.history.pushState({}, '', '?scene=cell-scene-1&debug_scene=no-such-scene')
        await renderMultiDocProject()
        expect(lastNovelPlayerProps().initialSceneId).toBe('cell-scene-1')
        expect(lastNovelPlayerProps().confinedSceneIds).toEqual(['cell-scene-1', 'cell-scene-2'])
        reportDebugSceneEntry('no-such-scene', false)
        expect(lastNovelPlayerProps().debugInfo as string[]).toContain(
          'debug_scene: no-such-scene → not found (ignored)'
        )
      })

      it('70: 初期入場の結果通知が再度来ても debug_scene 行は1行に置き換わる（重複しない）', async () => {
        window.history.pushState({}, '', '?debug_scene=cell-scene-1')
        await renderMultiDocProject()
        reportDebugSceneEntry('cell-scene-1', false)
        reportDebugSceneEntry('cell-scene-1', true)
        const lines = (lastNovelPlayerProps().debugInfo as string[]).filter((l) =>
          l.startsWith('debug_scene:')
        )
        expect(lines).toEqual(['debug_scene: cell-scene-1 → resolved'])
      })

      it('71: debug_scene を試していない通知（debugScene: null）では HUD に debug_scene 行を足さない', async () => {
        await renderMultiDocProject()
        const onInitialEntry = lastNovelPlayerProps().onInitialEntry as (report: {
          debugScene: null
        }) => void
        act(() => onInitialEntry({ debugScene: null }))
        const debugInfo = lastNovelPlayerProps().debugInfo as string[]
        expect(debugInfo.some((l) => l.startsWith('debug_scene:'))).toBe(false)
      })

      it('72: ?debug_script= のみでもタイトル画面を出さず、?scene= の事前解決も confinement もしない（debug 起点は NovelPlayer の初期入場に任せる）', async () => {
        window.history.pushState({}, '', '?debug_script=advance')
        await renderMultiDocProject()
        expect(screen.queryByRole('button', { name: 'はじめから' })).toBeNull()
        expect(lastNovelPlayerProps().initialSceneId).toBeNull()
        expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
        expect(cellFetchCount(CELL_PATH)).toBe(0)
      })
    })
  })

  // --- #519: frontmatter `header:` による standalone 再生時のプレイヤーヘッダ抑制 ---
  //
  // isEmbedded()（#392）とは独立の軸。normalizeHeaderMode(doc.header) が
  // 'hidden'/'collapsed' はそのまま透過・それ以外（未指定/不正値）は 'visible' に
  // フォールバックし、描画ゲートは `!loading && !embedded && headerMode==='visible'`（フルヘッダ）/
  // `!loading && !embedded && headerMode==='collapsed'`（ハンドル＋オーバーレイ）/ それ以外は非表示。
  // embedded===true は headerMode に関係なく常に非表示（両ブロックとも `!embedded` を含む）。
  // `!loading`（#519 セルフレビュー should, ケース12/13）: doc は初期値 null のため取得完了前は
  // normalizeHeaderMode(undefined) が既定 'visible' を返す。これが無いと header: "hidden"/
  // "collapsed" 設定時も取得完了までの一瞬フルヘッダーが見えてしまう（FOUC）ため、loading 中は
  // headerMode を問わず何も出さない。
  // renderWithFrontmatter（#310/#382 で定義済み）を再利用し、doc.header に直接値を注入する。
  describe('PlayerScreen header: hidden/collapsed による standalone ヘッダ抑制 (#519)', () => {
    it('1: standalone×header:"visible" は戻るボタンとtitle h1を持つ<header>(banner)が描画される', async () => {
      await renderWithFrontmatter({ header: 'visible' })
      const banner = screen.getByRole('banner')
      expect(within(banner).getByRole('heading', { level: 1 }).textContent).toBe('友達 1930')
      expect(screen.getByLabelText('プロジェクト一覧に戻る')).toBeInTheDocument()
    })

    it('2: standalone×header:"hidden" はbanner・戻るボタン・折りたたみハンドルのいずれも存在しない', async () => {
      await renderWithFrontmatter({ header: 'hidden' })
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを表示')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを閉じる')).toBeNull()
    })

    it('3: standalone×header:"collapsed" 初期状態は折りたたみハンドルのみ存在し、banner/戻るボタンは存在しない', async () => {
      await renderWithFrontmatter({ header: 'collapsed' })
      expect(screen.getByLabelText('ヘッダーを表示')).toBeInTheDocument()
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
    })

    it('4: standalone×header未指定はケース1と同じ結果になる（後方互換）', async () => {
      await renderWithFrontmatter({})
      const banner = screen.getByRole('banner')
      expect(within(banner).getByRole('heading', { level: 1 }).textContent).toBe('友達 1930')
      expect(screen.getByLabelText('プロジェクト一覧に戻る')).toBeInTheDocument()
    })

    it('5: embedded×header:"visible" は非表示（embedded優先の直接確認）', async () => {
      isEmbeddedMock.mockReturnValue(true)
      await renderWithFrontmatter({ header: 'visible' })
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
    })

    it('6: embedded×header:"hidden" は非表示', async () => {
      isEmbeddedMock.mockReturnValue(true)
      await renderWithFrontmatter({ header: 'hidden' })
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
    })

    it('7【最重要】: embedded×header:"collapsed" は折りたたみハンドルも含め何も描画されない（collapsed 機構自体が embedded で無効化される）', async () => {
      isEmbeddedMock.mockReturnValue(true)
      await renderWithFrontmatter({ header: 'collapsed' })
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを表示')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを閉じる')).toBeNull()
    })

    it('8: header:""（空文字）はvisibleフォールバックし、console.warn/errorが呼ばれない', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      await renderWithFrontmatter({ header: '' })
      expect(screen.getByRole('banner')).toBeInTheDocument()
      expect(warnSpy).not.toHaveBeenCalled()
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('9: header:"Hidden"（大文字混じり）はvisibleフォールバックする', async () => {
      await renderWithFrontmatter({ header: 'Hidden' })
      expect(screen.getByRole('banner')).toBeInTheDocument()
    })

    it('10: header:"foo"（未知の文字列）はvisibleフォールバックする', async () => {
      await renderWithFrontmatter({ header: 'foo' })
      expect(screen.getByRole('banner')).toBeInTheDocument()
    })

    it('11: header:null はvisibleフォールバックし、TypeErrorが発生しない', async () => {
      // normalizeHeaderMode(null) が例外を投げれば render 自体が失敗してこのテストが落ちる。
      await renderWithFrontmatter({ header: null })
      expect(screen.getByRole('banner')).toBeInTheDocument()
    })

    // --- FOUC防止（#519 セルフレビュー should）---
    //
    // headerMode = normalizeHeaderMode(doc?.header) は doc の初期値が null のため、entry MD の
    // 取得完了（loading=false）までの間は既定の 'visible' を返す。`!loading &&` ゲートが無いと、
    // header: "hidden"/"collapsed" を設定していても doc 取得完了までの一瞬だけ従来のフルヘッダー
    // （banner）が表示されてしまう（`hidden` を選ぶ動機＝外部に name-name だと気づかせない、と
    // 直接矛盾する）。api.getContents を deferred にして loading 中の状態を固定し、その間は
    // headerMode を問わず何も出ないこと・ロード完了後は従来どおり出ることを確認する。
    it('12: doc取得中（loading）はheader:"hidden"設定時と同様、既定headerMode="visible"でもヘッダーが一切表示されない', async () => {
      const content = deferred<{ path: string; sha: string; content: string }>()
      listProjectsMock.mockResolvedValue([
        { name: 'friday-1930', title: '友達 1930', repo: 'kako-jun/friday-1930' },
      ])
      getContentsMock.mockReturnValue(content.promise)
      parseMarkdownMock.mockResolvedValue({
        engine: 'name-name',
        // header 未指定＝既定 'visible'。loading 中に既に 'visible' 相当が漏れ出ないことを見る。
        chapters: [
          {
            id: 'c1',
            title: 'chapter',
            default_bgm: null,
            scenes: [{ id: 's1', title: 'scene', events: [] }],
          },
        ],
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByRole('status')).toBeInTheDocument()
      })
      expect(screen.queryByRole('banner')).toBeNull()
      expect(screen.queryByLabelText('プロジェクト一覧に戻る')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを表示')).toBeNull()
      expect(screen.queryByLabelText('ヘッダーを閉じる')).toBeNull()

      await act(async () => {
        content.resolve({ path: 'script.md', sha: 'sha1', content: '# chapter' })
      })

      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      // ロード完了後は headerMode="visible"（既定）どおりヘッダーが出る＝影響が無いことの確認。
      expect(screen.getByRole('banner')).toBeInTheDocument()
    })

    it('13: doc取得中（loading）はheader:"collapsed"設定時も折りたたみハンドルすら表示されない', async () => {
      const content = deferred<{ path: string; sha: string; content: string }>()
      listProjectsMock.mockResolvedValue([
        { name: 'friday-1930', title: '友達 1930', repo: 'kako-jun/friday-1930' },
      ])
      getContentsMock.mockReturnValue(content.promise)
      parseMarkdownMock.mockResolvedValue({
        engine: 'name-name',
        header: 'collapsed',
        chapters: [
          {
            id: 'c1',
            title: 'chapter',
            default_bgm: null,
            scenes: [{ id: 's1', title: 'scene', events: [] }],
          },
        ],
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      await waitFor(() => {
        expect(screen.getByRole('status')).toBeInTheDocument()
      })
      // collapsed の折りたたみハンドル自体も loading 中は出ない（普段は隠れている、を loading 中も守る）
      expect(screen.queryByLabelText('ヘッダーを表示')).toBeNull()
      expect(screen.queryByRole('banner')).toBeNull()

      await act(async () => {
        content.resolve({ path: 'script.md', sha: 'sha1', content: '# chapter' })
      })

      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
      // ロード完了後は headerMode="collapsed" どおりハンドルが出る。
      expect(screen.getByLabelText('ヘッダーを表示')).toBeInTheDocument()
      expect(screen.queryByRole('banner')).toBeNull()
    })

    // --- collapsed ハンドルの展開/自動折りたたみ操作 (#519) ---
    //
    // ハンドルの 3 秒自動折りたたみタイマー（window.setTimeout）を検証するため vi.useFakeTimers()
    // を使う。ただし renderWithFrontmatter 内の初期ロード待ち（await waitFor）は
    // @testing-library/dom が vitest の fake timers を検知できず（jest 専用の検知ロジックのため）
    // 内部ポーリングが進まず固まる。そのため各テストでは「初期ロードは real timers のまま waitFor
    // で待ち切り、ハンドル操作の直前で vi.useFakeTimers() に切り替える」順序にする
    // （3 秒タイマー自体は切り替え後に張られる setTimeout なので fake timers の対象になる）。
    describe('PlayerScreen header:"collapsed" ハンドルの展開/自動折りたたみ (#519)', () => {
      afterEach(() => {
        vi.useRealTimers()
      })

      it('14: collapsed初期状態でハンドルをタップするとheaderExpanded=true相当になりheaderが表示される', async () => {
        await renderWithFrontmatter({ header: 'collapsed' })
        vi.useFakeTimers()
        fireEvent.click(screen.getByLabelText('ヘッダーを表示'))
        expect(screen.getByRole('banner')).toBeInTheDocument()
        expect(screen.getByLabelText('ヘッダーを閉じる')).toBeInTheDocument()
      })

      it('15: 展開後、3秒経過すると自動的に折りたたまれる', async () => {
        await renderWithFrontmatter({ header: 'collapsed' })
        vi.useFakeTimers()
        fireEvent.click(screen.getByLabelText('ヘッダーを表示'))
        expect(screen.getByRole('banner')).toBeInTheDocument()

        await act(async () => {
          await vi.advanceTimersByTimeAsync(3000)
        })

        expect(screen.queryByRole('banner')).toBeNull()
        expect(screen.getByLabelText('ヘッダーを表示')).toBeInTheDocument()
      })

      it('16: 展開後、3秒未満でハンドルを再タップすると即座に折りたたまれる（タイマー満了を待たない）', async () => {
        await renderWithFrontmatter({ header: 'collapsed' })
        vi.useFakeTimers()
        fireEvent.click(screen.getByLabelText('ヘッダーを表示'))
        expect(screen.getByRole('banner')).toBeInTheDocument()

        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000)
        })
        // 3秒未満なのでまだ自動折りたたみされていない
        expect(screen.getByRole('banner')).toBeInTheDocument()

        // 再タップで即座に折りたたむ（残り2秒のタイマー満了を待たない）
        fireEvent.click(screen.getByLabelText('ヘッダーを閉じる'))
        expect(screen.queryByRole('banner')).toBeNull()
        expect(screen.getByLabelText('ヘッダーを表示')).toBeInTheDocument()
      })

      it('17: 展開中にunmountされるとclearTimeoutが呼ばれ、unmount後に状態更新のエラーが出ない', async () => {
        listProjectsMock.mockResolvedValue([
          { name: 'friday-1930', title: '友達 1930', repo: 'kako-jun/friday-1930' },
        ])
        getContentsMock.mockResolvedValue({
          path: 'script.md',
          sha: 'sha1',
          content: '# chapter',
        })
        parseMarkdownMock.mockResolvedValue({
          engine: 'name-name',
          header: 'collapsed',
          chapters: [
            {
              id: 'c1',
              title: 'chapter',
              default_bgm: null,
              scenes: [{ id: 's1', title: 'scene', events: [] }],
            },
          ],
        })

        const { unmount } = render(
          <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
        )
        await waitFor(() => {
          expect(screen.getByTestId('novel-player')).toBeInTheDocument()
        })
        vi.useFakeTimers()
        fireEvent.click(screen.getByLabelText('ヘッダーを表示'))
        expect(screen.getByRole('banner')).toBeInTheDocument()

        // ここから先だけを対象に検証する（初期ロード由来の無関係な warning を巻き込まない）。
        const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

        unmount()
        expect(clearTimeoutSpy).toHaveBeenCalled()

        // unmount 後に本来のタイマー満了時刻を過ぎても、状態更新エラーが出ないこと。
        await act(async () => {
          await vi.advanceTimersByTimeAsync(3000)
        })
        expect(errorSpy).not.toHaveBeenCalled()
      })
    })
  })

  // #643 テスト観点整理 B群: headerMode → NovelPlayer.titleScreen.showExitButton の導出、および
  // タイトル画面「設定」ボタンが setTitleDismissed(true) ではなく novelPlayerRef.current?.openSettings()
  // を呼ぶよう置き換わったことの回帰確認。
  describe('PlayerScreen showExitButton導出とNovelPlayer ref経由の設定ボタン配線 (#643)', () => {
    it('11: headerMode:"visible" のとき titleScreen.showExitButton が true になる', async () => {
      await renderWithFrontmatter({ header: 'visible' })
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(true)
    })

    it('12: headerMode:"hidden" のとき titleScreen.showExitButton が false になる', async () => {
      await renderWithFrontmatter({ header: 'hidden' })
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(false)
    })

    it('13: header frontmatter 未指定（既定 headerMode="visible"）のとき titleScreen.showExitButton が true になる（後方互換の非回帰）', async () => {
      await renderWithFrontmatter({})
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(true)
    })

    it('14: 「設定」ボタン押下は novelPlayerRef.current.openSettings() を呼び、setTitleDismissed(true) には置き換わらない（タイトル画面が閉じない）配線に変わったことの回帰確認', async () => {
      await renderWithFrontmatter({})
      const settingsButton = screen.getByRole('button', { name: '設定' })

      fireEvent.click(settingsButton)

      expect(openSettingsMock).toHaveBeenCalledTimes(1)
      // タイトルは閉じない＝タイトル画面固有の「はじめから」ボタンがまだ存在する。
      expect(screen.getByRole('button', { name: 'はじめから' })).toBeInTheDocument()
    })

    it('15: novelPlayerRef.current が null の状態で「設定」ボタンを押しても例外にならない', async () => {
      setNovelPlayerRefAttached(false)
      await renderWithFrontmatter({})
      const settingsButton = screen.getByRole('button', { name: '設定' })

      expect(() => fireEvent.click(settingsButton)).not.toThrow()
      expect(openSettingsMock).not.toHaveBeenCalled()
    })

    // セルフレビュー should（#647）: showExitButton は headerMode だけでなく embedded
    // （isEmbedded()、L762-771 のヘッダ抑制と同軸）も見る必要がある。embedded===true では
    // headerMode に関係なくヘッダ自体が出ない（theo-hayami 等の埋め込み文脈で name-name トップへ
    // の導線は無意味・没入破壊）ため、ヘッダが無いのに終了ボタンだけ残る不整合を防ぐ。
    it('16: embedded:true かつ headerMode:"visible" のとき titleScreen.showExitButton が false になる（embedded 時はヘッダ導線が無く、終了ボタンも出してはいけない）', async () => {
      isEmbeddedMock.mockReturnValue(true)
      await renderWithFrontmatter({ header: 'visible' })
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(false)
    })

    it('17: embedded:true かつ headerMode:"collapsed" のとき titleScreen.showExitButton が false になる', async () => {
      isEmbeddedMock.mockReturnValue(true)
      await renderWithFrontmatter({ header: 'collapsed' })
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(false)
    })

    it('18: embedded:false かつ headerMode:"visible" のとき titleScreen.showExitButton が true になる（standalone は従来どおり、embedded 追加が非 embedded 経路を退行させないことの確認）', async () => {
      isEmbeddedMock.mockReturnValue(false)
      await renderWithFrontmatter({ header: 'visible' })
      const titleScreen = lastNovelPlayerProps().titleScreen as { showExitButton?: boolean }
      expect(titleScreen.showExitButton).toBe(true)
    })
  })

  // #639: :focus-visible の実ブラウザ挙動（マウスでは出ずキーボードでは出る）は jsdom で
  // 再現できないが、クラス文字列が DOM に実際に載っていることは機械チェックできる。将来の
  // リファクタでこのクラスが誤って落ちても検知できるよう固定する。
  describe('PlayerScreen focus-visible クラス付与 (#639)', () => {
    it('FV1: 戻るボタンに focus-visible: クラスが付与されている', async () => {
      listProjectsMock.mockResolvedValue([])
      getContentsMock.mockResolvedValue({
        path: 'script.md',
        sha: 'sha3',
        content: '',
      })
      parseMarkdownMock.mockResolvedValue({ engine: 'name-name', chapters: [] })

      render(<PlayerScreen projectName="x" apiBaseUrl="http://api.test" onBack={() => {}} />)

      const backButton = await screen.findByLabelText('プロジェクト一覧に戻る')
      expect(backButton.className).toContain('focus-visible:')
    })

    it('FV2: header:"collapsed" の折りたたみハンドルに focus-visible: クラスが付与されている', async () => {
      await renderWithFrontmatter({ header: 'collapsed' })
      expect(screen.getByLabelText('ヘッダーを表示').className).toContain('focus-visible:')
    })
  })

  // --- #394: プレイヤーの見た目テーマ（既定 dark・?theme=light で light）---
  //
  // App の darkMode（エディタ UI 用の isDark prop）ではなく `?theme=` で決まる。
  // playerDark はマウント時に `parseThemeQuery(window.location.search) === 'dark'` で
  // 一度だけ評価されるので、render 前に history.pushState で ?theme= を設定する（#386/#392
  // と同じ流儀）。loading 状態は listProjects を未解決のままにして固定する（#341 と同じ手法）。
  // 検証はルート div の className（背景テーマ）と、ローディング文字色（白フラッシュ防止）。
  describe('PlayerScreen プレイヤーテーマ (#394)', () => {
    beforeEach(() => {
      window.history.pushState({}, '', '/')
    })
    afterEach(() => {
      window.history.pushState({}, '', '/')
    })

    // 実装（PlayerScreen.tsx）と一致させる必要のあるクラス名。ここで一度だけ定義して各テストで
    // 共有し、期待値の散在・二重管理を避ける。
    const DARK_ROOT_CLASSES = ['dark', 'bg-black']
    const LIGHT_ROOT_CLASS = 'bg-white'
    const DARK_LOADING_TEXT_CLASS = 'text-gray-400'
    const LIGHT_LOADING_TEXT_CLASS = 'text-gray-600'

    /**
     * ローディング状態のまま固定して PlayerScreen を描画し、ルート div を返す。
     * listProjects を未解決 Promise にすると loading=true のまま（#341 と同じ手法）。
     * playerDark は window.location.search 依存なので、呼ぶ前に pushState で ?theme= を
     * 設定しておくこと。#394 で PlayerScreen は isDark prop を持たない＝プレイヤーの見た目は
     * App の darkMode トグルに一切依存せず ?theme（既定 dark）だけで決まる。
     */
    function renderLoadingRoot(): HTMLElement {
      listProjectsMock.mockReturnValue(new Promise(() => {}))
      const { container } = render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      return container.firstElementChild as HTMLElement
    }

    it('11: theme 未指定（既定 dark）はルート div が dark/bg-black を持ち bg-white を持たない', () => {
      // ?theme= 無し（beforeEach で '/' に戻し済み）＝既定の dark。
      const root = renderLoadingRoot()
      for (const cls of DARK_ROOT_CLASSES) {
        expect(root.classList.contains(cls)).toBe(true)
      }
      expect(root.classList.contains(LIGHT_ROOT_CLASS)).toBe(false)
    })

    it('12: ?theme=light はルート div が bg-white を持ち dark/bg-black を持たない', () => {
      window.history.pushState({}, '', '?theme=light')
      const root = renderLoadingRoot()
      expect(root.classList.contains(LIGHT_ROOT_CLASS)).toBe(true)
      for (const cls of DARK_ROOT_CLASSES) {
        expect(root.classList.contains(cls)).toBe(false)
      }
    })

    it('13: 既定 dark のローディング文字は明色（text-gray-400）＝黒地に可読で白フラッシュにならない', () => {
      // ?theme= 無し（既定 dark）。読み込み中の文字はルート背景（黒）に乗るので、明色でなければ
      // 白地×暗文字の白フラッシュになる。dark 用の明色クラスが当たっていることを固定する。
      renderLoadingRoot()
      const loading = screen.getByRole('status')
      expect(loading.classList.contains(DARK_LOADING_TEXT_CLASS)).toBe(true)
    })

    it('14: ?theme=light のローディング文字は暗色（text-gray-600）＝白地に可読', () => {
      // light 側のローディング文字色。白地に乗るので暗色（text-gray-600）でなければ読めない
      // （dark 側は test13 が明色 text-gray-400 を固定）。文字色も playerDark で分岐することの担保。
      window.history.pushState({}, '', '?theme=light')
      renderLoadingRoot()
      const loading = screen.getByRole('status')
      expect(loading.classList.contains(LIGHT_LOADING_TEXT_CLASS)).toBe(true)
      expect(loading.classList.contains(DARK_LOADING_TEXT_CLASS)).toBe(false)
    })
  })

  // #404 フェーズ2: intermission.md 専用シーンの取得・parse effect。
  // fetch は `${assetBaseUrl}/scripts/intermission.md` を叩く（beforeEach の既定は 404）。
  // 404 は「未配置」として黙ってスキップし、それ以外の失敗（ネットワーク例外・不正 md）は
  // console.warn してゲーム自体は続行する（doctrine: 完全後方互換・オプトイン機能が壊れても
  // 本編再生を止めない）。
  describe('PlayerScreen intermission.md 専用シーン取得 (#404 フェーズ2)', () => {
    const ENTRY_MD = 'ENTRY_MD'
    const INTERMISSION_MD = 'INTERMISSION_MD'

    /** 通常の entry doc（parseMarkdown 呼び出し）を1シーン・イベント無しで解決する既定応答。 */
    function entryDoc() {
      return {
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: [{ id: 's1', title: 's', view: 'TopDown', events: [] }],
          },
        ],
      }
    }

    function setupEntryProject(name: string) {
      listProjectsMock.mockResolvedValue([{ name, title: name, repo: `kako-jun/${name}` }])
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 's1', content: ENTRY_MD })
    }

    /**
     * intermission.md の GET だけ差し替え、それ以外の raw fetch は既定どおり 404 にする。
     * #1258 以降は言語別ファイル `intermission.{lang}.md` も対象に含める。
     */
    function mockIntermissionFetch(impl: (url: string) => Promise<Response> | Response): void {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (/\/scripts\/intermission(\.[^/]+)?\.md$/.test(url)) {
          return impl(url)
        }
        return { ok: false, status: 404 } as Response
      })
    }

    async function waitForNovelPlayer(): Promise<void> {
      await waitFor(() => {
        expect(screen.getByTestId('novel-player')).toBeInTheDocument()
      })
    }

    it('#404-1: fetch が 200 + 有効な md を返すと、NovelPlayer に intermissionEvents（非空配列）・fade 値が渡る', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [{ Narration: { text: ['つづく'] } }],
                  },
                ],
              },
            ],
            background_fade_ms: 900,
            character_fade_ms: 800,
          }
        }
        return entryDoc()
      })
      mockIntermissionFetch(
        async () => ({ ok: true, status: 200, text: async () => INTERMISSION_MD }) as Response
      )

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).not.toBeNull()
      })

      const props = lastNovelPlayerProps()
      expect(props.intermissionEvents).toEqual([{ Narration: { text: ['つづく'] } }])
      expect(props.intermissionBackgroundFadeMs).toBe(900)
      expect(props.intermissionCharacterFadeMs).toBe(800)
    })

    it('#404-2: fetch が 404 のとき、NovelPlayer への intermissionEvents は null のまま・console.warn は呼ばれない（未配置はエラー扱いにしない）', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockResolvedValue(entryDoc())
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      // fetch は beforeEach の既定（404）のまま上書きしない。

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()

      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
      const intermissionWarns = warnSpy.mock.calls.filter((call) =>
        String(call[0]).includes('intermission.md')
      )
      expect(intermissionWarns.length).toBe(0)
    })

    it('#404-3: fetch がネットワーク例外で reject すると、次候補へ進み全候補失敗時は無言スキップ（warn なし）でゲーム自体は続行する（#1258 レビュー N2 で改訂）', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockResolvedValue(entryDoc())
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      let fetchCount = 0
      mockIntermissionFetch(async () => {
        fetchCount += 1
        throw new Error('network down')
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer() // ゲーム自体は続行し NovelPlayer が描画される

      // 候補は共通版のみ。reject は「その候補は使えない」として処理され、fetch は1回だけ走る。
      await waitFor(() => {
        expect(fetchCount).toBe(1)
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
      const intermissionWarns = warnSpy.mock.calls.filter((call) =>
        String(call[0]).includes('intermission.md')
      )
      expect(intermissionWarns.length).toBe(0)
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
    })

    it('#404-4: fetch は 200 だが parseMarkdown が例外を投げる（不正 md）と、console.warn が1回呼ばれゲーム自体は続行する', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) throw new Error('parse error: 不正な md')
        return entryDoc()
      })
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      mockIntermissionFetch(
        async () => ({ ok: true, status: 200, text: async () => INTERMISSION_MD }) as Response
      )

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()

      await waitFor(() => {
        const intermissionWarns = warnSpy.mock.calls.filter((call) =>
          String(call[0]).includes('intermission.md')
        )
        expect(intermissionWarns.length).toBe(1)
      })
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
    })

    it('#404-5: fetch/parse は成功するが flattenDocumentEvents の結果が空配列のとき、intermissionEvents は null のまま渡る', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [{ id: 'im', title: 'im', view: 'TopDown', events: [] }], // イベント無し
              },
            ],
          }
        }
        return entryDoc()
      })
      mockIntermissionFetch(
        async () => ({ ok: true, status: 200, text: async () => INTERMISSION_MD }) as Response
      )

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()

      // 空配列判定は非同期 fetch/parse 完了後に確定するため、他の prop が届いた後の最終状態で確認する。
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
    })

    it('#404-6: assetBaseUrl が変わる（projectName 切替）と intermissionEvents は一旦 null にリセットされ、旧 fetch が遅れて解決しても無視される（stale response 防止）', async () => {
      listProjectsMock.mockResolvedValue([
        { name: 'proj-a', title: 'A', repo: 'kako-jun/proj-a' },
        { name: 'proj-b', title: 'B', repo: 'kako-jun/proj-b' },
      ])
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 's1', content: ENTRY_MD })
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === 'STALE_INTERMISSION_MD') {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [{ Narration: { text: ['stale'] } }],
                  },
                ],
              },
            ],
          }
        }
        return entryDoc()
      })

      const staleFetch = deferred<Response>()
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/projects/proj-a/') && url.endsWith('/scripts/intermission.md')) {
          return staleFetch.promise // proj-a 分は意図的に pending のまま保持する
        }
        return { ok: false, status: 404 } as Response // proj-b 分（新 assetBaseUrl）は未配置
      })

      const { rerender } = render(
        <PlayerScreen projectName="proj-a" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      expect(lastNovelPlayerProps().assetBaseUrl).toBe(
        'http://api.test/api/projects/proj-a/assets/raw'
      )

      // projectName 切替＝assetBaseUrl 変化。新 effect 先頭で intermissionEvents は null にリセットされる
      // （proj-a の fetch がまだ pending の状態で切り替える）。
      rerender(<PlayerScreen projectName="proj-b" apiBaseUrl="http://api.test" onBack={() => {}} />)
      await waitFor(() => {
        expect(lastNovelPlayerProps().assetBaseUrl).toBe(
          'http://api.test/api/projects/proj-b/assets/raw'
        )
      })
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()

      // 古い proj-a 分の fetch が遅れて成功で解決しても、cancelled フラグにより無視される。
      await act(async () => {
        staleFetch.resolve({
          ok: true,
          status: 200,
          text: async () => 'STALE_INTERMISSION_MD',
        } as Response)
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
    })

    // --- #1258: intermission の取得先が脚本言語に追随する ---

    const INTERMISSION_EN_MD = 'INTERMISSION_EN_MD'

    /** 言語宣言のあるプロジェクト（#1247 の fixture と同形）。entry は指定言語の script.md 1件だけ。 */
    function setupLangProject(lang: 'ja' | 'en') {
      listProjectsMock.mockResolvedValue([
        {
          name: 'theo-hayami',
          title: 'theo',
          repo: 'kako-jun/theo-hayami',
          scriptsDirs: { ja: 'content/scripts/ja', en: 'content/scripts/en' },
          fallbackLang: 'ja',
        },
      ])
      listScriptsMock.mockResolvedValue([
        {
          path: `content/scripts/${lang}/script.md`,
          relPath: 'script.md',
          lang,
          sha: 'x',
          size: 1,
          title: null,
          hidden: false,
        },
      ])
      getContentsMock.mockResolvedValue({
        path: `content/scripts/${lang}/script.md`,
        sha: 'x',
        content: ENTRY_MD,
      })
    }

    /** intermission の md 文字列ごとに異なる本文のイベント列を返す parseMarkdown 実装。 */
    function mockIntermissionParse() {
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD || md === INTERMISSION_EN_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [
                      {
                        Narration: {
                          text: [md === INTERMISSION_EN_MD ? 'to be continued' : 'つづく'],
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          }
        }
        return entryDoc()
      })
    }

    it('#1258-1: contentLang が en のとき intermission.en.md が優先され、その内容が NovelPlayer へ渡る', async () => {
      window.history.pushState({}, '', '?lang=en')
      setupLangProject('en')
      mockIntermissionParse()
      mockIntermissionFetch(async (url) => {
        if (url.endsWith('/scripts/intermission.en.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_EN_MD } as Response
        }
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['to be continued'] } },
        ])
      })
      window.history.pushState({}, '', '/')
    })

    it('#1258-2: intermission.en.md が 404 なら共通の intermission.md にフォールバックする', async () => {
      window.history.pushState({}, '', '?lang=en')
      setupLangProject('en')
      mockIntermissionParse()
      mockIntermissionFetch(async (url) => {
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      window.history.pushState({}, '', '/')
    })

    it('#1258-3: contentLang が ja のとき intermission.en.md への fetch は発生しない', async () => {
      window.history.pushState({}, '', '/')
      setupLangProject('ja')
      mockIntermissionParse()
      const fetchedUrls: string[] = []
      mockIntermissionFetch(async (url) => {
        fetchedUrls.push(url)
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      // マウント時開始＋完了済みキー dedupe（#1260）: 言語 state が段階的に確定して
      // effect が再実行されても、候補（共通版のみ）が同じなら再 fetch せず通算1回で、
      // 言語別ファイルへの fetch は発生しない。
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(fetchedUrls.filter((u) => u.endsWith('/scripts/intermission.md')).length).toBe(1)
      expect(fetchedUrls.some((u) => u.includes('intermission.en.md'))).toBe(false)
      window.history.pushState({}, '', '/')
    })

    it('#1258-4: 言語宣言の無いプロジェクトでは共通版 intermission.md の fetch がちょうど1回（従来どおり）', async () => {
      setupEntryProject('friday-1930')
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [{ Narration: { text: ['つづく'] } }],
                  },
                ],
              },
            ],
          }
        }
        return entryDoc()
      })
      const fetchedUrls: string[] = []
      mockIntermissionFetch(async (url) => {
        fetchedUrls.push(url)
        return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      // 言語 state の段階的確定で effect が再実行されても、完了済みキー dedupe（#1260）
      // により候補が同一なら再 fetch しない。
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(fetchedUrls).toEqual([expect.stringMatching(/\/scripts\/intermission\.md$/)])
    })

    it('#1258-5: intermission.en.md の fetch が reject しても共通の intermission.md へフォールバックする（N2）', async () => {
      window.history.pushState({}, '', '?lang=en')
      setupLangProject('en')
      mockIntermissionParse()
      mockIntermissionFetch(async (url) => {
        if (url.endsWith('/scripts/intermission.en.md')) {
          throw new Error('network down')
        }
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      window.history.pushState({}, '', '/')
    })

    it('#1306-1: intermission.en.md が 204 空本文（未配置の任意アセット）なら共通の intermission.md にフォールバックする', async () => {
      window.history.pushState({}, '', '?lang=en')
      setupLangProject('en')
      mockIntermissionParse()
      mockIntermissionFetch(async (url) => {
        if (url.endsWith('/scripts/intermission.en.md')) {
          // Worker は未配置の任意アセットを 404 でなく 204 で返す (#1306)。
          return { ok: true, status: 204, text: async () => '' } as Response
        }
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      window.history.pushState({}, '', '/')
    })

    it('#1258-6: intermission.en.md の parse 失敗時はその候補リスト内では次候補へ進まず warn が1回呼ばれる（N2、#1260 で改訂）', async () => {
      window.history.pushState({}, '', '?lang=en')
      setupLangProject('en')
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_EN_MD) throw new Error('parse error: 不正な md')
        return entryDoc()
      })
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const fetchedUrls: string[] = []
      mockIntermissionFetch(async (url) => {
        fetchedUrls.push(url)
        if (url.endsWith('/scripts/intermission.en.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_EN_MD } as Response
        }
        if (url.endsWith('/scripts/intermission.md')) {
          return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
        }
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        const intermissionWarns = warnSpy.mock.calls.filter((call) =>
          String(call[0]).includes('intermission.md')
        )
        expect(intermissionWarns.length).toBe(1)
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
      // #1260: 取得はマウント時（言語未確定）から始まるため、共通版はその時点で1回だけ
      // fetch される。en 候補リストの実行では parse 失敗後に共通版へは進まないので、
      // 共通版の fetch はマウント時の1回から増えず、en は1回だけ。
      expect(fetchedUrls.filter((u) => u.endsWith('/scripts/intermission.en.md')).length).toBe(1)
      expect(fetchedUrls.filter((u) => u.endsWith('/scripts/intermission.md')).length).toBe(1)
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()
      window.history.pushState({}, '', '/')
    })

    // --- #1260: loading ゲート撤去（マウント時開始）＋完了済みキー dedupe ---

    it('#1260-1: uiFallbackLang が null→ja に変わっても候補リストが同じなら共通版を再 fetch しない（dedupe）', async () => {
      // scriptsDirs の無いプロジェクト: contentLang は確定せず null のまま、
      // uiFallbackLang だけが listProjects 解決で null→'ja' に変わる。
      // intermissionCandidatePaths(null, null) と (null, 'ja') はどちらも共通版のみで同一。
      listProjectsMock.mockResolvedValue([
        { name: 'friday-1930', title: 'friday', repo: 'kako-jun/friday-1930', fallbackLang: 'ja' },
      ])
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 's1', content: ENTRY_MD })
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [{ Narration: { text: ['つづく'] } }],
                  },
                ],
              },
            ],
          }
        }
        return entryDoc()
      })
      const fetchedUrls: string[] = []
      mockIntermissionFetch(async (url) => {
        fetchedUrls.push(url)
        return { ok: true, status: 200, text: async () => INTERMISSION_MD } as Response
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitForNovelPlayer()
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(fetchedUrls).toEqual([expect.stringMatching(/\/scripts\/intermission\.md$/)])
    })

    it('#1260-2: 脚本ロード完了（loading=false）を待たず、マウント直後から intermission fetch が開始される', async () => {
      // listProjects を未解決のままにして loading=true を固定する（#341 と同じ手法）。
      // S1 の loading ゲートがあった間はこの状態では fetch が一切発生しなかった（#1260 の回帰）。
      listProjectsMock.mockReturnValue(new Promise(() => {}))
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 's1', content: ENTRY_MD })
      parseMarkdownMock.mockResolvedValue(entryDoc())
      const fetchedUrls: string[] = []
      mockIntermissionFetch(async (url) => {
        fetchedUrls.push(url)
        return { ok: false, status: 404 } as Response
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(fetchedUrls).toEqual([expect.stringMatching(/\/scripts\/intermission\.md$/)])
      })
    })

    it('#1260-3: 進行中の共通版 fetch は同一キーになる言語 state 変化（uiFallbackLang null→ja）で revive され、新規 fetch なしに解決後のシーンが渡る（レビュー S1）', async () => {
      // 即時解決モックでは「完了済み dedupe」と「進行中 revive」のどちらの分岐を通ったか
      // タイミング依存で不定になるため、fetch を deferred で pending のまま保持し、
      // 言語 state 変化が fetch 完了より先に来る順序を決定的に固定する。
      const projects =
        deferred<Array<{ name: string; title: string; repo: string; fallbackLang: string }>>()
      listProjectsMock.mockReturnValue(projects.promise)
      getContentsMock.mockResolvedValue({ path: 'script.md', sha: 's1', content: ENTRY_MD })
      parseMarkdownMock.mockImplementation(async (md: string) => {
        if (md === INTERMISSION_MD) {
          return {
            engine: 'name-name',
            chapters: [
              {
                number: 1,
                title: 'im',
                hidden: false,
                default_bgm: null,
                scenes: [
                  {
                    id: 'im',
                    title: 'im',
                    view: 'TopDown',
                    events: [{ Narration: { text: ['つづく'] } }],
                  },
                ],
              },
            ],
          }
        }
        return entryDoc()
      })
      const pendingFetch = deferred<Response>()
      const fetchedUrls: string[] = []
      mockIntermissionFetch((url) => {
        fetchedUrls.push(url)
        return pendingFetch.promise // pending のまま保持する
      })

      render(
        <PlayerScreen projectName="friday-1930" apiBaseUrl="http://api.test" onBack={() => {}} />
      )

      // (1) マウントで共通版 fetch が開始され、pending のまま（listProjects も未解決で
      // NovelPlayer はまだマウントされていない）。
      await waitFor(() => {
        expect(fetchedUrls).toEqual([expect.stringMatching(/\/scripts\/intermission\.md$/)])
      })
      expect(screen.queryByTestId('novel-player')).toBeNull()

      // (2) fetch が pending の間に listProjects が解決し、uiFallbackLang が null→'ja' に
      // 変わる。候補は (null, null) でも (null, 'ja') でも共通版のみで同一キーになるため、
      // effect が再実行されても進行中実行が revive され、新規 fetch は始まらない（通算1回）。
      await act(async () => {
        projects.resolve([
          {
            name: 'friday-1930',
            title: 'friday',
            repo: 'kako-jun/friday-1930',
            fallbackLang: 'ja',
          },
        ])
      })
      await waitForNovelPlayer()
      // 言語 state 変化が実際に起きたこと（uiFallbackLang が NovelPlayer へ 'ja' で渡る）と、
      // その時点で fetch がまだ通算1回・未解決（intermissionEvents は null）の両方を固定する。
      expect(lastNovelPlayerProps().uiFallbackLang).toBe('ja')
      expect(fetchedUrls).toHaveLength(1)
      expect(lastNovelPlayerProps().intermissionEvents).toBeNull()

      // (3) pending を解決すると、revive された実行がそのまま完了し、intermission シーンが
      // NovelPlayer へ渡る（再 fetch は発生しない）。
      await act(async () => {
        pendingFetch.resolve({
          ok: true,
          status: 200,
          text: async () => INTERMISSION_MD,
        } as Response)
        await Promise.resolve()
        await Promise.resolve()
      })
      await waitFor(() => {
        expect(lastNovelPlayerProps().intermissionEvents).toEqual([
          { Narration: { text: ['つづく'] } },
        ])
      })
      expect(fetchedUrls).toHaveLength(1)
    })
  })

  // --- #1247: 言語ごとの脚本置き場所（?lang=） ---
  describe('PlayerScreen `?lang=` と言語別置き場所 (#1247)', () => {
    const PROJECT = {
      name: 'theo-hayami',
      title: 'せおはやみ',
      repo: 'kako-jun/theo-hayami',
      scriptsDirs: { ja: 'content/scripts/ja', en: 'content/scripts/en' },
      fallbackLang: 'ja',
    }
    const info = (path: string, relPath: string, lang: string) => ({
      path,
      relPath,
      lang,
      sha: path,
      size: 1,
      title: null,
      hidden: false,
    })

    beforeEach(() => {
      window.history.pushState({}, '', '/')
      document.documentElement.lang = 'ja'
      listProjectsMock.mockResolvedValue([PROJECT])
      getContentsMock.mockImplementation(async (_n: string, path: string) => ({
        path,
        sha: 'x',
        content: path,
      }))
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            // シーン ID は言語によらず relPath で決まる（言語間で同一）
            scenes: [
              {
                id: `scene:${md.replace(/^content\/scripts\/(ja|en)\//, '')}`,
                title: 't',
                view: 'TopDown',
                events: [],
              },
            ],
          },
        ],
      }))
    })
    afterEach(() => {
      window.history.pushState({}, '', '/')
      document.documentElement.lang = 'ja'
    })

    async function mount() {
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => expect(screen.getByTestId('novel-player')).toBeInTheDocument())
    }

    it('?lang= 未指定: lang を worker に送らない（既定は worker 側の fallbackLang）・ブラウザ言語は見ない', async () => {
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      await mount()
      expect(listScriptsMock).toHaveBeenCalledWith('theo-hayami', 'main')
      expect(document.documentElement.lang).toBe('ja')
    })

    it('?lang=en: lang を listScripts に渡し、エントリが en なら <html lang> が en になる', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/en/script.md', 'script.md', 'en')])
      await mount()
      expect(listScriptsMock).toHaveBeenCalledWith('theo-hayami', 'main', 'en')
      expect(getContentsMock).toHaveBeenCalledWith(
        'theo-hayami',
        'content/scripts/en/script.md',
        'main'
      )
      expect(document.documentElement.lang).toBe('en')
    })

    it('UI 言語 (#1251): エントリが en の脚本なら NovelPlayer に uiLang=en、未指定・ja 代替なら ja', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/en/script.md', 'script.md', 'en')])
      await mount()
      expect(lastNovelPlayerProps().uiLang).toBe('en')
    })

    it('UI 言語 (#1251): ?lang=en でも英語脚本が無く ja に代替したら UI も ja（本文と画面の言語を食い違わせない）', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      await mount()
      expect(lastNovelPlayerProps().uiLang).toBe('ja')
    })

    it('UI 言語 (#1251): ?lang= 未指定は ja の脚本で uiLang=ja', async () => {
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      await mount()
      expect(lastNovelPlayerProps().uiLang).toBe('ja')
    })

    it('UI 言語 (#1251): 読み込み失敗のエラーは ?lang=en なら英語', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.spyOn(console, 'error').mockImplementation(() => {})
      window.history.pushState({}, '', '?lang=en')
      listProjectsMock.mockRejectedValue(new Error('network down'))
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('Failed to load the game data')
      })
    })

    it('UI 言語 (#1251): fallbackLang を NovelPlayer に渡す（未対応言語・未訳キーの代替）', async () => {
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      await mount()
      expect(lastNovelPlayerProps().uiFallbackLang).toBe('ja')
    })

    it('UI 言語 (#1251): 未対応言語(fr)の脚本は fallbackLang(en) の辞書で読み込みエラーを出す', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.spyOn(console, 'error').mockImplementation(() => {})
      window.history.pushState({}, '', '?lang=fr')
      listProjectsMock.mockResolvedValue([
        {
          ...PROJECT,
          scriptsDirs: { fr: 'content/scripts/fr', en: 'content/scripts/en' },
          fallbackLang: 'en',
        },
      ])
      listScriptsMock.mockResolvedValue([info('content/scripts/fr/script.md', 'script.md', 'fr')])
      getContentsMock.mockRejectedValue(new Error('down'))
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('Failed to load the game data')
      })
    })

    it('UI 言語 (#1251): ?lang= が宣言外ならエラーは fallbackLang(ja) の語', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.spyOn(console, 'error').mockImplementation(() => {})
      window.history.pushState({}, '', '?lang=en')
      listProjectsMock.mockResolvedValue([
        { ...PROJECT, scriptsDirs: { ja: 'content/scripts/ja' } },
      ])
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      getContentsMock.mockRejectedValue(new Error('down'))
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('ゲームデータの読み込みに失敗しました')
      })
    })

    it('UI 言語 (#1251): 読み込み中は文字を出さない（言語確定前に仮の言語を見せない）', async () => {
      window.history.pushState({}, '', '?lang=en')
      listProjectsMock.mockReturnValue(new Promise(() => {}))
      listScriptsMock.mockReturnValue(new Promise(() => {}))
      render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      const status = screen.getByRole('status')
      expect(status.textContent).toBe('')
      // 言語確定前は文言を付けず、読み込み中であることだけを aria-busy で示す
      expect(status).toHaveAttribute('aria-busy', 'true')
      expect(status.hasAttribute('aria-label')).toBe(false)
    })

    it('UI 言語 (#1251): projectName が変わると言語の状態をリセットする（前のプロジェクトの言語・fallbackLang を引きずらない）', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/en/script.md', 'script.md', 'en')])
      const { rerender } = render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => expect(screen.getByTestId('novel-player')).toBeInTheDocument())
      expect(lastNovelPlayerProps().uiLang).toBe('en')
      expect(lastNovelPlayerProps().uiFallbackLang).toBe('ja')
      expect(screen.queryByRole('status')).toBeNull()

      // 次のプロジェクト B: 読み込みを保留。A の言語は画面に出ず、無言のスピナー（aria-busy）のまま
      let resolveB: (v: unknown[]) => void = () => {}
      listProjectsMock.mockReturnValue(new Promise((r) => (resolveB = r as typeof resolveB)))
      listScriptsMock.mockResolvedValue([
        { path: 'script.md', relPath: 'script.md', sha: 's', size: 1, title: null, hidden: false },
      ])
      rerender(<PlayerScreen projectName="other" apiBaseUrl="http://api.test" onBack={() => {}} />)
      const status = await screen.findByRole('status')
      expect(status.textContent).toBe('')
      expect(status).toHaveAttribute('aria-busy', 'true')
      expect(screen.queryByTestId('novel-player')).toBeNull()

      // B は言語の宣言も脚本の lang も持たない。確定できないので A の en / ja を引きずらず null のまま
      await act(async () => {
        resolveB([{ name: 'other', title: 'other', repo: 'kako-jun/other' }])
      })
      await waitFor(() => expect(screen.getByTestId('novel-player')).toBeInTheDocument())
      expect(lastNovelPlayerProps().uiLang).toBeNull()
      expect(lastNovelPlayerProps().uiFallbackLang).toBeNull()
      // 読み込みが終われば aria-busy のスピナーは残らない
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('UI 言語 (#1251): projectName が変わると fallbackLang もリセットされる（前のプロジェクトの fallbackLang で次のエラー画面を引かない）', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.spyOn(console, 'error').mockImplementation(() => {})
      window.history.pushState({}, '', '?lang=en')
      listProjectsMock.mockResolvedValue([{ ...PROJECT, fallbackLang: 'en' }])
      listScriptsMock.mockResolvedValue([info('content/scripts/en/script.md', 'script.md', 'en')])
      const { rerender } = render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => expect(screen.getByTestId('novel-player')).toBeInTheDocument())
      expect(lastNovelPlayerProps().uiFallbackLang).toBe('en')

      // B は ?lang= 無しで一覧取得に失敗（言語も fallbackLang も確定できない）→ 既定の日本語。A の en は出ない
      window.history.pushState({}, '', '/')
      listProjectsMock.mockRejectedValue(new Error('down'))
      rerender(<PlayerScreen projectName="other" apiBaseUrl="http://api.test" onBack={() => {}} />)
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
      expect(screen.getByRole('alert')).toHaveTextContent('ゲームデータの読み込みに失敗しました')
      expect(screen.getByLabelText('プロジェクト一覧に戻る')).toBeInTheDocument()
    })

    it('エントリが fallback(ja) の脚本なら <html lang> は ja のまま（実際に読む言語に合わせる）', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/ja/script.md', 'script.md', 'ja')])
      await mount()
      expect(document.documentElement.lang).toBe('ja')
    })

    it('言語が混ざっても、?scene= は他 MD のシーンを解決し、confinement はそのファイルだけ', async () => {
      window.history.pushState({}, '', '?lang=en&scene=scene:free/a.md')
      listScriptsMock.mockResolvedValue([
        info('content/scripts/en/script.md', 'script.md', 'en'),
        // en に訳が無く ja で代替された脚本。置き場所が違っても relPath で並ぶ
        info('content/scripts/ja/free/a.md', 'free/a.md', 'ja'),
      ])
      await mount()
      expect(lastNovelPlayerProps().initialSceneId).toBe('scene:free/a.md')
      expect(lastNovelPlayerProps().confinedSceneIds).toEqual(['scene:free/a.md'])
    })

    it('運用ルール違反の挙動: en 側ファイルが ja より少ないシーンしか持たないと、ja にだけ在るシーンへの ?scene= は見つからずエントリ開始に落ちる（エラーにはならない）', async () => {
      window.history.pushState({}, '', '?lang=en&scene=only-ja')
      listScriptsMock.mockResolvedValue([
        info('content/scripts/en/script.md', 'script.md', 'en'),
        // 同じ relPath の ja ファイルは en に隠れる（マージされない）
        info('content/scripts/en/main/01.md', 'main/01.md', 'en'),
      ])
      // 実ファイルを模す: 読まれたパス（getContents の content にパスを入れている）ごとにシーン集合が違う。
      // ja の 01.md は only-ja を持つが、en の 01.md は持たない。
      const scenesByPath: Record<string, string[]> = {
        'content/scripts/en/script.md': ['hub'],
        'content/scripts/en/main/01.md': ['m01'],
        'content/scripts/ja/main/01.md': ['m01', 'only-ja'],
      }
      parseMarkdownMock.mockImplementation(async (md: string) => ({
        engine: 'name-name',
        chapters: [
          {
            number: 1,
            title: 'c',
            hidden: false,
            default_bgm: null,
            scenes: (scenesByPath[md] ?? []).map((id) => ({
              id,
              title: 't',
              view: 'TopDown',
              events: [],
            })),
          },
        ],
      }))
      await mount()
      // en の 01.md は読まれ、そのシーン集合に only-ja は無い（因果: 読まれたファイルの中身）
      expect(getContentsMock).toHaveBeenCalledWith(
        'theo-hayami',
        'content/scripts/en/main/01.md',
        'main'
      )
      const indexed = (lastNovelPlayerProps().jumpSceneIndex as Array<{ id: string }>).map(
        (sc) => sc.id
      )
      expect(indexed).toContain('m01')
      expect(indexed).not.toContain('only-ja')
      expect(lastNovelPlayerProps().initialSceneId).toBeNull()
      expect(lastNovelPlayerProps().confinedSceneIds).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(getContentsMock).not.toHaveBeenCalledWith(
        'theo-hayami',
        'content/scripts/ja/main/01.md',
        'main'
      )
    })

    it('listScripts 不能の単一 script フォールバックは、言語の置き場所の script.md を取りに行く', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockRejectedValue(new Error('boom'))
      await mount()
      expect(getContentsMock).toHaveBeenCalledWith(
        'theo-hayami',
        'content/scripts/en/script.md',
        'main'
      )
    })

    it('アンマウントで <html lang> を元に戻す', async () => {
      window.history.pushState({}, '', '?lang=en')
      listScriptsMock.mockResolvedValue([info('content/scripts/en/script.md', 'script.md', 'en')])
      const view = render(
        <PlayerScreen projectName="theo-hayami" apiBaseUrl="http://api.test" onBack={() => {}} />
      )
      await waitFor(() => expect(document.documentElement.lang).toBe('en'))
      view.unmount()
      expect(document.documentElement.lang).toBe('ja')
    })
  })
})
