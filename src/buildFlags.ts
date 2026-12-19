// esbuild supplies these constants. Unbundled consumers use the release defaults.
declare const __WX_COHESION__: boolean;
export const COHESION = typeof __WX_COHESION__ !== 'undefined' && __WX_COHESION__;
declare const __WX_SOCIAL__: boolean;
export const WX_SOCIAL = typeof __WX_SOCIAL__ !== 'undefined' && __WX_SOCIAL__;
declare const __WX_SIEGE__: boolean;
export const WX_SIEGE = typeof __WX_SIEGE__ !== 'undefined' && __WX_SIEGE__;
declare const __WX_TRIAL__: boolean;
export const WX_TRIAL = typeof __WX_TRIAL__ !== 'undefined' && __WX_TRIAL__;

export const ISOLATED_STORAGE = COHESION || WX_TRIAL;
