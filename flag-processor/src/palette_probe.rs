use wasm_bindgen::prelude::*;

/// Direct background role encoding matching `CompositionDefinition['directBgRole']`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DirectBgRole {
    None,
    Primary,
    Secondary,
    Accent,
    Detail,
}

impl DirectBgRole {
    fn from_u32(value: u32) -> Result<Self, String> {
        match value {
            0 => Ok(Self::None),
            1 => Ok(Self::Primary),
            2 => Ok(Self::Secondary),
            3 => Ok(Self::Accent),
            4 => Ok(Self::Detail),
            _ => Err(format!(
                "Invalid direct_bg_role {value}: expected 0 (none), 1 (primary), 2 (secondary), 3 (accent), or 4 (detail)"
            )),
        }
    }
}

/// Harmonious 2-, 3-, and 4-color vexillological palettes (`V3_PALETTES` in `src/flags/compositions.ts`).
const V3_PALETTES: &[&[u32]] = &[
    // 2-color palettes (indices 0..8)
    &[0x0038a8, 0xffffff],
    &[0xb91c1c, 0xffffff],
    &[0x0b2545, 0xffd100],
    &[0x14532d, 0xffffff],
    &[0x14532d, 0xffd100],
    &[0x111827, 0xffd100],
    &[0x7f1d1d, 0xf8fafc],
    &[0x0284c7, 0xffffff],
    // 3-color palettes (indices 8..18)
    &[0x002868, 0xffffff, 0xbf0a30],
    &[0x006847, 0xffffff, 0xce1126],
    &[0x0b2545, 0xffd100, 0xbf0a30],
    &[0x111827, 0xffd100, 0xdc2626],
    &[0x14532d, 0xffd100, 0xdc2626],
    &[0x003580, 0xffffff, 0xffd100],
    &[0x0f766e, 0xf8fafc, 0xf59e0b],
    &[0x1e3a8a, 0xf8fafc, 0xf97316],
    &[0x4c1d95, 0xf8fafc, 0xfbbf24],
    &[0x111827, 0xffffff, 0x059669],
    // 4-color palettes (indices 18..26)
    &[0x007749, 0xffb81c, 0xde3831, 0xffffff],
    &[0x002868, 0xffd100, 0xce1126, 0xffffff],
    &[0x0f172a, 0xe11d48, 0xfbbf24, 0xf8fafc],
    &[0x14532d, 0xf59e0b, 0x1d4ed8, 0xffffff],
    &[0x1e293b, 0x0ea5e9, 0xf97316, 0xf8fafc],
    &[0x7f1d1d, 0x047857, 0xfde047, 0xffffff],
    &[0x312e81, 0xbe123c, 0xfacc15, 0xf8fafc],
    &[0x064e3b, 0x111827, 0xef4444, 0xffffff],
];

const MOTIF_FALLBACK_COLORS: [u32; 5] = [0xffffff, 0xffd100, 0x111827, 0x002868, 0xb91c1c];

const FALLBACK_PALETTE: [u32; 6] = [0x002868, 0xffffff, 0xbf0a30, 0xffd100, 0xbf0a30, 0xffffff];

const MIN_MOTIF_CONTRAST: f64 = 3.2;
const MIN_PRIMARY_SECONDARY_CONTRAST: f64 = 2.2;
const MIN_ACCENT_SECONDARY_CONTRAST: f64 = 2.0;

// Lexicographical index permutations matching TS recursive `permute(items)`.
const PERMS_2: [[usize; 2]; 2] = [[0, 1], [1, 0]];
const PERMS_3: [[usize; 3]; 6] = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
];
const PERMS_4: [[usize; 4]; 24] = [
    [0, 1, 2, 3],
    [0, 1, 3, 2],
    [0, 2, 1, 3],
    [0, 2, 3, 1],
    [0, 3, 1, 2],
    [0, 3, 2, 1],
    [1, 0, 2, 3],
    [1, 0, 3, 2],
    [1, 2, 0, 3],
    [1, 2, 3, 0],
    [1, 3, 0, 2],
    [1, 3, 2, 0],
    [2, 0, 1, 3],
    [2, 0, 3, 1],
    [2, 1, 0, 3],
    [2, 1, 3, 0],
    [2, 3, 0, 1],
    [2, 3, 1, 0],
    [3, 0, 1, 2],
    [3, 0, 2, 1],
    [3, 1, 0, 2],
    [3, 1, 2, 0],
    [3, 2, 0, 1],
    [3, 2, 1, 0],
];

#[inline]
fn srgb_to_linear(channel: u32) -> f64 {
    let s = (channel as f64) / 255.0;
    if s <= 0.04045 {
        s / 12.92
    } else {
        ((s + 0.055) / 1.055).powf(2.4)
    }
}

