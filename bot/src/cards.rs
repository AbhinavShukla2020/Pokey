//! Cards, hole-card combos, the 169 preflop classes and range notation.
//!
//! A card is `rank * 4 + suit`, rank 0 = deuce .. 12 = ace, suits c d h s.

use std::sync::LazyLock;

pub type Card = u8;
pub const NC: usize = 1326;
pub const RANKS: &[u8; 13] = b"23456789TJQKA";
pub const SUITS: &[u8; 4] = b"cdhs";

#[inline]
pub fn rank(c: Card) -> usize {
    (c >> 2) as usize
}
#[inline]
pub fn suit(c: Card) -> usize {
    (c & 3) as usize
}

/// Index of an unordered hole-card pair in 0..1326.
#[inline]
pub fn combo(a: Card, b: Card) -> usize {
    let (lo, hi) = if a < b { (a as usize, b as usize) } else { (b as usize, a as usize) };
    hi * (hi - 1) / 2 + lo
}

/// `COMBOS[combo(a, b)] == (min, max)`.
pub static COMBOS: LazyLock<[(Card, Card); NC]> = LazyLock::new(|| {
    let mut t = [(0, 0); NC];
    for hi in 1..52u8 {
        for lo in 0..hi {
            t[combo(lo, hi)] = (lo, hi);
        }
    }
    t
});

/// Preflop class of each combo: pairs on the diagonal, `hi*13+lo` suited, `lo*13+hi` offsuit.
pub static CLASS: LazyLock<[u8; NC]> = LazyLock::new(|| {
    let mut t = [0; NC];
    for (i, &(a, b)) in COMBOS.iter().enumerate() {
        let (lo, hi) = (rank(a), rank(b));
        t[i] = if suit(a) == suit(b) { hi * 13 + lo } else { lo * 13 + hi } as u8;
    }
    t
});

pub fn class_combos(class: usize) -> usize {
    let (r, c) = (class / 13, class % 13);
    if r == c { 6 } else if r > c { 4 } else { 12 }
}

pub fn class_name(class: usize) -> String {
    let (r, c) = (class / 13, class % 13);
    let ch = |x: usize| RANKS[x] as char;
    if r == c {
        format!("{}{}", ch(r), ch(r))
    } else if r > c {
        format!("{}{}s", ch(r), ch(c))
    } else {
        format!("{}{}o", ch(c), ch(r))
    }
}

pub fn card_name(c: Card) -> String {
    format!("{}{}", RANKS[rank(c)] as char, SUITS[suit(c)] as char)
}

pub fn cards_name(cs: &[Card]) -> String {
    cs.iter().map(|&c| card_name(c)).collect()
}

fn parse_rank(ch: u8) -> Result<usize, String> {
    let ch = ch.to_ascii_uppercase();
    RANKS.iter().position(|&r| r == ch).ok_or_else(|| format!("bad rank '{}'", ch as char))
}

/// Parse e.g. "AhKd7c" (spaces and commas allowed). Rejects duplicates.
pub fn parse_cards(s: &str) -> Result<Vec<Card>, String> {
    let b: Vec<u8> = s.bytes().filter(|c| !c.is_ascii_whitespace() && *c != b',').collect();
    if b.len() % 2 != 0 {
        return Err(format!("bad cards '{s}'"));
    }
    let mut out = vec![];
    for p in b.chunks(2) {
        let r = parse_rank(p[0])?;
        let su = p[1].to_ascii_lowercase();
        let su = SUITS.iter().position(|&x| x == su).ok_or_else(|| format!("bad suit in '{s}'"))?;
        let c = (r * 4 + su) as Card;
        if out.contains(&c) {
            return Err(format!("duplicate card {}", card_name(c)));
        }
        out.push(c);
    }
    Ok(out)
}

/// Weight for each of the 1326 combos.
pub type Range = Vec<f32>;

