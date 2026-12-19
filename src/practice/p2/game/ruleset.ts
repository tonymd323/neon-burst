export const COMBAT_RULESET = 'fixed-step-v2' as const;
export const LEGACY_COMBAT_RULESET = 'legacy-v1.1.9' as const;
export type CombatRuleset = typeof COMBAT_RULESET | typeof LEGACY_COMBAT_RULESET;
