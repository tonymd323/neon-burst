import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { castAimRay } from '../src/game/physics';
import { BOARD_WIDTH, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y, LAUNCH_Y, type Tile } from '../src/game/types';
import { freestyleCue, sideWall, teachingTarget, wallLesson } from '../src/minigame/firstRun';

function opener() {
  const game=new GameEngine();
  game.startGame('roguelite',{promptStarter:true});
  game.selectStarterCore('thunder_core');
  return game;
}
const tile=(kind:Tile['kind'],col:number,row:number):Tile=>({
  id:row*8+col+1, kind,col,row,widthCells:1,heightCells:1,hp:10,maxHp:10,value:1,
  hue:200,hitFlash:0,squash:0,triggeredThisTurn:false,
});
const at=(col:number,row:number)=>({
  x:GRID_OFFSET_X+(col+.5)*CELL_SIZE,y:GRID_OFFSET_Y+(row+.5)*CELL_SIZE,
});

describe('A first shot worth trying, never an imposed solution',()=>{
  it('suggests the visible prism, not the first flat brick or an obstructed prism',()=>{
    const s=opener().getSnapshot();
    const tiles=[tile('square',0,3),tile('splitter',3,3),tile('square',3,1)];
    const target=teachingTarget(s,tiles);
    expect(target).toMatchObject({...at(3,1),split:at(3,3)});
    expect(teachingTarget(s,[...tiles,tile('square',3,4)])?.split).toBeUndefined();
    expect(teachingTarget({...s,wave:2},tiles)).toMatchObject(at(0,3));
  });

  it('favours wide glancing shots only on exposed sloped faces',()=>{
    const s=opener().getSnapshot();
    const plain=tile('square',3,4);
    expect(teachingTarget(s,[plain,tile('tri_tl',7,2)])).toMatchObject({...at(7,2),glance:true});
    expect(teachingTarget(s,[plain,tile('tri_bl',7,2)])?.glance).not.toBe(true);
    expect(teachingTarget(s,[tile('square',0,2),tile('tri_tl',3,4)])?.glance).not.toBe(true);
  });

  it('honours the chosen lane and stops at the first real obstruction',()=>{
    const p=at(3,1), origin={x:p.x,y:LAUNCH_Y};
    const aim=(tiles:Tile[])=>castAimRay(origin.x,origin.y,p.x,p.y,tiles,1000);
    const tiles=[tile('add_ball',3,3),tile('square',3,1)];
    expect(freestyleCue(origin,aim(tiles),tiles)).toContain('加球');
    tiles.push(tile('square',3,4));
    expect(freestyleCue(origin,aim(tiles),tiles)).toBe('角度由你定');
    expect(freestyleCue(origin,{valid:false,points:[],angle:0},tiles)).toBe('');
  });

  it('picking the wall perk teaches a real bank, including when the other side was chosen',()=>{
    const s=opener().getSnapshot(), tiles=[tile('square',3,2)];
    s.wave=3;
    expect(wallLesson(s)).toBe(false);
    s.perks={...s.perks,wall_ricochet_trigger:1};
    expect(wallLesson(s)).toBe(true);
    const target=teachingTarget(s,tiles);
    expect(target?.bounce).toBeTruthy();
    const {x,y}=target!.bounce!;
    const preview=castAimRay(s.launchX,LAUNCH_Y,x,y,tiles,1000);
    expect(sideWall(preview)).toBe(true);
    expect(preview.points[2]).toBeTruthy();
    const other=castAimRay(s.launchX,LAUNCH_Y,BOARD_WIDTH-x,y,tiles,1000);
    expect(sideWall(other)).toBe(true);
    expect(teachingTarget(s,[])).toBeNull();
    expect(wallLesson({...s,wave:4})).toBe(false);
  });

  it('does not move the board, spend a ball or touch the run checkpoint',()=>{
    const game=opener(), s=game.getSnapshot(), before=game.saveCheckpoint();
    const target=teachingTarget(s,game.board.tiles);
    expect(teachingTarget(s,game.board.tiles)).toEqual(target);
    expect(game.saveCheckpoint()).toEqual(before);
    expect(game.getSnapshot().phase).toBe('AIMING');
  });
});
