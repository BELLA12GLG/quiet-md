//! 搜索's 语义相关 (实验功能 › 语义搜索, branch exp/gemini-embedding; docs/design/semantic-search-gemini-2026-12-10.md):
//! while it is on, each top-level folder's index is brought up to date in the background
//! (`fdl_core::semantic::index_library`: only changed documents are read, only new content sent),
//! again every few minutes; a query typed into 搜索 is sent once it rests for 300 ms, its
//! vector kept, and the nearest blocks, pictures and files are listed under the word matches.
//! The query goes out on a thread of its own (`ask`), never queued behind the index pass, and
//! 搜索 says where it is (`Status`): looking, the hits, nothing, or unavailable (no key, offline,
//! a failed call).

use std::{cell::RefCell, collections::HashMap, path::PathBuf, sync::{Arc, Mutex, OnceLock, atomic::{AtomicBool, AtomicU64, Ordering}, mpsc}, time::{Duration, Instant}};

use fdl_core::semantic::{self as sem, Item, Loaded, Progress};
use gpui::Context;

use crate::app::Workspace;

/// How long a query rests before it is sent.
const PAUSE: Duration = Duration::from_millis(300);
/// How often an index is brought up to date while the switch is on.
const AGAIN: Duration = Duration::from_secs(180);
/// Hits listed: at most 2 passages of a document, pictures and files each.
pub const SHOWN: usize = 7;
/// A 语义相关 row's height (fixed, so the list's spacers and the keyboard's scrolling can count it), and the heading's.
pub const ROW_H: f32 = 74.;
pub const HEAD_H: f32 = 36.;
/// The grey rows standing in while it looks.
const WAIT_ROWS: usize = 2;
/// Which hits are listed: none when even the best is under `floor` (nothing in the library is about the
/// query), else those within `spread` of the best. Calibrated 2026-12-15 on the user's library: unrelated
/// words and gibberish top out at 0.64–0.67 (qzxv wplk 0.648, 啊啊啊啊 0.673), real questions at 0.70–0.84
/// (肾脏如何浓缩尿液 0.782, 钱花在哪里了 0.709, 心电图 0.698). `QUIET_SEMANTIC_FLOOR` / `QUIET_SEMANTIC_SPREAD` override them.
fn cut() -> (f32, f32) {
    let env = |k: &str, d: f32| std::env::var(k).ok().and_then(|v| v.parse().ok()).unwrap_or(d);
    (env("QUIET_SEMANTIC_FLOOR", 0.68), env("QUIET_SEMANTIC_SPREAD", 0.08))
}

pub fn about() -> &'static str {
    crate::settings::tr("搜索时也按意思找文字和图片（跨语言）。开启后，文档的文字和图片会发送到 Google（Gemini API）生成向量，向量只存在这台电脑上。需要 Gemini API 密钥。",
        "Search also finds text and pictures by meaning, across languages. Turned on, your notes' text and pictures are sent to Google (Gemini API) to be embedded; the vectors stay on this computer. Needs a Gemini API key.")
}

#[derive(Clone)]
pub struct Hit { pub score: f32, pub top: String, pub item: Item }

/// Where 语义相关 is for a query.
pub enum Status {
    /// Off, or not a query it looks for (a character, a tag): no section.
    Off,
    Looking,
    Hits(Vec<Hit>),
    Nothing,
    /// No key, offline, the call failed.
    Unavailable,
}

#[derive(Default)]
struct State {
    /// The indexes as last loaded, each with its top-level folder's key.
    libs: Arc<Vec<(String, Loaded)>>,
    /// The pass running now: its progress per library, and how to stop it.
    running: Option<(Arc<Vec<Progress>>, Arc<AtomicBool>)>,
    /// A pass scheduled or running: a second isn't started.
    started: bool,
    key: Option<Option<String>>,
    vectors: HashMap<String, Vec<f32>>,
    /// The query last typed, and which turn it is (a later one cancels a waiting one).
    wanted: String,
    turn: u64,
    /// The answer for a query: its hits, or `None` when the call failed.
    shown: Option<(String, Option<Vec<Hit>>)>,
}

thread_local! { static ST: RefCell<State> = RefCell::default(); }

