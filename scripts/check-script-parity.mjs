import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initSync, parse_markdown } from '../parser/pkg/name_name_parser.js'

const here = fileURLToPath(new URL('.', import.meta.url))
initSync({ module: readFileSync(join(here, '../parser/pkg/name_name_parser_bg.wasm')) })

function eventSkeleton(event) {
  const [kind, value] = Object.entries(event)[0]
  if (kind === 'Dialog' || kind === 'Narration') {
    // Text and speaker labels can be resegmented or translated. Explicit styling
    // and voice directives still have to appear in the same relative order.
    const { text, character, ...directives } = value
    const active = Object.fromEntries(Object.entries(directives).filter(([, v]) => v != null && v !== false))
    return Object.keys(active).length ? { kind: `${kind}Directive`, value: active } : null
  }
  if (kind === 'Enter' || kind === 'Exit' || kind === 'ExpressionChange') {
    // Character display names are the same kind of label as Dialog speaker
    // names: they can be translated. The staging attributes (expression,
    // position, fit, directions, depth, fade) still have to match.
    const { character, ...staging } = value
    return { kind, value: staging }
  }
  if (kind === 'Animate' || kind === 'Spotlight' || kind === 'Emotion') {
    // These events also address a character by display name, in `target`:
    // the name can be translated, while the effect parameters (motion,
    // duration, easing, color, radius, emotion kind) still have to match.
    const { target, ...effect } = value
    return { kind, value: effect }
  }
  if (kind === 'Choice') {
    return { kind, value: {
      columns: value.columns ?? 1,
      options: value.options.map(({ jump, condition, cleared }) => ({ jump, condition: condition ?? null, cleared: cleared ?? null })),
    } }
  }
  if (kind === 'Condition') {
    return { kind, value: { flag: value.flag, events: value.events.map(eventSkeleton).filter(Boolean) } }
  }
  if (kind === 'RpgEvent') {
    return { kind, value: {
      name: value.name,
      commands: value.commands
        .filter((command) => !['Dialog', 'Narration'].includes(command.type))
        .map((command) => {
          if (command.type !== 'Emotion') return command
          // A nested Emotion command addresses a character by display name,
          // exactly like the top-level Emotion event: drop the name and
          // keep the effect parameters (kind, duration).
          const { target, ...effect } = command
          return { type: 'Emotion', ...effect }
        }),
    } }
  }
  if (['Telop', 'Label', 'TitleShow', 'DialogBorderless'].includes(kind)) {
    const { text, label, title, ...control } = value
    return { kind, value: control }
  }
  return { kind, value }
}

export function scriptSkeleton(markdown) {
  const document = parse_markdown(markdown)
  if (document.engine !== 'name-name' || !document.chapters?.some((chapter) => chapter.scenes.length)) {
    throw new Error('not a name-name script with at least one scene')
  }
  return document.chapters.map((chapter) => ({
    number: chapter.number,
    hidden: chapter.hidden,
    default_bgm: chapter.default_bgm ?? null,
    scenes: chapter.scenes.map((scene) => ({
      id: scene.id,
      view: scene.view,
      events: scene.events.map(eventSkeleton).filter(Boolean),
    })),
  }))
}

function markdownFiles(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name)
    if (item.isDirectory()) return markdownFiles(root, path)
    return item.isFile() && item.name.endsWith('.md') && !['README.md', 'data.md'].includes(item.name) ? [relative(root, path)] : []
  })
}

export function compareTrees(fallbackDir, translatedDir) {
  const missing = []
  const mismatches = []
  const fallbackFiles = new Set(markdownFiles(fallbackDir))
  const translatedFiles = new Set(existsSync(translatedDir) ? markdownFiles(translatedDir) : [])
  const extra = [...translatedFiles].filter((path) => !fallbackFiles.has(path)).sort()
  for (const path of fallbackFiles) {
    const a = scriptSkeleton(readFileSync(join(fallbackDir, path), 'utf8'))
    const translatedPath = join(translatedDir, path)
    try {
      readFileSync(translatedPath)
    } catch (error) {
      if (error.code === 'ENOENT') { missing.push(path); continue }
      throw error
    }
    const b = scriptSkeleton(readFileSync(translatedPath, 'utf8'))
    if (JSON.stringify(a) !== JSON.stringify(b)) mismatches.push(path)
  }
  return { missing, extra, mismatches }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , fallbackDir, translatedDir] = process.argv
  if (!fallbackDir || !translatedDir) {
    console.error('Usage: node scripts/check-script-parity.mjs <fallback-dir> <translated-dir>')
    process.exitCode = 2
  } else {
    const result = compareTrees(fallbackDir, translatedDir)
    console.log(JSON.stringify(result, null, 2))
    if (result.extra.length || result.mismatches.length) process.exitCode = 1
  }
}
