/**
 * RPG イベント実行エンジン (#197)
 *
 * EventCommand のキューを順に実行する。
 * DialogBox への委譲・NPC 移動・Wait を担当。
 * TopDownRenderer から呼ばれ、実行中は inputLocked = true を維持する。
 */
import type { ChoiceOption, Direction, EventCommand, FlagValue, PartyPosition } from '../types'
import type { DialogBox } from './DialogBox'
import type { BattleResult } from './loot'

export interface NpcMover {
  /** NPC を指定タイルへアニメ移動させる。完了したら resolve する Promise を返す */
  moveNpcTo(npcName: string, x: number, y: number, speed: number): Promise<void>
}

/**
 * 脚本制御の戦闘 (`[戦闘: id]`、#741) を使うためのホスト側の口。渡さない（または `startBattle` が無い）ときの `Battle` コマンドは警告して飛ばす。
 * `次=` の分岐に使う `findEvent` は、`[イベント <name>]` のコマンド列を返す（無ければ undefined）
 */
export interface EventBattleHost {
  /** `[戦闘 id]` の戦闘を始め、終わったら結果で解決する。始められなかった（宣言が無い・敵が組めない・すでに戦闘中）は null */
  startBattle(id: string): Promise<BattleResult | null>
  findEvent?(name: string): EventCommand[] | undefined
}

/**
 * 脚本の `[感情: 対象, 種類(, 持続=ms)]` (#946) を表示するためのホスト側の口。渡さないときの `Emotion` コマンドは読み飛ばして次へ進む。
 * 表示は見た目だけで、ランナーは待たない（呼んだらすぐ次のコマンドへ）。対象・種類の解決と未宣言の警告はホスト側の責務
 */
export interface EventEmotionHost {
  showEmotion(target: string, kind: string, durationMs?: number): void
}

/**
 * 脚本の `[場面移動: 場面ID @x,y 向き=]` (#1072) を実行するためのホスト側の口。渡さないときの `SceneMove` は警告して次へ進む。
 * 移動（暗転・読み込み・到着）が終わったら resolve する。ランナーはそれまでキューを止める
 */
export interface EventSceneHost {
  /** `onArrive` は移動先へ切り替えた直後（暗転が明ける前）に呼ぶ。移動しないときは呼ばない */
  moveScene(
    scene: string,
    x?: number,
    y?: number,
    direction?: Direction,
    onArrive?: () => void
  ): Promise<void>
}

/**
 * 脚本の `[仲間移動:]` `[仲間配置:]` `[仲間合流]` (#1269) を実行するためのホスト側の口。渡さないときは警告して次へ進む。
 * `finishParty` はイベントの終わりに呼び、出ている仲間を戻す（待つものが無ければ null）
 */
export interface EventPartyHost {
  moveParty(members: readonly PartyPosition[]): Promise<void>
  placeParty(members: readonly PartyPosition[]): void
  mergeParty(): Promise<void>
  finishParty(): Promise<void> | null
}

/**
 * 脚本の `[買い物: id, …]` (#1085) で店を開くためのホスト側の口。渡さないときの `Shop` は警告して次へ進む。
 * 店を閉じたら resolve する。ランナーはそれまでキューを止める
 */
export interface EventShopHost {
  openShop(items: readonly string[]): Promise<void>
}

/** 選択肢の 1 回分の表示 (#1069)。`onSelect` は受け付けなかったら false */
export interface EventChoiceRequest {
  options: ChoiceOption[]
  columns?: number | null
  locked: boolean[]
  cleared: boolean[]
  onSelect(jump: string): boolean
}

/**
 * 脚本の `[フラグ:]` `[条件:]` `[ジャンプ:]` `[選択]` (#1069) を実行するためのホスト側の口。渡さないときは警告して次へ進む。
 * `findEvent` は `[ジャンプ:]` と選択肢の行き先 `[イベント <name>]` のコマンド列（無ければ undefined）
 */
export interface EventBranchHost {
  checkFlag(name: string): boolean
  setFlag(name: string, value: FlagValue): void
  findEvent(name: string): EventCommand[] | undefined
  showChoice(request: EventChoiceRequest): void
  hideChoice(): void
}

/** 台詞も選択肢も挟まない `[ジャンプ:]` の連続の上限（回り続けるのを止める安全弁） */
export const MAX_JUMP_DEPTH = 32

/** `次=` の分岐の連鎖の上限（イベント → 戦闘 → 次のイベント → 戦闘 … が際限なく続くのを止める安全弁） */
export const MAX_BATTLE_BRANCH_DEPTH = 32

