// Shared projection for the GPU and Canvas fallback. World units are µm.
const VERTEX = `
attribute vec3 position;
attribute vec3 colour;
varying mediump vec3 material;
void main() {
  gl_Position = vec4(position, 1.0);
  material = colour;
}
`;
const FRAGMENT = `
precision mediump float;
varying mediump vec3 material;
void main() { gl_FragColor = vec4(material, 1.0); }
`;

export function renderProfile({width, dpr, compact}) {
  const low = compact || width < 620;
  return {sides: low ? 8 : 16, scale: Math.min(dpr || 1, low ? 1.25 : 2)};
}

export function boardMesh(board, sides) {
  const triangles = [];
  const {widthUm: w, heightUm: h} = board;
  const dark = [0.035, 0.095, 0.13];
  const cyan = [0.17, 0.69, 0.72];
  const metal = [0.72, 0.80, 0.83];
  const gold = [0.88, 0.68, 0.31];
  const point = (x, y, z = 0) => [x, y, z];
  const tile = (a, b, c, d, colour) => triangles.push([a, b, c, colour], [a, c, d, colour]);
  // Raised bezel, side wall and lower control console.
  const left = -27000, right = w + 27000, top = -30000, bottom = h + 90000;
  const rim = [0.13, 0.27, 0.33];
  tile(point(left, top, -4000), point(right, top, -4000),
    point(right, bottom, -4000), point(left, bottom, -4000), rim);
  tile(point(right, top, -4000), point(right, bottom, -4000),
    point(right, bottom, -28000), point(right, top, -28000), [0.08, 0.15, 0.21]);
  tile(point(left, bottom, -4000), point(right, bottom, -4000),
    point(right, bottom, -28000), point(left, bottom, -28000), [0.06, 0.11, 0.16]);
  tile(point(-13000, -16000, -1700), point(w + 13000, -16000, -1700),
    point(w + 13000, h + 12500, -1700), point(-13000, h + 12500, -1700), [0.05, 0.15, 0.19]);
  tile(point(18000, -19000, 1000), point(w - 18000, -19000, 1000),
    point(w - 18000, -15000, 1000), point(18000, -15000, 1000), cyan);
  tile(point(-10000, h + 22500, 1500), point(w + 10000, h + 22500, 1500),
    point(w + 10000, h + 72000, 1500), point(-10000, h + 72000, 1500), [0.07, 0.18, 0.23]);
  tile(point(0, 0), point(w, 0), point(w, h), point(0, h), dark);
  tile(point(0, h), point(w, h), point(w, h, -14000), point(0, h, -14000), [0.04, 0.15, 0.19]);
  tile(point(w, 0), point(w, h), point(w, h, -14000), point(w, 0, -14000), [0.06, 0.21, 0.25]);
  for (const {points} of board.rails) {
    for (let i = 1; i < points.length; i++) {
      const {xUm: x, yUm: y} = points[i - 1];
      const {xUm: u, yUm: v} = points[i];
      const length = Math.hypot(u - x, v - y);
      if (!length) continue;
      const dx = (v - y) * 2200 / length;
      const dy = (x - u) * 2200 / length;
      tile(point(x - dx, y - dy, 4500), point(x + dx, y + dy, 4500),
        point(u + dx, v + dy, 4500), point(u - dx, v - dy, 4500), cyan);
    }
  }
  for (const {center, radiusUm} of board.pins) disc(triangles, center, radiusUm, 8000, metal, sides);
  for (const {center, radiusUm} of board.windmills) disc(triangles, center, radiusUm, 10000, gold, sides);
  const pocketColours = {starter: [0.30, 0.90, 0.64], general: cyan, attacker: [0.91, 0.41, 0.31], drain: [0.33, 0.42, 0.50]};
  for (const {center, type} of board.pockets) {
    disc(triangles, center, board.physics.ballRadiusUm + 3000, 2200, pocketColours[type], sides);
    disc(triangles, center, 4900, 2300, [0.02, 0.07, 0.09], sides);
  }
  const handle = {xUm: w - 45000, yUm: h + 46000};
  disc(triangles, handle, 20000, 9000, [0.24, 0.39, 0.43], sides);
  disc(triangles, handle, 15300, 10400, [0.075, 0.16, 0.20], sides);
  const span = Math.max(w + 70000, h + 145000);
  return {triangles, w, h, span};
}

