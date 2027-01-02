// 動きの記録の置き場所。対戦サーバーのDurable Objectの中だけに置き、本番のD1には書かない。
const KEEP=20000;
export function trackStore(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS arena_tracks(n INTEGER PRIMARY KEY AUTOINCREMENT,row TEXT NOT NULL)');
 return {save:row=>{sql.exec('INSERT INTO arena_tracks(row) VALUES(?)',JSON.stringify(row));sql.exec('DELETE FROM arena_tracks WHERE n<=(SELECT max(n) FROM arena_tracks)-?',KEEP);},
  read:()=>sql.exec('SELECT row FROM arena_tracks ORDER BY n DESC LIMIT 5000').toArray().map(r=>JSON.parse(r.row))};
}