fn on() -> bool { crate::settings::prefs().semantic_search }

fn key() -> Option<String> {
    ST.with(|s| { let mut s = s.borrow_mut(); s.key.get_or_insert_with(sem::key).clone() })
}

/// The switch was flipped.
pub fn switched(w: &mut Workspace, on: bool, cx: &mut Context<Workspace>) {
    if on { ST.with(|s| s.borrow_mut().key = None); ensure(w, cx); return; }
    ST.with(|s| {
        let mut s = s.borrow_mut();
        if let Some((_, stop)) = s.running.take() { stop.store(true, Ordering::Relaxed); }
        s.shown = None;
        s.started = false;
    });
    cx.notify();
}

/// While the switch is on: the indexes loaded, and a pass started unless one is under way.
pub fn ensure(w: &mut Workspace, cx: &mut Context<Workspace>) {
    if !on() || ST.with(|s| s.borrow().started) { return; }
    let Some(key) = key() else { return };
    let roots: Vec<(String, PathBuf)> = w.store.top_folders().into_iter().filter(|r| r.3.is_none()).map(|r| (r.0, r.2)).collect();
    if roots.is_empty() { return; }
    let progress: Arc<Vec<Progress>> = Arc::new(roots.iter().map(|_| Progress::default()).collect());
    let stop = Arc::new(AtomicBool::new(false));
    ST.with(|s| { let mut s = s.borrow_mut(); s.started = true; s.running = Some((progress.clone(), stop.clone())); });
    // What is there already, to search while the pass runs.
    let r1 = roots.clone();
    let first = cx.background_spawn(async move { load_all(&r1) });
    cx.spawn(async move |_, cx| { let libs = first.await; cx.update(|_| ST.with(|s| { let mut s = s.borrow_mut(); if s.libs.is_empty() { s.libs = Arc::new(libs) } })); }).detach();
    let (p2, s2, r2) = (progress.clone(), stop.clone(), roots.clone());
    let pass = cx.background_spawn(async move {
        for (n, (_, root)) in r2.iter().enumerate() {
            if s2.load(Ordering::Relaxed) { break; }
            if let Err(e) = sem::index_library(root, &key, &p2[n], &s2) { log::warn!("semantic index {}: {e}", root.display()); }
        }
        load_all(&r2)
    });
    cx.spawn(async move |this, cx| {
        let libs = pass.await;
        let _ = this.update(cx, |_, cx| {
            ST.with(|s| { let mut s = s.borrow_mut(); s.libs = Arc::new(libs); s.running = None; s.shown = None; });
            cx.notify();
        });
        cx.background_executor().timer(AGAIN).await;
        let _ = this.update(cx, |w, cx| { ST.with(|s| s.borrow_mut().started = false); ensure(w, cx) });
    }).detach();
    // While it runs, 搜索's 「语义索引 N/M」 moves.
    cx.spawn(async move |this, cx| {
        loop {
            cx.background_executor().timer(Duration::from_millis(700)).await;
            let running = ST.with(|s| s.borrow().running.as_ref().is_some_and(|(p, _)| Arc::ptr_eq(p, &progress)));
            if this.update(cx, |w, cx| if w.search_open { cx.notify() }).is_err() || !running { break; }
        }
    }).detach();
}

fn load_all(roots: &[(String, PathBuf)]) -> Vec<(String, Loaded)> {
    roots.iter().filter_map(|(k, root)| {
        let id = fdl_core::store::Store::open_for_tools(root.clone()).ok()?.library_id();
        sem::load(&sem::dir_for(&id)).map(|l| (k.clone(), l))
    }).collect()
}

/// 「语义索引 N/M」 for 搜索's footer while the switch is on.
pub fn progress() -> Option<(usize, usize, bool)> {
    if !on() { return None; }
    ST.with(|s| {
        let s = s.borrow();
        match &s.running {
            Some((p, _)) => {
                let (d, t) = p.iter().fold((0, 0), |(d, t), p| (d + p.done.load(Ordering::Relaxed), t + p.total.load(Ordering::Relaxed)));
                Some((d, t.max(d), true))
            }
            None => { let n: usize = s.libs.iter().map(|(_, l)| l.items.len()).sum(); (n > 0).then_some((n, n, false)) }
        }
    })
}

