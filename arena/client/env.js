// 対戦サーバーの接続先。空のままなら CPU 戦だけを表示する。
// services/arena/server.mjs から開いた時（localhost と社内 LAN）は同じホストへ自動で接続する。Cloudflare版（services/arena-cloud）は、このファイルを自分で作って返す。
window.ARENA_SERVER='';
// 遊べるのは、Discordで本人を確かめる対戦サーバーだけ。ソース置き場（GitHub Pages）から開いた時は、そこへ移る。
if(location.hostname.endsWith('.github.io'))location.replace('https://keso-arena-lab.keso-arena.workers.dev/');
