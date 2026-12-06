// All GLSL. The scene is drawn in linear light into an HDR buffer, then graded.
const GLOBALS = /* glsl */ `
layout(std140) uniform G {
  mat4 VP; mat4 SM;
  vec4 eye;     // xyz, time
  vec4 sun;     // direction, night
  vec4 sunCol;  // rgb, wind
  vec4 ambT; vec4 ambB; // w of both and of fogSun: the clearing around a growing tree, x z radius
  vec4 fog;     // rgb, density
  vec4 fogSun;  // rgb, unused
  vec4 pulse;   // xyz, age in seconds (negative: none)
  vec4 misc;    // lamp count, shadow texel, width, height
  vec4 lamp[16];
};
`
/** Must match land.ts. */
const LAND = /* glsl */ `
float pathX(float z){ return 1.5*sin(z*0.125+0.4)+4.4*sin(z*0.053+0.5); }
float land(vec2 p){
  float away = abs(p.x-pathX(p.y)); float bank = max(0.0, away-3.0);
  return 0.34*sin(p.x*0.21+p.y*0.13)+0.26*sin(p.y*0.19-p.x*0.09)+bank*bank*0.016/(1.0+bank*0.07)-0.1*exp(-away*away*0.9);
}
vec3 landN(vec2 p){ float e=0.12; float h=land(p); return normalize(vec3(h-land(p+vec2(e,0.0)), e, h-land(p+vec2(0.0,e)))); }
`
const NOISE = /* glsl */ `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=0.5; } return s; }
`
const LIGHT = /* glsl */ `
uniform highp sampler2DShadow uShadow;
float shade(vec3 p, float bias){
  vec4 s = SM*vec4(p,1.0); vec3 q = s.xyz*0.5+0.5;
  vec2 e = abs(s.xy); float edge = 1.0-smoothstep(0.82,0.98,max(e.x,e.y));
  if(edge<=0.0||q.z>=1.0) return 1.0;
  float t = misc.y*1.4; float v=0.0;
  v+=texture(uShadow,vec3(q.xy+vec2(-0.6,-0.9)*t,q.z-bias)); v+=texture(uShadow,vec3(q.xy+vec2(0.9,-0.5)*t,q.z-bias));
  v+=texture(uShadow,vec3(q.xy+vec2(-0.9,0.5)*t,q.z-bias)); v+=texture(uShadow,vec3(q.xy+vec2(0.5,0.9)*t,q.z-bias));
  return mix(1.0, v*0.25, edge);
}
vec3 lamps(vec3 p){
  vec3 c=vec3(0.0); int n=int(misc.x);
  for(int i=0;i<n;i++){ vec3 d=p-lamp[i].xyz; float q=dot(d,d); c+=lamp[i].w/(0.35+q*1.15)*exp(-q*0.05); }
  return c*vec3(1.0,0.56,0.2);
}
float clearing(vec2 p){ return fogSun.w<=0.0?0.0:1.0-smoothstep(0.55,1.25,distance(p,vec2(ambT.w,ambB.w))/fogSun.w); }
vec3 ambient(vec3 n){ return mix(ambB.rgb,ambT.rgb,n.y*0.5+0.5); }
vec3 haze(vec3 c, vec3 p){
  vec3 v=p-eye.xyz; float d=length(v); v/=d;
  float f=1.0-exp(-pow(d*fog.w,1.7)); f*=mix(1.0,0.72,smoothstep(0.0,7.0,p.y));
  float s=pow(max(dot(v,sun.xyz),0.0),5.0);
  return mix(c, mix(fog.rgb,fogSun.rgb,s*0.7), clamp(f,0.0,0.985));
}
float ringAt(vec3 p){
  if(pulse.w<0.0) return 0.0;
  float d=distance(p.xz,pulse.xz); float r=pulse.w*6.5;
  return exp(-pow((d-r)*0.75,2.0))*exp(-pulse.w*0.42)*smoothstep(0.0,0.25,pulse.w);
}
`
const WIND = /* glsl */ `
vec2 gust(vec3 p){
  float t=eye.w; float w=sunCol.w;
  float a=sin(dot(p.xz,vec2(0.31,0.17))-t*0.85)+0.6*sin(dot(p.xz,vec2(-0.13,0.43))-t*1.25+1.7);
  float b=sin(p.x*1.9+p.z*1.3+t*2.3)*0.35;
  return vec2(0.55+a*0.45+b, 0.16+a*0.16-b*0.5)*w;
}
`
const HEAD = `#version 300 es
precision highp float; precision highp int;
`

