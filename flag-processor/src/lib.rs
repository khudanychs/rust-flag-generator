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
const FABRIC_PHASE: f32 = 0.0;

#[inline]
fn fabric_shade(fx: f32, fy: f32, phase: f32) -> f32 {
    let primary = (fx * 26.0 + (fy * 6.0 + phase).sin() * 1.2 + phase * 0.3).cos();
    let cross = (fx * 9.0 + fy * 14.0 + phase * 0.7).cos();
    let wave = primary * 0.8 + cross * 0.2;
    let body = 0.5 + 0.5 * wave;
    let spec = wave.max(0.0).powf(10.0);
    0.90 + body * 0.10 + spec * 0.04
}

#[inline]
fn shade_channel(ch: u8, m: f32) -> u8 {
    (ch as f32 * m).round().clamp(0.0, 255.0) as u8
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
        let w = width as f32;
        let h = height as f32;
        for y in 0..height {
            let fy = (y as f32 + 0.5) / h;
            for x in 0..width {
                let fx = (x as f32 + 0.5) / w;
                let m = fabric_shade(fx, fy, FABRIC_PHASE);
                let b = ((y as usize * width as usize) + x as usize) * 4;
                pixels[b] = shade_channel(pixels[b], m);
                pixels[b + 1] = shade_channel(pixels[b + 1], m);
                pixels[b + 2] = shade_channel(pixels[b + 2], m);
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
            let cx = width as f32 / 2.0;
            let cy = height as f32 / 2.0;
            for y in 0..height {
                let ny = ((y as f32 + 0.5) - cy) / cy;
                let ny_sq = ny * ny;
                for x in 0..width {
                    let nx = ((x as f32 + 0.5) - cx) / cx;
                    // Normalized elliptical distance matches Euclidean on square buffers
                    // and stays symmetric along both axes on rectangular buffers.
                    let d_sq = (nx * nx + ny_sq) * 0.5;
                    let f = (1.0 - d_sq * 1.2).max(0.0);
                    let b = ((y as usize * width as usize) + x as usize) * 4;
                    pixels[b] = (pixels[b] as f32 * f).round().clamp(0.0, 255.0) as u8;
                    pixels[b + 1] = (pixels[b + 1] as f32 * f).round().clamp(0.0, 255.0) as u8;
                    pixels[b + 2] = (pixels[b + 2] as f32 * f).round().clamp(0.0, 255.0) as u8;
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
) -> Result<Vec<u8>, JsError> {
    apply_flag_effects_impl(pixels, width, height, fabric, &filter)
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
        assert!(apply_flag_effects_impl(vec![], 0, 10, false, "none").is_err());
        assert!(apply_flag_effects_impl(vec![], 10, 0, false, "none").is_err());
        assert!(apply_flag_effects_impl(vec![], 0, 0, false, "none").is_err());
    }

    #[test]
    fn rejects_overflowing_dimensions() {
        let err = apply_flag_effects_impl(vec![0; 4], u32::MAX, u32::MAX, false, "none")
            .expect_err("overflowing dimensions must fail");
        assert!(err.contains("overflow"));
    }

    #[test]
    fn rejects_mismatched_buffer_length() {
        let too_short = vec![255; 12];
        let err = apply_flag_effects_impl(too_short, 2, 2, false, "none")
            .expect_err("short buffer must fail");
        assert!(err.contains("Expected 16 bytes"));

        let too_long = vec![255; 20];
        assert!(apply_flag_effects_impl(too_long, 2, 2, false, "none").is_err());
    }

    #[test]
    fn rejects_unknown_filter_before_processing() {
        let buf = solid_rgba(2, 2, [100, 150, 200, 255]);
        let err = apply_flag_effects_impl(buf, 2, 2, true, "sepia")
            .expect_err("unknown filter must fail");
        assert!(err.contains("Unsupported filter"));
    }

    #[test]
    fn vignette_uses_actual_rectangular_dimensions_and_stays_symmetric() {
        let w = 16u32;
        let h = 4u32;
        let buf = solid_rgba(w, h, [200, 200, 200, 255]);
        let out = apply_flag_effects_impl(buf, w, h, false, "vignette")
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

        let fabric_only = apply_flag_effects_impl(input.clone(), w, h, true, "none")
            .expect("fabric only should succeed");
        let fabric_then_invert = apply_flag_effects_impl(input, w, h, true, "invert")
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
                let out = apply_flag_effects_impl(input.clone(), w, h, fabric, filter)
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
