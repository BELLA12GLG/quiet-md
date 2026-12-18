//! `quiet mcp --app` (API 2): the MCP side on stdio, the page's every call through the host's `tools/call` of the
//! app-only `quiet_panel` (crates/cli/src/panel/app.rs), against a library in a temporary folder (`QUIET_MD_HOME`).
//! What Claude's sandbox allows (no local address in connect-src, `upgrade-insecure-requests`) is why nothing here is HTTP.

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use fdl_core::api::doc::model::{Document, RichText};
use fdl_core::api::library::store::Store;
use serde_json::{Value, json};

const PAGE: &str = "<!doctype html><title>Quiet</title><div id=root></div>";

struct App { child: Child, input: ChildStdin, output: BufReader<ChildStdout>, lib: PathBuf, n: u64 }

impl Drop for App {
    fn drop(&mut self) { let _ = self.child.kill(); let _ = self.child.wait(); let _ = std::fs::remove_dir_all(&self.lib); }
}

impl App {
    fn start(name: &str) -> App {
        let lib = std::env::temp_dir().join(format!("quiet-panel-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&lib);
        let mut store = Store::open_at(lib.clone()).unwrap();
        let blocks = fdl_core::api::convert::paste::markdown_to_blocks("# Goals\nShip the panel.", fdl_core::api::convert::paste::Off { file: true, ..Default::default() });
        store.create_from(&Document { title: RichText::plain("Plan"), blocks, ..Default::default() }).unwrap();
        drop(store);
        // This process's start of the folder's history goes on in the background: its files would be news to the panel.
        fdl_core::api::sync::objects::settle(&lib);
        let web = std::env::temp_dir().join(format!("quiet-panel-web-{}-{name}", std::process::id()));
        std::fs::create_dir_all(&web).unwrap();
        std::fs::write(web.join("panel.html"), PAGE).unwrap();
        let mut child = Command::new(env!("CARGO_BIN_EXE_quiet")).env("QUIET_NO_TELEMETRY", "1").env("QUIET_MD_HOME", &lib).env_remove("QUIET_MD_FOLDERS").env("QUIET_MD_OPEN_LOG", lib.join("open.log"))
            .args(["mcp", "--app", "--web"]).arg(&web).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let (input, output) = (child.stdin.take().unwrap(), BufReader::new(child.stdout.take().unwrap()));
        App { child, input, output, lib, n: 0 }
    }

    fn rpc(&mut self, method: &str, params: Value) -> Value {
        self.n += 1;
        writeln!(self.input, "{}", json!({ "jsonrpc": "2.0", "id": self.n, "method": method, "params": params })).unwrap();
        self.input.flush().unwrap();
        let mut line = String::new();
        self.output.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }

    /// `quiet_panel`'s answer to `op`, as the page gets it (`structuredContent.value`); panics on an error.
    fn op(&mut self, op: &str, args: Value) -> Value {
        let r = self.rpc("tools/call", json!({ "name": "quiet_panel", "arguments": { "op": op, "args": args } }));
        assert_ne!(r["result"]["isError"], true, "{op}: {r}");
        r["result"]["structuredContent"]["value"].clone()
    }
    fn op_err(&mut self, op: &str, args: Value) -> String {
        let r = self.rpc("tools/call", json!({ "name": "quiet_panel", "arguments": { "op": op, "args": args } }));
        assert_eq!(r["result"]["isError"], true, "{op} should fail: {r}");
        r.to_string()
    }

    /// The library's one top folder, as the panel names it, and its page titled `title`.
    fn root(&mut self) -> String { self.op("roots", json!({}))[0]["path"].as_str().unwrap().to_string() }
    fn page(&mut self, title: &str) -> String {
        let root = self.root();
        let list = self.op("list", json!({ "root": root }));
        list.as_array().unwrap().iter().find(|e| e["title"] == title).unwrap_or_else(|| panic!("no {title} in {list}"))["path"].as_str().unwrap().to_string()
    }
    fn changes(&mut self) -> Vec<String> {
        self.op("changes", json!({}))["paths"].as_array().unwrap().iter().map(|p| p.as_str().unwrap().to_string()).collect()
    }
}

#[test]
fn serves_the_panel_over_mcp() {
    let mut app = App::start("mcp");
    let init = app.rpc("initialize", json!({ "protocolVersion": "2025-06-18", "capabilities": {} }));
    assert_eq!(init["result"]["capabilities"]["extensions"]["openai/mentions"]["searchTool"], "search_notes", "{init}");
    assert!(init["result"]["capabilities"]["resources"].is_object());
    let tools = app.rpc("tools/list", json!({}));
    let tools = tools["result"]["tools"].as_array().unwrap();
    let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert!(names.contains(&"open_quiet") && names.contains(&"search_notes"), "{names:?}");
    // the page's own tool: the host lets only the app call it
    let own = tools.iter().find(|t| t["name"] == "quiet_panel").expect("quiet_panel listed");
    assert_eq!(own["_meta"]["ui"]["visibility"], json!(["app"]));
    let open = tools.iter().find(|t| t["name"] == "open_quiet").unwrap();
    assert_eq!(open["_meta"]["openai/ui"]["entrypoints"][0]["type"], "thread");
    let listed = app.rpc("resources/list", json!({}));
    assert_eq!(listed["result"]["resources"][0]["mimeType"], "text/html;profile=mcp-app");
    // the page: the build's one file as it is, no domains to reach, asked for again each time
    let page = app.rpc("resources/read", json!({ "uri": "ui://quiet/panel" }));
    let c = &page["result"]["contents"][0];
    assert_eq!(c["text"], PAGE);
    assert_eq!(c["_meta"]["ui"]["csp"], json!({ "connectDomains": [], "resourceDomains": [] }));
    assert_eq!(c["_meta"]["openai/ui"]["preferredDisplayMode"], "fullscreen");
    assert_eq!(page["result"]["ttlMs"], 0, "the host asks for the page again each time (a newer build keeps the URI)");
    // open_quiet tells the next boot what to show.
    let opened = app.rpc("tools/call", json!({ "name": "open_quiet", "arguments": { "path": "Plan" } }));
    assert_eq!(opened["result"]["structuredContent"]["path"], "Plan");
    let boot = app.op("boot", json!({}));
    assert_eq!((boot["open"].as_str(), boot["api"].as_u64()), (Some("Plan"), Some(2)), "{boot}");
    let found = app.rpc("tools/call", json!({ "name": "search_notes", "arguments": { "query": "ship panel" } }));
    let item = &found["result"]["structuredContent"]["items"][0];
    assert_eq!((item["type"].as_str(), item["name"].as_str()), (Some("resource_link"), Some("Plan")), "{found}");
    let uri = item["uri"].as_str().unwrap().to_string();
    assert!(uri.starts_with("quiet://doc/"));
    let doc = app.rpc("resources/read", json!({ "uri": uri }));
    assert!(doc["result"]["contents"][0]["text"].as_str().unwrap().contains("Ship the panel."), "{doc}");
    // open_in_quiet hands a quietmd:// link over (here: to the log).
    let shown = app.rpc("tools/call", json!({ "name": "open_in_quiet", "arguments": { "path": "Plan" } }));
    assert_eq!(shown["result"]["isError"], false, "{shown}");
    assert!(std::fs::read_to_string(app.lib.join("open.log")).unwrap().starts_with("quietmd://"));
    assert!(app.op_err("nonsense", json!({})).contains("nonsense"));
}

#[test]
fn reads_and_writes_pages() {
    let mut app = App::start("pages");
    let root = app.root();
    let plan = app.page("Plan");
    let _ = app.changes();
    // open, save over the gen read, the panel's own save no news
    let o = app.op("open", json!({ "path": plan }));
    let text = o["text"].as_str().unwrap();
    assert!(text.contains("Ship the panel."), "{o}");
    let edited = text.replace("Ship the panel.", "Ship the panel today.");
    let s = app.op("save", json!({ "path": plan, "text": edited, "gen": o["gen"] }));
    assert!(s["merged"].is_null(), "{s}");
    assert!(app.op("open", json!({ "path": plan }))["text"].as_str().unwrap().contains("today"));
    assert!(!app.changes().contains(&plan), "its own save");
    // a page made, renamed, pinned; a picture put beside it and read back
    let made = app.op("create", json!({ "folder": root, "title": "Notes", "kind": "file" }));
    let notes = made["path"].as_str().unwrap().to_string();
    let renamed = app.op("rename", json!({ "path": notes, "title": "Journal" }));
    let notes = renamed.as_str().unwrap().to_string();
    app.op("pin", json!({ "path": notes, "on": true }));
    let list = app.op("list", json!({ "root": root }));
    assert!(list.as_array().unwrap().iter().any(|e| e["title"] == "Journal" && e["pinned"] == true), "{list}");
    let src = app.op("putAsset", json!({ "doc": notes, "name": "dot.png", "data": B64.encode(b"\x89PNG") }));
    let src = src.as_str().unwrap().to_string();
    assert!(src.starts_with(".assets/"), "{src}");
    let got = app.op("asset", json!({ "doc": notes, "src": src }));
    assert_eq!((got["data"].as_str(), got["type"].as_str()), (Some(B64.encode(b"\x89PNG").as_str()), Some("image/png")));
    assert!(app.op_err("asset", json!({ "doc": notes, "src": "../../../etc/hosts" })).contains("not in"));
    // a change made outside (the desktop, `quiet`): news
    let _ = app.changes();
    let rel = app.op("list", json!({ "root": root })).as_array().unwrap().iter().find(|e| e["title"] == "Plan").unwrap()["path"].clone();
    assert_eq!(rel, json!(plan));
    std::thread::sleep(std::time::Duration::from_millis(20));
    let file = std::fs::read_dir(&app.lib).unwrap().filter_map(|e| e.ok()).map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x == "xml") && std::fs::read_to_string(p).unwrap_or_default().contains("today")).expect("Plan's file");
    let raw = std::fs::read_to_string(&file).unwrap();
    std::fs::write(&file, raw.replace("today", "tomorrow")).unwrap();
    assert!(app.changes().contains(&plan), "an outside edit");
    // trash and back
    app.op("trash", json!({ "paths": [notes] }));
    let trashed = app.op("listTrash", json!({ "root": root }));
    let t = trashed.as_array().unwrap().iter().find(|e| e["title"] == "Journal").unwrap_or_else(|| panic!("{trashed}"))["path"].as_str().unwrap().to_string();
    // restore's answer: whether it landed at the top (its parent gone); here it was at the top already
    assert_eq!(app.op("restore", json!({ "path": t })), json!(false));
    assert!(app.op("list", json!({ "root": root })).as_array().unwrap().iter().any(|e| e["title"] == "Journal"), "back");
    // search
    let hits = app.op("search", json!({ "query": "tomorrow" }));
    assert_eq!(hits[0]["path"], json!(plan), "{hits}");
}

