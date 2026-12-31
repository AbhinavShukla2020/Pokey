"""Vector code for x86-64 processors with AVX2, put into the copy of the solver that package.py makes. Every number stays what it was to the last bit: the same
operations in the same order, no fused multiply and add. Without it the compiler has to find the vectors by itself (simd.rs, `four` for other processors)."""

EIGHT = r'''/// Eight numbers in one register: x86-64 with AVX2. Does what the plain `four` below does, bit for bit (`as_plain` in the tests).
#[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
mod eight {
    // Safety, for all of it: the build asks for these instructions, and references are to eight numbers.
    use std::arch::x86_64::*;
    use std::ops::{Add, Mul, Sub};
    #[derive(Clone, Copy)]
    pub(crate) struct V(__m256);
    impl V {
        #[inline(always)]
        pub fn all(x: f32) -> V {
            unsafe { V(_mm256_set1_ps(x)) }
        }
        #[inline(always)]
        pub fn of(x: &[f32; 8]) -> V {
            unsafe { V(_mm256_loadu_ps(x.as_ptr())) }
        }
        #[inline(always)]
        pub fn to(self, x: &mut [f32; 8]) {
            unsafe { _mm256_storeu_ps(x.as_mut_ptr(), self.0) }
        }
        #[inline(always)]
        pub fn load(s: &[f32], i: usize) -> V {
            V::of(s[i..i + 8].try_into().unwrap())
        }
        #[inline(always)]
        pub fn store(self, s: &mut [f32], i: usize) {
            self.to((&mut s[i..i + 8]).try_into().unwrap())
        }
        #[inline(always)]
        pub unsafe fn load_at(s: &[f32], i: usize) -> V {
            debug_assert!(i + 8 <= s.len());
            V(_mm256_loadu_ps(s.as_ptr().add(i)))
        }
        #[inline(always)]
        pub unsafe fn store_at(self, s: &mut [f32], i: usize) {
            debug_assert!(i + 8 <= s.len());
            _mm256_storeu_ps(s.as_mut_ptr().add(i), self.0)
        }
        #[inline(always)]
        pub unsafe fn signed_at(s: &[i16], i: usize) -> V {
            debug_assert!(i + 8 <= s.len());
            V(_mm256_cvtepi32_ps(_mm256_cvtepi16_epi32(_mm_loadu_si128(s.as_ptr().add(i) as *const __m128i))))
        }
        #[inline(always)]
        pub unsafe fn unsigned_at(s: &[u16], i: usize) -> V {
            debug_assert!(i + 8 <= s.len());
            V(_mm256_cvtepi32_ps(_mm256_cvtepu16_epi32(_mm_loadu_si128(s.as_ptr().add(i) as *const __m128i))))
        }
        /// The lower half of each number's bits.
        #[inline(always)]
        pub unsafe fn low_bits_at(self, s: &mut [u16], i: usize) {
            debug_assert!(i + 8 <= s.len());
            let x = _mm256_and_si256(_mm256_castps_si256(self.0), _mm256_set1_epi32(0xffff));
            let x = _mm_packus_epi32(_mm256_castsi256_si128(x), _mm256_extracti128_si256::<1>(x));
            _mm_storeu_si128(s.as_mut_ptr().add(i) as *mut __m128i, x)
        }
        /// `a` where this is above zero, `b` elsewhere.
        #[inline(always)]
        pub fn pick(self, a: V, b: V) -> V {
            unsafe { V(_mm256_blendv_ps(b.0, a.0, _mm256_cmp_ps::<_CMP_GT_OQ>(self.0, _mm256_setzero_ps()))) }
        }
        #[inline(always)]
        pub fn max(self, b: V) -> V {
            // This order gives `self` where the two are equal, as `if a < b { b } else { a }` does.
            unsafe { V(_mm256_max_ps(b.0, self.0)) }
        }
        #[inline(always)]
        pub fn abs(self) -> V {
            unsafe { V(_mm256_andnot_ps(_mm256_set1_ps(-0.0), self.0)) }
        }
        #[inline(always)]
        pub fn or(self, b: V) -> V {
            unsafe { V(_mm256_or_ps(self.0, b.0)) }
        }
        #[inline(always)]
        pub fn over(self, b: V) -> V {
            unsafe { V(_mm256_div_ps(self.0, b.0)) }
        }
        /// Is any bit set?
        #[inline(always)]
        pub fn some(self) -> bool {
            unsafe { let x = _mm256_castps_si256(self.0); _mm256_testz_si256(x, x) == 0 }
        }
        /// The largest of eight numbers that are not negative.
        #[inline(always)]
        pub fn top(self) -> f32 {
            let mut x = [0.0; 8];
            self.to(&mut x);
            x.iter().copied().fold(0.0, f32::max)
        }
    }
    impl Add for V {
        type Output = V;
        #[inline(always)]
        fn add(self, b: V) -> V {
            unsafe { V(_mm256_add_ps(self.0, b.0)) }
        }
    }
    impl Sub for V {
        type Output = V;
        #[inline(always)]
        fn sub(self, b: V) -> V {
            unsafe { V(_mm256_sub_ps(self.0, b.0)) }
        }
    }
    impl Mul for V {
        type Output = V;
        #[inline(always)]
        fn mul(self, b: V) -> V {
            unsafe { V(_mm256_mul_ps(self.0, b.0)) }
        }
    }
}
#[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
pub(crate) use eight::V;
#[cfg(not(all(target_arch = "x86_64", target_feature = "avx2")))]
pub(crate) use pair::V;

'''

