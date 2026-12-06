// The thinnest useful layer over WebGL2.
export type GL = WebGL2RenderingContext

export type Program = { use: () => void; set: (name: string, ...v: number[]) => void; tex: (name: string, unit: number) => void }

export function program(gl: GL, vs: string, fs: string): Program {
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s) ?? ""
      const line = Number(/0:(\d+)/.exec(log)?.[1] ?? 0)
      throw new Error(`${log}\n${src.split("\n").slice(line - 2, line + 1).join("\n")}`)
    }
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`link: ${gl.getProgramInfoLog(p)}`)
  const block = gl.getUniformBlockIndex(p, "G")
  if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0)
  const at = new Map<string, WebGLUniformLocation | null>()
  const loc = (n: string) => {
    if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n))
    return at.get(n)!
  }
  return {
    use: () => gl.useProgram(p),
    set: (n, ...v) => {
      const l = loc(n)
      if (!l) return
      if (v.length === 1) gl.uniform1f(l, v[0])
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1])
      else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2])
      else gl.uniform4f(l, v[0], v[1], v[2], v[3])
    },
    tex: (n, unit) => {
      const l = loc(n)
      if (l) gl.uniform1i(l, unit)
    },
  }
}

/** [location, size] pairs laid out one after another; a divisor of 1 makes them per instance. */
export function attributes(gl: GL, buffer: WebGLBuffer, layout: [number, number][], divisor = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const stride = layout.reduce((s, [, n]) => s + n, 0) * 4
  let offset = 0
  for (const [l, n] of layout) {
    gl.enableVertexAttribArray(l)
    gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride, offset)
    gl.vertexAttribDivisor(l, divisor)
    offset += n * 4
  }
}

export function buffer(gl: GL, data: BufferSource | number, target: number = gl.ARRAY_BUFFER, usage: number = gl.STATIC_DRAW) {
  const b = gl.createBuffer()!
  gl.bindBuffer(target, b)
  if (typeof data === "number") gl.bufferData(target, data, usage)
  else gl.bufferData(target, data, usage)
  return b
}

export type Target = { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

export function target(gl: GL, w: number, h: number, format: number): Target {
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h)
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
  const fbo = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  return { fbo, tex, w, h }
}