export const groundVS = HEAD + GLOBALS + LAND + /* glsl */ `
layout(location=0) in vec2 a; uniform vec2 uCentre; out vec3 vP;
void main(){ vec2 p=a+uCentre; vP=vec3(p.x,land(p),p.y); gl_Position=VP*vec4(vP,1.0); }`
export const GROUND_COLOUR = /* glsl */ `
vec3 meadow(vec2 p){
  float a=noise(p*0.16), b=noise(p*0.62+7.0);
  vec3 c=mix(vec3(0.105,0.185,0.048),vec3(0.21,0.275,0.07),a);
  c=mix(c,vec3(0.30,0.30,0.095),smoothstep(0.6,0.95,b)*0.5);
  return mix(c,vec3(0.07,0.16,0.065),smoothstep(0.55,0.9,noise(p*0.27+31.0))*0.45);
}
float trail(vec2 p){ float d=abs(p.x-pathX(p.y)); return 1.0-smoothstep(0.42,0.98,d+(noise(p*1.9)-0.5)*0.6); }
`
export const groundFS = HEAD + GLOBALS + LAND + NOISE + LIGHT + GROUND_COLOUR + /* glsl */ `
in vec3 vP; out vec4 o;
void main(){
  vec3 n=landN(vP.xz); float m=trail(vP.xz);
  vec3 c=meadow(vP.xz)*(0.72+0.4*noise(vP.xz*5.0));
  float g=noise(vP.xz*9.0)*0.5+noise(vP.xz*23.0)*0.5;
  vec3 earth=mix(vec3(0.30,0.215,0.135),vec3(0.47,0.36,0.235),g);
  c=mix(c,earth,m*0.9); float bare=clearing(vP.xz+(noise(vP.xz*7.0)-0.5)*0.12); c=mix(c,mix(vec3(0.085,0.052,0.03),vec3(0.19,0.125,0.075),g),bare*0.95);
  float s=shade(vP+n*0.03,0.0012);
  float d=max(dot(n,sun.xyz),0.0)*0.8+0.2;
  vec3 l=sunCol.rgb*d*s+ambient(n)*(0.78+0.22*s)+lamps(vP+vec3(0.0,0.1,0.0))*1.0;
  c*=l; c+=vec3(1.0,0.86,0.5)*ringAt(vP)*0.28;
  o=vec4(haze(c,vP),1.0);
}`

