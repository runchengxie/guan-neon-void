"""Build the editable formation from export-airframes.mjs with Blender 4.5 LTS.

blender --background --factory-startup --python-exit-code 1 --python scripts/build-fleet.py -- <glb-dir> [--render]
"""

import argparse
import math
import os
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector


# Camera-space position, roll around the aircraft's local +Y, light strip color.
FORMATION = (
    ("phantom", (-7.35, 1.47, -2), -11, (0.54, 0.09, 1)),
    ("interceptor", (-1.05, -2.6, 2), 0, (0.015, 0.67, 1)),
    ("striker", (5.5, 1.68, -2), 11, (1, 0.23, 0.025)),
)


def group(name):
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    return collection


def add_object(collection, name, data=None, parent=None):
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.parent = parent
    return obj


def shader(name, color, metallic, roughness, emission=0, paint=False):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    inputs = tree.nodes["Principled BSDF"].inputs
    inputs["Metallic"].default_value = metallic
    inputs["Roughness"].default_value = roughness
    inputs["Base Color"].default_value = (*color, 1)
    inputs["Emission Color"].default_value = (*color, 1)
    inputs["Emission Strength"].default_value = emission
    if paint:
        node = tree.nodes.new("ShaderNodeVertexColor")
        node.layer_name = "Paint"
        node.location = (-320, 100)
        tree.links.new(node.outputs["Color"], inputs["Base Color"])
    return material


def add_hull(collection, anchor, original, alloy, canopy):
    # Weld identical positions while keeping the original linear colors per corner.
    colors = original.color_attributes["Color"]
    points = [tuple(v.co) for v in original.vertices]
    indices = {p: i for i, p in enumerate(dict.fromkeys(points))}
    faces = [tuple(indices[points[i]] for i in f.vertices) for f in original.polygons]
    mesh = bpy.data.meshes.new(anchor.name + " | Hull")
    mesh.from_pydata(list(indices), [], faces)
    mesh.update()
    add_object(collection, mesh.name, mesh, anchor)
    mesh.materials.append(alloy)
    mesh.materials.append(canopy)
    for name in ("SourceRGB", "Paint"):
        mesh.color_attributes.new(name=name, type="FLOAT_COLOR", domain="CORNER")
    source = mesh.color_attributes["SourceRGB"]
    paint = mesh.color_attributes["Paint"]
    mesh.color_attributes.active_color = paint
    for face in mesh.polygons:
        for i in face.loop_indices:
            index = original.loops[i].vertex_index if colors.domain == "POINT" else i
            rgba = colors.data[index].color
            source.data[i].color = rgba
            r, g, b, a = rgba
            if b > 0.4 and b > 2 * g:
                face.material_index = 1
                paint.data[i].color = (r * 0.24, g * 0.52, b * 0.75, a)
            else:
                paint.data[i].color = rgba


def add_lines(collection, anchor, outline, seam, light):
    curves = []
    for label, depth, material in (("Panel seams", 0.009, seam), ("Position lights", 0.018, light)):
        data = bpy.data.curves.new(anchor.name + " | " + label, "CURVE")
        data.dimensions = "3D"
        data.bevel_depth = depth
        data.bevel_resolution = 0
        data.materials.append(material)
        add_object(collection, data.name, data, anchor)
        curves.append(data)
    for edge in outline.edges:
        u, v = (outline.vertices[i].co for i in edge.vertices)
        # Highlight the outboard, longitudinal segments of each wing.
        near, far = sorted((abs(u.x), abs(v.x)))
        bright = near > 1.7 and far > 2.4 and abs(v.y - u.y) > 0.12
        line = curves[int(bright)].splines.new("POLY")
        line.points.add(1)
        line.points[0].co = (*u, 1)
        line.points[1].co = (*v, 1)


def add_aircraft(path, number, rotation, position, roll, accent, alloy, canopy, seam):
    model = path.stem
    if bpy.ops.import_scene.gltf(filepath=str(path)) != {"FINISHED"}:
        raise RuntimeError(f"Import failed for {path.name}")
    hull = bpy.data.objects[model + "_Hull"]
    outline = bpy.data.objects[model + "_Outline"]
    collection = group(f"{number:02} | {model.title()}")
    anchor = add_object(collection, model.title())
    anchor.location = rotation @ Vector(position)
    anchor.rotation_euler.y = math.radians(roll)
    light = shader(anchor.name + " | EL strips", accent, 0.15, 0.3, 2)
    add_hull(collection, anchor, hull.data, alloy, canopy)
    add_lines(collection, anchor, outline.data, seam, light)
    bpy.data.objects.remove(hull, do_unlink=True)
    bpy.data.objects.remove(outline, do_unlink=True)