/// What `typed` and `status` key a query by: 区分大小写 changes what is typed, not what it means.
fn norm(q: &str) -> String { q.trim().to_lowercase() }

/// Whether 语义相关 looks for `q` at all.
fn wanted(q: &str) -> bool { q.chars().count() >= 2 && !q.starts_with('#') && !q.starts_with("tag:") }

/// A query for the query thread: embed it (unless its vector is known), then rank.
struct Ask { key: String, q: String, vector: Option<Vec<f32>>, libs: Arc<Vec<(String, Loaded)>>, turn: u64, reply: futures::channel::oneshot::Sender<Option<(Vec<f32>, Vec<Hit>)>> }

/// The latest turn: a query still waiting when a later one is typed is dropped unsent.
static TURN: AtomicU64 = AtomicU64::new(0);

/// Hand `a` to the query thread: one thread, started on first use, so a query is never queued behind
/// the index pass's work on the shared pool, and its connection to Gemini stays open between queries.
fn ask(a: Ask) {
    static TX: OnceLock<Mutex<mpsc::Sender<Ask>>> = OnceLock::new();
    let tx = TX.get_or_init(|| {
        let (tx, rx) = mpsc::channel::<Ask>();
        let _ = std::thread::Builder::new().name("semantic-query".into()).spawn(move || {
            for a in rx {
                if TURN.load(Ordering::Relaxed) != a.turn { continue; }
                let v = match a.vector { Some(v) => Some(v), None => sem::embed_query(&a.key, sem::Query::Words(&a.q), &Mutex::new(sem::Usage::default())).map_err(|e| log::warn!("semantic query: {e}")).ok() };
                let _ = a.reply.send(v.map(|v| { let h = rank(&a.libs, &v); (v, h) }));
            }
        });
        Mutex::new(tx)
    });
    let _ = tx.lock().unwrap_or_else(|e| e.into_inner()).send(a);
}

/// The hits listed for vector `v` (`cut`), each passage or file once (a top-level folder inside another
/// indexes it twice), at most 2 passages of a document, `SHOWN` in all.
fn rank(libs: &[(String, Loaded)], v: &[f32]) -> Vec<Hit> {
    let mut per_doc: HashMap<(String, String), usize> = HashMap::new();
    let mut seen = std::collections::HashSet::new();
    let (floor, spread) = cut();
    let near = sem::nearest(libs, v, 60, None);
    let best = near.first().map_or(0., |n| n.0);
    if best < floor { return vec![]; }
    near.into_iter().filter(|(s, _, _)| *s >= best - spread)
        .filter(|(_, _, it)| seen.insert(it.file.clone().unwrap_or_else(|| it.hash.clone())))
        .filter(|(_, top, it)| it.kind != "text" || { let n = per_doc.entry(((*top).clone(), it.rel.clone())).or_default(); *n += 1; *n <= 2 })
        .take(SHOWN).map(|(score, top, item)| Hit { score, top: top.clone(), item: item.clone() }).collect()
}

/// 搜索's query changed: once it rests, its hits (`status`).
pub fn typed(q: &str, cx: &mut Context<Workspace>) {
    if !on() { return; }
    let q = norm(q);
    let turn = ST.with(|s| {
        let mut s = s.borrow_mut();
        if s.wanted == q { return None; }
        s.wanted = q.clone();
        s.turn += 1;
        Some(s.turn)
    });
    let Some(turn) = turn else { return };
    TURN.store(turn, Ordering::Relaxed);
    if !wanted(&q) { return; }
    let Some(key) = key() else { return };
    let t0 = Instant::now();
    cx.spawn(async move |this, cx| {
        cx.background_executor().timer(PAUSE).await;
        if ST.with(|s| s.borrow().turn) != turn { return; }
        let (vector, libs) = ST.with(|s| { let s = s.borrow(); (s.vectors.get(&q).cloned(), s.libs.clone()) });
        let (reply, answer) = futures::channel::oneshot::channel();
        ask(Ask { key, q: q.clone(), vector, libs, turn, reply });
        let got = answer.await.ok().flatten();
        let _ = this.update(cx, |w, cx| {
            if ST.with(|s| s.borrow().turn) != turn { return; }
            log::info!("semantic query {:?}: {} after {} ms", q, got.as_ref().map_or("failed".into(), |(_, h)| format!("{} hits", h.len())), t0.elapsed().as_millis());
            let hits = got.map(|(v, h)| { ST.with(|s| s.borrow_mut().vectors.insert(q.clone(), v)); h });
            let any = hits.as_ref().is_some_and(|h| !h.is_empty());
            ST.with(|s| s.borrow_mut().shown = Some((q, hits)));
            if any && w.search_sel.is_none() { w.search_sel = w.default_search_sel(cx).or(Some(0)); }
            cx.notify();
        });
    }).detach();
}

