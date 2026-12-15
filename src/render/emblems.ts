import type {
  BallSkinId, BossEventId, CubePowerId, EquipAffixId, ParagonBranchId, PerkId,
  StarterCoreId, SynergyId, TacticalDrinkId, WeaponRemodelId,
} from '../game/types';

export type ArtId = PerkId | StarterCoreId | BossEventId | SynergyId | EquipAffixId | CubePowerId
  | ParagonBranchId | TacticalDrinkId | BallSkinId | WeaponRemodelId | 'capsule' | 'machine' | 'dice' | 'xp'
  | 'jackpot' | 'gift' | 'bag' | 'crystal' | 'coin' | 'plugin' | 'star' | 'spark' | 'heart'
  | 'lightning' | 'fire' | 'shield' | 'soda' | 'skin' | 'sound' | 'mute' | 'book' | 'trophy';

const ink = '#482e4c', milk = '#fff9da', sky = '#8ad9ff', blue = '#648de5', lilac = '#c4a1ff';
const mint = '#82ecd3', peach = '#ffae7b', blush = '#ff839f', rose = '#ea547e', sun = '#ffe074';
const p = (d: string, fill = 'none', stroke = ink, sw = 2.8) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const dot = (x: number, y: number, r: number, color: string, stroke = 'none', sw = 2.8) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${stroke}" stroke-width="${sw}"/>`;
const group = (body: string, move: string) => `<g transform="${move}">${body}</g>`;
const at = (body: string, x: number, y: number, k: number, angle = 0) =>
  group(body, `translate(${x} ${y}) rotate(${angle}) scale(${k}) translate(-32 -32)`);
const glint = (x: number, y: number, r: number, fill = milk) =>
  group(p('M0 -9Q1 -1 8 0Q1 1 0 9Q-1 1 -8 0Q-1 -1 0 -9Z', fill, ink, 1.8), `translate(${x} ${y}) scale(${r / 9})`);
const face = (x: number, y: number, k = 1) => group(
  dot(-8, 0, 2.8, ink) + dot(8, 0, 2.8, ink) + dot(-8.6, -1, .9, '#fff') + dot(7.4, -1, .9, '#fff') +
  p('M-3 2Q0 6 3 2', 'none', ink, 2.1) + p('M-13 4h3m20 0h3', 'none', blush, 3),
  `translate(${x} ${y}) scale(${k})`);
const shine = p('M15 26Q16 19 23 16', 'none', '#fff', 3.1);
const orb = (fill: string, shade: string) => dot(32, 32, 23, fill, ink, 3) +
  p('M11 38Q37 58 53 24C58 48 28 66 11 38Z', shade, 'none') + shine + dot(28, 14, 1.8, '#fff');
const bolt = p('M31 5L9 34Q8 37 12 37H26L21 56Q20 61 25 57L55 26Q57 23 53 23H38L46 7Q47 4 44 4Z', sun) +
  p('M23 29L35 12H39L30 28Z', milk, 'none') + p('M24 54L46 28H50Z', peach, 'none');
const star = p('M28 8Q32 0 36 8L42 20L56 23Q62 24 57 30L47 40L48 54Q48 60 42 57L31 51L18 57Q12 60 13 53L15 39L6 29Q1 23 9 22L22 20Z', sun) +
  p('M16 50L31 44L44 50L43 38L52 28L45 40V55L31 48L16 55Z', peach, 'none') + p('M28 18L31 12', 'none', milk, 4);
const ghost = (fill: string) => p('M8 45Q13 39 12 28C11 4 45 0 51 22Q53 39 59 44C63 50 55 56 47 51Q42 50 39 55Q32 63 24 54Q21 50 15 53Q3 56 8 45Z', fill) +
  p('M11 46Q17 49 23 45Q32 55 39 45Q47 50 57 45Q59 53 47 49Q42 48 37 54Q32 60 24 52Q20 48 15 51Q10 52 11 46Z', lilac, 'none') + shine + face(32, 31, 1.2);
