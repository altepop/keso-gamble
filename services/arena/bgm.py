"""メイン曲以外の音楽の部品を作る。素材は使わず、全部を式から作る。

使い方: python3 services/arena/bgm.py <メイン曲のmp3>
出力: arena/client/theme.mp3（メイン曲を軽くしたもの）、arena/client/bgm.mp3（4小節の部品をつないだもの）、arena/client/bgm.js（位置）。
部品の組み合わせ方は arena/client/music.js。速さ・調・低音の進み（ド→シ→ミ→ソ）・笛のふしは、メイン曲「KESO ARENA」に合わせてある。
"""
import json, os, re, subprocess, sys
import numpy as np
SR = 32000; BPM = 151.02; ST = 60 / BPM / 4; N = round(64 * ST * SR); EDGE = .05
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../arena/client/')
rng = np.random.default_rng(3)
KEY = {k: i for i, k in enumerate('C C# D D# E F F# G G# A A# B'.split())}
def hz(n): m = re.match(r'([A-G]#?)(\d)', n); return 440 * 2 ** ((KEY[m[1]] + 12 * (int(m[2]) + 1) - 69) / 12)
def t_(n): return np.arange(int(n * SR)) / SR
def band(x, lo=0, hi=0):
    n = len(x) + SR // 4; f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    return np.fft.irfft(np.fft.rfft(x, n) * g, n)[:len(x)]
def noise(n, lo, hi, d, a=.001): t = t_(n); x = band(rng.standard_normal(len(t)), lo, hi); return x / np.abs(x).max() * np.minimum(1, t / a) * np.exp(-t / d)
def drop(f0, f1, n, d, k=.03): t = t_(n); return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / k)) / SR) * np.exp(-t / d) * np.minimum(1, t / .001)
def add(*xs): o = np.zeros(max(map(len, xs))); [o.__setitem__(slice(len(x)), o[:len(x)] + x) for x in xs]; return o
# 打楽器
kick = add(drop(170, 48, .3, .11), .3 * noise(.02, 1500, 6000, .004))
surdo = add(drop(95, 62, .55, .2, .05), .12 * noise(.04, 200, 1200, .012))
taiko = add(drop(150, 72, .7, .2, .04), .4 * drop(260, 120, .2, .05), .35 * noise(.05, 300, 2600, .012))
rim = add(drop(210, 180, .12, .03), .5 * noise(.03, 800, 4000, .007))
tamb = add(.7 * drop(1050, 720, .09, .016, .01), .6 * noise(.05, 1400, 6500, .012))
shake = noise(.07, 5000, 13000, .02, .008)
clap = add(*[np.concatenate([np.zeros(int(a * SR)), noise(.16, 900, 5200, d)]) for a, d in ((0, .006), (.011, .006), (.022, .05))])
agogo = lambda f: add(drop(f, f, .25, .05), .5 * drop(f * 1.51, f * 1.51, .2, .035), .25 * drop(f * 2.7, f * 2.7, .1, .015))
clack = add(drop(1150, 1135, .2, .028), .6 * drop(2725, 2700, .15, .016), .3 * noise(.02, 2000, 9000, .004))
# 楽器。どれも (高さ, 長さ[秒], 前の高さ) → 波形
def bass(f, n, p=None):
    t = t_(n + .03); g = f + ((p or f) - f) * np.exp(-t / .018); ph = 2 * np.pi * np.cumsum(g) / SR
    x = np.tanh(2.6 * (np.sin(ph) + .35 * np.sin(2 * ph) + .12 * np.sin(3 * ph))); return band(x, 30, 1500) * np.minimum(1, t / .003) * np.exp(-t / .5) * np.clip((n + .03 - t) / .03, 0, 1)
def flute(f, n, p=None):
    """篠笛。息の音、少し下からのすくい、遅れて入るゆれ。"""
    t = t_(n + .05); vib = 1 + .009 * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - .16) / .2, 0, 1); g = f * vib * (1 - .05 * np.exp(-t / .016)); ph = 2 * np.pi * np.cumsum(g) / SR
    x = np.sin(ph) + .32 * np.sin(2 * ph) + .16 * np.sin(3 * ph) + .05 * np.sin(4 * ph); br = band(rng.standard_normal(len(t)), f * .9, f * 2.6); br /= np.abs(br).max()
    e = np.minimum(1, t / .018) * np.clip((n + .05 - t) / .05, 0, 1) * (.82 + .18 * np.exp(-t / .08)); return (x * .62 + br * (.16 + .5 * np.exp(-t / .02))) * e
