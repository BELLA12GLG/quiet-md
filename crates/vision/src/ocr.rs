//! The text in a picture, so a screenshot or a scanned page is found by the words in it. On macOS
//! the system's Vision does it (Chinese, English, Japanese, Korean; nothing to download); elsewhere
//! there is none yet (docs/design/image-search.md §7: PP-OCRv5 for Windows and Linux) and pictures
//! are found by what they show only.

use std::path::Path;

/// Whether `read` can find text on this system.
pub const AVAILABLE: bool = cfg!(target_os = "macos");

/// The lines of text in the picture at `path`, top to bottom, joined by line breaks; empty when it
/// has none or can't be read. Takes 0.1–1 s: call it off the main thread.
#[cfg(target_os = "macos")]
pub fn read(path: &Path) -> String {
    use objc2::AnyThread as _;
    use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};
    objc2::rc::autoreleasepool(|_| {
        let Some(url) = NSURL::from_file_path(path) else { return String::new() };
        let req = VNRecognizeTextRequest::new();
        req.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
        req.setUsesLanguageCorrection(true);
        let langs: Vec<_> = ["zh-Hans", "zh-Hant", "en-US", "ja-JP", "ko-KR"].iter().map(|l| NSString::from_str(l)).collect();
        req.setRecognitionLanguages(&NSArray::from_retained_slice(&langs));
        req.setAutomaticallyDetectsLanguage(true);
        // SAFETY: an empty options dictionary is of the type asked for.
        let handler = unsafe { VNImageRequestHandler::initWithURL_options(VNImageRequestHandler::alloc(), &url, &NSDictionary::new()) };
        let r: &VNRequest = &req;
        if handler.performRequests_error(&NSArray::from_slice(&[r])).is_err() { return String::new() }
        let mut lines = vec![];
        for o in req.results().iter().flat_map(|a| a.iter()) {
            if let Some(t) = o.topCandidates(1).firstObject() { lines.push(t.string().to_string()) }
        }
        lines.join("\n")
    })
}

#[cfg(not(target_os = "macos"))]
pub fn read(_path: &Path) -> String { String::new() }
