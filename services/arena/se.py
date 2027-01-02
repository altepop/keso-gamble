"""効果音を1つの音声ファイルにまとめる。

使い方: python3 services/arena/se.py <素材フォルダ>
素材はすべて CC0。入手先は docs/ARENA_SOUNDS.md。素材フォルダの下のどこに置いてもファイル名で見つける。
出力: arena/client/se.mp3（全部の音をつないだもの）と arena/client/se.js（それぞれの位置）。
先頭に短い合図の音を入れてある。MP3は読み込む機種によって頭がずれるので、画面側はこの合図を探して位置を合わせる。
"""
import glob, json, math, os, subprocess, sys
import numpy as np
SR = 32000
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../arena/client/')
SRC = {os.path.basename(f): f for f in glob.glob(sys.argv[1] + '/**/*', recursive=True) if f.endswith(('.ogg', '.wav'))}
rng = np.random.default_rng(7)
used = set()

def t_(n): return np.arange(int(n * SR)) / SR
def band(x, lo=0, hi=0):
    """なだらかな帯域フィルター。"""
    n = len(x) + SR // 4; f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    return np.fft.irfft(np.fft.rfft(x, n) * g, n)[:len(x)]
def clip(name, pitch=1, at=0, cut=0, lo=0, hi=0, start=0):
    """素材を読む。pitch は速さごと変える高さ。頭の無音は切る。"""
    used.add(name)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', SRC[name], '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float); x = x[int(start * SR):]
    a = np.abs(x); x = x[max(0, int(np.argmax(a > a.max() * .06)) - 60):]
    if pitch != 1: x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    if cut: x = x[:int(cut * SR)].copy(); k = min(len(x), int(.04 * SR)); x[-k:] *= np.linspace(1, 0, k)
    if lo or hi: x = band(x, lo, hi)
    return pad(x / max(1e-6, np.abs(x).max()), at)
