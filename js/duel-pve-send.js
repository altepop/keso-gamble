// Keep the original request ID across ambiguous responses. Never queue taps.
export function transientPveError(error){
 return !!(error.network||error.relayed||[408,429].includes(error.status)||error.status>=500);
}
export function createPveSender(now=()=>performance.now()){
 let busy=false,last='',until=0;
 return async function send(move,submit,delay,notify,stillCurrent){
  const {requestId,version,...input}=move;
  const key=JSON.stringify(input);
  if(busy||(key===last&&now()<until))return null;
  busy=true;
  try{
   let result;
   try{result=await submit(move);}
   catch(error){
    if(!transientPveError(error)&&error.status!==401)throw error;
    notify(error.status===401?'接続を再確認しています…':'通信が混み合っています。同じ手を確認しています…');
    try{await delay(error.status===401?1500:2500);}finally{notify('');}
    if(!stillCurrent())return null;
    result=await submit(move);
   }
   last=key;
   until=now()+350;
   return result;
  }finally{busy=false;}
 };
}
