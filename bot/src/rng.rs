//! Small, fast, seedable RNG (xoshiro256++), so runs are reproducible.

#[derive(Clone)]
pub struct Rng {
    s: [u64; 4],
}

impl Rng {
    pub fn new(seed: u64) -> Self {
        let mut z = seed;
        let mut next = || {
            z = z.wrapping_add(0x9E3779B97F4A7C15);
            let mut x = z;
            x = (x ^ (x >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
            x = (x ^ (x >> 27)).wrapping_mul(0x94D049BB133111EB);
            x ^ (x >> 31)
        };
        Rng { s: [next(), next(), next(), next()] }
    }

    #[inline]
    pub fn next_u64(&mut self) -> u64 {
        let s = &mut self.s;
        let r = s[0].wrapping_add(s[3]).rotate_left(23).wrapping_add(s[0]);
        let t = s[1] << 17;
        s[2] ^= s[0];
        s[3] ^= s[1];
        s[1] ^= s[2];
        s[0] ^= s[3];
        s[2] ^= t;
        s[3] = s[3].rotate_left(45);
        r
    }

    /// Uniform in [0, n).
    #[inline]
    pub fn below(&mut self, n: usize) -> usize {
        ((self.next_u64() as u128 * n as u128) >> 64) as usize
    }

    /// Uniform in [0, 1).
    #[inline]
    pub fn f32(&mut self) -> f32 {
        (self.next_u64() >> 40) as f32 * (1.0 / (1u64 << 24) as f32)
    }

    /// Sample an index proportionally to `p` (assumed to sum to about 1).
    #[inline]
    pub fn pick(&mut self, p: &[f32]) -> usize {
        let mut x = self.f32() * p.iter().sum::<f32>();
        for (i, &q) in p.iter().enumerate() {
            x -= q;
            if x < 0.0 && q > 0.0 {
                return i;
            }
        }
        p.iter().rposition(|&q| q > 0.0).unwrap_or(0)
    }

    /// Move `k` random cards to the front of `deck`.
    #[inline]
    pub fn partial_shuffle(&mut self, deck: &mut [u8], k: usize) {
        for i in 0..k {
            let j = i + self.below(deck.len() - i);
            deck.swap(i, j);
        }
    }
}
