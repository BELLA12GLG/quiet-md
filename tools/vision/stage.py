"""Builds the files of local picture search's model (docs/design/image-search.md §5) for download.quiet.md
from the upstream checkpoint, and writes the catalog the app compiles in (packaging/models.json).

  python stage.py <checkpoint dir> --out <dir> [--catalog packaging/models.json]

<checkpoint dir> is google/siglip2-base-patch16-256 as published (Hugging Face or ModelScope: config.json,
tokenizer.json, model.safetensors). The weights are stored as float16 (half the size; the app widens them
to float32 when it loads them) and cut into parts of at most 200 MB, as R2 takes one file of at most 300 MB
through wrangler; the app joins them and checks the whole file's SHA-256 too. Each part's name carries its
own hash, so a published file never changes: a new build of the model is new names.
"""
import argparse, hashlib, json, os, shutil, sys
from safetensors.numpy import load_file, save_file
import numpy as np

MODEL = "siglip2-base-patch16-256"
PART = 200 * 1000 * 1000

def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()

a = argparse.ArgumentParser()
a.add_argument("src"); a.add_argument("--out", required=True); a.add_argument("--catalog")
o = a.parse_args()
os.makedirs(o.out, exist_ok=True)
files = []
for name in ["config.json", "tokenizer.json"]:
    shutil.copy(os.path.join(o.src, name), os.path.join(o.out, name))
w = {k: (v.astype(np.float16) if v.dtype == np.float32 else v) for k, v in load_file(os.path.join(o.src, "model.safetensors")).items()}
whole = os.path.join(o.out, "model.safetensors")
save_file(w, whole, metadata={"format": "pt"})
for name in ["config.json", "tokenizer.json", "model.safetensors"]:
    p = os.path.join(o.out, name)
    e = {"name": name, "size": os.path.getsize(p), "sha256": sha(p), "parts": []}
    with open(p, "rb") as f:
        i = 0
        while chunk := f.read(PART):
            h = hashlib.sha256(chunk).hexdigest()
            part = f"{h[:16]}-{name}.{i}"
            with open(os.path.join(o.out, part), "wb") as g: g.write(chunk)
            e["parts"].append({"name": part, "size": len(chunk), "sha256": h})
            i += 1
    files.append(e)
cat = {"id": MODEL, "license": "Apache-2.0", "source": "https://huggingface.co/google/siglip2-base-patch16-256", "files": files}
if o.catalog:
    with open(o.catalog, "w") as f: json.dump(cat, f, indent=1); f.write("\n")
print(json.dumps({"size": sum(e["size"] for e in files), "parts": sum(len(e["parts"]) for e in files)}))
