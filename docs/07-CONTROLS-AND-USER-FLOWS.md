# Controls and user flows

This is the v0.1 behavior visible in `project/index.html` and implemented by the event handlers in `project/src/game.mjs`. It supersedes proposed control mappings in the historical planning document. It describes code behavior; full rendered interaction testing remains a separate acceptance gate.

## 1. Current modes

**God view** is the internal `orbit` mode. The camera looks inward toward the planet. It is the mode for painting and turning the globe.

**Explore** is the internal `survey` mode. This is a terrain-following free camera. It has no visible bird, animal, landing behavior, rigid-body collisions, or creature animation. Survey altitude is measured above the field's `surface`, which is the greater of terrain height and sea level.

## 2. Mouse and keyboard map

| Action | Actual control |
|---|---|
| Paint selected tool | Left-click or left-drag on the planet in God view; release to commit |
| Rotate globe | Right-drag, middle-drag, Shift + left-drag, or enable Rotate / pan and left-drag |
| Toggle rotation tool | Rotate / pan button; choosing a brush disables this toggle |
| Zoom orbit camera | Mouse wheel, + button, or − button |
| Explore a chosen surface location | Alt + left-click on a hit point in God view |
| Explore the current facing region | Explore button; the starting direction is the orbit camera's radial direction |
| Return to globe | God view button |
| Look in survey mode | Drag in the viewport; the code accepts left, middle, or right pointer buttons |
| Move in survey mode | W/A/S/D or arrow keys |
| Ascend / descend | E / Q |
| Boost horizontal travel | Hold left or right Shift |
| Change survey altitude | Mouse wheel, + button, or − button |
| Save local slot | Save button, Ctrl+S, or Cmd+S |
| Undo | Undo button, Ctrl+Z, or Cmd+Z |
| Redo | Redo button, Ctrl+Shift+Z, or Cmd+Shift+Z |
| Import / export | Corresponding buttons |

There are no implemented `1/2/3` mode shortcuts, Space action, Ctrl+Y redo, bookmark key, pause menu, key-remapping UI, or pointer-lock mode. Those appeared as proposals in earlier planning and must not be represented as current features.

Keyboard shortcuts are ignored while an input, textarea, or select element has focus. If a shortcut appears inactive immediately after adjusting a slider or renaming the world, click the viewport first. Survey movement keys are tracked in a set; keyup, a window blur, and mode changes clear appropriate input state.

## 3. First session

1. Launch the source project or standalone prototype with its required dependency available.
2. On first launch, start from the default blank ocean world. If a valid local slot exists for that page origin, it is restored instead.
3. Select Land. Default brush radius is 20 km and strength is 85%.
4. Click or drag across the globe. The brush ring follows the hit point; new geometry is committed after pointer release.
5. Select Raise for peaks or Forest to paint eligible exposed terrain.
6. Rotate or zoom to inspect the result.
7. Alt-click the region you want to visit, or press Explore to enter survey at the current facing direction.
8. Survey begins 3,200 m above sampled surface. Use Q or the wheel to descend; WASD moves along the sphere.
9. Return to God view, enter a name, click Save, and Export a portable copy.

The default 85% Land dab does not mean “raise every point in the ring fully above water.” Falloff and blending vary across the footprint. Multiple overlapping dabs may be needed. Biome paint does not create land, and shoreline/water eligibility rules can prevent a biome override from appearing.

## 4. World actions

| Action | What changes |
|---|---|
| Generate | Chooses a new random unsigned 32-bit seed, sets the procedural generation flag, clears authored dabs, and preserves current name and sea level |
| Blank ocean | Preserves seed and name, sets ocean-canvas generation, clears dabs, and resets sea level to zero |
| Sea slider | Commits a world replacement at slider change; world history records it |
| Sun slider | Changes the light directly; does not modify the saved world or enter undo history |
| Rename | Trims input and updates name directly; does not create a distinct undo step |
| Import | Replaces in-memory world through the normal history path; does not automatically save it |

Generate, Blank ocean, and Import are immediately applied and undoable within current in-memory history. There is no confirmation dialog or persistent pre-change snapshot. Export a copy before extensive experimentation.

## 5. Exploration movement

Entering survey resets its height to 3,200 m, pitch to -0.24 radians, and yaw to 0.25 radians. Leaving survey computes new orbit latitude/longitude from the survey direction and places the orbit camera above that region. It does not restore the exact previous orbit distance.

Survey height is clamped to 3–60,000 m above sampled surface. Its horizontal speed depends on altitude: `22 + 0.075 × surveyHeight` meters per second before the Shift multiplier of five. Ascending and descending also accelerate with altitude. These are free-camera controls, not biological bird speeds or a flight simulation.

The camera can pass through trees because there are no obstacle colliders. Its surface-height adjustment is sampled each frame; this is not a swept physical collision test. Use the free camera to inspect terrain, and reserve claims about safe animal movement for a later controller.

## 6. Editing input details

Pointer down captures a gesture. Paint dabs accumulate while the pointer moves sufficiently far from the previous dab. Pointer up commits all dabs from that gesture as one undoable world replacement. Pointer cancellation drops the uncommitted gesture. Right-click context menus are prevented in the viewport.

The supported brush-radius range is 0.3–55 km in 0.1 km UI increments; strength is 5–100%. The world has a 1,600-dab cap. At the cap, further dabs are omitted and a completed paint action can show a limit toast. Undo removes an action's dabs and frees capacity.

## 7. HUD and responsive controls

The bottom strip shows mode, altitude, latitude/longitude, visible terrain tile count, nearby-tree count when applicable, save-status text, and a smoothed frame-rate estimate. Frame rate is an informational display, not a recorded benchmark.

On narrow layouts the Tools button can collapse the authoring panel, and survey offers an on-screen movement pad corresponding to W/A/S/D and E/Q. Zoom also has +/− buttons. This is responsive scaffolding, not proof of mobile performance or comprehensive touch-camera support. There is no pinch-to-zoom implementation in the current code.

During survey the authoring panel is hidden. Returning to God view reveals it according to its existing collapsed state. Status toasts are transient. No tutorial flow is automatically completed or tracked.

## 8. Useful repeatable acceptance flows

Use the example JSON fixtures supplied with the handoff for future browser tests:

1. **Create and return:** import the blank fixture, paint Land/Forest, save, reload, and compare canonical world data.
2. **Portable world:** import the painted-island fixture, export, parse the download, and compare normalized world state.
3. **Undo boundaries:** make a multi-dab drag, verify dab count increased, undo once, and verify the whole drag was removed.
4. **Mode continuity:** enter survey at an Alt-clicked target, travel, return to God view, and verify the facing region follows the final survey position.
5. **Input focus:** focus the name field and confirm movement/save hotkeys do not leak into normal typing; return focus to the viewport and confirm shortcuts work.
6. **Sea-range mismatch:** import a valid world with sea level outside the slider's ±500 m range, inspect the displayed value, and characterize the first slider edit.

These are proposed test steps. This document does not claim that the browser workflows were executed during handoff preparation.
