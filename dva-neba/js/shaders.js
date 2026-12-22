'use strict';
const SH = {};

SH.quad = `#version 300 es
in vec2 a; out vec2 uv;
void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

/* ───────── Мир: небо над водой, второе небо под ней ───────── */
SH.world = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 uCam,uView; uniform float uT,uPx,uHy,uLine,uLineK,uFever,uFlash;
uniform sampler2D uSurf,uNoise; uniform vec2 uSurfR;
uniform vec3 top,mid,hor,sun,shal,deep,isle,aur1,aur2,pool;
uniform float stars,aurora,clouds,sunR,sunH,storm,moon;
uniform vec3 uHero,uHeroC; uniform vec4 uPools[5]; uniform vec3 uGey;

vec4 N(vec2 p){ return texture(uNoise,p); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }

/* россыпь огоньков: звёзды сверху, планктон снизу */
vec3 dots(vec2 p,float cell,float dens,float r,vec3 a,vec3 b){
  vec2 q=p/cell,g=mod(floor(q),509.),f=fract(q);
  float h=h21(g); if(h>dens) return vec3(0.);
  float m=h21(g+9.7);
  vec2 c=vec2(h21(g+7.1),h21(g+3.3))*.64+.18;
  float d=length(f-c)*cell/(r*(.5+m*m*1.1));
  float tw=.62+.38*sin(uT*(.8+2.6*m)+m*50.);
  return mix(a,b,h21(g+1.7))*(exp(-d*d)*1.1+exp(-d*.9)*.16)*tw*(.35+m*.9);
}

/* плотность облаков */
float cloudD(vec2 p){
  vec4 a=N(p*.00033+vec2(uT*.0007,0.)), b=N(p*.00121+vec2(uT*.0011,.37));
  return a.g*.66+b.g*.24+N(p*.0021+vec2(.2,.6)).b*.17;
}
vec4 cloudLayer(vec2 p,float y,float base,float thick,vec3 lo,vec3 hi,float cover){
  float e=(y-base)/thick, m=1.-e*e; if(m<=0.) return vec4(0.);
  m*=smoothstep(-1.,-.55,e);
  float d=cloudD(p)+m*.42-1.0+cover*.17;
  if(d<=0.) return vec4(0.);
  float s=cloudD(p+vec2(46.,58.))+m*.42-1.0+cover*.17;
  float l=clamp(.42+(d-s)*3.2+e*.28,0.,1.);
  float al=smoothstep(0.,.17,d);
  return vec4(mix(lo,hi,l)+hi*.35*(1.-al)*smoothstep(.0,.06,d),al);
}

float isleH(float x,float s,float r){ float n=N(vec2(x*s,r)).r*.75+N(vec2(x*s*3.7,r+.31)).b*.25; return n; }

vec3 sky(vec2 w,vec2 sp){
  float t=w.y-uHy, a=clamp(t/(uView.y*.62),0.,1.);
  vec3 c=mix(hor,mid,smoothstep(0.,.5,a)); c=mix(c,top,smoothstep(.3,1.,a));
  float space=smoothstep(900.,2500.,w.y);
  c=mix(c,top*.22+vec3(.006,.012,.03),space);

  /* туманность и звёзды */
  float st=clamp(stars*smoothstep(.12,.75,a)+space,0.,1.);
  if(st>.01){
    vec2 q=w-uCam*.93;
    float neb=N(q*.00042+.2).r*N(q*.0009+vec2(.5,.1)).b;
    float band=exp(-pow((q.y-q.x*.32-120.)/330.,2.));
    c+=st*(mix(aur1,aur2,N(q*.0005).b)*.38*neb*band+vec3(.05,.07,.1)*band*neb);
    c+=st*dots(q,54.,.55,1.7+uPx,vec3(1.,.93,.8),vec3(.74,.87,1.));
    c+=st*dots(q+31.,23.,.3+band*.35,.8+uPx*.8,vec3(.9,.9,1.),vec3(1.))*.55;
  }

  /* солнце или луна */
  vec2 sd=w-vec2(sp.x,sp.y); float d=length(sd);
  float disc=smoothstep(sunR+uPx*1.4,sunR-uPx*1.4,d);
  c+=sun*(exp(-max(d-sunR,0.)/(sunR*.5+26.))*.15+exp(-max(d-sunR,0.)/(sunR*2.4+170.))*.17)*(1.-space*.6);
  if(disc>0.){
    vec3 dc=mix(sun,vec3(1.),.12)*mix(1.5,1.2,clamp((sd.y/sunR)*-.5+.5,0.,1.));
    dc=mix(dc,dc*.72,moon*.7);
    float cr=smoothstep(.5,.68,N(sd*.0017+.13).r)*.8+smoothstep(.52,.7,N(sd*.0048+.4).b)*.35;
    dc=mix(dc,dc*(1.-cr*.26)*(1.-.22*pow(d/sunR,4.)),moon);
    c=mix(c,dc,disc);
  }

  /* сияние */
  float au=max(aurora,uFever*.85);
  if(au>.01){
    vec2 q=vec2(w.x-uCam.x*.86,w.y-uCam.y*.72);
    for(int i=0;i<3;i++){
      float fi=float(i);
      float n=N(vec2(q.x*.00023+uT*.0045*(1.+fi*.4),fi*.27+uT*.0012)).r;
      float y0=95.+fi*130.+(n-.5)*760.;
      float e=q.y-y0; if(e<-46.) continue;
      float ray=N(vec2(q.x*.00062+n*.7+uT*.0045,fi*.4+.1)).b*.72+N(vec2(q.x*.0024-uT*.007+n*.4,.7)).r*.28;
      float v=smoothstep(-46.,58.,e)*exp(-max(e,0.)/(150.+ray*230.))*smoothstep(.3,.8,ray);
      c+=mix(aur1,aur2,smoothstep(20.,380.,e))*v*au*(.62-fi*.12);
    }
  }

  /* дальние облака у горизонта */
  vec3 lo=mix(mix(mid,top,.45),isle,.25)*(1.-space*.55), hi=mix(hor,sun,.55)*(1.04-space*.35);
  if(clouds>.01){
    vec2 q=vec2(w.x-uCam.x*.88,t);
    vec4 k=cloudLayer(q*vec2(1.15,2.7)+vec2(0.,900.),t,265.,250.,mix(lo,mid,.4),hi,clouds-.55);
    c=mix(c,k.rgb,k.a*.78*(1.-space));
  }

  /* острова */
  for(int i=0;i<3;i++){
    float fi=float(i), par=.05+fi*.075, x=w.x-uCam.x*(1.-par)+fi*937.;
    float n=isleH(x,.00034-fi*.00004,.13+fi*.29);
    float hh=(n-.5-fi*.015)*(620.-fi*60.);
    float e=hh-t; 
    if(e>0.&&t>-2.){
      float k=smoothstep(0.,uPx*1.6,e);
      vec3 ic=mix(mix(hor,mid,.35),isle,.34+fi*.3);
      ic+=sun*.2*exp(-e/16.)*(1.-fi*.2);
      ic=mix(ic,mix(hor,mid,.25),.55*exp(-t/46.));
      ic*=.93+.14*N(vec2(x*.004,t*.006)).b;
      c=mix(c,ic,k);
    }
  }

  /* кучевые облака на высоте полёта */
  if(clouds>.01){
    vec2 q=vec2(w.x-uCam.x*.42,w.y);
    vec4 k=cloudLayer(q*vec2(1.,1.35),w.y,820.,290.,lo,hi,clouds);
    c=mix(c,k.rgb,k.a*.9);
    vec2 r=vec2(w.x-uCam.x*.7+2000.,w.y-uCam.y*.12);
    k=cloudLayer(r*vec2(.8,1.2),r.y,1650.,330.,lo*.8,hi*.9,clouds-.25);
    c=mix(c,k.rgb,k.a*.55);
  }
  if(storm>.01||uFlash>.01){
    float r=N(vec2((w.x-uCam.x*.3)*.0004+w.y*.00012,.4)).r;
    c+=vec3(.9,.95,1.)*uFlash*(.16+.75*smoothstep(.45,.75,r))*(1.-space);
  }
  return c;
}

/* поверхность моря, уходящая к горизонту */
vec3 far(vec2 w,float h,vec2 sp){
  float q=clamp((uHy-w.y)/max(uHy-h,1.),0.,1.), z=1./(q*.95+.05);
  vec2 p=vec2(uCam.x+(w.x-uCam.x)*z,z*240.);
  float near=smoothstep(.0,.3,q);
  vec3 c=mix(mix(hor,mid,.28),mix(shal,mid,.32),pow(q,.55));
  float n=N(vec2(p.x*.0007,p.y*.0021-uT*.006)).r*.6+N(vec2(p.x*.0023+uT*.004,p.y*.0052+uT*.008)).b*.4;
  c+=(n-.5)*.42*near*mix(hor,vec3(1.),.3);
  float gx=(w.x-sp.x)/(sunR*(.55+q*2.4)+20.);
  float gl=N(vec2(p.x*.0031+uT*.006,p.y*.011-uT*.02)).b*N(vec2(p.x*.0071-uT*.008,p.y*.023)).r;
  c+=sun*exp(-gx*gx)*(.18*(1.-q*.6)+smoothstep(.22,.42,gl)*1.05*(.35+.65*near));
  c=mix(c,mix(hor,sun,.35),.5*exp(-(uHy-w.y)/7.));
  return c;
}

vec3 under(vec2 w,float h){
  float d=h-w.y;
  vec3 c=mix(shal,deep,1.-exp(-d/390.));
  c+=mix(shal,sun,.3)*(.2*exp(-d/34.)+.12*exp(-d/190.));

  /* скалы и арки в глубине */
  for(int i=0;i<3;i++){
    float fi=float(i), par=.28+fi*.24, x=w.x-uCam.x*(1.-par)+fi*1300.;
    float y=w.y+1080.-(uCam.y+700.)*(.32-fi*.12);
    float n=isleH(x,.00052-fi*.00007,.57+fi*.21);
    float top_=pow(n,1.6)*(980.-fi*210.)-60.;
    float arch=length(vec2((fract(x*.00071+fi*.3)-.5)*1400.,y-60.))-150.-60.*n;
    float e=min(top_-y,arch);
    float k=smoothstep(0.,uPx*2.+7.-fi*3.,e);
    vec3 rc=mix(c,deep*(.75-fi*.2),.3+fi*.24);
    rc+=mix(shal,aur1,.4)*.1*exp(-max(top_-y,0.)/22.)*exp(-d/900.);
    c=mix(c,rc,k);
  }

  /* лучи */
  float rx=w.x+d*.42-uCam.x*.12;
  float r=smoothstep(.42,.82,N(vec2(rx*.00082+uT*.0035,.21+uT*.0031)).r)*.75+smoothstep(.42,.86,N(vec2(rx*.0021-uT*.0052,.67)).b)*.45;
  c+=mix(sun,shal,.4)*r*exp(-d/470.)*.5*smoothstep(0.,40.,d);
  /* сетка бликов под поверхностью */
  float ca=N(vec2(w.x*.00095+uT*.004,w.y*.0021+uT*.003)).a, cb=N(vec2(w.x*.0013-uT*.0045,w.y*.0027+.3)).a;
  c+=mix(sun,shal,.35)*smoothstep(.5,1.05,min(ca,cb)*1.5)*.5*exp(-d/105.)*smoothstep(0.,14.,d);

  /* второе небо: планктон */
  float bio=smoothstep(160.,820.,d);
  vec2 q=w-uCam*.42;
  c+=bio*dots(q,46.,.5,2.1+uPx,mix(aur1,vec3(1.),.35),mix(aur2,vec3(1.),.3))*1.15;
  q=w-uCam*.16+vec2(uT*6.,0.);
  c+=(.25+bio*.75)*dots(q,71.,.34,2.6+uPx,mix(shal,vec3(1.),.6),mix(aur1,vec3(1.),.4))*.7;

  /* дно */
  float fl=-1052.+N(vec2(w.x*.0009,.9)).r*90.+N(vec2(w.x*.0043,.2)).b*16.;
  float e=fl-w.y;
  if(e>-60.){
    c+=mix(aur1,shal,.3)*.16*exp(-abs(e)/26.);
    c=mix(c,deep*.55+aur1*.05*exp(-max(e,0.)/18.),smoothstep(0.,uPx*2.,e));
  }
  return c;
}

void main(){
  vec2 w=uCam+(uv-.5)*uView;
  float h=texture(uSurf,vec2((w.x-uSurfR.x)*uSurfR.y,.5)).r;
  vec2 sp=vec2(uCam.x+uView.x*.2,uHy+sunH);
  bool wet=w.y<h;
  vec3 c;
  if(wet) c=under(w,h);
  else if(w.y<uHy) c=far(w,h,sp);
  else c=sky(w,sp);

  /* кромка воды */
  float s=w.y-h;
  c+=mix(hor,vec3(1.),.55)*(smoothstep(2.6+uPx,.0,abs(s))*.62+exp(-abs(s+3.)/7.)*.2);

  /* столбы света — мишени для нырка */
  for(int i=0;i<5;i++){
    vec4 p=uPools[i]; if(p.z<=0.) continue;
    float x=(w.x-p.x)/p.y, g=exp(-x*x*1.7), edge=smoothstep(1.06,.94,abs(x));
    if(!wet){
      float beam=(g*.18+edge*.14)*exp(-s/(300.+p.w*300.));
      beam*=.8+.2*N(vec2(w.x*.004,w.y*.0011-uT*.05)).b*2.;
      c+=pool*beam*p.z;
    } else c+=pool*(g*.2+edge*.13)*exp(s/360.)*p.z;
    c+=pool*edge*exp(-abs(s)/4.)*p.z*.6;
    c+=pool*smoothstep(.07,.0,abs(abs(x)-1.))*exp(-abs(s)/(wet?90.:150.))*p.z*.4;
  }

  /* китовый фонтан */
  if(uGey.z>0.){
    float x=(w.x-uGey.x)/(uGey.y*(1.+max(s,0.)*.0011));
    float n=N(vec2(w.x*.004,w.y*.0014-uT*.55)).b;
    c+=mix(mix(vec3(1.),shal,.35),aur1,.2)*exp(-x*x*(1.6+n*2.))*(.2+n*.5)*uGey.z*smoothstep(-420.,-60.,s)*exp(-max(s,0.)/640.);
  }

  /* звёздная черта */
  float ln=w.y-uLine-sin(w.x*.004+uT*.8)*5.-sin(w.x*.011-uT*1.3)*2.5;
  float tw=N(vec2(w.x*.0052-uT*.012,.33)).b;
  c+=mix(pool,vec3(1.),.3)*(smoothstep(.9+uPx,0.,abs(ln))*smoothstep(.36,.62,tw)*(.3+uLineK*.8)+exp(-abs(ln)/16.)*(.03+uLineK*.14)*(.5+tw));

  /* свет, который несёт с собой пловец */
  float hd=length((w-uHero.xy)*vec2(1.,1.08));
  c+=uHeroC*(exp(-hd/150.)*.3+exp(-hd/420.)*.11)*uHero.z*(wet?1.:.45);
  o=vec4(max(c,0.),1.);
}`;

