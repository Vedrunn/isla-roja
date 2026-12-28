"""Stage 5 (Blender, for its picture formats): blender -b --factory-startup -P pack.py -- <repo> <work dir> [unpack]
unpack: calvin_cloth.webp -> cloth_old.npy for paint_cloth.py. Otherwise: the three painted layers -> assets/people/calvin/{cloth,head,gear}.webp (colour) and *_d.webp
(a grey strip: the normal's x, its y, the roughness or for hair how solid it is), which src/heroskinworker.js reads."""
import bpy, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tex import nearest
a = sys.argv[sys.argv.index("--") + 1:]; REPO, WORK = a[:2]
if "unpack" in a:
    im = bpy.data.images.load(REPO + "/assets/people/calvin_cloth.webp"); im.colorspace_settings.name = "Non-Color"; w, h = im.size; p = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(p); np.save(WORK + "/cloth_old.npy", np.round(p.reshape(h, w, 4)[..., :3] * 255).astype(np.uint8)); sys.exit(0)
out = REPO + "/assets/people/calvin/"; os.makedirs(out, exist_ok=True); sc = bpy.context.scene; sc.view_settings.view_transform = 'Raw'; s = sc.render.image_settings; s.file_format = 'WEBP'
def save(path, A, q, bw=False):     # A: 0..255, row 0 at the bottom
    H, W = A.shape[:2]; im = bpy.data.images.new("x", W, H, float_buffer=False); im.colorspace_settings.name = "Non-Color"; px = np.ones((H, W, 4), np.float32); px[..., :3] = (A if A.ndim == 3 else A[..., None]) / 255.; im.pixels.foreach_set(px.ravel()); im.filepath_raw = path; im.file_format = 'WEBP'; im.save(quality=q); bpy.data.images.remove(im); print("%-34s %5d KB" % (os.path.basename(path), os.path.getsize(path) // 1024))
only = [x for x in a[2:] if x in ("cloth", "head", "gear")] or ["cloth", "head", "gear"]
for name in only:
    if name == "head":
        z = np.load(WORK + "/skin1.npz"); yy, xx = nearest(z["m"]); z = {k: z[k][yy, xx] for k in ("col", "rough", "nx", "ny")}
    else: z = np.load(WORK + ("/layer0.npz" if name == "cloth" else "/layer2.npz"))
    n = lambda v: np.clip(np.round(v * 127.5 + 127.5), 0, 255); save(out + name + ".webp", z["col"].astype(np.float32), 88); save(out + name + "_d.webp", np.concatenate([n(z["nx"]), n(z["ny"]), z["rough"].astype(np.float32)], 0), 90)
