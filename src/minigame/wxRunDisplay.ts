import type { GameSnapshot } from '../game/types';

type WaveRead = Pick<GameSnapshot,'wave'|'mode'|'phase'|'protocol'|'victoryAchieved'|'endlessAbyss'>;

/** The original engine materializes wave 16 before offering a continue-or-end
 * choice. Only this screen text needs the last defeated wave. Rank, replay,
 * progression and checkpoint fields keep their original value. */
export function visibleWave(s:WaveRead):number {
  if(s.mode==='roguelite'&&!s.protocol&&s.wave===16&&s.victoryAchieved&&!s.endlessAbyss&&
     (s.phase==='VICTORY_PROMPT'||s.phase==='GAME_OVER'))return 15;
  return s.wave;
}
