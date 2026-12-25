import test from 'node:test';
import assert from 'node:assert/strict';
import {unitePanel} from '../js/unite-view.js';
import {UNITE_POKEMON,uniteMark} from '../js/unite-bonus.js';

test('稼ぐに全ポケモンのボーナス名と条件が1回ずつ並ぶ',()=>{
 const html=unitePanel({unite:{linked:false}});
 for(const p of UNITE_POKEMON){assert.equal(html.split('<b>'+p.name+'</b>').length,2,p.name);assert.ok(html.includes(p.title),p.title);}
 assert.equal(uniteMark({stat:'d',mark:85000}),'与えたダメージ8.5万以上');
});
test('未登録なら登録欄、登録済みなら名前と状態だけを出す',()=>{
 assert.equal(unitePanel({}),'','an older server without the link status shows nothing');
 const empty=unitePanel({unite:{linked:false}},{'unite-trainer':'"><b>'});
 assert.match(empty,/data-action="unite-link"/);assert.doesNotMatch(empty,/"><b>"/);
 assert.match(unitePanel({unite:{linked:false}},{},true),/disabled>探しています…/);
 const linked=unitePanel({unite:{linked:true,name:'<i>ねこ',error:null,waiting:true,wins:0,losses:0}});
 assert.doesNotMatch(linked,/unite-link"|<i>/);assert.match(linked,/&lt;i&gt;ねこ で登録済み/);assert.match(linked,/次に終わったランクマからKPが入る/);
 assert.match(unitePanel({unite:{linked:true,name:'ねこ',error:null,waiting:false,wins:3,losses:0}}),/3連勝中/);
 assert.match(unitePanel({unite:{linked:true,name:'ねこ',error:'private_profile',waiting:true,wins:0,losses:0}}),/非公開/);
});
