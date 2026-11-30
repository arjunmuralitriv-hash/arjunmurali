"""Bake a high-poly sculpture scan down to a light web asset.

Run with Blender, never from inside the folder that holds the downloaded scan:

  blender --background --factory-startup --python tools/blender/bake_sculpture.py -- \
      --name terpsichore [--tris 48000] [--size 4096] [--yaw DEG] [--stage all|export|validate]

Output (prototypes/story/assets/<name>/):
  mesh.json, pos.bin, nrm.bin, uv.bin, idx.bin   low mesh, split at UV seams
  normal.jpg/.png   tangent-space normal map, OpenGL (+Y) convention; normal_2k.jpg
  ao.jpg/.png       ambient occlusion, greyscale, linear values; ao_2k.jpg
  albedo.jpg/.png   base colour, sRGB, only when the scan has a textured material; albedo_2k.jpg
  preview_with_normal.png, preview_flat.png            full-figure verification renders
  preview_face.png, preview_face_reference.png         head close-up: low mesh vs original scan
  preview_feet.png, preview_feet_reference.png         feet, hem and plinth: low mesh with all maps vs scan

The high mesh keeps its own material, UVs and normals when it has them, so the
selected-to-active bake carries the scan's normal-mapped surface detail across.

Final coordinate system: Y up, right-handed, figure faces +Z, height 2.8 along Y,
bounding box centred on the origin. The axis mapping from Blender's import space is
a proper rotation (determinant +1), so winding and normal-map handedness survive.
"""
import argparse
import json
import math
import os
import struct
import sys
import time
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HEIGHT = 2.8
HEAD_FROM = 0.85  # the head is roughly the top 15% of a figure
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

PRESETS = {
    "terpsichore": {
        "input": os.path.join(ROOT, "assets-src", "cma-terpsichore", "terpsichore.glb"),
        # rows are the final x, y, z axes in Blender world coordinates: final = (bx, bz, -by),
        # the plain Z-up -> Y-up rotation (determinant +1). The older prepare_sculpture.py
        # needed (-bx, -bz, -by) only because it ignored the 180-degree turn on the GLB's
        # parent node; here the parent transform is applied on import.
        "basis": "x,z,-y",
        "yaw": 0.0,
        "face_turn": 70.0,  # her head is turned to her right
        "credit": "Terpsichore Lyran, Antonio Canova, 1816. The Cleveland Museum of Art, CC0.",
    },
    "giuliano": {
        "input": os.path.join(ROOT, "assets-src", "smk-giuliano-de-medici", "giuliano.stl"),
        # the STL is Y up already; at yaw 0 the figure faces -X, so turn it +90 degrees
        "basis": "x,y,z",
        "yaw": 90.0,
        "face_turn": -55.0,  # his head is turned to his left
        "credit": "Giuliano de' Medici, after Michelangelo. Cast scanned by SMK, "
                  "National Gallery of Denmark. Public domain.",
    },
}

# final (Y up) -> Blender (Z up): (x, y, z) -> (x, -z, y). Used only for the preview renders.
FINAL_TO_BLENDER = np.array([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]])


def log(*a):
    print("[bake]", *a, flush=True)


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--name", required=True)
    p.add_argument("--input")
    p.add_argument("--out", help="output folder (default prototypes/story/assets/<name>)")
    p.add_argument("--basis", help='final axes in Blender coordinates, e.g. "x,z,-y"')
    p.add_argument("--yaw", type=float, help="degrees about the final Y axis, applied after --basis")
    p.add_argument("--credit")
    p.add_argument("--tris", type=int, default=54000,
                   help="low triangle budget; keep the split vertex count under 65,536 for uint16")
    p.add_argument("--size", type=int, default=4096)
    p.add_argument("--margin", type=int, default=16, help="bake margin in pixels")
    p.add_argument("--cage", type=float, default=0.003, help="cage extrusion as a fraction of model height")
    p.add_argument("--raydist", type=float, default=0.015, help="max ray distance as a fraction of model height")
    p.add_argument("--face-turn", type=float,
                   help="degrees to turn the figure for the extra face-on close-up (preview_face_front*.png)")
    p.add_argument("--ao-distance", type=float, default=0.35, help="AO distance as a fraction of model height")
    p.add_argument("--samples-normal", type=int, default=8)
    p.add_argument("--samples-ao", type=int, default=96)
    p.add_argument("--detail-bias", type=float, default=4.0,
                   help="starting strength of the height-weighted decimation (0 = plain decimate)")
    p.add_argument("--head-share", type=float, default=0.24,
                   help="wanted fraction of low triangles on the top 15%% of the figure")
    p.add_argument("--uv-mode", choices=["relax", "smart"], default="relax",
                   help="relax = Smart UV charts re-unwrapped and repacked; smart = plain Smart UV Project")
    p.add_argument("--uv-angle", type=float, default=78.0, help="Smart UV angle limit in degrees")
    p.add_argument("--uv-method", choices=["ANGLE_BASED", "CONFORMAL", "MINIMUM_STRETCH"],
                   default="MINIMUM_STRETCH", help="unwrap method used on the merged charts")
    p.add_argument("--uv-min-chart", type=int, default=60,
                   help="UV charts with fewer triangles are merged into a neighbour")
    # 2.0 rather than 1.7 since the feet fix: the larger share of the map now taken by the
    # feet, hem and plinth would otherwise cost the head about 13% of its texels
    p.add_argument("--head-texel", type=float, default=2.0, help="UV scale-up for islands on the head")
    p.add_argument("--cpu", action="store_true", help="force CPU")
    p.add_argument("--stage", choices=["all", "export", "validate"], default="all",
                   help="export = mesh files and flat previews only; validate = check existing files")
    p.add_argument("--debug-dir", help="also write small map copies and four-side flat previews here")
    a = p.parse_args(argv)
    pre = PRESETS.get(a.name, {})
    if a.face_turn is None:
        a.face_turn = pre.get("face_turn", 0.0)
    for k in ("input", "basis", "yaw", "credit"):
        if getattr(a, k) is None:
            if k not in pre:
                raise SystemExit(f"--{k} is required for unknown name {a.name!r}")
            setattr(a, k, pre[k])
    if a.out is None:
        a.out = os.path.join(ROOT, "prototypes", "story", "assets", a.name)
    return a


# ---------------------------------------------------------------- orientation

def basis_matrix(spec):
    axes = {"x": 0, "y": 1, "z": 2}
    m = np.zeros((3, 3))
    parts = [s.strip().lower() for s in spec.split(",")]
    if len(parts) != 3:
        raise SystemExit("bad --basis " + spec)
    for row, s in enumerate(parts):
        sign = -1.0 if s.startswith("-") else 1.0
        m[row, axes[s.lstrip("+-")]] = sign
    return m


def final_rotation(a):
    m = basis_matrix(a.basis)
    det = float(np.linalg.det(m))
    log(f"basis {a.basis} determinant {det:+.0f}")
    if det < 0:
        # a mirrored mapping would flip winding and normal-map handedness: refuse it
        raise SystemExit("--basis is a mirror (determinant -1); give a proper rotation")
    t = math.radians(a.yaw)
    yaw = np.array([[math.cos(t), 0, math.sin(t)], [0, 1, 0], [-math.sin(t), 0, math.cos(t)]])
    r = yaw @ m
    assert abs(np.linalg.det(r) - 1.0) < 1e-9
    return r


