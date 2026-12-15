//! Offsets between fdl_core (UTF-8 bytes) and the DOM (UTF-16 code units). Every offset that
//! crosses the binding goes through here; a position inside a character rounds down to its start.

/// The UTF-16 offset of byte `byte` of `s` (past the end: the end).
pub fn to16(s: &str, byte: usize) -> usize {
    let mut b = byte.min(s.len());
    while !s.is_char_boundary(b) { b -= 1 }
    s[..b].chars().map(char::len_utf16).sum()
}

/// The byte offset of UTF-16 offset `u` of `s`; half a surrogate pair rounds down to the pair's start.
pub fn to8(s: &str, u: usize) -> usize {
    let mut n = 0;
    for (i, c) in s.char_indices() {
        if n >= u || n + c.len_utf16() > u { return i }
        n += c.len_utf16();
    }
    s.len()
}

/// `s`'s length in UTF-16 code units.
pub fn len16(s: &str) -> usize { s.chars().map(char::len_utf16).sum() }
