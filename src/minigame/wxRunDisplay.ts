import type { GameSnapshot } from '../game/types';

/** Clockwise from straight up. The shot still uses the unrounded ray. */
export function aimBearing(angle:number):string {
  const degrees=Math.round((angle+Math.PI/2)*180/Math.PI);
  if (!degrees) return '正上 0°';
  return (degrees<0?'左偏 ':'右偏 ')+Math.abs(degrees)+'°';
}

type WaveRead = Pick<GameSnapshot,'wave'|'mode'|'phase'|'protocol'|'victoryAchieved'|'endlessAbyss'>;

/** The original engine materializes wave 16 before offering a continue-or-end
 * choice. Only this screen text needs the last defeated wave. Rank, replay,
 * progression and checkpoint fields keep their original value. */
export function visibleWave(s:WaveRead):number {
  if(s.mode==='roguelite'&&!s.protocol&&s.wave===16&&s.victoryAchieved&&!s.endlessAbyss&&
     (s.phase==='VICTORY_PROMPT'||s.phase==='GAME_OVER'))return 15;
  return s.wave;
}
