"""Static checks on the exported GLB models and the texture bindings.

Stdlib only (runs on CI's python3 and on Blender's bundled python). Exit 1 on any failure.

  python scripts/check_models.py            # all checks
  python scripts/check_models.py -v         # also print per-model roof stats

Checks:
  1. Roofs face up: for each roof material, the area of upward-facing triangles must exceed
     the downward-facing area. Inward-wound roofs get back-face culled (KEY_FINDINGS §16).
  2. Textured materials have UVs: every primitive whose material is in BINDINGS has TEXCOORD_0.
  3. No node transforms: build_assets.py bakes transforms; this check assumes it.
  4. Bindings resolve: every BINDINGS key is a create_mat() name in build_assets.py, every
     family it names is in the manifest, and every manifest family is used (BINDINGS or a
     getAlbedo('...') call).
  5. Manifest files exist.
  6. Character kits: every mesh has a valid part, its variant names kit.groups options, every
     Slot_* material has a palette, triangle budgets hold, metallic <= KIT_MAX_METALLIC,
     variants per part and colour slots fit the crowd renderer's limits.
  7. Work loops: every kit.anim name is a file in src/engine/work-anims/ (or "idle"), each file
     is used by exactly one kit (parallel kit authors overwrite a shared name). A work spot
     tag other than work/stand/sell/guard (anchor_spot in build_assets.py) names a loop file
     too; the sim plays it there whatever the kit. So does a kit.trades "anim" (a trade's own
     loop, e.g. the saddler's stitch); spot and trade loops may be shared. Loops played by
     name from simulation.ts or src/game/ (the conversation's talk / listen) count as used.
  8. Vegetation and wildlife triangle budgets (MODEL_TRIS, by model name prefix); wildlife parts
     have pivots (check_animal).
"""
import glob
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "public", "models")
TEXTURES = os.path.join(ROOT, "public", "textures")
TEXLIB = os.path.join(ROOT, "src", "engine", "texture-library.ts")
SRC = os.path.join(ROOT, "src")
WORK_ANIMS = os.path.join(SRC, "engine", "work-anims")

ROOF_MATERIALS = {"RoofTileRed", "RoofShingle", "RoofThatch"}
COMP = {5126: ("f", 4), 5125: ("I", 4), 5123: ("H", 2), 5121: ("B", 1)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

errors = []
verbose = "-v" in sys.argv


def fail(msg):
    errors.append(msg)


def load_glb(path):
    data = open(path, "rb").read()
    if data[:4] != b"glTF":
        raise ValueError("not a GLB")
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + jlen])
    bin_chunk = data[20 + jlen + 8:]
    return gltf, bin_chunk


def accessor(gltf, binary, idx):
    a = gltf["accessors"][idx]
    bv = gltf["bufferViews"][a["bufferView"]]
    fmt, size = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", size * n)
    count = a["count"]
    if stride == size * n:
        flat = struct.unpack_from(f"<{count * n}{fmt}", binary, start)
    else:
        flat = []
        for k in range(count):
            flat.extend(struct.unpack_from(f"<{n}{fmt}", binary, start + k * stride))
    return flat if n == 1 else [flat[i:i + n] for i in range(0, len(flat), n)]


def roof_areas(pos, idx):
    """(up_area, down_area) of a triangle list, glTF Y-up. A triangle that has an exact
    reverse-wound twin (deliberately two-sided geometry) counts as neither."""
    def key(t):
        return frozenset(tuple(round(c, 4) for c in pos[idx[t + k]]) for k in range(3))
    seen = {}
    for t in range(0, len(idx), 3):
        seen.setdefault(key(t), []).append(t)
    twins = set()
    for tris in seen.values():
        if len(tris) > 1:
            twins.update(tris)

    up = down = 0.0
    for t in range(0, len(idx), 3):
        if t in twins:
            continue
        ax, ay, az = pos[idx[t]]
        bx, by, bz = pos[idx[t + 1]]
        cx, cy, cz = pos[idx[t + 2]]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        area = 0.5 * (nx * nx + ny * ny + nz * nz) ** 0.5
        if area < 1e-9:
            continue
        cos = ny / (2 * area)
        if cos > 0.05:
            up += area
        elif cos < -0.05:
            down += area
    return up, down