function disc(out, {xUm, yUm}, radius, z, colour, sides) {
  const ring = Array.from({length: sides}, (_, i) => {
    const angle = i * Math.PI * 2 / sides;
    return [xUm + Math.cos(angle) * radius, yUm + Math.sin(angle) * radius, z];
  });
  const centre = [xUm, yUm, z];
  const shaded = colour.map(value => value * 0.54);
  for (let i = 0; i < sides; i++) {
    const a = ring[i], b = ring[(i + 1) % sides];
    if (z >= 8000) {
      const lowerA = [a[0], a[1], z - 5500], lowerB = [b[0], b[1], z - 5500];
      out.push([a, lowerA, lowerB, shaded], [a, lowerB, b, shaded]);
    }
    out.push([centre, a, b, colour]);
  }
}

function project([x, y, z], mesh, tilted) {
  const {w, h, span} = mesh;
  const centredY = y - h / 2 - 30000;
  return [1.85 * (x - w / 2 + (tilted ? centredY * 0.10 + z * 0.48 : 0)) / span,
    -1.85 * (centredY - (tilted ? z * 0.72 : 0)) / span, -z / 40000];
}

function vertexData(triangles, mesh) {
  const data = new Float32Array(triangles.length * 18);
  let offset = 0;
  for (const [a, b, c, colour] of triangles) {
    for (const point of [a, b, c]) {
      data.set(project(point, mesh, true), offset);
      data.set(colour, offset + 3);
      offset += 6;
    }
  }
  return data;
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  throw new Error('Pachinko shader compilation failed');
}

export function createGpuRenderer(canvas) {
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false});
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  const shaders = [];
  const buffers = [];
  const dispose = () => {
    for (const shader of shaders) gl.deleteShader(shader);
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    gl.useProgram(null);
    gl.deleteProgram(program);
  };
  try {
    shaders.push(compile(gl, gl.VERTEX_SHADER, VERTEX));
    shaders.push(compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Pachinko program link failed');
    buffers.push(gl.createBuffer(), gl.createBuffer());
    if (buffers.some(buffer => !buffer)) throw new Error('Pachinko buffer allocation failed');
  } catch (error) {
    dispose();
    throw error;
  }
  const position = gl.getAttribLocation(program, 'position');
  const colour = gl.getAttribLocation(program, 'colour');
  let boardSize = 0;
  function upload(buffer, data, usage) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return data.length / 6;
  }
  function draw(buffer, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(colour, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
  return {
    load(mesh) { boardSize = upload(buffers[0], vertexData(mesh.triangles, mesh), gl.STATIC_DRAW); },
    draw(mesh, balls) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.016, 0.035, 0.054, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(program);
      gl.enableVertexAttribArray(position);
      gl.enableVertexAttribArray(colour);
      draw(buffers[0], boardSize);
      if (balls.length) draw(buffers[1], upload(buffers[1], vertexData(balls, mesh), gl.DYNAMIC_DRAW));
    },
    dispose,
  };
}

export function movingMesh(balls, board, sides, power) {
  const triangles = [];
  for (const {x, y} of balls) disc(triangles, {xUm: x, yUm: y}, board.physics.ballRadiusUm, 18000, [0.94, 0.96, 1], sides);
  const angle = (power / (board.physics.inputSteps - 1) - 0.5) * 1.5 * Math.PI - Math.PI / 2;
  const x = board.widthUm - 45000;
  const y = board.heightUm + 46000;
  const point = (distance, offset) => [x + Math.cos(angle) * distance - Math.sin(angle) * offset,
    y + Math.sin(angle) * distance + Math.cos(angle) * offset, 12100];
  const a = point(4000, -2200), b = point(4000, 2200);
  const c = point(14000, 2200), d = point(14000, -2200);
  const gold = [0.99, 0.77, 0.33];
  triangles.push([a, b, c, gold], [a, c, d, gold]);
  return triangles;
}

export function drawCanvas(canvas, mesh, balls, staticCanvas) {
  const context = canvas.getContext('2d');
  const size = canvas.width;
  const paint = (target, faces) => {
    for (const [a, b, c, colour] of faces) {
      target.fillStyle = 'rgb(' + colour.map(n => Math.round(n * 255)).join(',') + ')';
      target.beginPath();
      for (const p of [a, b, c]) {
        const [x, y] = project(p, mesh, false);
        target.lineTo((x + 1) * size / 2, (1 - y) * size / 2);
      }
      target.closePath();
      target.fill();
    }
  };
  if (staticCanvas.width !== size) {
    staticCanvas.width = staticCanvas.height = size;
    const background = staticCanvas.getContext('2d');
    background.fillStyle = '#04090e';
    background.fillRect(0, 0, size, size);
    paint(background, mesh.triangles);
  }
  context.drawImage(staticCanvas, 0, 0);
  paint(context, balls);
}
