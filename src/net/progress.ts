import type { GameEngine } from '../game/engine';
import type { MetaState } from '../game/types';
import { getActiveStorageSeasonId } from '../game/season';
import { mergeProgress, readLocal, sameSave, writeLocal } from '../game/progress';
import { createDefaultMetaState, normalizeMetaState } from '../game/meta';
import type { AccountClient, ProgressResult } from './api';

type Checkpoint = { revision: number; state: MetaState };
type ProgressApi = Pick<AccountClient, 'getUser' | 'syncProgress'>;

function checkpoint(id: string): Checkpoint | undefined {
  try {
    const saved = JSON.parse(readLocal('neon_burst_checkpoint:' + id) ?? 'null');
    if (saved?.state && Number.isSafeInteger(saved.revision)) {
      return { revision: saved.revision, state: normalizeMetaState(saved.state) };
    }
  } catch { /* A corrupt cache must not stop a clean download. */ }
}

// One queue per login. Each write compares against the last acknowledged
// revision, so an idle device cannot overwrite newer purchases or unlocks.
export class ProgressSync {
  private generation = 0;
  private running?: Promise<void>;
  private pending = false;
  private timer?: ReturnType<typeof setTimeout>;
  private retryDelay = 3000;
  private base?: Checkpoint;
  private owner?: string;

  constructor(private engine: GameEngine, private api: ProgressApi,
    private notify: (state: 'pending' | 'saved' | 'offline') => void) {
    this.engine.onProgressChange = () => this.schedule();
  }

  bind(): void {
    this.generation++;
    this.owner = this.api.getUser()?.id;
    this.base = this.owner ? checkpoint(this.owner) : undefined;
    clearTimeout(this.timer);
    this.pending = false;
    this.running = undefined;
    this.retryDelay = 3000;
    this.engine.useAccount(this.owner ?? null);
  }

  private schedule(delay = 250): void {
    if (!this.owner) return;
    this.pending = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  flush(): Promise<void> {
    if (!this.owner || this.api.getUser()?.id !== this.owner) return Promise.resolve();
    this.pending = true;
    clearTimeout(this.timer);
    if (this.running) return this.running;
    const id = this.owner, gen = this.generation;
    const current = () => this.generation === gen && this.api.getUser()?.id === id;
    this.notify('pending');
    this.running = (async () => {
      while (this.pending && current()) {
        this.pending = false;
        await this.reconcile(id, current);
      }
      if (current()) {
        this.retryDelay = 3000;
        this.notify('saved');
      }
    })().catch(() => {
      if (!current()) return;
      this.notify('offline');
      this.schedule(this.retryDelay);
      this.retryDelay = Math.min(90000, this.retryDelay * 2);
    }).finally(() => {
      if (gen === this.generation) this.running = undefined;
    });
    return this.running;
  }

  private async reconcile(id: string, current: () => boolean): Promise<void> {
    const season = getActiveStorageSeasonId();
    let original = this.engine.getMetaState();
    let local = original;
    let base = this.base && normalizeMetaState(this.base.state);
    const tier = this.engine.getSnapshot().unlockedTier;
    // A known revision can go straight to the conditional write. A conflict
    // returns the current snapshot, which we reconcile before trying again.
    let result: ProgressResult = base && !sameSave(local, base)
      ? await this.api.syncProgress(tier, this.base!.revision, local)
      : await this.api.syncProgress(tier);

    for (let i = 0; i < 4 && current(); i++) {
      if (getActiveStorageSeasonId() !== season) throw new Error('赛季已更新');
      this.engine.setUnlockedTier(result.unlockedTier);
      if (result.state !== null && (!result.state?.heroLevels || !result.state?.equipLevels ||
          !result.state?.paragon || !Number.isFinite(result.state?.inkCoins))) throw new Error('云存档不完整');
      const remote = result.state && normalizeMetaState(result.state);
      if (result.revision > 0 && !remote) throw new Error('云存档缺失');
      if (result.saved && !sameSave(remote, local)) throw new Error('云存档写入未确认');
      // Read the latest local state after the network round trip. Preserve all
      // taps made while the request was in flight, including two rapid purchases.
      const latest = this.engine.getMetaState();
      const resolved = remote ? result.saved ? remote : mergeProgress(local, remote, base) : local;
      const next = sameSave(latest, original) ? resolved : mergeProgress(latest, resolved, original);
      if (remote && !sameSave(next, latest)) {
        const phase = this.engine.getSnapshot().phase;
        if (phase !== 'MENU' && phase !== 'GAME_OVER') throw new Error('本局结束后合并存档');
      }
      if (remote && (!sameSave(next, latest) || !this.base)) this.engine.restoreProgress(next);
      if (sameSave(next, remote ?? createDefaultMetaState()) || result.saved) {
        // The engine mutates its inventory in place. Never alias that object
        // with the checkpoint used to detect spending and local changes.
        this.base = { revision: result.revision, state: remote ? normalizeMetaState(remote) : createDefaultMetaState() };
        writeLocal('neon_burst_checkpoint:' + id, JSON.stringify(this.base));
        if (!sameSave(next, this.base.state)) this.pending = true;
        return;
      }
      base = remote ?? createDefaultMetaState();
      original = next;
      local = next;
      result = await this.api.syncProgress(this.engine.getSnapshot().unlockedTier, result.revision, next);
    }
    if (current()) throw new Error('稍后重新合并存档');
  }
}