const flame = p('M27 5C46 9 39 26 49 21L53 17C64 39 51 58 32 59C8 59 1 39 12 22Q14 31 20 29C28 26 32 15 27 5Z', blush) +
  p('M21 54Q10 45 20 33L24 39Q32 35 34 23C49 35 51 47 41 54Q30 60 21 54Z', sun, 'none') +
  p('M36 13Q39 16 39 20', 'none', milk, 3) + face(32, 44, .9);
const heart = p('M32 56C21 49 4 36 6 22C8 8 23 4 32 17C40 4 56 8 58 22C60 35 44 49 32 56Z', blush) +
  p('M15 25Q15 18 21 18', 'none', milk, 4) + p('M18 41Q35 49 53 31Q49 40 32 53Z', rose, 'none');
const wing = p('M27 23C21 13 6 10 3 13Q1 20 9 24C2 29 9 35 14 35Q10 41 22 44L33 38Z', milk)
  + p('M10 24L17 27M14 35L20 35', 'none', '#b094c0', 2);
const wings = wing + group(wing, 'translate(64 0) scale(-1 1)');
const crown = p('M14 45L7 16L24 25L32 10L41 25L57 15L50 45Q32 51 14 45Z', sun)
  + p('M14 42Q32 46 50 42V49Q32 54 14 49Z', peach) + [ [7,14], [32,8], [57,14] ].map(([x,y]) => dot(x,y,4,milk,ink,2.4)).join('') + glint(32,34,9,blush);
const shield = p('M9 15L32 5L55 15Q54 48 32 59Q10 48 9 15Z', milk)
  + p('M15 19L32 12L49 19Q47 43 32 52Q17 42 15 19Z', sky, ink, 2.3) + at(heart,32,31,.54);
const crystal = p('M31 4L53 23L47 48L30 60L11 40L14 18Z', lilac)
  + p('M31 5L22 27L30 58L43 29Z', mint, ink, 2) + p('M31 5L52 23L43 29L22 27L15 18Z', sky, ink, 2)
  + p('M31 7L25 24L41 27Z', '#fff', 'none') + glint(50,14,9);
const target = dot(29,35,23,milk,ink) + dot(29,35,16,blush,ink,2) + dot(29,35,9,milk,ink,2)
  + dot(29,35,4,rose) + p('M30 34L52 12', 'none', ink, 4) + p('M44 20L46 10L55 4L54 12L61 13L53 21Z', mint);
const dice = group(p('M11 20Q11 10 21 10H43Q53 10 53 20V44Q53 54 43 54H21Q11 54 11 44Z', milk) +
  p('M12 39Q17 48 24 48H42Q50 47 52 40V45Q52 53 44 53H20Q12 53 12 44Z', lilac, 'none')
  + dot(21,21,4,blue) + dot(43,21,4,blue) + at(heart,32,32,.32) + dot(21,42,4,blue) + dot(43,42,4,blue), 'rotate(-15 32 32)');
const bomb = dot(29,37,21,'#a88add',ink) + p('M10 40Q34 57 48 30Q52 47 35 55Q16 59 10 40Z', '#7c71ba','none')
  + p('M32 16L36 9L47 14L43 22Z',peach) + p('M43 11Q46 3 52 9') + glint(54,11,8,sun) + face(29,38,1.15) + p('M15 29L19 24','none',milk,3);
const coin = dot(32,32,24,sun,ink,3) + dot(32,32,18,peach,ink,2) + at(star,32,32,.53) + glint(52,13,8);
const rainbow = p('M6 43C7 4 57 4 58 43H48C48 15 16 15 16 43Z', blush) +
  p('M15 43C16 15 48 15 49 43H40Q32 21 24 43Z', sun,ink,2) + p('M20 43Q32 15 44 43','none', mint, 4)
  + dot(14,45,9,milk,ink,2.5) + dot(50,45,9,milk,ink,2.5) + glint(47,11,7);
