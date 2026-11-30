/** WebGL2 plumbing for the story scene: programs, buffers and a ledger of everything created, so dispose() can free it. */

export type Uniforms = Record<string, WebGLUniformLocation | null>;
export interface Program {
  p: WebGLProgram;
  u: Uniforms;
}

export class StoryError extends Error {}

export class GLKit {
  private buffers = new Set<WebGLBuffer>();
  private vaos = new Set<WebGLVertexArrayObject>();
  private textures = new Set<WebGLTexture>();
  private programs = new Set<WebGLProgram>();
  private shaders = new Set<WebGLShader>();

  constructor(readonly gl: WebGL2RenderingContext) {}

  /** Compile and link; collects every active uniform's location by name. */
  program(vs: string, fs: string): Program {
    const gl = this.gl, p = gl.createProgram();
    this.programs.add(p);
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(t);
      if (!sh) throw new StoryError('Shader error: could not create a shader');
      this.shaders.add(sh);
      gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new StoryError('Shader error: ' + gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new StoryError('Link error: ' + gl.getProgramInfoLog(p));
    const u: Uniforms = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      if (info) u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  /** Upload a static buffer; with loc/n, also enable it as a float attribute of the bound VAO. */
  buf(target: GLenum, data: AllowSharedBufferSource, loc?: number, n?: number): WebGLBuffer {
    const gl = this.gl, b = gl.createBuffer();
    this.buffers.add(b);
    gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW);
    if (loc !== undefined && n !== undefined) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); }
    return b;
  }

  vao(): WebGLVertexArrayObject {
    const v = this.gl.createVertexArray();
    this.vaos.add(v);
    this.gl.bindVertexArray(v);
    return v;
  }

  texture(): WebGLTexture {
    const t = this.gl.createTexture();
    this.textures.add(t);
    return t;
  }

  deleteBuffer(b: WebGLBuffer | null | undefined): void { if (b) { this.gl.deleteBuffer(b); this.buffers.delete(b); } }
  deleteVao(v: WebGLVertexArrayObject | null | undefined): void { if (v) { this.gl.deleteVertexArray(v); this.vaos.delete(v); } }

  /** Free everything this kit created. */
  disposeAll(): void {
    const gl = this.gl;
    gl.bindVertexArray(null);
    for (const v of this.vaos) gl.deleteVertexArray(v);
    for (const b of this.buffers) gl.deleteBuffer(b);
    for (const t of this.textures) gl.deleteTexture(t);
    for (const p of this.programs) gl.deleteProgram(p);
    for (const s of this.shaders) gl.deleteShader(s);
    this.vaos.clear(); this.buffers.clear(); this.textures.clear(); this.programs.clear(); this.shaders.clear();
  }
}