# ---------------------------------------------------------------- mesh prep

def activate(obj, also=()):
    bpy.ops.object.select_all(action="DESELECT")
    for o in also:
        o.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def drop_custom_normals(me):
    att = me.attributes.get("custom_normal")
    if att is not None:
        me.attributes.remove(att)


def shade_smooth(me):
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    drop_custom_normals(me)
    me.update()


def vertex_coords(me):
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def weld(me, dist):
    bm = bmesh.new()
    bm.from_mesh(me)
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    after = len(bm.verts)
    bm.to_mesh(me)
    bm.free()
    return before, after


def principled(mat):
    if mat is None or not mat.use_nodes:
        return None
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def inspect_material(obj):
    """Report whether the scan's own material carries a wired, non-colour normal map."""
    textured = False
    for mat in obj.data.materials:
        bsdf = principled(mat)
        if bsdf is None:
            continue
        info = [f"material {mat.name!r}:"]
        nrm = bsdf.inputs["Normal"]
        if nrm.is_linked and nrm.links[0].from_node.type == "NORMAL_MAP":
            nm = nrm.links[0].from_node
            col = nm.inputs["Color"]
            if col.is_linked and col.links[0].from_node.type == "TEX_IMAGE" and col.links[0].from_node.image:
                img = col.links[0].from_node.image
                if img.colorspace_settings.name != "Non-Color":
                    log(f"normal image {img.name!r} was {img.colorspace_settings.name}; setting Non-Color")
                    img.colorspace_settings.name = "Non-Color"
                info.append(f"normal map wired ({nm.space}, strength {nm.inputs['Strength'].default_value:g}, "
                            f"image {img.size[0]}x{img.size[1]}, {img.colorspace_settings.name})")
                textured = True
            else:
                info.append("normal map node has no image")
        else:
            info.append("NO normal map wired")
        base = bsdf.inputs["Base Color"]
        if base.is_linked:
            n = base.links[0].from_node
            if n.type == "TEX_IMAGE" and n.image:
                info.append(f"base colour image {n.image.size[0]}x{n.image.size[1]} "
                            f"({n.image.colorspace_settings.name})")
                textured = True
            else:
                info.append("base colour from node " + n.type)
        met = bsdf.inputs["Metallic"]
        info.append("metallic " + ("textured" if met.is_linked else f"{met.default_value:g}"))
        log(" ".join(info))
    return textured and len(obj.data.uv_layers) > 0


