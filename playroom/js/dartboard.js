// SVG dartboard: shows the darts of a visit, what to aim for, or a heat map.
//
//   boardSVG({ hits: [{n,m}…], targets: [{n,m}|{any:'D'|'T'}…], heat: {'T20': 12, …}, animate, small })
//   boardSVG({ scatter: {'T20': 12, …}, pos: [[x, y, key], …], scatterMode: 'density' | 'mono', mark })   one dot per dart
//   boardSVG({ overlay: { href, half, marks: [{x, y, kind: 'best'|'ref', title}] } })   a picture over the beds (aim map)
//   boardSVG({ fill: { heat, by: 'beds'|'numbers' }, pick: 'beds'|'numbers', sel: 'T20'|'N20' })   beds or numbers
//     coloured by darts (viridis), tap areas carrying data-k, the selected bed or number outlined
//
// Geometry follows the real board (mm): bull 6.35, 25-ring 15.9, treble 99–107, double 162–170.
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R = { bull: 6.35, ob: 15.9, t1: 99, t2: 107, d1: 162, d2: 170, num: 192 };
const BEDS = {                     // [inner, outer] radius per bed
  si: [R.ob, R.t1], t: [R.t1, R.t2], so: [R.t2, R.d1], d: [R.d1, R.d2],
};

const rad = (deg) => (deg * Math.PI) / 180;
const pt = (r, deg) => [+(r * Math.cos(rad(deg))).toFixed(2), +(r * Math.sin(rad(deg))).toFixed(2)];
const segAngle = (n) => -90 + ORDER.indexOf(n) * 18;

function sector(r1, r2, a1, a2) {
  const [x1, y1] = pt(r1, a1), [x2, y2] = pt(r2, a1), [x3, y3] = pt(r2, a2), [x4, y4] = pt(r1, a2);
  return `M${x1} ${y1}L${x2} ${y2}A${r2} ${r2} 0 0 1 ${x3} ${y3}L${x4} ${y4}A${r1} ${r1} 0 0 0 ${x1} ${y1}Z`;
}

/** list of [bed, n] areas a target spec covers */
function areas(t) {
  if (t.any === 'D') return [...ORDER.map((n) => ['d', n]), ['bull', 25]];
  if (t.any === 'T') return ORDER.map((n) => ['t', n]);
  if (t.n === 25) return t.m === 1 ? [['ob', 25]] : t.m === 2 ? [['bull', 25]] : [['ob', 25], ['bull', 25]];
  if (!t.n) return [];
  return { 1: [['si', t.n], ['so', t.n]], 2: [['d', t.n]], 3: [['t', t.n]] }[t.m] || [['si', t.n], ['t', t.n], ['so', t.n], ['d', t.n]];
}

function areaPath(bed, n) {
  if (bed === 'bull') return `M${R.bull} 0A${R.bull} ${R.bull} 0 1 1 ${-R.bull} 0A${R.bull} ${R.bull} 0 1 1 ${R.bull} 0Z`;
  if (bed === 'ob') return `M${R.ob} 0A${R.ob} ${R.ob} 0 1 1 ${-R.ob} 0A${R.ob} ${R.ob} 0 1 1 ${R.ob} 0Z`
    + `M${R.bull} 0A${R.bull} ${R.bull} 0 1 0 ${-R.bull} 0A${R.bull} ${R.bull} 0 1 0 ${R.bull} 0Z`;
  const a = segAngle(n), [r1, r2] = BEDS[bed];
  return sector(r1, r2, a - 9, a + 9);
}

/** where to draw a dart marker for dart d (k = 0..2 spreads darts in the same bed) */
function markerPos(d, k) {
  if (d && Number.isFinite(d.x) && Number.isFinite(d.y)) {           // where the board saw it (kept inside the frame)
    const r = Math.hypot(d.x, d.y), lim = R.num + 10;
    return r > lim ? [+(d.x * lim / r).toFixed(1), +(d.y * lim / r).toFixed(1)] : [d.x, d.y];
  }
  const jitter = [-4.5, 0, 4.5][k % 3];
  if (!d || !d.m) return pt(R.d2 + 12, 100 + k * 25);                  // misses: just outside the board, bottom left
  if (d.n === 25) return d.m === 2 ? pt(3 + k * 1.5, k * 120) : pt(11, 30 + k * 120);
  const a = segAngle(d.n) + jitter;
  const r = d.m === 2 ? (R.d1 + R.d2) / 2 : d.m === 3 ? (R.t1 + R.t2) / 2 : (k % 2 ? 60 : 134);
  return pt(r, a);
}