#[inline]
fn relative_luminance(rgb: u32) -> f64 {
    let r = (rgb >> 16) & 0xff;
    let g = (rgb >> 8) & 0xff;
    let b = rgb & 0xff;
    0.2126 * srgb_to_linear(r) + 0.7152 * srgb_to_linear(g) + 0.0722 * srgb_to_linear(b)
}

#[inline]
fn contrast_ratio(rgb_a: u32, rgb_b: u32) -> f64 {
    let lum_a = relative_luminance(rgb_a);
    let lum_b = relative_luminance(rgb_b);
    let lighter = lum_a.max(lum_b);
    let darker = lum_a.min(lum_b);
    (lighter + 0.05) / (darker + 0.05)
}

#[inline]
fn try_permutation(
    perm: &[u32],
    required_color_count: u32,
    direct_bg_role: DirectBgRole,
) -> Option<[u32; 6]> {
    let primary = perm[0];
    let secondary = perm[1];
    let accent = if perm.len() >= 3 { perm[2] } else { perm[0] };
    let detail = if perm.len() >= 4 { perm[3] } else { accent };

    if primary == secondary {
        return None;
    }
    if contrast_ratio(primary, secondary) < MIN_PRIMARY_SECONDARY_CONTRAST {
        return None;
    }

    if required_color_count >= 3 {
        if accent == primary || accent == secondary {
            return None;
        }
        if contrast_ratio(secondary, accent) < MIN_ACCENT_SECONDARY_CONTRAST {
            return None;
        }
    }

    let direct_bg = match direct_bg_role {
        DirectBgRole::None => {
            return Some([primary, secondary, accent, detail, secondary, primary]);
        }
        DirectBgRole::Primary => primary,
        DirectBgRole::Secondary => secondary,
        DirectBgRole::Accent => accent,
        DirectBgRole::Detail => detail,
    };

    // Check candidate motif colors in the exact same priority order as TS `resolveCompositionColors`.
    if perm.len() >= 4
        && detail != direct_bg
        && contrast_ratio(detail, direct_bg) >= MIN_MOTIF_CONTRAST
    {
        return Some([primary, secondary, accent, detail, detail, direct_bg]);
    }
    if perm.len() >= 3
        && accent != direct_bg
        && contrast_ratio(accent, direct_bg) >= MIN_MOTIF_CONTRAST
    {
        return Some([primary, secondary, accent, detail, accent, direct_bg]);
    }
    if primary != direct_bg && contrast_ratio(primary, direct_bg) >= MIN_MOTIF_CONTRAST {
        return Some([primary, secondary, accent, detail, primary, direct_bg]);
    }
    if secondary != direct_bg && contrast_ratio(secondary, direct_bg) >= MIN_MOTIF_CONTRAST {
        return Some([primary, secondary, accent, detail, secondary, direct_bg]);
    }
    for motif in MOTIF_FALLBACK_COLORS {
        if motif != direct_bg && contrast_ratio(motif, direct_bg) >= MIN_MOTIF_CONTRAST {
            return Some([primary, secondary, accent, detail, motif, direct_bg]);
        }
    }

    None
}

fn resolve_palette_impl(
    palette_index: u32,
    perm_offset: u32,
    required_color_count: u32,
    direct_bg_role: u32,
) -> Result<[u32; 6], String> {
    let pool = match required_color_count {
        2 => &V3_PALETTES[0..],
        3 => &V3_PALETTES[8..],
        4 => &V3_PALETTES[18..],
        _ => {
            return Err(format!(
                "Invalid required_color_count {required_color_count}: expected 2, 3, or 4"
            ));
        }
    };
    let role = DirectBgRole::from_u32(direct_bg_role)?;

    let pool_len = pool.len() as u64;
    let base_idx = palette_index as u64;

    for p_offset in 0..pool.len() {
        let palette = pool[((base_idx + p_offset as u64) % pool_len) as usize];
        match palette.len() {
            2 => {
                let start = (perm_offset as usize) % PERMS_2.len();
                for step in 0..PERMS_2.len() {
                    let idx = PERMS_2[(start + step) % PERMS_2.len()];
                    let perm = [palette[idx[0]], palette[idx[1]]];
                    if let Some(resolved) = try_permutation(&perm, required_color_count, role) {
                        return Ok(resolved);
                    }
                }
            }
            3 => {
                let start = (perm_offset as usize) % PERMS_3.len();
                for step in 0..PERMS_3.len() {
                    let idx = PERMS_3[(start + step) % PERMS_3.len()];
                    let perm = [palette[idx[0]], palette[idx[1]], palette[idx[2]]];
                    if let Some(resolved) = try_permutation(&perm, required_color_count, role) {
                        return Ok(resolved);
                    }
                }
            }
            4 => {
                let start = (perm_offset as usize) % PERMS_4.len();
                for step in 0..PERMS_4.len() {
                    let idx = PERMS_4[(start + step) % PERMS_4.len()];
                    let perm = [
                        palette[idx[0]],
                        palette[idx[1]],
                        palette[idx[2]],
                        palette[idx[3]],
                    ];
                    if let Some(resolved) = try_permutation(&perm, required_color_count, role) {
                        return Ok(resolved);
                    }
                }
            }
            len => {
                return Err(format!("Unexpected palette length {len}"));
            }
        }
    }

    Ok(FALLBACK_PALETTE)
}

