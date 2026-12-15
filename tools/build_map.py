import json, math, collections, shapely
from shapely import wkt as W
from shapely.geometry import box, Point, Polygon, MultiPolygon, LineString, MultiLineString
LON0,LAT0=25.2745,54.6885
X0,X1,Y0,Y1=25.2575,25.2915,54.6832,54.6938
KX=111320*math.cos(math.radians(LAT0)); KZ=110574+ 1100  # ~111.67km/deg lat at 54.7
def xy(lon,lat): return ((lon-LON0)*KX, -(lat-LAT0)*KZ)
def tr(g): return shapely.transform(g, lambda a: __import__('numpy').column_stack([(a[:,0]-LON0)*KX, -(a[:,1]-LAT0)*KZ]))
BB=tr(box(X0,Y0,X1,Y1)); BB=box(*BB.bounds)
def L(n): return json.load(open(f'raw/{n}.json'))
def r1(v): return round(v,1)
def ring(c): 
    pts=[(r1(x),r1(z)) for x,z in c]
    if pts[0]==pts[-1]: pts=pts[:-1]
    out=[]
    for p in pts:
        if not out or p!=out[-1]: out.append(p)
    return [v for p in out for v in p]
def polys(g):
    if g.is_empty: return []
    if g.geom_type=='Polygon': return [g]
    if g.geom_type in('MultiPolygon','GeometryCollection'): return [p for q in g.geoms for p in polys(q)]
    return []
def lines(g):
    if g.is_empty: return []
    if g.geom_type=='LineString': return [g]
    if g.geom_type in('MultiLineString','GeometryCollection'): return [p for q in g.geoms for p in lines(q)]
    return []
def pj(p,simp=0.3):
    p=p.simplify(simp)
    if p.is_empty or p.geom_type!='Polygon' or p.area<4: return None
    p=shapely.geometry.polygon.orient(p,1.0)
    return [ring(p.exterior.coords)]+[ring(h.coords) for h in p.interiors if Polygon(h).area>6]
out={'bounds':[r1(v) for v in BB.bounds]}
name=lambda r: (r.get('names') or {}).get('primary')
# ---------- buildings
DEFH={'apartments':15,'office':16,'garages':3,'garage':3,'retail':9,'government':15,'service':4,'university':14,'hotel':16,'commercial':12,'roof':4,'church':18,'cathedral':22,'school':11,'shed':3,'kiosk':3,'house':7,'residential':13,'hospital':14,'civic':13,'public':13}
B=[];geomB=[]
parts=collections.defaultdict(list)
for r in L('building_part'):
    g=tr(W.loads(r['wkt']))
    for p in polys(g):
        q=pj(p,0.15)
        if q: parts[r['building_id']].append({'p':q,'h':r1(r.get('height') or (r.get('num_floors') or 3)*3.3),'mh':r1(r.get('min_height') or 0),'rs':r.get('roof_shape'),'rc':r.get('roof_color'),'fc':r.get('facade_color')})
for r in L('building'):
    if r.get('is_underground'): continue
    g=tr(W.loads(r['wkt']))
    if not g.intersects(BB): continue
    c=r.get('class') or r.get('subtype') or 'yes'
    fl=r.get('num_floors'); h=r.get('height')
    if not h: h = fl*3.3+1.5 if fl else None
    for p in polys(g):
        q=pj(p)
        if not q: continue
        hh=h
        if not hh:
            # deterministic guess by class + footprint
            hh=DEFH.get(c, 13 if p.area>250 else (9 if p.area>80 else 4))
        b={'p':q,'h':r1(hh),'c':c,'a':round(p.area)}
        if name(r): b['n']=name(r)
        for k,s in (('fc','facade_color'),('rc','roof_color'),('rs','roof_shape'),('fm','facade_material')):
            if r.get(s): b[k]=r[s]
        if fl: b['fl']=fl
        if r.get('min_height'): b['mh']=r1(r['min_height'])
        if r.get('has_parts') and parts.get(r['id']): b['parts']=parts[r['id']]
        B.append(b); geomB.append(p)