def koto(f, n, p=None):
    L = max(2, round(SR / f)); x = np.zeros(int(.9 * SR)); b = band(rng.uniform(-1, 1, L), 0, 5500); x[:L] = b - b.mean(); d = .996 if f < 400 else .993
    for i in range(L, len(x), L):
        k = min(L, len(x) - i); q = x[i - L:i]; x[i:i + k] = (d * (.55 * q + .45 * np.roll(q, 1)))[:k]
    x = np.interp(np.arange(len(x)) * (f * L / SR), np.arange(len(x)), x); return x / np.abs(x).max() * np.exp(-t_(.9) / .32)[:len(x)]
def voice(f, n, p=None):
    """人の声に似せた掛け声。「エ」から「オ」へ口の形が動く。"""
    t = t_(n + .03); ph = np.cumsum(f * (1 + .03 * np.exp(-t / .03))) / SR; o = np.zeros(len(t)); k = np.clip(t / max(.05, n * .7), 0, 1)
    for h in range(1, 22):
        q = h * f
        if q > 5000: break
        o += np.sin(2 * np.pi * h * ph) / h ** .5 * sum(g * np.exp(-((q - (a + (b - a) * k)) / w) ** 2) for a, b, w, g in ((500, 430, 130, 1), (1900, 850, 220, .6), (2600, 2500, 300, .25)))
    return o * np.minimum(1, t / .006) * np.clip((n + .03 - t) / .03, 0, 1) + .25 * np.pad(noise(.03, 2200, 7000, .008), (0, max(0, len(t) - int(.03 * SR))))[:len(t)]
def marimba(f, n, p=None): return add(drop(f, f, .7, .17), .3 * drop(f * 3.93, f * 3.93, .2, .03), .06 * noise(.02, 1000, 5000, .004))
def pizz(f, n, p=None): t = t_(.4); ph = 2 * np.pi * f * t; return sum(np.sin(k * ph) / k ** 1.3 * np.exp(-t * k ** .7 / .09) for k in range(1, 9)) * np.minimum(1, t / .002)
def square(f, n, p=None): t = t_(n); return band(np.sign(np.sin(2 * np.pi * f * t)) * .6, 200, 3800) * np.minimum(1, t / .004) * np.exp(-t / .12) * np.clip((n - t) / .01, 0, 1)
def pad(f, n, p=None): t = t_(n); return sum(np.sin(2 * np.pi * f * m * t + m) * g for m, g in ((1, 1), (1.004, .8), (2, .25), (.5, .5))) * np.minimum(1, t / .35) * np.clip((n - t) / .3, 0, 1)
# 置き方。1小節は16マス、部品は4小節。終わりからはみ出した響きは、頭へ回して切れ目をなくす。
def put(o, x, step, g=1): i = (int(round(step * ST * SR)) + np.arange(len(x))) % N; np.add.at(o, i, g * x)
def beat(o, x, pat, g=1):
    """pat は x/o/. の列。x は強く、o は弱く。短ければくり返す。"""
    pat = pat.replace(' ', ''); [put(o, x, i, g * (1 if pat[i % len(pat)] == 'x' else .45)) for i in range(64) if pat[i % len(pat)] != '.']
def tune(o, inst, notes, g=1):
    """'マス:音:長さ' を空白で並べる。"""
    p = None
    for w in notes.split(): s, n, l = w.split(':'); f = hz(n); put(o, inst(f, float(l) * ST * .94, p), float(s), g); p = f
def echo(x, steps, g): return x + g * np.roll(x, int(steps * ST * SR)) + g * g * np.roll(x, int(2 * steps * ST * SR))
PART = {}
def part(level):
    def w(f): o = np.zeros(N); r = f(o); PART[f.__name__] = (level, o if r is None else r); return f
    return w
