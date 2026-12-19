/** Fixed-capacity zero-allocation object pool. */
export class ObjectPool<T> {
  readonly items: T[];
  private cursor = 0;
  get nextSlot(): number { return this.cursor; }

  constructor(capacity: number, factory: (index: number) => T) {
    const size = Math.max(0, Math.floor(capacity));
    this.items = new Array<T>(size);
    for (let i = 0; i < size; i++) {
      this.items[i] = factory(i);
    }
  }

  /** Acquire an inactive item, activate it, and return it (or null if full). */
  acquire(isActive: (item: T) => boolean, activate: (item: T) => void): T | null {
    const len = this.items.length;
    if (len === 0) return null;

    for (let offset = 0; offset < len; offset++) {
      const idx = (this.cursor + offset) % len;
      const item = this.items[idx];
      if (!isActive(item)) {
        this.cursor = (idx + 1) % len;
        activate(item);
        return item;
      }
    }
    return null;
  }

  /** Iterate over all currently active items. */
  forEachActive(isActive: (item: T) => boolean, fn: (item: T, index: number) => void): void {
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      const item = this.items[i];
      if (isActive(item)) {
        fn(item, i);
      }
    }
  }

  /** Count how many items are currently active. */
  countActive(isActive: (item: T) => boolean): number {
    let count = 0;
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      if (isActive(this.items[i])) {
        count++;
      }
    }
    return count;
  }

  /** Deactivate every item in the pool and reset allocation cursor. */
  resetAll(deactivate: (item: T) => void): void {
    const len = this.items.length;
    for (let i = 0; i < len; i++) {
      deactivate(this.items[i]);
    }
    this.cursor = 0;
  }
}
