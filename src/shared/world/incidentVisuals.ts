/**
 * Shared incident visual model.
 *
 * One authoritative profile per incident type is consumed by both the SVG
 * isometric map and the Three.js city. The renderers never invent their own
 * incident state: they read the same kind, location and intensity from here.
 */

import type { ViewIncident } from '../api';
import type { DistrictId, IncidentCategory, ResourceType, Severity } from '../types';

export type IncidentVisualKind =
  | 'flood-lane'
  | 'bridge-pier-scour'
  | 'storm-drain-blockage'
  | 'basement-flooding'
  | 'reservoir-overflow'
  | 'tunnel-seepage'
  | 'barrier-buckle'
  | 'warehouse-fire'
  | 'apartment-fire'
  | 'factory-chimney-fire'
  | 'substation-fire'
  | 'market-stall-fire'
  | 'parkland-wildfire'
  | 'hospital-wing-fire'
  | 'ambulance-backlog'
  | 'clinic-blackout'
  | 'heatstroke-cluster'
  | 'market-contamination'
  | 'school-flu'
  | 'intersection-crash'
  | 'plaza-distress'
  | 'bridge-deck-crack'
  | 'road-collapse'
  | 'water-main-break'
  | 'fallen-streetlight'
  | 'hydrant-burst'
  | 'sewer-backup'
  | 'retaining-wall-failure'
  | 'substation-failure'
  | 'downed-power-lines'
  | 'grid-cascade'
  | 'transformer-explosion'
  | 'hospital-generator-failure'
  | 'avenue-blackout'
  | 'solar-array-damage'
  | 'treatment-contamination'
  | 'pump-station-failure'
  | 'reservoir-valve-burst'
  | 'turbid-tap-water'
  | 'dry-fire-hydrant'
  | 'brown-water-main'
  | 'filtration-bed-damage'
  | 'thunderstorm-front'
  | 'heavy-rain-warning'
  | 'heatwave'
  | 'high-wind-event'
  | 'dense-fog-bank'
  | 'hailstorm'
  | 'ice-storm'
  | 'shelter-overflow'
  | 'temporary-shelter-collapse'
  | 'evacuation-route-blocked'
  | 'school-lockdown'
  | 'nursing-home-evacuation'
  | 'displaced-families-arrival'
  | 'night-cold-exposure'
  | 'cell-tower-down'
  | 'emergency-radio-failure'
  | 'fiber-cut'
  | 'call-centre-overload'
  | 'public-alert-failure'
  | 'weather-radar-offline'
  | 'digital-signage-jamming'
  | 'stranded-delivery-van'
  | 'warehouse-roof-collapse'
  | 'cargo-spill-at-depot'
  | 'fuel-tanker-leak'
  | 'medical-supply-shortage'
  | 'grocery-stockout'
  | 'rail-freight-derailment'
  /* fallback visual families used by the remaining scenario incidents */
  | 'fire'
  | 'flood'
  | 'structural'
  | 'power'
  | 'medical'
  | 'water'
  | 'weather'
  | 'shelter'
  | 'comms'
  | 'supply';

export type IncidentVisualSpec = {
  readonly number: number;
  readonly id: string;
  readonly title: string;
  readonly kind: IncidentVisualKind;
  readonly category: IncidentCategory;
  readonly district: DistrictId;
  readonly tile: { readonly x: number; readonly y: number };
  /** Point the camera should frame so the incident keeps its city context. */
  readonly focus: { readonly x: number; readonly y: number };
  readonly resource: ResourceType;
  readonly demand: number;
  readonly partialThreshold: number;
  readonly summary: string;
  readonly description: string;
  readonly consequence: string;
  readonly severity: Severity;
  /** Roads the visual incident closes for traffic and responders. */
  readonly blockedRoadKeys: readonly string[];
};

const spec = (
  number: number,
  id: string,
  title: string,
  kind: IncidentVisualKind,
  category: IncidentCategory,
  district: DistrictId,
  tileX: number,
  tileY: number,
  focusX: number,
  focusY: number,
  resource: ResourceType,
  demand: number,
  partialThreshold: number,
  summary: string,
  description: string,
  consequence: string,
  severity: Severity,
  blockedRoadKeys: readonly string[] = [],
): IncidentVisualSpec => ({
  number, id, title, kind, category, district,
  tile: { x: tileX, y: tileY },
  focus: { x: focusX, y: focusY },
  resource, demand, partialThreshold,
  summary, description, consequence, severity, blockedRoadKeys,
});