fn validate_quartets(requests: &[u32]) -> Result<usize, String> {
    if !requests.len().is_multiple_of(4) {
        return Err(format!(
            "Incomplete quartet buffer: expected length divisible by 4, got {}",
            requests.len()
        ));
    }
    Ok(requests.len() / 4)
}

fn probe_v3_palettes_impl(requests: &[u32]) -> Result<Box<[u32]>, String> {
    let count = validate_quartets(requests)?;
    let mut out = Vec::with_capacity(count * 6);
    for quartet in requests.chunks_exact(4) {
        let resolved = resolve_palette_impl(quartet[0], quartet[1], quartet[2], quartet[3])?;
        out.extend_from_slice(&resolved);
    }
    Ok(out.into_boxed_slice())
}

fn probe_v3_boundary_impl(requests: &[u32]) -> Result<Box<[u32]>, String> {
    let count = validate_quartets(requests)?;
    let mut out = Vec::with_capacity(count * 6);
    for _ in 0..count {
        out.extend_from_slice(&FALLBACK_PALETTE);
    }
    Ok(out.into_boxed_slice())
}

/// Resolves a single v3 composition palette into `[primary, secondary, accent, detail, motif, directBg]` (`0xRRGGBB`).
#[wasm_bindgen]
pub fn probe_v3_palette(
    palette_index: u32,
    perm_offset: u32,
    required_color_count: u32,
    direct_bg_role: u32,
) -> Result<Box<[u32]>, JsValue> {
    let resolved = resolve_palette_impl(
        palette_index,
        perm_offset,
        required_color_count,
        direct_bg_role,
    )
    .map_err(|msg| JsValue::from_str(&msg))?;
    Ok(Box::new(resolved))
}

/// Evaluates a batch of `(palette_index, perm_offset, required_color_count, direct_bg_role)` quartets.
#[wasm_bindgen]
pub fn probe_v3_palettes(requests: &[u32]) -> Result<Box<[u32]>, JsValue> {
    probe_v3_palettes_impl(requests).map_err(|msg| JsValue::from_str(&msg))
}

