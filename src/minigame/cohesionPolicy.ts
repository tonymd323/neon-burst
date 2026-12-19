declare const __WX_COHESION__: boolean;
export const COHESION = typeof __WX_COHESION__ !== 'undefined' && __WX_COHESION__;
export const PREVIEW_KEY = 'nb_cohesion_preview_v1:';
export const LEGACY_PRACTICE = 'nb_private_fixed-step-v2:';
const removed='NB_PREVIEW_DELETED:1';
// A locked-mode invitation is a disposable visit, even within the private
// preview namespace. Stored settings can be read but nothing is committed.
let temporary: Map<string,string> | null = null;
export function privateSampleActive(): boolean { return temporary!==null; }
export function beginPrivateSample(): boolean {
 if(!COHESION||temporary)return false;
 temporary=new Map();
 return true;
}
export function endPrivateSample(): void {temporary=null;}


const original=new Set([
 'neon_burst_meta_v2','neon_burst_splat_meta_v1','neon_burst_splat_meta_v1:protocol','neon_burst_muted','neon_burst_season_id','neon_burst_imported_v2',
 'neon_burst_best_score','neon_burst_best_roguelite','neon_burst_best_zen','neon_burst_unlocked_tier',
 'neon_wx_bgm_muted','neon_wx_reduce_flashes','neon_wx_reduced_fx','nb_wx_protocol_tutorial_v1','nb_wx_protocol_loadout_1',
 'neon_burst_wx_local_rank_v1','neon_burst_wx_checkpoint_v1','neon_burst_wx_frames_v1','neon_burst_wx_career_v1',
]);
/** Read-through is intentionally restricted to gameplay receipts already
 * used by the original, no account identifiers or profile/remote/cloud keys. */
export function isOldGameplayKey(key:string) {
  return original.has(key) || /^neon_burst_(?:(?:splat_)?meta(?:_v[0-9]+)?(?::(?:guest|protocol)){0,2}|s[0-9]+_(?:best_score|best_zen|best_roguelite|unlocked_tier)(?::guest)?|wx_weekly_[a-z0-9_:.-]+)$/.test(key) ||
    /^nb_private_fixed-step-v2:neon_burst_wx_(?:chronicle_v1|remix_v1:(?:zen|crisis|protocol)|weekly_shot_best_v1:fixed-step-v2:[0-9]{4}-[0-9]{2}-[0-9]{2}:[a-z-]+:v[0-9]+)$/.test(key);
}
// Unsupported historical numeric values can be read through without
// mutating the real save. Keep enough integer headroom for actual gains.
const privateMeta=/^neon_burst_(?:splat_)?meta(?:_v[0-9]+)?(?::guest)?$/;
const maxSafeInk=Number.MAX_SAFE_INTEGER-1_000_000_000;
function safeRead(key:string,value:unknown):unknown {
 if(!privateMeta.test(key)||typeof value!=='string'||value.length>160_000)return value;
 try {
  const data=JSON.parse(value);
  if(data && typeof data==='object' && !Array.isArray(data) && 'inkCoins' in data &&
    (!Number.isSafeInteger(data.inkCoins)||data.inkCoins<0||data.inkCoins>maxSafeInk)){
   return JSON.stringify({...data,inkCoins:120});
  }
 }catch{/* Engine's ordinary bad-state fallback remains responsible. */}
 return value;
}

export function previewStore(read:(key:string)=>unknown,write:(key:string,text:string)=>void) {
  return {
    getStorageSync(key:string) {
      const temp=temporary?.get(key);
      if (temp!==undefined) return temp===removed?'':safeRead(key,temp);
      const own=read(PREVIEW_KEY+key);
      if (own===removed) return '';
      return safeRead(key,own!=='' && own!==undefined && own!==null ? own : isOldGameplayKey(key)?read(key):'');
    },
    setStorageSync(key:string,v:string) {
      const raw=String(v)||removed;
      if(temporary){temporary.set(key,raw);return;}
      write(PREVIEW_KEY+key,raw);
      if(read(PREVIEW_KEY+key)!==raw)throw new Error('Preview save unavailable');
    },
    removeStorageSync(key:string) {
      // Hide the old value on a deliberate preview reset, but don't delete it.
      if(temporary){temporary.set(key,removed);return;}
      write(PREVIEW_KEY+key,removed);
      if(read(PREVIEW_KEY+key)!==removed)throw new Error('Preview save unavailable');
    },
  };
}
