import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';

// Keep the canonical npm scripts unchanged. Six runners with two sequential lanes each, balanced by the
// durations measured in CI (2027-01-02: 30-50 s a lane).
// A script that runs twice (Chromium and WebKit) writes the same files, so it never runs in both lanes of one runner.
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const shards={
 // 1-3 run in the Playwright image (WebKit), 4-6 on the runner itself (Chromium).
 '1':[['coach webkit'],[]],
 '2':[['private-casino webkit','steam webkit'],['desktop webkit','music-layout webkit','race-festival webkit']],
 '3':[['mobile-startup','community webkit'],['pachinko-editor webkit','valo-mode webkit','hoyo webkit','pachinko-physics webkit']],
 '4':[['coach'],['casino','casino-more','discord-auth','music-layout','hoyo']],
 '5':[['pachinko-editor','kp'],['browser','d1-ten-user','activity-live']],
 '6':[['sfx','community','fund','steam','pachinko-physics'],
      ['desktop','valo-mode','private-casino','relic-summon-stress','race-live','stock','trend','race-festival']],
};
function expand(name,seen=[]){
 if(seen.includes(name)||typeof pkg.scripts[name]!=='string')throw Error('invalid browser script '+name);
 return pkg.scripts[name].split(' && ').flatMap(command=>{
  const nested=/^npm run ([\w:-]+)$/.exec(command);
  if(nested)return expand(nested[1],[...seen,name]);
  const test=/^node (scripts\/[\w-]+\.cjs)(?: (webkit|chromium))?$/.exec(command);
  if(!test)throw Error('unexpected browser command '+command);
  return [{script:test[1],args:test[2]?[test[2]]:[],key:command}];
 });
}
const all=expand('test:browser:all');
const nameOf=c=>[c.script.replace(/^scripts\/|-?browser-check\.cjs$/g,'')||'browser',...c.args].join(' ');
const byName=new Map(all.map(c=>[nameOf(c),c]));
const plans=Object.fromEntries(Object.entries(shards).map(([suite,lanes])=>[suite,lanes.map(lane=>lane.map(name=>{
 if(!byName.has(name))throw Error('unknown browser case '+name);
 return byName.get(name);
}))]));
// A case that is missing here, listed twice or new in package.json fails every runner instead of being skipped.
const canonical=all.map(c=>c.key).sort();
const actual=Object.values(plans).flat(2).map(c=>c.key).sort();
const suites=['core','extended'].flatMap(name=>expand('test:browser:'+name)).map(c=>c.key).sort();
if(byName.size!==all.length||new Set(canonical).size!==canonical.length||
 JSON.stringify(canonical)!==JSON.stringify(actual)||JSON.stringify(canonical)!==JSON.stringify(suites))
 throw Error('browser coverage mismatch: every original command must run exactly once');
for(const [suite,[first,second]] of Object.entries(plans))
 if(first.some(a=>second.some(b=>a.script===b.script)))throw Error('one script in both lanes of runner '+suite);
const suite=process.argv[2];
if(!Object.hasOwn(plans,suite))throw Error('expected runner '+Object.keys(plans).join(', '));
console.log('BROWSER_PLAN '+JSON.stringify({suite,total:canonical.length,lanes:plans[suite].map(l=>l.map(c=>c.key))}));
const start=performance.now();
const results=await Promise.all(plans[suite].map(async(cases,lane)=>{
 const failures=[];
 for(const c of cases){
  const t=performance.now();
  console.log('BROWSER_CASE_START '+JSON.stringify({lane:lane+1,case:c.key}));
  const result=await new Promise(resolve=>{
   const child=spawn(process.execPath,[c.script,...c.args],{stdio:'inherit',env:process.env});
   child.once('error',error=>resolve({code:null,error:error.message}));
   child.once('close',(code,signal)=>resolve({code,signal}));
  });
  console.log('BROWSER_CASE_END '+JSON.stringify({lane:lane+1,case:c.key,ms:Math.round(performance.now()-t),...result}));
  if(result.code!==0||result.signal||result.error)failures.push(c.key);
 }
 return failures;
}));
console.log('BROWSER_LANES_DONE '+JSON.stringify({suite,ms:Math.round(performance.now()-start),failures:results.flat()}));
if(results.flat().length)process.exitCode=1;