/** 先頭から続く `[フラグ:]` `[条件:]` `[仲間配置:]`（`[条件:]` の中も）に `[仲間配置:]` があるか */
function startsWithPartyPlace(commands: readonly EventCommand[]): boolean {
  for (const c of commands) {
    if (c.type === 'PartyPlace') return true
    if (c.type === 'Condition' && startsWithPartyPlace(c.commands)) return true
    if (c.type !== 'Flag' && c.type !== 'Condition') return false
  }
  return false
}

export class EventRunner {
  private queue: EventCommand[] = []
  private running = false
  private dialogBox: DialogBox
  private npcMover: NpcMover
  private onComplete: (() => void) | undefined
  private battleHost: EventBattleHost | undefined
  private emotionHost: EventEmotionHost | undefined
  private sceneHost: EventSceneHost | undefined
  private shopHost: EventShopHost | undefined
  private partyHost: EventPartyHost | undefined
  private branchHost: EventBranchHost | undefined
  /** 選択肢を出して待っている間 true（`advance` は何もしない） */
  private choosing = false
  private jumpDepth = 0
  /** `run` ごとに進める世代。戦闘の待ちの間に `destroy` / 次の `run` があったら、古い待ちの続きを捨てる */
  private generation = 0
  private branchDepth = 0

  constructor(
    dialogBox: DialogBox,
    npcMover: NpcMover,
    battleHost?: EventBattleHost,
    emotionHost?: EventEmotionHost,
    sceneHost?: EventSceneHost,
    shopHost?: EventShopHost,
    partyHost?: EventPartyHost,
    branchHost?: EventBranchHost
  ) {
    this.dialogBox = dialogBox
    this.npcMover = npcMover
    this.battleHost = battleHost
    this.emotionHost = emotionHost
    this.sceneHost = sceneHost
    this.shopHost = shopHost
    this.partyHost = partyHost
    this.branchHost = branchHost
  }

  get isRunning(): boolean {
    return this.running
  }

  /** イベントコマンド列を実行開始する */
  run(commands: EventCommand[], onComplete?: () => void): void {
    this.queue = [...commands]
    this.running = true
    this.onComplete = onComplete
    this.generation++
    this.branchDepth = 0
    this.jumpDepth = 0
    this.closeChoice()
    this.step()
  }

  /** 現在の Dialog を送る（Enter/タップ時に呼ぶ）。表示中なら全文表示 → 続きのページがあれば次のページ → 済なら次のコマンド */
  advance(): void {
    if (!this.running || this.choosing) return
    if (this.dialogBox.isTyping()) {
      this.dialogBox.skipTypewriter()
    } else if (this.dialogBox.nextPage()) {
      // FF 風の窓の改ページ (#840): 続きのページがあれば次のページへ（Dialog は次のコマンドへ進めない）
    } else if (this.dialogBox.isShowing) {
      this.dialogBox.hide()
      this.step()
    }
  }

  private step(): void {
    const cmd = this.queue.shift()
    if (!cmd) {
      this.finish()
      return
    }

    if (cmd.type === 'PartyMove' || cmd.type === 'PartyPlace' || cmd.type === 'PartyMerge') {
      this.runParty(cmd)
      return
    }

    if (cmd.type === 'NpcMove') {
      // 世代ガード（Battle / SceneMove と同じ）: destroy / 次の run を跨いだ古い解決で
      // 新しいキューの step() を進めてしまわないようにする
      const gen = this.generation
      this.npcMover.moveNpcTo(cmd.npc, cmd.x, cmd.y, cmd.speed ?? 3).then(() => {
        if (gen === this.generation && this.running) this.step()
      })
      return
    }

    if (cmd.type === 'Wait') {
      const gen = this.generation
      setTimeout(() => {
        if (gen === this.generation && this.running) this.step()
      }, cmd.ms)
      return
    }

    if (cmd.type === 'Flag' || cmd.type === 'Condition' || cmd.type === 'Jump') {
      this.runBranch(cmd)
      return
    }

    if (cmd.type === 'Choice') {
      this.runChoice(cmd)
      return
    }

    if (cmd.type === 'Dialog') {
      this.jumpDepth = 0
      this.branchDepth = 0
      const name = cmd.character ?? ''
      const text = cmd.text.join('\n')
      this.dialogBox.show(name, text, undefined)
      // advance() 呼び出し待ち（step は advance() で続く）
      return
    }

    if (cmd.type === 'Narration') {
      this.jumpDepth = 0
      this.branchDepth = 0
      const text = cmd.text.join('\n')
      this.dialogBox.show('', text, undefined)
      // advance() 呼び出し待ち（step は advance() で続く）
      return
    }

    if (cmd.type === 'Battle') {
      this.runBattle(cmd.id)
      return
    }

    if (cmd.type === 'Emotion') {
      // 口が無ければ読み飛ばし。あっても表示するだけで待たない。ホストの例外で実行を止めない
      try {
        this.emotionHost?.showEmotion(cmd.target, cmd.kind, cmd.duration_ms ?? undefined)
      } catch (e) {
        console.warn('[EventRunner] 感情の表示で例外', e)
      }
      this.step()
      return
    }

    if (cmd.type === 'SceneMove') {
      this.runSceneMove(cmd)
      return
    }

    if (cmd.type === 'Shop') {
      this.runShop(cmd.items)
      return
    }

    // 未知のコマンドはスキップ
    this.step()
  }