def import_high(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if path.lower().endswith(".stl"):
        bpy.ops.wm.stl_import(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit("no mesh found in " + path)
    activate(meshes[0], meshes)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    # glTF imports can leave the mesh parented under transformed empties; bake the
    # full world transform into the vertices so "Blender coordinates" means world space
    bpy.context.view_layer.update()
    if obj.parent is not None:
        log(f"mesh was parented under {obj.parent.name!r}; applying its world transform")
    world = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = world
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = obj.data
    co = vertex_coords(me)
    diag = float(np.linalg.norm(co.max(0) - co.min(0)))

    textured = inspect_material(obj)
    if textured:
        # leave the scan exactly as imported: its UVs, normals and material feed the bake
        log(f"high: textured, kept unwelded with its own material, UVs and normals "
            f"({len(me.vertices)} vertices)")
    else:
        before, after = weld(me, max(1e-7, diag * 1e-6))
        shade_smooth(me)
        log(f"high: untextured, welded {before} -> {after} vertices, shaded smooth")
    tot = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("loop_total", tot)
    tris = int((tot - 2).sum())
    obj.name = "HIGH"
    log(f"high: {tris} triangles, bbox diagonal {diag:.4g}")
    return obj, tris, textured, diag


def height_fraction(points, up, lo, span):
    return (points @ up - lo) / span


def tri_heights(me, up, lo, span):
    co = vertex_coords(me)
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    return height_fraction(co[vi].reshape(-1, 3, 3).mean(1), up, lo, span)


def decimated_copy(src, ratio, group, factor, invert):
    o = src.copy()
    o.data = src.data.copy()
    bpy.context.scene.collection.objects.link(o)
    activate(o)
    mod = o.modifiers.new("decimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    if group:
        mod.vertex_group = group
        mod.vertex_group_factor = factor
        mod.invert_vertex_group = invert
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return o


BANDS = [(0.0, 0.05, "plinth"), (0.05, 0.20, "feet+hem"), (0.20, 0.50, "legs"),
         (0.50, HEAD_FROM, "torso"), (HEAD_FROM, 1.01, "head")]


def tri_geometry(me):
    co = vertex_coords(me)
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    p = co[vi].reshape(-1, 3, 3)
    area = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    ang = []
    for i in range(3):
        u, v = p[:, (i + 1) % 3] - p[:, i], p[:, (i + 2) % 3] - p[:, i]
        c = (u * v).sum(1) / np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1), 1e-30)
        ang.append(np.degrees(np.arccos(np.clip(c, -1.0, 1.0))))
    return p, area, np.min(ang, axis=0)


def band_report(me, up, lo, span, tag):
    """Triangle share against surface share per height band: a band whose triangle density
    falls far below the rest is where the decimation tears the shape."""
    p, area, minang = tri_geometry(me)
    h = height_fraction(p.mean(1), up, lo, span)
    tot_a, tot_n = float(area.sum()), len(area)
    for b0, b1, name in BANDS:
        m = (h >= b0) & (h < b1)
        dens = (m.sum() / tot_n) / max(area[m].sum() / tot_a, 1e-12)
        log(f"{tag} band {name:9s}: {int(m.sum()):6d} triangles ({m.mean() * 100:4.1f}%) on "
            f"{area[m].sum() / tot_a * 100:4.1f}% of the surface, relative density {dens:5.2f}, "
            f"slivers under 2 degrees {int((minang[m] < 2).sum())}")


def clean_low(low):
    """Remove what the collapse can leave behind: zero-area and needle triangles, loose
    parts, edges shared by more than two faces; then make every face point outward."""
    me = low.data
    _, area, minang = tri_geometry(me)
    scale = float(np.sqrt(np.median(area)))
    bm = bmesh.new()
    bm.from_mesh(me)
    n0 = len(bm.faces)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=scale * 1e-3)
    nonman = [e for e in bm.edges if len(e.link_faces) > 2]
    if nonman:
        bmesh.ops.delete(bm, geom=list({f for e in nonman for f in e.link_faces}), context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    boundary = sum(1 for e in bm.edges if e.is_boundary)
    bm.to_mesh(me)
    bm.free()
    shade_smooth(me)
    _, area2, minang2 = tri_geometry(me)
    log(f"clean: {n0} -> {len(me.polygons)} triangles, {len(nonman)} non-manifold edges removed, "
        f"{boundary} boundary edges, zero-area {int((area < scale ** 2 * 1e-6).sum())} -> "
        f"{int((area2 < scale ** 2 * 1e-6).sum())}, under 1 degree {int((minang < 1).sum())} -> "
        f"{int((minang2 < 1).sum())}")


def surface_gap(low, high, model_height, a, up):
    """How far the low surface strays from the scan, per height band, against the cage and
    the ray distance: texels whose low point lies beyond the ray distance miss the scan or
    land on a neighbouring fold."""
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromObject(high, bpy.context.evaluated_depsgraph_get())
    me = low.data
    co = vertex_coords(me)
    p, _, _ = tri_geometry(me)
    pts = np.concatenate([co, p.mean(1)])
    gap = np.array([(Vector(x) - bvh.find_nearest(Vector(x))[0]).length for x in pts.tolist()]) / model_height
    hv = pts @ up
    h = (hv - hv.min()) / (hv.max() - hv.min())
    for b0, b1, name in BANDS:
        m = (h >= b0) & (h < b1)
        if m.any():
            log(f"gap band {name:9s}: low-to-scan distance p50 {np.median(gap[m]) * 1000:.2f}, "
                f"p99 {np.percentile(gap[m], 99) * 1000:.2f}, max {gap[m].max() * 1000:.2f} "
                f"(thousandths of the height; cage {a.cage * 1000:.1f}, ray {a.raydist * 1000:.1f}), "
                f"beyond ray {(gap[m] > a.raydist).mean() * 100:.2f}%")


def make_low(a, high, source_tris, diag, up):
    base = high.copy()
    base.data = high.data.copy()
    base.name = "LOW_BASE"
    bpy.context.scene.collection.objects.link(base)
    me = base.data
    me.materials.clear()
    while me.uv_layers:  # the scan's own UVs are not wanted on the low mesh
        me.uv_layers.remove(me.uv_layers[0])
    before, after = weld(me, max(1e-7, diag * 1e-6))
    shade_smooth(me)
    log(f"low base: welded {before} -> {after} vertices")

    # the weighted collapse is not scale-invariant (a millimetre-unit scan put 86% of the
    # triangles on the head), so decimate at a fixed working height and scale back afterwards
    co = vertex_coords(me)
    work = 1.8 / float((co @ up).max() - (co @ up).min())
    me.transform(Matrix.Scale(work, 4))
    me.update()
    co = vertex_coords(me)
    hv = co @ up
    lo, span = float(hv.min()), float(hv.max() - hv.min())
    ntri = len(me.polygons)
    ratio = min(1.0, a.tris / ntri)

    plain = decimated_copy(base, ratio, None, 0.0, False)
    share_plain = float((tri_heights(plain.data, up, lo, span) > HEAD_FROM).mean())
    low = plain
    if a.detail_bias > 0 and ratio < 1.0:
        # importance by height: head highest, then the feet and the hem of the drapery, the
        # legs and torso close behind, the flat plinth lowest. An earlier profile gave everything below 35% of
        # the height a weight of 0.1: the feet and hem got 1.4% of the triangles for 13% of
        # the surface (a sixth of the legs' density), and the collapse tore them into spikes
        # that the bake then filled with black from the wrong surfaces.
        h = height_fraction(co, up, lo, span)
        imp = np.interp(h, [0.0, 0.035, 0.06, 0.30, 0.42, 0.80, HEAD_FROM, 1.0],
                        [0.3, 0.3, 0.7, 0.7, 0.6, 0.6, 1.0, 1.0])

        def attempt(contrast, low_protects):
            # the modifier's strength factor has no effect on a uniformly dense scan, so steer
            # with the spread of the weights themselves: contrast 0 is a uniform weight
            # (plain decimate), contrast 1 the full profile
            seen = 1.0 - contrast * (imp if low_protects else 1.0 - imp)
            old = base.vertex_groups.get("detail")
            if old is not None:
                base.vertex_groups.remove(old)
            vg = base.vertex_groups.new(name="detail")
            q = np.round(seen * 100).astype(np.int32)
            for level in np.unique(q):
                vg.add(np.nonzero(q == level)[0].tolist(), float(level) / 100.0, "REPLACE")
            o = decimated_copy(base, ratio, "detail", a.detail_bias, False)
            share = float((tri_heights(o.data, up, lo, span) > HEAD_FROM).mean())
            log(f"weighted decimate contrast {contrast:.3f} ({'low' if low_protects else 'high'} weight "
                f"protects): head share {share * 100:.1f}% (plain {share_plain * 100:.1f}%)")
            return o, share

        def keep(new, old):
            if old is not None:
                bpy.data.objects.remove(old[0], do_unlink=True)
            return new

        # which way the modifier reads the weights is not documented clearly: try both, keep
        # the one that really puts more triangles on the head
        best = None
        direction = True
        for d in (True, False):
            cand = attempt(1.0, d)
            if best is None or cand[1] > best[1]:
                best, direction = keep(cand, best), d
            else:
                bpy.data.objects.remove(cand[0], do_unlink=True)
        # then search for the contrast that puts the wanted share of triangles on the head
        want = max(a.head_share, share_plain)
        c_lo, c_hi, contrast = 0.0, 1.0, 1.0
        for _ in range(7):
            if abs(best[1] - want) <= 0.03 or (contrast == 1.0 and best[1] < want):
                break
            if best[1] > want:
                c_hi = contrast
            else:
                c_lo = contrast
            contrast = (c_lo + c_hi) / 2
            best = keep(attempt(contrast, direction), best)
        if best[1] > share_plain:
            bpy.data.objects.remove(plain, do_unlink=True)
            low = best[0]
        else:
            log("weighted decimate did not help; using plain decimate")
            bpy.data.objects.remove(best[0], do_unlink=True)
    bpy.data.objects.remove(base, do_unlink=True)
    low.name = "LOW"
    for g in list(low.vertex_groups):
        low.vertex_groups.remove(g)
    me = low.data
    me.transform(Matrix.Scale(1.0 / work, 4))
    lo, span = lo / work, span / work
    shade_smooth(me)
    share = float((tri_heights(me, up, lo, span) > HEAD_FROM).mean())
    log(f"low: {len(me.polygons)} triangles, {len(me.vertices)} vertices, "
        f"{share * 100:.1f}% of triangles on the top 15%")
    band_report(me, up, lo, span, "low")
    clean_low(low)
    unwrap_low(a, low, up, lo, span)
    return low


# ---------------------------------------------------------------- uvs

def loop_arrays(me):
    start = np.empty(len(me.polygons), dtype=np.int32)
    tot = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("loop_start", start)
    me.polygons.foreach_get("loop_total", tot)
    assert (tot == 3).all(), "low mesh is not all triangles"
    order = (start[:, None] + np.arange(3)[None, :]).reshape(-1)
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    uv = np.empty(len(me.loops) * 2, dtype=np.float64)
    me.uv_layers.active.data.foreach_get("uv", uv)
    return order, vi, uv.reshape(-1, 2)


def uv_islands(vi, uv):
    """Island label per triangle; vi/uv are per corner in triangle order."""
    key = np.column_stack([vi.astype(np.float64), np.round(uv, 6)])
    _, inv = np.unique(key, axis=0, return_inverse=True)
    tri = np.asarray(inv).reshape(-1, 3)
    parent = list(range(int(tri.max()) + 1))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for x, y, z in tri.tolist():
        rx, ry, rz = find(x), find(y), find(z)
        parent[ry] = rx
        parent[rz] = rx
    roots = np.array([find(i) for i in tri[:, 0].tolist()])
    _, label = np.unique(roots, return_inverse=True)
    return np.asarray(label).reshape(-1)


def uv_report(me, tag):
    order, vi, uv = loop_arrays(me)
    t = uv[order].reshape(-1, 3, 2)
    area = 0.5 * ((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1])
                  - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1]))
    label = uv_islands(vi[order], uv[order])
    n = int(label.max()) + 1
    sizes = np.bincount(label, minlength=n)
    p = vertex_coords(me)[vi[order]].reshape(-1, 3, 3)
    area3 = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    dens = np.sqrt(np.abs(area) / np.maximum(area3, 1e-20))
    q = np.percentile(dens, [5, 50, 95]) / max(float(np.median(dens)), 1e-20)
    log(f"uv {tag}: {n} islands ({int((sizes <= 4).sum())} with 4 triangles or fewer), "
        f"triangle area sum {np.abs(area).sum() * 100:.1f}% of the square, "
        f"flipped triangles {int((area < 0).sum())}, "
        f"linear texel density p5/p50/p95 = {q[0]:.2f}/{q[1]:.2f}/{q[2]:.2f}")
    return n