export const grassVS = HEAD + GLOBALS + LAND + NOISE + LIGHT + WIND + GROUND_COLOUR + /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 r;
uniform vec4 uPatch; // centre xz, size, blade scale
out vec3 vC; 
void main(){
  vec2 p=uPatch.xy+(fract(r.xy-uPatch.xy/uPatch.z)-0.5)*uPatch.z;
  vec3 b=vec3(p.x,land(p),p.y);
  float m=trail(p); float clump=noise(p*0.9+3.0);
  float edge=1.0-smoothstep(0.36,0.5,max(abs(p.x-uPatch.x),abs(p.y-uPatch.y))/uPatch.z);
  float h=(0.14+0.3*r.z*r.z+0.24*clump*clump)*uPatch.w*(1.0-smoothstep(0.1,0.65,m))*edge*(1.0-0.93*clearing(p));
  if(fogSun.w>0.0) h*=mix(0.12,1.0,smoothstep(0.7,2.4,distance(p,eye.xz)));
  float ang=r.w*6.283; vec2 side=vec2(cos(ang),sin(ang));
  float t=a.y; vec2 w=gust(b); float ring=ringAt(b);
  vec2 out2=ring>0.001?normalize(p-pulse.xz+0.001):vec2(0.0);
  vec2 bend=side.yx*vec2(-1.0,1.0)*(0.16+0.22*r.z)+w*0.42+out2*ring*1.1;
  float wide=0.021*uPatch.w*(1.0-t*t*0.92)*clamp(h*4.0,0.3,1.0);
  vec3 q=b; q.xz+=side*a.x*wide+bend*h*t*t; q.y+=h*t*(1.0-0.22*dot(bend,bend)*t);
  if(h<0.012) q=b-vec3(0.0,0.1,0.0);
  float s=shade(b+vec3(0.0,0.1,0.0),0.002);
  vec3 n=normalize(landN(p)+vec3(side.y,0.0,-side.x)*0.25);
  vec3 base=meadow(p); vec3 tip=mix(base*1.65,vec3(0.50,0.47,0.17),0.14+0.3*step(0.82,r.z)*r.w);
  vec3 c=mix(base*0.62,tip,t);
  vec3 v=normalize(q-eye.xyz); float through=pow(max(dot(v,sun.xyz),0.0),3.0);
  float d=max(dot(n,sun.xyz),0.0)*0.75+0.25;
  vec3 l=sunCol.rgb*s*(d+through*t*1.1)+ambient(n)*mix(0.55,1.0,t)*(0.8+0.2*s)+lamps(q)*0.95;
  c*=l; c+=vec3(1.0,0.85,0.45)*ring*(0.08+t*0.6);
  vC=haze(c,q); gl_Position=VP*vec4(q,1.0);
}`
export const flatFS = HEAD + `in vec3 vC; out vec4 o; void main(){ o=vec4(vC,1.0); }`

const GROW = /* glsl */ `
uniform vec4 uPlace; // xyz, turn
uniform vec4 uTree;  // growth, size, phase, shimmer
vec3 place(vec3 p){ float c=cos(uPlace.w),s=sin(uPlace.w); return uPlace.xyz+vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)*uTree.y*mix(0.3,1.0,smoothstep(0.0,1.0,uTree.x)); }
vec3 spin(vec3 n){ float c=cos(uPlace.w),s=sin(uPlace.w); return vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); }
vec3 sway(vec3 q, float y, float hang){
  vec2 w=gust(uPlace.xyz+vec3(uTree.z)); float k=y*y*0.0042+hang*0.10;
  q.xz+=w*k; q.xz+=0.5*hang*0.14*sin(eye.w*1.1+q.xz*1.6+uTree.z)*sunCol.w; return q;
}
`
const BARK_IN = /* glsl */ `
layout(location=0) in vec3 aC; layout(location=1) in vec3 aQ; layout(location=2) in vec3 aN; layout(location=3) in vec4 aB;
vec3 bark(out float y){
  float g=uTree.x; float k=clamp((g-aB.z)/max(aB.y-aB.z,0.0001),0.0,1.0);
  float r=aB.x*k*pow(clamp((g-aB.z)/max(1.0-aB.z,0.001),0.0,1.0),0.82);
  vec3 p=mix(aQ,aC,k); y=p.y; return sway(place(p+aN*r),p.y,0.0);
}
`
export const barkVS = HEAD + GLOBALS + LAND + LIGHT + WIND + GROW + BARK_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec2 vT;
void main(){ float y; vP=bark(y); vN=spin(aN); vT=vec2(atan(aN.z,aN.x),aB.w); gl_Position=VP*vec4(vP,1.0); }`
export const barkFS = HEAD + GLOBALS + NOISE + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec2 vT; uniform vec3 uBarkA,uBarkB; uniform float uPaper,uFade; uniform vec4 uTree; out vec4 o;
void main(){
  vec3 n=normalize(vN);
  float f=noise(vec2(vT.x*3.0,vT.y*2.2))*0.6+noise(vec2(vT.x*8.0,vT.y*7.0))*0.4;
  vec3 c=mix(uBarkA,uBarkB,f);
  float mark=smoothstep(0.64,0.74,noise(vec2(vT.x*1.1+4.0,vT.y*9.0)));
  c=mix(c,vec3(0.07,0.06,0.055),mark*uPaper);
  c=mix(vec3(0.20,0.36,0.10),c,smoothstep(0.04,0.3,uTree.x)); // a shoot is green before it is wood
  float s=shade(vP+n*0.05,0.0018);
  float d=smoothstep(-0.25,0.9,dot(n,sun.xyz));
  vec3 v=normalize(eye.xyz-vP); float rim=pow(1.0-max(dot(n,v),0.0),3.0)*max(dot(-v,sun.xyz)*0.5+0.5,0.0);
  vec3 l=sunCol.rgb*s*(d+rim*0.5)+ambient(n)*0.9+lamps(vP)*(0.75);
  float al=uFade>=1.0?1.0:clamp(uFade*1.25-fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711,0.00584))))*0.25,0.0,1.0); if(al<0.04) discard;
  o=vec4(haze(c*l,vP),al);
}`
const LEAF_IN = /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aP; layout(location=2) in vec4 aN; layout(location=3) in vec4 aT; layout(location=4) in float aH;
uniform vec4 uLeaf; // cell, seedling cell, thin scale, card tilt
uniform vec3 uRight,uUp;
out vec2 vUV;
vec3 leafAt(out float k){
  float g=uTree.x;
  k=smoothstep(aP.w,aP.w+0.11,g)*(1.0-smoothstep(aT.w-0.08,aT.w,g));
  k*=1.0+0.18*sin(3.1416*clamp((g-aP.w)/0.11,0.0,1.0));
  vec3 c=sway(place(aP.xyz),aP.y,aH);
  float t=aT.y+sin(eye.w*(1.3+aT.x)+aP.x*7.0+aP.z*5.0)*0.10*sunCol.w;
  vec2 q=mat2(cos(t),sin(t),-sin(t),cos(t))*(a*2.0-1.0);
  float seedling=step(aT.x,-0.5);
  float s=aN.w*0.5*k*uTree.y*mix(0.42,1.0,smoothstep(0.0,0.75,g))*mix(uLeaf.z,1.0,seedling);
  float cell=mix(uLeaf.x,uLeaf.y,seedling);
  vUV=(vec2(mod(cell,4.0),floor(cell/4.0))+vec2(a.x,1.0-a.y))/4.0;
  return c+(uRight*q.x+uUp*q.y)*s;
}
`
export const leafVS = HEAD + GLOBALS + LAND + LIGHT + WIND + GROW + LEAF_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec3 vT; out float vS;
void main(){ float k; vP=leafAt(k); vN=spin(aN.xyz); vT=vec3(aT.x,aT.z,k); 
  vS=shade(vP+vN*0.35+sun.xyz*0.25,0.002); gl_Position=k<0.01?vec4(2.0,2.0,2.0,1.0):VP*vec4(vP,1.0); }`
export const leafFS = HEAD + GLOBALS + LIGHT + /* glsl */ `
in vec2 vUV; in vec3 vP; in vec3 vN; in vec3 vT; in float vS; uniform sampler2D uAtlas; uniform vec3 uA,uB,uC,uHeart; uniform float uFade; uniform vec4 uTree; out vec4 o;
void main(){
  vec4 t=texture(uAtlas,vUV);
  float lod=max(0.0,log2(length(fwidth(vUV))*1024.0)); float al=t.a*(1.0+lod*0.28);
  al=clamp((al-0.45)/max(fwidth(al),0.0001)+0.5,0.0,1.0)*(uFade>=1.0?1.0:clamp(uFade*1.25-fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711,0.00584))))*0.25,0.0,1.0)); if(al<0.04) discard;
  float tone=t.r/max(t.a,0.35);
  vec3 n=normalize(vN); vec3 v=normalize(eye.xyz-vP);
  // Painted in three tones: deep, body and light, with some cards leaning to the accent.
  float d=dot(n,sun.xyz); float lit=smoothstep(-0.42,0.62,d)*vS;
  vec3 body=vT.x<-0.5?vec3(0.20,0.42,0.09):mix(uB,uC,smoothstep(0.62,1.0,vT.x)*0.75);
  vec3 deep=vT.x<-0.5?vec3(0.08,0.20,0.06):uA;
  vec3 c=mix(deep,body,clamp(0.28+lit*0.85+(tone-0.75)*0.7,0.0,1.0));
  c*=0.78+0.34*tone; c=mix(c,uHeart,t.g/max(t.a,0.3)*step(0.0,vT.x)*0.85);
  float through=pow(max(dot(-v,sun.xyz),0.0),2.5)*(0.35+0.65*vS);
  float rim=pow(1.0-abs(dot(n,v)),2.0);
  vec3 l=sunCol.rgb*(lit*0.86+through*(0.26+0.42*rim)*smoothstep(0.5,1.0,vT.y))+ambient(n)*(0.42+0.68*vT.y)+lamps(vP)*(0.8);
  c=c*l+body*uTree.w*vec3(1.0,0.82,0.5)*(0.5+tone);
  float m=max(c.r,max(c.g,c.b)); c*=1.0/(1.0+0.13*max(0.0,m-0.6)*m); // pale blossom keeps its shape against the sun
  o=vec4(haze(c,vP),al);
}`
export const barkShadowVS = HEAD + GLOBALS + WIND + GROW + BARK_IN + `void main(){ float y; gl_Position=SM*vec4(bark(y),1.0); }`
export const leafShadowVS = HEAD + GLOBALS + WIND + GROW + LEAF_IN + `void main(){ float k; vec3 p=leafAt(k); gl_Position=k<0.01?vec4(2.0,2.0,2.0,1.0):SM*vec4(p,1.0); }`
export const emptyFS = HEAD + `void main(){}`
export const leafShadowFS = HEAD + `in vec2 vUV; uniform sampler2D uAtlas; void main(){ if(texture(uAtlas,vUV).a<0.4) discard; }`

// Stones, lamp bodies: instanced solids. aI = place + turn, aS = scale + kind, aG = glow
const SOLID_IN = /* glsl */ `
layout(location=0) in vec3 a; layout(location=1) in vec3 aN; layout(location=2) in float aM; layout(location=3) in vec4 aI; layout(location=4) in vec4 aS;
vec3 solid(){ float c=cos(aI.w),s=sin(aI.w); vec3 p=a*aS.xyz; return aI.xyz+vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
`
export const solidVS = HEAD + GLOBALS + SOLID_IN + /* glsl */ `
out vec3 vP; out vec3 vN; out vec3 vM;
void main(){ vP=solid(); float c=cos(aI.w),s=sin(aI.w); vec3 n=normalize(aN/aS.xyz); vN=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); vM=vec3(aM,aS.w,a.y); gl_Position=VP*vec4(vP,1.0); }`
export const solidFS = HEAD + GLOBALS + NOISE + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec3 vM; out vec4 o;
void main(){
  vec3 n=normalize(vN); float g=noise(vP.xz*6.0+vP.y*9.0)*0.6+noise(vP.xy*17.0)*0.4;
  vec3 stone=mix(vec3(0.30,0.31,0.30),vec3(0.55,0.54,0.49),g);
  stone=mix(stone,vec3(0.17,0.25,0.07),smoothstep(0.5,0.75,noise(vP.xz*2.6+5.0))*smoothstep(0.2,0.9,n.y)*0.8);
  float s=shade(vP+n*0.04,0.0016); float d=smoothstep(-0.15,0.95,dot(n,sun.xyz));
  vec3 l=sunCol.rgb*s*d+ambient(n)+lamps(vP)*0.4*step(vM.x,0.5);
  vec3 c=stone*l;
  if(vM.x>0.5){ // the paper drum of a lamp
    vec3 paper=vec3(0.62,0.56,0.45)*(0.9+0.1*sin(vM.z*70.0)); vec3 cold=paper*l;
    vec3 v=normalize(eye.xyz-vP); float core=pow(max(dot(n,v),0.0),1.3);
    vec3 warm=mix(vec3(1.0,0.36,0.08),vec3(1.0,0.78,0.40),core)*(1.1+2.0*core);
    c=mix(cold,warm*mix(0.72,1.0,sun.w)+cold*0.35,vM.y);
  }
  o=vec4(haze(c,vP),1.0);
}`
export const solidShadowVS = HEAD + GLOBALS + SOLID_IN + `void main(){ gl_Position=SM*vec4(solid(),1.0); }`

