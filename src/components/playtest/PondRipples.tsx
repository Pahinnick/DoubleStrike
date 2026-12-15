import { useEffect, useRef, type RefObject } from 'react'

// Water ripples for the pond playmat: while a ripple is spreading, this canvas covers the pond
// floor and koi layers with its own WebGL drawing of them, bent outward by expanding wave trains
// with light catching on the crests. With nothing spreading it hides and draws nothing, so the
// plain image layers underneath show and no frame loop runs.
//
// The canvas draws the same two images the DOM layers do, with the same oversize (bleed) and the
// same parallax lean, so swapping between them is seamless — or, on a video mat, the video's
// current frame each frame. A ripple's age is measured from when it first reaches this component.

export type PondRipple = { id: number; x: number; y: number }

type Vec = { x: number; y: number }

/** What's under the water: the two still layers (floor, then koi), or a playing video. */
type Source = { back: string; middle: string } | { video: RefObject<HTMLVideoElement | null> }

type Props = {
  source: Source
  width: number
  height: number
  /** How far each image layer extends past the mat on every side, in mat pixels. */
  bleed: Vec
  /** The CSS translate each layer has right now (its parallax lean), in mat pixels. */
  leanBack: Vec
  leanMiddle: Vec
  ripples: PondRipple[]
}

const LIFE_MS = 4000
// Must match the shader's array size.
const MAX_LIVE = 8

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const FRAGMENT = `
precision mediump float;
uniform sampler2D uBack;
uniform sampler2D uMid;
uniform vec2 uSize;
uniform vec2 uBleed;
uniform vec2 uLeanBack;
uniform vec2 uLeanMid;
uniform vec3 uRipples[8];
varying vec2 vUv;

vec2 layerUv(vec2 p, vec2 lean) {
  return (p + uBleed - lean) / (uSize + 2.0 * uBleed);
}

void main() {
  vec2 p = vUv * uSize;
  vec2 off = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 r = uRipples[i];
    if (r.z < 0.0) continue;
    vec2 dv = p - r.xy;
    float d = length(dv);
    // The wave train's middle runs outward, slowing as it goes; it is a few wavelengths wide.
    float radius = 30.0 + 430.0 * (1.0 - exp(-r.z * 0.75));
    float x = d - radius;
    // Fades in over the first moment, out softly before LIFE_MS so it never cuts off.
    float env = exp(-x * x / 9000.0) * exp(-0.55 * r.z) * smoothstep(0.0, 0.1, r.z) * (1.0 - smoothstep(3.0, 4.0, r.z));
    float k = 6.2831 / 36.0;
    vec2 n = d > 0.001 ? dv / d : vec2(0.0);
    off += n * sin(x * k) * env * 16.0;
    crest += cos(x * k) * env;
  }
  // The floor sits deeper than the koi, so it bends a little more.
  vec4 b = texture2D(uBack, layerUv(p + off * 1.4, uLeanBack));
  vec4 m = texture2D(uMid, layerUv(p + off, uLeanMid));
  vec3 col = mix(b.rgb, m.rgb, m.a);
  col += vec3(0.8, 1.0, 0.95) * pow(max(crest, 0.0), 1.5) * 0.42;
  col *= 1.0 - max(-crest, 0.0) * 0.18;
  gl_FragColor = vec4(col, 1.0);
}`

type Gl = {
  gl: WebGLRenderingContext
  uniforms: Record<'size' | 'bleed' | 'leanBack' | 'leanMid' | 'ripples', WebGLUniformLocation | null>
  ready: () => boolean
  /** Per frame: upload the video's current frame (video mats only). */
  update: () => void
}