/** The first ten incidents, in the authoritative checklist order. */
export const INCIDENT_VISUAL_SPECS: readonly IncidentVisualSpec[] = [
  {
    number: 1,
    id: 'riverside-flood',
    title: 'Riverside Lane Flooding',
    kind: 'flood-lane',
    category: 'flood',
    district: 'riverside',
    tile: { x: 1, y: 3 },
    focus: { x: 3, y: 4 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'The low road is under water.',
    description: 'Floodwater covers Riverside Lane. Roads near the river are closed, traffic is diverting and residents are evacuating.',
    consequence: 'Water recedes and the lane reopens.',
    severity: 'critical',
    blockedRoadKeys: ['0,3', '3,3', '4,3', '0,2', '0,4', '3,2', '4,2'],
  },
  {
    number: 2,
    id: 'bridge-pier-scour',
    title: 'Bridge Pier Scour',
    kind: 'bridge-pier-scour',
    category: 'flood',
    district: 'riverside',
    tile: { x: 1, y: 10 },
    focus: { x: 3, y: 10 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'Fast water is eroding the bridge supports.',
    description: 'River flow is scouring the piers of the midtown bridge. Debris accumulates against the supports and the crossing is unsafe.',
    consequence: 'The piers are stabilised and the bridge reopened.',
    severity: 'high',
    blockedRoadKeys: ['1,10'],
  },
  {
    number: 3,
    id: 'storm-drain-blockage',
    title: 'Storm Drain Blockage',
    kind: 'storm-drain-blockage',
    category: 'infrastructure',
    district: 'downtown',
    tile: { x: 8, y: 5 },
    focus: { x: 8, y: 6 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'A blocked grate is flooding the intersection.',
    description: 'Leaves and debris have sealed the storm drain at the main intersection. Water is spreading across the junction.',
    consequence: 'The drain is cleared and the intersection drains.',
    severity: 'moderate',
    blockedRoadKeys: ['8,5'],
  },
  {
    number: 4,
    id: 'basement-flooding',
    title: 'Basement Flooding',
    kind: 'basement-flooding',
    category: 'flood',
    district: 'residential',
    tile: { x: 10, y: 2 },
    focus: { x: 11, y: 3 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Water is pouring into a basement.',
    description: 'Water is running down the cellar steps of a residential home and collecting at the entrance. Residents need help to safety.',
    consequence: 'The basement is pumped out and the entrance protected.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 5,
    id: 'reservoir-overflow',
    title: 'Reservoir Overflow',
    kind: 'reservoir-overflow',
    category: 'water',
    district: 'water',
    tile: { x: 2, y: 14 },
    focus: { x: 4, y: 15 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'Water is spilling over the reservoir wall.',
    description: 'The reservoir has overtopped its containment wall. Water is spilling into the plant and threatening nearby equipment.',
    consequence: 'The overflow is controlled and the reservoir level stabilised.',
    severity: 'critical',
    blockedRoadKeys: [],
  },
  {
    number: 6,
    id: 'transit-tunnel-seepage',
    title: 'Transit Tunnel Seepage',
    kind: 'tunnel-seepage',
    category: 'infrastructure',
    district: 'transport',
    tile: { x: 6, y: 18 },
    focus: { x: 7, y: 17 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'Water is seeping into the station entrance.',
    description: 'Water is trickling down the rail station stairwell. Safety barriers are needed before passengers enter the platform.',
    consequence: 'The seepage is sealed and the entrance reopened.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 7,
    id: 'flood-barrier-buckle',
    title: 'Flood Barrier Buckle',
    kind: 'barrier-buckle',
    category: 'flood',
    district: 'riverside',
    tile: { x: 0, y: 10 },
    focus: { x: 2, y: 10 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'A flood barrier is bending under water pressure.',
    description: 'The riverside flood barrier has buckled. Water is pushing against the weak section and the defence could fail.',
    consequence: 'The barrier is braced and the pressure relieved.',
    severity: 'high',
    blockedRoadKeys: ['0,10'],
  },
  {
    number: 8,
    id: 'warehouse-fire',
    title: 'Warehouse Fire',
    kind: 'warehouse-fire',
    category: 'fire',
    district: 'industrial',
    tile: { x: 17, y: 1 },
    focus: { x: 16, y: 3 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'The warehouse loading bay is burning.',
    description: 'Flames are inside the loading bay, pallets are burning and dark smoke is rising above the roof. Fire crews need an access perimeter.',
    consequence: 'The fire is extinguished and the warehouse secured.',
    severity: 'critical',
    blockedRoadKeys: [],
  },
  {
    number: 9,
    id: 'apartment-fire',
    title: 'Apartment Fire',
    kind: 'apartment-fire',
    category: 'fire',
    district: 'residential',
    tile: { x: 13, y: 2 },
    focus: { x: 13, y: 4 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'Smoke and flames are coming from upper windows.',
    description: 'An apartment block has caught fire on the upper floors. Smoke is spreading and residents are evacuating.',
    consequence: 'The fire is out and residents are accounted for.',
    severity: 'critical',
    blockedRoadKeys: [],
  },
  {
    number: 10,
    id: 'factory-chimney-fire',
    title: 'Factory Chimney Fire',
    kind: 'factory-chimney-fire',
    category: 'fire',
    district: 'industrial',
    tile: { x: 18, y: 1 },
    focus: { x: 17, y: 3 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'The factory chimney is glowing and throwing sparks.',
    description: 'The industrial chimney is burning hot, throwing sparks and heavy smoke over the factory district.',
    consequence: 'The chimney fire is extinguished and sparks contained.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 11,
    id: 'substation-fire',
    title: 'Substation Fire',
    kind: 'substation-fire',
    category: 'fire',
    district: 'industrial',
    tile: { x: 17, y: 3 },
    focus: { x: 16, y: 5 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'Electrical equipment is burning at the substation.',
    description: 'Transformers are burning and throwing blue-white arcs. A safety perimeter is needed before engineers can work.',
    consequence: 'The fire is out and the substation is isolated.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 12,
    id: 'market-stall-fire',
    title: 'Market Stall Fire',
    kind: 'market-stall-fire',
    category: 'fire',
    district: 'downtown',
    tile: { x: 13, y: 9 },
    focus: { x: 12, y: 10 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Market awnings and crates are burning.',
    description: 'Fire has taken hold of the market stalls. Smoke is spreading and nearby shoppers are moving away.',
    consequence: 'The stall fire is extinguished and the market reopened.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 13,
    id: 'parkland-wildfire',
    title: 'Parkland Wildfire',
    kind: 'parkland-wildfire',
    category: 'fire',
    district: 'green',
    tile: { x: 6, y: 1 },
    focus: { x: 6, y: 4 },
    resource: 'team',
    demand: 4,
    partialThreshold: 2,
    summary: 'Trees are burning across the green corridor.',
    description: 'Fire is moving through the park canopy. Smoke is spreading over the green corridor and a firebreak is needed.',
    consequence: 'The wildfire is contained and the park secured.',
    severity: 'critical',
    blockedRoadKeys: [],
  },
  {
    number: 14,
    id: 'hospital-wing-fire',
    title: 'Hospital Wing Fire',
    kind: 'hospital-wing-fire',
    category: 'fire',
    district: 'medical',
    tile: { x: 18, y: 9 },
    focus: { x: 17, y: 10 },
    resource: 'team',
    demand: 4,
    partialThreshold: 2,
    summary: 'Smoke is pouring from the critical-care wing.',
    description: 'A wing of the hospital is burning. Patients are being evacuated and emergency access must stay clear.',
    consequence: 'The wing fire is out and patients are safe.',
    severity: 'critical',
    blockedRoadKeys: [],
  },
  {
    number: 15,
    id: 'ambulance-backlog',
    title: 'Ambulance Backlog',
    kind: 'ambulance-backlog',
    category: 'medical',
    district: 'medical',
    tile: { x: 18, y: 10 },
    focus: { x: 17, y: 11 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Ambulances are queued outside the emergency entrance.',
    description: 'The hospital entrance is congested with waiting ambulances. Medical staff need a clear route for incoming cases.',
    consequence: 'The queue is cleared and the entrance flows again.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 16,
    id: 'clinic-blackout',
    title: 'Clinic Blackout',
    kind: 'clinic-blackout',
    category: 'power',
    district: 'medical',
    tile: { x: 17, y: 9 },
    focus: { x: 16, y: 10 },
    resource: 'generator',
    demand: 2,
    partialThreshold: 1,
    summary: 'The clinic has lost power.',
    description: 'Clinic windows are dark and only emergency lighting remains. Backup power needs to be restored.',
    consequence: 'Backup power is online and the clinic is lit again.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 17,
    id: 'heatstroke-cluster',
    title: 'Heatstroke Cluster',
    kind: 'heatstroke-cluster',
    category: 'medical',
    district: 'civic',
    tile: { x: 10, y: 14 },
    focus: { x: 11, y: 14 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Citizens need help in the heat.',
    description: 'Several people need medical assistance in the plaza. Responders are approaching with shade and water.',
    consequence: 'Affected citizens are treated and cooled.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 18,
    id: 'market-food-contamination',
    title: 'Market Food Contamination',
    kind: 'market-contamination',
    category: 'medical',
    district: 'downtown',
    tile: { x: 13, y: 9 },
    focus: { x: 12, y: 10 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'A market stall is contaminated and closed.',
    description: 'Shoppers are affected near the stall. The stall is closed and medical teams are checking those exposed.',
    consequence: 'The stall is cleared and reopened safely.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 19,
    id: 'school-flu-outbreak',
    title: 'School Flu Outbreak',
    kind: 'school-flu',
    category: 'medical',
    district: 'residential',
    tile: { x: 15, y: 3 },
    focus: { x: 14, y: 5 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Classrooms are empty during the outbreak.',
    description: 'The school has reduced activity and medical staff are moving through the building to check students.',
    consequence: 'The outbreak is contained and classes resume.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 20,
    id: 'intersection-crash',
    title: 'Intersection Crash',
    kind: 'intersection-crash',
    category: 'infrastructure',
    district: 'downtown',
    tile: { x: 14, y: 12 },
    focus: { x: 13, y: 13 },
    resource: 'team',
    demand: 3,
    partialThreshold: 2,
    summary: 'A collision is blocking the intersection.',
    description: 'Damaged vehicles are scattered across the junction. Responders and barriers are securing the crash site.',
    consequence: 'The wreckage is cleared and traffic flows again.',
    severity: 'high',
    blockedRoadKeys: ['14,12'],
  },
  {
    number: 21,
    id: 'plaza-distress-call',
    title: 'Plaza Distress Call',
    kind: 'plaza-distress',
    category: 'medical',
    district: 'civic',
    tile: { x: 10, y: 14 },
    focus: { x: 11, y: 14 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'A person needs help in the plaza.',
    description: 'A citizen is asking for help in the plaza. A small concerned crowd has gathered and a responder is approaching.',
    consequence: 'The citizen is assisted and the crowd disperses calmly.',
    severity: 'moderate',
    blockedRoadKeys: [],
  },
  {
    number: 22,
    id: 'bridge-deck-crack',
    title: 'Bridge Deck Crack',
    kind: 'bridge-deck-crack',
    category: 'infrastructure',
    district: 'riverside',
    tile: { x: 1, y: 4 },
    focus: { x: 3, y: 5 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'A fissure has split the bridge deck.',
    description: 'A visible crack runs across the bridge road. Barriers and inspection markers are needed while engineers assess it.',
    consequence: 'The deck is repaired and the bridge restriction lifted.',
    severity: 'high',
    blockedRoadKeys: ['1,4'],
  },
  {
    number: 23,
    id: 'road-collapse',
    title: 'Road Collapse',
    kind: 'road-collapse',
    category: 'infrastructure',
    district: 'riverside',
    tile: { x: 3, y: 6 },
    focus: { x: 4, y: 7 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'A sinkhole has swallowed a road lane.',
    description: 'The road surface has collapsed into a visible hole. Broken asphalt and debris block the lane and traffic must divert.',
    consequence: 'The sinkhole is filled and the lane reopened.',
    severity: 'high',
    blockedRoadKeys: ['3,6'],
  },
  {
    number: 24,
    id: 'broken-water-main',
    title: 'Broken Water Main',
    kind: 'water-main-break',
    category: 'water',
    district: 'downtown',
    tile: { x: 8, y: 12 },
    focus: { x: 9, y: 12 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'A water main has burst under the asphalt.',
    description: 'A geyser of water is erupting from the road and pooling across the intersection. Nearby traffic is affected.',
    consequence: 'The main is isolated and the road drained.',
    severity: 'high',
    blockedRoadKeys: ['8,12'],
  },
  {
    number: 25,
    id: 'fallen-streetlight',
    title: 'Fallen Streetlight',
    kind: 'fallen-streetlight',
    category: 'infrastructure',
    district: 'green',
    tile: { x: 4, y: 5 },
    focus: { x: 5, y: 6 },
    resource: 'kit',
    demand: 1,
    partialThreshold: 1,
    summary: 'A streetlight pole is lying across the pavement.',
    description: 'A fallen pole and damaged fixture block the pedestrian path beside the road.',
    consequence: 'The pole is cleared and the path reopened.',
    severity: 'low',
    blockedRoadKeys: ['4,5'],
  },
  {
    number: 26,
    id: 'fire-hydrant-burst',
    title: 'Fire Hydrant Burst',
    kind: 'hydrant-burst',
    category: 'water',
    district: 'residential',
    tile: { x: 12, y: 5 },
    focus: { x: 13, y: 6 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'A hydrant is spraying water across the road.',
    description: 'The hydrant has failed and is throwing a jet of water over the pavement, leaving the road wet and slippery.',
    consequence: 'The hydrant is shut off and the road drained.',
    severity: 'moderate',
    blockedRoadKeys: ['12,5'],
  },
  {
    number: 27,
    id: 'sewer-backup',
    title: 'Sewer Backup',
    kind: 'sewer-backup',
    category: 'water',
    district: 'riverside',
    tile: { x: 3, y: 12 },
    focus: { x: 4, y: 13 },
    resource: 'team',
    demand: 2,
    partialThreshold: 1,
    summary: 'Dark water is overflowing from a manhole.',
    description: 'The sewer has backed up and contaminated water is spreading across the tile. Barriers are needed around the area.',
    consequence: 'The backup is cleared and the area made safe.',
    severity: 'high',
    blockedRoadKeys: ['3,12'],
  },
  {
    number: 28,
    id: 'retaining-wall-failure',
    title: 'Retaining Wall Failure',
    kind: 'retaining-wall-failure',
    category: 'infrastructure',
    district: 'riverside',
    tile: { x: 0, y: 6 },
    focus: { x: 2, y: 6 },
    resource: 'kit',
    demand: 3,
    partialThreshold: 2,
    summary: 'A riverside wall is tilting and shedding debris.',
    description: 'The retaining wall beside the road is tilted, exposing ground and dropping debris onto the carriageway.',
    consequence: 'The wall is braced and the road cleared.',
    severity: 'high',
    blockedRoadKeys: ['0,6'],
  },
  {
    number: 29,
    id: 'substation-failure',
    title: 'Substation Failure',
    kind: 'substation-failure',
    category: 'power',
    district: 'energy',
    tile: { x: 18, y: 13 },
    focus: { x: 17, y: 14 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'The substation is silent and the district is dim.',
    description: 'Transformers are inactive and warning lights are on. Nearby district lighting has dropped.',
    consequence: 'The substation is restored and the district relit.',
    severity: 'high',
    blockedRoadKeys: [],
  },
  {
    number: 30,
    id: 'downed-power-lines',
    title: 'Downed Power Lines',
    kind: 'downed-power-lines',
    category: 'power',
    district: 'energy',
    tile: { x: 16, y: 13 },
    focus: { x: 15, y: 14 },
    resource: 'kit',
    demand: 2,
    partialThreshold: 1,
    summary: 'Cables are lying across the street with intermittent sparks.',
    description: 'Fallen power lines block the road and spark intermittently. Safety barriers are needed before repair crews can work.',
    consequence: 'The lines are secured and the street reopened.',
    severity: 'high',
    blockedRoadKeys: ['16,13'],
  },
  ...[
    spec(31, 'grid-cascade', 'Grid Cascade', 'grid-cascade', 'power', 'energy', 17, 14, 16, 15, 'kit', 3, 2,
      'Blocks are darkening in sequence.', 'The outage is cascading through the energy district. Streetlights are switching off block by block.', 'The cascade is stopped and power restored.', 'critical', []),
    spec(32, 'transformer-explosion', 'Transformer Explosion', 'transformer-explosion', 'power', 'energy', 19, 14, 18, 15, 'kit', 3, 2,
      'A transformer has exploded.', 'The transformer is blackened, smoke is rising and residual sparks remain around the damaged enclosure.', 'The transformer is replaced and the site made safe.', 'critical', []),
    spec(33, 'hospital-generator-failure', 'Hospital Generator Failure', 'hospital-generator-failure', 'power', 'medical', 18, 9, 17, 10, 'generator', 3, 2,
      'Hospital backup lighting is failing.', 'Backup lights flicker and fail across hospital sections while emergency indicators activate.', 'Backup power is restored to the hospital.', 'critical', []),
    spec(34, 'avenue-blackout', 'Avenue Blackout', 'avenue-blackout', 'power', 'downtown', 14, 5, 13, 6, 'generator', 2, 1,
      'An entire avenue is dark.', 'Streetlights are off and building windows are dark. Vehicle headlights are the only moving lights.', 'The avenue is relit.', 'high', ['14,5']),
    spec(35, 'solar-array-damage', 'Solar Array Damage', 'solar-array-damage', 'power', 'energy', 17, 18, 16, 17, 'kit', 2, 1,
      'Solar panels are shattered and displaced.', 'Broken panels and damaged equipment litter the array. A maintenance crew is needed.', 'The array is repaired and generating again.', 'moderate', []),
    spec(36, 'treatment-contamination', 'Treatment Contamination', 'treatment-contamination', 'water', 'water', 2, 14, 4, 15, 'kit', 3, 2,
      'Treatment water is discoloured.', 'Discoloured water moves through the plant channels with warning markers on affected equipment.', 'The contamination is flushed and treatment restored.', 'high', []),
    spec(37, 'pump-station-failure', 'Pump Station Failure', 'pump-station-failure', 'water', 'water', 2, 15, 4, 16, 'kit', 2, 1,
      'The pump station has stopped.', 'Pumps are inactive and machinery still. The reservoir level is visibly falling.', 'Pumps are restarted and the level stabilised.', 'high', []),
    spec(38, 'reservoir-valve-burst', 'Reservoir Valve Burst', 'reservoir-valve-burst', 'water', 'water', 2, 18, 4, 18, 'kit', 2, 1,
      'A valve has burst inside the reservoir plant.', 'Water escapes from the burst valve and spreads through the plant interior around damaged equipment.', 'The valve is replaced and the plant drained.', 'high', []),
    spec(39, 'turbid-tap-water', 'Turbid Tap Water', 'turbid-tap-water', 'water', 'residential', 10, 2, 11, 3, 'kit', 2, 1,
      'Homes are receiving murky water.', 'Murky water is visible at affected homes with water-quality alerts and household indicators.', 'Clear water is restored to the homes.', 'moderate', []),
    spec(40, 'dry-fire-hydrant', 'Dry Fire Hydrant', 'dry-fire-hydrant', 'water', 'residential', 12, 5, 13, 6, 'kit', 1, 1,
      'A hydrant has no water flow.', 'The hydrant produces only a trickle while nearby emergency context shows the supply failure.', 'Hydrant pressure is restored.', 'moderate', []),
    spec(41, 'brown-water-main', 'Brown Water Main', 'brown-water-main', 'water', 'downtown', 4, 12, 5, 12, 'kit', 2, 1,
      'Rust-coloured water is spraying from a valve.', 'Brown water erupts from a street valve and affects the road surface.', 'The main is flushed and the valve repaired.', 'moderate', ['4,12']),
    spec(42, 'filtration-bed-damage', 'Filtration Bed Damage', 'filtration-bed-damage', 'water', 'water', 2, 19, 4, 18, 'kit', 2, 1,
      'Sludge is leaking from the filter tanks.', 'A damaged filter bed leaks sludge with containment barriers around the tanks.', 'The filter bed is repaired and contained.', 'high', []),
    spec(43, 'thunderstorm-front', 'Thunderstorm Front', 'thunderstorm-front', 'weather', 'downtown', 10, 10, 10, 10, 'team', 3, 2,
      'A storm front with lightning is arriving.', 'Dark clouds cover the district, lightning flashes and rain begins to fall.', 'The front passes and skies clear.', 'high', []),
    spec(44, 'heavy-rain-warning', 'Heavy Rain Warning', 'heavy-rain-warning', 'weather', 'residential', 8, 3, 8, 5, 'team', 2, 1,
      'Heavy rain is overwhelming drainage.', 'Rain sheets sweep the district, roads are wet, gutters overflow and water accumulates.', 'Rain subsides and drainage recovers.', 'high', []),
    spec(45, 'heatwave', 'Heatwave', 'heatwave', 'weather', 'residential', 9, 3, 10, 4, 'team', 2, 1,
      'Extreme heat is affecting the district.', 'Heat shimmer rises from sun-baked surfaces, vegetation is dry and citizens seek shade.', 'Temperatures fall and residents recover.', 'moderate', []),
    spec(46, 'high-wind-event', 'High Wind Event', 'high-wind-event', 'weather', 'green', 6, 2, 6, 4, 'team', 2, 1,
      'Strong winds are moving through the city.', 'Tree crowns bend, debris skitters down streets and smoke drifts with the wind.', 'Winds ease and the area is cleared.', 'moderate', []),
    spec(47, 'dense-fog-bank', 'Dense Fog Bank', 'dense-fog-bank', 'weather', 'riverside', 0, 8, 2, 8, 'team', 1, 1,
      'Fog is reducing visibility.', 'Localized fog settles over intersections and the river while incident labels stay readable.', 'Fog clears and visibility returns.', 'low', []),
    spec(48, 'hailstorm', 'Hailstorm', 'hailstorm', 'weather', 'downtown', 11, 7, 11, 8, 'team', 2, 1,
      'Hail is striking roofs and awnings.', 'Falling hail hits rooftops and awnings, leaving wet and temporarily covered surfaces.', 'The hailstorm passes and streets dry.', 'moderate', []),
    spec(49, 'ice-storm', 'Ice Storm', 'ice-storm', 'weather', 'energy', 16, 14, 15, 14, 'kit', 3, 2,
      'Ice is coating power lines and roads.', 'Power lines and branches are iced, roads are slippery and traffic moves with caution.', 'Ice melts and the network is safe.', 'high', ['16,13']),
    spec(50, 'shelter-overflow', 'Shelter Overflow', 'shelter-overflow', 'shelter', 'residential', 6, 3, 7, 4, 'team', 3, 2,
      'The shelter is over capacity.', 'Citizens queue outside the shelter with a visible capacity warning and an overflow area.', 'Capacity is restored and the queue clears.', 'high', []),
    spec(51, 'temporary-shelter-collapse', 'Temporary Shelter Collapse', 'temporary-shelter-collapse', 'shelter', 'residential', 7, 3, 8, 4, 'team', 3, 2,
      'A temporary shelter has collapsed.', 'Torn canvas and fallen supports scatter the site while displaced people receive emergency help.', 'The shelter is rebuilt and residents rehoused.', 'high', []),
    spec(52, 'evacuation-route-blocked', 'Evacuation Route Blocked', 'evacuation-route-blocked', 'shelter', 'transport', 7, 18, 7, 17, 'team', 2, 1,
      'An evacuation route is blocked.', 'Buses are stopped behind a road barrier and evacuation traffic is congested. An alternative route is indicated.', 'The route is cleared and buses move again.', 'high', ['7,18']),
    spec(53, 'school-lockdown', 'School Lockdown', 'school-lockdown', 'shelter', 'residential', 15, 3, 14, 5, 'team', 2, 1,
      'The school is in lockdown.', 'The school building is closed, citizens shelter inside and warning signage is displayed.', 'The lockdown is lifted safely.', 'moderate', []),
    spec(54, 'nursing-home-evacuation', 'Nursing Home Evacuation', 'nursing-home-evacuation', 'shelter', 'medical', 17, 11, 16, 11, 'team', 3, 2,
      'Residents are being evacuated with assistance.', 'Wheelchair-accessible transport and responders help residents along a marked evacuation route.', 'All residents are evacuated safely.', 'high', []),
    spec(55, 'displaced-families-arrival', 'Displaced Families Arrival', 'displaced-families-arrival', 'shelter', 'civic', 11, 13, 11, 14, 'team', 2, 1,
      'Families are arriving at civic hall.', 'Citizens gather outside civic hall where reception and support activity is visible.', 'Families are registered and supported.', 'moderate', []),
    spec(56, 'night-cold-exposure', 'Night Cold Exposure', 'night-cold-exposure', 'shelter', 'residential', 10, 3, 11, 4, 'team', 2, 1,
      'People are exposed to the cold at night.', 'Citizens huddle in sheltered areas while responders provide blankets and assistance.', 'Everyone is moved to warmth.', 'high', []),
    spec(57, 'cell-tower-down', 'Cell Tower Down', 'cell-tower-down', 'comms', 'downtown', 13, 7, 12, 8, 'kit', 2, 1,
      'The communications tower is down.', 'The tower is damaged and inactive, signal equipment is dark and a repair crew is on site.', 'Tower service is restored.', 'high', []),
    spec(58, 'emergency-radio-failure', 'Emergency Radio Failure', 'emergency-radio-failure', 'comms', 'civic', 13, 13, 12, 14, 'kit', 2, 1,
      'Dispatch radio links are failing.', 'Dispatch equipment indicators fail, responders show communication problems and a radio repair operation begins.', 'Radio links are restored.', 'high', []),
    spec(59, 'fiber-cut', 'Fiber Cut', 'fiber-cut', 'comms', 'civic', 10, 13, 11, 14, 'kit', 2, 1,
      'An underground fiber cable is cut.', 'A roadside excavation exposes the severed cable while utility repair workers attend.', 'The fiber is spliced and service restored.', 'moderate', []),
    spec(60, 'call-centre-overload', 'Call Centre Overload', 'call-centre-overload', 'comms', 'civic', 13, 15, 12, 14, 'team', 2, 1,
      'Dispatch capacity is overloaded.', 'The call centre shows busy indicators and queued calls with external service warnings.', 'Call queues return to normal.', 'moderate', []),
    spec(61, 'public-alert-failure', 'Public Alert Failure', 'public-alert-failure', 'comms', 'civic', 11, 15, 11, 14, 'kit', 2, 1,
      'Public warning sirens are silent.', 'Sirens and public warning equipment are inactive with maintenance indicators visible.', 'The alert network is tested and restored.', 'high', []),
    spec(62, 'weather-radar-offline', 'Weather Radar Offline', 'weather-radar-offline', 'comms', 'energy', 18, 13, 17, 14, 'kit', 2, 1,
      'Weather radar coverage is unavailable.', 'Radar equipment is inactive, display indicators are dark and a repair operation is underway.', 'Radar coverage returns.', 'moderate', []),
    spec(63, 'digital-signage-jamming', 'Digital Signage Jamming', 'digital-signage-jamming', 'comms', 'downtown', 10, 6, 11, 7, 'kit', 1, 1,
      'Digital billboards are corrupted.', 'Billboards flicker with corrupted visuals while maintenance responds.', 'Signage is reset and displays normally.', 'low', []),
    spec(64, 'stranded-delivery-van', 'Stranded Delivery Van', 'stranded-delivery-van', 'supply', 'riverside', 3, 3, 4, 4, 'team', 2, 1,
      'A delivery van is trapped behind a closure.', 'The van is stuck behind a blocked road with visible cargo and diversion indicators.', 'The van is freed and cargo delivered.', 'moderate', ['3,3']),
    spec(65, 'warehouse-roof-collapse', 'Warehouse Roof Collapse', 'warehouse-roof-collapse', 'supply', 'industrial', 18, 2, 17, 3, 'kit', 3, 2,
      'A warehouse roof has collapsed.', 'The roof is collapsed, debris and buried pallets surround the damaged warehouse structure.', 'The roof is cleared and rebuilt.', 'critical', []),
    spec(66, 'cargo-spill-at-depot', 'Cargo Spill at Depot', 'cargo-spill-at-depot', 'supply', 'industrial', 18, 3, 17, 4, 'team', 2, 1,
      'Cargo is scattered across the depot.', 'Containers are toppled and goods scattered, blocking the loading area.', 'The depot is cleared and restocked.', 'moderate', []),
    spec(67, 'fuel-tanker-leak', 'Fuel Tanker Leak', 'fuel-tanker-leak', 'supply', 'industrial', 17, 5, 16, 6, 'team', 3, 2,
      'A tanker is leaking fuel.', 'A fuel tanker sits beside a visible liquid spill with a safety perimeter and emergency response.', 'The spill is contained and the tanker removed.', 'high', ['17,5']),
    spec(68, 'medical-supply-shortage', 'Medical Supply Shortage', 'medical-supply-shortage', 'supply', 'medical', 17, 9, 16, 10, 'team', 2, 1,
      'Clinic shelves are empty.', 'Medical staff inspect empty shelves and a supply delivery is prepared.', 'Supplies arrive and shelves are restocked.', 'moderate', []),
    spec(69, 'grocery-stockout', 'Grocery Stockout', 'grocery-stockout', 'supply', 'downtown', 13, 9, 12, 10, 'team', 2, 1,
      'Market shelves are bare.', 'Market stalls stand empty with bare shelves and a replenishment operation.', 'Stock is restored to the market.', 'moderate', []),
    spec(70, 'rail-freight-derailment', 'Rail Freight Derailment', 'rail-freight-derailment', 'supply', 'transport', 6, 18, 7, 17, 'kit', 4, 2,
      'Freight wagons are derailed.', 'Tilted wagons, damaged rail and scattered cargo block the railway line.', 'The line is cleared and reopened.', 'critical', ['6,18']),
  ],
];

/** Incidents 31–70 have a fully authored visual in each renderer. The generic
 * recipe renderer is only a fallback for unknown future live incidents. */
export const BESPOKE_INCIDENT_KINDS: ReadonlySet<IncidentVisualKind> = new Set(
  INCIDENT_VISUAL_SPECS.filter((item) => item.number > 30).map((item) => item.kind),
);

/** Reusable effect vocabulary. Each incident combines a small recipe of these
 * presets; renderers interpret them in their own projection. */
export type IncidentEffectKind =
  | 'dark' | 'smoke' | 'fire' | 'water' | 'debris' | 'crowd' | 'barrier'
  | 'electric' | 'crack' | 'lights' | 'weather' | 'vehicle' | 'cargo'
  | 'signal' | 'infra';

export type IncidentRecipe = {
  readonly effects: readonly IncidentEffectKind[];
  readonly weather?: 'storm' | 'rain' | 'heat' | 'wind' | 'fog' | 'hail' | 'ice';
  readonly vehicle?: 'bus' | 'van' | 'tanker' | 'wagon' | 'engineer';
  readonly infra?: 'pipe' | 'pump' | 'valve' | 'tank' | 'hydrant' | 'panel' | 'tower' | 'radar';
};

export const INCIDENT_PRESETS: Partial<Record<IncidentVisualKind, IncidentRecipe>> = {
  'grid-cascade': { effects: ['dark', 'lights', 'electric'] },
  'transformer-explosion': { effects: ['fire', 'smoke', 'debris', 'electric'] },
  'hospital-generator-failure': { effects: ['dark', 'lights', 'infra'], infra: 'tank' },
  'avenue-blackout': { effects: ['dark', 'lights', 'vehicle'], vehicle: 'engineer' },
  'solar-array-damage': { effects: ['cargo', 'debris', 'electric'], infra: 'panel' },
  'treatment-contamination': { effects: ['water', 'signal', 'infra'], infra: 'tank' },
  'pump-station-failure': { effects: ['infra', 'water', 'dark'], infra: 'pump' },
  'reservoir-valve-burst': { effects: ['water', 'infra', 'debris'], infra: 'valve' },
  'turbid-tap-water': { effects: ['water', 'signal', 'crowd'] },
  'dry-fire-hydrant': { effects: ['infra', 'water', 'vehicle'], infra: 'hydrant', vehicle: 'engineer' },
  'brown-water-main': { effects: ['water', 'infra', 'barrier'], infra: 'pipe' },
  'filtration-bed-damage': { effects: ['water', 'debris', 'barrier'], infra: 'tank' },
  'thunderstorm-front': { effects: ['weather', 'electric'], weather: 'storm' },
  'heavy-rain-warning': { effects: ['weather', 'water'], weather: 'rain' },
  heatwave: { effects: ['weather', 'crowd'], weather: 'heat' },
  'high-wind-event': { effects: ['weather', 'debris'], weather: 'wind' },
  'dense-fog-bank': { effects: ['weather'], weather: 'fog' },
  hailstorm: { effects: ['weather', 'debris'], weather: 'hail' },
  'ice-storm': { effects: ['weather', 'electric', 'barrier'], weather: 'ice' },
  'shelter-overflow': { effects: ['crowd', 'signal', 'barrier'] },
  'temporary-shelter-collapse': { effects: ['debris', 'crowd', 'barrier'] },
  'evacuation-route-blocked': { effects: ['vehicle', 'barrier', 'crowd'], vehicle: 'bus' },
  'school-lockdown': { effects: ['dark', 'signal', 'crowd'] },
  'nursing-home-evacuation': { effects: ['vehicle', 'crowd', 'barrier'], vehicle: 'bus' },
  'displaced-families-arrival': { effects: ['crowd', 'signal', 'vehicle'], vehicle: 'van' },
  'night-cold-exposure': { effects: ['crowd', 'dark', 'vehicle'], vehicle: 'van' },
  'cell-tower-down': { effects: ['signal', 'debris', 'electric'], infra: 'tower' },
  'emergency-radio-failure': { effects: ['signal', 'electric', 'crowd'], infra: 'tower' },
  'fiber-cut': { effects: ['infra', 'debris', 'crowd'], infra: 'pipe' },
  'call-centre-overload': { effects: ['signal', 'crowd', 'lights'] },
  'public-alert-failure': { effects: ['signal', 'lights', 'crowd'] },
  'weather-radar-offline': { effects: ['signal', 'dark', 'crowd'], infra: 'radar' },
  'digital-signage-jamming': { effects: ['signal', 'lights', 'electric'] },
  'stranded-delivery-van': { effects: ['vehicle', 'barrier', 'cargo'], vehicle: 'van' },
  'warehouse-roof-collapse': { effects: ['debris', 'cargo', 'barrier'] },
  'cargo-spill-at-depot': { effects: ['cargo', 'debris', 'barrier'] },
  'fuel-tanker-leak': { effects: ['vehicle', 'water', 'barrier'], vehicle: 'tanker' },
  'medical-supply-shortage': { effects: ['cargo', 'crowd', 'signal'] },
  'grocery-stockout': { effects: ['cargo', 'crowd', 'signal'] },
  'rail-freight-derailment': { effects: ['vehicle', 'cargo', 'debris', 'barrier'], vehicle: 'wagon' },
};

/** Incident-specific objective chains. Kept beside the visual model so both
 * renderers and the shared engine resolve the same gameplay identity. */
export const INCIDENT_OBJECTIVES_BY_KIND: Record<IncidentVisualKind, readonly string[]> = {
  'flood-lane': ['Inspect flooded road', 'Locate blocked drainage', 'Close dangerous lane', 'Dispatch engineering crew', 'Clear obstruction', 'Deploy pumping support', 'Verify and reopen road'],
  'bridge-pier-scour': ['Inspect bridge supports', 'Mark scour zone', 'Close bridge lane', 'Dispatch engineering crew', 'Stabilise pier', 'Inspect pier integrity', 'Reopen crossing'],
  'storm-drain-blockage': ['Inspect blocked grate', 'Map surface pooling', 'Cordon intersection', 'Dispatch utility crew', 'Clear debris', 'Verify drainage', 'Reopen intersection'],
  'basement-flooding': ['Inspect cellar entrance', 'Check occupied homes', 'Set water barrier', 'Dispatch rescue crew', 'Pump basement', 'Verify structure safety'],
  'reservoir-overflow': ['Inspect reservoir wall', 'Mark spill path', 'Protect equipment', 'Dispatch utility crew', 'Relieve overflow', 'Stabilise reservoir level'],
  'tunnel-seepage': ['Inspect station entrance', 'Mark wet platform', 'Place safety barriers', 'Dispatch utility crew', 'Seal seepage', 'Verify platform safety'],
  'barrier-buckle': ['Inspect barrier stress', 'Mark weak section', 'Close riverside lane', 'Dispatch engineering crew', 'Brace barrier', 'Inspect deformation', 'Reopen lane'],
  'warehouse-fire': ['Inspect fire and exposures', 'Establish safety perimeter', 'Isolate utilities', 'Dispatch fire engine', 'Connect water supply', 'Suppress fire', 'Verify containment'],
  'apartment-fire': ['Inspect upper floors', 'Evacuate exposed residents', 'Establish perimeter', 'Dispatch fire engine', 'Suppress upper-floor fire', 'Check occupied flats', 'Verify containment'],
  'factory-chimney-fire': ['Inspect chimney stack', 'Clear roof area', 'Dispatch fire engine', 'Cool stack', 'Contain sparks', 'Inspect structure', 'Verify site safety'],
  'substation-fire': ['Inspect burning equipment', 'Isolate electrical supply', 'Establish hazard perimeter', 'Dispatch fire engine', 'Suppress equipment fire', 'Inspect transformers', 'Restore safe operation'],
  'market-stall-fire': ['Inspect burning stalls', 'Evacuate shoppers', 'Establish perimeter', 'Dispatch fire engine', 'Extinguish awnings and crates', 'Check adjacent stalls', 'Reopen market'],
  'parkland-wildfire': ['Inspect fire front', 'Map affected vegetation', 'Evacuate park users', 'Dispatch fire crews', 'Cut firebreak', 'Suppress burning trees', 'Verify no spread'],
  'hospital-wing-fire': ['Inspect affected wing', 'Protect critical-care entrance', 'Evacuate patients', 'Establish emergency access', 'Dispatch fire engine', 'Suppress wing fire', 'Verify ward safety'],
  'ambulance-backlog': ['Inspect entrance congestion', 'Prioritise waiting ambulances', 'Open triage lane', 'Dispatch medical coordinator', 'Clear ambulance queue', 'Verify emergency flow'],
  'clinic-blackout': ['Inspect clinic power', 'Check patients inside', 'Activate emergency lighting', 'Dispatch generator crew', 'Restore backup power', 'Verify clinical systems'],
  'heatstroke-cluster': ['Locate affected citizens', 'Provide shade and water', 'Request medical support', 'Dispatch responder', 'Treat citizens', 'Verify all accounted for'],
  'market-contamination': ['Inspect contaminated stall', 'Close the stall', 'Identify exposed shoppers', 'Dispatch medical team', 'Remove contaminated stock', 'Verify market safety'],
  'school-flu': ['Inspect school attendance', 'Isolate affected classrooms', 'Notify parents', 'Dispatch medical staff', 'Check students', 'Verify safe reopening'],
  'intersection-crash': ['Inspect collision site', 'Secure road lanes', 'Treat injured people', 'Dispatch responders', 'Clear damaged vehicles', 'Reopen intersection'],
  'plaza-distress': ['Locate citizen in distress', 'Keep crowd back', 'Call medical responder', 'Dispatch help', 'Assist citizen', 'Verify crowd safety'],
  'bridge-deck-crack': ['Inspect bridge deck', 'Mark fissure', 'Restrict bridge traffic', 'Dispatch engineer', 'Repair deck', 'Inspect integrity', 'Reopen bridge'],
  'road-collapse': ['Inspect sinkhole', 'Block collapsed lane', 'Set diversion', 'Dispatch engineering crew', 'Fill sinkhole', 'Inspect roadbed', 'Reopen lane'],
  'water-main-break': ['Inspect burst main', 'Isolate water valve', 'Cordon road', 'Dispatch utility crew', 'Stop geyser', 'Drain pooled water', 'Restore supply'],
  'fallen-streetlight': ['Inspect fallen pole', 'Block pedestrian path', 'Isolate power', 'Dispatch utility crew', 'Remove pole', 'Restore lighting', 'Reopen pavement'],
  'hydrant-burst': ['Inspect failing hydrant', 'Mark spray zone', 'Dispatch utility crew', 'Shut off hydrant', 'Drain road', 'Verify hydrant pressure'],
  'sewer-backup': ['Inspect overflowing manhole', 'Mark contamination area', 'Place barriers', 'Dispatch utility crew', 'Clear sewer blockage', 'Disinfect area', 'Reopen road'],
  'retaining-wall-failure': ['Inspect tilted wall', 'Block threatened road', 'Mark falling debris zone', 'Dispatch engineer', 'Brace wall', 'Clear debris', 'Reopen road'],
  'substation-failure': ['Inspect silent equipment', 'Check affected district', 'Activate warning lights', 'Dispatch utility crew', 'Restart transformers', 'Verify grid stability'],
  'downed-power-lines': ['Inspect fallen cables', 'Close street', 'Isolate power', 'Dispatch electrical crew', 'Secure lines', 'Restore service', 'Reopen street'],
  'grid-cascade': ['Map cascading outages', 'Prioritise critical blocks', 'Dispatch utility crews', 'Isolate failed feeders', 'Restore power block by block', 'Verify grid'],
  'transformer-explosion': ['Inspect destroyed transformer', 'Establish hazard zone', 'Dispatch fire and utility crews', 'Extinguish equipment fire', 'Replace transformer', 'Verify substation'],
  'hospital-generator-failure': ['Inspect backup lighting', 'Check critical wards', 'Activate emergency indicators', 'Dispatch generator crew', 'Restore backup power', 'Verify hospital systems'],
  'avenue-blackout': ['Inspect dark avenue', 'Check streetlights', 'Prioritise traffic signals', 'Dispatch utility crew', 'Restore avenue power', 'Verify lighting'],
  'solar-array-damage': ['Inspect broken panels', 'Isolate array', 'Dispatch maintenance crew', 'Replace panels', 'Reconnect array', 'Verify output'],
  'treatment-contamination': ['Inspect plant channels', 'Mark contaminated water', 'Stop intake', 'Dispatch water crew', 'Flush system', 'Verify water quality'],
  'pump-station-failure': ['Inspect stopped pumps', 'Check reservoir level', 'Dispatch utility crew', 'Restart pumps', 'Stabilise level', 'Verify supply'],
  'reservoir-valve-burst': ['Inspect failed valve', 'Isolate flow', 'Dispatch repair crew', 'Replace valve', 'Drain plant interior', 'Verify containment'],
  'turbid-tap-water': ['Inspect affected homes', 'Issue water-quality alert', 'Dispatch water crew', 'Flush household lines', 'Verify clear water'],
  'dry-fire-hydrant': ['Inspect hydrant flow', 'Check supply pressure', 'Dispatch utility crew', 'Restore hydrant pressure', 'Verify emergency supply'],
  'brown-water-main': ['Inspect rust-coloured spray', 'Close affected valve', 'Dispatch water crew', 'Flush main', 'Repair valve', 'Verify water colour'],
  'filtration-bed-damage': ['Inspect leaking filter bed', 'Contain sludge', 'Dispatch water crew', 'Repair filter bed', 'Restore filtration', 'Verify containment'],
  'thunderstorm-front': ['Track storm front', 'Warn exposed districts', 'Prepare drainage', 'Dispatch response teams', 'Monitor lightning', 'Verify conditions'],
  'heavy-rain-warning': ['Inspect drainage risk', 'Clear gutters', 'Warn low-lying roads', 'Dispatch response teams', 'Pump pooled water', 'Verify drainage'],
  heatwave: ['Map heat exposure', 'Open shade stations', 'Dispatch medical teams', 'Check vulnerable citizens', 'Verify everyone cooled'],
  'high-wind-event': ['Map wind path', 'Secure loose objects', 'Dispatch response crews', 'Clear fallen debris', 'Verify roads safe'],
  'dense-fog-bank': ['Measure visibility', 'Warn intersections', 'Slow traffic control', 'Dispatch spotters', 'Monitor fog bank', 'Verify visibility'],
  hailstorm: ['Track hail cells', 'Protect awnings', 'Dispatch response crews', 'Clear hail buildup', 'Verify roofs and roads'],
  'ice-storm': ['Map ice hazards', 'Treat power lines', 'Grit slippery roads', 'Dispatch utility crews', 'Restore grid', 'Verify road safety'],
  'shelter-overflow': ['Check shelter capacity', 'Open overflow area', 'Register arrivals', 'Dispatch support team', 'Stabilise shelter operations'],
  'temporary-shelter-collapse': ['Inspect collapsed shelter', 'Account for displaced people', 'Establish emergency area', 'Dispatch rescue crew', 'Rebuild shelter', 'Verify occupants safe'],
  'evacuation-route-blocked': ['Inspect blocked route', 'Set road closure', 'Find alternative route', 'Dispatch traffic crew', 'Clear blockage', 'Verify buses moving'],
  'school-lockdown': ['Inspect school status', 'Confirm citizens sheltered inside', 'Post warning signage', 'Dispatch safety team', 'Maintain lockdown', 'Verify safe release'],
  'nursing-home-evacuation': ['Inspect facility', 'Plan accessible route', 'Dispatch transport', 'Assist residents', 'Verify everyone relocated'],
  'displaced-families-arrival': ['Prepare civic hall', 'Register arriving families', 'Dispatch support team', 'Provide reception', 'Verify families supported'],
  'night-cold-exposure': ['Locate exposed citizens', 'Open sheltered areas', 'Dispatch blanket teams', 'Assist citizens', 'Verify everyone indoors'],
  'cell-tower-down': ['Inspect damaged tower', 'Map outage area', 'Isolate equipment', 'Dispatch repair crew', 'Restore tower power', 'Verify signal'],
  'emergency-radio-failure': ['Inspect dispatch equipment', 'Confirm failed links', 'Switch to backup channel', 'Dispatch radio technician', 'Repair equipment', 'Verify communications'],
  'fiber-cut': ['Locate cut cable', 'Excavate safely', 'Dispatch utility crew', 'Splice cable', 'Test connection', 'Restore service'],
  'call-centre-overload': ['Inspect call queues', 'Open overflow operators', 'Dispatch support staff', 'Prioritise emergency calls', 'Clear backlog', 'Verify response times'],
  'public-alert-failure': ['Inspect silent sirens', 'Activate backup alerts', 'Dispatch maintenance crew', 'Repair alert network', 'Test sirens', 'Verify coverage'],
  'weather-radar-offline': ['Inspect radar equipment', 'Check dark displays', 'Dispatch technician', 'Restore radar power', 'Verify storm tracking'],
  'digital-signage-jamming': ['Inspect corrupted displays', 'Isolate signage network', 'Dispatch technician', 'Reset billboards', 'Verify displays'],
  'stranded-delivery-van': ['Locate stuck van', 'Check road blockage', 'Set diversion', 'Dispatch recovery crew', 'Free van', 'Verify cargo route'],
  'warehouse-roof-collapse': ['Inspect collapsed roof', 'Secure site', 'Account for workers', 'Dispatch rescue crew', 'Clear debris', 'Verify structure'],
  'cargo-spill-at-depot': ['Inspect toppled containers', 'Block loading area', 'Dispatch logistics crew', 'Restack cargo', 'Clear spill', 'Verify depot access'],
  'fuel-tanker-leak': ['Inspect tanker leak', 'Establish safety perimeter', 'Stop flow', 'Dispatch hazardous-response crew', 'Contain spill', 'Verify site safety'],
  'medical-supply-shortage': ['Inspect clinic inventory', 'Prioritise critical supplies', 'Dispatch medical supply vehicle', 'Restock shelves', 'Verify inventory'],
  'grocery-stockout': ['Inspect empty market shelves', 'Prioritise essential stock', 'Dispatch delivery van', 'Restock stalls', 'Verify availability'],
  'rail-freight-derailment': ['Inspect derailed wagons', 'Close railway segment', 'Secure scattered cargo', 'Dispatch recovery crew', 'Clear line', 'Verify rail service'],
  fire: ['Inspect fire', 'Establish perimeter', 'Dispatch fire unit', 'Suppress fire', 'Verify containment'],
  flood: ['Inspect water', 'Close affected area', 'Dispatch crew', 'Mitigate flood', 'Verify safety'],
  structural: ['Inspect damage', 'Secure worksite', 'Dispatch engineer', 'Repair structure', 'Verify safety'],
  power: ['Inspect equipment', 'Isolate power', 'Dispatch utility crew', 'Restore service', 'Verify grid'],
  medical: ['Assess demand', 'Dispatch medical team', 'Treat citizens', 'Verify capacity'],
  water: ['Inspect water state', 'Dispatch water crew', 'Restore supply', 'Verify quality'],
  weather: ['Assess conditions', 'Warn districts', 'Dispatch response team', 'Verify conditions'],
  shelter: ['Check capacity', 'Register arrivals', 'Dispatch support', 'Verify operations'],
  comms: ['Locate outage', 'Dispatch technician', 'Restore signal', 'Verify communication'],
  supply: ['Inspect route', 'Clear blockage', 'Dispatch delivery', 'Verify stock'],
};

const BY_NUMBER = new Map(INCIDENT_VISUAL_SPECS.map((spec) => [spec.number, spec]));
const BY_ID = new Map(INCIDENT_VISUAL_SPECS.map((spec) => [spec.id, spec]));

/** Scenario incident ids/titles that should reuse one of the ten visual profiles. */
const ALIASES: Readonly<Record<string, number>> = {
  'market-flood': 1,
  'west-lane': 1,
  'long-flood': 1,
  'harbor-homes': 1,
  'market-drain': 3,
  'factory-fire': 10,
  'factory-blaze': 10,
  'Industrial Blaze': 10,
  'Factory Fire': 10,
  'clinic-power': 16,
  'Clinic Power Drop': 16,
  'heat-clinic': 17,
  'Heat Clinic': 17,
  'Heat Exposure Clinic': 17,
  'night-wards': 14,
  'Night Wards': 14,
};

export const visualSpecByNumber = (number: number): IncidentVisualSpec | null =>
  BY_NUMBER.get(number) ?? null;

export type IncidentVisual = {
  readonly kind: IncidentVisualKind;
  readonly spec: IncidentVisualSpec | null;
  readonly tile: { readonly x: number; readonly y: number };
  readonly intensity: number;
};

const CATEGORY_FALLBACK: Record<IncidentCategory, IncidentVisualKind> = {
  flood: 'flood',
  fire: 'fire',
  infrastructure: 'structural',
  power: 'power',
  water: 'water',
  weather: 'weather',
  shelter: 'shelter',
  comms: 'comms',
  medical: 'medical',
  supply: 'supply',
};

/** Resolve a live ViewIncident to the shared visual model. */
export const visualForIncident = (
  incident: Pick<ViewIncident, 'id' | 'title' | 'category' | 'tile' | 'severity' | 'committed' | 'demand'>,
): IncidentVisual => {
  const number = ALIASES[incident.id] ?? ALIASES[incident.title];
  const exact = BY_ID.get(incident.id) ?? null;
  const spec = exact ?? (number === undefined ? null : BY_NUMBER.get(number) ?? null);
  // An alias must keep the live incident's authoritative location. Only the
  // exact demo id is allowed to use the authored target tile.
  const tile = exact ? exact.tile : incident.tile;
  const unresolved = incident.demand <= 0 ? 1 : Math.max(0, 1 - incident.committed / incident.demand);
  const severityWeight = incident.severity === 'critical' ? 1 : incident.severity === 'high' ? 0.8 : incident.severity === 'moderate' ? 0.6 : 0.4;
  return {
    kind: spec?.kind ?? CATEGORY_FALLBACK[incident.category],
    spec,
    tile,
    intensity: Math.max(0.25, unresolved * severityWeight),
  };
};
