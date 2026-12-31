//! Eight numbers at a time, for loops that the compiler does not turn into good vector code by itself.

use std::ops::{Add, Mul, Sub};

#[cfg(target_arch = "aarch64")]
mod four {
    //! Every aarch64 processor has these instructions, so calling them is safe.
    use std::arch::aarch64::*;
    pub type Q = float32x4_t;
    macro_rules! op {
        ($($name:ident($($x:ident),*) = $e:expr;)*) => { $(#[inline(always)] pub fn $name($($x: Q),*) -> Q { unsafe { $e } })* };
    }
    op! {
        add(a, b) = vaddq_f32(a, b);
        sub(a, b) = vsubq_f32(a, b);
        mul(a, b) = vmulq_f32(a, b);
        div(a, b) = vdivq_f32(a, b);
        max(a, b) = vmaxq_f32(a, b);
        abs(a) = vabsq_f32(a);
        or(a, b) = vreinterpretq_f32_u32(vorrq_u32(vreinterpretq_u32_f32(a), vreinterpretq_u32_f32(b)));
        pick(x, a, b) = vbslq_f32(vcgtq_f32(x, vdupq_n_f32(0.0)), a, b);
    }
    #[inline(always)]
    pub fn all(x: f32) -> Q {
        unsafe { vdupq_n_f32(x) }
    }
    #[inline(always)]
    pub fn load(s: &[f32; 8]) -> [Q; 2] {
        unsafe { [vld1q_f32(s.as_ptr()), vld1q_f32(s.as_ptr().add(4))] }
    }
    #[inline(always)]
    pub fn store(x: [Q; 2], s: &mut [f32; 8]) {
        unsafe {
            vst1q_f32(s.as_mut_ptr(), x[0]);
            vst1q_f32(s.as_mut_ptr().add(4), x[1]);
        }
    }
    #[inline(always)]
    pub fn signed(s: &[i16; 8]) -> [Q; 2] {
        unsafe {
            let x = vld1q_s16(s.as_ptr());
            [vcvtq_f32_s32(vmovl_s16(vget_low_s16(x))), vcvtq_f32_s32(vmovl_high_s16(x))]
        }
    }
    #[inline(always)]
    pub fn unsigned(s: &[u16; 8]) -> [Q; 2] {
        unsafe {
            let x = vld1q_u16(s.as_ptr());
            [vcvtq_f32_u32(vmovl_u16(vget_low_u16(x))), vcvtq_f32_u32(vmovl_high_u16(x))]
        }
    }
    #[inline(always)]
    pub fn low_bits(x: [Q; 2], s: &mut [u16; 8]) {
        unsafe { vst1q_u16(s.as_mut_ptr(), vuzp1q_u16(vreinterpretq_u16_f32(x[0]), vreinterpretq_u16_f32(x[1]))) }
    }
    #[inline(always)]
    pub fn some(x: Q) -> bool {
        unsafe { vmaxvq_u32(vreinterpretq_u32_f32(x)) != 0 }
    }
}

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod four {
    //! The build asks for these instructions, so calling them is safe.
    use std::arch::wasm32::*;
    pub type Q = v128;
    macro_rules! op {
        ($($name:ident($($x:ident),*) = $e:expr;)*) => { $(#[inline(always)] pub fn $name($($x: Q),*) -> Q { $e })* };
    }
    op! {
        add(a, b) = f32x4_add(a, b);
        sub(a, b) = f32x4_sub(a, b);
        mul(a, b) = f32x4_mul(a, b);
        div(a, b) = f32x4_div(a, b);
        max(a, b) = f32x4_pmax(a, b);
        abs(a) = f32x4_abs(a);
        or(a, b) = v128_or(a, b);
        pick(x, a, b) = v128_bitselect(a, b, f32x4_gt(x, f32x4_splat(0.0)));
    }
    #[inline(always)]
    pub fn all(x: f32) -> Q {
        f32x4_splat(x)
    }
    #[inline(always)]
    pub fn load(s: &[f32; 8]) -> [Q; 2] {
        unsafe { [v128_load(s.as_ptr() as *const v128), v128_load(s.as_ptr().add(4) as *const v128)] }
    }
    #[inline(always)]
    pub fn store(x: [Q; 2], s: &mut [f32; 8]) {
        unsafe {
            v128_store(s.as_mut_ptr() as *mut v128, x[0]);
            v128_store(s.as_mut_ptr().add(4) as *mut v128, x[1]);
        }
    }
    #[inline(always)]
    pub fn signed(s: &[i16; 8]) -> [Q; 2] {
        unsafe { [f32x4_convert_i32x4(i32x4_load_extend_i16x4(s.as_ptr())), f32x4_convert_i32x4(i32x4_load_extend_i16x4(s.as_ptr().add(4)))] }
    }
    #[inline(always)]
    pub fn unsigned(s: &[u16; 8]) -> [Q; 2] {
        // Never negative, and the signed conversion is quicker on some processors.
        unsafe { [f32x4_convert_i32x4(i32x4_load_extend_u16x4(s.as_ptr())), f32x4_convert_i32x4(i32x4_load_extend_u16x4(s.as_ptr().add(4)))] }
    }
    #[inline(always)]
    pub fn low_bits(x: [Q; 2], s: &mut [u16; 8]) {
        unsafe { v128_store(s.as_mut_ptr() as *mut v128, i16x8_shuffle::<0, 2, 4, 6, 8, 10, 12, 14>(x[0], x[1])) }
    }
    #[inline(always)]
    pub fn some(x: Q) -> bool {
        v128_any_true(x)
    }
}

#[cfg(not(any(target_arch = "aarch64", all(target_arch = "wasm32", target_feature = "simd128"))))]
mod four {
    pub type Q = [f32; 4];
    macro_rules! op {
        ($($name:ident($($x:ident),*) = $e:expr;)*) => { $(#[inline(always)] pub fn $name($($x: Q),*) -> Q { std::array::from_fn(|i| { $(let $x = $x[i];)* $e }) })* };
    }
    op! {
        add(a, b) = a + b;
        sub(a, b) = a - b;
        mul(a, b) = a * b;
        div(a, b) = a / b;
        max(a, b) = if a < b { b } else { a };
        abs(a) = a.abs();
        or(a, b) = f32::from_bits(a.to_bits() | b.to_bits());
        pick(x, a, b) = if x > 0.0 { a } else { b };
    }
    #[inline(always)]
    pub fn all(x: f32) -> Q {
        [x; 4]
    }
    #[inline(always)]
    pub fn load(s: &[f32; 8]) -> [Q; 2] {
        [0, 4].map(|k| std::array::from_fn(|i| s[k + i]))
    }
    #[inline(always)]
    pub fn store(x: [Q; 2], s: &mut [f32; 8]) {
        (0..8).for_each(|i| s[i] = x[i / 4][i % 4]);
    }
    #[inline(always)]
    pub fn signed(s: &[i16; 8]) -> [Q; 2] {
        [0, 4].map(|k| std::array::from_fn(|i| s[k + i] as f32))
    }
    #[inline(always)]
    pub fn unsigned(s: &[u16; 8]) -> [Q; 2] {
        [0, 4].map(|k| std::array::from_fn(|i| s[k + i] as f32))
    }
    #[inline(always)]
    pub fn low_bits(x: [Q; 2], s: &mut [u16; 8]) {
        (0..8).for_each(|i| s[i] = x[i / 4][i % 4].to_bits() as u16);
    }
    #[inline(always)]
    pub fn some(x: Q) -> bool {
        x.iter().any(|x| x.to_bits() != 0)
    }
}

#[derive(Clone, Copy)]
pub(crate) struct V([four::Q; 2]);

impl V {
    #[inline(always)]
    pub fn all(x: f32) -> V {
        V([four::all(x); 2])
    }
    #[inline(always)]
    pub fn of(x: &[f32; 8]) -> V {
        V(four::load(x))
    }
    #[inline(always)]
    pub fn to(self, x: &mut [f32; 8]) {
        four::store(self.0, x)
    }
    #[inline(always)]
    pub fn load(s: &[f32], i: usize) -> V {
        V(four::load(s[i..i + 8].try_into().unwrap()))
    }
    #[inline(always)]
    pub fn store(self, s: &mut [f32], i: usize) {
        four::store(self.0, (&mut s[i..i + 8]).try_into().unwrap())
    }

    // The same without a check that `i + 8` numbers are there, for loops that have made sure of it: checks for every
    // row are a good part of the work otherwise.
    #[inline(always)]
    pub unsafe fn load_at(s: &[f32], i: usize) -> V {
        debug_assert!(i + 8 <= s.len());
        V(four::load(&*(s.as_ptr().add(i) as *const [f32; 8])))
    }
    #[inline(always)]
    pub unsafe fn store_at(self, s: &mut [f32], i: usize) {
        debug_assert!(i + 8 <= s.len());
        four::store(self.0, &mut *(s.as_mut_ptr().add(i) as *mut [f32; 8]))
    }
    #[inline(always)]
    pub unsafe fn signed_at(s: &[i16], i: usize) -> V {
        debug_assert!(i + 8 <= s.len());
        V(four::signed(&*(s.as_ptr().add(i) as *const [i16; 8])))
    }
    #[inline(always)]
    pub unsafe fn unsigned_at(s: &[u16], i: usize) -> V {
        debug_assert!(i + 8 <= s.len());
        V(four::unsigned(&*(s.as_ptr().add(i) as *const [u16; 8])))
    }
    /// The lower half of each number's bits.
    #[inline(always)]
    pub unsafe fn low_bits_at(self, s: &mut [u16], i: usize) {
        debug_assert!(i + 8 <= s.len());
        four::low_bits(self.0, &mut *(s.as_mut_ptr().add(i) as *mut [u16; 8]))
    }
    /// `a` where this is above zero, `b` elsewhere.
    #[inline(always)]
    pub fn pick(self, a: V, b: V) -> V {
        self.zip(a, b, four::pick)
    }
    #[inline(always)]
    fn zip(self, a: V, b: V, f: impl Fn(four::Q, four::Q, four::Q) -> four::Q) -> V {
        V([f(self.0[0], a.0[0], b.0[0]), f(self.0[1], a.0[1], b.0[1])])
    }
    #[inline(always)]
    fn with(self, b: V, f: impl Fn(four::Q, four::Q) -> four::Q) -> V {
        V([f(self.0[0], b.0[0]), f(self.0[1], b.0[1])])
    }
    #[inline(always)]
    pub fn max(self, b: V) -> V {
        self.with(b, four::max)
    }
    #[inline(always)]
    pub fn abs(self) -> V {
        V([four::abs(self.0[0]), four::abs(self.0[1])])
    }
    #[inline(always)]
    pub fn or(self, b: V) -> V {
        self.with(b, four::or)
    }
    #[inline(always)]
    pub fn over(self, b: V) -> V {
        self.with(b, four::div)
    }
    /// Is any bit set?
    #[inline(always)]
    pub fn some(self) -> bool {
        four::some(four::or(self.0[0], self.0[1]))
    }
    /// The largest of eight numbers that are not negative.
    #[inline(always)]
    pub fn top(self) -> f32 {
        let mut x = [0.0; 8];
        four::store(self.0, &mut x);
        x.iter().copied().fold(0.0, f32::max)
    }
}
impl Add for V {
    type Output = V;
    #[inline(always)]
    fn add(self, b: V) -> V {
        self.with(b, four::add)
    }
}
impl Sub for V {
    type Output = V;
    #[inline(always)]
    fn sub(self, b: V) -> V {
        self.with(b, four::sub)
    }
}
impl Mul for V {
    type Output = V;
    #[inline(always)]
    fn mul(self, b: V) -> V {
        self.with(b, four::mul)
    }
}