/* ───────── Спрайты ───────── */
SH.sprV = `#version 300 es
in vec2 a; in vec4 i0,i1,i2,i3; out vec2 uv; out vec4 col; out vec3 ex; out float wy;
uniform vec2 uCam,uView;
void main(){
  vec2 p=a*i0.zw; p.y+=p.x*i1.w; float c=cos(i1.x),s=sin(i1.x);
  vec2 w=i0.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c);
  uv=vec2(mix(i2.x,i2.z,a.x+.5),mix(i2.y,i2.w,.5-a.y));
  col=i3; ex=i1.yzw; wy=w.y;
  gl_Position=vec4((w-uCam)/uView*2.,0.,1.);
}`;
SH.sprF = `#version 300 es
precision highp float;
in vec2 uv; in vec4 col; in vec3 ex; in float wy; out vec4 o;
uniform sampler2D uTex; uniform vec3 deep,shal;
void main(){
  vec4 t=texture(uTex,uv); vec3 c=t.rgb*col.rgb;
  if(ex.y>0.&&wy<0.) c=mix(c,mix(shal,deep,1.-exp(wy/390.))*t.a,ex.y*(1.-exp(wy/700.)*.75));
  o=vec4(c*col.a,t.a*col.a*(1.-ex.x));
}`;

