//! Cloud sync's HTTP: NSURLSession on iOS (the system's proxy, VPN and cellular settings apply;
//! taken from the GPUI app's `src/url_session.rs`), ureq elsewhere (`local::http_for`).
use fdl_core::remote::Http;
use std::sync::Arc;

pub type SharedHttp = Arc<dyn Http + Send + Sync>;

#[cfg(not(target_os = "ios"))]
pub fn for_base(base: &str) -> SharedHttp { fdl_core::remote::cloud::local::http_for(base, None) }

#[cfg(target_os = "ios")]
pub fn for_base(_base: &str) -> SharedHttp { Arc::new(ns::NsHttp::new()) }

#[cfg(target_os = "ios")]
mod ns {
    use objc2_foundation::{NSData, NSError, NSHTTPURLResponse, NSMutableURLRequest, NSString, NSURL, NSURLResponse, NSURLSession, NSURLSessionConfiguration};
    use std::sync::mpsc;

    /// One NSURLSession for the whole run, so its connections stay open between a sync's
    /// requests. No cookies, no cache: the API is reached with a bearer token. Blocks the
    /// calling thread, never the main one.
    pub struct NsHttp { session: objc2::rc::Retained<NSURLSession> }

    // SAFETY: NSURLSession is documented as thread-safe; the struct holds nothing else.
    unsafe impl Send for NsHttp {}
    unsafe impl Sync for NsHttp {}

    impl NsHttp {
        pub fn new() -> Self {
            let config = NSURLSessionConfiguration::ephemeralSessionConfiguration();
            config.setTimeoutIntervalForRequest(30.);
            config.setTimeoutIntervalForResource(300.);
            config.setHTTPShouldSetCookies(false);
            NsHttp { session: NSURLSession::sessionWithConfiguration(&config) }
        }
    }

    impl fdl_core::remote::Http for NsHttp {
        fn send(&self, req: fdl_core::remote::Request) -> fdl_core::remote::Result<fdl_core::remote::Response> {
            use fdl_core::remote::{Error, Response};
            objc2::rc::autoreleasepool(|_| {
                let url = NSURL::URLWithString(&NSString::from_str(&req.url)).ok_or_else(|| Error::Other(format!("{}: not a URL", req.url)))?;
                let r = NSMutableURLRequest::requestWithURL(&url);
                r.setHTTPMethod(&NSString::from_str(&req.method));
                r.setValue_forHTTPHeaderField(Some(&NSString::from_str(concat!("Quiet/", env!("CARGO_PKG_VERSION")))), &NSString::from_str("User-Agent"));
                for (k, v) in &req.headers { r.setValue_forHTTPHeaderField(Some(&NSString::from_str(v)), &NSString::from_str(k)); }
                if let Some(b) = &req.body { r.setHTTPBody(Some(&NSData::with_bytes(b))); }
                let (tx, rx) = mpsc::channel::<fdl_core::remote::Result<Response>>();
                let done = block2::RcBlock::new(move |data: *mut NSData, resp: *mut NSURLResponse, err: *mut NSError| {
                    let (data, resp, err) = unsafe { (data.as_ref(), resp.as_ref(), err.as_ref()) };
                    let got = match (err, resp.and_then(|r| r.downcast_ref::<NSHTTPURLResponse>())) {
                        (Some(e), _) => {
                            let m = e.localizedDescription().to_string();
                            // NSURLErrorDomain: no network, the host not found or not reached, timed out, TLS.
                            Err(if e.domain().to_string() == "NSURLErrorDomain" { Error::Offline(m) } else { Error::Other(m) })
                        }
                        (None, None) => Err(Error::Other("no answer".into())),
                        (None, Some(h)) => {
                            let fields = h.allHeaderFields();
                            let headers = fields.allKeys().iter().filter_map(|k| {
                                let v = fields.objectForKey(&k)?;
                                Some((k.downcast_ref::<NSString>()?.to_string(), v.downcast_ref::<NSString>()?.to_string()))
                            }).collect();
                            Ok(Response { status: h.statusCode().clamp(0, 999) as u16, headers, body: data.map(|d| d.to_vec()).unwrap_or_default() })
                        }
                    };
                    let _ = tx.send(got);
                });
                // SAFETY: the handler only reads what it is given and sends on a channel, on the session's queue.
                let task = unsafe { self.session.dataTaskWithRequest_completionHandler(&r, &done) };
                task.resume();
                rx.recv().unwrap_or_else(|_| Err(Error::Other("the request ended without an answer".into())))
            })
        }
    }
}
