// The member's own table settings on this device. Nothing here reaches the server or the rules.
const KEY='keso-mahjong-table';
const store=()=>{try{return globalThis.localStorage??null;}catch{return null;}};
export function prefs(){
 try{const x=JSON.parse(store()?.getItem(KEY)??'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch{return {};}
}
export function savePref(name,value){try{store()?.setItem(KEY,JSON.stringify({...prefs(),[name]:value}));}catch{}}
