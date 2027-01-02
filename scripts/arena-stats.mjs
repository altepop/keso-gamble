// 読み取り専用：本番の台帳から、KESO ARENAのキャラごとの遊ばれ方をまとめる。SELECTだけ。
// 公開のログに出るので、人のIDは下4桁も出さず、人数と割合だけにする。
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {CHARS} from '../arena/shared/config.js';
import {D1_B_ID} from './relic-abuse-audit.mjs';
const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—',name=c=>CHARS[c]?.name??c,day=at=>new Date(Number(at)+9*3600000).toISOString().slice(5,10);
export async function report(query){
 const rows=await query('SELECT user,char,outcome,started_at,ended_at FROM kp_arena_matches ORDER BY started_at',[]),books=await query('SELECT roster FROM kp_arena_players',[]),out=['# KESO ARENA キャラごとの集計（読み取り専用）',''];
 const people=new Set(rows.map(r=>r.user));if(!rows.length)return out.concat('まだ試合がありません。').join('\n')+'\n';
 out.push(`${rows.length}試合、${people.size}人。${day(rows[0].started_at)}〜${day(rows.at(-1).started_at)}（日本時間）`,'','| キャラ | 試合 | 人数 | 1人の最大 | 勝率 | 勝 | 分 | 負 | 放置 | 離脱 | 未終了・無効 | 平均の長さ |','|:--|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
 const by=Map.groupBy(rows,r=>r.char);
 for(const [c,l] of [...by].sort((a,b)=>b[1].length-a[1].length)){const k=o=>l.filter(r=>r.outcome===o).length,w=k('win'),d=k('draw'),x=k('lose'),max=Math.max(...[...Map.groupBy(l,r=>r.user).values()].map(v=>v.length)),t=l.filter(r=>['win','draw','lose'].includes(r.outcome)).map(r=>r.ended_at-r.started_at);
  out.push(`| ${name(c)} | ${l.length} | ${new Set(l.map(r=>r.user)).size} | ${pct(max,l.length)} | ${pct(w+d/2,w+d+x)} | ${w} | ${d} | ${x} | ${k('idle')} | ${k('quit')} | ${l.length-w-d-x-k('idle')-k('quit')} | ${t.length?Math.round(t.reduce((a,b)=>a+b)/t.length/1000)+'秒':'—'} |`);}
 out.push('','## 日ごと','','| 日 | 試合 | 人数 |','|:--|--:|--:|');
 for(const [d,l] of Map.groupBy(rows,r=>day(r.started_at)))out.push(`| ${d} | ${l.length} | ${new Set(l.map(r=>r.user)).size} |`);
 const sum={};for(const {roster} of books){let b;try{b=JSON.parse(roster).book;}catch{continue;}for(const c of Object.keys(CHARS))for(const m of ['ball','vault']){const v=b?.[c]?.[m];if(!v||!(v.win+v.lose))continue;const s=sum[c]??={};const q=s[m]??={w:0,l:0,best:0};q.w+=v.win;q.l+=v.lose;q.best=Math.max(q.best,v.best??0);}}
 const cell=q=>q?`${q.w}勝${q.l}敗（${pct(q.w,q.w+q.l)}）・最高${q.best}`:'—';
 out.push('','## モードごと（トロフィーの記録。引き分けは入らず、途中離脱は負け）','','| キャラ | ケソストライカー | 集落金庫破り |','|:--|:--|:--|');
 for(const c in sum)out.push(`| ${name(c)} | ${cell(sum[c].ball)} | ${cell(sum[c].vault)} |`);
 return out.join('\n')+'\n';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const e=process.env;if(!e.CLOUDFLARE_API_TOKEN||!e.CLOUDFLARE_ACCOUNT_ID)throw Error('Cloudflare credentials are missing');
 const query=async(sql,params)=>{
  if(!/^\s*SELECT\b/i.test(sql))throw Error('read-only');
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+e.CLOUDFLARE_ACCOUNT_ID+'/d1/database/'+D1_B_ID+'/query',{method:'POST',headers:{Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql,params}),signal:AbortSignal.timeout(30000)}),body=await res.json().catch(()=>({}));
  if(!res.ok||body.success!==true||!body.result?.[0]?.success)throw Error('D1 query failed ('+res.status+'): '+String(body.errors?.[0]?.message??'').slice(0,200));
  return body.result[0].results;
 };
 const text=await report(query);console.log(text);if(e.GITHUB_STEP_SUMMARY)appendFileSync(e.GITHUB_STEP_SUMMARY,text);
}