// Meadow flowers. aR: random place (or world place when w<0), aF: cell, size, colour index, seed
export const flowerVS = HEAD + GLOBALS + LAND + NOISE + LIGHT + WIND + GROUND_COLOUR + /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aR; layout(location=2) in vec4 aF;
uniform vec3 uRight,uUp; uniform vec4 uPatch; out vec2 vUV; out vec3 vC; out vec3 vH; out float vF; out vec3 vP;
void main(){
  bool fixedSpot=aR.w<0.0; vec2 p=fixedSpot?aR.xy:uPatch.xy+(fract(aR.xy-uPatch.xy/uPatch.z)-0.5)*uPatch.z;
  float drift=noise(p*0.23+aF.x*9.0+11.0);
  float k=fixedSpot?aR.z:smoothstep(0.5,0.72,drift)*(1.0-smoothstep(0.02,0.3,trail(p)))*(1.0-smoothstep(0.36,0.5,max(abs(p.x-uPatch.x),abs(p.y-uPatch.y))/uPatch.z));
  if(!fixedSpot) k*=1.0-smoothstep(0.0,0.2,clearing(p)); else k*=1.0-clearing(p);
  if(fogSun.w>0.0) k*=smoothstep(1.2,2.6,distance(p,eye.xz));
  float h=0.2+0.26*aF.w; vec3 b=vec3(p.x,land(p),p.y); vec2 w=gust(b); float ring=ringAt(b);
  vec3 c=b+vec3(w.x*0.16*h,h,w.y*0.16*h);
  float s=aF.y*k*(1.0+ring*0.7);
  vec3 face=normalize(uUp*0.62+normalize(cross(uRight,vec3(0.0,1.0,0.0)))*-0.2+vec3(0.0,0.5,0.0));
  vec2 q=a*2.0-1.0; vP=c+(uRight*q.x+(aF.x>7.5?uUp:face)*q.y)*s*0.5;
  vUV=(vec2(mod(aF.x,4.0),floor(aF.x/4.0))+vec2(a.x,1.0-a.y))/4.0;
  vec3 col=aF.z<0.5?vec3(0.92,0.90,0.82):aF.z<1.5?vec3(0.95,0.62,0.16):aF.z<2.5?vec3(0.36,0.36,0.82):vec3(0.90,0.42,0.50);
  float sh=shade(b+vec3(0.0,0.25,0.0),0.002);
  vec3 l=sunCol.rgb*sh*0.75+ambient(vec3(0.0,1.0,0.0))*0.95+lamps(c);
  vC=col*l+col*ring*0.5; vH=vec3(0.85,0.55,0.1)*l; vF=k; gl_Position=k<0.02?vec4(2.0,2.0,2.0,1.0):VP*vec4(vP,1.0);
}`
export const flowerFS = HEAD + GLOBALS + LIGHT + /* glsl */ `
in vec2 vUV; in vec3 vC; in vec3 vH; in float vF; in vec3 vP; uniform sampler2D uAtlas; out vec4 o;
void main(){ vec4 t=texture(uAtlas,vUV); float al=clamp((t.a-0.45)/max(fwidth(t.a),0.0001)+0.5,0.0,1.0); if(al<0.05) discard;
  vec3 c=vC*(0.6+0.45*t.r/max(t.a,0.35)); c=mix(c,vH,t.g/max(t.a,0.3)*step(vUV.y,0.5)); o=vec4(haze(c,vP),al); }`

// Things in the air. mode 0 halo, 1 mote or firefly, 2 drifting petal, 3 rising burst, 4 water
export const airVS = HEAD + GLOBALS + LAND + WIND + /* glsl */ `
layout(location=0) in vec2 a; layout(location=1) in vec4 aP; layout(location=2) in vec4 aC; layout(location=3) in vec4 aE;
uniform vec3 uRight,uUp; uniform vec3 uBox; out vec2 vQ; out vec4 vC; out float vH; flat out float vK;
void main(){
  float mode=aE.x, size=aP.w, t=eye.w; vec3 p=aP.xyz; vec4 c=aC; vec2 q=a*2.0-1.0; vK=0.0;
  if(mode<0.5){ c.rgb*=aC.a; }
  else if(mode<1.5){
    vec3 b=vec3(26.0,5.0,26.0); vec3 drift=vec3(sin(t*0.21+aE.y*40.0),sin(t*0.33+aE.y*70.0)*0.5,cos(t*0.17+aE.y*55.0))*0.9+vec3(t*0.10*sunCol.w,t*0.03,0.0);
    p=uBox+(fract(aP.xyz+(drift-uBox)/b)-0.5)*b; p.y=land(p.xz)+0.25+fract(aP.y+drift.y*0.05)*mix(4.2,1.9,sun.w);
    float blink=mix(0.55+0.45*sin(t*0.9+aE.y*90.0),pow(max(sin(t*0.8+aE.y*80.0),0.0),5.0),sun.w);
    float d=distance(p,eye.xyz); c.rgb=mix(sunCol.rgb*0.16,vec3(1.25,1.05,0.30)*1.5,sun.w)*blink*smoothstep(1.2,3.0,d)*(1.0-smoothstep(11.0,15.0,d));
    size*=mix(0.6,1.35,sun.w);
  } else {
    float life=aE.z, age=mode<2.5?mod(t+aE.y*life,life):t-aE.w-aE.y*(mode<3.5?0.7:0.55); float k=age/life;
    if(age<0.0||k>1.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
    float r1=fract(aE.y*57.3), r2=fract(aE.y*91.7); float an=r1*6.283; vec3 dir=vec3(cos(an),0.0,sin(an));
    vec2 w=gust(p);
    if(mode<2.5){ p+=dir*(0.4+r2)*aC.a; float floorY=land(p.xz); p.y=mix(p.y,floorY,k); p.xz+=w*age*0.28+vec2(sin(age*1.3+an),cos(age*1.1+an))*0.35; }
    else if(mode<3.5){ p+=dir*aC.a*(0.25+r2*1.5)*(1.0-exp(-age*1.5)); p.y+=(1.0-exp(-age*1.1))*(0.6+r1*2.4)-0.14*age*age; p.xz+=w*age*0.35; p.y=max(p.y,land(p.xz)+0.03); }
    else { p+=dir*0.9*sqrt(r2)*aC.a; p.y-=age*age*4.4; }
    float spinA=age*(1.2+r1*2.2)+an; q.x*=mix(1.0,abs(cos(age*(1.6+r2))),step(mode,3.5)); q=mat2(cos(spinA),sin(spinA),-sin(spinA),cos(spinA))*q;
    if(mode>3.5) q=(a*2.0-1.0)*vec2(0.5,2.2);
    vec3 l=mix(sunCol.rgb*0.55+ambT.rgb*0.9,vec3(1.0),mode<2.5?0.0:0.25); c.rgb*=l; c.a=smoothstep(0.0,0.06,k)*(1.0-smoothstep(0.8,1.0,k)); vK=mode>3.5?2.0:1.0;
  }
  vec3 at=p+(uRight*q.x+uUp*q.y)*size; vH=mode<0.5?(at.y-land(p.xz))/size:1.0;
  vQ=a*2.0-1.0; vC=c; gl_Position=VP*vec4(at,1.0);
}`
export const airFS = HEAD + /* glsl */ `
in vec2 vQ; in vec4 vC; in float vH; flat in float vK; out vec4 o;
void main(){ float d=length(vQ);
  if(vK<0.5){ float g=max(0.0,1.0-d); o=vec4(vC.rgb*(g*g*g*0.75+smoothstep(0.24,0.0,d))*smoothstep(0.0,0.45,vH),0.0); } // fades before it meets the ground
  else if(vK<1.5){ float m=1.0-smoothstep(0.80,0.98,length(vec2(vQ.x*1.5,vQ.y)+vec2(0.0,0.1*vQ.x*vQ.x))); o=vec4(vC.rgb*(0.82+0.18*vQ.y),1.0)*m*vC.a; }
  else { float m=1.0-smoothstep(0.4,1.0,d); o=vec4(vC.rgb,0.5)*m*vC.a; } }`

export const birdVS = HEAD + GLOBALS + /* glsl */ `
layout(location=0) in vec3 a; uniform vec4 uBird; uniform vec4 uWay; out vec3 vC;
void main(){ vec3 p=a; float f=uWay.z; p.y+=abs(a.x)*f*0.9-abs(a.x)*abs(a.x)*f*0.35; p.x*=1.0-abs(f)*0.22; p*=uBird.w;
  vec3 fwd=normalize(vec3(uWay.x,0.04,uWay.y)); vec3 r=normalize(cross(fwd,vec3(0.0,1.0,0.0))); vec3 q=uBird.xyz+r*p.x+vec3(0.0,1.0,0.0)*p.y+fwd*p.z;
  vC=mix(ambB.rgb*0.16+vec3(0.02,0.022,0.03),fog.rgb,0.3); gl_Position=VP*vec4(q,1.0); }`

const SCREEN_VS = HEAD + `out vec2 vUV; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUV=p; gl_Position=vec4(p*2.0-1.0,0.9999,1.0); }`
export const screenVS = SCREEN_VS

export const skyFS = HEAD + GLOBALS + NOISE + /* glsl */ `
in vec2 vUV; out vec4 o;
uniform vec3 uRight,uUp,uFwd,uTop,uMid,uLow,uCloud,uSunDir,uMoonDir; uniform vec2 uTan;
float ridge(float a,float f,float s){ return noise(vec2(a*f+s,s))*0.55+noise(vec2(a*f*2.3+s,s+4.0))*0.28+noise(vec2(a*f*5.1+s,s+9.0))*0.12; }
void main(){
  vec2 q=(vUV*2.0-1.0)*uTan; vec3 d=normalize(uFwd+uRight*q.x+uUp*q.y); float y=d.y;
  float sd=max(dot(d,uSunDir),0.0); float night=sun.w;
  vec3 c=mix(uLow,uMid,smoothstep(-0.02,0.20,y)); c=mix(c,uTop,smoothstep(0.14,0.66,y));
  float warm=smoothstep(-0.16,0.06,uSunDir.y);
  c+=fogSun.rgb*(pow(sd,7.0)*0.30+pow(sd,60.0)*0.35)*warm;
  // stars and moon
  if(night>0.02){
    vec2 sp=d.xz/(y+0.55)*52.0; vec2 id=floor(sp); float h=hash(id); vec2 f=fract(sp)-0.5-(vec2(hash(id+3.0),hash(id+8.0))-0.5)*0.7;
    float tw=0.6+0.4*sin(eye.w*(0.6+h*1.6)+h*60.0); c+=vec3(0.85,0.9,1.0)*step(0.84,h)*smoothstep(0.10*(0.4+0.6*fract(h*37.0)),0.0,length(f))*tw*night*smoothstep(0.05,0.35,y)*0.95;
    float md=dot(d,uMoonDir); float disc=smoothstep(0.999785,0.999825,md);
    
    c=mix(c,vec3(1.0,0.96,0.86)*(1.5-0.85*smoothstep(0.42,0.66,noise(d.xy*150.0+3.0)*0.6+noise(d.xy*330.0)*0.4)),disc*night);
    c+=vec3(0.45,0.55,0.75)*(pow(max(md,0.0),2600.0)*0.35+pow(max(md,0.0),40.0)*0.16)*night;
  }
  c+=vec3(1.0,0.86,0.6)*smoothstep(0.99925,0.9997,sd)*6.0*smoothstep(-0.06,0.03,uSunDir.y);
  // clouds, long and low, brushed by a slow wind
  if(y>0.0){
    vec2 p=d.xz/(y+0.30)*vec2(1.25,1.9)+vec2(eye.w*0.006,0.0); vec2 wq=vec2(fbm(p*1.1+2.0),fbm(p*1.1+9.0));
    float n=fbm(p*1.15+wq*0.95); float n2=fbm(p*1.15+wq*0.95+vec2(uSunDir.x,-0.4)*0.14);
    float m=smoothstep(0.50,0.63,n)*smoothstep(0.005,0.09,y)*(1.0-smoothstep(0.55,0.95,y));
    float lit=clamp(0.50+(n-n2)*4.2+(y-0.1)*0.5,0.0,1.0); vec3 cc=mix(mix(uMid,uTop,0.35)*0.92+uCloud*0.10,uCloud*mix(1.65,1.05,max(night,1.0-warm)),lit);
    cc+=fogSun.rgb*pow(sd,6.0)*0.4*warm; c=mix(c,cc,m*mix(0.86,0.5,night));
  }
  // hills behind hills, the last two wooded
  float a=atan(d.x,-d.z); vec3 far=mix(uLow,uMid,0.62); vec3 nearC=ambB.rgb*vec3(0.10,0.26,0.17)+uMid*0.05+sunCol.rgb*vec3(0.012,0.022,0.008);
  for(int i=0;i<5;i++){
    float fi=float(i); float b=a+eye.x*0.0012*fi; float w=1.0-fi*0.17;
    float h=0.006+0.118*w*ridge(b,1.35+fi*0.9,fi*17.3+5.0)-0.004*fi;
    float trees=0.0; float hb=h;
    if(i>1){ float f=fi-1.0; float x=b*(95.0+70.0*f)*(1.0+0.02*f); for(int k=0;k<2;k++){ float id=floor(x); float t=hash(vec2(id,fi+float(k)*7.0)); float u=abs(fract(x)-0.5)*2.0; trees=max(trees,(1.0-u*mix(1.25,1.0,t))*(0.35+0.65*t)*step(0.18,t)); x=x*1.0+0.47; } h+=max(trees,0.0)*0.0105/f*mix(1.0,1.5,noise(vec2(b*9.0,fi))); }
    float m=smoothstep(-0.0009,0.0009,h-y);
    float depth=pow((fi+0.45)/4.7,1.15); vec3 hc=mix(far,nearC,depth);
    hc*=1.0+0.16*(fbm(vec2(b*26.0,y*90.0+fi*5.0))-0.5)*(0.5+depth); hc=mix(hc,hc*vec3(1.16,1.10,0.86),smoothstep(0.4,0.8,noise(vec2(b*5.0+fi*3.0,y*18.0)))*0.5);
    float mist=smoothstep(hb+0.004,hb-0.045,y)*(0.82-fi*0.09)*(0.75+0.5*(noise(vec2(b*6.0-eye.w*0.01,fi*3.0+y*20.0))-0.3));
    hc=mix(hc,mix(fog.rgb,fogSun.rgb,pow(sd,5.0)*0.7*warm),clamp(mist,0.0,0.95)); c=mix(c,hc,m);
  }
  o=vec4(c,1.0);
}`

export const blurFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main(){ vec3 c=vec3(0.0);
  // 13-tap tent: soft, and steady when the camera moves
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 t=texture(uTex,vUV+vec2(x,y)*uStep*1.35).rgb; c+=t*(2.0-abs(float(x)))*(2.0-abs(float(y)))/16.0; }
  if(uCut>0.0){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uCut,uCut*2.2,l); c=min(c,vec3(6.0)); }
  o=vec4(c,1.0); }`