const bottle = (fill: string, badge: string) => group(
  p('M24 12H40V20Q49 23 49 31V51Q49 58 41 58H23Q15 58 15 51V31Q15 23 24 20Z', milk)
  + p('M17 32Q25 27 33 30Q41 33 47 30V52Q47 56 41 56H23Q17 56 17 51Z',fill,'none')
  + p('M22 7Q22 4 26 4H38Q42 4 42 7V14H22Z',fill)
  + p('M21 30V43M27 8H30','none','#fff',3) + at(badge,33,40,.47), 'rotate(12 32 32)') + glint(12,21,6);
const gift = p('M10 26L54 26V51Q54 56 50 56H14Q10 56 10 52Z', mint) + p('M6 21Q6 18 10 18H54Q58 18 58 21V31H6Z',milk)
  + p('M27 19H37V56H27ZM32 18C3 24 14 -3 26 8ZM32 18C61 24 50 -3 38 8Z',blush) + at(star,32,27,.36);
const capsule = group(dot(32,32,24,milk,ink) + p('M8 32Q32 41 56 32C56 64 8 66 8 32Z',blush)
  + p('M9 34Q32 42 55 34V29Q32 37 9 29Z',mint) + at(star,32,34,.4)
  + p('M15 23Q17 16 24 15','none',peach,3) + dot(44,20,3,lilac), 'rotate(-24 32 32)');
const machine = p('M15 33Q4 26 12 14Q18 6 32 6Q52 5 54 21Q55 30 49 35Z', '#c5f7ff')
  + dot(20,26,8,blush,ink,2) + dot(43,26,8,lilac,ink,2) + dot(30,22,8,sun,ink,2)
  + p('M15 13Q21 6 34 7','none','#fff',3)
  + p('M14 32H50L56 54Q57 59 51 59H13Q7 59 8 54Z',blush)
  + p('M19 57V51Q20 47 24 47H40Q45 47 45 51V57Z',ink)
  + dot(32,40,6,milk,ink,2.2) + p('M29 41L35 39','none',ink,2) + p('M19 9Q20 4 25 4H39Q44 4 45 9Z',rose)
  + glint(53,10,7);
const comet = (fill: string) => p('M8 37L31 9L29 22L56 6L45 29L57 27L31 54Z',sun)
  + p('M22 35L43 20L34 41Z',peach,'none') + at(orb(fill,rose),24,40,.78) + face(24,41,.85);
const flake = [0,60,120].map(a => group(p('M32 6V58M23 11L32 19L41 11M23 53L32 45L41 53','none',ink,7)
  + p('M32 6V58M23 11L32 19L41 11M23 53L32 45L41 53','none',sky,3.3), 'rotate('+a+' 32 32)')).join('') + dot(32,32,11,milk,ink,2) + face(32,32,.57);
const twin = at(orb(blush,rose),40,23,.69) + at(orb(mint,sky),23,40,.73) + face(40,22,.72) + face(23,41,.77) + glint(12,13,8);
const battery = group(p('M25 6H39V12H25Z',sun) + p('M15 17Q15 12 20 12H44Q49 12 49 17V53Q49 58 44 58H20Q15 58 15 53Z',mint)
  + p('M21 22L21 18L31 18','none',milk,3) + at(bolt,32,35,.65), 'rotate(12 32 32)');
const book = p('M6 13Q21 7 32 17Q43 7 58 13V52Q44 47 32 56Q19 47 6 52Z',lilac)
  + p('M10 8Q21 4 32 13Q43 4 54 8V46Q43 42 32 51Q21 42 10 46Z',milk) + p('M32 14V49M15 16L25 19M15 23L25 26M39 18L48 15','none','#977db3',2) + at(star,42,32,.37);
const plugin = p('M8 20L32 6L56 20V45L32 58L8 45Z',lilac) + p('M8 20L32 34L56 20M32 34V57', 'none',ink,2.5)
  + p('M10 20L32 8L54 20L32 32Z',sky,'none') + glint(32,29,14,sun);
