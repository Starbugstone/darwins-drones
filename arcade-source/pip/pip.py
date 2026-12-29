"""Pip — a single transparent title-screen illustration. Run with factory-startup."""
import argparse
import sys
from math import cos, sin, pi, tau, radians
from pathlib import Path

import bpy
from mathutils import Vector

output = Path(__file__).resolve().parents[2] / "arcade/art/pip.webp"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--out", type=Path, default=output)
parser.add_argument("--size", type=int, default=1152)
parser.add_argument("--samples", type=int, default=24)
parser.add_argument("--blend", type=Path, help="Optional editable scene to save before rendering")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
if args.out.suffix.lower() not in {".webp", ".png"}:
    parser.error("--out must be a .webp or .png file")
if args.blend and args.blend.suffix.lower() != ".blend":
    parser.error("--blend must be a .blend file")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def rgb(code):
    return tuple(((n / 255 + .055) / 1.055) ** 2.4 if n > 10 else n / 3294.6
                 for n in bytes.fromhex(code)) + (1,)


def candy(name, color, rough=.32, coat=.18, glow=0, metallic=0, spec=.36):
    mat = bpy.data.materials.new(name)
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    inputs = shader.inputs
    inputs["Roughness"].default_value = rough
    inputs["Specular IOR Level"].default_value = spec
    inputs["Coat Weight"].default_value = coat
    inputs["Coat Roughness"].default_value = .25
    inputs["Metallic"].default_value = metallic
    inputs["Emission Strength"].default_value = glow
    if isinstance(color, str):
        inputs["Base Color"].default_value = rgb(color)
        inputs["Emission Color"].default_value = rgb(color)
    else:
        # Gradients follow each sculpt's local height, even after posing.
        tex = nodes.new("ShaderNodeTexCoord")
        sep = nodes.new("ShaderNodeSeparateXYZ")
        ramp = nodes.new("ShaderNodeValToRGB")
        tex.location, sep.location, ramp.location = (-900, 200), (-675, 200), (-480, 200)
        links = mat.node_tree.links
        links.new(tex.outputs["Generated"], sep.inputs[0])
        links.new(sep.outputs["Z"], ramp.inputs[0])
        steps = ramp.color_ramp.elements
        steps.remove(steps[1])
        for i, (height, value) in enumerate(color):
            stop = steps.new(height) if i else steps[0]
            stop.position, stop.color = height, rgb(value)
        links.new(ramp.outputs[0], inputs["Base Color"])
        links.new(ramp.outputs[0], inputs["Emission Color"])
    return mat


sun = candy("Marigold", [(0, "fb5d0e"), (.38, "ff910b"), (.74, "ffb909"), (1, "ffda41")], glow=.045)
honey = candy("Apricot", "ff9e14")
custard = candy("Vanilla", "ffe98f")
copper = candy("Burnt sugar", "be430e")
petal = candy("Ears • peach sorbet", [(0, "e0363a"), (.65, "ff7355"), (1, "ffb877")], .44, .06)
midnight = candy("Twilight", [(0, "5041a1"), (.42, "141545"), (.68, "180f47"), (1, "6851b4")],
                 .33, .014, .21, spec=.027)
plum = candy("Blackcurrant", "190c37", .4, .04)
ice = candy("Lagoon", [(0, "17abff"), (.58, "35ffff"), (1, "a5ffff")], .2, .08, 1.36)
shine = candy("Catchlights", "f9ffff", .22, .05, 2)
pink = candy("Cheeks", "ff5878", .44, .04, .52)
petal_light = candy("Sugar", "ffccb2", .33, .06, .48)
smile = candy("Lip", "ff936f", .33, .04, .42)
jam = candy("Smile", "540b3b", .55, 0)
tongue = candy("Tongue", "ff456a", .35, .02, .38)
scarf = candy("Raspberry", [(0, "87034f"), (.5, "f20459"), (1, "ff426e")], .36, .114, .032)
berry = candy("Cranberry", "da065a", .41, .12, .035)
stripe = candy("Scarf • candy stripe", "ffad69", .46, .06)
gold = candy("Pin • gold", "ff9c0a", .25, .26, metallic=.32)
butter = candy("Pin • lemon", "ffe349", .27, .23, .27)
glint = candy("Cream sparkle", "fff9d6", .22, .08, .68)


