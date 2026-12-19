// Only protocol rules and the engine advance this stream. A read-only query
// from a guide, renderer or HUD must not change the player's next reward.
type Stream = { rng: number };

export function protocolRoll(p: Stream): number {
  p.rng = (Math.imul(1664525, p.rng) + 1013904223) >>> 0;
  return p.rng / 4294967296;
}

export function sampleProtocol<T>(p: Stream, items: readonly T[], count: number): T[] {
  const pool = items.slice();
  const picks: T[] = [];
  while (pool.length && picks.length < count) {
    picks.push(pool.splice(Math.floor(protocolRoll(p) * pool.length), 1)[0]!);
  }
  return picks;
}
