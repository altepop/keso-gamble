// Small dot pictures for the entrances: what the page is, at a glance, in the same lamps as the board.
const INK={b:'#c98a4b',d:'#7a4a22',k:'#04070c',w:'#e8f0ff',y:'#ffc93c',g:'#ff6257',s:'#ffd0a1',c:'#4f8dff',m:'#c3cede',t:'#5fe0ff',l:'#d8fbff',p:'#b07cff'};
const ART={
 casino:['.wwwwwwwwwwww.','wwwwwwwwwwwwww','wwggwwwwwwggww','wwggwwwwwwggww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwggwwwwww','wwwwwwggwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwggwwwwwwggww','wwggwwwwwwggww','wwwwwwwwwwwwww','.wwwwwwwwwwww.'],
 fund:['......ww......','.....wwww.....','....wwwwww....','....wwccww....','....wcttcw....','....wwccww....','....wwwwww....','...gwwwwwwg...','..ggwwwwwwgg..','..ggwwwwwwgg..','..g..wwww..g..','.....yyyy.....','......yy......','......gg......'],
 // What backing a クラウドファンディング project gives.
 joke:['..............','..........yy..','........yyyy..','......yyyyyy.g','.yyyyyyyyyyy..','.yyyyyyyyyyygg','.yyyyyyyyyyy..','.yyyyyyyyyyy.g','..kyyyyyyyyy..','..dd....yyyy..','..dd......yy..','..ddd.........','...dd.........','..............'],
 ichigeki:['...wwwwwwwww..','..wwwwwwwwwww.','..wwwwwgwwwww.','..wwwwggwwwww.','..wwwwgggwwww.','..wwwggggwwww.','..wwgggyggwww.','..wwggyyggwww.','..wwggyyggwww.','..wwwgyygwwww.','..wwwwggwwwww.','..wwwwwwwwwww.','..wwwwwwwwwww.','...wwwwwwwww..'],
 fame:['..............','......yy......','......yy......','y....yyyy....y','yy...yyyy...yy','yyy.yyyyyy.yyy','yyyyyyyyyyyyyy','yyyyyyyyyyyyyy','yygyyyccyyygyy','yyyyyyccyyyyyy','yyyyyyyyyyyyyy','.dddddddddddd.','.yyyyyyyyyyyy.','..............'],
 goods:['.....dddd.....','....ssssss....','...ssssssss...','...skssssks...','...ssssssss...','....ssggss....','.....ssss.....','..gggggggggg..','.ggggyyyygggg.','.s.gggggggg.s.','...gggggggg...','...gggggggg...','....ss..ss....','....dd..dd....'],
 set:['...yy....yy...','..yyyy..yyyy..','..yy.yyyy.yy..','...yyyyyyyy...','gggggyyyyggggg','gggggyyyyggggg','gggggyyyyggggg','.ggggyyyygggg.','.ggggyyyygggg.','.ggggyyyygggg.','.ggggyyyygggg.','.ggggyyyygggg.','.ggggyyyygggg.','.ggggyyyygggg.'],
 race:['.......bb.....','......bbbd....','.....bbbbbd...','....bbbbbbbd..','...bbkbbbbbdd.','..bbbbbbbbbbd.','.bbbbbbbbbbbdd','bbbbbbbbbbbbbd','bkbbbb.bbbbbbd','bbbb..bbbbbbbd','.bb..bbbbbbbbd','....bbbbbbbbbd','...bbbbbbbbbbb','...bbbbbbbbbbb'],
 duels:['w............w','ww..........ww','www........www','.www......www.','..www....www..','...www..www...','....wwwwww....','.....wwww.....','....wwwwww....','.y.www..www.y.','.yyww....wwyy.','..yy......yy..','.yyyy....yyyy.','yy..y....y..yy'],
 market:['..........gggg','...........ggg','..........gggg','.........gg..g','...g....gg....','..ggg..gg.....','.gg.gggg..ccc.','gg...gg...ccc.','..........ccc.','.....ccc..ccc.','.....ccc..ccc.','ccc..ccc..ccc.','ccc..ccc..ccc.','ccc..ccc..ccc.'],
 play:['....y.yy.y....','....yyyyyy....','.....yyyy.....','.....dddd.....','....yyyyyy....','...yyyyyyyy...','..yyykyykyyy..','.yyyykykyyyyy.','.yyyykkyyyyyy.','.yyyykykyyyyy.','.yyyykyykyyyy.','.yyyyyyyyyyyy.','..yyyyyyyyyy..','...yyyyyyyy...'],
 directives:['..............','....sss.......','cc.sssss......','ccssssssssssss','ccssssssssssss','ccssssssssssss','ccssssddd.....','ccssssssss....','ccssssddd.....','ccssssssss....','ccssssddd.....','ccsssssss.....','cc.sssss......','..............'],
 stable:['..mmm....mmm..','.mmmm....mmmm.','.mkm......mkm.','.mmm......mmm.','mmm........mmm','mkm........mkm','mmm........mmm','mmm........mmm','mkmm......mmkm','.mmm......mmm.','.mmkm....mkmm.','..mmmmmmmmmm..','...mmkmmkmm...','.....mmmm.....'],
 shop:['..............','..tttttttttt..','.ttlttttttltt.','ttlttlttlttltt','llllllllllllll','.tttlttttlttt.','..ttlttttltt..','..tttlttlttt..','...ttlttltt...','....ttlltt....','....ttlltt....','.....tttt.....','......tt......','..............'],
 relics:['...pppppppp...','....pppppp....','.....pppp.....','.pp.pppppp.pp.','p..pppppppp..p','p.pppppppppp.p','.pyyyyyyyyyyp.','..ypyypyypyy..','..yyyyyyyyyy..','..pppppppppp..','...pppppppp...','....pppppp....','.....pppp.....','...pppppppp...'],
};
export function homeIcon(name){
 const dots=ART[name].flatMap((row,y)=>[...row].map((c,x)=>INK[c]?`<rect x="${x+.06}" y="${y+.06}" width=".88" height=".88" rx=".28" fill="${INK[c]}"/>`:'')).join('');
 return `<svg class="line-icon" viewBox="0 0 14 14" aria-hidden="true">${dots}</svg>`;
}
