//! The new web client's engine (docs/design/web-stack.md): `fdl_core` for webapp/ through
//! wasm-bindgen. The contract is webapp/packages/core/src/index.ts (documents) and library.ts
//! (the library, in a Worker). Everything here is plain Rust over JSON and tested natively;
//! `wasm` only passes strings and bytes across.
pub mod extras;
#[cfg(any(feature = "library", test))]
pub mod library;
pub mod render;
pub mod session;
pub mod table;
pub mod utf16;
#[cfg(target_family = "wasm")]
mod wasm;

#[cfg(test)]
mod tests;
