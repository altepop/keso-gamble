# KESO ARENA の効果音

73種類。フリー素材を重ねて加工したものと、式から作ったもの（ホイッスル・歓声・太鼓・拍子木・鐘など）を、`services/arena/se.py` が `arena/client/se.mp3` と `arena/client/se.js` にまとめる。

## 素材（すべて CC0。表記の義務はないが、出どころを残す）

2027-01-01 に各ページで CC0 と確かめて取得。

| 素材集 | 作者 | ページ |
|---|---|---|
| 100 CC0 SFX | rubberduck | https://opengameart.org/content/100-cc0-sfx |
| 75 CC0 breaking / falling / hit sfx | rubberduck | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx |
| 25 CC0 bang / firework SFX | rubberduck | https://opengameart.org/content/25-cc0-bang-firework-sfx |
| 80 CC0 RPG SFX | rubberduck | https://opengameart.org/content/80-cc0-rpg-sfx |
| 100 CC0 metal and wood SFX | rubberduck | https://opengameart.org/content/100-cc0-metal-and-wood-sfx |
| 50 RPG sound effects | Kenney | https://opengameart.org/content/50-rpg-sound-effects |
| 54 Casino sound effects | Kenney | https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips |
| Interface Sounds | Kenney | https://opengameart.org/content/interface-sounds |
| 7 Eating Crunches | StarNinjas | https://opengameart.org/content/7-eating-crunches |
| Applause in a large hall or church | eXpl0it3r | https://opengameart.org/content/applause-in-a-large-hall-or-church |

## 直し方

1. 上の素材を1つのフォルダに展開する（`75 CC0…` と `25 CC0…` を含め、ファイル名で探すので並べ方は自由）。
2. `services/arena/se.py` の表 `S` で、音の名前ごとに「大きさ」と「重ねる素材」を変える。
3. `python3 services/arena/se.py <フォルダ> v` で作り直す。大きさ・長さ・使った素材が出る。

- 音のファイルを読み終わるまでと、読めなかった時は、`sfx.js` の合成音が代わりに鳴る。
- 自分以外の音は、離れるほど小さくし、画面の左右に合わせて鳴らす。
- Freesound は自動での検索を断っているので使っていない。

# 音楽

- メイン曲「KESO ARENA」：オーナーがSunoで制作（2027-01-01 受け取り、151BPM、54小節）。ロビーで流れる。原音は `music/assets/keso-arena.mp3`、ゲーム用に軽くしたものが `arena/client/theme.mp3`。
- ほかの場面の曲：`services/arena/bgm.py` が式から作る13の部品（4小節ずつ）を、`arena/client/music.js` の `SCENES` が重ねて組む。速さ・低音の進み（ド→シ→ミ→ソ）・出だしの笛のふしをメイン曲に合わせた。素材は使っていない。

| 場面 | 名前 |
|---|---|
| ロビー・キャラ・設定 | メイン曲 |
| キャラ選び（15秒） | pick |
| ケソストライカー | ball |
| 金庫破り | vault |
| 残り30秒・延長 | rush（小節の頭で切り替わる） |
| 訓練場・案内・お手本・結果 | rest |

作り直し：`python3 services/arena/bgm.py music/assets/keso-arena.mp3`。並びだけなら `SCENES` を直す。
公開先は圧縮後3MBが上限。音のファイルは文字に直さず、そのままの形で送る（`services/arena-cloud/pack.mjs`）。