out['buildings']=B
# ---------- roads
WID={'motorway':14,'trunk':14,'primary':12,'secondary':10,'tertiary':8,'residential':6.5,'unclassified':6,'living_street':5.5,'service':3.6,'pedestrian':7,'footway':2.4,'path':1.6,'steps':2.2,'cycleway':2.2,'unknown':3.5,'track':3}
R=[];conn=collections.defaultdict(list)
bridges=[tr(W.loads(r['wkt'])) for r in L('infrastructure') if r['subtype']=='bridge']
for r in L('segment'):
    if r['subtype']!='road': continue
    g=tr(W.loads(r['wkt']))
    flags=[f for x in (r.get('road_flags') or []) for f in (x.get('values') or [])]
    if 'is_tunnel' in flags: continue
    for l in lines(g.intersection(BB.buffer(40))):
        if l.length<1.5: continue
        l=l.simplify(0.2)
        c=r['class']
        w=WID.get(c,3)
        nm=name(r)
        if nm=='Gedimino pr.': w=11
        d={'p':[r1(v) for pt in l.coords for v in pt[:2]],'c':c,'w':w}
        if nm: d['n']=nm
        sf=(r.get('road_surface') or [{}])[0].get('value')
        if sf: d['s']=sf
        if 'is_bridge' in flags: d['br']=1
        ow=None
        for a in (r.get('access_restrictions') or []):
            if a.get('access_type')=='denied' and (a.get('when') or {}).get('heading'): ow=a['when']['heading']
        if ow: d['ow']=ow   # heading denied => one way opposite
        sub=r.get('subclass')
        if sub: d['sub']=sub
        R.append(d)
out['roads']=R
# ---------- areas
A=collections.defaultdict(list)
def addpoly(key,g,simp=0.5,minarea=15):
    g=g.intersection(BB)
    for p in polys(g):
        if p.area<minarea: continue
        q=pj(p,simp)
        if q: A[key].append(q)
for r in L('water'):
    g=tr(W.loads(r['wkt']))
    if g.geom_type in('Polygon','MultiPolygon'): addpoly('water',g.buffer(0),0.8)
    elif r.get('class')=='river': addpoly('water',g.buffer(47),0.8)
for r in L('land_use'):
    g=tr(W.loads(r['wkt'])).buffer(0); c=r['class']
    k={'grass':'grass','meadow':'grass','park':'park','pitch':'pitch','playground':'playground','pedestrian':'plaza','plaza':'plaza','garden':'park'}.get(c)
    if k: addpoly(k,g)
for r in L('land'):
    if r['wkt'].startswith('POLY') or r['wkt'].startswith('MULTIPOLY'):
        c=r['class']; k={'grass':'grass','wood':'forest','forest':'forest'}.get(c)
        if k: addpoly(k,tr(W.loads(r['wkt'])).buffer(0))
infra=L('infrastructure')
for r in infra:
    if r['wkt'].startswith('POLY'):
        g=tr(W.loads(r['wkt'])).buffer(0)
        if r['class']=='parking': addpoly('parking',g)
        if r['class']=='fountain': addpoly('fountain',g,0.1,2)
        if r['class']=='bridge': addpoly('bridge',g,0.3)
        if r['class']=='pier': addpoly('pier',g,0.3,4)
out['areas']=A
# ---------- trees & points
allb=shapely.STRtree(geomB)
T=[]
for r in L('land'):
    if r['class']=='tree' and r['wkt'].startswith('POINT'):
        p=tr(W.loads(r['wkt']))
        if BB.contains(p): T+= [r1(p.x),r1(p.y)]
    if r['class']=='tree_row':
        l=tr(W.loads(r['wkt']))
        for ln in lines(l.intersection(BB)):
            n=max(2,int(ln.length/8))
            for i in range(n+1):
                p=ln.interpolate(i/n,normalized=True); T+=[r1(p.x),r1(p.y)]
