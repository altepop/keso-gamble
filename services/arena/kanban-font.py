"""KESO ARENA 専用の見出し文字「Keso Kanban」を作る。
使い方: python3 kanban-font.py DelaGothicOne-Regular.ttf
Dela Gothic One（SIL OFL 1.1）の形を1文字ずつ変える。縦長にし、頭を大きく足元を絞り、傾きと高さを文字ごとに少しずらす。
使う文字は round-chars.txt だけ。画面に新しい文字を足したら作り直す。必要: fonttools, brotli"""
import math,sys,zlib
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
here=Path(__file__).parent;out=here.parent.parent/'arena/client/kanban.woff2'
f=TTFont(sys.argv[1]);o=subset.Options();o.layout_features=['kern'];o.notdef_outline=True;o.hinting=False
s=subset.Subsetter(o);s.populate(text=(here/'round-chars.txt').read_text());s.subset(f)
em=f['head'].unitsPerEm;glyphs=f.getGlyphSet();glyf=f['glyf'];mid=em*.38;names={g:c for c,g in f.getBestCmap().items()};made={}
for g in f.getGlyphOrder():
    p=DecomposingRecordingPen(glyphs);glyphs[g].draw(p);q=TTGlyphPen(None);p.replay(q);made[g]=q.glyph()
for g,shape in made.items():
    w,_=f['hmtx'][g];c=names.get(g,0);h=zlib.crc32(chr(c).encode());digit=48<=c<=57;small=c<0x2000 and not digit
    kana=0x3040<=c<=0x30ff;W=.9 if digit or small else .86 if kana else .9 # 横を詰めて縦長に見せる
    tilt=0 if digit else math.radians((h%7-3)*(.9 if kana else .55));up=0 if digit else ((h>>5)%5-2)*em*.007
    if shape.numberOfContours>0:
        pts=[]
        for x,y in shape.coordinates:
            x-=w/2;k=(y-mid)/em;x*=W*(1+.13*k);y=mid+(y-mid)*(1.06+.05*math.sin(x/em*2)) # 頭でっかち＋わずかなうねり
            x,y=x*math.cos(tilt)-(y-mid)*math.sin(tilt),mid+x*math.sin(tilt)+(y-mid)*math.cos(tilt)
            pts.append((round(x+(y-mid)*.05+w*W/2),round(y+up)))
        shape.coordinates=GlyphCoordinates(pts);shape.recalcBounds(glyf)
    glyf[g]=shape;f['hmtx'][g]=(round(w*W),getattr(shape,'xMin',0) if shape.numberOfContours else 0)
for n in f['name'].names:
    if n.nameID in(1,3,4,6,16):n.string='KesoKanban' if n.nameID==6 else 'Keso Kanban'
f.flavor='woff2';f.save(out);print(out.stat().st_size)
