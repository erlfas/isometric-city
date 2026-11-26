# Kit: char_scribe. Loaded by build_characters.py (load_kit_builders); runs with its globals.
#
# Jan of Sandomierz, the player (docs/rpg_plan.md M7): a town scribe of 1392 trained at Prague.
# A deep indigo wool robe to mid-calf (dark, not black: he must read on dark ground and at night,
# KEY_FINDINGS 26; the brown hood is his silhouette), belted; a hood with a shoulder cape and a long liripipe down the back (his
# distinctive hat); on the belt the scribe's sign, the ink horn and the pen case (penner) on one
# cord; a leather satchel on a strap over the right shoulder; the wax tablet in his left hand
# and the stylus in his right, so the writing loop (work-anims/write.ts) writes on it. Male
# only (Jan): no female torso. Drawn in char_merchant's batches (kit.batch_with): one figure
# in a kit of his own would cost the town a near batch and six far meshes of draw calls.
#
# Like the merchant's gown, the robe below the hips is two half-bells carried by the legs: a
# rigid skirt in the body would be pierced by the walking legs (hip pivot 0.90, swing 0.4 rad).

ROBE = [(0.52, 0.245, 0.215), (0.66, 0.225, 0.19), (0.82, 0.2, 0.16), (0.96, 0.178, 0.128),
        (1.18, 0.196, 0.136), (1.35, 0.21, 0.13), (1.40, 0.2, 0.116), (1.44, 0.128, 0.08),
        (1.48, 0.078, 0.068)]
BELT_Z = 0.965


