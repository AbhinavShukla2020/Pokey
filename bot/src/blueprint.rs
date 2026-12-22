//! The trained strategy: average action frequencies per (public key, card bucket), 8-bit quantised.

use crate::abstraction::{key, Abs, Menu, MAX_ACTS};
use crate::cards::*;
use crate::game::State;
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use std::collections::HashMap;
use std::io::{Error, ErrorKind, Read, Result, Write};
use std::path::Path;

const MAGIC: &[u8; 8] = b"POKEYBP1";

pub struct Block {
    pub na: u8,
    /// Row per bucket, `na` frequencies out of 255. An all-zero row was never trained.
    pub p: Vec<u8>,
}

#[derive(Default)]
pub struct Blueprint {
    pub blocks: HashMap<u64, Block>,
}

impl Blueprint {
    pub fn save(&self, path: &Path) -> Result<()> {
        let tmp = path.with_extension("tmp");
        let mut w = GzEncoder::new(std::io::BufWriter::new(std::fs::File::create(&tmp)?), Compression::new(9));
        w.write_all(&self.to_bytes())?;
        w.finish()?.flush()?;
        std::fs::rename(tmp, path)
    }

    /// The uncompressed form, as read by [`Blueprint::parse`].
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut w = MAGIC.to_vec();
        w.extend((self.blocks.len() as u32).to_le_bytes());
        let mut keys: Vec<_> = self.blocks.keys().copied().collect();
        keys.sort_unstable();
        for k in keys {
            let b = &self.blocks[&k];
            w.extend(k.to_le_bytes());
            w.extend([b.na, (b.p.len() / b.na as usize) as u8]);
            // Column order compresses better: neighbouring buckets play alike.
            (0..b.na as usize).for_each(|a| w.extend(b.p.iter().skip(a).step_by(b.na as usize)));
        }
        w
    }

    pub fn load(path: &Path) -> Result<Blueprint> {
        let mut b = vec![];
        GzDecoder::new(std::fs::File::open(path)?).read_to_end(&mut b)?;
        Blueprint::parse(&b)
    }

    /// Read the uncompressed form of a saved blueprint.
    pub fn parse(b: &[u8]) -> Result<Blueprint> {
        let bad = || Error::new(ErrorKind::InvalidData, "not a pokey-bot blueprint");
        let mut at = 0;
        let mut take = |n: usize| {
            at += n;
            b.get(at - n..at).ok_or_else(bad)
        };
        if take(8)? != MAGIC {
            return Err(bad());
        }
        let n = u32::from_le_bytes(take(4)?.try_into().unwrap());
        let mut blocks = HashMap::with_capacity(n as usize);
        for _ in 0..n {
            let k = u64::from_le_bytes(take(8)?.try_into().unwrap());
            let h = take(2)?;
            let (na, nb) = (h[0] as usize, h[1] as usize);
            if na == 0 || na > MAX_ACTS {
                return Err(bad());
            }
            let cols = take(na * nb)?;
            let mut p = vec![0; na * nb];
            for i in 0..nb {
                (0..na).for_each(|a| p[i * na + a] = cols[a * nb + i]);
            }
            blocks.insert(k, Block { na: na as u8, p });
        }
        Ok(Blueprint { blocks })
    }

    /// Action frequencies for a bucket, or None if this spot was never trained. A bucket that was
    /// missed borrows from the closest trained one (postflop buckets are ordered by strength).
    pub fn strategy(&self, s: &State, m: &Menu, bucket: usize) -> Option<[f32; MAX_ACTS]> {
        let b = self.blocks.get(&key(s, m))?;
        let na = b.na as usize;
        debug_assert_eq!(na, m.n);
        let nb = b.p.len() / na;
        let row = |i: usize| {
            let r = &b.p[i * na..][..na];
            let sum: u32 = r.iter().map(|&x| x as u32).sum();
            (sum > 0).then(|| {
                let mut out = [0.0; MAX_ACTS];
                (0..na).for_each(|a| out[a] = r[a] as f32 / sum as f32);
                out
            })
        };
        if s.street == 0 {
            return row(bucket);
        }
        (0..12).find_map(|d| {
            let up = (bucket + d < nb).then(|| row(bucket + d)).flatten();
            up.or_else(|| bucket.checked_sub(d).and_then(row))
        })
    }

    /// 13x13 text chart of one action's frequency at a preflop decision, plus the overall frequency.
    pub fn chart(&self, s: &State, want: impl Fn(Abs) -> bool) -> (String, f32) {
        let m = crate::abstraction::menu(s);
        let mut txt = String::from("     ");
        (0..13).rev().for_each(|r| txt += &format!("{:>4}", RANKS[r] as char));
        txt.push('\n');
        let mut tot = 0.0;
        for r in (0..13).rev() {
            txt += &format!("  {}  ", RANKS[r] as char);
            for c in (0..13).rev() {
                // Suited hands above the diagonal, offsuit below, as in every published chart.
                let cl = r.min(c) + r.max(c) * 13;
                let cl = if c <= r { cl } else { r * 13 + c };
                let f = self.strategy(s, &m, cl).map(|p| (0..m.n).filter(|&i| want(m.abs[i])).map(|i| p[i]).sum::<f32>());
                txt += &f.map_or("   .".into(), |f| format!("{:>4.0}", f * 100.0));
                tot += f.unwrap_or(0.0) * class_combos(cl) as f32;
            }
            txt.push('\n');
        }
        (txt, tot / NC as f32)
    }
}
