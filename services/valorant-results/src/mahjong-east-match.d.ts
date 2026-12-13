import type {KpEnv} from './kp.ts';
export class MahjongEastMatch {
 constructor(ctx:DurableObjectState,env:KpEnv);
 fetch(request:Request):Promise<Response>;
}
