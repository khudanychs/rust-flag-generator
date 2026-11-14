use wasm_bindgen::prelude::*;

#[cfg(feature = "palette-probe")]
mod palette_probe;

#[cfg(feature = "palette-probe")]
pub use palette_probe::{probe_v3_boundary, probe_v3_palette, probe_v3_palettes};

// ============================================================
// Xorshift32 PRNG
// ============================================================
struct Rng {
    state: u32,
}

impl Rng {
    fn from_seed_f32(seed: f32) -> Self {
        let bits = seed.to_bits().wrapping_add(0x9E37_79B9);
        let mut x = bits;
        x ^= x >> 16;
        x = x.wrapping_mul(0x7feb_352d);
        x ^= x >> 15;
        x = x.wrapping_mul(0x846c_a68b);
        x ^= x >> 16;
        Self {
            state: if x == 0 { 0xDEAD_BEEF } else { x },
        }
    }

    #[inline]
    fn next_u32(&mut self) -> u32 {
        let mut x = self.state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.state = x;
        x
    }

    #[inline]
    fn next_f32(&mut self) -> f32 {
        (self.next_u32() as f32) / (u32::MAX as f32)
    }

    #[inline]
    fn range(&mut self, n: u32) -> u32 {
        self.next_u32() % n
    }
}

// ============================================================
// Palette — Rule of Tincture
// ============================================================
type Rgb = [u8; 3];

const METALS: &[Rgb] = &[
    [255, 255, 255],
    [255, 215, 0],
    [255, 153, 51],
];

const COLORS: &[Rgb] = &[
    [0, 40, 104],
    [191, 10, 48],
    [34, 139, 34],
    [12, 12, 12],
    [0, 35, 149],
    [206, 17, 38],
    [0, 153, 0],
    [65, 137, 221],
    [128, 0, 32],
];

#[inline]
fn color_dist_sq(a: Rgb, b: Rgb) -> f32 {
    let dr = a[0] as f32 - b[0] as f32;
    let dg = a[1] as f32 - b[1] as f32;
    let db = a[2] as f32 - b[2] as f32;
    dr * dr + dg * dg + db * db
}

fn pick_tincture(rng: &mut Rng, count: usize) -> Vec<Rgb> {
    let mut out: Vec<Rgb> = Vec::with_capacity(count);
    let start_metal = rng.range(2) == 0;
    let first = if start_metal {
        METALS[rng.range(METALS.len() as u32) as usize]
    } else {
        COLORS[rng.range(COLORS.len() as u32) as usize]
    };
    out.push(first);
    let mut is_metal = start_metal;
    for _ in 1..count {
        is_metal = !is_metal;
        let pool: &[Rgb] = if is_metal { METALS } else { COLORS };
        let prev = *out.last().unwrap();
        let threshold = 160.0 * 160.0;
        let mut best = pool[rng.range(pool.len() as u32) as usize];
        for _ in 0..16 {
            let c = pool[rng.range(pool.len() as u32) as usize];
            if color_dist_sq(c, prev) > threshold {
                best = c;
                break;
            }
        }
        out.push(best);
    }
    out
}

// ============================================================
// Layout taxonomy with randomized internal parameters
// ============================================================
#[derive(Clone)]
enum Layout {
    HorizontalStripes { bands: u32, wide_middle: bool },
    VerticalStripes { wide_middle: bool },
    NordicCross { thickness_frac: f32 },
    Canton,
    RisingSun { rays: u32, cx_frac: f32, cy_frac: f32 },
    NordicStar { thickness_frac: f32, star_scale: f32 },
    Chevron,
}

fn pick_layout(rng: &mut Rng) -> Layout {
    match rng.range(7) {
        0 => Layout::HorizontalStripes {
            bands: if rng.range(2) == 0 { 2 } else { 3 },
            wide_middle: rng.range(3) == 0, // 1-in-3 chance of wide middle
        },
        1 => Layout::VerticalStripes {
            wide_middle: rng.range(3) == 0,
        },
        2 => Layout::NordicCross {
            thickness_frac: 0.10 + rng.next_f32() * 0.08, // 10–18% of min dim
        },
        3 => Layout::Canton,
        4 => {
            // Rising sun: 6–24 rays, origin anywhere in the flag
            let origins: [(f32, f32); 5] = [
                (0.5, 0.5),
                (0.0, 1.0),
                (0.0, 0.5),
                (0.5, 1.0),
                (0.25, 0.75),
            ];
            let o = origins[rng.range(origins.len() as u32) as usize];
            Layout::RisingSun {
                rays: rng.range(19) + 6,
                cx_frac: o.0,
                cy_frac: o.1,
            }
        }
        5 => Layout::NordicStar {
            thickness_frac: 0.10 + rng.next_f32() * 0.08,
            star_scale: 0.08 + rng.next_f32() * 0.10, // 8–18% of min dim
        },
        _ => Layout::Chevron,
    }
}

fn colors_needed(layout: &Layout) -> usize {
    match layout {
        Layout::HorizontalStripes { bands, .. } => *bands as usize,
        Layout::VerticalStripes { .. } => 3,
        Layout::NordicCross { .. } | Layout::Canton | Layout::Chevron => 2,
        Layout::RisingSun { .. } => 2,
        Layout::NordicStar { .. } => 3,
    }
}

fn build_flag_spec(seed: f32) -> (Layout, Vec<Rgb>) {
    let mut rng = Rng::from_seed_f32(seed);
    let layout = pick_layout(&mut rng);
    let palette = pick_tincture(&mut rng, colors_needed(&layout));
    (layout, palette)
}

