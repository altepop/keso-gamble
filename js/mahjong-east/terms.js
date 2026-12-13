// Fixed, account-independent play-point terms. No wallet side effects.
export const MAX_ENTRY_KP=1_000_000;
export const ENTRY_OPTIONS=Object.freeze([10_000,100_000,500_000,MAX_ENTRY_KP]);
export const TERMS_VERSION='east-boss-v1';
// Entry escrow is maximum loss. Net: +100%, +25%, -25%, -100%.
const PAYOUT_NUMERATORS=Object.freeze([8,5,3,0]);
export function entryKP(value){
 if(!Number.isSafeInteger(value)||!ENTRY_OPTIONS.includes(value))throw Error('invalid mahjong entry');
 return value;
}
export function payoutFor(entry,scores,seat=0){
 entry=entryKP(entry);
 if(!Number.isInteger(seat)||seat<0||seat>3||!Array.isArray(scores)||scores.length!==4||!scores.every(Number.isSafeInteger)||scores.reduce((a,b)=>a+b,0)!==100000)throw Error('invalid final points');
 const ranked=scores.map((points,index)=>({points,index})).sort((a,b)=>b.points-a.points||a.index-b.index);
 const rank=ranked.findIndex(x=>x.index===seat)+1;
 const payout=entry*PAYOUT_NUMERATORS[rank-1]/4;
 return Object.freeze({version:TERMS_VERSION,entry,rank,payout,net:payout-entry});
}
