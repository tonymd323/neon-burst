// Lobby-only UI model: all the episode rules and unlock checks stay in the
// original WxCanvasHud / game engine. Geometry is in 400-wide logical units.
export type LobbyMusicState='muted'|'off'|'idle'|'starting'|'playing'|'paused'|'blocked'|'unavailable';
export type LobbySoundAction='activate'|'music-switch'|'master-switch'|'show-unavailable'|'keep';
export function lobbySound(state:LobbyMusicState|undefined,muted:boolean,bgmMuted:boolean=false) {
 const actual=muted?'muted':state??(bgmMuted?'off':'playing');
 switch(actual){
  case 'muted': return {label:'静音',action:'master-switch',tone:'#ffabbf'} as const;
  case 'off': return {label:'仅音效',action:'music-switch',tone:'#b7d8ee'} as const;
  case 'idle': case 'blocked': case 'paused':
   return {label:'点开声',action:'activate',tone:'#e3efba'} as const;
  case 'starting': return {label:'开声中',action:'keep',tone:'#e3efba'} as const;
  case 'unavailable': return {label:'无声',action:'show-unavailable',tone:'#ffabbf'} as const;
  case 'playing': return {label:'声音开',action:'master-switch',tone:'#aaf6ee'} as const;
 }
}

export function lobbyTierHint(t:number) {
 if(t>1)return '通关危机 '+['','I','II','III','IV'][Math.min(4,t-1)]+' 后开放';
 return '危机阶梯 · 第 15 波后可继续无尽';
}
