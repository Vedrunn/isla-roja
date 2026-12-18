"""Measure a .pbin(.b64) person: where the eyes, crown, knuckles, soles and shoulders are (game space, metres).
blender -b --python-exit-code 1 -P measure_pbin.py -- path/to/calvin.pbin.b64"""
import sys, json, struct, gzip, base64
import numpy as np


def load(path):
    raw = open(path, "rb").read()
    if path.endswith(".b64"):
        raw = gzip.decompress(base64.b64decode(b"".join(raw.split())))
    assert raw[:4] == b"PEOP"
    ver, jl = struct.unpack("<II", raw[4:12])
    js = json.loads(raw[12:12 + jl]); base = 12 + jl
    L = js["lods"][0]; n = L["verts"]; o = L["off"]
    pos = np.frombuffer(raw, "<f4", n * 3, base + o["position"]).reshape(n, 3)
    mat = np.frombuffer(raw, "u1", n, base + o["mat"])
    bi = np.frombuffer(raw, "u1", n * 4, base + o["skinIndex"]).reshape(n, 4)
    bw = np.frombuffer(raw, "u1", n * 4, base + o["skinWeight"]).reshape(n, 4)
    return js, pos, mat, bi, bw


js, pos, mat, bi, bw = load(sys.argv[sys.argv.index("--") + 1])
names = [m["name"] for m in js["materials"]]
out = {"verts": len(pos), "bbox": [pos.min(0).round(4).tolist(), pos.max(0).round(4).tolist()]}
for i, nm in enumerate(names):
    m = mat == i
    if m.any():
        out[nm] = {"n": int(m.sum()), "min": pos[m].min(0).round(4).tolist(), "max": pos[m].max(0).round(4).tolist()}
eye = pos[mat == names.index("eye")]
if len(eye):
    out["eye_L"] = eye[eye[:, 0] > 0].mean(0).round(4).tolist()
skin = pos[mat == 0]
head = skin[skin[:, 1] > 1.45]
out["skin_head_top"] = float(head[:, 1].max()) if len(head) else None
out["skin_head_front_z"] = float(head[:, 2].max()) if len(head) else None
out["chin_y"] = float(skin[(skin[:, 1] > 1.35) & (np.abs(skin[:, 0]) < 0.02) & (skin[:, 2] > 0.05)][:, 1].min())
# left hand: vertices mostly on bone 8
hand = pos[(bi[:, 0] == 8) & (bw[:, 0] > 200)]
out["hand_L"] = {"min": hand.min(0).round(4).tolist(), "max": hand.max(0).round(4).tolist(), "mean": hand.mean(0).round(4).tolist()}
out["shoulder_width"] = float(np.ptp(pos[(pos[:, 1] > 1.30) & (pos[:, 1] < 1.45)][:, 0]))
feet = pos[pos[:, 1] < 0.05]
out["feet"] = {"min": feet.min(0).round(4).tolist(), "max": feet.max(0).round(4).tolist()}
print("MEASURE" + json.dumps(out))
