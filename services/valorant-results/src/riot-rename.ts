// Keep historical D1 keys and signed account mappings stable across renames.
export const subKey = 'Abema#ttv';
export const subId = 'PayPay#リボ払い';
export function currentRiotId(id:string) {
  return id.toLowerCase() === subKey.toLowerCase() ? subId : id;
}
export function isSub(name:unknown,tag:unknown) {
  return currentRiotId(name+'#'+tag) === subId;
}

// This extra account shares an owner. Never add a second KP wallet.
export function notificationRoster(players: {riotId:string;name?:string}[]) {
  if (!players.some(p=>['aquatopia#toppy',subKey.toLowerCase(),subId.toLowerCase()].includes(p.riotId.toLowerCase()))) return players;
  const existing=players.find(p=>currentRiotId(p.riotId).toLowerCase()===subId.toLowerCase());
  return existing ? players.map(p=>p===existing?{...p,name:'PayPay'}:p)
    : [...players,{riotId:subKey,name:'PayPay'}];
}