const hammer = group(p('M26 25H38V53Q38 62 26 57Z',sun) + p('M9 10H52V31H9Z',lilac)
  + p('M5 9H15V33H5ZM48 9H58V33H48Z',sky) + at(star,32,20,.36) + p('M29 38H35M29 45H35','none',peach,3),'rotate(32 32 32)');
const spark = glint(28,32,24,sun)+glint(50,13,10,milk)+glint(50,49,7,mint);
const xp = wings + at(star,32,35,.82) + face(32,34,.76);
const shock = p('M6 27L18 24L13 10L28 18L36 5L41 20L56 12L51 29L61 36L46 40L51 56L33 48L22 59L19 43L4 45L13 34Z',peach) + at(star,32,32,.63);
const chip = (body: string) => at(plugin,30,33,.94) + at(body,38,32,.72,8);
const bag = p('M21 17Q22 2 32 5Q44 2 43 17V23H21Z',lilac) + p('M10 28Q10 13 24 13H40Q54 13 54 28V51Q54 58 47 58H17Q10 58 10 51Z',blush)
  + p('M15 38Q15 33 21 33H43Q49 33 49 38V51H15Z',milk) + face(32,42,.9) + glint(32,22,8,sun);
const flower = Array.from({length:5},(_,i)=>group(p('M32 32C10 21 20 1 32 9C44 1 54 21 32 32Z',blush),'rotate('+i*72+' 32 32)')).join('') + dot(32,32,9,sun,ink,2.3);
const speaker = p('M7 25H18L34 11V53L18 39H7Z',sky) + p('M16 26V38');
const med = p('M14 16Q14 7 32 7Q50 7 50 16M7 22Q7 16 14 16H50Q57 16 57 22V50Q57 55 52 55H12Q7 55 7 50Z',milk)
  + p('M26 23H38V30H45V42H38V49H26V42H19V30H26Z',blush);
