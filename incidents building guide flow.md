This is exactly the next major upgrade CIVIC SHIFT needs. At the moment, the incidents are primarily represented through text, markers and progress indicators. What you need is a **visual incident simulation system** where players can immediately look at the 2D or 3D city and understand what is actually happening.

My recommendation is to build a dedicated **Incident Visualization & World Simulation Engine** rather than create 70 unrelated illustrations.

The 70 incidents should use reusable visual systems: fire, smoke, flooding, structural damage, electricity, medical emergencies, weather, crowds, communications failures and supply disruptions. Each incident then combines the appropriate visual assets, animations, affected objects and gameplay state.

For example, a bridge crack should visibly split the bridge deck in the city. A warehouse fire should show flames inside the warehouse, smoke above its roof, emergency vehicles approaching and a danger perimeter. A hospital generator failure should visibly darken the hospital and activate its backup-power failure indicators.

# **1. The visual incident system I recommend**

[Isometric warehouse fire with multiple fire engines and heavy smoke](https://images.openai.com/static-rsc-4/-7FCEUfoaaMUBrZNluoz3PWflFTxAGeiYtuuVN-MSYD_rWrN2krzRDavdhxBsmfVkAkugFAv_4xUcHrVVraR5nq1bXNvyeueADKjsJM2DiV6QD0JWPfGH3BCpWjfaAXR9IamQkYEM9oDSdWwJi4cTeWIYgR4mf3GVJE9hZw-j2MgElTZStY_O6epCAmm2H-E?purpose=inline)

**Fire and smoke system**

Real flames, smoke plumes, sparks, burning windows, fire spread states and emergency response.

[Flooded](https://images.openai.com/static-rsc-4/dmFBgEfgzFbBSXLzd8UMjYFZ6FtGdPQOOTj_7HNxFmNZ1KMmtD3NWfpmNya7d1hAnvDNXAOFpab3G8ME8i5uYVd6bYqP3XxRC_UacPPIIaI50IAdu2op9n1IlfGCefbaygJiVufT1Lvbz-H3ZADm7McBIsGlT7OMa9jDnDOdcIU?purpose=inline)

**Water and flooding system**

Water overlays, rising levels, flowing water, leaks, geysers, contaminated water and damaged infrastructure.

[POLY Soviet city](https://images.openai.com/static-rsc-4/Vls3PdtEzN4v-Y-yCxdsJVhf6s_Ohpa8SVuBgKCnrcpSB8qhMVy4m0PGNZ0RjLY-o2f8nv-Ygae9WKU1ghLs8MIu9ehvkmQcFpmuaTOV8OG7SjzenzZCd-VIVkWhND_Tp2dP5aUZL9newff7Jhcz33zh5_-YuiK_1YOKlwYFvd0?purpose=inline)

**Structural damage system**

Cracks, sinkholes, collapsed roads, damaged bridges, debris, tilted walls and repair animations.

[Power Network Tycoon on Steam](https://images.openai.com/static-rsc-4/7fVclqz4KwxUCqC5waWM5f6YW-AJm-zv5X5Vf0zx-7pEWl0Dj_OK9SrqHECutXlM5vVoMIRNcBFh5InzFvwmZcCLTYbx4e-_rMPTbdMX6iu1jAVS9SN_pjOCigzG-fy5xFO9Pam0c2h0rHvKqm4nwf5ZsVRZi7GIOkRj6h15NxM?purpose=inline)

**Electrical incident system**

Sparks, electrical arcs, damaged transformers, fallen cables, flickering lights and blackouts.

[Seguridad y Salud en la Construcción en Panamá: Decreto 2 de 2008](https://images.openai.com/static-rsc-4/LAyeat4Z2PfCcSBsiABHLE4SvjUvMRuODUaPa6Icc3qXvBg_MM3haQmi-P7m-CZA8465dFkac6pR3KPSlM0euZgWNEc9WMeyaNUGM4xRN_WltYrDCIbHczmltMv-VnxmwE2zmBNynO_VaF5Jg3VWcR_yhK8Fr6VwTsKVtFuAIPA?purpose=inline)

**Medical and shelter system**

Citizens, ambulance queues, evacuation, injured-person indicators, shelter crowds and medical response.

[Lancio su Steam: Il nuovo gioco di costruzione di città con meccaniche di sopravvivenza ha ottime recensioni e uno sconto di lancio del 30% - NotebookCheck.it News](https://images.openai.com/static-rsc-4/GcKRJ9S8ihaD2ToD4frsa91aE79h5Kl5YppQZpFA0nX4Ln2ONfVtUxfaE1DGRv4LV5MXL-mtO61G8fVnUjBg08fKLvwm3qpIdNHyZK2DVIkwezMzNV04qpG_B0AjS_cMSwRDGddJbH0jNOnNF7V1WcvacD4rsIQu_DrwSbInwBg?purpose=inline)

**Weather system**

Rain, lightning, wind, heat shimmer, fog, hail and ice.

[Взаимосвязь транспортной и складской логистики | Клеверенс](https://images.openai.com/static-rsc-4/q9rEAjimFaTCYEj8iH0KkRJH4438KoYzX8vdKqjfvGX9qoxpe8RHylIYjQHMK1I0fCbCaTikFOLMJV7j8N02HbTXUaRArWo_LIlfbcPjTQXEs-Q-oddPFmQ0QAkpp0RJM0arsGvsx-EL9nIUA_OGq2SDESDxwmSX1YUUQfCj_nc?purpose=inline)

**Communications and supply system**

Damaged towers, communication failures, empty shelves, cargo spills, blocked freight and disrupted deliveries.

# **2. How the 70 incidents should look in the actual city**

Here is the visual implementation direction for all 70. This is important because your coding agent must not simply add a generic red marker to every incident.

| #  | Incident                   | What players should see                     |
| -- | -------------------------- | ------------------------------------------- |
| 1  | Riverside Lane Flooding    | Water visibly covering the road             |
| 2  | Bridge Pier Scour          | Eroding water around bridge supports        |
| 3  | Storm Drain Blockage       | Water pooling around a blocked grate        |
| 4  | Basement Flooding          | Water pouring down cellar stairs            |
| 5  | Reservoir Overflow         | Water spilling over the containment wall    |
| 6  | Transit Tunnel Seepage     | Water dripping inside station entrance      |
| 7  | Flood Barrier Buckle       | Bent barrier and water pressure             |
| 8  | Warehouse Fire             | Flames inside loading bay and smoke         |
| 9  | Apartment Fire             | Smoke and flames from upper windows         |
| 10 | Factory Chimney Fire       | Glowing chimney and sparks                  |
| 11 | Substation Fire            | Electrical arcs and burning equipment       |
| 12 | Market Stall Fire          | Burning awnings and crates                  |
| 13 | Parkland Wildfire          | Burning trees and spreading smoke           |
| 14 | Hospital Wing Fire         | Smoke near critical-care entrance           |
| 15 | Ambulance Backlog          | Ambulances queued outside hospital          |
| 16 | Clinic Blackout            | Dark clinic and emergency lighting          |
| 17 | Heatstroke Cluster         | Citizens needing medical assistance         |
| 18 | Market Food Contamination  | Affected shoppers and closed stall          |
| 19 | School Flu Outbreak        | Empty classrooms and medical activity       |
| 20 | Intersection Crash         | Damaged cars and emergency responders       |
| 21 | Plaza Distress Call        | Person in distress and nearby crowd         |
| 22 | Bridge Deck Crack          | Visible fissure across bridge               |
| 23 | Road Collapse              | Sinkhole occupying a road lane              |
| 24 | Broken Water Main          | Water jet bursting from asphalt             |
| 25 | Fallen Streetlight         | Streetlight pole lying across pavement      |
| 26 | Fire Hydrant Burst         | Hydrant spraying water                      |
| 27 | Sewer Backup               | Dark water overflowing manhole              |
| 28 | Retaining Wall Failure     | Tilted wall and falling debris              |
| 29 | Substation Failure         | Silent equipment and dim district           |
| 30 | Downed Power Lines         | Fallen cables and electrical sparks         |
| 31 | Grid Cascade               | Multiple blocks progressively darkening     |
| 32 | Transformer Explosion      | Damaged transformer and smoke               |
| 33 | Hospital Generator Failure | Failing backup lights                       |
| 34 | Avenue Blackout            | Streetlights and buildings dark             |
| 35 | Solar Array Damage         | Broken panels and damaged equipment         |
| 36 | Treatment Contamination    | Discoloured water inside treatment plant    |
| 37 | Pump Station Failure       | Pump stopped and reservoir level falling    |
| 38 | Reservoir Valve Burst      | Water escaping from plant equipment         |
| 39 | Turbid Tap Water           | Murky water visible at affected homes       |
| 40 | Dry Fire Hydrant           | Hydrant with weak or absent water flow      |
| 41 | Brown Water Main           | Rust-coloured water spraying from valve     |
| 42 | Filtration Bed Damage      | Sludge leaking from treatment tanks         |
| 43 | Thunderstorm Front         | Lightning and dark clouds                   |
| 44 | Heavy Rain Warning         | Rain sheets and overflowing gutters         |
| 45 | Heatwave                   | Heat shimmer and sun-baked surfaces         |
| 46 | High Wind Event            | Bent trees and flying debris                |
| 47 | Dense Fog Bank             | Fog covering affected intersections         |
| 48 | Hailstorm                  | Hail hitting rooftops and roads             |
| 49 | Ice Storm                  | Ice-covered power lines and slippery roads  |
| 50 | Shelter Overflow           | Crowds queuing outside shelter              |
| 51 | Temporary Shelter Collapse | Torn canvas and fallen supports             |
| 52 | Evacuation Route Blocked   | Stopped buses and road closure              |
| 53 | School Lockdown            | School buildings in lockdown                |
| 54 | Nursing Home Evacuation    | Assisted evacuation and transport           |
| 55 | Displaced Families Arrival | Citizens gathering at civic hall            |
| 56 | Night Cold Exposure        | Citizens huddling near sheltered areas      |
| 57 | Cell Tower Down            | Damaged tower and communication outage      |
| 58 | Emergency Radio Failure    | Dispatch communication indicators failing   |
| 59 | Fiber Cut                  | Damaged underground cable and repair site   |
| 60 | Call Centre Overload       | Busy dispatch center and queued calls       |
| 61 | Public Alert Failure       | Silent sirens and failed warning indicators |
| 62 | Weather Radar Offline      | Dark radar equipment and missing signal     |
| 63 | Digital Signage Jamming    | Corrupted electronic billboards             |
| 64 | Stranded Delivery Van      | Delivery van stuck behind flooded road      |
| 65 | Warehouse Roof Collapse    | Collapsed roof and buried pallets           |
| 66 | Cargo Spill at Depot       | Containers and cargo scattered              |
| 67 | Fuel Tanker Leak           | Tanker and visible liquid spill             |
| 68 | Medical Supply Shortage    | Empty medical shelves                       |
| 69 | Grocery Stockout           | Empty market shelves                        |
| 70 | Rail Freight Derailment    | Tilted wagons blocking railway              |

This table should become the implementation checklist for the agent.

# **3. The most important architectural decision: one incident, two visual representations**

Your 2D and 3D maps must not have separate incident logic.

## **Shared incident architecture**

**Incident Simulation Engine**

Incident state · location · severity · progression · effects

**2D renderer**

[Emergency Crew 2 Global Warming on Steam](https://images.openai.com/static-rsc-4/BZeEbB8rx58RNhqgSzKeeH4B8oUH4GnHwobI3zlE7HCXDxm-opXITf6tvNhMV_nEn6PPz4EjlqGNMax2wO1Lu7xSgAcXtoTufwkVfulmhQGfacsjHgiDUd2uhpoLExSiulkivPGTAj8R-yz0w3362K1telz3uFO2B2YrK6vaWlM?purpose=inline)

Top-down overlays, symbols, affected tiles, animations

**Isometric renderer**

[Firefighters Extinguish a Fire in House Isometric City](https://images.openai.com/static-rsc-4/ACCGi1mMy4AveHnrm88wx03R3TgOEd--o9x9hLN6ygN18xzJE6Ia5u0-G3Ti8hgQtPyWaMsDWESa1UYM3Tcwyv2ZG983GFlb2b5aa4abh8JUf2whTTpuHqiwDLsNjPYufk9kv0n5xywm4OIzdDkXLk7ksgtzbdseOwlCsDbnomPwhhoVS9E3LLl9eJvdmdYb?purpose=inline)

3D-style geometry, effects, structures, characters

**Same gameplay outcome and shared city state**

Both renderers display the same incident and response progress

For example, Riverside Lane Flooding:

- In 2D: flooded road tiles, blue water overlays, blocked-road icon and water-depth indicator.
- In isometric: animated water surface, submerged road, flowing river, water particles and affected vehicles.
- In the shared simulation: the same flood severity, road closure, affected district and response progress.

This prevents the 2D map and 3D map from showing contradictory events.

# **4. Master prompt for your coding agent**

The following is the implementation brief I would give to a senior engineering agent. It is deliberately strict about actually implementing the incidents in the world rather than producing 70 decorative icons.

# CIVIC SHIFT — COMPLETE 70-INCIDENT VISUALIZATION ENGINE

## Production-Quality Incident Illustration, Environmental Effects, Isometric Rendering and 2D Map Integration

### ROLE

Act as a multidisciplinary AAA-quality game development team consisting of:

1. Principal Game Director.
2. Senior Gameplay Engineer.
3. Senior Simulation Architect.
4. Isometric 2.5D Rendering Engineer.
5. 2D Technical Artist.
6. 3D Environment and Asset Specialist.
7. SVG Illustration Specialist.
8. Character and Vehicle Animation Engineer.
9. VFX Artist.
10. Lighting and Environmental Effects Specialist.
11. UI/UX Game Designer.
12. Devvit Platform Engineer.
13. Performance Optimization Engineer.
14. QA and Gameplay Testing Engineer.

You are responsible for transforming CIVIC SHIFT's existing incident system into a complete visual incident simulation system.

You must implement all 70 supplied incidents.

This is not a request for 70 static icons.

Every incident must appear as a recognizable, location-specific event in both the 2D and isometric city maps.

Players must be able to look at the actual city and understand what is happening without relying entirely on textual descriptions.

---

# 1. PROJECT CONTEXT

CIVIC SHIFT is a community-driven daily city emergency and infrastructure management game built for Reddit using Devvit Interactive Posts.

The existing project already has:

- Isometric city map.
- 2D city map.
- Buildings.
- Roads.
- Bridges.
- Water infrastructure.
- Residential districts.
- Commercial districts.
- Industrial districts.
- Hospitals.
- Emergency units.
- Moving traffic.
- Incident list.
- Incident selection.
- Operations and objectives.
- Multiplayer community contributions.
- Camera controls.
- Zoom and pan.
- Shared city state.

Preserve all working functionality.

Do not create a separate application.

Do not replace the existing gameplay.

Do not turn the project into a static visualization.

Do not break Devvit compatibility.

Before implementation, inspect the actual repository and understand the current rendering and simulation architecture.

Read the project's existing master specification files and follow their requirements.

---

# 2. PRIMARY OBJECTIVE

Build a reusable, extensible Incident Visualization Engine.

All 70 incidents must have:

- A distinct visual identity.
- A valid map location.
- A visible affected object or area.
- Appropriate visual effects.
- Appropriate animation.
- Appropriate damage or environmental state.
- A severity representation.
- A lifecycle.
- A response lifecycle.
- A resolution animation.
- A corresponding 2D representation.
- A corresponding isometric representation.

The incident must modify the actual city world.

A floating red marker with an incident name is not an acceptable implementation.

A generic circle, flame emoji or warning icon is not a sufficient visual representation.

Icons can supplement the illustration but cannot replace it.

---

# 3. ARCHITECTURE: ONE INCIDENT SYSTEM, TWO RENDERERS

Build one authoritative incident model.

Both renderers must consume the same model.

Suggested conceptual architecture:

IncidentDefinition\
|\
IncidentInstance\
|\
IncidentSimulation\
|\
IncidentEffectResolver\
|\
+-- TopDown2DRenderer\
|\
+-- IsometricRenderer\
|\
+-- IncidentInspector\
|\
+-- ResponseSimulation

Do not maintain independent incident state for the 2D and 3D maps.

The two renderers must show the same location, severity, progression, damage and response state.

## Incident instance properties

Each incident should contain:

- id
- type
- category
- title
- description
- severity
- status
- districtId
- primaryTargetId
- affectedEntityIds
- worldPosition
- footprint
- visualProfile
- animationState
- activeEffects
- progression
- responseRequirements
- assignedUnits
- blockedRoadIds
- affectedBuildingIds
- affectedPopulation
- createdAt
- resolvedAt
- resolutionState

Use the actual project's existing schema conventions when possible.

Do not duplicate data unnecessarily.

---

# 4. INCIDENT VISUAL PRESET SYSTEM

Build reusable visual effect presets.

Create a visual effect library for:

A. Fire\
B. Smoke\
C. Water\
D. Flooding\
E. Sparks\
F. Electrical arcs\
G. Structural cracks\
H. Collapsed structures\
I. Debris\
J. Darkness\
K. Damaged lighting\
L. Rain\
M. Lightning\
N. Fog\
O. Wind\
P. Heat shimmer\
Q. Ice and hail\
R. Crowd activity\
S. Evacuation\
T. Medical response\
U. Vehicle damage\
V. Road closure\
W. Construction\
X. Pollution\
Y. Contamination\
Z. Communication failure\
AA. Supply disruption

Each visual preset must support:

- Position.
- Scale.
- Orientation.
- Intensity.
- Duration.
- Animation.
- Visibility.
- Layer ordering.
- Incident association.
- Resolution transition.

Use reusable SVG groups, vector assets, procedural geometry and lightweight animation.

Avoid creating 70 entirely independent rendering implementations.

Each incident should combine appropriate reusable effect presets with incident-specific geometry.

---

# 5. IMPLEMENT THE 70 INCIDENTS

The following list is authoritative for this task.

Preserve all incident names and categories.

Do not silently remove, rename or merge incidents.

### 21. Plaza Distress Call

2D:

- Distress location.
- Responding unit route.

Isometric:

- One person requiring help.
- Small concerned crowd.
- Responder approaching.

Use respectful, non-graphic character illustrations.

## CATEGORY 4 — INFRASTRUCTURE (22–28)

### 22. Bridge Deck Crack

2D:

- Visible crack across bridge road.
- Road restriction.

Isometric:

- Fissure geometry across bridge deck.
- Road barriers.
- Structural inspection markers.

### 23. Road Collapse

2D:

- Sinkhole footprint.
- Blocked lane.

Isometric:

- Road surface collapsed.
- Visible hole.
- Broken asphalt.
- Debris.
- Traffic diversion.

### 24. Broken Water Main

2D:

- Pipe failure location.
- Water impact area.

Isometric:

- Water geyser erupting from asphalt.
- Water pooling.
- Nearby road impact.

### 25. Fallen Streetlight

2D:

- Obstruction footprint.

Isometric:

- Pole lying across pavement.
- Damaged fixture.
- Blocked pedestrian path.

### 26. Fire Hydrant Burst

2D:

- Hydrant failure location.
- Water spray area.

Isometric:

- Visible hydrant.
- Animated water spray.
- Wet surrounding road.

### 27. Sewer Backup

2D:

- Affected sewer tile.
- Contamination footprint.

Isometric:

- Manhole overflowing.
- Dark water.
- Barriers around the affected area.

### 28. Retaining Wall Failure

2D:

- Damaged wall segment.
- Road risk area.

Isometric:

- Tilted wall.
- Falling debris.
- Exposed ground.
- Threatened road.

## CATEGORY 5 — POWER (29–35)

### 29. Substation Failure

2D:

- Substation disabled.
- Affected electrical network.

Isometric:

- Inactive equipment.
- Warning lights.
- District lighting changes.

### 30. Downed Power Lines

2D:

- Fallen cable footprint.
- Electrical danger perimeter.

Isometric:

- Cables lying across street.
- Intermittent sparks.
- Safety barriers.

### 31. Grid Cascade

2D:

- Sequentially affected district tiles.

Isometric:

- Buildings darkening in sequence.
- Streetlights switching off.
- Visible outage progression.

### 32. Transformer Explosion

2D:

- Damaged transformer.
- Electrical hazard zone.

Isometric:

- Blackened transformer.
- Smoke.
- Damaged enclosure.
- Residual sparks.

### 33. Hospital Generator Failure

2D:

- Hospital backup-power failure.

Isometric:

- Backup lights flickering and failing.
- Darkened hospital sections.
- Emergency indicators.

### 34. Avenue Blackout

2D:

- Affected road and building blocks.

Isometric:

- Streetlights off.
- Dark building windows.
- Vehicle headlights visible.

### 35. Solar Array Damage

2D:

- Damaged solar panel footprint.

Isometric:

- Shattered or displaced panels.
- Damaged equipment.
- Maintenance response.

## CATEGORY 6 — WATER (36–42)

### 36. Treatment Contamination

2D:

- Affected treatment plant.
- Water quality warning.

Isometric:

- Discoloured water in plant channels.
- Warning markers.
- Affected treatment equipment.

### 37. Pump Station Failure

2D:

- Disabled pump station.
- Reservoir-level warning.

Isometric:

- Stopped pumps.
- Inactive machinery.
- Visibly falling water level.

### 38. Reservoir Valve Burst

2D:

- Failed valve location.
- Water impact area.

Isometric:

- Burst pipe or valve.
- Water flowing through plant interior.
- Damaged equipment.

### 39. Turbid Tap Water

2D:

- Affected building network.

Isometric:

- Murky water shown at selected homes.
- Water-quality alert.
- Affected household indicators.

### 40. Dry Fire Hydrant

2D:

- Hydrant status.
- Water supply failure.

Isometric:

- Fire hydrant producing a weak trickle or no water.
- Nearby emergency context.

### 41. Brown Water Main

2D:

- Contaminated main segment.

Isometric:

- Rust-coloured water emerging from street valve.
- Road surface affected.

### 42. Filtration Bed Damage

2D:

- Damaged filtration section.

Isometric:

- Sludge leaking from tanks.
- Visible damaged filter bed.
- Containment barriers.

## CATEGORY 7 — WEATHER (43–49)

### 43. Thunderstorm Front

2D:

- Storm coverage.
- Lightning hazard.

Isometric:

- Dark clouds.
- Lightning flashes.
- Rain where appropriate.

### 44. Heavy Rain Warning

2D:

- Rain overlay.
- Drainage risk indicators.

Isometric:

- Visible rainfall.
- Wet roads.
- Overflowing gutters.
- Water accumulation.

### 45. Heatwave

2D:

- Heat warning.
- Affected district overlay.

Isometric:

- Heat shimmer.
- Strong sunlight.
- Dry vegetation.
- Affected citizens.

### 46. High Wind Event

2D:

- Wind direction and affected area.

Isometric:

- Bent tree crowns.
- Moving debris.
- Wind-reactive smoke.

### 47. Dense Fog Bank

2D:

- Fog visibility overlay.

Isometric:

- Localized atmospheric fog.
- Reduced visibility.
- Fog concentration near roads and river.

Keep incident objects and UI readable.

### 48. Hailstorm

2D:

- Hail coverage.

Isometric:

- Falling hail.
- Roof and awning impacts.
- Wet or temporarily covered surfaces.

### 49. Ice Storm

2D:

- Ice hazard overlay.
- Affected road and power network.

Isometric:

- Iced power lines.
- Frozen tree branches.
- Slippery roads.
- Traffic caution.

## CATEGORY 8 — SHELTER (50–56)

### 50. Shelter Overflow

2D:

- Shelter capacity exceeded.

Isometric:

- Citizens queueing outside shelter.
- Visible capacity warning.
- Overflow area.

### 51. Temporary Shelter Collapse

2D:

- Damaged shelter footprint.

Isometric:

- Torn canvas.
- Fallen supports.
- Displaced people.
- Emergency response.

### 52. Evacuation Route Blocked

2D:

- Blocked evacuation route.
- Alternative route.

Isometric:

- Buses stopped behind road closure.
- Visible road barrier.
- Evacuation traffic congestion.

### 53. School Lockdown

2D:

- School lockdown state.

Isometric:

- School buildings closed.
- Citizens sheltered inside.
- Appropriate warning signage.

### 54. Nursing Home Evacuation

2D:

- Evacuation route.
- Facility status.

Isometric:

- Assisted evacuation.
- Wheelchair-accessible transport.
- Responders helping residents.

### 55. Displaced Families Arrival

2D:

- Civic hall shelter population.

Isometric:

- Citizens gathering outside civic hall.
- Reception and support activity.

### 56. Night Cold Exposure

2D:

- Affected population location.

Isometric:

- Citizens visibly huddled in sheltered areas.
- Responders providing blankets and assistance.
- Nighttime environmental context.

Use respectful, non-graphic representation.

## CATEGORY 9 — COMMUNICATIONS (57–63)

### 57. Cell Tower Down

2D:

- Tower outage.
- Affected network area.

Isometric:

- Damaged or inactive tower.
- Dark signal equipment.
- Repair crew.

### 58. Emergency Radio Failure

2D:

- Communication link failure.

Isometric:

- Dispatch equipment indicators failing.
- Responders showing communication problems.
- Radio repair operation.

### 59. Fiber Cut

2D:

- Underground cable segment damaged.

Isometric:

- Roadside excavation.
- Exposed severed cable.
- Utility repair workers.

### 60. Call Centre Overload

2D:

- Dispatch capacity warning.

Isometric:

- Active call-centre building.
- Busy dispatch room visual.
- External service indicators.

### 61. Public Alert Failure

2D:

- Alert network failure.

Isometric:

- Silent sirens.
- Inactive public warning equipment.
- Maintenance indicators.

### 62. Weather Radar Offline

2D:

- Radar coverage unavailable.

Isometric:

- Inactive radar equipment.
- Dark radar display indicators.
- Repair operation.

### 63. Digital Signage Jamming

2D:

- Affected signage locations.

Isometric:

- Corrupted billboard visuals.
- Flickering digital signage.
- Maintenance response.

## CATEGORY 10 — SUPPLY (64–70)

### 64. Stranded Delivery Van

2D:

- Stuck vehicle.
- Blocked road connection.

Isometric:

- Delivery van trapped behind flooded or blocked road.
- Visible cargo.
- Diversion indicators.

### 65. Warehouse Roof Collapse

2D:

- Warehouse damage footprint.

Isometric:

- Collapsed roof.
- Debris.
- Buried pallets.
- Damaged warehouse structure.

### 66. Cargo Spill at Depot

2D:

- Depot obstruction area.

Isometric:

- Containers or cargo toppled.
- Scattered goods.
- Blocked loading area.

### 67. Fuel Tanker Leak

2D:

- Tanker location.
- Hazard area.

Isometric:

- Fuel tanker.
- Visible liquid spill.
- Safety perimeter.
- Appropriate emergency response.

### 68. Medical Supply Shortage

2D:

- Affected clinic inventory.

Isometric:

- Empty shelves.
- Medical staff inspecting supplies.
- Supply delivery objective.

### 69. Grocery Stockout

2D:

- Affected market inventory.

Isometric:

- Bare shelves.
- Empty market stalls.
- Supply replenishment operation.

### 70. Rail Freight Derailment

2D:

- Blocked railway segment.
- Derailment footprint.

Isometric:

- Tilted freight wagons.
- Damaged rail.
- Scattered cargo.
- Railway closure.

---

# 6. INCIDENT LIFECYCLE

Each incident must have a visual lifecycle.

States:

1. Dormant.
2. Warning.
3. Active.
4. Escalating.
5. Contained.
6. Under repair.
7. Recovering.
8. Resolved.

Visual effects must change according to lifecycle.

Example: Warehouse Fire.

Warning:

- Smoke begins appearing.

Active:

- Flames and smoke become visible.

Escalating:

- Fire intensity increases.
- Danger footprint expands according to simulation state.

Contained:

- Fire perimeter stabilizes.
- Smoke remains.

Under repair:

- Fire is extinguished.
- Crews inspect the building.

Recovering:

- Smoke fades.
- Damage remains visible.

Resolved:

- Fire effect disappears.
- Scorched building remains until actual repair restores it.

Do not remove all visible damage immediately upon marking an incident resolved.

---

# 7. LOCATION AND TARGETING

Incidents must attach to actual city objects.

Use the existing city map graph and entity data.

Examples:

- Apartment fire attaches to a residential building and affected floor.
- Bridge crack attaches to an actual bridge deck segment.
- Broken water main attaches to a road segment and water network.
- Transformer failure attaches to a real substation.
- Shelter overflow attaches to a real shelter building.
- Rail derailment attaches to the railway network.

If an incident requires an asset that does not exist, identify the missing asset and implement it using the existing map architecture.

Do not arbitrarily place incidents in empty map space.

Every incident should have a plausible location.

---

# 8. TWO-DIMENSIONAL RENDERING

The 2D city must show recognizable incident geometry.

Use:

- Affected tiles.
- Terrain overlays.
- Building state changes.
- Water overlays.
- Road closures.
- Crack paths.
- Damage shapes.
- Hazard perimeters.
- Crowd indicators.
- Smoke and fire effects.
- Incident-specific animations.

Avoid relying only on labels.

The 2D map should remain clear and functional.

---

# 9. ISOMETRIC RENDERING

The isometric city must show the physical event in the world.

Use:

- Procedural SVG geometry.
- Reusable vector assets.
- Building modifications.
- Animated environmental effects.
- Characters.
- Vehicles.
- Infrastructure damage.
- Terrain effects.

Respect:

- Existing isometric projection.
- Object scale.
- Camera zoom.
- Depth sorting.
- Occlusion.
- World coordinates.

Ensure incident effects appear attached to the affected building, road, bridge or infrastructure.

Do not position effects by manually hardcoding screen coordinates.

Use world coordinates and the existing projection functions.

---

# 10. VISUAL EFFECT SYSTEM

Create reusable and controllable effect systems.

Fire:

- Flame animation.
- Glow.
- Smoke.
- Sparks.

Water:

- Flowing surface.
- Splash.
- Spray.
- Ripple.
- Flood overlay.

Damage:

- Cracks.
- Debris.
- Broken surfaces.
- Tilted structures.

Electricity:

- Sparks.
- Arcs.
- Flicker.
- Outage lighting.

Weather:

- Rain.
- Lightning.
- Fog.
- Wind.
- Hail.
- Heat shimmer.
- Ice.

Population:

- Crowd.
- Evacuation.
- Queue.
- Medical assistance.

Supply:

- Cargo debris.
- Empty inventory.
- Stopped vehicles.
- Blocked transport.

Effects must be deterministic when they affect gameplay and visually smooth when rendered.

---

# 11. PLAYER INTERACTION

Players must be able to inspect an incident.

On selection:

- Highlight the affected structure.
- Highlight the incident footprint.
- Show severity.
- Show affected district.
- Show affected population.
- Show current progression.
- Show response requirements.
- Show blocked roads.
- Show available operations.

The incident inspector must remain synchronized with both maps.

Add a focus-incident camera action.

The player should be able to move from the incident list directly to its physical location.

---

# 12. RESPONSE AND RESOLUTION VISUALS

Every response operation must produce a visible consequence.

Examples:

Fire response:

- Fire engines approach.
- Firefighters operate.
- Flames reduce.
- Smoke gradually clears.

Flood response:

- Pumps arrive.
- Water levels decrease.
- Barriers appear.
- Roads reopen.

Infrastructure response:

- Engineers arrive.
- Barriers appear.
- Construction animation begins.
- Damage is repaired.

Medical response:

- Ambulances arrive.
- Citizens receive assistance.
- Queues decrease.

Power response:

- Utility vehicles arrive.
- Damaged equipment changes state.
- Lights return.

Supply response:

- Delivery vehicles arrive.
- Goods are unloaded.
- Shelves or storage areas refill.

Do not create decorative animations that contradict the authoritative operation state.

---

# 13. ASSET DESIGN AND ART QUALITY

All assets must use a consistent visual language.

Requirements:

- Isometric-compatible proportions.
- Consistent lighting direction.
- Consistent shadow direction.
- Consistent outline and detail level.
- Consistent palette.
- Correct object scale.
- Recognizable silhouettes.

Create asset families.

Do not create a completely different visual style for each incident.

Where suitable, use procedural SVG drawings instead of large image assets.

Do not use arbitrary external image downloads as live incident objects.

Assets must remain lightweight, reusable and bundled with the application where possible.

---

# 14. PERFORMANCE AND REDDIT DEVVIT

The implementation must work inside Reddit Devvit Interactive Posts.

Requirements:

- No expensive real-time 3D engine replacement.
- No unnecessary dependencies.
- No uncontrolled particle systems.
- No excessive SVG filters.
- No hundreds of unnecessary animation loops.
- Reuse visual components.
- Limit visible particles.
- Pause nonessential effects when appropriate.
- Optimize zoom levels.
- Preserve mobile and desktop usability.
- Preserve existing multiplayer synchronization.
- Preserve persistent game state.
- Keep simulation authoritative.

The same incident must not be simulated independently on every client.

Clients may interpolate visual animations, but consequential game state must come from the authoritative shared simulation.

Do not fake other players, incident progress or response results.

---

# 15. INCIDENT CATALOG VALIDATION

Create a validation test that confirms all 70 incident definitions exist.

Every definition must contain:

- Unique ID.
- Exact incident name.
- Correct category.
- 2D visual implementation.
- Isometric visual implementation.
- Target entity type.
- Effect preset.
- Animation profile.
- Lifecycle.
- Resolution behavior.

Produce a report that identifies any missing fields or unsupported target entities.

No incident may silently fall back to a generic marker.

A generic marker may be used only as an additional locator, never as the main illustration.

---

# 16. REQUIRED DEMONSTRATIONS

Implement and verify these representative scenarios first:

1. Riverside Lane Flooding.
2. Warehouse Fire.
3. Apartment Fire.
4. Intersection Crash.
5. Bridge Deck Crack.
6. Road Collapse.
7. Substation Failure.
8. Thunderstorm Front.
9. Shelter Overflow.
10. Rail Freight Derailment.

For each scenario:

- Trigger the incident.
- Show it on the 2D map.
- Show it on the isometric map.
- Select it.
- Inspect it.
- Dispatch a response.
- Show the response visually.
- Progress the operation.
- Resolve it.
- Verify the visual recovery.

After these work, complete the remaining incidents using the reusable effect systems.

---

# 17. ACCEPTANCE CRITERIA

The task is not complete until:

- All 70 incidents exist.
- All 70 incidents have unique recognizable visual configurations.
- All 70 incidents render on the 2D map.
- All 70 incidents render on the isometric map.
- Incident locations match between maps.
- Affected city entities visibly change.
- Visual effects reflect severity and lifecycle.
- Players can inspect incident locations.
- Response operations produce visual consequences.
- Resolution changes the city appearance.
- No incident uses only a generic warning marker.
- No incident uses hardcoded screen coordinates.
- The game remains performant.
- The game works inside Reddit Devvit.
- Existing multiplayer and daily gameplay remain intact.

---

# FINAL DIRECTIVE

CIVIC SHIFT must stop representing emergencies primarily through text.

Every emergency must become a visible event in the city.

Players should see the actual fire, flood, collapse, blackout, contamination, evacuation, damaged bridge, supply disruption or weather event.

The city itself must communicate the crisis.

The 2D and isometric maps must be two views of the same living world.

Implement the complete incident visualization architecture, complete all 70 incident definitions, test the representative scenarios and verify the final result in the real Reddit Devvit environment.

Do not stop at planning, mockups, placeholder icons or documentation. Build the working system.

# **5. How I would make sure the coding agent actually delivers**

I strongly recommend that you don't let the agent claim completion just because it added 70 entries to a configuration file.

Use this validation checklist after implementation:

**Incident implementation QA**

0/12 verified

All 70 incidents appear in the incident catalog.

Every incident has a distinct visual illustration, not just an icon.

Every incident renders in the 2D map.

Every incident renders in the isometric map.

The affected building, road or infrastructure visibly changes.

Incident effects change with severity.

The effects change during escalation and response.

Vehicles and citizens respond where appropriate.

Resolved incidents transition into a believable recovery state.

Switching map views preserves the same incident location and state.

The game works inside Reddit Devvit.

The representative scenarios have been tested end to end.

Reset checklist

**One final technical recommendation:** implement the 10 representative incidents first, but build the reusable architecture so all 70 can use it. This gives you a working visual foundation quickly, rather than ending up with 70 individually coded effects that are inconsistent, expensive and difficult to maintain.

For this hackathon, the strongest demonstration would be to open CIVIC SHIFT, trigger a warehouse fire, watch the flames and smoke appear on the actual building, see fire engines travel toward it, switch to the 2D map and see the exact same incident, then watch the city recover after the community responds. That is the kind of experience that makes the game feel like a real game rather than an emergency-management dashboard.