KIT_PARTS = {"body", "head", "arm_L", "arm_R", "leg_L", "leg_R"}
KIT_BASE_TRIS = 1300      # always-drawn meshes of one kit
KIT_VARIANT_TRIS = 450    # any single variant mesh
KIT_LOD1_BASE_TRIS = 360  # LOD1 (distant zoom, extras.lod = 1) always-drawn meshes of one kit
# A kit drawn in another's batches (kit.batch_with) dresses one or a few figures (Jan, the
# player: char_scribe), so it may be heavier than a trade's hundreds of wearers.
KIT_GUEST_BASE_TRIS = 2000
KIT_GUEST_LOD1_BASE_TRIS = 450
KIT_LOD1_VARIANT_TRIS = 130
KIT_MAX_METALLIC = 0.3    # no environment map: more metallic renders near black (KEY_FINDINGS §18.6)
KIT_MAX_VARIANTS = 48     # distinct variants per part: the crowd's per-instance mask (citizen-crowd.ts)
KIT_MAX_SLOTS = 31        # colour slots per kit: columns of the crowd's slot texture


# Vegetation (build_assets.py "Vegetation"): up to thousands of instances each, so triangle
# budgets per model, by name prefix (first match wins).
MODEL_TRIS = [("tree_", 1300), ("bush_", 320), ("fern_", 220), ("reed_", 220), ("rock_", 500), ("log_", 200),
              # wildlife (build_animals.py): a few dozen instances, but every one animated in view
              ("animal_deer_", 1500), ("animal_duck_", 900),
              # the stable's horses (with every tack part; ten of them)
              ("animal_horse", 3800),
              # the stable's travelling wagon (build_animals.py; one of it)
              ("vehicle_", 4000)]


def check_animal(name, gltf):
    """Wildlife (build_animals.py export): every part but the body has a pivot in scene extras."""
    scenes = gltf.get("scenes", [])
    raw = scenes[0].get("extras", {}).get("animal") if scenes else None
    if raw is None:
        if name.startswith("animal_"):
            fail(f"{name}: no scene extras 'animal' (build_animals.py export)")
        return
    pivots = json.loads(raw).get("pivots", {})
    for node in gltf.get("nodes", []):
        part = node.get("extras", {}).get("part")
        if "mesh" in node and part != "body" and part not in pivots:
            fail(f"{name}: part {part} (node '{node.get('name')}') has no pivot")


def model_tris(gltf):
    return sum(gltf["accessors"][p.get("indices", p["attributes"]["POSITION"])]["count"] // 3
               for m in gltf.get("meshes", []) for p in m["primitives"])


anim_users = {}  # work-anim name -> kits using it
spot_anims = {}  # work-anim name -> building models whose spots play it
kit_variants = {}  # kit -> {part: set of variants}
batch_with = {}  # kit -> the kit whose crowd batches draw it
SPOT_TAGS = {"work", "stand", "sell", "guard"}  # any other spot tag names a work loop