  private runBranch(cmd: Extract<EventCommand, { type: 'Flag' | 'Condition' | 'Jump' }>): void {
    const host = this.branchHost
    if (!host) {
      console.warn(`[EventRunner] ${cmd.type} を実行できない（ホストが分岐に対応していない）`)
    } else if (cmd.type === 'Flag') {
      host.setFlag(cmd.name, cmd.value)
    } else if (cmd.type === 'Condition') {
      // ここに来たときのフラグで判定する（直前の `[フラグ:]`・戦闘の結果が効く）
      if (host.checkFlag(cmd.flag)) this.queue.unshift(...cmd.commands)
    } else {
      this.jumpTo(cmd.target)
    }
    this.step()
  }

  /** 現在のイベントの残りを捨てて `[イベント name]` へ移る。無ければ警告して残りを続ける */
  private jumpTo(name: string): void {
    const commands = this.branchHost?.findEvent(name)
    if (!commands) {
      console.warn(`[EventRunner] 行き先の [イベント ${name}] が無い（残りを続ける）`)
    } else if (this.jumpDepth >= MAX_JUMP_DEPTH) {
      console.warn(
        `[EventRunner] 台詞も選択肢も無いジャンプが ${MAX_JUMP_DEPTH} 回続いた（[イベント ${name}] の手前で止める）`
      )
      this.queue = []
    } else {
      this.jumpDepth++
      this.queue = [...commands]
    }
  }

  private runChoice(cmd: Extract<EventCommand, { type: 'Choice' }>): void {
    const host = this.branchHost
    if (!host) {
      console.warn('[EventRunner] 選択肢を出せない（ホストが分岐に対応していない）')
      this.step()
      return
    }
    const locked = cmd.options.map((o) => !!o.condition && !host.checkFlag(o.condition))
    if (locked.every(Boolean)) {
      // 何も選べず操作が戻らなくなるので出さない
      console.warn('[EventRunner] 選べる選択肢が無い（飛ばす）')
      this.step()
      return
    }
    this.jumpDepth = 0
    this.branchDepth = 0
    this.choosing = true
    const gen = this.generation
    host.showChoice({
      options: cmd.options,
      columns: cmd.columns,
      locked,
      cleared: cmd.options.map((o) => !!o.cleared && host.checkFlag(o.cleared)),
      onSelect: (jump) => {
        if (gen !== this.generation || !this.running || !this.choosing) return false
        this.closeChoice()
        this.jumpTo(jump)
        this.step()
        return true
      },
    })
  }

  private closeChoice(): void {
    if (!this.choosing) return
    this.choosing = false
    this.branchHost?.hideChoice()
  }

  /** キューが尽きた。出ている仲間がいれば戻り切るまで実行中のままにする (#1269) */
  private finish(): void {
    const complete = (): void => {
      this.running = false
      const cb = this.onComplete
      this.onComplete = undefined
      cb?.()
    }
    const back = this.partyHost?.finishParty()
    if (!back) {
      complete()
      return
    }
    this.waitFor(back, '仲間の合流', complete)
  }

  /** 非同期の命令を待ってから `next`。その間に `destroy` / 次の `run` があれば捨てる */
  private waitFor(p: Promise<void>, label: string, next: () => void): void {
    const gen = this.generation
    const resume = (): void => {
      if (gen === this.generation && this.running) next()
    }
    p.then(resume, (e: unknown) => {
      console.warn(`[EventRunner] ${label}で例外`, e)
      resume()
    })
  }

  private runParty(
    cmd: Extract<EventCommand, { type: 'PartyMove' | 'PartyPlace' | 'PartyMerge' }>
  ): void {
    const host = this.partyHost
    if (!host) {
      console.warn('[EventRunner] 仲間の命令を実行できない（ホストが仲間に対応していない）')
      this.step()
      return
    }
    if (cmd.type === 'PartyPlace') {
      host.placeParty(cmd.members)
      this.step()
      return
    }
    const p = cmd.type === 'PartyMove' ? host.moveParty(cmd.members) : host.mergeParty()
    this.waitFor(p, '仲間の移動', () => this.step())
  }