def backdrop(studio, rotation):
    mesh = bpy.data.meshes.new("Cyclorama")
    mesh.from_pydata([(-14, -9, 0), (14, -9, 0), (14, 9, 0), (-14, 9, 0)], [], [(0, 1, 2, 3)])
    screen = add_object(studio, "Blue hour", mesh)
    screen.rotation_euler = rotation.to_euler()
    screen.location = rotation @ Vector((0, 0, -14))
    material = bpy.data.materials.new("Twilight")
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    uv = tree.nodes.new("ShaderNodeTexCoord")
    distance = tree.nodes.new("ShaderNodeVectorMath")
    distance.operation = "DISTANCE"
    distance.inputs[1].default_value = (0.48, 0.66, 0.5)
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.023, 0.059, 0.139, 1)
    ramp.color_ramp.elements[1].position = 0.54
    ramp.color_ramp.elements[1].color = (0.002, 0.004, 0.018, 1)
    emission = tree.nodes.new("ShaderNodeEmission")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    for i, node in enumerate((uv, distance, ramp, emission, output)):
        node.location = (i * 320 - 950, 0)
    tree.links.new(uv.outputs["Generated"], distance.inputs[0])
    tree.links.new(distance.outputs["Value"], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], emission.inputs[0])
    tree.links.new(emission.outputs[0], output.inputs[0])
    mesh.materials.append(material)


def setup_studio(scene):
    scene.name = "Neon Void | Flight deck"
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 12
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = "//Formation.png"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Cobalt")
    scene.world.color = (0.055, 0.091, 0.18)
    studio = group("00 | Studio")
    camera = add_object(studio, "Formation", bpy.data.cameras.new("Orthographic"))
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 21.4
    rotation = Vector((-12, 16, 21)).to_track_quat("Z", "Y")
    camera.rotation_euler = rotation.to_euler()
    camera.location = rotation @ Vector((0, 0, 40))
    backdrop(studio, rotation)
    for name, location, color, power, size in (
        ("Key", (-5, 9, 14), (1, 0.94, 0.86), 4400, 10),
        ("Sky", (5, -10, 8), (0.25, 0.6, 1), 6600, 8),
        ("Fill", (15, -1, 6), (0.82, 0.92, 1), 2600, 10),
        ("Rim", (-12, -8, 2), (0.36, 0.33, 1), 3500, 5),
    ):
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.color, data.shape, data.size = power, color, "DISK", size
        lamp = add_object(studio, name, data)
        lamp.location = location
        lamp.rotation_euler = (-Vector(location)).to_track_quat("-Z", "Y").to_euler()
    return rotation


def prepare_views():
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.region_3d.view_perspective = "CAMERA"
            view.shading.color_type = "VERTEX"
            view.region_3d.view_camera_zoom = 3
            view.overlay.show_overlays = False
    # The factory Shading workspace stores the user's Documents directory.
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "FILE_BROWSER" and space.params:
                    space.params.directory = b"/" * 1023
                    space.params.directory = b"//"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    directory = args.directory.resolve(strict=True)
    targets = ["Neon-Fleet.blend"]
    if args.render:
        targets.append("Formation.png")
    for name in targets:
        if os.path.lexists(directory / name):
            raise FileExistsError(f"Refusing to overwrite {name}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    rotation = setup_studio(scene)
    alloy = shader("Ceramic alloy", (1, 1, 1), 0.38, 0.37, paint=True)
    canopy = shader("Iridescent canopy", (0.08, 0.24, 1), 0.75, 0.16, 0.25, paint=True)
    seam = shader("Graphite seams", (0.012, 0.026, 0.056), 0.42, 0.34)
    for number, (model, position, roll, accent) in enumerate(FORMATION, 1):
        path = directory / f"{model}.glb"
        add_aircraft(path, number, rotation, position, roll, accent, alloy, canopy, seam)
    prepare_views()
    # Keep the scene unsaved in memory so the copy has no absolute project path.
    with TemporaryDirectory(dir=directory) as tmp:
        blend = Path(tmp) / targets[0]
        bpy.ops.wm.save_as_mainfile(filepath=str(blend), copy=True, relative_remap=False, compress=False)
        if args.render:
            scene.render.filepath = str(Path(tmp) / targets[1])
            bpy.ops.render.render(write_still=True)
        for name in targets:
            with (Path(tmp) / name).open("rb") as src, (directory / name).open("xb") as dst:
                shutil.copyfileobj(src, dst)


if __name__ == "__main__":
    main()
