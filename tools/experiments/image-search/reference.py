"""PyTorch's SigLIP 2 vectors for a few pictures and queries, for crates/vision/examples/check.rs to compare with.
python reference.py <model dir> <out.json> <picture>..."""
import json, sys
import torch
from PIL import Image
from transformers import AutoModel, AutoProcessor

d, out, pics = sys.argv[1], sys.argv[2], sys.argv[3:]
m, p = AutoModel.from_pretrained(d).eval(), AutoProcessor.from_pretrained(d)
qs = ["企鹅", "a red rose", "博物馆展柜里的针灸铜人", "lightning bolt"]
with torch.no_grad():
    iv = m.get_image_features(**p(images=[Image.open(x).convert("RGB") for x in pics], return_tensors="pt"))
    tv = m.get_text_features(**p(text=qs, padding="max_length", max_length=64, return_tensors="pt"))
    iv, tv = [getattr(x, "pooler_output", x) for x in (iv, tv)]
    iv, tv = iv / iv.norm(dim=-1, keepdim=True), tv / tv.norm(dim=-1, keepdim=True)
json.dump({"images": dict(zip(pics, iv.tolist())), "texts": dict(zip(qs, tv.tolist()))}, open(out, "w"))
