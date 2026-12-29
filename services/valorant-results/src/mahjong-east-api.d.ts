import type {KpEnv} from './kp.ts';
export function mahjongEastAvailable(env:KpEnv):boolean;
export function keepMiaiAwake(env:KpEnv,scheduledTime?:number):Promise<'skipped'|'awake'|'waking'>;
export function mahjongEastApi(request:Request,env:KpEnv,owner:{guild:string;user:string},reply:(body:unknown,status?:number)=>Response):Promise<Response>;
export function reviewTable(env:KpEnv,guild:string,user:string):Promise<{stats:unknown;record:string}>;
