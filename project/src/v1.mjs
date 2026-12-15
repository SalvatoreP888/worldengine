// The renderer never owns the world. All queries use this versioned spherical field.
export const RADIUS = 100000;
export const VERSION = 1;
export const TAU = 2*Math.PI;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
export const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l]};
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function hash(x,y,z,seed=0){let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(z|0,1274126177)^Math.imul(seed|0,1597334677);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
export function noise(x,y,z,seed){const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);const a=smooth(x-i),b=smooth(y-j),c=smooth(z-k);return mix(mix(mix(hash(i,j,k,seed),hash(i+1,j,k,seed),a),mix(hash(i,j+1,k,seed),hash(i+1,j+1,k,seed),a),b),mix(mix(hash(i,j,k+1,seed),hash(i+1,j,k+1,seed),a),mix(hash(i,j+1,k+1,seed),hash(i+1,j+1,k+1,seed),a),b),c)*2-1;}
export function fbm(d,f,seed,n=4){let v=0,a=.54;for(let i=0;i<n;i++){v+=a*noise(d[0]*f,d[1]*f,d[2]*f,seed+i*1013);f*=2.07;a*=.5;}return v;}
export const TOOLS=['land','ocean','raise','lower','forest','grass','desert','snow'];
export const BIOMES=['forest','grass','desert','snow'];
export function newWorld(seed=13428,generated=false){return {version:VERSION,radius:RADIUS,name:'Untitled world',seed:seed>>>0,generated,sea:0,strokes:[]};}
export function makeStroke(tool,direction,radius,strength){const d=unit(...direction);return {tool,d,r:clamp(radius,300,55000),s:clamp(strength,.05,1)};}
export function compileWorld(world){return {...world,strokes:world.strokes.map(s=>({...s,edge:Math.cos(s.r/RADIUS)}))};}
export function field(world,d){const seed=world.seed;const continent=fbm(d,2.65,seed,5);const rolling=fbm(d,15,seed+48,4);const ridge=Math.pow(1-Math.abs(fbm(d,9,seed+216,4)),3)*Math.max(0,fbm(d,4.6,seed+11,3)+.22);let h=world.generated?(continent+.035)*3800+rolling*350+ridge*1900:-680+rolling*100;
 const rough=fbm(d,410,seed+608,3)*19+fbm(d,3200,seed+718,2)*2.8;let override=null,weight=0;
 for(const s of world.strokes){const edge=s.edge??Math.cos(s.r/RADIUS),v=dot(d,s.d);if(v<=edge)continue;const a=smooth((v-edge)/(1-edge))*s.s;
  if(s.tool==='land')h=mix(h,Math.max(h,360+rolling*420+ridge*1250),a);
  else if(s.tool==='ocean')h=mix(h,Math.min(h,-420+rolling*85),a);
  else if(s.tool==='raise')h+=a*850;
  else if(s.tool==='lower')h-=a*850;
  else if(a>.2){override=s.tool;weight=a;}
 }
 h=clamp(h+rough,-4200,6200);const temperature=1-Math.abs(d[1])*.88-Math.max(h,0)/4600+fbm(d,5,seed+34,3)*.16;const moisture=fbm(d,6.4,seed+990,4)+.12;
 let biome=h<world.sea?'ocean':h-world.sea<28?'shore':temperature<.18?'snow':moisture<-.12&&temperature>.46?'desert':moisture>.025?'forest':'grass';
 if(override&&h>world.sea+28&&weight>.22)biome=override;
 return {h, surface:Math.max(h,world.sea),biome,temperature,moisture,rough};}
export function faceDirection(face,u,v){switch(face){case 0:return unit(1,v,-u);case 1:return unit(-1,v,u);case 2:return unit(u,1,-v);case 3:return unit(u,-1,v);case 4:return unit(u,v,1);case 5:return unit(-u,v,-1);default:throw Error('face');}}
export function faceUV(face,d){const [x,y,z]=d;switch(face){case 0:return x>0?[-z/x,y/x]:null;case 1:return x<0?[z/-x,y/-x]:null;case 2:return y>0?[x/y,-z/y]:null;case 3:return y<0?[x/-y,z/-y]:null;case 4:return z>0?[x/z,y/z]:null;case 5:return z<0?[-x/-z,y/-z]:null;}}
export function tileBounds(level,x,y){let size=2/(2**level);return [x*size-1,y*size-1,size];}
export function validateWorld(input){if(!input||input.version!==VERSION||input.radius!==RADIUS||!Number.isInteger(input.seed)||input.seed<0||input.seed>4294967295||typeof input.generated!=='boolean'||!Number.isFinite(input.sea)||Math.abs(input.sea)>2000||!Array.isArray(input.strokes)||input.strokes.length>1600)throw Error('Unsupported or damaged planet file.');const strokes=input.strokes.map(s=>{if(!s||!TOOLS.includes(s.tool)||!Array.isArray(s.d)||s.d.length!==3||!s.d.every(Number.isFinite)||Math.hypot(...s.d)<.9||Math.hypot(...s.d)>1.1||!Number.isFinite(s.r)||s.r<300||s.r>55000||!Number.isFinite(s.s)||s.s<.05||s.s>1)throw Error('Invalid terrain stroke.');return {tool:s.tool,d:[...s.d],r:s.r,s:s.s};});return {version:VERSION,radius:RADIUS,seed:input.seed,generated:input.generated,sea:input.sea,name:typeof input.name==='string'?input.name.slice(0,80):'Untitled world',strokes};}
const srgb=n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;};
const rgb=(r,g,b)=>[srgb(r),srgb(g),srgb(b)];
const palette={deep:rgb(10,36,57),mid:rgb(17,73,101),shallow:rgb(38,127,132),sand:rgb(182,158,106),forest:rgb(38,82,43),grass:rgb(105,144,72),desert:rgb(191,142,77),snow:rgb(210,226,231),rock:rgb(113,109,101)};
export function terrainColor(f,world,d){const depth=world.sea-f.h;let c;if(depth>0){let q=clamp(depth/800,0,1);let low=q<.35?palette.shallow:palette.mid,high=q<.35?palette.mid:palette.deep,t=q<.35?q/.35:(q-.35)/.65;c=low.map((n,i)=>mix(n,high[i],t));}else {c=[...(f.biome==='shore'?palette.sand:palette[f.biome]??palette.grass)];const rock=clamp((f.h-1100)/1800,0,.86);if(f.biome!=='snow')c=c.map((n,i)=>mix(n,palette.rock[i],rock));if(f.h>2300)c=c.map((n,i)=>mix(n,palette.snow[i],smooth((f.h-2300)/1500)));}const detail=1+fbm(d,80,world.seed+309,3)*.35+f.rough*.003;return c.map(n=>clamp(n*detail,0,1));}
// A fixed global cell lattice gives trees the same identity at every camera LOD.
export function treeAt(world,face,x,y,grid=16384){const seed=world.seed;const a=hash(x,y,face,seed+101),b=hash(x,y,face,seed+102);const d=faceDirection(face,-1+2*(x+.1+.8*a)/grid,-1+2*(y+.1+.8*b)/grid);const f=field(world,d);if(f.biome!=='forest'||f.h<world.sea+35||hash(x,y,face,seed+103)>.76)return null;return {id:`${face}:${x}:${y}`,d,h:f.h,size:3.5+hash(x,y,face,seed+104)*7,shade:hash(x,y,face,seed+105)};}
