"""Turn the Guildhall Great Hall photogrammetry scan into a web-sized interior asset.

Run with Blender, never from inside the folder that holds the downloaded scan:

  blender --background --factory-startup --python tools/blender/prepare_hall.py -- \
      [--stage all|prep|bake|preview|validate] [--work DIR] [--tris 80000] [--size 4096]

Stages (each later stage reads what the earlier one saved in --work):
  prep      import the GLB through Blender's glTF importer, weld, drop floating parts,
            orient and scale, decimate with an interior-view importance weight, clean,
            orient faces into the room, unwrap, export the mesh files, save stage.blend
  bake      tangent-space normal, ambient occlusion and the scan's colour (its unlit
            emission texture) from the full scan onto the low mesh, 4096 + 2048 JPEGs
  preview   preview_axis.png, preview_axis_reference.png, preview_side.png (+ debug renders
            in --work), rebuilt from exactly the exported files
  validate  numeric checks on the exported files

Output (prototypes/story/assets/guildhall/): mesh.json, pos.bin, nrm.bin, uv.bin, idx.bin,
normal.jpg, ao.jpg, albedo.jpg and their _2k versions, the three previews.

Coordinate systems
  source   the GLB as Blender imports it (Z up). The hall's long axis is source X; the end
           with the dais and the east window is +X, the entrance under the west gallery is -X.
  working  Blender Z up, used for all processing: X across the hall (centred between the
           side walls), +Y toward the window end, Z up, floor at 0, scaled to the final size.
  final    the engine's: Y up, long axis Z with the end window at -Z and the entrance at +Z.
           final = (wx, wz, -wy). Both mappings are proper rotations (determinant +1), so
           triangle winding and normal-map handedness survive.

Faces are wound counter-clockwise as seen from inside the room and vertex normals point into
the room, so the engine's front faces are the ones the visitor looks at.
"""
import argparse
import json
import math
import os
import struct
import sys
import tempfile
import time
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "assets-src", "sketchfab-guildhall", "guildhall_great_hall.glb")
OUT = os.path.join(ROOT, "prototypes", "story", "assets", "guildhall")
CREDIT = ("Guildhall Great Hall by artfletch, CC BY 4.0, "
          "https://sketchfab.com/3d-models/guildhall-great-hall-44c51d658d4f44c191568d56fc769d99 "
          "(modified: decimated and re-lit)")
WIDTH = 14.0
# source -> working rotation: wx = -sy, wy = sx, wz = sz (determinant +1)
SRC_TO_WORK = np.array([[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])
# working -> final: (x, y, z) -> (x, z, -y) (determinant +1)
WORK_TO_FINAL = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]])


def log(*a):
    print("[hall]", *a, flush=True)


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--stage", choices=["all", "prep", "bake", "preview", "validate"], default="all")
    p.add_argument("--input", default=SRC)
    p.add_argument("--out", default=OUT)
    p.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "prepare_hall"),
                   help="scratch folder for stage.blend and debug renders")
    p.add_argument("--tris", type=int, default=80000, help="low triangle target (ceiling 120,000)")
    p.add_argument("--size", type=int, default=4096)
    p.add_argument("--margin", type=int, default=16, help="bake margin in pixels")
    p.add_argument("--cage", type=float, default=0.12, help="cage extrusion in final units")
    p.add_argument("--raydist", type=float, default=0.40, help="max ray distance in final units")
    p.add_argument("--ao-distance", type=float, default=0.6, help="AO distance in final units")
    p.add_argument("--samples-normal", type=int, default=8)
    p.add_argument("--samples-ao", type=int, default=64)
    p.add_argument("--want-share", type=float, default=0.75,
                   help="wanted share of low triangles in the important zone (lower walls, piers, "
                        "monuments, the window wall)")
    p.add_argument("--uv-angle", type=float, default=70.0, help="Smart UV angle limit in degrees")
    p.add_argument("--uv-min-chart", type=int, default=80,
                   help="UV charts with fewer triangles are merged into a neighbour")
    p.add_argument("--cpu", action="store_true", help="force CPU")
    a = p.parse_args(argv)
    if a.tris > 120000:
        raise SystemExit("--tris above the 120,000 ceiling")
    os.makedirs(a.work, exist_ok=True)
    a.stage_blend = os.path.join(a.work, "stage.blend")
    a.hall_json = os.path.join(a.work, "hall.json")
    return a


# ---------------------------------------------------------------- helpers (as in bake_sculpture.py)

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


def vertex_normals(me):
    no = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", no)
    return no.reshape(-1, 3)


def tri_index(me):
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    tot = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("loop_total", tot)
    assert (tot == 3).all(), "mesh is not all triangles"
    return vi.reshape(-1, 3)


def face_data(me):
    """Per triangle: corner positions, area, unit normal (from winding), centroid."""
    co = vertex_coords(me)
    p = co[tri_index(me)]
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    ln = np.linalg.norm(fn, axis=1)
    return p, 0.5 * ln, fn / np.maximum(ln, 1e-30)[:, None], p.mean(1)


def tri_min_angle(p):
    ang = []
    for i in range(3):
        u, v = p[:, (i + 1) % 3] - p[:, i], p[:, (i + 2) % 3] - p[:, i]
        c = (u * v).sum(1) / np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1), 1e-30)
        ang.append(np.degrees(np.arccos(np.clip(c, -1.0, 1.0))))
    return np.min(ang, axis=0)


def components(tri, nverts):
    """Connected component label per triangle (shared vertices), by min-label propagation
    with pointer jumping."""
    lab = np.arange(nverts)
    a = np.concatenate([tri[:, 0], tri[:, 1]])
    b = np.concatenate([tri[:, 1], tri[:, 2]])
    for _ in range(500):
        old = lab.copy()
        la, lb = lab[a], lab[b]
        m = np.minimum(la, lb)
        np.minimum.at(lab, la, m)
        np.minimum.at(lab, lb, m)
        for _ in range(64):
            nxt = lab[lab]
            if (nxt == lab).all():
                break
            lab = nxt
        if (lab == old).all():
            break
    _, comp = np.unique(lab[tri[:, 0]], return_inverse=True)
    return np.asarray(comp).reshape(-1)


def delete_faces(obj, mask):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(mask)[0].tolist()], context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def principled(mat):
    if mat is None or not mat.use_nodes:
        return None
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


# ---------------------------------------------------------------- import and survey

