export type OwnerCounts=[number,number,number,number];
export type PositionSummary={
 roster:string[]; owners:OwnerCounts[]; events:number; slots:number; listed:number; directions:number;
 at:number|null; length:number|null; parity:'unavailable'|'consistent'|'mismatched';
};
export type PositionSummaryRow={match_id:string;players_json:string;kills_json?:string|null;
 events_recorded_at?:number|null;positionSummary?:PositionSummary};
export function ownedSummaryRoster(row:Omit<PositionSummaryRow,'match_id'>):string[]|null{
 const summary=row.positionSummary;if(!summary||summary.events===0)return null;
 try{
  const players=JSON.parse(row.players_json);
  const ids=players.map((p:{puuid:string})=>p.puuid) as string[];
  if(ids.length!==10||new Set(ids).size!==10||!ids.every(id=>summary.roster.includes(id)))return null;
  return ids;
 }catch{return null;}
}
export function summarizeStoredOwner(row:Omit<PositionSummaryRow,'match_id'>,accounts:ReadonlySet<string>):OwnerCounts|null{
 const own=ownedSummaryRoster(row)?.filter(id=>accounts.has(id));
 if(own?.length!==1||!row.positionSummary)return null;
 return row.positionSummary.owners[row.positionSummary.roster.indexOf(own[0])]??null;
}
export function summarizeStoredParity(row:Omit<PositionSummaryRow,'match_id'>):PositionSummary['parity']{
 const s=row.positionSummary;
 if(!s||s.at===null||s.length===null||s.at!==row.events_recorded_at||s.length!==row.kills_json?.length)return 'unavailable';
 return s.parity==='unavailable'||!ownedSummaryRoster(row)?'unavailable':s.parity;
}