const art: Record<ArtId, string> = {
  thunder_core: wings + at(orb(sky,blue),32,33,.93) + at(bolt,32,33,.87),
  phantom_core: ghost('#eedfff') + glint(50,12,8) + glint(9,30,6,sky),
  fusion_core: bomb + glint(9,13,7,peach),
  twin_volley: twin, heavy_impact: hammer, overdrive_surge: flame,
  thunder_crit: at(star,25,34,.88) + at(bolt,39,31,.91) + glint(52,48,7),
  shatter_shrapnel: shock + face(32,32,.67),
  emp_breaker: shield + p('M34 5L24 30L37 26L29 58L47 20L33 24L41 6Z',sun,ink,2),
  corrosion: bottle('#a9eb87', heart), plasma_burn: comet(blush),
  phase_pierce: at(ghost(mint),31,35,.84,-20) + p('M6 38Q3 54 34 38Q58 26 57 18L48 18M57 18L56 27','none',ink,6)
    + p('M6 38Q3 54 34 38Q58 26 57 18L48 18M57 18L56 27','none',sun,3),
  echo_bounce: group(p('M8 9H22V36C22 49 42 49 42 36V9H56V36C56 66 8 66 8 36Z',blush)
    + p('M8 9H22V21H8ZM42 9H56V21H42Z',sky) + at(bolt,32,24,.45),'rotate(22 32 32)'),
  cryo_lock: flake, prism_split: crystal,
  combo_overclock: at(orb(lilac,blue),32,32,.87) + p('M15 31C-8 46 10 60 40 39C65 25 61 8 48 18','none',ink,7)
    + p('M15 31C-8 46 10 60 40 39C65 25 61 8 48 18','none',peach,3.7) + glint(48,14,9) + face(30,27,.83),
  gravity_well_shot: at(orb(lilac,'#6c5bb3'),32,32,.88) + p('M10 34Q32 14 54 34','none',ink,6)
    + p('M10 34Q32 14 54 34','none',sky,3) + p('M14 44Q32 54 50 44','none',mint,2.6) + glint(49,15,8) + face(32,31,.9),
  hover_nova: dot(32,32,23,'none',ink,6) + dot(32,32,23,'none',peach,3) + at(flame,32,32,.72) + glint(15,15,7,sun),
  wall_ricochet_trigger: p('M10 49L28 16L53 38','none',ink,7.5) + p('M10 49L28 16L53 38','none',sky,3.6)
    + at(bolt,28,17,.65) + at(star,49,38,.55) + glint(13,18,7),
  execute_relay: p('M14 14L49 49M49 14L14 49','none',ink,6.5) + p('M14 14L49 49M49 14L14 49','none',mint,3)
    + at(bottle('#a9eb87', star),32,32,.65) + glint(50,15,7),
  frost_nova: dot(32,32,24,'none',sky,3) + at(flake,32,32,.86) + glint(14,15,8) + glint(50,48,7),
  void_implosion: orb('#583d82','#2b1a4a') + p('M14 32Q32 18 50 32Q32 46 14 32Z',lilac,ink,2.4)
    + dot(32,32,6,sun,ink,2) + glint(14,14,8,lilac) + glint(50,48,7,sky),
  glass_cannon: p('M14 47Q12 58 27 58H43L47 49L38 39Z',lilac) + group(p('M8 20H43L53 15V45L43 40H8Z',blush)
    + p('M46 14H56V46H46Z',sun) + p('M26 20L21 30L30 29L24 40'), 'rotate(-23 32 32)') + dot(25,48,10,peach,ink) + dot(25,48,4,milk),
  blood_overdrive: heart + at(bolt,32,28,.73),
  chaotic_split: at(ghost(blush),22,37,.69,-20) + at(ghost(lilac),41,30,.71,18) + glint(24,11,7),
  storm_matrix: dot(20,31,13,sky,ink) + dot(39,24,17,sky,ink) + p('M17 26Q23 20 33 26L48 24L53 36L19 43Z',sky,'none') + at(bolt,32,41,.73),
  phantom_swarm: wings + at(ghost(lilac),32,35,.84) + glint(30,8,7),
  fusion_inferno: flame + at(bomb,30,39,.7),
  thermal_shock: at(flame,25,28,.85,-14) + at(flake,41,39,.75),
  arc_corrosion: bottle(mint, bolt) + at(bolt,46,20,.65,17),
  tactical_breacher: target + glint(11,17,8),
  blizzard_prism: at(flake,24,35,.8) + at(crystal,42,26,.78,12) + glint(14,13,7),
  siege_hammer: shock + at(hammer,32,32,.84),
  glass_strike: hammer + at(star,45,39,.68),
  blood_lance: flame + at(bolt,32,36,.58),
  chaos_prism: twin + at(star,46,46,.5),
  void_plague: orb('#67489e','#3a2463') + at(bottle('#a9eb87',star),41,38,.74,10) + glint(15,15,9,sun),
  nano_repair: med, core_expand: wings + at(crystal,32,34,.9), abyss_bargain: ghost('#b398f7') + at(heart,43,46,.53),
  circuit_overclock: plugin + at(bolt,32,32,.72) + glint(50,15,7),
  forge_anvil: hammer + at(star,46,18,.68) + glint(15,48,7),
  remodel_scatter_fan: at(orb(sky,blue),22,22,.56) + at(orb(mint,sky),44,24,.56) + at(orb(blush,rose),32,44,.6)
    + p('M32 54L20 26M32 54L44 26M32 54L32 42','none',sun,2.6),
  remodel_heavy_slug: at(bomb,32,32,.92) + p('M13 32Q32 12 51 32','none',sun,3) + glint(49,15,8),
  remodel_ricochet_fang: p('M10 46L30 14L52 44','none',ink,7) + p('M10 46L30 14L52 44','none',peach,3.4)
    + at(bolt,31,19,.56) + glint(51,16,8),
  remodel_pierce_lance: target + p('M12 52L52 12','none',ink,6.5) + p('M12 52L52 12','none',mint,3.2) + glint(52,12,8),
  remodel_orbit_turret: at(orb(lilac,blue),32,32,.75) + dot(13,22,7,mint,ink,2.4) + dot(51,42,7,sun,ink,2.4),
  remodel_sticky_mine: at(bomb,31,34,.84) + p('M10 14H24M40 50H54','none',blush,3) + at(bolt,46,19,.56),
  remodel_boomerang_arc: p('M14 48C8 14 54 10 50 44','none',ink,7.5) + p('M14 48C8 14 54 10 50 44','none',mint,3.6)
    + at(orb(sun,peach),50,44,.52),
  remodel_gatling_pulse: p('M12 18H44V46H12Z',lilac) + p('M44 22H57V28H44ZM44 36H57V42H44Z',sun)
    + dot(26,32,7,milk,ink,2.2) + at(bolt,26,32,.52),
  machine, capsule, dice, gift, xp, coin, star, spark, heart, crystal, plugin, shield, fire: flame, lightning: bolt, book, bag,
  jackpot: gift + at(crown,32,17,.58), trophy: crown,
  offense: at(flame,31,33,.95) + glint(12,14,8), precision: target, arcane: battery, fortune: coin,
  drink_volt_soda: bottle(sky,bolt), drink_nano_shield: bottle(mint,shield), drink_lucky_fizz: bottle(peach,dice), drink_overclock_shot: bottle(lilac,star),
  soda: bottle(blush,heart), skin: rainbow,
  cube_chain_spark: chip(bolt), cube_boss_bane: chip(target), cube_echo_volley: chip(twin),
  cube_greed_ring: chip(coin), cube_aegis_pulse: chip(shield), cube_reroll_tome: chip(book),
  default: orb(mint, sky)+face(32,34,1.2), prism_rainbow: rainbow, cyber_gold: crown,
  sakura_pop: flower, toxic_plasma: orb('#a8f087',mint) + face(32,35,1.2) + glint(49,13,7),
  void_star: orb(lilac,blue) + glint(32,32,17) + glint(50,12,7,sun),
  affix_dmg_4: hammer, affix_dmg_8: flame, affix_crit_5: target, affix_crit_mult: shock,
  affix_boss_12: crown, affix_charge_10: battery, affix_ball_1: twin, affix_coin_25: coin, affix_reroll_1: dice,
  sound: speaker + p('M41 22Q50 32 41 42M49 15Q64 32 49 49','none',ink,7) + p('M41 22Q50 32 41 42M49 15Q64 32 49 49','none',mint,3),
  mute: speaker + p('M42 23L57 41M57 23L42 41','none',ink,8) + p('M42 23L57 41M57 23L42 41','none',blush,4),
};

