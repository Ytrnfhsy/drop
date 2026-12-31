import { NODES } from './contour.ts';
import type { Rgb } from './palette.ts';

const VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;      // розмір полотна, фізичні пікселі
uniform float uRadius;   // фізичні пікселі
uniform float uClear;    // 1 — прозора вода без обкладинки
uniform vec3 uTone[3];
uniform float uOffset[${NODES}];
out vec4 color;

float offsetAt(float angle){
  float f=fract(angle/6.2831853)*float(${NODES});
  int i=int(f); float t=fract(f);
  float a=uOffset[(i+${NODES - 1})%${NODES}],b=uOffset[i%${NODES}],c=uOffset[(i+1)%${NODES}],d=uOffset[(i+2)%${NODES}];
  return b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));
}
void main(){
  vec2 p=gl_FragCoord.xy-uSize*.5; p.y=-p.y;   // y вниз, як на екрані
  float dist=length(p);
  float edge=uRadius*(1.+offsetAt(atan(p.y,p.x)));
  float cover=clamp(edge-dist+.5,0.,1.);
  if(cover<=0.){color=vec4(0.);return;}
  float q=min(dist/edge,1.);
  float z=sqrt(1.-q*q);
  vec3 n=vec3(dist>0.?p/dist*q:vec2(0.),z);

  // Тони обкладинки, викривлені товщею води.
  vec2 u=n.xy*(.65+.35*z);
  vec3 c=mix(uTone[0],uTone[1],smoothstep(-.35,1.,u.y*.8-u.x*.35));
  c=mix(c,uTone[2],smoothstep(.75,.0,length(u-vec2(-.62,.25)))*.85);

  float through=max(dot(n.xy,vec2(.6,.8)),0.);          // світло, що пройшло крізь краплю
  c+=(vec3(1.)-c)*through*through*.42*smoothstep(1.,.8,q);
  c*=1.-.5*smoothstep(.62,1.,q)*(1.-.55*through);       // темніший край
  float rim=smoothstep(.8,.88,q)*smoothstep(.97,.9,q)*smoothstep(.55,.95,through);
  float spec=pow(max(dot(n,normalize(vec3(-.42,-.62,.66))),0.),38.);
  vec2 g=mat2(.88,-.47,.47,.88)*(n.xy-vec2(-.33,-.55));
  float pane=smoothstep(1.,.55,length(g/vec2(.42,.21)))*(.75-.5*smoothstep(-.75,-.3,n.y));
  float light=clamp(rim*.55+spec*.55+pane,0.,1.);
  c=mix(c,vec3(1.),light);

  float body=mix(.96,mix(.38,.88,smoothstep(.35,1.,q)),uClear);
  float a=max(body,light)*cover;
  color=vec4(c*a,a);
}`;

export interface Scene { radius: number; clear: number; tones: Rgb[]; offset: Float32Array }

type Draw = (s: Scene) => void;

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
  const [uSize, uRadius, uClear, uTone, uOffset] = ['uSize', 'uRadius', 'uClear', 'uTone', 'uOffset'].map(at);

  return ({ radius, clear, tones, offset }) => {
    const scale = devicePixelRatio;
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uSize, w, h);
    gl.uniform1f(uRadius, radius * scale);
    gl.uniform1f(uClear, clear);
    gl.uniform3fv(uTone, tones.flat());
    gl.uniform1fv(uOffset, offset);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
