/*
 * Glass Mind: the 3D scene behind the scroll story.
 *
 * One instanced mesh of bevelled glass hexagon prisms plays every step. Scroll sets a story
 * time T (0..T_END); the loop eases towards it and computes each prism from T, so scrubbing
 * back and forth is always exact.
 *
 *  0.0  a coral prism drops in and sends out a ring             (The Thought)
 *  1.4  it divides into 7, then each of those into 7 again       (Ideation)
 *  2.7  the 49 cells drift apart into a cloud of ideas
 *  3.6  they lock into a 61-cell honeycomb, turning 60° as they snap (Strategy)
 *  5.0  a wave turns the cells; the inner seven flip into screens of real work (Craft)
 *  6.6  the camera flies into the centre screen and through it
 *  7.7  cells rush in from behind the camera and build the head  (The Brand)
 *  9.0  the head's cells melt together and the real logo takes over
 *  9.7  the mark moves beside the wordmark, which assembles from tiny hexagons (Impact)
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEAD_CELLS, HEAD_R } from './headCells';

export const T_END = 12;

// ---------- helpers ----------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (T, a, b) => clamp01((T - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeIn = (p) => p * p * p;
const expoOut = (p) => (p === 1 ? 1 : 1 - Math.pow(2, -10 * p));
const backOut = (p) => { const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const bounceOut = (p) => {
    const n = 7.5625, d = 2.75;
    if (p < 1 / d) return n * p * p;
    if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
    if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
    return n * (p -= 2.625 / d) * p + 0.984375;
};
let seed = 23;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------- the logo, in content units (the mark is 10 units tall) ----------
const PX = 37.8;
const toU = (px, py) => [(px - 203) / PX, -(py - 190) / PX];
const LOGO_HEXES = [
    [151.5, 39, 36, '#D62B40'], [218, 83, 114, '#FE3326'], [88, 69, 44, '#F23A2F'], [124, 98, 66, '#B02A73'],
    [88, 162.5, 47, '#00A0E8'], [170, 158, 66, '#AE2A73'], [183, 222, 118, '#00A3EA'], [134, 297, 50, '#8FD73A'],
];
const LOCKUP_W = (1188 - 68) / PX;            // whole lockup width
const LOCKUP_CX = ((1188 + 68) / 2 - 203) / PX; // its centre, from the mark's centre
const HEAD_C = toU(262, 205);
const MARK_C = toU(204, 191); // the middle of the whole logo, head and cells together

const C = {
    coral: '#FF3325', blue: '#00A3EA', lime: '#8FD73A', magenta: '#AE2A73', plum: '#792784', royal: '#3169C9',
};
const IDEA = [C.coral, C.magenta, C.plum, '#ff6a5e', C.magenta];
const STRAT = [C.blue, C.royal, '#4cc4f5', C.blue];
const CRAFT = [C.magenta, C.plum, C.royal, '#d0559b'];

// ---------- per-instance plans ----------
const N = LOGO_HEXES.length + HEAD_CELLS.length;
const R0 = 2.2;
const A = Math.atan(Math.sqrt(3) / 5); // 19.1°: how a 7-hex flower sits inside its parent
const r1 = R0 / Math.sqrt(7), r2 = r1 / Math.sqrt(7);
const child = (slot, r, rot) => {
    if (slot === 0) return [0, 0];
    const a = rot + (slot - 1) * (Math.PI / 3), d = Math.sqrt(3) * r;
    return [d * Math.cos(a), d * Math.sin(a)];
};

const GRID = (() => {
    const out = [];
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
        const s = -q - r;
        if (Math.abs(s) <= 4) out.push({ q, r, d: Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) });
    }
    return out.sort((a, b) => a.d - b.d || Math.atan2(a.r, a.q) - Math.atan2(b.r, b.q));
})();
const GS = 0.62, GR = 0.56;

const PLAN = Array.from({ length: N }, (_, i) => {
    const c1 = Math.floor(i / 7), c2 = i % 7;
    const l1 = i < 49 ? child(c1, r1, A) : [0, 0];
    const o2 = child(c2, r2, 2 * A);
    const l2 = [l1[0] + o2[0], l1[1] + o2[1]];
    const g = GRID[i];
    // cloud: push the division pattern outwards, with depth
    const ang = i < 49 ? Math.atan2(l2[1], l2[0]) + (rnd() - 0.5) * 0.6 : rnd() * Math.PI * 2;
    const dist = i < 49 ? 1.6 + Math.hypot(l2[0], l2[1]) * 1.7 + rnd() * 1.4 : 4.6 + rnd() * 1.6;
    const target = i < LOGO_HEXES.length
        ? { p: toU(LOGO_HEXES[i][0], LOGO_HEXES[i][1]), R: LOGO_HEXES[i][2] / 2 / PX, col: LOGO_HEXES[i][3] }
        // head cells packed edge to edge, so the face reads as one surface
        : { p: toU(HEAD_CELLS[i - 8][0], HEAD_CELLS[i - 8][1]), R: (HEAD_R / PX) * 0.99, col: HEAD_CELLS[i - 8][2] };
    return {
        c1, c2, l1, l2,
        cloud: [Math.cos(ang) * dist, Math.sin(ang) * dist * 0.8, (rnd() - 0.5) * 6],
        cloudR: 0.3 + rnd() * 0.42,
        cloudRot: [(rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6, rnd() * Math.PI * 2],
        grid: g ? [GS * Math.sqrt(3) * (g.q + g.r / 2), -GS * 1.5 * g.r] : null,
        ring: g ? g.d : 0,
        target,
        // where the cells come from when they rush in to build the head
        from: [target.p[0] + (rnd() - 0.5) * 14, target.p[1] + (rnd() - 0.5) * 10, 7 + rnd() * 9],
        fromRot: [(rnd() - 0.5) * 4, (rnd() - 0.5) * 4, (rnd() - 0.5) * 4],
        buildDelay: clamp01((5 - target.p[1]) / 10) * 0.55 + rnd() * 0.12, // neck first, crown last
        cIdea: new THREE.Color(IDEA[i % IDEA.length]),
        cStrat: new THREE.Color(i === 0 ? C.coral : STRAT[i % STRAT.length]),
        cCraft: new THREE.Color(i === 0 ? C.coral : CRAFT[i % CRAFT.length]),
        cTarget: new THREE.Color(target.col),
        phase: rnd() * Math.PI * 2,
        screen: i < 7,
    };
});
const COL_THOUGHT = new THREE.Color(C.coral);

// ---------- shaders ----------
const HEX_GLSL = `
vec4 hexCell(vec2 uv){
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 hC = floor(vec4(uv, uv - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(uv - hC.xy * s, uv - (hC.zw + 0.5) * s);
    return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hC.xy) : vec4(h.zw, hC.zw + 0.5);
}
float hexDist(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const backdropMat = () => new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(C.coral) }, uB: { value: new THREE.Color(C.plum) }, uI: { value: 0.3 }, uShift: { value: 0 },
        uPool: { value: new THREE.Vector2(0.5, 0.5) }, uPoolR: { value: 0.1 }, uPoolI: { value: 0 }, uPoolC: { value: new THREE.Color('#fff1e0') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        varying vec2 vUv; uniform float uTime, uI, uShift, uPoolR, uPoolI; uniform vec3 uA, uB, uPoolC; uniform vec2 uPool;
        ${HEX_GLSL}
        void main(){
            vec2 p = (vUv - 0.5) * vec2(70.0, 40.0) / 8.6;
            vec2 a = vec2(0.95 + 0.15 * sin(uTime * 0.21), 0.15 + 0.12 * cos(uTime * 0.17));
            vec2 b = vec2(-0.9 + 0.12 * cos(uTime * 0.19), -0.45 + 0.1 * sin(uTime * 0.23));
            vec3 col = uA * exp(-dot(p - a, p - a) * 1.1) + uB * exp(-dot(p - b, p - b) * 1.4) * 0.7;
            col *= uI;
            // a faint honeycomb, like light through a glass wall
            vec4 h = hexCell((vUv + vec2(uShift, 0.0)) * vec2(70.0, 40.0) / 0.7);
            float edge = smoothstep(0.47, 0.5, hexDist(h.xy));
            col += vec3(1.0) * edge * 0.05 * (col.r + col.g + col.b);
            float v = smoothstep(2.6, 0.4, length(p * vec2(0.6, 1.0)));
            // a soft pool of studio light behind the glass: what the crystal bends and colours
            vec2 d = (vUv - uPool) * vec2(70.0, 40.0);
            col += uPoolC * uPoolI * exp(-dot(d, d) / (uPoolR * uPoolR));
            gl_FragColor = vec4(col * v + vec3(0.039, 0.039, 0.058) * 0.5, 1.0);
        }`,
});

const wordmarkMat = (map) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: map }, uP: { value: 0 }, uSweep: { value: -500 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        varying vec2 vUv; uniform sampler2D map; uniform float uP, uSweep;
        ${HEX_GLSL}
        void main(){
            vec4 tex = texture2D(map, vUv);
            vec4 h = hexCell(vUv * vec2(828.0, 378.0) / 9.0);
            float cellX = h.z * 9.0 / 828.0;
            float local = clamp(uP * 2.4 - cellX - hash2(h.zw) * 0.35, 0.0, 1.0);
            float inside = step(hexDist(h.xy), local * 0.62);
            float glow = inside * (1.0 - smoothstep(0.0, 0.6, local));
            vec3 spec = mix(vec3(1.0, 0.2, 0.15), vec3(0.0, 0.64, 0.92), h.w * 0.02 + 0.5 + 0.5 * sin(h.z));
            // (lifted above white: the final tone mapping would otherwise turn it light grey)
            vec3 c = mix(tex.rgb * 1.3, spec, glow * 0.8);
            float px = 360.0 + vUv.x * 828.0 - (vUv.y - 0.5) * 120.0;
            c += exp(-pow((px - uSweep) / 60.0, 2.0)) * 0.45;
            // the name only: the rule and "India Pvt. Ltd." below it (from image row 196 down) stay off the title card
            float name = step(1.0 - 196.0 / 378.0, vUv.y);
            gl_FragColor = vec4(c, tex.a * inside * name);
        }`,
});

// pointy-top hexagon with softly rounded corners (rad = how much of each side the curve uses)
const roundedHex = (r, rad) => {
    const sh = new THREE.Shape();
    const pts = Array.from({ length: 6 }, (_, k) => {
        const a = Math.PI / 2 + (k * Math.PI) / 3;
        return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a));
    });
    pts.forEach((p, k) => {
        const a = p.clone().lerp(pts[(k + 5) % 6], rad), b = p.clone().lerp(pts[(k + 1) % 6], rad);
        if (k) sh.lineTo(a.x, a.y); else sh.moveTo(a.x, a.y);
        sh.quadraticCurveTo(p.x, p.y, b.x, b.y);
    });
    sh.closePath();
    return sh;
};

// A dark photo studio with long soft lights, so every bevel catches a crisp highlight line
const studioScene = () => {
    const st = new THREE.Scene();
    st.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: 0x040406, side: THREE.BackSide })));
    const panel = (w, h, color, power, pos) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
        m.position.set(...pos);
        m.lookAt(0, 0, 0);
        st.add(m);
    };
    panel(16, 1.4, 0xffffff, 7, [0, 10, 7]);    // long strip above
    panel(1.4, 14, 0xffffff, 5, [-11, 0, 7]);   // strip on the left
    panel(1.0, 14, 0xffffff, 3.5, [11, 1, 5]);  // thinner strip on the right
    panel(18, 3.5, 0xffffff, 0.8, [2, 5, 16]);  // soft band behind the camera: a sheen across the faces
    panel(1.2, 6, 0xffffff, 2.2, [-6, -1, 16]); // a narrow upright strip for a second glint
    panel(8, 3, C.coral, 3, [9, -7, -8]);       // coloured kickers from behind
    panel(8, 3, C.blue, 3, [-9, 7, -8]);
    return st;
};

const FINISH = {
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
            vec2 d = vUv - 0.5; float r2 = dot(d, d);
            vec2 off = d * r2 * 0.01;                       // a faint colour fringe towards the edges
            vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
            c *= 1.0 - r2 * 0.4;                            // vignette
            c += (h(floor(vUv * uRes) + fract(uTime * 7.0) * 113.0) - 0.5) * 0.028; // film grain, also hides banding
            gl_FragColor = vec4(c, 1.0);
        }`,
};

// ---------- the Director's Cut camera ----------
// Camera offsets from the subject [T, x, y, z]: one continuous move, smoothed through every key.
// The dive into the work screen (6.85-7.6) is its own move, so the path is split there.
const CAM1 = [
    [0, 0, 1.2, 23], [0.95, 1.6, 0.6, 20.5],   // a slow orbit and push-in on the first thought
    [2.0, -1.2, 0.3, 22], [2.7, 0, 0, 23],     // pull back as it divides
    [3.3, -1.8, -0.5, 17.5],                   // drift into the cloud of ideas
    [3.95, -0.6, 3.5, 21.5], [4.85, 0, 6.5, 22.5], // crane up to look down on the honeycomb
    // craft: push in until the work fills the frame (the centre screen about a third of its
    // height), then on into the dive
    [5.6, 0.5, 2, 22.5], [6.1, -0.6, 0.8, 13], [6.45, -0.25, 0.15, 5.4], [6.85, -0.15, 0.1, 4.4],
];
const CAM2 = [
    [7.6, -5, 0.6, 24], [8.6, -2.2, 0.4, 23],  // a new shot from the side as the head builds
    [9.4, 0.6, 0.2, 22], [10.1, 0, 0, 22],     // settle as it completes
    [11, 0, 0, 22], [12, 0, 0, 21.4],          // a slow final push on the title card
];
const camAt = (K, T, out) => {
    const n = K.length;
    if (T <= K[0][0]) return out.set(K[0][1], K[0][2], K[0][3]);
    if (T >= K[n - 1][0]) return out.set(K[n - 1][1], K[n - 1][2], K[n - 1][3]);
    let i = 0;
    while (T > K[i + 1][0]) i++;
    const u = (T - K[i][0]) / (K[i + 1][0] - K[i][0]);
    const p0 = K[Math.max(0, i - 1)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(n - 1, i + 2)];
    const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    return out.set(cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2]), cr(p0[3], p1[3], p2[3], p3[3]));
};

// Key light per step [T, colour, intensity]: a spotlit thought, warm flicker for ideas,
// cool blueprint light for strategy, a moving set light for craft
const LIGHT = [
    [0, '#fff4e8', 0.3], [1.4, '#ffd6ad', 0.85], [3.6, '#e6efff', 1.0], [5.3, '#fff4e8', 0.9],
    [7.7, '#fff4e8', 0.6], [10.1, '#ffffff', 0.7], [11.4, '#ffffff', 0.35],
].map(([t, c, i]) => ({ t, c: new THREE.Color(c), i }));
const SUNRISE = new THREE.Color('#ffb27a');
const COOL_RIM = new THREE.Color('#9fd8ff');
const WHITE = new THREE.Color('#ffffff');

// Horizontal lens streaks on the brightest highlights, like anamorphic cinema lenses
const STREAK = {
    uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) }, uStrength: { value: 0.1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uStrength; varying vec2 vUv;
        void main(){
            vec4 base = texture2D(tDiffuse, vUv);
            vec3 acc = vec3(0.0);
            for (int i = -12; i <= 12; i++){
                float fi = float(i);
                vec3 c = texture2D(tDiffuse, vUv + vec2(fi * uTexel.x * 11.0, 0.0)).rgb;
                float l = max(max(c.r, c.g), c.b);
                acc += c * smoothstep(1.4, 3.0, l) * exp(-abs(fi) * 0.28);
            }
            gl_FragColor = vec4(base.rgb + acc * vec3(0.55, 0.75, 1.0) * uStrength, base.a);
        }`,
};

// The real logo mark, with the title card's light sweep (sweep position in logo pixels)
const markShaderMat = (map) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: map }, uOpacity: { value: 0 }, uSweep: { value: -500 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        varying vec2 vUv; uniform sampler2D map; uniform float uOpacity, uSweep;
        void main(){
            vec4 tex = texture2D(map, vUv);
            float px = vUv.x * 360.0 - (vUv.y - 0.5) * 120.0;
            float band = exp(-pow((px - uSweep) / 60.0, 2.0));
            gl_FragColor = vec4(tex.rgb + band * 0.5, tex.a * uOpacity);
        }`,
});

// ---------- the scene ----------
export function createScene(canvas, { onFrame } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    // The studio light leans gently toward the cursor (on phones, toward how the phone is
    // tilted, where the browser gives that without asking), so the highlights slide over the glass
    const ptr = { x: 0, y: 0 }, ptrS = { x: 0, y: 0 };
    const onPointer = (e) => {
        if (e.pointerType === 'touch') return;
        ptr.x = (e.clientX / window.innerWidth) * 2 - 1;
        ptr.y = 1 - (e.clientY / window.innerHeight) * 2;
    };
    const onOrient = (e) => {
        if (e.gamma == null || e.beta == null) return;
        ptr.x = THREE.MathUtils.clamp(e.gamma / 25, -1, 1);
        ptr.y = THREE.MathUtils.clamp((50 - e.beta) / 25, -1, 1);
    };
    const tiltOk = coarse && typeof window.DeviceOrientationEvent !== 'undefined'
        && typeof window.DeviceOrientationEvent.requestPermission !== 'function'; // iOS would ask: skip it there
    window.addEventListener('pointermove', onPointer, { passive: true });
    if (tiltOk) window.addEventListener('deviceorientation', onOrient, { passive: true });
    // Pixels drawn per frame are the main cost, so there's a budget: about full HD on
    // desktops, less on phones. Sharp, high-density screens draw a little under their
    // full density; the film grain on top hides the difference.
    const PX_BUDGET = coarse ? 1.1e6 : 2.1e6;
    let renderScale = 1; // lowered by the adaptive quality below when the graphics chip can't keep up
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.transmissionResolutionScale = coarse ? 0.4 : 0.6;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x0a0a0f, 1);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = studioScene();
    const env = pmrem.fromScene(studio, 0).texture;
    studio.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    scene.environment = env;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 120);
    const CAM_Z = 22;
    camera.position.set(0, 0, CAM_Z);

    const key = new THREE.DirectionalLight(0xffffff, 0.75);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    scene.add(key, key.target);
    // rim lights from behind: one softly in the step's colour, one cool, tracing the edges
    const rimA = new THREE.DirectionalLight(0xffffff, 1.4), rimB = new THREE.DirectionalLight(0xffffff, 1.1);
    rimA.position.set(9, 5, -7); rimB.position.set(-9, -4, -7);
    scene.add(rimA, rimB);
    const spot = new THREE.SpotLight(0xffffff, 0, 0, 0.32, 0.85, 0);
    scene.add(spot, spot.target);

    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(70, 40), backdropMat());
    backdrop.position.z = -10;
    scene.add(backdrop);

    const group = new THREE.Group();
    scene.add(group);

    // a polished glass tile: rounded corners, a deep smooth bevel (radius ~1 overall)
    const DEPTH = 0.34;
    let prismGeo = new THREE.ExtrudeGeometry(roundedHex(0.86, 0.2), {
        depth: DEPTH, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.12, bevelSegments: 7, curveSegments: 6,
    });
    prismGeo.translate(0, 0, -DEPTH / 2);
    prismGeo = toCreasedNormals(prismGeo, 0.55); // smooth across the bevel, crisp where it meets the faces

    // Clear crystal: water-clear where you look straight through a cell, its colour gathering
    // in the thick glass at the bevels, as in cut glass. The colour is each cell's own (the
    // light absorbed on its way through), so nothing glows or looks painted; highlights are
    // the studio's reflections and a faint colour split at the edges.
    const TRANSMISSION = 1;
    const glass = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, metalness: 0, roughness: 0.02, transmission: TRANSMISSION, thickness: 1.2, ior: 1.5, dispersion: 5,
        attenuationDistance: 0.8, attenuationColor: 0xffffff,
        clearcoat: 1, clearcoatRoughness: 0.015, specularIntensity: 1, envMapIntensity: 1.15, transparent: true,
    });
    const flat = { value: 0 };
    glass.onBeforeCompile = (sh) => {
        sh.uniforms.uFlat = flat;
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uFlat;')
            // the body stays clear: only a breath of the cell's colour on its surface
            .replace('#include <color_fragment>', `#ifdef USE_COLOR
                    diffuseColor.rgb *= mix(vec3(1.0), vColor, 0.2 + 0.8 * uFlat);
                #endif`)
            // the light passing through is coloured by how much glass it crosses: little
            // face-on, a lot through the bevels seen edge-on
            .replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment
                .replace('material.thickness = thickness;', `float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
                material.thickness = thickness * (0.3 + 3.0 * edge * edge);`)
            .replace('material.attenuationColor = attenuationColor;', `#ifdef USE_COLOR
                    material.attenuationColor = max(vColor, vec3(0.03));
                #else
                    material.attenuationColor = attenuationColor;
                #endif`))
            // uFlat 1 = the exact flat logo colour, so the hand-over to the real logo is seamless
            .replace('#include <opaque_fragment>', `#ifdef USE_COLOR
                    outgoingLight = mix(outgoingLight, vColor, uFlat);
                #endif
                #include <opaque_fragment>`);
    };
    const prisms = new THREE.InstancedMesh(prismGeo, glass, N);
    prisms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    prisms.setColorAt(0, new THREE.Color());
    prisms.instanceColor.setUsage(THREE.DynamicDrawUsage);
    prisms.frustumCulled = false;
    prisms.castShadow = true;
    group.add(prisms);

    // soft shadows behind the cells give the honeycomb real depth
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.24 }));
    catcher.position.z = -0.7;
    catcher.receiveShadow = true;
    catcher.renderOrder = -2;
    group.add(catcher);

    // Coloured light cast by the glass: each cell focuses the key light into a soft patch of
    // its own colour inside its shadow, brightest along the edges, as real cut glass does on
    // a wall. One small quad per cell, drawn additively on the shadow plane.
    const CAUSTIC_Z = catcher.position.z + 0.01;
    const caustics = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uI: { value: 0 } },
        vertexShader: `
            varying vec2 vP; varying vec3 vC;
            void main(){
                vP = position.xy;
                vC = instanceColor;
                gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying vec2 vP; varying vec3 vC; uniform float uI;
            void main(){
                vec2 q = abs(vP);
                float d = max(q.x, q.x * 0.5 + q.y * 0.866); // pointy-top hexagon, like the cells
                float body = 1.0 - smoothstep(0.05, 1.15, d);
                float rim = exp(-pow((d - 0.7) / 0.24, 2.0));
                gl_FragColor = vec4(vC * (body * 0.65 + rim * 0.35) * uI, 1.0);
            }`,
    }), N);
    caustics.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    caustics.setColorAt(0, new THREE.Color());
    caustics.instanceColor.setUsage(THREE.DynamicDrawUsage);
    caustics.frustumCulled = false;
    caustics.renderOrder = -1;
    group.add(caustics);

    // the inner seven cells' screens: real work, behind glass
    const loader = new THREE.TextureLoader();
    const screenGeo = new THREE.ShapeGeometry(roundedHex(1, 0.2), 6);
    { // map the hexagon onto the texture: x -0.866..0.866, y -1..1
        const pos = screenGeo.attributes.position, uv = screenGeo.attributes.uv;
        for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / 1.732 + 0.5, pos.getY(k) / 2 + 0.5);
    }
    const WORK = ['work-film', 'work-spark', 'work-strategy', 'work-design', 'work-content', 'work-digital', 'manifesto-stories'];
    const screens = WORK.map((name) => {
        // the work sits behind a glossy glass face that catches the studio lights as it turns
        const mat = new THREE.MeshPhysicalMaterial({
            // (a lighter sheen than before: seen up close, the work itself has to read)
            color: 0xffffff, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04,
            envMapIntensity: 0.55, transparent: true, side: THREE.DoubleSide,
        });
        loader.load(`/assets/opt/${name}.webp`, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            const ia = tex.image.width / tex.image.height, ha = 0.866; // cover-fit the hexagon
            if (ia > ha) { tex.repeat.set(ha / ia, 1); tex.offset.set((1 - ha / ia) / 2, 0); }
            else { tex.repeat.set(1, ia / ha); tex.offset.set(0, (1 - ia / ha) / 2); }
            mat.map = tex; mat.needsUpdate = true;
            renderer.initTexture(tex); // upload now, not mid-scroll when the screen first shows
        });
        const m = new THREE.Mesh(screenGeo, mat);
        m.visible = false;
        group.add(m);
        return m;
    });

    // a caption chip on the centre screen (the ad film), shown while the camera is close
    const workLabel = (() => {
        const cv = document.createElement('canvas');
        cv.width = 1024; cv.height = 220;
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        const draw = () => {
            const g = cv.getContext('2d');
            const fam = getComputedStyle(document.body).fontFamily || 'sans-serif';
            g.clearRect(0, 0, cv.width, cv.height);
            g.fillStyle = 'rgba(10, 10, 15, 0.82)';
            g.beginPath();
            g.roundRect(4, 4, cv.width - 8, cv.height - 8, 40);
            g.fill();
            g.fillStyle = '#ffffff';
            g.font = `600 78px ${fam}`;
            g.textBaseline = 'alphabetic';
            g.fillText('Ad films & shoots', 56, 108);
            g.fillStyle = 'rgba(255, 255, 255, 0.62)';
            g.font = `400 48px ${fam}`;
            g.fillText('Production · Direction', 56, 176);
            tex.needsUpdate = true;
        };
        draw();
        document.fonts?.ready.then(draw).catch(() => {}); // again once the site's font is in
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0 * (220 / 1024)),
            new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        m.visible = false;
        group.add(m);
        return m;
    })();

    // the real logo, which takes over once the cells have merged
    const markTex = loader.load('/assets/story/mark.png', (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        renderer.initTexture(t);
    });
    const wordTex = loader.load('/assets/story/wordmark.png', (t) => { t.colorSpace = THREE.SRGBColorSpace; renderer.initTexture(t); });
    const markMat = markShaderMat(markTex);
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(360 / PX, 378 / PX), markMat);
    mark.position.set((180 - 203) / PX, -(189 - 190) / PX, 0.01);
    group.add(mark);
    const wordMat = wordmarkMat(wordTex);
    const word = new THREE.Mesh(new THREE.PlaneGeometry(828 / PX, 378 / PX), wordMat);
    // the name's line (image rows 143-187) sits 24 px above the image's middle, to leave room
    // for the line below it; with that line gone, centre the name on the mark
    word.position.set((774 - 203) / PX, -(189 - 190) / PX - 24 / PX, 0.01);
    group.add(word);

    // rings of light: one when the thought lands, three when the brand arrives
    const ringGeo = new THREE.RingGeometry(0.985, 1, 6, 1, Math.PI / 2);
    const mkRing = (color, at) => {
        const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        group.add(m);
        return { m, at };
    };
    // (the brand's three are done before the title card settles at 11.0, so none hangs across the name)
    const rings = [mkRing(C.coral, 0.62), mkRing(C.coral, 10.2), mkRing(C.blue, 10.3), mkRing(C.lime, 10.4)];

    // post: smoothed edges (4x MSAA), bloom on highlights only, then grain, fringe and vignette
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    const bokeh = new BokehPass(scene, camera, { focus: 20, aperture: 0, maxblur: 0.006 });
    bokeh.enabled = false;
    composer.addPass(bokeh);
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.4, 0.86);
    // the glow is soft anyway: work it out on a smaller picture (it was the costliest pass)
    let bloomScale = 0.5;
    const bloomSetSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
    composer.addPass(bloom);
    const streak = new ShaderPass(STREAK);
    composer.addPass(streak);
    composer.addPass(new OutputPass());
    const finish = new ShaderPass(FINISH);
    composer.addPass(finish);

    // ---------- layout ----------
    let W = 1, H = 1, viewW = 1, viewH = 1, tall = false;
    const resize = () => {
        const r = canvas.getBoundingClientRect();
        W = Math.max(1, r.width); H = Math.max(1, r.height);
        const pr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PX_BUDGET / (W * H))) * renderScale;
        renderer.setPixelRatio(Math.max(0.5, pr));
        composer.setPixelRatio(renderer.getPixelRatio());
        renderer.setSize(W, H, false);
        composer.setSize(W, H);
        bloom.resolution.set(W / 2, H / 2);
        finish.uniforms.uRes.value.set(W * renderer.getPixelRatio(), H * renderer.getPixelRatio());
        streak.uniforms.uTexel.value.set(1 / (W * renderer.getPixelRatio()), 1 / (H * renderer.getPixelRatio()));
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
        viewH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(15));
        viewW = viewH * camera.aspect;
        tall = W / H < 1;
    };
    const layouts = () => {
        const story = tall
            ? { k: Math.min((viewW * 0.9) / 11, (viewH * 0.5) / 11), x: 0, y: viewH * 0.13 }
            : { k: (viewH * 0.8) / 11, x: viewW * 0.19, y: 0 };
        const lw = tall ? viewW * 0.88 : Math.min(viewW * 0.38, viewH * 1.6);
        const kL = lw / LOCKUP_W;
        const lockup = tall
            ? { k: kL, x: -LOCKUP_CX * kL, y: viewH * 0.14 }
            : { k: kL, x: viewW * 0.455 - lw / 2 - LOCKUP_CX * kL, y: 0.02 * viewH }; // right-aligned, clear of the caption
        return { story, lockup };
    };

    // ---------- per-frame state ----------
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
    const col = new THREE.Color();
    const bgA = new THREE.Color(), bgB = new THREE.Color(), keyCol = new THREE.Color();
    const poolP = new THREE.Vector3(), focusP = new THREE.Vector3(), camOff = new THREE.Vector3(), diveTo = new THREE.Vector3(), fwd = new THREE.Vector3();
    const BG = [ // per step: two light colours and intensity
        [0, C.coral, C.plum, 0.16], [1.4, C.coral, C.magenta, 0.2], [3.6, C.blue, C.royal, 0.2],
        [5.3, C.magenta, C.plum, 0.22], [7.7, C.blue, C.coral, 0.16], [10.1, C.blue, C.lime, 0.11], [11.4, '#0a0a0f', '#0a0a0f', 0],
    ].map(([t, a, b, i]) => ({ t, a: new THREE.Color(a), b: new THREE.Color(b), i }));

    let target = 0, T = 0, vel = 0, tilt = 0, last = performance.now(), time = 0, active = true, raf = 0;
    let frames = 0, slow = 0, quality = 3;
    // Adaptive quality. Where the browser can time the graphics chip, step down whenever a
    // frame needs more than ~11 ms of it (room for 60 fps with the rest of the page);
    // otherwise step down when most frames miss 45 fps. Steps, cheapest look-loss first:
    // softer refraction and no colour split, then fewer edge samples, smaller glow and
    // no shadows, then a lower drawing resolution, then no glow.
    const ctx = renderer.getContext();
    const timer = ctx.getExtension('EXT_disjoint_timer_query_webgl2');
    let queries = [], gpuMs = [], lastGpu = 0, overs = 0;
    let graceUntil = performance.now() + 2000; // first frames pay for uploads and shader builds: don't judge them
    const stepDown = () => {
        if (quality <= 0) return;
        quality--;
        if (quality === 2) {
            renderer.transmissionResolutionScale = coarse ? 0.33 : 0.45;
            glass.dispersion = 0; glass.needsUpdate = true;
        }
        if (quality === 1) {
            for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = 2; t.dispose(); }
            // cheaper shadows, without switching them off (that would rebuild every shader)
            key.shadow.mapSize.set(512, 512); key.shadow.map?.dispose(); key.shadow.map = null;
            renderer.shadowMap.autoUpdate = false; shadowEvery = 2;
            bloomScale = 0.33;
            renderScale = 0.85;
        }
        if (quality === 0) { bloom.enabled = false; renderScale = 0.7; }
        resize();
    };
    const readTimers = () => {
        queries = queries.filter((qy) => {
            if (!ctx.getQueryParameter(qy, ctx.QUERY_RESULT_AVAILABLE)) return true;
            if (!ctx.getParameter(timer.GPU_DISJOINT_EXT)) gpuMs.push(ctx.getQueryParameter(qy, ctx.QUERY_RESULT) / 1e6);
            ctx.deleteQuery(qy);
            return false;
        });
        const need = calib ? 8 : 30;
        if (gpuMs.length >= need) {
            gpuMs.sort((a, b) => a - b);
            lastGpu = gpuMs[Math.floor(need / 2)];
            if (calib) {
                // test run: settle the level now, a step per reading, before anyone sees the story
                if (lastGpu > 11 && quality > 0 && calib.rounds++ < 4) stepDown();
                else endCalibration();
            } else {
                // two slow readings in a row (about a second of drawing) before giving anything up
                overs = performance.now() < graceUntil ? 0 : lastGpu > 11 ? overs + 1 : 0;
                if (overs >= 2) { stepDown(); overs = 0; }
            }
            gpuMs = [];
        }
    };
    // Test run (after the intro, while the visitor is still in the hero): draw the busy
    // honeycomb frame off-screen for a moment, time it, and pick the quality level then,
    // so the story never changes quality (and briefly stutters) while it's being watched.
    let calib = null, wanted = true;
    const endCalibration = () => {
        if (!calib) return;
        T = calib.T; target = calib.target;
        calib = null;
        active = wanted;
        graceUntil = performance.now() + 500;
        overs = 0;
    };
    const calibrate = () => {
        if (!timer || calib || active) return; // no chip timing, or already on screen: adapt as it plays
        calib = { T, target, rounds: 0 };
        T = target = 5;
        gpuMs = []; overs = 0;
        active = true; wake();
        setTimeout(endCalibration, 4000); // never longer than this
    };
    let skip = false, shadowEvery = 1, shadowTick = 0, restAt = -1;

    // the loop runs only while there is something to draw: off screen it stops altogether
    // (instead of waking every frame to do nothing) and wake() restarts it
    const wake = () => {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
    };
    const frame = (now) => {
        if (!active) { raf = 0; return; }
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        time += dt;
        T += (target - T) * (1 - Math.exp(-dt * 7));
        if (Math.abs(target - T) < 1e-4) T = target;
        tilt += (THREE.MathUtils.clamp(vel / 3000, -1, 1) * 0.12 - tilt) * (1 - Math.exp(-dt * 5));
        vel *= Math.exp(-dt * 4);
        const pk = 1 - Math.exp(-dt * 2.5);
        ptrS.x += (ptr.x - ptrS.x) * pk; ptrS.y += (ptr.y - ptrS.y) * pk;

        if (timer) readTimers();
        else {
            frames++;
            if (dt > 0.022) slow++; // missed 45 fps
            if (frames === 60) {
                overs = performance.now() < graceUntil ? 0 : slow > 36 ? overs + 1 : 0;
                if (overs >= 2) { stepDown(); overs = 0; }
                frames = 0; slow = 0;
            }
        }

        // ---- layout group: story frame, head turn, then the lockup ----
        const L = layouts();
        const pL = easeInOut(seg(T, 10.1, 11.0));
        const k = lerp(L.story.k, L.lockup.k, pL);
        group.position.set(lerp(L.story.x, L.lockup.x, pL), lerp(L.story.y, L.lockup.y, pL), 0);
        group.scale.setScalar(k);

        const turn = T >= 7.6 ? (1 - easeOut(seg(T, 7.7, 9.25))) * 0.55 : 0;
        group.rotation.set(tilt, turn + Math.sin(time * 0.3) * 0.04 * (1 - seg(T, 9.0, 9.6)), 0);

        // ---- camera: one continuous move; a lens shift keeps the subject in its place on screen ----
        const F = focusP.set(group.position.x + LOCKUP_CX * k * pL, group.position.y, 0);
        const pD = T < 7.6 ? easeIn(seg(T, 6.85, 7.6)) : 0; // the dive into the centre screen
        camAt(T < 7.6 ? CAM1 : CAM2, T, camOff);
        camera.position.copy(F).add(camOff);
        if (pD > 0) camera.position.lerp(diveTo.set(F.x, F.y, 0.9), pD);
        const hh = (1 - pD) * (T > 11 ? 0.5 : 1); // handheld: a camera operator's slow drift
        camera.position.x += (Math.sin(time * 0.9) * 0.07 + Math.sin(time * 2.3 + 1) * 0.025) * hh;
        camera.position.y += (Math.cos(time * 0.7) * 0.06 + Math.sin(time * 1.9 + 2) * 0.02) * hh;
        camera.lookAt(F);
        camera.rotateZ(Math.sin(time * 0.6) * 0.005 * hh);
        camera.setViewOffset(W, H, -(F.x / viewW) * (1 - pD) * W, (F.y / viewH) * (1 - pD) * H, W, H);

        // ---- light per step ----
        let la = LIGHT[0];
        for (const l of LIGHT) if (T >= l.t) la = l;
        const lb = LIGHT[Math.min(LIGHT.length - 1, LIGHT.indexOf(la) + 1)];
        const pl = lb === la ? 0 : seg(T, lb.t - 0.4, lb.t + 0.3);
        keyCol.copy(la.c).lerp(lb.c, pl);
        let ki = lerp(la.i, lb.i, pl);
        if (T > 1.3 && T < 3.7) ki *= 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(time * 11.3) * Math.sin(time * 6.7 + 1)); // ideas flicker
        key.color.copy(keyCol);
        key.intensity = ki;
        const setSweep = seg(T, 5.0, 5.4) * (1 - seg(T, 6.8, 7.2)); // craft: the key light moves like a set light
        key.position.set(F.x + lerp(-6, lerp(-12, 12, seg(T, 5.3, 6.8)), setSweep) + ptrS.x * 7, F.y + 8 + ptrS.y * 5, 10);
        key.target.position.copy(group.position);
        spot.position.set(F.x + 1.5, F.y + 9, 7);
        spot.target.position.copy(F);
        spot.intensity = 3 * seg(T, 0.35, 0.8) * (1 - seg(T, 1.4, 2.0));

        // ---- prisms ----
        const building = T >= 7.6;
        // the built head barely stirs, so its outline stays clean
        const idle = (1 - seg(T, 9.1, 9.6)) * (building ? 0.2 : 1);
        // where the key light falls from, in the group's own space (for the cast colour)
        const kl = Math.max(1, key.position.z - group.position.z);
        const cdx = -(key.position.x - group.position.x) / kl, cdy = -(key.position.y - group.position.y) / kl;
        // strategy: the winning cell comes forward and stays sharp, the rest sink back out of the light
        const win = easeInOut(seg(T, 4.2, 4.7)) * (1 - easeInOut(seg(T, 5.0, 5.3)));
        for (let i = 0; i < N; i++) {
            const P = PLAN[i];
            let x, y, z, R, rx, ry, rz, th = 1, show = true;
            if (!building) {
                // thought
                const drop = 1 - bounceOut(seg(T, 0, 0.75));
                x = 0; y = drop * 14; z = 0; R = i === 0 ? lerp(0.8, 1.15, seg(T, 0, 0.7)) : 0; rx = 0; ry = 0; rz = 0;
                col.copy(COL_THOUGHT);
                if (i === 0) { R = lerp(R, R0 * 0.82, easeInOut(seg(T, 0.8, 1.35))); ry = Math.sin(time * 0.7) * 0.5 * (1 - seg(T, 1.3, 1.6)); rx = 0.15 * (1 - seg(T, 1.3, 1.6)); }
                // divide: 1 -> 7
                if (i < 49) {
                    const p1 = easeInOut(seg(T, 1.4 + P.c1 * 0.03, 1.95 + P.c1 * 0.03));
                    if (P.c2 === 0) { x = lerp(x, P.l1[0], p1); y = lerp(y, P.l1[1], p1); R = lerp(R, r1, p1); rz = lerp(rz, A, p1); }
                    else { x = lerp(x, P.l1[0], p1); y = lerp(y, P.l1[1], p1); }
                    // 7 -> 49
                    const p2 = easeInOut(seg(T, 2.0 + P.c1 * 0.02 + P.c2 * 0.02, 2.55 + P.c1 * 0.02 + P.c2 * 0.02));
                    x = lerp(x, P.l2[0], p2); y = lerp(y, P.l2[1], p2);
                    R = lerp(R, r2, p2); rz = lerp(rz, 2 * A, p2);
                    col.lerp(P.cIdea, p2 * 0.6);
                }
                // drift into a cloud of ideas
                if (i < 61) {
                    const pc = expoOut(seg(T, 2.7 + (i % 9) * 0.015, 3.5));
                    const cx = P.cloud[0] * (tall ? 0.6 : 1);
                    if (i >= 49) { x = cx * 1.6; y = P.cloud[1] * 1.6; z = P.cloud[2]; R = 0; }
                    x = lerp(x, cx, pc); y = lerp(y, P.cloud[1], pc); z = lerp(z, P.cloud[2], pc);
                    R = lerp(R, P.cloudR, pc); rx = lerp(rx, P.cloudRot[0], pc); ry = lerp(ry, P.cloudRot[1], pc); rz = lerp(rz, P.cloudRot[2], pc);
                    col.lerp(P.cIdea, pc);
                    // strategy: lock into the honeycomb, turning to the nearest 60° and one more
                    const ps = seg(T, 3.6 + P.ring * 0.1, 4.35 + P.ring * 0.1);
                    const pb = backOut(ps), pe = easeInOut(ps);
                    const snapRz = Math.round(P.cloudRot[2] / (Math.PI / 3)) * (Math.PI / 3) + Math.PI / 3;
                    x = lerp(x, P.grid[0], pb); y = lerp(y, P.grid[1], pb); z = lerp(z, 0, pe);
                    R = lerp(R, GR, pb); rx = lerp(rx, 0, pe); ry = lerp(ry, 0, pe); rz = lerp(rz, snapRz, pe);
                    col.lerp(P.cStrat, pe);
                    if (win > 0) {
                        // (phones have no focus blur, so the winner grows a little more there)
                        if (i === 0) { z += 1.1 * win; R *= 1 + (tall || coarse ? 0.22 : 0.1) * win; }
                        else { z -= (0.35 + 0.08 * P.ring) * win; col.multiplyScalar(1 - 0.55 * win); }
                    }
                    // craft: a turning wave from the centre; the inner seven flip into screens
                    const pw = easeInOut(seg(T, 5.3 + P.ring * 0.16, 6.05 + P.ring * 0.16));
                    ry += pw * (P.screen ? Math.PI : Math.PI * 2);
                    z += Math.sin(pw * Math.PI) * 0.9;
                    col.lerp(P.cCraft, pw);
                    if (P.screen) {
                        const scr = screens[i];
                        const flipped = pw > 0.5 && T < 7.6;
                        scr.visible = flipped;
                        if (flipped) {
                            scr.position.set(x, y, z + 0.02);
                            // a hexagon looks the same every 60°: drop whole turns so the work stays upright
                            scr.rotation.set(0, ry - Math.PI, rz - Math.round(rz / (Math.PI / 3)) * (Math.PI / 3));
                            scr.scale.setScalar(R * 0.86);
                            scr.material.opacity = 1;
                            show = false;
                        }
                    }
                } else { R = 0; }
                if (T > 7.5) R *= 1 - seg(T, 7.5, 7.6);
            } else {
                // the brand: rush in from behind the camera and build the head
                const pbld = easeOut(seg(T, 7.6 + P.buildDelay * 0.85, 8.55 + P.buildDelay * 0.85));
                const tp = P.target.p;
                x = lerp(P.from[0], tp[0], pbld); y = lerp(P.from[1], tp[1], pbld); z = lerp(P.from[2], 0, pbld);
                rx = lerp(P.fromRot[0], 0, pbld); ry = lerp(P.fromRot[1], 0, pbld); rz = lerp(P.fromRot[2], 0, pbld);
                R = P.target.R * Math.min(1, pbld * 3);
                col.copy(P.cCraft).lerp(P.cTarget, Math.min(1, pbld * 1.4));
                // melt together
                const pm = easeInOut(seg(T, 9.45, 9.85));
                R *= lerp(1, i < 8 ? 1.06 : 1.24, pm);
                th = lerp(1, 0.18, pm);
                for (const sc of screens) sc.visible = false;
                workLabel.visible = false;
            }
            // alive while held
            if (idle > 0 && R > 0) {
                rx += Math.sin(time * 0.6 + P.phase) * 0.07 * idle;
                ry += Math.cos(time * 0.5 + P.phase) * 0.12 * idle;
                z += Math.sin(time * 0.9 + P.phase * 2) * 0.1 * idle;
            }
            if (!show) R = 0;
            e.set(rx, ry, rz);
            q.setFromEuler(e);
            v.set(x, y, z - i * 0.0004);
            s3.set(R, R, R * th);
            m4.compose(v, q, s3);
            prisms.setMatrixAt(i, m4);
            prisms.setColorAt(i, col);
            { // its cast colour: offset away from the light, wider and fainter the further the cell floats
                const h = Math.max(0, z - CAUSTIC_Z);
                const fall = 1 / (1 + h * 0.9);
                v.set(x + cdx * h, y + cdy * h, CAUSTIC_Z);
                e.set(0, 0, rz);
                q.setFromEuler(e);
                const cr = R * (1 + h * 0.18) * Math.abs(Math.cos(ry)) * Math.abs(Math.cos(rx));
                s3.set(cr, cr, 1);
                m4.compose(v, q, s3);
                caustics.setMatrixAt(i, m4);
                col.multiplyScalar(fall);
                caustics.setColorAt(i, col);
            }
        }
        prisms.instanceMatrix.needsUpdate = true;
        prisms.instanceColor.needsUpdate = true;
        caustics.instanceMatrix.needsUpdate = true;
        caustics.instanceColor.needsUpdate = true;

        // the centre screen's caption chip, along its lower edge while the camera is in close
        const lo = seg(T, 6.05, 6.35) * (1 - seg(T, 6.8, 7.0));
        const s0 = screens[0];
        workLabel.visible = lo > 0.001 && s0.visible;
        if (workLabel.visible) {
            workLabel.position.set(s0.position.x, s0.position.y - s0.scale.x * 0.52, s0.position.z + 0.04);
            workLabel.rotation.set(0, s0.rotation.y, 0);
            workLabel.scale.setScalar(s0.scale.x * 1.65);
            workLabel.material.opacity = lo;
        }

        // glass -> flat logo colour (9.5-9.85), then the real logo sits exactly on top
        const pf = easeInOut(seg(T, 9.5, 9.85));
        flat.value = pf;
        // never exactly 0: crossing 0 makes three.js build a different shader mid-scroll (a freeze)
        glass.transmission = Math.max(0.001, TRANSMISSION * (1 - pf));
        glass.opacity = 1;
        prisms.visible = T < 10.0;
        caustics.visible = prisms.visible;
        caustics.material.uniforms.uI.value = 0.34 * seg(T, 0.4, 0.9) * (1 - pf);
        markMat.uniforms.uOpacity.value = seg(T, 9.8, 9.95);
        // the name assembles while the logo moves aside, complete by the time the card settles (11.0)
        wordMat.uniforms.uP.value = easeOut(seg(T, 10.3, 10.95));
        word.visible = T > 10.25;

        // rings
        for (const r of rings) {
            const p = seg(T, r.at, r.at + (r.at < 1 ? 1.3 : 0.6));
            const c = r.at < 1 ? [0, 0] : HEAD_C;
            r.m.visible = p > 0 && p < 1;
            r.m.position.set(c[0], c[1], 0);
            r.m.scale.setScalar(lerp(r.at < 1 ? 1.2 : 2, r.at < 1 ? 7 : 14, easeOut(p)));
            r.m.material.opacity = Math.pow(1 - p, 1.5) * 0.6;
        }

        // background light follows the step
        let a = BG[0];
        for (const b of BG) if (T >= b.t) a = b;
        const nb = BG[Math.min(BG.length - 1, BG.indexOf(a) + 1)];
        const pb = nb === a ? 0 : seg(T, nb.t - 0.5, nb.t + 0.3);
        bgA.copy(a.a).lerp(nb.a, pb); bgB.copy(a.b).lerp(nb.b, pb);
        const bu = backdrop.material.uniforms;
        bu.uA.value.copy(bgA); bu.uB.value.copy(bgB); bu.uI.value = lerp(a.i, nb.i, pb); bu.uTime.value = time; bu.uShift.value = T * 0.004;
        camera.getWorldDirection(fwd);
        backdrop.position.copy(camera.position).addScaledVector(fwd, 32);
        backdrop.quaternion.copy(camera.quaternion);
        { // the light pool sits behind the cells, as the camera sees them
            const pH = seg(T, 7.6, 8.4);
            poolP.set(MARK_C[0] * pH, MARK_C[1] * pH, 0);
            group.localToWorld(poolP);
            poolP.sub(camera.position).multiplyScalar(32 / Math.max(0.1, poolP.dot(fwd))).add(camera.position);
            backdrop.worldToLocal(poolP);
            bu.uPool.value.set(poolP.x / 70 + 0.5 + ptrS.x * 0.015, poolP.y / 40 + 0.5 + ptrS.y * 0.02);
            // (on portrait screens the cells are small on a tall frame: a smaller, softer pool,
            // or the light washes their colour out)
            bu.uPoolR.value = (tall ? 4 : 5) * k;
            bu.uPoolI.value = (0.28 + 0.12 * seg(T, 7.7, 9.0)) * seg(T, 0.3, 1.0) * (1 - seg(T, 10.0, 10.9)) * (tall ? 0.8 : 1);
        }
        const rise = seg(T, 7.7, 9.4) * (1 - seg(T, 10.1, 10.8)); // a sunrise rim light behind the head
        rimA.color.copy(bgA).lerp(WHITE, 0.45).lerp(SUNRISE, rise);
        rimA.intensity = 1.4 + 1.6 * rise;
        rimA.position.set(F.x + lerp(9, 3, rise), F.y + lerp(5, lerp(-7, 3, easeOut(seg(T, 7.7, 9.6))), rise), -7);
        rimB.color.copy(COOL_RIM);
        rimB.intensity = 1.3 * (1 - seg(T, 11.3, 11.8));

        // lens streaks flare when the thought lands and when the logo completes
        const flash = Math.sin(Math.PI * seg(T, 0.55, 1.0)) + Math.sin(Math.PI * seg(T, 9.75, 10.4));
        streak.uniforms.uStrength.value = 0.2 * flash;
        streak.enabled = flash > 0.01 && quality > 0; // costs nothing between flares

        // the title card: once it has settled, one slow light sweep across the finished logo
        // (by the clock, so it plays while the visitor rests here; again on the next arrival)
        if (T > 10.9) { if (restAt < 0) restAt = time; } else restAt = -1;
        const sw = lerp(-250, 1450, easeInOut(restAt < 0 ? 0 : clamp01((time - restAt - 0.35) / 1.9)));
        markMat.uniforms.uSweep.value = sw;
        wordMat.uniforms.uSweep.value = sw;

        // focus pulls: rack through the cloud, snap sharp as the honeycomb locks,
        // keep the screen sharp in the dive and the head sharp as cells rush past the lens
        const dist = camera.position.distanceTo(F);
        let ap = 0, fo = dist;
        const pc1 = seg(T, 2.7, 3.0) * (1 - seg(T, 4.2, 4.6));
        if (pc1 > 0) { ap = 0.0016 * pc1; fo = dist + lerp(-4, 2.5, easeInOut(seg(T, 2.9, 3.7))); }
        const pdv = seg(T, 6.85, 7.1) * (1 - seg(T, 7.45, 7.6));
        if (pdv > 0) { ap = Math.max(ap, 0.0022 * pdv); fo = dist; }
        const pbd = seg(T, 7.6, 7.8) * (1 - seg(T, 9.0, 9.4));
        if (pbd > 0) { ap = Math.max(ap, 0.0014 * pbd); fo = dist; }
        if (win > 0) {
            group.localToWorld(v.set(PLAN[0].grid[0], PLAN[0].grid[1], 1.1));
            ap = Math.max(ap, 0.0014 * win); fo = camera.position.distanceTo(v);
        }
        bokeh.enabled = ap > 1e-5 && quality > 1 && !coarse;
        bokeh.uniforms.focus.value = fo;
        bokeh.uniforms.aperture.value = ap;
        finish.uniforms.uTime.value = time;

        // holding still (no scroll, story settled): only the slow drift moves, so draw every
        // other frame and leave the graphics chip free for the rest of the page
        const settled = T === target && Math.abs(vel) < 5;
        skip = settled ? !skip : false;
        if (!skip) {
            const qy = timer && queries.length < 4 ? ctx.createQuery() : null;
            if (qy) ctx.beginQuery(timer.TIME_ELAPSED_EXT, qy);
            if (shadowEvery > 1) renderer.shadowMap.needsUpdate = shadowTick++ % shadowEvery === 0;
            composer.render();
            if (qy) { ctx.endQuery(timer.TIME_ELAPSED_EXT); queries.push(qy); }
        }
        onFrame?.(T);
    };

    resize();
    // Warm up: build every shader (including the focus blur used mid-story) and draw one
    // frame now, while the visitor is still in the hero, instead of freezing the first
    // time the story comes on screen.
    // The glass without the colour split (a lower quality step) is built here too and kept,
    // so stepping down later swaps shaders instantly instead of freezing.
    const glassLite = glass.clone();
    glassLite.dispersion = 0;
    glassLite.onBeforeCompile = glass.onBeforeCompile;
    const warm = () => {
        bokeh.enabled = true;
        streak.enabled = true;
        const extras = [...screens, workLabel];
        extras.forEach((m) => { m.visible = true; });
        const done = () => {
            try { composer.render(); } catch { /* first real frame will try again */ }
            bokeh.enabled = false;
            streak.enabled = false;
            extras.forEach((m) => { m.visible = false; });
        };
        if (!renderer.compileAsync) { done(); return; }
        prisms.material = glassLite;
        renderer.compileAsync(scene, camera)
            .catch(() => {})
            .then(() => { prisms.material = glass; return renderer.compileAsync(scene, camera); })
            .then(done, done);
    };
    (window.requestIdleCallback || ((fn) => setTimeout(fn, 200)))(warm, { timeout: 1500 });
    // re-measure whenever the canvas itself changes size, not only on window resizes
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);

    return {
        setTarget: (t, velocity = 0) => { target = Math.max(0, Math.min(T_END, t)); vel = velocity; },
        jump: (t) => { target = T = t; },
        debug: { glass, key, rimA, rimB, bloom, bokeh, streak, renderer, composer, stepDown, quality: () => quality, gpu: () => lastGpu },
        setActive: (on) => {
            wanted = on;
            if (calib) { if (on) endCalibration(); return; } // the visitor arrived: stop testing
            if (on && !active) graceUntil = Math.max(graceUntil, performance.now() + 500);
            active = on;
            if (on) wake();
        },
        calibrate,
        resize,
        dispose: () => {
            cancelAnimationFrame(raf);
            ro.disconnect();
            composer.dispose(); rt.dispose();
            catcher.geometry.dispose(); catcher.material.dispose();
            caustics.geometry.dispose(); caustics.material.dispose();
            window.removeEventListener('pointermove', onPointer);
            window.removeEventListener('deviceorientation', onOrient);
            prismGeo.dispose(); glass.dispose(); glassLite.dispose(); screenGeo.dispose(); ringGeo.dispose();
            screens.forEach((s) => { s.material.map?.dispose(); s.material.dispose(); });
            markTex.dispose(); wordTex.dispose(); markMat.dispose(); wordMat.dispose();
            workLabel.geometry.dispose(); workLabel.material.map?.dispose(); workLabel.material.dispose();
            backdrop.geometry.dispose(); backdrop.material.dispose();
            env.dispose(); pmrem.dispose();
            renderer.dispose();
        },
    };
}
