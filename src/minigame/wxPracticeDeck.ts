import { GameEngine as HistoricalPractice } from '../practice/p2/game/engine';
import { COMBAT_RULESET } from '../practice/p2/game/ruleset';
import type { GameSnapshot,GameEvent } from '../game/types';
import type { GameEngine } from '../game/engine';
import type { WxHudLayout } from './wxHud';
import { WxEncore } from './wxEncore';
import { WxSixWaveHud, type SixWaveReceipt } from './wxSixWaveHud';
import { WxWeeklyShotMode } from './wxWeeklyShotMode';
import { DRILL_SKILLS, isDrillSkill, type DrillLink, type DrillSkill } from './wxPlaythrough';
import type { WxMilestones } from './wxMilestones';

export type Drill = 'crisis' | 'zen';
interface Shell {
 fit():void; advance(plan:DrillLink):void; click():void; launch?():void; pause(paused:boolean):void; event(e:GameEvent):void;
 drawField(engine:GameEngine,dt:number,snapshot:GameSnapshot):void;
}
export class WxPracticeDeck {
 private game:HistoricalPractice|null=null;
 private six:WxSixWaveHud|null=null;
 private weekly:WxWeeklyShotMode|null=null;
 private encore:WxEncore|null=null;
 private route:Drill|null=null;
 private receipt:SixWaveReceipt|null=null;
 private chosen:DrillSkill[]=[];
 constructor(private shell:Shell,private marks:WxMilestones) {}
 get mode(){return this.route;}
 get isShowing(){return this.route!==null || !!this.encore;}
 get onBoard(){return !!this.encore || this.route==='crisis' || !!this.weekly?.onBoard&&this.route==='zen';}
 get isPaused(){return this.encore?.isPaused ?? (this.route==='crisis'?!!this.six?.isPaused:!!this.weekly?.isPaused);}

 tryLastVolley(origin:GameEngine) {
  if (this.isShowing) return false;
  this.encore = WxEncore.open(origin, this.shell, () => {
    this.encore = null;
    this.shell.pause(false);
    this.shell.fit();
    this.shell.click();
  });
  if (!this.encore) return false;
  this.shell.click();
  this.shell.fit();
  return true;
 }

