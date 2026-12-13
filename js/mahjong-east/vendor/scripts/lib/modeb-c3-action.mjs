// 開発用：c3の46行動をゲームの合法候補へ照合。解釈できない選択を代替しない。
import {tileToMjai,responseToAction} from './modeb-mjai.mjs';
export function tileForC3Index(i) {
  if (!Number.isInteger(i) || i<0 || i>36) throw new Error('invalid tile index');
  if (i>=34) return ['5mr','5pr','5sr'][i-34];
  return i>=27?['E','S','W','N','P','F','C'][i-27]:`${i%9+1}${'mps'[Math.floor(i/9)]}`;
}
export function guardedIndex(result) {
  if (!Number.isInteger(result?.action) || !Array.isArray(result.q) || result.q.length!==46 || !Number.isFinite(result.q[result.action])) throw new Error('invalid inference result');
  if (result.action!==43 || result.metadata?.agariGuardAllows!==false) return result.action;
  let best=-1;
  for(let i=0;i<46;i++)if(i!==43&&Number.isFinite(result.q[i])&&(best<0||result.q[i]>result.q[best]))best=i;
  if(best<0)throw new Error('agari guard has no alternative');
  return best;
}
function discardRaw(req,index,afterReach) {
  const pai=tileForC3Index(index), choices=afterReach?req.options.riichi:req.options.discard;
  const ids=choices.filter(id=>tileToMjai(id)===pai);
  if(!ids.length)throw new Error('c3 discard outside legal candidates');
  const id=ids.includes(req.drawn)?req.drawn:ids[0];
  return {type:'dahai',actor:req.seat,pai,tsumogiri:id===req.drawn};
}
export function c3DecisionToAction(req,primary,{afterReach=null,kan=null}={}) {
  const index=guardedIndex(primary),actor=req.seat;
  let raw;
  if(index<=36)raw=discardRaw(req,index,false);
  else if(index===37){
    responseToAction(req,{type:'reach',actor});
    if(!afterReach)throw new Error('reach requires second inference');
    return responseToAction(req,discardRaw(req,guardedIndex(afterReach),true),{afterReach:true});
  }else if(index>=38&&index<=40){
    const called=req.tile>>2, start=called-(index-38);
    const kinds=[start,start+1,start+2].filter(k=>k!==called);
    const use=req.options.chi?.find(ids=>{const ks=ids.map(id=>id>>2).sort((a,b)=>a-b);return ks.length===2&&ks.every((k,i)=>k===kinds[i]);});
    if(!use)throw new Error('chi shape outside legal candidates');
    raw={type:'chi',actor,target:req.from,pai:tileToMjai(req.tile),consumed:use.slice().sort((a,b)=>(a>>2)-(b>>2)).map(tileToMjai)};
  }else if(index===41){
    if(!req.options.pon)throw new Error('pon unavailable');
    raw={type:'pon',actor,target:req.from,pai:tileToMjai(req.tile),consumed:req.options.pon.map(tileToMjai)};
  }else if(index===42){
    if(req.type==='call'&&req.options.minkan)raw={type:'daiminkan',actor,target:req.from,pai:tileToMjai(req.tile),consumed:req.options.minkan.map(tileToMjai)};
    else {
      if(!kan)throw new Error('closed/added kan requires selection inference');
      const pai=tileForC3Index(guardedIndex(kan)), found=req.view.hand.find(id=>tileToMjai(id).replace('r','')===pai.replace('r',''));
      if(found===undefined)throw new Error('kan tile missing');
      const kind=found>>2;
      if(req.options.ankan.includes(kind))raw={type:'ankan',actor,consumed:req.view.hand.filter(id=>id>>2===kind).map(tileToMjai)};
      else if(req.options.kakan.includes(kind)){
        const held=req.view.hand.find(id=>id>>2===kind), meld=req.view.melds[actor].find(m=>m.type==='pon'&&(m.tiles[0]>>2)===kind);
        if(!meld)throw new Error('kakan meld missing');
        raw={type:'kakan',actor,pai:tileToMjai(held),consumed:meld.tiles.map(tileToMjai)};
      }else throw new Error('kan selection outside legal candidates');
    }
  }else if(index===43)raw={type:'hora',actor,target:req.type==='turn'?actor:req.from};
  else if(index===44)throw new Error('unsupported rule: nine-terminals abort');
  else if(index===45)raw={type:'none'};
  else throw new Error('unsupported c3 action');
  return responseToAction(req,raw);
}
