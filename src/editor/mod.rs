mod agent_note;
mod board;
mod datatable;
mod button;
mod caption;
pub use caption::code_name;
pub(crate) mod catalogue;
pub mod conflict_bar;
mod countdown;
mod cover;
pub mod comments;
mod comment_peek;
pub use comments::when as comment_when;
mod ctxmenu;
pub use fdl_core::editor::core;
mod drag;
pub mod emoji;
mod emoji_picker;
mod file;
mod find;
mod gap;
mod grid;
pub mod image;
pub mod keymap;
mod link;
pub(crate) use link::{normalize as link_url, not_opened as link_not_opened, open as open_link, follow as follow_link};
pub mod links;
pub mod menus;
pub(crate) mod overlays;
mod numbering;
mod place;
mod proof;
pub(crate) mod props;
mod reading;
mod scrollbar;
pub mod reminder;
mod render;
pub(crate) use render::equation_numbers;
#[cfg(test)]
pub(crate) use render::CODE as CODE_FRAME;
#[cfg(test)]
pub(crate) use crate::rich_text::file_kind::{kind_color as file_kind_color, Kind as FileKind};
mod subpages;
pub mod vim;
pub mod table;
mod table_rows;
pub use fdl_core::editor::table_ops;
mod toc;
pub(crate) mod touch;
pub mod view;

/// What an editor asks of the window it is in, which it doesn't hold (`app::editor_host`, given
/// at the start): a board's link out followed there, and the document the window shows.
pub struct Host {
    /// `quietmd://`, or relative to the window's document.
    pub open_link: fn(gpui::AnyWindowHandle, String, &mut gpui::App),
    pub current: fn(gpui::AnyWindowHandle, &gpui::App) -> Option<String>,
}
pub static HOST: std::sync::OnceLock<Host> = std::sync::OnceLock::new();