const heatKey = (bed, n) => (bed === 'bull' ? 'Bull' : bed === 'ob' ? '25' : (bed === 'd' ? 'D' : bed === 't' ? 'T' : 'S') + n);

// ---- scatter: one dot per dart ------------------------------------------------
// Darts the board detected carry the exact spot it saw (pos: [[x, y, key], …], mm). Darts
// without one (typed in, corrected, older history) get a random spot inside their bed,
// uniform by area. The PRNG is seeded per bed + dart index, so a dot never moves between
// renders and old dots stay put as new darts arrive.

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const strHash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** regions [r1, r2, a1, a2] a heat key may be drawn in (both single beds for 'S20') */
function keyRegions(key) {
  if (key === 'Bull') return [[0, R.bull - 1, 0, 360]];
  if (key === '25') return [[R.bull + 1, R.ob - 1, 0, 360]];
  const n = +key.slice(1), a = segAngle(n);
  if (!ORDER.includes(n)) return [];
  const bed = (b) => [BEDS[b][0] + 1, BEDS[b][1] - 1, a - 8.2, a + 8.2];   // keep dots off the wires
  return { S: [bed('si'), bed('so')], D: [bed('d')], T: [bed('t')] }[key[0]] || [];
}

function dotIn([r1, r2, a1, a2], rand) {
  const r = Math.sqrt(r1 * r1 + rand() * (r2 * r2 - r1 * r1));             // uniform by area, not by radius
  return pt(r, a1 + rand() * (a2 - a1));
}

const regionArea = ([r1, r2, a1, a2]) => (r2 * r2 - r1 * r1) * (a2 - a1);

/** where dot i of bed `key` goes; always the same spot for the same (key, i) */
function dotPos(key, i) {
  const regs = keyRegions(key), areas = regs.map(regionArea);
  const rand = mulberry32(strHash(key) + i * 7919);
  let pick = rand() * areas.reduce((a, b) => a + b, 0), g = 0;
  while (pick > areas[g] && g < regs.length - 1) pick -= areas[g++];   // S20: inner or outer single, by area
  return dotIn(regs[g], rand);
}

// ---- colour by count (the hit map's "Beds" and "Numbers") ---------------------
const VIRIDIS = [[0, [68, 1, 84]], [0.25, [59, 82, 139]], [0.5, [33, 145, 140]], [0.75, [94, 201, 98]], [1, [253, 231, 37]]];
/** f 0…1 -> a viridis colour (dark purple → yellow: readable for colour-blind eyes too) */
export function viridis(f) {
  f = Math.min(1, Math.max(0, f || 0));
  let i = 1; while (i < VIRIDIS.length - 1 && f > VIRIDIS[i][0]) i++;
  const [p0, c0] = VIRIDIS[i - 1], [p1, c1] = VIRIDIS[i], u = (f - p0) / (p1 - p0);
  return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * u)).join(',')})`;
}
export const VIRIDIS_CSS = `linear-gradient(90deg, ${VIRIDIS.map(([f]) => `${viridis(f)} ${f * 100}%`).join(', ')})`;

const BED_AREAS = [...ORDER.flatMap((n) => ['si', 't', 'so', 'd'].map((bed) => [bed, n])), ['ob', 25], ['bull', 25]];
/** the areas of a key: 'T20' -> [['t', 20]], 'S20' -> both singles, 'N20' -> the whole number, 'N25' -> both bulls */
function keyAreas(key) {
  if (key[0] === 'N') { const n = +key.slice(1); return n === 25 ? [['ob', 25], ['bull', 25]] : [['si', n], ['t', n], ['so', n], ['d', n]]; }
  return BED_AREAS.filter(([bed, n]) => heatKey(bed, n) === key);
}
const wedge = (n) => n === 25 ? `M${R.ob} 0A${R.ob} ${R.ob} 0 1 1 ${-R.ob} 0A${R.ob} ${R.ob} 0 1 1 ${R.ob} 0Z`
  : sector(R.ob, R.d2, segAngle(n) - 9, segAngle(n) + 9);

function fillSVG({ heat = {}, by = 'beds' }) {
  const out = [];
  if (by === 'numbers') {
    const tot = {};
    for (const [k, v] of Object.entries(heat)) {
      const n = k === '25' || k === 'Bull' ? 25 : /^[SDT]\d+$/.test(k) ? +k.slice(1) : null;
      if (n && v > 0) tot[n] = (tot[n] || 0) + v;
    }
    const vals = Object.values(tot), lo = Math.min(...vals), hi = Math.max(...vals);
    for (const [n, v] of Object.entries(tot)) out.push(`<path d="${wedge(+n)}" class="b-fill" style="fill:${viridis(hi > lo ? (v - lo) / (hi - lo) : 1)}"/>`);
  } else {
    const vals = Object.entries(heat).filter(([k, v]) => k !== 'Miss' && v > 0).map(([, v]) => v), lo = Math.min(...vals), hi = Math.max(...vals);
    for (const [bed, n] of BED_AREAS) {
      const v = heat[heatKey(bed, n)];
      if (v > 0) out.push(`<path d="${areaPath(bed, n)}" class="b-fill" style="fill:${viridis(hi > lo ? (v - lo) / (hi - lo) : 1)}"/>`);
    }
  }
  return `<g class="b-fills">${out.join('')}</g>`;
}

/** invisible tap areas (data-k = the key), and the outline of the selected key */
function pickSVG(by, sel) {
  const out = [];
  if (by === 'numbers') for (const n of [...ORDER, 25]) out.push(`<path d="${wedge(n)}" class="b-pick" data-k="N${n}"/>`);
  else for (const [bed, n] of BED_AREAS) out.push(`<path d="${areaPath(bed, n)}" class="b-pick" data-k="${heatKey(bed, n)}"/>`);
  if (sel && sel !== 'Miss') for (const [bed, n] of keyAreas(sel)) out.push(`<path d="${sel[0] === 'N' ? wedge(n) : areaPath(bed, n)}" class="b-sel"/>`);
  return out.join('');
}

// cold → hot ramp for the 'density' colouring
const RAMP = [[0, [62, 166, 255]], [0.45, [255, 214, 10]], [1, [255, 45, 85]]];
function ramp(v) {
  let i = 1; while (i < RAMP.length - 1 && v > RAMP[i][0]) i++;
  const [p0, c0] = RAMP[i - 1], [p1, c1] = RAMP[i], f = Math.min(1, Math.max(0, (v - p0) / (p1 - p0)));
  return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * f)).join(',')})`;
}