def import_scan(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit("no mesh in " + path)
    tris = 0
    for o in meshes:
        tot = np.empty(len(o.data.polygons), dtype=np.int32)
        o.data.polygons.foreach_get("loop_total", tot)
        tris += int((tot - 2).sum())
    info = {"meshes": len(meshes), "triangles": tris,
            "vertices": sum(len(o.data.vertices) for o in meshes),
            "materials": sorted({m.name for o in meshes for m in o.data.materials if m}),
            "images": [f"{i.name} {i.size[0]}x{i.size[1]}" for i in bpy.data.images if i.size[0]]}
    for m in bpy.data.materials:
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image:
                    to = [f"{l.to_node.type}.{l.to_socket.name}" for s in n.outputs for l in s.links]
                    log(f"material {m.name!r}: image {n.image.name} {n.image.size[0]}x{n.image.size[1]} "
                        f"({n.image.colorspace_settings.name}) -> {to}")
    log(f"scan: {info['meshes']} mesh objects, {info['vertices']} vertices, {info['triangles']} triangles, "
        f"materials {info['materials']}, images {info['images']} (import {time.time() - t0:.1f}s)")
    activate(meshes[0], meshes)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.context.view_layer.update()
    world = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = world
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    obj.name = "HIGH"
    return obj, info


def emission_material(obj):
    """The scan's material is unlit (its colour texture drives an emission shader). Replace it by
    the plainest equivalent: image -> emission -> output, so EMIT bakes and reference renders
    read exactly the texture."""
    img = None
    for m in obj.data.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and (img is None or n.image.size[0] > img.size[0]):
                    img = n.image
    if img is None:
        raise SystemExit("scan has no colour texture")
    img.colorspace_settings.name = "sRGB"
    mat = bpy.data.materials.new("scan_colour")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    obj.data.polygons.foreach_set("material_index", np.zeros(len(obj.data.polygons), dtype=np.int32))
    return mat


def weld_and_keep_shell(obj, diag):
    """Weld the import's split vertices, then keep the room: the largest connected piece (walls,
    piers, monuments, roof) and any other piece with a large surface (the carpeted floor and the
    dais top are separate sheets of a few hundred big triangles). Everything else floats
    (chandeliers, their chains, banners, loose scraps); the report lists what goes."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    n0, f0 = len(bm.verts), len(bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=diag * 2e-6)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    nonman = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    boundary = sum(1 for e in bm.edges if e.is_boundary)
    bm.to_mesh(me)
    bm.free()
    shade_smooth(me)
    log(f"weld: {n0} -> {len(me.vertices)} vertices, {f0} -> {len(me.polygons)} triangles "
        f"(zero-area triangles dropped), {boundary} boundary edges, {nonman} edges with >2 faces")
    tri = tri_index(me)
    comp = components(tri, len(me.vertices))
    cnt = np.bincount(comp)
    main = int(cnt.argmax())
    _, area, _, c = face_data(me)
    carea = np.bincount(comp, weights=area)
    keep = (carea >= 50.0) | (np.arange(len(cnt)) == main)
    log(f"components: {len(cnt)}; shell {cnt[main]} triangles")
    removed = []
    for k in np.argsort(-cnt).tolist():
        m = comp == k
        lo, hi = c[m].min(0), c[m].max(0)
        if keep[k]:
            log(f"   kept piece {cnt[k]:8d} triangles, area {carea[k]:7.1f}, source bbox "
                f"{lo.round(2).tolist()} .. {hi.round(2).tolist()}")
        else:
            removed.append((int(cnt[k]), lo, hi, float(carea[k])))
    for t, lo, hi, ar in removed[:14]:
        log(f"   floating piece {t:6d} triangles, area {ar:6.2f}, source bbox "
            f"{lo.round(2).tolist()} .. {hi.round(2).tolist()}")
    log(f"removing {len(removed)} floating pieces, {sum(r[0] for r in removed)} triangles, "
        f"{sum(r[3] for r in removed):.1f} square source units")
    delete_faces(obj, ~keep[comp])
    return removed


# ---------------------------------------------------------------- orientation and measurement

def mode_of(values, weights, lo, hi, step):
    h, e = np.histogram(values, bins=max(1, int(round((hi - lo) / step))), range=(lo, hi), weights=weights)
    k = np.convolve(h, np.ones(3) / 3, mode="same")
    i = int(k.argmax())
    return float(e[i] + step / 2), h


def weighted_median(v, w):
    o = np.argsort(v)
    cw = np.cumsum(w[o])
    return float(v[o][np.searchsorted(cw, cw[-1] / 2)])


def floor_level(c, n, area, zlo):
    m = (n[:, 2] > 0.95) & (c[:, 2] < zlo + 1.5)
    z, _ = mode_of(c[m, 2], area[m], zlo - 0.05, zlo + 1.5, 0.01)
    return z


def side_walls(c, n, area, y0, y1):
    """Across-hall position of each side wall: the area-weighted median of wall-facing surface
    (|n_x| > 0.8) between 0.5 and 3.0 above the floor, over the central 70% of the length.
    Piers, bays, monuments and panelling all contribute; the median sits on the wall plane
    that dominates at that height."""
    yl, yh = y0 + 0.15 * (y1 - y0), y1 - 0.15 * (y1 - y0)
    base = (np.abs(n[:, 0]) > 0.8) & (c[:, 2] > 0.5) & (c[:, 2] < 3.0) & (c[:, 1] > yl) & (c[:, 1] < yh)
    mid = weighted_median(c[base, 0], area[base])
    left = base & (c[:, 0] < mid)
    right = base & (c[:, 0] > mid)
    xl = weighted_median(c[left, 0], area[left])
    xr = weighted_median(c[right, 0], area[right])
    # skew check: the same in the first and last third of the length
    skew = []
    for a_, b_ in ((yl, yl + (yh - yl) / 3), (yh - (yh - yl) / 3, yh)):
        s = (c[:, 1] > a_) & (c[:, 1] < b_)
        skew.append((weighted_median(c[left & s, 0], area[left & s]) + weighted_median(c[right & s, 0], area[right & s])) / 2)
    return xl, xr, skew


def end_walls(c, n, area, H):
    """Along-hall position of each end wall: the mode of end-wall-facing surface near the axis
    from 3 m up to most of the height (above the screens and panelling)."""
    m = (np.abs(n[:, 1]) > 0.8) & (c[:, 2] > 0.15 * H) & (c[:, 2] < 0.8 * H) & (np.abs(c[:, 0]) < 0.3 * WIDTH)
    ymid = float(np.median(c[:, 1]))
    span = float(c[:, 1].max() - c[:, 1].min())
    neg = m & (c[:, 1] < ymid)
    pos = m & (c[:, 1] > ymid)
    ye, _ = mode_of(c[neg, 1], area[neg], c[:, 1].min() - 0.1, ymid - span / 4, 0.05)
    yw, _ = mode_of(c[pos, 1], area[pos], ymid + span / 4, c[:, 1].max() + 0.1, 0.05)
    return ye, yw


def level_floor(me):
    """The scan's floor is tilted slightly (about 0.1 over the length). Fit a plane to the main
    floor sheet and rotate it level."""
    _, area, n, c = face_data(me)
    z0 = floor_level(c, n, area, float(c[:, 2].min()))
    for _ in range(2):
        m = (n[:, 2] > 0.95) & (np.abs(c[:, 2] - z0) < 0.12)
        A = np.column_stack([c[m, 0], c[m, 1], np.ones(int(m.sum()))])
        w = np.sqrt(area[m])
        coef, *_ = np.linalg.lstsq(A * w[:, None], c[m, 2] * w, rcond=None)
        z0 = float(np.average(c[m, 2] - coef[0] * c[m, 0] - coef[1] * c[m, 1], weights=area[m])) + \
            float(coef[0] * np.average(c[m, 0], weights=area[m]) + coef[1] * np.average(c[m, 1], weights=area[m]))
    normal = Vector((-coef[0], -coef[1], 1.0)).normalized()
    tilt = math.degrees(normal.angle(Vector((0, 0, 1))))
    piv = Vector((float(np.average(c[m, 0], weights=area[m])), float(np.average(c[m, 1], weights=area[m])), z0))
    R = normal.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4()
    me.transform(Matrix.Translation(piv) @ R @ Matrix.Translation(-piv))
    me.update()
    _, area, n, c = face_data(me)
    m = (n[:, 2] > 0.95) & (np.abs(c[:, 2] - z0) < 0.12)
    res = c[m, 2] - z0
    log(f"floor plane: slope {coef[0]:+.5f} along source x, {coef[1]:+.5f} along source y; levelled by "
        f"{tilt:.3f} degrees; floor sheet {area[m].sum():.0f} square units, height spread p5/p95 "
        f"{np.percentile(res, 5):+.3f}/{np.percentile(res, 95):+.3f}")
    return z0, tilt


def orient_and_scale(obj):
    me = obj.data
    zfloor_src, tilt = level_floor(me)
    _, area, n, c = face_data(me)
    zfloor_src = floor_level(c, n, area, zfloor_src - 0.3)
    rot = Matrix.Identity(4)
    for r in range(3):
        for k in range(3):
            rot[r][k] = SRC_TO_WORK[r, k]
    me.transform(Matrix.Translation((0, 0, -zfloor_src)))
    me.transform(rot)
    me.update()
    _, area, n, c = face_data(me)
    # yaw: fit a line to each side wall's band of wall-facing surface; turn the hall onto the axis
    # only if both walls lean the same way
    y0, y1 = float(c[:, 1].min()), float(c[:, 1].max())
    xl, xr, _ = side_walls(c, n, area, y0, y1)
    slopes = []
    for xs in (xl, xr):
        m = (np.abs(n[:, 0]) > 0.8) & (c[:, 2] > 0.5) & (c[:, 2] < 3.0) & (np.abs(c[:, 0] - xs) < 0.8) & \
            (c[:, 1] > y0 + 0.15 * (y1 - y0)) & (c[:, 1] < y1 - 0.15 * (y1 - y0))
        A = np.column_stack([c[m, 1], np.ones(int(m.sum()))])
        w = np.sqrt(area[m])
        coef, *_ = np.linalg.lstsq(A * w[:, None], c[m, 0] * w, rcond=None)
        slopes.append(float(coef[0]))
    yaw = 0.0
    if np.sign(slopes[0]) == np.sign(slopes[1]) and abs(np.mean(slopes)) > 0.002:
        yaw = math.atan(float(np.mean(slopes)))
        me.transform(Matrix.Rotation(yaw, 4, "Z"))
        me.update()
        _, area, n, c = face_data(me)
    log(f"side wall slopes (across per along) {slopes[0]:+.4f} / {slopes[1]:+.4f}; yaw correction "
        f"{math.degrees(yaw):+.3f} degrees")
    xl, xr, skew = side_walls(c, n, area, float(c[:, 1].min()), float(c[:, 1].max()))
    width_src = xr - xl
    scale = WIDTH / width_src
    log(f"source: floor z {zfloor_src:.3f}; side walls at {xl:.3f} / {xr:.3f} across, clear width "
        f"{width_src:.3f} source units; wall centre line in first/last third {skew[0]:.3f} / {skew[1]:.3f} "
        f"(drift {abs(skew[1] - skew[0]):.3f}); scale {scale:.5f}")
    me.transform(Matrix.Translation((-(xl + xr) / 2, 0, 0)))
    me.transform(Matrix.Scale(scale, 4))
    me.update()
    _, area, n, c = face_data(me)
    # ridge: highest surface near the axis (99th percentile, so stray spikes don't count)
    ax = (np.abs(c[:, 0]) < 1.0) & (n[:, 2] < -0.5)
    ridge = float(np.percentile(c[ax, 2], 99.0))
    ye, yw = end_walls(c, n, area, ridge)
    me.transform(Matrix.Translation((0, -(ye + yw) / 2, 0)))
    me.update()
    shift = (ye + yw) / 2
    ye, yw = ye - shift, yw - shift
    _, area, n, c = face_data(me)
    # dais: the raised floor at the window end
    up = (n[:, 2] > 0.95) & (c[:, 2] > 0.3) & (c[:, 2] < 1.2) & (np.abs(c[:, 0]) < 4.0) & (c[:, 1] > 0)
    dz, _ = mode_of(c[up, 2], area[up], 0.3, 1.2, 0.01)
    on = up & (np.abs(c[:, 2] - dz) < 0.05)
    dais_from = float(np.percentile(c[on, 1], 2.0))
    hall = {"scale": scale, "sourceFloorZ": zfloor_src, "levelTiltDeg": tilt, "yawDeg": math.degrees(yaw),
            "widthSource": width_src, "ridge": ridge,
            "yEntrance": ye, "yWindow": yw, "daisHeight": dz, "daisFromY": dais_from,
            "wallX": [-WIDTH / 2, WIDTH / 2]}
    log(f"working: ridge {ridge:.3f}, entrance wall y {ye:.3f}, window wall y {yw:.3f}, length {yw - ye:.3f}, "
        f"dais {dz:.3f} high from y {dais_from:.3f}")
    floor_check = (n[:, 2] > 0.95) & (np.abs(c[:, 2]) < 0.1)
    log(f"floor check: {area[floor_check].sum():.1f} square units of up-facing surface within 0.1 of z=0")
    return hall


# ---------------------------------------------------------------- importance

def importance(p, nz, hall):
    """How much the interior view needs a point: 1 for walls, piers, arcading and monuments in
    the lower two-thirds and the whole window wall; low for the floor, the roof and the
    entrance end behind the camera."""
    H, ye, yw = hall["ridge"], hall["yEntrance"], hall["yWindow"]
    h = p[:, 2] / H
    imp = np.interp(h, [0.0, 0.55, 0.70, 0.82, 1.0], [0.75, 0.75, 0.4, 0.15, 0.1])
    # statues, monuments, pier bases, galleries: whatever stands in front of the wall planes in
    # the lower part of the hall carries the most shape per square metre
    sculpt = (np.abs(p[:, 0]) < WIDTH / 2 - 0.4) & (p[:, 2] > 0.15) & (p[:, 2] < 7.5)
    imp = np.where(sculpt, 1.0, imp)
    # the window wall and its tracery matter at every height below the roof
    win = 0.85 * np.clip((p[:, 1] - (yw - 2.5)) / 1.5, 0.0, 1.0) * (h < 0.88)
    imp = np.maximum(imp, win)
    # floor (and the dais top): flat, mostly carpet
    # (only the floor plane and the dais top: chair seats and plinth tops keep their weight,
    # or the collapse turns them into spikes that the bake can no longer find)
    flat = (nz > 0.8) & ((p[:, 2] < 0.12) | ((np.abs(p[:, 2] - hall["daisHeight"]) < 0.1)
                                             & (p[:, 1] > hall["daisFromY"] - 0.5)))
    imp = np.where(flat, 0.1, imp)
    # behind the camera at the entrance end
    behind = np.clip(1.0 - (p[:, 1] - ye) / 3.0, 0.0, 1.0)
    imp = imp * (1.0 - 0.65 * behind)
    return np.clip(imp, 0.08, 1.0)


def face_importance(me, hall):
    _, _, n, c = face_data(me)
    return importance(c, n[:, 2], hall)


def zone_report(me, hall, tag):
    _, area, n, c = face_data(me)
    imp = importance(c, n[:, 2], hall)
    H = hall["ridge"]
    zones = [("floor", (n[:, 2] > 0.8) & (c[:, 2] < hall["daisHeight"] + 0.25)),
             ("entrance 3m", c[:, 1] < hall["yEntrance"] + 3.0),
             ("window wall", c[:, 1] > hall["yWindow"] - 2.5),
             ("roof >0.7H", c[:, 2] > 0.7 * H),
             ("sculpture", imp >= 0.99),
             ("important", imp >= 0.7)]
    tot_a, tot_n = float(area.sum()), len(area)
    for name, m in zones:
        log(f"{tag} {name:12s}: {int(m.sum()):7d} triangles ({m.mean() * 100:5.1f}%) on "
            f"{area[m].sum() / tot_a * 100:5.1f}% of the surface")
    return float((imp >= 0.7).mean())


# ---------------------------------------------------------------- low mesh

def decimated_copy(src, ratio, group):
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
        mod.vertex_group_factor = 20.0  # 4 (as for the statues) barely moved the budget here
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return o


def make_low(a, high, hall):
    base = high.copy()
    base.data = high.data.copy()
    base.name = "LOW_BASE"
    bpy.context.scene.collection.objects.link(base)
    me = base.data
    me.materials.clear()
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    co = vertex_coords(me)
    imp = importance(co, vertex_normals(me)[:, 2], hall)
    # open borders (where the separate floor and dais sheets meet the shell, and the scan's own
    # small holes) keep full weight so the collapse does not pull them apart into gaps
    tri = tri_index(me)
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1)
    ue, cnt = np.unique(e, axis=0, return_counts=True)
    border = np.unique(ue[cnt == 1])
    imp[border] = 1.0
    log(f"low base: {len(border)} border vertices protected")
    ratio = min(1.0, a.tris / len(me.polygons))
    t0 = time.time()
    plain = decimated_copy(base, ratio, None)
    share_plain = float((face_importance(plain.data, hall) >= 0.7).mean())
    log(f"plain decimate: {len(plain.data.polygons)} triangles, important share {share_plain * 100:.1f}% "
        f"({time.time() - t0:.0f}s)")

    def attempt(contrast, low_protects):
        seen = 1.0 - contrast * (imp if low_protects else 1.0 - imp)
        old = base.vertex_groups.get("detail")
        if old is not None:
            base.vertex_groups.remove(old)
        vg = base.vertex_groups.new(name="detail")
        q = np.round(seen * 100).astype(np.int32)
        for level in np.unique(q):
            vg.add(np.nonzero(q == level)[0].tolist(), float(level) / 100.0, "REPLACE")
        o = decimated_copy(base, ratio, "detail")
        share = float((face_importance(o.data, hall) >= 0.7).mean())
        log(f"weighted decimate contrast {contrast:.3f} ({'low' if low_protects else 'high'} weight protects): "
            f"important share {share * 100:.1f}%, {len(o.data.polygons)} triangles")
        return o, share

    def keep(new, old):
        if old is not None:
            bpy.data.objects.remove(old[0], do_unlink=True)
        return new

    # which way the modifier reads the weights: try both, keep the one that protects the walls
    best, direction = None, True
    for d in (True, False):
        cand = attempt(1.0, d)
        if best is None or cand[1] > best[1]:
            best, direction = keep(cand, best), d
        else:
            bpy.data.objects.remove(cand[0], do_unlink=True)
    want = max(a.want_share, share_plain)
    c_lo, c_hi, contrast = 0.0, 1.0, 1.0
    for _ in range(5):
        if abs(best[1] - want) <= 0.025 or (contrast == 1.0 and best[1] < want):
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
        low = plain
    bpy.data.objects.remove(base, do_unlink=True)
    low.name = "LOW"
    for g in list(low.vertex_groups):
        low.vertex_groups.remove(g)
    shade_smooth(low.data)
    log(f"low: {len(low.data.polygons)} triangles, {len(low.data.vertices)} vertices "
        f"(decimation {time.time() - t0:.0f}s)")
    return low


def axis_target(c, hall):
    """The point on the hall's central line a visitor would see a surface from."""
    H = hall["ridge"]
    t = np.empty_like(c)
    t[:, 0] = 0.0
    t[:, 1] = np.clip(c[:, 1], hall["yEntrance"] + 1.5, hall["yWindow"] - 1.5)
    t[:, 2] = np.clip(c[:, 2], 1.6, 0.55 * H)
    return t


def clean_low(low, hall):
    """Remove what the collapse leaves behind (zero-area and needle triangles, edges shared by
    more than two faces, small loose pieces), make the winding consistent, then turn every
    connected piece so its faces point into the room."""
    me = low.data
    p, area, _, _ = face_data(me)
    minang = tri_min_angle(p)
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
    bm.to_mesh(me)
    bm.free()
    me.update()
    # small pieces the collapse split off
    tri = tri_index(me)
    comp = components(tri, len(me.vertices))
    cnt = np.bincount(comp)
    _, area, _, _ = face_data(me)
    small = (cnt[comp] < 40) & (np.bincount(comp, weights=area)[comp] < 1.0)
    if small.any():
        delete_faces(low, small)
        tri = tri_index(me)
        comp = components(tri, len(me.vertices))
        cnt = np.bincount(comp)
    # inward: area-weighted vote per piece on whether faces look toward the hall's central line
    _, area, n, c = face_data(me)
    toward = ((axis_target(c, hall) - c) * n).sum(1) > 0
    vote = np.bincount(comp, weights=area * np.where(toward, 1.0, -1.0), minlength=len(cnt))
    flip_pieces = vote < 0
    if flip_pieces.any():
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bmesh.ops.reverse_faces(bm, faces=[bm.faces[i] for i in np.nonzero(flip_pieces[comp])[0].tolist()])
        bm.to_mesh(me)
        bm.free()
        me.update()
    shade_smooth(me)
    p, area, n, c = face_data(me)
    toward = ((axis_target(c, hall) - c) * n).sum(1) > 0
    bm = bmesh.new()
    bm.from_mesh(me)
    boundary = sum(1 for e in bm.edges if e.is_boundary)
    nm2 = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    bm.free()
    log(f"clean: {n0} -> {len(me.polygons)} triangles, {len(nonman)} non-manifold edges cut, "
        f"{int(small.sum())} triangles in pieces under 40 removed, {len(cnt)} pieces left "
        f"(largest {int(cnt.max())}), {int(flip_pieces.sum())} pieces turned inward, "
        f"{boundary} boundary edges, {nm2} edges with >2 faces; under 1 degree {int((minang < 1).sum())} -> "
        f"{int((tri_min_angle(p) < 1).sum())}; faces looking toward the central line "
        f"{np.average(toward, weights=area) * 100:.1f}% of the area")


def surface_gap(low, high, hall):
    """Distance from the low surface to the scan, which sets the cage and ray distance."""
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromObject(high, bpy.context.evaluated_depsgraph_get())
    me = low.data
    _, _, n, c = face_data(me)
    pts = np.concatenate([vertex_coords(me), c])
    nrm = np.concatenate([vertex_normals(me), n])
    gaps, side = [], []
    for x, nn in zip(pts.tolist(), nrm.tolist()):
        hit = bvh.find_nearest(Vector(x))
        d = Vector(x) - hit[0]
        gaps.append(d.length)
        side.append(d.dot(Vector(nn)))  # > 0: the low point is in front of (room-side of) the scan
    gaps, side = np.array(gaps), np.array(side)
    q = np.percentile(gaps, [50, 90, 99, 99.9])
    log(f"low-to-scan distance p50/p90/p99/p99.9 = {q.round(3).tolist()} units; low behind scan "
        f"(scan surface between low and room) p99 {np.percentile(-side, 99):.3f}, in front p99 "
        f"{np.percentile(side, 99):.3f}")
    return q


# ---------------------------------------------------------------- uvs (as in bake_sculpture.py)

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
    return dens


def merge_small_charts(me, min_tris):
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
                continue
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


def fix_uv_folds(low):
    """Cut UV-folded triangles (and the ring around them) into their own small charts, then
    mirror islands that came out wholly reversed, so every island has the same handedness."""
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
        bpy.ops.mesh.select_mode(type="FACE")
        bpy.ops.mesh.select_all(action="DESELECT")
        bm = bmesh.from_edit_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in np.nonzero(ring)[0].tolist():
            bm.faces[f].select_set(True)
        bmesh.update_edit_mesh(me)
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0,
                                 area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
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


def unwrap_low(a, low, hall):
    me = low.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    activate(low)
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # 1. Smart UV with a wide angle decides the charts: few and large
    bpy.ops.uv.smart_project(angle_limit=math.radians(a.uv_angle), island_margin=0.0,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    # 2. fold slivers into their neighbours, re-unwrap each chart along its border
    merge_small_charts(me, a.uv_min_chart)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", fill_holes=True, correct_aspect=True, margin=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")
    fix_uv_folds(low)
    activate(low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # 3. texel share by what the interior view needs: walls, piers and the window wall full
    #    size, floor, roof and the entrance end smaller (linear scale = 0.4 + 0.6 * importance)
    order, vi, uv = loop_arrays(me)
    label = uv_islands(vi[order], uv[order])
    imp = face_importance(me, hall)
    _, area, _, _ = face_data(me)
    n = int(label.max()) + 1
    isl = np.bincount(label, weights=imp * area, minlength=n) / np.maximum(np.bincount(label, weights=area, minlength=n), 1e-12)
    s_isl = 0.4 + 0.6 * isl
    corner_label = np.repeat(label, 3)
    cu = uv[order]
    cnt = np.maximum(np.bincount(corner_label, minlength=n), 1)
    centre = np.column_stack([np.bincount(corner_label, weights=cu[:, 0], minlength=n) / cnt,
                              np.bincount(corner_label, weights=cu[:, 1], minlength=n) / cnt])
    s = s_isl[corner_label][:, None]
    cc = centre[corner_label]
    uv[order] = cc + (cu - cc) * s
    me.uv_layers.active.data.foreach_set("uv", uv.reshape(-1))
    me.update()
    log(f"uv: island texel scale p5/p50/p95 {np.percentile(s_isl, [5, 50, 95]).round(2).tolist()}")
    # 4. pack with a margin wide enough for the bake margin
    activate(low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0022,
                            shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    dens = uv_report(me, "packed")
    # texels per unit by zone at the final map size
    order, vi, uv = loop_arrays(me)
    t = uv[order].reshape(-1, 3, 2)
    uva = 0.5 * np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1])
                       - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1]))
    p, area, n3, c = face_data(me)
    tex = a.size * np.sqrt(uva / np.maximum(area, 1e-12))
    for name, m in (("important", imp >= 0.7), ("floor", (n3[:, 2] > 0.8) & (c[:, 2] < hall["daisHeight"] + 0.25)),
                    ("roof", c[:, 2] > 0.7 * hall["ridge"])):
        if m.any():
            log(f"texels per unit at {a.size}px, {name}: median {np.median(tex[m]):.0f} "
                f"({100.0 / max(np.median(tex[m]), 1e-9):.1f} cm per texel at 1 unit = 1 m)")