// ============================================================
// Fabric shading & post-processing filters
// ============================================================
const DEFAULT_FABRIC_SEED: u32 = 0x5A17_F1A6;

// 16 unit vectors around the circle for C2-smooth 2D gradient noise without runtime trig.
const GRAD_LUT: [(f32, f32); 16] = [
    (1.0, 0.0),
    (0.923_879_5, 0.382_683_43),
    (0.707_106_77, 0.707_106_77),
    (0.382_683_43, 0.923_879_5),
    (0.0, 1.0),
    (-0.382_683_43, 0.923_879_5),
    (-0.707_106_77, 0.707_106_77),
    (-0.923_879_5, 0.382_683_43),
    (-1.0, 0.0),
    (-0.923_879_5, -0.382_683_43),
    (-0.707_106_77, -0.707_106_77),
    (-0.382_683_43, -0.923_879_5),
    (0.0, -1.0),
    (0.382_683_43, -0.923_879_5),
    (0.707_106_77, -0.707_106_77),
    (0.923_879_5, -0.382_683_43),
];

struct FabricRng {
    state: u32,
}

impl FabricRng {
    fn new(seed: u32) -> Self {
        Self {
            state: seed ^ 0x9E37_79B9,
        }
    }

    #[inline]
    fn next_u32(&mut self) -> u32 {
        self.state = self.state.wrapping_add(0x9E37_79B9);
        let mut z = self.state;
        z = (z ^ (z >> 16)).wrapping_mul(0x85EB_CA6B);
        z = (z ^ (z >> 13)).wrapping_mul(0xC2B2_AE35);
        z ^ (z >> 16)
    }

    #[inline]
    fn next_f32(&mut self) -> f32 {
        ((self.next_u32() >> 8) as f32) * (1.0 / 16_777_216.0)
    }

    #[inline]
    fn range(&mut self, min: f32, max: f32) -> f32 {
        min + (max - min) * self.next_f32()
    }
}

#[inline]
fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[inline]
fn hash_lattice(ix: i32, iy: i32, seed: u32) -> usize {
    let mut h = (ix as u32).wrapping_mul(0x27D4_EB2D)
        ^ (iy as u32).wrapping_mul(0x85EB_CA77)
        ^ seed;
    h ^= h >> 15;
    h = h.wrapping_mul(0x9E37_79B1);
    ((h >> 28) & 15) as usize
}

/// Precomputed row-invariant state for 2D quintic gradient noise.
#[derive(Clone, Copy)]
struct NoiseRow {
    iy: i32,
    ty: f32,
    sy: f32,
    dsy: f32,
}

impl NoiseRow {
    #[inline]
    fn new(y: f32) -> Self {
        let yi = y.floor();
        let iy = yi as i32;
        let ty = y - yi;
        let sy = ty * ty * ty * (ty * (ty * 6.0 - 15.0) + 10.0);
        let dsy = 30.0 * ty * ty * (ty - 1.0) * (ty - 1.0);
        Self { iy, ty, sy, dsy }
    }
}

/// Evaluates 2D quintic-interpolated gradient noise and its exact analytical partial derivatives
/// using precomputed row-invariant Y terms.
#[inline]
fn grad_noise2_row(x: f32, row: NoiseRow, seed: u32) -> (f32, f32, f32) {
    let xi = x.floor();
    let ix = xi as i32;
    let tx = x - xi;
    let ty = row.ty;

    let sx = tx * tx * tx * (tx * (tx * 6.0 - 15.0) + 10.0);
    let dsx = 30.0 * tx * tx * (tx - 1.0) * (tx - 1.0);
    let sy = row.sy;
    let dsy = row.dsy;

    let g00 = GRAD_LUT[hash_lattice(ix, row.iy, seed)];
    let g10 = GRAD_LUT[hash_lattice(ix + 1, row.iy, seed)];
    let g01 = GRAD_LUT[hash_lattice(ix, row.iy + 1, seed)];
    let g11 = GRAD_LUT[hash_lattice(ix + 1, row.iy + 1, seed)];

    let d00 = g00.0 * tx + g00.1 * ty;
    let d10 = g10.0 * (tx - 1.0) + g10.1 * ty;
    let d01 = g01.0 * tx + g01.1 * (ty - 1.0);
    let d11 = g11.0 * (tx - 1.0) + g11.1 * (ty - 1.0);

    let b = d10 - d00;
    let c = d01 - d00;
    let d = d00 - d10 - d01 + d11;
    let val = d00 + b * sx + c * sy + d * sx * sy;

    let db_dx = g10.0 - g00.0;
    let dc_dx = g01.0 - g00.0;
    let dd_dx = g00.0 - g10.0 - g01.0 + g11.0;
    let dval_dx =
        g00.0 + db_dx * sx + dc_dx * sy + dd_dx * sx * sy + (b + d * sy) * dsx;

    let db_dy = g10.1 - g00.1;
    let dc_dy = g01.1 - g00.1;
    let dd_dy = g00.1 - g10.1 - g01.1 + g11.1;
    let dval_dy =
        g00.1 + db_dy * sx + dc_dy * sy + dd_dy * sx * sy + (c + d * sx) * dsy;

    (val, dval_dx, dval_dy)
}

#[cfg(test)]
#[inline]
fn grad_noise2_deriv(x: f32, y: f32, seed: u32) -> (f32, f32, f32) {
    grad_noise2_row(x, NoiseRow::new(y), seed)
}

#[derive(Clone, Copy)]
struct FoldWave {
    ku: f32,
    kv: f32,
    phase: f32,
    amp: f32,
    skew: f32,
    skew_cos: f32,
    skew_sin: f32,
    env_mix: f32,
}