export const raysFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform highp sampler2D uDepth; uniform vec3 uAt;
void main(){ vec2 s=(uAt.xy-vUV)/30.0; vec2 p=vUV; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(0.067,0.0058)))); p+=s*j; vec3 c=vec3(0.0); float w=1.0;
  for(int i=0;i<30;i++){ float sky=step(0.99999,texture(uDepth,p).r); c+=min(texture(uTex,p).rgb,vec3(1.6))*sky*w; w*=0.955; p+=s; }
  float r=length((vUV-uAt.xy)*vec2(1.6,1.0)); o=vec4(c/30.0*uAt.z*exp(-r*1.5),1.0); }`

export const gradeFS = HEAD + /* glsl */ `
in vec2 vUV; out vec4 o; uniform sampler2D uScene,uSoft,uBloom,uBloom2,uRays; uniform highp sampler2D uDepth;
uniform vec4 uLens; // focus distance, blur amount, near, far
uniform vec4 uMood; // exposure, time, quiet, night
uniform vec2 uPx;
float dist(vec2 p){ float z=texture(uDepth,p).r*2.0-1.0; return 2.0*uLens.z*uLens.w/(uLens.w+uLens.z-z*(uLens.w-uLens.z)); }
void main(){
  vec3 c=texture(uScene,vUV).rgb;
  if(uLens.y>0.001){ float d=dist(vUV); float k=smoothstep(1.35,3.6,d/uLens.x)*uLens.y; k=max(k,(1.0-smoothstep(0.25,0.6,d/uLens.x))*uLens.y*0.9);
    vec3 s=vec3(0.0); for(int i=0;i<8;i++){ float a=float(i)*0.785; s+=texture(uSoft,vUV+vec2(cos(a),sin(a))*uPx*5.0*k).rgb; } c=mix(c,s/8.0,k); }
  c+=texture(uBloom,vUV).rgb*0.34+texture(uBloom2,vUV).rgb*0.42+texture(uRays,vUV).rgb;
  c*=uMood.x; c=1.0-exp(-c*1.34); c=pow(c,vec3(1.0/2.2));
  float l=dot(c,vec3(0.3,0.59,0.11)); c=mix(vec3(l),c,1.14); c=mix(c,c*c*(3.0-2.0*c),0.34);
  vec2 q=vUV-0.5; float v=1.0-dot(q,q)*mix(0.34,0.72,uMood.z); c*=v;
  float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5); c+=(g-0.5)*0.014;
  o=vec4(c,1.0); }`
