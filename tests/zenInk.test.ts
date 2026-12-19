import {describe,expect,it} from 'vitest';
import { LAUNCH_Y } from '../src/game/types';
import {ZenInk} from '../src/render/zenInk';

function sample(id:number, x:number, y:number, more:{phantom?:boolean;bounced?:boolean;trail?:Array<[number,number]>}={}) {
 const path=more.trail??[[x,y]];
 return {id,x,y,active:true,isPhantom:!!more.phantom,wallBounced:!!more.bounced,radius:5,trailCount:path.length,
  trailX:Float32Array.from(path.map(p=>p[0])),trailY:Float32Array.from(path.map(p=>p[1]))};
}
describe('禅意的落墨挂在实际球路，而非瞄准预测',()=>{
 it('does not create ink until a shot and remembers the actual lead and pickup',()=>{
  const art=new ZenInk();art.sample([sample(1,200,540)]);expect(art.marks).toEqual([]);
  art.start(200,84);
  art.sample([sample(2,12,70),sample(1,205,556)]);
  art.sample([sample(1,213,496)]);
  art.impact({type:'pickup_ball',x:226,y:455,amount:2},[sample(1,225,457)]);
  const ended=art.marks[0]!;
  expect(ended.points[0]).toEqual({x:200,y:LAUNCH_Y});
  expect(ended.points).toContainEqual({x:225,y:457});
  expect(ended.contact).toEqual({x:225,y:457});
  expect(ended.fold).toBe(false);
  art.sample([sample(1,389,200)]);
  expect(ended.points.at(-1)).toEqual({x:225,y:457});
 });
 it('observes a real side-wall fold in a substep but does not guess through a portal jump',()=>{
  const art=new ZenInk();art.start(260,84);
  art.sample([sample(1,370,520)]);
  art.sample([sample(1,384,499,{trail:[[384,499],[395,510],[370,520]]})]);
  expect(art.marks[0]?.fold).toBe(true);
  art.sample([sample(1,179,465,{trail:[[179,465],[384,499]]})]);
  expect(art.marks[0]?.points.at(-1)).toMatchObject({x:179,y:465,gap:true});
 });
 it('uses the engine side-bounce flag to recover a fold between rendered samples',()=>{
  const setup=(bounced:boolean)=>{
   const art=new ZenInk();art.start(260,84);
   art.sample([sample(1,360,460)]);
   art.sample([sample(1,381,419,{bounced,trail:[[381,419],[389,432],[360,460]]})]);
   return art.marks[0];
  };
  expect(setup(true)?.points.some(p=>p.fold)).toBe(true);
  expect(setup(false)?.points.some(p=>p.fold)).toBe(false);
 });
 it('keeps only three visible strokes, ignores phantom balls and resets on new run',()=>{
  const art=new ZenInk();
  for(let i=0;i<6;i++){
   art.start(180+i,315);
   art.sample([sample(0,5,580,{phantom:true}),sample(11,183+i,574)]);
   art.sample([sample(11,190+i,545)]);
   art.settle();
  }
  expect(art.marks.length).toBe(3);
  expect(art.marks.every(s=>!s.fold&&s.lead===11)).toBe(true);
  art.reset();expect(art.marks).toEqual([]);
 });
 it('keeps an in-memory sheet of bounded real strokes without adding live clutter',()=>{
  const art=new ZenInk();
  for(let i=0;i<29;i++){
   art.start(180+i,84);
   art.sample([sample(11,198+i,556)]);
   art.sample([sample(11,214+i,509)]);
   art.settle();
  }
  expect(art.marks).toHaveLength(3);
  expect(art.sheetSize).toEqual({count:24,truncated:true});
  art.start(150,174);art.settle();
  expect(art.sheetSize).toEqual({count:24,truncated:true}); // no invented stroke
  art.reset();
  expect(art.sheetSize).toEqual({count:0,truncated:false});
 });
});
