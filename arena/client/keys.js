// パソコンのキー配置。操作ごとに主なキーを1つ持つ。EXTRA はおまけのキーで、ほかの操作に登録されたら、そちらを優先する。
export const COMMANDS=[['up','上へ'],['left','左へ'],['down','下へ'],['right','右へ'],['fire','攻撃'],['sup','ウルト'],['gad','ガジェット'],['auto','自動でねらう攻撃']];
export const STOCK={up:'KeyW',left:'KeyA',down:'KeyS',right:'KeyD',fire:'Mouse0',sup:'KeyQ',gad:'KeyE',auto:'Space'};
const EXTRA={ArrowUp:'up',ArrowLeft:'left',ArrowDown:'down',ArrowRight:'right',Mouse0:'fire',Mouse2:'sup',ShiftLeft:'gad'};
const NAMES={Space:'スペース',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',ShiftLeft:'左Shift',ShiftRight:'右Shift',Tab:'Tab',Enter:'Enter',Mouse0:'左クリック',Mouse1:'ホイール',Mouse2:'右クリック',Mouse3:'横ボタン1',Mouse4:'横ボタン2'};
// Ctrl・Alt・Command は、ブラウザを閉じる操作などと重なるので使えない。Esc は取り消し。
const OK=/^(Key[A-Z]|Digit\d|Numpad\w+|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Tab|Enter|Mouse[0-4]|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote|Intl(Ro|Yen|Backslash))$/;
export const usable=code=>OK.test(code);
/** 保存した配置を読む。知らないキーや重なりがあれば、最初の配置に戻す。 */
export function cleanKeys(raw){
 const k=Object.fromEntries(COMMANDS.map(([a])=>[a,usable(raw?.[a])?raw[a]:STOCK[a]]));
 return new Set(Object.values(k)).size===COMMANDS.length?k:{...STOCK};
}
/** 登録する。ほかの操作で使っているキーなら、2つを入れ替える。入れ替えた相手の名前を返す。 */
export function bind(keys,action,code){
 if(!usable(code))return {keys,swapped:null};
 const other=COMMANDS.find(([a])=>a!==action&&keys[a]===code)?.[0]??null,next={...keys,[action]:code};if(other)next[other]=keys[action];
 return {keys:next,swapped:other};
}
export const actionOf=(keys,code)=>COMMANDS.find(([a])=>keys[a]===code)?.[0]??EXTRA[code]??null;
/** 画面に出すキーの名前。記号は並びが国で違うので、登録した時の文字（marks）を使う。 */
export const keyName=(code,marks={})=>NAMES[code]??marks[code]??code.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'テンキー');