out['trees']=T
I=collections.defaultdict(list); stops=[]; walls=[]
for r in infra:
    w=r['wkt']; c=r['class']
    if w.startswith('POINT'):
        p=tr(W.loads(w))
        if not BB.contains(p): continue
        if c in('bench','crossing','traffic_signals','waste_basket','artwork','bicycle_parking','fountain','bollard','atm','fire_hydrant','vending_machine','information'):
            I[c]+=[r1(p.x),r1(p.y)]
        if c=='bus_stop': stops.append({'x':r1(p.x),'z':r1(p.y),'n':name(r) or ''})
    elif w.startswith('LINE') and c in('wall','fence','hedge','retaining_wall','guard_rail'):
        for ln in lines(tr(W.loads(w)).intersection(BB)):
            if ln.length>2: walls.append({'p':[r1(v) for pt in ln.simplify(0.3).coords for v in pt[:2]],'c':c})
out['infra']=I; out['stops']=stops; out['walls']=walls
# ---------- places
GROUP={}
def grp(cat):
    c=cat or ''
    for k,keys in (('food',('restaurant','eatery','fast_food','pizz','sushi','burger','kebab','bistro','diner','food_court')),('cafe',('cafe','coffee','bakery','tea','dessert','ice_cream')),('bar',('bar','pub','club','brewery','lounge','winery')),('shop',('store','shop','retail','boutique','market','mall','supermarket','grocery','dealer','florist')),('hotel',('hotel','lodging','hostel','accommodation')),('bank',('bank','atm','financial')),('pharmacy',('pharmacy','drug')),('culture',('museum','theat','gallery','cinema','movie','library','music_venue','historic','monument','landmark','attraction')),('church',('worship','church')),('gov',('government','embassy','court','police','post_office','civic')),('edu',('school','university','college','education')),('beauty',('beauty','salon','barber','spa','nail')),('health',('clinic','hospital','dent','doctor','health','medical')),('fitness',('fitness','gym','sport'))):
        if any(x in c for x in keys): return k
    return None
P=[];seen=set()
for r in L('place'):
    n=name(r)
    if not n or len(n)>42 or (r.get('operating_status')=='permanently_closed'): continue
    p=tr(W.loads(r['wkt']))
    if not BB.contains(p): continue
    g=grp(r.get('basic_category')) 
    conf=r.get('confidence') or 0
    if not g or conf<0.45: continue
    key=n.lower()
    if key in seen: continue
    seen.add(key)
    i=allb.nearest(p); d=geomB[i].exterior.distance(p)
    if d>14: continue
    q=geomB[i].exterior.interpolate(geomB[i].exterior.project(p))
    ad=(r.get('addresses') or [{}])[0].get('freeform') or ''
    P.append({'n':n,'g':g,'x':r1(q.x),'z':r1(q.y),'b':int(i),'cf':round(conf,2),'a':ad,'cat':r.get('basic_category')})
out['places']=P