def lagoon_glow():
    # Keep the halo inside the indigo face. This preserves a clean alpha boundary.
    tree = midnight.node_tree
    links, nodes = tree.links, tree.nodes
    position = nodes.get("Texture Coordinate").outputs["Object"]
    for i, (op, value) in enumerate((
        ("ADD", (.05, 0, -.022)), ("ABSOLUTE", None),
        ("SUBTRACT", (.895, 0, 0)), ("MULTIPLY", (1, 0, .56)),
        ("LENGTH", None),
    )):
        step = nodes.new("ShaderNodeVectorMath")
        step.operation = op
        step.location = (-1390 + 175*i, -220)
        links.new(position, step.inputs[0])
        if value:
            step.inputs[1].default_value = value
        position = step.outputs["Value" if op == "LENGTH" else "Vector"]
    halo = nodes.new("ShaderNodeValToRGB")
    halo.location = (-490, -220)
    halo.color_ramp.interpolation = "B_SPLINE"
    for stop, dist, color in zip(halo.color_ramp.elements, (.186, .616), ("00a7ff", "000000")):
        stop.position, stop.color = dist, rgb(color)
    halo.color_ramp.elements.new(.37).color = rgb("004178")
    links.new(position, halo.inputs[0])
    shader = nodes.get("Principled BSDF")
    add = nodes.new("ShaderNodeVectorMath")
    add.operation = "ADD"
    add.location = (-174, -195)
    links.new(halo.outputs[0], add.inputs[0])
    links.new(shader.inputs["Base Color"].links[0].from_socket, add.inputs[1])
    links.new(add.outputs[0], shader.inputs["Emission Color"])


lagoon_glow()
lilac = candy("Moon reflection", "9ea5ff", .27, .03, .38)
soft_glint = candy("Melon reflection", "ffeda6", .25, .04, .47)


