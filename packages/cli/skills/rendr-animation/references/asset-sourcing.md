# Asset sourcing and scene assembly

Use this in Art. Derive the inventory from the approved board before opening any asset catalog.

## Select assets

- Group items by shot and screen size. Reserve detailed geometry and large textures for close subjects. Reuse a single source for recurring assets.
- Check the customer's cleared project files first. For simple forms, model directly with Blender primitives, curves and modifiers. Use a permitted BlenderKit integration for free props or materials when available. Check Poly Haven for suitable environment lighting, textures and models.
- Confirm the actual item is accessible with the current account and suitable for the intended use. Inspect the source page, license, attribution and any restriction on sharing editable files. Keep a source link and a dated copy of the relevant terms. A zero price alone establishes no export rights.
- If a source is unavailable or unclear, use a permitted replacement or build the object procedurally. Never buy an item, enable embedded scripts or install an unknown add-on during acquisition.

## Keep a manifest

Record one row per asset. Example for an original procedural prop

| ID | Shots | Origin | Rights and credits | File or collection | Scale | Check |
| --- | --- | --- | --- | --- | --- | --- |
| key_v01 | 1, 2 | Original Blender curves | Project-owned | Props/Key | 32 mm across | Pivot on shaft |

For external items add source URL, author, license, acquisition date, original file, texture dependencies and editable redistribution status. Mark uncertain items as blocked. Keep customer files separate from redistributable sources.

## Assemble the scene

With `blender=local`, keep permitted files inside the production folder and run each step as [Blender on the user's computer](../references/local-blender.md) describes. Nothing is uploaded. In rendr's cloud, upload permitted files using project_upload. Keep relative paths consistent, including textures and linked libraries. Use project_exec to link or append only the required collections. Set the scene unit scale, compare against a known dimension, place pivots at joints and verify normals, UVs, material color spaces and contact with the ground. Keep a master collection for repeated geometry.

Run [scene validation](../scripts/validate-scene.py) on the assembled project. Inspect the widest shot and the closest surface under the intended light. Resolve pink materials, floating props, visible seams and inappropriate detail before handoff. Supply the manifest path, scene version, project id or local scene path, and inspected preview paths.

## Build for the route through the scene

Derive the set from the board line by line. List the visible object for every spoken noun, its size relative to the actor and which side must open, bend or move. Give a hero object separate moving parts, a clean pivot and a named contact target. A small mechanism can have a magnified explanatory twin. Record its scale factor and preserve the direction of movement, colors and axis when moving inside. Keep the real and explanatory versions in separate collections.

Lay out the set in one unit system. If a close-up was modeled in millimetres and the cast in metres, convert at the collection boundary before fitting the grip. Test door clearance against the shoulders, chair and table against the seated pelvis, and foot placement against the actual floor. Extend walls and ground past the moving camera's widest view. Give the lens a clear corridor, including the return move. Use furnishings to explain how the room is used.

For adjacent sets on a common stage, store each collection's origin. Match a shared prop in set-local coordinates, then apply that set's origin to both camera and aim. Check that an offstage room cannot show up in glass or shadows. Check children and instances individually when hiding a collection's objects.

Before handoff, inspect actual render geometry for temporary cubes, missing instance meshes and default gray surfaces. Stage only dependencies the cast and props use. Preserve linked library paths and packed textures. Reopen the assembled scene in a fresh authorized project step and inspect the hardest surface at delivery resolution.