def merge_small_charts(me, min_tris):
    """Merge UV charts smaller than min_tris into the neighbour they share most edges with,
    then mark seams on the borders of the charts that remain."""
    order, vi, uv = loop_arrays(me)
    label = uv_islands(vi[order], uv[order])
    tri = vi[order].reshape(-1, 3)
    edge_faces = {}
    for f, (x, y, z) in enumerate(tri.tolist()):
        for p, q in ((x, y), (y, z), (z, x)):
            edge_faces.setdefault((p, q) if p < q else (q, p), []).append(f)
    pairs = np.array([fs for fs in edge_faces.values() if len(fs) == 2], dtype=np.int64)
    before = int(label.max()) + 1
    for _ in range(40):
        n = int(label.max()) + 1
        sizes = np.bincount(label, minlength=n)
        la, lb = label[pairs[:, 0]], label[pairs[:, 1]]
        cross = la != lb
        shared = {}
        for x, y in zip(la[cross].tolist(), lb[cross].tolist()):
            shared.setdefault(x, {}).setdefault(y, 0)
            shared[x][y] += 1
            shared.setdefault(y, {}).setdefault(x, 0)
            shared[y][x] += 1
        target = np.arange(n)
        taken = set()
        changed = False
        for s in np.argsort(sizes).tolist():
            if sizes[s] >= min_tris:
                break
            if s in taken or s not in shared:
                continue
            best = max(shared[s].items(), key=lambda kv: (kv[1], sizes[kv[0]]))[0]
            if target[best] != best:
                continue  # that neighbour is itself moving this pass; catch it next time
            target[s] = best
            taken.add(best)
            changed = True
        if not changed:
            break
        _, label = np.unique(target[label], return_inverse=True)
        label = np.asarray(label).reshape(-1)
    ev = np.empty(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get("vertices", ev)
    seam = np.zeros(len(me.edges), dtype=bool)
    for e, (p, q) in enumerate(ev.reshape(-1, 2).tolist()):
        fs = edge_faces.get((p, q) if p < q else (q, p), ())
        seam[e] = len(fs) == 2 and label[fs[0]] != label[fs[1]]
    me.edges.foreach_set("use_seam", seam)
    me.update()
    log(f"uv: merged small charts, {before} -> {int(label.max()) + 1} (minimum {min_tris} triangles)")


def uv_signed_area(me):
    order, vi, uv = loop_arrays(me)
    t = uv[order].reshape(-1, 3, 2)
    area = 0.5 * ((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1])
                  - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1]))
    return order, vi, uv, area


def fix_uv_folds(low, a):
    """A triangle whose UV winding disagrees with the rest of its island is folded over its
    neighbours: two pieces of surface share texels and one of them bakes the other's detail.
    Cut the folded triangles and the ring of faces around them out of their island and give
    them their own small Smart UV charts: the rest of the island keeps its layout, and the
    overlap goes. (Re-unwrapping whole islands at tighter angles did not converge: new
    folds appeared elsewhere and the islands fragmented into thousands of slivers.)
    Then mirror islands that came out wholly reversed."""
    me = low.data
    tri = None
    for step in range(4):
        order, vi, uv, area = uv_signed_area(me)
        label = uv_islands(vi[order], uv[order])
        n = int(label.max()) + 1
        signed = np.bincount(label, weights=area, minlength=n)
        folded = np.sign(area) != np.sign(signed[label])
        log(f"uv folds pass {step}: {int(folded.sum())} folded triangles in "
            f"{len(np.unique(label[folded]))} of {n} islands")
        if not folded.any():
            break
        if tri is None:
            tri = vi[order].reshape(-1, 3)
        ring = np.isin(tri, np.unique(tri[folded])).any(1)
        activate(low)
        bpy.ops.object.mode_set(mode="EDIT")
        # select in face mode through bmesh: polygon flags set in object mode are overridden
        # by the vertex selection when edit mode flushes it
        bpy.ops.mesh.select_mode(type="FACE")
        bpy.ops.mesh.select_all(action="DESELECT")
        bm = bmesh.from_edit_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in np.nonzero(ring)[0].tolist():
            bm.faces[f].select_set(True)
        bmesh.update_edit_mesh(me)
        log(f"uv folds: cutting {int(ring.sum())} faces into their own charts")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0,
                                 area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    # mirror wholly reversed islands so every island has the same handedness
    order, vi, uv, area = uv_signed_area(me)
    label = uv_islands(vi[order], uv[order])
    n = int(label.max()) + 1
    signed = np.bincount(label, weights=area, minlength=n)
    rev = signed < 0
    if rev.any():
        corner = np.repeat(label, 3)
        cu = uv[order]
        flip = rev[corner]
        cu[flip, 0] = -cu[flip, 0]
        uv[order] = cu
        me.uv_layers.active.data.foreach_set("uv", uv.reshape(-1))
        me.update()
    _, _, _, area = uv_signed_area(me)
    log(f"uv folds: mirrored {int(rev.sum())} reversed islands; {int((area < 0).sum())} reversed triangles remain")