@part(-15)
def samba(o):
    beat(o, kick, 'x..x..x...x..x..', .8); beat(o, surdo, '........x.......x.......x...x...', .8); beat(o, tamb, 'x.x.xx.x.x.xx.x.', .34); beat(o, shake, 'xoxo', .2); beat(o, clap, '....x.......x...', .4)
    for s, f in ((48, 880), (51, 880), (54, 660), (58, 880), (60, 660)): put(o, agogo(f), s, .22)
@part(-14)
def matsuri(o):
    beat(o, kick, 'x..x..x...x..x..', .7); beat(o, taiko, 'x.....x...x..... x.....x...x.x.x. x.....x...x..... x..x..x.x.x.xxxx', .75); beat(o, rim, '..o.x.o...o.x.oo', .35); beat(o, clap, '....x.......x...', .5); beat(o, shake, 'xoxo', .16)
@part(-14)
def rush(o):
    beat(o, kick, 'x...x...x...x...', .85); beat(o, taiko, 'x..x..x.x..x..x. x..x..x.xxx.xxx.', .7); beat(o, rim, 'oooooooooooooooo', .3); beat(o, clap, '....x.......x..x', .5); beat(o, tamb, 'x.xxx.xx', .3); [put(o, clack, s, .35) for s in (0, 32, 56, 60)]
@part(-15)
def drop_(o): tune(o, bass, '0:C2:3 3:C2:2 6:C3:3 10:C2:3 14:B1:4 19:B1:2 22:E2:4 27:E2:1 29:G1:3 32:C2:3 35:C2:2 38:C3:3 42:C2:2 44:C3:1 46:B1:4 51:B1:2 54:E2:3 58:E2:1 59:G1:2 61:A1:1 62:B1:2', 1)
@part(-15)
def creep(o): tune(o, bass, '0:E2:2 6:E2:1 7:E2:2 12:G2:2 14:E2:2 16:E2:2 22:E2:2 26:D2:2 28:B1:3 32:E2:2 38:E2:1 39:E2:2 44:G2:2 46:A2:2 48:A#2:2 52:A2:2 54:G2:2 58:D2:2 60:D#2:3', 1)
@part(-17)
def fue(o): tune(o, flute, '0:E5:2 2:B5:4 6:A5:3 9:D6:2 11:B5:4 15:G5:1 16:A5:6 22:G5:2 24:B5:2 26:F#5:2 28:D5:2 30:B4:4 34:D5:2 36:E5:5 42:A5:2 44:B5:1 45:A5:2 48:D6:3 51:C6:2 53:A5:3 56:B5:7'); return echo(o, 3, .22)
@part(-17)
def kotae(o): tune(o, flute, '0:B5:2 2:E6:4 8:D6:2 10:B5:2 12:A5:4 16:G5:2 18:A5:4 24:B5:6 32:B5:2 34:E6:4 40:D6:2 42:B5:2 44:A5:3 48:G5:2 50:A5:2 52:B5:2 54:D6:2 56:E6:6'); return echo(o, 3, .2)
@part(-19)
def koe(o):
    for a in (0, 32): tune(o, voice, ' '.join(f'{s + a}:{n}:{l}' for s, n, l in ((0, 'E4', 1.5), (2, 'G4', 3), (8, 'B3', 1.5), (10, 'B3', 1.5), (13, 'A3', 2), (16, 'B3', 1.5), (18, 'D4', 3), (23, 'B3', 1), (24, 'B3', 1.5), (26, 'E4', 4))))
    return echo(o, 2, .18)
@part(-18)
def koto_(o):
    for a, ns in ((0, 'E4 G4 B4 E5 B4 G4 C4 E4 G4 B4 E5 G5 E5 B4'), (14, 'D#4 F#4 B4 D#5 B4 F#4 D#4 F#4'), (22, 'E4 G4 B4 E5 B4 G4 E4'), (29, 'D4 G4 B4')):
        for k in (0, 32): [put(o, koto(hz(n), .2), a + i + k, 1 if i % 3 == 0 else .6) for i, n in enumerate(ns.split())]
    return echo(o, 3, .25)
