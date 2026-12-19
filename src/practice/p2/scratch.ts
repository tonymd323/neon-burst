// Historical practice physics lives in volatile memory. It cannot read or
// update the original hero, equipment, season, progression, or leaderboard.
const values = new Map<string,string>();
export const scratchStorage = {
  getItem:(k:string)=>values.get(k) ?? null,
  setItem:(k:string,v:string)=>{values.set(k,String(v));},
  removeItem:(k:string)=>{values.delete(k);},
};
