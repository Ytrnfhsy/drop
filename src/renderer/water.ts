import { NODES } from './contour.ts';
import { DROPLETS, type Droplet } from './spray.ts';
import type { Rgb } from './palette.ts';

/** Сторона квадратної обкладинки, яку бачить шейдер. */
export const ART_SIZE = 384;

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
uniform float uClarity;  // 1 — крізь воду добре видно й вікна під нею
uniform float uNeck;     // товщина водяної шийки, фізичні пікселі
uniform sampler2D uArt[2];  // попередня й теперішня обкладинки
uniform vec2 uHasArt;    // чи вони є: 0 або 1
uniform float uBlend;    // перехід від попередньої до теперішньої
out vec4 color;

// Крапля над картинкою — лінза: посередині збільшує, а до краю стискає.
vec3 through(sampler2D art,vec2 e,vec2 shape,float size){
  float q=length(e);
  vec2 flow=.008*vec2(sin(uSwirl*2.1+e.y*5.),cos(uSwirl*1.7+e.x*5.)); // вода ледь колишеться
  vec2 at=e*shape*mix(.66,1.,q*q*q*q);
  float lod=max(0.,log2(${ART_SIZE}.*.33/size));
  vec2 split=e*.022*q*q*q; // біля краю світло розкладається на кольори
  return vec3(textureLod(art,.5+.5*(at-split)+flow,lod).r,
    textureLod(art,.5+.5*at+flow,lod).g,textureLod(art,.5+.5*(at+split)+flow,lod).b);
}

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
  vec2 hostE=e,small=vec2(0.);
  float only=0.,size=1.; // наскільки тут маленька крапля, а не велика, та її радіус
  for(int i=0;i<${DROPLETS};i++){
    vec3 b=uDrops[i];
    if(b.z<=0.)continue;
    vec2 m=(p-b.xy)/b.z;
    float own=length(p-b.xy)-b.z;
    float h=clamp(.5+.5*(host-own)/uNeck,0.,1.);
    float joined=mix(host,own,h)-uNeck*h*(1.-h);
    if(joined<field){field=joined;small=m/max(length(m),1.);e=mix(hostE,small,h);only=h;size=b.z;}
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

  vec2 has=uHasArt*vec2(1.-uBlend,uBlend);
  float art=has.x+has.y; // 1 — крізь краплю видно обкладинку
  c*=1.-art;
  float wide=max(uHalf.x,uHalf.y);
  // У шийці картинки обох крапель перетікають одна в одну, а не рвуться.
  if(art>0.&&only<1.)c+=(1.-only)*(through(uArt[0],hostE,uHalf/wide,wide)*has.x+through(uArt[1],hostE,uHalf/wide,wide)*has.y);
  if(art>0.&&only>0.)c+=only*(through(uArt[0],small,vec2(1.),size)*has.x+through(uArt[1],small,vec2(1.),size)*has.y);

  // Гучність: крапля наповнена, як склянка.
  float surface=(1.-2.*uLevel)+.05*sin(p.x/uHalf.y*5.);
  c=mix(c,mix(c*.55,mix(c,vec3(1.),.42),smoothstep(-.03,.03,e.y-surface)),uShow);
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*.6+.35,uDull*.85);

  c=mix(c,c*mix(.5,.36,art),uOpen*smoothstep(1.,.5,q)); // під назвою темніше, щоб її було легко читати

  float glow=max(dot(n.xy,vec2(.6,.8)),0.);          // світло, що пройшло крізь краплю
  c+=(vec3(1.)-c)*glow*glow*mix(.42,.3,art)*smoothstep(1.,.8,q);
  c*=1.-mix(.5,.42,art)*smoothstep(mix(.62,.78,art),1.,q)*(1.-.55*glow);       // темніший край
  float rim=smoothstep(.8,.88,q)*smoothstep(.97,.9,q)*smoothstep(.55,.95,glow);
  float spec=pow(max(dot(n,normalize(vec3(-.42,-.62,.66))),0.),38.);
  vec2 g=mat2(.88,-.47,.47,.88)*(n.xy-vec2(-.33,-.55));
  float pane=smoothstep(1.,.55,length(g/vec2(.42,.21)))*(.75-.5*smoothstep(-.75,-.3,n.y))*mix(1.,.62,art);
  float light=clamp(rim*.55+spec*.55+pane,0.,1.);
  c=mix(c,vec3(1.),light);

  float body=mix(mix(.96,mix(.97,.8,smoothstep(.7,1.,q)),art),mix(.38,.88,smoothstep(.35,1.,q)),uClear)*(1.-.35*uDull);
  body=mix(body,body*mix(.3,.8,smoothstep(.6,1.,q)),uClarity);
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
  clarity: number;
  /** Розмір краплі відносно звичайного. */
  scale: number;
  tones: Rgb[];
  /** Попередня й теперішня обкладинки, перехід між ними від 0 до 1. */
  arts: [ImageBitmap | null, ImageBitmap | null];
  blend: number;
  outline: Float32Array;
  /** Координати від центра великої краплі, не від середини вікна. */
  drops: Droplet[];
  /** Ділянка вікна, де є що малювати: середина й півосі. Решта лишається прозорою. */
  area: { x: number; y: number; hx: number; hy: number };
}