def pose(obj, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = tuple(map(radians, rot))
    return obj


def group(name, loc, rot):
    return pose(bpy.data.objects.new(name, None), loc=loc, rot=rot)


def surface(name, parent, verts, faces, mats, slots, sub):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    obj = pose(bpy.data.objects.new(name, data), parent)
    for m in mats:
        data.materials.append(m)
    for face, slot in zip(data.polygons, slots):
        face.material_index = slot
    data.polygons.foreach_set("use_smooth", [True] * len(faces))
    data.update()
    if sub:
        mod = obj.modifiers.new("Soft corners", "SUBSURF")
        mod.levels = mod.render_levels = sub
    return obj


def rings(name, parent, rows, materials, sub=1, reverse=False):
    """Connect closed contours. Material i covers the gap from row i to i+1."""
    n = len(rows[0])
    faces = [tuple(reversed(range(n)))]
    for i in range(len(rows) - 1):
        for j in range(n):
            a = i * n + j
            b = i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    faces.append(tuple(range(len(rows) * n - n, len(rows) * n)))
    if reverse:
        faces = [f[::-1] for f in faces]
    if not isinstance(materials, list):
        materials = [materials] * (len(rows) - 1)
    mats = list(dict.fromkeys(materials))
    slots = [0] + [mats.index(mat) for mat in materials for _ in range(n)] + [mats.index(materials[-1])]
    return surface(name, parent, [v for row in rows for v in row], faces, mats, slots, sub)


def bean(name, parent, center, size, material, rot=(0, 0, 0)):
    rows = []
    for i in range(1, 20):
        h = -pi / 2 + i * pi / 20
        r = cos(h)
        rows.append([(size[0] * r * cos(a), size[1] * r * sin(a), size[2] * sin(h))
                     for a in angles(40)])
    obj = rings(name, parent, rows, material)
    obj.location, obj.rotation_euler = center, tuple(map(radians, rot))
    return obj


def angles(n):
    return [tau * i / n for i in range(n)]


def oval(a, p):
    x, z = cos(a), sin(a)
    k = (abs(x) ** p + abs(z) ** p) ** (-1 / p)
    return x * k, z * k


# Local front is -Y. Turn the face past the camera and tilt the two ears together.
head = group("01 • Pip", (-.29, 0, .04), (-5, -8, -20))
body = group("02 • Sherbet", (.092, .034, -2.122), (-6, -9, -6))
wrap = group("03 • Scarf", (.07, 0, -1.77), (0, -5, -9))

# Continuous sculpt from the domed face, through the recessed piping, out to the cheeks.
def face_point(x, z, offset=0):
    r = ((abs(x / 1.885) ** 2.5 + abs((z + .125) / 1.16) ** 2.5)) ** .8
    return (x, -1.8 + .34 * r - offset, z)


profile = [(1.885 * r, 1.16 * r, -.125, -1.8 + .34 * r*r, 0, midnight)
           for r in (.012, .12, .23, .35, .45, .55, .65, .75, .85, .91, .96, .987, 1)]
profile += [
    # radius X, radius Z, height, depth, cheek fullness, outward material
    (1.90, 1.17, -.125, -1.429, 0, plum),
    (1.92, 1.19, -.125, -1.416, 0, copper),
    (1.95, 1.22, -.125, -1.458, 0, honey),
    (1.98, 1.25, -.125, -1.477, 0, sun),
    (2.04, 1.31, -.12, -1.479, 0, sun),
    (2.15, 1.43, -.08, -1.407, .01, sun),
    (2.27, 1.58, -.02, -1.22, .028, sun),
    (2.36, 1.67, .005, -.92, .048, sun),
    (2.405, 1.725, .02, -.53, .052, sun),
    (2.42, 1.76, .03, -.09, .06, sun),
    (2.38, 1.74, .04, .42, .055, sun),
    (2.22, 1.61, .06, .93, .05, sun),
    (1.92, 1.41, .07, 1.3, .035, sun),
    (1.41, 1.05, .08, 1.57, .025, sun),
    (.8, .61, .09, 1.72, .01, sun),
    (.18, .16, .09, 1.78, 0, sun),
    (.04, .04, .09, 1.78, 0, sun),
]
outline = [oval(a, 2.5) for a in angles(96)]
rings("Mandarin • cheeks and inset", head,
      [[(rx*x*(1-full*z), y, h+rz*z) for x, z in outline]
       for rx, rz, h, y, full, _ in profile], [row[-1] for row in profile[:-1]], 2, True)


def patch(name, parent, curve, project, layers, sub=1):
    """An embossed motif on a curved surface, from the outside edge towards the centre."""
    rows = [[project(x * scale, z * scale, depth) for x, z in curve] for scale, depth, _ in layers]
    return rings(name, parent, rows, [row[-1] for row in layers[:-1]], sub)


def feature(name, x, z, rx, rz, mat, roll=0, depth=.053, offset=0, power=2):
    c, s = cos(radians(roll)), sin(radians(roll))

    def project(u, v, d):
        return face_point(x + rx*u*c - rz*v*s, z + rx*u*s + rz*v*c, offset + d)

    patch(name, head, [oval(a, power) for a in angles(48)], project,
          [(1, -.014, mat), (1, depth * .49, mat), (.92, depth * .84, mat),
           (.68, depth, mat), (.2, depth, mat), (.04, depth, mat)])


for side in [-1, 1]:
    x = .895 * side - .05
    feature("Lagoon eye", x, .022, .236, .432, ice, roll=side * 3, power=2.26, depth=.093)
    feature("Eye • high light", x - .055, .213, .073, .094, shine, offset=.093, depth=.012)
    feature("Blush", side * 1.28, -.55, .242, .126, pink, roll=side * 5, depth=.03)
    for dx in (-.058, .058):
        feature("Freckle", side * 1.28 + dx, -.545, .023, .063, petal_light,
                roll=-23, offset=.031, depth=.008)


def grin(a):
    x = cos(a)
    z = (.079 if sin(a) > 0 else .24) * sin(a)
    return x * .398, z + .137*x*x + .053*x


patch("Mochi smile", head, [grin(a) for a in angles(56)],
      lambda x, z, d: face_point(x - .06, z - .49, d),
      [(1.05, -.018, smile), (1.05, .029, smile), (.98, .048, smile), (.86, .032, jam),
       (.83, .025, jam), (.68, .024, jam), (.32, .024, jam), (.04, .024, jam)])
patch("Rose tongue", head, [oval(a, 2.25) for a in angles(48)],
      lambda u, v, d: face_point(-.047+.209*u, -.602+.092*v+.029*u+.047*u*u, d),
      [(1, .02, tongue), (1, .037, tongue), (.83, .042, tongue), (.15, .043, tongue)])


def sparkle(name, parent, radius, origin, rotation):
    outline = []
    for a in angles(24):
        r = 1 - .574*abs(sin(2*a)) ** .84
        outline.append((r*cos(a)*.805, r*sin(a)))
    obj = patch(name, parent, outline, lambda u, v, d: (u*radius, -d, v*radius),
                [(1.2, -.028, glint), (1.2, .016, glint), (.91, .033, glint),
                 (.35, .038, glint), (.04, .038, glint)], 2)
    obj.location, obj.rotation_euler = origin, tuple(map(radians, rotation))


# Enamel details are real curved shapes that follow the head and the face.
patch("Moon streak", head, [oval(a, 2.12) for a in angles(48)],
      lambda u, v, d: face_point(-1.042+.362*u, .751+.092*u-.037*u*u+.058*v, d),
      [(1, -.017, lilac), (1, .011, lilac), (.86, .018, lilac), (.14, .018, lilac)])
feature("Dew drop", -.548, .842, .05, .044, lilac, offset=.004, depth=.011)
sparkle("Spark", head, .224, (2.268, -1.186, .289), (-12, -9, 63))
bean("Star dust", head, (2.271, -1.097, .588), (.056, .031, .053), glint, (-13, -9, 54))
bean("Star dust", head, (2.249, -1.218, -.012), (.034, .032, .036), glint)


# Two painted flecks along the upper curve.
bean("Gleam", head, (-.92, -1.387, 1.305), (.176, .048, .057), soft_glint, (-34, -6, -7))
bean("Gleam", head, (-.623, -1.383, 1.36), (.055, .041, .052), soft_glint, (-34, -6, -7))


def interpolate(keys, t):
    """Cubic interpolation through hand-drawn cross sections."""
    t *= len(keys) - 1
    i = min(int(t), len(keys) - 2)
    s = t - i
    a, b, c, d = (keys[max(0, min(len(keys) - 1, i + k))] for k in (-1, 0, 1, 2))
    return [b0 + .5*s*((c0-a0) + s*((2*a0-5*b0+4*c0-d0) + s*(3*(b0-c0)+d0-a0)))
            for a0, b0, c0, d0 in zip(a, b, c, d)]


def ear(name, keys):
    # Each section is (centre xyz, vector to outer edge xz, half-thickness).
    def point(a, t, d=0):
        x, y, z, u, v, r = interpolate(keys, t)
        return x + u*sin(a), y - r*cos(a) - d, z + v*sin(a)

    rings(name, head, [[point(a, i / 56) for a in angles(64)] for i in range(57)], sun)
    # The insert curves back underneath the fold so its base stays inside the ear.
    backing = [(i / 12, -.036, honey) for i in range(1, 13)]
    trim = [(1.04, -.01, honey), (1.02, .022, custard), (.985, .037, custard),
            (.94, .031, custard), (.918, .022, petal)]
    lining = [(i / 25, .017, petal) for i in range(22, 0, -1)]
    patch(name + " • inner", head, [oval(a, 2.1) for a in angles(64)],
          lambda x, z, d: point(.775*x, .48 + .365*z, d), backing + trim + lining)


ear("Hiccup", [
    (-.82, .03, 1.28, .31, .035, .27),
    (-.94, .02, 1.84, .405, .055, .345),
    (-1.02, .02, 2.38, .492, .066, .405),
    (-1.1, .02, 2.91, .53, .08, .445),
    (-1.232, -.02, 3.265, .548, .205, .437),
    (-1.465, -.094, 3.56, .461, .283, .395),
    (-1.683, -.14, 3.718, .302, .225, .298),
    (-1.775, -.183, 3.779, .146, .115, .165),
    (-1.806, -.203, 3.802, .024, .023, .034),
])
ear("Flop", [
    (.83, .13, 1.21, .315, -.152, .302),
    (1.145, .09, 1.81, .417, -.273, .355),
    (1.51, .04, 2.25, .412, -.425, .411),
    (1.96, .02, 2.496, .235, -.543, .457),
    (2.403, -.025, 2.52, .005, -.578, .455),
    (2.77, -.09, 2.333, -.18, -.543, .436),
    (2.984, -.163, 2.004, -.214, -.397, .38),
    (3.085, -.213, 1.789, -.138, -.261, .274),
    (3.128, -.235, 1.669, -.068, -.136, .164),
    (3.161, -.24, 1.615, -.018, -.025, .04),
])

# Three floating sweets repeating the face's dark indigo and icy mint.
blackberry = candy("Blackberry glaze", [(0, "28115f"), (.34, "302475"), (.77, "5543aa"),
                                        (1, "6e66ff")], .29, .23, .056)
ocean = candy("Turquoise edge", "079be8", .25, .16, .64)
mint = candy("Mint light", "2afaff", .25, .12, 1.55)
frost = candy("Sugar light", "c6ffff", .18, .07, 2.4)


def sweet(name, parent, sections):
    """Sculpt a bonbon from its painted bands, working from bottom to top."""
    return rings(name, parent, [[(r*cos(a), r*sin(a), z) for a in angles(64)]
                                for z, r, _ in sections], [m for z, r, m in sections[:-1]], 2)


def halo(parent, radius, height, tilt, weight):
    # A continuous loop of luminous icing with a blue underside.
    section = [(.56, -1.19, blackberry), (.99, -.82, ocean), (1.11, -.07, mint),
               (1.08, .27, mint), (.84, .62, frost), (.52, .81, frost),
               (-.55, .81, mint), (-.94, .64, mint), (-1, -.19, ocean),
               (-.86, -.82, ocean), (-.5, -1.19, blackberry)]
    n = 64
    verts, faces, slots = [], [], []
    palette = [ocean, mint, frost, blackberry]
    for i, (dr, dz, mat) in enumerate(section):
        for j, a in enumerate(angles(n)):
            r = radius + weight*dr
            verts.append((r*cos(a), r*sin(a), weight*dz))
            s = (i + 1) % len(section)
            q = (j + 1) % n
            faces.append((i*n + j, i*n + q, s*n + q, s*n + j))
            slots.append(palette.index(mat))
    obj = surface("Sugar halo", parent, verts, faces, palette, slots, 1)
    # Keep bright arcs off the cheeks so the expression stays readable.
    obj.visible_glossy = False
    obj.location.z = height
    obj.rotation_euler.x = radians(tilt)
    return obj


sweet("Pip • sherbet drop", body, [
    (-.814, .04, frost), (-.791, .296, mint), (-.74, .478, ocean),
    (-.695, .547, blackberry), (-.654, .676, blackberry), (-.555, .791, blackberry),
    (-.498, .847, plum), (-.444, .892, honey), (-.365, .975, sun),
    (-.182, 1.043, sun), (.067, 1.08, sun), (.373, .947, sun), (.462, .809, honey),
    (.481, .047, honey)
])
halo(body, .613, -1.14, -5, .054)
sparkle("Wish", body, .164, (-.159, -.645, -1.307), (6, 6, 7))


def paw_pod(name, pos, rot, size, side):
    pod = group(name, pos, rot)
    pod.scale = (size, size, size)
    sweet("Paw • tangerine puff", pod, [
        (-.524, .045, frost), (-.492, .257, mint), (-.438, .388, ocean),
        (-.396, .435, blackberry), (-.386, .485, blackberry), (-.31, .586, blackberry),
        (-.227, .647, honey), (-.171, .698, sun), (-.069, .742, sun),
        (.057, .74, sun), (.235, .68, sun), (.398, .56, sun),
        (.58, .341, sun), (.634, .071, sun),
    ])
    crest = bean("Paw • medallion", pod, (0, -.673, .095), (.342, .107, .308),
                 plum, (-18, 0, 0))
    bean("Paw • heart", crest, (0, -.109, -.073), (.146, .029, .12), ice)
    for x, z in ((-.157, .08), (0, .145), (.157, .08)):
        bean("Paw • toe", crest, (x, -.092, z), (.059, .024, .073), ice)
    bean("Gleam", pod, (.39*side, -.397, .361), (.095, .039, .048), soft_glint,
         (-43, 29*side, 33*side))
    loop = halo(pod, .966, .725, 8, .092)
    sparkle("Halo star", loop, .205, (.856*side, -.626, .091), (-8, 2, 9))


paw_pod("04 • Left paw", (-2.28, -2.373, -2.661), (8, 12, 4), .951, -1)
paw_pod("05 • Right paw", (2.537, -1.57, -2.683), (8, -12, -14), 1.021, 1)

sparkle("Star crumb", body, .134, (1.444, -.91, -.877), (0, 7, 5))
bean("Sugar bead", body, (1.159, -.84, -.734), (.048, .042, .052), ice)
sparkle("Star crumb", body, .134, (-1.328, -.94, -.492), (0, 11, 5))
bean("Sugar bead", body, (-1.102, -.82, -.697), (.053, .044, .056), ice)


def collar(name, sections, material, tilt, phase):
    rings(name, wrap, [[(rx*cos(a), ry*sin(a), z + tilt*cos(a) + .086*sin(2*a + phase))
                        for a in angles(48)] for z, rx, ry in sections], material, 2)


collar("Scarf • rolled edge", [
    (-.407, .69, .66), (-.401, .94, .893), (-.331, 1.097, 1.014),
    (-.215, 1.155, 1.068), (-.073, 1.17, 1.124), (.123, 1.13, 1.06), (.163, .78, .68)
], berry, .09, 1.7)
collar("Scarf • fold", [
    (-.217, .813, .865), (-.176, 1.052, 1.124), (-.095, 1.153, 1.188),
    (.066, 1.21, 1.239), (.228, 1.167, 1.184), (.306, 1.06, 1.056), (.361, .807, .738)
], scarf, -.032, -.12)
bean("Scarf • bow", wrap, (1.006, .021, .055), (.49, .505, .46), scarf, (10, 16, -24))


def ribbon(name, sections, mat):
    rows, colors = [], []
    for i in range(81):
        x, y, z, w, h, depth, twist = interpolate(sections, i / 80)
        row = []
        for a in angles(28):
            u, v = oval(a, 2.8)
            row.append((x + w*u, y + twist*u + depth*v - .065*(1 - u*u), z + h*u))
        rows.append(row)
        if i < 80:
            colors.append(stripe if 59 <= i < 63 or 66 <= i < 68 else mat)
    rings(name, wrap, rows, colors, 1, True)


ribbon("Scarf • flutter", [
    (1.01, .28, .09, -.12, .21, .1, 0),
    (1.517, .41, .88, -.171, .359, .121, .141),
    (2.095, .47, 1.331, -.064, .441, .118, .122),
    (2.699, .532, 1.404, .12, .464, .132, -.034),
    (3.238, .59, 1.199, .026, .451, .103, -.136),
    (3.662, .64, 1.389, -.15, .355, .096, -.147),
    (3.974, .566, 1.739, -.152, .228, .077, -.112),
    (4.134, .504, 2.042, -.027, .028, .028, -.016),
], scarf)
ribbon("Scarf • curl", [
    (1.059, .16, .005, .103, .188, .092, 0),
    (1.544, .144, .564, .017, .226, .093, .045),
    (1.998, .205, .777, .068, .286, .085, .052),
    (2.41, .183, .731, .168, .301, .104, .096),
    (2.763, .163, .565, .083, .29, .094, .117),
    (3.082, .132, .42, -.08, .206, .079, .089),
    (3.346, .174, .401, -.13, .122, .06, .048),
    (3.72, .257, .502, -.034, .025, .02, .009),
], berry)


def star(name, parent, radius, origin, rotation):
    outline = []
    for i in range(10):
        a = i * pi/5 + pi/2
        outer = i % 2 == 0
        r = 1 if outer else .57
        da = .087 if outer else .125
        for phase in (-da, da):
            outline.append((r * cos(a+phase), r * sin(a+phase)))
    rows = [(1., -.35, gold), (1., -.15, gold), (.974, .019, gold),
            (.875, .11, butter), (.74, .16, butter), (.44, .23, butter), (.06, .28, butter)]
    obj = rings(name, parent,
                [[(radius*r*x, -radius*d, radius*r*z) for x, z in outline] for r, d, m in rows],
                [m for r, d, m in rows[:-1]], 2)
    obj.location, obj.rotation_euler = origin, tuple(map(radians, rotation))
    return obj


pin = star("Wishing star", wrap, .582, (.609, -1.265, -.155), (4, -11, 26))
bean("Twinkle", pin, (-.21, -.108, .18), (.073, .027, .032), glint, (-12, 14, -13))


def softbox(name, at, power, color, size, target=(0, 0, 0), spread=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.shape, data.size = power, rgb(color)[:3], "DISK", size
    if spread:
        data.shape, data.size_y = "RECTANGLE", spread
    light = pose(bpy.data.objects.new(name, data), loc=at)
    light.rotation_euler = (Vector(target) - light.location).to_track_quat("-Z", "Y").to_euler()


scene.world = bpy.data.worlds.new("Cave fill")
scene.world.color = (.198, .168, .313)
softbox("Key • apricot", (-4.2, -5.7, 7.3), 1010, "fff0ce", 4.1)
softbox("Fill • rose", (3.6, -6.5, 1.8), 463, "ffe0d3", 5.2)
softbox("Top • lemon", (.71, 2.94, 6.7), 1150, "fff090", 3.3, spread=1.6)
softbox("Rim • glacier", (3.2, 4.1, 1.16), 1700, "31faff", 1.3, spread=5.1)
softbox("Rim • periwinkle", (-4.3, 1.47, -.11), 1012, "64d9ff", 1.9, spread=4.8)
softbox("Bounce • lilac", (-1.83, -2.1, -6.1), 173, "cb96ff", 4.8)
softbox("Bounce • pool", (1.29, 2.81, -4.94), 251, "46eeff", 1.7, spread=3.9)

camera = bpy.data.cameras.new("Portrait")
camera.type = "ORTHO"
camera.ortho_scale = 8.16
scene.camera = pose(bpy.data.objects.new("Portrait", camera), loc=(.494, -18, .099), rot=(90, 0, 0))
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = args.samples
scene.cycles.seed = 107
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 3
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = args.size
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Khronos PBR Neutral"
settings = scene.render.image_settings
settings.file_format = "WEBP" if args.out.suffix.lower() == ".webp" else "PNG"
settings.color_mode = "RGBA"
# Quality 99 keeps the full alpha channel while compressing the colour gradients.
settings.quality = 99
args.out.parent.mkdir(parents=True, exist_ok=True)
scene.render.filepath = str(args.out.resolve())
if args.blend:
    args.blend.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()))
bpy.ops.render.render(write_still=True)
