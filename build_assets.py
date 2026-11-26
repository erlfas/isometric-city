#!/usr/bin/env python3
"""
Headless Blender Asset Pipeline: Lublin Anno Domini 1392
Procedurally generates high-fidelity low-poly 3D models matching historical medieval architecture:
- 1. Old Town Hall (Ratusz) with clock belfry, blind arcades, copper spires, external stairs
- 2. Szmatruz (Cloth & Bread Hall) with brick pillars and market stalls
- 3. Market Stalls with striped scalloped canopies (red/white, blue/white, yellow/white)
- 4. Market Carts with spoked wheels, loaded with goods
- 5. Municipal Stone Well with timber roof and windlass
- 6. House Type 1: Authentic Timber Log House with saddle notches and cabbage garden patch
- 7. House Type 2: Authentic Half-Timber Jettied House with carved corbels and shop shutters
- 8. House Type 3: Patrician Stepped Brick Kamienica with 5-tier pinnacle crow-gable
- 9. Defensive Curtain Wall and Curtain Defense Tower
- 10. Vegetation: oaks, alder, hornbeam, lime, willows, birch, Scots pine, bushes, fern, reeds, boulders, fallen log
- 11. Timber Outbuilding / Backyard Shed
- 12. Gothic Collegiate Parish Church (Fara)
- 13. Romanesque Round Keep (Donżon Zamkowy)
- 14. Kraków Gate & Barbican Drawbridge (Brama Krakowska)
- 15. Grodzka Gate & Czechówka Crossing (Brama Grodzka)
- 16. Castle Archery & Training Yard
- 17. Riverside Watermill with rotating paddle waterwheel and flour dock
- 18. Hilltop Post Windmill (Wiatrak Koźlak) with 4-blade canvas sails and tail-pole
- 19. Stepped Limestone Quarry with timber A-frame jib crane and ashlar blocks
- 20. Logging Camp & Pit Sawmill with two-man pit-saw trestle and log ricks
- 21. Riverside Harbor Wharves with clinker-built cog ship and treadwheel crane
- 22. Blacksmith's Workshop with open forge canopy, glowing coals, anvil, and water quench trough
- 23. Baker's House with domed outdoor brick bread oven, chimney, and gilded pretzel sign
- 24. Brewer's Malthouse with ventilation louvers, cask yard, and outdoor drinking tables
- 25. Tanner's Riverside Workshop with tanning vats, stretched hide racks, and fleshing beam
- 26. Potter's Shed & Kiln Yard with domed pottery kiln, kick-wheel, and terracotta amphora shelves
- 27. Weaver's Half-Timber Workshop with St. Andrew's braces, dye vats, and drying cloth rails
- 28. Dominican Monastery & Cloister Garden with arcaded quad and raised herb beds

All models exported as optimized GLTF/GLB models to public/models/
"""

import os
import sys
import math
import json

import bpy
import bmesh
from mathutils import Vector, Matrix, Color

OUTPUT_DIR = "public/models"
# Linear mean albedo of the grey vegetation textures (public/textures leaf_canopy, tree_bark):
# vertex colours are divided by it so texture x colour lands on the intended shade.
LEAF_TEX_LIN = 0.41
BARK_TEX_LIN = 0.575

def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh, do_unlink=True)

def create_mat(name, color, roughness=0.8, metallic=0.0):
    mat = bpy.data.materials.get(name)
    if not mat:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            rgba = (*color[:3], 1.0) if len(color) == 3 else color
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Roughness"].default_value = roughness
            if "Metallic" in bsdf.inputs:
                bsdf.inputs["Metallic"].default_value = metallic
    return mat

def get_materials():
    return {
        "brick_gothic": create_mat("BrickGothic", (0.58, 0.18, 0.12)),
        "brick_dark": create_mat("BrickDark", (0.42, 0.14, 0.09)),
        "plaster_white": create_mat("PlasterWhite", (0.86, 0.83, 0.76)),
        "plaster_cream": create_mat("PlasterCream", (0.78, 0.72, 0.60)),
        "stone_limestone": create_mat("Limestone", (0.72, 0.68, 0.58)),
        "timber_dark": create_mat("TimberDark", (0.24, 0.16, 0.10)),
        "timber_plank": create_mat("TimberPlank", (0.48, 0.35, 0.22)),
        "timber_weathered": create_mat("TimberWeathered", (0.36, 0.32, 0.28)),
        "roof_tile_red": create_mat("RoofTileRed", (0.68, 0.24, 0.14)),
        "roof_shingle": create_mat("RoofShingle", (0.32, 0.28, 0.24)),
        "roof_thatch": create_mat("RoofThatch", (0.58, 0.48, 0.28)),
        "copper_patina": create_mat("CopperPatina", (0.20, 0.46, 0.40), roughness=0.5),
        "iron_wrought": create_mat("IronWrought", (0.12, 0.12, 0.14), roughness=0.4, metallic=0.7),
        "awning_red_white": create_mat("AwningRedWhite", (0.85, 0.20, 0.18)),
        "awning_blue_white": create_mat("AwningBlueWhite", (0.18, 0.42, 0.82)),
        "awning_yellow_white": create_mat("AwningYellowWhite", (0.88, 0.72, 0.16)),
        "goods_cheese_bread": create_mat("GoodsFood", (0.86, 0.68, 0.26)),
        "goods_fabrics": create_mat("GoodsFabric", (0.45, 0.25, 0.55)),
        "foliage_green": create_mat("FoliageGreen", (0.22, 0.45, 0.18), roughness=0.9),
        "fire_orange": create_mat("FireOrange", (0.95, 0.40, 0.05), roughness=0.2),
        "pottery_terracotta": create_mat("PotteryTerracotta", (0.75, 0.38, 0.22)),
        "tannin_water": create_mat("TanninWater", (0.22, 0.16, 0.12), roughness=0.1),
        "cloth_indigo": create_mat("ClothIndigo", (0.18, 0.28, 0.58)),
        "cloth_red": create_mat("ClothRed", (0.72, 0.18, 0.20)),
        "cloth_madder": create_mat("ClothMadder", (0.75, 0.18, 0.22)),
        "flour_sack_cloth": create_mat("FlourSack", (0.78, 0.74, 0.64)),
        "hide_leather": create_mat("HideLeather", (0.62, 0.44, 0.28)),
        "iron_steel": create_mat("IronSteel", (0.55, 0.57, 0.60), roughness=0.3, metallic=0.8),
        "gold_sign": create_mat("GoldSign", (0.95, 0.75, 0.14), roughness=0.25, metallic=0.5),
        "water_clean": create_mat("WaterClean", (0.22, 0.38, 0.42), roughness=0.1),
        "dye_indigo": create_mat("DyeIndigo", (0.16, 0.26, 0.58), roughness=0.1),
        "dye_madder": create_mat("DyeMadder", (0.72, 0.16, 0.20), roughness=0.1),
        "cloth_violet": create_mat("ClothViolet", (0.45, 0.20, 0.50), roughness=0.85),
        "cloth_gold": create_mat("ClothGold", (0.85, 0.68, 0.18), roughness=0.85),
        "hide_raw": create_mat("HideRaw", (0.78, 0.68, 0.52), roughness=0.8),
        "coal_black": create_mat("CoalBlack", (0.12, 0.12, 0.12), roughness=0.7),
        "clay_mound": create_mat("ClayMound", (0.58, 0.48, 0.38), roughness=0.9),
        "dung": create_mat("Dung", (0.27, 0.2, 0.13), roughness=0.95),
        "brick_oven": create_mat("BrickOven", (0.62, 0.24, 0.14), roughness=0.85),
        "gold_pretzel": create_mat("GoldPretzel", (0.96, 0.76, 0.12), roughness=0.25, metallic=0.55),
        "bread_golden": create_mat("BreadGolden", (0.76, 0.50, 0.20), roughness=0.6),
        "birch_bark": create_mat("BirchBark", (0.84, 0.82, 0.78), roughness=0.8),
        "wood_end_grain": create_mat("WoodEndGrain", (0.75, 0.65, 0.46), roughness=0.7),
        "soot_black": create_mat("SootBlack", (0.08, 0.08, 0.08), roughness=0.95),
        # Linear colour: (0.10, 0.14, 0.18) displayed as a light blue-grey (~89,105,118 sRGB).
        "glass_dark": create_mat("GlassDark", (0.022, 0.026, 0.032), roughness=0.35),
        # Texture-family splits (Phase 3): same colours as the flat originals so models
        # look unchanged until the runtime binds textures by material name.
        "timber_log": create_mat("TimberLog", (0.24, 0.16, 0.10)),
        "timber_log_weathered": create_mat("TimberLogWeathered", (0.36, 0.32, 0.28)),
        "stone_fieldstone": create_mat("StoneFieldstone", (0.72, 0.68, 0.58)),
        # Vegetation (see "Vegetation" below): grey textures, colour in the vertex colours.
        # Base colours = the textures' mean (linear), so the flat fallback looks the same.
        "leaves": create_mat("Leaves", (LEAF_TEX_LIN,) * 3, roughness=0.9),
        "bark": create_mat("Bark", (BARK_TEX_LIN,) * 3, roughness=0.92),
        "river_stone": create_mat("RiverStone", (0.30, 0.30, 0.29), roughness=0.92),
    }


# Per-model material substitutions, applied at export. They split shared flat-colour
# materials into the texture families of docs/material_board:
#   Limestone  -> StoneFieldstone  on vernacular plinths/foundations (rubble masonry);
#                 castle, gates, towers, church, town hall and quarry keep ashlar.
#   TimberDark -> TimberLog        where the slot is the horizontal log body.
FIELDSTONE = {"Limestone": "StoneFieldstone"}
MODEL_MATERIAL_OVERRIDES = {
    "house_timber_log": {"Limestone": "StoneFieldstone", "TimberDark": "TimberLog"},
    "house_tanner": {"TimberWeathered": "TimberLogWeathered", **FIELDSTONE},
    "house_half_timber": FIELDSTONE,
    "shed_timber": FIELDSTONE,
    "town_well": FIELDSTONE,
    "house_baker": FIELDSTONE,
    "house_brewer": FIELDSTONE,
    "blacksmith_workshop": FIELDSTONE,
    "house_potter": FIELDSTONE,
    "house_weaver": FIELDSTONE,
    "watermill": FIELDSTONE,
    "footbridge": FIELDSTONE,
    "windmill": FIELDSTONE,
    "market_cart": FIELDSTONE,
}

# Materials whose texture grain must follow the part's length (beams, braces, posts)
# rather than the world-up wall projection.
UV_ALONG_LENGTH = {"TimberDark", "Bark"}

def add_box(bm, cx, cy, cz, w, d, h, mat_idx=0):
    w2, d2, h2 = w * 0.5, d * 0.5, h * 0.5
    v0 = bm.verts.new(Vector((cx - w2, cy - d2, cz - h2)))
    v1 = bm.verts.new(Vector((cx + w2, cy - d2, cz - h2)))
    v2 = bm.verts.new(Vector((cx + w2, cy + d2, cz - h2)))
    v3 = bm.verts.new(Vector((cx - w2, cy + d2, cz - h2)))
    v4 = bm.verts.new(Vector((cx - w2, cy - d2, cz + h2)))
    v5 = bm.verts.new(Vector((cx + w2, cy - d2, cz + h2)))
    v6 = bm.verts.new(Vector((cx + w2, cy + d2, cz + h2)))
    v7 = bm.verts.new(Vector((cx - w2, cy + d2, cz + h2)))

    faces = [
        bm.faces.new([v0, v3, v2, v1]), # bottom (-Z)
        bm.faces.new([v4, v5, v6, v7]), # top (+Z)
        bm.faces.new([v0, v1, v5, v4]), # front (-Y)
        bm.faces.new([v2, v3, v7, v6]), # back (+Y)
        bm.faces.new([v0, v4, v7, v3]), # left (-X)
        bm.faces.new([v1, v2, v6, v5]), # right (+X)
    ]
    for f in faces:
        f.material_index = mat_idx
    return faces

def add_sloped_roof(bm, cx, cy, z_base, w, d, h, overhang=0.3, mat_idx=0):
    w2 = w * 0.5 + overhang
    d2 = d * 0.5 + overhang
    v0 = bm.verts.new(Vector((cx - w2, cy - d2, z_base)))
    v1 = bm.verts.new(Vector((cx + w2, cy - d2, z_base)))
    v2 = bm.verts.new(Vector((cx + w2, cy + d2, z_base)))
    v3 = bm.verts.new(Vector((cx - w2, cy + d2, z_base)))
    r0 = bm.verts.new(Vector((cx, cy - d2, z_base + h)))
    r1 = bm.verts.new(Vector((cx, cy + d2, z_base + h)))

    f_left = bm.faces.new([v0, r0, r1, v3])
    f_right = bm.faces.new([v1, v2, r1, r0])
    f_front = bm.faces.new([v0, v1, r0])
    f_back = bm.faces.new([v2, v3, r1])

    for f in [f_left, f_right, f_front, f_back]:
        f.material_index = mat_idx

def add_timber_beam(bm, p1, p2, width=0.18, depth=0.18, mat_idx=0):
    d_vec = p2 - p1
    length = d_vec.length
    if length < 1e-5: return []
    d_dir = d_vec / length
    ref = Vector((0, 0, 1)) if abs(d_dir.z) < 0.9 else Vector((0, 1, 0))
    u_dir = d_dir.cross(ref).normalized()
    v_dir = d_dir.cross(u_dir).normalized()

    w2, dp2 = width * 0.5, depth * 0.5
    offs = [-u_dir * w2 - v_dir * dp2, u_dir * w2 - v_dir * dp2, u_dir * w2 + v_dir * dp2, -u_dir * w2 + v_dir * dp2]
    b0 = [bm.verts.new(p1 + off) for off in offs]
    b1 = [bm.verts.new(p2 + off) for off in offs]

    faces = [
        bm.faces.new([b0[3], b0[2], b0[1], b0[0]]),
        bm.faces.new([b1[0], b1[1], b1[2], b1[3]]),
        bm.faces.new([b0[0], b1[0], b1[3], b0[3]]),
        bm.faces.new([b0[1], b1[1], b1[0], b0[0]]),
        bm.faces.new([b0[2], b1[2], b1[1], b0[1]]),
        bm.faces.new([b0[3], b1[3], b1[2], b0[2]]),
    ]
    for f in faces: f.material_index = mat_idx
    return faces

def add_cylinder(bm, cx, cy, cz, radius, height, segs=12, mat_idx=0):
    h2 = height * 0.5
    bot, top = [], []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        x = cx + math.cos(ang) * radius
        y = cy + math.sin(ang) * radius
        bot.append(bm.verts.new(Vector((x, y, cz - h2))))
        top.append(bm.verts.new(Vector((x, y, cz + h2))))
    for i in range(segs):
        nxt = (i + 1) % segs
        f = bm.faces.new([bot[i], bot[nxt], top[nxt], top[i]])
        f.material_index = mat_idx
    bm.faces.new(top).material_index = mat_idx
    bm.faces.new(list(reversed(bot))).material_index = mat_idx

def add_pantile_roof(bm, cx, cy, z_base, w, d, h, overhang=0.45, courses=8, mat_tile=0, mat_trim=1, mat_plaster=0):
    w2 = w * 0.5 + overhang
    d2 = d * 0.5 + overhang
    r_z = z_base + h
    trim_thick = 0.14

    for y_end in [-d2, d2 - trim_thick]:
        add_timber_beam(bm, Vector((cx - w2, cy + y_end, z_base)), Vector((cx, cy + y_end, r_z)), width=0.16, depth=trim_thick, mat_idx=mat_trim)
        add_timber_beam(bm, Vector((cx + w2, cy + y_end, z_base)), Vector((cx, cy + y_end, r_z)), width=0.16, depth=trim_thick, mat_idx=mat_trim)

    # Front Gable
    v_f_lb = bm.verts.new(Vector((cx - w2, cy - d2 + trim_thick, z_base)))
    v_f_rb = bm.verts.new(Vector((cx + w2, cy - d2 + trim_thick, z_base)))
    v_f_top = bm.verts.new(Vector((cx, cy - d2 + trim_thick, r_z)))
    f_front = bm.faces.new([v_f_lb, v_f_rb, v_f_top])
    f_front.material_index = mat_plaster

    y_g = cy - d2 + trim_thick * 0.5
    add_timber_beam(bm, Vector((cx, y_g, z_base)), Vector((cx, y_g, r_z)), width=0.18, depth=0.18, mat_idx=mat_trim)
    add_timber_beam(bm, Vector((cx - w2 * 0.65, y_g, z_base)), Vector((cx, y_g, z_base + h * 0.65)), width=0.15, depth=0.15, mat_idx=mat_trim)
    add_timber_beam(bm, Vector((cx + w2 * 0.65, y_g, z_base)), Vector((cx, y_g, z_base + h * 0.65)), width=0.15, depth=0.15, mat_idx=mat_trim)

    # Back Gable
    v_b_lb = bm.verts.new(Vector((cx - w2, cy + d2 - trim_thick, z_base)))
    v_b_rb = bm.verts.new(Vector((cx + w2, cy + d2 - trim_thick, z_base)))
    v_b_top = bm.verts.new(Vector((cx, cy + d2 - trim_thick, r_z)))
    f_back = bm.faces.new([v_b_rb, v_b_lb, v_b_top])
    f_back.material_index = mat_trim

    y_min, y_max = cy - d2 + trim_thick, cy + d2 - trim_thick
    for c in range(courses):
        t0, t1 = c / courses, (c + 1) / courses
        xl0, zl0 = cx - w2 * (1.0 - t0), z_base + h * t0
        xl1, zl1 = cx - w2 * (1.0 - t1), z_base + h * t1
        v0 = bm.verts.new(Vector((xl0, y_min, zl0 + 0.025)))
        v1 = bm.verts.new(Vector((xl0, y_max, zl0 + 0.025)))
        v2 = bm.verts.new(Vector((xl1, y_max, zl1)))
        v3 = bm.verts.new(Vector((xl1, y_min, zl1)))
        # Winding: reversed so the normal points up/out. [v0, v1, v2, v3] faced down and
        # inward, so every model using this helper rendered its roof dark or, with
        # single-sided materials, not at all (the "cream plaster block" bug).
        bm.faces.new([v3, v2, v1, v0]).material_index = mat_tile

        xr0, zr0 = cx + w2 * (1.0 - t0), z_base + h * t0
        xr1, zr1 = cx + w2 * (1.0 - t1), z_base + h * t1
        vr0 = bm.verts.new(Vector((xr0, y_max, zr0 + 0.025)))
        vr1 = bm.verts.new(Vector((xr0, y_min, zr0 + 0.025)))
        vr2 = bm.verts.new(Vector((xr1, y_min, zr1)))
        vr3 = bm.verts.new(Vector((xr1, y_max, zr1)))
        bm.faces.new([vr3, vr2, vr1, vr0]).material_index = mat_tile

    add_box(bm, cx, cy, r_z + 0.08, 0.32, d2 * 2.0, 0.16, mat_idx=mat_tile)

def _ht_end_extent(kind, timber, proud):
    """How far (m) a wall's plates run past its plaster end, for one end joint kind.

    Each framed wall's timbers occupy the band [proud - t/2, proud + t/2] in front of its
    plaster. At an outside corner the neighbour's band crosses this wall's line at
    s in [-(proud + t/2), -(proud - t/2)], so:
      "flush": plates stop at the plaster end (legacy; a free-standing wall end)
      "post":  this wall owns the corner: plates run through to the neighbour's outer face
      "butt":  the neighbour owns the corner: plates stop against its post/plates
    """
    if kind == "post":
        return proud + timber * 0.5
    if kind == "butt":
        return proud - timber * 0.5
    return 0.0


def add_half_timber_wall(bm, a, b, z0, z1, outward, mat_timber, mat_glass=None,
                         bay=1.5, timber=0.18, proud=0.05, rails=(1.0, 2.5), windows=True,
                         ends=("flush", "flush")):
    """Timber frame (szachulec) over a plaster wall running from a to b, between z0 and z1.

    a, b: (x, y) corners on the plaster face; outward: unit vector out of the wall.
    Square timbers sit `proud` m in front of the plaster, so the infill reads as recessed
    and catches shadow along every member (KEY_FINDINGS section 13).
    Layout: sill and head plates, posts every ~`bay` m, long corner braces in the two
    end bays, and in the inner bays two rails (window sill / lintel) with a St. Andrew's
    cross below and a glazed window between them in alternate bays.

    ends: joint at (a, b), each "flush" (default, free wall end), "post" or "butt".
    Where two framed walls meet at an outside corner, exactly one of them must use "post"
    there and the other "butt". The owner then draws one square corner post on the outer
    corner (centred `proud` beyond the plaster line on both walls) and runs its plates
    through, so the two frames close into one solid corner instead of leaving a
    proud x proud notch between two separate end posts. Walls listed head-to-tail around
    a footprint simply use ends=("post", "butt").
    """
    a = Vector((a[0], a[1], 0.0))
    b = Vector((b[0], b[1], 0.0))
    length = (b - a).length
    t = (b - a) / length
    out = Vector(outward).normalized()
    off = out * proud
    n = max(3, round(length / bay))
    step = length / n
    h = timber * 0.5
    z_sill, z_lintel = z0 + rails[0], z0 + rails[1]
    end_a, end_b = ends

    def P(s, z):
        return a + t * s + off + Vector((0.0, 0.0, z))

    def beam(p, q, size=timber):
        add_timber_beam(bm, p, q, width=size, depth=size, mat_idx=mat_timber)

    s_lo = -_ht_end_extent(end_a, timber, proud)
    s_hi = length + _ht_end_extent(end_b, timber, proud)
    beam(P(s_lo, z0 + h), P(s_hi, z0 + h))                   # sill plate
    beam(P(s_lo, z1 - h), P(s_hi, z1 - h))                   # head plate
    for i in range(n + 1):                                    # posts
        s = min(max(i * step, h), length - h)
        end = end_a if i == 0 else end_b if i == n else None
        if end == "butt":
            continue                                          # the neighbour's corner post
        if end == "post":
            s = -proud if i == 0 else length + proud          # one post on the outer corner
        beam(P(s, z0 + timber), P(s, z1 - timber))

    for i in range(n):
        s0, s1 = i * step + h, (i + 1) * step - h
        if i == 0 and end_a != "flush":
            s0 = h - proud                                    # inner face of the corner post
        if i == n - 1 and end_b != "flush":
            s1 = length - (h - proud)
        if i == 0:                                            # corner brace, foot at the corner
            beam(P(s0, z0 + timber), P(s1, z1 - timber), timber * 0.85)
            continue
        if i == n - 1:
            beam(P(s1, z0 + timber), P(s0, z1 - timber), timber * 0.85)
            continue
        beam(P(s0, z_sill), P(s1, z_sill), timber * 0.9)      # window-sill rail
        beam(P(s0, z_lintel), P(s1, z_lintel), timber * 0.9)  # lintel rail
        beam(P(s0, z0 + timber), P(s1, z_sill - h), timber * 0.75)   # St. Andrew's cross
        beam(P(s1, z0 + timber), P(s0, z_sill - h), timber * 0.75)
        if windows and mat_glass is not None and i % 2 == 1:
            c = a + t * ((s0 + s1) * 0.5) + out * 0.02
            ww, wh = step - timber * 2.2, (z_lintel - z_sill) - timber * 1.6
            along_x = abs(t.x) > 0.5
            zc = (z_sill + z_lintel) * 0.5
            add_box(bm, c.x, c.y, zc, ww if along_x else 0.04, 0.04 if along_x else ww, wh, mat_idx=mat_glass)
            # leaded-window mullion cross, just proud of the glass
            m = c + out * 0.03 + Vector((0, 0, zc))      # c lies on z = 0; lift to window centre
            add_timber_beam(bm, m + Vector((0, 0, -wh * 0.5)), m + Vector((0, 0, wh * 0.5)),
                            width=0.06, depth=0.06, mat_idx=mat_timber)
            add_timber_beam(bm, m - t * (ww * 0.5) + Vector((0, 0, wh * 0.08)), m + t * (ww * 0.5) + Vector((0, 0, wh * 0.08)),
                            width=0.06, depth=0.06, mat_idx=mat_timber)


def add_gable_roof(bm, cx, cy, z_base, w, d, h, overhang, mat_roof, mat_plaster, mat_timber,
                   mat_glass=None, timber=0.18, proud=0.05, frame=True, loft_windows=2,
                   bargeboards=True, eave_lip=0.0, frame_wrap=False):
    """Saddle roof (ridge along Y) with proper gable walls instead of tiled gable ends.

    Slopes follow add_sloped_roof (eaves at z_base, extended by `overhang`). The gables sit
    on the wall planes y = cy +/- d/2 as pentagons in `mat_plaster` (plaster, boards or
    brick) that close up under the eaves.
      frame:        timber frame on the gable (sill, king post, collar, struts); the king
                    post and collar run up to the underside of the roof
      loft_windows: 0, 1 (centred) or 2 small gable windows (needs mat_glass)
      bargeboards:  timber verge boards along the gable edges
      eave_lip:     thickness (m) of a roof-material fascia under each eave, so thatch
                    reads as a thick bundle instead of a paper-thin sheet
      frame_wrap:   the walls below are framed with add_half_timber_wall corner posts
                    (same timber/proud): run the gable sill out over those posts so the
                    corner column is capped instead of stepping in at the wall line
    """
    w2, d2 = w * 0.5 + overhang, d * 0.5 + overhang
    ridge = z_base + h
    v0 = bm.verts.new(Vector((cx - w2, cy - d2, z_base)))
    v1 = bm.verts.new(Vector((cx + w2, cy - d2, z_base)))
    v2 = bm.verts.new(Vector((cx + w2, cy + d2, z_base)))
    v3 = bm.verts.new(Vector((cx - w2, cy + d2, z_base)))
    r0 = bm.verts.new(Vector((cx, cy - d2, ridge)))
    r1 = bm.verts.new(Vector((cx, cy + d2, ridge)))
    bm.faces.new([v0, r0, r1, v3]).material_index = mat_roof
    bm.faces.new([v1, v2, r1, r0]).material_index = mat_roof
    add_box(bm, cx, cy, ridge + 0.05, 0.30, d2 * 2.0, 0.12, mat_idx=mat_roof)   # ridge cap
    if eave_lip > 0:
        for sx in (-1.0, 1.0):
            add_box(bm, cx + sx * (w2 - 0.2), cy, z_base - eave_lip * 0.5 + 0.02, 0.4, d2 * 2.0, eave_lip, mat_idx=mat_roof)

    hw = w * 0.5
    z_edge = z_base + h * (overhang / w2)        # roof height straight above the wall line
    for sgn in (-1.0, 1.0):
        y = cy + sgn * d * 0.5
        pts = [(cx - hw, z_base), (cx + hw, z_base), (cx + hw, z_edge), (cx, ridge), (cx - hw, z_edge)]
        if sgn > 0:
            pts.reverse()                        # keep the face normal pointing out of the gable
        verts = [bm.verts.new(Vector((px, y, pz))) for px, pz in pts]
        bm.faces.new(verts).material_index = mat_plaster

        if bargeboards:                                          # verge boards
            ye = cy + sgn * (d2 - 0.08)
            add_timber_beam(bm, Vector((cx - w2, ye, z_base)), Vector((cx, ye, ridge)), width=0.16, depth=0.18, mat_idx=mat_timber)
            add_timber_beam(bm, Vector((cx + w2, ye, z_base)), Vector((cx, ye, ridge)), width=0.16, depth=0.18, mat_idx=mat_timber)

        yb = y + sgn * proud
        zc = z_base + h * 0.42                                   # collar height
        if frame:                                                # gable frame, proud of the infill
            ht = timber * 0.5
            # Collar and king post end where their upper corners touch the roof plane
            # (roof line at height z is x = w2 * (1 - (z - z_base) / h)), so no plaster
            # sliver shows between the frame and the verge.
            xc = w2 * (1.0 - (zc + ht - z_base) / h)
            z_king = ridge - h * ht / w2
            xs = hw + (proud + ht if frame_wrap else 0.0)        # sill over the corner posts
            add_timber_beam(bm, Vector((cx - xs, yb, z_base + ht)), Vector((cx + xs, yb, z_base + ht)),
                            width=timber, depth=timber, mat_idx=mat_timber)
            add_timber_beam(bm, Vector((cx, yb, z_base + timber)), Vector((cx, yb, z_king)),
                            width=timber, depth=timber, mat_idx=mat_timber)
            add_timber_beam(bm, Vector((cx - xc, yb, zc)), Vector((cx + xc, yb, zc)),
                            width=timber, depth=timber, mat_idx=mat_timber)
            for sx in (-1.0, 1.0):
                add_timber_beam(bm, Vector((cx + sx * hw * 0.8, yb, z_base + timber)), Vector((cx + sx * 0.35, yb, zc - 0.1)),
                                width=timber * 0.8, depth=timber * 0.8, mat_idx=mat_timber)
        if mat_glass is not None and loft_windows:               # small loft windows
            xs = (0.0,) if loft_windows == 1 else (-1.0, 1.0)
            for wx in xs:
                add_box(bm, cx + wx, y + sgn * 0.02, zc + (ridge - zc) * 0.3, 0.55, 0.04, 0.7, mat_idx=mat_glass)


def add_wall_window(bm, c, along, out, w, h, mat_glass, mat_frame, frame=0.12, pointed=False,
                    shutters_mat=None):
    """Framed window on an axis-aligned wall.

    c: Vector at the window centre on the wall face; along: wall direction; out: outward normal.
    Dark glass sits just proud of the wall, framed by jambs, a deeper sill and a head.
    pointed=True gives a Gothic lancet head (two raking members over a glass triangle).
    shutters_mat: if set, two open board shutters hinge out beside the window.
    """
    along = Vector(along).normalized()
    out = Vector(out).normalized()
    up = Vector((0.0, 0.0, 1.0))
    g = c + out * 0.02
    ax = abs(along.x) > 0.5
    add_box(bm, g.x, g.y, g.z, w if ax else 0.04, 0.04 if ax else w, h, mat_idx=mat_glass)
    f = c + out * (frame * 0.5)
    hw, hh = w * 0.5 + frame * 0.5, h * 0.5 + frame * 0.5

    def beam(p, q, size=frame):
        add_timber_beam(bm, p, q, width=size, depth=size, mat_idx=mat_frame)

    beam(f - along * hw - up * hh, f - along * hw + up * hh)                    # jambs
    beam(f + along * hw - up * hh, f + along * hw + up * hh)
    beam(f - along * (hw + 0.08) - up * hh + out * 0.03,
         f + along * (hw + 0.08) - up * hh + out * 0.03, frame * 1.3)          # sill
    if pointed:
        apex = f + up * (hh + w * 0.55)
        beam(f - along * hw + up * hh, apex)
        beam(f + along * hw + up * hh, apex)
        tri = [g - along * (w * 0.5) + up * (h * 0.5), g + along * (w * 0.5) + up * (h * 0.5),
               g + up * (h * 0.5 + w * 0.5)]
        if (tri[1] - tri[0]).cross(tri[2] - tri[1]).dot(out) < 0:
            tri.reverse()                                                        # face outward
        bm.faces.new([bm.verts.new(p) for p in tri]).material_index = mat_glass
    else:
        beam(f - along * hw + up * hh, f + along * hw + up * hh)               # head
    if shutters_mat is not None:
        for s in (-1.0, 1.0):
            p = c + along * s * (hw + w * 0.25 + 0.04) + out * 0.04
            add_box(bm, p.x, p.y, p.z, (w * 0.5) if ax else 0.05, 0.05 if ax else (w * 0.5), h, mat_idx=shutters_mat)


def add_log_corner_crossings(bm, cx, cy, w, d, z0, z1, course=0.25, stub=0.38, mat_idx=0):
    """Saddle-notched corners (wiencie): log ends cross past each corner, alternating
    direction every course as the wall logs interlock."""
    n = int(round((z1 - z0) / course))
    for k in range(n):
        z = z0 + (k + 0.5) * course
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                x, y = cx + sx * w * 0.5, cy + sy * d * 0.5
                if k % 2 == 0:   # log of the X-running wall pokes out in X
                    p, q = Vector((x - sx * 0.15, y, z)), Vector((x + sx * stub, y, z))
                else:            # log of the Y-running wall pokes out in Y
                    p, q = Vector((x, y - sy * 0.15, z)), Vector((x, y + sy * stub, z))
                add_timber_beam(bm, p, q, width=course * 0.95, depth=course * 0.92, mat_idx=mat_idx)


def add_crow_step_gable(bm, cx, y, sgn, z_base, w, steps, step_h, mat_brick, mat_plaster,
                        thick=0.5, niches=True):
    """Brick Gothic crow-stepped gable (szczyt schodkowy) standing proud of the roof.

    sgn: -1 for a gable facing -Y, +1 for +Y. Each step narrows by w / (steps + 1) and is
    capped with plaster coping; plaster pinnacles (sterczyny) stand on every step end, and
    white lancet blind niches (blendy) decorate the face.
    """
    yc = y + sgn * thick * 0.5
    shrink = w / (steps + 1)
    for s in range(steps):
        sw = w - s * shrink
        sz = z_base + s * step_h
        add_box(bm, cx, yc, sz + step_h * 0.5, sw, thick, step_h, mat_idx=mat_brick)
        for sx in (-1.0, 1.0):
            ex = cx + sx * (sw * 0.5 - 0.22)
            add_box(bm, ex, yc, sz + step_h + 0.04, 0.5, thick + 0.08, 0.08, mat_idx=mat_plaster)   # coping
            add_box(bm, ex, yc, sz + step_h + 0.5, 0.32, 0.32, 0.9, mat_idx=mat_plaster)           # pinnacle
    add_box(bm, cx, yc, z_base + steps * step_h + 0.04, w - (steps - 1) * shrink, thick + 0.08, 0.08, mat_idx=mat_plaster)
    if niches:
        yf = y + sgn * (thick + 0.02)
        nw = 0.55
        for i in range(-(steps - 1), steps, 2):
            nx = cx + i * shrink * 0.5
            # tallest step whose half-width still clears this niche
            top_s = max(s for s in range(steps) if (w - s * shrink) * 0.5 - 0.35 > abs(nx - cx) + nw * 0.5)
            z_top = z_base + (top_s + 1) * step_h - 0.45
            z_bot = z_base + 0.4
            if z_top - z_bot < 0.8:
                continue
            add_box(bm, nx, yf, (z_bot + z_top) * 0.5, nw, 0.04, z_top - z_bot, mat_idx=mat_plaster)
            tri = [Vector((nx - nw * 0.5, yf, z_top)), Vector((nx + nw * 0.5, yf, z_top)), Vector((nx, yf, z_top + nw * 0.55))]
            if sgn > 0:
                tri.reverse()
            bm.faces.new([bm.verts.new(p) for p in tri]).material_index = mat_plaster


def add_ashlar_chimney(bm, cx, cy, z_base, w, d, h, mat_stone=0, mat_soot=1):
    h_base, h_taper, h_shaft, h_cap = h * 0.45, h * 0.10, h * 0.40, h * 0.05
    add_box(bm, cx, cy, z_base + h_base * 0.5, w, d, h_base, mat_idx=mat_stone)
    z_taper = z_base + h_base
    w_top, d_top = w * 0.78, d * 0.78
    add_box(bm, cx, cy, z_taper + h_taper * 0.5, (w + w_top) * 0.5, (d + d_top) * 0.5, h_taper, mat_idx=mat_stone)
    z_shaft = z_taper + h_taper
    add_box(bm, cx, cy, z_shaft + h_shaft * 0.5, w_top, d_top, h_shaft, mat_idx=mat_stone)
    z_cap = z_shaft + h_shaft
    add_box(bm, cx, cy, z_cap + h_cap * 0.5, w_top + 0.22, d_top + 0.22, h_cap, mat_idx=mat_stone)
    add_box(bm, cx, cy, z_cap + h_cap + 0.01, w_top * 0.6, d_top * 0.6, 0.02, mat_idx=mat_soot)
    anchor_chimney(cx, cy, z_cap + h_cap)

def add_barrel(bm, cx, cy, cz, radius=0.45, height=1.1, segs=10, mat_wood=0, mat_iron=1):
    add_cylinder(bm, cx, cy, cz, radius, height, segs=segs, mat_idx=mat_wood)
    # Iron binding hoops
    add_cylinder(bm, cx, cy, cz - height * 0.3, radius * 1.02, 0.06, segs=segs, mat_idx=mat_iron)
    add_cylinder(bm, cx, cy, cz + height * 0.3, radius * 1.02, 0.06, segs=segs, mat_idx=mat_iron)

def add_barrel_pyramid(bm, cx, cy, cz, rot_y=False, mat_wood=0, mat_iron=1):
    """Pyramid of 6 beer casks."""
    r = 0.44
    h = 1.05
    # Bottom row of 3
    for i in [-1, 0, 1]:
        by = cy + i * (h * 1.05) if not rot_y else cy
        bx = cx if not rot_y else cx + i * (h * 1.05)
        add_barrel(bm, bx, by, cz + r, radius=r, height=h, mat_wood=mat_wood, mat_iron=mat_iron)
    # Middle row of 2
    for i in [-0.5, 0.5]:
        by = cy + i * (h * 1.05) if not rot_y else cy
        bx = cx if not rot_y else cx + i * (h * 1.05)
        add_barrel(bm, bx, by, cz + r * 2.6, radius=r, height=h, mat_wood=mat_wood, mat_iron=mat_iron)
    # Top barrel
    add_barrel(bm, cx, cy, cz + r * 4.2, radius=r, height=h, mat_wood=mat_wood, mat_iron=mat_iron)

def add_water_trough(bm, cx, cy, cz, w, d, h, mat_wood=0, mat_water=1):
    thick = 0.10
    add_box(bm, cx, cy, cz + thick * 0.5, w, d, thick, mat_idx=mat_wood) # bottom
    add_box(bm, cx, cy - d * 0.5 + thick * 0.5, cz + h * 0.5, w, thick, h, mat_idx=mat_wood) # front
    add_box(bm, cx, cy + d * 0.5 - thick * 0.5, cz + h * 0.5, w, thick, h, mat_idx=mat_wood) # back
    add_box(bm, cx - w * 0.5 + thick * 0.5, cy, cz + h * 0.5, thick, d, h, mat_idx=mat_wood) # left
    add_box(bm, cx + w * 0.5 - thick * 0.5, cy, cz + h * 0.5, thick, d, h, mat_idx=mat_wood) # right
    # Water surface
    add_box(bm, cx, cy, cz + h * 0.82, w - thick * 2, d - thick * 2, 0.05, mat_idx=mat_water)

def add_tavern_table_and_benches(bm, cx, cy, cz, mat_wood=0):
    # Table top
    add_box(bm, cx, cy, cz + 0.75, 1.2, 2.6, 0.08, mat_idx=mat_wood)
    # Table trestle legs
    add_timber_beam(bm, Vector((cx - 0.4, cy - 0.9, cz)), Vector((cx, cy - 0.9, cz + 0.7)), width=0.12, depth=0.12, mat_idx=mat_wood)
    add_timber_beam(bm, Vector((cx + 0.4, cy - 0.9, cz)), Vector((cx, cy - 0.9, cz + 0.7)), width=0.12, depth=0.12, mat_idx=mat_wood)
    add_timber_beam(bm, Vector((cx - 0.4, cy + 0.9, cz)), Vector((cx, cy + 0.9, cz + 0.7)), width=0.12, depth=0.12, mat_idx=mat_wood)
    add_timber_beam(bm, Vector((cx + 0.4, cy + 0.9, cz)), Vector((cx, cy + 0.9, cz + 0.7)), width=0.12, depth=0.12, mat_idx=mat_wood)
    # Two benches
    for bx in [-0.85, 0.85]:
        add_box(bm, cx + bx, cy, cz + 0.45, 0.35, 2.6, 0.06, mat_idx=mat_wood)
        add_box(bm, cx + bx, cy - 0.9, cz + 0.22, 0.25, 0.10, 0.44, mat_idx=mat_wood)
        add_box(bm, cx + bx, cy + 0.9, cz + 0.22, 0.25, 0.10, 0.44, mat_idx=mat_wood)

def add_beehive_dome(bm, cx, cy, z_base, radius, height, segs_u=14, segs_v=6, mat_idx=0):
    rings = []
    for v in range(segs_v):
        phi = (v / segs_v) * (math.pi * 0.5)
        r = radius * math.cos(phi)
        z = z_base + height * math.sin(phi)
        ring_verts = []
        for u in range(segs_u):
            theta = (u / segs_u) * (math.pi * 2.0)
            x = cx + r * math.cos(theta)
            y = cy + r * math.sin(theta)
            ring_verts.append(bm.verts.new(Vector((x, y, z))))
        rings.append(ring_verts)
    top_vert = bm.verts.new(Vector((cx, cy, z_base + height)))
    for v in range(segs_v - 1):
        r1, r2 = rings[v], rings[v + 1]
        for u in range(segs_u):
            nxt = (u + 1) % segs_u
            f = bm.faces.new([r1[u], r1[nxt], r2[nxt], r2[u]])
            f.material_index = mat_idx
    for u in range(segs_u):
        nxt = (u + 1) % segs_u
        f = bm.faces.new([rings[-1][u], rings[-1][nxt], top_vert])
        f.material_index = mat_idx

def add_curved_pretzel(bm, cx, cy, cz, size=0.7, mat_gold=0):
    segs = 16
    r_x = size * 0.55
    r_z = size * 0.42
    thick = 0.075
    points = []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        x = cx + r_x * math.sin(ang)
        z = cz + r_z * (math.cos(ang) - 0.25 * (math.sin(ang)**2))
        points.append(Vector((x, cy, z)))
    for i in range(segs):
        p1 = points[i]
        p2 = points[(i + 1) % segs]
        add_timber_beam(bm, p1, p2, width=thick, depth=thick, mat_idx=mat_gold)
    p_center = Vector((cx, cy, cz - r_z * 0.2))
    p_left_lobe = Vector((cx - r_x * 0.42, cy, cz + r_z * 0.15))
    p_right_lobe = Vector((cx + r_x * 0.42, cy, cz + r_z * 0.15))
    add_timber_beam(bm, p_center, p_left_lobe, width=thick * 0.85, depth=thick * 0.85, mat_idx=mat_gold)
    add_timber_beam(bm, p_center, p_right_lobe, width=thick * 0.85, depth=thick * 0.85, mat_idx=mat_gold)

def add_flour_chute(bm, cx, cy, z_top, length=1.8, width=0.55, depth=0.18, angle_deg=35, mat_wood=0):
    rad = math.radians(angle_deg)
    dx = length * math.cos(rad)
    dz = -length * math.sin(rad)
    p_start = Vector((cx, cy, z_top))
    p_end = Vector((cx + dx, cy, z_top + dz))
    add_timber_beam(bm, p_start, p_end, width=width, depth=0.06, mat_idx=mat_wood)
    add_timber_beam(bm, p_start + Vector((0, -width*0.5, depth*0.5)), p_end + Vector((0, -width*0.5, depth*0.5)), width=0.04, depth=depth, mat_idx=mat_wood)
    add_timber_beam(bm, p_start + Vector((0, width*0.5, depth*0.5)), p_end + Vector((0, width*0.5, depth*0.5)), width=0.04, depth=depth, mat_idx=mat_wood)
    add_timber_beam(bm, Vector((cx, cy, z_top - 0.9)), p_end - Vector((dx * 0.3, 0, dz * 0.3)), width=0.10, depth=0.10, mat_idx=mat_wood)

def add_prop_firewood_pile(bm, cx, cy, cz, w=1.8, d=1.1, h=1.4, mat_bark=0, mat_end=1):
    rows, cols = 4, 5
    log_len, r_log = d, 0.11
    dx, dz = w / cols, h / rows
    for r in range(rows):
        n_logs = cols if r % 2 == 0 else cols - 1
        x_start = cx - (w * 0.5) + (dx * 0.5) + (dx * 0.25 if r % 2 == 1 else 0)
        z = cz + (r + 0.5) * dz
        for c in range(n_logs):
            x = x_start + c * dx
            p1 = Vector((x, cy - log_len * 0.5, z))
            p2 = Vector((x, cy + log_len * 0.5, z))
            add_timber_beam(bm, p1, p2, width=r_log*1.9, depth=r_log*1.9, mat_idx=mat_bark)
            add_box(bm, x, cy - log_len * 0.5 - 0.01, z, r_log * 1.6, 0.02, r_log * 1.6, mat_idx=mat_end)
            add_box(bm, x, cy + log_len * 0.5 + 0.01, z, r_log * 1.6, 0.02, r_log * 1.6, mat_idx=mat_end)

def add_prop_flour_sacks(bm, positions, mat_sack=0):
    for pos in positions:
        x, y, z, rot = pos
        add_box(bm, x, y, z + 0.35, 0.65, 0.52, 0.68, mat_idx=mat_sack)
        add_box(bm, x, y, z + 0.72, 0.24, 0.22, 0.12, mat_idx=mat_sack)
        add_box(bm, x, y, z + 0.81, 0.32, 0.28, 0.08, mat_idx=mat_sack)


def apply_material_overrides(obj, name):
    for old, new in MODEL_MATERIAL_OVERRIDES.get(name, {}).items():
        new_mat = bpy.data.materials.get(new)
        for i, m in enumerate(obj.data.materials):
            if m is not None and m.name == old:
                obj.data.materials[i] = new_mat


def add_world_uvs(obj):
    """UVs in metres (1 UV unit = 1 m); the runtime sets texture.repeat = 1 / tile_m.

    Per face, by its normal n:
      - near-horizontal faces (ground, tops, decks): planar X/Y.
      - everything else: u along the face's horizontal tangent t = Z x n,
        v along b = n x t, which is world-up on walls and up-slope on roofs.
        So brick courses and log rows stay horizontal and roof textures put the
        ridge at the top of the image, consistent across all buildings.
      - UV_ALONG_LENGTH materials: u along the face's longest edge, so wood grain
        follows diagonal braces and posts.
    Blender's glTF exporter writes v' = 1 - v; with three.js textures at flipY = false
    that keeps +v = image up.
    """
    mesh = obj.data
    uv = mesh.uv_layers.new(name="UVMap").data
    up = Vector((0.0, 0.0, 1.0))
    mat_names = [m.name if m else "" for m in mesh.materials]
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        mname = mat_names[poly.material_index] if poly.material_index < len(mat_names) else ""
        if mname in UV_ALONG_LENGTH:
            vids = list(poly.vertices)
            best, t = -1.0, None
            for i in range(len(vids)):
                e = verts[vids[(i + 1) % len(vids)]].co - verts[vids[i]].co
                e = e - n * e.dot(n)                      # keep it in the face plane
                if e.length > best:
                    best, t = e.length, e
            t = t.normalized() if best > 1e-6 else Vector((1.0, 0.0, 0.0))
            b = n.cross(t).normalized()
        elif abs(n.z) > 0.95:
            t, b = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0 if n.z > 0 else -1.0, 0.0))
        else:
            t = up.cross(n)
            t = t.normalized() if t.length > 1e-6 else Vector((1.0, 0.0, 0.0))
            b = n.cross(t).normalized()
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            uv[li].uv = (co.dot(t), co.dot(b))


# -------------------------------------------------------------
# Navigation anchors: where citizens enter a building and where they stand to work.
# Build functions call anchor_door / anchor_spot (Blender coordinates, model space) next to
# the geometry they describe; export_object writes them to the GLB as scene extras
# "anchors" = JSON in glTF coordinates (Y up), read by src/engine/building-anchors.ts.
#   doors: p = sill centre on the outer wall face, n = outward normal, w = clear width,
#          stair = optional path [foot on the ground, ..., landing in front of the door]
#   spots: p = where to stand (on the ground or a deck), yaw = facing (radians, glTF
#          atan2(x, z) convention), tag = what happens there (work | sell | stand | guard)
#   chimneys: [x, y, z] top of each flue (smoke rises from there while the hearth is lit)
# -------------------------------------------------------------
_ANCHORS = {"doors": [], "spots": [], "chimneys": []}


def _gl(v):
    """Blender (x, y, z) -> glTF (x, z, -y), rounded."""
    return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]


def anchor_door(p, n, w, stair=None, h=2.1, steps=None):
    """h = height of the rectangular opening (to the springing on pointed portals); the
    runtime draws the swinging leaf and the dark opening this size. steps = (bm, mat_idx):
    a sill above 0.15 m gets stone steps down to the street, and their stair path."""
    if steps and not stair and p[2] > 0.15:
        stair = add_door_steps(steps[0], p, n, w, steps[1])
    d = {"p": _gl(p), "n": _gl((n[0], n[1], 0.0)), "w": w, "h": h}
    if stair:
        d["stair"] = [_gl(s) for s in stair]
    _ANCHORS["doors"].append(d)


def add_door_steps(bm, p, n, w, mat_idx, tread=0.3, landing=0.35):
    """Stone steps from a raised sill p (on the wall face, outward normal n) down to the
    ground: a landing level with the sill, then treads of equal rise (at most 0.18 m).
    Returns the stair path for anchor_door: foot on the ground -> landing."""
    zs = p[2]
    k = max(1, math.ceil(zs / 0.18))
    rise = zs / k
    nx, ny = n[0], n[1]
    along_x = abs(nx) > 0.5                      # wall runs along y when the normal is +-x
    for j in range(k):
        depth = landing + j * tread
        top = zs - j * rise + 0.012              # a hair above the plinth top (no z-fight)
        cx, cy = p[0] + nx * depth * 0.5, p[1] + ny * depth * 0.5
        sx, sy = (depth, w + 0.4) if along_x else (w + 0.4, depth)
        add_box(bm, cx, cy, top * 0.5, sx, sy, top, mat_idx=mat_idx)
    out = landing + (k - 1) * tread
    foot = (p[0] + nx * (out + 0.35), p[1] + ny * (out + 0.35), 0.0)
    land = (p[0] + nx * landing * 0.5, p[1] + ny * landing * 0.5, zs)
    return [foot, land]


FLUE_STYLES = ("chimney", "clamp", "furnace")   # chimney-smoke.ts FlueStyle (index = 4th number)


def anchor_chimney(x, y, z_top, style="chimney"):
    """Top of a flue (Blender model space). style (chimney-smoke.ts): "chimney" smokes while the
    hearth burns; "clamp" (charcoal clamp vent) smokes thick and pale day and night; "furnace"
    (bloomery shaft) puffs dark with sparks while the smelt is worked."""
    p = list(_gl((x, y, z_top)))
    if style != "chimney":
        p.append(FLUE_STYLES.index(style))
    _ANCHORS["chimneys"].append(p)


NO_SURFACE = -32768   # ground-patches.ts NO_SURFACE


def anchor_ground(bm, mat_names, cell=0.5):
    """Walkable terrain of this model (quarry benches and ramps) as a height grid in the
    anchors: rays straight down on a `cell` grid over the bmesh's bounds (glTF space: x, z =
    -Blender y), heights in cm, NO_SURFACE where they miss. Call with a bmesh that holds only
    the terrain (props added after it stand on it). mat_names: the terrain's materials, which
    the nav grid leaves out of its footprints (ground-patches.ts)."""
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromBMesh(bm)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    x0 = math.floor(min(xs) / cell) * cell
    z0 = math.floor(-max(ys) / cell) * cell
    w = int(math.ceil((max(xs) - x0) / cell)) + 1
    h = int(math.ceil((-min(ys) - z0) / cell)) + 1
    top = max(v.co.z for v in bm.verts) + 10.0
    heights = []
    for r in range(h):
        for c in range(w):
            loc = tree.ray_cast(Vector((x0 + c * cell, -(z0 + r * cell), top)), Vector((0.0, 0.0, -1.0)))[0]
            heights.append(int(round(loc.z * 100)) if loc is not None else NO_SURFACE)
    _ANCHORS["ground"] = {"x0": round(x0, 3), "z0": round(z0, 3), "cell": cell, "w": w, "h": h,
                          "y": heights, "mats": list(mat_names)}


def anchor_machine(kind, **parts):
    """A moving part the runtime adds and animates (src/engine/industry.ts), e.g. a treadwheel
    crane: kind="crane", axle / tip points and axis direction (Blender, converted here)."""
    d = {"kind": kind}
    for k, v in parts.items():
        d[k] = _gl(v) if isinstance(v, (tuple, list, Vector)) and len(v) == 3 else v
    _ANCHORS.setdefault("machines", []).append(d)


def anchor_spot(p, face, tag="work"):
    """face: Blender (x, y) direction the citizen looks in."""
    fx, fz = face[0], -face[1]                       # glTF ground-plane direction
    p = (p[0], p[1], p[2] if len(p) > 2 else 0.0)
    _ANCHORS["spots"].append({"p": _gl(p), "yaw": round(math.atan2(fx, fz), 4), "tag": tag})


def anchor_stall(p, face, tag="horse"):
    """Where a horse (tag "horse") or the wagon (tag "wagon") stands at rest: p = the middle
    of its body on the floor, face = Blender (x, y) direction its head points."""
    p = (p[0], p[1], p[2] if len(p) > 2 else 0.0)
    _ANCHORS.setdefault("stalls", []).append({"p": _gl(p), "yaw": round(math.atan2(face[0], -face[1]), 4), "tag": tag})


def anchor_tie(ring, stand, face):
    """A tie ring (Blender x, y, z) and where the tied horse stands (x, y: middle of its body)
    with its head toward `face`."""
    _ANCHORS.setdefault("ties", []).append({"p": _gl(ring), "a": _gl((stand[0], stand[1], 0.0)),
                                            "yaw": round(math.atan2(face[0], -face[1]), 4)})


# -------------------------------------------------------------
# Interiors (M6): rooms, furniture and the slots people use, placed from data.
# The furniture meshes live in interior_props.glb (build_interior_props, one node per prop,
# front = -Y); a house only says which prop stands where. Exported with the anchors:
#   rooms:     r = [minx, minz, maxx, maxz] glTF floor rectangle inside the walls, y = floor
#              height, holes = stairwells cut in this floor
#   furniture: prop, p (centre of its footprint on the floor), yaw, room, s = [w, d] footprint
#   slots:     k = sleep | seat | work | hearth, pose = lie | sit | stand, p, yaw (facing; for
#              lie: from head to feet), a = [x, z] where to walk before taking it, room
#   ladders:   from / to rooms, foot (lower floor) -> top (upper floor, same x z) -> off (step
#              off beside the hole)
# A slot holds one person; a bed has two. Rooms are listed ground floor first.
# -------------------------------------------------------------
# prop: (w, d, slots); slot = (kind, pose, (x, y, z) local, facing (x, y), approach (x, y))
PROPS = {
    "bed":       (1.5, 2.0, [("sleep", "lie", (-0.36, -0.92, 0.5), (0, -1), (-0.36, -1.5)),
                             ("sleep", "lie", (0.36, -0.92, 0.5), (0, -1), (0.36, -1.5))]),
    "pallet":    (0.85, 1.95, [("sleep", "lie", (0.0, -0.9, 0.15), (0, -1), (0.0, -1.45))]),
    "table":     (2.0, 1.9, [("seat", "sit", (sx * 0.62, sy * 0.66, 0.0), (0, -sy), (sx * 0.62, sy * 1.25))
                             for sy in (-1, 1) for sx in (-1, 0, 1)]),
    "hearth":    (1.4, 1.2, [("hearth", "stand", (0.0, -0.95, 0.0), (0, 1), (0.0, -1.35))]),
    "workbench": (1.8, 0.7, [("work", "stand", (sx * 0.45, -0.72, 0.0), (0, 1), (sx * 0.45, -1.15)) for sx in (-1, 1)]),
    "kneading":  (1.8, 0.65, [("work", "stand", (sx * 0.45, -0.7, 0.0), (0, 1), (sx * 0.45, -1.15)) for sx in (-1, 1)]),
    "loom":      (1.5, 1.6, [("work", "stand", (0.0, -1.0, 0.0), (0, 1), (0.0, -1.45))]),
    "wheel":     (1.0, 1.0, [("work", "stand", (0.0, -0.75, 0.0), (0, 1), (0.0, -1.2))]),
    "vat":       (1.3, 1.3, [("work", "stand", (0.0, -0.95, 0.0), (0, 1), (0.0, -1.4))]),
    "mash_tun":  (1.7, 1.7, [("work", "stand", (0.0, -1.15, 0.0), (0, 1), (0.0, -1.6))]),
    "chest":     (1.0, 0.55, []),
    "shelf":     (1.2, 0.45, []),
    "barrel":    (0.8, 0.8, []),
    "sacks":     (1.3, 0.7, []),
    # Stable (stable_long): a horse stall (partition on its +X side, manger at the back, straw),
    # groomed from the aisle in front; the tack room's saddle rack; hay in the loft; a plank
    # partition module 1.4 m long.
    "stall":     (1.95, 3.2, [("work", "stand", (0.0, -1.85, 0.0), (0, 1), (0.0, -2.25))]),
    "saddle_rack": (1.4, 0.5, []),
    "hay":       (1.6, 1.2, []),
    "plank_wall": (1.4, 0.15, []),
}
LADDER_W, LADDER_OUT, HOLE_OUT = 0.9, 0.45, 1.0   # stairwell width, climber off the wall, hole depth

_INTERIOR = {"rooms": [], "furniture": [], "slots": [], "ladders": []}
_ROOM_USED = []                                     # per room: blocked rects (Blender x0, y0, x1, y1)


def _rot(lx, ly, th):
    c, s = math.cos(th), math.sin(th)
    return (lx * c - ly * s, lx * s + ly * c)


def anchor_room(x0, y0, x1, y1, z):
    """Floor of one storey (Blender model space, inside the walls). Returns the room index."""
    _INTERIOR["rooms"].append({"r": [round(x0, 3), round(-y1, 3), round(x1, 3), round(-y0, 3)],
                               "y": round(z, 3), "holes": []})
    _ROOM_USED.append([])
    k = len(_INTERIOR["rooms"]) - 1
    # Keep the way in clear: 1.6 m wide, 2.4 m deep behind every door on this floor.
    for d in _ANCHORS["doors"]:
        if abs(d["p"][1] - z) < 0.4:
            px, py, nx, ny = d["p"][0], -d["p"][2], d["n"][0], -d["n"][2]
            ex, ey = px - nx * 2.4, py - ny * 2.4
            _ROOM_USED[k].append((min(px, ex) - 0.8 * abs(ny), min(py, ey) - 0.8 * abs(nx),
                                  max(px, ex) + 0.8 * abs(ny), max(py, ey) + 0.8 * abs(nx)))
    return k


def _block(room, x, y, w, d, th):
    hx, hy = _rot(w * 0.5, d * 0.5, th)
    hx2, hy2 = _rot(w * 0.5, -d * 0.5, th)
    ex, ey = max(abs(hx), abs(hx2)), max(abs(hy), abs(hy2))
    _ROOM_USED[room].append((x - ex, y - ey, x + ex, y + ey))


def _free(room, x0, y0, x1, y1, pad=0.0):
    """Inside the room and clear of everything placed (pad: keep that much space around)."""
    rx0, rz0, rx1, rz1 = _INTERIOR["rooms"][room]["r"]
    if x0 < rx0 - 1e-3 or x1 > rx1 + 1e-3 or y0 < -rz1 - 1e-3 or y1 > -rz0 + 1e-3:
        return False
    x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
    return all(x1 <= a0 + 0.05 or x0 >= a1 - 0.05 or y1 <= b0 + 0.05 or y0 >= b1 - 0.05
               for a0, b0, a1, b1 in _ROOM_USED[room])


def furnish(prop, x, y, face=(0, -1), room=0):
    """Stand a prop with its front toward `face` (Blender x, y); its slots go with it."""
    w, d, slots = PROPS[prop]
    th = math.atan2(face[0], -face[1])               # rotation taking local -Y to `face`
    z = _INTERIOR["rooms"][room]["y"]
    _INTERIOR["furniture"].append({"prop": prop, "p": _gl((x, y, z)), "yaw": round(th, 4), "room": room,
                                   "s": [w, d]})
    _block(room, x, y, w, d, th)
    for kind, pose, (lx, ly, lz), (fx, fy), (ax, ay) in slots:
        ox, oy = _rot(lx, ly, th)
        gx, gy = _rot(fx, fy, th)
        qx, qy = _rot(ax, ay, th)
        _INTERIOR["slots"].append({"k": kind, "pose": pose, "p": _gl((x + ox, y + oy, z + lz)),
                                   "yaw": round(math.atan2(gx, -gy), 4),
                                   "a": [round(x + qx, 3), round(-(y + qy), 3)], "room": room,
                                   "f": prop})


def anchor_ladder(x, y, face, lower, upper):
    """Ladder against the wall at (x, y), climbed facing the wall, from room `lower` up through
    a hole in `upper`'s floor; you step off beside the hole."""
    fx, fy = face
    ax, ay = -fy, fx                                 # along the wall
    z0, z1 = _INTERIOR["rooms"][lower]["y"], _INTERIOR["rooms"][upper]["y"]
    th = math.atan2(fx, -fy)
    _INTERIOR["furniture"].append({"prop": "ladder", "p": _gl((x + fx * 0.12, y + fy * 0.12, z0)),
                                   "yaw": round(th, 4), "room": lower, "s": [0.7, 0.3],
                                   "h": round(z1 - z0 + 0.9, 3)})
    foot = (x + fx * LADDER_OUT, y + fy * LADDER_OUT)
    off = (foot[0] + ax * (LADDER_W * 0.5 + 0.45), foot[1] + ay * (LADDER_W * 0.5 + 0.45))
    _INTERIOR["ladders"].append({"from": lower, "to": upper, "foot": _gl((*foot, z0)), "top": _gl((*foot, z1)),
                                 "off": _gl((*off, z1))})
    hx0, hy0 = x - ax * LADDER_W * 0.5, y - ay * LADDER_W * 0.5
    hx1, hy1 = x + ax * LADDER_W * 0.5 + fx * HOLE_OUT, y + ay * LADDER_W * 0.5 + fy * HOLE_OUT
    hole = (min(hx0, hx1), min(hy0, hy1), max(hx0, hx1), max(hy0, hy1))
    _INTERIOR["rooms"][upper]["holes"].append([round(hole[0], 3), round(-hole[3], 3), round(hole[2], 3), round(-hole[1], 3)])
    for room in (lower, upper):
        _ROOM_USED[room].append(hole)
    _ROOM_USED[upper].append((off[0] - 0.3, off[1] - 0.3, off[0] + 0.3, off[1] + 0.3))


def fill_sleepers(room, n, beds=1, chest=True):
    """Beds, then straw pallets, heads to the walls (back wall first, the street front last)
    wherever the floor is free, until n people can sleep. Returns how many fit."""
    rx0, rz0, rx1, rz1 = _INTERIOR["rooms"][room]["r"]
    x0, x1, y0, y1 = rx0, rx1, -rz1, -rz0
    walls = [((0, -1), y1), ((1, 0), x0), ((-1, 0), x1), ((0, 1), y0)]   # face into the room, wall line
    got = 0
    for prop, want in (("bed", beds), ("pallet", 99)):
        w, d, slots = PROPS[prop]
        for face, line in walls:
            if got >= n or (prop == "bed" and want <= 0):
                break
            horizontal = face[1] != 0                   # wall runs along x
            lo, hi = (x0, x1) if horizontal else (y0, y1)
            t = lo
            while t + w <= hi + 1e-6 and got < n and not (prop == "bed" and want <= 0):
                c = t + w * 0.5
                if horizontal:
                    cx, cy = c, line + face[1] * d * 0.5
                    box = (t, min(line, cy + d * 0.5 * face[1]), t + w, max(line, cy + d * 0.5 * face[1]))
                else:
                    cx, cy = line + face[0] * d * 0.5, c
                    box = (min(line, cx + d * 0.5 * face[0]), t, max(line, cx + d * 0.5 * face[0]), t + w)
                if _free(room, *box):
                    furnish(prop, cx, cy, face, room)
                    got += len(slots)
                    want -= 1
                    t += w + 0.1
                else:
                    t += 0.25
    if chest:
        cw, cd, _ = PROPS["chest"]
        for face, line in walls:
            horizontal = face[1] != 0
            lo, hi = (x0, x1) if horizontal else (y0, y1)
            t, placed = lo + 0.1, False
            while t + cw <= hi and not placed:
                if horizontal:
                    cx, cy = t + cw * 0.5, line + face[1] * cd * 0.5
                    box = (t, min(line, line + face[1] * cd), t + cw, max(line, line + face[1] * cd))
                else:
                    cx, cy = line + face[0] * cd * 0.5, t + cw * 0.5
                    box = (min(line, line + face[0] * cd), t, max(line, line + face[0] * cd), t + cw)
                if _free(room, *box, pad=0.4):
                    furnish("chest", cx, cy, face, room)
                    placed = True
                t += 0.25
            if placed:
                break
    if got < n:
        print(f"  note: room {room} sleeps {got} of {n}")
    return got


def export_object(obj, name):
    apply_material_overrides(obj, name)
    add_world_uvs(obj)
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    filepath = os.path.join(OUTPUT_DIR, f"{name}.glb")
    scene = bpy.context.scene
    out = dict(_ANCHORS)
    if not out["chimneys"]:
        del out["chimneys"]
    if _INTERIOR["rooms"]:
        out.update(_INTERIOR)
    if _ANCHORS["doors"] or _ANCHORS["spots"] or any(k in _ANCHORS for k in ("ground", "machines", "stalls", "ties")):
        scene["anchors"] = json.dumps(out)
    elif "anchors" in scene:
        del scene["anchors"]
    _ANCHORS["doors"], _ANCHORS["spots"], _ANCHORS["chimneys"] = [], [], []
    for k in ("ground", "machines", "stalls", "ties"):
        _ANCHORS.pop(k, None)
    for k in _INTERIOR:
        _INTERIOR[k] = []
    _ROOM_USED.clear()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    extra = {}
    if len(obj.data.color_attributes) and bpy.app.version >= (4, 2, 0):
        extra["export_vertex_color"] = "ACTIVE"   # vegetation: COLOR_0 (3.6 exports it by default)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_extras=True,
        **extra
    )
    print(f"Exported: {filepath} ({os.path.getsize(filepath):,} bytes)")

# =============================================================
# Landmark helpers (_lm_*): oriented closed solids, Brick Gothic details, roofs, spires.
# Used by the town hall, Szmatruz, church, monastery, donjon and the two gates.
# _lm_extrude fixes its own winding, so callers may pass any in-plane axes and every
# face (walls, roofs, spires) comes out wound outward.
# =============================================================
_LM_Z = Vector((0.0, 0.0, 1.0))


def _lm_extrude(bm, pts, origin, u, v, n, depth, mat):
    """Convex polygon pts [(a, b)] in the plane origin + u*a + v*b, extruded by n*depth (> 0)."""
    o, u, v, n = Vector(origin), Vector(u), Vector(v), Vector(n).normalized()
    P = [o + u * a + v * b for a, b in pts]
    nrm = Vector((0.0, 0.0, 0.0))
    for i in range(len(P)):
        nrm += P[i].cross(P[(i + 1) % len(P)])
    if nrm.dot(n) < 0:
        P.reverse()                                   # ccw around +n
    vp = [bm.verts.new(p) for p in P]
    vq = [bm.verts.new(p + n * depth) for p in P]
    faces = [bm.faces.new(list(reversed(vp))), bm.faces.new(vq)]
    k = len(P)
    for i in range(k):
        j = (i + 1) % k
        faces.append(bm.faces.new([vp[i], vp[j], vq[j], vq[i]]))
    for f in faces:
        f.material_index = mat
    return faces


def _lm_hexa(bm, pts, mat):
    """Hexahedron from 8 corners in add_box order (bottom -x-y, +x-y, +x+y, -x+y; then top)."""
    v = [bm.verts.new(Vector(p)) for p in pts]
    for a, b, c, d in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)):
        bm.faces.new([v[a], v[b], v[c], v[d]]).material_index = mat


def _lm_obox(bm, c, along, out, w, d, h, mat):
    """Box centred on c, w along `along`, d along `out`, h vertical (any horizontal orientation)."""
    along, out = Vector(along).normalized(), Vector(out).normalized()
    _lm_extrude(bm, [(-w * 0.5, -h * 0.5), (w * 0.5, -h * 0.5), (w * 0.5, h * 0.5), (-w * 0.5, h * 0.5)],
                Vector(c) - out * (d * 0.5), along, _LM_Z, out, d, mat)


def _lm_ngon_prism(bm, cx, cy, z0, z1, r, sides, mat, r_top=None, rot=None, caps=True):
    """Vertical n-gon prism / frustum (r = circumradius). Default rot puts a flat facing +X."""
    rot = math.pi / sides if rot is None else rot
    r_top = r if r_top is None else r_top
    bot, top = [], []
    for i in range(sides):
        a = rot + 2.0 * math.pi * i / sides
        bot.append(bm.verts.new(Vector((cx + r * math.cos(a), cy + r * math.sin(a), z0))))
        top.append(bm.verts.new(Vector((cx + r_top * math.cos(a), cy + r_top * math.sin(a), z1))))
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new([bot[i], bot[j], top[j], top[i]]).material_index = mat
    if caps:
        bm.faces.new(top).material_index = mat
        bm.faces.new(list(reversed(bot))).material_index = mat


def _lm_spire(bm, cx, cy, z0, r, h, sides, mat, rot=None, base_cap=True):
    """n-sided spire / helm / cone from a ring of circumradius r at z0 to an apex h above."""
    rot = math.pi / sides if rot is None else rot
    ring = [bm.verts.new(Vector((cx + r * math.cos(rot + 2.0 * math.pi * i / sides),
                                 cy + r * math.sin(rot + 2.0 * math.pi * i / sides), z0))) for i in range(sides)]
    apex = bm.verts.new(Vector((cx, cy, z0 + h)))
    for i in range(sides):
        bm.faces.new([ring[i], ring[(i + 1) % sides], apex]).material_index = mat
    if base_cap:
        bm.faces.new(list(reversed(ring))).material_index = mat


def _lm_finial(bm, x, y, z, mat_rod, mat_orb, h=1.6, cross=False):
    """Iron spike with a gilded orb (and optional cross) on a spire apex at z."""
    add_timber_beam(bm, Vector((x, y, z - 0.3)), Vector((x, y, z + h)), width=0.09, depth=0.09, mat_idx=mat_rod)
    zo = z + h * 0.35
    _lm_ngon_prism(bm, x, y, zo, zo + 0.12, 0.13, 8, mat_orb, r_top=0.22)
    _lm_ngon_prism(bm, x, y, zo + 0.12, zo + 0.26, 0.22, 8, mat_orb, r_top=0.13)
    if cross:
        add_timber_beam(bm, Vector((x - 0.35, y, z + h - 0.35)), Vector((x + 0.35, y, z + h - 0.35)),
                        width=0.08, depth=0.08, mat_idx=mat_rod)


def _lm_lancet(bm, c, along, out, w, h, mat_glass, mat_frame, frame=0.15, rise=0.6,
               mullion=False, sill=True, proud=0.03):
    """Pointed (lancet) opening on any vertical wall. c = bottom-centre on the wall face.

    Glass (or a plank door leaf) fills a pentagon w wide, h to the springing, w*rise to the
    apex; the frame (jambs, two raking head members, optional sill) stands proud of the wall.
    mat_glass=None draws only the frame (e.g. a gate portal); mat_frame=None only the glass.
    """
    c, along, out = Vector(c), Vector(along).normalized(), Vector(out).normalized()
    top = h + w * rise
    if mat_glass is not None:
        _lm_extrude(bm, [(-w * 0.5, 0.0), (w * 0.5, 0.0), (w * 0.5, h), (0.0, top), (-w * 0.5, h)],
                    c - out * 0.02, along, _LM_Z, out, 0.02 + proud, mat_glass)
    if mat_frame is None:
        return
    f = c + out * (frame * 0.5)
    hw = w * 0.5 + frame * 0.5

    def beam(p, q, s=frame):
        add_timber_beam(bm, p, q, width=s, depth=s, mat_idx=mat_frame)

    beam(f - along * hw, f - along * hw + _LM_Z * h)
    beam(f + along * hw, f + along * hw + _LM_Z * h)
    apex = f + _LM_Z * (top + frame * 0.6)
    beam(f - along * hw + _LM_Z * h, apex)
    beam(f + along * hw + _LM_Z * h, apex)
    if sill:
        beam(f - along * (hw + 0.1) + out * 0.03, f + along * (hw + 0.1) + out * 0.03, frame * 1.3)
    if mullion and mat_glass is not None:
        beam(f + out * 0.01, f + out * 0.01 + _LM_Z * (h + w * rise * 0.45), frame * 0.55)


def _lm_blind(bm, c, along, out, w, h, mat, proud=0.05, rise=0.6):
    """Blind lancet niche panel (blenda) standing `proud` off the wall; c = bottom-centre."""
    c, along, out = Vector(c), Vector(along).normalized(), Vector(out).normalized()
    _lm_extrude(bm, [(-w * 0.5, 0.0), (w * 0.5, 0.0), (w * 0.5, h), (0.0, h + w * rise), (-w * 0.5, h)],
                c - out * 0.02, along, _LM_Z, out, proud + 0.02, mat)


def _lm_disc(bm, c, along, out, r, mat, proud=0.06, segs=12):
    """Round disc (clock dial) centred on c, standing `proud` off the wall."""
    c, along, out = Vector(c), Vector(along).normalized(), Vector(out).normalized()
    pts = [(r * math.cos(2.0 * math.pi * i / segs), r * math.sin(2.0 * math.pi * i / segs)) for i in range(segs)]
    _lm_extrude(bm, pts, c - out * 0.02, along, _LM_Z, out, proud + 0.02, mat)


def _lm_buttress(bm, p, out, along, width, tiers, mat, z0=0.0, back=0.05):
    """Stepped Gothic buttress at wall point p, projecting along `out`.

    tiers: [(height, depth), ...] bottom-up with decreasing depth; every offset and the top
    get a 45-degree weathering slope. back: how far the body reaches into the wall (use
    ~0.6 on convex corners so no sliver gap shows). Returns the top z.
    """
    p = Vector((p[0], p[1], 0.0))
    out, along = Vector(out).normalized(), Vector(along).normalized()
    o = p - along * (width * 0.5)
    z = z0
    for k, (hgt, dep) in enumerate(tiers):
        nxt = tiers[k + 1][1] if k + 1 < len(tiers) else 0.0
        zt = z + hgt
        dz = dep - nxt
        if nxt > 0:
            pts = [(-back, z), (dep, z), (dep, zt), (nxt, zt + dz), (-back, zt + dz)]
        else:
            pts = [(-back, z), (dep, z), (dep, zt), (-back, zt + dz)]
        _lm_extrude(bm, pts, o, out, _LM_Z, along, width, mat)
        z = zt + dz
    return z


def _lm_arcade(bm, o, along, out, piers, pier_w, thick, z_spring, z_top, mat, mat_cap=None,
               rise=0.6, end_piers=True):
    """Open arcade of pointed arches in a wall face. o: point on the face at along-coordinate 0
    and the base height; piers: pier-centre coordinates along `along`; the wall is `thick` deep
    behind the face (away from `out`). Spandrels extruded through the depth give the arches
    real soffits. end_piers=False omits the first/last pier (supplied by another wall)."""
    o, along = Vector(o), Vector(along).normalized()
    n = -Vector(out).normalized()
    hw = pier_w * 0.5
    for i, p in enumerate(piers):
        if not end_piers and i in (0, len(piers) - 1):
            continue
        _lm_extrude(bm, [(p - hw, 0.0), (p + hw, 0.0), (p + hw, z_top), (p - hw, z_top)], o, along, _LM_Z, n, thick, mat)
        if mat_cap is not None:
            _lm_obox(bm, o + along * p + n * (thick * 0.5) + _LM_Z * z_spring, along, n,
                     pier_w + 0.16, thick + 0.16, 0.22, mat_cap)
    for p, q in zip(piers, piers[1:]):
        a, b = p + hw, q - hw
        m = (a + b) * 0.5
        za = min(z_spring + (b - a) * rise, z_top - 0.1)
        _lm_extrude(bm, [(a, z_spring), (m, za), (m, z_top), (a, z_top)], o, along, _LM_Z, n, thick, mat)
        _lm_extrude(bm, [(m, za), (b, z_spring), (b, z_top), (m, z_top)], o, along, _LM_Z, n, thick, mat)


def _lm_saddle_roof(bm, cx, cy, z0, length, span, h, axis, mat, overhang=0.4, end_overhang=0.0, ridge_cap=True):
    """Two roof slopes, ridge along 'x' or 'y', meeting the wall tops at z0 (the eaves drop
    below z0 by the overhang at the same pitch, so there is no gap). Gable ends are left
    open for crow-stepped or plain gables built separately."""
    L2, S2 = length * 0.5 + end_overhang, span * 0.5 + overhang
    ez, rz = z0 - h * overhang / (span * 0.5), z0 + h
    swap = axis == 'y'

    def P(u, v, z):
        return Vector((cx + v, cy + u, z)) if swap else Vector((cx + u, cy + v, z))

    e = [bm.verts.new(P(-L2, -S2, ez)), bm.verts.new(P(L2, -S2, ez)),
         bm.verts.new(P(L2, S2, ez)), bm.verts.new(P(-L2, S2, ez))]
    r0, r1 = bm.verts.new(P(-L2, 0.0, rz)), bm.verts.new(P(L2, 0.0, rz))
    for quad in ([e[0], e[1], r1, r0], [e[2], e[3], r0, r1]):
        bm.faces.new(list(reversed(quad)) if swap else quad).material_index = mat
    if ridge_cap:
        if swap:
            add_box(bm, cx, cy, rz + 0.05, 0.3, 2.0 * L2, 0.14, mat_idx=mat)
        else:
            add_box(bm, cx, cy, rz + 0.05, 2.0 * L2, 0.3, 0.14, mat_idx=mat)


def _lm_hip_roof(bm, cx, cy, z0, w, d, h, mat, overhang=0.3):
    """Hipped roof over a w x d plan (pyramid when square), eaves at z0, ridge along the long side."""
    w2, d2 = w * 0.5 + overhang, d * 0.5 + overhang
    swap = d > w
    a, b = (d2, w2) if swap else (w2, d2)
    rl = max(a - b, 0.0)

    def P(u, v, z):
        return Vector((cx + v, cy + u, z)) if swap else Vector((cx + u, cy + v, z))

    c = [bm.verts.new(P(-a, -b, z0)), bm.verts.new(P(a, -b, z0)), bm.verts.new(P(a, b, z0)), bm.verts.new(P(-a, b, z0))]
    r0 = bm.verts.new(P(-rl, 0.0, z0 + h))
    r1 = bm.verts.new(P(rl, 0.0, z0 + h)) if rl > 1e-3 else r0
    faces = [[c[3], c[0], r0], [c[1], c[2], r1]]
    if r1 is r0:
        faces += [[c[0], c[1], r0], [c[2], c[3], r0]]
    else:
        faces += [[c[0], c[1], r1, r0], [c[2], c[3], r0, r1]]
    for f in faces:
        bm.faces.new(list(reversed(f)) if swap else f).material_index = mat
    return P(-rl, 0.0, z0 + h), P(rl, 0.0, z0 + h)


def _lm_parapet_rect(bm, cx, cy, z, w, d, h, thick, mat, merlon_h=0.0, merlon_w=0.6, pitch=1.2):
    """Rectangular parapet ring (outer size w x d) from z to z+h, optionally crenellated."""
    add_box(bm, cx, cy - d * 0.5 + thick * 0.5, z + h * 0.5, w, thick, h, mat_idx=mat)
    add_box(bm, cx, cy + d * 0.5 - thick * 0.5, z + h * 0.5, w, thick, h, mat_idx=mat)
    add_box(bm, cx - w * 0.5 + thick * 0.5, cy, z + h * 0.5, thick, d - 2.0 * thick, h, mat_idx=mat)
    add_box(bm, cx + w * 0.5 - thick * 0.5, cy, z + h * 0.5, thick, d - 2.0 * thick, h, mat_idx=mat)
    if merlon_h <= 0:
        return
    zc = z + h + merlon_h * 0.5
    n = max(1, int(round((w - merlon_w) / pitch)))
    for i in range(n + 1):
        x = cx - w * 0.5 + merlon_w * 0.5 + i * (w - merlon_w) / n
        for sy in (-1.0, 1.0):
            add_box(bm, x, cy + sy * (d * 0.5 - thick * 0.5), zc, merlon_w, thick, merlon_h, mat_idx=mat)
    m = max(1, int(round((d - merlon_w) / pitch)))
    for j in range(1, m):                                # corners come from the X sides
        y = cy - d * 0.5 + merlon_w * 0.5 + j * (d - merlon_w) / m
        for sx in (-1.0, 1.0):
            add_box(bm, cx + sx * (w * 0.5 - thick * 0.5), y, zc, thick, merlon_w, merlon_h, mat_idx=mat)


def _lm_crow_gable(bm, c, along, out, z_base, w, steps, step_h, mat_brick, mat_plaster, thick=0.5, niches=True):
    """Crow-stepped gable (szczyt schodkowy) facing any horizontal direction.

    c: (x, y) of the gable's inner face centre; the gable occupies c .. c + out*thick, so put
    c `thick` inside the wall line to keep the front flush with the wall below. Plaster
    coping and pinnacles (sterczyny) on every step, a taller central pinnacle, and lancet
    blind niches. Unlike add_crow_step_gable, the top step gets no end copings that would
    duplicate the full-width coping (coplanar overlap).
    """
    c = Vector((c[0], c[1], 0.0))
    along, out = Vector(along).normalized(), Vector(out).normalized()
    shrink = w / (steps + 1)

    def slab(u, uw, z0, z1, d0, d1, mat):
        _lm_extrude(bm, [(u - uw * 0.5, z0), (u + uw * 0.5, z0), (u + uw * 0.5, z1), (u - uw * 0.5, z1)],
                    c + out * d0, along, _LM_Z, out, d1 - d0, mat)

    for s in range(steps):
        sw, sz = w - s * shrink, z_base + s * step_h
        zt = sz + step_h
        slab(0.0, sw, sz, zt, 0.0, thick, mat_brick)
        if s < steps - 1:
            for sx in (-1.0, 1.0):
                ex = sx * (sw * 0.5 - 0.22)
                slab(ex, 0.5, zt, zt + 0.08, -0.04, thick + 0.04, mat_plaster)
                slab(ex, 0.32, zt + 0.08, zt + 0.98, thick * 0.5 - 0.16, thick * 0.5 + 0.16, mat_plaster)
    top_w, zt = w - (steps - 1) * shrink, z_base + steps * step_h
    slab(0.0, top_w, zt, zt + 0.08, -0.04, thick + 0.04, mat_plaster)
    for ex, ph in ((-(top_w * 0.5 - 0.22), 0.9), (top_w * 0.5 - 0.22, 0.9), (0.0, 1.4)):
        slab(ex, 0.32, zt + 0.08, zt + 0.08 + ph, thick * 0.5 - 0.16, thick * 0.5 + 0.16, mat_plaster)
    if not niches:
        return
    nw = 0.55
    for i in range(-(steps - 1), steps, 2):
        nx = i * shrink * 0.5
        ok = [s for s in range(steps) if (w - s * shrink) * 0.5 - 0.35 > abs(nx) + nw * 0.5]
        if not ok:
            continue
        z_top = z_base + (max(ok) + 1) * step_h - 0.45 - nw * 0.6
        z_bot = z_base + 0.4
        if z_top - z_bot < 0.8:
            continue
        _lm_blind(bm, c + out * thick + along * nx + _LM_Z * z_bot, along, out, nw, z_top - z_bot, mat_plaster, proud=0.04)


def _lm_gable_wall(bm, c, along, out, z0, span, h, thick, mat):
    """Plain triangular gable wall; c = base centre on the outer face, built inward."""
    _lm_extrude(bm, [(-span * 0.5, z0), (span * 0.5, z0), (0.0, z0 + h)], Vector((c[0], c[1], 0.0)),
                Vector(along), _LM_Z, -Vector(out), thick, mat)


def _lm_gate_passage(bm, L, W, pw, z_spring, z_top, mat_wall, mat_plinth, mat_frame, plinth_h=1.2,
                     batter=0.4, frame=0.45):
    """Gate-tower base L (along X, the road) x W (along Y, the curtain-wall line), centred on
    the origin, with a pointed-vaulted carriage passage pw wide running through along X.
    Battered limestone plinth on the two side blocks; limestone portal frames at both ends."""
    hl, hw, hp = L * 0.5, W * 0.5, pw * 0.5
    X, Y = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))
    for s in (-1.0, 1.0):
        ylo_b, yhi_b = sorted((s * hp, s * (hw + batter)))
        ylo_t, yhi_t = sorted((s * hp, s * hw))
        _lm_hexa(bm, [(-hl - batter, ylo_b, 0.0), (hl + batter, ylo_b, 0.0), (hl + batter, yhi_b, 0.0), (-hl - batter, yhi_b, 0.0),
                      (-hl, ylo_t, plinth_h), (hl, ylo_t, plinth_h), (hl, yhi_t, plinth_h), (-hl, yhi_t, plinth_h)], mat_plinth)
        add_box(bm, 0.0, s * (hp + hw) * 0.5, (plinth_h + z_top) * 0.5, L, hw - hp, z_top - plinth_h, mat_idx=mat_wall)
    za = z_spring + pw * 0.6
    for poly in ([(-hp, z_spring), (0.0, za), (0.0, z_top), (-hp, z_top)],
                 [(0.0, za), (hp, z_spring), (hp, z_top), (0.0, z_top)]):
        _lm_extrude(bm, poly, Vector((-hl, 0.0, 0.0)), Y, _LM_Z, X, L, mat_wall)
    for s in (-1.0, 1.0):
        _lm_lancet(bm, Vector((s * hl, 0.0, 0.0)), Y, Vector((s, 0.0, 0.0)), pw, z_spring, None, mat_frame,
                   frame=frame, sill=False)


def _lm_finish(bm, mat_list, glb_name, obj_name):
    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_" + obj_name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, glb_name)

# -------------------------------------------------------------
# 1. Old Town Hall (Ratusz Miejski)
# -------------------------------------------------------------
def build_town_hall(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["plaster_white"], mats["roof_tile_red"],
        mats["copper_patina"], mats["stone_limestone"], mats["timber_dark"],
        mats["glass_dark"], mats["timber_plank"], mats["iron_wrought"], mats["gold_sign"]
    ]

    BR, PL, RT, CU, LS, TD, GL, TP, IR, GD = range(10)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z
    W, D, H, Z1, LOG = 18.0, 12.0, 10.0, 4.2, 2.2     # plan, eaves, first floor, loggia depth
    x2, y2 = W * 0.5, D * 0.5
    yb = -y2 + LOG                                      # loggia back wall

    # Ground storey behind the open loggia (on a limestone plinth); upper storey over the full plan
    add_box(bm, 0, (yb + y2) * 0.5, 0.25, W + 0.3, (y2 - yb) + 0.3, 0.5, mat_idx=LS)
    add_box(bm, 0, (yb + y2) * 0.5, Z1 * 0.5, W, y2 - yb, Z1, mat_idx=BR)
    add_box(bm, 0, 0, (Z1 + H) * 0.5, W, D, H - Z1, mat_idx=BR)

    # Market-front loggia (podcienia): six pointed arches on brick piers with limestone imposts
    piers = [-x2 + 0.45 + k * (W - 0.9) / 6 for k in range(7)]
    bays = [(a + b) * 0.5 for a, b in zip(piers, piers[1:])]
    _lm_arcade(bm, (0, -y2, 0), X, -Y, piers, 0.9, 0.8, 2.5, Z1, BR, mat_cap=LS)
    for sx in (-1.0, 1.0):                              # loggia end walls
        yc = (-y2 + 0.8 + yb) * 0.5
        add_box(bm, sx * (x2 - 0.45), yc, Z1 * 0.5, 0.9, yb - (-y2 + 0.8), Z1, mat_idx=BR)
        _lm_blind(bm, Vector((sx * x2, yc, 1.0)), Y, sx * X, 0.5, 1.6, PL)
    for i, bx in enumerate(bays):                       # doors and windows inside the loggia
        if i in (1, 4):
            _lm_lancet(bm, Vector((bx, yb, 0.0)), X, -Y, 1.4, 2.3, TP, LS, frame=0.2, sill=False)
        else:
            _lm_lancet(bm, Vector((bx, yb, 1.0)), X, -Y, 0.9, 1.4, GL, LS, frame=0.14)

    # Limestone string course and eaves cornice
    add_box(bm, 0, 0, Z1, W + 0.24, D + 0.24, 0.22, mat_idx=LS)
    add_box(bm, 0, 0, H - 0.3, W + 0.3, D + 0.3, 0.3, mat_idx=LS)

    # Upper floor: mullioned lancets on the bay axes, white blind niches (blendy) over the piers
    for sy in (-1.0, 1.0):
        for bx in bays:
            _lm_lancet(bm, Vector((bx, sy * y2, 5.3)), X, sy * Y, 1.1, 2.3, GL, LS, frame=0.15, mullion=True)
        for px in piers[1:-1]:
            _lm_blind(bm, Vector((px, sy * y2, 4.8)), X, sy * Y, 0.45, 3.6, PL)
    for sx in (-1.0, 1.0):
        for wy in ((-3.2, -0.2) if sx > 0 else (-3.0, 0.0, 3.0)):
            _lm_lancet(bm, Vector((sx * x2, wy, 5.3)), Y, sx * X, 1.1, 2.3, GL, LS, frame=0.15, mullion=True)
    for wy in (-1.0, 2.6):
        _lm_lancet(bm, Vector((-x2, wy, 1.0)), Y, -X, 0.9, 1.4, GL, LS, frame=0.14)

    # Steep tiled roof (ridge along X) between two crow-stepped gables with pinnacles
    _lm_saddle_roof(bm, 0, 0, H, W - 1.0, D, 6.5, 'x', RT, overhang=0.5)
    for sx in (-1.0, 1.0):
        _lm_crow_gable(bm, (sx * (x2 - 0.5), 0.0), Y, sx * X, H, D, 5, 1.4, BR, PL, thick=0.5)

    # Clock tower rising through the ridge
    TW = 5.2
    t2 = TW * 0.5
    add_box(bm, 0, 0, (H + 21.5) * 0.5, TW, TW, 21.5 - H, mat_idx=BR)
    add_box(bm, 0, 0, 17.0, TW + 0.2, TW + 0.2, 0.25, mat_idx=LS)
    for out, along in ((-Y, X), (Y, X), (X, Y), (-X, Y)):
        cc = out * t2 + Z * 19.2
        _lm_disc(bm, cc, along, out, 1.42, LS, proud=0.04, segs=16)          # stone ring
        _lm_disc(bm, cc, along, out, 1.25, PL, proud=0.08, segs=16)          # dial
        _lm_disc(bm, cc + out * 0.06, along, out, 0.16, GD, proud=0.06, segs=8)
        hub = cc + out * 0.13
        add_timber_beam(bm, hub, hub + Z * 0.95, width=0.08, depth=0.08, mat_idx=IR)
        add_timber_beam(bm, hub, hub + along * 0.6 - Z * 0.3, width=0.08, depth=0.08, mat_idx=IR)
        for k in range(4):                                                   # quarter-hour marks
            a = k * math.pi * 0.5
            p = cc + out * 0.1 + along * (1.05 * math.cos(a)) + Z * (1.05 * math.sin(a))
            _lm_obox(bm, p, along, out, 0.14, 0.04, 0.14, GD)
    for wx in (-1.1, 1.1):
        for sy in (-1.0, 1.0):
            _lm_blind(bm, Y * (sy * t2) + X * wx + Z * 14.4, X, sy * Y, 0.6, 1.6, PL)

    # Corbel table, crenellated gallery, octagonal belfry and copper spire
    add_box(bm, 0, 0, 21.75, TW + 0.8, TW + 0.8, 0.5, mat_idx=LS)
    _lm_parapet_rect(bm, 0, 0, 22.0, TW + 0.8, TW + 0.8, 0.8, 0.35, BR, merlon_h=0.7, merlon_w=0.55, pitch=1.2)
    r8 = 2.1 / math.cos(math.pi / 8)
    _lm_ngon_prism(bm, 0, 0, 22.0, 26.4, r8, 8, BR)
    for k in range(8):
        a = k * math.pi / 4
        out, along = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        if k % 2 == 0:
            _lm_lancet(bm, out * 2.1 + Z * 23.6, along, out, 0.7, 1.7, GL, LS, frame=0.12)
        else:
            _lm_blind(bm, out * 2.1 + Z * 23.8, along, out, 0.45, 1.3, PL)
    _lm_ngon_prism(bm, 0, 0, 26.4, 26.7, r8 + 0.25, 8, LS)
    _lm_spire(bm, 0, 0, 26.7, r8 + 0.3, 9.5, 8, CU, base_cap=False)
    _lm_finial(bm, 0, 0, 36.2, IR, GD, h=1.6)

    # Four corbelled corner turrets (bartizans) with copper needle spires
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            tx, ty = sx * x2, sy * y2
            _lm_ngon_prism(bm, tx, ty, 7.0, 8.4, 0.3, 8, BR, r_top=1.05)
            _lm_ngon_prism(bm, tx, ty, 8.4, 13.0, 1.05, 8, BR)
            _lm_ngon_prism(bm, tx, ty, 13.0, 13.25, 1.18, 8, LS)
            dg = Vector((sx, sy, 0)).normalized()
            _lm_lancet(bm, Vector((tx, ty, 10.2)) + dg * (1.05 * math.cos(math.pi / 8)),
                       Vector((-dg.y, dg.x, 0)), dg, 0.3, 0.9, GL, None)
            _lm_spire(bm, tx, ty, 13.25, 1.2, 4.6, 8, CU, base_cap=False)
            _lm_finial(bm, tx, ty, 17.85, IR, GD, h=1.0)

    # External limestone stair along the +X gable up to the first-floor council door
    steps, run = 9, 0.8
    rise = Z1 / steps
    sx0, sx1, y_land, y_end = x2, x2 + 1.9, 2.0, 5.2
    y0 = y_land - steps * run
    for k in range(steps):
        add_box(bm, (sx0 + sx1) * 0.5, y0 + (k + 0.5) * run, (k + 1) * rise * 0.5,
                sx1 - sx0, run, (k + 1) * rise, mat_idx=LS)
    add_box(bm, (sx0 + sx1) * 0.5, (y_land + y_end) * 0.5, Z1 * 0.5, sx1 - sx0, y_end - y_land, Z1, mat_idx=LS)
    _lm_extrude(bm, [(y0, 0.0), (y_end, 0.0), (y_end, Z1 + 0.9), (y_land, Z1 + 0.9), (y0, 0.9)],
                Vector((sx1, 0, 0)), Y, Z, X, 0.25, LS)                      # raking balustrade
    add_box(bm, (sx0 + sx1 + 0.25) * 0.5, y_end + 0.125, (Z1 + 0.9) * 0.5, sx1 - sx0 + 0.25, 0.25, Z1 + 0.9, mat_idx=LS)
    _lm_lancet(bm, Vector((x2, 3.6, Z1)), Y, X, 1.2, 2.0, TP, LS, frame=0.2, sill=False)

    # Anchors: two ground doors at the back of the loggia; the council door up the stair
    for i in (1, 4):
        anchor_door((bays[i], yb, 0.0), (0, -1), 1.2, h=1.8)
    sxm = (sx0 + sx1) * 0.5
    anchor_door((x2, 3.6, Z1), (1, 0), 1.1, h=1.6,
                stair=[(sxm, y0 - 0.8, 0.0), (sxm, y0, 0.0), (sxm, y_land, Z1), (sxm, 3.6, Z1)])
    for i in (0, 2, 3, 5):                                         # under the loggia arches
        anchor_spot((bays[i], (-y2 + yb) * 0.5), (0, -1), "sell" if i in (0, 5) else "stand")

    _lm_finish(bm, mat_list, "town_hall", "TownHall")

# -------------------------------------------------------------
# 2. Szmatruz (Cloth & Bread Hall)
# -------------------------------------------------------------
def build_szmatruz(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["stone_limestone"], mats["roof_tile_red"],
        mats["timber_dark"], mats["awning_red_white"], mats["awning_blue_white"],
        mats["plaster_white"], mats["glass_dark"], mats["goods_fabrics"],
        mats["goods_cheese_bread"]
    ]
    BR, LS, RT, TD, AR, AB, PL, GL, GF, GB = range(10)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z
    HX, HY = 10.45, 4.45                       # outer faces of the 22 piers (x -10..10, y +-4)
    ZS, ZA, ZE = 3.3, 5.0, 7.0                 # arch springing, arcade top, attic eaves

    # Open pointed arcades on all four sides (22 piers on the long sides) with limestone imposts
    xs = [float(x) for x in range(-10, 11, 2)]
    for s in (-1.0, 1.0):
        _lm_arcade(bm, (0, s * HY, 0), X, s * Y, xs, 0.9, 0.9, ZS, ZA, BR, mat_cap=LS)
        _lm_arcade(bm, (s * HX, 0, 0), Y, s * X, [-4.0, -2.0, 0.0, 2.0, 4.0], 0.9, 0.9, ZS, ZA, BR,
                   mat_cap=LS, end_piers=False)
        for x in xs:
            add_box(bm, x, s * (HY - 0.45), 0.2, 1.1, 1.1, 0.4, mat_idx=LS)          # pier bases
        for y in (-2.0, 0.0, 2.0):
            add_box(bm, s * (HX - 0.45), y, 0.2, 1.1, 1.1, 0.4, mat_idx=LS)

    # Attic storey (cloth store) with string course, cornice, vents and blind niches
    add_box(bm, 0, 0, (ZA + ZE) * 0.5, 2 * HX, 2 * HY, ZE - ZA, mat_idx=BR)
    add_box(bm, 0, 0, ZA, 2 * HX + 0.2, 2 * HY + 0.2, 0.2, mat_idx=LS)
    add_box(bm, 0, 0, ZE - 0.3, 2 * HX + 0.25, 2 * HY + 0.25, 0.3, mat_idx=LS)
    for s in (-1.0, 1.0):
        for i, bx in enumerate(range(-9, 10, 2)):
            if i % 2 == 0:
                _lm_lancet(bm, Vector((bx, s * HY, 5.35)), X, s * Y, 0.5, 0.7, GL, LS, frame=0.1)
            else:
                _lm_blind(bm, Vector((bx, s * HY, 5.3)), X, s * Y, 0.45, 0.8, PL)
        for y in (-2.0, 2.0):
            _lm_blind(bm, Vector((s * HX, y, 5.3)), Y, s * X, 0.45, 0.8, PL)

    # Tiled saddle roof between crow-stepped gables
    _lm_saddle_roof(bm, 0, 0, ZE, 2 * HX - 1.0, 2 * HY, 5.0, 'x', RT, overhang=0.45)
    for s in (-1.0, 1.0):
        _lm_crow_gable(bm, (s * (HX - 0.5), 0.0), Y, s * X, ZE, 2 * HY, 4, 1.45, BR, PL, thick=0.5)

    # Trestle counters along the covered aisle: broadcloth bolts and loaves under small canopies
    for i, bx in enumerate((-7.0, -3.0, 3.0, 7.0)):
        for s in (-1.0, 1.0):
            cy = s * 2.5
            add_box(bm, bx, cy, 0.45, 1.6, 0.9, 0.9, mat_idx=TD)
            goods = GF if (i + (s > 0)) % 2 == 0 else GB
            for gx in (-0.5, 0.0, 0.5):
                add_box(bm, bx + gx, cy, 1.02, 0.4, 0.6, 0.24, mat_idx=goods)
            for px in (-0.75, 0.75):
                add_timber_beam(bm, Vector((bx + px, s * 1.95, 0.0)), Vector((bx + px, s * 1.95, 2.4)),
                                width=0.08, depth=0.08, mat_idx=TD)
            add_box(bm, bx, s * 2.4, 2.44, 1.9, 1.2, 0.08, mat_idx=AR if i % 2 == 0 else AB)
            # Open hall, no door: sellers behind the counters, buyers in the aisle
            anchor_spot((bx, s * 3.25), (0, -s), "sell")
            anchor_spot((bx, s * 1.4), (0, s), "stand")

    _lm_finish(bm, mat_list, "szmatruz", "Szmatruz")

# -------------------------------------------------------------
# 3. Market Stall with Scalloped Striped Canopy
# -------------------------------------------------------------
def build_market_stall(mats, awning_mat_name, name_suffix):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_plank"], mats[awning_mat_name],
        mats["goods_cheese_bread"], mats["goods_fabrics"], mats["plaster_white"]
    ]

    w, d = 3.2, 2.2
    w2, d2 = w * 0.5, d * 0.5
    for cx in [-w2 + 0.1, w2 - 0.1]:
        for cy in [-d2 + 0.1, d2 - 0.1]:
            add_box(bm, cx, cy, 1.4, 0.12, 0.12, 2.8, mat_idx=0)

    add_box(bm, 0, 0, 0.85, w - 0.2, d - 0.2, 0.8, mat_idx=1)
    add_box(bm, 0, -d2 + 0.05, 0.9, w, 0.1, 0.15, mat_idx=0)

    add_box(bm, -0.8, 0.2, 1.35, 0.7, 0.7, 0.3, mat_idx=3)
    add_box(bm, -0.8, -0.4, 1.35, 0.6, 0.5, 0.25, mat_idx=3)
    add_box(bm, 0.6, 0.0, 1.4, 1.0, 0.6, 0.4, mat_idx=4)

    v0 = bm.verts.new(Vector((-w2 - 0.2, -d2 - 0.2, 2.5)))
    v1 = bm.verts.new(Vector((w2 + 0.2, -d2 - 0.2, 2.5)))
    v2 = bm.verts.new(Vector((w2 + 0.2, d2 + 0.2, 2.5)))
    v3 = bm.verts.new(Vector((-w2 - 0.2, d2 + 0.2, 2.5)))
    r0 = bm.verts.new(Vector((0, -d2 - 0.2, 3.2)))
    r1 = bm.verts.new(Vector((0, d2 + 0.2, 3.2)))

    f0 = bm.faces.new([v0, r0, r1, v3])
    f1 = bm.faces.new([v1, v2, r1, r0])
    f2 = bm.faces.new([v0, v1, r0])
    f3 = bm.faces.new([v2, v3, r1])
    for f in [f0, f1, f2, f3]: f.material_index = 2

    for side, ypos in [(1, -d2 - 0.2), (-1, d2 + 0.2)]:
        add_box(bm, 0, ypos, 2.35, w + 0.4, 0.05, 0.35, mat_idx=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new(f"Mesh_MarketStall_{name_suffix}")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new(f"MarketStall_{name_suffix}", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, f"market_stall_{name_suffix}")

# -------------------------------------------------------------
# 4. Market Cart with Spoked Wheels
# -------------------------------------------------------------
def build_market_cart(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_plank"], mats["timber_dark"], mats["iron_wrought"],
        mats["goods_cheese_bread"], mats["stone_limestone"]
    ]

    add_box(bm, 0, 0, 0.85, 1.2, 2.4, 0.1, mat_idx=0)
    add_box(bm, -0.55, 0, 1.15, 0.08, 2.4, 0.5, mat_idx=0)
    add_box(bm, 0.55, 0, 1.15, 0.08, 2.4, 0.5, mat_idx=0)
    add_box(bm, 0, 1.15, 1.15, 1.2, 0.08, 0.5, mat_idx=0)

    add_box(bm, -0.3, -1.8, 0.55, 0.08, 1.6, 0.08, mat_idx=1)
    add_box(bm, 0.3, -1.8, 0.55, 0.08, 1.6, 0.08, mat_idx=1)
    add_box(bm, 0, 0, 0.6, 1.6, 0.1, 0.1, mat_idx=2)

    for wx in [-0.75, 0.75]:
        segs = 8
        for i in range(segs):
            a1 = (i / segs) * math.pi * 2
            a2 = ((i + 1) / segs) * math.pi * 2
            y1, z1 = math.cos(a1) * 0.6, 0.6 + math.sin(a1) * 0.6
            y2, z2 = math.cos(a2) * 0.6, 0.6 + math.sin(a2) * 0.6
            my, mz = (y1 + y2) * 0.5, (z1 + z2) * 0.5
            len_seg = math.hypot(y2 - y1, z2 - z1)
            add_box(bm, wx, my, mz, 0.08, len_seg, 0.08, mat_idx=1)
        add_box(bm, wx, 0, 0.6, 0.18, 0.2, 0.2, mat_idx=2)
        add_box(bm, wx, 0, 0.6, 0.06, 1.1, 0.06, mat_idx=1)
        add_box(bm, wx, 0, 0.6, 0.06, 0.06, 1.1, mat_idx=1)

    add_box(bm, 0, 0.4, 1.15, 0.8, 0.8, 0.7, mat_idx=1)
    add_box(bm, 0, -0.4, 1.05, 0.7, 0.9, 0.5, mat_idx=3)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_MarketCart")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("MarketCart", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "market_cart")

# -------------------------------------------------------------
# 5. Municipal Stone Well (Studnia Miejska)
# -------------------------------------------------------------
def build_town_well(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"], mats["timber_dark"], mats["roof_shingle"],
        mats["iron_wrought"], mats["plaster_cream"]
    ]

    segs = 8
    radius = 1.1
    for i in range(segs):
        a1 = (i / segs) * math.pi * 2
        a2 = ((i + 1) / segs) * math.pi * 2
        x1, y1 = math.cos(a1) * radius, math.sin(a1) * radius
        x2, y2 = math.cos(a2) * radius, math.sin(a2) * radius
        mx, my = (x1 + x2) * 0.5, (y1 + y2) * 0.5
        seg_len = math.hypot(x2 - x1, y2 - y1)
        add_box(bm, mx, my, 0.5, 0.35, seg_len, 1.0, mat_idx=0)

    add_box(bm, -0.9, 0, 1.8, 0.16, 0.16, 2.6, mat_idx=1)
    add_box(bm, 0.9, 0, 1.8, 0.16, 0.16, 2.6, mat_idx=1)
    add_box(bm, 0, 0, 2.8, 1.9, 0.16, 0.16, mat_idx=1)
    add_box(bm, 0, 0, 2.4, 0.9, 0.2, 0.2, mat_idx=3)

    add_sloped_roof(bm, 0, 0, 2.9, 2.2, 1.8, 1.1, overhang=0.2, mat_idx=2)
    add_box(bm, 0.5, 0.5, 1.25, 0.4, 0.4, 0.45, mat_idx=1)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_TownWell")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("TownWell", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "town_well")

# -------------------------------------------------------------
# 6. Improved House Type 1: Timber Log Cottage (Dom zrębowy)
# -------------------------------------------------------------
def build_house_timber_log(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_plank"], mats["roof_thatch"],
        mats["stone_limestone"], mats["brick_gothic"], mats["foliage_green"],
        mats["glass_dark"]
    ]

    # Fieldstone plinth (Limestone -> StoneFieldstone at export)
    add_box(bm, 0, 0, 0.4, 8.4, 11.4, 0.8, mat_idx=3)

    # Interlocking log body (TimberDark -> TimberLog at export) with saddle-notched
    # corners: log ends cross past every corner, alternating each 25 cm course.
    W, D, z0, z1 = 8.0, 11.0, 0.8, 5.6
    add_box(bm, 0, 0, (z0 + z1) * 0.5, W, D, z1 - z0, mat_idx=0)
    add_log_corner_crossings(bm, 0, 0, W, D, z0, z1, course=0.25, mat_idx=0)

    # Plank door and small framed windows with open board shutters
    add_box(bm, 0, -D * 0.5 - 0.05, 0.8 + 1.05, 1.1, 0.12, 2.1, mat_idx=1)
    anchor_door((0, -D * 0.5, z0), (0, -1), 1.0, steps=(bm, 3))
    anchor_spot((-4.8, -2.3), (0, 1))                           # firewood stack
    anchor_spot((5.2, -3.6), (0, 1))                            # cabbage bed
    front, flank = Vector((0, -1, 0)), Vector((1, 0, 0))
    for wx in (-2.4, 2.4):
        add_wall_window(bm, Vector((wx, -D * 0.5, 2.5)), (1, 0, 0), front, 0.8, 0.8,
                        mat_glass=6, mat_frame=1, frame=0.12, shutters_mat=1)
    for wy in (-2.8, 2.2):                                      # camera-facing +X flank
        add_wall_window(bm, Vector((W * 0.5, wy, 2.5)), (0, 1, 0), flank, 0.8, 0.8,
                        mat_glass=6, mat_frame=1, frame=0.12, shutters_mat=1)
    add_wall_window(bm, Vector((-W * 0.5, 0.0, 2.5)), (0, 1, 0), (-1, 0, 0), 0.8, 0.8, mat_glass=6, mat_frame=1)
    add_wall_window(bm, Vector((0.0, D * 0.5, 2.5)), (1, 0, 0), (0, 1, 0), 0.8, 0.8, mat_glass=6, mat_frame=1)

    # Thick thatched roof: board gables (vertical planks), deep thatch eaves, verge boards,
    # one loft window, and ridge cross-timbers (kozly)
    add_gable_roof(bm, 0, 0, z1, W, D, 5.2, overhang=0.6, mat_roof=2, mat_plaster=1, mat_timber=1,
                   mat_glass=6, frame=False, loft_windows=1, eave_lip=0.3)
    for ypos in [-5.0, -2.5, 0.0, 2.5, 5.0]:
        add_box(bm, 0, ypos, 10.9, 0.8, 0.15, 0.5, mat_idx=0)

    # Chimney
    add_box(bm, 2.0, 2.0, 8.5, 1.1, 1.1, 4.5, mat_idx=4)
    anchor_chimney(2.0, 2.0, 10.75)

    # Yard doodads: split-rail fence, vegetable patch, firewood cord
    add_box(bm, 5.2, 0, 0.2, 2.0, 6.0, 0.2, mat_idx=5) # cabbage bed
    add_box(bm, -4.8, 0, 0.6, 0.8, 3.0, 1.0, mat_idx=0) # firewood stack

    # One room: hearth under the chimney, table, a carpenter's / cooper's bench by the
    # flank window, everyone's beds along the back and the -X wall.
    anchor_room(-3.85, -5.35, 3.85, 5.35, z0)
    furnish("hearth", 2.0, 2.0, (-1, 0))
    furnish("table", -1.3, -2.4)
    furnish("workbench", 3.45, -2.4, (-1, 0))
    furnish("barrel", 3.3, -4.85)
    furnish("sacks", 2.0, -4.95, (0, 1))
    furnish("shelf", -3.6, -4.2, (1, 0))
    fill_sleepers(0, 10, beds=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_HouseLog")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("HouseLog", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "house_timber_log")

# -------------------------------------------------------------
# 7. Improved House Type 2: Half-Timber Jettied House (Kamienica szachulcowa)
# -------------------------------------------------------------
def build_house_half_timber(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["plaster_white"], mats["timber_dark"], mats["roof_tile_red"],
        mats["stone_limestone"], mats["brick_gothic"], mats["timber_plank"],
        mats["glass_dark"]
    ]

    # Ground floor: stone/brick plinth
    add_box(bm, 0, 0, 2.2, 8.0, 12.0, 4.4, mat_idx=3)
    # Shop opening with fold-down wooden counter shutters
    add_box(bm, -1.8, -6.05, 1.8, 1.4, 0.15, 2.6, mat_idx=1)
    add_box(bm, 1.8, -6.05, 2.0, 2.2, 0.15, 1.6, mat_idx=5) # shutter
    add_box(bm, 1.8, -6.3, 1.3, 2.4, 0.5, 0.1, mat_idx=5) # display shelf
    anchor_door((-1.8, -6.0, 0.0), (0, -1), 1.2, h=2.4)
    anchor_spot((1.8, -7.2), (0, -1), "sell")
    anchor_spot((-4.8, -2.4), (1, 0))                           # firewood cord

    # Overhanging 2nd floor jetty: lime-plaster infill (recessed) in a timber frame on all
    # four sides. Previously four solid TimberDark slabs hid the plaster entirely, so the
    # storey read as a dark band instead of white panels between dark beams.
    W, D, z0, z1 = 8.8, 12.6, 4.3, 8.1
    add_box(bm, 0, 0, (z0 + z1) * 0.5, W, D, z1 - z0, mat_idx=0)
    x2, y2 = W * 0.5, D * 0.5
    for a, b, out in [((-x2, -y2), (x2, -y2), (0, -1, 0)),   # street facade (-Y)
                      ((x2, -y2), (x2, y2), (1, 0, 0)),      # camera-facing flank (+X)
                      ((x2, y2), (-x2, y2), (0, 1, 0)),
                      ((-x2, y2), (-x2, -y2), (-1, 0, 0))]:
        # Walls run head-to-tail, so each owns the corner at its start (one solid corner
        # post, plates through) and butts against its neighbour's at its end.
        add_half_timber_wall(bm, a, b, z0, z1, Vector(out), mat_timber=1, mat_glass=6,
                             ends=("post", "butt"))

    # Carved wooden corbels under jetty
    for cx in [-4.0, -2.0, 0.0, 2.0, 4.0]:
        add_box(bm, cx, -6.2, 4.3, 0.35, 0.5, 0.7, mat_idx=1)

    # Clay tiled medieval gable roof (framed plaster gables) with attic dormer
    add_gable_roof(bm, 0, 0, z1, W, D, 5.5, overhang=0.4, mat_roof=2, mat_plaster=0, mat_timber=1, mat_glass=6,
                   frame_wrap=True)
    add_box(bm, 2.2, -2.0, 11.2, 1.6, 2.2, 1.8, mat_idx=0)
    add_sloped_roof(bm, 2.2, -2.0, 12.1, 1.6, 2.2, 1.0, overhang=0.2, mat_idx=2)

    # Backyard rain barrel and firewood cord
    add_cylinder(bm, 4.8, -4.5, 0.6, radius=0.45, height=1.2, segs=8, mat_idx=1)
    add_box(bm, -4.8, 0, 0.8, 0.8, 3.5, 1.4, mat_idx=1)

    # Shop and kitchen downstairs (counter behind the shutter), sleeping upstairs.
    anchor_room(-3.85, -5.85, 3.85, 5.85, 0.0)
    anchor_room(-4.25, -6.15, 4.25, 6.15, 4.4)
    furnish("workbench", 1.8, -5.3, (0, 1))
    furnish("workbench", 3.45, 0.5, (-1, 0))
    furnish("hearth", -2.6, 5.15)
    furnish("table", 0.8, 3.2)
    furnish("chest", 3.3, 5.3)
    furnish("shelf", -3.6, -1.5, (1, 0))
    furnish("barrel", -3.3, -4.9)
    furnish("sacks", 3.45, -3.0, (-1, 0))
    anchor_ladder(-3.85, 2.2, (1, 0), 0, 1)
    fill_sleepers(1, 11, beds=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_HouseHalfTimber")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("HouseHalfTimber", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "house_half_timber")

# -------------------------------------------------------------
# 8. Improved House Type 3: Patrician Stepped Brick Kamienica
# -------------------------------------------------------------
def build_house_patrician_brick(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["plaster_white"], mats["roof_tile_red"],
        mats["stone_limestone"], mats["iron_wrought"], mats["glass_dark"],
        mats["timber_plank"]
    ]

    # Ground + 1st floors in Polish Gothic Brick: 9m wide x 14m deep x 8m high
    W, D, H = 9.0, 14.0, 8.0
    x2, y2 = W * 0.5, D * 0.5
    add_box(bm, 0, 0, H * 0.5, W, D, H, mat_idx=0)

    # Limestone plinth, string course between storeys, and eaves cornice
    add_box(bm, 0, 0, 0.35, W + 0.24, D + 0.24, 0.7, mat_idx=3)
    add_box(bm, 0, 0, 4.1, W + 0.16, D + 0.16, 0.2, mat_idx=3)
    add_box(bm, 0, 0, H - 0.12, W + 0.2, D + 0.2, 0.24, mat_idx=3)

    # Corner buttresses on the street facade, with sloped-look limestone caps
    for sx in (-1.0, 1.0):
        add_box(bm, sx * (x2 - 0.35), -y2 - 0.25, 3.6, 0.7, 0.5, 7.2, mat_idx=0)
        add_box(bm, sx * (x2 - 0.35), -y2 - 0.25, 7.3, 0.8, 0.6, 0.2, mat_idx=3)

    # Pointed Gothic portal: limestone surround, plank door; cellar street trapdoor
    portal = Vector((0.0, -y2, 0.7 + 1.35))
    # (the window helper's "glass" panel is the plank door leaf here: mat_glass=6)
    add_wall_window(bm, portal, (1, 0, 0), (0, -1, 0), 1.5, 2.7, mat_glass=6, mat_frame=3,
                    frame=0.28, pointed=True)
    add_box(bm, 2.8, -7.6, 0.2, 1.6, 1.2, 0.3, mat_idx=4) # cellar iron hatch
    anchor_door((0.0, -y2, 0.7), (0, -1), 1.3, h=2.0, steps=(bm, 3))
    anchor_spot((2.8, -8.8), (0, 1))                            # at the cellar hatch
    anchor_spot((-2.4, -8.2), (0, -1), "stand")

    # Lancet windows with limestone surrounds: street facade, +X flank (camera side), -X, back
    def lancet(c, along, out, w=1.0, h=1.8):
        add_wall_window(bm, c, along, out, w, h, mat_glass=5, mat_frame=3, frame=0.14, pointed=True)

    for wx in (-2.6, 2.6):
        lancet(Vector((wx, -y2, 2.2)), (1, 0, 0), (0, -1, 0), h=1.4)          # ground floor
    for wx in (-2.6, 0.0, 2.6):
        lancet(Vector((wx, -y2, 5.6)), (1, 0, 0), (0, -1, 0))                 # upper floor
    for sx, out in ((1.0, (1, 0, 0)), (-1.0, (-1, 0, 0))):
        for wy in (-4.5, -1.5, 1.5, 4.5):
            lancet(Vector((sx * x2, wy, 2.2)), (0, 1, 0), out, h=1.4)
            lancet(Vector((sx * x2, wy, 5.6)), (0, 1, 0), out)
    for wx in (-2.6, 0.0, 2.6):
        lancet(Vector((wx, y2, 5.6)), (1, 0, 0), (0, 1, 0))

    # High pitched clay tile roof; gable ends are brick (hidden behind the crow steps)
    add_gable_roof(bm, 0, 0, H, W, D, 6.0, overhang=0.2, mat_roof=2, mat_plaster=0, mat_timber=0,
                   frame=False, loft_windows=0, bargeboards=False)

    # Crow-stepped gables (szczyt schodkowy) with pinnacles and white lancet blind niches,
    # on the street front and, plainer, on the back
    add_crow_step_gable(bm, 0, -y2, -1.0, H, W, steps=5, step_h=1.3, mat_brick=0, mat_plaster=1)
    add_crow_step_gable(bm, 0, y2, 1.0, H, W, steps=5, step_h=1.3, mat_brick=0, mat_plaster=1, niches=False)

    # Hall downstairs (benches at the street windows, table, hearth, chests), chambers above.
    anchor_room(-4.35, -6.85, 4.35, 6.85, 0.7)
    anchor_room(-4.35, -6.85, 4.35, 6.85, 4.1)
    furnish("workbench", -2.6, -6.45, (0, 1))
    furnish("workbench", 2.6, -6.45, (0, 1))
    furnish("workbench", 4.0, -2.0, (-1, 0))
    furnish("table", 0.0, 1.5)
    furnish("hearth", 2.9, 6.2)
    furnish("chest", -3.6, 6.5)
    furnish("chest", -2.4, 6.5)
    furnish("shelf", 4.1, 1.8, (-1, 0))
    furnish("barrel", -3.9, -1.5)
    furnish("sacks", -3.95, -3.2, (1, 0))
    anchor_ladder(-4.35, 3.6, (1, 0), 0, 1)
    fill_sleepers(1, 11, beds=3)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_HousePatrician")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("HousePatrician", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "house_patrician_brick")

# -------------------------------------------------------------
# 9. Curtain Wall & Defense Tower
# -------------------------------------------------------------
def build_curtain_wall(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["stone_limestone"], mats["timber_dark"],
        mats["roof_tile_red"]
    ]

    add_box(bm, 0, 0, 1.0, 16.0, 2.6, 2.0, mat_idx=1)
    add_box(bm, 0, 0, 5.0, 16.0, 2.4, 6.0, mat_idx=0)

    for x in range(-7, 8, 2):
        add_box(bm, x, 1.1, 8.8, 1.2, 0.4, 1.6, mat_idx=0)

    add_box(bm, 0, -1.0, 7.6, 16.0, 1.4, 0.2, mat_idx=2)
    add_box(bm, 0, -1.6, 8.3, 16.0, 0.1, 1.2, mat_idx=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_CurtainWall")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("CurtainWall", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "curtain_wall")

def build_defense_tower(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["stone_limestone"], mats["roof_tile_red"],
        mats["timber_dark"]
    ]

    add_box(bm, 0, 0, 1.0, 7.4, 7.4, 2.0, mat_idx=1)
    add_box(bm, 0, 0, 8.0, 7.0, 7.0, 12.0, mat_idx=0)

    add_box(bm, 0, 0, 14.6, 8.2, 8.2, 1.4, mat_idx=1)
    for cx in [-3.5, 0, 3.5]:
        for cy in [-3.5, 3.5]:
            add_box(bm, cx, cy, 16.0, 1.4, 0.5, 1.4, mat_idx=0)

    add_box(bm, 0, 0, 18.0, 7.6, 7.6, 3.0, mat_idx=2)
    add_box(bm, 0, 0, 20.2, 4.0, 4.0, 2.0, mat_idx=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_DefenseTower")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("DefenseTower", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "curtain_tower")

# -------------------------------------------------------------
# 10. Medieval Oak Tree & Timber Shed
# -------------------------------------------------------------
# =============================================================
# Vegetation: forest trees, riverbank trees, bushes and undergrowth.
# Three materials for all of it, so 2,000+ placed plants are three batches:
#   Leaves (leaf_canopy) and Bark (tree_bark) are grey textures; each species' colour is in
#   the vertex colours (COLOR_0, linear, divided by the texture's mean so texture x colour
#   lands on the sRGB colour written here). RiverStone = plaster_lime tinted grey, moss in COLOR_0.
# Crowns are lumpy icosphere clumps whose normals bend toward the crown's centre, so a crown
# shades as one soft volume with lumps (the painted trees in concept_art/), and clumps get
# darker toward the crown's base and core. Origin = ground centre, Blender Z up.
# =============================================================
import random

_Z = Vector((0.0, 0.0, 1.0))


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _vc(hexstr, tex=LEAF_TEX_LIN):
    """sRGB hex -> vertex colour that, times a texture of linear mean `tex`, shows that colour."""
    h = hexstr.lstrip("#")
    return tuple(_lin(int(h[i:i + 2], 16) / 255.0) / tex for i in (0, 2, 4))


def _mul(c, k):
    if isinstance(k, (int, float)):
        k = (k, k, k)
    return tuple(min(1.0, max(0.0, a * b)) for a, b in zip(c, k))


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class _Veg:
    """One plant: bmesh + per-vertex colours and normals, exported as one GLB."""
    LEAF, BARK, STONE = 0, 1, 2

    def __init__(self, mats, seed):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")
        self.rng = random.Random(seed)
        self.mats = [mats["leaves"], mats["bark"], mats["river_stone"]]
        # Per-vertex colour and custom normal, per-face colour override (bark marks, berries).
        # Kept in bmesh layers: BMVert/BMFace wrappers are not stable dict keys.
        self.lc = self.bm.verts.layers.float_color.new("vc_tmp")
        self.ln = self.bm.verts.layers.float_vector.new("n_tmp")
        self.lf = self.bm.faces.layers.int.new("fc_tmp")
        self.fcols = [None]
        self.has_n = False

    def setv(self, v, rgb):
        v[self.lc] = (rgb[0], rgb[1], rgb[2], 1.0)

    def setn(self, v, n):
        v[self.ln] = n
        self.has_n = True

    def setf(self, f, rgb):
        f[self.lf] = len(self.fcols)
        self.fcols.append(rgb)

    def r(self, a, b):
        return self.rng.uniform(a, b)

    # --- primitives ---------------------------------------------------------------
    def blob(self, c, rad, mat, tone, rough=0.16, sub=1, crown=None, smooth=True, rot=None):
        """Lumpy ellipsoid (sub 0: 56-tri UV sphere, 1: 80-tri icosphere, 2: 320). tone(co) -> rgb.
        crown = (centre, radii, w): bend normals toward the crown volume's normal by w.
        rot: 3x3 Matrix tilting the ellipsoid about its centre."""
        if sub == 0:
            got = bmesh.ops.create_uvsphere(self.bm, u_segments=7, v_segments=5, radius=1.0)
        else:
            got = bmesh.ops.create_icosphere(self.bm, subdivisions=sub + 1, radius=1.0)
        verts = got["verts"]
        cv = Vector(c)
        for v in verts:
            d = v.co.normalized()
            k = 1.0 + rough * (self.rng.random() * 2.0 - 1.0)
            p = Vector((d.x * rad[0] * k, d.y * rad[1] * k, d.z * rad[2] * k))
            n = Vector((d.x / rad[0], d.y / rad[1], d.z / rad[2])).normalized()
            if rot is not None:
                p, n = rot @ p, rot @ n
            v.co = cv + p
            if crown:
                (kx, ky, kz), (qx, qy, qz), w = crown
                nc = Vector(((v.co.x - kx) / qx ** 2, (v.co.y - ky) / qy ** 2, (v.co.z - kz) / qz ** 2))
                if nc.length > 1e-6:
                    n = (n * (1.0 - w) + nc.normalized() * w).normalized()
            if smooth:
                self.setn(v, n)
            self.setv(v, tone(v.co))
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f.material_index = mat
            f.smooth = smooth
        return verts, faces

    def tube(self, pts, radii, sides, mat, tone, twist=None):
        """Tapered tube along pts; a radius of 0 at the end closes it to a point. Open at the
        start (sunk into the ground or the parent limb). tone(i, co) -> rgb. Returns faces."""
        pts = [Vector(p) for p in pts]
        axis = (pts[-1] - pts[0]).normalized()
        ref = Vector((1.0, 0.0, 0.0)) if abs(axis.z) > 0.7 else _Z
        a0 = self.rng.uniform(0, math.tau) if twist is None else twist
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            u = ref.cross(d).normalized()
            w = d.cross(u)
            if radii[i] <= 0.0:
                v = self.bm.verts.new(p)
                self.setn(v, d)
                self.setv(v, tone(i, p))
                rings.append([v])
                continue
            ring = []
            for j in range(sides):
                a = a0 + math.tau * j / sides
                o = u * math.cos(a) + w * math.sin(a)
                v = self.bm.verts.new(p + o * radii[i])
                self.setn(v, o)
                self.setv(v, tone(i, v.co))
                ring.append(v)
            rings.append(ring)
        faces = []
        for r0, r1 in zip(rings, rings[1:]):
            for j in range(sides):
                j1 = (j + 1) % sides
                if len(r1) == 1:
                    f = self.bm.faces.new([r0[j], r0[j1], r1[0]])
                else:
                    f = self.bm.faces.new([r0[j], r0[j1], r1[j1], r1[j]])
                f.material_index = mat
                f.smooth = True
                faces.append(f)
        return faces

    def blade(self, pts, widths, side, mat, tone, fold=0.0):
        """Flat strip along pts, width across `side` (unit vector); width 0 = pointed tip.
        fold lifts the midrib (V-section, two quads across) so the blade catches light."""
        faces = []
        prev = None
        for i, p in enumerate(pts):
            p = Vector(p)
            hw = widths[i] * 0.5
            if hw <= 0.0:
                row = [self.bm.verts.new(p)]
            elif fold:
                mid = p + _Z * fold * widths[i]
                row = [self.bm.verts.new(p - side * hw), self.bm.verts.new(mid), self.bm.verts.new(p + side * hw)]
            else:
                row = [self.bm.verts.new(p - side * hw), self.bm.verts.new(p + side * hw)]
            for v in row:
                self.setv(v, tone(i, v.co))
            if prev is not None:
                if len(row) == 1:
                    for a, b in zip(prev, prev[1:]):
                        faces.append(self.bm.faces.new([a, b, row[0]]))
                else:
                    for k in range(len(row) - 1):
                        faces.append(self.bm.faces.new([prev[k], prev[k + 1], row[k + 1], row[k]]))
            prev = row
        for f in faces:
            f.material_index = mat
            f.smooth = False
        return faces

    # --- export --------------------------------------------------------------------
    def export(self, name):
        bm = self.bm
        for f in bm.faces:
            fc = self.fcols[f[self.lf]]
            for lp in f.loops:
                c = fc or lp.vert[self.lc]
                if not fc and c[3] == 0.0:                     # never set
                    c = (1.0, 1.0, 1.0)
                lp[self.col] = (min(1.0, c[0]), min(1.0, c[1]), min(1.0, c[2]), 1.0)
        bm.verts.index_update()
        normals = [tuple(v[self.ln]) for v in bm.verts]
        mesh = bpy.data.meshes.new("Mesh_" + name)
        bm.to_mesh(mesh)
        bm.free()
        for m in self.mats:
            mesh.materials.append(m)
        for a in ("vc_tmp", "n_tmp", "fc_tmp"):
            if a in mesh.attributes:
                mesh.attributes.remove(mesh.attributes[a])
        if self.has_n:
            if hasattr(mesh, "use_auto_smooth"):          # Blender < 4.1
                mesh.use_auto_smooth = True
            mesh.normals_split_custom_set_from_vertices(normals)
        attr = mesh.color_attributes.get("Col")
        mesh.color_attributes.active_color = attr
        if hasattr(mesh.color_attributes, "render_color_index"):
            mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
        zs = [v.co.z for v in mesh.vertices]
        rad = max(math.hypot(v.co.x, v.co.y) for v in mesh.vertices)
        print(f"  {name}: {tris} tris, height {max(zs):.1f} m, radius {rad:.1f} m")
        export_object(obj, name)


def _crown_tone(leaf, zlo, zhi, centre, rxy, k=1.0, hue=(1.0, 1.0, 1.0)):
    """Leaf colour for a point: darker toward the crown's base and its core (self-shading)."""
    def tone(co):
        t = min(1.0, max(0.0, (co.z - zlo) / max(zhi - zlo, 1e-3)))
        q = min(1.0, math.hypot(co.x - centre[0], co.y - centre[1]) / max(rxy, 1e-3))
        s = (0.60 + 0.46 * t) * (0.84 + 0.16 * q) * k
        return _mul(leaf, (s * hue[0], s * hue[1], s * hue[2]))
    return tone


def _bark_tone(bark, base_dark=0.7, h_full=2.0):
    """Bark colour, darker (damp, mossy) near the ground."""
    def tone(i, co):
        t = min(1.0, max(0.0, co.z / h_full))
        return _mul(bark, base_dark + (1.0 - base_dark) * t)
    return tone


def _clumps(v, n, centre, radii, size, shape="ellipsoid", flat=0.8, top=True, spread=0.78):
    """Clump centres and radii inside a crown envelope. shape: ellipsoid | cone | dome."""
    cx, cy, cz = centre
    rx, ry, rz = radii
    out = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        # Fibonacci directions (even coverage), jittered, mostly on the upper/outer shell.
        zf = 1.0 - (i + 0.5) / n * 1.7                  # 1 .. -0.7
        a = i * golden + v.r(-0.4, 0.4)
        rr = math.sqrt(max(0.0, 1.0 - zf * zf))
        f = v.r(0.62, 1.0) * spread
        x, y, z = math.cos(a) * rr * f, math.sin(a) * rr * f, zf * f
        if shape == "cone":                              # narrower toward the top
            w = 1.0 - (z + 1.0) * 0.5 * 0.75
            x, y = x * w * 1.25, y * w * 1.25
        elif shape == "dome":                            # flat bottom, round top
            z = abs(z) * 0.9 - 0.25
        s = size * v.r(0.82, 1.15)
        out.append(((cx + x * rx, cy + y * ry, cz + z * rz), (s, s * v.r(0.9, 1.1), s * flat)))
    if top:
        s = size * 0.95
        out.append(((cx + v.r(-0.3, 0.3), cy + v.r(-0.3, 0.3), cz + rz * 0.72), (s, s, s * flat)))
    return out


def _tree(mats, name, seed, height, trunk_top, trunk_r, leaf, bark, n, size, crown_r, crown_z,
          shape="ellipsoid", flat=0.8, limbs=4, lean=(0.0, 0.0), sides=7, normal_w=0.55,
          hue_var=0.08, extra=None, flare=1.45, spread=0.78):
    """Broadleaf tree: tapered trunk with root flare, `limbs` limbs into the crown, n clumps.
    crown_r = (rx, ry, rz) envelope half-sizes around (0, 0, crown_z), `height` = top target."""
    v = _Veg(mats, seed)
    lx, ly = lean
    # Trunk: root flare, then a slight wander up to trunk_top.
    zs = [0.0, 0.35, 1.2] + [1.2 + (trunk_top - 1.2) * k / 3.0 for k in (1, 2, 3)]
    pts, radii = [], []
    for i, z in enumerate(zs):
        t = z / trunk_top
        wob = 0.0 if i < 2 else v.r(-0.12, 0.12)
        pts.append((lx * t + wob, ly * t + v.r(-0.08, 0.08) * (i > 1), z))
        radii.append(trunk_r * (flare if i == 0 else 1.12 if i == 1 else 1.0 - 0.45 * t))
    v.tube(pts, radii, sides, _Veg.BARK, _bark_tone(bark))
    top = Vector(pts[-1])
    cc = (lx, ly, crown_z)
    clumps = _clumps(v, n, cc, crown_r, size, shape, flat, spread=spread)
    # Limbs: from the upper trunk toward the lowest/outermost clumps (they show beneath).
    order = sorted(clumps, key=lambda c: c[0][2] - 0.4 * math.hypot(c[0][0] - lx, c[0][1] - ly))
    for (c, rad) in order[:limbs]:
        z0 = trunk_top * v.r(0.55, 0.85)
        p0 = Vector((lx * z0 / trunk_top, ly * z0 / trunk_top, z0))
        p2 = Vector(c) * 0.88 + p0 * 0.12
        p1 = p0.lerp(p2, 0.5) + Vector((0, 0, v.r(0.2, 0.6)))
        r0 = trunk_r * v.r(0.35, 0.5)
        v.tube([p0, p1, p2], [r0, r0 * 0.6, 0.0], 5, _Veg.BARK, _bark_tone(bark, 1.0))
    zlo = min(c[2] - r[2] for c, r in clumps)
    zhi = max(c[2] + r[2] for c, r in clumps)
    rxy = max(crown_r[0], crown_r[1])
    crown = (cc, (crown_r[0] + size * 0.6, crown_r[1] + size * 0.6, crown_r[2] + size * 0.5), normal_w)
    for (c, rad) in clumps:
        k = 1.0 + v.r(-hue_var, hue_var)
        warm = v.r(-1.0, 1.0) * hue_var
        hue = (1.0 + warm, 1.0 + warm * 0.4, 1.0 - warm * 1.2)
        v.blob(c, rad, _Veg.LEAF, _crown_tone(leaf, zlo, zhi, cc, rxy, k, hue), crown=crown)
    if extra:
        extra(v, clumps, zlo, zhi)
    v.export(name)


# --- broadleaves ------------------------------------------------------------------------
OAK_LEAF, OAK_BARK = _vc("#587A32"), _vc("#5E554C", BARK_TEX_LIN)


def build_tree_oak(mats):
    """Pedunculate oak, ~16 m, broad spreading crown on a short thick bole."""
    clear_scene()
    _tree(mats, "tree_oak", 11, 16, 6.0, 0.55, OAK_LEAF, OAK_BARK, n=10, size=2.9,
          crown_r=(5.8, 5.2, 3.6), crown_z=9.0, flat=0.78, limbs=5)


def build_tree_oak_b(mats):
    """Old oak, ~19 m, wider and taller, leaning a little."""
    clear_scene()
    _tree(mats, "tree_oak_b", 23, 19, 7.0, 0.68, OAK_LEAF, OAK_BARK, n=10, size=3.2,
          crown_r=(6.8, 6.0, 4.2), crown_z=10.8, flat=0.78, limbs=5, lean=(0.5, -0.3))


def build_tree_oak_c(mats):
    """Younger oak, ~13 m."""
    clear_scene()
    _tree(mats, "tree_oak_c", 37, 13, 4.6, 0.36, _mul(OAK_LEAF, (1.04, 1.06, 1.0)), OAK_BARK, n=8,
          size=2.3, crown_r=(4.0, 3.8, 3.0), crown_z=7.6, flat=0.85, limbs=4)


ALDER_LEAF, ALDER_BARK = _vc("#3A5A2A"), _vc("#4E4842", BARK_TEX_LIN)


def build_tree_alder(mats):
    """Black alder, ~14 m: straight stem to the top, dark narrow crown (riverbank)."""
    clear_scene()
    _tree(mats, "tree_alder", 41, 14, 11.5, 0.3, ALDER_LEAF, ALDER_BARK, n=9, size=1.9,
          crown_r=(2.6, 2.6, 4.2), crown_z=8.6, shape="cone", flat=1.0, limbs=3, sides=6)


def build_tree_alder_b(mats):
    """Black alder, ~12 m, leaning toward the water."""
    clear_scene()
    _tree(mats, "tree_alder_b", 43, 12, 9.5, 0.26, _mul(ALDER_LEAF, 1.06), ALDER_BARK, n=8, size=1.7,
          crown_r=(2.3, 2.2, 3.6), crown_z=7.6, shape="cone", flat=1.0, limbs=3, sides=6, lean=(0.9, 0.2))


HORNBEAM_LEAF, HORNBEAM_BARK = _vc("#4C7631"), _vc("#8A877E", BARK_TEX_LIN)


def build_tree_hornbeam(mats):
    """Hornbeam, ~14 m: smooth grey stem, dense oval crown."""
    clear_scene()
    _tree(mats, "tree_hornbeam", 51, 14, 5.5, 0.32, HORNBEAM_LEAF, HORNBEAM_BARK, n=9, size=2.3,
          crown_r=(3.8, 3.6, 3.8), crown_z=8.4, flat=0.9, limbs=4)


LIME_LEAF, LIME_BARK = _vc("#688C38"), _vc("#5C544C", BARK_TEX_LIN)


def build_tree_lime(mats):
    """Small-leaved lime (linden), ~18 m: tall domed crown, fresh green."""
    clear_scene()
    _tree(mats, "tree_lime", 61, 18, 7.0, 0.45, LIME_LEAF, LIME_BARK, n=10, size=2.6,
          crown_r=(4.6, 4.4, 5.2), crown_z=10.5, flat=0.95, limbs=4)


# --- willows --------------------------------------------------------------------------
WILLOW_LEAF, WILLOW_BARK = _vc("#7B9168"), _vc("#6A6255", BARK_TEX_LIN)


def build_tree_willow(mats):
    """Pollarded crack willow, ~9 m: squat trunk, knobbly head, upright shoots, silvery crown."""
    clear_scene()
    v = _Veg(mats, 71)
    head = 2.6
    v.tube([(0, 0, 0), (0, 0, 0.3), (0.1, 0.05, 1.3), (0.05, -0.05, head)], [0.72, 0.56, 0.5, 0.52], 7,
           _Veg.BARK, _bark_tone(WILLOW_BARK))
    v.blob((0.05, -0.05, head + 0.15), (0.78, 0.74, 0.5), _Veg.BARK, lambda co: _mul(WILLOW_BARK, 0.85),
           rough=0.25, sub=1)
    tips = []
    for i in range(9):
        a = math.tau * i / 9 + v.r(-0.25, 0.25)
        o = v.r(0.2, 0.45)
        p0 = Vector((math.cos(a) * o, math.sin(a) * o, head + 0.25))
        out = v.r(0.9, 2.2)
        p2 = Vector((math.cos(a) * out, math.sin(a) * out, head + v.r(3.0, 4.6)))
        v.tube([p0, p0.lerp(p2, 0.5), p2], [0.07, 0.05, 0.0], 3, _Veg.BARK, _bark_tone(_mul(WILLOW_BARK, 1.2), 1.0))
        tips.append(p2)
    cc, cr = (0, 0, head + 3.6), (2.6, 2.6, 2.4)
    clumps = []
    for i in range(7):
        a = math.tau * i / 7 + v.r(-0.3, 0.3)
        d = v.r(1.3, 2.1)
        clumps.append(((math.cos(a) * d, math.sin(a) * d, head + v.r(2.6, 4.0)), (1.45, 1.45, 1.9)))
    clumps.append(((0.0, 0.0, head + 4.6), (1.6, 1.6, 1.5)))
    zlo, zhi = min(c[2] - r[2] for c, r in clumps), max(c[2] + r[2] for c, r in clumps)
    for c, r in clumps:
        rr = tuple(x * v.r(0.88, 1.12) for x in r)
        v.blob(c, rr, _Veg.LEAF, _crown_tone(WILLOW_LEAF, zlo, zhi, cc, cr[0], v.r(0.92, 1.06)),
               crown=(cc, (3.6, 3.6, 3.2), 0.5))
    v.export("tree_willow")


def build_tree_willow_weeping(mats):
    """White willow, ~11 m, leaning over the water, with hanging curtains of foliage."""
    clear_scene()
    v = _Veg(mats, 79)
    lx, ly = 1.4, 0.4
    pts = [(0, 0, 0), (0.05, 0, 0.35), (0.4, 0.1, 2.0), (0.9, 0.25, 3.8), (lx, ly, 5.6)]
    v.tube(pts, [0.62, 0.5, 0.42, 0.36, 0.26], 7, _Veg.BARK, _bark_tone(WILLOW_BARK))
    cc, R = Vector((lx + 0.3, ly, 7.4)), 4.4
    clumps = []
    for i in range(4):                                   # low domed top
        a = math.tau * i / 4 + v.r(-0.3, 0.3)
        d = v.r(1.3, 2.2)
        clumps.append(((cc.x + math.cos(a) * d, cc.y + math.sin(a) * d, cc.z + v.r(0.7, 1.5)), (2.3, 2.3, 1.2)))
    clumps.append(((cc.x, cc.y, cc.z + 2.0), (2.0, 2.0, 1.1)))
    for c, r in clumps:
        p2 = Vector(c) * 0.8 + Vector((lx, ly, 5.4)) * 0.2
        v.tube([(lx, ly, 5.2), p2], [0.2, 0.0], 4, _Veg.BARK, _bark_tone(WILLOW_BARK, 1.0))
    zlo, zhi = 1.2, cc.z + 3.2
    leaf = _mul(WILLOW_LEAF, (1.0, 1.02, 1.04))
    for c, r in clumps:
        v.blob(c, r, _Veg.LEAF, _crown_tone(leaf, zlo, zhi, cc, R, v.r(0.92, 1.08)), sub=0,
               crown=(tuple(cc), (R + 1.0, R + 1.0, 4.4), 0.45))
    # Weeping: many slim strands arching out of the dome and falling straight, almost to the
    # ground, in two rings (inner ones shorter and darker), with gaps between them, so the
    # crown reads as hanging curtains instead of one bell-shaped blob.
    for ring, (n, rad0, rad1, drop, shade) in enumerate(((15, 0.62, 1.0, (0.8, 2.6), 1.0),
                                                        (9, 0.42, 0.74, (2.2, 3.6), 0.8))):
        for i in range(n):
            a = math.tau * (i + 0.5 * ring) / n + v.r(-0.08, 0.08)
            ca, sa = math.cos(a), math.sin(a)
            r0, r1 = R * rad0 * v.r(0.92, 1.05), R * rad1 * v.r(0.94, 1.06)
            z0 = cc.z + v.r(1.0, 1.6) - ring * 0.4
            zb = v.r(*drop)                                  # strand tip height above ground
            pts = [(cc.x + ca * r0, cc.y + sa * r0, z0),
                   (cc.x + ca * (r0 + r1) * 0.52, cc.y + sa * (r0 + r1) * 0.52, z0 + 0.15),
                   (cc.x + ca * r1, cc.y + sa * r1, cc.z - 0.6),
                   (cc.x + ca * r1 * 1.03, cc.y + sa * r1 * 1.03, zb + 1.0),
                   (cc.x + ca * r1 * 1.04, cc.y + sa * r1 * 1.04, zb)]   # tapering to a ragged hem
            k = shade * v.r(0.9, 1.08) * (1.06 if i % 2 else 0.9)
            tone = _crown_tone(leaf, zlo, zhi, cc, R, k)
            v.tube(pts, [0.58, 0.68, 0.6, 0.42, 0.0], 5, _Veg.LEAF, lambda i, co, tone=tone: tone(co))
    v.export("tree_willow_weeping")


# --- birch and pine -------------------------------------------------------------------
BIRCH_LEAF = _vc("#7E9C4A")
BIRCH_BARK, BIRCH_MARK = _vc("#F0ECE2", BARK_TEX_LIN), _vc("#2E2A26", BARK_TEX_LIN)


def _birch_stem(v, base, lean, h, r0):
    """White stem with dark lenticel marks (per-face colours) and a black-fissured foot."""
    n = 7
    pts = [(base[0] + lean[0] * (k / (n - 1)) ** 1.3 + (v.r(-0.08, 0.08) if k else 0),
            base[1] + lean[1] * (k / (n - 1)) ** 1.3 + (v.r(-0.08, 0.08) if k else 0),
            h * k / (n - 1)) for k in range(n)]
    radii = [r0 * (1.25 if k == 0 else 1.0 - 0.7 * k / (n - 1)) for k in range(n)]
    radii[-1] = 0.0
    faces = v.tube(pts, radii, 6, _Veg.BARK, lambda i, co: BIRCH_BARK)
    for f in faces:
        z = f.calc_center_median().z
        if z < 1.0 or (z < 1.8 and v.rng.random() < 0.6):
            v.setf(f, _mul(BIRCH_MARK, 1.4))
        elif v.rng.random() < 0.22:
            v.setf(f, BIRCH_MARK)
    return pts


def _birch(mats, name, seed, stems, per_stem=7):
    clear_scene()
    v = _Veg(mats, seed)
    clumps = []
    for (bx, by), (lx, ly), h, r0 in stems:
        pts = _birch_stem(v, (bx, by), (lx, ly), h, r0)
        top = Vector(pts[-1])
        cc = (top.x * 0.9, top.y * 0.9, h * 0.68)
        cs = _clumps(v, per_stem - 1, cc, (1.7, 1.7, h * 0.26), 1.25, flat=1.35, spread=0.85)
        for c, r in cs:                                 # slender twigs out to the clumps
            z0 = max(h * 0.42, c[2] - 2.2)
            k = z0 / h
            p0 = Vector((bx + lx * k, by + ly * k, z0))
            v.tube([p0, Vector(c) * 0.85 + p0 * 0.15], [0.05, 0.0], 3, _Veg.BARK, lambda i, co: BIRCH_BARK)
        clumps += [(c, r, cc) for c, r in cs]
    zlo = min(c[2] - r[2] for c, r, _ in clumps)
    zhi = max(c[2] + r[2] for c, r, _ in clumps)
    for c, r, cc in clumps:
        v.blob(c, r, _Veg.LEAF, _crown_tone(BIRCH_LEAF, zlo, zhi, cc, 2.0, v.r(0.92, 1.05)), rough=0.2,
               crown=(cc, (2.6, 2.6, 4.0), 0.4))
    v.export(name)


def build_tree_birch(mats):
    """Silver birch, ~14 m: slender white stem, light airy crown."""
    _birch(mats, "tree_birch", 81, [((0, 0), (0.5, 0.2), 14.0, 0.19)])


def build_tree_birch_b(mats):
    """Silver birch, two stems from one stool, ~13 m."""
    _birch(mats, "tree_birch_b", 83, [((0.15, 0.0), (1.5, 0.4), 13.0, 0.16), ((-0.15, 0.05), (-1.2, -0.6), 12.0, 0.14)], per_stem=5)


PINE_LEAF = _vc("#2E4C3E")
PINE_BARK_LO, PINE_BARK_HI = _vc("#5A4A40", BARK_TEX_LIN), _vc("#C27A45", BARK_TEX_LIN)


def _pine(mats, name, seed, h, r0, tiers):
    """Scots pine: tall bare stem, grey-brown below and orange above, flat-topped umbrella of
    dark blue-green pads. tiers = [(z, n pads, pad radius, spread)]."""
    clear_scene()
    v = _Veg(mats, seed)

    def bark(i, co):
        t = min(1.0, max(0.0, (co.z / h - 0.35) / 0.3))
        return _mix(_mul(PINE_BARK_LO, 0.8 + 0.2 * min(1.0, co.z / 2.0)), PINE_BARK_HI, t * t * (3 - 2 * t))
    n = 7
    pts, radii = [], []
    lx, ly = v.r(-0.6, 0.6), v.r(-0.6, 0.6)
    for k in range(n):
        t = k / (n - 1)
        pts.append((lx * t * t + (v.r(-0.15, 0.15) if 0 < k < n - 1 else 0),
                    ly * t * t + (v.r(-0.15, 0.15) if 0 < k < n - 1 else 0), h * 0.92 * t))
        radii.append(r0 * (1.3 if k == 0 else 1.0 - 0.75 * t))
    v.tube(pts, radii, 6, _Veg.BARK, bark)
    for _ in range(3):                                   # dead branch stubs on the bare stem
        z = h * v.r(0.3, 0.5)
        a = v.r(0, math.tau)
        p0 = Vector((lx * (z / h) ** 2, ly * (z / h) ** 2, z))
        v.tube([p0, p0 + Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, -0.15))], [0.05, 0.0], 3, _Veg.BARK,
               lambda i, co: _mul(PINE_BARK_LO, 1.1))
    pads = []
    for z, cnt, rad, spread in tiers:
        a0 = v.r(0, math.tau)
        for i in range(cnt):
            a = a0 + math.tau * i / cnt + v.r(-0.35, 0.35)
            d = spread * v.r(0.6, 1.0) if cnt > 1 else v.r(0.0, 0.4)
            t = (z / h) ** 2
            c = (lx * t + math.cos(a) * d, ly * t + math.sin(a) * d, z + v.r(-0.5, 0.5))
            r = rad * v.r(0.8, 1.15)
            pads.append((c, (r, r * v.r(0.85, 1.0), r * 0.38)))
            p0 = Vector((lx * t, ly * t, c[2] - 0.9))
            v.tube([p0, Vector(c) * 0.9 + p0 * 0.1], [0.11, 0.0], 4, _Veg.BARK, bark)
    zlo = min(c[2] - r[2] for c, r in pads)
    zhi = max(c[2] + r[2] for c, r in pads)
    cc = (lx, ly, (zlo + zhi) * 0.5)
    for c, r in pads:
        v.blob(c, r, _Veg.LEAF, _crown_tone(PINE_LEAF, zlo - 1.0, zhi, cc, 3.0, v.r(0.9, 1.08),
                                            (v.r(0.95, 1.05), 1.0, v.r(0.98, 1.08))),
               rough=0.22, crown=(cc, (3.6, 3.6, (zhi - zlo) * 0.6 + 0.5), 0.35))
    v.export(name)


def build_tree_pine(mats):
    """Scots pine, ~22 m, umbrella crown in two tiers."""
    _pine(mats, "tree_pine", 91, 22.0, 0.36, [(20.4, 1, 2.9, 0.0), (19.6, 4, 2.6, 2.9), (17.6, 3, 2.1, 3.0)])


def build_tree_pine_b(mats):
    """Scots pine, ~25 m, high flat crown, leaning."""
    _pine(mats, "tree_pine_b", 97, 25.0, 0.4, [(23.6, 1, 2.7, 0.0), (22.8, 5, 2.5, 3.1), (20.8, 2, 1.9, 2.8)])


# --- bushes and undergrowth -------------------------------------------------------------
def _bush(mats, name, seed, leaf, stem, stems, height, clumps, berries=None):
    """Multi-stemmed shrub: `stems` rods fanning out, `clumps` [(c, r, sub)] of leaves."""
    clear_scene()
    v = _Veg(mats, seed)
    for i in range(stems):
        a = math.tau * i / stems + v.r(-0.3, 0.3)
        out = v.r(0.4, 1.0)
        top = Vector((math.cos(a) * out, math.sin(a) * out, height * v.r(0.55, 0.8)))
        v.tube([(math.cos(a) * 0.12, math.sin(a) * 0.12, 0.0), top], [0.06, 0.0], 3, _Veg.BARK,
               _bark_tone(stem, 0.8, 1.0))
    zlo = min(c[2] - r[2] for c, r, _ in clumps)
    zhi = max(c[2] + r[2] for c, r, _ in clumps)
    cc = (0.0, 0.0, (zlo + zhi) * 0.5)
    cr = max(abs(c[0]) + r[0] for c, r, _ in clumps)
    for c, r, sub in clumps:
        _, faces = v.blob(c, r, _Veg.LEAF, _crown_tone(leaf, zlo, zhi, cc, cr, v.r(0.92, 1.07)), rough=0.2,
                          sub=sub, crown=(cc, (cr, cr, (zhi - zlo) * 0.6), 0.5))
        if berries:
            for f in faces:
                if f.calc_center_median().z > zlo + 0.4 and v.rng.random() < 0.06:
                    v.setf(f, berries)
    v.export(name)


def build_bush_hazel(mats):
    """Hazel, ~3.5 m: many rods from the stool, rounded vase of fresh green."""
    _bush(mats, "bush_hazel", 101, _vc("#5E8538"), _vc("#6E5C48", BARK_TEX_LIN), 6, 3.5,
          [((0.5, 0.3, 2.3), (1.35, 1.25, 1.1), 1), ((-0.6, 0.1, 2.1), (1.2, 1.25, 1.05), 1),
           ((0.0, -0.6, 2.6), (1.2, 1.1, 0.95), 1), ((0.05, 0.55, 1.2), (0.9, 0.8, 0.75), 0)])


def build_bush_hawthorn(mats):
    """Hawthorn, ~3 m: dense dark rounded bush."""
    _bush(mats, "bush_hawthorn", 107, _vc("#3F6230"), _vc("#4A4038", BARK_TEX_LIN), 4, 3.0,
          [((0.55, 0.3, 1.8), (1.1, 1.0, 0.95), 1), ((-0.6, 0.15, 1.5), (1.0, 0.95, 0.85), 1),
           ((0.05, -0.55, 2.2), (0.95, 0.9, 0.8), 1), ((-0.1, 0.7, 2.5), (0.75, 0.7, 0.6), 0)])


def build_fern_clump(mats):
    """Bracken / male fern, ~0.8 m: ten arching fronds with a raised midrib."""
    clear_scene()
    v = _Veg(mats, 113)
    leaf = _vc("#5E8A30")
    for i in range(10):
        a = math.tau * i / 10 + v.r(-0.2, 0.2)
        d = Vector((math.cos(a), math.sin(a), 0.0))
        side = Vector((-d.y, d.x, 0.0))
        L = v.r(0.75, 1.05)
        up = v.r(0.55, 0.85)
        pts = [d * 0.05 + _Z * 0.05, d * L * 0.35 + _Z * up, d * L * 0.75 + _Z * up * 0.95, d * L + _Z * up * 0.5]
        k = v.r(0.85, 1.1)
        v.blade(pts, [0.06, 0.3, 0.22, 0.0], side, _Veg.LEAF,
                lambda j, co, k=k: _mul(leaf, (0.6 + 0.5 * min(1.0, co.z / 0.8)) * k), fold=0.25)
    v.export("fern_clump")


def build_reed_clump(mats):
    """Common reed and bulrush for the shallows, ~2 m: thin blades and brown cattail heads."""
    clear_scene()
    v = _Veg(mats, 127)
    green, tip, head = _vc("#6E8A40"), _vc("#B4A866"), _vc("#5A3A22")
    for i in range(28):
        a = v.r(0, math.tau)
        o = v.r(0.0, 0.55)
        base = Vector((math.cos(a) * o, math.sin(a) * o, -0.1))
        out = Vector((math.cos(a), math.sin(a), 0.0)) * v.r(0.15, 0.6)
        h = v.r(1.1, 2.0)
        side = Vector((-math.sin(a + 0.6), math.cos(a + 0.6), 0.0))
        pts = [base, base + out * 0.3 + _Z * h * 0.55, base + out + _Z * h]
        v.blade(pts, [0.06, 0.045, 0.0], side, _Veg.LEAF,
                lambda j, co, h=h: _mix(_mul(green, 0.55 + 0.45 * min(1.0, co.z / 1.2)), tip, max(0.0, co.z / h - 0.6)))
    for i in range(6):
        a = math.tau * i / 6 + v.r(-0.4, 0.4)
        o = v.r(0.1, 0.45)
        h = v.r(1.6, 2.1)
        b = Vector((math.cos(a) * o, math.sin(a) * o, -0.1))
        t = b + Vector((v.r(-0.15, 0.15), v.r(-0.15, 0.15), h))
        side = Vector((1.0, 0.0, 0.0))
        v.blade([b, t - _Z * 0.25], [0.025, 0.02], side, _Veg.LEAF, lambda j, co: _mul(green, 0.8))
        v.tube([t - _Z * 0.3, t - _Z * 0.28, t, t + _Z * 0.12], [0.02, 0.05, 0.045, 0.0], 4, _Veg.LEAF,
               lambda j, co: head)
    v.export("reed_clump")


def _stone(v, c, rad, seed_dirs=4):
    """Rounded river stone: icosphere warped by a few broad bumps, base sunk, moss on top."""
    moss, rock = (0.5, 0.66, 0.3), (0.8, 0.81, 0.84)
    bumps = [(Vector((v.r(-1, 1), v.r(-1, 1), v.r(-0.3, 1))).normalized(), v.r(-0.16, 0.22))
             for _ in range(seed_dirs + 3)]
    got = bmesh.ops.create_icosphere(v.bm, subdivisions=3 if rad[0] > 0.7 else 2, radius=1.0)
    for vert in got["verts"]:
        d = vert.co.normalized()
        k = 1.0 + sum(s * max(0.0, d.dot(b)) ** 2 for b, s in bumps) + v.r(-0.03, 0.03)
        z = d.z * rad[2] * k
        if z < 0.0:
            z *= 0.5                                     # flatter underside, sits in the bed
        vert.co = Vector((c[0] + d.x * rad[0] * k, c[1] + d.y * rad[1] * k, c[2] + z))
        up = max(0.0, d.z - 0.35) / 0.65
        v.setv(vert, _mix(rock, moss, min(1.0, up * 1.3) * v.r(0.6, 1.0)))
    for f in {f for vert in got["verts"] for f in vert.link_faces}:
        f.material_index = _Veg.STONE
        f.smooth = False                                 # facets read as worn stone


def build_rock_boulder(mats):
    """River boulder, ~1.9 x 1.5 x 1.1 m, mossy top."""
    clear_scene()
    v = _Veg(mats, 131)
    _stone(v, (0.0, 0.0, 0.25), (1.0, 0.78, 0.85))
    v.export("rock_boulder")


def build_rock_boulder_b(mats):
    """Three smaller stones in a group (gravel bar, riverbank)."""
    clear_scene()
    v = _Veg(mats, 137)
    _stone(v, (0.0, 0.0, 0.15), (0.75, 0.6, 0.55))
    _stone(v, (1.0, 0.5, 0.08), (0.45, 0.38, 0.32))
    _stone(v, (-0.6, 0.75, 0.06), (0.38, 0.34, 0.26))
    v.export("rock_boulder_b")


def build_log_fallen(mats):
    """Fallen trunk, ~6.5 m, mossy along its top, broken branch stubs, pale sawn/broken ends."""
    clear_scene()
    v = _Veg(mats, 139)
    bark, moss, wood = _vc("#4E463E", BARK_TEX_LIN), _vc("#5E7A34", BARK_TEX_LIN), _vc("#A88E6A", BARK_TEX_LIN)

    def tone(i, co):
        up = max(0.0, (co.z - 0.42) / 0.3)
        return _mix(bark, moss, min(1.0, up) * 0.85)
    pts = [(-3.2, 0.0, 0.3), (-1.6, 0.12, 0.33), (0.0, 0.18, 0.34), (1.6, 0.1, 0.32), (3.2, -0.1, 0.27)]
    radii = [0.38, 0.36, 0.34, 0.31, 0.28]
    faces = v.tube(pts, radii, 7, _Veg.BARK, tone, twist=0.2)
    # End caps: rings at both ends (the first 7 and last 7 verts of the tube).
    ring_verts = list({vv for f in faces for vv in f.verts})
    for end, sign in ((Vector(pts[0]), -1), (Vector(pts[-1]), 1)):
        ring = sorted([vv for vv in ring_verts if (vv.co - end).length < 0.45],
                      key=lambda vv: math.atan2(vv.co.z - end.z, (vv.co.y - end.y)))
        ring = [v.bm.verts.new(vv.co) for vv in ring]   # own verts: flat normal, not the bark's
        f = v.bm.faces.new(ring)
        f.normal_update()
        if f.normal.x * sign < 0:
            f.normal_flip()
        f.material_index = _Veg.BARK
        f.smooth = False
        v.setf(f, wood)
    for x, a in ((-1.0, 0.6), (1.2, 2.4), (2.4, -0.9)):
        p0 = Vector((x, 0.14, 0.42))
        d = Vector((0.3 * math.cos(a), 0.5 * math.sin(a), 0.6)).normalized()
        v.tube([p0, p0 + d * v.r(0.5, 0.9)], [0.08, 0.0], 4, _Veg.BARK, lambda i, co: _mul(bark, 1.1))
    v.export("log_fallen")

def build_shed_timber(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_plank"], mats["roof_shingle"],
        mats["stone_limestone"]
    ]

    add_box(bm, 0, 0, 0.2, 5.2, 6.2, 0.4, mat_idx=3)
    add_box(bm, 0, 0, 1.8, 4.8, 5.8, 2.8, mat_idx=1)
    for cx in [-2.45, 2.45]:
        for cy in [-2.95, 2.95]:
            add_box(bm, cx, cy, 1.8, 0.35, 0.35, 2.8, mat_idx=0)
    add_box(bm, 0, -2.95, 1.2, 1.2, 0.1, 2.0, mat_idx=0)
    add_box(bm, 2.7, 0, 0.8, 0.6, 3.2, 1.2, mat_idx=0)
    anchor_door((0, -2.9, 0.4), (0, -1), 1.0, h=1.8, steps=(bm, 3))
    anchor_spot((3.5, -0.4), (-1, 0))                           # at the side bench

    add_sloped_roof(bm, 0, 0, 3.2, 4.8, 5.8, 2.4, overhang=0.35, mat_idx=2)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_ShedTimber")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("ShedTimber", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "shed_timber")

# -------------------------------------------------------------
# 11. Collegiate Parish Church & Castle Donjon
# -------------------------------------------------------------
def build_church_gothic(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["plaster_white"], mats["roof_tile_red"],
        mats["stone_limestone"], mats["copper_patina"], mats["glass_dark"],
        mats["timber_plank"], mats["iron_wrought"], mats["gold_sign"]
    ]
    BR, PL, RT, LS, CU, GL, TP, IR, GD = range(9)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z

    # Plan (footprint as before: x +-8, y -21.5 .. ~15): west tower, nave, narrower chancel
    # ending in a three-sided apse. The church is placed rotated, so -Y (tower) and -X face the camera.
    NX, YW, YE, NH, NR = 8.0, -13.5, 7.0, 13.0, 12.0          # nave half-width, west/east ends, eaves, roof
    CXH, YC, CH, CR = 5.5, 12.0, 12.0, 9.5                     # chancel half-width, apse chord, eaves, roof
    APSE = [(5.5, 12.0), (3.0, 14.6), (-3.0, 14.6), (-5.5, 12.0)]
    APSE_P = [(5.65, 12.0), (3.08, 14.75), (-3.08, 14.75), (-5.65, 12.0)]
    TC, T2, TH = Vector((0.0, -17.5, 0.0)), 4.0, 27.0

    # Limestone plinths (different heights so no top faces are coplanar)
    add_box(bm, 0, (YW + YE) * 0.5, 0.4, 2 * NX + 0.3, YE - YW + 0.3, 0.8, mat_idx=LS)
    add_box(bm, 0, (YE + YC) * 0.5, 0.35, 2 * CXH + 0.3, YC - YE, 0.7, mat_idx=LS)
    _lm_extrude(bm, APSE_P, Vector((0, 0, 0)), X, Y, Z, 0.7, LS)

    # Walls and eaves cornices
    add_box(bm, 0, (YW + YE) * 0.5, NH * 0.5, 2 * NX, YE - YW, NH, mat_idx=BR)
    add_box(bm, 0, (YE + YC) * 0.5, CH * 0.5, 2 * CXH, YC - YE, CH, mat_idx=BR)
    _lm_extrude(bm, APSE, Vector((0, 0, 0)), X, Y, Z, CH, BR)
    add_box(bm, 0, (YW + YE) * 0.5, NH - 0.25, 2 * NX + 0.3, YE - YW + 0.3, 0.3, mat_idx=LS)
    add_box(bm, 0, (YE + YC) * 0.5, CH - 0.25, 2 * CXH + 0.3, YC - YE, 0.3, mat_idx=LS)
    _lm_extrude(bm, APSE_P, Vector((0, 0, CH - 0.4)), X, Y, Z, 0.3, LS)

    # Nave: stepped buttresses with weathering slopes, tall mullioned lancets between them
    bays_y = [-13.0, -9.4, -5.3, -1.2, 2.9, 6.5]
    for sx in (-1.0, 1.0):
        for by in bays_y:
            _lm_buttress(bm, (sx * NX, by), sx * X, Y, 1.0, [(5.5, 1.8), (3.5, 1.2), (1.8, 0.6)], BR)
        for i, (a, b) in enumerate(zip(bays_y, bays_y[1:])):
            wy = (a + b) * 0.5
            if sx < 0 and i == 2:              # porch bay: a short clerestory light only
                _lm_lancet(bm, Vector((sx * NX, wy, 8.0)), Y, sx * X, 1.4, 2.2, GL, LS, frame=0.18)
                continue
            _lm_lancet(bm, Vector((sx * NX, wy, 3.6)), Y, sx * X, 1.7, 5.8, GL, LS, frame=0.2, mullion=True)

    # South porch with a pointed portal (on the camera-facing -X flank)
    px0, px1, py = -NX - 2.2, -NX, -3.25
    add_box(bm, (px0 + px1) * 0.5, py, 2.6, px1 - px0, 3.0, 5.2, mat_idx=BR)
    _lm_saddle_roof(bm, (px0 + px1) * 0.5, py, 5.2, px1 - px0, 3.0, 2.0, 'x', RT, overhang=0.25)
    _lm_gable_wall(bm, (px0, py), Y, -X, 5.2, 3.0, 2.0, 0.3, BR)
    _lm_blind(bm, Vector((px0, py, 5.45)), Y, -X, 0.4, 0.6, PL)
    _lm_lancet(bm, Vector((px0, py, 0.0)), Y, -X, 1.5, 2.6, TP, LS, frame=0.3, sill=False)
    anchor_door((px0, py, 0.0), (-1, 0), 1.4, h=2.0)
    anchor_door((0.0, TC.y - T2, 0.0), (0, -1), 1.8, h=2.4)                                    # west tower portal

    # Steep nave roof between two crow-stepped gables with blind niches
    _lm_saddle_roof(bm, 0, (YW + YE) * 0.5, NH, (YE - YW) - 1.0, 2 * NX, NR, 'y', RT, overhang=0.5)
    _lm_crow_gable(bm, (0.0, YW + 0.5), X, -Y, NH, 2 * NX, 6, 2.2, BR, PL, thick=0.5)
    _lm_crow_gable(bm, (0.0, YE - 0.5), X, Y, NH, 2 * NX, 6, 2.2, BR, PL, thick=0.5)

    # Ridge turret (sygnaturka) for the sanctus bell
    rz = NH + NR
    _lm_ngon_prism(bm, 0, 3.5, rz - 1.5, rz + 1.6, 0.7, 8, CU)
    for k in range(0, 8, 2):
        a = k * math.pi / 4
        out = Vector((math.cos(a), math.sin(a), 0))
        _lm_lancet(bm, Vector((0, 3.5, rz + 0.3)) + out * (0.7 * math.cos(math.pi / 8)),
                   Vector((-out.y, out.x, 0)), out, 0.3, 0.7, GL, None)
    _lm_spire(bm, 0, 3.5, rz + 1.6, 0.85, 3.8, 8, CU, base_cap=False)
    _lm_finial(bm, 0, 3.5, rz + 5.4, IR, GD, h=1.0, cross=True)

    # Chancel and apse: lancets, diagonal buttresses at the apse corners, half-hipped roof
    for sx in (-1.0, 1.0):
        _lm_lancet(bm, Vector((sx * CXH, 9.5, 3.2)), Y, sx * X, 1.4, 5.6, GL, LS, frame=0.18, mullion=True)
    normals = [X]
    for i in range(3):
        a, b = Vector((*APSE[i], 0.0)), Vector((*APSE[i + 1], 0.0))
        along = (b - a).normalized()
        out = Vector((along.y, -along.x, 0.0))
        normals.append(out)
        _lm_lancet(bm, (a + b) * 0.5 + Z * 3.2, along, out, 1.3, 5.6, GL, LS, frame=0.18, mullion=True)
    normals.append(-X)
    for i, p in enumerate(APSE):
        n = (normals[i] + normals[i + 1]).normalized()
        _lm_buttress(bm, p, n, Vector((-n.y, n.x, 0.0)), 0.9, [(5.0, 1.4), (3.2, 0.9), (2.0, 0.5)], BR, back=0.6)
    _lm_saddle_roof(bm, 0, (YE + YC) * 0.5, CH, YC - YE, 2 * CXH, CR, 'y', RT, overhang=0.4)
    ez = CH - CR * 0.4 / CXH
    ev = [bm.verts.new(Vector(p)) for p in ((CXH + 0.4, YC, ez), (3.25, 15.0, ez), (-3.25, 15.0, ez), (-CXH - 0.4, YC, ez))]
    apex = bm.verts.new(Vector((0.0, YC, CH + CR)))
    for i in range(3):
        bm.faces.new([ev[i], ev[i + 1], apex]).material_index = RT

    # West tower: clasping buttresses, string courses, portal, blind niches, belfry openings
    tx, ty = TC.x, TC.y
    add_box(bm, tx, ty, 0.5, 2 * T2 + 0.4, 2 * T2 + 0.4, 1.0, mat_idx=LS)
    add_box(bm, tx, ty, TH * 0.5, 2 * T2, 2 * T2, TH, mat_idx=BR)
    for zb in (9.0, 18.0):
        add_box(bm, tx, ty, zb, 2 * T2 + 0.3, 2 * T2 + 0.3, 0.3, mat_idx=LS)
    tiers = [(9.0, 1.6), (8.0, 1.1), (6.5, 0.6)]
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            _lm_buttress(bm, (tx + sx * T2, ty + sy * (T2 - 0.5)), sx * X, Y, 1.0, tiers, BR)
            if sy < 0:
                _lm_buttress(bm, (tx + sx * (T2 - 0.5), ty + sy * T2), sy * Y, X, 1.0, tiers, BR)
    fy = ty - T2
    _lm_blind(bm, Vector((tx, fy, 0.0)), X, -Y, 3.3, 3.2, LS, proud=0.3)                  # portal orders
    _lm_lancet(bm, Vector((tx, fy - 0.3, 0.0)), X, -Y, 2.0, 2.7, TP, LS, frame=0.25, sill=False)
    _lm_lancet(bm, Vector((tx, fy, 5.6)), X, -Y, 1.5, 2.2, GL, LS, frame=0.18, mullion=True)
    for out, along in ((-Y, X), (X, Y), (-X, Y)):
        base = TC + out * T2
        for o in (-1.3, 1.3):
            _lm_blind(bm, base + along * o + Z * 9.6, along, out, 0.9, 6.3, PL)
        for o in (-1.2, 1.2):
            _lm_lancet(bm, base + along * o + Z * 19.0, along, out, 1.0, 4.6, GL, LS, frame=0.16)

    # Tower top: cornice, parapet with corner pinnacles, octagonal belfry, copper needle spire
    add_box(bm, tx, ty, TH + 0.3, 2 * T2 + 1.0, 2 * T2 + 1.0, 0.6, mat_idx=LS)
    _lm_parapet_rect(bm, tx, ty, TH + 0.6, 2 * T2 + 1.0, 2 * T2 + 1.0, 0.9, 0.35, BR)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            px_, py_ = tx + sx * (T2 + 0.1), ty + sy * (T2 + 0.1)
            _lm_ngon_prism(bm, px_, py_, TH + 0.6, TH + 3.0, 0.6, 8, BR)
            _lm_spire(bm, px_, py_, TH + 3.0, 0.7, 3.4, 8, CU, base_cap=False)
    r8 = 3.0 / math.cos(math.pi / 8)
    _lm_ngon_prism(bm, tx, ty, TH + 0.6, TH + 6.6, r8, 8, BR)
    for k in range(8):
        a = k * math.pi / 4
        out, along = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        _lm_lancet(bm, TC + out * 3.0 + Z * (TH + 2.0), along, out, 0.8, 2.6, GL, LS, frame=0.14)
    _lm_ngon_prism(bm, tx, ty, TH + 6.6, TH + 6.9, r8 + 0.2, 8, LS)
    _lm_spire(bm, tx, ty, TH + 6.9, r8 + 0.25, 15.0, 8, CU, base_cap=False)
    _lm_finial(bm, tx, ty, TH + 21.9, IR, GD, h=2.0, cross=True)

    _lm_finish(bm, mat_list, "church_gothic", "ChurchGothic")

def build_castle_donjon(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"], mats["brick_gothic"], mats["roof_tile_red"],
        mats["timber_dark"], mats["glass_dark"], mats["timber_plank"],
        mats["iron_wrought"], mats["fire_orange"], mats["gold_sign"],
        mats["cloth_red"], mats["roof_shingle"]
    ]
    LS, BR, RT, TD, GL, TP, IR, FO, GD, CR, SH = range(11)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z
    S, R = 16, 7.0
    FL = R * math.cos(math.pi / S)                      # distance to a wall flat

    def radial(a_deg):
        a = math.radians(a_deg)
        return Vector((math.cos(a), math.sin(a), 0.0)), Vector((-math.sin(a), math.cos(a), 0.0))

    # Round limestone keep: battered base, shaft, string courses, arrow slits
    _lm_ngon_prism(bm, 0, 0, 0.0, 3.0, 7.9, S, LS, r_top=R)
    _lm_ngon_prism(bm, 0, 0, 3.0, 21.6, R, S, LS)
    for zb in (9.9, 15.8):
        _lm_ngon_prism(bm, 0, 0, zb, zb + 0.3, R + 0.15, S, LS)
    for a_deg, z in ((0, 6.0), (90, 6.0), (180, 6.0), (45, 12.4), (135, 12.4), (225, 12.4),
                     (315, 12.4), (270, 12.4), (0, 17.6), (90, 17.6), (180, 17.6), (270, 17.6)):
        out, along = radial(a_deg)
        _lm_lancet(bm, out * FL + Z * z, along, out, 0.28, 1.3, GL, None)

    # Raised entrance with a timber platform and draw-stair (camera side, -Y)
    out, along = -Y, X
    _lm_lancet(bm, out * FL + Z * 7.2, along, out, 1.3, 1.7, TP, LS, frame=0.25, rise=0.5, sill=False)
    add_box(bm, 0, -7.9, 7.05, 3.4, 2.6, 0.3, mat_idx=TP)                        # deck y -9.2..-6.6
    for px in (-1.5, 1.5):
        add_timber_beam(bm, Vector((px, -9.0, 0.0)), Vector((px, -9.0, 6.9)), width=0.22, depth=0.22, mat_idx=TD)
        add_timber_beam(bm, Vector((px, -9.0, 5.0)), Vector((px, -7.1, 6.9)), width=0.16, depth=0.16, mat_idx=TD)
    for p, q in (((-1.6, -9.1), (1.6, -9.1)), ((-1.6, -9.1), (-1.6, -6.9))):
        add_timber_beam(bm, Vector((p[0], p[1], 8.1)), Vector((q[0], q[1], 8.1)), width=0.1, depth=0.1, mat_idx=TD)
    for p in ((-1.6, -9.1), (0.0, -9.1), (1.6, -9.1), (-1.6, -7.0)):
        add_timber_beam(bm, Vector((p[0], p[1], 7.2)), Vector((p[0], p[1], 8.15)), width=0.1, depth=0.1, mat_idx=TD)
    n_st, run, sx0 = 11, 0.55, 1.7
    rise = 7.2 / (n_st + 1)
    for yy in (-8.35, -9.25):                                                    # stringers
        add_timber_beam(bm, Vector((sx0, yy, 7.05)), Vector((sx0 + (n_st + 1) * run, yy, 0.05)), width=0.14, depth=0.2, mat_idx=TD)
    for k in range(n_st):
        add_box(bm, sx0 + (k + 0.5) * run, -8.8, 7.2 - (k + 1) * rise + 0.04, 0.5, 1.0, 0.08, mat_idx=TP)
    sxf = sx0 + (n_st + 1) * run                                                 # stair foot
    anchor_door((0.0, -FL, 7.2), (0, -1), 1.2, h=1.3,
                stair=[(sxf + 0.8, -8.8, 0.0), (sxf, -8.8, 0.0), (sx0, -8.8, 7.2), (0.0, -7.9, 7.2)])
    anchor_spot((-5.0, -12.6), (0, 1), "guard")                                  # guardhouse
    anchor_spot((sxf + 1.2, -10.2), (0, 1), "guard")                             # stair foot
    add_timber_beam(bm, Vector((5.0, -8.8, 0.0)), Vector((5.0, -8.8, 3.6)), width=0.18, depth=0.18, mat_idx=TD)
    for yy, wx in ((-8.35, 1.0), (-9.25, 1.4)):                                  # lifting chains
        add_timber_beam(bm, Vector((sx0 + 0.3, yy, 6.7)), Vector((wx, -math.sqrt(R * R - wx * wx) + 0.05, 9.6)),
                        width=0.06, depth=0.06, mat_idx=IR)

    # Machicolation corbels, brick fighting gallery with merlons, conical tile roof
    for k in range(S):
        out, along = radial(k * 360.0 / S)
        _lm_obox(bm, out * (FL + 0.3) + Z * 21.3, along, out, 0.45, 0.7, 0.6, LS)
    RB = 7.65
    FB = RB * math.cos(math.pi / S)
    _lm_ngon_prism(bm, 0, 0, 21.6, 24.4, RB, S, BR)
    flat = 2.0 * RB * math.sin(math.pi / S)
    for k in range(S):
        out, along = radial(k * 360.0 / S)
        if k % 2 == 0:
            _lm_obox(bm, out * (FB - 0.35) + Z * 25.05, along, out, flat * 0.85, 0.7, 1.3, BR)
        else:
            _lm_lancet(bm, out * FB + Z * 22.4, along, out, 0.25, 0.9, GL, None)
    _lm_spire(bm, 0, 0, 24.4, 7.1, 10.2, S, RT, base_cap=False)
    _lm_finial(bm, 0, 0, 34.6, IR, GD, h=2.0)
    add_box(bm, 0.55, 0, 36.25, 1.0, 0.04, 0.5, mat_idx=CR)                         # pennant

    # Bailey guardhouse and brazier fire basket by the stair foot
    hx, hy = -5.0, -10.8
    add_box(bm, hx, hy, 1.2, 3.2, 2.4, 2.4, mat_idx=TP)
    _lm_saddle_roof(bm, hx, hy, 2.4, 3.2, 2.4, 1.4, 'x', SH, overhang=0.3, end_overhang=0.25)
    for sx in (-1.0, 1.0):
        _lm_gable_wall(bm, (hx + sx * 1.6, hy), Y, sx * X, 2.4, 2.4, 1.4, 0.2, TP)
    add_box(bm, hx, hy - 1.23, 0.95, 0.9, 0.06, 1.9, mat_idx=TD)
    add_timber_beam(bm, Vector((9.0, -10.2, 0.0)), Vector((9.0, -10.2, 1.1)), width=0.1, depth=0.1, mat_idx=IR)
    _lm_ngon_prism(bm, 9.0, -10.2, 1.1, 1.55, 0.25, 8, IR, r_top=0.42)
    _lm_ngon_prism(bm, 9.0, -10.2, 1.55, 1.75, 0.34, 8, FO)

    _lm_finish(bm, mat_list, "castle_donjon", "CastleDonjon")

# =============================================================
# NEW DIFFERENTIATED ARTISAN GUILD WORKSHOPS
# =============================================================

# -------------------------------------------------------------
# Workshop helpers (_ws_*): used only by the six craft workshops below.
# Every face built here is wound by an explicit reference point (no guessing
# vertex order), so roofs, tubs and slats always face outward/up.
# -------------------------------------------------------------
def _ws_poly(bm, verts, mat, ref, outward=True):
    """Face from BMVerts whose normal points away from `ref` (towards it if outward=False)."""
    co = [v.co for v in verts]
    c = sum(co, Vector()) / len(co)
    n = Vector()
    for i in range(len(co)):                       # Newell normal: valid for any planar polygon
        p, q = co[i], co[(i + 1) % len(co)]
        n.x += (p.y - q.y) * (p.z + q.z)
        n.y += (p.z - q.z) * (p.x + q.x)
        n.z += (p.x - q.x) * (p.y + q.y)
    if (n.dot(c - Vector(ref)) < 0) == outward:
        verts = list(reversed(verts))
    f = bm.faces.new(verts)
    f.material_index = mat
    return f


def _ws_face(bm, pts, mat, ref, outward=True):
    return _ws_poly(bm, [bm.verts.new(Vector(p)) for p in pts], mat, ref, outward)


def _ws_prism(bm, top, thick, mat):
    """Convex slab (lean-to roof, board): `top` = upper face corners, extruded down by `thick`."""
    top = [Vector(p) for p in top]
    bot = [p - Vector((0.0, 0.0, thick)) for p in top]
    c = (sum(top, Vector()) + sum(bot, Vector())) / (2 * len(top))
    _ws_face(bm, top, mat, c)
    _ws_face(bm, bot, mat, c)
    for i in range(len(top)):
        j = (i + 1) % len(top)
        _ws_face(bm, [top[i], top[j], bot[j], bot[i]], mat, c)


def _ws_cyl(bm, p1, p2, r, segs=10, mat=0, caps=True):
    """Cylinder between two arbitrary points (logs, lying casks, wheels, bolts of cloth)."""
    p1, p2 = Vector(p1), Vector(p2)
    ax = (p2 - p1).normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(ax.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = ax.cross(ref).normalized()
    v = ax.cross(u)
    ring = [u * math.cos(2 * math.pi * i / segs) + v * math.sin(2 * math.pi * i / segs) for i in range(segs)]
    a = [bm.verts.new(p1 + d * r) for d in ring]
    b = [bm.verts.new(p2 + d * r) for d in ring]
    mid = (p1 + p2) * 0.5
    for i in range(segs):
        j = (i + 1) % segs
        _ws_poly(bm, [a[i], a[j], b[j], b[i]], mat, mid)
    if caps:
        _ws_poly(bm, a, mat, mid)
        _ws_poly(bm, b, mat, mid)


def _ws_lathe(bm, cx, cy, z0, prof, segs=8, mat=0, cap_bottom=True, cap_top=True):
    """Solid of revolution about a vertical axis; prof = [(radius, z), ...] bottom to top.
    Keep consecutive profile points at different z (a flat ledge has no 'outward')."""
    rings = [[bm.verts.new(Vector((cx + r * math.cos(2 * math.pi * i / segs),
                                    cy + r * math.sin(2 * math.pi * i / segs), z0 + z)))
              for i in range(segs)] for r, z in prof]
    for k in range(len(rings) - 1):
        axis_pt = Vector((cx, cy, z0 + (prof[k][1] + prof[k + 1][1]) * 0.5))
        for i in range(segs):
            j = (i + 1) % segs
            _ws_poly(bm, [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], mat, axis_pt)
    if cap_bottom:
        _ws_poly(bm, rings[0], mat, Vector((cx, cy, z0 + prof[0][1] + 1.0)))
    if cap_top:
        _ws_poly(bm, rings[-1], mat, Vector((cx, cy, z0 + prof[-1][1] - 1.0)))


def _ws_tub(bm, cx, cy, z0, r, h, mat_wood, mat_fill, mat_hoop=None, segs=12, fill=0.8, wall=0.07):
    """Open-topped stave tub: outer and inner walls, rim, liquid surface at `fill` of the height
    and optional iron hoops. (Liquid placed inside a closed add_cylinder is invisible.)"""
    def ring(rad, z):
        return [bm.verts.new(Vector((cx + rad * math.cos(2 * math.pi * i / segs),
                                     cy + rad * math.sin(2 * math.pi * i / segs), z))) for i in range(segs)]
    zt, zf = z0 + h, z0 + h * fill
    ob, ot, it, ib = ring(r, z0), ring(r, zt), ring(r - wall, zt), ring(r - wall, zf)
    below, above = Vector((cx, cy, z0 - 1.0)), Vector((cx, cy, zt + 1.0))
    for i in range(segs):
        j = (i + 1) % segs
        _ws_poly(bm, [ob[i], ob[j], ot[j], ot[i]], mat_wood, Vector((cx, cy, (z0 + zt) * 0.5)))
        _ws_poly(bm, [ot[i], ot[j], it[j], it[i]], mat_wood, below)                 # rim, up
        _ws_poly(bm, [it[i], it[j], ib[j], ib[i]], mat_wood, Vector((cx, cy, (zt + zf) * 0.5)), outward=False)
    _ws_poly(bm, ib, mat_fill, below)                                               # liquid, up
    _ws_poly(bm, ob, mat_wood, above)                                               # base, down
    if mat_hoop is not None:
        for zh in (z0 + h * 0.2, z0 + h * 0.72):
            lo, hi = ring(r + 0.015, zh - 0.035), ring(r + 0.015, zh + 0.035)
            for i in range(segs):
                j = (i + 1) % segs
                _ws_poly(bm, [lo[i], lo[j], hi[j], hi[i]], mat_hoop, Vector((cx, cy, zh)))


def _ws_barrel(bm, cx, cy, z0, r=0.38, h=0.95, mat_wood=0, mat_hoop=1, segs=10):
    """Upright bellied cask with two iron hoops."""
    _ws_lathe(bm, cx, cy, z0, [(r * 0.84, 0.0), (r * 0.97, h * 0.22), (r, h * 0.5),
                               (r * 0.97, h * 0.78), (r * 0.84, h)], segs, mat_wood)
    for zf in (0.22, 0.78):
        rh = r * 0.97 + 0.015
        _ws_lathe(bm, cx, cy, z0, [(rh, h * zf - 0.035), (rh, h * zf + 0.035)], segs, mat_hoop,
                  cap_bottom=False, cap_top=False)


def _ws_cask(bm, p, axis, r=0.42, length=1.0, mat_wood=0, mat_hoop=1, segs=10):
    """Cask lying on its side along `axis`."""
    p = Vector(p)
    ax = Vector(axis).normalized()
    _ws_cyl(bm, p - ax * (length * 0.5), p + ax * (length * 0.5), r, segs, mat_wood)
    _ws_cyl(bm, p - ax * 0.2 * length, p + ax * 0.2 * length, r * 1.05, segs, mat_wood)   # belly
    for s in (-0.36, 0.36):
        c = p + ax * (s * length)
        _ws_cyl(bm, c - ax * 0.035, c + ax * 0.035, r * 1.04, segs, mat_hoop)


def _ws_pot(bm, cx, cy, z0, kind, mat, s=1.0, segs=8):
    """Terracotta ware for drying shelves: 'jug', 'amphora', 'bowl' or 'jar'."""
    prof = {
        "jug": [(0.09, 0.0), (0.15, 0.07), (0.17, 0.18), (0.12, 0.30), (0.06, 0.38), (0.08, 0.44)],
        "amphora": [(0.05, 0.0), (0.12, 0.08), (0.16, 0.22), (0.13, 0.36), (0.06, 0.44), (0.075, 0.50)],
        "bowl": [(0.07, 0.0), (0.15, 0.05), (0.20, 0.13)],
        "jar": [(0.16, 0.0), (0.24, 0.12), (0.27, 0.30), (0.22, 0.48), (0.14, 0.56), (0.16, 0.62)],
    }[kind]
    _ws_lathe(bm, cx, cy, z0, [(r * s, z * s) for r, z in prof], segs, mat)


def _ws_glaze(bm, c, along, out, w, h, mat_glass, mat_frame):
    """Leaded window in a timber-frame bay: dark glass just proud of the plaster + mullion cross."""
    along, out = Vector(along).normalized(), Vector(out).normalized()
    g = c + out * 0.02
    ax = abs(along.x) > 0.5
    add_box(bm, g.x, g.y, g.z, w if ax else 0.04, 0.04 if ax else w, h, mat_idx=mat_glass)
    m = c + out * 0.06
    up = Vector((0.0, 0.0, 1.0))
    add_timber_beam(bm, m - up * (h * 0.5), m + up * (h * 0.5), width=0.06, depth=0.06, mat_idx=mat_frame)
    add_timber_beam(bm, m - along * (w * 0.5) + up * (h * 0.08), m + along * (w * 0.5) + up * (h * 0.08),
                    width=0.06, depth=0.06, mat_idx=mat_frame)


def _ws_four_sides(hx, hy):
    """(a, b, outward) for the four walls of a centred hx x hy half-size footprint, listed
    head-to-tail (street -Y, camera flank +X, back +Y, -X) for ends=("post", "butt")."""
    return [((-hx, -hy), (hx, -hy), (0, -1, 0)), ((hx, -hy), (hx, hy), (1, 0, 0)),
            ((hx, hy), (-hx, hy), (0, 1, 0)), ((-hx, hy), (-hx, -hy), (-1, 0, 0))]


def _ws_three_sides(hx, hy):
    """The +X, back and -X walls (the street front is framed separately with openings)."""
    return _ws_four_sides(hx, hy)[1:]


# Corner joints for _ws_three_sides: the flank/back walls own the two back corners; the two
# street corners stay flush because _ws_framed_front draws its own end posts there.
_WS_THREE_SIDE_ENDS = (("flush", "post"), ("butt", "post"), ("butt", "flush"))


def _ws_wall_frame(a, b, outward, proud):
    a = Vector((a[0], a[1], 0.0))
    b = Vector((b[0], b[1], 0.0))
    length = (b - a).length
    t = (b - a) / length
    out = Vector(outward).normalized()
    return a, t, out, length, out * proud


def _ws_framed_front(bm, a, b, z0, z1, outward, mat_timber, openings, timber=0.18, proud=0.05, rail=None):
    """Street-front timber frame with door/shop openings (add_half_timber_wall would brace
    straight across a doorway). openings: [(s0, s1, z_bottom, z_top)] measured along a->b.
    Posts frame every opening, heads/sills close them, and each solid panel gets a long
    brace (alternating direction) plus an optional mid rail at z0 + rail."""
    a, t, out, length, off = _ws_wall_frame(a, b, outward, proud)
    h = timber * 0.5

    def P(s, z):
        return a + t * s + off + Vector((0.0, 0.0, z))

    def beam(p, q, size=timber):
        add_timber_beam(bm, p, q, width=size, depth=size, mat_idx=mat_timber)

    beam(P(0.0, z0 + h), P(length, z0 + h))
    beam(P(0.0, z1 - h), P(length, z1 - h))
    edges = [h, length - h]
    for s0, s1, zb, zt in openings:
        edges += [s0 - h, s1 + h]
        beam(P(s0 - timber, zt + h), P(s1 + timber, zt + h))
        if zb > z0 + 0.3:
            beam(P(s0 - timber, zb - h), P(s1 + timber, zb - h))
    edges.sort()
    for s in edges:
        beam(P(s, z0 + timber), P(s, z1 - timber))
    flip = False
    for sa, sb in zip(edges[:-1], edges[1:]):
        if sb - sa < 0.5 or any(sa >= o[0] - timber and sb <= o[1] + timber for o in openings):
            continue
        p0, p1 = sa + h, sb - h
        if rail:
            beam(P(p0, z0 + rail), P(p1, z0 + rail), timber * 0.9)
        if flip:
            beam(P(p1, z0 + timber), P(p0, z1 - timber), timber * 0.85)
        else:
            beam(P(p0, z0 + timber), P(p1, z1 - timber), timber * 0.85)
        flip = not flip


def _ws_andrew_wall(bm, a, b, z0, z1, outward, mat_timber, mat_glass=None, bay=1.4,
                    timber=0.18, proud=0.05, rail=0.9, window_every=2, ends=("flush", "flush")):
    """Dense St. Andrew's-cross framing (krzyze sw. Andrzeja) for the weaver: a low cross under
    the rail in every bay and a full-height cross above it, except glazed bays.
    ends: corner joints as in add_half_timber_wall ("post" owns the outer corner post)."""
    a, t, out, length, off = _ws_wall_frame(a, b, outward, proud)
    n = max(2, round(length / bay))
    step = length / n
    h = timber * 0.5
    zr = z0 + rail

    def P(s, z):
        return a + t * s + off + Vector((0.0, 0.0, z))

    def beam(p, q, size=timber):
        add_timber_beam(bm, p, q, width=size, depth=size, mat_idx=mat_timber)

    s_lo = -_ht_end_extent(ends[0], timber, proud)
    s_hi = length + _ht_end_extent(ends[1], timber, proud)
    beam(P(s_lo, z0 + h), P(s_hi, z0 + h))
    beam(P(s_lo, z1 - h), P(s_hi, z1 - h))
    for i in range(n + 1):
        s = min(max(i * step, h), length - h)
        end = ends[0] if i == 0 else ends[1] if i == n else None
        if end == "butt":
            continue
        if end == "post":
            s = -proud if i == 0 else length + proud
        beam(P(s, z0 + timber), P(s, z1 - timber))
    for i in range(n):
        s0, s1 = i * step + h, (i + 1) * step - h
        if i == 0 and ends[0] != "flush":
            s0 = h - proud
        if i == n - 1 and ends[1] != "flush":
            s1 = length - (h - proud)
        beam(P(s0, zr), P(s1, zr), timber * 0.9)
        beam(P(s0, z0 + timber), P(s1, zr - h), timber * 0.7)
        beam(P(s1, z0 + timber), P(s0, zr - h), timber * 0.7)
        if mat_glass is not None and 0 < i < n - 1 and i % window_every == 1:
            zb, zt = zr + h + 0.06, z1 - timber - 0.06
            c = a + t * ((s0 + s1) * 0.5) + Vector((0.0, 0.0, (zb + zt) * 0.5))
            _ws_glaze(bm, c, t, out, (s1 - s0) - 0.16, zt - zb, mat_glass, mat_timber)
        else:
            beam(P(s0, zr + h), P(s1, z1 - timber), timber * 0.75)
            beam(P(s1, zr + h), P(s0, z1 - timber), timber * 0.75)


def _ws_louvre(bm, c, along, out, w, h, mat_back, mat_slat, slats=6):
    """Malt-kiln ventilation louvre (zaluzja): dark opening behind downward-sloping board slats."""
    along, out = Vector(along).normalized(), Vector(out).normalized()
    up = Vector((0.0, 0.0, 1.0))
    g = c + out * 0.02
    ax = abs(along.x) > 0.5
    add_box(bm, g.x, g.y, g.z, w if ax else 0.04, 0.04 if ax else w, h, mat_idx=mat_back)
    step = h / slats
    for k in range(slats):
        zt = h * 0.5 - k * step
        p0 = c + out * 0.05 + up * zt
        p1 = c + out * 0.17 + up * (zt - step * 1.05)
        _ws_face(bm, [p0 - along * (w * 0.5), p0 + along * (w * 0.5),
                      p1 + along * (w * 0.5), p1 - along * (w * 0.5)], mat_slat, c - out)


def _ws_ridge_crosses(bm, cx, ys, z_ridge, slope, mat, reach=0.55, size=0.1):
    """Crossed ridge sticks (kozly) that hold thatch down; feet rest on the roof surface."""
    for y in ys:
        for sx in (-1.0, 1.0):
            add_timber_beam(bm, Vector((cx + sx * reach, y, z_ridge - reach * slope + 0.04)),
                            Vector((cx - sx * reach * 0.55, y, z_ridge + 0.4)), width=size, depth=size, mat_idx=mat)


def _ws_hide_rack(bm, x0, x1, y, h, hides, mat_frame, leg=0.6, pole_r=0.12):
    """A-frame hide/cloth rack along X with pelts hanging from the pole; hides = [mat, ...]."""
    for x in (x0, x1):
        for sy in (-1.0, 1.0):
            add_timber_beam(bm, Vector((x, y + sy * leg, 0.0)), Vector((x, y, h)), width=0.13, depth=0.13, mat_idx=mat_frame)
    add_timber_beam(bm, Vector((x0 - 0.15, y, h - 0.05)), Vector((x1 + 0.15, y, h - 0.05)), width=pole_r, depth=pole_r, mat_idx=mat_frame)
    n = len(hides)
    seg = (x1 - x0 - 0.3) / n
    for i, m in enumerate(hides):
        hx = x0 + 0.15 + seg * (i + 0.5)
        hl = 1.15 + 0.2 * ((i * 7) % 3) / 2.0              # uneven pelt lengths
        add_box(bm, hx, y + (0.03 if i % 2 else -0.03), h - 0.13 - hl * 0.5, seg * 0.82, 0.04, hl, mat_idx=m)


def _ws_finish(bm, mat_list, mesh_name, obj_name, glb_name):
    bm.normal_update()
    mesh = bpy.data.meshes.new(mesh_name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, glb_name)


# -------------------------------------------------------------
# 12. Baker's House & Masonry Bread Oven (Piekarnia)
# -------------------------------------------------------------
def build_baker_house(mats):
    """Half-timbered bakery (reference_photos/baker_house): framed ground-floor shop with bread
    counter and lift-up shutter, jettied framed upper storey, tiled gable roof, gilded pretzel
    on an iron bracket, and a brick beehive oven with stone flue under a tiled lean-to on +X."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["plaster_cream"],      # 0
        mats["timber_dark"],        # 1
        mats["roof_tile_red"],      # 2
        mats["brick_gothic"],       # 3
        mats["stone_limestone"],    # 4  (-> StoneFieldstone at export)
        mats["timber_plank"],       # 5
        mats["flour_sack_cloth"],   # 6
        mats["fire_orange"],        # 7
        mats["gold_pretzel"],       # 8
        mats["iron_wrought"],       # 9
        mats["birch_bark"],         # 10
        mats["wood_end_grain"],     # 11
        mats["soot_black"],         # 12
        mats["glass_dark"],         # 13
        mats["bread_golden"],       # 14
        mats["brick_oven"],         # 15
        mats["timber_weathered"]    # 16
    ]

    W, D = 7.6, 11.2
    w2, d2 = W * 0.5, D * 0.5
    z0, z1 = 0.6, 3.8                       # ground storey (shop + bakehouse)
    Wj, Dj = W + 0.5, D + 0.6               # jettied upper storey
    wj, dj = Wj * 0.5, Dj * 0.5
    zt = 7.2

    # Fieldstone plinth and plaster ground storey
    add_box(bm, 0, 0, z0 * 0.5, W + 0.12, D + 0.12, z0, mat_idx=4)
    add_box(bm, 0, 0, (z0 + z1) * 0.5, W, D, z1 - z0, mat_idx=0)

    # Street front (-Y): plank door (x -2.0) and shop window (x 1.4) in a framed facade
    _ws_framed_front(bm, (-w2, -d2), (w2, -d2), z0, z1, (0, -1, 0), 1,
                     [(1.25, 2.35, z0, z0 + 2.2), (4.1, 6.7, z0 + 0.95, z0 + 2.35)], rail=1.0)
    add_box(bm, -2.0, -d2 - 0.04, z0 + 1.1, 1.06, 0.06, 2.18, mat_idx=5)            # door leaf
    anchor_door((-2.0, -d2, z0), (0, -1), 1.0, h=2.18, steps=(bm, 4))
    anchor_spot((3.4, -d2 - 0.9), (0, -1), "sell")                                    # by the bread counter
    anchor_spot((5.6, -3.3), (0, 1))                                                  # at the oven mouth
    for zs in (z0 + 0.45, z0 + 1.75):                                                # strap hinges
        add_box(bm, -2.05, -d2 - 0.08, zs, 0.8, 0.02, 0.07, mat_idx=9)
    add_box(bm, -1.62, -d2 - 0.09, z0 + 1.05, 0.08, 0.03, 0.14, mat_idx=9)          # latch
    add_box(bm, 1.4, -d2 - 0.03, z0 + 1.65, 2.56, 0.04, 1.36, mat_idx=13)           # dark shop interior
    add_box(bm, 1.4, -d2 - 0.42, z0 + 0.85, 2.9, 0.8, 0.1, mat_idx=5)              # bread counter
    for bx in (0.1, 2.7):
        add_timber_beam(bm, Vector((bx, -d2 - 0.05, z0 + 0.2)), Vector((bx, -d2 - 0.72, z0 + 0.78)), width=0.1, depth=0.1, mat_idx=1)
    for i in range(6):                                                               # round loaves
        for j, ly in enumerate((-d2 - 0.62, -d2 - 0.3)):
            add_beehive_dome(bm, 0.3 + i * 0.44 + j * 0.2, ly, z0 + 0.9, 0.15, 0.11, segs_u=8, segs_v=3, mat_idx=14)
    _ws_prism(bm, [(-0.05, -d2 - 0.06, z0 + 2.5), (2.85, -d2 - 0.06, z0 + 2.5),
                   (2.85, -d2 - 0.85, z0 + 2.28), (-0.05, -d2 - 0.85, z0 + 2.28)], 0.06, 5)   # lifted shutter
    for bx in (0.0, 2.8):
        add_timber_beam(bm, Vector((bx, -d2 - 0.08, z1 - 0.3)), Vector((bx, -d2 - 0.82, z0 + 2.26)), width=0.04, depth=0.04, mat_idx=9)

    # Framed ground-storey flanks and back, leaded windows in alternate bays
    for (a, b, out), ends in zip(_ws_three_sides(w2, d2), _WS_THREE_SIDE_ENDS):
        add_half_timber_wall(bm, a, b, z0, z1, Vector(out), mat_timber=1, mat_glass=13, ends=ends)

    # Jetty: projecting joist ends and corner brackets under the overhang
    for i in range(11):
        add_box(bm, -3.5 + i * 0.7, -d2 - 0.18, z1 - 0.11, 0.16, 0.36, 0.2, mat_idx=1)
    for i in range(14):
        add_box(bm, w2 + 0.18, -5.2 + i * 0.8, z1 - 0.11, 0.36, 0.16, 0.2, mat_idx=1)
    for bx in (-w2 + 0.1, w2 - 0.1):
        add_timber_beam(bm, Vector((bx, -d2 - 0.05, z1 - 0.8)), Vector((bx, -dj + 0.02, z1 - 0.12)), width=0.16, depth=0.16, mat_idx=1)
    for by in (-d2 + 0.1, d2 - 0.1):
        add_timber_beam(bm, Vector((w2 + 0.05, by, z1 - 0.8)), Vector((wj - 0.02, by, z1 - 0.12)), width=0.16, depth=0.16, mat_idx=1)

    # Jettied upper storey: plaster panels in a full timber frame on all four sides
    add_box(bm, 0, 0, (z1 + zt) * 0.5, Wj, Dj, zt - z1, mat_idx=0)
    for a, b, out in _ws_four_sides(wj, dj):
        add_half_timber_wall(bm, a, b, z1, zt, Vector(out), mat_timber=1, mat_glass=13, ends=("post", "butt"))

    # Steep clay-tile roof with framed plaster gables and loft windows; brick kitchen chimney
    add_gable_roof(bm, 0, 0, zt, Wj, Dj, 4.9, overhang=0.4, mat_roof=2, mat_plaster=0, mat_timber=1, mat_glass=13,
                   frame_wrap=True)
    add_box(bm, 1.3, 3.2, 10.8, 0.7, 0.7, 2.4, mat_idx=3)
    add_box(bm, 1.3, 3.2, 12.05, 0.9, 0.9, 0.1, mat_idx=3)
    add_box(bm, 1.3, 3.2, 12.11, 0.5, 0.5, 0.02, mat_idx=12)

    # Gilded pretzel (precel) on a wrought-iron bracket at the front-left corner
    bx, by, bz = -wj - 0.05, -dj - 0.1, 5.9
    add_box(bm, bx + 0.02, by + 0.02, bz - 0.3, 0.1, 0.12, 0.8, mat_idx=9)
    add_timber_beam(bm, Vector((bx, by, bz)), Vector((bx - 1.25, by, bz)), width=0.06, depth=0.06, mat_idx=9)
    add_timber_beam(bm, Vector((bx, by, bz - 0.6)), Vector((bx - 0.95, by, bz)), width=0.05, depth=0.05, mat_idx=9)
    for hx in (bx - 0.55, bx - 1.15):
        add_timber_beam(bm, Vector((hx, by, bz)), Vector((hx, by, bz - 0.2)), width=0.03, depth=0.03, mat_idx=9)
    add_curved_pretzel(bm, bx - 0.85, by, bz - 0.55, size=0.85, mat_gold=8)

    # Beehive bread oven (brick dome on a brick plinth with a wood store), stone flue
    ox, oy = 5.6, -0.8
    add_box(bm, ox, oy, 0.6, 2.9, 3.6, 1.2, mat_idx=15)                              # plinth
    add_box(bm, ox, oy - 1.8 - 0.02, 0.5, 1.2, 0.06, 0.7, mat_idx=12)                # wood-store arch
    for i in range(3):
        for j in range(2):
            add_box(bm, ox - 0.35 + i * 0.35, oy - 1.88, 0.3 + j * 0.3, 0.26, 0.04, 0.26, mat_idx=11)
    add_box(bm, ox, oy, 1.25, 3.0, 3.7, 0.1, mat_idx=3)                              # coping
    add_beehive_dome(bm, ox, oy - 0.3, 1.3, 1.2, 1.35, segs_u=14, segs_v=6, mat_idx=15)
    add_box(bm, ox, oy - 1.45, 1.75, 0.9, 0.4, 0.9, mat_idx=3)                       # mouth arch
    add_box(bm, ox, oy - 1.45, 2.28, 1.05, 0.5, 0.16, mat_idx=3)
    add_box(bm, ox, oy - 1.68, 1.68, 0.55, 0.04, 0.5, mat_idx=7)                     # glowing mouth
    add_cylinder(bm, ox, oy - 0.3, 2.64, 0.16, 0.08, segs=8, mat_idx=12)             # smoke hole
    add_ashlar_chimney(bm, ox, oy + 1.35, 1.3, w=0.9, d=0.8, h=5.4, mat_stone=4, mat_soot=12)

    # (No lean-to over the oven: from the iso camera a roof hides the dome, the bakery's
    # signature; the reference shows it open-air.)

    # Bread peel leaning on the oven, firewood cords, flour sacks, rain barrel
    add_timber_beam(bm, Vector((4.3, -2.95, 0.02)), Vector((4.5, -2.62, 1.95)), width=0.06, depth=0.06, mat_idx=16)
    add_box(bm, 4.52, -2.6, 2.12, 0.32, 0.04, 0.36, mat_idx=16)
    add_prop_firewood_pile(bm, cx=6.3, cy=-3.75, cz=0, w=1.5, d=0.9, h=1.0, mat_bark=10, mat_end=11)
    add_prop_firewood_pile(bm, cx=5.4, cy=2.0, cz=0, w=2.2, d=1.0, h=1.3, mat_bark=10, mat_end=11)
    add_prop_flour_sacks(bm, [(4.45, -4.65, 0, 0), (4.5, -4.0, 0, 0), (5.15, -4.35, 0, 0),
                              (4.55, -4.33, 0.68, 0), (-4.25, -4.95, 0, 0), (-4.3, -4.3, 0, 0)], mat_sack=6)
    _ws_barrel(bm, -4.35, 2.0, 0.0, r=0.42, h=1.05, mat_wood=5, mat_hoop=9)

    # Bakehouse and shop downstairs (kneading troughs, counter, kitchen hearth under the
    # chimney), the household upstairs.
    anchor_room(-3.65, -5.45, 3.65, 5.45, z0)
    anchor_room(-3.9, -5.75, 3.9, 5.75, z1)
    furnish("workbench", 1.4, -5.05, (0, 1))
    furnish("kneading", 3.25, -1.4, (-1, 0))
    furnish("kneading", 3.25, 0.9, (-1, 0))
    furnish("hearth", 1.3, 4.8)
    furnish("table", -1.4, 2.4)
    furnish("sacks", -3.25, -3.6, (1, 0))
    furnish("shelf", -3.4, -0.6, (1, 0))
    furnish("barrel", 3.2, 3.0)
    anchor_ladder(-3.65, 4.5, (1, 0), 0, 1)
    fill_sleepers(1, 11, beds=2)

    _ws_finish(bm, mat_list, "Mesh_HouseBaker", "HouseBaker", "house_baker")


# -------------------------------------------------------------
# 13. Tanner's Riverside Workshop (Garbarnia)
# -------------------------------------------------------------
def build_tanner_workshop(mats):
    """Weathered log workshop (reference_photos/tanner_workshop) with saddle-notched corners,
    thick thatch with ridge sticks, a front-gable drying gallery hung with hides, a yard of six
    open stave vats (dark tan liquor, bark liquor, white lime), A-frame hide racks, a fleshing
    beam on its trestle and stacks of cured leather."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"],       # 0
        mats["timber_weathered"],  # 1  (-> TimberLogWeathered at export: log body)
        mats["roof_thatch"],       # 2
        mats["tannin_water"],      # 3
        mats["hide_leather"],      # 4
        mats["hide_raw"],          # 5
        mats["stone_limestone"],   # 6  (-> StoneFieldstone)
        mats["timber_plank"],      # 7
        mats["plaster_white"],     # 8  lime-pit liquor
        mats["iron_wrought"],      # 9
        mats["glass_dark"],        # 10
    ]

    W, D = 7.0, 11.0
    w2, d2 = W * 0.5, D * 0.5
    zp, ze = 0.5, 3.4

    # Fieldstone footing, weathered log body with crossed log ends at the corners
    add_box(bm, 0, 0, zp * 0.5, W + 0.3, D + 0.3, zp, mat_idx=6)
    add_box(bm, 0, 0, (zp + ze) * 0.5, W, D, ze - zp, mat_idx=1)
    add_log_corner_crossings(bm, 0, 0, W, D, zp, ze, course=0.25, stub=0.35, mat_idx=1)

    # Plank door with frame, small shuttered windows (street and camera flank)
    dx = -1.6
    add_box(bm, dx, -d2 - 0.04, zp + 1.05, 1.0, 0.06, 2.1, mat_idx=7)
    anchor_door((dx, -d2, zp), (0, -1), 0.95, steps=(bm, 6))
    anchor_spot((6.05, -3.15), (1, 0))                          # plank walk between the vats
    anchor_spot((6.05, -0.85), (-1, 0))
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, Vector((dx + sx * 0.6, -d2 - 0.07, zp)), Vector((dx + sx * 0.6, -d2 - 0.07, zp + 2.25)), width=0.14, depth=0.14, mat_idx=0)
    add_timber_beam(bm, Vector((dx - 0.75, -d2 - 0.07, zp + 2.25)), Vector((dx + 0.75, -d2 - 0.07, zp + 2.25)), width=0.16, depth=0.16, mat_idx=0)
    for zs in (zp + 0.4, zp + 1.7):
        add_box(bm, dx, -d2 - 0.08, zs, 0.75, 0.02, 0.07, mat_idx=9)
    add_wall_window(bm, Vector((1.6, -d2, 2.2)), (1, 0, 0), (0, -1, 0), 0.7, 0.6, mat_glass=10, mat_frame=7, frame=0.1, shutters_mat=7)
    for wy in (-2.6, 1.8):
        add_wall_window(bm, Vector((w2, wy, 2.2)), (0, 1, 0), (1, 0, 0), 0.7, 0.6, mat_glass=10, mat_frame=7, frame=0.1, shutters_mat=7)
    add_wall_window(bm, Vector((-w2, 0.0, 2.2)), (0, 1, 0), (-1, 0, 0), 0.7, 0.6, mat_glass=10, mat_frame=7, frame=0.1)

    # Thick thatch, board gables, ridge sticks (kozly)
    rh, ov = 4.1, 0.55
    add_gable_roof(bm, 0, 0, ze, W, D, rh, overhang=ov, mat_roof=2, mat_plaster=7, mat_timber=7,
                   frame=False, loft_windows=0, eave_lip=0.3)
    _ws_ridge_crosses(bm, 0, (-4.6, -2.3, 0.0, 2.3, 4.6), ze + rh, rh / (w2 + ov), 0)

    # Front-gable drying gallery (susharnia): loft opening, plank deck on brackets, railing, hides
    add_box(bm, 0, -d2 - 0.03, ze + 1.15, 1.6, 0.04, 1.3, mat_idx=10)
    add_box(bm, 0, -d2 - 0.55, ze + 0.05, 3.4, 1.1, 0.1, mat_idx=7)
    for gx in (-1.5, 1.5):
        add_timber_beam(bm, Vector((gx, -d2 - 0.05, ze - 0.75)), Vector((gx, -d2 - 0.98, ze - 0.02)), width=0.12, depth=0.12, mat_idx=0)
    for gx in (-1.62, -0.55, 0.55, 1.62):
        add_timber_beam(bm, Vector((gx, -d2 - 1.03, ze + 0.1)), Vector((gx, -d2 - 1.03, ze + 1.05)), width=0.08, depth=0.08, mat_idx=0)
    add_timber_beam(bm, Vector((-1.7, -d2 - 1.03, ze + 1.0)), Vector((1.7, -d2 - 1.03, ze + 1.0)), width=0.1, depth=0.1, mat_idx=0)
    for i, (hx, m) in enumerate(((-1.08, 5), (0.0, 4), (1.08, 5))):
        add_box(bm, hx, -d2 - 1.12, ze + 0.32 - 0.1 * i, 0.82, 0.04, 1.3 - 0.1 * (i % 2), mat_idx=m)

    # Six open stave vats: dark tannin, bark liquor and white lime pits, plank walk between
    for vx, vy, liquor in ((4.9, -4.3, 3), (7.2, -4.3, 4), (4.9, -2.0, 8),
                           (7.2, -2.0, 3), (4.9, 0.3, 4), (7.2, 0.3, 3)):
        _ws_tub(bm, vx, vy, 0.0, 0.88, 0.8, mat_wood=7, mat_fill=liquor, mat_hoop=9, segs=14, fill=0.82)
    add_box(bm, 6.05, -2.0, 0.05, 0.4, 6.2, 0.1, mat_idx=7)
    add_timber_beam(bm, Vector((5.3, -2.0, 0.6)), Vector((6.2, -1.6, 2.2)), width=0.06, depth=0.06, mat_idx=7)   # stirring pole

    # A-frame hide racks behind the vats and in the forecourt
    _ws_hide_rack(bm, 4.4, 8.0, 3.6, 2.6, [5, 4, 5, 4], mat_frame=0)
    _ws_hide_rack(bm, 4.4, 7.9, -6.6, 2.5, [4, 5, 4], mat_frame=0)

    # Fleshing beam (log on a trestle) with a hide over it, cured leather stacks, tanbark heap
    _ws_cyl(bm, (-1.4, -6.9, 0.22), (0.2, -7.9, 1.0), 0.2, segs=10, mat=1)
    for lx, ly in ((-0.2, -8.3), (0.6, -7.5)):
        add_timber_beam(bm, Vector((lx, ly, 0.0)), Vector((0.2, -7.9, 0.95)), width=0.1, depth=0.1, mat_idx=0)
    add_timber_beam(bm, Vector((-0.75, -7.3, 0.72)), Vector((-0.25, -7.62, 0.9)), width=0.03, depth=0.22, mat_idx=9)   # drawknife
    for sx, sy in ((-2.4, -7.0), (-2.6, -8.3)):
        for k in range(6):
            jx, jy = 0.05 * ((k * 3) % 3 - 1), 0.04 * ((k * 2) % 3 - 1)
            add_box(bm, sx + jx, sy + jy, 0.06 + k * 0.12, 1.2, 0.9, 0.11, mat_idx=4 if k % 2 else 5)
    add_beehive_dome(bm, 2.4, -7.7, 0.0, 0.9, 0.55, segs_u=10, segs_v=3, mat_idx=4)
    _ws_barrel(bm, 3.3, -6.2, 0.0, r=0.38, h=0.95, mat_wood=7, mat_hoop=9)

    # One room: two vats and the currier's bench along +X, hearth on -X, beds at the back.
    anchor_room(-3.35, -5.35, 3.35, 5.35, zp)
    furnish("vat", 2.55, -3.9, (-1, 0))
    furnish("vat", 2.55, -2.2, (-1, 0))
    furnish("workbench", 2.95, 0.2, (-1, 0))
    furnish("hearth", -2.65, 0.6, (1, 0))
    furnish("table", 0.1, -1.1)
    furnish("chest", -2.9, -4.85, (0, 1))
    fill_sleepers(0, 9, beds=1, chest=False)

    _ws_finish(bm, mat_list, "Mesh_Tanner", "HouseTanner", "house_tanner")


# -------------------------------------------------------------
# 14. Brewer's Malthouse (Slodownia)
# -------------------------------------------------------------
def build_brewer_malthouse(mats):
    """Malthouse (reference_photos/brewer_malthouse): fieldstone ground floor with pointed windows
    and portal, framed upper storey whose bays are slatted malt louvres, shingle roof with a
    louvred ridge vent, copper-kettle sign, cask-washing troughs, stacked lying casks, tables."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"],  # 0  (-> StoneFieldstone)
        mats["timber_dark"],      # 1
        mats["roof_shingle"],     # 2
        mats["copper_patina"],    # 3
        mats["timber_plank"],     # 4
        mats["water_clean"],      # 5
        mats["iron_wrought"],     # 6
        mats["glass_dark"],       # 7
        mats["plaster_cream"],    # 8
        mats["soot_black"],       # 9
        mats["timber_weathered"], # 10  louvre slats
    ]

    W, D = 8.6, 13.5
    w2, d2 = W * 0.5, D * 0.5
    zg, zt = 4.2, 7.8
    Wu, Du = W + 0.3, D + 0.3
    wu, du = Wu * 0.5, Du * 0.5

    # Stone ground floor: plinth step, walls, string course
    add_box(bm, 0, 0, zg * 0.5, W, D, zg, mat_idx=0)
    add_box(bm, 0, 0, 0.3, W + 0.2, D + 0.2, 0.6, mat_idx=0)
    add_box(bm, 0, 0, zg - 0.1, W + 0.14, D + 0.14, 0.2, mat_idx=0)

    # Pointed portal with plank door and step; pointed windows on every side
    add_wall_window(bm, Vector((0.0, -d2, 0.6 + 1.25)), (1, 0, 0), (0, -1, 0), 1.5, 2.5, mat_glass=4,
                    mat_frame=0, frame=0.26, pointed=True)
    anchor_door((0.0, -d2, 0.6), (0, -1), 1.3, h=2.0, steps=(bm, 0))
    anchor_spot((4.6, -4.6), (1, 0))                            # cask-washing troughs
    anchor_spot((4.6, -1.9), (1, 0))
    anchor_spot((-3.8, -d2 - 2.8), (1, 0), "stand")             # forecourt drinking tables
    anchor_spot((3.8, -d2 - 2.8), (-1, 0), "stand")

    def lancet(c, along, out):
        add_wall_window(bm, c, along, out, 0.8, 1.3, mat_glass=7, mat_frame=0, frame=0.16, pointed=True)

    for wx in (-2.7, 2.7):
        lancet(Vector((wx, -d2, 2.3)), (1, 0, 0), (0, -1, 0))
        lancet(Vector((wx, d2, 2.3)), (1, 0, 0), (0, 1, 0))
    for sx in (-1.0, 1.0):
        for wy in (-4.8, -1.6, 1.6, 4.8):
            lancet(Vector((sx * w2, wy, 2.3)), (0, 1, 0), (sx, 0, 0))

    # Framed upper storey; alternate inner bays are tall malt-drying louvres
    add_box(bm, 0, 0, (zg + zt) * 0.5, Wu, Du, zt - zg, mat_idx=8)
    rails = (0.6, 3.0)
    for a, b, out in _ws_four_sides(wu, du):
        add_half_timber_wall(bm, a, b, zg, zt, Vector(out), mat_timber=1, rails=rails, windows=False,
                             ends=("post", "butt"))
        av, bv = Vector((a[0], a[1], 0)), Vector((b[0], b[1], 0))
        length = (bv - av).length
        t = (bv - av) / length
        n = max(3, round(length / 1.5))                  # same bay layout as add_half_timber_wall
        step = length / n
        for i in range(1, n - 1, 2):
            c = av + t * ((i + 0.5) * step) + Vector((0, 0, zg + (rails[0] + rails[1]) * 0.5))
            _ws_louvre(bm, c, t, Vector(out), step - 0.4, rails[1] - rails[0] - 0.3, mat_back=9, mat_slat=10, slats=7)

    # Shingle roof with framed gables and a louvred ridge ventilator (malt-kiln vent)
    rh = 4.3
    add_gable_roof(bm, 0, 0, zt, Wu, Du, rh, overhang=0.45, mat_roof=2, mat_plaster=8, mat_timber=1, mat_glass=7,
                   frame_wrap=True)
    ridge = zt + rh
    add_box(bm, 0, 2.5, ridge, 1.0, 1.4, 0.8, mat_idx=1)
    for sx in (-1.0, 1.0):
        _ws_louvre(bm, Vector((sx * 0.5, 2.5, ridge + 0.05)), (0, 1, 0), (sx, 0, 0), 1.1, 0.55, mat_back=9, mat_slat=10, slats=3)
    add_sloped_roof(bm, 0, 2.5, ridge + 0.4, 1.0, 1.4, 0.32, overhang=0.15, mat_idx=2)

    # Copper brew-kettle sign hung from an iron bracket at the camera-facing front corner
    sx0, sy0, sz0 = wu + 0.05, -du - 0.1, 6.7
    add_box(bm, sx0, sy0 + 0.05, sz0 - 0.35, 0.1, 0.1, 0.9, mat_idx=6)
    add_timber_beam(bm, Vector((sx0, sy0, sz0)), Vector((sx0 + 1.35, sy0, sz0)), width=0.06, depth=0.06, mat_idx=6)
    add_timber_beam(bm, Vector((sx0, sy0, sz0 - 0.7)), Vector((sx0 + 1.0, sy0, sz0)), width=0.05, depth=0.05, mat_idx=6)
    for hx in (sx0 + 0.45, sx0 + 1.25):
        add_timber_beam(bm, Vector((hx, sy0, sz0)), Vector((hx, sy0, sz0 - 0.25)), width=0.03, depth=0.03, mat_idx=6)
    add_box(bm, sx0 + 0.85, sy0, sz0 - 0.82, 1.0, 0.06, 1.15, mat_idx=4)
    _ws_lathe(bm, sx0 + 0.85, sy0 - 0.3, sz0 - 1.25, [(0.12, 0.0), (0.24, 0.12), (0.25, 0.3), (0.13, 0.45),
                                                    (0.05, 0.6), (0.07, 0.68)], 10, 3)

    # Cask-washing troughs on the +X flank, stacks of lying casks, loose upright casks
    for ty in (-4.6, -1.9, 0.8, 3.5):
        add_water_trough(bm, 5.6, ty, 0, w=1.1, d=2.3, h=0.7, mat_wood=4, mat_water=5)
    r = 0.42
    for y0 in (-3.6, 1.3):
        for yy in (y0, y0 + 1.05):
            for row, count in enumerate((3, 2, 1)):
                for i in range(count):
                    x = 6.82 + row * 0.43 + i * 0.86
                    _ws_cask(bm, (x, yy, r + row * 0.73), (0, 1, 0), r=r, length=1.0, mat_wood=4, mat_hoop=6)
    for bxp, byp in ((5.3, -6.3), (6.2, -6.6), (5.6, -7.4), (5.6, 5.8), (6.5, 5.6)):
        _ws_barrel(bm, bxp, byp, 0.0, r=0.4, h=1.0, mat_wood=4, mat_hoop=6)

    # Forecourt drinking tables
    add_tavern_table_and_benches(bm, -2.2, -d2 - 2.8, 0, mat_wood=4)
    add_tavern_table_and_benches(bm, 2.2, -d2 - 2.8, 0, mat_wood=4)

    # Brewhouse and taproom downstairs (mash tuns over the fire, casks, two tables, the
    # cooper's bench), malt floor and beds upstairs.
    anchor_room(-4.15, -6.6, 4.15, 6.6, 0.6)
    anchor_room(-4.3, -6.75, 4.3, 6.75, zg)
    furnish("mash_tun", 2.85, -3.9, (-1, 0))
    furnish("mash_tun", 2.85, -1.5, (-1, 0))
    furnish("hearth", 3.15, 0.9, (-1, 0))
    furnish("barrel", 3.6, 3.0)
    furnish("barrel", 3.6, 3.9)
    furnish("barrel", 2.75, 3.45)
    furnish("barrel", -3.6, -5.9)
    furnish("table", -2.4, -3.2)
    furnish("table", -2.4, 0.2)
    furnish("workbench", -3.8, 3.6, (1, 0))
    furnish("sacks", 0.0, 6.2)
    anchor_ladder(-4.15, 5.6, (1, 0), 0, 1)
    furnish("sacks", 3.5, 6.3, (0, -1), room=1)
    furnish("sacks", 3.85, 4.8, (-1, 0), room=1)
    fill_sleepers(1, 11, beds=2)

    _ws_finish(bm, mat_list, "Mesh_Brewer", "HouseBrewer", "house_brewer")


# -------------------------------------------------------------
# 15. Blacksmith's Workshop & Open Forge (Kuznia)
# -------------------------------------------------------------
def build_blacksmith_workshop(mats):
    """Forge (reference_photos/blacksmith_workshop): an open, braced timber forge shed with a
    shingle gable roof and signboard in front of a stone-and-framed dwelling. Inside: stone hearth
    with glowing coals, brick hood and tall stone chimney, leather bellows, anvil on a stump,
    quench trough, tool rack, grindstone, coal heap and an open coal bunker on +X."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"], # 0  (-> StoneFieldstone)
        mats["brick_gothic"],    # 1
        mats["timber_dark"],     # 2
        mats["roof_shingle"],    # 3
        mats["iron_steel"],      # 4
        mats["fire_orange"],     # 5
        mats["soot_black"],      # 6
        mats["water_clean"],     # 7
        mats["coal_black"],      # 8
        mats["timber_plank"],    # 9
        mats["glass_dark"],      # 10
        mats["plaster_cream"],   # 11
        mats["iron_wrought"],    # 12
        mats["hide_leather"],    # 13
        mats["timber_weathered"] # 14
    ]

    # Dwelling/workshop behind the forge: y -1.8 .. 6.2
    yb, Wb, Db = 2.2, 6.8, 8.0
    wb, db = Wb * 0.5, Db * 0.5
    zg, zt = 3.4, 6.6
    Wu, Du = Wb + 0.3, Db + 0.3
    wu, du = Wu * 0.5, Du * 0.5
    add_box(bm, 0, yb, zg * 0.5, Wb, Db, zg, mat_idx=0)
    add_box(bm, 0, yb, 0.25, Wb + 0.16, Db + 0.16, 0.5, mat_idx=0)
    add_box(bm, 0, yb, (zg + zt) * 0.5, Wu, Du, zt - zg, mat_idx=11)
    for a, b, out, glass in [((-wu, yb - du), (wu, yb - du), (0, -1, 0), None),   # hidden behind the forge roof
                             ((wu, yb - du), (wu, yb + du), (1, 0, 0), 10),
                             ((wu, yb + du), (-wu, yb + du), (0, 1, 0), 10),
                             ((-wu, yb + du), (-wu, yb - du), (-1, 0, 0), 10)]:
        add_half_timber_wall(bm, a, b, zg, zt, Vector(out), mat_timber=2, mat_glass=glass, ends=("post", "butt"))
    add_gable_roof(bm, 0, yb, zt, Wu, Du, 4.2, overhang=0.35, mat_roof=3, mat_plaster=11, mat_timber=2, mat_glass=10,
                   frame_wrap=True)

    # +X flank: plank door, shuttered windows
    add_box(bm, wb + 0.04, 2.8, 1.05 + 0.25, 0.06, 1.0, 2.1, mat_idx=9)
    anchor_door((wb, 2.8, 0.25), (1, 0), 0.95, steps=(bm, 0))
    anchor_spot((-0.2, -6.4), (0, 1))                           # at the anvil
    anchor_spot((1.6, -4.0), (0, 1))                            # at the hearth
    anchor_spot((1.7, -6.2), (1, 0))                            # quench trough
    for sy in (-1.0, 1.0):
        add_timber_beam(bm, Vector((wb + 0.07, 2.8 + sy * 0.6, 0.25)), Vector((wb + 0.07, 2.8 + sy * 0.6, 2.5)), width=0.14, depth=0.14, mat_idx=2)
    add_timber_beam(bm, Vector((wb + 0.07, 2.05, 2.5)), Vector((wb + 0.07, 3.55, 2.5)), width=0.16, depth=0.16, mat_idx=2)
    add_wall_window(bm, Vector((wb, 4.9, 1.9)), (0, 1, 0), (1, 0, 0), 0.8, 0.8, mat_glass=10, mat_frame=2, frame=0.12, shutters_mat=9)
    add_wall_window(bm, Vector((0.0, yb + db, 1.9)), (1, 0, 0), (0, 1, 0), 0.8, 0.8, mat_glass=10, mat_frame=2, frame=0.12)

    # Open forge shed: braced posts, tie beams, wall plates, shingle gable roof, board gable
    yf0, yf1, hx, ze = -7.2, -1.8, 3.5, 3.3
    for x in (-hx, hx):
        sx = 1.0 if x > 0 else -1.0
        for y in (yf0, -4.5):
            add_timber_beam(bm, Vector((x, y, 0)), Vector((x, y, ze)), width=0.24, depth=0.24, mat_idx=2)
            add_timber_beam(bm, Vector((x, y, ze - 0.9)), Vector((x - sx * 0.9, y, ze)), width=0.13, depth=0.13, mat_idx=2)
        add_timber_beam(bm, Vector((x, yf0, ze - 0.9)), Vector((x, yf0 + 0.9, ze)), width=0.13, depth=0.13, mat_idx=2)
        add_timber_beam(bm, Vector((x, -4.5, ze - 0.9)), Vector((x, -3.6, ze)), width=0.13, depth=0.13, mat_idx=2)
        add_timber_beam(bm, Vector((x, yf0 - 0.15, ze)), Vector((x, yf1, ze)), width=0.2, depth=0.2, mat_idx=2)
    for y in (yf0, -4.5):
        add_timber_beam(bm, Vector((-hx - 0.1, y, ze)), Vector((hx + 0.1, y, ze)), width=0.22, depth=0.22, mat_idx=2)
    add_gable_roof(bm, 0, (yf0 + yf1) * 0.5, ze + 0.12, 2 * hx, yf1 - yf0, 2.6, overhang=0.35,
                   mat_roof=3, mat_plaster=9, mat_timber=2, frame=False, loft_windows=0)
    add_timber_beam(bm, Vector((0, yf0 - 0.05, ze + 0.12)), Vector((0, yf0 - 0.05, ze + 2.4)), width=0.16, depth=0.16, mat_idx=2)
    add_box(bm, 0, yf0 - 0.36, ze - 0.38, 2.6, 0.06, 0.45, mat_idx=9)              # BLACKSMITH signboard
    for hxp in (-1.0, 1.0):
        add_timber_beam(bm, Vector((hxp, yf0 - 0.2, ze - 0.11)), Vector((hxp, yf0 - 0.35, ze - 0.16)), width=0.03, depth=0.03, mat_idx=12)
    hc = Vector((0.75, yf0 - 0.08, ze + 1.05))                                     # iron horseshoe on the gable
    pts = [hc + Vector((0.3 * math.cos(math.radians(a)), 0, 0.3 * math.sin(math.radians(a))))
           for a in range(-50, 231, 40)]
    for p, q in zip(pts[:-1], pts[1:]):
        add_timber_beam(bm, p, q, width=0.07, depth=0.05, mat_idx=12)

    # Hearth: stone base, coal bed with glowing fire, brick back and hood, stone chimney
    fx, fy = 1.6, -2.75
    add_box(bm, fx, fy, 0.45, 2.2, 1.7, 0.9, mat_idx=0)
    add_box(bm, fx, fy - 0.2, 0.95, 1.4, 1.0, 0.1, mat_idx=8)
    add_box(bm, fx, fy - 0.25, 1.03, 0.8, 0.6, 0.06, mat_idx=5)
    add_box(bm, fx, -2.15, 1.6, 2.0, 0.5, 1.3, mat_idx=1)
    add_box(bm, fx, -2.7, 2.5, 2.0, 1.4, 0.5, mat_idx=1)
    add_box(bm, fx, -2.5, 3.0, 1.4, 1.0, 0.5, mat_idx=1)
    add_ashlar_chimney(bm, fx, -2.5, 3.25, w=1.0, d=1.0, h=7.9, mat_stone=0, mat_soot=6)

    # Leather bellows on a stand, nozzle into the hearth
    add_box(bm, -0.1, -2.6, 0.45, 0.6, 0.9, 0.84, mat_idx=14)
    add_box(bm, -0.1, -2.6, 0.9, 0.85, 1.2, 0.06, mat_idx=9)
    add_box(bm, -0.1, -2.65, 1.08, 0.7, 1.0, 0.3, mat_idx=13)
    add_box(bm, -0.1, -2.6, 1.26, 0.85, 1.2, 0.06, mat_idx=9)
    add_timber_beam(bm, Vector((0.3, -2.6, 1.05)), Vector((0.72, -2.75, 1.0)), width=0.08, depth=0.08, mat_idx=12)
    add_timber_beam(bm, Vector((-0.1, -2.0, 1.3)), Vector((-0.1, -1.95, 2.3)), width=0.06, depth=0.06, mat_idx=2)

    # Coal heap and workbench with vise along the back wall
    add_beehive_dome(bm, -1.9, -2.7, 0.0, 0.85, 0.65, segs_u=10, segs_v=3, mat_idx=8)
    add_box(bm, -2.9, -3.6, 0.85, 0.7, 1.8, 0.1, mat_idx=9)
    for lx in (-3.15, -2.65):
        for ly in (-4.35, -2.85):
            add_box(bm, lx, ly, 0.4, 0.1, 0.1, 0.8, mat_idx=2)
    add_box(bm, -2.7, -4.25, 1.0, 0.18, 0.22, 0.2, mat_idx=12)
    for ty in (-3.9, -3.4, -3.0):
        add_timber_beam(bm, Vector((-3.05, ty, 0.93)), Vector((-2.7, ty + 0.1, 0.93)), width=0.04, depth=0.04, mat_idx=2)
        add_box(bm, -2.68, ty + 0.1, 0.95, 0.08, 0.16, 0.07, mat_idx=12)

    # Anvil on an oak stump (base, waist, face, tapering horn)
    ax, ay = -0.2, -5.4
    _ws_cyl(bm, (ax, ay, 0.0), (ax, ay, 0.7), 0.42, segs=10, mat=14)
    add_box(bm, ax, ay, 0.78, 0.42, 0.6, 0.16, mat_idx=4)
    add_box(bm, ax, ay, 0.96, 0.24, 0.36, 0.2, mat_idx=4)
    add_box(bm, ax, ay + 0.05, 1.13, 0.3, 0.75, 0.14, mat_idx=4)
    add_timber_beam(bm, Vector((ax, ay - 0.32, 1.13)), Vector((ax, ay - 0.52, 1.15)), width=0.13, depth=0.12, mat_idx=4)
    add_timber_beam(bm, Vector((ax, ay - 0.52, 1.15)), Vector((ax, ay - 0.72, 1.18)), width=0.06, depth=0.06, mat_idx=4)
    add_timber_beam(bm, Vector((ax + 0.05, ay + 0.1, 1.23)), Vector((ax + 0.45, ay + 0.35, 1.23)), width=0.04, depth=0.04, mat_idx=2)
    add_box(bm, ax + 0.05, ay + 0.1, 1.25, 0.1, 0.18, 0.08, mat_idx=12)

    # Quench trough with tongs, under the shed's camera-side front bay
    add_water_trough(bm, 2.7, -5.6, 0, w=0.9, d=2.2, h=0.7, mat_wood=9, mat_water=7)
    add_timber_beam(bm, Vector((2.2, -5.2, 0.72)), Vector((3.2, -5.5, 0.72)), width=0.04, depth=0.04, mat_idx=12)

    # A-frame tool rack with blades, axes and a poleaxe leaning on it
    rx = -2.7
    for ry in (-7.0, -5.3):
        add_timber_beam(bm, Vector((rx + 0.35, ry, 0)), Vector((rx, ry, 1.6)), width=0.1, depth=0.1, mat_idx=2)
        add_timber_beam(bm, Vector((rx - 0.35, ry, 0)), Vector((rx, ry, 1.6)), width=0.1, depth=0.1, mat_idx=2)
    add_timber_beam(bm, Vector((rx, -7.1, 1.55)), Vector((rx, -5.2, 1.55)), width=0.09, depth=0.09, mat_idx=2)
    for k, ty in enumerate((-6.8, -6.5, -6.2, -5.9, -5.6)):
        if k % 2 == 0:   # blade
            add_timber_beam(bm, Vector((rx + 0.42, ty, 0.05)), Vector((rx + 0.06, ty, 1.75)), width=0.08, depth=0.025, mat_idx=4)
            add_timber_beam(bm, Vector((rx + 0.12, ty - 0.12, 1.35)), Vector((rx + 0.12, ty + 0.12, 1.35)), width=0.04, depth=0.04, mat_idx=12)
        else:            # axe / poleaxe
            add_timber_beam(bm, Vector((rx + 0.42, ty, 0.05)), Vector((rx + 0.04, ty, 1.85)), width=0.045, depth=0.045, mat_idx=9)
            add_box(bm, rx + 0.07, ty, 1.68, 0.06, 0.28, 0.22, mat_idx=4)

    # Iron bar stock and a grindstone on its trestle at the shed front
    for k in range(3):
        for i in range(4 - k):
            add_timber_beam(bm, Vector((-1.9, -7.25 + i * 0.13 + k * 0.065, 0.05 + k * 0.09)),
                            Vector((-0.9, -7.25 + i * 0.13 + k * 0.065, 0.05 + k * 0.09)), width=0.09, depth=0.09, mat_idx=12)
    gx, gy = 1.0, -6.7
    for sy in (-0.3, 0.3):
        add_timber_beam(bm, Vector((gx - 0.35, gy + sy, 0)), Vector((gx - 0.1, gy + sy, 0.8)), width=0.08, depth=0.08, mat_idx=2)
        add_timber_beam(bm, Vector((gx + 0.35, gy + sy, 0)), Vector((gx + 0.1, gy + sy, 0.8)), width=0.08, depth=0.08, mat_idx=2)
    _ws_cyl(bm, (gx, gy - 0.07, 0.82), (gx, gy + 0.07, 0.82), 0.38, segs=14, mat=0)
    _ws_cyl(bm, (gx, gy - 0.4, 0.82), (gx, gy + 0.45, 0.82), 0.03, segs=6, mat=12)
    add_timber_beam(bm, Vector((gx, gy + 0.45, 0.82)), Vector((gx, gy + 0.45, 0.6)), width=0.03, depth=0.03, mat_idx=12)

    # Open coal bunker on the +X flank, barrel by the rack
    add_water_trough(bm, 4.6, 0.0, 0, w=2.1, d=2.2, h=1.0, mat_wood=9, mat_water=8)
    add_beehive_dome(bm, 4.6, 0.0, 0.84, 0.8, 0.42, segs_u=10, segs_v=3, mat_idx=8)
    _ws_barrel(bm, -3.3, -4.4, 0.0, r=0.38, h=0.95, mat_wood=9, mat_hoop=12)

    # Dwelling behind the forge: benches for fine work (armourer, goldsmith), hearth, table;
    # beds upstairs.
    anchor_room(-3.25, yb - db + 0.15, 3.25, yb + db - 0.15, 0.5)
    anchor_room(-3.4, yb - du + 0.15, 3.4, yb + du - 0.15, zg)
    furnish("workbench", -2.9, 4.5, (1, 0))
    furnish("workbench", -2.9, 1.0, (1, 0))
    furnish("hearth", 0.0, 5.45)
    furnish("table", 0.0, 0.0)
    furnish("chest", 2.6, 5.7)
    anchor_ladder(3.25, -0.8, (-1, 0), 0, 1)
    fill_sleepers(1, 10, beds=2)

    _ws_finish(bm, mat_list, "Mesh_Blacksmith", "BlacksmithWorkshop", "blacksmith_workshop")


# -------------------------------------------------------------
# 16. Potter's Workshop & Kiln (Garncarnia)
# -------------------------------------------------------------
def build_potter_workshop(mats):
    """Thatched half-timbered cottage (reference_photos/potter_workshop) with a domed brick
    updraft kiln on a fieldstone ring, a stoked fire mouth and stone flue, a three-tier rack of
    jugs, amphorae and bowls, a kick wheel and bench, raw clay heaps and firewood."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["plaster_cream"],      # 0
        mats["timber_dark"],        # 1
        mats["roof_thatch"],        # 2
        mats["brick_oven"],         # 3
        mats["stone_limestone"],    # 4  (-> StoneFieldstone)
        mats["pottery_terracotta"], # 5
        mats["fire_orange"],        # 6
        mats["soot_black"],         # 7
        mats["timber_plank"],       # 8
        mats["clay_mound"],         # 9
        mats["glass_dark"],         # 10
        mats["birch_bark"],         # 11
        mats["wood_end_grain"],     # 12
        mats["water_clean"],        # 13
        mats["brick_gothic"],       # 14
        mats["iron_wrought"],       # 15
    ]

    W, D = 6.8, 9.2
    w2, d2 = W * 0.5, D * 0.5
    zp, ze = 0.5, 3.4

    # Cottage: fieldstone footing, loam-plaster walls in a timber frame
    add_box(bm, 0, 0, zp * 0.5, W + 0.12, D + 0.12, zp, mat_idx=4)
    add_box(bm, 0, 0, (zp + ze) * 0.5, W, D, ze - zp, mat_idx=0)
    _ws_framed_front(bm, (-w2, -d2), (w2, -d2), zp, ze, (0, -1, 0), 1,
                     [(1.0, 2.1, zp, zp + 2.1), (4.4, 5.4, zp + 1.0, zp + 2.0)], rail=1.0)
    add_box(bm, -1.85, -d2 - 0.04, zp + 1.05, 1.06, 0.06, 2.08, mat_idx=8)
    anchor_door((-1.85, -d2, zp), (0, -1), 1.0, h=2.08, steps=(bm, 4))
    anchor_spot((5.6, -2.8), (0, 1))                            # kiln stokehole
    anchor_spot((7.0, -2.4), (1, 0))                            # drying rack
    for zs in (zp + 0.4, zp + 1.7):
        add_box(bm, -1.9, -d2 - 0.08, zs, 0.75, 0.02, 0.07, mat_idx=15)
    _ws_glaze(bm, Vector((1.5, -d2, zp + 1.5)), (1, 0, 0), (0, -1, 0), 0.94, 0.94, 10, 1)
    for (a, b, out), ends in zip(_ws_three_sides(w2, d2), _WS_THREE_SIDE_ENDS):
        add_half_timber_wall(bm, a, b, zp, ze, Vector(out), mat_timber=1, mat_glass=10, rails=(0.9, 2.3), ends=ends)

    # Thick thatch with framed gables, loft window and ridge sticks
    rh, ov = 4.2, 0.55
    add_gable_roof(bm, 0, 0, ze, W, D, rh, overhang=ov, mat_roof=2, mat_plaster=0, mat_timber=1,
                   mat_glass=10, loft_windows=1, eave_lip=0.3)
    _ws_ridge_crosses(bm, 0, (-3.6, -1.2, 1.2, 3.6), ze + rh, rh / (w2 + ov), 1)

    # Updraft kiln: fieldstone ring, brick dome with vent, stokehole arch with fire, stone flue
    kx, ky = 5.6, -0.5
    add_cylinder(bm, kx, ky, 0.55, 1.7, 1.1, segs=16, mat_idx=4)
    add_beehive_dome(bm, kx, ky, 1.1, 1.5, 1.7, segs_u=16, segs_v=6, mat_idx=3)
    add_cylinder(bm, kx, ky, 2.77, 0.32, 0.14, segs=10, mat_idx=7)
    add_box(bm, kx, ky - 1.8, 0.6, 1.2, 0.5, 1.2, mat_idx=14)
    add_box(bm, kx, ky - 1.8, 1.26, 1.35, 0.55, 0.12, mat_idx=14)
    add_box(bm, kx, ky - 2.08, 0.5, 0.65, 0.04, 0.65, mat_idx=6)
    for i in range(3):
        add_box(bm, kx - 0.25 + i * 0.25, ky - 2.12, 0.18, 0.18, 0.04, 0.18, mat_idx=12)
    add_box(bm, kx, 1.15, 1.5, 0.5, 0.6, 0.5, mat_idx=14)
    add_ashlar_chimney(bm, kx, 1.75, 0.0, w=1.0, d=1.0, h=7.6, mat_stone=4, mat_soot=7)

    # Three-tier drying rack loaded with jugs, amphorae and bowls (+X yard)
    rx0, rx1, ry0, ry1 = 7.6, 8.7, -4.6, -0.2
    for x in (rx0, rx1):
        for y in (ry0, (ry0 + ry1) * 0.5, ry1):
            add_timber_beam(bm, Vector((x, y, 0)), Vector((x, y, 2.3)), width=0.1, depth=0.1, mat_idx=1)
    kinds = ("jug", "amphora", "bowl", "jar")
    for t, tz in enumerate((0.5, 1.1, 1.7)):
        add_box(bm, (rx0 + rx1) * 0.5, (ry0 + ry1) * 0.5, tz, rx1 - rx0 + 0.1, ry1 - ry0 + 0.1, 0.06, mat_idx=8)
        for i in range(6):
            for j, px in enumerate((rx0 + 0.28, rx1 - 0.28)):
                kind = kinds[(i + j + t) % 3]
                _ws_pot(bm, px, ry0 + 0.4 + i * 0.72, tz + 0.03, kind, 5, s=1.0 if kind != "bowl" else 1.2)

    # Kick wheel and work bench, water tub, clay heaps, firewood, storage jars
    add_box(bm, 4.6, -3.9, 0.75, 1.4, 0.7, 0.08, mat_idx=8)
    for lx in (4.0, 5.2):
        for ly in (-4.15, -3.65):
            add_box(bm, lx, ly, 0.36, 0.08, 0.08, 0.72, mat_idx=1)
    _ws_pot(bm, 4.2, -3.9, 0.79, "jug", 5, s=0.8)
    _ws_pot(bm, 4.7, -3.95, 0.79, "bowl", 5)
    wx, wy = 5.9, -3.9
    _ws_cyl(bm, (wx, wy, 0.15), (wx, wy, 0.25), 0.42, segs=12, mat=8)
    _ws_cyl(bm, (wx, wy, 0.25), (wx, wy, 0.8), 0.05, segs=6, mat=1)
    _ws_cyl(bm, (wx, wy, 0.8), (wx, wy, 0.86), 0.24, segs=10, mat=8)
    _ws_lathe(bm, wx, wy, 0.86, [(0.12, 0.0), (0.15, 0.1), (0.1, 0.22)], 8, 9)
    add_box(bm, 6.55, -3.9, 0.25, 0.4, 0.4, 0.5, mat_idx=8)
    _ws_tub(bm, 5.3, -4.75, 0.0, 0.26, 0.36, mat_wood=8, mat_fill=13, mat_hoop=15, segs=10)
    for cxm, cym, cr in ((6.8, -4.3, 0.45), (7.0, -3.4, 0.36), (6.5, -4.85, 0.3)):
        add_beehive_dome(bm, cxm, cym, 0.0, cr, cr * 0.85, segs_u=10, segs_v=3, mat_idx=9)
    add_prop_firewood_pile(bm, cx=7.9, cy=2.4, cz=0, w=1.5, d=1.0, h=1.1, mat_bark=11, mat_end=12)
    for jx in (-2.95, -0.75):
        _ws_pot(bm, jx, -4.95, 0.0, "jar", 5, s=0.8)

    # One room: two kick wheels by the camera-side wall, a bench, the hearth, beds at the back.
    anchor_room(-3.25, -4.45, 3.25, 4.45, zp)
    furnish("wheel", 2.6, -3.5, (-1, 0))
    furnish("wheel", 2.6, -2.0, (-1, 0))
    furnish("shelf", 3.0, -0.4, (-1, 0))
    furnish("workbench", -2.9, -0.6, (1, 0))
    furnish("hearth", 0.5, 0.6)
    furnish("table", 0.4, -2.5)
    fill_sleepers(0, 7, beds=1, chest=False)

    _ws_finish(bm, mat_list, "Mesh_Potter", "HousePotter", "house_potter")


# -------------------------------------------------------------
# 17. Weaver's Workshop & Dye Yard (Tkalnia)
# -------------------------------------------------------------
def build_weaver_workshop(mats):
    """Weaver's house (reference_photos/weaver_workshop): framed ground floor, jettied upper storey
    densely braced with St. Andrew's crosses, shingle roof with a front-gable loft door and wool
    hoist, two fired dye vats (madder red, indigo blue), cloth-drying rails, a treadle loom under
    a lean-to in the forecourt and a handcart of cloth bolts."""
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["plaster_white"],  # 0
        mats["timber_dark"],    # 1
        mats["roof_shingle"],   # 2
        mats["dye_indigo"],     # 3
        mats["dye_madder"],     # 4
        mats["cloth_indigo"],   # 5
        mats["cloth_madder"],   # 6
        mats["cloth_violet"],   # 7
        mats["cloth_gold"],     # 8
        mats["stone_limestone"],# 9  (-> StoneFieldstone)
        mats["fire_orange"],    # 10
        mats["timber_plank"],   # 11
        mats["flour_sack_cloth"], # 12 wool sacks
        mats["glass_dark"],     # 13
        mats["iron_wrought"],   # 14
        mats["birch_bark"],     # 15
        mats["wood_end_grain"], # 16
        mats["cloth_red"],      # 17
    ]

    W, D = 7.8, 11.5
    w2, d2 = W * 0.5, D * 0.5
    zp, z1, zt = 0.6, 3.9, 7.3
    Wu, Du = W + 0.5, D + 0.5
    wu, du = Wu * 0.5, Du * 0.5

    # Fieldstone plinth, framed ground storey: door and two leaded windows on the street
    add_box(bm, 0, 0, zp * 0.5, W + 0.12, D + 0.12, zp, mat_idx=9)
    add_box(bm, 0, 0, (zp + z1) * 0.5, W, D, z1 - zp, mat_idx=0)
    _ws_framed_front(bm, (-w2, -d2), (w2, -d2), zp, z1, (0, -1, 0), 1,
                     [(0.9, 1.9, zp + 1.0, zp + 2.2), (2.4, 3.5, zp, zp + 2.25), (5.0, 6.6, zp + 1.0, zp + 2.2)], rail=1.0)
    add_box(bm, -0.95, -d2 - 0.04, zp + 1.12, 1.06, 0.06, 2.23, mat_idx=11)
    anchor_door((-0.95, -d2, zp), (0, -1), 1.0, h=2.23, steps=(bm, 9))
    anchor_spot((-2.95, -8.8), (0, 1))                          # at the forecourt loom
    anchor_spot((4.6, -3.2), (1, 0))                            # dye vats
    anchor_spot((4.6, 0.0), (1, 0))
    for zs in (zp + 0.45, zp + 1.8):
        add_box(bm, -1.0, -d2 - 0.08, zs, 0.75, 0.02, 0.07, mat_idx=14)
    _ws_glaze(bm, Vector((-2.5, -d2, zp + 1.6)), (1, 0, 0), (0, -1, 0), 0.94, 1.14, 13, 1)
    _ws_glaze(bm, Vector((1.9, -d2, zp + 1.6)), (1, 0, 0), (0, -1, 0), 1.54, 1.14, 13, 1)
    for (a, b, out), ends in zip(_ws_three_sides(w2, d2), _WS_THREE_SIDE_ENDS):
        add_half_timber_wall(bm, a, b, zp, z1, Vector(out), mat_timber=1, mat_glass=13, ends=ends)

    # Jetty joists, then the upper storey framed in St. Andrew's crosses on all sides
    for i in range(12):
        add_box(bm, -3.6 + i * 0.65, -d2 - 0.16, z1 - 0.11, 0.16, 0.32, 0.2, mat_idx=1)
    for i in range(15):
        add_box(bm, w2 + 0.16, -5.25 + i * 0.75, z1 - 0.11, 0.32, 0.16, 0.2, mat_idx=1)
    add_box(bm, 0, 0, (z1 + zt) * 0.5, Wu, Du, zt - z1, mat_idx=0)
    for a, b, out in _ws_four_sides(wu, du):
        _ws_andrew_wall(bm, a, b, z1, zt, Vector(out), mat_timber=1, mat_glass=13, ends=("post", "butt"))

    # Shingle roof; gable frames drawn here so the front one can carry a loft door and hoist
    rh, ov = 4.7, 0.4
    ridge = zt + rh
    add_gable_roof(bm, 0, 0, zt, Wu, Du, rh, overhang=ov, mat_roof=2, mat_plaster=0, mat_timber=1,
                   frame=False, loft_windows=0)
    z_edge = zt + rh * (ov / (wu + ov))

    def gable_half_width(z):
        return wu * (ridge - z) / (ridge - z_edge)

    zc = 9.5
    for sgn in (-1.0, 1.0):
        yg = sgn * (du + 0.05)
        P = lambda x, z: Vector((x, yg, z))
        add_timber_beam(bm, P(-wu - 0.14, zt + 0.09), P(wu + 0.14, zt + 0.09), width=0.18, depth=0.18, mat_idx=1)
        xc = gable_half_width(zc) - 0.15
        add_timber_beam(bm, P(-xc, zc), P(xc, zc), width=0.18, depth=0.18, mat_idx=1)
        add_timber_beam(bm, P(0, zc + 0.09), P(0, ridge - 0.35), width=0.18, depth=0.18, mat_idx=1)
        for sx in (-1.0, 1.0):
            add_timber_beam(bm, P(sx * 3.4, zt + 0.18), P(sx * 0.8, zc - 0.09), width=0.15, depth=0.15, mat_idx=1)
            add_timber_beam(bm, P(sx * 0.65, zt + 0.18), P(sx * 0.65, zc - 0.09), width=0.16, depth=0.16, mat_idx=1)
            add_timber_beam(bm, P(sx * xc * 0.8, zc + 0.09), P(sx * 0.12, zc + 1.2), width=0.13, depth=0.13, mat_idx=1)
    add_box(bm, 0, -du - 0.02, (zt + 0.18 + zc - 0.09) * 0.5, 1.1, 0.04, zc - zt - 0.27, mat_idx=13)   # loft door
    add_box(bm, 0, du + 0.02, (zt + 0.18 + zc - 0.09) * 0.5, 1.1, 0.04, zc - zt - 0.27, mat_idx=13)
    hz = zc + 0.45                                                                      # hoist beam
    add_timber_beam(bm, Vector((0, -du + 0.4, hz)), Vector((0, -du - 1.7, hz)), width=0.2, depth=0.2, mat_idx=1)
    add_timber_beam(bm, Vector((0, -du - 0.1, hz - 0.9)), Vector((0, -du - 0.9, hz - 0.08)), width=0.12, depth=0.12, mat_idx=1)
    _ws_cyl(bm, (-0.05, -du - 1.5, hz - 0.3), (0.05, -du - 1.5, hz - 0.3), 0.17, segs=10, mat=11)
    add_timber_beam(bm, Vector((0, -du - 1.5, hz - 0.1)), Vector((0, -du - 1.5, hz - 0.3)), width=0.04, depth=0.04, mat_idx=14)
    add_timber_beam(bm, Vector((0, -du - 1.67, hz - 0.3)), Vector((0, -du - 1.67, 8.4)), width=0.03, depth=0.03, mat_idx=12)
    add_box(bm, 0, -du - 1.67, 8.02, 0.62, 0.62, 0.72, mat_idx=12)                    # wool sack
    add_box(bm, 0, -du - 1.67, 8.43, 0.2, 0.2, 0.1, mat_idx=12)

    # Shuttle sign at the camera-facing front corner
    add_timber_beam(bm, Vector((wu + 0.05, -du - 0.1, 6.4)), Vector((wu + 1.05, -du - 0.1, 6.4)), width=0.05, depth=0.05, mat_idx=14)
    add_timber_beam(bm, Vector((wu + 0.05, -du - 0.1, 5.9)), Vector((wu + 0.8, -du - 0.1, 6.4)), width=0.04, depth=0.04, mat_idx=14)
    add_box(bm, wu + 0.65, -du - 0.1, 5.95, 0.75, 0.05, 0.6, mat_idx=11)
    add_box(bm, wu + 0.65, -du - 0.15, 5.95, 0.5, 0.05, 0.12, mat_idx=8)

    # Two fired dye vats on fieldstone hearths, with stirring paddles
    for vy, dye in ((-3.2, 4), (0.0, 3)):
        vx = 5.7
        add_cylinder(bm, vx, vy, 0.4, 1.0, 0.8, segs=12, mat_idx=9)
        add_box(bm, vx, vy - 1.0, 0.3, 0.6, 0.12, 0.45, mat_idx=10)
        for lx in (-0.15, 0.15):
            add_timber_beam(bm, Vector((vx + lx, vy - 1.5, 0.08)), Vector((vx + lx * 0.5, vy - 0.85, 0.22)), width=0.12, depth=0.12, mat_idx=15)
        _ws_tub(bm, vx, vy, 0.8, 0.85, 0.6, mat_wood=11, mat_fill=dye, mat_hoop=14, segs=14, fill=0.82)
        add_timber_beam(bm, Vector((vx + 0.15, vy, 1.0)), Vector((vx + 0.85, vy - 0.45, 2.3)), width=0.06, depth=0.06, mat_idx=11)

    # Cloth-drying rails on the +X flank with dyed broadcloth draped over them
    rx = 7.7
    for ry, cloth in ((-4.4, 6), (-1.6, 5), (1.2, 7), (4.0, 8)):
        for sy in (-1.2, 1.2):
            add_timber_beam(bm, Vector((rx, ry + sy, 0)), Vector((rx, ry + sy, 2.1)), width=0.12, depth=0.12, mat_idx=1)
        add_timber_beam(bm, Vector((rx, ry - 1.3, 2.05)), Vector((rx, ry + 1.3, 2.05)), width=0.1, depth=0.1, mat_idx=1)
        for sx in (-1.0, 1.0):
            _ws_face(bm, [(rx + sx * 0.06, ry - 1.05, 2.0), (rx + sx * 0.06, ry + 1.05, 2.0),
                          (rx + sx * 0.18, ry + 1.05, 0.6), (rx + sx * 0.18, ry - 1.05, 0.6)],
                     cloth, (rx - sx, ry, 1.3))

    # Treadle loom with a madder warp under a shingled lean-to in the forecourt
    lx0, lx1, ly0, ly1 = -4.3, -1.6, -9.0, -6.4
    for x in (lx0 + 0.1, lx1 - 0.1):
        add_timber_beam(bm, Vector((x, ly0 + 0.1, 0)), Vector((x, ly0 + 0.1, 2.2)), width=0.14, depth=0.14, mat_idx=1)
        add_timber_beam(bm, Vector((x, ly1 - 0.1, 0)), Vector((x, ly1 - 0.1, 2.8)), width=0.14, depth=0.14, mat_idx=1)
        add_timber_beam(bm, Vector((x, ly0, 2.2)), Vector((x, ly1, 2.8)), width=0.14, depth=0.14, mat_idx=1)
    _ws_prism(bm, [(lx0 - 0.15, ly0 - 0.15, 2.36), (lx1 + 0.15, ly0 - 0.15, 2.36),
                   (lx1 + 0.15, ly1 + 0.1, 2.96), (lx0 - 0.15, ly1 + 0.1, 2.96)], 0.07, 2)
    cx, cy = (lx0 + lx1) * 0.5, (ly0 + ly1) * 0.5
    for sx in (-0.65, 0.65):
        for sy in (-0.85, 0.85):
            add_timber_beam(bm, Vector((cx + sx, cy + sy, 0)), Vector((cx + sx, cy + sy, 1.5)), width=0.09, depth=0.09, mat_idx=11)
        add_timber_beam(bm, Vector((cx + sx, cy - 0.9, 1.45)), Vector((cx + sx, cy + 0.9, 1.45)), width=0.09, depth=0.09, mat_idx=11)
    for sy in (-0.85, 0.85):
        add_timber_beam(bm, Vector((cx - 0.7, cy + sy, 0.85)), Vector((cx + 0.7, cy + sy, 0.85)), width=0.11, depth=0.11, mat_idx=11)
    add_box(bm, cx, cy, 0.87, 1.1, 1.6, 0.02, mat_idx=6)                                # warp
    add_box(bm, cx, cy - 0.35, 0.89, 1.1, 0.5, 0.02, mat_idx=17)                       # woven cloth
    add_timber_beam(bm, Vector((cx - 0.7, cy, 1.25)), Vector((cx + 0.7, cy, 1.25)), width=0.06, depth=0.06, mat_idx=11)
    add_box(bm, cx, cy - 1.05, 0.45, 1.1, 0.32, 0.08, mat_idx=11)                       # bench
    for sx in (-0.45, 0.45):
        add_box(bm, cx + sx, cy - 1.05, 0.2, 0.08, 0.28, 0.4, mat_idx=11)

    # Handcart loaded with bolts of dyed cloth
    kx, ky = 2.0, -7.6
    add_box(bm, kx, ky, 0.75, 1.3, 2.0, 0.12, mat_idx=11)
    for sx in (-0.62, 0.62):
        add_box(bm, kx + sx, ky, 0.95, 0.06, 2.0, 0.3, mat_idx=11)
        _ws_cyl(bm, (kx + sx * 1.2, ky + 0.2, 0.45), (kx + sx * 1.2 + sx * 0.1, ky + 0.2, 0.45), 0.45, segs=12, mat=1)
        add_timber_beam(bm, Vector((kx + sx * 0.5, ky - 1.0, 0.72)), Vector((kx + sx * 0.45, ky - 1.55, 0.45)), width=0.07, depth=0.07, mat_idx=1)
    _ws_cyl(bm, (kx - 1.25, ky + 0.2, 0.45), (kx + 1.25, ky + 0.2, 0.45), 0.04, segs=6, mat=14)
    add_box(bm, kx, ky + 0.2, 0.6, 0.3, 0.2, 0.2, mat_idx=11)
    for k, m in enumerate((5, 6, 7, 8, 17)):
        _ws_cyl(bm, (kx - 0.55, ky - 0.8 + k * 0.38, 0.95), (kx + 0.55, ky - 0.8 + k * 0.38, 0.95), 0.15, segs=8, mat=m)
    for k, m in enumerate((8, 5, 17, 6)):
        _ws_cyl(bm, (kx - 0.5, ky - 0.61 + k * 0.38, 1.22), (kx + 0.5, ky - 0.61 + k * 0.38, 1.22), 0.14, segs=8, mat=m)

    # Firewood for the dye fires, wool sacks by the door
    add_prop_firewood_pile(bm, cx=5.8, cy=3.5, cz=0, w=1.6, d=1.0, h=1.2, mat_bark=15, mat_end=16)
    add_prop_flour_sacks(bm, [(0.45, -6.4, 0, 0), (1.05, -6.45, 0, 0)], mat_sack=12)

    # Weaving room downstairs (a loom at the big street window, one by the flank, the
    # tailor's bench), hearth and table at the back; beds upstairs.
    anchor_room(-3.75, -5.6, 3.75, 5.6, zp)
    anchor_room(-4.0, -5.85, 4.0, 5.85, z1)
    furnish("loom", 2.0, -4.75, (0, 1))
    furnish("loom", 2.9, -1.0, (-1, 0))
    furnish("workbench", -3.4, -1.5, (1, 0))
    furnish("hearth", -2.4, 4.95)
    furnish("table", 0.8, 2.6)
    furnish("chest", 2.9, 5.25)
    furnish("sacks", 3.35, 1.6, (-1, 0))
    anchor_ladder(-3.75, 2.2, (1, 0), 0, 1)
    fill_sleepers(1, 10, beds=2)

    _ws_finish(bm, mat_list, "Mesh_Weaver", "HouseWeaver", "house_weaver")

# Undershot wheel: axle along X at (MILL_WHEEL_X, 0, MILL_WHEEL_Z) in the mill's model space,
# the paddles dipping ~0.7 m into the race. Keep in sync with generate_city_plan.py
# (MILL_WHEEL_X, MILL_WHEEL_Y) and the runtime (mill-wheel.ts).
MILL_WHEEL_X, MILL_WHEEL_Z, MILL_WHEEL_R = 4.9, 1.7, 2.4


def build_watermill_wheel(mats):
    """Undershot paddle wheel, centred on its axle (along X), so the runtime can turn it."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["iron_wrought"], mats["timber_weathered"]]
    R, half, n = MILL_WHEEL_R, 0.55, 16
    add_timber_beam(bm, Vector((-1.15, 0, 0)), Vector((1.15, 0, 0)), width=0.32, depth=0.32, mat_idx=0)  # oak axle
    for sx in (-1.1, 1.1):
        add_timber_beam(bm, Vector((sx - 0.06, 0, 0)), Vector((sx + 0.06, 0, 0)), width=0.36, depth=0.36, mat_idx=1)  # iron bands
    for sx in (-half, half):
        ring = [Vector((sx, math.cos(math.tau * k / n) * R * 0.86, math.sin(math.tau * k / n) * R * 0.86)) for k in range(n)]
        for k in range(n):
            add_timber_beam(bm, ring[k], ring[(k + 1) % n], width=0.14, depth=0.2, mat_idx=0)   # rim
        for k in range(0, n, 2):
            add_timber_beam(bm, Vector((sx, 0, 0)), ring[k], width=0.12, depth=0.12, mat_idx=0)  # spokes
        add_timber_beam(bm, Vector((sx - 0.11, 0, 0)), Vector((sx + 0.11, 0, 0)), width=0.6, depth=0.6, mat_idx=0)  # hub
    for k in range(n):
        a = math.tau * (k + 0.5) / n
        c, s = math.cos(a), math.sin(a)
        # Paddle board: radial, from inside the rim to past it, across the wheel's width.
        # (a radial beam: add_timber_beam puts its width along X here, its depth tangential)
        add_timber_beam(bm, Vector((0, c * R * 0.62, s * R * 0.62)), Vector((0, c * R, s * R)),
                        width=2 * half + 0.24, depth=0.07, mat_idx=2)
    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_WatermillWheel")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("WatermillWheel", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "watermill_wheel")


# Timber trestle footbridge: deck along X, centred. Keep in sync with generate_city_plan.py
# (BRIDGE_LEN, BRIDGE_W, BRIDGE_DECK_END, BRIDGE_DECK_MID) and simulation.ts (deck height).
BRIDGE_LEN, BRIDGE_W, BRIDGE_DECK_END, BRIDGE_DECK_MID = 18.0, 2.2, 0.15, 1.2


def _bridge_deck(s):
    """Walking surface height (m) at s along the deck (-L/2..L/2): a shallow parabolic hump."""
    u = 2.0 * s / BRIDGE_LEN
    return BRIDGE_DECK_END + (BRIDGE_DECK_MID - BRIDGE_DECK_END) * (1.0 - u * u)


def build_footbridge(mats):
    """Footbridge over the Bystrzyca: plank deck on two stringers, three trestle bents
    standing in the water, post-and-rail handrails, fieldstone abutments."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["timber_weathered"], mats["stone_limestone"]]
    L, W, half = BRIDGE_LEN, BRIDGE_W, BRIDGE_LEN * 0.5
    rng = random.Random(1392)
    # Deck planks across the span, each at the walking height of its middle.
    s = -half + 0.15
    while s < half - 0.1:
        pw = 0.28
        z = _bridge_deck(s)
        jag = rng.uniform(-0.06, 0.06)
        add_box(bm, s, jag, z - 0.045, pw - 0.03, W + rng.uniform(-0.04, 0.12), 0.09, mat_idx=1)
        s += pw
    # Stringers and the handrails follow the hump in short straight pieces.
    pts = [-half + 0.1 + k * (L - 0.2) / 10 for k in range(11)]
    for y in (-0.75, 0.75):
        for a, b in zip(pts, pts[1:]):
            add_timber_beam(bm, Vector((a, y, _bridge_deck(a) - 0.22)), Vector((b, y, _bridge_deck(b) - 0.22)),
                            width=0.2, depth=0.26, mat_idx=0)
    rail_s = [-half + 0.35 + k * (L - 0.7) / 9 for k in range(10)]
    for y in (-(W * 0.5 - 0.05), W * 0.5 - 0.05):
        for a in rail_s:
            z = _bridge_deck(a)
            add_timber_beam(bm, Vector((a, y, z - 0.35)), Vector((a, y, z + 1.02)), width=0.12, depth=0.12, mat_idx=0)
        for a, b in zip(rail_s, rail_s[1:]):
            for h, wd in ((1.0, 0.11), (0.5, 0.07)):
                add_timber_beam(bm, Vector((a, y, _bridge_deck(a) + h)), Vector((b, y, _bridge_deck(b) + h)),
                                width=wd, depth=wd, mat_idx=2)
        # Raking braces from the outer posts down to the abutments.
        for sgn in (-1, 1):
            a = sgn * rail_s[-1]
            add_timber_beam(bm, Vector((a, y, _bridge_deck(a) + 0.95)), Vector((a + sgn * 0.6, y, 0.05)),
                            width=0.1, depth=0.1, mat_idx=0)
    # Trestle bents in the water: two raked posts, cap beam, cross brace.
    for b in (-3.4, 0.0, 3.4):
        top = _bridge_deck(b) - 0.36
        for y in (-1.0, 1.0):
            add_timber_beam(bm, Vector((b, y * 1.15, -1.4)), Vector((b, y * 0.85, top)), width=0.22, depth=0.22, mat_idx=0)
        add_timber_beam(bm, Vector((b, -1.25, top + 0.05)), Vector((b, 1.25, top + 0.05)), width=0.24, depth=0.22, mat_idx=0)
        add_timber_beam(bm, Vector((b, -1.1, -0.4)), Vector((b, 0.9, top - 0.15)), width=0.12, depth=0.12, mat_idx=2)
        add_timber_beam(bm, Vector((b, 1.1, -0.4)), Vector((b, -0.9, top - 0.15)), width=0.12, depth=0.12, mat_idx=2)
    # Abutments: a log sill on a fieldstone pad at each end, the bank built up to it.
    for sgn in (-1, 1):
        x = sgn * (half - 0.6)
        add_box(bm, x, 0.0, -0.05, 1.6, W + 1.0, 0.3, mat_idx=3)
        add_box(bm, x - sgn * 1.1, 0.0, -0.1, 1.0, W + 0.6, 0.24, mat_idx=3)
        add_timber_beam(bm, Vector((x, -W * 0.5 - 0.2, 0.08)), Vector((x, W * 0.5 + 0.2, 0.08)), width=0.3, depth=0.3, mat_idx=0)
        for y in (-1, 1):
            for k in range(3):
                add_box(bm, x + rng.uniform(-0.6, 0.6), y * (W * 0.5 + 0.55 + rng.uniform(0, 0.3)), 0.05,
                        rng.uniform(0.4, 0.7), rng.uniform(0.4, 0.6), rng.uniform(0.25, 0.45), mat_idx=3)
    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_Footbridge")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("Footbridge", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "footbridge")


def build_watermill(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"],  # 0
        mats["timber_dark"],      # 1
        mats["roof_shingle"],     # 2
        mats["water_clean"],      # 3
        mats["flour_sack_cloth"],       # 4
        mats["timber_plank"],     # 5
        mats["iron_wrought"],     # 6
        mats["plaster_cream"],    # 7
        mats["soot_black"]        # 8
    ]

    W, D = 7.0, 9.2
    w2, d2 = W * 0.5, D * 0.5

    # 1. Heavy Stone Ashlar River Foundation (Z: 0 to 4.2m)
    add_box(bm, 0, 0, 2.1, W, D, 4.2, mat_idx=0)
    # 2. Upper Half-Timber Millhouse (Z: 4.2 to 7.8m)
    add_box(bm, 0, 0, 6.0, W + 0.3, D + 0.3, 3.6, mat_idx=7)
    for cx in [-w2 - 0.15, w2 + 0.15]:
        for cy in [-d2 - 0.15, d2 + 0.15]:
            add_timber_beam(bm, Vector((cx, cy, 4.2)), Vector((cx, cy, 7.8)), width=0.22, depth=0.22, mat_idx=1)
    # 3. High-Pitched Shingle Roof
    add_pantile_roof(bm, 0, 0, 7.8, W + 0.3, D + 0.3, 4.5, overhang=0.45, courses=8, mat_tile=2, mat_trim=1, mat_plaster=7)
    # Stone Chimney
    add_ashlar_chimney(bm, 1.8, 2.2, 7.8, w=1.0, d=1.0, h=5.5, mat_stone=0, mat_soot=8)

    # -------------------------------------------------------------
    # MILL RACE ALONG THE +X FLANK. The undershot wheel is its own model
    # (watermill_wheel, turned at runtime about its axle at (MILL_WHEEL_X, 0, MILL_WHEEL_Z));
    # here: the plank-lined race it turns in, the axle bearings and the sluice upstream (-Y).
    # The race water itself is drawn by the runtime (plan river.mills[].race).
    # -------------------------------------------------------------
    rx, rw = MILL_WHEEL_X, 1.8
    for sx in (-1, 1):
        x = rx + sx * (rw * 0.5 + 0.06)
        add_box(bm, x, 0.0, 0.05, 0.12, 13.0, 0.5, mat_idx=5)                 # lining boards
        for y in range(-6, 7, 2):
            add_timber_beam(bm, Vector((x + sx * 0.1, y, -0.4)), Vector((x + sx * 0.1, y, 0.45)),
                            width=0.16, depth=0.16, mat_idx=1)                    # stakes
        # bearing post and cheek under each end of the axle
        bx = rx + sx * (rw * 0.5 + 0.28)
        add_box(bm, bx, 0.0, MILL_WHEEL_Z * 0.5 - 0.1, 0.34, 0.5, MILL_WHEEL_Z - 0.2, mat_idx=1)
        add_box(bm, bx, 0.0, MILL_WHEEL_Z - 0.18, 0.4, 0.7, 0.16, mat_idx=6)
        add_timber_beam(bm, Vector((bx, -1.2, 0.0)), Vector((bx, -0.2, MILL_WHEEL_Z - 0.3)), width=0.14, depth=0.14, mat_idx=1)
        add_timber_beam(bm, Vector((bx, 1.2, 0.0)), Vector((bx, 0.2, MILL_WHEEL_Z - 0.3)), width=0.14, depth=0.14, mat_idx=1)
    # Sluice gate upstream: two posts, a head beam, the half-raised gate board on its rack.
    sy = -5.6
    for sx in (-1, 1):
        add_timber_beam(bm, Vector((rx + sx * 1.0, sy, -0.3)), Vector((rx + sx * 1.0, sy, 2.0)), width=0.2, depth=0.2, mat_idx=1)
    add_timber_beam(bm, Vector((rx - 1.15, sy, 2.0)), Vector((rx + 1.15, sy, 2.0)), width=0.22, depth=0.22, mat_idx=1)
    add_box(bm, rx, sy, 0.75, rw - 0.05, 0.08, 0.7, mat_idx=5)
    add_timber_beam(bm, Vector((rx, sy, 1.1)), Vector((rx, sy, 2.6)), width=0.1, depth=0.1, mat_idx=1)
    # A plank walk over the race to the house, by the sluice.
    add_box(bm, rx, sy + 0.9, 0.42, rw + 0.9, 0.9, 0.08, mat_idx=5)

    # -------------------------------------------------------------
    # TIMBER LOADING DOCK / PIER WITH FLOUR SACKS (+X flank)
    # -------------------------------------------------------------
    dock_x = 0.0
    dock_y = -d2 - 2.8
    dock_w, dock_d, dock_h = 4.2, 6.5, 1.8
    # Dock deck
    add_box(bm, dock_x, dock_y, dock_h, dock_w, dock_d, 0.16, mat_idx=5)
    # Pilings
    for px in [dock_x - dock_w * 0.4, dock_x, dock_x + dock_w * 0.4]:
        for py in [dock_y - dock_d * 0.4, dock_y, dock_y + dock_d * 0.4]:
            add_timber_beam(bm, Vector((px, py, 0)), Vector((px, py, dock_h)), width=0.22, depth=0.22, mat_idx=1)
    # Stacked flour sacks on dock
    for i in range(6):
        add_box(bm, dock_x - 0.8 + (i % 3) * 0.7, dock_y + (i // 3) * 0.7, dock_h + 0.35, 0.65, 0.52, 0.65, mat_idx=4)
    # Barrels on dock
    add_barrel(bm, dock_x + 1.2, dock_y - 1.2, dock_h + 0.55, radius=0.42, height=1.05, mat_wood=5, mat_iron=6)
    add_barrel(bm, dock_x + 1.2, dock_y + 0.2, dock_h + 0.55, radius=0.42, height=1.05, mat_wood=5, mat_iron=6)
    # No ground door (the mill room sits on a 4.2 m race foundation): millers work outside
    anchor_spot((3.2, -6.4), (-1, 0))                           # loading dock
    anchor_spot((-3.2, -6.4), (1, 0))
    anchor_spot((3.4, -5.3), (1, 0.4))                          # at the sluice, watching the wheel

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_Watermill")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("Watermill", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "watermill")

# ==============================================================================
# 6. UPGRADED WEAVER'S WORKSHOP (weaver_workshop/front.jpg)
# ==============================================================================

def build_windmill(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_weathered"], mats["timber_plank"],
        mats["roof_shingle"], mats["plaster_white"], mats["stone_limestone"]
    ]

    # Central oak post (Kozioł) and cross trestle with pad footings
    add_box(bm, 0, 0, 0.3, 7.0, 7.0, 0.6, mat_idx=5) # stone base pads
    add_box(bm, 0, 0, 2.0, 0.6, 0.6, 4.0, mat_idx=0) # central oak post
    for cx, cy in [(-2.0, -2.0), (2.0, -2.0), (-2.0, 2.0), (2.0, 2.0)]:
        add_box(bm, cx * 0.5, cy * 0.5, 1.8, 0.3, 0.3, 2.8, mat_idx=0) # diagonal struts

    # Rotating timber body: 6.5m wide x 6.5m deep x 9.0m high (base at z=3.8)
    add_box(bm, 0, 0, 8.3, 6.5, 6.5, 9.0, mat_idx=1)
    # Gabled shingle roof
    add_sloped_roof(bm, 0, 0, 12.8, 6.5, 6.5, 3.8, overhang=0.4, mat_idx=3)

    # 4-BLADE CANVAS SAILS (-Y front facade): 16m total tip-to-tip span
    hub_z = 11.5
    hub_y = -3.4
    add_box(bm, 0, hub_y, hub_z, 0.4, 0.6, 0.4, mat_idx=0) # axle hub
    # 4 sail arms and lattice frames
    sail_len = 7.5
    # Vertical arm
    add_box(bm, 0, hub_y - 0.1, hub_z, 0.2, 0.1, sail_len * 2, mat_idx=0)
    add_box(bm, 0.5, hub_y - 0.15, hub_z + sail_len * 0.5, 0.8, 0.05, sail_len * 0.85, mat_idx=4)
    add_box(bm, -0.5, hub_y - 0.15, hub_z - sail_len * 0.5, 0.8, 0.05, sail_len * 0.85, mat_idx=4)
    # Horizontal arm
    add_box(bm, 0, hub_y - 0.1, hub_z, sail_len * 2, 0.1, 0.2, mat_idx=0)
    add_box(bm, sail_len * 0.5, hub_y - 0.15, hub_z - 0.5, sail_len * 0.85, 0.05, 0.8, mat_idx=4)
    add_box(bm, -sail_len * 0.5, hub_y - 0.15, hub_z + 0.5, sail_len * 0.85, 0.05, 0.8, mat_idx=4)

    # Massive diagonal tail-pole (Dyszel) reaching to ground (+Y rear)
    add_box(bm, 0, 5.5, 3.0, 0.3, 6.5, 0.3, mat_idx=0)
    # Rear access ladder
    add_box(bm, 0, 3.8, 2.2, 1.2, 0.2, 4.4, mat_idx=2)
    anchor_spot((0.0, 4.8), (0, -1))                            # foot of the ladder
    anchor_spot((-4.4, 0.0), (1, 0))
    anchor_spot((4.4, -1.0), (-1, 0))

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_Windmill")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("Windmill", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "windmill")

# -------------------------------------------------------------
# 20. Stepped Limestone Quarry & Stonemasons' Yard
# -------------------------------------------------------------
def build_stone_quarry(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["stone_limestone"], mats["timber_dark"], mats["timber_plank"],
        mats["iron_wrought"]
    ]

    # Stepped quarry pit excavation (3 terraced rock ledges)
    add_box(bm, 0, 0, -2.0, 20.0, 20.0, 4.0, mat_idx=0) # lower pit floor
    add_box(bm, -6.0, 0, 0.5, 6.0, 18.0, 2.0, mat_idx=0) # step 1
    add_box(bm, 0, 6.0, 1.5, 18.0, 6.0, 2.0, mat_idx=0) # step 2

    # Timber A-Frame Jib Crane Derrick (7m high)
    add_box(bm, 2.0, -2.0, 1.8, 0.3, 0.3, 3.6, mat_idx=1) # vertical mast
    add_box(bm, 3.5, -0.5, 3.2, 3.5, 0.25, 0.25, mat_idx=1) # boom arm
    add_box(bm, 0.8, -3.2, 0.6, 1.4, 1.4, 1.0, mat_idx=0) # stone counterweight box
    add_box(bm, 5.0, 1.0, 1.2, 1.0, 1.0, 0.8, mat_idx=0) # suspended stone block

    # Masons' outdoor timber work trestles
    add_box(bm, -3.0, -4.5, 0.5, 1.0, 2.4, 0.8, mat_idx=2)
    anchor_spot((-3.0, -6.2), (0, 1))                           # at the trestle
    anchor_spot((0.6, -5.0), (0, 1))                            # by the counterweight
    anchor_spot((5.0, -0.6), (0, 1))                            # under the hanging block
    anchor_spot((-1.6, -2.0), (1, 0))
    # Rows of dressed limestone ashlar blocks
    for bx in [-2.0, -0.5, 1.0]:
        for by in [-4.5, -3.0]:
            add_box(bm, bx, by, 0.4, 0.9, 0.9, 0.7, mat_idx=0)

    # Rock rubble talus mounds
    add_box(bm, 6.0, 5.0, 1.0, 3.0, 3.0, 1.4, mat_idx=0)

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_StoneQuarry")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("StoneQuarry", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "stone_quarry")


# -------------------------------------------------------------
# 20b. The big limestone quarry outside the walls (quarry & ironworks plan, M2/M3).
# A knoll cut into three benches round a pit that opens toward the default camera (+X, -Y
# in Blender = the viewer's side). The terrain is a polar height field about the pit
# centre QF_C: each cliff k rises 4 m at radius QF_R[k] over an angular span with tapered
# ends; cliffs end at different sides, so each bench is reached by a ramp along its arc
# (bench 1 from the floor on the +angle side, bench 2 from bench 1 on the -angle side).
# Beyond QF_TOP the knoll's grassy back falls to the ground at QF_FOOT. The walkable surface
# goes to the anchors (anchor_ground); the nav grid blocks the cliffs from it.
# -------------------------------------------------------------
QF_C = (-4.0, 4.0)                 # pit centre, model space (Blender x, y)
QF_AXIS = math.radians(135.0)      # toward the knoll (Blender: -x, +y = north-west in the world)
QF_RISE = 4.0                      # height of each cliff
QF_R = (14.0, 21.0, 28.0)          # cliff foot radii
QF_BATTER = 0.6                    # cliff foot -> lip (a near-vertical face, 81 deg)
QF_TOP_W, QF_BACK = 4.0, 14.0      # plateau past the top cliff; the knoll's back reaches the ground after
# Per cliff: angular extent relative to QF_AXIS (deg): full height between in0 and in1,
# fading to nothing at out0 / out1.
QF_SPAN = (
    (-125.0, -100.0, 60.0, 95.0),   # floor -> bench 1 (the ramp up to bench 1 is at +60..+95)
    (-95.0, -60.0, 100.0, 125.0),   # bench 1 -> bench 2 (its ramp from bench 1 at -95..-60)
    (-115.0, -90.0, 90.0, 115.0),   # bench 2 -> top
)


def _qf_smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def qf_radius(k, a):
    """Foot radius of cliff k at angle a (deg, relative to QF_AXIS): jogs and bays, so the
    faces read as worked rock rather than a turned bowl. Same phase for every cliff, so the
    benches keep their width."""
    t = math.radians(a)
    return QF_R[k] + 0.8 * math.sin(t * 3.0 + 0.4) + 0.45 * math.sin(t * 7.3 + 1.1) + 0.3 * math.sin(t * 17.0 + 2.0 + k)


def _qf_polar(x, y):
    dx, dy = x - QF_C[0], y - QF_C[1]
    a = math.degrees(math.atan2(dy, dx) - QF_AXIS)
    return math.hypot(dx, dy), (a + 180.0) % 360.0 - 180.0


def _qf_xy(r, a):
    t = QF_AXIS + math.radians(a)
    return QF_C[0] + r * math.cos(t), QF_C[1] + r * math.sin(t)


def quarry_height(x, y):
    """Surface height of the quarry terrain at Blender (x, y) (0 = the plain ground)."""
    r, a = _qf_polar(x, y)
    hgt = 0.0
    for k, (o0, i0, i1, o1) in enumerate(QF_SPAN):
        span = min(_qf_smooth((a - o0) / (i0 - o0)), _qf_smooth((o1 - a) / (o1 - i1)))
        hgt += QF_RISE * span * _qf_smooth((r - qf_radius(k, a)) / QF_BATTER)
    top = qf_radius(2, a) + QF_TOP_W
    if r > top:
        hgt *= 1.0 - _qf_smooth((r - top) / QF_BACK) ** 0.8
    return hgt


# Treadwheel cranes on the bench lips: (bench level 1|2, angle rel. QF_AXIS). Each stands
# 2.2 m behind the lip of the cliff below it, its jib reaching QF_JIB out over the level
# below; the wheel (crane_wheel.glb, turned at runtime) stands beside the frame.
QF_CRANES = ((1, 15.0), (1, -48.0), (2, 35.0))
QF_JIB = 4.6
QF_WHEEL_R, QF_WHEEL_W = 1.6, 1.2
QF_WHEEL_AT = (1.4, 2.3, 1.75)     # wheel axle: out from the frame foot, along the bench, up


def _qf_frame(r, a):
    """Crane foot at (r, a): position, outward unit (away from the pit centre) and tangent."""
    t = QF_AXIS + math.radians(a)
    u = Vector((math.cos(t), math.sin(t), 0.0))
    return Vector((*_qf_xy(r, a), 0.0)), u, Vector((-u.y, u.x, 0.0))


def _qf_crane(bm, level, a, TIMBER, PLANK):
    rb = qf_radius(level - 1, a) + 2.2
    o, u, tv = _qf_frame(rb, a)
    h = quarry_height(o.x, o.y)
    P = lambda du, dt, z: o + u * du + tv * dt + Vector((0.0, 0.0, h + z))
    beam = lambda p, q, w=0.24: add_timber_beam(bm, p, q, width=w, depth=w, mat_idx=TIMBER)
    for dt in (-1.1, 1.1):                               # sills, cross pieces
        beam(P(-0.5, dt, 0.13), P(3.3, dt, 0.13), 0.26)
    for du in (-0.4, 3.2):
        beam(P(du, -1.25, 0.3), P(du, 1.25, 0.3), 0.22)
    apex = P(0.25, 0.0, 6.0)
    for dt in (-1.1, 1.1):                               # A-frame legs and backstays
        beam(P(0.4, dt, 0.25), apex)
        beam(P(3.0, dt * 0.85, 0.25), apex, 0.2)
    beam(P(0.35, -0.95, 2.6), P(0.35, 0.95, 2.6), 0.18)  # collar
    tip = P(-QF_JIB, 0.0, 6.8)
    beam(P(0.0, 0.0, 0.8), tip, 0.28)                    # jib
    beam(apex, tip, 0.09)                                # stay rope (timber-coloured)
    wu, wt, wz = QF_WHEEL_AT
    for dt in (wt - QF_WHEEL_W * 0.5 - 0.25, wt + QF_WHEEL_W * 0.5 + 0.25):   # wheel trestles
        for du in (wu - 0.9, wu + 0.9):
            beam(P(du, dt, 0.1), P(wu, dt, wz + 0.15), 0.18)
        beam(P(wu - 1.0, dt, 0.13), P(wu + 1.0, dt, 0.13), 0.2)
    add_box(bm, *(P(wu, wt, 0.06)), QF_WHEEL_W + 0.5, QF_WHEEL_W + 0.5, 0.12, mat_idx=PLANK)  # tread board under the wheel
    below = o + u * (-QF_JIB)
    anchor_machine("crane", axle=tuple(P(wu, wt, wz)), axis=(tv.x, tv.y, 0.0), r=QF_WHEEL_R,
                   tip=tuple(tip), lo=round(quarry_height(below.x, below.y), 3), hi=round(h + 1.2, 3))
    # The walker treads inside the wheel (on its rim bottom), facing out of the pit.
    anchor_spot(tuple(P(wu, wt, wz - QF_WHEEL_R)), (u.x, u.y), tag="tread")


def build_quarry_face(mats):
    clear_scene()
    rock = create_mat("QuarryRock", (0.46, 0.45, 0.41), roughness=0.9)
    turf = create_mat("QuarryTurf", (0.17, 0.22, 0.09), roughness=0.95)
    mat_list = [rock, turf, mats["stone_limestone"], mats["timber_dark"], mats["timber_plank"]]
    ROCK, TURF, ASHLAR, TIMBER, PLANK = 0, 1, 2, 3, 4
    bm = bmesh.new()

    # Polar grid whose rows follow the (jogging) cliffs: foot, lip, bench, then the top and
    # the knoll's back. Angles every 3 deg.
    def rows(a):
        out = [qf_radius(0, a) - 1.0]
        for k in range(3):
            R = qf_radius(k, a)
            out += [R - 0.01, R + QF_BATTER, R + 2.2] + ([R + 4.4] if k < 2 else [])
        top = qf_radius(2, a) + QF_TOP_W
        out += [top, top + 2.5, top + 5.5, top + 9.0, top + QF_BACK]
        return out
    a_lo = min(s[0] for s in QF_SPAN)
    a_hi = max(s[3] for s in QF_SPAN)
    n_a = int((a_hi - a_lo) / 3.0)
    angs = [a_lo + (a_hi - a_lo) * j / n_a for j in range(n_a + 1)]
    cols = []
    for a in angs:
        col = []
        for r in rows(a):
            x, y = _qf_xy(r, a)
            col.append(bm.verts.new(Vector((x, y, quarry_height(x, y)))))
        cols.append(col)
    n_r = len(cols[0])
    top_row = n_r - 5
    for j in range(n_a):
        for i in range(n_r - 1):
            q = [cols[j][i], cols[j][i + 1], cols[j + 1][i + 1], cols[j + 1][i]]
            if max(v.co.z for v in q) < 0.02:
                continue                          # plain ground: the ground plane shows
            f = bm.faces.new(q)                   # radial x tangential = +z: faces up / inward
            f.material_index = TURF if i >= top_row else ROCK
    anchor_ground(bm, [rock.name, turf.name])

    # Hewers at the faces (on the level below each cliff, facing it): floor, bench 1, bench 2.
    for k, das in enumerate(((-25.0, 0.0, 40.0), (-25.0, 45.0, 75.0), (-40.0, -5.0, 70.0))):
        for da in das:
            x, y = _qf_xy(qf_radius(k, da) - 1.4, da)
            t = QF_AXIS + math.radians(da)
            anchor_spot((x, y, quarry_height(x, y)), (math.cos(t), math.sin(t)))
    for level, a in QF_CRANES:
        _qf_crane(bm, level, a, TIMBER, PLANK)

    # Rough blocks waiting for the cranes and the barrows: on the floor and on bench 1,
    # with the barrow men's spots beside them.
    rng = random.Random(1392_31)
    for (r, a, s) in ((8.0, 10.0, 1.1), (9.5, -20.0, 0.9), (6.0, 35.0, 1.0), (10.5, 55.0, 0.8),
                      (qf_radius(0, 18.0) + 4.4, 18.0, 0.9)):
        x, y = _qf_xy(r, a)
        z = quarry_height(x, y)
        add_box(bm, x, y, z + s * 0.4, s * 1.6, s, s * 0.8, mat_idx=ASHLAR)
    for (r, a) in ((7.0, 3.0), (8.0, -28.0), (qf_radius(0, 25.0) + 3.6, 25.0), (qf_radius(1, 20.0) + 3.4, 20.0)):
        x, y = _qf_xy(r, a)
        t = QF_AXIS + math.radians(a)
        f = Vector((-math.cos(t), -math.sin(t), 0.0))
        anchor_spot((x, y, quarry_height(x, y)), (f.x, f.y), tag="load")
        bx, by = x - f.y * 1.1, y + f.x * 1.1                 # his barrow beside him, wheel out
        _iw_barrow(bm, bx, by, (f.x, f.y), TIMBER, PLANK, TIMBER, load=ASHLAR, z=quarry_height(bx, by))
    # Talus at the cliff feet: low spalls (below the knee, they don't block the way), and a
    # few big half-split blocks where nobody works.
    for k in range(3):
        o0, i0, i1, o1 = QF_SPAN[k]
        for _ in range(26):
            a = rng.uniform(i0, i1)
            x, y = _qf_xy(qf_radius(k, a) - rng.uniform(0.3, 1.0), a)
            z = quarry_height(x, y)
            w = rng.uniform(0.3, 0.7)
            add_box(bm, x, y, z + w * 0.25, w, w * rng.uniform(0.6, 1.0), w * 0.5, mat_idx=ROCK)
    for a, k in ((-70.0, 0), (60.0, 0), (-75.0, 1), (85.0, 2), (-60.0, 2)):
        x, y = _qf_xy(qf_radius(k, a) - 1.2, a)
        z = quarry_height(x, y)
        add_box(bm, x, y, z + 0.6, 1.8, 1.2, 1.2, mat_idx=ROCK)
    _ws_finish(bm, mat_list, "Mesh_QuarryFace", "QuarryFace", "quarry_face")


def build_crane_wheel(mats):
    """Treadwheel of the quarry cranes: axle along X, centred on the origin (turned at runtime)."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"]]
    R, W, n = QF_WHEEL_R, QF_WHEEL_W, 20
    for side in (-W * 0.5, W * 0.5):                      # two rims of straight felloes
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p = lambda a, rr=R + 0.08: Vector((side, rr * math.cos(a), rr * math.sin(a)))
            add_timber_beam(bm, p(a0), p(a1), width=0.14, depth=0.16, mat_idx=0)
        for i in range(8):                                # spokes
            a = 2 * math.pi * i / 8 + 0.2
            add_timber_beam(bm, Vector((side, 0.0, 0.0)), Vector((side, R * math.cos(a), R * math.sin(a))),
                            width=0.11, depth=0.11, mat_idx=0)
    for i in range(n * 2):                                # treads across the rims
        a = 2 * math.pi * i / (n * 2)
        add_timber_beam(bm, Vector((-W * 0.5 - 0.05, R * math.cos(a), R * math.sin(a))),
                        Vector((W * 0.5 + 0.05, R * math.cos(a), R * math.sin(a))), width=0.06, depth=0.2, mat_idx=1)
    _ws_cyl(bm, (-W * 0.5 - 0.4, 0.0, 0.0), (W * 0.5 + 0.4, 0.0, 0.0), 0.12, segs=8, mat=0)   # axle
    _ws_finish(bm, mat_list, "Mesh_CraneWheel", "CraneWheel", "crane_wheel")


def build_crane_rope(mats):
    """1 m of hoisting rope hanging from the origin (scaled to length at runtime)."""
    clear_scene()
    bm = bmesh.new()
    add_box(bm, 0.0, 0.0, -0.5, 0.05, 0.05, 1.0, mat_idx=0)
    _ws_finish(bm, [create_mat("Rope", (0.42, 0.34, 0.22), roughness=0.95)], "Mesh_CraneRope", "CraneRope", "crane_rope")


def build_crane_block(mats):
    """Hook, sling and a rough ashlar block hanging from the hook at the origin."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["iron_wrought"], create_mat("Rope", (0.42, 0.34, 0.22), roughness=0.95), mats["stone_limestone"]]
    add_box(bm, 0.0, 0.0, -0.12, 0.12, 0.12, 0.24, mat_idx=0)       # hook
    add_box(bm, 0.0, 0.0, -0.26, 0.3, 0.08, 0.06, mat_idx=0)
    for sx in (-0.55, 0.55):                                           # sling to the block's ends
        add_timber_beam(bm, Vector((0.0, 0.0, -0.28)), Vector((sx, 0.0, -0.95)), width=0.04, depth=0.04, mat_idx=1)
    add_box(bm, 0.0, 0.0, -1.35, 1.4, 0.85, 0.8, mat_idx=2)
    _ws_finish(bm, mat_list, "Mesh_CraneBlock", "CraneBlock", "crane_block")


def _ox(bm, x, y, face, HIDE, HORN):
    """A draught ox standing at (x, y) looking along `face` (Blender unit xy)."""
    f = Vector((face[0], face[1], 0.0)).normalized()
    s = Vector((-f.y, f.x, 0.0))
    o = Vector((x, y, 0.0))
    body = o + Vector((0.0, 0.0, 1.05))
    add_timber_beam(bm, body - f * 1.0, body + f * 0.9, width=0.75, depth=0.85, mat_idx=HIDE)
    head = body + f * 1.25 + Vector((0.0, 0.0, 0.05))
    add_timber_beam(bm, body + f * 0.8, head, width=0.35, depth=0.45, mat_idx=HIDE)
    add_timber_beam(bm, head - f * 0.05, head + f * 0.45 - Vector((0.0, 0.0, 0.2)), width=0.3, depth=0.35, mat_idx=HIDE)
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, head + s * 0.12 + Vector((0.0, 0.0, 0.15)), head + s * (0.45 * sx / abs(sx)) * sx + Vector((0.0, 0.0, 0.32)),
                        width=0.06, depth=0.06, mat_idx=HORN)
        for fa in (-0.75, 0.7):
            p = o + f * fa + s * 0.24 * sx
            add_timber_beam(bm, p + Vector((0.0, 0.0, 0.75)), p, width=0.15, depth=0.15, mat_idx=HIDE)


def _ox_cart(bm, x, y, face, load, mats_idx):
    """Two-ox block cart at (x, y) (cart centre), oxen ahead along `face`; load = blocks on it."""
    TIMBER, PLANK, IRON, ASHLAR, HIDE, HORN = mats_idx
    f = Vector((face[0], face[1], 0.0)).normalized()
    s = Vector((-f.y, f.x, 0.0))
    o = Vector((x, y, 0.0))
    bed = o + Vector((0.0, 0.0, 0.95))
    add_timber_beam(bm, bed - f * 1.6, bed + f * 1.6, width=1.6, depth=0.14, mat_idx=PLANK)
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, bed + s * 0.85 * sx - f * 1.6 + Vector((0, 0, 0.2)), bed + s * 0.85 * sx + f * 1.6 + Vector((0, 0, 0.2)),
                        width=0.08, depth=0.3, mat_idx=PLANK)
        c = o + s * 1.0 * sx + Vector((0.0, 0.0, 0.62))
        _ws_cyl(bm, c - s * 0.07, c + s * 0.07, 0.62, segs=14, mat=TIMBER)
    add_timber_beam(bm, bed + f * 1.6, bed + f * 3.6 - Vector((0.0, 0.0, 0.1)), width=0.14, depth=0.14, mat_idx=TIMBER)  # pole
    add_timber_beam(bm, bed + f * 3.5 - s * 0.9 + Vector((0, 0, 0.35)), bed + f * 3.5 + s * 0.9 + Vector((0, 0, 0.35)),
                    width=0.14, depth=0.14, mat_idx=TIMBER)                                                           # yoke
    for sx in (-1.0, 1.0):
        oxp = o + f * 4.2 + s * 0.55 * sx
        _ox(bm, oxp.x, oxp.y, face, HIDE, HORN)
    for k in range(load):
        p = bed + f * (-0.9 + 1.0 * k) + Vector((0.0, 0.0, 0.47))
        add_box(bm, p.x, p.y, p.z, 0.85, 1.3, 0.8, mat_idx=ASHLAR)


def build_quarry_yard(mats):
    """Stone yard beside the pit: dressed-block stacks, rubble heaps, timber, sacks, crates and
    two ox carts (one loaded) on the track. ~26 x 30 m, centred on the origin."""
    clear_scene()
    bm = bmesh.new()
    hide = create_mat("OxHide", (0.42, 0.27, 0.15), roughness=0.9)
    horn = create_mat("OxHorn", (0.80, 0.74, 0.60), roughness=0.6)
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["iron_wrought"], mats["stone_limestone"],
                hide, horn, mats["flour_sack_cloth"], create_mat("QuarryRock", (0.46, 0.45, 0.41), roughness=0.9)]
    TIMBER, PLANK, IRON, ASHLAR, HIDE, HORN, SACK, ROCK = range(8)
    rng = random.Random(1392_33)
    # Dressed-block stacks in rows (three courses, stepped).
    for (cx, cy, rows_, cols_) in ((-6.0, 8.0, 3, 4), (-6.0, 1.5, 2, 5), (2.0, 10.5, 3, 3), (6.5, -9.0, 2, 4)):
        for r in range(rows_):
            for c in range(cols_ - r):
                add_box(bm, cx + c * 1.05 + r * 0.5, cy, 0.38 + r * 0.72, 0.95, 1.5, 0.7, mat_idx=ASHLAR)
    # Rubble heaps (spalls for fill and lime) and a pile of blocks waiting for the masons.
    for (cx, cy, n, rad) in ((-9.0, -7.0, 34, 2.6), (9.0, 6.0, 22, 2.0), (-1.5, -11.5, 18, 1.6)):
        for _ in range(n):
            a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, rad)
            w = rng.uniform(0.3, 0.75)
            hgt = max(0.15, (1.0 - d / rad) * 1.3)
            add_box(bm, cx + d * math.cos(a), cy + d * math.sin(a), hgt * 0.5, w, w * 0.8, hgt, mat_idx=ROCK)
    for k in range(5):
        add_box(bm, 1.0 + k * 1.3 + rng.uniform(-0.2, 0.2), -2.5 + rng.uniform(-0.4, 0.4), 0.45, 1.2, 0.9, 0.9, mat_idx=ROCK)
    # Timber for the cranes and sledges, sacks of lime, crates of tools.
    for k in range(6):
        _ws_cyl(bm, (8.0, -1.5 + k * 0.32, 0.17 + (k % 2) * 0.28), (12.0, -1.5 + k * 0.32, 0.17 + (k % 2) * 0.28), 0.17, segs=7, mat=TIMBER)
    for k in range(7):
        add_box(bm, 3.5 + (k % 4) * 0.7, -6.0 + (k // 4) * 0.8, 0.3, 0.6, 0.45, 0.6, mat_idx=SACK)
    for (cx, cy) in ((5.0, -4.0), (5.9, -4.2), (5.4, -4.1)):
        add_box(bm, cx, cy, 0.35, 0.8, 0.8, 0.7, mat_idx=PLANK)
    # Ox carts on the track (it comes in from the north = Blender +y side, see INDUSTRY_PATHS).
    _ox_cart(bm, 9.5, 11.0, (0.0, 1.0), 2, (TIMBER, PLANK, IRON, ASHLAR, HIDE, HORN))
    _ox_cart(bm, -11.0, -1.0, (0.0, -1.0), 0, (TIMBER, PLANK, IRON, ASHLAR, HIDE, HORN))
    anchor_spot((11.3, 15.6), (-1.0, 0.0), tag="watch")    # carter at his oxen
    anchor_spot((-12.8, -5.6), (1.0, 0.0), tag="watch")
    anchor_spot((-3.6, 4.5), (0.0, 1.0), tag="stand")       # by the stacks
    _ws_finish(bm, mat_list, "Mesh_QuarryYard", "QuarryYard", "quarry_yard")


def build_masons_lodge(mats):
    """Masons' lodge at the quarry: open-fronted thatched shed (12 m long along Blender Y,
    7 m deep), fieldstone back wall on -X, two bankers with blocks being dressed; open +X."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["roof_thatch"], mats["stone_fieldstone"], mats["timber_plank"],
                mats["stone_limestone"]]
    TIMBER, THATCH, FIELD, PLANK, ASHLAR = range(5)
    W, D, H = 7.0, 12.0, 2.6
    add_box(bm, -W * 0.5 + 0.3, 0.0, H * 0.5, 0.6, D, H, mat_idx=FIELD)              # back wall
    for y in (-D * 0.5 + 0.2, -2.0, 2.0, D * 0.5 - 0.2):                             # front posts
        add_box(bm, W * 0.5 - 0.2, y, H * 0.5, 0.24, 0.24, H, mat_idx=TIMBER)
    add_timber_beam(bm, Vector((W * 0.5 - 0.2, -D * 0.5, H)), Vector((W * 0.5 - 0.2, D * 0.5, H)), width=0.24, depth=0.26, mat_idx=TIMBER)
    add_gable_roof(bm, 0.0, 0.0, H, W, D, 2.6, 0.6, THATCH, PLANK, TIMBER, frame=False, loft_windows=0, eave_lip=0.25)
    # Gable-end walls of boards below the roof (open front keeps the work visible).
    for sy in (-1.0, 1.0):
        add_box(bm, -1.2, sy * (D * 0.5 - 0.05), H * 0.5, 4.6, 0.1, H, mat_idx=PLANK)
    # Bankers: a block on a timber trestle; masons stand on the open side.
    for by in (-3.0, 2.5):
        add_box(bm, 0.2, by, 0.4, 1.4, 1.0, 0.8, mat_idx=TIMBER)
        add_box(bm, 0.2, by, 1.15, 1.2, 0.8, 0.7, mat_idx=ASHLAR)
        anchor_spot((1.4, by), (-1.0, 0.0))
    anchor_spot((1.6, 0.0), (-1.0, 0.0), tag="stand")
    for k in range(9):                                                               # chips
        add_box(bm, 0.8 + (k % 3) * 0.4, -3.6 + k * 0.7, 0.04, 0.25, 0.2, 0.08, mat_idx=ASHLAR)
    for k in range(4):                                                               # finished blocks
        add_box(bm, W * 0.5 + 1.2, -4.5 + k * 1.1, 0.35, 0.9, 1.0, 0.7, mat_idx=ASHLAR)
    _ws_finish(bm, mat_list, "Mesh_MasonsLodge", "MasonsLodge", "masons_lodge")


# -------------------------------------------------------------
# Forest ironworks (quarry & ironworks plan M4; concept_art/iron_smelting.jpg): bog-ore pits,
# a charcoal clamp, three bloomery furnaces with foot bellows, a forge shed and two log huts.
# All placed unscaled at orientation 0 except hut_1 (generate_city_plan.py IRONWORKS_PARCELS);
# the works' yard lies toward Blender -Y (world +z), which is also the camera side.
# -------------------------------------------------------------
def _iw_mats():
    return {
        "peat": create_mat("Peat", (0.10, 0.065, 0.04), roughness=0.95),
        "ore": create_mat("BogOre", (0.24, 0.085, 0.03), roughness=0.9),
        "turf": create_mat("QuarryTurf", (0.20, 0.24, 0.10), roughness=0.95),
        "slag": create_mat("Slag", (0.07, 0.065, 0.06), roughness=0.35),
        "char": create_mat("Charcoal", (0.035, 0.033, 0.03), roughness=0.85),
        "clay": create_mat("FurnaceClay", (0.34, 0.20, 0.11), roughness=0.9),
    }


def _iw_barrow(bm, x, y, face, TIMBER, PLANK, IRON, load=None, z=0.0):
    """Wooden wheelbarrow at (x, y) on ground height z, wheel toward `face`; load = material
    of a heap in its tray."""
    f = Vector((face[0], face[1], 0.0)).normalized()
    s = Vector((-f.y, f.x, 0.0))
    o = Vector((x, y, z))
    _ws_cyl(bm, o + f * 0.75 - s * 0.05 + Vector((0, 0, 0.25)), o + f * 0.75 + s * 0.05 + Vector((0, 0, 0.25)), 0.25, segs=10, mat=TIMBER)
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, o + f * 0.8 + s * 0.12 * sx + Vector((0, 0, 0.25)), o - f * 0.95 + s * 0.3 * sx + Vector((0, 0, 0.55)),
                        width=0.06, depth=0.06, mat_idx=TIMBER)
        add_timber_beam(bm, o - f * 0.35 + s * 0.25 * sx + Vector((0, 0, 0.42)), o - f * 0.4 + s * 0.25 * sx, width=0.05, depth=0.05, mat_idx=TIMBER)
    add_timber_beam(bm, o - f * 0.45 + Vector((0, 0, 0.5)), o + f * 0.35 + Vector((0, 0, 0.5)), width=0.6, depth=0.05, mat_idx=PLANK)
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, o - f * 0.45 + s * 0.3 * sx + Vector((0, 0, 0.62)), o + f * 0.35 + s * 0.3 * sx + Vector((0, 0, 0.62)),
                        width=0.04, depth=0.22, mat_idx=PLANK)
    if load is not None:
        add_beehive_dome(bm, o.x - f.x * 0.05, o.y - f.y * 0.05, z + 0.52, 0.32, 0.22, segs_u=8, segs_v=2, mat_idx=load)


def _iw_billets(bm, cx, cy, length, rows, layers, mat, along=(1.0, 0.0), r=0.11):
    """Stack of split billets (charcoal wood) lying along `along`."""
    a = Vector((along[0], along[1], 0.0)).normalized()
    s = Vector((-a.y, a.x, 0.0))
    for k in range(layers):
        for i in range(rows - k):
            c = Vector((cx, cy, 0.0)) + s * ((i - (rows - k - 1) * 0.5) * r * 2.05) + Vector((0, 0, r + k * r * 1.8))
            _ws_cyl(bm, c - a * length * 0.5, c + a * length * 0.5, r, segs=6, mat=mat)


def build_bog_works(mats):
    """Bog-ore pits (34 x 16 m parcel): two trenches cut into the peat (turfed banks, a rusty ore
    bed on the floor, open toward the works on -Y), ore heaps, crates, a barrow and duckboards
    over the mud. The three standing pools are not modelled: the plan paints them and the
    runtime draws them as water (river.ts poolWater) - keep everything clear of them:
    pools at about (-8.8, 1) r 4, (5.8, 5.8) r 3, (14, -4) r 3 (Blender x, y)."""
    clear_scene()
    bm = bmesh.new()
    iw = _iw_mats()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["iron_wrought"], iw["peat"], iw["ore"], iw["turf"],
                mats["flour_sack_cloth"]]
    TIMBER, PLANK, IRON, PEAT, ORE, TURF, SACK = range(7)
    rng = random.Random(1392_41)

    def pit(cx, cy, w, d, hgt=0.8):
        """Trench floor w x d at (cx, cy) (wet peat, ore lumps), banks of cut peat on +Y and both sides."""
        add_box(bm, cx, cy, 0.015, w, d, 0.03, mat_idx=PEAT)
        for (bx, by, bw, bd) in ((cx, cy + d * 0.5 + 0.75, w + 2.4, 1.5),
                                 (cx - w * 0.5 - 0.6, cy - 0.2, 1.2, d - 0.4),
                                 (cx + w * 0.5 + 0.6, cy - 0.2, 1.2, d - 0.4)):
            h = hgt * rng.uniform(0.9, 1.1)
            add_box(bm, bx, by, h * 0.5, bw, bd, h, mat_idx=PEAT)
            add_box(bm, bx, by, h + 0.04, bw + 0.1, bd + 0.1, 0.08, mat_idx=TURF)
        # Spoil: cut turves stacked to dry along the back.
        for k in range(int(w / 0.9)):
            add_box(bm, cx - w * 0.5 + 0.45 + k * 0.9, cy + d * 0.5 + 1.9, 0.2, 0.7, 0.45, 0.4, mat_idx=PEAT)
        # Lumps of ore turned up on the floor.
        for _ in range(int(w * 1.5)):
            add_box(bm, cx + rng.uniform(-w, w) * 0.45, cy + rng.uniform(-d, d) * 0.4, 0.07,
                    rng.uniform(0.15, 0.3), rng.uniform(0.12, 0.25), 0.12, mat_idx=ORE)

    pit(0.0, -2.6, 7.0, 3.6)
    pit(-9.5, -5.2, 5.0, 2.8)
    # Ore heaps waiting for the roasting hearth; crates and baskets.
    for (hx, hy, r, h) in ((3.2, -7.0, 1.1, 0.75), (5.4, -6.4, 0.9, 0.6), (-4.6, -7.0, 0.8, 0.5)):
        add_beehive_dome(bm, hx, hy, 0.0, r, h, segs_u=10, segs_v=3, mat_idx=ORE)
    for (bx, by) in ((7.2, -7.0), (8.0, -6.6), (7.6, -7.6)):
        add_box(bm, bx, by, 0.25, 0.7, 0.55, 0.5, mat_idx=PLANK)
        add_box(bm, bx, by, 0.52, 0.6, 0.45, 0.06, mat_idx=ORE)
    for (bx, by) in ((-2.0, -6.8), (-1.3, -7.2)):
        _ws_lathe(bm, bx, by, 0.0, [(0.22, 0.0), (0.3, 0.45)], segs=8, mat=PLANK)
        add_box(bm, bx, by, 0.44, 0.4, 0.4, 0.04, mat_idx=ORE)
    _iw_barrow(bm, 1.2, -6.4, (1.0, 0.0), TIMBER, PLANK, IRON, load=ORE)
    # Duckboards: two runners and cross planks, from the yard to the pits and between the pools.
    def boards(a, b):
        a, b = Vector((a[0], a[1], 0.0)), Vector((b[0], b[1], 0.0))
        t = (b - a).normalized()
        s = Vector((-t.y, t.x, 0.0))
        for sx in (-0.35, 0.35):
            add_timber_beam(bm, a + s * sx + Vector((0, 0, 0.03)), b + s * sx + Vector((0, 0, 0.03)), width=0.08, depth=0.06, mat_idx=TIMBER)
        n = int((b - a).length / 0.3)
        for k in range(n):
            c = a + t * (0.15 + k * 0.3) + Vector((0, 0, 0.075))
            add_timber_beam(bm, c - s * 0.5, c + s * 0.5, width=0.24, depth=0.04, mat_idx=PLANK)
    boards((-4.6, -9.0), (-4.6, 2.8))
    boards((-4.6, 2.8), (1.5, 6.5))
    boards((10.0, -8.5), (10.0, 1.0))
    # Spades stuck in the bank, a sieve frame.
    for (sx, sy) in ((2.6, -0.4), (-11.2, -3.6)):
        add_timber_beam(bm, Vector((sx, sy, 0.6)), Vector((sx + 0.15, sy - 0.1, 1.85)), width=0.05, depth=0.05, mat_idx=TIMBER)
        add_box(bm, sx - 0.02, sy + 0.01, 0.55, 0.22, 0.04, 0.3, mat_idx=IRON)
    anchor_spot((-1.6, -2.0), (0.0, 1.0), tag="dig")           # diggers at the cut faces
    anchor_spot((1.8, -2.2), (0.0, 1.0), tag="dig")
    anchor_spot((-9.5, -4.8), (0.0, 1.0), tag="dig")
    anchor_spot((3.2, -8.6), (0.0, 1.0), tag="load")           # sorting at the ore heap
    _ws_finish(bm, mat_list, "Mesh_BogWorks", "BogWorks", "bog_works")


def build_charcoal_clamp(mats):
    """Charcoal clamp (18 x 14 m): a turfed dome ~8 m across with vent holes, the collier's
    turf-and-pole hut, billet stacks and charcoal heaps raked out on the -Y side."""
    clear_scene()
    bm = bmesh.new()
    iw = _iw_mats()
    mat_list = [mats["timber_dark"], mats["timber_log"], iw["turf"], iw["char"], mats["soot_black"], mats["timber_plank"],
                mats["iron_wrought"]]
    TIMBER, LOG, TURF, CHAR, SOOT, PLANK, IRON = range(7)
    R, H, cx, cy = 4.0, 2.6, -1.0, 1.0
    add_beehive_dome(bm, cx, cy, 0.0, R, H, segs_u=24, segs_v=7, mat_idx=TURF)
    add_beehive_dome(bm, cx, cy, H - 0.12, 0.7, 0.18, segs_u=10, segs_v=2, mat_idx=CHAR)   # charred crown
    for k in range(10):                                                   # vents round the shoulder
        th = 2 * math.pi * k / 10 + 0.3
        for ph in (math.radians(28), math.radians(52)):
            if (k + (ph > 0.6)) % 2:
                continue
            p = Vector((cx + R * math.cos(ph) * math.cos(th), cy + R * math.cos(ph) * math.sin(th), H * math.sin(ph)))
            n = Vector((math.cos(th), math.sin(th), 0.6)).normalized()
            add_timber_beam(bm, p - n * 0.06, p + n * 0.06, width=0.22, depth=0.22, mat_idx=SOOT)
            if ph > 0.6 or k % 4 == 0:                                    # 8 of them smoking
                anchor_chimney(p.x + n.x * 0.1, p.y + n.y * 0.1, p.z + 0.05, style="clamp")
    # Charcoal raked out and cooling (the -Y / yard side), a rake and a shovel.
    for (hx, hy, r, h) in ((-5.6, -4.2, 1.2, 0.55), (-2.6, -4.6, 0.9, 0.4)):
        add_beehive_dome(bm, hx, hy, 0.0, r, h, segs_u=12, segs_v=3, mat_idx=CHAR)
    add_timber_beam(bm, Vector((-4.0, -3.6, 0.05)), Vector((-3.2, -2.0, 1.6)), width=0.05, depth=0.05, mat_idx=TIMBER)
    add_box(bm, -4.02, -3.6, 0.06, 0.6, 0.08, 0.12, mat_idx=IRON)
    # Billet stacks waiting for the next clamp (+X side).
    _iw_billets(bm, 6.0, 3.5, 2.0, 7, 4, LOG, along=(1.0, 0.0))
    _iw_billets(bm, 6.0, -1.0, 2.0, 7, 3, LOG, along=(1.0, 0.0))
    for sy in (-1.0, 1.0):
        for (bx, by) in ((6.0, 3.5), (6.0, -1.0)):
            add_timber_beam(bm, Vector((bx - 1.05, by + sy * 0.85, 0.0)), Vector((bx - 1.05, by + sy * 0.85, 1.1)), width=0.08, depth=0.08, mat_idx=TIMBER)
    # The collier's hut: a cone of poles under turf, the doorway toward the clamp (+X).
    hx, hy = -6.6, 3.4
    _ws_lathe(bm, hx, hy, 0.0, [(1.6, 0.0), (1.1, 1.2), (0.12, 2.6)], segs=10, mat=TURF, cap_bottom=False)
    for k in range(6):
        th = 2 * math.pi * k / 6
        add_timber_beam(bm, Vector((hx + 1.62 * math.cos(th), hy + 1.62 * math.sin(th), 0.0)),
                        Vector((hx - 0.1 * math.cos(th), hy - 0.1 * math.sin(th), 2.9)), width=0.07, depth=0.07, mat_idx=TIMBER)
    add_box(bm, hx + 1.32, hy, 0.6, 0.12, 0.7, 1.2, mat_idx=SOOT)                     # doorway
    add_box(bm, hx + 2.2, hy - 1.2, 0.2, 0.9, 0.35, 0.4, mat_idx=PLANK)                 # bench
    anchor_spot((cx + 0.3, cy - R - 0.7), (0.0, 1.0))                                  # tending the clamp
    anchor_spot((4.3, 1.2), (1.0, 0.0), tag="chop")                                    # at the billets
    _ws_finish(bm, mat_list, "Mesh_CharcoalClamp", "CharcoalClamp", "charcoal_clamp")


BLOOMERY_X = (-5.0, 0.0, 5.0)    # furnace centres along Blender X, at y = BLOOMERY_Y
BLOOMERY_Y = 0.8
BELLOWS_BACK = 2.2               # bellows pair this far behind (+Y) a furnace's centre


def build_bloomery(mats):
    """Three bloomery furnaces (18 x 12 m): clay shafts ~2.6 m on fieldstone footings, tapping
    arch toward the yard (-Y), a clay tuyere from the foot bellows behind each (bellows are
    bloomery_bellows.glb, placed by industry.ts from the `bellows` anchors), all in the open;
    ore roasting heap, slag heap, a work table with a bloom, barrels and charcoal."""
    clear_scene()
    bm = bmesh.new()
    iw = _iw_mats()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["roof_thatch"], mats["stone_fieldstone"], iw["clay"],
                mats["soot_black"], mats["fire_orange"], iw["slag"], iw["char"], iw["ore"], mats["iron_wrought"],
                mats["water_clean"]]
    TIMBER, PLANK, THATCH, FIELD, CLAY, SOOT, FIRE, SLAG, CHAR, ORE, IRON, WATER = range(12)
    rng = random.Random(1392_43)
    y0 = BLOOMERY_Y
    for x in BLOOMERY_X:
        add_box(bm, x, y0, 0.2, 1.9, 1.9, 0.4, mat_idx=FIELD)
        _ws_lathe(bm, x, y0, 0.4, [(0.82, 0.0), (0.74, 0.9), (0.56, 1.8), (0.44, 2.2), (0.40, 2.25)], segs=12, mat=CLAY)
        add_beehive_dome(bm, x, y0, 2.6, 0.3, 0.05, segs_u=8, segs_v=2, mat_idx=CHAR)       # charge in the throat
        add_box(bm, x, y0, 2.62, 0.46, 0.46, 0.02, mat_idx=SOOT)
        anchor_chimney(x, y0, 2.65, style="furnace")
        # Tapping arch on the yard side, glowing slag inside; a slag cake run out in front.
        add_box(bm, x, y0 - 0.74, 0.7, 0.55, 0.12, 0.6, mat_idx=SOOT)
        add_box(bm, x, y0 - 0.79, 0.55, 0.36, 0.04, 0.22, mat_idx=FIRE)
        add_box(bm, x, y0 - 1.25, 0.05, 0.7, 0.6, 0.1, mat_idx=SLAG)
        # Tuyere from the bellows into the back of the shaft.
        _ws_cyl(bm, (x, y0 + BELLOWS_BACK - 0.7, 0.32), (x, y0 + 0.62, 0.62), 0.09, segs=8, mat=CLAY)
        add_timber_beam(bm, Vector((x, y0 + BELLOWS_BACK - 0.72, 0.3)), Vector((x, y0 + BELLOWS_BACK - 0.95, 0.32)),
                        width=0.12, depth=0.12, mat_idx=IRON)                              # the bags' joint pipe
        anchor_machine("bellows", p=(x, y0 + BELLOWS_BACK, 0.0), face=[0.0, 1.0])  # glTF (x, z): toward the furnace
        anchor_spot((x, y0 + BELLOWS_BACK + 0.85), (0.0, -1.0), tag="bellows")        # treading the bellows
    # Open air, as in concept_art/iron_smelting.jpg: a roof over the bellows hid the treaders
    # from every camera angle. A low plank rain board shields each furnace's tuyere instead.
    for x in BLOOMERY_X:
        add_box(bm, x, y0 + 1.25, 0.9, 0.5, 0.5, 0.05, mat_idx=PLANK)
    # Ore roasting heap (-X), slag heap (+X), charcoal by the furnaces.
    add_beehive_dome(bm, -7.6, -2.4, 0.0, 1.3, 0.7, segs_u=12, segs_v=3, mat_idx=ORE)
    add_beehive_dome(bm, -7.6, -2.4, 0.66, 0.5, 0.06, segs_u=8, segs_v=2, mat_idx=CHAR)
    for _ in range(26):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0, 1.5)
        w = rng.uniform(0.25, 0.55)
        add_box(bm, 7.4 + d * math.cos(a), -3.0 + d * math.sin(a), max(0.1, (1.6 - d) * 0.45) * 0.5, w, w * 0.8,
                max(0.1, (1.6 - d) * 0.45), mat_idx=SLAG)
    for (hx, hy) in ((-2.5, -0.6), (2.5, -0.6)):
        add_beehive_dome(bm, hx, hy, 0.0, 0.7, 0.4, segs_u=10, segs_v=3, mat_idx=CHAR)
    # Work table with a bloom and tongs, quench trough, barrels.
    tx, ty = -3.2, -3.6
    add_box(bm, tx, ty, 0.82, 2.0, 0.9, 0.08, mat_idx=PLANK)
    for lx in (-0.85, 0.85):
        for ly in (-0.35, 0.35):
            add_box(bm, tx + lx, ty + ly, 0.39, 0.1, 0.1, 0.78, mat_idx=TIMBER)
    add_beehive_dome(bm, tx + 0.3, ty, 0.86, 0.22, 0.16, segs_u=8, segs_v=2, mat_idx=IRON)
    add_timber_beam(bm, Vector((tx - 0.6, ty - 0.1, 0.88)), Vector((tx + 0.1, ty + 0.1, 0.88)), width=0.04, depth=0.04, mat_idx=IRON)
    add_water_trough(bm, 3.4, -3.8, 0.0, w=1.8, d=0.8, h=0.6, mat_wood=PLANK, mat_water=WATER)
    for (bx, by) in ((-8.0, 2.6), (-7.3, 3.1)):
        _ws_barrel(bm, bx, by, 0.0, r=0.36, h=0.9, mat_wood=PLANK, mat_hoop=IRON)
    anchor_spot((0.0, y0 - 1.9), (0.0, 1.0), tag="stoke")                            # charging the middle furnace
    _ws_finish(bm, mat_list, "Mesh_Bloomery", "Bloomery", "bloomery")


BELLOWS_DX = 0.36                # each bag this far either side of the pair's middle


def build_bloomery_bellows(mats):
    """One foot bellows bag (moving part of bloomery.glb; industry.ts places two per `bellows`
    anchor, the right one mirrored, and squashes each in height as its treader presses it): leather
    bag between boards, its nozzle toward -Y (glTF +Z, the furnace) and in (-X) to the pair's joint
    pipe (part of bloomery.glb). Origin: middle of the bag on the ground; this is the +X bag (on
    the left of the treader, who faces the furnace)."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_plank"], mats["hide_leather"], mats["iron_wrought"]]
    PLANK, HIDE, IRON = range(3)
    add_box(bm, 0.0, 0.0, 0.05, 0.6, 1.0, 0.1, mat_idx=PLANK)                           # bottom board
    add_box(bm, 0.0, 0.05, 0.22, 0.54, 0.84, 0.24, mat_idx=HIDE)                        # bag
    add_box(bm, 0.0, 0.0, 0.37, 0.6, 1.0, 0.06, mat_idx=PLANK)                          # top board (trodden)
    add_timber_beam(bm, Vector((0.0, -0.5, 0.18)), Vector((-BELLOWS_DX * 0.7, -0.75, 0.3)), width=0.08, depth=0.08,
                    mat_idx=IRON)
    _ws_finish(bm, mat_list, "Mesh_BloomeryBellows", "BloomeryBellows", "bloomery_bellows")


def build_forge_shed(mats):
    """Open-sided forge shed (9 x 6 m) where blooms are worked: stone hearth with a clay hood and
    chimney, bellows, anvil on a stump, quench tub, A-frame tool rack, bar stock; shingle gable
    roof on six posts, ridge along X."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["roof_shingle"], mats["stone_limestone"], mats["iron_steel"],
                mats["fire_orange"], mats["soot_black"], mats["coal_black"], mats["hide_leather"], mats["iron_wrought"],
                mats["water_clean"], mats["timber_weathered"]]
    TIMBER, PLANK, SHINGLE, STONE, STEEL, FIRE, SOOT, COAL, HIDE, IRON, WATER, WEATHER = range(12)
    hx, hy, ze = 4.2, 2.6, 2.7
    for x in (-hx, 0.0, hx):
        for y in (-hy, hy):
            add_timber_beam(bm, Vector((x, y, 0.0)), Vector((x, y, ze)), width=0.24, depth=0.24, mat_idx=TIMBER)
    for y in (-hy, hy):
        add_timber_beam(bm, Vector((-hx - 0.2, y, ze)), Vector((hx + 0.2, y, ze)), width=0.22, depth=0.22, mat_idx=TIMBER)
    for x in (-hx, 0.0, hx):
        add_timber_beam(bm, Vector((x, -hy - 0.1, ze)), Vector((x, hy + 0.1, ze)), width=0.2, depth=0.2, mat_idx=TIMBER)
        for sx in (-1.0, 1.0):
            if abs(x + sx * 0.8) <= hx:
                for y in (-hy, hy):
                    add_timber_beam(bm, Vector((x, y, ze - 0.8)), Vector((x + sx * 0.8, y, ze)), width=0.12, depth=0.12, mat_idx=TIMBER)
    # add_gable_roof's ridge runs along its d (Blender Y); this shed's ridge runs along X,
    # so the roof is two pitched faces (single, facing up: the materials are double-sided and
    # check_models wants roofs wound outward).
    rise = 1.8
    for sy in (-1.0, 1.0):
        _ws_face(bm, [(-hx - 0.5, 0.0, ze + rise + 0.15), (hx + 0.5, 0.0, ze + rise + 0.15),
                      (hx + 0.5, sy * (hy + 0.6), ze - 0.25), (-hx - 0.5, sy * (hy + 0.6), ze - 0.25)], SHINGLE,
                 Vector((0.0, sy * 3.0, ze - 3.0)))
        add_timber_beam(bm, Vector((-hx - 0.5, sy * (hy + 0.6), ze - 0.3)), Vector((hx + 0.5, sy * (hy + 0.6), ze - 0.3)),
                        width=0.12, depth=0.12, mat_idx=PLANK)                         # eaves board
    for x in (-hx - 0.1, hx + 0.1):                                                    # board gables
        _ws_face(bm, [(x, -hy, ze), (x, hy, ze), (x, 0.0, ze + rise)], PLANK, Vector((0.0, 0.0, ze + 0.5)))
    # Hearth at the back (-X end): stone base, coals, clay hood, chimney through the roof.
    fx, fy = -2.6, 1.4
    add_box(bm, fx, fy, 0.4, 2.0, 1.6, 0.8, mat_idx=STONE)
    add_box(bm, fx, fy - 0.1, 0.84, 1.3, 1.0, 0.08, mat_idx=COAL)
    add_box(bm, fx, fy - 0.15, 0.9, 0.7, 0.5, 0.06, mat_idx=FIRE)
    add_box(bm, fx, fy + 0.65, 1.3, 1.8, 0.3, 1.0, mat_idx=STONE)
    add_box(bm, fx, fy + 0.2, 2.1, 1.8, 1.2, 0.6, mat_idx=STONE)
    add_ashlar_chimney(bm, fx, fy + 0.3, 2.4, w=0.9, d=0.9, h=3.0, mat_stone=STONE, mat_soot=SOOT)
    anchor_chimney(fx, fy + 0.3, 5.4)
    # Bellows beside it, nozzle into the hearth.
    add_box(bm, fx - 1.6, fy, 0.42, 0.55, 0.9, 0.84, mat_idx=WEATHER)
    add_box(bm, fx - 1.6, fy, 1.0, 0.8, 1.1, 0.3, mat_idx=HIDE)
    add_timber_beam(bm, Vector((fx - 1.2, fy, 1.0)), Vector((fx - 0.9, fy - 0.1, 0.95)), width=0.08, depth=0.08, mat_idx=IRON)
    # Anvil on a stump, quench tub, bar stock, tool rack.
    ax, ay = 0.0, 0.2
    _ws_cyl(bm, (ax, ay, 0.0), (ax, ay, 0.7), 0.4, segs=10, mat=WEATHER)
    add_box(bm, ax, ay, 0.78, 0.4, 0.6, 0.16, mat_idx=STEEL)
    add_box(bm, ax, ay, 0.95, 0.24, 0.36, 0.2, mat_idx=STEEL)
    add_box(bm, ax, ay + 0.05, 1.12, 0.3, 0.75, 0.14, mat_idx=STEEL)
    add_timber_beam(bm, Vector((ax, ay - 0.32, 1.12)), Vector((ax, ay - 0.65, 1.16)), width=0.1, depth=0.1, mat_idx=STEEL)
    _ws_tub(bm, 1.9, -0.9, 0.0, 0.45, 0.6, PLANK, WATER, mat_hoop=IRON)
    for k in range(3):
        for i in range(4 - k):
            add_timber_beam(bm, Vector((2.2, 1.5 + i * 0.13 + k * 0.065, 0.05 + k * 0.09)),
                            Vector((3.4, 1.5 + i * 0.13 + k * 0.065, 0.05 + k * 0.09)), width=0.09, depth=0.09, mat_idx=IRON)
    rx = 3.6
    for ry in (-1.9, -0.6):
        for sx in (-0.35, 0.35):
            add_timber_beam(bm, Vector((rx + sx, ry, 0.0)), Vector((rx, ry, 1.5)), width=0.09, depth=0.09, mat_idx=TIMBER)
    add_timber_beam(bm, Vector((rx, -2.0, 1.45)), Vector((rx, -0.5, 1.45)), width=0.08, depth=0.08, mat_idx=TIMBER)
    for k, ty in enumerate((-1.7, -1.35, -1.0, -0.75)):
        add_timber_beam(bm, Vector((rx - 0.4, ty, 0.05)), Vector((rx - 0.05, ty, 1.6)), width=0.045, depth=0.045, mat_idx=PLANK)
        add_box(bm, rx - 0.08, ty, 1.5, 0.08, 0.2 if k % 2 else 0.12, 0.18, mat_idx=STEEL)
    # Charcoal bin by the hearth.
    add_water_trough(bm, -3.6, -1.2, 0.0, w=1.2, d=1.2, h=0.7, mat_wood=PLANK, mat_water=COAL)
    anchor_spot((ax, ay - 0.95), (0.0, 1.0))                     # at the anvil (striker)
    anchor_spot((ax + 0.85, ay), (-1.0, 0.0))                    # holding the tongs
    anchor_spot((fx, fy - 1.05), (0.0, 1.0))                     # at the hearth
    anchor_spot((fx - 1.6, fy - 0.85), (0.0, 1.0))               # at the bellows
    _ws_finish(bm, mat_list, "Mesh_ForgeShed", "ForgeShed", "forge_shed")


def build_smithy_hut(mats):
    """Ironworker's log hut (7 x 5 m) with a shingle gable roof, a fieldstone footing, the door
    in the -Y gable and a smoke-hole chimney; one room with hearth, table and beds for a
    household of up to five."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_log"], mats["timber_plank"], mats["roof_shingle"], mats["stone_fieldstone"],
                mats["glass_dark"], mats["clay_mound"], mats["timber_dark"]]
    LOG, PLANK, SHINGLE, FIELD, GLASS, CLAY, TIMBER = range(7)
    # Wall top above floor + CUT_STOREY (three-renderer.ts, 2.2 m), or the cutaway keeps it as a lid.
    W, D, z0, z1 = 7.0, 5.0, 0.3, 2.65
    add_box(bm, 0.0, 0.0, z0 * 0.5, W + 0.3, D + 0.3, z0, mat_idx=FIELD)
    add_box(bm, 0.0, 0.0, (z0 + z1) * 0.5, W, D, z1 - z0, mat_idx=LOG)
    add_log_corner_crossings(bm, 0.0, 0.0, W, D, z0, z1, course=0.25, mat_idx=LOG)
    # The door in the -Y gable wall, a window on each long side.
    dx = 1.4
    add_box(bm, dx, -D * 0.5 - 0.05, z0 + 0.95, 1.0, 0.12, 1.9, mat_idx=PLANK)
    anchor_door((dx, -D * 0.5, z0), (0, -1), 0.95, h=1.9, steps=(bm, FIELD))
    add_wall_window(bm, Vector((W * 0.5, 0.6, 1.5)), (0, 1, 0), (1, 0, 0), 0.6, 0.5, mat_glass=GLASS, mat_frame=PLANK,
                    frame=0.1, shutters_mat=PLANK)
    add_wall_window(bm, Vector((-W * 0.5, -0.6, 1.5)), (0, 1, 0), (-1, 0, 0), 0.6, 0.5, mat_glass=GLASS, mat_frame=PLANK)
    # Ridge along Y (the gables are the short ends), board gables.
    add_gable_roof(bm, 0.0, 0.0, z1, W, D, 2.6, overhang=0.45, mat_roof=SHINGLE, mat_plaster=PLANK, mat_timber=PLANK,
                   frame=False, loft_windows=0)
    # Wattle-and-clay smoke stack over the hearth.
    hx, hy = -2.2, 1.0
    add_box(bm, hx, hy, z1 + 2.0, 0.7, 0.7, 2.2, mat_idx=CLAY)
    anchor_chimney(hx, hy, z1 + 3.1)
    # Woodpile and a chopping block by the door.
    add_prop_firewood_pile(bm, -1.6, -D * 0.5 - 0.75, 0.0, w=1.8, d=0.8, h=1.1, mat_bark=LOG, mat_end=PLANK)
    _ws_cyl(bm, (3.4, -D * 0.5 - 1.2, 0.0), (3.4, -D * 0.5 - 1.2, 0.5), 0.3, segs=8, mat=TIMBER)
    anchor_room(-3.2, -2.2, 3.2, 2.2, z0)
    furnish("hearth", hx, hy + 0.4, (0, -1))
    furnish("table", 0.6, 0.9, (0, -1))
    got = fill_sleepers(0, 5, beds=1, chest=False)
    print(f"  smithy_hut: {got} sleepers")
    _ws_finish(bm, mat_list, "Mesh_SmithyHut", "SmithyHut", "smithy_hut")


# -------------------------------------------------------------
# 20c. The town stable and posting yard (generate_city_plan.py add_stable): the stable with
# ten stalls, tack room and hayloft; the carriage house; the farrier's forge; the paddock; and
# the yard props (hitching post, water trough, hay rack, dung heap; placed from plan.props).
# Horses stand at anchor_stall points, tied ones at anchor_tie (building-anchors.ts).
# Spot tags name the crew's work loops (src/engine/work-anims/); stable-crew.ts says which
# trades take them.
# -------------------------------------------------------------
STABLE_W, STABLE_D = 9.0, 24.0
# Where generate_city_plan.py STABLE_PROPS puts the dung heap, in the stable's model space
# (Blender x, y). Keep in sync.
STABLE_DUNG = (4.0, -16.0)


def build_stable_long(mats):
    """Stable (9 x 24 m), ridge along Y. Log walls on a fieldstone footing between a dark
    timber frame (sill, corner and door posts), shingle saddle roof with board gables. Two
    wide plank doors in the -X wall (the yard side; the parcel turns it toward world +x),
    small shuttered vents above the stalls, a loft hatch with a hoist beam in the -Y gable.
    Inside: ten stalls along the +X wall facing a 5 m aisle, the tack room behind a plank
    partition at the +Y end, a hayloft over the middle reached by a ladder."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_log"], mats["timber_plank"], mats["roof_shingle"], mats["stone_fieldstone"],
                mats["timber_dark"], mats["glass_dark"], mats["iron_wrought"], mats["roof_thatch"]]
    LOG, PLANK, SHINGLE, FIELD, TIMBER, GLASS, IRON, STRAW = range(8)
    W, D, z0, z1 = STABLE_W, STABLE_D, 0.15, 3.0
    hw, hd = W * 0.5, D * 0.5
    add_box(bm, 0.0, 0.0, z0 * 0.5, W + 0.3, D + 0.3, z0, mat_idx=FIELD)
    add_box(bm, 0.0, 0.0, (z0 + z1) * 0.5, W, D, z1 - z0, mat_idx=LOG)
    # Frame: sill beam, corner posts, posts every 4 m on the long walls, a wall plate.
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, Vector((sx * (hw + 0.04), -hd, z0 + 0.1)), Vector((sx * (hw + 0.04), hd, z0 + 0.1)),
                        width=0.2, depth=0.2, mat_idx=TIMBER)
        add_timber_beam(bm, Vector((sx * (hw + 0.04), -hd - 0.1, z1 - 0.1)), Vector((sx * (hw + 0.04), hd + 0.1, z1 - 0.1)),
                        width=0.22, depth=0.22, mat_idx=TIMBER)
        for y in (-12.0, -8.0, -4.0, 0.0, 4.0, 8.0, 12.0):
            if sx < 0 and abs(abs(y) - 6.0) < 1.5:
                continue                                      # the door openings
            add_box(bm, sx * (hw + 0.06), y, (z0 + z1) * 0.5, 0.2, 0.22, z1 - z0, mat_idx=TIMBER)
    for sy in (-1.0, 1.0):
        add_timber_beam(bm, Vector((-hw - 0.1, sy * (hd + 0.04), z0 + 0.1)), Vector((hw + 0.1, sy * (hd + 0.04), z0 + 0.1)),
                        width=0.2, depth=0.2, mat_idx=TIMBER)
    # Doors: posts, a lintel and braced plank double leaves (drawn shut; door-leaves.ts swings
    # its own leaf in the opening).
    for y in (-6.0, 6.0):
        for s in (-1.0, 1.0):
            add_box(bm, -hw - 0.08, y + s * 1.32, (z0 + z1) * 0.5, 0.24, 0.24, z1 - z0, mat_idx=TIMBER)
        add_box(bm, -hw - 0.08, y, z0 + 2.72, 0.26, 2.9, 0.26, mat_idx=TIMBER)
        for s in (-1.0, 1.0):
            cy = y + s * 0.6
            add_box(bm, -hw - 0.05, cy, z0 + 1.3, 0.1, 1.18, 2.6, mat_idx=PLANK)
            for z in (0.5, 2.1):
                add_box(bm, -hw - 0.11, cy, z0 + z, 0.05, 1.1, 0.12, mat_idx=TIMBER)
            add_timber_beam(bm, Vector((-hw - 0.11, cy - s * 0.5, z0 + 0.55)), Vector((-hw - 0.11, cy + s * 0.5, z0 + 2.05)),
                            width=0.1, depth=0.05, mat_idx=TIMBER)
            add_box(bm, -hw - 0.13, y + s * 0.12, z0 + 1.2, 0.04, 0.06, 0.25, mat_idx=IRON)      # handles
        anchor_door((-hw, y, z0), (-1, 0), 2.4, h=2.6)
        # A stone mounting block beside each door.
        add_box(bm, -hw - 0.7, y + (2.2 if y > 0 else -2.2), 0.2, 0.7, 0.9, 0.4, mat_idx=FIELD)
        add_box(bm, -hw - 0.55, y + (2.2 if y > 0 else -2.2), 0.5, 0.4, 0.9, 0.2, mat_idx=FIELD)
    # Shuttered vents high in the back wall (one per pair of stalls) and the yard wall.
    for y in (-9.75, -5.85, -1.95, 1.95, 5.85):
        add_wall_window(bm, Vector((hw, y, 2.35)), (0, 1, 0), (1, 0, 0), 0.7, 0.45, mat_glass=GLASS, mat_frame=TIMBER,
                        frame=0.1, shutters_mat=PLANK)
    for y in (-10.0, -1.5, 1.5, 10.0):
        add_wall_window(bm, Vector((-hw, y, 2.35)), (0, 1, 0), (-1, 0, 0), 0.7, 0.45, mat_glass=GLASS, mat_frame=TIMBER,
                        frame=0.1, shutters_mat=PLANK)
    add_wall_window(bm, Vector((0.0, hd, 1.8)), (1, 0, 0), (0, 1, 0), 0.7, 0.6, mat_glass=GLASS, mat_frame=TIMBER,
                    frame=0.1, shutters_mat=PLANK)                                         # tack room
    add_gable_roof(bm, 0.0, 0.0, z1, W, D, 3.4, overhang=0.6, mat_roof=SHINGLE, mat_plaster=PLANK, mat_timber=PLANK,
                   frame=False, loft_windows=0)
    # Loft hatch in the -Y gable: open doors, hay showing, the hoist beam with a pulley and rope.
    zh = z1 + 0.9
    add_box(bm, 0.0, -hd - 0.03, zh, 1.4, 0.06, 1.2, mat_idx=GLASS)
    add_box(bm, 0.0, -hd - 0.06, zh - 0.3, 1.2, 0.08, 0.6, mat_idx=STRAW)
    for s in (-1.0, 1.0):
        add_box(bm, s * 1.15, -hd - 0.1, zh, 0.7, 0.06, 1.2, mat_idx=PLANK)
        add_box(bm, s * 0.76, -hd - 0.08, zh, 0.12, 0.12, 1.36, mat_idx=TIMBER)
    add_box(bm, 0.0, -hd - 0.08, zh + 0.68, 1.6, 0.14, 0.14, mat_idx=TIMBER)
    add_box(bm, 0.0, -hd - 0.08, zh - 0.62, 1.6, 0.14, 0.12, mat_idx=TIMBER)
    add_timber_beam(bm, Vector((0.0, -hd + 0.3, zh + 1.15)), Vector((0.0, -hd - 1.3, zh + 1.15)), width=0.18, depth=0.2,
                    mat_idx=TIMBER)
    _ws_cyl(bm, (-0.07, -hd - 1.15, zh + 0.95), (0.07, -hd - 1.15, zh + 0.95), 0.12, segs=8, mat=TIMBER)
    add_timber_beam(bm, Vector((0.0, -hd - 1.15, zh + 0.85)), Vector((0.0, -hd - 1.15, 1.1)), width=0.03, depth=0.03,
                    mat_idx=PLANK)
    add_box(bm, 0.0, -hd - 1.15, 1.05, 0.1, 0.06, 0.12, mat_idx=IRON)                      # hook
    # Inside. The aisle runs along the -X (door) wall; stalls stand against the +X wall.
    room = anchor_room(-hw + 0.3, -hd + 0.3, hw - 0.3, hd - 0.3, z0)
    sw, sd, ty = 1.95, 3.2, 8.0                     # stall width and depth; tack partition at y = ty
    sx = hw - 0.3 - sd * 0.5
    for k in range(10):
        y = -hd + 0.3 + sw * (k + 0.5)
        furnish("stall", sx, y, (-1, 0), room)
        anchor_stall((sx + 0.15, y), (1.0, 0.0))                                           # head to the manger
    # The tack room: plank partition (doorway on the aisle side), saddles, the saddler's bench.
    for x in (-3.5, -0.7, 0.7, 2.1, 3.5):
        furnish("plank_wall", x, ty, (0, -1), room)
    furnish("saddle_rack", -2.6, hd - 0.6, (0, -1), room)
    furnish("saddle_rack", -0.9, hd - 0.6, (0, -1), room)
    furnish("workbench", hw - 0.75, ty + 1.9, (-1, 0), room)                               # saddler's bench
    furnish("chest", 1.3, hd - 0.6, (0, -1), room)
    # The aisle: oats in sacks and a bin, a water barrel between the doors.
    furnish("sacks", -hw + 0.7, 0.0, (1, 0), room)
    furnish("chest", -hw + 0.6, 2.4, (1, 0), room)
    furnish("barrel", -hw + 0.75, -2.3, room=room)
    # Hayloft over the middle (headroom under the ridge), up a ladder against the partition.
    loft = anchor_room(-2.6, -hd + 0.3, 2.6, hd - 0.3, z1)
    anchor_ladder(-0.4, ty - 0.075, (0, -1), room, loft)
    for y in (-10.2, -7.6, -5.0, -2.4, 0.6, 3.6, 10.0):
        furnish("hay", 1.5 if y < 8 else -1.2, y, (0, -1), loft)
    furnish("hay", -1.5, -9.6, (0, -1), loft)
    # Yard spots: grooms at the doors, the stablemaster's watch place, the hay boy at the
    # hatch under the hoist, a groom mucking out to the dung heap behind the -Y end.
    anchor_spot((-hw - 2.0, -6.0), (1.0, 0.0), tag="muck")
    anchor_spot((-hw - 2.0, 6.0), (1.0, 0.0), tag="muck")
    anchor_spot((-hw - 4.5, 0.0), (1.0, 0.0), tag="watch")
    anchor_spot((0.9, -hd - 1.6), (-1.0, 0.0), tag="forkhay")
    anchor_spot((STABLE_DUNG[0] - 2.1, STABLE_DUNG[1]), (1.0, 0.0), tag="muck")                # at the dung heap
    _ws_finish(bm, mat_list, "Mesh_StableLong", "StableLong", "stable_long")


def build_carriage_house(mats):
    """Open-fronted carriage house (10 x 7 m), open to -Y. Plank back and side walls on a
    post-and-beam frame with braces, shingle saddle roof (ridge front to back, board gable
    over the opening). The wagon's place in the left bay (anchor_stall tag "wagon", facing
    out); in the right bay the harness hangs on pegs along the back wall (collars, hames,
    traces), with a spare wheel, a grease cask and a bench."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["roof_shingle"], mats["timber_weathered"],
                mats["hide_leather"], mats["iron_wrought"], mats["roof_thatch"]]
    TIMBER, PLANK, SHINGLE, WEATHER, HIDE, IRON, STRAW = range(7)
    W, D, ze = 10.0, 7.0, 3.0
    hw, hd = W * 0.5, D * 0.5
    add_box(bm, 0.0, hd - 0.06, ze * 0.5, W, 0.12, ze, mat_idx=PLANK)
    for x in (-hw + 0.06, hw - 0.06):
        add_box(bm, x, 0.0, ze * 0.5, 0.12, D, ze, mat_idx=PLANK)
    # Frame: front posts (two bays), corner posts at the back, plate, braces, a mid tie beam.
    for x in (-hw, 0.0, hw):
        add_timber_beam(bm, Vector((x, -hd, 0.0)), Vector((x, -hd, ze)), width=0.24, depth=0.24, mat_idx=TIMBER)
        for s in (-1.0, 1.0):
            if abs(x + s * 0.9) <= hw:
                add_timber_beam(bm, Vector((x, -hd, ze - 0.9)), Vector((x + s * 0.9, -hd, ze)), width=0.14, depth=0.14,
                                mat_idx=TIMBER)
    for x in (-hw, hw):
        add_timber_beam(bm, Vector((x, hd - 0.12, 0.0)), Vector((x, hd - 0.12, ze)), width=0.24, depth=0.24, mat_idx=TIMBER)
    add_timber_beam(bm, Vector((-hw - 0.1, -hd, ze)), Vector((hw + 0.1, -hd, ze)), width=0.26, depth=0.26, mat_idx=TIMBER)
    add_timber_beam(bm, Vector((0.0, -hd, ze)), Vector((0.0, hd, ze)), width=0.2, depth=0.2, mat_idx=TIMBER)
    for y in (-1.2, 1.4):
        for sx in (-1.0, 1.0):
            add_box(bm, sx * (hw + 0.05), y, ze * 0.5, 0.16, 0.18, ze, mat_idx=TIMBER)
    add_gable_roof(bm, 0.0, 0.0, ze, W, D, 2.6, overhang=0.5, mat_roof=SHINGLE, mat_plaster=PLANK, mat_timber=PLANK,
                   frame=False, loft_windows=0)
    # The wagon's place: left bay, drawn out forward (-Y).
    anchor_stall((-2.5, 0.2), (0.0, -1.0), tag="wagon")
    # Harness on pegs along the back wall of the right bay: two collars with hames, traces.
    py = hd - 0.18
    add_box(bm, 2.5, py, 2.0, 4.2, 0.06, 0.14, mat_idx=TIMBER)                              # peg rail
    for k, x in enumerate((0.9, 1.9, 3.1, 4.1)):
        add_box(bm, x, py - 0.12, 2.0, 0.05, 0.22, 0.05, mat_idx=TIMBER)
        if k in (0, 2):
            _ws_cyl(bm, (x, py - 0.2, 1.65), (x, py - 0.05, 1.65), 0.34, segs=12, mat=HIDE)   # collar
            _ws_cyl(bm, (x, py - 0.23, 1.65), (x, py - 0.21, 1.65), 0.2, segs=10, mat=STRAW)  # its stuffing
            for s in (-1.0, 1.0):
                add_timber_beam(bm, Vector((x + s * 0.3, py - 0.24, 1.3)), Vector((x + s * 0.22, py - 0.24, 2.0)),
                                width=0.05, depth=0.05, mat_idx=WEATHER)                     # hames
        else:
            for s in (-0.06, 0.06):
                add_box(bm, x + s, py - 0.14, 1.35, 0.06, 0.02, 1.25, mat_idx=HIDE)         # traces
            add_box(bm, x, py - 0.14, 0.72, 0.24, 0.03, 0.06, mat_idx=IRON)
    # Spare wheel leaning on the right wall, grease cask, a bench by the front post.
    _ws_cyl(bm, (hw - 0.35, -1.8, 0.58), (hw - 0.25, -1.8, 0.58), 0.58, segs=14, mat=WEATHER)
    _ws_cyl(bm, (hw - 0.4, -1.8, 0.58), (hw - 0.2, -1.8, 0.58), 0.14, segs=8, mat=TIMBER)
    _ws_barrel(bm, hw - 0.6, 1.2, 0.0, r=0.32, h=0.8, mat_wood=PLANK, mat_hoop=IRON)
    add_box(bm, 2.4, -hd + 0.6, 0.45, 1.8, 0.35, 0.06, mat_idx=PLANK)
    for sx in (-0.75, 0.75):
        add_box(bm, 2.4 + sx, -hd + 0.6, 0.21, 0.08, 0.3, 0.42, mat_idx=TIMBER)
    anchor_spot((2.5, py - 0.9), (0.0, 1.0), tag="harness")
    anchor_spot((-3.5, -hd - 1.2), (0.0, -1.0), tag="watch")
    _ws_finish(bm, mat_list, "Mesh_CarriageHouse", "CarriageHouse", "carriage_house")


def build_farrier_forge(mats):
    """Farrier's lean-to forge (6 x 5 m), open to -Y: stone hearth with a chimney at the back,
    anvil on a stump, quench tub, a tie ring post in front for the horse being shod."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["roof_shingle"], mats["stone_limestone"],
                mats["iron_steel"], mats["fire_orange"], mats["soot_black"], mats["coal_black"], mats["water_clean"],
                mats["timber_weathered"], mats["hide_leather"], mats["iron_wrought"]]
    TIMBER, PLANK, SHINGLE, STONE, STEEL, FIRE, SOOT, COAL, WATER, WEATHER, HIDE, IRON = range(12)
    W, D, zf, zb = 6.0, 5.0, 2.6, 3.4
    add_box(bm, 0.0, D * 0.5 - 0.1, zb * 0.5, W, 0.2, zb, mat_idx=PLANK)
    for x in (-W * 0.5, W * 0.5):
        add_timber_beam(bm, Vector((x, -D * 0.5, 0.0)), Vector((x, -D * 0.5, zf)), width=0.22, depth=0.22, mat_idx=TIMBER)
    _ws_prism(bm, [(-W * 0.5 - 0.3, -D * 0.5 - 0.4, zf), (W * 0.5 + 0.3, -D * 0.5 - 0.4, zf),
                   (W * 0.5 + 0.3, D * 0.5 + 0.3, zb), (-W * 0.5 - 0.3, D * 0.5 + 0.3, zb)], 0.12, SHINGLE)
    fx, fy = -1.4, 1.5
    add_box(bm, fx, fy, 0.4, 1.8, 1.4, 0.8, mat_idx=STONE)
    add_box(bm, fx, fy - 0.1, 0.84, 1.1, 0.8, 0.08, mat_idx=COAL)
    add_box(bm, fx, fy - 0.15, 0.9, 0.6, 0.4, 0.06, mat_idx=FIRE)
    add_ashlar_chimney(bm, fx, fy + 0.3, 0.8, w=0.8, d=0.8, h=3.6, mat_stone=STONE, mat_soot=SOOT)
    anchor_chimney(fx, fy + 0.3, 4.4)
    # Clay hood over the hearth, bellows on its left with the nozzle into the fire.
    add_box(bm, fx, fy + 0.15, 1.75, 1.6, 1.0, 0.5, mat_idx=STONE)
    add_box(bm, fx - 1.4, fy, 0.4, 0.5, 0.8, 0.8, mat_idx=WEATHER)
    add_box(bm, fx - 1.4, fy, 0.95, 0.75, 1.0, 0.28, mat_idx=HIDE)
    add_timber_beam(bm, Vector((fx - 1.05, fy, 0.95)), Vector((fx - 0.8, fy - 0.1, 0.9)), width=0.07, depth=0.07, mat_idx=STEEL)
    add_timber_beam(bm, Vector((fx - 1.4, fy - 0.5, 1.1)), Vector((fx - 1.4, fy - 1.0, 1.25)), width=0.05, depth=0.05,
                    mat_idx=TIMBER)                                                        # bellows handle
    ax, ay = 1.0, 0.3
    _ws_cyl(bm, (ax, ay, 0.0), (ax, ay, 0.7), 0.38, segs=10, mat=WEATHER)
    add_box(bm, ax, ay, 0.78, 0.36, 0.56, 0.16, mat_idx=STEEL)
    add_box(bm, ax, ay, 0.92, 0.22, 0.34, 0.14, mat_idx=STEEL)
    add_box(bm, ax, ay + 0.05, 1.05, 0.28, 0.7, 0.12, mat_idx=STEEL)
    add_timber_beam(bm, Vector((ax, ay - 0.3, 1.05)), Vector((ax, ay - 0.6, 1.08)), width=0.09, depth=0.09, mat_idx=STEEL)
    _ws_tub(bm, 2.3, -0.9, 0.0, 0.4, 0.55, PLANK, WATER, mat_hoop=STEEL)
    # Horseshoes on pegs along the back wall, a bench with the shoeing box (nails, rasp, knife).
    for k in range(8):
        x = 0.2 + k * 0.32
        add_box(bm, x, D * 0.5 - 0.24, 1.6, 0.04, 0.1, 0.04, mat_idx=TIMBER)
        _ws_cyl(bm, (x, D * 0.5 - 0.26, 1.48), (x, D * 0.5 - 0.22, 1.48), 0.09, segs=8, mat=IRON)
    add_box(bm, 2.0, D * 0.5 - 0.55, 0.7, 1.6, 0.5, 0.06, mat_idx=PLANK)
    for sx in (-0.7, 0.7):
        add_box(bm, 2.0 + sx, D * 0.5 - 0.55, 0.34, 0.08, 0.4, 0.68, mat_idx=TIMBER)
    add_box(bm, 1.6, D * 0.5 - 0.55, 0.8, 0.5, 0.3, 0.14, mat_idx=WEATHER)
    add_timber_beam(bm, Vector((1.55, D * 0.5 - 0.55, 0.95)), Vector((1.65, D * 0.5 - 0.55, 0.95)), width=0.3, depth=0.03,
                    mat_idx=TIMBER)
    # Coal bin, and the tie post in front with its iron ring: the horse being shod stands
    # alongside the forge front, head to the post.
    add_water_trough(bm, -2.4, -1.4, 0.0, w=0.9, d=0.9, h=0.6, mat_wood=PLANK, mat_water=COAL)
    tx, ty = -0.6, -D * 0.5 - 2.0
    _ws_cyl(bm, (tx, ty, 0.0), (tx, ty, 1.45), 0.12, segs=8, mat=TIMBER)
    add_box(bm, tx, ty, 1.47, 0.3, 0.3, 0.06, mat_idx=TIMBER)
    _ws_cyl(bm, (tx + 0.11, ty, 1.15), (tx + 0.15, ty, 1.15), 0.07, segs=8, mat=IRON)
    anchor_tie((tx + 0.15, ty, 1.15), (tx + 1.45, ty), (-1.0, 0.0))
    anchor_spot((ax, ay - 0.9), (0.0, 1.0))                                               # at the anvil
    anchor_spot((fx, fy - 1.0), (0.0, 1.0))
    anchor_spot((tx + 2.2, ty + 0.7), (0.0, -1.0), tag="shoe")                             # a hind hoof up
    _ws_finish(bm, mat_list, "Mesh_FarrierForge", "FarrierForge", "farrier_forge")


def build_paddock(mats):
    """Paddock (30 x 44 m) behind a post-and-two-rail fence (top rail inside the nav slab, so
    it is a wall) with a 3.2 m gate gap in the middle of the -Y side; a trough and a hay rack
    inside."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_weathered"], mats["timber_plank"], mats["water_clean"], mats["timber_dark"],
                mats["roof_thatch"]]
    WEATHER, PLANK, WATER, TIMBER, STRAW = range(5)
    W, D, GATE = 30.0, 44.0, 3.2
    hw, hd = W * 0.5, D * 0.5
    sides = [((-hw, -hd), (hw, -hd)), ((hw, -hd), (hw, hd)), ((hw, hd), (-hw, hd)), ((-hw, hd), (-hw, -hd))]
    for k, (a, b) in enumerate(sides):
        runs = [(a, b)]
        if k == 0:                                     # the gate gap
            runs = [(a, (-GATE * 0.5, -hd)), ((GATE * 0.5, -hd), b)]
        for (ax, ay), (bx, by) in runs:
            L = math.hypot(bx - ax, by - ay)
            n = max(1, round(L / 2.6))
            for i in range(n + 1):
                t = i / n
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                add_box(bm, px, py, 0.65, 0.14, 0.14, 1.3, mat_idx=WEATHER)
            for z in (0.62, 1.12):
                add_timber_beam(bm, Vector((ax, ay, z)), Vector((bx, by, z)), width=0.08, depth=0.12, mat_idx=PLANK)
    # The gate: two hung leaves, swung open inward against the fence.
    for s in (-1.0, 1.0):
        gx = s * GATE * 0.5
        add_box(bm, gx, -hd, 0.75, 0.18, 0.18, 1.5, mat_idx=TIMBER)
        ex, ey = gx - s * 0.3, -hd + 1.5
        for z in (0.4, 1.05):
            add_timber_beam(bm, Vector((gx, -hd + 0.1, z)), Vector((ex, ey, z)), width=0.06, depth=0.1, mat_idx=PLANK)
        add_timber_beam(bm, Vector((gx, -hd + 0.1, 0.4)), Vector((ex, ey, 1.05)), width=0.05, depth=0.08, mat_idx=PLANK)
    _water_trough(bm, -hw + 2.0, -hd + 6.0, PLANK, WATER, TIMBER, along_y=True)
    rx, ry = hw - 3.0, 0.0
    _hay_rack(bm, rx, ry, TIMBER, PLANK, STRAW)
    anchor_spot((0.0, -hd - 1.6), (0.0, 1.0), tag="watch")      # at the gate
    anchor_spot((rx - 1.4, ry), (1.0, 0.0), tag="forkhay")
    _ws_finish(bm, mat_list, "Mesh_Paddock", "Paddock", "paddock")


def _water_trough(bm, cx, cy, PLANK, WATER, TIMBER, along_y=False):
    """Plank horse trough (2.4 x 0.8 m) on two trestles; its rim at 0.78 m, inside the nav
    grid's obstacle slab (0.7-1.9 m), so walkers go round it."""
    w, d = (0.8, 2.4) if along_y else (2.4, 0.8)
    add_water_trough(bm, cx, cy, 0.28, w=w, d=d, h=0.5, mat_wood=PLANK, mat_water=WATER)
    for s in (-0.85, 0.85):                                   # trestles across the long axis
        if along_y:
            add_box(bm, cx, cy + s, 0.14, w + 0.15, 0.12, 0.28, mat_idx=TIMBER)
        else:
            add_box(bm, cx + s, cy, 0.14, 0.12, d + 0.15, 0.28, mat_idx=TIMBER)


def _hay_rack(bm, rx, ry, TIMBER, PLANK, STRAW):
    """Slatted V hay rack on splayed legs (2.4 m long along Y), hay in it."""
    for y in (-1.2, 1.2):
        for sx in (-0.45, 0.45):
            add_timber_beam(bm, Vector((rx + sx, ry + y, 0.0)), Vector((rx + sx * 1.6, ry + y, 1.5)), width=0.1, depth=0.1,
                            mat_idx=TIMBER)
    for sx in (-1.0, 1.0):
        add_timber_beam(bm, Vector((rx + sx * 0.72, ry - 1.3, 1.5)), Vector((rx + sx * 0.72, ry + 1.3, 1.5)), width=0.07,
                        depth=0.07, mat_idx=TIMBER)
    for i in range(7):
        y = -1.2 + i * 0.4
        for sx in (-1.0, 1.0):
            add_timber_beam(bm, Vector((rx, ry + y, 0.5)), Vector((rx + sx * 0.7, ry + y, 1.5)), width=0.05, depth=0.05,
                            mat_idx=PLANK)
    add_box(bm, rx, ry, 1.15, 0.9, 2.3, 0.5, mat_idx=STRAW)
    add_beehive_dome(bm, rx, ry, 1.38, 0.55, 0.3, segs_u=8, segs_v=2, mat_idx=STRAW)


def build_hitching_post(mats):
    """Hitching post: a squared oak post on a fieldstone footing with an iron tie ring on its
    -Y face; the tied horse stands 1.5 m out in front (+glTF z), head to the post. Placed
    from plan.props (town hall, Fara, both gates, two inns, the stable yard)."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["stone_fieldstone"], mats["iron_wrought"]]
    TIMBER, FIELD, IRON = range(3)
    add_box(bm, 0.0, 0.0, 0.06, 0.5, 0.5, 0.12, mat_idx=FIELD)
    add_box(bm, 0.0, 0.0, 0.7, 0.18, 0.18, 1.3, mat_idx=TIMBER)
    add_beehive_dome(bm, 0.0, 0.0, 1.35, 0.11, 0.08, segs_u=6, segs_v=1, mat_idx=TIMBER)
    _ws_cyl(bm, (0.0, -0.09, 1.05), (0.0, -0.13, 1.05), 0.08, segs=8, mat=IRON)
    add_box(bm, 0.0, -0.1, 1.12, 0.04, 0.04, 0.06, mat_idx=IRON)
    anchor_tie((0.0, -0.14, 1.05), (0.0, -1.5), (0.0, 1.0))
    _ws_finish(bm, mat_list, "Mesh_HitchingPost", "HitchingPost", "hitching_post")


def build_water_trough(mats):
    """Horse trough for the stable yard (2.4 m along X)."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_plank"], mats["water_clean"], mats["timber_dark"]]
    PLANK, WATER, TIMBER = range(3)
    _water_trough(bm, 0.0, 0.0, PLANK, WATER, TIMBER)
    _ws_finish(bm, mat_list, "Mesh_WaterTrough", "WaterTrough", "water_trough")


def build_hay_rack(mats):
    """Free-standing hay rack (2.4 m along Y) for the yard."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_dark"], mats["timber_plank"], mats["roof_thatch"]]
    TIMBER, PLANK, STRAW = range(3)
    _hay_rack(bm, 0.0, 0.0, TIMBER, PLANK, STRAW)
    _ws_finish(bm, mat_list, "Mesh_HayRack", "HayRack", "hay_rack")


def build_dung_heap(mats):
    """The stable's dung heap (3 x 2.4 m): a plank-walled bay open to -Y, the heap of muck
    and soiled straw in it, a dung fork stuck in the top and a barrow beside it."""
    clear_scene()
    bm = bmesh.new()
    mat_list = [mats["timber_weathered"], mats["dung"], mats["roof_thatch"], mats["timber_dark"],
                mats["iron_wrought"]]
    WEATHER, MUD, STRAW, TIMBER, IRON = range(5)
    W, D, h = 3.0, 2.4, 0.7
    add_box(bm, 0.0, D * 0.5, h * 0.5, W, 0.08, h, mat_idx=WEATHER)
    for sx in (-1.0, 1.0):
        add_box(bm, sx * W * 0.5, 0.0, h * 0.5, 0.08, D, h, mat_idx=WEATHER)
        for y in (-D * 0.5, D * 0.5):
            add_box(bm, sx * W * 0.5, y, h * 0.55, 0.12, 0.12, h * 1.1, mat_idx=TIMBER)
    add_beehive_dome(bm, 0.0, 0.15, 0.0, 1.35, 1.0, segs_u=12, segs_v=4, mat_idx=MUD)
    for (px, py, r) in ((-0.5, -0.4, 0.5), (0.6, -0.2, 0.45), (0.1, 0.5, 0.55)):
        add_beehive_dome(bm, px, py, 0.35, r, 0.35, segs_u=8, segs_v=2, mat_idx=STRAW)
    add_timber_beam(bm, Vector((0.3, 0.2, 0.9)), Vector((0.75, -0.25, 2.0)), width=0.045, depth=0.045, mat_idx=TIMBER)
    for k in (-1, 0, 1):
        add_timber_beam(bm, Vector((0.3 + k * 0.06, 0.2, 0.9)), Vector((0.24 + k * 0.08, 0.27, 0.55)), width=0.02,
                        depth=0.02, mat_idx=IRON)
    # Wheelbarrow: a plank box on one wheel, two handles.
    bx, by = W * 0.5 + 0.8, -0.3
    add_box(bm, bx, by, 0.5, 0.6, 0.8, 0.3, mat_idx=WEATHER)
    _ws_cyl(bm, (bx - 0.05, by - 0.55, 0.22), (bx + 0.05, by - 0.55, 0.22), 0.22, segs=10, mat=TIMBER)
    for sx in (-0.25, 0.25):
        add_timber_beam(bm, Vector((bx + sx, by - 0.5, 0.3)), Vector((bx + sx, by + 0.95, 0.55)), width=0.05, depth=0.05,
                        mat_idx=TIMBER)
        add_box(bm, bx + sx, by + 0.6, 0.15, 0.05, 0.05, 0.3, mat_idx=TIMBER)
    _ws_finish(bm, mat_list, "Mesh_DungHeap", "DungHeap", "dung_heap")

# -------------------------------------------------------------
# 21. Logging Camp & Pit Sawmill (Trak Ciesielski)
# -------------------------------------------------------------
def build_logging_camp(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_weathered"], mats["timber_plank"],
        mats["roof_shingle"], mats["goods_cheese_bread"], mats["roof_thatch"]
    ]

    # Open-sided timber post-and-beam drying shelter: 6.0m x 8.0m
    for px in [-2.8, 2.8]:
        for py in [-3.8, 3.8]:
            add_box(bm, px, py, 1.8, 0.25, 0.25, 3.6, mat_idx=0)
    add_sloped_roof(bm, 0, 0, 3.6, 6.0, 8.0, 2.2, overhang=0.4, mat_idx=3)

    # ELEVATED TWO-MAN PIT-SAW TRESTLE (Trak)
    trestle_x = 5.5
    add_box(bm, trestle_x, 0, 1.0, 1.6, 5.0, 0.2, mat_idx=2) # top sawyer deck
    add_box(bm, trestle_x - 0.7, 0, 0.9, 0.2, 5.0, 1.8, mat_idx=0) # trestle legs
    add_box(bm, trestle_x + 0.7, 0, 0.9, 0.2, 5.0, 1.8, mat_idx=0)
    # Log being sawed into planks on the trestle
    add_cylinder(bm, trestle_x, 0, 2.2, radius=0.35, height=4.5, segs=8, mat_idx=0)
    # Yellow sawdust pile beneath trestle
    add_box(bm, trestle_x, 0, 0.2, 2.2, 4.0, 0.4, mat_idx=4)

    # 3 Stacks of peeled pine logs braced by vertical stakes
    for lx in [-5.5, -5.5]:
        add_box(bm, lx, -1.5, 0.8, 1.8, 5.0, 1.4, mat_idx=1)
        add_box(bm, lx, 3.0, 0.8, 1.8, 4.0, 1.4, mat_idx=1)

    # Chopping tree stumps with felling axes
    add_cylinder(bm, 2.0, -4.5, 0.4, radius=0.45, height=0.8, segs=8, mat_idx=0)
    add_cylinder(bm, -2.0, -4.5, 0.35, radius=0.4, height=0.7, segs=8, mat_idx=0)
    anchor_spot((5.5, -3.3), (0, 1))                            # pit-saw trestle
    anchor_spot((2.0, -5.4), (0, 1))                            # chopping stumps
    anchor_spot((-2.0, -5.4), (0, 1))
    anchor_spot((-4.0, -1.5), (-1, 0))                          # log stacks

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_LoggingCamp")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("LoggingCamp", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "logging_camp")

# -------------------------------------------------------------
# 22. Riverside Harbor Wharves & Trade Basin
# -------------------------------------------------------------
def build_river_harbor(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_plank"], mats["roof_shingle"],
        mats["stone_limestone"], mats["iron_wrought"], mats["flour_sack_cloth"],
        mats["goods_fabrics"]
    ]

    # Oak boardwalk wharf on stilts along river edge: 22m long x 8m wide
    add_box(bm, 0, 0, 0.8, 22.0, 8.0, 0.4, mat_idx=1)
    for px in range(-9, 10, 3):
        for py in [-3.5, 3.5]:
            add_box(bm, px, py, -0.2, 0.35, 0.35, 2.0, mat_idx=0)

    # Moored 14m Clinker-Built River Cog ship (side facing wharf)
    cog_y = -7.0
    add_box(bm, 0, cog_y, 0.5, 14.0, 3.8, 2.2, mat_idx=0) # hull
    add_box(bm, 5.5, cog_y, 1.8, 3.0, 3.8, 1.4, mat_idx=1) # sterncastle
    add_box(bm, 0, cog_y, 5.0, 0.35, 0.35, 8.0, mat_idx=0) # mast
    add_box(bm, 0, cog_y, 7.5, 6.0, 0.15, 0.15, mat_idx=1) # yardarm

    # Cylindrical wooden treadwheel harbor crane
    add_cylinder(bm, -7.0, 1.5, 2.2, radius=1.6, height=3.5, segs=8, mat_idx=0)
    add_box(bm, -7.0, -1.0, 4.2, 0.35, 4.0, 0.35, mat_idx=1) # crane boom

    # Cargo piles on wharf (barrels, crates, grain sacks)
    for bx in [2.0, 3.5, 5.0]:
        add_cylinder(bm, bx, 2.0, 1.4, radius=0.45, height=1.0, segs=8, mat_idx=0)
    add_box(bm, 7.0, 1.5, 1.3, 1.6, 2.0, 1.0, mat_idx=5) # flour sacks
    # Landward side (+Y) of the wharf (the cog lies on the river side, -Y)
    for sx in (-4.0, 3.5, 7.0):
        anchor_spot((sx, 4.7), (0, -1))

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_RiverHarbor")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("RiverHarbor", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "river_harbor")

# -------------------------------------------------------------
# 23. Kraków Gate & Barbican Drawbridge (Brama Krakowska)
# -------------------------------------------------------------
def build_krakow_gate(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["stone_limestone"], mats["copper_patina"],
        mats["timber_dark"], mats["iron_wrought"], mats["roof_tile_red"],
        mats["glass_dark"], mats["timber_plank"], mats["plaster_white"],
        mats["roof_shingle"], mats["gold_sign"]
    ]
    BR, LS, CU, TD, IR, RT, GL, TP, PL, SH, GD = range(11)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z

    # Orientation (as placed by populateCityScene): the curtain wall meets the tower along
    # the model's Y axis, the Kraków road runs through it along X, and +X is outside the town.
    L, W, PW = 10.5, 10.0, 4.4            # depth along the road, width along the wall, passage
    ZS, ZT, TOP = 3.8, 7.0, 17.0           # passage springing, vault top, tower-body top
    hl, hw = L * 0.5, W * 0.5
    _lm_gate_passage(bm, L, W, PW, ZS, ZT, BR, LS, LS)
    anchor_spot((hl + 1.4, PW * 0.5 + 1.0), (0, -1), "guard")   # watch at both portals
    anchor_spot((-hl - 1.4, -PW * 0.5 - 1.0), (0, 1), "guard")

    # Half-raised iron portcullis behind the outer portal; oak leaves opened against the walls
    gx = hl - 0.7
    for k in range(9):
        y = -2.0 + k * 0.5
        add_timber_beam(bm, Vector((gx, y, 2.5)), Vector((gx, y, 6.6)), width=0.1, depth=0.1, mat_idx=IR)
    for z in (2.7, 3.5, 4.3):
        add_timber_beam(bm, Vector((gx, -PW * 0.5, z)), Vector((gx, PW * 0.5, z)), width=0.1, depth=0.1, mat_idx=IR)
    for s in (-1.0, 1.0):
        add_box(bm, -hl + 1.6, s * (PW * 0.5 - 0.08), 1.8, 2.0, 0.12, 3.6, mat_idx=TP)

    # Square Gothic brick body: string courses, blind niches, arrow loops, wall-walk door
    add_box(bm, 0, 0, (ZT + TOP) * 0.5, L, W, TOP - ZT, mat_idx=BR)
    for zb in (ZT, 12.0):
        add_box(bm, 0, 0, zb, L + 0.2, W + 0.2, 0.25, mat_idx=LS)
    for out, along, half in ((X, Y, hl), (-X, Y, hl), (-Y, X, hw), (Y, X, hw)):
        base = out * half
        for o in (-2.4, 2.4):
            _lm_blind(bm, base + along * o + Z * 7.6, along, out, 1.0, 3.2, PL)
        if out.x < 0.5:                   # +X carries the hoarding
            for o in (-2.6, 0.0, 2.6):
                _lm_lancet(bm, base + along * o + Z * 13.4, along, out, 0.28, 1.3, GL, LS, frame=0.1, sill=False)
    _lm_lancet(bm, Vector((0, hw, 8.0)), X, Y, 1.0, 1.9, TP, LS, frame=0.18, sill=False)

    # Gatekeeper's timber hoarding gallery over the highway approach (+X)
    hx0, hx1 = hl, hl + 1.5
    add_box(bm, (hx0 + hx1) * 0.5, 0, 12.7, hx1 - hx0, 7.4, 0.2, mat_idx=TP)
    add_box(bm, hx1 - 0.1, 0, 13.9, 0.2, 7.4, 2.2, mat_idx=TP)
    for s in (-1.0, 1.0):
        add_box(bm, (hx0 + hx1 - 0.2) * 0.5, s * 3.6, 13.9, hx1 - hx0 - 0.2, 0.2, 2.2, mat_idx=TP)
    for yy in (-3.0, 0.0, 3.0):
        add_timber_beam(bm, Vector((hx0, yy, 11.4)), Vector((hx1 - 0.2, yy, 12.6)), width=0.2, depth=0.2, mat_idx=TD)
    for yy in (-3.6, -1.2, 1.2, 3.6):
        add_timber_beam(bm, Vector((hx1, yy, 12.6)), Vector((hx1, yy, 15.05)), width=0.16, depth=0.16, mat_idx=TD)
    for yy in (-2.4, 0.0, 2.4):
        add_box(bm, hx1 + 0.01, yy, 13.9, 0.04, 0.3, 0.8, mat_idx=GL)
    # lean-to roof: one plane wound up/out (a closed slab would put as much area facing down)
    rv = [bm.verts.new(Vector(p)) for p in ((hx0, -3.95, 16.0), (hx1 + 0.35, -3.95, 14.8),
                                             (hx1 + 0.35, 3.95, 14.8), (hx0, 3.95, 16.0))]
    bm.faces.new(rv).material_index = SH
    add_timber_beam(bm, Vector((hx1 + 0.35, -3.95, 14.74)), Vector((hx1 + 0.35, 3.95, 14.74)), width=0.12, depth=0.12, mat_idx=TD)

    # Machicolated corbel table and crenellated parapet
    PO = 0.45
    for s in (-1.0, 1.0):
        for k in range(7):
            add_box(bm, s * (hl + PO * 0.5), -hw + 0.6 + k * (W - 1.2) / 6, TOP - 0.25, PO, 0.35, 0.5, mat_idx=LS)
            add_box(bm, -hl + 0.6 + k * (L - 1.2) / 6, s * (hw + PO * 0.5), TOP - 0.25, 0.35, PO, 0.5, mat_idx=LS)
    _lm_parapet_rect(bm, 0, 0, TOP, L + 2 * PO, W + 2 * PO, 1.1, 0.4, BR, merlon_h=0.9, merlon_w=0.7, pitch=1.45)

    # Octagonal brick belfry and copper-clad helm spire
    r8 = 3.6 / math.cos(math.pi / 8)
    _lm_ngon_prism(bm, 0, 0, TOP, 23.2, r8, 8, BR)
    for k in range(8):
        a = k * math.pi / 4
        out, along = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        if k % 2 == 0:
            _lm_lancet(bm, out * 3.6 + Z * 19.4, along, out, 0.9, 2.2, GL, LS, frame=0.14, mullion=True)
        else:
            _lm_blind(bm, out * 3.6 + Z * 19.4, along, out, 0.6, 2.0, PL)
    _lm_ngon_prism(bm, 0, 0, 23.2, 23.5, r8 + 0.25, 8, LS)
    _lm_spire(bm, 0, 0, 23.5, r8 + 0.35, 10.0, 8, CU, base_cap=False)
    _lm_finial(bm, 0, 0, 33.5, IR, GD, h=1.6)

    # Timber drawbridge on chains over the (dry) moat, with a stone abutment
    bx0, bx1 = hl, hl + 7.5
    add_box(bm, (bx0 + bx1) * 0.5, 0, 0.35, bx1 - bx0, 4.0, 0.3, mat_idx=TP)
    add_box(bm, bx1 + 0.3, 0, 0.3, 0.6, 4.6, 0.6, mat_idx=LS)
    for s in (-1.0, 1.0):
        add_timber_beam(bm, Vector((bx0, s * 1.9, 0.6)), Vector((bx1, s * 1.9, 0.6)), width=0.22, depth=0.22, mat_idx=TD)
        for xx in (bx0 + 0.6, (bx0 + bx1) * 0.5, bx1 - 0.3):
            add_timber_beam(bm, Vector((xx, s * 1.9, 0.7)), Vector((xx, s * 1.9, 1.5)), width=0.12, depth=0.12, mat_idx=TD)
        add_timber_beam(bm, Vector((bx0 + 0.6, s * 1.9, 1.45)), Vector((bx1 - 0.3, s * 1.9, 1.45)), width=0.1, depth=0.1, mat_idx=TD)
        add_timber_beam(bm, Vector((bx1 - 0.3, s * 1.75, 0.7)), Vector((hl + 0.05, s * 2.75, 6.9)), width=0.07, depth=0.07, mat_idx=IR)
        add_box(bm, hl + 0.01, s * 2.75, 6.9, 0.04, 0.3, 0.3, mat_idx=GL)

    _lm_finish(bm, mat_list, "gate_krakow", "GateKrakow")

# -------------------------------------------------------------
# 24. Grodzka Gate (Brama Grodzka)
# -------------------------------------------------------------
def build_grodzka_gate(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["stone_limestone"], mats["roof_tile_red"],
        mats["timber_dark"], mats["iron_wrought"], mats["plaster_white"],
        mats["glass_dark"], mats["timber_plank"], mats["roof_shingle"], mats["gold_sign"]
    ]
    BR, LS, RT, TD, IR, PL, GL, TP, SH, GD = range(10)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z

    # Same orientation as the Kraków Gate: wall along Y, road along X, +X towards Castle Hill.
    L, W, PW = 9.5, 9.0, 4.0
    ZS, ZT, TOP = 3.4, 6.6, 13.6
    hl, hw = L * 0.5, W * 0.5
    _lm_gate_passage(bm, L, W, PW, ZS, ZT, BR, LS, LS, frame=0.4)
    anchor_spot((L * 0.5 + 1.4, PW * 0.5 + 1.0), (0, -1), "guard")
    anchor_spot((-L * 0.5 - 1.4, -PW * 0.5 - 1.0), (0, 1), "guard")

    # Heavy oak portcullis with iron-shod spikes; open gate leaves
    gx = hl - 0.6
    for k in range(8):
        y = -1.75 + k * 0.5
        add_timber_beam(bm, Vector((gx, y, 2.2)), Vector((gx, y, 6.0)), width=0.14, depth=0.14, mat_idx=TD)
        add_timber_beam(bm, Vector((gx, y, 2.0)), Vector((gx, y, 2.2)), width=0.08, depth=0.08, mat_idx=IR)
    for z in (2.4, 3.2, 4.0):
        add_timber_beam(bm, Vector((gx + 0.1, -PW * 0.5, z)), Vector((gx + 0.1, PW * 0.5, z)), width=0.12, depth=0.12, mat_idx=TD)
    for s in (-1.0, 1.0):
        add_box(bm, -hl + 1.5, s * (PW * 0.5 - 0.08), 1.6, 1.8, 0.12, 3.2, mat_idx=TP)

    # Brick body: string courses, blind niches, small lancet windows, wall-walk door
    add_box(bm, 0, 0, (ZT + TOP) * 0.5, L, W, TOP - ZT, mat_idx=BR)
    for zb in (ZT, 10.1):
        add_box(bm, 0, 0, zb, L + 0.2, W + 0.2, 0.25, mat_idx=LS)
    for out, along, half in ((X, Y, hl), (-X, Y, hl), (-Y, X, hw), (Y, X, hw)):
        base = out * half
        if out.y < 0.5:
            for o in (-2.0, 2.0):
                _lm_blind(bm, base + along * o + Z * 6.95, along, out, 0.9, 2.4, PL)
        for o in (-2.6, 0.0, 2.6):
            _lm_lancet(bm, base + along * o + Z * 10.8, along, out, 0.55, 1.1, GL, LS, frame=0.12)
    _lm_lancet(bm, Vector((0, hw, 8.0)), X, Y, 1.0, 1.7, TP, LS, frame=0.18, sill=False)

    # Machicolated overhanging parapet with loops, then a hipped tile roof
    PO = 0.4
    for s in (-1.0, 1.0):
        for k in range(6):
            add_box(bm, s * (hl + PO * 0.5), -hw + 0.6 + k * (W - 1.2) / 5, TOP - 0.25, PO, 0.35, 0.5, mat_idx=LS)
            add_box(bm, -hl + 0.6 + k * (L - 1.2) / 5, s * (hw + PO * 0.5), TOP - 0.25, 0.35, PO, 0.5, mat_idx=LS)
    pw_, pd_ = L + 2 * PO, W + 2 * PO
    ZP = TOP + 1.4
    _lm_parapet_rect(bm, 0, 0, TOP, pw_, pd_, ZP - TOP, 0.4, BR)
    for s in (-1.0, 1.0):
        for o in (-3.0, -1.0, 1.0, 3.0):
            add_box(bm, s * (pw_ * 0.5 + 0.01), o, TOP + 0.75, 0.04, 0.25, 0.6, mat_idx=GL)
            add_box(bm, o, s * (pd_ * 0.5 + 0.01), TOP + 0.75, 0.25, 0.04, 0.6, mat_idx=GL)
    add_box(bm, 0, 0, ZP + 0.05, pw_ + 0.1, pd_ + 0.1, 0.1, mat_idx=LS)       # coping
    r0, r1 = _lm_hip_roof(bm, 0, 0, ZP + 0.1, pw_, pd_, 6.2, RT, overhang=0.35)
    for p in (r0, r1):
        _lm_finial(bm, p.x, p.y, p.z, IR, GD, h=1.2)

    # Octagonal timber toll booth by the outer portal, with counter, scales and toll chest
    bx, by = hl + 1.9, -3.6
    _lm_ngon_prism(bm, bx, by, 0.0, 0.3, 1.5, 8, LS)
    _lm_ngon_prism(bm, bx, by, 0.3, 2.9, 1.3, 8, TP)
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        add_timber_beam(bm, Vector((bx + 1.31 * math.cos(a), by + 1.31 * math.sin(a), 0.3)),
                        Vector((bx + 1.31 * math.cos(a), by + 1.31 * math.sin(a), 2.9)), width=0.14, depth=0.14, mat_idx=TD)
    fl = 1.3 * math.cos(math.pi / 8)
    _lm_lancet(bm, Vector((bx, by - fl, 1.2)), X, -Y, 0.8, 0.9, GL, TD, frame=0.1)
    add_box(bm, bx, by - fl - 0.25, 1.15, 1.1, 0.5, 0.08, mat_idx=TD)                  # counter
    add_timber_beam(bm, Vector((bx, by - fl - 0.3, 1.19)), Vector((bx, by - fl - 0.3, 1.75)), width=0.05, depth=0.05, mat_idx=IR)
    add_timber_beam(bm, Vector((bx - 0.35, by - fl - 0.3, 1.75)), Vector((bx + 0.35, by - fl - 0.3, 1.75)), width=0.04, depth=0.04, mat_idx=IR)
    for sx in (-0.35, 0.35):
        _lm_ngon_prism(bm, bx + sx, by - fl - 0.3, 1.45, 1.5, 0.12, 6, IR)
    _lm_lancet(bm, Vector((bx + fl, by, 0.3)), Y, X, 0.8, 1.6, TD, None)              # door
    add_box(bm, bx + 1.6, by - 1.3, 0.25, 0.6, 0.4, 0.5, mat_idx=IR)                  # toll chest
    _lm_ngon_prism(bm, bx, by, 2.9, 3.0, 1.45, 8, TD)
    _lm_spire(bm, bx, by, 3.0, 1.75, 1.9, 8, SH, base_cap=False)
    _lm_finial(bm, bx, by, 4.9, IR, GD, h=0.6)

    _lm_finish(bm, mat_list, "gate_grodzka", "GateGrodzka")

# -------------------------------------------------------------
# 25. Dominican Monastery & Cloister Garden (Klasztor Dominikanów)
# -------------------------------------------------------------
def build_monastery_cloister(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["brick_gothic"], mats["plaster_white"], mats["roof_tile_red"],
        mats["stone_limestone"], mats["foliage_green"], mats["timber_dark"],
        mats["glass_dark"], mats["timber_plank"], mats["copper_patina"],
        mats["gold_sign"], mats["water_clean"], mats["iron_wrought"]
    ]
    BR, PL, RT, LS, FG, TD, GL, TP, CU, GD, WA, IR = range(12)
    X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), _LM_Z

    # 24 m square quadrangle around a 13 m garth. N/S ranges (dormitory, refectory) are two
    # storeys with crow-stepped gables; E/W ranges are one storey + attic, their roofs running
    # into the N/S roofs. A 2 m vaulted cloister walk with pointed arcades lines the garth.
    O, I, K = 12.0, 6.5, 8.5                    # outer half, garth half, walk back wall
    Z1, ZN, ZE = 3.6, 7.5, 5.0                  # walk ceiling, N/S eaves, E/W eaves
    for s in (-1.0, 1.0):
        add_box(bm, 0, s * (K + O) * 0.5, Z1 * 0.5, 2 * O, O - K, Z1, mat_idx=BR)
        add_box(bm, 0, s * (I + O) * 0.5, (Z1 + ZN) * 0.5, 2 * O, O - I, ZN - Z1, mat_idx=BR)
        add_box(bm, s * (K + O) * 0.5, 0, Z1 * 0.5, O - K, 2 * K, Z1, mat_idx=BR)
        add_box(bm, s * (I + O) * 0.5, 0, (Z1 + ZE) * 0.5, O - I, 2 * I, ZE - Z1, mat_idx=BR)
        add_box(bm, 0, s * (O - 0.425), 0.3, 2 * O + 0.3, 1.15, 0.6, mat_idx=LS)    # outer plinth
        add_box(bm, s * (O - 0.425), 0, 0.3, 1.15, 2 * O + 0.3 - 2.3, 0.6, mat_idx=LS)

    # Cloister arcades (the N/S arcades carry the corner piers)
    piers = [-I - 0.3 + k * (2 * I + 0.6) / 6 for k in range(7)]
    bays = [(a + b) * 0.5 for a, b in zip(piers, piers[1:])]
    for s in (-1.0, 1.0):
        _lm_arcade(bm, (0, s * I, 0), X, -s * Y, piers, 0.6, 0.6, 2.2, Z1, BR, mat_cap=LS)
        _lm_arcade(bm, (s * I, 0, 0), Y, -s * X, piers, 0.6, 0.6, 2.2, Z1, BR, mat_cap=LS, end_piers=False)
        for bx in bays:                                                       # upper-floor cells
            _lm_lancet(bm, Vector((bx, s * I, 4.6)), X, -s * Y, 0.6, 1.2, GL, LS, frame=0.1)
        _lm_lancet(bm, Vector((1.1, s * K, 0.0)), X, -s * Y, 1.2, 2.0, TP, LS, frame=0.18, sill=False)
        _lm_lancet(bm, Vector((s * K, -1.1, 0.0)), Y, -s * X, 1.2, 2.0, TP, LS, frame=0.18, sill=False)

    # Outer facades: buttressed south front with the gate, windows elsewhere
    for bx in (-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5):
        _lm_buttress(bm, (bx, -O), -Y, X, 0.6, [(3.0, 0.8), (2.8, 0.45)], BR)
    for s in (-1.0, 1.0):
        for wx in (-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0):
            _lm_lancet(bm, Vector((wx, s * O, 4.4)), X, s * Y, 0.9, 1.7, GL, LS, frame=0.14)
            if wx != 0.0:
                _lm_lancet(bm, Vector((wx, s * O, 1.0)), X, s * Y, 0.6, 1.0, GL, LS, frame=0.12)
        for wy in (-4.5, -1.5, 1.5, 4.5):
            _lm_lancet(bm, Vector((s * O, wy, 1.0)), Y, s * X, 0.7, 1.4, GL, LS, frame=0.12)
        for wy in (-9.25, 9.25):
            _lm_lancet(bm, Vector((s * O, wy, 4.4)), Y, s * X, 0.9, 1.7, GL, LS, frame=0.14)
    _lm_blind(bm, Vector((0, -O, 0.0)), X, -Y, 2.4, 2.6, LS, proud=0.2)                 # gate portal
    _lm_lancet(bm, Vector((0, -O - 0.2, 0.0)), X, -Y, 1.5, 2.3, TP, LS, frame=0.22, sill=False)
    anchor_door((0.0, -O - 0.2, 0.0), (0, -1), 1.3, h=1.8)
    anchor_spot((-3.0, -O - 1.8), (0, -1), "stand")

    # Roofs: N/S saddles between crow-stepped gables; E/W saddles dying into them
    for s in (-1.0, 1.0):
        _lm_saddle_roof(bm, 0, s * (I + O) * 0.5, ZN, 2 * O - 1.0, O - I, 4.5, 'x', RT, overhang=0.35)
        for sx in (-1.0, 1.0):
            _lm_crow_gable(bm, (sx * (O - 0.5), s * (I + O) * 0.5), Y, sx * X, ZN, O - I, 3, 1.7, BR, PL, thick=0.5)
        _lm_saddle_roof(bm, s * (I + O) * 0.5, 0, ZE, 14.4, O - I, 3.5, 'y', RT, overhang=0.35)

    # Bell turret (sygnaturka) on the south range
    tz = ZN + 4.5
    _lm_ngon_prism(bm, 3.0, -(I + O) * 0.5, tz - 0.8, tz + 1.6, 0.55, 8, CU)
    _lm_spire(bm, 3.0, -(I + O) * 0.5, tz + 1.6, 0.68, 2.8, 8, CU, base_cap=False)
    _lm_finial(bm, 3.0, -(I + O) * 0.5, tz + 4.4, IR, GD, h=0.9, cross=True)

    # Garth: crossing gravel paths, eight raised herb beds, central fountain
    add_box(bm, 0, 0, 0.025, 2 * I, 1.2, 0.05, mat_idx=LS)
    add_box(bm, 0, 0, 0.03, 1.0, 2 * I, 0.06, mat_idx=LS)
    for bi, bx in enumerate((-4.4, -1.5, 1.5, 4.4)):
        for bj, by in enumerate((-3.4, 3.4)):
            add_box(bm, bx, by, 0.2, 2.2, 1.8, 0.4, mat_idx=TD)
            add_box(bm, bx, by, 0.45, 2.0, 1.6, 0.1, mat_idx=FG)
            for ci, cx in enumerate((-0.6, 0.0, 0.6)):
                for cj, cy in enumerate((-0.4, 0.4)):
                    hgt = 0.18 + 0.12 * ((bi * 3 + bj * 5 + ci * 2 + cj * 7) % 4)
                    add_box(bm, bx + cx, by + cy, 0.5 + hgt * 0.5, 0.42, 0.42, hgt, mat_idx=FG)
    _lm_ngon_prism(bm, 0, 0, 0.0, 0.7, 1.35, 8, LS)
    _lm_ngon_prism(bm, 0, 0, 0.55, 0.75, 1.12, 8, WA)
    _lm_ngon_prism(bm, 0, 0, 0.75, 1.9, 0.18, 8, LS)
    _lm_ngon_prism(bm, 0, 0, 1.5, 1.7, 0.55, 8, LS, r_top=0.62)

    _lm_finish(bm, mat_list, "monastery_cloister", "MonasteryCloister")

# -------------------------------------------------------------
# 26. Castle Archery & Training Yard (Strzelnica Zamkowa)
# -------------------------------------------------------------
def build_archery_yard(mats):
    clear_scene()
    bm = bmesh.new()

    mat_list = [
        mats["timber_dark"], mats["timber_plank"], mats["roof_thatch"],
        mats["awning_red_white"], mats["iron_wrought"], mats["stone_limestone"]
    ]

    # Perimeter split-rail fence: 14m wide x 22m long
    add_box(bm, 0, -10.0, 0.6, 14.0, 0.15, 0.8, mat_idx=0)
    for sx in (-1.0, 1.0):                         # +Y fence with a 2.4 m gate gap (walk-in)
        add_box(bm, sx * 4.1, 10.0, 0.6, 5.8, 0.15, 0.8, mat_idx=0)
    anchor_spot((2.5, -5.4), (0, 1))               # shooting line, targets downrange (+Y)
    anchor_spot((0.8, -5.4), (0, 1))
    anchor_spot((-2.5, 0.6), (0, 1))               # quintain
    anchor_spot((-3.7, -6.5), (-1, 0), "guard")    # weapon rack
    for px in [-6.8, 6.8]:
        add_box(bm, px, 0, 0.6, 0.15, 20.0, 0.8, mat_idx=0)

    # Barracks lean-to shelter shed at rear (-Y)
    add_box(bm, 0, -8.5, 1.8, 8.0, 3.5, 3.6, mat_idx=1)
    add_box(bm, 0, -8.5, 3.8, 8.4, 4.0, 0.2, mat_idx=2)

    # 3 Circular coiled straw archery targets on wooden tripods at 6m, 12m, 18m
    for ty in [-2.0, 3.0, 8.0]:
        tx = 2.5
        # Tripod legs
        add_box(bm, tx - 0.4, ty, 0.8, 0.1, 0.1, 1.6, mat_idx=0)
        add_box(bm, tx + 0.4, ty, 0.8, 0.1, 0.1, 1.6, mat_idx=0)
        add_box(bm, tx, ty + 0.4, 0.8, 0.1, 0.1, 1.6, mat_idx=0)
        # Straw target disc with red bullseye
        add_cylinder(bm, tx, ty - 0.1, 1.4, radius=0.6, height=0.15, segs=8, mat_idx=1)
        add_cylinder(bm, tx, ty - 0.15, 1.4, radius=0.25, height=0.08, segs=8, mat_idx=3)

    # Spinning wooden quintain dummy on pivot pole
    add_cylinder(bm, -2.5, 2.0, 1.1, radius=0.15, height=2.2, segs=6, mat_idx=0) # pole
    add_box(bm, -2.5, 2.0, 1.6, 1.8, 0.15, 0.15, mat_idx=1) # crossbar
    add_box(bm, -3.3, 2.0, 1.6, 0.1, 0.6, 0.6, mat_idx=1) # shield target
    add_cylinder(bm, -1.7, 2.0, 1.4, radius=0.2, height=0.5, segs=6, mat_idx=4) # counter sandbag

    # Vertical crossbow and polearm rack
    add_box(bm, -4.5, -6.5, 1.0, 0.2, 2.4, 1.8, mat_idx=0)
    add_box(bm, -4.5, -6.5, 1.2, 0.1, 2.0, 1.2, mat_idx=4) # weapons

    bm.normal_update()
    mesh = bpy.data.meshes.new("Mesh_ArcheryYard")
    bm.to_mesh(mesh)
    bm.free()
    for m in mat_list: mesh.materials.append(m)
    obj = bpy.data.objects.new("ArcheryYard", mesh)
    bpy.context.collection.objects.link(obj)
    export_object(obj, "archery_yard")

# -------------------------------------------------------------
# Main Execution: Compiling All 28 Historical 3D Assets
# -------------------------------------------------------------
# -------------------------------------------------------------
# Interior furniture (M6): one node per prop ("prop_bed", ...), each standing on the floor
# at the origin with its front (where you stand or sit to use it) toward -Y. Sizes match
# PROPS. Houses place them through furnish(); the runtime draws them only in a building
# you are looking into.
# -------------------------------------------------------------
def build_interior_props(mats):
    clear_scene()
    mat_list = [
        mats["timber_dark"],        # 0
        mats["timber_plank"],       # 1
        mats["roof_thatch"],        # 2  straw
        mats["flour_sack_cloth"],   # 3  linen
        mats["cloth_madder"],       # 4  blanket
        mats["cloth_indigo"],       # 5
        mats["stone_limestone"],    # 6
        mats["fire_orange"],        # 7
        mats["iron_wrought"],       # 8
        mats["soot_black"],         # 9
        mats["pottery_terracotta"], # 10
        mats["wood_end_grain"],     # 11
        mats["tannin_water"],       # 12
        mats["hide_leather"],       # 13
        mats["bread_golden"],       # 14
        mats["clay_mound"],         # 15
        mats["birch_bark"],         # 16
    ]
    V = Vector

    def bed(bm):
        for sx in (-0.7, 0.7):
            add_box(bm, sx, 0.95, 0.45, 0.1, 0.1, 0.9, mat_idx=0)        # head posts
            add_box(bm, sx, -0.95, 0.3, 0.1, 0.1, 0.6, mat_idx=0)        # foot posts
            add_box(bm, sx, 0.0, 0.32, 0.06, 1.8, 0.22, mat_idx=1)       # side boards
        add_box(bm, 0.0, 0.97, 0.62, 1.3, 0.06, 0.5, mat_idx=1)          # headboard
        add_box(bm, 0.0, -0.97, 0.38, 1.3, 0.06, 0.24, mat_idx=1)        # footboard
        add_box(bm, 0.0, 0.0, 0.23, 1.34, 1.84, 0.06, mat_idx=1)         # bottom boards
        add_box(bm, 0.0, 0.0, 0.38, 1.34, 1.84, 0.24, mat_idx=2)         # straw tick
        add_box(bm, 0.0, -0.25, 0.51, 1.38, 1.3, 0.05, mat_idx=4)        # blanket
        add_box(bm, 0.0, 0.7, 0.53, 1.1, 0.34, 0.1, mat_idx=3)           # bolster

    def pallet(bm):
        add_box(bm, 0.0, 0.0, 0.06, 0.82, 1.92, 0.12, mat_idx=2)
        add_box(bm, 0.0, -0.3, 0.13, 0.84, 1.1, 0.04, mat_idx=13)        # sheepskin / rough blanket
        add_box(bm, 0.0, 0.72, 0.15, 0.6, 0.3, 0.08, mat_idx=3)

    def table(bm):
        add_box(bm, 0.0, 0.0, 0.76, 2.0, 0.8, 0.06, mat_idx=1)
        for sx in (-0.75, 0.75):
            for sy in (-0.28, 0.28):
                add_timber_beam(bm, V((sx, sy, 0.0)), V((sx, 0.0, 0.73)), width=0.09, depth=0.09, mat_idx=0)
        add_box(bm, 0.0, 0.0, 0.3, 1.5, 0.08, 0.08, mat_idx=0)            # stretcher
        for sy in (-0.66, 0.66):
            add_box(bm, 0.0, sy, 0.44, 1.8, 0.3, 0.05, mat_idx=1)        # benches
            for sx in (-0.75, 0.75):
                add_box(bm, sx, sy, 0.21, 0.06, 0.24, 0.42, mat_idx=0)
        _ws_pot(bm, -0.4, 0.05, 0.79, "jug", 10, s=0.7)
        _ws_pot(bm, 0.3, -0.1, 0.79, "bowl", 10)
        _ws_pot(bm, 0.65, 0.12, 0.79, "bowl", 10)
        add_beehive_dome(bm, 0.0, 0.15, 0.79, 0.14, 0.09, segs_u=8, segs_v=2, mat_idx=14)

    def hearth(bm):
        add_box(bm, 0.0, 0.0, 0.15, 1.4, 1.2, 0.3, mat_idx=6)
        add_box(bm, 0.0, 0.0, 0.31, 0.9, 0.75, 0.03, mat_idx=9)          # ash bed
        add_timber_beam(bm, V((-0.3, -0.2, 0.36)), V((0.3, 0.2, 0.36)), width=0.09, depth=0.09, mat_idx=7)
        add_timber_beam(bm, V((-0.3, 0.2, 0.36)), V((0.3, -0.2, 0.36)), width=0.09, depth=0.09, mat_idx=7)
        for a in (0.0, 2.1, 4.2):                                       # iron tripod and pot
            add_timber_beam(bm, V((math.cos(a) * 0.5, math.sin(a) * 0.45, 0.3)), V((0.0, 0.0, 1.15)),
                            width=0.035, depth=0.035, mat_idx=8)
        _ws_cyl(bm, (0.0, 0.0, 1.15), (0.0, 0.0, 0.62), 0.012, segs=4, mat=8)
        _ws_lathe(bm, 0.0, 0.0, 0.45, [(0.1, 0.0), (0.22, 0.06), (0.24, 0.2), (0.2, 0.28)], 10, 9)
        add_prop_firewood_pile(bm, cx=0.5, cy=0.42, cz=0.3, w=0.4, d=0.3, h=0.25, mat_bark=16, mat_end=11)

    def workbench(bm):
        add_box(bm, 0.0, 0.0, 0.82, 1.8, 0.7, 0.08, mat_idx=1)
        for sx in (-0.8, 0.8):
            for sy in (-0.28, 0.28):
                add_box(bm, sx, sy, 0.39, 0.08, 0.08, 0.78, mat_idx=0)
        add_box(bm, 0.0, 0.0, 0.18, 1.6, 0.6, 0.04, mat_idx=1)           # lower shelf
        add_box(bm, 0.75, -0.25, 0.92, 0.18, 0.2, 0.14, mat_idx=8)       # vise
        add_box(bm, -0.4, 0.05, 0.92, 0.5, 0.22, 0.12, mat_idx=11)       # work piece
        add_timber_beam(bm, V((0.1, 0.1, 0.89)), V((0.4, 0.2, 0.89)), width=0.04, depth=0.04, mat_idx=0)
        add_box(bm, 0.43, 0.21, 0.9, 0.08, 0.14, 0.08, mat_idx=8)        # hammer head
        add_box(bm, -0.3, 0.1, 0.25, 0.6, 0.35, 0.1, mat_idx=13)         # leather / offcuts

    def kneading(bm):
        add_box(bm, 0.0, 0.0, 0.62, 1.8, 0.65, 0.04, mat_idx=1)          # trough bottom
        for sy in (-0.3, 0.3):
            add_box(bm, 0.0, sy, 0.75, 1.8, 0.05, 0.3, mat_idx=1)
        for sx in (-0.88, 0.88):
            add_box(bm, sx, 0.0, 0.75, 0.05, 0.65, 0.3, mat_idx=1)
            for sy in (-0.25, 0.25):
                add_box(bm, sx * 0.9, sy, 0.3, 0.08, 0.08, 0.6, mat_idx=0)
        add_beehive_dome(bm, -0.3, 0.0, 0.64, 0.45, 0.16, segs_u=10, segs_v=2, mat_idx=3)   # dough
        add_beehive_dome(bm, 0.45, 0.0, 0.64, 0.3, 0.12, segs_u=8, segs_v=2, mat_idx=3)

    def loom(bm):
        for sx in (-0.7, 0.7):
            for sy in (-0.7, 0.7):
                add_box(bm, sx, sy, 0.85, 0.09, 0.09, 1.7, mat_idx=0)
            add_box(bm, sx, 0.0, 1.66, 0.09, 1.5, 0.08, mat_idx=0)
            add_box(bm, sx, 0.0, 0.2, 0.09, 1.5, 0.08, mat_idx=0)
        _ws_cyl(bm, (-0.66, 0.65, 1.0), (0.66, 0.65, 1.0), 0.08, segs=8, mat=1)   # warp beam
        _ws_cyl(bm, (-0.66, -0.6, 0.85), (0.66, -0.6, 0.85), 0.1, segs=8, mat=4)  # cloth beam
        add_timber_beam(bm, V((0.0, 0.62, 1.0)), V((0.0, -0.55, 0.9)), width=1.2, depth=0.01, mat_idx=3)   # warp
        add_box(bm, 0.0, 0.0, 1.45, 1.35, 0.06, 0.06, mat_idx=0)         # heddle bar
        add_box(bm, 0.0, -0.95, 0.42, 1.2, 0.25, 0.05, mat_idx=1)        # seat plank
        for sx in (-0.5, 0.5):
            add_box(bm, sx, -0.95, 0.2, 0.06, 0.2, 0.4, mat_idx=0)

    def wheel(bm):
        _ws_cyl(bm, (0.0, 0.0, 0.12), (0.0, 0.0, 0.22), 0.42, segs=12, mat=1)
        _ws_cyl(bm, (0.0, 0.0, 0.22), (0.0, 0.0, 0.76), 0.05, segs=6, mat=0)
        _ws_cyl(bm, (0.0, 0.0, 0.76), (0.0, 0.0, 0.82), 0.25, segs=10, mat=1)
        _ws_lathe(bm, 0.0, 0.0, 0.82, [(0.13, 0.0), (0.16, 0.1), (0.11, 0.22)], 8, 15)
        add_box(bm, 0.0, 0.42, 0.45, 0.9, 0.3, 0.05, mat_idx=1)          # table board behind
        for sx in (-0.4, 0.4):
            add_box(bm, sx, 0.42, 0.22, 0.06, 0.25, 0.44, mat_idx=0)
        _ws_pot(bm, 0.25, 0.42, 0.48, "bowl", 10)
        _ws_pot(bm, -0.25, 0.42, 0.48, "jug", 10, s=0.6)

    def vat(bm):
        _ws_tub(bm, 0.0, 0.0, 0.0, 0.62, 0.85, mat_wood=1, mat_fill=12, mat_hoop=8, segs=14, fill=0.8)
        add_timber_beam(bm, V((0.25, -0.1, 0.5)), V((0.5, -0.55, 1.6)), width=0.05, depth=0.05, mat_idx=0)

    def mash_tun(bm):
        _ws_tub(bm, 0.0, 0.0, 0.0, 0.82, 1.05, mat_wood=1, mat_fill=12, mat_hoop=8, segs=16, fill=0.78)
        add_timber_beam(bm, V((-0.2, 0.1, 0.7)), V((-0.55, -0.6, 1.75)), width=0.06, depth=0.06, mat_idx=0)
        add_box(bm, -0.18, 0.12, 0.66, 0.14, 0.04, 0.3, mat_idx=0)       # paddle blade

    def chest(bm):
        add_box(bm, 0.0, 0.0, 0.22, 1.0, 0.55, 0.44, mat_idx=1)
        add_box(bm, 0.0, 0.0, 0.48, 1.04, 0.59, 0.08, mat_idx=1)         # lid
        for sx in (-0.32, 0.32):
            add_box(bm, sx, 0.0, 0.26, 0.06, 0.6, 0.5, mat_idx=8)        # iron straps
        add_box(bm, 0.0, -0.3, 0.38, 0.1, 0.03, 0.1, mat_idx=8)          # hasp

    def shelf(bm):
        for sx in (-0.58, 0.58):
            add_box(bm, sx, 0.0, 0.9, 0.05, 0.45, 1.8, mat_idx=0)
        add_box(bm, 0.0, 0.2, 0.9, 1.16, 0.04, 1.8, mat_idx=1)           # back
        for k, z in enumerate((0.05, 0.6, 1.15, 1.7)):
            add_box(bm, 0.0, 0.0, z, 1.16, 0.42, 0.04, mat_idx=1)
            if k < 3:
                for i, kind in enumerate(("jug", "bowl", "jar")):
                    _ws_pot(bm, -0.35 + i * 0.35, 0.02, z + 0.02, kind if (i + k) % 2 else "bowl", 10, s=0.55)

    def barrel(bm):
        _ws_barrel(bm, 0.0, 0.0, 0.0, r=0.36, h=0.9, mat_wood=1, mat_hoop=8)

    def sacks(bm):
        add_prop_flour_sacks(bm, [(-0.33, 0.0, 0.0, 0), (0.33, 0.02, 0.0, 0)], mat_sack=3)

    def stall(bm):
        # 1.95 x 3.2, open front at -Y. Partition boards on the +X side (high at the manger,
        # stepping down toward the aisle), a post at its front end, manger and hay rack at the
        # back, straw bedding, a tie ring in the back wall.
        hw, hd = 0.975, 1.6
        add_box(bm, 0.0, 0.05, 0.03, 1.9, 3.05, 0.06, mat_idx=2)                    # straw bed
        add_box(bm, hw, 0.35, 0.8, 0.06, 2.5, 1.6, mat_idx=1)                       # partition
        add_box(bm, hw, -1.2, 0.6, 0.06, 0.3, 1.2, mat_idx=1)                       # its low front end
        add_box(bm, hw, -1.45, 0.75, 0.14, 0.14, 1.5, mat_idx=0)                    # front post
        add_box(bm, hw, 0.35, 1.62, 0.1, 2.5, 0.06, mat_idx=0)                      # top rail
        add_box(bm, hw, 1.55, 1.1, 0.14, 0.14, 2.2, mat_idx=0)                      # back post
        # Manger: plank trough on two legs, hay in it, a slatted rack above.
        add_box(bm, 0.0, 1.35, 0.72, 1.3, 0.45, 0.06, mat_idx=1)
        for sy, d in ((1.13, 0.06), (1.57, 0.06)):
            add_box(bm, 0.0, sy, 0.85, 1.3, d, 0.3, mat_idx=1)
        for sx in (-0.6, 0.6):
            add_box(bm, sx, 1.35, 0.36, 0.08, 0.4, 0.72, mat_idx=0)
        add_box(bm, 0.0, 1.35, 0.9, 1.18, 0.36, 0.08, mat_idx=2)
        for i in range(7):
            sx = -0.54 + i * 0.18
            add_timber_beam(bm, V((sx, 1.55, 1.05)), V((sx, 1.2, 1.75)), width=0.035, depth=0.035, mat_idx=0)
        add_box(bm, 0.0, 1.2, 1.75, 1.2, 0.06, 0.06, mat_idx=0)
        add_box(bm, 0.0, 1.45, 1.4, 1.1, 0.2, 0.3, mat_idx=2)                       # hay in the rack
        _ws_cyl(bm, (0.5, 1.58, 1.25), (0.5, 1.5, 1.25), 0.06, segs=8, mat=8)        # tie ring

    def saddle_rack(bm):
        # Wall rack: two posts, a pole with two saddles astride it, bridles on pegs above.
        for sx in (-0.65, 0.65):
            add_box(bm, sx, 0.15, 0.6, 0.08, 0.08, 1.2, mat_idx=0)
        add_timber_beam(bm, V((-0.65, -0.05, 1.05)), V((0.65, -0.05, 1.05)), width=0.08, depth=0.08, mat_idx=0)
        for sx in (-0.35, 0.35):
            add_beehive_dome(bm, sx, -0.05, 1.04, 0.24, 0.12, segs_u=8, segs_v=2, mat_idx=13)       # seat
            add_box(bm, sx, -0.05, 0.9, 0.5, 0.42, 0.2, mat_idx=13)                                  # skirts
            add_box(bm, sx, -0.05, 0.86, 0.56, 0.5, 0.04, mat_idx=4)                                 # cloth
            add_box(bm, sx - 0.2, -0.05, 0.6, 0.03, 0.03, 0.5, mat_idx=13)                           # stirrup leathers
            add_box(bm, sx - 0.2, -0.05, 0.36, 0.1, 0.05, 0.06, mat_idx=8)                           # stirrup
        add_box(bm, 0.0, 0.22, 1.7, 1.4, 0.04, 0.12, mat_idx=1)                                      # peg board
        for sx in (-0.45, 0.0, 0.45):
            add_box(bm, sx, 0.15, 1.7, 0.04, 0.12, 0.04, mat_idx=0)
            add_box(bm, sx, 0.18, 1.45, 0.05, 0.03, 0.45, mat_idx=13)                                # bridle
            add_box(bm, sx, 0.18, 1.22, 0.12, 0.03, 0.03, mat_idx=8)                                 # bit

    def hay(bm):
        # A heap of loose hay 1.6 x 1.2, a fork stuck in it.
        add_box(bm, 0.0, 0.0, 0.25, 1.5, 1.1, 0.5, mat_idx=2)
        add_beehive_dome(bm, 0.0, 0.0, 0.5, 0.65, 0.45, segs_u=10, segs_v=3, mat_idx=2)
        add_timber_beam(bm, V((0.3, -0.2, 0.6)), V((0.55, -0.45, 1.7)), width=0.04, depth=0.04, mat_idx=0)

    def plank_wall(bm):
        # 1.4 m of plank partition up to the loft floor (2.75 m): boards and a head beam.
        add_box(bm, 0.0, 0.0, 1.35, 1.4, 0.06, 2.7, mat_idx=1)
        add_box(bm, 0.0, 0.0, 2.68, 1.4, 0.14, 0.14, mat_idx=0)
        add_box(bm, 0.0, 0.0, 0.08, 1.4, 0.12, 0.16, mat_idx=0)

    def ladder(bm):
        # One metre of ladder; the runtime stacks as many as a storey needs.
        for sx in (-0.27, 0.27):
            add_box(bm, sx, 0.0, 0.5, 0.07, 0.07, 1.0, mat_idx=0)
        for z in (0.17, 0.5, 0.83):
            add_box(bm, 0.0, 0.0, z, 0.5, 0.05, 0.05, mat_idx=0)

    objs = []
    for name, make in (("bed", bed), ("pallet", pallet), ("table", table), ("hearth", hearth),
                       ("workbench", workbench), ("kneading", kneading), ("loom", loom), ("wheel", wheel),
                       ("vat", vat), ("mash_tun", mash_tun), ("chest", chest), ("shelf", shelf),
                       ("barrel", barrel), ("sacks", sacks), ("ladder", ladder), ("stall", stall),
                       ("saddle_rack", saddle_rack), ("hay", hay), ("plank_wall", plank_wall)):
        bm = bmesh.new()
        make(bm)
        bm.normal_update()
        mesh = bpy.data.meshes.new(f"Mesh_prop_{name}")
        bm.to_mesh(mesh)
        bm.free()
        for m in mat_list:
            mesh.materials.append(m)
        obj = bpy.data.objects.new(f"prop_{name}", mesh)
        bpy.context.collection.objects.link(obj)
        add_world_uvs(obj)
        objs.append(obj)

    scene = bpy.context.scene
    if "anchors" in scene:
        del scene["anchors"]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    filepath = os.path.join(OUTPUT_DIR, "interior_props.glb")
    bpy.ops.export_scene.gltf(filepath=filepath, export_format='GLB', use_selection=True,
                              export_apply=True, export_extras=True)
    print(f"Exported: {filepath} ({os.path.getsize(filepath):,} bytes)")


# -------------------------------------------------------------
# Story items (RPG M3, docs/rpg_plan.md): the case's items I1-I18 (docs/story/case_drowned_scribe.md
# section 8), one node per item ("item_I1", ...), plus the fixed hotspot props the tutorial uses
# ("spot_desk", "spot_chest", "spot_chest_open", "spot_register"). Every node stands on its base
# at the origin, real size; the runtime places them through the static batches (src/game/
# hotspots.ts, story/items.json, items a little enlarged to be seen), turns them in the satchel
# and renders their icons. Only materials the town already has (same names and values), so the
# batches they join exist already: no new draw calls.
# -------------------------------------------------------------
def build_items(mats):
    clear_scene()
    mat_list = [
        mats["flour_sack_cloth"],   # 0  parchment, linen
        mats["dye_madder"],         # 1  red sealing wax
        mats["timber_dark"],        # 2
        mats["timber_plank"],       # 3
        mats["iron_wrought"],       # 4
        mats["iron_steel"],         # 5  silver, steel
        mats["gold_sign"],          # 6  gold
        mats["hide_leather"],       # 7
        create_mat("Rope", (0.42, 0.34, 0.22), roughness=0.95),   # 8 cord, thread, string
        mats["plaster_cream"],      # 9 horn (the town's cream plaster: an OxHorn of its own was a batch the whole town did not draw, +1 call; RPG M6)
        mats["glass_dark"],         # 10
        mats["bread_golden"],       # 11
        mats["cloth_madder"],       # 12 scarlet broadcloth
        create_mat("RiverStone", (0.30, 0.30, 0.29), roughness=0.92),  # 13 lead
        mats["wood_end_grain"],     # 14 beads
        mats["plaster_white"],      # 15 candle wax
        mats["soot_black"],         # 16
        mats["hide_raw"],           # 17 water-stained paper
        mats["tannin_water"],       # 18 stain, ink
        mats["pottery_terracotta"], # 19
        mats["birch_bark"],         # 20 bright silver (coins)
        mats["dung"],               # 21 dark worn leather
        create_mat("FurnaceClay", (0.34, 0.20, 0.11), roughness=0.9),  # 22 fresh-dug earth (the ironworks' clay)
        mats["stone_limestone"],    # 23 a headstone
    ]
    PAPER, WAX, DARK, PLANK, IRON, STEEL, GOLD, LEATHER, CORD, HORN, GLASS, BREAD, SCARLET, LEAD, BEAD, CANDLE, SOOT, STAINED, INK, CLAY, SILVER, OLDLEATHER, EARTH, STONE = range(24)
    V = Vector

    def ring(bm, c, r, tube, axis=(0, 0, 1), segs=12, mat=IRON):
        """A torus of straight segments: centre c, radius r, around `axis`."""
        a = V(axis).normalized()
        ref = V((1, 0, 0)) if abs(a.x) < 0.9 else V((0, 1, 0))
        u = a.cross(ref).normalized()
        w = a.cross(u)
        pts = [V(c) + (u * math.cos(2 * math.pi * i / segs) + w * math.sin(2 * math.pi * i / segs)) * r for i in range(segs)]
        for i in range(segs):
            add_timber_beam(bm, pts[i], pts[(i + 1) % segs], width=tube, depth=tube, mat_idx=mat)

    def seal(bm, x, y, z, r=0.022, mat=WAX):
        _ws_cyl(bm, (x, y, z), (x, y, z + 0.006), r, segs=10, mat=mat)
        _ws_cyl(bm, (x, y, z + 0.006), (x, y, z + 0.009), r * 0.6, segs=8, mat=mat)

    def key(bm, x, y, z, length=0.11, rot=0.0, mat=IRON):
        """A lying key: bow ring, shaft, bit, along the direction rot (radians) in the ground plane."""
        d = V((math.cos(rot), math.sin(rot), 0.0))
        s = V((-d.y, d.x, 0.0))
        p = V((x, y, z + 0.006))
        ring(bm, p, 0.018, 0.007, axis=(0, 0, 1), segs=8, mat=mat)
        add_timber_beam(bm, p + d * 0.018, p + d * length, width=0.008, depth=0.008, mat_idx=mat)
        add_timber_beam(bm, p + d * (length - 0.02) + s * 0.002, p + d * (length - 0.02) + s * 0.022, width=0.016, depth=0.006, mat_idx=mat)
        add_timber_beam(bm, p + d * (length - 0.004), p + d * (length - 0.004) + s * 0.016, width=0.008, depth=0.006, mat_idx=mat)

    def coin(bm, x, y, z, r, mat, tilt=0.0):
        _ws_cyl(bm, (x, y, z), (x + tilt * 0.3, y, z + 0.0028), r, segs=12, mat=mat)

    # ---- the items (I1-I18) ----
    def i1(bm):  # letter of appointment: folded parchment, the wojt's seal on a ribbon
        add_box(bm, 0.0, 0.0, 0.005, 0.22, 0.15, 0.01, mat_idx=PAPER)
        add_box(bm, 0.0, -0.025, 0.0105, 0.22, 0.004, 0.001, mat_idx=STAINED)        # the fold
        add_box(bm, 0.0, 0.0, 0.011, 0.025, 0.2, 0.002, mat_idx=SCARLET)            # ribbon
        add_box(bm, 0.0, -0.11, 0.003, 0.02, 0.07, 0.002, mat_idx=SCARLET)          # its tail
        seal(bm, 0.0, -0.13, 0.002, r=0.026)

    def i2(bm):  # Mikolaj's letter: smaller, tied with string, a broken brown seal
        add_box(bm, 0.0, 0.0, 0.004, 0.17, 0.11, 0.008, mat_idx=PAPER)
        add_box(bm, 0.03, 0.0, 0.009, 0.004, 0.115, 0.002, mat_idx=CORD)
        add_box(bm, 0.0, 0.0, 0.009, 0.175, 0.004, 0.002, mat_idx=CORD)
        seal(bm, -0.035, 0.01, 0.008, r=0.016, mat=DARK)
        add_box(bm, -0.05, 0.02, 0.0085, 0.012, 0.01, 0.003, mat_idx=DARK)          # a broken flake
        for k in range(3):                                                         # lines of a hand
            add_box(bm, 0.025, 0.035 - k * 0.012, 0.0085, 0.07, 0.003, 0.0006, mat_idx=INK)

    def i3(bm):  # spectacles: two riveted horn rims with lenses, a pin through the joint
        for sx in (-0.03, 0.03):
            ring(bm, (sx, 0.0, 0.024), 0.022, 0.006, axis=(0, 1, 0), segs=12, mat=HORN)
            _ws_cyl(bm, (sx, -0.002, 0.024), (sx, 0.002, 0.024), 0.019, segs=12, mat=GLASS)
            add_timber_beam(bm, V((sx, 0.0, 0.002)), V((sx * 0.4, 0.0, 0.003)), width=0.006, depth=0.004, mat_idx=HORN)  # handles
        add_timber_beam(bm, V((-0.008, 0.0, 0.003)), V((0.0, 0.0, 0.03)), width=0.008, depth=0.006, mat_idx=HORN)
        add_timber_beam(bm, V((0.008, 0.0, 0.003)), V((0.0, 0.0, 0.03)), width=0.008, depth=0.006, mat_idx=HORN)
        _ws_cyl(bm, (0.0, -0.006, 0.006), (0.0, 0.006, 0.006), 0.004, segs=6, mat=IRON)  # the rivet

    def i4(bm):  # broken lantern: iron cage, horn panes (one gone), cone top, bent ring
        h, r = 0.24, 0.075
        _ws_cyl(bm, (0, 0, 0.0), (0, 0, 0.02), r + 0.01, segs=8, mat=IRON)
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            add_timber_beam(bm, V((math.cos(a) * r, math.sin(a) * r, 0.02)), V((math.cos(a) * r, math.sin(a) * r, h)),
                            width=0.01, depth=0.01, mat_idx=IRON)
        for k in range(3):                                                         # three panes left
            a = k * math.pi / 2
            add_box(bm, math.cos(a) * r * 0.72, math.sin(a) * r * 0.72, h * 0.5, 0.004 + abs(math.sin(a)) * 0.09,
                    0.004 + abs(math.cos(a)) * 0.09, h * 0.8, mat_idx=HORN)
        _ws_lathe(bm, 0, 0, h, [(r + 0.01, 0.0), (0.03, 0.07), (0.012, 0.09)], 8, IRON)
        ring(bm, (0.0, 0.0, h + 0.12), 0.03, 0.008, axis=(1, 0.3, 0), segs=8, mat=IRON)
        _ws_cyl(bm, (0, 0, 0.02), (0, 0, 0.06), 0.012, segs=6, mat=CANDLE)          # a candle stub

    def i5(bm):  # register keys: two big keys on an iron ring, a leather tag
        ring(bm, (0.0, 0.0, 0.006), 0.035, 0.008, segs=12)
        key(bm, 0.035, 0.0, 0.0, length=0.13, rot=0.25)
        key(bm, 0.025, -0.025, 0.0, length=0.12, rot=-0.6)
        add_box(bm, -0.05, 0.02, 0.004, 0.04, 0.03, 0.006, mat_idx=LEATHER)

    def i6(bm):  # wax tablet and stylus: a wooden frame, dark wax, scratched lines; a bronze stylus
        add_box(bm, 0.0, 0.0, 0.008, 0.16, 0.11, 0.016, mat_idx=PLANK)
        add_box(bm, 0.0, 0.0, 0.0165, 0.13, 0.08, 0.002, mat_idx=SOOT)
        for k in range(3):
            add_box(bm, -0.01, 0.025 - k * 0.018, 0.018, 0.08 - k * 0.02, 0.003, 0.0008, mat_idx=CANDLE)
        add_timber_beam(bm, V((-0.07, -0.07, 0.006)), V((0.08, -0.06, 0.006)), width=0.006, depth=0.006, mat_idx=STEEL)
        add_box(bm, -0.074, -0.0702, 0.006, 0.008, 0.012, 0.004, mat_idx=STEEL)    # the flat end, for smoothing

    def i7(bm):  # Mikolaj's purse: a leather pouch, drawstring, flap
        _ws_lathe(bm, 0, 0, 0.0, [(0.04, 0.0), (0.065, 0.025), (0.06, 0.06), (0.03, 0.085), (0.035, 0.095)], 10, LEATHER)
        ring(bm, (0.0, 0.0, 0.085), 0.034, 0.006, segs=10, mat=CORD)
        add_timber_beam(bm, V((0.03, 0.0, 0.085)), V((0.09, 0.02, 0.01)), width=0.005, depth=0.005, mat_idx=CORD)

    def i8(bm):  # wet sealed note: small, crumpled flat, stained, the wax still whole
        add_box(bm, 0.0, 0.0, 0.004, 0.12, 0.08, 0.008, mat_idx=STAINED)
        add_box(bm, 0.02, 0.01, 0.0085, 0.06, 0.04, 0.001, mat_idx=INK)            # the water mark
        add_box(bm, -0.01, -0.015, 0.0082, 0.05, 0.03, 0.001, mat_idx=PAPER)
        seal(bm, -0.03, 0.0, 0.008, r=0.016)

    def i9(bm):  # scarlet broadcloth thread: a few long fibres, looped
        pts = [V((-0.05, 0.0, 0.002)), V((-0.02, 0.02, 0.003)), V((0.01, 0.0, 0.002)), V((0.03, -0.02, 0.003)),
               V((0.05, 0.005, 0.002)), V((0.02, 0.025, 0.003)), V((-0.01, 0.015, 0.002))]
        for a, b in zip(pts, pts[1:]):
            add_timber_beam(bm, a, b, width=0.004, depth=0.004, mat_idx=SCARLET)
        add_box(bm, 0.0, -0.005, 0.0015, 0.015, 0.012, 0.003, mat_idx=SCARLET)      # a tuft of the weave

    def i10(bm):  # lead seal proof: a grey disc with the mark raised on it (a kettle over a cross)
        _ws_cyl(bm, (0, 0, 0.0), (0, 0, 0.008), 0.032, segs=14, mat=LEAD)
        add_box(bm, 0.0, -0.008, 0.009, 0.004, 0.03, 0.002, mat_idx=LEAD)
        add_box(bm, 0.0, -0.012, 0.009, 0.02, 0.004, 0.002, mat_idx=LEAD)
        _ws_lathe(bm, 0.0, 0.012, 0.008, [(0.009, 0.0), (0.013, 0.002), (0.011, 0.004)], 8, LEAD)
        ring(bm, (0.0, 0.0, 0.009), 0.027, 0.002, segs=14, mat=LEAD)

    def i11(bm):  # the sealed packet: three leaves sewn into linen, cross-tied, sealed
        add_box(bm, 0.0, 0.0, 0.018, 0.2, 0.15, 0.036, mat_idx=PAPER)
        add_box(bm, 0.0, 0.0, 0.0365, 0.006, 0.152, 0.002, mat_idx=CORD)
        add_box(bm, 0.0, 0.0, 0.0365, 0.202, 0.006, 0.002, mat_idx=CORD)
        for k in range(7):                                                         # the stitching round the edge
            add_box(bm, -0.09 + k * 0.03, 0.073, 0.037, 0.012, 0.003, 0.0015, mat_idx=CORD)
        seal(bm, 0.0, 0.0, 0.037, r=0.024)

    def i12(bm):  # Hungarian gold florin (and the lily on it)
        coin(bm, 0.0, 0.0, 0.0, 0.012, GOLD)
        add_box(bm, 0.0, 0.0, 0.0028, 0.003, 0.012, 0.0008, mat_idx=GOLD)
        add_box(bm, 0.0, 0.002, 0.0028, 0.009, 0.003, 0.0008, mat_idx=GOLD)

    def i13(bm):  # a few groschen spilled from a leather purse-scrap whose knot came undone
        # Bright silver (the birch's pale untextured material: the town's IronSteel is a dark
        # metal at this size) on a small dark scrap, so they read as coins from the camera.
        add_box(bm, -0.012, 0.004, 0.0015, 0.07, 0.055, 0.003, mat_idx=OLDLEATHER)
        add_beehive_dome(bm, -0.042, 0.026, 0.003, 0.014, 0.012, segs_u=6, segs_v=2, mat_idx=OLDLEATHER)  # the knot
        for k in range(3):                                                         # a little stack
            coin(bm, -0.012, 0.0, 0.003 + k * 0.003, 0.0145, SILVER)
        coin(bm, 0.026, 0.024, 0.0, 0.0145, SILVER)
        coin(bm, 0.05, -0.012, 0.0, 0.0145, SILVER)
        coin(bm, 0.082, 0.012, 0.0, 0.0145, SILVER)                                # one rolled off

    def i14(bm):  # candle in a clay dish
        _ws_lathe(bm, 0, 0, 0.0, [(0.035, 0.0), (0.05, 0.012), (0.052, 0.02)], 10, CLAY)
        _ws_cyl(bm, (0, 0, 0.01), (0, 0, 0.15), 0.017, segs=8, mat=CANDLE)
        add_box(bm, 0.012, 0.0, 0.11, 0.008, 0.01, 0.04, mat_idx=CANDLE)           # a drip
        add_box(bm, 0.0, 0.0, 0.158, 0.003, 0.003, 0.016, mat_idx=SOOT)            # the wick

    def i15(bm):  # the miller's pole-hook: a long ash pole with an iron hook
        add_timber_beam(bm, V((0.0, -1.1, 0.025)), V((0.0, 1.05, 0.025)), width=0.04, depth=0.04, mat_idx=PLANK)
        add_box(bm, 0.0, 1.1, 0.025, 0.05, 0.1, 0.05, mat_idx=IRON)                # ferrule
        add_timber_beam(bm, V((0.0, 1.14, 0.025)), V((0.0, 1.3, 0.025)), width=0.022, depth=0.022, mat_idx=IRON)
        add_timber_beam(bm, V((0.0, 1.3, 0.025)), V((0.07, 1.26, 0.025)), width=0.02, depth=0.02, mat_idx=IRON)
        add_timber_beam(bm, V((0.07, 1.26, 0.025)), V((0.08, 1.18, 0.025)), width=0.018, depth=0.018, mat_idx=IRON)

    def i16(bm):  # Mikolaj's lodgings key: one heavy door key, rust-dark, a thread of weed on it
        key(bm, -0.06, 0.0, 0.0, length=0.14, rot=0.0)
        add_timber_beam(bm, V((-0.04, 0.01, 0.008)), V((0.0, -0.015, 0.008)), width=0.004, depth=0.003, mat_idx=INK)

    def i17(bm):  # bread loaf: a round rye loaf, scored
        add_beehive_dome(bm, 0.0, 0.0, 0.0, 0.1, 0.085, segs_u=12, segs_v=4, mat_idx=BREAD)
        for k in (-1, 0, 1):
            add_box(bm, k * 0.035, 0.0, 0.07 - abs(k) * 0.015, 0.008, 0.11, 0.012, mat_idx=PLANK)

    def i18(bm):  # Mikolaj's rosary: wooden beads on a cord in a loop, a small cross
        n = 16
        for k in range(n):
            a = 2 * math.pi * k / n
            x, y = math.cos(a) * 0.06, math.sin(a) * 0.045 + 0.02
            add_box(bm, x, y, 0.006, 0.011, 0.011, 0.011, mat_idx=BEAD)
        add_timber_beam(bm, V((0.0, -0.025, 0.004)), V((0.0, -0.07, 0.004)), width=0.003, depth=0.003, mat_idx=CORD)
        add_box(bm, 0.0, -0.085, 0.004, 0.008, 0.04, 0.006, mat_idx=DARK)
        add_box(bm, 0.0, -0.077, 0.004, 0.026, 0.008, 0.006, mat_idx=DARK)

    # ---- fixed hotspot props (the tutorial's: Jan's desk at the town hall) ----
    def spot_desk(bm):  # the scribe's desk: a flat top, a shelf rising at the back, inkhorn, sand pot, sheets
        # 0.5 m deep: against the town hall's wall its front edge stays in the nav grid's row
        # behind the one Jan stands in (0.5 m cells), so he can step right up to it
        add_box(bm, 0.0, 0.0, 0.76, 1.1, 0.5, 0.05, mat_idx=PLANK)
        for sx in (-0.5, 0.5):
            for sy in (-0.2, 0.2):
                add_box(bm, sx, sy, 0.37, 0.07, 0.07, 0.74, mat_idx=DARK)
        add_box(bm, 0.0, 0.2, 0.2, 1.0, 0.05, 0.08, mat_idx=DARK)                  # stretcher
        # a raised shelf over the back, rising away from the writer (who stands at -Y)
        for sx in (-0.5, 0.5):
            add_timber_beam(bm, V((sx, 0.07, 0.79)), V((sx, 0.23, 0.92)), width=0.04, depth=0.04, mat_idx=DARK)
        add_timber_beam(bm, V((0.0, 0.05, 0.81)), V((0.0, 0.25, 0.96)), width=1.04, depth=0.025, mat_idx=PLANK)
        _ws_lathe(bm, 0.44, -0.12, 0.785, [(0.025, 0.0), (0.03, 0.04), (0.02, 0.06)], 8, IRON)   # inkhorn
        add_timber_beam(bm, V((0.44, -0.12, 0.84)), V((0.38, -0.04, 1.0)), width=0.008, depth=0.008, mat_idx=PAPER)  # quill
        _ws_lathe(bm, 0.36, -0.17, 0.785, [(0.03, 0.0), (0.035, 0.05)], 8, CLAY)                     # sand pot
        for k in range(3):                                                        # sheets on the shelf
            add_timber_beam(bm, V((-0.3 + k * 0.05, 0.09, 0.83 + k * 0.003)), V((-0.3 + k * 0.05, 0.22, 0.93 + k * 0.003)),
                            width=0.24, depth=0.004, mat_idx=PAPER)

    ZO = 0.14   # the chest stands on feet: its top is above knee height (the nav grid walks round it)

    def chest_body(bm):
        for sx in (-0.34, 0.34):
            for sy in (-0.18, 0.18):
                add_box(bm, sx, sy, ZO * 0.5, 0.08, 0.08, ZO, mat_idx=DARK)        # feet
        add_box(bm, 0.0, 0.0, ZO + 0.24, 0.8, 0.48, 0.48, mat_idx=DARK)
        for sx in (-0.28, 0.28):
            add_box(bm, sx, 0.0, ZO + 0.25, 0.06, 0.5, 0.5, mat_idx=IRON)          # straps
        add_box(bm, 0.0, 0.0, ZO + 0.03, 0.82, 0.5, 0.04, mat_idx=IRON)            # foot band
        for sx in (-0.14, 0.14):                                                   # two locks: two keys
            add_box(bm, sx, -0.245, ZO + 0.36, 0.09, 0.015, 0.11, mat_idx=IRON)
            add_box(bm, sx, -0.255, ZO + 0.35, 0.012, 0.01, 0.03, mat_idx=SOOT)    # keyhole
        for sx in (-0.42, 0.42):                                                   # handles
            ring(bm, (sx, 0.0, ZO + 0.33), 0.05, 0.012, axis=(1, 0, 0), segs=8, mat=IRON)

    def spot_chest(bm):  # the register chest, shut: oak, iron straps, two locks
        chest_body(bm)
        add_box(bm, 0.0, 0.0, ZO + 0.52, 0.84, 0.52, 0.08, mat_idx=DARK)           # lid
        for sx in (-0.28, 0.28):
            add_box(bm, sx, 0.0, ZO + 0.53, 0.06, 0.54, 0.09, mat_idx=IRON)
        for sx in (-0.14, 0.14):
            add_box(bm, sx, -0.255, ZO + 0.47, 0.03, 0.012, 0.12, mat_idx=IRON)    # hasps down over the locks

    def spot_chest_open(bm):  # the same, lid thrown back, empty (the register is on the desk)
        chest_body(bm)
        add_box(bm, 0.0, 0.0, ZO + 0.47, 0.72, 0.4, 0.01, mat_idx=SOOT)            # dark inside, seen from above
        add_timber_beam(bm, V((0.0, 0.26, ZO + 0.48)), V((0.0, 0.33, ZO + 1.0)), width=0.84, depth=0.07, mat_idx=DARK)
        for sx in (-0.28, 0.28):
            add_timber_beam(bm, V((sx, 0.25, ZO + 0.48)), V((sx, 0.32, ZO + 1.0)), width=0.06, depth=0.08, mat_idx=IRON)
        add_box(bm, -0.2, 0.05, ZO + 0.48, 0.18, 0.12, 0.03, mat_idx=PAPER)       # a roll or two left in it
        _ws_cyl(bm, (0.05, -0.08, ZO + 0.5), (0.3, -0.08, ZO + 0.5), 0.022, segs=8, mat=PAPER)

    def spot_register(bm):  # the town register, open: leather boards, two page blocks, the cut stubs
        add_box(bm, 0.0, 0.0, 0.006, 0.46, 0.32, 0.012, mat_idx=LEATHER)
        for sx in (-0.11, 0.11):
            add_box(bm, sx, 0.0, 0.022, 0.2, 0.29, 0.022, mat_idx=PAPER)
        add_box(bm, 0.0, 0.0, 0.03, 0.012, 0.3, 0.012, mat_idx=LEATHER)            # spine
        for k in range(3):                                                         # three stubs at the gutter
            add_box(bm, 0.018 + k * 0.004, 0.0, 0.04, 0.003, 0.28, 0.012, mat_idx=STAINED)
        for k in range(5):                                                         # lines of a hand
            add_box(bm, -0.11, 0.1 - k * 0.04, 0.0335, 0.16, 0.004, 0.001, mat_idx=INK)
            add_box(bm, 0.12, 0.1 - k * 0.04, 0.0335, 0.14, 0.004, 0.001, mat_idx=INK)

    # ---- the story's places (RPG M5): the body laid out before the Fara, the grave ----
    def spot_bier(bm):  # a bier on two trestles before the church: the shrouded body, a black pall, two candles
        for sx in (-0.75, 0.75):                                                   # trestles
            for sy in (-0.28, 0.28):
                add_timber_beam(bm, V((sx - 0.12, sy, 0.0)), V((sx, sy, 0.62)), width=0.06, depth=0.06, mat_idx=DARK)
                add_timber_beam(bm, V((sx + 0.12, sy, 0.0)), V((sx, sy, 0.62)), width=0.06, depth=0.06, mat_idx=DARK)
            add_box(bm, sx, 0.0, 0.6, 0.12, 0.7, 0.06, mat_idx=DARK)
        add_box(bm, 0.0, 0.0, 0.66, 2.0, 0.72, 0.05, mat_idx=PLANK)                # the boards
        add_box(bm, 0.0, 0.0, 0.69, 2.06, 0.8, 0.02, mat_idx=SOOT)                 # the pall's edge
        for sy in (-0.39, 0.39):                                                   # the pall hanging down
            add_box(bm, 0.0, sy, 0.6, 1.9, 0.015, 0.16, mat_idx=SOOT)
        # the shrouded body: legs, body, shoulders, the head; a dark stain at the back of the head
        add_box(bm, -0.35, 0.0, 0.79, 0.95, 0.34, 0.16, mat_idx=PAPER)
        add_box(bm, 0.38, 0.0, 0.81, 0.55, 0.46, 0.2, mat_idx=PAPER)
        add_beehive_dome(bm, -0.86, 0.0, 0.71, 0.1, 0.14, segs_u=8, segs_v=2, mat_idx=PAPER)   # the feet
        add_beehive_dome(bm, 0.79, 0.0, 0.7, 0.13, 0.2, segs_u=10, segs_v=3, mat_idx=PAPER)    # the head
        # (only materials the town draws everywhere: the bier adds no batch to a view of the town)
        add_box(bm, 0.79, 0.0, 0.705, 0.12, 0.1, 0.01, mat_idx=SOOT)               # the stain under the head
        for sx in (-0.15, 0.25):                                                   # the shroud's bindings
            add_box(bm, sx, 0.0, 0.88, 0.04, 0.48, 0.02, mat_idx=DARK)
        for sx in (-1.25, 1.25):                                                   # candle stands at head and foot
            _ws_cyl(bm, (sx, 0.0, 0.0), (sx, 0.0, 0.05), 0.16, segs=6, mat=IRON)
            _ws_cyl(bm, (sx, 0.0, 0.05), (sx, 0.0, 1.15), 0.025, segs=6, mat=IRON)
            _ws_cyl(bm, (sx, 0.0, 1.15), (sx, 0.0, 1.18), 0.08, segs=8, mat=IRON)
            _ws_cyl(bm, (sx, 0.0, 1.18), (sx, 0.0, 1.45), 0.035, segs=8, mat=CANDLE)
            add_box(bm, sx, 0.0, 1.47, 0.006, 0.006, 0.03, mat_idx=SOOT)

    def spot_grave(bm):  # a fresh grave: a mound of earth, a plain wooden cross at the head
        add_box(bm, 0.0, 0.0, 0.06, 2.0, 0.95, 0.12, mat_idx=EARTH)
        add_beehive_dome(bm, 0.0, 0.0, 0.1, 0.42, 0.22, segs_u=10, segs_v=3, mat_idx=EARTH)
        add_box(bm, -0.55, 0.0, 0.16, 0.7, 0.8, 0.14, mat_idx=EARTH)
        add_box(bm, 0.55, 0.0, 0.16, 0.7, 0.8, 0.14, mat_idx=EARTH)
        add_box(bm, 1.08, 0.0, 0.5, 0.07, 0.07, 1.0, mat_idx=DARK)                 # the cross
        add_box(bm, 1.08, 0.0, 0.78, 0.06, 0.48, 0.07, mat_idx=DARK)

    def spot_grave_bare(bm):  # outside holy ground, by the town wall: a bare mound, no cross, clods
        add_box(bm, 0.0, 0.0, 0.05, 1.9, 0.85, 0.1, mat_idx=EARTH)
        add_beehive_dome(bm, 0.0, 0.0, 0.08, 0.38, 0.16, segs_u=8, segs_v=2, mat_idx=EARTH)
        for x, y, s in ((-0.75, 0.5, 0.12), (0.4, -0.52, 0.1), (0.95, 0.35, 0.08), (-0.2, 0.55, 0.07)):
            add_box(bm, x, y, s / 2, s, s * 0.8, s, mat_idx=EARTH)

    def spot_churchyard(bm):
        """The Fara's churchyard north of the church (RPG M5): a low paling 14 x 12 m (a gap on
        the east side, toward the church's east end, for the procession), old graves in the
        west half, mounds with crosses or a stone, the head to the west. Blender x = east (the
        town's x), y = north (-z)."""
        hx, hy, gap = 7.0, 6.0, 1.5
        def rail_x(y, x0, x1):
            for z in (0.36, 0.78):
                add_box(bm, (x0 + x1) / 2, y, z, x1 - x0, 0.04, 0.05, mat_idx=PLANK)
        def rail_y(x, y0, y1):
            for z in (0.36, 0.78):
                add_box(bm, x, (y0 + y1) / 2, z, 0.04, y1 - y0, 0.05, mat_idx=PLANK)
        posts = set()
        for k in range(11):
            x = -hx + k * 1.4
            posts.add((round(x, 2), -hy)); posts.add((round(x, 2), hy))
        for y in (-6.0, -4.5, -3.0, -1.5, 1.5, 3.0, 4.5, 6.0):
            posts.add((hx, y))
        for y in (-4.6, -3.2, -1.8, -0.4, 1.0, 2.4, 3.8):
            posts.add((-hx, y))
        for x, y in posts:
            add_box(bm, x, y, 0.43, 0.08, 0.08, 0.86, mat_idx=DARK)
        rail_x(-hy, -hx, hx); rail_x(hy, -hx, hx)
        rail_y(-hx, -hy, hy)
        rail_y(hx, -hy, -gap); rail_y(hx, gap, hy)
        # old graves (town x, z relative to the middle; Blender y = -z): a sunken mound, a
        # wooden cross at the head (west), some leaning; one with a grey stone
        for gx, gz, kind, lean in ((-5.2, -3.5, "cross", 0.0), (-5.2, 0.0, "cross", 0.12), (-5.2, 3.5, "stone", 0.0),
                                   (-2.6, -4.2, "cross", -0.08), (-2.6, 3.6, "cross", 0.0)):
            gy = -gz
            add_box(bm, gx, gy, 0.04, 1.8, 0.8, 0.08, mat_idx=EARTH)
            hxp = gx - 0.95
            if kind == "stone":
                add_box(bm, hxp, gy, 0.32, 0.12, 0.5, 0.64, mat_idx=STONE)  # the town's Limestone batch (items' RiverStone is not the riverside's tinted one)
            else:
                add_timber_beam(bm, V((hxp, gy, 0.0)), V((hxp + lean, gy, 0.88)), width=0.07, depth=0.07, mat_idx=DARK)
                add_box(bm, hxp + lean * 0.7, gy, 0.64, 0.06, 0.42, 0.06, mat_idx=DARK)

    makers = [("item_I1", i1), ("item_I2", i2), ("item_I3", i3), ("item_I4", i4), ("item_I5", i5),
              ("item_I6", i6), ("item_I7", i7), ("item_I8", i8), ("item_I9", i9), ("item_I10", i10),
              ("item_I11", i11), ("item_I12", i12), ("item_I13", i13), ("item_I14", i14), ("item_I15", i15),
              ("item_I16", i16), ("item_I17", i17), ("item_I18", i18),
              ("spot_desk", spot_desk), ("spot_chest", spot_chest), ("spot_chest_open", spot_chest_open),
              ("spot_register", spot_register), ("spot_bier", spot_bier), ("spot_grave", spot_grave),
              ("spot_grave_bare", spot_grave_bare), ("spot_churchyard", spot_churchyard)]
    objs = []
    for name, make in makers:
        bm = bmesh.new()
        make(bm)
        bm.normal_update()
        mesh = bpy.data.meshes.new(f"Mesh_{name}")
        bm.to_mesh(mesh)
        bm.free()
        for m in mat_list:
            mesh.materials.append(m)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        add_world_uvs(obj)
        objs.append(obj)

    scene = bpy.context.scene
    if "anchors" in scene:
        del scene["anchors"]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    filepath = os.path.join(OUTPUT_DIR, "items.glb")
    bpy.ops.export_scene.gltf(filepath=filepath, export_format='GLB', use_selection=True,
                              export_apply=True, export_extras=True)
    print(f"Exported: {filepath} ({os.path.getsize(filepath):,} bytes)")


def main():
    print("==================================================")
    print("  Compiling High-Quality 3D Assets via Blender CLI")
    print("==================================================")
    mats = get_materials()

    # Output GLB name -> builder. Order is the build order.
    builders = {
        # Civic & Religious
        "town_hall": build_town_hall,
        "szmatruz": build_szmatruz,
        "church_gothic": build_church_gothic,
        "monastery_cloister": build_monastery_cloister,
        # Fortifications & Military
        "castle_donjon": build_castle_donjon,
        "gate_krakow": build_krakow_gate,
        "gate_grodzka": build_grodzka_gate,
        "archery_yard": build_archery_yard,
        "curtain_wall": build_curtain_wall,
        "curtain_tower": build_defense_tower,
        # Industrial & Resource Production
        "watermill": build_watermill,
        "watermill_wheel": build_watermill_wheel,
        "footbridge": build_footbridge,
        "windmill": build_windmill,
        "stone_quarry": build_stone_quarry,
        "quarry_face": build_quarry_face,
        "crane_wheel": build_crane_wheel,
        "crane_rope": build_crane_rope,
        "crane_block": build_crane_block,
        "quarry_yard": build_quarry_yard,
        "masons_lodge": build_masons_lodge,
        "bog_works": build_bog_works,
        "charcoal_clamp": build_charcoal_clamp,
        "bloomery": build_bloomery,
        "bloomery_bellows": build_bloomery_bellows,
        "forge_shed": build_forge_shed,
        "smithy_hut": build_smithy_hut,
        "stable_long": build_stable_long,
        "carriage_house": build_carriage_house,
        "farrier_forge": build_farrier_forge,
        "paddock": build_paddock,
        "hitching_post": build_hitching_post,
        "water_trough": build_water_trough,
        "hay_rack": build_hay_rack,
        "dung_heap": build_dung_heap,
        "logging_camp": build_logging_camp,
        "river_harbor": build_river_harbor,
        "blacksmith_workshop": build_blacksmith_workshop,
        # Specialized Artisan Guild Workshops
        "house_baker": build_baker_house,
        "house_tanner": build_tanner_workshop,
        "house_brewer": build_brewer_malthouse,
        "house_potter": build_potter_workshop,
        "house_weaver": build_weaver_workshop,
        # Residential & Vernacular
        "house_patrician_brick": build_house_patrician_brick,
        "house_half_timber": build_house_half_timber,
        "house_timber_log": build_house_timber_log,
        "shed_timber": build_shed_timber,
        # Market & Clutter Infrastructure
        "market_stall_red_white": lambda m: build_market_stall(m, "awning_red_white", "red_white"),
        "market_stall_blue_white": lambda m: build_market_stall(m, "awning_blue_white", "blue_white"),
        "market_stall_yellow_white": lambda m: build_market_stall(m, "awning_yellow_white", "yellow_white"),
        "market_cart": build_market_cart,
        "town_well": build_town_well,
        "interior_props": build_interior_props,
        "items": build_items,
        # Vegetation: forest, riverbank, undergrowth
        "tree_oak": build_tree_oak,
        "tree_oak_b": build_tree_oak_b,
        "tree_oak_c": build_tree_oak_c,
        "tree_alder": build_tree_alder,
        "tree_alder_b": build_tree_alder_b,
        "tree_hornbeam": build_tree_hornbeam,
        "tree_lime": build_tree_lime,
        "tree_willow": build_tree_willow,
        "tree_willow_weeping": build_tree_willow_weeping,
        "tree_birch": build_tree_birch,
        "tree_birch_b": build_tree_birch_b,
        "tree_pine": build_tree_pine,
        "tree_pine_b": build_tree_pine_b,
        "bush_hazel": build_bush_hazel,
        "bush_hawthorn": build_bush_hawthorn,
        "fern_clump": build_fern_clump,
        "reed_clump": build_reed_clump,
        "rock_boulder": build_rock_boulder,
        "rock_boulder_b": build_rock_boulder_b,
        "log_fallen": build_log_fallen,
    }

    # Optional model filter after "--": blender ... --python build_assets.py -- house_half_timber town_hall
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    unknown = [w for w in wanted if w not in builders]
    if unknown:
        raise SystemExit(f"Unknown model(s): {', '.join(unknown)}. Known: {', '.join(builders)}")

    for name, build in builders.items():
        if not wanted or name in wanted:
            build(mats)

    print("==================================================")
    print(f"  {len(wanted) or len(builders)} 3D asset(s) compiled to GLB")
    print("==================================================")

if __name__ == "__main__":
    main()
