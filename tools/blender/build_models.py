"""Builds the placeholder aircraft models and exports Draco-compressed glb files.

Usage: blender --background --python tools/blender/build_models.py -- <output_dir>

Everything is procedural (lofted cross-sections and extruded planforms), so the
models are original work and free to redistribute. Nose points along +Y.
"""
import math
import os
import sys

import bmesh
import bpy

out_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.getcwd(), "public", "models")
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)
scn = bpy.context.scene


def mat(name, col, metal=0.3, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m


M_BODY = mat("Body", (0.42, 0.45, 0.50), 0.2, 0.55)
M_DARK = mat("DarkGrey", (0.22, 0.24, 0.27), 0.2, 0.6)
M_GLASS = mat("Canopy", (0.15, 0.13, 0.05), 0.9, 0.08)
M_NOZZLE = mat("Nozzle", (0.12, 0.11, 0.10), 0.9, 0.35)
M_WHITE = mat("White", (0.85, 0.85, 0.82), 0.1, 0.5)
M_RED = mat("Red", (0.6, 0.05, 0.05), 0.1, 0.5)


def recalc(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def mk(name, verts, faces, m, smooth=False, origin=None, parent=None):
    me = bpy.data.meshes.new(name)
    if origin is not None:
        verts = [(v[0] - origin[0], v[1] - origin[1], v[2] - origin[2]) for v in verts]
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    scn.collection.objects.link(ob)
    if origin is not None:
        ob.location = origin
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
    if parent:
        ob.parent = parent
    recalc(ob)
    return ob


def loft(name, sections, seg, m, smooth=True, cap=True, parent=None):
    """sections: list of (y, width, height, z_centre) ellipses."""
    verts, faces = [], []
    for (y, w, h, zc) in sections:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            verts.append((math.cos(a) * w / 2, y, zc + math.sin(a) * h / 2))
    n = len(sections)
    for s in range(n - 1):
        for i in range(seg):
            a = s * seg + i
            b = s * seg + (i + 1) % seg
            c = (s + 1) * seg + (i + 1) % seg
            d = (s + 1) * seg + i
            faces.append((a, d, c, b))
    if cap:
        faces.append(tuple(range(seg)))
        faces.append(tuple(range((n - 1) * seg, n * seg))[::-1])
    return mk(name, verts, faces, m, smooth, parent=parent)


def slab(name, pts, t_root, t_tip, m, plane="XY", origin=None, parent=None):
    """Extrude a 4-point planform into a thin wing/fin. plane='YZ' for vertical surfaces."""
    th = [t_root if i in (0, len(pts) - 1) else t_tip for i in range(len(pts))]

    def P(p, z):
        return (p[0], p[1], z) if plane == "XY" else (z, p[0], p[1])

    verts = [P(p, t / 2) for p, t in zip(pts, th)] + [P(p, -t / 2) for p, t in zip(pts, th)]
    n = len(pts)
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, i + n, j + n, j))
    return mk(name, verts, faces, m, False, origin=origin, parent=parent)


# ---------------- jet ----------------
root = bpy.data.objects.new("Jet", None)
scn.collection.objects.link(root)
loft("Fuselage", [
    (7.6, 0.04, 0.04, 0.05), (7.0, 0.30, 0.30, 0.05), (6.0, 0.55, 0.60, 0.05), (4.6, 0.72, 0.80, 0.05),
    (3.0, 0.85, 0.90, 0.02), (1.5, 1.25, 0.85, -0.02), (-1.0, 1.35, 0.85, -0.02), (-3.5, 1.15, 0.80, 0.0),
    (-5.6, 0.90, 0.78, 0.0), (-6.8, 0.78, 0.74, 0.0), (-7.1, 0.74, 0.72, 0.0)], 16, M_BODY, parent=root)
