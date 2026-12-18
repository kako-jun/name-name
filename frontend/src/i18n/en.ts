/**
 * UI 文言の辞書: 英語 (#1251)。`ja.ts` と同じキー・同じ引数を持つ（型 `Messages` が強制する）。
 */
import type { Messages } from './index'

export const en: Messages = {
  // Title screen
  'title.newGame': 'New Game',
  'title.continue': 'Continue',
  'title.settings': 'Settings',
  'title.quit': 'Quit',

  // Settings panel
  'settings.title': 'Settings',
  'settings.textSpeed': 'Text speed',
  'settings.speedInstant': 'Instant',
  'settings.speedFast': (ms) => `Fast (${ms}ms)`,
  'settings.speedSlow': (ms) => `Slow (${ms}ms)`,
  'settings.speedPerChar': (ms) => `${ms}ms/char`,
  'settings.autoWait': 'Auto-advance delay',
  'settings.seconds': (sec) => `${sec}s`,
  'settings.bgmVolume': 'BGM volume',
  'settings.seVolume': 'SE volume',
  'settings.voiceVolume': 'Voice volume (reserved)',
  'settings.reset': 'Reset to defaults',
  'settings.closeHint': 'Click outside or press ESC to close',

  // In-play controls
  'player.fullscreen': 'Fullscreen',
  'player.fullscreenExitLabel': 'Exit fullscreen',
  'player.fullscreenEnterLabel': 'Enter fullscreen',
  'player.skip': 'Skip (read text only)',
  'player.skipOffLabel': 'Turn skip mode off',
  'player.skipOnLabel': 'Turn skip mode on',
  'player.auto': 'Auto mode (A)',
  'player.autoOffLabel': 'Turn auto mode off',
  'player.autoOnLabel': 'Turn auto mode on',
  'player.settings': 'Settings (Ctrl/Cmd + ,)',
  'player.settingsLabel': 'Open settings',
  'player.debug': 'Debug (D)',
  'player.debugCloseLabel': 'Close debug info',
  'player.debugOpenLabel': 'Open debug info',
  'player.autoSaveDisabled': "Couldn't load your save data, so autosave is off for this session",

  // Player screen (loading, errors, header)
  'screen.loading': 'Loading...',
  'screen.loadFailed': 'Failed to load the game data',
  'screen.backToList': 'Back to project list',
  'screen.headerClose': 'Close header',
  'screen.headerShow': 'Show header',
  'screen.notReadyTitle': (title) => `${title} isn't ready yet`,
  'screen.notReadyBody':
    "Once the script (script.md) is published, you'll be able to play it here.",

  // Save / load notifications (toast)
  'toast.cannotSaveHere': "Can't save in this scene",
  'toast.cannotSaveTransition': "Can't save during a scene transition",
  'toast.cannotLoadHere': "Can't load in this scene",
  'toast.cannotLoadTransition': "Can't load during a scene transition",
  'toast.quickSaved': 'Quick saved',
  'toast.quickLoaded': 'Quick loaded',
  'toast.noQuickData': 'No quick save data',
  'toast.loadFailed': 'Load failed',

  // Save / load menu
  'saveLoad.emptySlot': '--- Empty slot ---',
  'saveLoad.unknownScene': 'Unknown scene',
  'saveLoad.export': 'Export',
  'saveLoad.import': 'Import',
  'saveLoad.close': 'Close',

  // Backlog, still image, ending
  'backlog.closeHint': 'ESC / B / click to close',
  'image.scrollHint': '↑↓ Scroll for more',
  'ending.toBeContinued': 'to be continued...',
}