/// Where 语义相关 is for `q`.
pub fn status(q: &str) -> Status {
    let q = norm(q);
    if !on() || !wanted(&q) { return Status::Off; }
    ST.with(|s| {
        let s = s.borrow();
        if matches!(s.key, Some(None)) { return Status::Unavailable; }
        match &s.shown {
            Some((sq, h)) if *sq == q => match h { None => Status::Unavailable, Some(h) if h.is_empty() => Status::Nothing, Some(h) => Status::Hits(h.clone()) },
            _ => Status::Looking,
        }
    })
}

/// The hits for `q`, when they have come.
pub fn hits(q: &str) -> Vec<Hit> { match status(q) { Status::Hits(h) => h, _ => vec![] } }

/// The section's height for `q`: its heading and rows, the grey rows while it looks, or one line.
pub fn height(q: &str) -> f32 {
    match status(q) { Status::Off => 0., Status::Looking => HEAD_H + ROW_H * WAIT_ROWS as f32, Status::Hits(h) => HEAD_H + ROW_H * h.len() as f32, _ => HEAD_H }
}

/// The entry a hit is in: its document (by id in its top-level folder, else by path).
pub fn entry_of(w: &Workspace, h: &Hit) -> Option<usize> {
    let doc = h.item.doc.as_deref()?;
    w.entries.iter().position(|e| e.top == h.top && e.id == doc)
        .or_else(|| w.entries.iter().position(|e| e.top == h.top && e.meta.rel == h.item.rel))
}

use gpui::{prelude::FluentBuilder, *};
use crate::theme::Theme;
use crate::ui::{ROW_RADIUS, ui_text};