export const EMBLEM_IDS = Object.keys(art) as ArtId[];
const EMBLEM_SET = new Set<ArtId>(EMBLEM_IDS);

function createEmblemCanvas(size: number): HTMLCanvasElement | null {
  const wxGlobal = (globalThis as { wx?: { createCanvas?: () => HTMLCanvasElement } }).wx;
  if (wxGlobal && typeof wxGlobal.createCanvas === 'function') {
    const canvas = wxGlobal.createCanvas();
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function traceEmblemPath(c: CanvasRenderingContext2D, d: string): void {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g);
  if (!tokens) return;
  c.beginPath();
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  const num = (): number => parseFloat(tokens[i++]!);
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) {
      cmd = tokens[i++]!;
    }
    switch (cmd) {
      case 'M':
        cx = num(); cy = num();
        c.moveTo(cx, cy);
        cmd = 'L';
        break;
      case 'm':
        cx += num(); cy += num();
        c.moveTo(cx, cy);
        cmd = 'l';
        break;
      case 'L':
        cx = num(); cy = num();
        c.lineTo(cx, cy);
        break;
      case 'l':
        cx += num(); cy += num();
        c.lineTo(cx, cy);
        break;
      case 'H':
        cx = num();
        c.lineTo(cx, cy);
        break;
      case 'h':
        cx += num();
        c.lineTo(cx, cy);
        break;
      case 'V':
        cy = num();
        c.lineTo(cx, cy);
        break;
      case 'v':
        cy += num();
        c.lineTo(cx, cy);
        break;
      case 'Q': {
        const qx = num(), qy = num();
        cx = num(); cy = num();
        c.quadraticCurveTo(qx, qy, cx, cy);
        break;
      }
      case 'q': {
        const qx = cx + num(), qy = cy + num();
        cx += num(); cy += num();
        c.quadraticCurveTo(qx, qy, cx, cy);
        break;
      }
      case 'C': {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num();
        cx = num(); cy = num();
        c.bezierCurveTo(x1, y1, x2, y2, cx, cy);
        break;
      }
      case 'c': {
        const x1 = cx + num(), y1 = cy + num(), x2 = cx + num(), y2 = cy + num();
        cx += num(); cy += num();
        c.bezierCurveTo(x1, y1, x2, y2, cx, cy);
        break;
      }
      case 'Z':
      case 'z':
        c.closePath();
        break;
      default:
        i++;
        break;
    }
  }
}