TESTS = r'''
#[cfg(all(test, target_arch = "x86_64", target_feature = "avx2"))]
mod tests {
    use super::{eight, pair};
    /// Every operation against the plain one, bit for bit, on ordinary numbers, zeros of both signs, tiny and huge ones.
    #[test]
    fn as_plain() {
        let mut seed = 1u32;
        let mut next = || { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; seed };
        let odd = [0.0f32, -0.0, 1.0, -1.0, 1e-40, -1e-40, f32::MIN_POSITIVE, 1e30, -1e30, 32760.0, 0.5, -0.5, f32::INFINITY];
        for _ in 0..200_000 {
            let mut some = || -> [f32; 8] { std::array::from_fn(|_| { let r = next(); if r % 4 == 0 { odd[(r >> 8) as usize % odd.len()] } else { (r as i32 as f32) * 1e-6 } }) };
            let (a, b, c) = (some(), some(), some());
            let whole: [u16; 8] = std::array::from_fn(|_| next() as u16);
            let signed: [i16; 8] = whole.map(|x| x as i16);
            macro_rules! run { ($m:ident) => {{
                let (x, y, z) = ($m::V::of(&a), $m::V::of(&b), $m::V::of(&c));
                let mut out: Vec<u32> = vec![];
                for v in [x + y, x - y, x * y, x.over(y), x.max(y), x.abs(), x.or(y), x.pick(y, z), unsafe { $m::V::signed_at(&signed, 0) }, unsafe { $m::V::unsigned_at(&whole, 0) }] {
                    let mut o = [0.0f32; 8];
                    v.to(&mut o);
                    out.extend(o.map(|x| if x.is_nan() { 1 } else { x.to_bits() }));
                }
                let mut low = [0u16; 8];
                unsafe { x.low_bits_at(&mut low, 0) };
                out.extend(low.map(|x| x as u32));
                out.push(x.some() as u32);
                out.push(x.abs().top().to_bits());
                out
            }}; }
            assert_eq!(run!(eight), run!(pair), "{a:?} {b:?} {c:?}");
        }
        for m in [[0.0f32; 8], [-0.0; 8]] {
            assert_eq!(eight::V::of(&m).some(), pair::V::of(&m).some());
        }
    }
}
'''

TURN = r'''    #[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
    // Safety: the build asks for these instructions, and the types are plain numbers of the same size.
    unsafe {
        use std::arch::x86_64::*;
        let [a, b, c, d] = r.map(|x| _mm_loadu_ps(x.as_ptr()));
        let (e, f, g, h) = (_mm_unpacklo_ps(a, b), _mm_unpackhi_ps(a, b), _mm_unpacklo_ps(c, d), _mm_unpackhi_ps(c, d));
        [_mm_movelh_ps(e, g), _mm_movehl_ps(g, e), _mm_movelh_ps(f, h), _mm_movehl_ps(h, f)].map(|x| {
            let mut o = [0.0; 4];
            _mm_storeu_ps(o.as_mut_ptr(), x);
            o
        })
    }
'''


def once(t, old, new):
    assert t.count(old) == 1, old[:80]
    return t.replace(old, new)


def apply(source):
    """`source`: the folder with bot/src in it."""
    f = source / "bot/src/simd.rs"
    t = f.read_text()
    if "mod eight" in t:
        return
    head, tail = t.split("#[derive(Clone, Copy)]\npub(crate) struct V([four::Q; 2]);\n")
    tail = "#[derive(Clone, Copy)]\npub(crate) struct V([four::Q; 2]);\n" + tail
    head = once(head, "use std::ops::{Add, Mul, Sub};\n", "")
    f.write_text(head + EIGHT + "#[cfg_attr(all(target_arch = \"x86_64\", target_feature = \"avx2\"), allow(dead_code))]\nmod pair {\nuse super::four;\nuse std::ops::{Add, Mul, Sub};\n" + tail + "}\n" + TESTS)
    f = source / "bot/src/kernel.rs"
    t = f.read_text()
    plain = '    #[cfg(not(any(target_arch = "aarch64", all(target_arch = "wasm32", target_feature = "simd128"))))]\n    std::array::from_fn(|k| std::array::from_fn(|l| r[l][k]))\n'
    t = once(t, plain, TURN + plain.replace('all(target_arch = "wasm32"', 'all(target_arch = "x86_64", target_feature = "avx2"), all(target_arch = "wasm32"'))
    f.write_text(t)
