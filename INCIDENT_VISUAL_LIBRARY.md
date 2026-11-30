# CIVIC SHIFT — Incident Visual Library (text-only specifications)

**Status:** design specification only. No code, assets or renderer changes are included in this document.

**Purpose:** define how each incident type should look in both renderers so every incident has an unmistakable graphical identity. Each entry uses the same structure:

1. Identity and trigger.
2. 2D SVG specification.
3. Isometric / 3D specification.
4. State-driven behaviour.
5. Acceptance checks.

All **70** incidents are now implemented in both renderers through the shared `visualForIncident` engine and can be previewed with the **Preview incident** selector in the city caption. All 70 have a bespoke authored composition in each renderer, driven by the shared `visualForIncident` model; their visuals are layered and location-specific (flame cores, embers, smoke, soot, responding engines, water depth/foam/flow, branching cracks, debris) and previews leave the camera static in the normal map position.

---

## 1. Riverside Lane Flooding

**Incident ID:** `riverside-flood`
**Category:** Flood
**District:** Riverside
**Map tile:** `1,3` (low ground beside the river)
**Severity range:** Low → Critical
**Required resource:** Response Team
**Default demand:** 3 units
**Trigger:** Scenario weather is `rain` or `storm`, or the derived river level reaches `high` / `flooding`. The incident is authored in the scenario and activated when its district is affected.

### 2D SVG map

- Flooded road tiles.
- Water overlay.
- Road closure.
- Water-depth indicator.

**Expanded visual rules**

- **Flooded road tiles:** low-lying road tiles near the river receive a translucent blue polygon; bridges are excluded unless the river reaches `critical`. The polygon pulses slowly so it reads as water, not paint.
- **Water overlay:** a thin animated edge follows the boundary between flooded and dry tiles. Highlights move in the river's flow direction. During heavy rain, the overlay becomes darker and more turbulent; during a contamination incident, it shifts toward green-grey.
- **Road closure:** closed or flooded tiles show a red X or barrier strip. Ambient cars and authoritative dispatch units treat these tiles as blocked and recalculate routes around them.
- **Water-depth indicator:** the HUD river gauge shows stage and percentage (`normal`, `elevated`, `high`, `flooding`, `critical`). On the map, depth is implied by opacity and by how many tiles are submerged; at `critical`, water touches building edges and flood barriers appear.
- **Water edge around buildings:** a narrow wet band appears at the base of nearby structures, with small ripples where water meets walls.
- **Affected citizens:** pedestrians near the flooded tiles switch to `evacuating`, move toward shelter nodes, and show an amber ring.
- **Affected vehicles:** cars slow down, stop before flooded tiles or reroute. Emergency units route around the flood unless the target itself is flooded, in which case they route to the nearest reachable edge.
- **Incident marker:** severity-coloured beacon with letter `F`, progress arc, and a checkmark when fully committed.
- **Level of detail:** compact view keeps flooded tiles, closure marks and depth indicator; detailed view adds ripples, building edges, evacuation rings and flow highlights.

### Isometric / 3D city

- Water visibly covers the road.
- Animated flow.
- Water edge around nearby buildings.
- Affected vehicles stop or reroute.

**Expanded visual rules**

- **Water surface:** a blue translucent plane sits above the road mesh at a height driven by water level. Shallow water is thin and transparent; deeper water is darker and covers more tiles.
- **Animated flow:** moving highlights and ripples travel along the river direction; turbulence increases during storms. No expensive fluid simulation.
- **Water edge around buildings:** wet seams and small foam lines appear where water meets structure bases. Nearby buildings show a flood-risk tint until mitigation completes.
- **Affected vehicles:** 3D cars and emergency units follow the same blocked-road set as the 2D map, so they visibly slow, stop or divert.
- **Flood barriers:** when the river is high or critical, low barriers appear along vulnerable banks; they disappear as water recedes.
- **Incident beacon:** pulsing marker above the affected tile with severity colour and progress state.
- **Citizens:** instanced pedestrians move away from flooded tiles toward shelters; evacuation colour is amber.
- **Level of detail:** low tier keeps water planes, beacons and rerouting; high tier adds ripples, foam, wet seams and barrier detail.

### State-driven behaviour

| State | Visual result |
|---|---|
| Normal river | No flooded roads; calm flow; static banks. |
| Elevated / High | More flow highlights; vulnerable roads tint; river gauge warns. |
| Flooding | Low-lying roads blocked; water overlays; citizens evacuate; vehicles reroute. |
| Critical | Wider flooded area; barriers visible; darker water; building-edge water. |
| Mitigation in progress | Work units and rescue crews visible; severity beacon begins to drop. |
| Resolved | Flood overlay fades; roads reopen; water level returns toward normal; vehicles resume normal routes. |

### Acceptance checks

- Flooding appears only when the derived water level crosses the defined threshold.
- Bridges remain clear until `critical`.
- Incident tiles and their immediate neighbours stay reachable for responders.
- Flooded roads are blocked in both renderers and in routing.
- Vehicles visibly stop or divert instead of driving through water.
- Citizens evacuate and return to normal behaviour after resolution.
- Water level and visual state agree with the HUD gauge.
- Reduced-motion devices keep the state readable without continuous animation.