/// Validates quartet buffer length and returns 6 fixed `0xRRGGBB` values per quartet to measure boundary overhead.
#[wasm_bindgen]
pub fn probe_v3_boundary(requests: &[u32]) -> Result<Box<[u32]>, JsValue> {
    probe_v3_boundary_impl(requests).map_err(|msg| JsValue::from_str(&msg))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn recursive_permute(items: &[usize]) -> Vec<Vec<usize>> {
        if items.len() <= 1 {
            return vec![items.to_vec()];
        }
        let mut out = Vec::new();
        for i in 0..items.len() {
            let mut rest = Vec::with_capacity(items.len() - 1);
            rest.extend_from_slice(&items[..i]);
            rest.extend_from_slice(&items[i + 1..]);
            for mut sub in recursive_permute(&rest) {
                let mut row = Vec::with_capacity(items.len());
                row.push(items[i]);
                row.append(&mut sub);
                out.push(row);
            }
        }
        out
    }

    #[test]
    fn permutation_tables_match_recursive_ts_order() {
        assert_eq!(
            PERMS_2.iter().map(|p| p.to_vec()).collect::<Vec<_>>(),
            recursive_permute(&[0, 1])
        );
        assert_eq!(
            PERMS_3.iter().map(|p| p.to_vec()).collect::<Vec<_>>(),
            recursive_permute(&[0, 1, 2])
        );
        assert_eq!(
            PERMS_4.iter().map(|p| p.to_vec()).collect::<Vec<_>>(),
            recursive_permute(&[0, 1, 2, 3])
        );
    }

    #[test]
    fn eligible_palette_slices_match_length_filter() {
        let count2: Vec<_> = V3_PALETTES.iter().copied().filter(|p| p.len() >= 2).collect();
        let count3: Vec<_> = V3_PALETTES.iter().copied().filter(|p| p.len() >= 3).collect();
        let count4: Vec<_> = V3_PALETTES.iter().copied().filter(|p| p.len() >= 4).collect();
        assert_eq!(count2.as_slice(), &V3_PALETTES[0..]);
        assert_eq!(count3.as_slice(), &V3_PALETTES[8..]);
        assert_eq!(count4.as_slice(), &V3_PALETTES[18..]);
    }

    #[test]
    fn rejects_invalid_required_color_count() {
        for bad_count in [0, 1, 5, u32::MAX] {
            let err = resolve_palette_impl(0, 0, bad_count, 0)
                .expect_err("invalid required_color_count must fail");
            assert!(err.contains("required_color_count"));

            let batch_err = probe_v3_palettes_impl(&[0, 0, bad_count, 0])
                .expect_err("batch must reject invalid required_color_count");
            assert!(batch_err.contains("required_color_count"));
        }
    }

    #[test]
    fn rejects_invalid_direct_bg_role() {
        for bad_role in [5, 6, u32::MAX] {
            let err = resolve_palette_impl(0, 0, 2, bad_role)
                .expect_err("invalid direct_bg_role must fail");
            assert!(err.contains("direct_bg_role"));

            let batch_err = probe_v3_palettes_impl(&[0, 0, 2, bad_role])
                .expect_err("batch must reject invalid direct_bg_role");
            assert!(batch_err.contains("direct_bg_role"));
        }
    }

    #[test]
    fn rejects_incomplete_quartets() {
        for len in [1, 2, 3, 5, 7] {
            let buf = vec![0u32; len];
            let err = probe_v3_palettes_impl(&buf)
                .expect_err("incomplete quartet must fail in probe_v3_palettes");
            assert!(err.contains("divisible by 4"));

            let boundary_err = probe_v3_boundary_impl(&buf)
                .expect_err("incomplete quartet must fail in probe_v3_boundary");
            assert!(boundary_err.contains("divisible by 4"));
        }
    }

    #[test]
    fn handles_empty_batch_and_boundary() {
        let empty_palettes = probe_v3_palettes_impl(&[]).expect("empty batch should succeed");
        assert!(empty_palettes.is_empty());

        let empty_boundary = probe_v3_boundary_impl(&[]).expect("empty boundary should succeed");
        assert!(empty_boundary.is_empty());

        let one_boundary =
            probe_v3_boundary_impl(&[1, 2, 3, 4]).expect("single boundary quartet should succeed");
        assert_eq!(one_boundary.as_ref(), &FALLBACK_PALETTE);
    }

    #[test]
    fn single_and_batch_match_across_full_parameter_matrix() {
        let mut requests = Vec::new();
        let mut expected = Vec::new();

        for required_color_count in 2..=4 {
            for direct_bg_role in 0..=4 {
                for palette_index in 0..(V3_PALETTES.len() as u32) {
                    for perm_offset in 0..24 {
                        let single = resolve_palette_impl(
                            palette_index,
                            perm_offset,
                            required_color_count,
                            direct_bg_role,
                        )
                        .expect("valid parameter combination should resolve");

                        // All 6 outputs must be valid 24-bit 0xRRGGBB colors.
                        for &color in &single {
                            assert!(color <= 0x00ff_ffff, "unexpected color {color:#x}");
                        }

                        // Contrast guarantees must hold on every resolved palette.
                        assert!(
                            contrast_ratio(single[0], single[1])
                                >= MIN_PRIMARY_SECONDARY_CONTRAST
                        );
                        if required_color_count >= 3 {
                            assert!(
                                contrast_ratio(single[1], single[2])
                                    >= MIN_ACCENT_SECONDARY_CONTRAST
                            );
                        }
                        if direct_bg_role != 0 {
                            assert_ne!(single[4], single[5]);
                            assert!(contrast_ratio(single[4], single[5]) >= MIN_MOTIF_CONTRAST);
                        } else {
                            assert_eq!(single[4], single[1]);
                            assert_eq!(single[5], single[0]);
                        }

                        requests.extend_from_slice(&[
                            palette_index,
                            perm_offset,
                            required_color_count,
                            direct_bg_role,
                        ]);
                        expected.extend_from_slice(&single);
                    }
                }
            }
        }

        let batch = probe_v3_palettes_impl(&requests).expect("full matrix batch should succeed");
        assert_eq!(batch.len(), (requests.len() / 4) * 6);
        assert_eq!(batch.as_ref(), expected.as_slice());

        let boundary = probe_v3_boundary_impl(&requests).expect("boundary should succeed");
        assert_eq!(boundary.len(), (requests.len() / 4) * 6);
    }

    #[test]
    fn large_indices_wrap_without_overflow() {
        let res = resolve_palette_impl(u32::MAX, u32::MAX, 4, 4)
            .expect("u32::MAX indices should wrap safely");
        assert_eq!(res.len(), 6);
    }
}
