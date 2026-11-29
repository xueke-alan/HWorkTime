/* Topo Field: ThreeUI Community (c) 2026 Meng To; modifications (c) 2026
 * AnimatedWebs. MIT license and attribution: licenses/topo-field.txt. */
(() => {
  "use strict";
  const canvas = document.getElementById("particleBg"),
    reduced = WorkTimeApp.ui.animationCompat.preference(),
    interval = 1000 / 30;
  let gl,
    program,
    buffer,
    uniforms,
    unlisten,
    revealTimer = null,
    revealRequested = false,
    revealed = false,
    shaders = [],
    frame = null,
    lastTick = null,
    lastDraw = null,
    time = 0,
    disposed = true,
    contextLost = false;
  const vertexSource = `
    attribute vec2 a_position;
    void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
  `;
  const fragmentSource = `
    precision highp float;
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_dpr;
    uniform vec3 u_color;

    vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
    float snoise(vec2 v) {
      const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                         -0.577350269189626, 0.024390243902439);
      vec2 i = floor(v + dot(v, C.yy));
      vec2 x0 = v - i + dot(i, C.xx);
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod(i, 289.0);
      vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
                       + i.x + vec3(0.0, i1.x, 1.0));
      vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy),
                             dot(x12.zw, x12.zw)), 0.0);
      m = m * m;
      m = m * m;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
      vec3 g;
      g.x = a0.x * x0.x + h.x * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    void main() {
      vec2 st = gl_FragCoord.xy / u_resolution.xy;
      st.x *= u_resolution.x / u_resolution.y;
      float gridSize = 48.0 * u_dpr;
      vec2 gridFract = fract(gl_FragCoord.xy / gridSize);
      float thickness = 1.0 / gridSize;
      float grid = clamp(step(1.0 - thickness, gridFract.x)
                        + step(1.0 - thickness, gridFract.y), 0.0, 1.0) * 0.035;
      vec2 noisePos = st * 1.4 + vec2(u_time * 0.015, u_time * 0.025);
      float elevation = snoise(noisePos) * 0.5 + 0.5;
      float triangleWave = abs(fract(elevation * 10.0) - 0.5) * 2.0;
      float contours = (1.0 - smoothstep(0.0, 0.02, triangleWave)) * 0.14;
      float alpha = max(grid, contours);
      // Premultiplied transparency keeps the site's existing background visible.
      gl_FragColor = vec4(u_color * alpha, alpha);
    }
  `;

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = lastTick = lastDraw = null;
  }
  function release() {
    if (gl && !contextLost) {
      // Deleting a currently used program only marks it for later deletion.
      gl.useProgram(null);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      for (const shader of shaders) gl.deleteShader(shader);
    }
    buffer = program = uniforms = null;
    shaders = [];
  }
  function shader(type, source) {
    const compiled = gl.createShader(type);
    if (!compiled) throw Error("Background shader unavailable");
    shaders.push(compiled);
    gl.shaderSource(compiled, source);
    gl.compileShader(compiled);
    if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS))
      throw Error("Background shader compilation failed");
    return compiled;
  }
  function initialize() {
    gl ||= canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) throw Error("Background WebGL unavailable");
    program = gl.createProgram();
    if (!program) throw Error("Background program unavailable");
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error("Background shader linking failed");
    gl.useProgram(program);
    buffer = gl.createBuffer();
    if (!buffer) throw Error("Background buffer unavailable");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "a_position");
    if (position < 0) throw Error("Background position unavailable");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    uniforms = Object.fromEntries(
      ["resolution", "time", "dpr", "color"].map((name) => {
        const location = gl.getUniformLocation(program, "u_" + name);
        if (location === null) throw Error("Background uniform unavailable");
        return [name, location];
      }),
    );
  }
  function updateTheme() {
    synchronize();
  }
  function draw(timestamp = performance.now()) {
    frame = null;
    if (
      disposed ||
      !revealed ||
      contextLost ||
      document.hidden ||
      reduced.matches
    )
      return;
    frame = requestAnimationFrame(draw);
    if (lastTick !== null && timestamp - lastTick < interval) return;
    if (lastDraw !== null)
      time += Math.max(0, Math.min(100, timestamp - lastDraw)) / 1000;
    lastDraw = timestamp;
    lastTick =
      lastTick === null
        ? timestamp
        : timestamp - ((timestamp - lastTick) % interval);
    try {
      gl.uniform1f(uniforms.time, time);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } catch {
      dispose();
    }
  }
  function synchronize() {
    stop();
    if (disposed || contextLost) return;
    if (reduced.matches) {
      canvas.hidden = true;
      canvas.width = canvas.height = 0;
      release();
      return;
    }
    if (!revealed || document.hidden) return;
    try {
      if (!program) initialize();
      const dpr = Math.min(devicePixelRatio || 1, 1);
      const width = Math.max(1, Math.round(innerWidth * dpr));
      const height = Math.max(1, Math.round(innerHeight * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.resolution, width, height);
      gl.uniform1f(uniforms.dpr, dpr);
      const color = (
        getComputedStyle(document.documentElement)
          .getPropertyValue("--theme-rgb")
          .trim() || "21,126,104"
      )
        .split(",")
        .map((channel) => Number(channel) / 255);
      gl.uniform3fv(uniforms.color, color);
      canvas.hidden = false;
      draw();
      if (!disposed) canvas.classList.add("is-visible");
    } catch {
      // Decorations must never prevent the workspace from starting.
      dispose();
    }
  }
  function reveal() {
    if (disposed) return;
    revealRequested = true;
    if (revealed || revealTimer !== null) return;
    // The same delay gates both GPU work and the start of the CSS fade.
    revealTimer = setTimeout(() => {
      revealTimer = null;
      revealed = true;
      synchronize();
    }, 200);
  }
  function loseContext(event) {
    event.preventDefault();
    contextLost = true;
    stop();
    release();
    canvas.hidden = true;
  }
  function restoreContext() {
    contextLost = false;
    synchronize();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    clearTimeout(revealTimer);
    revealTimer = null;
    revealed = false;
    removeEventListener("resize", synchronize);
    removeEventListener("pagehide", dispose);
    document.removeEventListener("visibilitychange", synchronize);
    document.removeEventListener("worktime:themechange", updateTheme);
    document.removeEventListener("worktime:failed", dispose);
    canvas.removeEventListener("webglcontextlost", loseContext);
    canvas.removeEventListener("webglcontextrestored", restoreContext);
    unlisten?.();
    unlisten = null;
    release();
    canvas.hidden = true;
    canvas.classList.remove("is-visible");
    canvas.width = canvas.height = 0;
  }
  function mount() {
    if (
      !canvas ||
      !disposed ||
      document.documentElement.dataset.appState === "failed"
    )
      return;
    disposed = false;
    // A context can have been lost while the module was unmounted.
    contextLost = gl?.isContextLost() || false;
    canvas.hidden = true;
    addEventListener("resize", synchronize);
    addEventListener("pagehide", dispose);
    document.addEventListener("visibilitychange", synchronize);
    document.addEventListener("worktime:themechange", updateTheme);
    document.addEventListener("worktime:failed", dispose);
    canvas.addEventListener("webglcontextlost", loseContext);
    canvas.addEventListener("webglcontextrestored", restoreContext);
    unlisten = WorkTimeApp.ui.animationCompat.listen(reduced, synchronize);
    synchronize();
    if (revealRequested) reveal();
  }
  WorkTimeApp.ui.background = { mount, reveal, dispose };
  mount();
})();
