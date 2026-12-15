// The desktop entry, for building and checking on a computer; the phones start at `run` (mobile_entry_point).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() { quiet_mobile_lib::run() }
