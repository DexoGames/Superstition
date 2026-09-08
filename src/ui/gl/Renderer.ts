/**
 * A small hand-rolled WebGL2 renderer.
 *
 * No dependency, because the claim that every pixel in this project is in this
 * repository is worth more than the few hundred lines a library would save. It
 * is also not much of a library: two programs and a vertex buffer.
 *
 * The split is by *cost*, not by category:
 *
 *   - **Ground** is one instanced quad per tile, and there are now nearly six
 *     thousand of them. Under Canvas2D that was six thousand `fillRect` calls
 *     every frame, which is what actually stopped the island getting any bigger.
 *     Here it is one draw call, and the colours only move when the ground does.
 *   - **Shapes** - figures, buildings, rings, the lines between people - are a
 *     few hundred primitives that change every frame. They go into one dynamic
 *     triangle buffer and one more draw call.
 *   - **Text** stays on a 2D canvas laid over the top. Every renderer does this,
 *     including the ones you would have installed.
 *
 * The procedural-drawing philosophy is untouched: nothing here is an image, and
 * a figure is still a handful of line segments computed from a pose. What
 * changed is what those segments are handed to.
 */

const TERRAIN_VS = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec2 cell;
layout(location=2) in vec3 tint;
uniform vec2 uOrigin;
uniform float uScale;
uniform vec2 uViewport;
out vec3 vTint;
void main() {
  // A tile is a unit quad in world space; one pixel of overlap kills the seams
  // that otherwise crawl between cells as the camera moves.
  vec2 world = cell + corner * 1.02;
  vec2 px = (world - uOrigin) * uScale;
  vec2 clip = vec2(px.x / uViewport.x * 2.0 - 1.0, 1.0 - px.y / uViewport.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vTint = tint;
}`;

const TERRAIN_FS = `#version 300 es
precision mediump float;
in vec3 vTint;
out vec4 frag;
void main() { frag = vec4(vTint, 1.0); }`;

const SHAPE_VS = `#version 300 es
layout(location=0) in vec2 pos;
layout(location=1) in vec4 colour;
uniform vec2 uOrigin;
uniform float uScale;
uniform vec2 uViewport;
out vec4 vColour;
void main() {
  vec2 px = (pos - uOrigin) * uScale;
  vec2 clip = vec2(px.x / uViewport.x * 2.0 - 1.0, 1.0 - px.y / uViewport.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vColour = colour;
}`;

const SHAPE_FS = `#version 300 es
precision mediump float;
in vec4 vColour;
out vec4 frag;
void main() { frag = vColour; }`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const make = (type: number, src: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader failed');
    }
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, make(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, make(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
  }
  return program;
}

/** Where the camera is, in the same terms the 2D path used. */
export interface View {
  /** World position of the top-left of the viewport. */
  originX: number;
  originY: number;
  /** Pixels per world unit. */
  scale: number;
  width: number;
  height: number;
}

/**
 * The one thing the drawing code talks to.
 *
 * Deliberately a *painter* rather than a scene graph: callers describe shapes in
 * world units and it accumulates triangles, exactly the way the Canvas2D code
 * described them. Porting a drawing routine is changing which object it calls,
 * not restructuring it.
 */
export class Painter {
  private verts: Float32Array;
  private count = 0;

  constructor(capacity = 60000) {
    this.verts = new Float32Array(capacity * 6);
  }

  reset(): void {
    this.count = 0;
  }

  get vertexCount(): number {
    return this.count;
  }

  get data(): Float32Array {
    return this.verts.subarray(0, this.count * 6);
  }

  private push(x: number, y: number, r: number, g: number, b: number, a: number): void {
    const i = this.count * 6;
    if (i + 6 > this.verts.length) return; // silently drop rather than reallocate mid-frame
    this.verts[i] = x;
    this.verts[i + 1] = y;
    this.verts[i + 2] = r;
    this.verts[i + 3] = g;
    this.verts[i + 4] = b;
    this.verts[i + 5] = a;
    this.count += 1;
  }

  tri(
    ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
    c: readonly [number, number, number, number],
  ): void {
    this.push(ax, ay, c[0], c[1], c[2], c[3]);
    this.push(bx, by, c[0], c[1], c[2], c[3]);
    this.push(cx, cy, c[0], c[1], c[2], c[3]);
  }

  quad(
    ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number,
    c: readonly [number, number, number, number],
  ): void {
    this.tri(ax, ay, bx, by, cx, cy, c);
    this.tri(ax, ay, cx, cy, dx, dy, c);
  }

  rect(x: number, y: number, w: number, h: number, c: readonly [number, number, number, number]): void {
    this.quad(x, y, x + w, y, x + w, y + h, x, y + h, c);
  }

  /** A thick line, as a quad with square ends. Every figure is made of these. */
  line(
    x0: number, y0: number, x1: number, y1: number, width: number,
    c: readonly [number, number, number, number],
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const nx = (-dy / len) * width * 0.5;
    const ny = (dx / len) * width * 0.5;
    this.quad(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, c);
  }

  disc(cx: number, cy: number, r: number, c: readonly [number, number, number, number], steps = 10): void {
    let px = cx + r;
    let py = cy;
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      this.tri(cx, cy, px, py, x, y, c);
      px = x;
      py = y;
    }
  }

  ring(
    cx: number, cy: number, r: number, width: number,
    c: readonly [number, number, number, number], steps = 24,
  ): void {
    let px = cx + r;
    let py = cy;
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      this.line(px, py, x, y, width, c);
      px = x;
      py = y;
    }
  }
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private terrainProgram: WebGLProgram;
  private shapeProgram: WebGLProgram;
  private terrainVao: WebGLVertexArrayObject;
  private shapeVao: WebGLVertexArrayObject;
  private tintBuffer: WebGLBuffer;
  private shapeBuffer: WebGLBuffer;
  private tints: Float32Array;
  private tileCount: number;

  constructor(canvas: HTMLCanvasElement, cols: number, rows: number) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.tileCount = cols * rows;
    this.tints = new Float32Array(this.tileCount * 3);

    this.terrainProgram = compile(gl, TERRAIN_VS, TERRAIN_FS);
    this.shapeProgram = compile(gl, SHAPE_VS, SHAPE_FS);

    // --- ground: one unit quad, instanced once per tile
    this.terrainVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.terrainVao);

    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const cells = new Float32Array(this.tileCount * 2);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        cells[(y * cols + x) * 2] = x;
        cells[(y * cols + x) * 2 + 1] = y;
      }
    }
    const cellBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, cellBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, cells, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    this.tintBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tintBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.tints, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    // --- shapes: one dynamic triangle soup
    this.shapeVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shapeVao);
    this.shapeBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shapeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 60000 * 6 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);

    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** The ground only changes when the ground changes. */
  setTint(index: number, r: number, g: number, b: number): void {
    this.tints[index * 3] = r;
    this.tints[index * 3 + 1] = g;
    this.tints[index * 3 + 2] = b;
  }

  uploadTints(): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tintBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.tints);
  }

  private setView(program: WebGLProgram, view: View): void {
    const gl = this.gl;
    gl.uniform2f(gl.getUniformLocation(program, 'uOrigin'), view.originX, view.originY);
    gl.uniform1f(gl.getUniformLocation(program, 'uScale'), view.scale);
    gl.uniform2f(gl.getUniformLocation(program, 'uViewport'), view.width, view.height);
  }

  begin(view: View, clear: readonly [number, number, number]): void {
    const gl = this.gl;
    gl.viewport(0, 0, view.width, view.height);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  drawGround(view: View): void {
    const gl = this.gl;
    gl.useProgram(this.terrainProgram);
    this.setView(this.terrainProgram, view);
    gl.bindVertexArray(this.terrainVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.tileCount);
  }

  drawShapes(view: View, painter: Painter): void {
    if (!painter.vertexCount) return;
    const gl = this.gl;
    gl.useProgram(this.shapeProgram);
    this.setView(this.shapeProgram, view);
    gl.bindVertexArray(this.shapeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shapeBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, painter.data);
    gl.drawArrays(gl.TRIANGLES, 0, painter.vertexCount);
  }
}

/** '#rrggbb' plus an alpha, as the 0..1 tuple the painter wants. */
export function rgba(hex: string, alpha = 1): [number, number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}
