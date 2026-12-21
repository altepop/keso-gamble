// Only trusted deployment configuration selects a C3 origin. Never accept a URL or token from a browser.
// A service binding is assumed to perform its own server-to-server authentication.
export function c3Transport(env,request=fetch){
 if(typeof env?.MAHJONG_EAST_C3?.fetch==='function')return (path,init)=>send(path,init,'https://mahjong-east-c3.internal',env.MAHJONG_EAST_C3.fetch.bind(env.MAHJONG_EAST_C3));
 const token=env?.MAHJONG_C3_SERVICE_TOKEN;
 if(typeof token!=='string'||!/^[-_a-zA-Z0-9]{32,128}$/.test(token)||typeof env?.MAHJONG_C3_ORIGIN!=='string')return null;
 let origin;
 try{
  const url=new URL(env.MAHJONG_C3_ORIGIN);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||url.pathname!=='/'||!url.hostname.endsWith('.onrender.com'))return null;
  origin=url.origin;
 }catch{return null;}
 return (path,init)=>send(path,init,origin,request,token);
}
function send(path,init,origin,request,token){
 if(path!=='/health'&&path!=='/infer')throw Error('invalid C3 endpoint');
 const headers=new Headers(init?.headers);
 if(token)headers.set('Authorization','Bearer '+token);
 return request(origin+path,{...init,headers,redirect:'manual',cache:'no-store'});
}