def check_kit(name, gltf):
    """Character kits (build_characters.py export_kit): metadata matches the meshes."""
    scenes = gltf.get("scenes", [])
    raw = scenes[0].get("extras", {}).get("kit") if scenes else None
    if raw is None:
        return
    kit = json.loads(raw)
    groups, slots = kit.get("groups", {}), kit.get("slots", {})
    for anim in kit.get("anim", {}).values():
        if anim != "idle":
            anim_users.setdefault(anim, []).append(name)
    # kit.trades may give a trade its own loop (the saddler stitches); a loop either a trade
    # or a spot tag plays may be shared, so these only count as uses.
    for t in kit.get("trades", {}).values():
        if t.get("anim") and t["anim"] not in anim_users:
            spot_anims.setdefault(t["anim"], set()).add(name)
    if set(kit.get("pivots", {})) != KIT_PARTS:
        fail(f"{name}: kit pivots {sorted(kit.get('pivots', {}))} != {sorted(KIT_PARTS)}")
    mats = gltf.get("materials", [])
    for m in mats:
        metal = m.get("pbrMetallicRoughness", {}).get("metallicFactor", 1.0)  # glTF default is 1
        if metal > KIT_MAX_METALLIC + 1e-3:  # exported as float32
            fail(f"{name}: material {m.get('name')} metallic {metal:.2f} > {KIT_MAX_METALLIC} (renders black)")
    if len(slots) > KIT_MAX_SLOTS:
        fail(f"{name}: {len(slots)} colour slots (max {KIT_MAX_SLOTS})")
    base = [0, 0]   # per LOD
    variants = {}
    pieces = [set(), set()]  # (part, variant) per LOD: LOD1 must mirror LOD0
    worn = []  # (lod, variant, tris) of every variant mesh
    for node in gltf.get("nodes", []):
        if "mesh" not in node:
            continue
        ex = node.get("extras", {})
        part, variant = ex.get("part"), ex.get("variant", "")
        lod = int(ex.get("lod", 0))
        if lod not in (0, 1):
            fail(f"{name}: node '{node.get('name')}' has extras.lod {lod} (0 or 1)")
            continue
        pieces[lod].add((part, variant))
        if part not in KIT_PARTS:
            fail(f"{name}: node '{node.get('name')}' has no valid extras.part ({part})")
        for cond in filter(None, variant.split("+")):
            g, _, o = cond.partition(":")
            if o not in groups.get(g, {}):
                fail(f"{name}: node '{node.get('name')}' variant {cond} is not an option in kit.groups")
        tris = 0
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            mname = mats[prim["material"]].get("name", "") if "material" in prim else ""
            if mname.startswith("Slot_") and mname[5:] not in slots:
                fail(f"{name}: material {mname} has no palette in kit.slots")
            acc = prim.get("indices", prim["attributes"]["POSITION"])
            tris += gltf["accessors"][acc]["count"] // 3
        if variant:
            variants.setdefault(part, set()).add(variant)
            worn.append((lod, variant, tris))
            budget = KIT_LOD1_VARIANT_TRIS if lod else KIT_VARIANT_TRIS
            if tris > budget:
                fail(f"{name}: LOD{lod} variant mesh '{node.get('name')}' has {tris} tris (budget {budget})")
        else:
            base[lod] += tris
    # A variant every figure wears (each of its conditions the only option of its group with any
    # weight) is base too: an always-worn variant would dodge the budget (M7 review). A group
    # split by sex (sex:m / sex:f) is a real choice and is not counted.
    always = {f"{g}:{o}" for g, opts in groups.items() for o, w in opts.items()
              if any(x > 0 for x in w) and sum(1 for v in opts.values() if any(x > 0 for x in v)) == 1}
    for lod, v, t in worn:
        if set(filter(None, v.split("+"))) <= always:
            base[lod] += t
    kit_variants[name] = variants
    if kit.get("batchWith"):
        batch_with[name] = kit["batchWith"]
    for part, vs in variants.items():
        if len(vs) > KIT_MAX_VARIANTS:
            fail(f"{name}: part {part} has {len(vs)} variants (max {KIT_MAX_VARIANTS})")
    guest = bool(kit.get("batchWith"))
    b0, b1 = (KIT_GUEST_BASE_TRIS, KIT_GUEST_LOD1_BASE_TRIS) if guest else (KIT_BASE_TRIS, KIT_LOD1_BASE_TRIS)
    if base[0] > b0:
        fail(f"{name}: kit base meshes have {base[0]} tris (budget {b0})")
    if base[1] > b1:
        fail(f"{name}: kit LOD1 base meshes have {base[1]} tris (budget {b1})")
    for part, variant in sorted(pieces[0] ^ pieces[1]):
        fail(f"{name}: ({part}, '{variant or 'base'}') exists in only one LOD (build_characters.py export_kit)")
    for g, opts in groups.items():
        for o, w in opts.items():
            if len(w) != 2:
                fail(f"{name}: kit.groups.{g}.{o} weights must be [male, female]")