#[test]
fn reads_and_writes_tables() {
    use fdl_core::api::table::{Dirty, Doc, Op, Value as Cell, sample, sqlite, wire};
    let mut app = App::start("tables");
    let plan = app.page("Plan");
    let real = app.lib.join("书单.sqlite");
    sqlite::create(&real, &sample::demo(fdl_core::api::table::field::now())).unwrap();
    let table = |app: &mut App, call: &str, path: &str, query: Value, body: &[u8]| app.op("table", json!({ "call": call, "path": path, "doc": plan, "query": query, "body": B64.encode(body) }));
    let bytes = |r: &Value| B64.decode(r["body"].as_str().unwrap()).unwrap();
    // a table a page embeds, by its src relative to the page
    let r = table(&mut app, "load", "书单.sqlite", json!([]), b"");
    assert_eq!(r["status"], 200, "{r}");
    let (base, _) = wire::decode(&bytes(&r)).unwrap();
    assert_eq!(Doc::new(base.clone()).base, Doc::new(sqlite::load(&real).unwrap()).base);
    let stamp = String::from_utf8(bytes(&table(&mut app, "stamp", "书单.sqlite", json!([]), b""))).unwrap();
    assert_eq!(stamp, sqlite::stamp(&real).unwrap().to_string());
    assert_eq!(table(&mut app, "load", "没有.sqlite", json!([]), b"")["status"], 404);
    assert!(app.op_err("table", json!({ "call": "load", "path": "../../x.sqlite", "doc": plan, "body": "" })).contains("not in"));
    // save over the stamp read; a stale stamp: 409, the file untouched
    let mut doc = Doc::new(base);
    let (t, rec, f) = { let t = &doc.base.tables[0]; (t.id, t.records[0].id, t.fields[0].id) };
    doc.run_in(t, vec![Op::SetCells(vec![(rec, f, Cell::Text("三体".into()))])]);
    let r = table(&mut app, "save", "书单.sqlite", json!([["base", stamp]]), &wire::encode(&doc.base, &doc.dirty));
    assert_eq!(r["status"], 200, "{r}");
    assert_eq!(sqlite::load(&real).unwrap().tables[0].record(rec).unwrap().get(f), &Cell::Text("三体".into()));
    assert_eq!(r["stamp"].as_str(), Some(sqlite::stamp(&real).unwrap().to_string().as_str()));
    doc.dirty = Dirty::default();
    doc.run_in(t, vec![Op::SetCells(vec![(rec, f, Cell::Text("球状闪电".into()))])]);
    let body = wire::encode(&doc.base, &doc.dirty);
    assert_eq!(table(&mut app, "save", "书单.sqlite", json!([["base", stamp]]), &body)["status"], 409);
    assert_eq!(sqlite::load(&real).unwrap().tables[0].record(rec).unwrap().get(f), &Cell::Text("三体".into()));
    assert_eq!(table(&mut app, "save", "书单.sqlite", json!([["base", "*"]]), &body)["status"], 200);
    // replace: cells' text, counted
    let r = table(&mut app, "replace", "书单.sqlite", json!([["from", "球状闪电"], ["to", "流浪地球"]]), b"");
    assert_eq!((r["status"].as_u64(), r["count"].as_u64()), (Some(200), Some(1)), "{r}");
    // a 数据库 page by its own path
    let root = app.root();
    let list = app.op("list", json!({ "root": root }));
    if let Some(page) = list.as_array().unwrap().iter().find(|e| e["kind"] == "table").and_then(|e| e["path"].as_str()) {
        let r = app.op("table", json!({ "call": "load", "path": page, "body": "" }));
        assert_eq!(r["status"], 200, "{r}");
    }
}