loft("Intake", [(2.9, 0.70, 0.30, -0.55), (2.4, 0.78, 0.50, -0.50), (0.0, 0.78, 0.50, -0.45), (-2.5, 0.60, 0.30, -0.30)], 8, M_DARK, parent=root)
loft("Canopy", [(5.6, 0.05, 0.05, 0.42), (5.2, 0.40, 0.42, 0.42), (4.4, 0.62, 0.62, 0.45), (3.4, 0.60, 0.58, 0.42), (2.6, 0.30, 0.30, 0.38)], 12, M_GLASS, parent=root)
loft("Nozzle", [(-7.0, 0.70, 0.70, 0.0), (-7.4, 0.66, 0.66, 0.0), (-7.9, 0.58, 0.58, 0.0)], 16, M_NOZZLE, cap=False, parent=root)
loft("NozzleInner", [(-7.9, 0.50, 0.50, 0.0), (-7.5, 0.40, 0.40, 0.0)], 16, M_DARK, parent=root)
for side, s in (("R", 1), ("L", -1)):
    def o(pts):
        return pts if s > 0 else [(-x, y) for x, y in pts][::-1]
    slab("Wing" + side, o([(0.55, 2.0), (4.9, -2.6), (4.9, -3.3), (0.55, -3.6)]), 0.14, 0.05, M_BODY, parent=root)
    lp = o([(0.5, 4.4), (0.75, 2.0), (0.55, 1.0)])
    mk("LERX" + side, [(x, y, 0.02) for x, y in lp] + [(x, y, -0.04) for x, y in lp],
       [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], M_BODY, parent=root)
    slab("Stab" + side, o([(0.5, -4.9), (2.9, -6.6), (2.9, -7.2), (0.5, -7.4)]), 0.10, 0.04, M_BODY, origin=(0.6 * s, -6.0, 0.0), parent=root)
    slab("Aileron" + side, o([(1.6, -3.45), (4.0, -3.25), (4.0, -3.75), (1.6, -3.95)]), 0.06, 0.04, M_DARK, origin=(2.8 * s, -3.5, 0.0), parent=root)
    loft("Rail" + side, [(-2.0, 0.08, 0.08, 0), (-3.4, 0.08, 0.08, 0)], 6, M_DARK, parent=root).location.x = 4.95 * s
slab("Fin", [(-3.6, 0.35), (-6.3, 3.4), (-6.75, 3.4), (-6.55, 0.35)], 0.14, 0.06, M_BODY, plane="YZ", parent=root)
slab("Rudder", [(-6.55, 0.6), (-6.75, 3.1), (-7.25, 3.1), (-7.15, 0.6)], 0.08, 0.05, M_DARK, plane="YZ", origin=(0, -6.6, 0.6), parent=root)
for s in (1, -1):
    ob = slab("Ventral" + ("R" if s > 0 else "L"), [(-4.6, -0.25), (-5.8, -0.9), (-6.4, -0.9), (-6.3, -0.25)], 0.05, 0.05, M_DARK, plane="YZ", parent=root)
    ob.location.x = 0.35 * s
    ob.rotation_euler.y = math.radians(-20 * s)

# ---------------- missile ----------------
mroot = bpy.data.objects.new("Missile", None)
scn.collection.objects.link(mroot)
loft("MissileBody", [(1.5, 0.01, 0.01, 0), (1.25, 0.10, 0.10, 0), (1.0, 0.13, 0.13, 0), (-1.4, 0.13, 0.13, 0)], 10, M_WHITE, parent=mroot)
loft("MissileSeeker", [(1.52, 0.01, 0.01, 0), (1.3, 0.09, 0.09, 0)], 10, M_DARK, parent=mroot)
loft("MissileBand", [(0.75, 0.136, 0.136, 0), (0.65, 0.136, 0.136, 0)], 10, M_RED, cap=False, parent=mroot)
for k in range(4):
    for (y0, y1, y2, span) in ((0.9, 0.5, 0.55, 0.22), (-0.9, -1.4, -1.35, 0.28)):
        f = slab("MFin%d_%d" % (k, int(y0 * 10)), [(0.06, y0), (span, y1 + 0.05), (span, y2 - 0.1), (0.06, y1 - 0.05)], 0.015, 0.015, M_WHITE, parent=mroot)
        f.rotation_euler.y = k * math.pi / 2

# ---------------- drop tank (also used as a bomb) ----------------
troot = bpy.data.objects.new("DropTank", None)
scn.collection.objects.link(troot)
loft("TankBody", [(1.9, 0.02, 0.02, 0), (1.5, 0.35, 0.35, 0), (0.8, 0.55, 0.55, 0), (-0.8, 0.55, 0.55, 0), (-1.6, 0.35, 0.35, 0), (-2.0, 0.03, 0.03, 0)], 12, M_BODY, parent=troot)

# ---------------- export ----------------
for rname, fname in (("Jet", "jet_f16style.glb"), ("Missile", "missile_ir.glb"), ("DropTank", "droptank.glb")):
    r = bpy.data.objects[rname]
    bpy.ops.object.select_all(action="DESELECT")
    r.select_set(True)
    for c in r.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out_dir, fname), export_format="GLB", use_selection=True, export_apply=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_yup=True,
    )
    print("exported", fname)