def pad(x, at): return np.concatenate([np.zeros(int(at * SR)), x])
def env(n, d, a=.002): t = np.arange(n) / SR; return np.minimum(1, t / a) * np.exp(-t / d)
def tone(f0, f1, n, d=None, kind='sin', at=0, vib=0, a=.002):
    """f0 から f1 へ動く音。kind: sin / tri / saw / sq / bell（鐘のように倍音が先に消える）"""
    t = t_(n); f = f0 * (f1 / f0) ** (t / n) * (1 + vib * np.sin(2 * np.pi * 7 * t)); p = 2 * np.pi * np.cumsum(f) / SR; d = d or n / 4
    if kind == 'bell': x = sum(g * np.sin(p * m) * np.exp(-t / (d / m ** .8)) for m, g in [(1, 1), (2, .45), (3.01, .25), (5.2, .12)]); return pad(x * np.minimum(1, t / a), at)
    hs = {'sin': [(1, 1)], 'tri': [(k, (-1) ** (k // 2) / k ** 2) for k in range(1, 12, 2)], 'saw': [(k, 1 / k) for k in range(1, 24)], 'sq': [(k, 1 / k) for k in range(1, 22, 2)]}[kind]
    return pad(sum(g * np.sin(p * m) * (f * m < SR * .45) for m, g in hs) * env(len(t), d, a), at)
def hiss(n, lo, hi, d=None, at=0, a=.002): x = band(rng.standard_normal(int(n * SR)), lo, hi); return pad(x / np.abs(x).max() * env(len(x), d or n / 4, a), at)
def sweep(n, f0, f1, at=0, q=.35, peak=.5):
    """通りすぎる風。狭い帯域が f0 から f1 へ動き、途中でふくらむ。"""
    x = np.zeros(int(n * SR)); m = 24; w = len(x) // m * 2; h = np.hanning(w)
    for i in range(m - 1):
        f = f0 * (f1 / f0) ** (i / (m - 2)); s = i * w // 2; y = band(rng.standard_normal(w), f * (1 - q), f * (1 + q)); x[s:s + w] += y / (np.abs(y).max() + 1e-9) * h
    k = np.linspace(0, 1, len(x)); return pad(x * np.where(k < peak, (k / peak) ** 1.5, ((1 - k) / (1 - peak)) ** 1.5), at)
def mix(*layers):
    """(音量, 波形) を重ねる。"""
    n = max(len(x) for _, x in layers); o = np.zeros(n)
    for g, x in layers: o[:len(x)] += g * x
    return o
def taiko(f=75, n=.8, at=0): return pad(mix((1, tone(f * 2.1, f, n, n / 3.2)), (.35, tone(f * 3.3, f * 1.6, .18, .05)), (.45, hiss(.05, 300, 2600, .012))), at)
def clack(f=1150, at=0): return pad(mix((1, tone(f, f * .985, .2, .028)), (.6, tone(f * 2.37, f * 2.35, .15, .016)), (.3, hiss(.02, 2000, 9000, .004))), at)
def whistle(n, at=0):
    """ホイッスル。中の玉が転がる細かいふるえが要。"""
    t = t_(n); r = .5 + .5 * np.sin(2 * np.pi * 43 * t); p = 2 * np.pi * np.cumsum(2850 + 130 * r) / SR
    x = (np.sin(p) + .5 * np.sin(p * 1.13) + .12 * np.sin(2 * p)) * (.45 + .55 * r) + .25 * band(rng.standard_normal(len(t)), 2300, 5000)
    return pad(x * np.minimum(1, t / .012) * np.minimum(1, (n - t) / .05), at)
def crowd(n, lo=170, hi=360, rise=1.12, att=.25, people=46, vowel=((800, 1), (1250, .7), (2700, .25)), at=0):
    """大勢の声。一人ずつ高さと出だしをずらし、母音の響きを付ける。"""
    t = t_(n); x = np.zeros(len(t))
    for _ in range(people):
        f0 = rng.uniform(lo, hi) * (1.6 if rng.random() < .35 else 1); s = rng.uniform(0, .18); e = np.clip((t - s) / rng.uniform(att * .5, att), 0, 1) * np.exp(-np.maximum(0, t - s - att) / rng.uniform(n * .25, n * .6))
        f = f0 * (1 + (rise - 1) * np.sin(np.minimum(1, t / (n * .5)) * np.pi / 2)) * (1 + .02 * np.sin(2 * np.pi * rng.uniform(4, 7) * t + rng.uniform(0, 6))); p = np.cumsum(f) / SR + rng.random(); x += (2 * (p % 1) - 1) * e
    x += band(rng.standard_normal(len(t)), 500, 3500) * people * .12 * np.minimum(1, t / att) * np.exp(-t / (n * .45))
    y = sum(g * band(band(x, c * .78), 0, c * 1.25) for c, g in vowel); return pad(y / np.abs(y).max() * np.minimum(1, (n - t) / .15), at)
def notes(ns, gap, n=.3, kind='bell', k=1): return mix(*[(1 if i < len(ns) - 1 else 1.1, tone(f * k, f * k, n * (1.8 if i == len(ns) - 1 else 1), at=i * gap, kind=kind)) for i, f in enumerate(ns)])
def coins(k=4, gap=.045, at=0): return mix(*[(.8, tone(f, f, .35, .07, 'bell', at=at + i * gap)) for i, f in enumerate([2093, 2637, 3136, 2794, 3520, 4186, 3729, 4699][:k])])
def wheel(n=3.2, turns=6, step=30):
    """ルーレットの回転に合わせて、だんだん遅くなるカチカチ。画面の動き cubic-bezier(.12,.75,.12,1) と同じ進み方。"""
    u = np.linspace(0, 1, 4000); b = lambda p1, p2: 3 * (1 - u) ** 2 * u * p1 + 3 * (1 - u) * u ** 2 * p2 + u ** 3; X, Y = b(.12, .12), b(.75, 1); ts = np.interp(np.arange(step, turns * 360, step) / (turns * 360), Y, X) * n; o = np.zeros(int((n + .1) * SR)); last = -1
    for t in ts:
        if t - last < .028: continue
        last = t; c = mix((1, tone(1900, 1500, .03, .006)), (.5, hiss(.012, 2500, 9000, .003))) * (.45 + .55 * t / n); i = int(t * SR); m = min(len(c), len(o) - i); o[i:i + m] += c[:m]
    return o
C5, D5, E5, G5, A5, C6, D6, E6, G6, A6 = 523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760

# 名前: (大きさ, 波形)。大きさは一番うるさい50ミリ秒の強さ。自分に関わる音ほど大きく、他人の音は小さく。
S = {
 # 当たった・倒した
 'hit': (.30, lambda: mix((1, clip('bfh1_hit_08.ogg', 1.25, cut=.16)), (.5, clip('plop_01.ogg', 1.5, cut=.1)), (.35, tone(1400, 700, .07, .02)))),
 'hit2': (.30, lambda: mix((1, clip('bfh1_hit_06.ogg', 1.5, cut=.16)), (.5, clip('plop_01.ogg', 1.7, cut=.1)), (.35, tone(1550, 760, .07, .02)))),
 'hit3': (.30, lambda: mix((1, clip('bfh1_hit_03.ogg', .9, cut=.16)), (.5, clip('plop_01.ogg', 1.35, cut=.1)), (.35, tone(1300, 660, .07, .02)))),
 'hurt': (.34, lambda: mix((1, clip('bfh1_wood_hit_02.ogg', .95, cut=.22)), (.6, clip('hit_03.ogg', .8, cut=.2)), (.4, tone(240, 90, .16, .05, 'saw')))),
 'far': (.07, lambda: clip('bfh1_hit_08.ogg', 1.5, cut=.1, hi=1800)),
 'ko': (.42, lambda: mix((1, clip('bang_03.ogg', 1.15, cut=.5)), (.8, clip('wood_slam_04.ogg', .9, cut=.3)), (.55, notes([E5, A5, E6], .065, .22)))),
 'down': (.16, lambda: mix((1, clip('bfh1_falling_01.ogg', 1, cut=.4)), (.6, tone(420, 70, .35, .1, 'tri')))),
 'dead': (.36, lambda: mix((1, clip('bang_10.ogg', .7, cut=.6, hi=1500)), (.7, tone(330, 320, .22, .08, 'tri')), (.7, tone(247, 240, .22, .08, 'tri', at=.15)), (.8, tone(185, 88, .5, .16, 'tri', at=.3)))),
 'assist': (.24, lambda: notes([A5, E6], .075, .2)),
 # 武器
 'shot_vdk': (.22, lambda: mix((1, clip('shot_03.ogg', 1.35, cut=.11)), (.5, tone(950, 380, .06, .018, 'tri')))),
 'shot_ishihara': (.28, lambda: mix((1, clip('shot_01.ogg', .8, cut=.26)), (.8, clip('slam_06.ogg', 1.2, cut=.2)), (.4, hiss(.14, 900, 6000, .04)))),
 'shot_chiba': (.20, lambda: mix(*[(1, clip('chips-stack-2.ogg', 1.05 + i * .08, at=i * .035, cut=.08, lo=900)) for i in range(3)], (.5, sweep(.12, 1400, 3200)))),
 'shot_matsumoto': (.22, lambda: mix((1, tone(392, 440, .3, .1, 'tri', vib=.02, a=.015)), (.7, tone(588, 660, .3, .09, vib=.02, a=.015)), (.25, crowd(.3, 300, 420, att=.03, people=6)))),
 'shot_fujimura': (.24, lambda: mix((1, sweep(.24, 900, 2600, peak=.3)), (.7, clip('blade_01.ogg', 1.1, cut=.25)), (.35, tone(1800, 1700, .2, .05, 'bell')))),
 'snipe': (.38, lambda: mix((1, clip('cannon_05.ogg', 1, cut=.55)), (.9, clip('bang_09.ogg', 1.1, cut=.5)), (.5, tone(190, 48, .35, .1)), (.3, clip('metalLatch.ogg', 1, at=.36)))),
 'shot_mechael': (.24, lambda: mix((1, clip('card-shove-1.ogg', 1.5, cut=.3)), (.8, clip('bookFlip2.ogg', 1.5, cut=.25)), (.5, tone(300, 150, .12, .04, 'tri')))),
 'shot_nagoya': (.24, lambda: mix((1, clip('splash_01.ogg', 1.2, cut=.32)), (.6, tone(320, 760, .16, .06, a=.01)))),
 'swing': (.24, lambda: mix((1, sweep(.19, 2400, 700, peak=.4)), (.4, hiss(.1, 400, 1400, .03, at=.03)))),
 'empty': (.14, lambda: clip('switch_01.ogg', 1.3, cut=.09)),
 # ウルト。まず鳴る合図と、技ごとの音
 'charged': (.24, lambda: mix((1, notes([A5, C6, E6], .055, .25)), (.35, sweep(.35, 1500, 6000, peak=.8)))),
 'sup_diamond': (.34, lambda: mix((1, coins(6, .05)), (.8, sweep(.5, 700, 5200, peak=.7)), (.5, clip('glass_005.ogg', 1, at=.1)))),
 'sup_horse': (.38, lambda: mix(*[(1 if i % 3 == 0 else .7, clip('wood_hit_05.ogg', 1.0 + (i % 3) * .12, at=.09 * i, cut=.12)) for i in range(7)], (.7, sweep(.7, 500, 1800, peak=.6)), (.6, coins(4, .09, .05)))),
 'sup_triangle': (.34, lambda: mix(*[(1, clip('wood_hammer_01.ogg', 1.35 + .1 * i, at=i * .09, cut=.12)) for i in range(3)], (.9, tone(880, 880, .9, .3, 'bell', at=.27)), (.5, tone(1319, 1319, .9, .25, 'bell', at=.27)))),
 'sup_share': (.32, lambda: mix(*[(.8, tone(f, f, .9, .3, 'tri', at=i * .05, vib=.006, a=.02)) for i, f in enumerate([C5, E5, G5, C6])], (.4, sweep(.8, 1200, 4500)))),
 'sup_frame': (.36, lambda: mix(*[(1, clip('wood_slam_01.ogg', .9 - i * .06, at=i * .085, cut=.3)) for i in range(4)], (.5, taiko(85, .6, .25)))),
 'sup_rail': (.34, lambda: mix((.8, clip('dice-shake-2.ogg', 1.3, cut=.6)), (.8, tone(110, 440, .7, .6, 'saw', a=.3)), (.5, sweep(.72, 300, 3800, peak=.9)))),
 'sup_cash': (.34, lambda: mix((1, clip('handleCoins.ogg', 1)), (.8, clip('bookFlip3.ogg', 1.4)), (.7, coins(7, .05, .08)))),
 'sup_taunt': (.34, lambda: mix((1, crowd(.55, 200, 330, .8, .06, 9, ((500, 1), (900, .6)))), (.8, tone(G5, 300, .5, .2, 'sq', vib=.05, at=.05)))),
 'sup_dive': (.40, lambda: mix((1, clip('metal_slam_01.ogg', .8)), (.8, tone(70, 150, .7, .5, 'saw', a=.1)), (.6, clip('machine_02.ogg', 1.1, cut=.6)))),
 'rail': (.50, lambda: mix((1, clip('cannon_01.ogg', .75, cut=1)), (.9, clip('bang_06.ogg', .8, cut=.9)), (.6, tone(150, 32, .7, .22)), (.45, sweep(.6, 6500, 500, peak=.08)))),
 'boom': (.40, lambda: mix((1, clip('bang_01.ogg', .95, cut=.7)), (.5, tone(130, 42, .4, .12)))),
 'smash': (.36, lambda: mix((1, clip('wood_breaking_01.ogg', .95)), (.9, clip('wood_slam_03.ogg', .9)), (.6, clip('bfh1_wood_breaking_03.ogg', 1, at=.05)), (.4, tone(120, 50, .2, .06)))),
 'block': (.32, lambda: mix((1, clip('metal_sheet_05.ogg', 1.1)), (.5, clip('gong_02.ogg', 1.3, cut=.5)))),
 # ガジェット
 'gad_relist': (.28, lambda: mix((1, clip('metalLatch.ogg', 1)), (.9, clip('lock_open_01.ogg', 1.5, cut=.4)), (.6, notes([G5, C6], .08, .2)))),
 'gad_reroll': (.30, lambda: mix((1, clip('dice-shake-1.ogg', 1.4, cut=.3)), (1, clip('dice-throw-2.ogg', 1, at=.26)))),
 'gad_retire': (.28, lambda: mix((1, tone(880, 300, .35, .14, 'tri')), (.8, sweep(.4, 3000, 500)), (.5, clip('cloth1.ogg', 1.2)))),
 'gad_shove': (.34, lambda: mix((1, clip('bfh1_hit_07.ogg', .95)), (.8, sweep(.22, 700, 1800, peak=.3)))),
 'gad_recall': (.28, lambda: mix((1, sweep(.45, 2600, 800, peak=.75)), (.7, clip('blade_03.ogg', 1, at=.2)), (.5, tone(1500, 2300, .4, .15, 'tri')))),
 'gad_meal': (.30, lambda: mix((1, clip('crunch.4.ogg', 1, cut=.45)), (.9, clip('crunch.3.ogg', 1, at=.5, cut=.45)), (.9, clip('crunch.6.ogg', 1, at=1.0, cut=.45)), (.5, clip('dishes_01.ogg', 1, at=1.5, cut=.3)))),
 'gad_cash': (.28, lambda: mix((1, clip('bookPlace1.ogg', 1)), (.8, coins(3, .05, .04)))),
 'gad_cloak': (.24, lambda: mix((1, hiss(.8, 1800, 7000, .25, a=.15)), (.6, clip('splash_02.ogg', .8)), (.4, tone(700, 350, .5, .2)))),
 'gad_guard': (.34, lambda: mix((1, clip('doorClose_4.ogg', .8)), (.9, clip('metal_close_01.ogg', .9, at=.05)))),
 'heal': (.20, lambda: notes([G5, C6, E6], .06, .3)),
 'dash': (.22, lambda: sweep(.26, 900, 3400, peak=.35)),
 'deny': (.20, lambda: mix((1, tone(220, 200, .09, .05, 'sq')), (1, tone(175, 160, .14, .06, 'sq', at=.1)))),
 # 球
 'kick': (.40, lambda: mix((1, clip('footstep03.ogg', .9)), (.9, tone(210, 62, .17, .05)), (.4, clip('bfh1_hit_08.ogg', 1.1, cut=.1)))),
 'power': (.48, lambda: mix((1, clip('bfh1_hit_07.ogg', .85)), (.9, tone(240, 50, .28, .08)), (.7, sweep(.45, 3800, 700, peak=.12)), (.5, clip('bang_10.ogg', 1.3, cut=.3)))),
 'bounce': (.18, lambda: mix((1, clip('bfh1_wood_hit_01.ogg', 1.2, cut=.16)), (.6, tone(270, 170, .09, .03)))),
 'grab': (.20, lambda: mix((1, clip('footstep00.ogg', 1.5, cut=.12)), (.5, tone(520, 820, .09, .035, 'tri')))),
 # 試合の合図
 'count': (.28, lambda: clack()),
 'go': (.38, lambda: mix((1, whistle(.55)), (.7, taiko(80, .7)), (.5, clack(1150)))),
 'end': (.40, lambda: mix((1, whistle(.28)), (1, whistle(.28, .36)), (1.1, whistle(.85, .72)), (.6, taiko(70, 1, .72)))),
 'goal': (.46, lambda: mix((1, crowd(2.3)), (.55, notes([C5, E5, G5, C6, E6], .09, .35)), (.8, taiko(78, .7)), (.7, taiko(78, .7, .28)), (.35, clip('applause-clapping-church-crowd-immersive.wav', 1, at=.3, cut=2, start=24)), (.5, clip('fw_06.ogg', 1, at=.15)))),
 'conceded': (.36, lambda: mix((1, crowd(1.5, 150, 300, .72, .12, 40, ((450, 1), (800, .55)))), (.6, taiko(62, .9)))),
 'overtime': (.44, lambda: mix(*[(.55 + i * .07, taiko(80, .5, x)) for i, x in enumerate([0, .26, .46, .62, .75, .86])], (1.2, taiko(64, 1.3, 1.0)), (.6, clip('gong_01.ogg', .6, at=1.0)), (.4, crowd(1.3, at=1.0)))),
 'win': (.40, lambda: mix((1, notes([G5, C6, E6, G6], .12, .4)), (.7, notes([C5, E5, G5, C6], .12, .5, 'tri')), (.7, taiko(80, .6)), (.9, taiko(80, 1, .36)), (.5, crowd(1.7, at=.25)), (.4, clip('fw_05.ogg', 1, at=.5)))),
 'lose': (.30, lambda: mix((1, notes([E5, D5, C5], .19, .4, 'tri')), (.6, tone(196, 185, .9, .3, 'tri', at=.57)), (.4, taiko(60, .9, .57)))),
 'draw': (.30, lambda: mix((1, notes([G5, G5], .2, .35, 'tri')), (.5, taiko(70, .8, .2)))),
 'spawn': (.26, lambda: mix((1, tone(330, 990, .28, .12, 'tri', a=.01)), (.5, sweep(.3, 800, 3800, peak=.7)))),
 # 金庫
 'clang': (.28, lambda: mix((1, clip('bfh1_metal_hit_04.ogg', 1.1, cut=.25)), (.5, tone(1250, 1230, .25, .06, 'bell')))),
 'alarm': (.32, lambda: mix(*[(1, tone(A5, A5 * .99, .16, .2, 'sq', at=i * .2)) for i in range(3)], *[(.8, tone(D6, D6, .1, .1, 'sq', at=i * .2 + .09)) for i in range(3)])),
 'raid': (.26, lambda: mix((1, tone(E5, E5, .15, .07, 'tri')), (1, tone(392, 392, .25, .1, 'tri', at=.14)), (.5, clip('bell_02.ogg', 1)))),
 'vault': (.46, lambda: mix((1, clip('metal_slam_01.ogg', .7)), (.8, clip('metal_open_01.ogg', .9)), (1, coins(8, .07, .2)), (.9, clip('item_coins_04.ogg', 1, at=.25)), (.7, clip('handleCoins.ogg', .9, at=.5)), (.6, crowd(1.7, at=.2)))),
 # 画面
 'pick': (.17, lambda: mix((1, clip('plop_01.ogg', 1.6, cut=.1)), (.5, tone(880, 1175, .07, .025, 'tri')))),
 'tap': (.15, lambda: mix((1, clip('wood_hit_06.ogg', 1.5, cut=.09)), (.4, tone(700, 800, .05, .018, 'tri')))),
 'back': (.14, lambda: mix((1, clip('wood_hit_06.ogg', 1.2, cut=.09)), (.4, tone(700, 480, .07, .025, 'tri')))),
 'deposit': (.26, lambda: notes([A5, D6, A6], .07, .26)),
 'coin': (.26, lambda: mix((1, coins(4)), (.7, clip('item_coins_01.ogg', 1)))),
 'promote': (.36, lambda: mix((1, notes([C5, G5, C6, G6], .11, .4)), (.5, sweep(.9, 1500, 6500, peak=.6)), (.5, clip('fw_06.ogg', 1.1, at=.33)))),
 'unlock': (.40, lambda: mix((.9, taiko(80, .6)), (.9, taiko(80, .6, .16)), (1, notes([C5, E5, G5, C6, E6, G6], .08, .45)), (.5, crowd(1.3, at=.3)))),
 'wheel': (.24, wheel),
 'boost10': (.42, lambda: mix((1, clip('bell_03.ogg', 1)), (.9, taiko(75, .9)), (.9, taiko(75, .9, .2)), (1, notes([G5, C6, E6, G6], .09, .4)), (.5, sweep(.9, 600, 5000, peak=.8)))),
 'boost100': (.50, lambda: mix((1, clip('gong_01.ogg', .55)), *[(.5 + i * .06, taiko(85, .5, .3 + i * .11)) for i in range(7)], (1.2, taiko(58, 1.6, 1.15)), (1, notes([C6, E6, G6, C6 * 2, E6 * 2], .09, .6, k=1)), (.9, pad(notes([C5, E5, G5, C6, E6, G6], .07, .8), 1.15)), (.8, crowd(1.9, at=1.15)), (.5, clip('fw_04.ogg', 1, at=1.2)))),
}
def level(x):
    w = int(.05 * SR); c = np.cumsum(np.concatenate([[0], x ** 2, np.zeros(w)])); return math.sqrt(max((c[w:] - c[:-w]).max() / w, 1e-12))
def finish(x, loud):
    """低すぎる音を切り、大きさをそろえ、割れる手前でやわらかく丸める。最後の無音は捨てる。"""
    x = band(x, 45) * 1.0
    for _ in range(3): x = np.tanh(x * loud / level(x) * 1.0 / .92) * .92
    a = np.abs(x); end = len(x) - int(np.argmax(a[::-1] > .004)); x = x[:min(len(x), end + 200)]; k = min(len(x), int(.012 * SR)); x[-k:] *= np.linspace(1, 0, k); return x
GAP = .06; parts = [np.zeros(int(.1 * SR)), np.concatenate([[.95, -.95, .95, -.95] * 8, np.zeros(int(.25 * SR) - 32)])]; at = sum(map(len, parts)); where = {}; report = []
for name, (loud, make) in S.items():
    x = finish(make(), loud); where[name] = [round(at / SR, 4), round(len(x) / SR, 4)]; parts += [x, np.zeros(int(GAP * SR))]; at += len(x) + int(GAP * SR); report.append((name, len(x) / SR, level(x), np.abs(x).max()))
pcm = np.concatenate(parts).astype(np.float32).tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '72k', '-map_metadata', '-1', OUT + 'se.mp3'], input=pcm, check=True)
open(OUT + 'se.js', 'w').write('// services/arena/se.py が作る。手で直さない。[始まり, 長さ]（秒）。合図の音は MARK 秒。\nexport const MARK=.1;\nexport const AT=' + json.dumps(where, separators=(',', ':')) + ';\n')
if len(sys.argv) > 2:
    for r in report: print('%-15s %.2f秒 大きさ%.2f 最大%.2f' % r)
    print('使った素材:', ' '.join(sorted(used)))
print('音', len(where), '合計%.1f秒' % (at / SR), os.path.getsize(OUT + 'se.mp3') // 1024, 'KB')