type Draw = (s: Scene | null) => void;

/** Чи малює замість відеокарти процесор: так буває у віртуальних машинах і без драйвера. */
export function drawnByProcessor(canvas: HTMLCanvasElement): boolean {
  const gl = canvas.getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return !!info && /swiftshader|basic render|llvmpipe|softpipe/i.test(String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)));
}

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
  const [uDrops, uNeck, uClarity] = ['uDrops', 'uNeck', 'uClarity'].map(at);
  const uUnit = at('uUnit');
  const [uClear, uSwirl, uLevel, uShow, uDull] =
    ['uClear', 'uSwirl', 'uLevel', 'uShow', 'uDull'].map(at);

  gl.uniform1iv(at('uArt'), [0, 1]);
  const [uHasArt, uBlend] = ['uHasArt', 'uBlend'].map(at);
  const textures = [0, 1].map((i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { shown: null as ImageBitmap | null };
  });

  // Процесорові вчетверо більше пікселів на щільному екрані не по силі.
  const sparing = drawnByProcessor(canvas);
  let empty = false;
  let placed = '';
  return (s) => {
    if (!s && empty) return; // порожнє полотно вдруге не чистимо: це теж коштує кадру
    empty = !s;
    const scale = sparing ? Math.min(1, devicePixelRatio) : devicePixelRatio;
    if (!s) {
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    // Полотно не більше за потрібну ділянку: система накладає його на екран цілком.
    const { area } = s;
    const w = Math.ceil(area.hx * scale) * 2;
    const h = Math.ceil(area.hy * scale) * 2;
    const left = Math.round(area.x * scale) - w / 2;
    const top = Math.round(area.y * scale) - h / 2;
    const place = [w, h, left, top, scale].join();
    if (place !== placed) {
      placed = place;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      canvas.style.width = `${w / scale}px`;
      canvas.style.height = `${h / scale}px`;
      canvas.style.transform = `translate(${left / scale}px,${top / scale}px)`;
    }
    const x = s.x * scale - left - w / 2;
    const y = s.y * scale - top - h / 2;
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Шейдер рахує лише там, де зараз справді є вода.
    const swell = s.unit * Math.max(0, ...s.outline) + 9 * s.scale + 3;
    const box = { left: -s.hx - swell, right: s.hx + swell, top: -s.hy - swell, bottom: s.hy + swell };
    for (const d of s.drops) {
      if (!d.flying) continue;
      const r = d.r + 9 * s.scale + 3;
      box.left = Math.min(box.left, d.x - r);
      box.right = Math.max(box.right, d.x + r);
      box.top = Math.min(box.top, d.y - r);
      box.bottom = Math.max(box.bottom, d.y + r);
    }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(w / 2 + x + box.left * scale), Math.floor(h / 2 - y - box.bottom * scale),
      Math.ceil((box.right - box.left) * scale) + 1, Math.ceil((box.bottom - box.top) * scale) + 1);
    gl.uniform2f(uSize, w, h);
    gl.uniform2f(uCenter, x, y);
    gl.uniform2f(uHalf, s.hx * scale, s.hy * scale);
    gl.uniform1f(uRound, s.round);
    gl.uniform1f(uUnit, s.unit * scale);
    gl.uniform1f(uOpen, s.open);
    gl.uniform1f(uClear, s.clear);
    gl.uniform1f(uSwirl, s.swirl);
    gl.uniform1f(uLevel, s.level);
    gl.uniform1f(uShow, s.show);
    gl.uniform1f(uDull, s.dull);
    s.arts.forEach((art, i) => {
      if (!art || textures[i].shown === art) return;
      textures[i].shown = art;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
    gl.uniform2f(uHasArt, s.arts[0] ? 1 : 0, s.arts[1] ? 1 : 0);
    gl.uniform1f(uBlend, s.blend);
    gl.uniform3fv(uTone, s.tones.flat());
    gl.uniform1fv(uOffset, s.outline);
    gl.uniform3fv(uDrops, s.drops.flatMap((d) => [d.x * scale, d.y * scale, d.flying ? d.r * scale : 0]));
    gl.uniform1f(uNeck, 9 * s.scale * scale);
    gl.uniform1f(uClarity, s.clarity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