/* ───────── Лента следа ───────── */
SH.ribV = `#version 300 es
in vec4 a; out vec2 k; uniform vec2 uCam,uView;
void main(){ k=a.zw; gl_Position=vec4((a.xy-uCam)/uView*2.,0.,1.); }`;
SH.ribF = `#version 300 es
precision highp float; in vec2 k; out vec4 o; uniform vec3 c1,c2; uniform float uA;
void main(){ float e=1.-abs(k.x); float v=e*e*(3.-2.*e); o=vec4(mix(c2,c1,k.y)*v*k.y*uA,0.); }`;

/* ───────── Свечение ───────── */
SH.pre = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uD;
void main(){
  vec3 c=texture(uTex,uv+uD*vec2(-1,-1)).rgb+texture(uTex,uv+uD*vec2(1,-1)).rgb+texture(uTex,uv+uD*vec2(-1,1)).rgb+texture(uTex,uv+uD*vec2(1,1)).rgb;
  c=min(c*.25,vec3(3.)); float m=dot(c,vec3(.32,.46,.22)); o=vec4(c*smoothstep(.9,1.35,m),1.);
}`;
SH.down = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uD;
void main(){
  vec3 c=texture(uTex,uv).rgb*4.;
  c+=texture(uTex,uv+uD*vec2(-1,-1)).rgb+texture(uTex,uv+uD*vec2(1,-1)).rgb+texture(uTex,uv+uD*vec2(-1,1)).rgb+texture(uTex,uv+uD*vec2(1,1)).rgb;
  o=vec4(c/8.,1.);
}`;
SH.up = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uD; uniform float uK;
void main(){
  vec3 c=texture(uTex,uv+uD*vec2(-2,0)).rgb+texture(uTex,uv+uD*vec2(2,0)).rgb+texture(uTex,uv+uD*vec2(0,2)).rgb+texture(uTex,uv+uD*vec2(0,-2)).rgb;
  c+=2.*(texture(uTex,uv+uD*vec2(-1,1)).rgb+texture(uTex,uv+uD).rgb+texture(uTex,uv+uD*vec2(1,-1)).rgb+texture(uTex,uv-uD).rgb);
  o=vec4(c/12.*uK,1.);
}`;
SH.post = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uTex,uBloom; uniform float uT,uWet,uFast,uLow,uFade,uAsp,uGold; uniform vec2 uHeroUv; uniform vec3 uTint;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 p=uv+uWet*vec2(sin(uv.y*21.+uT*1.7),cos(uv.x*17.+uT*1.3))*.0011;
  vec2 q=(uv-.5)*uFast;
  vec3 c=vec3(texture(uTex,p+q).r,texture(uTex,p).g,texture(uTex,p-q).b);
  c+=texture(uBloom,p).rgb*.4;
  vec2 r=(uv-uHeroUv)*vec2(uAsp,1.); float d=length(r);
  c*=1.-uLow*smoothstep(.1,.62,d)*.86;
  float v=length((uv-.5)*vec2(1.,.92)); c*=1.-smoothstep(.42,.86,v)*.38;
  c+=uGold*vec3(1.,.72,.3)*smoothstep(.38,.78,v)*.24;
  c=mix(c,vec3(.7)+.3*(1.-exp(-(c-.7)/.3)),step(.7,c));
  c=mix(c,uTint,uFade);
  c+=(h(uv+fract(uT))-.5)*.016;
  o=vec4(c,1.);
}`;