/**
 * dots for a heat map {'T20': 12, …} plus the exact spots in `pos`.
 * mode 'mono': one colour, density shows through overlap.
 * mode 'density': each dot coloured by how crowded its bed is (darts per mm²); misses grey.
 * At most `cap` dots are drawn; above that every bed is thinned by the same factor, so
 * the picture stays the same and the kiosk does not choke on 30 000 SVG circles.
 * `mark` {key, x, y} or {key, k}: ring the dart just thrown (exact spot or random dot k).
 */
function scatterDots(heat, { pos = [], mode = 'mono', cap = 2500, mark = null, small = false } = {}) {
  const placed = {};
  for (const p of pos) (placed[p[2]] = placed[p[2]] || []).push(p);
  const missPos = placed.Miss || [];
  const entries = Object.entries(heat).filter(([k, v]) => k !== 'Miss' && v > 0 && keyRegions(k).length);
  const total = entries.reduce((a, [, v]) => a + v, 0) + missPos.length;
  if (!total) return '';
  const scale = Math.min(1, cap / total);
  const thin = (list) => list.filter((_, j) => Math.floor((j + 1) * scale) > Math.floor(j * scale));
  const nRandom = (key, v) => { const rest = Math.max(0, v - (placed[key] || []).length); return rest ? Math.max(1, Math.round(rest * scale)) : 0; };
  const shown = entries.reduce((a, [k, v]) => a + nRandom(k, v) + thin(placed[k] || []).length, 0) + thin(missPos).length;
  // fewer darts: bigger, solid dots; many darts: small, faint dots that add up to a heat map
  const r = (Math.max(1.6, Math.min(4, 9 / Math.log10(shown + 10))) * (small ? 1.8 : 1)).toFixed(2);   // small boards: keep dots visible
  const op = Math.max(0.16, Math.min(0.95, 7 / Math.sqrt(shown)));
  const dens = Object.fromEntries(entries.map(([k, v]) => [k, v / keyRegions(k).reduce((a, g) => a + regionArea(g), 0)]));
  const maxDens = Math.max(0, ...Object.values(dens));
  const dot = ([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  const edge = R.num + 16;                         // misses far off the board sit on its rim
  const clamp = ([x, y]) => { const d = Math.hypot(x, y); return d > edge ? [+(x * edge / d).toFixed(1), +(y * edge / d).toFixed(1)] : [x, y]; };

  const out = [];
  for (const [key, v] of entries) {
    const fill = mode === 'density' ? ramp(Math.sqrt(dens[key] / maxDens)) : null;
    const dots = thin(placed[key] || []).map(dot);
    for (let i = 0, n = nRandom(key, v); i < n; i++) dots.push(dot(dotPos(key, i)));
    out.push(`<g${fill ? ` fill="${fill}"` : ''}><title>${key.replace(/^S/, '')}: ${v}</title>${dots.join('')}</g>`);
  }
  if (missPos.length) out.push(`<g class="b-miss"><title>Miss: ${heat.Miss || missPos.length}</title>${thin(missPos).map((p) => dot(clamp(p))).join('')}</g>`);
  let last = '';
  if (mark && (Number.isFinite(mark.x) || keyRegions(mark.key).length)) {
    const [x, y] = Number.isFinite(mark.x) ? clamp([mark.x, mark.y]) : dotPos(mark.key, mark.k || 0);
    last = `<g class="b-last" transform="translate(${x} ${y})"><circle r="${(small ? 13 : 8)}"/><title>${mark.key.replace(/^S/, '')}</title></g>`;
  }
  return `<g class="b-scatter ${mode}" style="fill-opacity:${op.toFixed(2)}">${out.join('')}</g>${last}`;
}

/** picture over the board (e.g. the aim map), the bed lines on top for orientation, and marks */
function overlaySVG({ href, half, marks = [] }) {
  const out = [`<image href="${href}" x="${-half}" y="${-half}" width="${2 * half}" height="${2 * half}" preserveAspectRatio="none" class="b-overlay"/>`];
  const lines = [R.bull, R.ob, R.t1, R.t2, R.d1, R.d2].map((r) => `<circle r="${r}"/>`);
  for (let k = 0; k < 20; k++) {
    const [x1, y1] = pt(R.ob, -99 + k * 18), [x2, y2] = pt(R.d2, -99 + k * 18);
    lines.push(`<path d="M${x1} ${y1}L${x2} ${y2}"/>`);
  }
  out.push(`<g class="b-lines">${lines.join('')}</g>`);
  for (const m of marks) {
    const title = m.title ? `<title>${m.title}</title>` : '';
    out.push(m.kind === 'best'
      ? `<g class="b-best" transform="translate(${m.x} ${m.y})"><circle r="9"/><path d="M-14 0H14M0 -14V14"/>${title}</g>`
      : `<g class="b-ref" transform="translate(${m.x} ${m.y})"><circle r="7"/>${title}</g>`);
  }
  return out.join('');
}

export function boardSVG({ hits = [], targets = [], heat = null, scatter = null, pos = [], scatterMode = 'mono', mark = null, overlay = null, fill = null, pick = null, sel = null, animate = false, small = false } = {}) {
  const parts = [];
  // base board
  parts.push(`<circle r="${R.num + 18}" class="b-frame"/>`);
  ORDER.forEach((n, k) => {
    const dark = k % 2 === 0;
    for (const bed of ['si', 't', 'so', 'd']) {
      const cls = bed === 'si' || bed === 'so' ? (dark ? 'b-dark' : 'b-light') : (dark ? 'b-red' : 'b-green');
      parts.push(`<path d="${areaPath(bed, n)}" class="${cls}"/>`);
    }
    const [x, y] = pt(R.num, segAngle(n));
    if (!small) parts.push(`<text x="${x}" y="${y}" class="b-num" dominant-baseline="central" text-anchor="middle">${n}</text>`);
  });
  parts.push(`<path d="${areaPath('ob')}" class="b-green"/><path d="${areaPath('bull')}" class="b-red"/>`);
  parts.push(`<circle r="${R.d2}" class="b-wire"/>`);

  // heat map
  if (heat) {
    const singles = {};
    for (const [k, v] of Object.entries(heat)) singles[k] = v;
    const max = Math.max(1, ...Object.entries(singles).filter(([k]) => k !== 'Miss').map(([, v]) => v));
    const cells = [];
    ORDER.forEach((n) => ['si', 't', 'so', 'd'].forEach((bed) => cells.push([bed, n])));
    cells.push(['ob', 25], ['bull', 25]);
    for (const [bed, n] of cells) {
      let v = singles[heatKey(bed, n)] || 0;
      if (bed === 'si' || bed === 'so') v /= 2;                            // singles counted once for both areas
      if (!v) continue;
      const a = Math.min(0.85, 0.15 + 0.75 * (v / max));
      parts.push(`<path d="${areaPath(bed, n)}" class="b-heat" style="fill-opacity:${a.toFixed(2)}"><title>${heatKey(bed, n)}: ${Math.round(bed === 'si' || bed === 'so' ? v * 2 : v)}</title></path>`);
    }
  }

  if (fill) parts.push(fillSVG(fill));
  if (scatter) parts.push(scatterDots(scatter, { pos, mode: scatterMode, mark, small }));
  if (overlay) parts.push(overlaySVG(overlay));

  // targets
  for (const t of targets) for (const [bed, n] of areas(t)) parts.push(`<path d="${areaPath(bed, n)}" class="b-target"/>`);

  // darts of the visit
  hits.forEach((d, k) => {
    const [x, y] = markerPos(d, k);
    const last = animate && k === hits.length - 1;
    parts.push(`<g class="b-dart ${last ? 'pop' : ''}" transform="translate(${x} ${y})"><circle r="9"/><text dominant-baseline="central" text-anchor="middle">${k + 1}</text></g>`);
  });

  if (pick) parts.push(pickSVG(pick, sel));

  const vb = R.num + 20;
  return `<svg class="dartboard ${small ? 'small' : ''} ${scatter || fill ? 'dim' : ''} ${pick ? 'pickable' : ''}" viewBox="${-vb} ${-vb} ${2 * vb} ${2 * vb}" role="img" aria-label="Dartboard">${parts.join('')}</svg>`;
}

// ---- grouping (precision drills): the darts around the aim spot, zoomed in ------------
/**
 * offs [[u, v], …] mm in the target's frame (u right / clockwise, v up / outward), g = grouping()
 * of them, shape = bedShape() of the target or null (several kinds of targets). Rings every 10 mm
 * (5 mm when the group is tight), the aim spot crossed, the group's middle marked and a dashed
 * circle around it holding half the darts.
 */
export function groupingSVG({ offs = [], g = null, shape = null, small = false } = {}) {
  const ds = offs.map(([u, v]) => Math.hypot(u, v)).sort((a, b) => a - b);
  const far = ds.length ? ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))] : 20;
  const step = far <= 25 ? 5 : 10;
  const R = Math.min(120, Math.max(20, Math.ceil((far * 1.1) / step) * step));
  const out = [`<circle r="${R}" class="g-bg"/>`];
  if (shape && shape.kind === 'circle') out.push(`<circle r="${shape.r}" class="g-bed"/>`);
  else if (shape) {
    const [v0, v1] = shape.v, [w0, w1] = shape.u;          // inner and outer edge: v, half widths
    out.push(`<path d="M${-w0} ${-v0}L${w0} ${-v0}L${w1} ${-v1}L${-w1} ${-v1}Z" class="g-bed"/>`);
  }
  for (let r = step; r <= R; r += step) {
    out.push(`<circle r="${r}" class="g-ring"/>`);
    if (r % (step * 2) === 0 || step === 10) out.push(`<text x="${(r * 0.707 + 1).toFixed(1)}" y="${(r * 0.707 + 4).toFixed(1)}" class="g-lab" style="font-size:${(R / 11).toFixed(1)}px">${r}</text>`);
  }
  out.push(`<path d="M${-R} 0H${R}M0 ${-R}V${R}" class="g-axis"/>`);
  const dot = Math.max(1, R / 55);
  out.push(`<g class="g-dots">${offs.map(([u, v]) => { const d = Math.hypot(u, v), k = d > R ? R / d : 1; return `<circle cx="${(u * k).toFixed(1)}" cy="${(-v * k).toFixed(1)}" r="${dot.toFixed(2)}"/>`; }).join('')}</g>`);
  if (g && g.n >= 3) {
    const [mu, mv] = g.mean, c = R / 30;
    if (g.n >= 6) out.push(`<circle cx="${mu.toFixed(1)}" cy="${(-mv).toFixed(1)}" r="${Math.max(0.5, g.half).toFixed(1)}" class="g-half"/>`);
    out.push(`<path d="M${(mu - c).toFixed(1)} ${(-mv).toFixed(1)}H${(mu + c).toFixed(1)}M${mu.toFixed(1)} ${(-mv - c).toFixed(1)}V${(-mv + c).toFixed(1)}" class="g-mean"/>`);
  }
  const m = R + 4;
  return `<svg class="grouping ${small ? 'small' : ''}" viewBox="${-m} ${-m} ${2 * m} ${2 * m}" role="img" aria-label="Grouping">${out.join('')}</svg>`;
}