  /** `[場面移動:]` の直後に続く `[仲間配置:]` は、暗転が明ける前に置く (#1269) */
  /**
   * `[場面移動:]` の直後に続く `[フラグ:]` `[条件:]` `[仲間配置:]` を先に処理する (#1269 / #1069)。
   * `place` が false（移らなかった）なら配置だけを捨てる。処理した命令はキューから除くので二重には効かない
   */
  private placeAhead(place: boolean): void {
    for (;;) {
      const cmd = this.queue[0]
      if (cmd?.type === 'PartyPlace') {
        this.queue.shift()
        if (place) this.partyHost?.placeParty(cmd.members)
      } else if (cmd?.type === 'Flag' && this.branchHost) {
        this.queue.shift()
        this.branchHost.setFlag(cmd.name, cmd.value)
      } else if (cmd?.type === 'Condition' && this.branchHost) {
        this.queue.shift()
        if (this.branchHost.checkFlag(cmd.flag)) this.queue.unshift(...cmd.commands)
      } else {
        return
      }
    }
  }

  /** `[場面移動:]` (#1072)。移動が終わるまでキューを止める。ホストが無い・例外は警告して次へ進む */
  private runSceneMove(cmd: Extract<EventCommand, { type: 'SceneMove' }>): void {
    const host = this.sceneHost
    if (!host) {
      console.warn(
        `[EventRunner] 場面移動 '${cmd.scene}' をできない（ホストが場面移動に対応していない）`
      )
      this.step()
      return
    }
    const gen = this.generation
    // 直後の [仲間配置:] は移った先の座標。着かなかった（中止・移動しない）ときは元の場面に置かず捨てる
    const placing = startsWithPartyPlace(this.queue)
    let arrived = false
    const moved = placing
      ? host.moveScene(cmd.scene, cmd.x, cmd.y, cmd.direction, () => {
          if (gen !== this.generation || !this.running) return
          arrived = true
          this.placeAhead(true)
        })
      : host.moveScene(cmd.scene, cmd.x, cmd.y, cmd.direction)
    const next = (): void => {
      if (gen !== this.generation || !this.running) return
      if (placing && !arrived) this.placeAhead(false)
      this.step()
    }
    moved.then(next, (e: unknown) => {
      console.warn(`[EventRunner] 場面移動 '${cmd.scene}' で例外`, e)
      next()
    })
  }

  /** `[買い物:]` (#1085)。店を閉じるまでキューを止める。ホストが無い・例外は警告して次へ進む */
  private runShop(items: readonly string[]): void {
    const host = this.shopHost
    if (!host) {
      console.warn('[EventRunner] 買い物をできない（ホストが店に対応していない）')
      this.step()
      return
    }
    const gen = this.generation
    const next = (): void => {
      if (gen === this.generation && this.running) this.step()
    }
    host.openShop(items).then(next, (e: unknown) => {
      console.warn('[EventRunner] 買い物で例外', e)
      next()
    })
  }

  /**
   * `[戦闘: id]` (#741)。戦闘が終わるまでキューを止め、結果の `次=` があればそのイベントへ分岐する
   * （現在のイベントの残りは捨てる。負けイベントの後に勝った前提の台詞が続かないように）。無ければ残りを続ける。
   * 始められなかった（null）・ホストが無いときは警告して次へ進む
   */
  private runBattle(id: string): void {
    const host = this.battleHost
    if (!host) {
      console.warn(`[EventRunner] 戦闘 '${id}' を始められない（ホストが戦闘に対応していない）`)
      this.step()
      return
    }
    const gen = this.generation
    host.startBattle(id).then(
      (result) => {
        if (gen !== this.generation || !this.running) return
        const next = result?.script?.next
        if (next !== undefined && next !== '') {
          const commands = host.findEvent?.(next)
          if (!commands) {
            console.warn(`[EventRunner] 戦闘 '${id}' の次=${next} のイベントが無い（残りを続ける）`)
          } else if (this.branchDepth >= MAX_BATTLE_BRANCH_DEPTH) {
            console.warn(
              `[EventRunner] 次=${next} の分岐が ${MAX_BATTLE_BRANCH_DEPTH} 回を超えた（止める）`
            )
            this.queue = []
          } else {
            this.branchDepth++
            this.queue = [...commands]
          }
        }
        this.step()
      },
      (e: unknown) => {
        console.warn(`[EventRunner] 戦闘 '${id}' で例外`, e)
        if (gen === this.generation && this.running) this.step()
      }
    )
  }

  destroy(): void {
    this.queue = []
    this.running = false
    this.onComplete = undefined
    this.generation++
    this.closeChoice()
  }
}