impl FoldWave {
    fn from_rng(
        rng: &mut FabricRng,
        angle: f32,
        freq: f32,
        amp: f32,
        max_skew: f32,
        env_mix: f32,
    ) -> Self {
        let (sa, ca) = angle.sin_cos();
        let skew_phi = rng.range(0.0, std::f32::consts::TAU);
        let (skew_sin, skew_cos) = skew_phi.sin_cos();
        Self {
            ku: freq * ca,
            kv: freq * sa,
            phase: rng.range(0.0, std::f32::consts::TAU),
            amp,
            skew: rng.range(-max_skew, max_skew),
            skew_cos,
            skew_sin,
            env_mix,
        }
    }

    #[inline]
    fn eval_grad(
        &self,
        uw: f32,
        vw: f32,
        duw_du: f32,
        duw_dv: f32,
        dvw_du: f32,
        dvw_dv: f32,
        env_n: f32,
        denv_du: f32,
        denv_dv: f32,
    ) -> (f32, f32) {
        let theta = self.ku * uw + self.kv * vw + self.phase;
        let (s1, c1) = theta.sin_cos();
        let s2 = 2.0 * s1 * c1;
        let c2 = c1 * c1 - s1 * s1;

        // Asymmetric fold waveform: sin(theta) + skew * sin(2*theta + phi)
        let f = s1 + self.skew * (s2 * self.skew_cos + c2 * self.skew_sin);
        let df = c1 + 2.0 * self.skew * (c2 * self.skew_cos - s2 * self.skew_sin);

        let dtheta_du = self.ku * duw_du + self.kv * dvw_du;
        let dtheta_dv = self.ku * duw_dv + self.kv * dvw_dv;

        let env = (1.0 - self.env_mix * 0.5) + self.env_mix * env_n;
        let denv_u = self.env_mix * denv_du;
        let denv_v = self.env_mix * denv_dv;

        (
            self.amp * (denv_u * f + env * df * dtheta_du),
            self.amp * (denv_v * f + env * df * dtheta_dv),
        )
    }
}

struct FabricField {
    warp_scale_1: f32,
    warp_off_1: (f32, f32),
    warp_seed_1: u32,
    warp_amp_u: f32,
    warp_scale_2: f32,
    warp_off_2: (f32, f32),
    warp_seed_2: u32,
    warp_amp_v: f32,
    main_waves: [FoldWave; 3],
    detail_wave: FoldWave,
    detail_active: bool,
    inv_scale_x: f32,
    inv_scale_y: f32,
    lx: f32,
    ly: f32,
    lz: f32,
    hx: f32,
    hy: f32,
    hz: f32,
    spec_thresh: f32,
    inv_spec_span: f32,
}

impl FabricField {
    fn new(seed: u32, width: u32, height: u32) -> Self {
        let mut rng = FabricRng::new(seed);

        let warp_scale_1 = rng.range(2.1, 3.3);
        let warp_off_1 = (rng.range(-50.0, 50.0), rng.range(-50.0, 50.0));
        let warp_seed_1 = rng.next_u32();
        let warp_amp_u = rng.range(0.065, 0.11);

        let warp_scale_2 = rng.range(3.2, 4.8);
        let warp_off_2 = (rng.range(-50.0, 50.0), rng.range(-50.0, 50.0));
        let warp_seed_2 = rng.next_u32();
        let warp_amp_v = rng.range(0.055, 0.095);

        let base_angle = rng.range(-0.62, 0.62);
        let dir1 = if rng.next_u32() & 1 == 0 { 1.0 } else { -1.0 };
        let dir2 = -dir1;

        let mut wave = |angle_min: f32,
                        angle_max: f32,
                        freq_min: f32,
                        freq_max: f32,
                        amp_min: f32,
                        amp_max: f32,
                        max_skew: f32,
                        env_mix: f32| {
            let angle = rng.range(angle_min, angle_max);
            let freq = rng.range(freq_min, freq_max);
            let amp = rng.range(amp_min, amp_max);
            FoldWave::from_rng(&mut rng, angle, freq, amp, max_skew, env_mix)
        };

        let main_waves = [
            // Broad primary billow
            wave(base_angle, base_angle, 7.2, 11.2, 0.44, 0.54, 0.22, 0.35),
            // Medium curved folds at offset angle
            wave(
                base_angle + dir1 * 0.30,
                base_angle + dir1 * 0.92,
                15.0,
                24.0,
                0.26,
                0.35,
                0.20,
                0.60,
            ),
            // Broad cross-drape / sag across the flag
            wave(
                base_angle + dir2 * 0.85,
                base_angle + dir2 * 1.75,
                5.0,
                9.0,
                0.24,
                0.34,
                0.15,
                0.35,
            ),
        ];

        // Fine creases attenuated smoothly on small rasters to prevent moiré.
        // Amplitude is inversely scaled by frequency so subtle slope detail stays
        // ~10% of main folds and never overshadows the primary drape.
        let mut detail_wave = wave(
            base_angle + dir2 * 0.25,
            base_angle + dir2 * 0.80,
            48.0,
            70.0,
            0.013,
            0.013,
            0.10,
            0.70,
        );

        let wf = width as f32;
        let hf = height as f32;
        // Account for worst-case local warp compression (~1.35x frequency)
        let d_phase_px =
            ((detail_wave.ku / wf).powi(2) + (detail_wave.kv / hf).powi(2)).sqrt() * 1.35;
        let detail_weight = smoothstep(0.40, 0.11, d_phase_px);
        detail_wave.amp *= detail_weight;
        let detail_active = detail_wave.amp > 1e-4;

        // Convert normalized [0,1] derivatives to geometric-mean aspect-balanced slopes
        // so preview sizes and 4K PNG presets of the same aspect ratio share identical normals,
        // while extreme aspect ratios (1:4 / 4:1) avoid over-steep slopes.
        let aspect = wf / hf;
        let sqrt_aspect = aspect.sqrt();
        let slope_strength = 0.032;
        let inv_scale_x = slope_strength / sqrt_aspect;
        let inv_scale_y = slope_strength * sqrt_aspect;

        // Upper-left-front directional light with subtle per-seed variation
        let lx_raw = -0.44 + rng.range(-0.06, 0.06);
        let ly_raw = -0.52 + rng.range(-0.06, 0.06);
        let lz_raw = 0.73;
        let l_inv = 1.0 / (lx_raw * lx_raw + ly_raw * ly_raw + lz_raw * lz_raw).sqrt();
        let lx = lx_raw * l_inv;
        let ly = ly_raw * l_inv;
        let lz = lz_raw * l_inv;

        // Blinn-Phong half-vector for view V = (0, 0, 1)
        let hx_raw = lx;
        let hy_raw = ly;
        let hz_raw = lz + 1.0;
        let h_inv = 1.0 / (hx_raw * hx_raw + hy_raw * hy_raw + hz_raw * hz_raw).sqrt();
        let hx = hx_raw * h_inv;
        let hy = hy_raw * h_inv;
        let hz = hz_raw * h_inv;

        // Specular starts just above the flat-surface N·H so flat cloth stays matte
        let spec_thresh = hz + (1.0 - hz) * 0.10;
        let inv_spec_span = 1.0 / (1.0 - spec_thresh).max(1e-4);

        Self {
            warp_scale_1,
            warp_off_1,
            warp_seed_1,
            warp_amp_u,
            warp_scale_2,
            warp_off_2,
            warp_seed_2,
            warp_amp_v,
            main_waves,
            detail_wave,
            detail_active,
            inv_scale_x,
            inv_scale_y,
            lx,
            ly,
            lz,
            hx,
            hy,
            hz,
            spec_thresh,
            inv_spec_span,
        }
    }

