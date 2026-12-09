import type {
  DistrictId,
  IncidentCategory,
  ResourcePool,
  ResourceType,
  Severity,
} from './types';

/** Integer-only economy: every transaction uses whole units. */
export const RESOURCE_TYPES: readonly ResourceType[] = ['team', 'kit', 'generator'];

export const RESOURCE_LABELS: Record<ResourceType, string> = {
  team: 'Response Team',
  kit: 'Repair Kit',
  generator: 'Generator',
};

export const RESOURCE_SHORT: Record<ResourceType, string> = {
  team: 'Team',
  kit: 'Kit',
  generator: 'Gen',
};

export const RESOURCE_DESCRIPTIONS: Record<ResourceType, string> = {
  team: 'Rescue, evacuation and medical support.',
  kit: 'Bridges, roads, water systems and structures.',
  generator: 'Hospitals, shelters and critical power.',
};

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  critical: 3,
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  critical: 'Critical',
};

export const DISTRICT_LABELS: Record<DistrictId, string> = {
  residential: 'Residential',
  industrial: 'Industrial',
  commercial: 'West Market',
  medical: 'Medical',
  transit: 'Rail Yards',
  civic: 'Civic',
  downtown: 'Downtown',
  riverside: 'Riverside',
  energy: 'Energy',
  water: 'Water',
  transport: 'Transport',
  green: 'Green',
};

export const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  flood: 'Flooding',
  fire: 'Fire',
  medical: 'Medical',
  infrastructure: 'Infrastructure',
  power: 'Power',
  water: 'Water',
  weather: 'Weather',
  shelter: 'Shelter',
  comms: 'Communications',
  supply: 'Supply',
};

export const CATEGORY_METRIC: Record<
  IncidentCategory,
  'wellbeing' | 'infrastructure' | 'power' | 'water' | 'supply'
> = {
  flood: 'wellbeing',
  fire: 'wellbeing',
  medical: 'wellbeing',
  infrastructure: 'infrastructure',
  power: 'power',
  water: 'water',
  weather: 'infrastructure',
  shelter: 'wellbeing',
  comms: 'power',
  supply: 'supply',
};

export const TILE_WIDTH = 30;
export const TILE_HEIGHT = 15;
export const MAP_ORIGIN_X = 450;
export const MAP_ORIGIN_Y = 70;
export const MAP_VIEWBOX = '140 20 620 380';

export const EMPTY_RESOURCES: ResourcePool = { team: 0, kit: 0, generator: 0 };
export const BASE_METRICS = {
  wellbeing: 70,
  infrastructure: 70,
  power: 70,
  water: 70,
  supply: 70,
};

/**
 * Non-player capacity added to every incident at resolution. Zero by design: the
 * community is the response, so an incident cannot stabilize without committed
 * units. Kept as a named constant so the rule is explicit and tunable.
 */
export const MUNICIPAL_STANDBY_UNITS = 0;
export const DIRECTIVE_BONUS = 2;
export const INFRASTRUCTURE_BONUS = 1;
export const RECOVERY_THRESHOLD = 30;
export const RECOVERY_BONUS = 4;
export const METRIC_MIN = 0;
export const METRIC_MAX = 100;

export const MILESTONES = {
  FIRST_RESOLUTION: 'first-resolution',
  TEN_INTERVENTIONS: 'ten-interventions',
  HUNDRED_INTERVENTIONS: 'hundred-interventions',
  ALL_DISTRICTS: 'all-districts',
  WEEK_OF_CARE: 'week-of-care',
} as const;

export const MILESTONE_LABELS: Record<string, string> = {
  [MILESTONES.FIRST_RESOLUTION]: 'First incident stabilized',
  [MILESTONES.TEN_INTERVENTIONS]: '10 community interventions',
  [MILESTONES.HUNDRED_INTERVENTIONS]: '100 community interventions',
  [MILESTONES.ALL_DISTRICTS]: 'Every incident handled in one day',
  [MILESTONES.WEEK_OF_CARE]: 'Seven days of continuous response',
};

export const CRON_HOUR_UTC = 0;
export const CRON_MINUTE_UTC = 5;