function setUp(canvas: HTMLCanvasElement, source: Source): Gl | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false })
  if (!gl) return null
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const program = gl.createProgram()!
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
  const state: Gl = {
    gl,
    uniforms: {
      size: gl.getUniformLocation(program, 'uSize'),
      bleed: gl.getUniformLocation(program, 'uBleed'),
      leanBack: gl.getUniformLocation(program, 'uLeanBack'),
      leanMid: gl.getUniformLocation(program, 'uLeanMid'),
      ripples: gl.getUniformLocation(program, 'uRipples'),
    },
    ready: () => false,
    update: () => {},
  }
  const textures = [0, 1].map((unit) => {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    for (const [p, v] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, p, v)
    gl.uniform1i(gl.getUniformLocation(program, unit === 0 ? 'uBack' : 'uMid'), unit)
    return tex
  })
  const upload = (unit: number, pixels: TexImageSource) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, textures[unit])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  }
  if ('video' in source) {
    // The video is the whole picture: an empty (clear) koi layer over it.
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, textures[1])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    const video = () => source.video.current
    state.ready = () => (video()?.readyState ?? 0) >= 2
    state.update = () => {
      const v = video()
      if (v && v.readyState >= 2) upload(0, v)
    }
  } else {
    let loaded = 0
    ;[source.back, source.middle].forEach((src, unit) => {
      const img = new Image()
      img.onload = () => {
        upload(unit, img)
        loaded++
      }
      img.src = src
    })
    state.ready = () => loaded === 2
  }
  return state
}

export default function PondRipples({ source, width, height, bleed, leanBack, leanMiddle, ripples }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glRef = useRef<Gl | null>(null)
  const rafRef = useRef(0)
  const bornRef = useRef(new Map<number, number>())
  // The latest props, for the frame loop (which outlives the render that started it).
  const liveProps = useRef({ width, height, bleed, leanBack, leanMiddle, ripples })
  useEffect(() => {
    liveProps.current = { width, height, bleed, leanBack, leanMiddle, ripples }
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || ripples.length === 0) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const now = performance.now()
    let fresh = false
    for (const r of ripples) {
      if (!bornRef.current.has(r.id)) {
        bornRef.current.set(r.id, now)
        fresh = true
      }
    }
    if (!fresh || rafRef.current) return
    if (!glRef.current) glRef.current = setUp(canvas, source)
    const st = glRef.current
    if (!st) return

    const frame = () => {
      const t = performance.now()
      const p = liveProps.current
      const live = p.ripples
        .map((r) => ({ r, age: (t - (bornRef.current.get(r.id) ?? t)) / 1000 }))
        .filter((a) => a.age * 1000 < LIFE_MS)
        .slice(-MAX_LIVE)
      if (live.length === 0) {
        canvas.style.visibility = 'hidden'
        rafRef.current = 0
        return
      }
      if (st.ready()) {
        st.update()
        const { gl, uniforms: u } = st
        const scale = Math.min(2, window.devicePixelRatio || 1)
        const w = Math.round(p.width * scale)
        const h = Math.round(p.height * scale)
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        gl.viewport(0, 0, w, h)
        gl.uniform2f(u.size, p.width, p.height)
        gl.uniform2f(u.bleed, p.bleed.x, p.bleed.y)
        gl.uniform2f(u.leanBack, p.leanBack.x, p.leanBack.y)
        gl.uniform2f(u.leanMid, p.leanMiddle.x, p.leanMiddle.y)
        const data = new Float32Array(MAX_LIVE * 3).fill(-1)
        live.forEach(({ r, age }, i) => data.set([r.x, r.y, age], i * 3))
        gl.uniform3fv(u.ripples, data)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        canvas.style.visibility = 'visible'
      }
      rafRef.current = requestAnimationFrame(frame)
    }
    rafRef.current = requestAnimationFrame(frame)
    // `source` is read once, when the canvas first sets up; a mat never changes source in place
    // (a different skin remounts it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ripples])

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      glRef.current?.gl.getExtension('WEBGL_lose_context')?.loseContext()
      glRef.current = null
    },
    [],
  )

  return <canvas ref={canvasRef} className="playtest__pond-ripples" style={{ width, height, visibility: 'hidden' }} />
}