    /// Precomputes row-invariant noise state for a normalized `v` coordinate.
    #[inline]
    fn row_state(&self, v: f32) -> (NoiseRow, NoiseRow) {
        (
            NoiseRow::new(v * self.warp_scale_1 + self.warp_off_1.1),
            NoiseRow::new(v * self.warp_scale_2 + self.warp_off_2.1),
        )
    }

    /// Evaluates directional diffuse multiplier and soft specular highlight at normalized `(u, v)`.
    #[inline]
    fn shade_at_row(&self, u: f32, v: f32, rows: (NoiseRow, NoiseRow)) -> (f32, f32) {
        let (n1, dn1_dx, dn1_dy) = grad_noise2_row(
            u * self.warp_scale_1 + self.warp_off_1.0,
            rows.0,
            self.warp_seed_1,
        );
        let dn1_du = dn1_dx * self.warp_scale_1;
        let dn1_dv = dn1_dy * self.warp_scale_1;

        let (n2, dn2_dx, dn2_dy) = grad_noise2_row(
            u * self.warp_scale_2 + self.warp_off_2.0,
            rows.1,
            self.warp_seed_2,
        );
        let dn2_du = dn2_dx * self.warp_scale_2;
        let dn2_dv = dn2_dy * self.warp_scale_2;

        let uw = u + self.warp_amp_u * n1;
        let vw = v + self.warp_amp_v * n2;
        let duw_du = 1.0 + self.warp_amp_u * dn1_du;
        let duw_dv = self.warp_amp_u * dn1_dv;
        let dvw_du = self.warp_amp_v * dn2_du;
        let dvw_dv = 1.0 + self.warp_amp_v * dn2_dv;

        // Smooth spatial envelopes derived from the two noise fields (strictly inside (0, 1))
        let env_a = 0.5 + 0.65 * n1;
        let denv_a_du = 0.65 * dn1_du;
        let denv_a_dv = 0.65 * dn1_dv;
        let env_b = 0.5 + 0.65 * n2;
        let denv_b_du = 0.65 * dn2_du;
        let denv_b_dv = 0.65 * dn2_dv;

        let (g0u, g0v) = self.main_waves[0].eval_grad(
            uw, vw, duw_du, duw_dv, dvw_du, dvw_dv, env_a, denv_a_du, denv_a_dv,
        );
        let (g1u, g1v) = self.main_waves[1].eval_grad(
            uw, vw, duw_du, duw_dv, dvw_du, dvw_dv, env_b, denv_b_du, denv_b_dv,
        );
        let (g2u, g2v) = self.main_waves[2].eval_grad(
            uw, vw, duw_du, duw_dv, dvw_du, dvw_dv, env_a, denv_a_du, denv_a_dv,
        );

        let mut gu = g0u + g1u + g2u;
        let mut gv = g0v + g1v + g2v;

        if self.detail_active {
            let (du, dv) = self.detail_wave.eval_grad(
                uw, vw, duw_du, duw_dv, dvw_du, dvw_dv, env_b, denv_b_du, denv_b_dv,
            );
            gu += du;
            gv += dv;
        }

        let gx = gu * self.inv_scale_x;
        let gy = gv * self.inv_scale_y;
        let inv_len = 1.0 / (gx * gx + gy * gy + 1.0).sqrt();
        let nx = -gx * inv_len;
        let ny = -gy * inv_len;
        let nz = inv_len;

        let ndotl = (nx * self.lx + ny * self.ly + nz * self.lz).max(0.0);
        let rel_diff = ndotl / self.lz;
        let raw_diff = 0.60 + 0.36 * rel_diff;
        let diff = if raw_diff <= 0.98 {
            raw_diff
        } else {
            let over = raw_diff - 0.98;
            0.98 + 0.05 * (over / (0.05 + over))
        };

        let ndoth = (nx * self.hx + ny * self.hy + nz * self.hz).max(0.0);
        let spec_t = ((ndoth - self.spec_thresh) * self.inv_spec_span).clamp(0.0, 1.0);
        let spec = spec_t * spec_t * (3.0 - 2.0 * spec_t) * spec_t * 0.085;

        (diff, spec)
    }
}

