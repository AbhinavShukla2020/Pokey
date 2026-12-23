//! The trained strategy: average action frequencies per (public key, card bucket), 8-bit quantised.

use crate::abstraction::{over_trained, key_by, menu_near, second_size, Abs, Menu, MAX_ACTS, RULES};
use crate::cards::*;
use crate::game::{Action, State};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use std::collections::HashMap;
use std::io::{Error, ErrorKind, Read, Result, Write};
use std::path::Path;

/// Followed by one digit, the version of the sizes and keys: see [`RULES`].
const MAGIC: &[u8; 7] = b"POKEYBP";

pub struct Block {
    pub na: u8,
    /// Row per bucket, `na` frequencies out of 255. An all-zero row was never trained.
    pub p: Vec<u8>,
}

pub struct Blueprint {
    pub blocks: HashMap<u64, Block>,
    /// The [`RULES`] it was trained by.
    pub rules: u8,
}

impl Default for Blueprint {
    fn default() -> Blueprint {
        Blueprint { blocks: HashMap::new(), rules: RULES }
    }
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
        w.push(b'0' + self.rules);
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
        let magic = take(8)?;
        let rules = magic[7].wrapping_sub(b'0');
        if !magic.starts_with(MAGIC) {
            return Err(bad());
        }
        if !(1..=RULES).contains(&rules) {
            return Err(Error::new(ErrorKind::InvalidData, "this blueprint was made by a newer pokey-bot: update the program"));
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
        Ok(Blueprint { blocks, rules })
    }

    /// The entry a decision belongs to. Use this, not [`key`], to look into `blocks`.
    pub fn key(&self, s: &State, m: &Menu) -> u64 {
        let k = key_by(s, m, self.rules);
        if s.street > 0 || s.raises < 2 || self.blocks.contains_key(&k) {
            return k;
        }
        self.like(k).find(|k| self.blocks.contains_key(k)).unwrap_or(k)
    }

    /// Entries for much the same preflop decision after a re-raise, the closest first.
    fn like(&self, k: u64) -> impl Iterator<Item = u64> {
        // Training knows 40 and 100 bb but nothing between, and at 40 the blinds 3-bet smaller. So
        // a 3-bet of 5 times the open at 60 bb was never seen. The price matters most: take the
        // answer at 100 bb, then the one to a different size. The key ends with one bit for the
        // size of the raise and two for the depth, where 1 is 27 to 65 bb.
        let deep = if k & 3 == 1 { k + 1 } else { k };
        let near = [k, deep, k ^ 4, deep ^ 4];
        // The three bits above those and the size of the open count the players who still have to
        // answer. After a raise over many callers some counts hardly ever came up.
        let n = if self.rules >= 2 { (k >> 4 & 7) as i64 } else { 0 };
        let most = if self.rules >= 2 { 7 } else { 0 };
        (0..=most)
            .flat_map(|d| [-d, d])
            .filter(move |d| (0..=most).contains(&(n + d)))
            .flat_map(move |d| near.map(|k| (k as i64 + d * 16) as u64))
            .skip(1)
    }

    /// The options this strategy was trained with.
    pub fn menu(&self, s: &State) -> Menu {
        self.menu_sized(s, false)
    }

    pub fn menu_sized(&self, s: &State, second: bool) -> Menu {
        // Options that were trained, if a slightly different size would have offered them.
        const NEAR: [f32; 5] = [1.0, 1.25, 0.8, 1.6, 0.6];
        // The bets that a real size stands for decide which options there are.
        let over = over_trained(s, self.rules);
        let near = |far: f32, shove: f32| menu_near(s, second, self.rules, [far * over, shove / over]);
        let exact = near(1.0, 1.0);
        if self.blocks.contains_key(&self.key(s, &exact)) {
            return exact;
        }
        NEAR.iter()
            .flat_map(|&shove| NEAR.iter().map(move |&far| (far, shove)))
            .map(|(far, shove)| near(far, shove))
            .find(|m| self.blocks.contains_key(&self.key(s, m)))
            .unwrap_or(exact)
    }

    /// The options that contain a real action. Second sizes belong to separately
    /// trained lines.
    pub fn menu_for(&self, s: &State, a: Action) -> Menu {
        self.menu_sized(s, matches!(a, Action::RaiseTo(x) if second_size(s, x, self.rules)))
    }