# ---------------------------------------------------------------- export

def gather(low):
    """Per-corner data deduplicated so every vertex has one position, normal and UV, moved
    into the engine's coordinates."""
    me = low.data
    order, vi, uv = loop_arrays(me)
    co = vertex_coords(me)
    no = vertex_normals(me)
    vi = vi[order]
    uv = np.clip(uv[order], 0.0, 1.0).astype(np.float32).astype(np.float64)
    key = np.column_stack([vi.astype(np.float64), uv])
    uniq, inverse = np.unique(key, axis=0, return_inverse=True)
    inverse = np.asarray(inverse).reshape(-1)
    src = uniq[:, 0].astype(np.int64)
    pos = co[src] @ WORK_TO_FINAL.T
    nrm = no[src] @ WORK_TO_FINAL.T
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-20)
    idx = inverse.reshape(-1, 3)
    pos32 = pos.astype("<f4")
    p0, p1, p2 = (pos32[idx[:, k]].astype(np.float64) for k in range(3))
    fn = np.cross(p1 - p0, p2 - p0)
    keep = np.linalg.norm(fn, axis=1) > 1e-10
    if not keep.all():
        log(f"export: dropping {int((~keep).sum())} triangles that are degenerate in float32")
        idx = idx[keep]
        used = np.unique(idx)
        remap = np.full(len(pos), -1, dtype=np.int64)
        remap[used] = np.arange(len(used))
        idx, pos, nrm, uniq = remap[idx], pos[used], nrm[used], uniq[used]
        fn = fn[keep]
    agree = float(((fn * (nrm[idx[:, 0]] + nrm[idx[:, 1]] + nrm[idx[:, 2]])).sum(1) > 0).mean())
    log(f"export: faces whose winding agrees with their vertex normals {agree * 100:.2f}%")
    return pos.astype("<f4"), nrm.astype("<f4"), uniq[:, 1:3].astype("<f4"), idx.astype(np.int64)


