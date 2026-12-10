// Internal staged report reducers. A count/character bound is not a CPU measurement.
export const COACH_STAGE_VERSION=1;
export function assertCoachStageBatch(state:{version:number;processed:number},rows:readonly {players_json:string|null;teams_json?:string|null;rounds_json:string|null;kills_json?:string|null}[]){
 if(state.version!==COACH_STAGE_VERSION||!Number.isSafeInteger(state.processed)||state.processed<0)throw Error('Invalid report checkpoint');
 if(!rows.length||rows.length>8||state.processed+rows.length>250)throw Error('Report stage batch/window exceeded');
 const chars=rows.reduce((n,r)=>n+(r.players_json?.length??0)+(r.teams_json?.length??0)+(r.rounds_json?.length??0)+(r.kills_json?.length??0),0);
 if(chars>262144)throw Error('Report stage requires finer-grained processing');
}
