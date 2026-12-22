//! Exact reference for no-limit hold'em spots with three or more players, on the river or on the
//! turn with every river dealt out. No sampling, no buckets: each hand keeps its own strategy and
//! every deal counts.
//!
//! What is exact: the value of any set of strategies, and the most one player could win against it.
//! What is not: the equilibrium found by [`Exact::solve`]. With three or more players regret
//! matching has no guarantee and equilibria need not be unique, so judge it by [`Exact::gains`].

use pokey_bot::{abstraction, buckets, cards, clock, eval as eval_, flop, game, rng};
// The copy of the fast solver looks these up at the crate root.
#[allow(unused_imports)]
mod eval {
    pub use super::eval_::*;
}

#[allow(dead_code, unused_imports)]
pub mod fast {
    include!(concat!(env!("OUT_DIR"), "/fast.rs"));
}
pub mod judge;
pub mod showdown;
pub mod tree;
pub use tree::*;

#[allow(unused_imports)]
use {abstraction as _, buckets as _, clock as _, flop as _, game as _, rng as _};

#[cfg(test)]
mod tests;
