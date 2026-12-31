import { NODES } from './contour.ts';
import { DROPLETS, type Droplet } from './spray.ts';
import type { Rgb } from './palette.ts';

const VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;      // розмір полотна, фізичні пікселі
uniform vec2 uHalf;      // півширина й піввисота, фізичні пікселі
uniform float uUnit;     // піввисота самої краплі: від неї міряються коливання
uniform float uRound;    // 2 — еліпс, більше — м'якша коробка
uniform float uOpen;     // 1 — розкрита, з назвою
uniform vec2 uCenter;    // зсув від середини полотна, y вниз
uniform float uSwirl;    // поворот кольорів, радіани
uniform float uLevel;    // гучність 0..1
uniform float uShow;     // видимість рівня гучності
uniform float uDull;     // 1 — зупинено, колір зблід
uniform float uClear;    // 1 — прозора вода без обкладинки
uniform vec3 uTone[3];
uniform float uOffset[${NODES}];
uniform vec3 uDrops[${DROPLETS}]; // маленькі краплі: місце від центра великої та радіус; 0 — немає
uniform float uNeck;     // товщина водяної шийки, фізичні пікселі
out vec4 color;

float offsetAt(float angle){
  float f=fract(angle/6.2831853)*float(${NODES});
  int i=int(f); float t=fract(f);
  float a=uOffset[(i+${NODES - 1})%${NODES}],b=uOffset[i%${NODES}],c=uOffset[(i+1)%${NODES}],d=uOffset[(i+2)%${NODES}];
  return b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));
}
void main(){
  vec2 p=gl_FragCoord.xy-uSize*.5; p.y=-p.y; p-=uCenter;   // y вниз, як на екрані
  float dist=length(p);
  vec2 dir=dist>0.?p/dist:vec2(1.,0.);
  float edge=pow(pow(abs(dir.x)/uHalf.x,uRound)+pow(abs(dir.y)/uHalf.y,uRound),-1./uRound)+uUnit*offsetAt(atan(p.y,p.x));
  vec2 e=p/uHalf; // розтягнута крапля освітлена так само, як кругла
  e=dist>0.?normalize(e)*min(dist/edge,1.):vec2(0.);

  // Кожна маленька крапля тягнеться шийкою до великої, але не до сусідніх.
  float host=dist-edge,field=host;
  vec2 hostE=e;
  for(int i=0;i<${DROPLETS};i++){
    vec3 b=uDrops[i];
    if(b.z<=0.)continue;
    vec2 m=(p-b.xy)/b.z;
    float own=length(p-b.xy)-b.z;
    float h=clamp(.5+.5*(host-own)/uNeck,0.,1.);
    float joined=mix(host,own,h)-uNeck*h*(1.-h);
    if(joined<field){field=joined;e=mix(hostE,m/max(length(m),1.),h);}
  }
  float gap=-field;
  float cover=clamp(gap/max(length(vec2(dFdx(gap),dFdy(gap))),.5)+.5,0.,1.);
  if(cover<=0.){color=vec4(0.);return;}
  float q=min(length(e),1.);
  float z=sqrt(1.-q*q);
  vec3 n=vec3(e,z);

  // Тони обкладинки, викривлені товщею води.
  float cs=cos(uSwirl),sn=sin(uSwirl);
  vec2 u=mat2(cs,sn,-sn,cs)*n.xy*(.65+.35*z);
  vec3 c=mix(uTone[0],uTone[1],smoothstep(-.35,1.,u.y*.8-u.x*.35));
  c=mix(c,uTone[2],smoothstep(.75,.0,length(u-vec2(-.62,.25)))*.85);

  // Гучність: крапля наповнена, як склянка.
  float surface=(1.-2.*uLevel)+.05*sin(p.x/uHalf.y*5.);
  c=mix(c,mix(c*.55,mix(c,vec3(1.),.42),smoothstep(-.03,.03,e.y-surface)),uShow);
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*.6+.35,uDull*.85);

  c=mix(c,c*.5,uOpen*smoothstep(1.,.5,q)); // під назвою темніше, щоб її було легко читати

  float through=max(dot(n.xy,vec2(.6,.8)),0.);          // світло, що пройшло крізь краплю
  c+=(vec3(1.)-c)*through*through*.42*smoothstep(1.,.8,q);
  c*=1.-.5*smoothstep(.62,1.,q)*(1.-.55*through);       // темніший край
  float rim=smoothstep(.8,.88,q)*smoothstep(.97,.9,q)*smoothstep(.55,.95,through);
  float spec=pow(max(dot(n,normalize(vec3(-.42,-.62,.66))),0.),38.);
  vec2 g=mat2(.88,-.47,.47,.88)*(n.xy-vec2(-.33,-.55));
  float pane=smoothstep(1.,.55,length(g/vec2(.42,.21)))*(.75-.5*smoothstep(-.75,-.3,n.y));
  float light=clamp(rim*.55+spec*.55+pane,0.,1.);
  c=mix(c,vec3(1.),light);

  float body=mix(.96,mix(.38,.88,smoothstep(.35,1.,q)),uClear)*(1.-.35*uDull);
  body=mix(body,.96,uOpen*.75);
  float a=max(body,light)*cover;
  color=vec4(c*a,a);
}`;

export interface Scene {
  hx: number;
  hy: number;
  /** Піввисота самої краплі, коли вона розтікається у велике вікно. */
  unit: number;
  round: number;
  open: number;
  x: number;
  y: number;
  swirl: number;
  level: number;
  show: number;
  dull: number;
  clear: number;
  tones: Rgb[];
  outline: Float32Array;
  /** Координати від центра великої краплі, не від середини вікна. */
  drops: Droplet[];
  /** Ділянка вікна, де є що малювати: середина й півосі. Решта лишається прозорою. */
  area: { x: number; y: number; hx: number; hy: number };
}

type Draw = (s: Scene | null) => void;

/**
 * Малює краплю. Полотно прозоре: альфа йде просто на робочий стіл.
 * Після сну або збою драйвера контекст WebGL зникає; тоді все створюється
 * заново, а `onRestored` просить намалювати кадр.
 */
export function createWater(canvas: HTMLCanvasElement, onRestored: () => void): Draw {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) throw new Error('WebGL2 недоступний');
  let draw: Draw | null = gl.isContextLost() ? null : prepare(gl, canvas);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // без цього браузер не поверне контекст
    draw = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = prepare(gl, canvas);
    onRestored();
  });
  return (scene) => draw?.(scene);
}

function prepare(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): Draw | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null; // контекст щойно зник, чекаємо на відновлення
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'шейдер');
    }
  }
  gl.linkProgram(program);
  if (gl.isContextLost()) return null;
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'програма');
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const at = (name: string) => gl.getUniformLocation(program, name);
  const [uSize, uCenter, uTone, uOffset] = ['uSize', 'uCenter', 'uTone', 'uOffset'].map(at);
  const [uHalf, uRound, uOpen] = ['uHalf', 'uRound', 'uOpen'].map(at);
  const [uDrops, uNeck] = ['uDrops', 'uNeck'].map(at);
  const uUnit = at('uUnit');
  const [uClear, uSwirl, uLevel, uShow, uDull] =
    ['uClear', 'uSwirl', 'uLevel', 'uShow', 'uDull'].map(at);

  return (s) => {
    const scale = devicePixelRatio;
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!s) return;
    // Шейдер рахує лише довкола краплі, а не все вікно.
    const { area } = s;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(w / 2 + (area.x - area.hx) * scale), Math.floor(h / 2 - (area.y + area.hy) * scale),
      Math.ceil(area.hx * 2 * scale), Math.ceil(area.hy * 2 * scale));
    gl.uniform2f(uSize, w, h);
    gl.uniform2f(uCenter, s.x * scale, s.y * scale);
    gl.uniform2f(uHalf, s.hx * scale, s.hy * scale);
    gl.uniform1f(uRound, s.round);
    gl.uniform1f(uUnit, s.unit * scale);
    gl.uniform1f(uOpen, s.open);
    gl.uniform1f(uClear, s.clear);
    gl.uniform1f(uSwirl, s.swirl);
    gl.uniform1f(uLevel, s.level);
    gl.uniform1f(uShow, s.show);
    gl.uniform1f(uDull, s.dull);
    gl.uniform3fv(uTone, s.tones.flat());
    gl.uniform1fv(uOffset, s.outline);
    gl.uniform3fv(uDrops, s.drops.flatMap((d) => [d.x * scale, d.y * scale, d.flying ? d.r * scale : 0]));
    gl.uniform1f(uNeck, 9 * scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