/// Parse range notation: "22+, A2s+, KTo+, T9s-76s, 77-55, AKo:0.5, AhKd". "random" is every hand.
pub fn parse_range(s: &str) -> Result<Range, String> {
    let mut out = vec![0.0; NC];
    for tok in s.split(',').map(str::trim).filter(|t| !t.is_empty()) {
        let (body, w) = match tok.split_once(':') {
            Some((b, w)) => (b.trim(), w.trim().parse::<f32>().map_err(|_| format!("bad weight in '{tok}'"))?),
            None => (tok, 1.0),
        };
        if !(0.0..=1.0).contains(&w) {
            return Err(format!("weight must be 0..1 in '{tok}'"));
        }
        if body.eq_ignore_ascii_case("random") {
            out.iter_mut().for_each(|x| *x = w);
            continue;
        }
        if body.len() == 4 && !body.contains(['-', '+']) {
            if let Some([a, b]) = parse_cards(body).ok().and_then(|c| <[Card; 2]>::try_from(c).ok()).filter(|c| c[0] != c[1]) {
                out[combo(a, b)] = w;
                continue;
            }
        }
        let classes = expand_token(body)?;
        for i in 0..NC {
            if classes.contains(&(CLASS[i] as usize)) {
                out[i] = w;
            }
        }
    }
    Ok(out)
}

/// (hi, lo, kind) where kind is b'p', b's', b'o' or b'a' (suited and offsuit).
fn parse_hand(s: &str) -> Result<(usize, usize, u8), String> {
    let b = s.as_bytes();
    if b.len() < 2 || b.len() > 3 {
        return Err(format!("bad hand '{s}'"));
    }
    let (x, y) = (parse_rank(b[0])?, parse_rank(b[1])?);
    let (hi, lo) = (x.max(y), x.min(y));
    let kind = match b.get(2).map(|c| c.to_ascii_lowercase()) {
        _ if hi == lo && b.len() == 2 => b'p',
        None => b'a',
        Some(k @ (b's' | b'o')) if hi != lo => k,
        _ => return Err(format!("bad hand '{s}'")),
    };
    Ok((hi, lo, kind))
}

fn expand_token(t: &str) -> Result<Vec<usize>, String> {
    let mut out = vec![];
    let mut add = |hi: usize, lo: usize, k: u8| match k {
        b'p' => out.push(hi * 14),
        b's' => out.push(hi * 13 + lo),
        b'o' => out.push(lo * 13 + hi),
        _ => out.extend([hi * 13 + lo, lo * 13 + hi]),
    };
    if let Some(h) = t.strip_suffix('+') {
        let (hi, lo, k) = parse_hand(h)?;
        if k == b'p' {
            (hi..13).for_each(|r| add(r, r, k));
        } else {
            (lo..hi).for_each(|r| add(hi, r, k));
        }
    } else if let Some((x, y)) = t.split_once('-') {
        let (a, b) = (parse_hand(x)?, parse_hand(y)?);
        if a.2 != b.2 {
            return Err(format!("bad range '{t}'"));
        }
        if a.2 == b'p' {
            (a.0.min(b.0)..=a.0.max(b.0)).for_each(|r| add(r, r, b'p'));
        } else if a.0 == b.0 {
            (a.1.min(b.1)..=a.1.max(b.1)).for_each(|r| add(a.0, r, a.2));
        } else if a.0 - a.1 == b.0 - b.1 {
            let gap = a.0 - a.1;
            (a.1.min(b.1)..=a.1.max(b.1)).for_each(|r| add(r + gap, r, a.2));
        } else {
            return Err(format!("bad range '{t}'"));
        }
    } else {
        let (hi, lo, k) = parse_hand(t)?;
        add(hi, lo, k);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn n(s: &str) -> f32 {
        parse_range(s).unwrap().iter().sum()
    }
    #[test]
    fn ranges() {
        assert_eq!(n("random"), 1326.0);
        assert_eq!(n("AA"), 6.0);
        assert_eq!(n("22+"), 78.0);
        assert_eq!(n("A2s+"), 48.0);
        assert_eq!(n("KTo+"), 36.0);
        assert_eq!(n("AK"), 16.0);
        assert_eq!(n("AKo:0.5"), 6.0);
        assert_eq!(n("T9s-76s"), 16.0);
        assert_eq!(n("77-55"), 18.0);
        assert_eq!(n("A5s-A2s"), 16.0);
        assert_eq!(n("AhKd"), 1.0);
        assert!(parse_range("ZZ").is_err());
        assert!(parse_range("AKs-QTs").is_err());
    }
    #[test]
    fn classes() {
        let mut cnt = [0; 169];
        CLASS.iter().for_each(|&c| cnt[c as usize] += 1);
        (0..169).for_each(|c| assert_eq!(cnt[c], class_combos(c)));
        let c = parse_cards("AhKh").unwrap();
        assert_eq!(class_name(CLASS[combo(c[0], c[1])] as usize), "AKs");
    }
}