 private init(){
  if(this.game)return;
  const game=this.game=new HistoricalPractice(ev=>this.shell.event(ev as unknown as GameEvent));
  game.useCombatRuleset(COMBAT_RULESET);
  this.six=new WxSixWaveHud({
   pick:id=>{
     if(game.chooseSixWavePractice(id)){
       if(isDrillSkill(id)&&!this.chosen.includes(id))this.chosen.push(id);
       this.shell.click();
     }
   },
   retry:()=>{if(game.replaySixWavePractice()){this.receipt=null;this.chosen=[];this.six!.reset();this.shell.pause(false);this.shell.click();}},
   abandon:()=>{if(game.settleSixWavePractice()){this.six!.reset();this.shell.pause(false);}},
   home:()=>this.leave(),pause:t=>this.shell.pause(t),
   link:()=>this.chosen.length?this.chosen.map(m=>DRILL_SKILLS[m].name).join('＋'):null,
   advance:()=>{if(this.chosen.length)this.advance({mode:'roguelite',skills:[...this.chosen]});},
   finishShot:()=>game.quickFinishVolley(),
  });
  this.weekly=new WxWeeklyShotMode(game,{
   fit:()=>this.shell.fit(),startSound:()=>{this.shell.pause(false);this.shell.click();},
   pauseSound:v=>this.shell.pause(v),home:()=>this.leave(),cleared:()=>this.marks.awardPractice('weekly'),
   advance:aim=>this.advance({mode:'zen',aim}),
  });
 }
 open(route:Drill) {
  if(this.isShowing)return;
  this.init();this.route=route;this.receipt=null;this.chosen=[];
  if(route==='crisis') {
   this.six!.reset();
   if(!this.game!.startSixWavePractice()){this.route=null;return;}
  } else this.weekly!.openPicker();
  this.shell.click();this.shell.fit();
 }
 private advance(plan:DrillLink) {
  this.leave();
  this.shell.advance(plan);
 }
 private leave(){
  this.game!.returnToMenu();
  this.six!.reset();
  this.route=null;
  this.shell.pause(false);
  this.shell.fit();
 }
 canAim(){
  if(this.encore)return this.encore.canAim();
  const s=this.game?.getSnapshot();
  return !!s && (this.route==='zen'?!!this.weekly?.canAim():this.route==='crisis' && s.phase==='AIMING'&&!this.six!.blocks(s));
 }
 buttonAt(x:number,y:number):string|null {
  if(this.encore)return this.encore.buttonAt(x,y);
  if(this.route==='zen')return this.weekly!.buttonAt(x,y);
  if(this.route!=='crisis')return null;
  const key=this.six!.buttonAt(x,y),s=this.game!.getSnapshot();
  return key&&'drill:'+s.phase+':'+s.wave+':'+key;
 }
 tap(x:number,y:number) {
   if(this.encore)return this.encore.tap(x,y);
   return this.route==='zen'?this.weekly!.tap(x,y):this.route==='crisis'&&this.six!.tap(x,y);
 }
 aim(x:number,y:number){if(this.encore)this.encore.aim(x,y);else if(this.canAim())this.game!.updateAim(x,y);}
 fire(x:number,y:number){
  if(this.encore)return this.encore.fire(x,y);
  if(this.canAim()){
   this.game!.updateAim(x,y);
   const a=this.game!.aimPreview;
   if(this.game!.launchAim()) {
     if(this.route==='zen') this.weekly?.fired(a);
     this.shell.launch?.();
   }
  }else this.cancelAim();}
 cancelAim(){if(this.encore)this.encore.cancel();else this.game?.cancelAim();}
 hide(){
  if(this.encore)return this.encore.hide();
  if(!this.isShowing)return;
  this.cancelAim();
  if(this.mode==='zen')this.weekly!.hide();
  else if(!this.game!.getSnapshot().sixWavePractice?.outcome)this.six!.setPaused(true);
 }
 show(){if(this.route==='zen')this.weekly!.show();}
 closeAfterError(){
  // A malformed render or runtime error must not trap the original mode
  // UI or expose another state. Throw away only this volatile practice.
  this.six=null;this.weekly=null;this.encore=null;
  this.game=null;this.route=null;this.receipt=null;
  this.shell.pause(false);this.shell.fit();
 }
 render(ctx:CanvasRenderingContext2D,layout:WxHudLayout,dt:number) {
  if(this.encore)return this.encore.render(ctx,layout,dt);
  if(!this.route||!this.game)return;
  if(this.route==='zen') {
   const s=this.weekly!.step(dt);
   if(s)this.shell.drawField(this.game as unknown as GameEngine,dt,s as unknown as GameSnapshot);
   this.weekly!.render(ctx,layout,s);
  } else {
   let s=this.game.getSnapshot();
   if(!this.six!.blocks(s)){
    this.game.update(dt);s=this.game.getSnapshot();
   }
   const p=s.sixWavePractice;
   if (p?.outcome && !this.receipt && p.outcome !== 'abandoned' && p.failureReason !== 'target-unavailable') {
    const won = p.outcome === 'cleared';
    const waves = won ? p.totalWaves : Math.min(p.totalWaves - 1, Math.max(0, s.wave - 1));
    this.receipt = {
      best: this.marks.recordSix(waves, Math.max(0, Math.round(s.score))),
      mark: won ? this.marks.awardPractice('crisis') : null,
    };
   }
   this.shell.drawField(this.game as unknown as GameEngine,dt,s as unknown as GameSnapshot);
   this.six!.render(ctx,layout,s,this.game.board.tiles,this.receipt,this.game.aimPreview.valid);
  }
 }
}