def _ring(z):
    """Interpolated (side, front) radius of the robe at height z."""
    for (z0, s0, f0), (z1, s1, f1) in zip(ROBE, ROBE[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            return s0 + (s1 - s0) * t, f0 + (f1 - f0) * t
    return ROBE[-1][1], ROBE[-1][2]


def _surf(x, z, side=-1, lift=0.006):
    """y on the robe's front (side=-1) or back (side=1) surface at (x, z), pushed out by lift."""
    rs, rf = _ring(z)
    return side * (rf * math.sqrt(max(0.0, 1.0 - (x / rs) ** 2)) + lift)


def build(kit):
    """Jan the scribe: belted robe to mid-calf, hood with liripipe, ink horn and pen case,
    satchel, wax tablet and stylus."""
    kit.anim = {"work": "write"}
    kit.batch_with = "char_merchant"
    kit_body(kit, tunic_slot="robe", hose_slot="hose", shoe="shoes", sleeves=("full",), sleeve_w=(1,))
    for sex in ("m", "f"):            # the knee-length tunic and the kirtle: the robe below replaces them
        kit.parts.pop(("body", f"sex:{sex}")).free()
    kit.groups["sex"] = {"m": [1, 0]}

    # deep indigo / charcoal: the merchants' and women's mid-blue made him one of them (M7 review)
    kit.slot("robe", [["#232a40", 3, "pabr"], ["#262a36", 2, "pabr"], ["#2a2638", 1, "pabr"]])
    kit.slot("hood", [["#6a4a2e", 3, "pabr"], ["#4a3a2c", 2, "pabr"], ["#5a2a24", 1, "pabr"]])
    kit.slot("hose", [["#4a3b2c", 3, "pabr"], ["#2e2a26", 2, "pabr"]])
    kit.slot("belt", [["#5a3e24", 3, "pabr"], ["#3a2a1c", 2, "pabr"]])
    kit.slot("shoes", [["#3b2b1d", 3, "pabr"], ["#2b211a", 2, "pabr"]])
    robe, belt = kit.mat("slot:robe"), kit.mat("slot:belt")
    horn = kit.mat("horn", "#b8965e", roughness=0.5)
    bone = kit.mat("bone", "#e6dcc4", roughness=0.6)
    wood, leather = kit.mat("wood_dark"), kit.mat("leather_tan")

    # Robe from the hips up, belt.
    bm = kit.bm("body")
    add_tube(bm, [((0, 0, z), s, f) for z, s, f in ROBE], segs=12, mat_idx=robe)
    s, f = _ring(BELT_Z)
    add_tube(bm, [((0, 0, BELT_Z - 0.02), s + 0.006, f + 0.006), ((0, 0, BELT_Z + 0.02), s + 0.006, f + 0.006)],
             segs=12, mat_idx=belt, cap0=False, cap1=False)

    # The scribe's gear (a variant always worn; check_models counts it as base, against the
    # one-wearer guest budget KIT_GUEST_BASE_TRIS).
    kit.option("gear", "scribe", 1, 0)
    bm = kit.bm("body", "gear:scribe")
    # Ink horn and pen case on one cord from the belt, the wearer's right front.
    add_tube(bm, [((-0.135, -0.145, 0.905), 0.016, 0.016), ((-0.135, -0.145, 0.885), 0.021, 0.021)],
             segs=6, mat_idx=wood)                                     # the horn's stopper
    add_tube(bm, [((-0.135, -0.145, 0.885), 0.024, 0.024), ((-0.14, -0.15, 0.84), 0.019, 0.019),
                  ((-0.128, -0.145, 0.80), 0.01, 0.01), ((-0.112, -0.135, 0.782), 0.004, 0.004)],
             segs=6, mat_idx=horn)
    add_tube(bm, [((-0.07, -0.158, 0.935), 0.017, 0.015), ((-0.07, -0.16, 0.775), 0.016, 0.014)],
             segs=6, mat_idx=belt)                                     # the penner
    add_tube(bm, [((-0.135, -0.145, 0.905), 0.004, 0.004), ((-0.11, _surf(-0.11, BELT_Z, lift=0.008), BELT_Z - 0.01), 0.004, 0.004),
                  ((-0.07, -0.158, 0.935), 0.004, 0.004)], segs=4, mat_idx=belt)

    # Satchel: strap from the right shoulder (under the hood's cape) across the chest to the
    # bag on the left hip, behind.
    for side in (-1, 1):
        pts = [((x, _surf(x, z, side, 0.008), z), 0.022, 0.005) for x, z in ((-0.13, 1.32), (0.0, 1.16), (0.12, 1.0))]
        pts.append(((0.185, 0.03 if side < 0 else 0.07, 0.94), 0.02, 0.005))
        add_tube(bm, pts, segs=4, mat_idx=leather)
    add_box(bm, 0.13, 0.15, 0.865, 0.17, 0.06, 0.15, mat_idx=leather)
    add_box(bm, 0.13, 0.183, 0.895, 0.172, 0.008, 0.09, mat_idx=belt)    # the flap
    add_box(bm, 0.13, 0.188, 0.858, 0.022, 0.006, 0.02, mat_idx=horn)    # its toggle

    # Robe below the hips: one half-bell per leg.
    for side, sx in (("leg_R", -1), ("leg_L", 1)):
        x = sx * 0.075
        add_tube(kit.bm(side), [((x, 0, 0.60), 0.145, 0.145), ((x, 0, 0.44), 0.17, 0.19), ((x, 0, 0.29), 0.18, 0.205)],
                 segs=12, mat_idx=robe, cap1=False)

    # Wax tablet in the left hand (its wax face forward: up when the arm is raised to write),
    # stylus in the right (pointing back and in: down onto the tablet when raised).
    bm = kit.bm("arm_L", "gear:scribe")
    add_box(bm, 0.245, -0.108, 0.755, 0.10, 0.016, 0.13, mat_idx=wood)
    add_box(bm, 0.245, -0.117, 0.755, 0.08, 0.004, 0.108, mat_idx=kit.mat("wax", "#3b4430", roughness=0.55))
    bm = kit.bm("arm_R", "gear:scribe")
    d = Vector((0.25, 0.66, -0.75)).normalized()
    tip = Vector((-0.235, -0.075, 0.79))
    add_tube(bm, [(tuple(tip - d * 0.03), 0.007, 0.007), (tuple(tip + d * 0.1), 0.003, 0.003)], segs=4, mat_idx=bone)

    # Head: clean-shaven, no hair (the hood always covers it: 96 tris saved); the hood with a
    # shoulder cape and a liripipe down the back.
    kit_heads(kit, {"hat:bare": (0, 0), "beard:none": (1, 0), "beard:short": (0, 0)})
    hood = kit.mat("slot:hood")
    cx, cy, cz = HEAD_C
    rx, ry, rz = HEAD_R
    kit.option("hat", "liripipe", 1, 0)
    bm = kit.bm("head", "hat:liripipe")
    add_ellipsoid(bm, (cx, cy + 0.015, cz + 0.015), (rx * 1.26, ry * 1.22, rz * 1.15), segs=12, rings=8,
                  mat_idx=hood, keep=lambda x, y, z: not (y < -0.42 and -0.75 < z < 0.5))
    add_tube(bm, [((0, 0.01, 1.29), 0.275, 0.205), ((0, 0.01, 1.42), 0.17, 0.14), ((0, 0.015, 1.50), 0.1, 0.1)],
             segs=10, mat_idx=hood, cap1=False)
    add_tube(bm, [((0, 0.09, 1.73), 0.04, 0.04), ((0, 0.15, 1.64), 0.032, 0.03), ((0.01, 0.2, 1.48), 0.024, 0.022),
                  ((0.02, 0.205, 1.32), 0.02, 0.018), ((0.03, 0.18, 1.12), 0.014, 0.012)], segs=6, mat_idx=hood)