#[inline]
fn shade_channel(ch: u8, diff: f32, spec: f32) -> u8 {
    let lit = (ch as f32) * diff;
    // Soft highlight shoulder prevents flat 255 blowout on light/white areas
    let base = if lit <= 228.0 {
        lit
    } else {
        let over = lit - 228.0;
        228.0 + 27.0 * (over / (27.0 + 0.35 * over))
    };
    // Screen-blended specular adds subtle sheen on darks without clipping whites
    let out = base + spec * (255.0 - base);
    out.round().clamp(0.0, 255.0) as u8
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FilterKind {
    None,
    Grayscale,
    Invert,
    Vignette,
}

fn parse_filter(filter: &str) -> Result<FilterKind, String> {
    match filter {
        "none" => Ok(FilterKind::None),
        "grayscale" => Ok(FilterKind::Grayscale),
        "invert" => Ok(FilterKind::Invert),
        "vignette" => Ok(FilterKind::Vignette),
        _ => Err(format!("Unsupported filter: {filter}")),
    }
}

fn apply_flag_effects_impl(
    mut pixels: Vec<u8>,
    width: u32,
    height: u32,
    fabric: bool,
    filter: &str,
    fabric_seed: Option<u32>,
) -> Result<Vec<u8>, String> {
    if width == 0 || height == 0 {
        return Err("Image dimensions must be non-zero".to_string());
    }

    let expected_len = (width as usize)
        .checked_mul(height as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "Image dimensions overflow buffer size".to_string())?;

    if pixels.len() != expected_len {
        return Err(format!(
            "Expected {expected_len} bytes for {width}x{height} RGBA buffer, got {}",
            pixels.len()
        ));
    }

    let filter_kind = parse_filter(filter)?;

    if fabric {
        let seed = fabric_seed.unwrap_or(DEFAULT_FABRIC_SEED);
        let field = FabricField::new(seed, width, height);
        let inv_w = 1.0 / (width as f32);
        let inv_h = 1.0 / (height as f32);
        let row_bytes = (width as usize) * 4;

        for (y, row) in pixels.chunks_exact_mut(row_bytes).enumerate() {
            let v = (y as f32 + 0.5) * inv_h;
            let rows = field.row_state(v);
            for (x, px) in row.chunks_exact_mut(4).enumerate() {
                let u = (x as f32 + 0.5) * inv_w;
                let (diff, spec) = field.shade_at_row(u, v, rows);
                px[0] = shade_channel(px[0], diff, spec);
                px[1] = shade_channel(px[1], diff, spec);
                px[2] = shade_channel(px[2], diff, spec);
            }
        }
    }

    match filter_kind {
        FilterKind::None => {}
        FilterKind::Grayscale => {
            for px in pixels.chunks_exact_mut(4) {
                let lum = (px[0] as f32 * 0.299 + px[1] as f32 * 0.587 + px[2] as f32 * 0.114)
                    .round()
                    .clamp(0.0, 255.0) as u8;
                px[0] = lum;
                px[1] = lum;
                px[2] = lum;
            }
        }
        FilterKind::Invert => {
            for px in pixels.chunks_exact_mut(4) {
                px[0] = 255 - px[0];
                px[1] = 255 - px[1];
                px[2] = 255 - px[2];
            }
        }
        FilterKind::Vignette => {
            let cx = width as f32 * 0.5;
            let cy = height as f32 * 0.5;
            let inv_cx = 1.0 / cx;
            let inv_cy = 1.0 / cy;
            let row_bytes = (width as usize) * 4;
            for (y, row) in pixels.chunks_exact_mut(row_bytes).enumerate() {
                let ny = ((y as f32 + 0.5) - cy) * inv_cy;
                let ny_sq = ny * ny;
                for (x, px) in row.chunks_exact_mut(4).enumerate() {
                    let nx = ((x as f32 + 0.5) - cx) * inv_cx;
                    // Normalized elliptical distance matches Euclidean on square buffers
                    // and stays symmetric along both axes on rectangular buffers.
                    let d_sq = (nx * nx + ny_sq) * 0.5;
                    let f = (1.0 - d_sq * 1.2).max(0.0);
                    px[0] = (px[0] as f32 * f).round().clamp(0.0, 255.0) as u8;
                    px[1] = (px[1] as f32 * f).round().clamp(0.0, 255.0) as u8;
                    px[2] = (px[2] as f32 * f).round().clamp(0.0, 255.0) as u8;
                }
            }
        }
    }

    Ok(pixels)
}

// ============================================================
// Public WASM API
// ============================================================

/// JSON layout descriptor for legacy seeds; geometry rendering is handled by TypeScript.
#[wasm_bindgen]
pub fn describe_layout(seed: f32) -> String {
    let (layout, palette) = build_flag_spec(seed);

    let colors_json = palette
        .iter()
        .map(|c| format!("\"#{:02x}{:02x}{:02x}\"", c[0], c[1], c[2]))
        .collect::<Vec<_>>()
        .join(",");

    match layout {
        Layout::HorizontalStripes { bands, wide_middle } => format!(
            "{{\"type\":\"horizontal_stripes\",\"bands\":{},\"wideMiddle\":{},\"colors\":[{}]}}",
            bands, wide_middle, colors_json
        ),
        Layout::VerticalStripes { wide_middle } => format!(
            "{{\"type\":\"vertical_stripes\",\"bands\":3,\"wideMiddle\":{},\"colors\":[{}]}}",
            wide_middle, colors_json
        ),
        Layout::NordicCross { thickness_frac } => format!(
            "{{\"type\":\"nordic_cross\",\"thicknessFrac\":{:.4},\"colors\":[{}]}}",
            thickness_frac, colors_json
        ),
        Layout::Canton => format!("{{\"type\":\"canton\",\"colors\":[{}]}}", colors_json),
        Layout::RisingSun {
            rays,
            cx_frac,
            cy_frac,
        } => format!(
            "{{\"type\":\"rising_sun\",\"rays\":{},\"cxFrac\":{:.4},\"cyFrac\":{:.4},\"colors\":[{}]}}",
            rays, cx_frac, cy_frac, colors_json
        ),
        Layout::NordicStar {
            thickness_frac,
            star_scale,
        } => format!(
            "{{\"type\":\"nordic_star\",\"thicknessFrac\":{:.4},\"starScale\":{:.4},\"colors\":[{}]}}",
            thickness_frac, star_scale, colors_json
        ),
        Layout::Chevron => format!("{{\"type\":\"chevron\",\"colors\":[{}]}}", colors_json),
    }
}

/// Applies optional fabric shading and a post-processing filter to an RGBA pixel buffer.
#[wasm_bindgen]
pub fn apply_flag_effects(
    pixels: Vec<u8>,
    width: u32,
    height: u32,
    fabric: bool,
    filter: String,
    fabric_seed: Option<u32>,
) -> Result<Vec<u8>, JsError> {
    apply_flag_effects_impl(pixels, width, height, fabric, &filter, fabric_seed)
        .map_err(|msg| JsError::new(&msg))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid_rgba(width: u32, height: u32, rgba: [u8; 4]) -> Vec<u8> {
        let count = (width as usize) * (height as usize);
        let mut out = Vec::with_capacity(count * 4);
        for _ in 0..count {
            out.extend_from_slice(&rgba);
        }
        out
    }

    #[test]
    fn rejects_zero_dimensions() {
        assert!(apply_flag_effects_impl(vec![], 0, 10, false, "none", None).is_err());
        assert!(apply_flag_effects_impl(vec![], 10, 0, false, "none", None).is_err());
        assert!(apply_flag_effects_impl(vec![], 0, 0, false, "none", None).is_err());
    }

    #[test]
    fn rejects_overflowing_dimensions() {
        let err = apply_flag_effects_impl(vec![0; 4], u32::MAX, u32::MAX, false, "none", None)
            .expect_err("overflowing dimensions must fail");
        assert!(err.contains("overflow"));
    }

    #[test]
    fn rejects_mismatched_buffer_length() {
        let too_short = vec![255; 12];
        let err = apply_flag_effects_impl(too_short, 2, 2, false, "none", None)
            .expect_err("short buffer must fail");
        assert!(err.contains("Expected 16 bytes"));

        let too_long = vec![255; 20];
        assert!(apply_flag_effects_impl(too_long, 2, 2, false, "none", None).is_err());
    }

    #[test]
    fn rejects_unknown_filter_before_processing() {
        let buf = solid_rgba(2, 2, [100, 150, 200, 255]);
        let err = apply_flag_effects_impl(buf, 2, 2, true, "sepia", Some(7))
            .expect_err("unknown filter must fail");
        assert!(err.contains("Unsupported filter"));
    }

    #[test]
    fn no_effect_passthrough_matches_input_exactly() {
        let w = 13u32;
        let h = 9u32;
        let mut input = Vec::with_capacity((w * h * 4) as usize);
        for i in 0..(w * h) {
            input.extend_from_slice(&[
                ((i * 17) % 256) as u8,
                ((i * 53 + 11) % 256) as u8,
                ((i * 97 + 29) % 256) as u8,
                ((i * 37) % 256) as u8,
            ]);
        }

        for seed in [None, Some(0), Some(42), Some(u32::MAX)] {
            let out = apply_flag_effects_impl(input.clone(), w, h, false, "none", seed)
                .expect("passthrough must succeed");
            assert_eq!(out, input, "passthrough altered pixels for seed={seed:?}");
        }
    }

    #[test]
    fn fabric_shading_is_deterministic_for_same_seed_and_default() {
        let w = 48u32;
        let h = 32u32;
        let input = solid_rgba(w, h, [160, 110, 70, 255]);

        let default_a = apply_flag_effects_impl(input.clone(), w, h, true, "none", None).unwrap();
        let default_b = apply_flag_effects_impl(input.clone(), w, h, true, "none", None).unwrap();
        let explicit_default =
            apply_flag_effects_impl(input.clone(), w, h, true, "none", Some(DEFAULT_FABRIC_SEED))
                .unwrap();

        assert_eq!(default_a, default_b);
        assert_eq!(default_a, explicit_default);

        for seed in [0_u32, 1, 2, 123_456, u32::MAX] {
            let run1 =
                apply_flag_effects_impl(input.clone(), w, h, true, "none", Some(seed)).unwrap();
            let run2 =
                apply_flag_effects_impl(input.clone(), w, h, true, "none", Some(seed)).unwrap();
            assert_eq!(run1, run2, "non-deterministic output for seed={seed}");
        }
    }

    #[test]
    fn different_fabric_seeds_produce_different_outputs() {
        let w = 64u32;
        let h = 48u32;
        let input = solid_rgba(w, h, [180, 140, 100, 255]);
        let seeds = [0_u32, 1, 2, 42, 999_999, u32::MAX];
        let outputs: Vec<Vec<u8>> = seeds
            .iter()
            .map(|&s| apply_flag_effects_impl(input.clone(), w, h, true, "none", Some(s)).unwrap())
            .collect();

        for i in 0..outputs.len() {
            for j in (i + 1)..outputs.len() {
                assert_ne!(
                    outputs[i], outputs[j],
                    "seeds {} and {} produced identical fabric output",
                    seeds[i], seeds[j]
                );
            }
        }
    }

    #[test]
    fn grad_noise2_deriv_matches_finite_differences() {
        let eps = 1e-3_f32;
        for seed in [0_u32, 42, 0xCAFE_BABE] {
            for iy in 0..5 {
                for ix in 0..5 {
                    let x = -1.7 + ix as f32 * 0.93;
                    let y = -1.3 + iy as f32 * 0.87;
                    let (_, dx, dy) = grad_noise2_deriv(x, y, seed);
                    let (vx_p, _, _) = grad_noise2_deriv(x + eps, y, seed);
                    let (vx_m, _, _) = grad_noise2_deriv(x - eps, y, seed);
                    let (vy_p, _, _) = grad_noise2_deriv(x, y + eps, seed);
                    let (vy_m, _, _) = grad_noise2_deriv(x, y - eps, seed);
                    let num_dx = (vx_p - vx_m) / (2.0 * eps);
                    let num_dy = (vy_p - vy_m) / (2.0 * eps);
                    assert!(
                        (dx - num_dx).abs() < 2e-3,
                        "dx mismatch at ({x},{y}): analytical={dx}, numeric={num_dx}"
                    );
                    assert!(
                        (dy - num_dy).abs() < 2e-3,
                        "dy mismatch at ({x},{y}): analytical={dy}, numeric={num_dy}"
                    );
                }
            }
        }
    }

    #[test]
    fn lighting_preserves_white_black_and_motif_contrast_without_blowout() {
        let w = 96u32;
        let h = 64u32;

        // Pure white: should show fold shading across [175..254] without clipping most pixels to 255.
        let white_in = solid_rgba(w, h, [255, 255, 255, 255]);
        let white_out =
            apply_flag_effects_impl(white_in, w, h, true, "none", Some(12345)).unwrap();
        let white_vals: Vec<u8> = white_out.chunks_exact(4).map(|p| p[0]).collect();
        let white_min = *white_vals.iter().min().unwrap();
        let white_max = *white_vals.iter().max().unwrap();
        let clipped_255 = white_vals.iter().filter(|&&v| v == 255).count();
        assert!(
            white_max - white_min >= 20,
            "white folds too flat: min={white_min}, max={white_max}"
        );
        assert!(
            clipped_255 < white_vals.len() / 10,
            "too many white pixels blown out to 255: {clipped_255}/{}",
            white_vals.len()
        );

        // Pure black: shadows stay near 0 while subtle crest sheen stays dark (not washed out).
        let black_in = solid_rgba(w, h, [0, 0, 0, 255]);
        let black_out =
            apply_flag_effects_impl(black_in, w, h, true, "none", Some(12345)).unwrap();
        let black_vals: Vec<u8> = black_out.chunks_exact(4).map(|p| p[0]).collect();
        let black_min = *black_vals.iter().min().unwrap();
        let black_max = *black_vals.iter().max().unwrap();
        assert!(black_min <= 4, "black shadows lifted too much: min={black_min}");
        assert!(
            black_max <= 40,
            "black highlights washed out too bright: max={black_max}"
        );

        // Two-tone motif edge: contrast between dark navy and gold remains strong everywhere.
        let mut motif_in = Vec::with_capacity((w * h * 4) as usize);
        for y in 0..h {
            for x in 0..w {
                if (x >= 32 && x < 64) && (y >= 16 && y < 48) {
                    motif_in.extend_from_slice(&[255, 215, 0, 255]);
                } else {
                    motif_in.extend_from_slice(&[0, 40, 104, 255]);
                }
            }
        }
        let motif_out =
            apply_flag_effects_impl(motif_in, w, h, true, "none", Some(12345)).unwrap();
        let inside = |x: u32, y: u32| -> usize { ((y * w + x) * 4) as usize };
        for y in 16..48 {
            let i_gold = inside(32, y);
            let i_navy = inside(31, y);
            let lum_gold = motif_out[i_gold] as i32 + motif_out[i_gold + 1] as i32;
            let lum_navy = motif_out[i_navy] as i32 + motif_out[i_navy + 1] as i32;
            assert!(
                lum_gold - lum_navy > 220,
                "motif edge contrast collapsed at y={y}: gold={lum_gold}, navy={lum_navy}"
            );
        }
    }

    #[test]
    fn normalized_coordinates_keep_main_fold_positions_consistent_across_resolutions() {
        let seed = Some(777_u32);
        let w1 = 192u32;
        let h1 = 128u32;
        let w2 = 768u32;
        let h2 = 512u32;
        let out1 =
            apply_flag_effects_impl(solid_rgba(w1, h1, [180, 180, 180, 255]), w1, h1, true, "none", seed)
                .unwrap();
        let out2 =
            apply_flag_effects_impl(solid_rgba(w2, h2, [180, 180, 180, 255]), w2, h2, true, "none", seed)
                .unwrap();

        // Compare each 192x128 pixel against the centered 2x2 block inside its 4x4 region in 768x512.
        let mut max_abs_diff = 0i32;
        let mut sum_abs_diff = 0u64;
        let mut samples = 0u64;
        for y1 in 0..h1 {
            let y2a = y1 * 4 + 1;
            let y2b = y1 * 4 + 2;
            for x1 in 0..w1 {
                let x2a = x1 * 4 + 1;
                let x2b = x1 * 4 + 2;
                let p1 = out1[((y1 * w1 + x1) * 4) as usize] as i32;
                let p2 = (out2[((y2a * w2 + x2a) * 4) as usize] as i32
                    + out2[((y2a * w2 + x2b) * 4) as usize] as i32
                    + out2[((y2b * w2 + x2a) * 4) as usize] as i32
                    + out2[((y2b * w2 + x2b) * 4) as usize] as i32
                    + 2)
                    / 4;
                let d = (p1 - p2).abs();
                if d > max_abs_diff {
                    max_abs_diff = d;
                }
                sum_abs_diff += d as u64;
                samples += 1;
            }
        }
        let mean_diff = sum_abs_diff as f64 / samples as f64;
        assert!(
            mean_diff < 1.5,
            "normalized fold shading drifted between 192x128 and 768x512: mean_diff={mean_diff}, max_diff={max_abs_diff}"
        );
    }

    #[test]
    fn small_rasters_attenuate_fine_detail_to_prevent_moire() {
        let tiny = FabricField::new(42, 128, 85);
        let large = FabricField::new(42, 1920, 1280);
        assert!(
            !tiny.detail_active,
            "expected fine detail wave to attenuate off on 128x85 raster"
        );
        assert!(
            large.detail_active,
            "expected fine detail wave active on 1920x1280 raster"
        );
    }

    #[test]
    fn vignette_uses_actual_rectangular_dimensions_and_stays_symmetric() {
        let w = 16u32;
        let h = 4u32;
        let buf = solid_rgba(w, h, [200, 200, 200, 255]);
        let out = apply_flag_effects_impl(buf, w, h, false, "vignette", None)
            .expect("vignette on 16x4 should succeed");

        let px = |x: u32, y: u32| -> [u8; 4] {
            let i = ((y * w + x) * 4) as usize;
            [out[i], out[i + 1], out[i + 2], out[i + 3]]
        };

        // Center must be brighter than edge midpoints, which must be brighter than corners.
        let center = px(w / 2, h / 2);
        let top_mid = px(w / 2, 0);
        let left_mid = px(0, h / 2);
        let corner = px(0, 0);

        assert!(center[0] > top_mid[0]);
        assert!(center[0] > left_mid[0]);
        assert!(top_mid[0] > corner[0]);
        assert!(left_mid[0] > corner[0]);

        // Left-right and top-bottom symmetry must hold for every coordinate.
        for y in 0..h {
            for x in 0..w {
                assert_eq!(px(x, y), px(w - 1 - x, y));
                assert_eq!(px(x, y), px(x, h - 1 - y));
            }
        }
    }

    #[test]
    fn fabric_is_applied_before_filter() {
        let w = 8u32;
        let h = 8u32;
        let input = solid_rgba(w, h, [200, 120, 80, 255]);

        let fabric_only = apply_flag_effects_impl(input.clone(), w, h, true, "none", None)
            .expect("fabric only should succeed");
        let fabric_then_invert = apply_flag_effects_impl(input, w, h, true, "invert", None)
            .expect("fabric + invert should succeed");

        // Confirm fabric actually shaded at least some pixels away from input.
        assert!(fabric_only.chunks_exact(4).any(|p| p[0] != 200));

        // If fabric runs first and invert second, each RGB channel equals 255 - fabric_only.
        for (a, b) in fabric_only.chunks_exact(4).zip(fabric_then_invert.chunks_exact(4)) {
            assert_eq!(b[0], 255 - a[0]);
            assert_eq!(b[1], 255 - a[1]);
            assert_eq!(b[2], 255 - a[2]);
            assert_eq!(b[3], 255);
        }
    }

    #[test]
    fn preserves_alpha_across_all_effects() {
        let w = 5u32;
        let h = 3u32;
        let mut input = Vec::with_capacity((w * h * 4) as usize);
        for i in 0..(w * h) {
            let alpha = ((i * 37) % 256) as u8;
            input.extend_from_slice(&[180, 90, 45, alpha]);
        }

        for fabric in [false, true] {
            for filter in ["none", "grayscale", "invert", "vignette"] {
                let out = apply_flag_effects_impl(input.clone(), w, h, fabric, filter, Some(99))
                    .expect("effect combination should succeed");
                for (orig, res) in input.chunks_exact(4).zip(out.chunks_exact(4)) {
                    assert_eq!(res[3], orig[3], "alpha changed for fabric={fabric}, filter={filter}");
                }
            }
        }
    }

    #[test]
    fn describe_layout_is_deterministic_for_legacy_seeds() {
        for seed in [0.0_f32, 2.0, 10.0, 42.0, 1_000_000.0] {
            let first = describe_layout(seed);
            let second = describe_layout(seed);
            assert_eq!(first, second);
            assert!(first.starts_with('{') && first.ends_with('}'));
        }
    }
}
