const byId = id => document.getElementById(id);
const catalog = [{name:'星環機関',path:'/pachinko/seikan/'}];
const fmt = n => n.toLocaleString('ja-JP');
const frame = document.querySelector('iframe');
let busy=false;
const retained=new Map();

async function api(action,data={}) {
  const signature=JSON.stringify([action,data]);
  const idem=retained.get(signature)??crypto.randomUUID();
  retained.set(signature,idem);
  const response=await fetch('/pachinko/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,idem})});
  if(!response.ok) {
    if(response.status<500) retained.delete(signature);
    const result=await response.json().catch(()=>({}));
    const messages={daily_limit:'今日の交換上限に達しました。',insufficient_balance:'交換に必要な残高が足りません。',
      settle_first:'先に遊技を精算してください。',cannot_open:'持ち玉と現在の遊技状況を確認してください。'};
    throw Error(messages[result.error]??'操作を完了できませんでした。');
  }
  const result=await response.json();
  retained.delete(signature);
  return result;
}
async function status() {
  const state=await api('status');
  byId('balance').textContent='テスト残高 '+fmt(state.testKp)+' KP ／ 共通の持ち玉 '+fmt(state.balls)+'発';
  byId('exchange').hidden=state.playing;
  byId('machines').hidden=state.playing;
  if(state.playing && !frame.hasAttribute('src')) byId('message').textContent='遊技中です。台を開いた画面から精算してください。';
}
async function act(fn) {
  if(busy)return;
  busy=true;
  byId('message').textContent='';
  try { await fn(); }
  catch(error) { byId('message').textContent=error.message; }
  finally { busy=false; }
}
for(const [id,direction] of [['buy','buy'],['sell','sell']]) {
  byId(id).onclick=()=>act(async()=>{await api('exchange',{direction,pack:byId('pack').value});await status();});
}
for(const machine of catalog) {
  const button=document.createElement('button');
  button.textContent=machine.name;
  button.onclick=()=>act(async()=>{
    const {balls}=await api('open');
    byId('message').textContent='台を読み込んでいます。';
    frame.addEventListener('load',()=>{byId('message').textContent='';},{once:true});
    frame.src=machine.path+'?'+new URLSearchParams({server:'1',balls:String(balls)});
    byId('play').hidden=false;
    await status();
  });
  byId('machines').append(button);
}
byId('settle').onclick=()=>act(async()=>{
  if(typeof frame.contentWindow.__seikanSettle!=='function')throw Error('台の読み込みを待ってください。');
  frame.contentWindow.stopFiring?.();
  await frame.contentWindow.__seikanSettle();
  frame.removeAttribute('src');
  byId('play').hidden=true;
  await status();
});
void act(status);
