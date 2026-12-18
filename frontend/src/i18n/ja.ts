/**
 * UI 文言の辞書: 日本語 (#1251)。
 *
 * この `ja` が辞書の「形」（キーと引数）を定義するだけで、日本語が特別扱いというわけではない。
 * `en.ts` は同じ `Messages` 型を満たす必要があり、キーの過不足は型とテスト（`i18n.test.ts`）が検出する。
 * 値が関数のものは補間（数値・名前）を伴う文言。
 */
export const ja = {
  // タイトル画面
  'title.newGame': 'はじめから',
  'title.continue': 'つづきから',
  'title.settings': '設定',
  'title.quit': '終了',

  // 設定パネル
  'settings.title': '設定',
  'settings.textSpeed': 'テキスト表示速度',
  'settings.speedInstant': '瞬間表示',
  'settings.speedFast': (ms: number) => `速い (${ms}ms)`,
  'settings.speedSlow': (ms: number) => `遅い (${ms}ms)`,
  'settings.speedPerChar': (ms: number) => `${ms}ms/字`,
  'settings.autoWait': 'オート進行ウェイト',
  'settings.seconds': (sec: string) => `${sec}秒`,
  'settings.bgmVolume': 'BGM 音量',
  'settings.seVolume': 'SE 音量',
  'settings.voiceVolume': 'ボイス音量 (将来用)',
  'settings.reset': 'デフォルトに戻す',
  'settings.closeHint': '外側クリックか ESC で閉じられます',

  // プレイ中の操作ボタン
  'player.fullscreen': 'フルスクリーン',
  'player.fullscreenExitLabel': 'フルスクリーンを解除する',
  'player.fullscreenEnterLabel': 'フルスクリーンで表示する',
  'player.skip': 'スキップ（既読のみ）',
  'player.skipOffLabel': 'スキップモードをオフにする',
  'player.skipOnLabel': 'スキップモードをオンにする',
  'player.auto': 'オートモード (A)',
  'player.autoOffLabel': 'オートモードをオフにする',
  'player.autoOnLabel': 'オートモードをオンにする',
  'player.settings': '設定 (Ctrl/Cmd + ,)',
  'player.settingsLabel': '設定を開く',
  'player.debug': 'デバッグ (D)',
  'player.debugCloseLabel': 'デバッグ情報を閉じる',
  'player.debugOpenLabel': 'デバッグ情報を開く',
  'player.autoSaveDisabled': 'セーブの読み込みに失敗したため、このセッションは自動セーブしません',

  // プレイヤー画面（読み込み・エラー・ヘッダー）
  'screen.loading': '読み込み中...',
  'screen.loadFailed': 'ゲームデータの読み込みに失敗しました',
  'screen.backToList': 'プロジェクト一覧に戻る',
  'screen.headerClose': 'ヘッダーを閉じる',
  'screen.headerShow': 'ヘッダーを表示',
  'screen.notReadyTitle': (title: string) => `${title} はまだ準備中です`,
  'screen.notReadyBody': 'シナリオ（script.md）が公開されると、ここで再生できるようになります。',

  // セーブ・ロードの通知（toast）
  'toast.cannotSaveHere': 'この場面ではセーブできません',
  'toast.cannotSaveTransition': '場面転換中のためセーブできません',
  'toast.cannotLoadHere': 'この場面ではロードできません',
  'toast.cannotLoadTransition': '場面転換中のためロードできません',
  'toast.quickSaved': 'クイックセーブしました',
  'toast.quickLoaded': 'クイックロードしました',
  'toast.noQuickData': 'クイックセーブデータがありません',
  'toast.loadFailed': 'ロードに失敗しました',

  // セーブ・ロードメニュー
  'saveLoad.emptySlot': '--- 空きスロット ---',
  'saveLoad.unknownScene': '不明なシーン',
  'saveLoad.export': 'エクスポート',
  'saveLoad.import': 'インポート',
  'saveLoad.close': '閉じる',

  // バックログ・静止画・終劇
  'backlog.closeHint': 'ESC / B / クリックで閉じる',
  'image.scrollHint': '↑↓ スクロールできます',
  'ending.toBeContinued': 'to be continued...',
} as const