def unwrap_low(a, low, up, lo, span):
    me = low.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    activate(low)
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if a.uv_mode == "smart":
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003,
                                 area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        uv_report(low.data, "smart project")
        return
    # 1. Smart UV with a wide angle limit only decides the charts (few, large)
    bpy.ops.uv.smart_project(angle_limit=math.radians(a.uv_angle), island_margin=0.0,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    # 2. fold slivers into the neighbouring chart, then re-unwrap each chart along its border
    #    so neither the wide projection angle nor the merging stretches it
    bpy.ops.object.mode_set(mode="OBJECT")
    merge_small_charts(low.data, a.uv_min_chart)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method=a.uv_method, fill_holes=True, correct_aspect=True, margin=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")
    fix_uv_folds(low, a)
    activate(low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")

    # 3. more texels for the head: scale its islands up before packing
    me = low.data
    order, vi, uv = loop_arrays(me)
    label = uv_islands(vi[order], uv[order])
    th = tri_heights(me, up, lo, span)
    n = int(label.max()) + 1
    mean_h = np.bincount(label, weights=th, minlength=n) / np.maximum(np.bincount(label, minlength=n), 1)
    head = mean_h > HEAD_FROM - 0.01
    if a.head_texel != 1.0 and head.any():
        corner_label = np.repeat(label, 3)
        cu = uv[order]
        cnt = np.maximum(np.bincount(corner_label, minlength=n), 1)
        centre = np.column_stack([np.bincount(corner_label, weights=cu[:, 0], minlength=n) / cnt,
                                  np.bincount(corner_label, weights=cu[:, 1], minlength=n) / cnt])
        s = np.where(head, a.head_texel, 1.0)[corner_label][:, None]
        c = centre[corner_label]
        uv[order] = c + (cu - c) * s
        me.uv_layers.active.data.foreach_set("uv", uv.reshape(-1))
        me.update()
        log(f"uv: scaled {int(head.sum())} head islands by {a.head_texel:g}")

    # 4. pack with a margin wide enough for the bake margin
    activate(low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0022,
                            shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    uv_report(low.data, "relaxed charts")


# ---------------------------------------------------------------- export

def gather(low, rot):
    """Per-corner data, deduplicated so every vertex has one position, normal and UV."""
    me = low.data
    order, vi, uv = loop_arrays(me)
    co = vertex_coords(me)
    no = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", no)
    no = no.reshape(-1, 3)

    vi = vi[order]
    uv = np.clip(uv[order], 0.0, 1.0).astype(np.float32).astype(np.float64)
    # the normal is per welded vertex, so (vertex, uv) identifies position+normal+uv
    key = np.column_stack([vi.astype(np.float64), uv])
    uniq, inverse = np.unique(key, axis=0, return_inverse=True)
    inverse = np.asarray(inverse).reshape(-1)
    src = uniq[:, 0].astype(np.int64)

    pos = co[src] @ rot.T
    nrm = no[src] @ rot.T
    lo, hi = pos.min(0), pos.max(0)
    centre = (lo + hi) / 2
    scale = HEIGHT / (hi[1] - lo[1])
    pos = (pos - centre) * scale
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-20)
    idx = inverse.reshape(-1, 3)

    # counter-clockwise from outside: signed volume must be positive
    p0, p1, p2 = pos[idx[:, 0]], pos[idx[:, 1]], pos[idx[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    volume = float((p0 * fn).sum() / 6.0)
    agree = float(((fn * (nrm[idx[:, 0]] + nrm[idx[:, 1]] + nrm[idx[:, 2]])).sum(1) > 0).mean())
    log(f"signed volume {volume:+.4f}, faces whose winding agrees with vertex normals {agree:.4f}")
    if volume < 0:
        log("winding is inward: flipping triangles")
        idx = idx[:, ::-1].copy()
        if agree >= 0.5:
            nrm = -nrm
    elif agree < 0.5:
        nrm = -nrm
    return (pos.astype("<f4"), nrm.astype("<f4"), uniq[:, 1:3].astype("<f4"), idx.astype(np.int64),
            float(scale), centre)


def export_mesh(a, pos, nrm, uv, idx, source_tris, albedo):
    os.makedirs(a.out, exist_ok=True)
    n = len(pos)
    wide = n > 65535
    nrm = nrm / np.linalg.norm(nrm, axis=1, keepdims=True)
    pos.astype("<f4").tofile(os.path.join(a.out, "pos.bin"))
    nrm.astype("<f4").tofile(os.path.join(a.out, "nrm.bin"))
    uv.astype("<f4").tofile(os.path.join(a.out, "uv.bin"))
    idx.reshape(-1).astype("<u4" if wide else "<u2").tofile(os.path.join(a.out, "idx.bin"))
    meta = {
        "name": a.name,
        "vertexCount": int(n),
        "indexCount": int(idx.size),
        "indexType": "uint32" if wide else "uint16",
        "bbox": {"min": [round(float(v), 6) for v in pos.min(0)],
                 "max": [round(float(v), 6) for v in pos.max(0)]},
        "hasUV": True,
        "normalMap": "normal.jpg",
        "aoMap": "ao.jpg",
    }
    if albedo:
        meta["albedoMap"] = "albedo.jpg"
    if a.size >= 2048 and a.size % 2048 == 0:
        meta["maps2k"] = {"normalMap": "normal_2k.jpg", "aoMap": "ao_2k.jpg"}
        if albedo:
            meta["maps2k"]["albedoMap"] = "albedo_2k.jpg"
    meta.update({"mapSize": a.size, "sourceTriangles": int(source_tris), "triangles": int(len(idx)),
                 "credit": a.credit})
    with open(os.path.join(a.out, "mesh.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    log(f"exported {n} vertices, {len(idx)} triangles -> {a.out}")


def validate(out, expect_maps=True):
    ok = True

    def check(cond, msg):
        nonlocal ok
        log(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)

    with open(os.path.join(out, "mesh.json"), encoding="utf-8") as f:
        meta = json.load(f)
    n, ni = meta["vertexCount"], meta["indexCount"]
    pos = np.fromfile(os.path.join(out, "pos.bin"), dtype="<f4")
    nrm = np.fromfile(os.path.join(out, "nrm.bin"), dtype="<f4")
    uv = np.fromfile(os.path.join(out, "uv.bin"), dtype="<f4")
    idx = np.fromfile(os.path.join(out, "idx.bin"), dtype="<u2" if meta["indexType"] == "uint16" else "<u4")
    check(pos.size == n * 3, f"pos.bin holds {pos.size // 3} vertices, mesh.json says {n}")
    check(nrm.size == n * 3, f"nrm.bin holds {nrm.size // 3} normals")
    check(uv.size == n * 2, f"uv.bin holds {uv.size // 2} uvs")
    check(idx.size == ni and ni % 3 == 0 and ni // 3 == meta["triangles"],
          f"idx.bin holds {idx.size} indices = {idx.size // 3} triangles")
    check((meta["indexType"] == "uint32") == (n > 65535), f"index type {meta['indexType']} fits {n} vertices")
    pos, nrm, uv = pos.reshape(-1, 3), nrm.reshape(-1, 3), uv.reshape(-1, 2)
    idx3 = idx.reshape(-1, 3).astype(np.int64)
    check(np.isfinite(pos).all() and np.isfinite(nrm).all() and np.isfinite(uv).all(), "all values finite")
    lo, hi = pos.min(0), pos.max(0)
    check(abs((hi[1] - lo[1]) - HEIGHT) < 1e-4, f"bbox height {hi[1] - lo[1]:.6f}")
    check(np.abs((lo + hi) / 2).max() < 1e-4, f"bbox centre {((lo + hi) / 2).round(6).tolist()}")
    check(np.allclose(lo, meta["bbox"]["min"], atol=1e-5) and np.allclose(hi, meta["bbox"]["max"], atol=1e-5),
          f"bbox matches mesh.json: {[round(float(v), 4) for v in lo]} .. {[round(float(v), 4) for v in hi]}")
    check(int(idx.max()) < n, f"max index {int(idx.max())} < {n}")
    check(len(np.unique(idx)) == n, "every vertex is referenced")
    ln = np.linalg.norm(nrm, axis=1)
    check(np.abs(ln - 1).max() < 1e-4, f"normals unit length (worst deviation {np.abs(ln - 1).max():.2e})")
    check(uv.min() >= 0 and uv.max() <= 1, f"uv range {uv.min():.4f} .. {uv.max():.4f}")
    p0, p1, p2 = pos[idx3[:, 0]], pos[idx3[:, 1]], pos[idx3[:, 2]]
    fn = np.cross(p1 - p0, p2 - p0)
    vol = float((p0 * fn).sum() / 6)
    agree = float(((fn * (nrm[idx3[:, 0]] + nrm[idx3[:, 1]] + nrm[idx3[:, 2]])).sum(1) > 0).mean())
    check(vol > 0, f"winding counter-clockwise from outside (signed volume {vol:+.4f})")
    check(agree > 0.97, f"vertex normals agree with winding on {agree * 100:.2f}% of triangles")
    log(f"INFO degenerate triangles: {int((np.linalg.norm(fn, axis=1) < 1e-12).sum())}")
    t = uv[idx3]
    ua = (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])
    log(f"INFO uv winding: {int((ua > 0).sum())} one way, {int((ua < 0).sum())} the other, "
        f"{int((ua == 0).sum())} zero-area")
    full = np.concatenate([pos, nrm, uv], axis=1)
    check(len(np.unique(full, axis=0)) == n, "no duplicate (position, normal, uv) vertices")
    if expect_maps:
        size = meta.get("mapSize")
        wanted = [(meta["normalMap"], 3, size), (meta["aoMap"], 1, size)]
        if "albedoMap" in meta:
            wanted.append((meta["albedoMap"], 3, size))
        for key, fn_ in meta.get("maps2k", {}).items():
            wanted.append((fn_, 1 if key == "aoMap" else 3, 2048))
        pngs = ["normal.png", "ao.png", "preview_with_normal.png", "preview_flat.png",
                "preview_face.png", "preview_face_reference.png", "preview_feet.png",
                "preview_feet_reference.png"]
        if "albedoMap" in meta:
            pngs.append("albedo.png")
        for fn_, comps, want in wanted:
            path = os.path.join(out, fn_)
            if not os.path.exists(path):
                check(False, fn_ + " exists")
                continue
            w, h, c = jpeg_info(path)
            check(c == comps and (want is None or (w == want and h == want)),
                  f"{fn_}: {w}x{h}, {c} component(s)")
        for fn_ in pngs:
            check(os.path.exists(os.path.join(out, fn_)), fn_ + " exists")
    for fn_ in sorted(os.listdir(out)):
        log(f"SIZE {fn_} {os.path.getsize(os.path.join(out, fn_))}")
    log("VALIDATION " + ("OK" if ok else "FAILED"))
    return ok


# ---------------------------------------------------------------- images

def write_png(path, arr):
    """arr: uint8, (h, w) grey or (h, w, 3) RGB, row 0 at the top."""
    h, w = arr.shape[:2]
    ctype = 0 if arr.ndim == 2 else 2
    raw = np.concatenate([np.zeros((h, 1), np.uint8), arr.reshape(h, -1)], axis=1).tobytes()

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ctype, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 6)))
        f.write(chunk(b"IEND", b""))


def jpeg_info(path):
    with open(path, "rb") as f:
        d = f.read()
    i = 2
    while i < len(d):
        if d[i] != 0xFF:
            i += 1
            continue
        marker = d[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", d[i + 5:i + 9])
            return w, h, d[i + 9]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        i += 2 + struct.unpack(">H", d[i + 2:i + 4])[0]
    return 0, 0, 0


def image_pixels(img):
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def save_jpeg(path, arr8, quality, grey):
    """arr8 as for write_png. The bytes are stored as given (no colour transform)."""
    scene = bpy.context.scene
    h, w = arr8.shape[:2]
    rgb = arr8 if arr8.ndim == 3 else np.repeat(arr8[:, :, None], 3, axis=2)
    px = np.ones((h, w, 4), dtype=np.float32)
    px[:, :, :3] = rgb[::-1].astype(np.float32) / 255.0
    img = bpy.data.images.new("jpeg_out", w, h, alpha=False, float_buffer=False, is_data=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(px.reshape(-1))
    img.update()
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.look = "None"
    scene.render.dither_intensity = 0.0
    s = scene.render.image_settings
    if hasattr(s, "media_type"):
        s.media_type = "IMAGE"
    s.file_format = "JPEG"
    s.color_mode = "BW" if grey else "RGB"
    s.quality = quality
    img.save_render(path, scene=scene, quality=quality)
    bpy.data.images.remove(img)
    # read it back: the JPEG must match what we meant to write
    back = bpy.data.images.load(path, check_existing=False)
    back.colorspace_settings.name = "Non-Color"
    got = image_pixels(back)[::-1, :, :3] * 255.0
    bpy.data.images.remove(back)
    diff = got - rgb.astype(np.float32)
    err = float(np.abs(diff).mean())
    # compression noise averages out; a colour transform would shift whole channels
    bias = float(np.abs(diff.mean(axis=(0, 1))).max())
    w2, h2, comps = jpeg_info(path)
    log(f"{os.path.basename(path)}: {w2}x{h2}, {comps} component(s), q{quality}, {os.path.getsize(path)} bytes, "
        f"mean abs error {err:.2f}/255, worst channel bias {bias:.2f}/255")
    if bias > 2.0 or err > 12.0:
        raise SystemExit(f"{path} does not match its source (colour management leaked into the JPEG?)")


def box_down(f, k):
    """Average k x k blocks of a float image (h, w[, c])."""
    if k == 1:
        return f
    h, w = f.shape[:2]
    return f.reshape(h // k, k, w // k, k, -1).mean(axis=(1, 3)).reshape((h // k, w // k) + f.shape[2:])


def to8(f):
    return np.clip(np.round(f * 255.0), 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- bake

def setup_cycles(force_cpu):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    device = "CPU"
    if not force_cpu:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
                try:
                    prefs.compute_device_type = kind
                except TypeError:
                    continue
                prefs.refresh_devices()
                found = [d for d in prefs.devices if d.type == kind]
                if found:
                    for d in prefs.devices:
                        d.use = d.type == kind
                    device = "GPU"
                    break
        except Exception as e:  # no GPU support in this build
            log("GPU setup failed, using CPU:", e)
    scene.cycles.device = device
    return device


def bake_maps(a, high, low, model_height, textured):
    scene = bpy.context.scene
    device = setup_cycles(a.cpu)
    log("cycles device:", device)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = a.ao_distance * model_height
    scene.cycles.use_denoising = False

    mat = bpy.data.materials.new("bake_target")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new("ShaderNodeTexImage")
    nodes.active = tex
    tex.select = True
    low.data.materials.clear()
    low.data.materials.append(mat)
    high.hide_render = False
    low.hide_render = False
    activate(low, [high])

    cage = a.cage * model_height
    ray = a.raydist * model_height
    log(f"bake: {a.size}px, margin {a.margin}px, cage extrusion {cage:.4g}, max ray distance {ray:.4g} "
        f"(model height {model_height:.4g})")

    def run(kind, fill, samples, srgb=False, **extra):
        nonlocal device
        img = bpy.data.images.new("bake_" + kind, a.size, a.size, alpha=True,
                                  float_buffer=not srgb, is_data=not srgb)
        img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        px = np.empty((a.size, a.size, 4), dtype=np.float32)
        px[:] = fill
        img.pixels.foreach_set(px.reshape(-1))
        del px
        tex.image = img
        scene.cycles.samples = samples
        kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=cage, max_ray_distance=ray,
                  margin=a.margin, margin_type="EXTEND", use_clear=False, target="IMAGE_TEXTURES",
                  save_mode="INTERNAL")
        kw.update(extra)
        t0 = time.time()
        try:
            res = bpy.ops.object.bake(**kw)
        except RuntimeError as e:
            res = {"CANCELLED"}
            log("bake error:", str(e).strip())
        if "FINISHED" not in res and device == "GPU":
            log("GPU bake failed, retrying on CPU")
            scene.cycles.device = device = "CPU"
            res = bpy.ops.object.bake(**kw)
        if "FINISHED" not in res:
            raise SystemExit(kind + " bake failed")
        dt = time.time() - t0
        log(f"{kind} bake: {dt:.1f}s on {device}, {samples} samples")
        out = image_pixels(img)
        bpy.data.images.remove(img)
        return out, dt

    times = {}
    k = a.size // 2048 if (a.size >= 2048 and a.size % 2048 == 0) else 0
    small = max(1, a.size // 512)
    if a.debug_dir:
        os.makedirs(a.debug_dir, exist_ok=True)

    def debug(name, arr8):
        if a.debug_dir:
            write_png(os.path.join(a.debug_dir, f"{a.name}_{name}_small.png"), arr8[::small, ::small])

    # alpha 0 in the fill lets us see which texels the bake touched
    npx, times["normal"] = run("NORMAL", (0.5, 0.5, 1.0, 0.0), a.samples_normal,
                               normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
    touched = npx[:, :, 3] > 0.5
    vec = npx[:, :, :3] * 2.0 - 1.0
    length = np.linalg.norm(vec, axis=2)
    bad = touched & ((np.abs(length - 1.0) > 0.25) | (vec[:, :, 2] < 0.0))
    log(f"normal map: {touched.mean() * 100:.1f}% of texels written, {int(bad.sum())} suspicious texels "
        f"({bad.sum() / max(touched.sum(), 1) * 100:.3f}% of written)")
    # rays that started inside neighbouring geometry (tight curls, between fingers) return
    # inward-facing or non-unit normals, which shade black: flatten those texels instead
    npx[bad, :3] = (0.5, 0.5, 1.0)
    nf = npx[::-1, :, :3]
    n8 = to8(nf)
    write_png(os.path.join(a.out, "normal.png"), n8)
    save_jpeg(os.path.join(a.out, "normal.jpg"), n8, 92, grey=False)
    if k:
        v = box_down(nf * 2.0 - 1.0, k)
        v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
        save_jpeg(os.path.join(a.out, "normal_2k.jpg"), to8(v * 0.5 + 0.5), 92, grey=False)
    debug("normal", n8)
    del npx, vec, length, nf, n8

    apx, times["ao"] = run("AO", (1.0, 1.0, 1.0, 0.0), a.samples_ao)
    at = apx[:, :, 3] > 0.5
    ao = apx[::-1, :, 0]
    if at.any():
        log(f"ao map: {at.mean() * 100:.1f}% written, mean {apx[:, :, 0][at].mean():.3f}, "
            f"black (<0.02) {(apx[:, :, 0][at] < 0.02).mean() * 100:.3f}%")
    a8 = to8(ao)
    write_png(os.path.join(a.out, "ao.png"), a8)
    save_jpeg(os.path.join(a.out, "ao.jpg"), a8, 85, grey=True)
    if k:
        save_jpeg(os.path.join(a.out, "ao_2k.jpg"), to8(box_down(ao, k)), 85, grey=True)
    debug("ao", a8)
    del apx, ao, a8

    if textured:
        # the diffuse colour pass is base colour x (1 - metallic): take metallic out for this bake
        undo = []
        for m in high.data.materials:
            bsdf = principled(m)
            if bsdf is None:
                continue
            sock = bsdf.inputs["Metallic"]
            for link in list(sock.links):
                undo.append((m.node_tree, link.from_socket, sock))
                m.node_tree.links.remove(link)
            undo.append((None, sock, sock.default_value))
            sock.default_value = 0.0
        cpx, times["albedo"] = run("DIFFUSE", (0.7, 0.7, 0.7, 0.0), 4, srgb=True, pass_filter={"COLOR"})
        for tree, x, y in undo[::-1]:
            if tree is None:
                x.default_value = y
            else:
                tree.links.new(x, y)
        ct = cpx[:, :, 3] > 0.5
        if ct.any():
            mean = cpx[:, :, :3][ct].mean(0)
            log(f"albedo map: {ct.mean() * 100:.1f}% written, mean sRGB {mean.round(3).tolist()}")
            cpx[:, :, :3][~ct] = mean  # neutral fill outside the islands instead of grey
        cf = cpx[::-1, :, :3]
        c8 = to8(cf)
        write_png(os.path.join(a.out, "albedo.png"), c8)
        save_jpeg(os.path.join(a.out, "albedo.jpg"), c8, 88, grey=False)
        if k:
            save_jpeg(os.path.join(a.out, "albedo_2k.jpg"), to8(box_down(cf, k)), 88, grey=False)
        debug("albedo", c8)
    times["device"] = device
    return times


# ---------------------------------------------------------------- previews

def build_preview_scene(a, pos, nrm, uv, idx, hide):
    """Rebuild the mesh from exactly what was exported, in Blender's Z-up space."""
    scene = bpy.context.scene
    for o in hide:
        o.hide_render = True
    setup_cycles(a.cpu)
    pb = pos.astype(np.float64) @ FINAL_TO_BLENDER.T
    nb = nrm.astype(np.float64) @ FINAL_TO_BLENDER.T
    me = bpy.data.meshes.new("PREVIEW")
    me.from_pydata(pb.tolist(), [], idx.tolist())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    layer = me.uv_layers.new(name="UVMap")
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    layer.data.foreach_set("uv", uv[vi].astype(np.float32).reshape(-1))
    me.update()
    me.normals_split_custom_set_from_vertices(nb.tolist())
    obj = bpy.data.objects.new("PREVIEW", me)
    scene.collection.objects.link(obj)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cam_data)
    cam.rotation_euler = (math.radians(90), 0.0, 0.0)
    scene.collection.objects.link(cam)
    scene.camera = cam

    sun_data = bpy.data.lights.new("key", "SUN")
    sun_data.energy = 4.0
    sun_data.angle = math.radians(4)
    sun = bpy.data.objects.new("key", sun_data)
    scene.collection.objects.link(sun)

    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs[0].default_value = (0.035, 0.037, 0.042, 1.0)
        bg.inputs[1].default_value = 1.0

    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    s = scene.render.image_settings
    if hasattr(s, "media_type"):
        s.media_type = "IMAGE"
    s.file_format = "PNG"
    s.color_mode = "RGB"
    return obj, cam, sun


def frame_full(cam, sun):
    scene = bpy.context.scene
    # final +Z is Blender -Y: the camera stands there and looks along +Y at the figure's front
    cam.location = (0.0, -10.0, 0.0)
    cam.data.ortho_scale = HEIGHT * 1.1
    # key from the upper right on the camera side
    sun.rotation_euler = Vector((-0.75, 0.55, -0.6)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x = 640
    scene.render.resolution_y = 800
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True


def frame_face(cam, sun, pos):
    scene = bpy.context.scene
    top = HEIGHT / 2
    head = pos[pos[:, 1] > top - HEIGHT * (1 - HEAD_FROM)]
    cx = float((head[:, 0].min() + head[:, 0].max()) / 2)
    span = HEIGHT * 0.25  # top quarter of the figure: head and shoulders
    cam.location = (cx, -10.0, top - span / 2 + 0.02)
    cam.data.ortho_scale = span * 1.08
    # raking key from the upper right, nearly side-on so small relief throws shadows
    sun.rotation_euler = Vector((-0.9, 0.28, -0.42)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000
    scene.cycles.samples = 192
    scene.cycles.use_denoising = False


def preview_material(normal_png, albedo_png=None, ao_png=None):
    mat = bpy.data.materials.new("preview")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = principled(mat)
    bsdf.inputs["Base Color"].default_value = (0.78, 0.78, 0.76, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.55
    base = None
    if albedo_png:
        img = bpy.data.images.load(albedo_png, check_existing=False)
        img.colorspace_settings.name = "sRGB"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        base = tex.outputs["Color"]
        nt.links.new(base, bsdf.inputs["Base Color"])
    if ao_png:
        img = bpy.data.images.load(ao_png, check_existing=False)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        if base is not None:
            nt.links.new(base, mix.inputs[1])
        else:
            mix.inputs[1].default_value = bsdf.inputs["Base Color"].default_value
        nt.links.new(tex.outputs["Color"], mix.inputs[2])
        nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    if normal_png:
        img = bpy.data.images.load(normal_png, check_existing=False)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.space = "TANGENT"
        nm.uv_map = "UVMap"
        nt.links.new(tex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def frame_feet(cam, sun):
    """Bottom quarter of the figure across its full width: feet, hem and plinth."""
    scene = bpy.context.scene
    y0, y1, half = -HEIGHT / 2 - 0.02, -HEIGHT / 2 + HEIGHT * 0.26, 0.68
    cam.location = (0.0, -10.0, (y0 + y1) / 2)
    cam.data.ortho_scale = 2 * half
    sun.rotation_euler = Vector((-0.6, 0.75, -0.5)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x = 1200
    scene.render.resolution_y = int(round(1200 * (y1 - y0) / (2 * half)))
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True


def render(obj, mat, path, turn=None):
    if mat is not None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    if turn is not None:
        obj.rotation_euler = (0.0, 0.0, math.radians(turn))
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log("rendered", path)


# ---------------------------------------------------------------- main

def main():
    a = parse()
    if a.stage == "validate":
        sys.exit(0 if validate(a.out) else 1)
    t_start = time.time()
    rot = final_rotation(a)
    log(f"final = R * blender, R rows {rot.round(6).tolist()} (yaw {a.yaw} deg)")
    high, source_tris, textured, diag = import_high(a.input)
    low = make_low(a, high, source_tris, diag, rot[1].copy())
    pos, nrm, uv, idx, scale, centre = gather(low, rot)
    if len(pos) > 65535:
        # the site reads idx.bin as uint16
        raise SystemExit(f"{len(pos)} vertices after the UV split exceed 65,535; lower --tris")
    model_height = HEIGHT / scale
    export_mesh(a, pos, nrm, uv, idx, source_tris, textured)
    if not validate(a.out, expect_maps=False):
        raise SystemExit("exported mesh failed validation")

    surface_gap(low, high, model_height, a, rot[1].copy())

    times = None
    if a.stage == "all":
        times = bake_maps(a, high, low, model_height, textured)

    obj, cam, sun = build_preview_scene(a, pos, nrm, uv, idx, hide=[high, low])
    flat = preview_material(None)
    frame_full(cam, sun)
    render(obj, flat, os.path.join(a.out, "preview_flat.png"))
    if a.debug_dir:
        os.makedirs(a.debug_dir, exist_ok=True)
        for turn in (90, 180, 270):
            # turning the object by T shows the side that a yaw of +T would bring to the front
            render(obj, flat, os.path.join(a.debug_dir, f"{a.name}_flat_yaw_plus_{turn}.png"), turn)
        obj.rotation_euler = (0.0, 0.0, 0.0)
    if a.stage == "all":
        mapped = preview_material(os.path.join(a.out, "normal.png"))
        render(obj, mapped, os.path.join(a.out, "preview_with_normal.png"))
        frame_face(cam, sun, pos)
        render(obj, mapped, os.path.join(a.out, "preview_face.png"))
        if a.debug_dir:
            render(obj, flat, os.path.join(a.debug_dir, f"{a.name}_face_flat.png"))
        # the same framing from the original scan with its own material, moved into the final pose
        obj.hide_render = True
        high.hide_render = False
        lin = scale * (FINAL_TO_BLENDER @ rot)
        m = Matrix.Identity(4)
        for r in range(3):
            for c in range(3):
                m[r][c] = lin[r, c]
        off = -scale * (FINAL_TO_BLENDER @ centre)
        m[0][3], m[1][3], m[2][3] = off
        high.matrix_world = m
        if not textured:
            high.data.materials.clear()
            high.data.materials.append(flat)
        render(high, None, os.path.join(a.out, "preview_face_reference.png"))
        if a.face_turn:
            # extra pair, like for like: the figure turned so the face meets the camera and the
            # key light, low mesh with every baked map against the scan with its own material
            t = math.radians(a.face_turn)
            spin = np.array([[math.cos(t), -math.sin(t), 0], [math.sin(t), math.cos(t), 0], [0, 0, 1.0]])
            turned = (pos.astype(np.float64) @ FINAL_TO_BLENDER.T @ spin.T) @ FINAL_TO_BLENDER
            frame_face(cam, sun, turned)
            high.matrix_world = Matrix.Rotation(t, 4, "Z") @ m
            render(high, None, os.path.join(a.out, "preview_face_front_reference.png"))
            high.hide_render = True
            obj.hide_render = False
            full = preview_material(os.path.join(a.out, "normal.png"),
                                    os.path.join(a.out, "albedo.png") if textured else None)
            render(obj, full, os.path.join(a.out, "preview_face_front.png"), a.face_turn)
        # feet, hem and plinth: low mesh with every baked map (as the site shades it) against the scan
        feet = preview_material(os.path.join(a.out, "normal.png"),
                                os.path.join(a.out, "albedo.png") if textured else None,
                                os.path.join(a.out, "ao.png"))
        frame_feet(cam, sun)
        high.hide_render = True
        obj.hide_render = False
        render(obj, feet, os.path.join(a.out, "preview_feet.png"), 0.0)
        if a.debug_dir:
            render(obj, feet, os.path.join(a.debug_dir, f"{a.name}_feet_turn40.png"), 40.0)
            render(obj, feet, os.path.join(a.debug_dir, f"{a.name}_feet_turn-40.png"), -40.0)
            render(obj, flat, os.path.join(a.debug_dir, f"{a.name}_feet_flat.png"), 0.0)
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.hide_render = True
        high.hide_render = False
        high.matrix_world = m
        render(high, None, os.path.join(a.out, "preview_feet_reference.png"))
        if a.debug_dir:
            for t in (40.0, -40.0):
                high.matrix_world = Matrix.Rotation(math.radians(t), 4, "Z") @ m
                render(high, None, os.path.join(a.debug_dir, f"{a.name}_feet_reference_turn{t:g}.png"))
        ok = validate(a.out)
        log("TIMES " + " ".join(f"{k} {v:.1f}s" if isinstance(v, float) else f"{k} {v}" for k, v in times.items())
            + f" total {time.time() - t_start:.1f}s")
        if not ok:
            sys.exit(1)
    log("DONE")


main()