impl Workspace {
    /// The 语义相关 section under the word matches, its rows numbered from `first` (keyboard selection).
    /// The heading, then a row per hit (each a child of the list, as the word matches' rows are).
    pub(crate) fn semantic_section(&self, q: &str, first: usize, cx: &mut Context<Self>) -> Vec<AnyElement> {
        let line = |t: &'static str| div().flex_none().h(px(HEAD_H)).pt(px(2.)).px(px(12.)).flex().items_center().text_size(px(12.)).line_height(px(18.)).text_color(Theme::text_caption()).child(t).into_any_element();
        let hits = match status(q) {
            Status::Off => return vec![],
            Status::Nothing => return vec![line(crate::settings::tr("按意思也没找到相关内容", "Nothing related by meaning either"))],
            Status::Unavailable => return vec![line(crate::settings::tr("语义搜索暂时不可用", "Semantic search is unavailable right now"))],
            // Grey rows where the hits will be, shaped like them; the keyboard passes them by (`hits` has none).
            Status::Looking => {
                let bar = |w: f32, h: f32| div().flex_none().w(px(w)).h(px(h)).rounded(px(3.)).bg(Theme::fill_hover());
                let mut d = vec![line(crate::settings::tr("按意思查找中…", "Looking by meaning…"))];
                for (n, w) in [(0usize, 0.62), (1, 0.48)] {
                    d.push(div().id(("search-semantic-wait", n)).flex_none().h(px(ROW_H)).pr(px(8.)).pl(px(12.)).flex().items_center()
                        .child(bar(16., 16.).mr(px(10.)))
                        .child(div().flex_1().min_w_0().flex().flex_col().gap(px(8.))
                            .child(bar(150. + 120. * w, 10.))
                            .child(bar(380. * w, 8.))
                            .child(bar(420. * w + 40., 8.)))
                        .into_any_element());
                }
                return d;
            }
            Status::Hits(h) => h,
        };
        let mut d: Vec<AnyElement> = vec![line(crate::settings::tr("语义相关", "Related by meaning"))];
        for (j, h) in hits.iter().enumerate() {
            let ix = first + j;
            let e = entry_of(self, h).map(|i| &self.entries[i]);
            let title = e.map(|e| crate::settings::display_title(&e.title)).unwrap_or_else(|| h.item.title.clone());
            let (lead, caption, body): (AnyElement, String, String) = match h.item.kind.as_str() {
                "text" => {
                    let body = h.item.text.strip_prefix(&h.item.heads).unwrap_or(&h.item.text).trim().replace('\n', " ");
                    let lead = match e { Some(e) => crate::search::entry_icon(e).into_any_element(), None => crate::search::doc_icon().into_any_element() };
                    (lead, h.item.heads.clone(), body)
                }
                "image" => {
                    let thumb = div().flex_none().w(px(56.)).h(px(42.)).mr(px(10.)).rounded(px(4.)).overflow_hidden().bg(Theme::fill_hover())
                        .child(img(PathBuf::from(h.item.file.clone().unwrap_or_default())).size_full().object_fit(ObjectFit::Cover));
                    let cap = if h.item.doc.is_some() { h.item.text.clone() } else { crate::settings::tr("没有文档引用的图片", "A picture no note shows").to_string() };
                    (thumb.into_any_element(), cap, String::new())
                }
                k => {
                    let what = match k { "pdf" => "PDF", "audio" => crate::settings::tr("音频", "Audio"), _ => crate::settings::tr("视频", "Video") };
                    (crate::search::doc_icon().into_any_element(), what.to_string(), h.item.rel.clone())
                }
            };
            let sel = self.search_sel == Some(ix);
            d.push(div().id(("search-semantic", ix)).flex_none().h(px(ROW_H)).pr(px(8.)).pl(px(12.)).flex().items_center().rounded(px(ROW_RADIUS)).cursor_default()
                .when(sel, |d| d.bg(Theme::fill_hover()))
                .on_hover(cx.listener(move |w, hovered: &bool, _, cx| if *hovered && w.search_sel != Some(ix) { w.search_sel = Some(ix); cx.notify(); }))
                .on_click(cx.listener(move |w, _, window, cx| w.pick_search(ix, window, cx)))
                .child(lead)
                .child(div().flex_1().min_w_0().flex().flex_col()
                    .child(div().flex().items_center().gap(px(6.)).text_size(px(13.)).line_height(px(20.)).text_color(Theme::text())
                        .child(div().min_w_0().overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(title)))
                        .child(div().flex_none().text_size(px(11.)).text_color(Theme::text_caption()).child(format!("{:.2}", h.score))))
                    .when(!caption.is_empty(), |d| d.child(div().text_size(px(12.)).line_height(px(18.)).text_color(Theme::text_caption()).overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(caption))))
                    .when(!body.is_empty(), |d| d.child(div().overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(px(12.)).line_height(px(18.)).text_color(crate::design::color::foreground()).child(ui_text(body.chars().take(240).collect::<String>())))))
                .into_any_element());
        }
        d
    }

    /// Open semantic hit `j`: its document at the block (selected), a picture's block too.
    pub(crate) fn pick_semantic(&mut self, j: usize, q: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(h) = hits(q).into_iter().nth(j) else { return };
        let Some(i) = entry_of(self, &h) else {
            self.show_toast(crate::settings::tr("这个文件不在任何文档里", "This file isn't in any note"), cx);
            return;
        };
        let id = self.entries[i].id.clone();
        self.close_search(window, cx);
        self.open(&id, window, cx);
        if let Some(ed) = &self.editor && self.current.as_deref() == Some(id.as_str()) {
            let path = h.item.block.clone();
            ed.update(cx, |e, cx| {
                let found = fdl_core::block_ref::items(&e.core.doc).into_iter().find(|it| it.path == path).map(|it| it.block.id);
                if let Some(b) = found {
                    e.scroll_to_block(b, cx);
                    e.core.block_sel = Some(fdl_core::editor::core::BlockSel { anchor: b, head: b });
                }
            });
            let f = ed.read(cx).focus.clone();
            window.focus(&f, cx);
        }
    }
}
