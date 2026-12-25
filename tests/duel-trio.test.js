import test from 'node:test';
import assert from 'node:assert/strict';
import {trioPlayTurn,trioMove,trioWinner,trioCpuChoice} from '../js/duel-trio.js';
test('new game begins with legal human move and strong CPU reply without KP state',()=>{
 const state=trioPlayTurn('.........',4,'strong');
 assert.equal(state.board.length,9);
 assert.equal(state.board[4],'X');
 assert.equal([...state.board].filter(x=>x==='O').length,1);
 assert.equal(state.winner,null);
 assert.deepEqual(Object.keys(state).sort(),['board','cpuCell','winner']);
});
test('normal and strong CPU win immediately and block immediate loss',()=>{
 assert.equal(trioCpuChoice('OO.XX...X','strong'),2);
 assert.equal(trioCpuChoice('XX..O....','normal',()=>.9),2);
 assert.equal(trioCpuChoice('XX..O....','strong'),2);
});
test('strong CPU never loses from an empty board against any legal human sequence',()=>{
 const visited=new Set();
 function explore(board){
  if(visited.has(board))return;visited.add(board);
  const w=trioWinner(board);
  assert.notEqual(w,'X','strong CPU lost: '+board);
  if(w)return;
  for(let i=0;i<9;i++)if(board[i]==='.'){
   const next=trioPlayTurn(board,i,'strong');
   assert.notEqual(next.winner,'X','strong CPU lost at '+board+' / '+i);
   explore(next.board);
  }
 }
 explore('.........');
 assert.ok(visited.size>20);
});
test('invalid cells, turns, corrupt boards, random values fail closed',()=>{
 assert.throws(()=>trioMove('.........',9,'X'));
 assert.throws(()=>trioMove('.........',0,'O'));
 assert.throws(()=>trioWinner('..X'));
 assert.throws(()=>trioCpuChoice('.........'));
 assert.throws(()=>trioCpuChoice('X........','easy',()=>1));
});
test('the normal CPU overlooks a threat sometimes, always takes its own win, and can be beaten by careful play',()=>{
 assert.notEqual(trioCpuChoice('XX..O....','normal',()=>.3),2);
 assert.equal(trioCpuChoice('OO.XX...X','normal',()=>.1),2);
 assert.throws(()=>trioCpuChoice('X........','normal',()=>1));
 let seed=1;const random=()=>(seed=seed*16807%2147483647)/2147483647;
 const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
 const finish=(board,p)=>lines.map(l=>l.filter(i=>board[i]===p).length===2&&l.find(i=>board[i]==='.')).find(i=>Number.isInteger(i));
 let wins=0,losses=0;
 for(let g=0;g<2000;g++){
  let board='.........',winner=null;
  while(!winner){const cell=finish(board,'X')??finish(board,'O')??[0,8,2,6,4,1,3,5,7].find(i=>board[i]==='.');({board,winner}=trioPlayTurn(board,cell,'normal',random));}
  wins+=winner==='X';losses+=winner==='O';
 }
 assert.ok(wins>1000&&wins<1700,`wins ${wins}`);assert.ok(losses<100,`losses ${losses}`);
});
