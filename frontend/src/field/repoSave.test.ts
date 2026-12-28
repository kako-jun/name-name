import { describe, expect, it, vi } from 'vitest'
import { loadRepoSave, repoSavePath } from './repoSave'
import { resumeFromRepoSave, selectResume } from './fieldResume'
import { SaveManager } from '../game/SaveManager'

const config = {
  party: [{ id: 'C001', name: 'a', hp: 10, maxHp: 10, mp: 0, maxMp: 0, atk: 1, def: 1, agi: 1 }],
  items: [],
  flags: {},
  monsters: { slime: { name: 's', hp: 9, atk: 1, def: 0, agi: 1 } },
  scenes: {},
} as unknown as Parameters<typeof resumeFromRepoSave>[1]

describe('repoSavePath', () => {
  it('脚本の置き場所の 1 つ上の saves/ を指す', () => {
    expect(repoSavePath('play/ja', 'a_1')).toBe('play/saves/a_1.save.json')
    expect(repoSavePath('content/scripts/ja', 'a')).toBe('content/scripts/saves/a.save.json')
    expect(repoSavePath(null, 'a')).toBe('saves/a.save.json')
  })
})

describe('loadRepoSave', () => {
  it('?save= が無ければ null で、取得しない', async () => {
    const read = vi.fn()
    expect(await loadRepoSave('?resume=0', read)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })

  it.each(['', '../x', 'a/b', 'a%2Fb', 'a.save', 'a b', 'a%0A', 'a%5Cb', 'a%2Bb', 'a'.repeat(65)])(
    '不正な ID（%s）は取得せずに拒否する',
    async (id) => {
      const read = vi.fn()
      const r = await loadRepoSave(`?save=${id}`, read)
      expect(r?.data).toBeNull()
      expect(r?.error).toContain('不正')
      expect(read).not.toHaveBeenCalled()
    }
  )

  it('無い・取得失敗・壊れている時は理由を持つ', async () => {
    const missing = await loadRepoSave('?save=x', () => Promise.reject({ status: 404 }))
    expect(missing?.error).toBe('再開点（x）がありません')
    const down = await loadRepoSave('?save=x', () => Promise.reject(new Error('boom')))
    expect(down?.error).toContain('boom')
    for (const text of ['{', 'null', '[]']) {
      const r = await loadRepoSave('?save=x', () => Promise.resolve(text))
      expect(r?.error).toContain('壊れています')
    }
  })

  it('読めたセーブは ?resume= と同じ検証・適用に乗る', async () => {
    const save = await loadRepoSave('?save=x', () =>
      Promise.resolve(
        JSON.stringify({
          rpg: {
            version: 1,
            party: [{ id: 'C001', hp: 3, mp: 0 }],
            items: {},
            equipment: {},
            gold: 0,
          },
        })
      )
    )
    const r = resumeFromRepoSave(save!, config)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(r.resolved.party[0].hp).toBe(3)
    const broken = await loadRepoSave('?save=x', () => Promise.resolve('{"rpg":{"version":99}}'))
    expect(resumeFromRepoSave(broken!, config).kind).toBe('error')
    const failed = resumeFromRepoSave({ id: 'x', data: null, error: '理由' }, config)
    expect(failed).toEqual({ kind: 'error', message: '理由' })
  })
})

const rpgText = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    rpg: {
      version: 1,
      party: [{ id: 'C001', hp: 3 }],
      items: {},
      equipment: {},
      gold: 0,
      ...extra,
    },
  })

describe('64 文字の ID', () => {
  it('64 文字までは取得する', async () => {
    const read = vi.fn(() => Promise.resolve(rpgText()))
    const r = await loadRepoSave(`?save=${'a'.repeat(64)}`, read)
    expect(r?.error).toBeUndefined()
    expect(read).toHaveBeenCalledWith('a'.repeat(64))
  })
})

describe('selectResume', () => {
  const saves = () => {
    const m = new SaveManager('repo-save-test')
    m.save(0, JSON.parse(rpgText({ gold: 1 })))
    return m
  }

  it('?save= と ?resume= の併用はリポの再開点を使う', async () => {
    const save = await loadRepoSave('?save=x&resume=0', () => Promise.resolve(rpgText({ gold: 2 })))
    const r = selectResume('?save=x&resume=0', save!, config, saves())
    expect(r.kind === 'ok' && r.resolved.gold).toBe(2)
    const slot = selectResume('?resume=0', undefined, config, saves())
    expect(slot.kind === 'ok' && slot.resolved.gold).toBe(1)
  })

  it('不正な ?save= は ?resume= に落ちない', async () => {
    const save = await loadRepoSave('?save=../x&resume=0', vi.fn())
    const r = selectResume('?save=../x&resume=0', save!, config, saves())
    expect(r.kind).toBe('error')
  })

  it('戦闘中のセーブは battle が残る', async () => {
    const save = await loadRepoSave('?save=x', () =>
      Promise.resolve(rpgText({ battle: { enemies: [{ id: 'slime', hp: 4 }] } }))
    )
    const r = selectResume('?save=x', save!, config, saves())
    expect(r.kind === 'ok' && r.resolved.battle?.enemies[0]).toMatchObject({ id: 'slime', hp: 4 })
  })
})