# ================= stage 2: surfaces, graph, roofs, banks =================
from shapely.ops import unary_union
import numpy as np
CAR={'motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street'}
def rl(d): return LineString(list(zip(d['p'][0::2],d['p'][1::2])))
carL=[(d,rl(d)) for d in R if d['c'] in CAR]
water=unary_union([Polygon(list(zip(q[0][0::2],q[0][1::2])),[list(zip(h[0::2],h[1::2])) for h in q[1:]]) for q in A['water']]).buffer(0)
deck=unary_union([l.buffer(d['w']/2+3.2,cap_style='flat') for d,l in carL if d.get('br')]+[rl(d).buffer(d['w']/2+0.6,cap_style='flat') for d in R if d.get('br') and d['c'] not in CAR]+[Polygon(list(zip(q[0][0::2],q[0][1::2]))) for q in A.get('bridge',[])]).buffer(0)
deck=deck.intersection(water.buffer(6))
bld=unary_union(geomB)
asph=unary_union([l.buffer(d['w']/2,cap_style='round') for d,l in carL]+[rl(d).buffer(d['w']/2) for d in R if d['c']=='service'])
asph=asph.difference(bld).intersection(BB)
side=unary_union([l.buffer(d['w']/2+(3.6 if d['c'] in('primary','secondary','trunk','tertiary') else 2.2)) for d,l in carL if d['c']!='living_street'])
gedi=unary_union([l.buffer(15.5,cap_style='flat') for d,l in carL if d.get('n')=='Gedimino pr.'])
side=unary_union([side,gedi]).difference(asph).difference(bld).intersection(BB)
ped=unary_union([rl(d).buffer(d['w']/2) for d in R if d['c'] in('pedestrian','footway','path','cycleway','steps')]+[Polygon(list(zip(q[0][0::2],q[0][1::2]))) for q in A.get('plaza',[])]).buffer(0)
ped=ped.difference(asph).difference(side).difference(bld).intersection(BB)
park=unary_union([Polygon(list(zip(q[0][0::2],q[0][1::2])),[list(zip(h[0::2],h[1::2])) for h in q[1:]]) for k in('park','grass','forest','playground') for q in A.get(k,[])]).buffer(0)
park=park.difference(asph).difference(side).difference(ped).difference(water)
def dumpP(g,simp=0.25,mina=3):
    o=[]
    for p in polys(g):
        if p.area<mina: continue
        q=pj(p.buffer(0),simp)
        if q: o.append(q)
    return o
S={}
S['asphalt']=dumpP(asph.difference(water.difference(deck)))
S['sidewalk']=dumpP(side.difference(water.difference(deck)))
S['paved']=dumpP(ped.difference(water.difference(deck)))
S['green']=dumpP(park,0.5,10)
wet=water.difference(deck)
S['ground']=dumpP(BB.difference(wet),0.4)
S['deck']=dumpP(deck,0.3)
out['surf']=S
# bank + railings as collision / visual lines
def dumpL(g,simp=0.4):
    o=[]
    for l in lines(g if g.geom_type!='Polygon' else g.boundary):
        if l.length>1: o.append([r1(v) for pt in l.simplify(simp).coords for v in pt[:2]])
    return o
bank=unary_union([p.exterior for p in polys(wet)]+[h for p in polys(wet) for h in p.interiors])
out['bank']=dumpL(bank.intersection(BB.buffer(-0.5)))
# drop obsolete raw areas except few
out['areas']={k:A[k] for k in ('water','pitch','parking','fountain','playground','forest') if k in A}
# ---- crossings with orientation
cl=[l for d,l in carL]; ct=shapely.STRtree(cl); CR=[]
c=I.pop('crossing',[])
for i in range(0,len(c),2):
    p=Point(c[i],c[i+1]); j=ct.nearest(p); l=cl[j]
    if l.distance(p)>3: continue
    t=l.project(p); a=l.interpolate(max(0,t-1)); b=l.interpolate(min(l.length,t+1))
    CR+= [c[i],c[i+1],round(math.atan2(b.y-a.y,b.x-a.x),3),carL[j][0]['w']]
