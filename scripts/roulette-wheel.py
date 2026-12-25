# Renders assets/roulette/{bowl,rotor}.webp with Blender's Python module (pip install bpy, Python 3.13); not used at run time.
# python roulette-wheel.py bowl|rotor <pixels> <samples> <out.png> <font.ttf>, then save as WebP. The wheel is our own model: no outside picture.
import bpy,math,sys
from mathutils import Vector
part,res,spp,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
FONT=sys.argv[5]
ORDER=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26]
RED={1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36}
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene;C=bpy.context.collection
def lin(h):
    v=[int(h[i:i+2],16)/255 for i in (1,3,5)];return [c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in v]+[1]
def mat(name,col,metal=0,rough=.3,coat=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=lin(col);b.inputs['Metallic'].default_value=metal;b.inputs['Roughness'].default_value=rough
    b.inputs['Coat Weight'].default_value=coat;b.inputs['Coat Roughness'].default_value=.06;return m,b
def wood(name,dark,light,polar):
    m,b=mat(name,light,0,.38,1);t=m.node_tree;N=t.nodes;L=t.links
    tc=N.new('ShaderNodeTexCoord');mp=N.new('ShaderNodeMapping');src=tc.outputs['Object']
    if polar:
        s=N.new('ShaderNodeSeparateXYZ');L.new(src,s.inputs[0]);a=N.new('ShaderNodeMath');a.operation='ARCTAN2';L.new(s.outputs[1],a.inputs[0]);L.new(s.outputs[0],a.inputs[1])
        l=N.new('ShaderNodeVectorMath');l.operation='LENGTH';L.new(src,l.inputs[0]);c=N.new('ShaderNodeCombineXYZ');L.new(a.outputs[0],c.inputs[0]);L.new(l.outputs['Value'],c.inputs[1]);src=c.outputs[0]
    else: # each wedge of veneer gets its own piece of the grain
        oi=N.new('ShaderNodeObjectInfo');k=N.new('ShaderNodeVectorMath');k.operation='ADD';g=N.new('ShaderNodeMath');g.operation='MULTIPLY';g.inputs[1].default_value=9;L.new(oi.outputs['Random'],g.inputs[0]);L.new(src,k.inputs[0]);L.new(g.outputs[0],k.inputs[1]);src=k.outputs[0]
        b.inputs['Coat Weight'].default_value=.25;b.inputs['Coat Roughness'].default_value=.45;b.inputs['Roughness'].default_value=.55;b.inputs['Specular IOR Level'].default_value=.25
    L.new(src,mp.inputs[0]);mp.inputs['Scale'].default_value=(1.6,26,1) if polar else (22,2.0,2)
    n=N.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=1.7;n.inputs['Detail'].default_value=9;n.inputs['Roughness'].default_value=.62;n.inputs['Distortion'].default_value=.5
    L.new(mp.outputs[0],n.inputs['Vector']);r=N.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.33;r.color_ramp.elements[0].color=lin(dark);r.color_ramp.elements[1].position=.68;r.color_ramp.elements[1].color=lin(light)
    L.new(n.outputs[0],r.inputs[0]);L.new(r.outputs[0],b.inputs['Base Color']);return m
gold,_=mat('gold','#d9a441',1,.2);chrome,_=mat('chrome','#d8d3c8',1,.16)
red,_=mat('red','#a30d16',0,.35,.8);black,_=mat('black','#0c0c0e',0,.35,.8);green,_=mat('green','#07703a',0,.35,.8)
redp,_=mat('redp','#7d0a11',0,.5,.3);blackp,_=mat('blackp','#08080a',0,.5,.3);greenp,_=mat('greenp','#05532a',0,.5,.3)
steel,_=mat('steel','#fff6e4',1,.42);ivory,_=mat('ivory','#fbf4e2',0,.45)
rim=wood('rim','#2a0d06','#7a3216',True);cone=wood('cone','#4a1c0b','#a5562a',False);track=wood('track','#3b160a','#8c4320',True)
def mesh(name,v,f,m,smooth=False):
    d=bpy.data.meshes.new(name);d.from_pydata(v,[],f);d.update();o=bpy.data.objects.new(name,d);C.objects.link(o);d.materials.append(m)
    if smooth:
        for p in d.polygons:p.use_smooth=True
    return o
def lathe(name,prof,m,a0=0,a1=2*math.pi,seg=360,smooth=True):
    v=[];f=[];k=len(prof);full=abs(a1-a0-2*math.pi)<1e-6;n=seg if full else seg+1
    for i in range(n):
        a=a0+(a1-a0)*i/seg
        for r,z in prof:v.append((r*math.sin(a),r*math.cos(a),z))
    for i in range(seg):
        j=(i+1)%n
        for q in range(k-1):f.append((i*k+q,i*k+q+1,j*k+q+1,j*k+q))
    return mesh(name,v,f,m,smooth)
def arc(cx,cz,r,a0,a1,n=14):return [(cx+r*math.cos(math.radians(a0+(a1-a0)*i/n)),cz+r*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
def ring(r,z,t,m):return lathe('ring',arc(r,z,t,180,-180,18),m)
P=2*math.pi/37
if part=='bowl':
    lathe('rim',arc(.968,.20,.030,-60,180,20),rim)
    ring(.936,.203,.0055,gold)
    lathe('track',[(.934,.20),(.930,.150),(.922,.126),(.910,.112),(.896,.100),(.876,.080),(.862,.066)],track)
    ring(.862,.066,.005,gold)
    for i in range(8): # the diamonds the ball strikes, upright and flat in turn
        a=(i+.5)*math.pi/4;long=i%2;hx,hy=((.034,.011) if long else (.012,.021))
        v=[(-hx,0,0),(0,-hy,0),(hx,0,0),(0,hy,0),(0,0,.022)];o=mesh('d',v,[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],steel)
        r=.897;o.location=(r*math.sin(a),r*math.cos(a),.116);o.rotation_euler=(0,0,-a)
else:
    for i,n in enumerate(ORDER):
        a=i*P;c=0 if n==0 else 1 if n in RED else 2
        lathe('num',[(.852,.052),(.742,.030)],(green,red,black)[c],a-P/2,a+P/2,10)
        lathe('pocket',[(.742,.030),(.738,-.03),(.725,-.045),(.615,-.045),(.600,-.02),(.592,.026)],(greenp,redp,blackp)[c],a-P/2,a+P/2,10,False)
        e=a+P/2;s,k=math.sin(e),math.cos(e)
        # fret between two pockets
        w=.0042;prof=[(.594,-.05),(.594,.030),(.742,.034),(.742,-.05)];v=[]
        for d in(-w,w):v+=[(r*s+d*k,r*k-d*s,z) for r,z in prof]
        mesh('fret',v,[(0,1,2,3),(7,6,5,4),(1,5,6,2)],chrome)
        w=.0018;prof=[(.742,.031),(.852,.0535)];v=[]
        for d in(-w,w):v+=[(r*s+d*k,r*k-d*s,z) for r,z in prof]
        mesh('line',v,[(0,1,3,2)],gold)
        t=bpy.data.curves.new('t','FONT');t.body=str(n);t.size=.098;t.align_x='CENTER';t.align_y='CENTER';t.font=bpy.data.fonts.load(FONT,check_existing=True);t.extrude=.0006;t.offset=.0011;t.materials.append(ivory)
        o=bpy.data.objects.new('t',t);C.objects.link(o);r=.798;o.location=(r*math.sin(a),r*math.cos(a),.0432);o.rotation_euler=(math.atan2(.022,.11),0,-a);o.rotation_mode='XYZ';o.scale=(.86,1,1)
    ring(.853,.054,.0055,gold);ring(.742,.034,.0045,gold);ring(.592,.030,.008,gold)
    for i in range(8):
        o=lathe('cone',[(.588,.030),(.50,.050),(.40,.078),(.30,.112),(.20,.152),(.12,.185)],cone,-math.pi/8,math.pi/8,45);o.rotation_euler=(0,0,-(i+.5)*math.pi/4)
    ring(.46,.0615,.0045,gold);ring(.215,.147,.006,gold)
    for i in range(8): # inlaid gold points on the wood
        a=i*math.pi/4;s,k=math.sin(a),math.cos(a);v=[]
        for r,w,z in((.250,0,.133),(.330,.016,.103),(.445,0,.0665)):
            v+=[(r*s-w*k,r*k+w*s,z+.0022),(r*s+w*k,r*k-w*s,z+.0022)]
        mesh('inlay',v,[(0,2,3),(2,4,3)],gold)
    lathe('turret',[(.150,.166),(.150,.180),(.130,.192),(.100,.200),(.070,.225),(.050,.265),(.046,.300),(.060,.322),(.066,.345)]+arc(0,.345,.064,0,90,14),gold)
    for i in range(4):
        a=i*math.pi/2+math.pi/4;s,k=math.sin(a),math.cos(a)
        bpy.ops.mesh.primitive_cylinder_add(radius=.0125,depth=.125,vertices=32,location=(.115*s,.115*k,.325),rotation=(math.pi/2,0,-a));o=bpy.context.object;o.data.materials.append(gold);bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.027,segments=48,ring_count=24,location=(.185*s,.185*k,.325));o=bpy.context.object;o.data.materials.append(gold);bpy.ops.object.shade_smooth()
def area(x,y,z,size,power,col=(1,.9,.76)):
    l=bpy.data.lights.new('l','AREA');l.shape='DISK';l.size=size;l.energy=power;l.color=col;o=bpy.data.objects.new('l',l);C.objects.link(o);o.location=(x,y,z);o.rotation_euler=(-Vector((x,y,z))).to_track_quat('-Z','Y').to_euler()
if part=='bowl':
    area(-1.9,2.1,2.4,1.1,95);area(2.4,-1.2,2.0,.9,26,(1,.82,.62));area(.2,-2.6,1.4,.6,14)
else: # it turns, so the light has to be about the same from every side
    for i in range(6):
        a=i*math.pi/3+.3;area(2.5*math.sin(a),2.5*math.cos(a),2.3,.8,[30,18,24,18,30,18][i])
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND');bg.inputs[0].default_value=(.9,.78,.62,1);bg.inputs[1].default_value=.16
cd=bpy.data.cameras.new('c');cd.type='ORTHO';cd.ortho_scale=2.0;co=bpy.data.objects.new('c',cd);C.objects.link(co);co.location=(0,0,5);S.camera=co
S.render.engine='CYCLES';S.cycles.device='CPU';S.cycles.samples=spp;S.cycles.use_denoising=True;S.render.film_transparent=True
S.render.resolution_x=S.render.resolution_y=res;S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast' if True else 'None';S.view_settings.exposure=.25
S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGBA';S.render.filepath=out;bpy.ops.render.render(write_still=True)
