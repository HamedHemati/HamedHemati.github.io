(() => {
  'use strict';

  const canvas = document.querySelector('[data-ks-header]');
  const view = canvas?.getContext('2d');
  const tooltip = document.querySelector('[data-ks-tooltip]');
  if (!view || !tooltip) return;
  const historyCanvas = tooltip.querySelector('[data-ks-history]');
  let historyView;
  const differenceLabel = tooltip.querySelector('[data-ks-value]');
  const timeLabel = tooltip.querySelector('[data-ks-time]');
  canvas.tabIndex = 0;

  // Kuramoto–Sivashinsky on a periodic domain. Fourier pseudospectral
  // discretization with 2/3 dealiasing and ETDRK4, as in the supplied demo.
  const N = 128;
  const DOMAIN = 44;
  const DIFFUSION = 4;
  const modes = Float64Array.from({ length: N }, (_, i) => i <= N / 2 ? i : i - N);
  const k = modes.map(mode => 2 * Math.PI * mode / DOMAIN);
  const keep = modes.map(mode => Math.abs(mode) <= Math.floor(N / 3));

  function fft(re, im, inverse = false) {
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let len = 2; len <= N; len *= 2) {
      const half = len / 2;
      const angle = (inverse ? 2 : -2) * Math.PI / len;
      const wr0 = Math.cos(angle), wi0 = Math.sin(angle);
      for (let i = 0; i < N; i += len) {
        let wr = 1, wi = 0;
        for (let j = 0; j < half; j++) {
          const a = i + j, b = a + half;
          const vr = re[b] * wr - im[b] * wi;
          const vi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - vr;
          im[b] = im[a] - vi;
          re[a] += vr;
          im[a] += vi;
          const nextWr = wr * wr0 - wi * wi0;
          wi = wr * wi0 + wi * wr0;
          wr = nextWr;
        }
      }
    }
    if (inverse) {
      for (let i = 0; i < N; i++) {
        re[i] /= N;
        im[i] /= N;
      }
    }
  }

  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const scale = (a, b) => [a[0] * b, a[1] * b];
  const multiply = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const realQuotient = (a, b) => (a[0] * b[0] + a[1] * b[1]) / (b[0] ** 2 + b[1] ** 2);
  const exponential = ([re, im]) => [Math.exp(re) * Math.cos(im), Math.exp(re) * Math.sin(im)];
  const real = value => [value, 0];
  const array = () => new Float64Array(N);
  const pair = () => [array(), array()];
  const E = array(), E2 = array(), Q = array(), F1 = array(), F2 = array(), F3 = array();

  // Kassam–Trefethen contour evaluation of the ETDRK4 coefficients, at dt = 1.
  for (let i = 0; i < N; i++) {
    const z = k[i] ** 2 - DIFFUSION * k[i] ** 4;
    E[i] = Math.exp(z);
    E2[i] = Math.exp(z / 2);
    const quadraturePoints = 32;
    for (let j = 0; j < quadraturePoints; j++) {
      const theta = Math.PI * (j + .5) / quadraturePoints;
      const r = [z + Math.cos(theta), Math.sin(theta)];
      const r2 = multiply(r, r), r3 = multiply(r2, r), er = exponential(r);
      Q[i] += realQuotient(add(exponential(scale(r, .5)), real(-1)), r) / quadraturePoints;
      F1[i] += realQuotient(add(add(real(-4), scale(r, -1)), multiply(er, add(add(real(4), scale(r, -3)), r2))), r3) / quadraturePoints;
      F2[i] += realQuotient(add(add(real(2), r), multiply(er, add(real(-2), r))), r3) / quadraturePoints;
      F3[i] += realQuotient(add(add(add(real(-4), scale(r, -3)), scale(r2, -1)), multiply(er, add(real(4), scale(r, -1)))), r3) / quadraturePoints;
    }
  }

  class KuramotoSivashinsky {
    constructor(values) {
      this.v = [Float64Array.from(values), array()];
      fft(...this.v);
      for (let i = 0; i < N; i++) {
        if (!keep[i]) this.v[0][i] = this.v[1][i] = 0;
      }
      this.a = pair();
      this.b = pair();
      this.c = pair();
      this.n0 = pair();
      this.na = pair();
      this.nb = pair();
      this.nc = pair();
      this.work = pair();
      this.field = pair();
    }

    nonlinear(v, out) {
      const [re, im] = this.work;
      re.set(v[0]);
      im.set(v[1]);
      fft(re, im, true);
      for (let i = 0; i < N; i++) {
        re[i] *= re[i];
        im[i] = 0;
      }
      fft(re, im);
      for (let i = 0; i < N; i++) {
        out[0][i] = keep[i] ? .5 * k[i] * im[i] : 0;
        out[1][i] = keep[i] ? -.5 * k[i] * re[i] : 0;
      }
    }

    step() {
      const { v, a, b, c, n0, na, nb, nc } = this;
      this.nonlinear(v, n0);
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < N; i++) a[j][i] = E2[i] * v[j][i] + Q[i] * n0[j][i];
      }
      this.nonlinear(a, na);
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < N; i++) b[j][i] = E2[i] * v[j][i] + Q[i] * na[j][i];
      }
      this.nonlinear(b, nb);
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < N; i++) c[j][i] = E2[i] * a[j][i] + Q[i] * (2 * nb[j][i] - n0[j][i]);
      }
      this.nonlinear(c, nc);
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < N; i++) {
          v[j][i] = E[i] * v[j][i] + F1[i] * n0[j][i]
            + 2 * F2[i] * (na[j][i] + nb[j][i]) + F3[i] * nc[j][i];
        }
      }
      v[0][0] = v[1][0] = v[0][N / 2] = v[1][N / 2] = 0;
      for (let i = 1; i < N / 2; i++) {
        const re = (v[0][i] + v[0][N - i]) / 2;
        const im = (v[1][i] - v[1][N - i]) / 2;
        v[0][i] = v[0][N - i] = re;
        v[1][i] = im;
        v[1][N - i] = -im;
      }
    }

    values() {
      const [re, im] = this.field;
      re.set(this.v[0]);
      im.set(this.v[1]);
      fft(re, im, true);
      return re;
    }
  }

  const pageSeed = crypto.getRandomValues(new Uint32Array(1))[0];

  function initialTrajectories() {
    let seed = pageSeed;
    function random() {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const u = array(), delta = array();
    for (let mode = 1; mode <= 4; mode++) {
      const phase = random() * 2 * Math.PI, offset = random() * 2 * Math.PI;
      const amplitude = (2 * random() - 1) * .75 / Math.sqrt(mode);
      const perturbation = (2 * random() - 1) / Math.sqrt(mode);
      for (let i = 0; i < N; i++) {
        const phaseAtSite = 2 * Math.PI * mode * i / N;
        u[i] += amplitude * Math.cos(phaseAtSite + phase);
        delta[i] += perturbation * Math.cos(phaseAtSite + offset);
      }
    }
    const rms = Math.sqrt(delta.reduce((sum, value) => sum + value ** 2, 0) / N);
    const settled = new KuramotoSivashinsky(u);
    // Start both plotted trajectories from the same developed field, with
    // an RMS perturbation of one millionth applied at the first plotted time.
    for (let i = 0; i < 70; i++) settled.step();
    const perturbed = settled.values().map((value, i) => value + 1e-6 * delta[i] / rms);
    return [settled, new KuramotoSivashinsky(perturbed)];
  }

  function extrema(field) {
    const points = [];
    for (let i = 0; i < N; i++) {
      const sign = Math.sign(field[i]);
      const amplitude = Math.abs(field[i]);
      const left = sign * field[(i + N - 1) % N];
      const right = sign * field[(i + 1) % N];
      if (amplitude < .55 || amplitude < left || amplitude <= right) continue;
      const curvature = left - 2 * amplitude + right;
      const offset = curvature ? Math.max(-.5, Math.min(.5, .5 * (left - right) / curvature)) : 0;
      points.push({ position: (i + offset + N) % N, sign });
    }
    return points;
  }

  function matchExtrema(previous, next) {
    const candidates = [];
    for (const from of previous) {
      for (const to of next) {
        if (from.sign !== to.sign) continue;
        const gap = Math.abs(from.position - to.position);
        const distance = Math.min(gap, N - gap);
        if (distance <= 5) candidates.push({ from, to, distance, wraps: gap > N / 2 });
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const usedFrom = new Set(), usedTo = new Set(), segments = [];
    for (const { from, to, wraps } of candidates) {
      if (usedFrom.has(from) || usedTo.has(to)) continue;
      usedFrom.add(from);
      usedTo.add(to);
      if (!wraps) segments.push({ from, to });
    }
    return segments;
  }

  const SPACING = 1.15;
  const SAMPLE_RATE = 48;
  const HISTORY = 768;
  const MAX_DIFFERENCE_SAMPLES = 512;

  function rmsDifference([a, b]) {
    let sum = 0;
    for (let i = 0; i < N; i++) sum += (a[i] - b[i]) ** 2;
    return Math.sqrt(sum / N);
  }

  function createPlot() {
    const simulations = initialTrajectories();
    const fields = simulations.map(simulation => simulation.values());
    const traces = simulations.map((simulation, i) => ({
      simulation,
      samples: Array(HISTORY),
      previous: extrema(fields[i]),
    }));
    const difference = rmsDifference(fields);
    return { traces, latest: 0, fraction: 0, difference, previousDifference: difference, differences: [difference], stride: 1 };
  }

  function advance(plot) {
    const slot = ++plot.latest % HISTORY;
    const fields = plot.traces.map(trace => {
      trace.simulation.step();
      const field = trace.simulation.values();
      const points = extrema(field);
      trace.samples[slot] = matchExtrema(trace.previous, points);
      trace.previous = points;
      return field;
    });

    plot.previousDifference = plot.difference;
    plot.difference = rmsDifference(fields);
    if (plot.latest % plot.stride === 0) {
      plot.differences.push(plot.difference);
      // Keep the start of the history while bounding memory in long sessions.
      if (plot.differences.length > MAX_DIFFERENCE_SAMPLES) {
        plot.differences = plot.differences.filter((_, index) => index % 2 === 0);
        plot.stride *= 2;
      }
    }
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let width = 0, height = 0, colors = [], background, chartRule, chartText;
  let visible = false, frame = null, last = null;
  let animation, still;
  let markers = [], pointer = null, hoverOrigin = null;
  let keyboard = false, tapped = false, tooltipOpen = false;

  function nearestMarker(point) {
    if (!point) return null;
    let nearest = null, radius = 11;
    for (const marker of markers) {
      const gap = Math.hypot(marker.x - point.x, marker.y - point.y);
      if (gap < radius) {
        nearest = marker;
        radius = gap;
      }
    }
    return nearest;
  }

  function setTooltip(open) {
    if (open === tooltipOpen) return;
    tooltipOpen = open;
    tooltip.classList.toggle('is-visible', open);
    tooltip.setAttribute('aria-hidden', String(!open));
  }

  function drawDifference(plot, time) {
    const value = plot.previousDifference + (plot.difference - plot.previousDifference) * plot.fraction;
    const valueText = value.toExponential(2);
    const timeText = 't = ' + Math.floor(time);
    if (differenceLabel.textContent !== valueText) differenceLabel.textContent = valueText;
    if (timeLabel.textContent !== timeText) timeLabel.textContent = timeText;
    historyView ??= historyCanvas.getContext('2d');
    if (!historyView) return;

    // Draw in CSS pixels on a 2× backing store for crisp axes and labels.
    const xStart = 34, xEnd = 236, top = 3, bottom = 71;
    const x = t => xStart + t / Math.max(1, time) * (xEnd - xStart);
    const y = logValue => top + (.5 - Math.max(-7, Math.min(.5, logValue))) / 7.5 * (bottom - top);
    const log = value => Math.log10(Math.max(value, 1e-7));
    historyView.setTransform(2, 0, 0, 2, 0, 0);
    historyView.clearRect(0, 0, historyCanvas.width / 2, historyCanvas.height / 2);
    historyView.font = '9px monospace';
    historyView.textBaseline = 'middle';
    historyView.strokeStyle = chartRule;
    historyView.fillStyle = chartText;
    historyView.lineWidth = .7;
    for (const [level, label] of [[0, '1'], [-3, '10⁻³'], [-6, '10⁻⁶']]) {
      const pos = y(level);
      historyView.beginPath();
      historyView.moveTo(xStart, pos);
      historyView.lineTo(xEnd, pos);
      historyView.stroke();
      historyView.fillText(label, 1, pos);
    }

    historyView.strokeStyle = historyView.fillStyle = colors[0];
    historyView.lineWidth = 1.35;
    historyView.lineJoin = 'round';
    historyView.beginPath();
    historyView.moveTo(xStart, y(log(plot.differences[0])));
    for (let i = 1; i < plot.differences.length && i * plot.stride <= time; i++) {
      historyView.lineTo(x(i * plot.stride), y(log(plot.differences[i])));
    }
    const tipX = x(time), tipY = y(log(value));
    historyView.lineTo(tipX, tipY);
    historyView.stroke();
    historyView.beginPath();
    historyView.arc(tipX, tipY, 2.1, 0, 2 * Math.PI);
    historyView.fill();
  }

  function draw() {
    const plot = reducedMotion.matches ? still : animation;
    if (!visible || document.hidden || !width || !height || !plot) return;
    const { traces, latest, fraction } = plot;
    view.clearRect(0, 0, width, height);
    const time = latest - 1 + fraction;
    const head = Math.min(Math.max(width / 2, width - 6), width / 2 + time * SPACING);
    const first = Math.max(1, latest - HISTORY + 1, latest - Math.ceil(head / SPACING) - 1);
    const y = position => height - 8 - position / N * (height - 16);
    markers = [];

    for (const [index, trace] of traces.entries()) {
      const ink = colors[index];
      const dashed = index === 1;
      const gradient = view.createLinearGradient(0, 0, head, 0);
      gradient.addColorStop(0, ink + 'a8');
      gradient.addColorStop(.75, ink + 'c2');
      gradient.addColorStop(1, ink + 'f2');
      view.strokeStyle = gradient;
      view.lineCap = 'round';
      view.lineWidth = dashed ? 1.4 : 1.7;

      for (const sign of [1, -1]) {
        view.globalAlpha = sign > 0 ? 1 : .82;
        view.beginPath();
        for (let i = first; i <= latest; i++) {
          if (dashed && i % 11 >= 7) continue;
          const end = i === latest ? fraction : 1;
          const x = head - (latest - i + fraction) * SPACING;
          for (const { from, to } of trace.samples[i % HISTORY]) {
            if (to.sign !== sign) continue;
            view.moveTo(x, y(from.position));
            view.lineTo(x + end * SPACING, y(from.position + (to.position - from.position) * end));
          }
        }
        view.stroke();
      }

      for (const { from, to } of trace.samples[latest % HISTORY]) {
        const tip = y(from.position + (to.position - from.position) * fraction);
        markers.push({ x: head, y: tip, sign: to.sign, ink, dashed });
      }
    }

    view.globalAlpha = 1;
    const hovered = nearestMarker(pointer);
    if (hovered) hoverOrigin = pointer;
    else if (hoverOrigin && pointer && Math.hypot(hoverOrigin.x - pointer.x, hoverOrigin.y - pointer.y) > 16) hoverOrigin = null;

    for (const { x, y, sign, ink, dashed } of markers) {
      view.beginPath();
      if (dashed) {
        const radius = 3.1;
        view.moveTo(x, y - radius);
        view.lineTo(x + radius, y);
        view.lineTo(x, y + radius);
        view.lineTo(x - radius, y);
        view.closePath();
      } else {
        view.arc(x, y, 4.2, 0, 2 * Math.PI);
      }
      view.fillStyle = sign > 0 ? ink : background;
      view.strokeStyle = sign > 0 ? background : ink;
      view.lineWidth = sign > 0 ? 1 : 1.35;
      view.fill();
      view.stroke();
    }
    if (hovered) {
      view.beginPath();
      view.arc(hovered.x, hovered.y, 6.6, 0, 2 * Math.PI);
      view.strokeStyle = hovered.ink + '80';
      view.lineWidth = 1;
      view.stroke();
    }

    canvas.classList.toggle('is-over-marker', Boolean(hoverOrigin));
    setTooltip(Boolean(hoverOrigin || keyboard || tapped));
    if (tooltipOpen) drawDifference(plot, time);
  }

  function tick(now) {
    frame = null;
    if (!visible || document.hidden || reducedMotion.matches) {
      last = null;
      return;
    }
    const elapsed = last === null ? 0 : Math.min(100, now - last);
    last = now;
    animation.fraction += elapsed * SAMPLE_RATE / 1000;
    while (animation.fraction >= 1) {
      advance(animation);
      animation.fraction--;
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function pausePlayback() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
  }

  function playback() {
    if (!visible || document.hidden) {
      pausePlayback();
      pointer = hoverOrigin = null;
      tapped = false;
      setTooltip(false);
      return;
    }

    if (reducedMotion.matches) {
      pausePlayback();
      if (!still) {
        still = createPlot();
        for (let i = 0; i < 550; i++) advance(still);
        still.fraction = 1;
      }
    } else {
      if (!animation) {
        animation = createPlot();
        advance(animation);
      }
      if (frame === null) frame = requestAnimationFrame(tick);
    }
    draw();
  }

  function readPalette() {
    const theme = getComputedStyle(canvas);
    const preference = document.documentElement.dataset.theme;
    const dark = preference ? preference === 'dark' : systemTheme.matches;
    const color = (name, lightValue, darkValue) => {
      const value = theme.getPropertyValue(name).trim();
      return /^#[0-9a-f]{6}$/i.test(value) ? value : (dark ? darkValue : lightValue);
    };
    colors = [color('--accent', '#32644c', '#a1c6a6'), color('--ks-secondary', '#a25643', '#dfa48f')];
    background = color('--bg', '#f8f9f6', '#151c18');
    chartRule = color('--rule', '#dce2da', '#303d33');
    chartText = color('--subtle', '#63736a', '#a0b2a4');
    draw();
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    visible = width > 0 && height > 0 && bounds.right > 0 && bounds.bottom > 0
      && bounds.left < window.innerWidth && bounds.top < window.innerHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    view.setTransform(scale, 0, 0, scale, 0, 0);
    playback();
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function trackPointer(event) {
    if (event.pointerType === 'touch') return;
    pointer = pointerPosition(event);
    if (hoverOrigin || nearestMarker(pointer)) draw();
  }

  canvas.addEventListener('pointerenter', trackPointer);
  canvas.addEventListener('pointermove', trackPointer);
  canvas.addEventListener('pointerleave', () => {
    pointer = hoverOrigin = null;
    draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch') return;
    tapped = !tapped && Boolean(nearestMarker(pointerPosition(event)));
    draw();
  });
  document.addEventListener('pointerdown', event => {
    if (!tapped || event.target === canvas) return;
    tapped = false;
    draw();
  });
  canvas.addEventListener('focus', () => {
    keyboard = canvas.matches(':focus-visible');
    draw();
  });
  canvas.addEventListener('blur', () => {
    keyboard = false;
    draw();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !tooltipOpen) return;
    pointer = hoverOrigin = null;
    keyboard = tapped = false;
    draw();
  });

  readPalette();
  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(canvas);
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(resize).observe(canvas);
  } else {
    window.addEventListener('scroll', resize, { passive: true });
  }
  new MutationObserver(readPalette).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  systemTheme.addEventListener('change', readPalette);
  reducedMotion.addEventListener('change', resize);
  document.addEventListener('visibilitychange', resize);
  window.addEventListener('resize', resize);
  window.addEventListener('pageshow', resize);
  window.addEventListener('load', readPalette);
})();
