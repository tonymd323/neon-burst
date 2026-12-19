import {describe,expect,it,vi} from 'vitest';
import {GuestPress} from '../src/minigame/wxGuestPress';
const f={identifier:1,clientX:100,clientY:120};
describe('render feedback without changing release action',()=>{
 it('shows a stable point on down and acts exactly once on a valid release',()=>{
  const hit=new GuestPress(),tap=vi.fn(()=>true),source={buttonAt:()=> 'page:a',tap};
  expect(hit.begin(source,f)).toBe(true);
  expect(hit.feedbackPoint).toEqual({x:100,y:120});
  expect(tap).not.toHaveBeenCalled();
  hit.release([f]);hit.release([f]);
  expect(tap).toHaveBeenCalledTimes(1);
  expect(hit.feedbackPoint).toBeNull();
 });
 it('does not highlight or act on a new panel under the same finger',()=>{
  const hit=new GuestPress(),tap=vi.fn(()=>true);
  let current='page:a';hit.begin({buttonAt:()=>current,tap},f);
  current='page:b';
  expect(hit.feedbackPoint).toBeNull();
  hit.release([f]);expect(tap).not.toHaveBeenCalled();
 });
 it('removes the cue immediately on sliding out or on interruption',()=>{
  const hit=new GuestPress(),tap=vi.fn(()=>true),source={buttonAt:()=> 'a',tap};
  hit.begin(source,f);hit.move([{...f,clientX:115}]);
  expect(hit.feedbackPoint).toBeNull();hit.release([f]);
  hit.begin(source,f);hit.cancel();
  expect(hit.feedbackPoint).toBeNull();
  expect(tap).not.toHaveBeenCalled();
 });
});
