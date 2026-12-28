import { describe, expect, it, vi } from 'vitest'
import { loadRepoSave, repoSavePath } from './repoSave'
import { resumeFromRepoSave } from './fieldResume'

const config = {
  party: [{ id: 'C001', name: 'a', hp: 10, maxHp: 10, mp: 0, maxMp: 0, atk: 1, def: 1, agi: 1 }],
  items: [],
  flags: {},
  monsters: {},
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

  it.each(['', '../x', 'a/b', 'a%2Fb', 'a.save', 'a b', 'a'.repeat(65)])(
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