function applySvgTransform(c: CanvasRenderingContext2D, tf: string): void {
  const re = /(translate|rotate|scale)\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tf)) !== null) {
    const fn = m[1];
    const args = m[2]!.trim().split(/[\s,]+/).map(Number);
    if (fn === 'translate') {
      c.translate(args[0] || 0, args[1] || 0);
    } else if (fn === 'rotate') {
      const rad = ((args[0] || 0) * Math.PI) / 180;
      if (args.length >= 3) {
        c.translate(args[1] || 0, args[2] || 0);
        c.rotate(rad);
        c.translate(-(args[1] || 0), -(args[2] || 0));
      } else {
        c.rotate(rad);
      }
    } else if (fn === 'scale') {
      const sx = args[0] ?? 1;
      const sy = args.length >= 2 ? args[1]! : sx;
      c.scale(sx, sy);
    }
  }
}

function getAttr(tag: string, name: string): string {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return m ? m[1]! : '';
}

const bakedEmblems = new Map<ArtId, HTMLCanvasElement>();

function bakeEmblemCanvas(id: ArtId): HTMLCanvasElement | null {
  const cached = bakedEmblems.get(id);
  if (cached) return cached;
  const body = art[id];
  if (!body) return null;
  const size = 96;
  const canvas = createEmblemCanvas(size);
  if (!canvas) return null;
  const c = canvas.getContext('2d');
  if (!c) return null;

  c.setTransform(size / 64, 0, 0, size / 64, 0, 0);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  const tagRe = /<\/?[^>]+>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(body)) !== null) {
    const tag = m[0];
    if (tag.startsWith('<g')) {
      c.save();
      const tf = getAttr(tag, 'transform');
      if (tf) applySvgTransform(c, tf);
    } else if (tag.startsWith('</g')) {
      c.restore();
    } else if (tag.startsWith('<path')) {
      const d = getAttr(tag, 'd');
      const fill = getAttr(tag, 'fill');
      const stroke = getAttr(tag, 'stroke');
      const sw = parseFloat(getAttr(tag, 'stroke-width') || '0');
      traceEmblemPath(c, d);
      if (fill && fill !== 'none') {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke && stroke !== 'none' && sw > 0) {
        c.strokeStyle = stroke;
        c.lineWidth = sw;
        c.stroke();
      }
    } else if (tag.startsWith('<circle')) {
      const cx = parseFloat(getAttr(tag, 'cx') || '0');
      const cy = parseFloat(getAttr(tag, 'cy') || '0');
      const r = parseFloat(getAttr(tag, 'r') || '0');
      const fill = getAttr(tag, 'fill');
      const stroke = getAttr(tag, 'stroke');
      const sw = parseFloat(getAttr(tag, 'stroke-width') || '0');
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      if (fill && fill !== 'none') {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke && stroke !== 'none' && sw > 0) {
        c.strokeStyle = stroke;
        c.lineWidth = sw;
        c.stroke();
      }
    }
  }

  bakedEmblems.set(id, canvas);
  return canvas;
}

