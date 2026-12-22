//! `Instant` that also works inside a browser, where the standard one is not available.

#[cfg(not(target_arch = "wasm32"))]
pub use std::time::Instant;

#[cfg(target_arch = "wasm32")]
mod web {
    use std::time::Duration;

    #[link(wasm_import_module = "env")]
    extern "C" {
        fn now_ms() -> f64;
    }

    #[derive(Clone, Copy)]
    pub struct Instant(f64);

    impl Instant {
        pub fn now() -> Instant {
            Instant(unsafe { now_ms() })
        }
        pub fn elapsed(&self) -> Duration {
            Duration::from_secs_f64((unsafe { now_ms() } - self.0).max(0.0) / 1000.0)
        }
    }
}
#[cfg(target_arch = "wasm32")]
pub use web::Instant;