@part(-18)
def semaru(o):
    for b, ns in enumerate(('E5 . E5 G5 . E5 A5 . E5 B5 . A5 G5 . E5 .', 'D5 . D5 F#5 . D5 A5 . D5 B5 . A5 F#5 . D5 .', 'E5 . E5 G5 . E5 A5 . E5 B5 . D6 B5 . A5 .', 'G5 . A5 B5 . A5 B5 . D6 E6 . E6 E6 E6 E6 .')):
        for i, n in enumerate(ns.split()):
            if n != '.': put(o, square(hz(n), ST * .9), b * 16 + i, .5); put(o, koto(hz(n), .2), b * 16 + i, .6)
@part(-17)
def shinobi(o):
    tune(o, pizz, '0:E3:1 4:G3:1 6:E3:1 10:A3:1 12:A#3:1 14:B3:1 22:B3:1 24:A#3:1 26:A3:1 28:G3:1 30:E3:1 32:E3:1 36:G3:1 38:E3:1 42:A3:1 44:A#3:1 46:B3:1 48:D4:1 50:B3:1 52:A3:1 54:G3:1 56:E3:1 58:D3:1 60:D#3:1'); tune(o, pizz, '2:E4:1 8:E4:1 18:G4:1 34:E4:1 40:E4:1 62:B4:1', .5); return echo(o, 3, .2)
@part(-19)
def machi(o):
    beat(o, clack, 'x.......x.......', .5); beat(o, shake, '..o...o...o...oo', .3); beat(o, surdo, 'x.....x.........', .7); tune(o, pizz, ' '.join(f'{s}:{n}:1' for b, n in ((0, 'E3'), (16, 'E3'), (32, 'C3'), (48, 'D3')) for s in (b, b + 3, b + 6, b + 10, b + 12)), .7)
    for b, c in ((0, 'E4 B4'), (32, 'C4 G4'), (48, 'D4 A4')): [put(o, pad(hz(n), (32 if b == 0 else 16) * ST), b, .22) for n in c.split()]
@part(-19)
def yasumi(o):
    beat(o, shake, 'x.o.x.oo', .22); beat(o, surdo, 'x.....x...x.....', .5); beat(o, rim, '....x.......x...', .25)
    for b, r, ns in ((0, 'C3', 'E4 G4 B4 G4 E5 B4'), (16, 'D3', 'F#4 A4 D5 A4 F#5 D5'), (32, 'B2', 'D4 F#4 A4 F#4 D5 B4'), (48, 'E3', 'E4 G4 B4 G4 D5 B4')):
        tune(o, pizz, f'{b}:{r}:1 {b + 6}:{r}:1 {b + 10}:{r}:1', .8); [put(o, marimba(hz(n), .2), b + s, .6) for s, n in zip((0, 3, 6, 8, 11, 14), ns.split())]
    return echo(o, 3, .2)
def rms(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
def write(x, name, rate): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', rate, '-write_xing', '0', OUT + name], input=x.astype(np.float32).tobytes(), check=True)
def main():
    e = int(EDGE * SR); mark = np.zeros(int(.25 * SR)); mark[int(.1 * SR):int(.104 * SR)] = .9; seq = [mark]; at = {}; pos = len(mark)
    for name, (lv, x) in PART.items():
        x = band(x, 28, 0); x = x * 10 ** ((lv - 6 - rms(x)) / 20); pk = np.abs(x).max(); x = np.tanh(x / .8) * .8 if pk > .7 else x
        w = np.concatenate([x[-e:], x, x[:e]]); at[name.rstrip('_')] = round((pos + e) / SR, 5); seq += [w, np.zeros(int(.03 * SR))]; pos += len(w) + int(.03 * SR)
        print(f'{name:9s} 平均{rms(x):6.1f}dB 山{np.abs(x).max():.2f} 継ぎ目{abs(x[0] - x[-1]):.3f}')
    write(np.concatenate(seq), 'bgm.mp3', '56k')
    open(OUT + 'bgm.js', 'w').write(f'// services/arena/bgm.py が作る。手で直さない。\n/** 部品の始まり（秒）。どれも LEN 秒＝4小節。前後に EDGE 秒の余りがある。 */\nexport const MARK=.1,EDGE={EDGE},LEN={N / SR:.6f},AT={json.dumps(at, separators=(",", ":"))};\n')
    if len(sys.argv) > 1: subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', sys.argv[1], '-map', '0:a', '-map_metadata', '-1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '72k', '-joint_stereo', '1', OUT + 'theme.mp3'], check=True)
if __name__ == '__main__': main()
