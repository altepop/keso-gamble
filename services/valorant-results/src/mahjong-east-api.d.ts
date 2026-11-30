import type {KpEnv} from './kp.ts';
export function mahjongEastAvailable(env:KpEnv):boolean;
export function mahjongEastApi(request:Request,env:KpEnv,owner:{guild:string;user:string},reply:(body:unknown,status?:number)=>Response):Promise<Response>;