def parse_bindings():
    src = open(TEXLIB, encoding="utf-8").read()
    block = re.search(r"const BINDINGS[^{]*\{(.*?)\n\};", src, re.S)
    if not block:
        fail(f"{TEXLIB}: could not find the BINDINGS table")
        return {}
    out = {}
    for m in re.finditer(r"^\s*(\w+):\s*\{\s*families:\s*\[([^\]]*)\]", block.group(1), re.M):
        out[m.group(1)] = re.findall(r"'([^']+)'", m.group(2))
    return out


def main():
    bindings = parse_bindings()
    seen_materials = set()
    paths = sorted(glob.glob(os.path.join(MODELS, "*.glb")))
    if not paths:
        fail(f"no GLBs in {MODELS}")

    for path in paths:
        name = os.path.splitext(os.path.basename(path))[0]
        try:
            gltf, binary = load_glb(path)
        except Exception as e:  # noqa: BLE001 - report and continue
            fail(f"{name}: unreadable GLB ({e})")
            continue

        for node in gltf.get("nodes", []):
            if any(k in node for k in ("matrix", "rotation", "scale", "translation")):
                fail(f"{name}: node '{node.get('name')}' has a transform; bake it in build_assets.py")

        mats = gltf.get("materials", [])
        seen_materials.update(m.get("name", "") for m in mats)
        check_kit(name, gltf)
        check_animal(name, gltf)
        # Work spots may name the loop played there (anchor_spot tag = work-anim name).
        sc = gltf.get("scenes", [{}])[0].get("extras", {})
        if "anchors" in sc:
            anchors = json.loads(sc["anchors"]) if isinstance(sc["anchors"], str) else sc["anchors"]
            for s in anchors.get("spots", []):
                if s.get("tag") not in SPOT_TAGS:
                    spot_anims.setdefault(s["tag"], set()).add(name)
        budget = next((b for prefix, b in MODEL_TRIS if name.startswith(prefix)), None)
        if budget is not None:
            tris = model_tris(gltf)
            if verbose:
                print(f"  {name:28s} {tris:6d} tris (budget {budget})")
            if tris > budget:
                fail(f"{name}: {tris} tris (vegetation budget {budget}, MODEL_TRIS)")
        roof = {}
        for mesh in gltf.get("meshes", []):
            for prim in mesh["primitives"]:
                if "material" not in prim:
                    continue
                mname = mats[prim["material"]].get("name", "")
                if mname in bindings and "TEXCOORD_0" not in prim["attributes"]:
                    fail(f"{name}: textured material {mname} has no TEXCOORD_0 (add_world_uvs not run?)")
                if mname in ROOF_MATERIALS and prim.get("mode", 4) == 4:
                    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
                    idx = accessor(gltf, binary, prim["indices"]) if "indices" in prim else list(range(len(pos)))
                    u, d = roof_areas(pos, idx)
                    pu, pd = roof.get(mname, (0.0, 0.0))
                    roof[mname] = (pu + u, pd + d)
        for mname, (u, d) in roof.items():
            if verbose:
                print(f"  {name:28s} {mname:12s} up {u:8.1f} m2  down {d:8.1f} m2")
            if d > u:
                fail(f"{name}: {mname} faces mostly down (up {u:.1f} m2, down {d:.1f} m2) - roof wound inward")

    # A kit drawn in another's batches (kit.batch_with): the host exists and the group's far
    # variants per part (each kit's, plus a base entry for each of the two kits: citizen-crowd.ts
    # pushes one per source kit) fit the crowd's mask.
    for guest, host in sorted(batch_with.items()):
        if host not in kit_variants:
            fail(f"{guest}: batchWith '{host}' is not a kit")
            continue
        for part in KIT_PARTS:
            n = len(kit_variants[host].get(part, ())) + len(kit_variants[guest].get(part, ())) + 2
            if n > KIT_MAX_VARIANTS:
                fail(f"{guest}+{host}: part {part} has {n} variants in one batch (max {KIT_MAX_VARIANTS})")

    anim_files = {os.path.splitext(f)[0] for f in os.listdir(WORK_ANIMS) if f.endswith(".ts")}
    for anim, kits in sorted(anim_users.items()):
        if anim not in anim_files:
            fail(f"{', '.join(kits)}: kit.anim '{anim}' has no src/engine/work-anims/{anim}.ts")
        if len(kits) > 1:
            fail(f"work-anims/{anim}.ts is used by {len(kits)} kits ({', '.join(kits)}); give each kit its own loop")
    # Loops the simulation plays by name (Citizen.activityAnim), whatever the kit; and those
    # the story game plays (src/game/: the conversation's talk and listen loops).
    sim_src = open(os.path.join(os.path.dirname(WORK_ANIMS), "simulation.ts"), encoding="utf-8").read()
    for f in glob.glob(os.path.join(SRC, "game", "**", "*.ts"), recursive=True):
        sim_src += open(f, encoding="utf-8").read()
    for anim, models in sorted(spot_anims.items()):
        if anim not in anim_files:
            fail(f"{', '.join(sorted(models))}: spot tag '{anim}' has no src/engine/work-anims/{anim}.ts")
    for anim in sorted(anim_files - set(anim_users) - set(spot_anims)):
        if f"'{anim}'" in sim_src:
            continue
        fail(f"work-anims/{anim}.ts is used by no kit (kit.anim) nor by simulation.ts; delete it or reference it")

    manifest_path = os.path.join(TEXTURES, "manifest.json")
    manifest = json.load(open(manifest_path, encoding="utf-8")) if os.path.exists(manifest_path) else {}
    if not manifest:
        fail(f"{manifest_path}: missing or empty")
    for fam, entry in manifest.items():
        for key in ("albedo", "normal"):
            if not os.path.exists(os.path.join(TEXTURES, entry.get(key, ""))):
                fail(f"manifest {fam}.{key}: file {entry.get(key)} missing")

    palette = set(re.findall(r'create_mat\(\s*"(\w+)"', open(os.path.join(ROOT, "build_assets.py"), encoding="utf-8").read()))
    used = set()
    for mat, fams in bindings.items():
        if mat not in palette:
            fail(f"BINDINGS.{mat}: build_assets.py defines no material with this name (create_mat)")
        elif mat not in seen_materials:
            print(f"  note: BINDINGS.{mat} is defined but no exported model uses it yet")
        for fam in fams:
            used.add(fam)
            if fam not in manifest:
                fail(f"BINDINGS.{mat}: family '{fam}' is not in manifest.json")
    for ts in glob.glob(os.path.join(SRC, "**", "*.ts"), recursive=True):
        used.update(re.findall(r"getAlbedo\(\s*'([^']+)'", open(ts, encoding="utf-8").read()))
    for fam in sorted(set(manifest) - used):
        fail(f"manifest family '{fam}' is never used (not in BINDINGS, no getAlbedo('{fam}'))")

    if errors:
        print(f"check_models: {len(errors)} problem(s)")
        for e in errors:
            print("  FAIL", e)
        return 1
    print(f"check_models: OK ({len(paths)} GLBs, {len(bindings)} bindings, {len(manifest)} texture families)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
