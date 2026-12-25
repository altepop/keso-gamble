import {creditVerifiedRelicBonus,creditVerifiedRelicLoss} from './relics.ts';
// 鬼神卓: relics act on the net result (payout − entry) once the server has settled a match. The receipt is the match id, so a
// repeated call never pays or charges twice. Returns what the relics changed: KP added, or a negative number (借KP included).
export async function creditTableRelic(env:{DB:D1Database},owner:{guild:string;user:string},matchId:string,net:number,at:number):Promise<number>{
 const receipt='mahjong-east:'+matchId,id='relic:'+receipt;
 if(net>0)await creditVerifiedRelicBonus(env,owner.guild,owner.user,receipt,'mleague',net,true,at);
 else if(net<0)await creditVerifiedRelicLoss(env,owner.guild,owner.user,receipt,'mleague',-net,at);
 const row=await env.DB.prepare("SELECT COALESCE((SELECT delta FROM kp_ledger WHERE id=?),0)-COALESCE((SELECT amount FROM kp_debt_events WHERE id='borrow:'||?),0) AS n").bind(id,id).first<{n:number}>();
 return Number(row?.n??0);
}