    /// Action frequencies for a bucket, or None if this spot was never trained. A bucket that was
    /// missed borrows from the closest trained one (postflop buckets are ordered by strength).
    pub fn strategy(&self, s: &State, m: &Menu, bucket: usize) -> Option<[f32; MAX_ACTS]> {
        let k = self.key(s, m);
        let found = self.row(k, s.street, m, bucket);
        if found.is_some() || s.street > 0 || s.raises < 2 || !self.blocks.contains_key(&k) {
            return found;
        }
        self.like(k).find_map(|k| self.row(k, 0, m, bucket))
    }

    fn row(&self, k: u64, street: u8, m: &Menu, bucket: usize) -> Option<[f32; MAX_ACTS]> {
        let b = self.blocks.get(&k)?;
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
        if street == 0 {
            return row(bucket);
        }
        (0..12).find_map(|d| {
            let up = (bucket + d < nb).then(|| row(bucket + d)).flatten();
            up.or_else(|| bucket.checked_sub(d).and_then(row))
        })
    }

    /// 13x13 text chart of one action's frequency at a preflop decision, plus the overall frequency.
    pub fn chart(&self, s: &State, want: impl Fn(Abs) -> bool) -> (String, f32) {
        let m = self.menu(s);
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::abstraction::menu;
    use crate::game::State;

    /// Files keep their key version, both versions answer, and anything else is refused with a reason.
    #[test]
    fn file_versions() {
        let s = State::new(&[10000; 8]);
        let m = menu(&s);
        for rules in 1..=RULES {
            let mut bp = Blueprint { rules, ..Default::default() };
            let p = (0..169).flat_map(|_| [0, 0, 255]).collect();
            bp.blocks.insert(bp.key(&s, &m), Block { na: 3, p });
            let bp = Blueprint::parse(&bp.to_bytes()).unwrap();
            assert_eq!(bp.rules, rules);
            assert_eq!(bp.strategy(&s, &m, 0).unwrap()[2], 1.0);
        }
        let err = |b: &[u8]| Blueprint::parse(b).err().unwrap().to_string();
        assert!(err(b"POKEYBP9....").contains("newer"));
        // An older file keeps its own 3-bet size.
        let mut s = State::new(&[10000; 6]);
        [Action::Fold, Action::Fold, Action::Fold, Action::RaiseTo(250), Action::Fold].iter().for_each(|&a| s.apply(a));
        let size = |rules| Blueprint { rules, ..Default::default() }.menu(&s).act[2];
        assert_eq!((size(1), size(2), size(3)), (Action::RaiseTo(1000), Action::RaiseTo(1000), Action::RaiseTo(1250)));
        // A 4-bet of 19.2 leaves no room for a small raise by the limits, one of 18 does. Both find
        // the trained entry.
        let mut s = State::new(&[10000; 6]);
        [Action::Fold, Action::Fold, Action::RaiseTo(250), Action::RaiseTo(800), Action::Fold, Action::Fold].iter().for_each(|&a| s.apply(a));
        let after = |to| { let mut t = s; t.apply(Action::RaiseTo(to)); t };
        let mut bp = Blueprint::default();
        let m = menu(&after(1800));
        assert_ne!(m.n, menu(&after(1920)).n);
        bp.blocks.insert(bp.key(&after(1800), &m), Block { na: 4, p: vec![255; 169 * 4] });
        assert!(bp.strategy(&after(1920), &bp.menu(&after(1920)), 0).is_some());
        // At 60 bb a 3-bet of 12.5 is answered as at 100 bb.
        let at = |bb: i32| {
            let mut s = State::new(&[bb * 100; 6]);
            [Action::Fold, Action::Fold, Action::Fold, Action::RaiseTo(250), Action::Fold, Action::RaiseTo(1250)].iter().for_each(|&a| s.apply(a));
            s
        };
        let mut bp = Blueprint::default();
        let m = menu(&at(100));
        bp.blocks.insert(bp.key(&at(100), &m), Block { na: m.n as u8, p: vec![255; 169 * m.n] });
        assert!(bp.strategy(&at(60), &bp.menu(&at(60)), 0).is_some());
        // A hand that was missed with four players behind is answered as with three.
        let k = bp.key(&at(100), &m);
        let more = k + 16;
        bp.blocks.insert(more, Block { na: m.n as u8, p: vec![0; 169 * m.n] });
        assert!(bp.row(more, 0, &m, 5).is_none());
        assert_eq!(bp.like(more).find_map(|k| bp.row(k, 0, &m, 5)), bp.row(k, 0, &m, 5));
        assert!(bp.strategy(&at(20), &bp.menu(&at(20)), 0).is_none());
        assert!(err(b"something else").contains("not a pokey-bot"));
        assert_ne!(key_by(&s, &m, 1), key_by(&s, &m, 2));
    }
}