/**
 * Draws any hand-drawn vector emblem onto Canvas 2D synchronously on Frame 1
 * (zero external PNG load, 100% compatible with WeChat native Canvas 2D and Web).
 */
export function drawEmblem(
  ctx: CanvasRenderingContext2D,
  id: ArtId | string,
  x: number,
  y: number,
  size: number,
): boolean {
  if (!EMBLEM_SET.has(id as ArtId)) return false;
  const sprite = bakeEmblemCanvas(id as ArtId);
  if (!sprite) return false;
  ctx.drawImage(sprite, x, y, size, size);
  return true;
}

const cache = new Map<ArtId, string>();
export function emblemSource(id: ArtId): string {
  const existing = cache.get(id);
  if (existing) return existing;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="96" height="96" stroke-linejoin="round" stroke-linecap="round">' + art[id] + '</svg>';
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  cache.set(id, src);
  return src;
}

export function emblem(id: ArtId): HTMLImageElement {
  const image = new Image();
  image.className = 'emblem';
  image.dataset.art = id;
  image.alt = '';
  image.draggable = false;
  image.src = emblemSource(id);
  return image;
}

export function setEmblem(node: HTMLElement, id: ArtId): void {
  const first = node.firstElementChild as HTMLImageElement | null;
  if (first?.dataset.art !== id) node.replaceChildren(emblem(id));
}

// The HUD uses the same glyphs in labels, costs and reward rows. Only fixed
// game symbols are mapped. Names, scores and other text remain text nodes.
const symbols: Record<string, ArtId> = {
  '💎': 'crystal', '✨': 'spark', '🎁': 'gift', '⚡': 'lightning', '🔥': 'fire', '🪙': 'coin',
  '🎯': 'precision', '🎲': 'dice', '🌟': 'star', '🎒': 'bag', '📖': 'book', '🛡️': 'shield',
  '🎰': 'machine', '🧩': 'plugin', '🎨': 'skin', '🏆': 'trophy', '👑': 'cyber_gold', '🥤': 'soda',
  '💣': 'fusion_core', '👻': 'phantom_core', '🌩️': 'storm_matrix', '🔮': 'core_expand',
  '💫': 'twin_volley', '🔨': 'heavy_impact', '💥': 'shatter_shrapnel', '☄️': 'plasma_burn',
  '🧲': 'echo_bounce', '❄️': 'cryo_lock', '🛰️': 'combo_overclock', '🩸': 'blood_overdrive',
  '🌋': 'fusion_inferno', '☢️': 'toxic_plasma', '🌀': 'cube_echo_volley',
  '🌈': 'prism_rainbow', '🌸': 'sakura_pop', '🧪': 'corrosion', '🌌': 'void_star',
  '🔌': 'circuit_overclock', '⚒️': 'forge_anvil', '📐': 'remodel_scatter_fan', '🔩': 'remodel_ricochet_fang',
  '🕳️': 'void_implosion',
};
const symbolsRE = new RegExp('(' + Object.keys(symbols).join('|') + ')', 'u');
export function paintText(node: HTMLElement, text: string): void {
  if (!symbolsRE.test(text)) { node.textContent = text; return; }
  const parts = text.split(symbolsRE);
  node.replaceChildren(...parts.map((part, i) => i % 2 ? emblem(symbols[part]!) : part));
}

export function badge(id: ArtId, label: string, className = ''): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  node.append(emblem(id), ' ' + label);
  return node;
}