def export_mesh(a, pos, nrm, uv, idx, source_tris, hall_meta):
    os.makedirs(a.out, exist_ok=True)
    n = len(pos)
    wide = n > 65535
    nrm = nrm / np.linalg.norm(nrm, axis=1, keepdims=True)
    pos.astype("<f4").tofile(os.path.join(a.out, "pos.bin"))
    nrm.astype("<f4").tofile(os.path.join(a.out, "nrm.bin"))
    uv.astype("<f4").tofile(os.path.join(a.out, "uv.bin"))
    idx.reshape(-1).astype("<u4" if wide else "<u2").tofile(os.path.join(a.out, "idx.bin"))
    meta = {
        "name": "guildhall",
        "vertexCount": int(n),
        "indexCount": int(idx.size),
        "indexType": "uint32" if wide else "uint16",
        "bbox": {"min": [round(float(v), 6) for v in pos.min(0)],
                 "max": [round(float(v), 6) for v in pos.max(0)]},
        "hasUV": True,
        "normalMap": "normal.jpg",
        "aoMap": "ao.jpg",
        "albedoMap": "albedo.jpg",
        "maps2k": {"normalMap": "normal_2k.jpg", "aoMap": "ao_2k.jpg", "albedoMap": "albedo_2k.jpg"},
        "mapSize": a.size,
        "triangles": int(len(idx)),
        "sourceTriangles": int(source_tris),
        "credit": CREDIT,
        "facing": "interior: triangles wind counter-clockwise and vertex normals point into the room",
        "hall": hall_meta,
    }
    with open(os.path.join(a.out, "mesh.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    log(f"exported {n} vertices ({meta['indexType']}), {len(idx)} triangles -> {a.out}")


# ---------------------------------------------------------------- placement

def free_wall_spots(high, hall, main_z):
    """Floor spots by each side wall where nothing projects into the room: per 0.5-unit slice
    along the hall, how far the innermost surface between 0.15 and 4.0 up stands in from the
    wall line; the best 2.5-unit stretch on each side (away from the entrance, the dais and the
    main statue) wins."""
    _, area, n, c = face_data(high.data)
    ye, yw, dais = hall["yEntrance"], hall["yWindow"], hall["daisFromY"]
    # up to 4.0: a 2.8-tall figure plus headroom, so balconies and gallery fronts count too
    body = (c[:, 2] > 0.15) & (c[:, 2] < 4.0) & ~((n[:, 2] > 0.8) & (c[:, 2] < 0.3))
    out = []
    for side in (-1.0, 1.0):
        m = body & (np.sign(c[:, 0]) == side) & (np.abs(c[:, 0]) > 2.0)
        ys = np.arange(ye + 4.0, dais - 1.5, 0.5)
        inner = []
        for y0 in ys:
            s = m & (c[:, 1] >= y0) & (c[:, 1] < y0 + 0.5)
            inner.append(np.percentile(np.abs(c[s, 0]), 1.0) if s.sum() > 20 else WIDTH / 2)
        inner = np.array(inner)
        # recesses (doorways, deep bays) read as further out than the wall line; a figure should
        # stand against wall, not in a doorway, so count anything beyond the wall line as the
        # wall line, and among equally clear stretches prefer the middle of the hall (in view
        # from the entrance, beyond the main statue)
        capped = np.minimum(inner, WIDTH / 2)
        win = 5  # 2.5 units
        best, by, score = -1.0, None, -1e9
        for i in range(len(ys) - win + 1):
            yc = ys[i] + win * 0.25
            if abs(-yc - main_z) < 4.0:
                continue
            if inner[i:i + win].max() > WIDTH / 2 + 0.4:
                continue  # a doorway or deep recess inside the stretch
            v = float(capped[i:i + win].min())
            sc = v - 0.03 * abs(yc - 2.0)
            if sc > score:
                best, by, score = v, yc, sc
        if by is None:
            raise SystemExit("no free stretch found along the side walls")
        x = side * max(best - 1.0, 2.0)
        out.append({"xz": [round(float(x), 2), round(float(-by), 2)], "clearFromAxis": round(best, 2)})
        log(f"side {side:+.0f}: innermost surface profile (from entrance) "
            f"{np.round(inner, 1).tolist()}; best stretch centred at final z {-by:.2f}, nothing "
            f"closer to the axis than {best:.2f}")
    return out


def hall_metadata(hall, spots, main_z):
    yE, yW = hall["yEntrance"], hall["yWindow"]
    r = lambda v: round(float(v), 3)
    return {
        "note": "Interior. Y up, floor at y = 0, long axis along Z: end window at -Z, entrance at +Z, "
                "centred on x = 0 between the side walls.",
        "unitsPerSourceUnit": r(hall["scale"]),
        "floorY": 0.0,
        "width": WIDTH,
        "widthMethod": "between the side-wall planes: area-weighted median of wall-facing surface 0.5 to 3.0 "
                       "above the floor over the central 70% of the length; piers and monuments stand "
                       "further in, window bays and doorways recede further out",
        "sideWallX": [-WIDTH / 2, WIDTH / 2],
        "length": r(yW - yE),
        "zMin": r(-yW),
        "zMax": r(-yE),
        "windowWallZ": r(-yW),
        "entranceWallZ": r(-yE),
        "ridgeHeight": r(hall["ridge"]),
        "dais": {"note": "raised floor at the window end", "height": r(hall["daisHeight"]),
                 "zFrom": r(-hall["daisFromY"]), "zTo": r(-yW)},
        "positions": [
            {"name": "main", "xz": [0.0, r(main_z)],
             "note": "on the central axis, a third of the way from the entrance wall toward the window"},
        ] + [
            {"name": f"side{'Left' if s['xz'][0] < 0 else 'Right'}", "xz": s["xz"],
             "note": f"by the {'-x' if s['xz'][0] < 0 else '+x'} side wall, 1 unit in front of the innermost "
                     f"surface of the least occupied 2.5-unit stretch (nothing within "
                     f"{s['clearFromAxis']} of the axis there)"}
            for s in spots
        ],
    }


# ---------------------------------------------------------------- images (as in bake_sculpture.py)

def write_png(path, arr):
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
    back = bpy.data.images.load(path, check_existing=False)
    back.colorspace_settings.name = "Non-Color"
    got = image_pixels(back)[::-1, :, :3] * 255.0
    bpy.data.images.remove(back)
    diff = got - rgb.astype(np.float32)
    err = float(np.abs(diff).mean())
    bias = float(np.abs(diff.mean(axis=(0, 1))).max())
    w2, h2, comps = jpeg_info(path)
    log(f"{os.path.basename(path)}: {w2}x{h2}, {comps} component(s), q{quality}, {os.path.getsize(path)} bytes, "
        f"mean abs error {err:.2f}/255, worst channel bias {bias:.2f}/255")
    if bias > 2.0 or err > 12.0:
        raise SystemExit(f"{path} does not match its source (colour management leaked into the JPEG?)")


def box_down(f, k):
    if k == 1:
        return f
    h, w = f.shape[:2]
    return f.reshape(h // k, k, w // k, k, -1).mean(axis=(1, 3)).reshape((h // k, w // k) + f.shape[2:])


def to8(f):
    return np.clip(np.round(f * 255.0), 0, 255).astype(np.uint8)


def push_pull_fill(col, mask):
    """Fill texels where mask is False from the nearest written ones (pull-push pyramid)."""
    # each level holds sums of colour and of coverage over its block
    levels = [(col * mask[..., None], mask.astype(np.float32))]
    while min(levels[-1][0].shape[:2]) > 1 and levels[-1][0].shape[0] % 2 == 0 and levels[-1][0].shape[1] % 2 == 0:
        c, m = levels[-1]
        h, w = c.shape[:2]
        levels.append((c.reshape(h // 2, 2, w // 2, 2, -1).sum(axis=(1, 3)),
                       m.reshape(h // 2, 2, w // 2, 2).sum(axis=(1, 3))))
    c, m = levels[-1]
    fill = c / np.maximum(m, 1e-9)[..., None]
    for c, m in reversed(levels[:-1]):
        up = np.repeat(np.repeat(fill, 2, axis=0), 2, axis=1)
        wgt = np.clip(m, 0.0, 1.0)[..., None]
        fill = wgt * (c / np.maximum(m, 1e-9)[..., None]) + (1.0 - wgt) * up
    return fill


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
        except Exception as e:
            log("GPU setup failed, using CPU:", e)
    scene.cycles.device = device
    return device


def bake_maps(a, high, low):
    scene = bpy.context.scene
    device = setup_cycles(a.cpu)
    log("cycles device:", device)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = a.ao_distance
    scene.cycles.use_denoising = False
    mat = bpy.data.materials.new("bake_target")
    mat.use_nodes = True
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    mat.node_tree.nodes.active = tex
    low.data.materials.clear()
    low.data.materials.append(mat)
    high.hide_render = False
    low.hide_render = False
    activate(low, [high])
    log(f"bake: {a.size}px, margin {a.margin}px, cage extrusion {a.cage}, max ray distance {a.raydist}")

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
        kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=a.cage, max_ray_distance=a.raydist,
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
        log(f"{kind} bake: {time.time() - t0:.1f}s on {device}, {samples} samples")
        out = image_pixels(img)
        bpy.data.images.remove(img)
        return out

    # raster coverage: which texels lie inside a UV island at all (written by any bake with a
    # hit, or not). Baking the low's own UV-space position with margin 0 tells us.
    k = a.size // 2048 if (a.size >= 2048 and a.size % 2048 == 0) else 0

    def finish(name, arr, written, quality, grey, renorm=False):
        miss = ~written
        log(f"{name}: {written.mean() * 100:.1f}% of texels written by the bake (islands + margin)")
        f = push_pull_fill(arr, written)
        if renorm:
            v = f * 2.0 - 1.0
            v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
            f = v * 0.5 + 0.5
        f = f[::-1]  # row 0 at the top, as in the statue assets (engine uploads with FLIP_Y)
        if grey:
            f = f[:, :, 0]
        f8 = to8(f)
        write_png(os.path.join(a.work, name + ".png"), f8)
        save_jpeg(os.path.join(a.out, name + ".jpg"), f8, quality, grey=grey)
        if k:
            d = box_down(f, k)
            if renorm:
                v = d * 2.0 - 1.0
                v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
                d = v * 0.5 + 0.5
            save_jpeg(os.path.join(a.out, name + "_2k.jpg"), to8(d), quality, grey=grey)
        return miss

    npx = run("NORMAL", (0.5, 0.5, 1.0, 0.0), a.samples_normal,
              normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y", normal_b="POS_Z")
    touched = npx[:, :, 3] > 0.5
    vec = npx[:, :, :3] * 2.0 - 1.0
    length = np.linalg.norm(vec, axis=2)
    bad = touched & ((np.abs(length - 1.0) > 0.25) | (vec[:, :, 2] < 0.05))
    log(f"normal map: {int(bad.sum())} suspicious texels ({bad.sum() / max(touched.sum(), 1) * 100:.3f}% of "
        f"written) treated as unwritten; mean z {vec[:, :, 2][touched].mean():.3f}")
    finish("normal", npx[:, :, :3], touched & ~bad, 92, False, renorm=True)
    del npx, vec, length

    # AO rays must not see the low mesh lying across the scan
    vis = {k_: getattr(low, k_) for k_ in ("visible_camera", "visible_diffuse", "visible_glossy",
                                            "visible_transmission", "visible_volume_scatter", "visible_shadow")}
    for k_ in vis:
        setattr(low, k_, False)
    apx = run("AO", (1.0, 1.0, 1.0, 0.0), a.samples_ao)
    for k_, v in vis.items():
        setattr(low, k_, v)
    at = apx[:, :, 3] > 0.5
    log(f"ao map: mean {apx[:, :, 0][at].mean():.3f}, black (<0.05) {(apx[:, :, 0][at] < 0.05).mean() * 100:.2f}%")
    finish("ao", apx[:, :, :3], at, 85, True)
    del apx

    cpx = run("EMIT", (0.0, 0.0, 0.0, 0.0), 1, srgb=True)
    ct = cpx[:, :, 3] > 0.5
    log(f"albedo map: mean sRGB {cpx[:, :, :3][ct].mean(0).round(3).tolist()}, "
        f"black (<0.02) {(cpx[:, :, :3][ct].max(1) < 0.02).mean() * 100:.3f}%")
    finish("albedo", cpx[:, :, :3], ct, 88, False)
    return device


# ---------------------------------------------------------------- previews

def load_export(out):
    with open(os.path.join(out, "mesh.json"), encoding="utf-8") as f:
        meta = json.load(f)
    pos = np.fromfile(os.path.join(out, "pos.bin"), dtype="<f4").reshape(-1, 3)
    nrm = np.fromfile(os.path.join(out, "nrm.bin"), dtype="<f4").reshape(-1, 3)
    uv = np.fromfile(os.path.join(out, "uv.bin"), dtype="<f4").reshape(-1, 2)
    idx = np.fromfile(os.path.join(out, "idx.bin"),
                      dtype="<u2" if meta["indexType"] == "uint16" else "<u4").reshape(-1, 3).astype(np.int64)
    return meta, pos, nrm, uv, idx


def preview_object(pos, nrm, uv, idx):
    """Rebuild the mesh from exactly what was exported, back in working (Blender) coordinates."""
    pb = pos.astype(np.float64) @ WORK_TO_FINAL      # inverse of a rotation is its transpose
    nb = nrm.astype(np.float64) @ WORK_TO_FINAL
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
    bpy.context.scene.collection.objects.link(obj)
    return obj


def load_img(path, colour):
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = colour
    return img


def low_material(work, mode, cull=False):
    """mode: 'lit' (albedo x AO, normal map, lit, plus a share of unlit colour so the far end
    reads), 'unlit' (albedo only, like the scan's own material), 'flat' (grey, no maps)."""
    mat = bpy.data.materials.new("preview_" + mode)
    mat.use_nodes = True
    mat.use_backface_culling = cull
    nt = mat.node_tree
    bsdf = principled(mat)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf.inputs["Roughness"].default_value = 0.85
    if mode == "flat":
        bsdf.inputs["Base Color"].default_value = (0.6, 0.6, 0.6, 1.0)
        return mat
    alb = nt.nodes.new("ShaderNodeTexImage")
    alb.image = load_img(os.path.join(work, "albedo.png"), "sRGB")
    if mode == "unlit":
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(alb.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        return mat
    ao = nt.nodes.new("ShaderNodeTexImage")
    ao.image = load_img(os.path.join(work, "ao.png"), "Non-Color")
    mix = nt.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    nt.links.new(alb.outputs["Color"], mix.inputs[1])
    nt.links.new(ao.outputs["Color"], mix.inputs[2])
    nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    nimg = nt.nodes.new("ShaderNodeTexImage")
    nimg.image = load_img(os.path.join(work, "normal.png"), "Non-Color")
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.space = "TANGENT"
    nm.uv_map = "UVMap"
    nt.links.new(nimg.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 0.45
    nt.links.new(mix.outputs[0], em.inputs["Color"])
    add = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(bsdf.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs["Surface"])
    return mat


def preview_scene(a):
    scene = bpy.context.scene
    setup_cycles(a.cpu)
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    # vivid magenta behind the shell: any hole to the outside shows up at once
    bg.inputs[0].default_value = (1.0, 0.0, 1.0, 1.0)
    bg.inputs[1].default_value = 1.0
    vis = getattr(world, "visibility", None) or getattr(world, "cycles_visibility", None)
    for k in ("diffuse", "glossy", "transmission", "scatter"):
        if vis is not None and hasattr(vis, k):
            setattr(vis, k, False)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 20.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 500.0
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    lamp_data = bpy.data.lights.new("camlight", "POINT")
    lamp_data.energy = 2500.0
    lamp_data.shadow_soft_size = 0.6
    lamp = bpy.data.objects.new("camlight", lamp_data)
    scene.collection.objects.link(lamp)
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    s = scene.render.image_settings
    if hasattr(s, "media_type"):
        s.media_type = "IMAGE"
    s.file_format = "PNG"
    s.color_mode = "RGB"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    return cam, lamp


def aim(cam, lamp, eye_final, target_final, lens):
    e = WORK_TO_FINAL.T @ np.array(eye_final)
    t = WORK_TO_FINAL.T @ np.array(target_final)
    cam.location = e.tolist()
    cam.rotation_euler = (Vector(t.tolist()) - Vector(e.tolist())).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    lamp.location = (e + np.array([0.0, 0.0, 1.0])).tolist()


def render_to(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log("rendered", path)


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def previews(a, high):
    meta, pos, nrm, uv, idx = load_export(a.out)
    hall = meta["hall"]
    obj = preview_object(pos, nrm, uv, idx)
    high.hide_render = True
    cam, lamp = preview_scene(a)
    z_max, length = hall["zMax"], hall["length"]
    views = {
        "axis": ((0.0, 1.6, z_max - 2.5), (0.0, 3.2, hall["zMin"]), 20.0),
        "side": ((2.5, 1.6, z_max - 0.30 * length), (-WIDTH / 2, 3.0, z_max - 0.48 * length), 22.0),
    }
    lit, unlit, flat = low_material(a.work, "lit"), low_material(a.work, "unlit"), low_material(a.work, "flat")
    culled = low_material(a.work, "unlit", cull=True)
    for name, (eye, tgt, lens) in views.items():
        aim(cam, lamp, eye, tgt, lens)
        set_mat(obj, lit)
        render_to(os.path.join(a.out, f"preview_{name}.png"))
        set_mat(obj, unlit)
        render_to(os.path.join(a.work, f"debug_{name}_unlit.png"))
        set_mat(obj, culled)
        render_to(os.path.join(a.work, f"debug_{name}_backface_culled.png"))
        set_mat(obj, flat)
        render_to(os.path.join(a.work, f"debug_{name}_flat.png"))
    # the same axis view of the original scan with its own (unlit) colour
    obj.hide_render = True
    high.hide_render = False
    for name, (eye, tgt, lens) in views.items():
        aim(cam, lamp, eye, tgt, lens)
        render_to(os.path.join(a.out if name == "axis" else a.work,
                               "preview_axis_reference.png" if name == "axis" else f"debug_{name}_reference.png"))
    # plan view with the suggested positions, for the report
    high.hide_render = True
    obj.hide_render = False
    set_mat(obj, unlit)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = length * 1.08
    cam.location = (0.0, 0.0, hall["ridgeHeight"] * 0.35 + 100.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    cam.data.clip_start = 100.0
    cam.data.clip_end = 100.0 + hall["ridgeHeight"]
    marks = []
    for ptn in hall["positions"]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.5, depth=3.0,
                                            location=(ptn["xz"][0], -ptn["xz"][1], 1.5))
        m = bpy.context.active_object
        mm = bpy.data.materials.new("mark")
        mm.use_nodes = True
        em = mm.node_tree.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (0.0, 1.0, 0.2, 1.0)
        mm.node_tree.links.new(em.outputs[0], next(n for n in mm.node_tree.nodes if n.type == "OUTPUT_MATERIAL").inputs[0])
        m.data.materials.append(mm)
        marks.append(m)
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = 1800, 700
    cam.rotation_euler = (0.0, 0.0, math.radians(90))
    render_to(os.path.join(a.work, "debug_plan_positions.png"))
    for m in marks:
        bpy.data.objects.remove(m, do_unlink=True)


# ---------------------------------------------------------------- validation

def validate(out, expect_maps=True):
    ok = True

    def check(cond, msg):
        nonlocal ok
        log(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)

    meta, pos, nrm, uv, idx3 = load_export(out)
    n, ni = meta["vertexCount"], meta["indexCount"]
    sizes = {f: os.path.getsize(os.path.join(out, f)) for f in ("pos.bin", "nrm.bin", "uv.bin", "idx.bin")}
    isz = 2 if meta["indexType"] == "uint16" else 4
    check(sizes["pos.bin"] == n * 12 and sizes["nrm.bin"] == n * 12 and sizes["uv.bin"] == n * 8
          and sizes["idx.bin"] == ni * isz, f"file sizes match counts ({sizes})")
    check(ni == idx3.size and ni // 3 == meta["triangles"], f"{ni} indices = {ni // 3} triangles")
    check(meta["triangles"] <= 120000, f"{meta['triangles']} triangles under the 120,000 ceiling")
    check((meta["indexType"] == "uint32") == (n > 65535), f"index type {meta['indexType']} fits {n} vertices")
    check(np.isfinite(pos).all() and np.isfinite(nrm).all() and np.isfinite(uv).all(), "all values finite")
    check(int(idx3.max()) < n and len(np.unique(idx3)) == n, "indices in range, every vertex referenced")
    ln = np.linalg.norm(nrm, axis=1)
    check(np.abs(ln - 1).max() < 1e-4, f"normals unit length (worst {np.abs(ln - 1).max():.2e})")
    check(uv.min() >= 0 and uv.max() <= 1, f"uv range {uv.min():.4f} .. {uv.max():.4f}")
    lo, hi = pos.min(0), pos.max(0)
    check(np.allclose(lo, meta["bbox"]["min"], atol=1e-5) and np.allclose(hi, meta["bbox"]["max"], atol=1e-5),
          f"bbox matches mesh.json: {lo.round(3).tolist()} .. {hi.round(3).tolist()}")
    p = pos[idx3].astype(np.float64)
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    fa = np.linalg.norm(fn, axis=1)
    check(int((fa < 1e-10).sum()) == 0, f"degenerate triangles: {int((fa < 1e-10).sum())}")
    fn = fn / np.maximum(fa, 1e-30)[:, None]
    c = p.mean(1)
    h = meta["hall"]
    # orientation and scale
    floor = (fn[:, 1] > 0.95) & (np.abs(c[:, 1]) < 0.06)
    check(floor.sum() > 100 and (0.5 * fa[floor]).sum() > 0.3 * h["width"] * h["length"],
          f"floor at y = 0: {(0.5 * fa[floor]).sum():.0f} square units of up-facing surface within 0.06")
    below = (c[:, 1] < -0.15)
    log(f"INFO triangles more than 0.15 below the floor: {int(below.sum())} (pits, scan noise under the floor)")
    check(hi[2] - lo[2] > hi[0] - lo[0] and hi[2] - lo[2] > hi[1] - lo[1], "longest extent is along Z")
    check(abs(lo[1]) < 1.0 and hi[1] > 10.0, f"Y is up: bbox y {lo[1]:.2f} .. {hi[1]:.2f}")
    walls = (np.abs(fn[:, 0]) > 0.8) & (c[:, 1] > 0.5) & (c[:, 1] < 3.0) & \
            (c[:, 2] < h["zMax"] - 0.15 * h["length"]) & (c[:, 2] > h["zMin"] + 0.15 * h["length"])
    wl, wr = walls & (c[:, 0] < 0), walls & (c[:, 0] > 0)
    xl = weighted_median(c[wl, 0], fa[wl])
    xr = weighted_median(c[wr, 0], fa[wr])
    check(abs((xr - xl) - h["width"]) < 0.3 and abs(xl + xr) < 0.3,
          f"side walls (same measure as prep) at x {xl:.2f} / {xr:.2f}: width {xr - xl:.2f}, centre {(xl + xr) / 2:.2f}")
    # normals point into the room on wall samples: toward the axis
    rng = np.random.default_rng(1)
    ws = np.nonzero(walls)[0]
    ws = rng.choice(ws, min(2000, len(ws)), replace=False)
    vn = nrm[idx3[ws]].sum(1)
    inward_v = float(((vn[:, 0] * -np.sign(c[ws, 0])) > 0).mean())
    inward_f = float(((fn[ws, 0] * -np.sign(c[ws, 0])) > 0).mean())
    check(inward_v > 0.95, f"vertex normals point toward the axis on {inward_v * 100:.1f}% of {len(ws)} sampled side-wall faces")
    check(inward_f > 0.95, f"winding faces the axis on {inward_f * 100:.1f}% of the same sample")
    fl = np.nonzero(floor)[0]
    check((nrm[idx3[fl]].sum(1)[:, 1] > 0).mean() > 0.98, "floor vertex normals point up")
    ceil = (c[:, 1] > 0.75 * h["ridgeHeight"]) & (np.abs(c[:, 0]) < 2.0)
    check((nrm[idx3[ceil]].sum(1)[:, 1] < 0).mean() > 0.9,
          f"roof near the ridge: vertex normals point down on {(nrm[idx3[ceil]].sum(1)[:, 1] < 0).mean() * 100:.1f}%")
    agree = float(((fn * nrm[idx3].sum(1)).sum(1) > 0).mean())
    check(agree > 0.97, f"vertex normals agree with winding on {agree * 100:.2f}% of triangles")
    full = np.concatenate([pos, nrm, uv], axis=1)
    check(len(np.unique(full, axis=0)) == n, "no duplicate (position, normal, uv) vertices")
    if expect_maps:
        wanted = [(meta["normalMap"], 3, meta["mapSize"]), (meta["aoMap"], 1, meta["mapSize"]),
                  (meta["albedoMap"], 3, meta["mapSize"])]
        for key, fn_ in meta["maps2k"].items():
            wanted.append((fn_, 1 if key == "aoMap" else 3, 2048))
        for fn_, comps, want in wanted:
            path = os.path.join(out, fn_)
            if not os.path.exists(path):
                check(False, fn_ + " exists")
                continue
            w, hh, cc = jpeg_info(path)
            check(cc == comps and w == want and hh == want, f"{fn_}: {w}x{hh}, {cc} component(s)")
        for fn_ in ("preview_axis.png", "preview_axis_reference.png", "preview_side.png"):
            check(os.path.exists(os.path.join(out, fn_)), fn_ + " exists")
    for fn_ in sorted(os.listdir(out)):
        log(f"SIZE {fn_} {os.path.getsize(os.path.join(out, fn_))}")
    log("VALIDATION " + ("OK" if ok else "FAILED"))
    return ok


# ---------------------------------------------------------------- main

def stage_prep(a):
    t0 = time.time()
    high, info = import_scan(a.input)
    co = vertex_coords(high.data)
    diag = float(np.linalg.norm(co.max(0) - co.min(0)))
    emission_material(high)
    removed = weld_and_keep_shell(high, diag)
    hall = orient_and_scale(high)
    hall["scan"] = info
    hall["removedPieces"] = len(removed)
    hall["removedTriangles"] = int(sum(r[0] for r in removed))
    zone_report(high.data, hall, "scan")
    low = make_low(a, high, hall)
    clean_low(low, hall)
    zone_report(low.data, hall, "low")
    if len(low.data.polygons) > 120000:
        raise SystemExit("low mesh over the 120,000 ceiling")
    surface_gap(low, high, hall)
    unwrap_low(a, low, hall)
    pos, nrm, uv, idx = gather(low)
    main_z = -(hall["yEntrance"] + (hall["yWindow"] - hall["yEntrance"]) / 3.0)
    spots = free_wall_spots(high, hall, main_z)
    meta_hall = hall_metadata(hall, spots, main_z)
    export_mesh(a, pos, nrm, uv, idx, info["triangles"], meta_hall)
    with open(a.hall_json, "w", encoding="utf-8") as f:
        json.dump({k: v for k, v in hall.items()}, f, indent=2, default=float)
    if not validate(a.out, expect_maps=False):
        raise SystemExit("exported mesh failed validation")
    bpy.ops.wm.save_as_mainfile(filepath=a.stage_blend, compress=False)
    log(f"prep done in {time.time() - t0:.0f}s; saved {a.stage_blend}")


def stage_bake(a):
    t0 = time.time()
    bpy.ops.wm.open_mainfile(filepath=a.stage_blend)
    high, low = bpy.data.objects["HIGH"], bpy.data.objects["LOW"]
    device = bake_maps(a, high, low)
    bpy.ops.wm.save_as_mainfile(filepath=a.stage_blend, compress=False)
    log(f"bake done in {time.time() - t0:.0f}s on {device}")


def stage_preview(a):
    t0 = time.time()
    bpy.ops.wm.open_mainfile(filepath=a.stage_blend)
    high = bpy.data.objects["HIGH"]
    low = bpy.data.objects.get("LOW")
    if low is not None:
        low.hide_render = True
    # placement can be re-derived without touching the mesh or maps
    with open(a.hall_json, encoding="utf-8") as f:
        hall = json.load(f)
    main_z = -(hall["yEntrance"] + (hall["yWindow"] - hall["yEntrance"]) / 3.0)
    spots = free_wall_spots(high, hall, main_z)
    path = os.path.join(a.out, "mesh.json")
    with open(path, encoding="utf-8") as f:
        meta = json.load(f)
    meta["hall"] = hall_metadata(hall, spots, main_z)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    previews(a, high)
    log(f"previews done in {time.time() - t0:.0f}s")


def main():
    a = parse()
    if a.stage in ("all", "prep"):
        stage_prep(a)
    if a.stage in ("all", "bake"):
        stage_bake(a)
    if a.stage in ("all", "preview"):
        stage_preview(a)
    if a.stage in ("all", "validate", "preview"):
        if not validate(a.out):
            sys.exit(1)
    log("DONE")


main()