out['crossings']=CR
# ---- drive graph (split at shared vertices)
def graph(items):
    cnt=collections.Counter()
    for d,l in items:
        cs=list(l.coords)
        for k,pt in enumerate(cs):
            key=(r1(pt[0]),r1(pt[1])); cnt[key]+= 2 if k in(0,len(cs)-1) else 1
    # endpoints always nodes; interior vertex is node if used by >1 line
    use=collections.Counter()
    for d,l in items:
        for pt in set((r1(x),r1(y)) for x,y,*_ in l.coords): use[pt]+=1
    nodes={};E=[]
    def nid(k):
        if k not in nodes: nodes[k]=len(nodes)
        return nodes[k]
    for d,l in items:
        cs=[(r1(x),r1(y)) for x,y,*_ in l.coords]; cur=[cs[0]]
        for k in range(1,len(cs)):
            cur.append(cs[k])
            if k==len(cs)-1 or use[cs[k]]>1:
                if len(cur)>1 and cur[0]!=cur[-1]:
                    e={'a':nid(cur[0]),'b':nid(cur[-1]),'p':[v for pt in cur for v in pt],'w':d['w'],'c':d['c']}
                    if d.get('ow'): e['ow']=d['ow']
                    if d.get('n'): e['n']=d['n']
                    E.append(e)
                cur=[cs[k]]
    N=[None]*len(nodes)
    for k,i in nodes.items(): N[i]=k
    return {'n':[v for k in N for v in k],'e':E}
out['drive']=graph([(d,l) for d,l in carL if BB.buffer(30).contains(l)])
WALK={'footway','pedestrian','path','steps','living_street','residential','secondary','tertiary','primary'}
out['walk']=graph([(d,rl(d)) for d in R if d['c'] in WALK and BB.buffer(30).contains(rl(d))])
# ---- pitched roofs
FLAT={'office','commercial','retail','garages','garage','roof','service','hotel','industrial','parking','kiosk','shed','transportation'}
def roof(p,b):
    rs=b.get('rs')
    if rs=='flat' or (rs is None and (b['c'] in FLAT or b['h']>24 or b['a']<45 or b.get('fl',0)>7)): return None
    pts=[];hs=[]
    def addring(r,d,step=3.0):
        n=max(3,int(r.length/step))
        for i in range(n):
            q=r.interpolate(i/n,normalized=True); pts.append((q.x,q.y)); hs.append(d)
        for x,y,*_ in r.coords[:-1]: pts.append((x,y)); hs.append(d)
    d=0.0; cur=p; maxd=7.5
    while d<=maxd:
        g=p.buffer(-d,join_style='mitre') if d>0 else p
        ps=polys(g)
        if not ps: break
        for q in ps:
            addring(q.exterior,d)
            for h in q.interiors: addring(h,d)
        d+=1.5
    if len(pts)<4: return None
    arr=np.unique(np.round(np.column_stack([np.array(pts),np.array(hs)]),2),axis=0)
    mp=shapely.MultiPoint(arr[:,:2]); tris=shapely.delaunay_triangles(mp)
    idx={ (round(x,2),round(y,2)):i for i,(x,y,_) in enumerate(arr)}
    T=[]; pin=p.buffer(0.05)
    for t in tris.geoms:
        if not pin.contains(t.representative_point()): continue
        cs=list(t.exterior.coords)[:3]
        try: T+= [idx[(round(x,2),round(y,2))] for x,y in cs]
        except KeyError: pass
    if not T: return None
    slope=0.62 if b['a']<1500 else 0.45
    V=[]
    for x,y,dd in arr: V+= [r1(x),r1(y),round(min(dd*slope,4.6),2)]
    return {'v':V,'t':T}
nr=0
for b,p in zip(B,geomB):
    if 'parts' in b: continue
    try: r=roof(p.simplify(0.3),b)
    except Exception as e: r=None
    if r: b['roof']=r; nr+=1
print('pitched roofs',nr,'graph',len(out['drive']['e']),len(out['walk']['e']),{k:len(v) for k,v in S.items()})
json.dump(out,open('../game/data/map.json','w'),ensure_ascii=False,separators=(',',':'))
import os
print('size',os.path.getsize('../game/data/map.json'),'bounds',out['bounds'])
print('buildings',len(B),'named',sum(1 for b in B if 'n' in b),'parts',sum(len(b.get('parts',[])) for b in B),'roads',len(R),'trees',len(T)//2,'places',len(P),collections.Counter(p['g'] for p in P))
print({k:len(v) for k,v in A.items()},{k:len(v)//2 for k,v in I.items()},len(stops),len(walls))




