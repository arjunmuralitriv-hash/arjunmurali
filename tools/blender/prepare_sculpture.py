"""Prepare a sculpture scan for the dust-to-stone prototype.

Run with Blender, never from inside the folder that holds the downloaded model:

  blender --background --factory-startup --python tools/blender/prepare_sculpture.py -- \
      <input.glb> <template.html> <output.html> [--tris 26000] [--flip] [--turn DEG] [--note "caption"]

It imports the model, welds and decimates it, stands it upright along its longest
axis, scales it to a fixed height, and writes a copy of the HTML template with the
mesh embedded (positions as int16, normals as int8, indices as uint16, base64).
"""
import argparse
import base64
import json
import sys

import bmesh
import bpy
import numpy as np

HEIGHT = 2.8  # world units, matching the stand-in column in the prototype


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("input")
    p.add_argument("template")
    p.add_argument("output")
    p.add_argument("--tris", type=int, default=26000)
    p.add_argument("--up", choices=["pca", "z", "y"], default="pca",
                   help="which way is up in the source: guess from the longest axis, or trust its Z or Y axis")
    p.add_argument("--flip", action="store_true", help="turn the model upside down")
    p.add_argument("--turn", type=float, default=0.0, help="degrees to rotate about the vertical axis")
    p.add_argument("--note", default="")
    return p.parse_args(argv)


def main():
    a = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if a.input.lower().endswith(".stl"):
        bpy.ops.wm.stl_import(filepath=a.input)
    else:
        bpy.ops.import_scene.gltf(filepath=a.input)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit("no mesh found in " + a.input)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # scans are split along texture seams; weld them so decimation and normals behave
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    source_tris = len(obj.data.polygons)

    if source_tris > a.tris:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = a.tris / source_tris
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()

    me = obj.data
    n = len(me.vertices)
    pos = np.empty(n * 3, dtype=np.float64)
    nrm = np.empty(n * 3, dtype=np.float64)
    me.vertices.foreach_get("co", pos)
    me.vertices.foreach_get("normal", nrm)
    pos = pos.reshape(-1, 3)
    nrm = nrm.reshape(-1, 3)
    idx = np.empty(len(me.polygons) * 3, dtype=np.int64)
    me.polygons.foreach_get("vertices", idx)
    if n > 65535:
        raise SystemExit(f"{n} vertices is too many for 16-bit indices; lower --tris")

    centre = pos.mean(axis=0)
    pos = pos - centre
    if a.up == "pca":
        # stand it up: longest axis becomes vertical
        _, vecs = np.linalg.eigh(np.cov(pos.T))          # columns, smallest variance first
        rot = np.stack([vecs[:, 1], vecs[:, 2], vecs[:, 0]])  # rows: new x, new y (longest), new z
        if np.linalg.det(rot) < 0:
            rot[0] = -rot[0]
    elif a.up == "z":
        # the scan is already upright with Z up (Blender's convention); the web uses Y up
        rot = np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]])
    else:
        rot = np.eye(3)
    if a.flip:
        rot[1] = -rot[1]
        rot[0] = -rot[0]
    t = np.radians(a.turn)
    spin = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
    rot = spin @ rot
    pos = pos @ rot.T
    nrm = nrm @ rot.T

    lo, hi = pos.min(axis=0), pos.max(axis=0)
    pos = (pos - (lo + hi) / 2) * (HEIGHT / (hi[1] - lo[1]))
    extent = float(np.abs(pos).max())

    b64 = lambda arr: base64.b64encode(arr.tobytes()).decode("ascii")
    payload = {
        "extent": extent,
        "pos": b64(np.round(pos / extent * 32767).astype("<i2")),
        "nrm": b64(np.round(np.clip(nrm, -1, 1) * 127).astype("i1")),
        "idx": b64(idx.astype("<u2")),
        "note": a.note,
    }
    with open(a.template, encoding="utf-8") as f:
        html = f.read()
    marker = "<!--SCULPT-->"
    if marker not in html:
        raise SystemExit("template has no " + marker + " marker")
    html = html.replace(marker, "<script>window.SCULPT=" + json.dumps(payload) + "</script>")
    with open(a.output, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"PREPARED source_tris={source_tris} tris={len(idx) // 3} verts={n} "
          f"size_xyz={np.round(pos.max(axis=0) - pos.min(axis=0), 2).tolist()} html_bytes={len(html.encode('utf-8'))}")


main()
