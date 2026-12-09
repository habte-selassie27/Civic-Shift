import type { CrewId } from './crews';
import type { DivisionId, SeasonRecord } from './season';
/**
 * CIVIC SHIFT canonical domain types.
 *
 * These types are shared by the browser client and the Devvit server. They are
 * versioned and deliberately free of platform imports so the game rules can be
 * tested without Devvit.
 */

export const SCHEMA_VERSION = 1;
export const SIMULATION_VERSION = '1.0.0';
export const MAX_REPORT_HISTORY = 30;
export const MAX_CONTRIBUTION_HISTORY = 500;
export const MAX_PLAYER_HISTORY = 30;

export type ResourceType = 'team' | 'kit' | 'generator';
export type ResourcePool = Record<ResourceType, number>;

/** Player-chosen operating doctrine; mechanically modifies resolution. */
export type DispatchDoctrine = 'rescue' | 'fortify' | 'restore';

export const DOCTRINE_LABELS: Record<DispatchDoctrine, string> = {
  rescue: 'Rescue',
  fortify: 'Fortify',
  restore: 'Restore',
};

export const DOCTRINE_DESCRIPTIONS: Record<DispatchDoctrine, string> = {
  rescue: '+1 effective on people incidents (flood, fire, medical, shelter).',
  fortify: '+1 effective on systems (power, water, infrastructure, weather).',
  restore: '+1 effective on logistics (supply, communications).',
};

const DOCTRINE_CATEGORIES: Record<DispatchDoctrine, readonly IncidentCategory[]> = {
  rescue: ['flood', 'fire', 'medical', 'shelter'],
  fortify: ['power', 'water', 'infrastructure', 'weather'],
  restore: ['supply', 'comms'],
};

export const doctrineMatches = (
  doctrine: DispatchDoctrine,
  category: IncidentCategory,
): boolean => DOCTRINE_CATEGORIES[doctrine].includes(category);

export type DistrictId =
  | 'residential'
  | 'industrial'
  | 'commercial'
  | 'medical'
  | 'transit'
  | 'civic'
  | 'downtown'
  | 'riverside'
  | 'energy'
  | 'water'
  | 'transport'
  | 'green';

export type IncidentCategory =
  | 'flood'
  | 'fire'
  | 'medical'
  | 'infrastructure'
  | 'power'
  | 'water'
  | 'weather'
  | 'shelter'
  | 'comms'
  | 'supply';

export type Severity = 'low' | 'moderate' | 'high' | 'critical';
export type Weather = 'clear' | 'rain' | 'storm' | 'heat';
export type OutcomeGrade = 'full' | 'partial' | 'unresolved';

export type Tile = {
  readonly x: number;
  readonly y: number;
  readonly terrain: 'grass' | 'water' | 'road' | 'plaza';
  readonly district: DistrictId;
  readonly building?: BuildingKind | undefined;
};

export type BuildingKind =
  | 'home'
  | 'hospital'
  | 'power'
  | 'water'
  | 'shelter'
  | 'fire'
  | 'civic'
  | 'church'
  | 'market'
  | 'factory'
  | 'tower'
  | 'bridge'
  | 'office'
  | 'hotel'
  | 'shop'
  | 'restaurant'
  | 'apartment'
  | 'school'
  | 'park'
  | 'warehouse'
  | 'substation'
  | 'clinic'
  | 'ambulance'
  | 'medical_supply'
  | 'city_hall'
  | 'community'
  | 'emergency_center'
  | 'power_station'
  | 'transformer'
  | 'water_plant'
  | 'reservoir'
  | 'pump'
  | 'bus_terminal'
  | 'rail_station'
  | 'logistics'
  | 'forest'
  | 'recreation';

export type IncidentDefinition = {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly severity: Severity;
  readonly category: IncidentCategory;
  readonly district: DistrictId;
  readonly tile: { readonly x: number; readonly y: number };
  readonly resource: ResourceType;
  readonly demand: number;
  readonly partialThreshold: number;
  readonly consequence: string;
  readonly accessibleLabel: string;
  /** Incident ID that must reach full success before this one receives a bonus. */
  readonly requires?: string | undefined;
  /** Incident-specific objective chain; falls back to category objectives. */
  readonly objectives?: readonly string[] | undefined;
};

export type DirectiveOption = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly categories: readonly IncidentCategory[];
};

export type ScenarioDefinition = {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly tagline: string;
  readonly briefing: string;
  readonly severity: Severity;
  readonly focusDistrict: DistrictId;
  readonly weather: Weather;
  readonly seed: number;
  readonly resources: ResourcePool;
  readonly incidents: readonly IncidentDefinition[];
  readonly directives: readonly DirectiveOption[];
  readonly designNotes: string;
};

export type TownMetrics = {
  wellbeing: number;
  infrastructure: number;
  power: number;
  water: number;
  supply: number;
};

export type CycleStatus = 'open' | 'resolved';

/** Shared, deterministic ten-incident challenge for one UTC date. */
export type DailyChallenge = {
  readonly id: string;
  readonly cycleId: string;
  readonly timezone: 'UTC';
  readonly version: number;
  readonly title: string;
  readonly tagline: string;
  readonly briefing: string;
  readonly severity: Severity;
  readonly focusDistrict: DistrictId;
  readonly weather: Weather;
  readonly seed: number;
  /** Exactly ten unique incident IDs from the 70-item library. */
  readonly incidentIds: readonly string[];
  readonly openedAt: string;
  readonly closesAt: string;
};

export type Contribution = {
  readonly id: string;
  readonly playerKey: string;
  readonly username: string;
  readonly cycleId: string;
  readonly incidentId: string;
  readonly resource: ResourceType;
  /** Units committed from the shared pool. Legacy records default to 1. */
  readonly units?: number | undefined;
  readonly doctrine?: DispatchDoctrine | undefined;
  /**
   * Where the credit came from. Operation entries use the deployment/working
   * path; they are credited to players but never add capacity a second time.
   */
  readonly source?: 'dispatch' | 'operation' | undefined;
  /** Units actually drawn from the shared pool. Defaults to `units`. */
  readonly poolSpend?: number | undefined;
  readonly directiveId: string;
  readonly createdAt: string;
  readonly simulationVersion: string;
};

export type IncidentOutcome = {
  readonly incidentId: string;
  readonly title: string;
  readonly grade: OutcomeGrade;
  readonly committed: number;
  readonly effective: number;
  readonly demand: number;
  readonly reason: string;
  readonly pointsAwarded: number;
};

export type DailyReport = {
  readonly cycleId: string;
  readonly scenarioId: string;
  readonly scenarioTitle: string;
  readonly resolutionId: string;
  readonly generatedAt: string;
  readonly outcomes: readonly IncidentOutcome[];
  readonly directiveWinner: string;
  readonly directiveLabel: string;
  readonly committed: ResourcePool;
  readonly remaining: ResourcePool;
  readonly metricsBefore: TownMetrics;
  readonly metricsAfter: TownMetrics;
  readonly chains: readonly string[];
  readonly discussionPrompt: string;
  readonly nextScenarioTitle: string;
  readonly participantCount: number;
};

export type CycleState = {
  id: string;
  dayNumber: number;
  scenarioId: string;
  scenarioVersion: number;
  status: CycleStatus;
  openedAt: string;
  /** Community directive tally; winning directive grants a resolution bonus. */
  votes: Record<string, number>;
  /** Trusted player keys that have voted at least once; votes can be changed. */
  voterKeys: string[];
  /** Player key -> chosen directive, used only for that player's own view. */
  voterChoices: Record<string, string>;
  resolvedAt: string | null;
  resolutionId: string | null;
  report: DailyReport | null;
};

export type CycleSummary = {
  readonly cycleId: string;
  readonly scenarioTitle: string;
  readonly status: CycleStatus;
  readonly full: number;
  readonly partial: number;
  readonly unresolved: number;
  readonly resolvedAt: string | null;
};

export type TownState = {
  schemaVersion: number;
  scope: string;
  installedOn: string;
  cycle: CycleState;
  /** Persisted daily ten-incident definition for this cycle. */
  challenge?: DailyChallenge | null;
  metrics: TownMetrics;
  resources: ResourcePool;
  modifiers: string[];
  milestones: string[];
  consecutiveSuccessfulDays: number;
  history: CycleSummary[];
  /** Structured objectives derived from today's incidents. */
  missions: Mission[];
  /** Deployed units with server-authoritative routes and ETAs. */
  units: CityUnit[];
  /** Persistent authoritative vehicle fleet + dispatched operations. */
  vehicles: Vehicle[];
  /** Road tiles closed by damage or community decision. */
  roadClosures: string[];
  /** Server-authoritative condition of surveyed city buildings. */
  buildingStates: Record<string, BuildingState>;
  /** Lightweight civilian model per district. */
  civilianState: Record<string, DistrictCivilianState>;
  /** Road tiles with damage or closure state. */
  roadStates: Record<string, { health: number; blocked: boolean }>;
  /** Deterministic mid-cycle incident evolution state. */
  evolutionLevel: number;
  evolutionLog: string[];
  extraIncidents: IncidentDefinition[];
  /** 2 = daily pools sized to the ten-incident challenge (one-time top-up done). */
  poolVersion?: number;
  /** Set on a player's private Daily Rush town (see shared/rush.ts). */
  rush?: RushInfo | null;
  /** Today's Daily Rush results per player (shared town only). */
  rushResults?: Record<string, RushResult>;
  /** Final crew totals and winner for recent days, newest first. */
  crewHistory?: CrewDayResult[];
  /** Today's server-confirmed live score events (see shared/liveScore.ts). */
  scoreEvents: ScoreEvent[];
  /** Most recent persisted daily report, carried across cycle rollover. */
  lastReport: DailyReport | null;
  contributions: Contribution[];
  /** Idempotency keys accepted this cycle (dispatches and directives). */
  actionKeys: string[];
  totalContributions: number;
  updatedAt: string;
};

/** --- Operations / mission layer --- */

export type MissionStage = 'locate' | 'deploy' | 'stabilize' | 'repair';
export type StructureCondition = 'damaged' | 'worksite' | 'restored';
export type ConstructionStage =
  | 'planning'
  | 'preparation'
  | 'work-started'
  | 'construction'
  | 'inspection'
  | 'completed';

export type MissionObjective = {
  id: string;
  label: string;
  completed: boolean;
};

export type DistrictCivilianState = {
  readonly district: DistrictId;
  readonly population: number;
  readonly atRisk: number;
  readonly evacuated: number;
  readonly shelter: number;
  readonly medicalDemand: number;
  readonly safety: number;
  readonly wellbeing: number;
};

export type Mission = {
  id: string;
  incidentId: string;
  title: string;
  stage: MissionStage;
  condition: StructureCondition;
  workUnits: number;
  repairUnits: number;
  /** Mid-cycle escalation applied to this incident's capacity requirement. */
  evolution: number;
  constructionStage: ConstructionStage;
  objectives: MissionObjective[];
  contributors: string[];
  completed: boolean;
  /** Runtime incident severity after vehicle work (overrides scenario severity). */
  runtimeSeverity?: Severity | undefined;
  /** Active dispatch operation id. */
  operationId?: string | null | undefined;
  /** In-progress flag for the shared world. */
  inProgress?: boolean | undefined;
  /** Server timestamp when this incident was first engaged. */
  startedAt?: string | null | undefined;
  /** Target response window in milliseconds. */
  targetMs?: number | undefined;
  /** Runtime state for the daily campaign. */
  status?: 'locked' | 'available' | 'active' | 'contained' | 'resolved' | 'failed' | undefined;
};

/** A private Daily Rush town: one player, a fixed time window. */
export type RushInfo = {
  readonly playerKey: string;
  readonly startedAt: string;
  readonly endsAt: string;
};

/** A player's Daily Rush result, checked and recorded by the server. */
export type RushResult = {
  readonly playerKey: string;
  readonly username: string;
  readonly cycleId: string;
  readonly score: number;
  /** Incidents fixed (of 10). */
  readonly fixed: number;
  /** Shared-pool units spent. */
  readonly used: number;
  /** Time from start until the last fix (all 10), or the time played so far. */
  readonly timeMs: number;
  /** All ten fixed, or the time window closed. */
  readonly finished: boolean;
  readonly allFixed: boolean;
};

/** One finished day of the crew competition. */
export type CrewDayResult = {
  readonly cycleId: string;
  readonly totals: Record<CrewId, number>;
  readonly winner: CrewId | null;
  /** Members of the winning crew who scored that day. */
  readonly champions?: readonly string[];
};

/** What a live score event was earned for. */
export type ScoreEventKind = 'first-on-scene' | 'work' | 'fixed' | 'before-escalation' | 'overcommit';

/**
 * One server-confirmed scoring moment. The id is derived from what happened
 * (cycle, incident, kind, crew), so the same moment can never pay twice.
 */
export type ScoreEvent = {
  readonly id: string;
  readonly cycleId: string;
  readonly playerKey: string;
  readonly incidentId: string;
  readonly incidentTitle: string;
  readonly kind: ScoreEventKind;
  readonly points: number;
  readonly at: string;
};

export type UnitType = 'rescue' | 'engineer' | 'medical' | 'supply';
export type UnitStatus = 'en-route' | 'working' | 'done';

/** Directive vehicle statuses (see shared/world/vehicles.ts `Vehicle`). */
export type VehicleStatus =
  | 'idle'
  | 'available'
  | 'dispatched'
  | 'traveling'
  | 'arriving'
  | 'working'
  | 'returning'
  | 'disabled';

export type VehiclePhase = 'none' | 'outbound' | 'working' | 'returning';

export type Vehicle = {
  readonly id: string;
  readonly type: UnitType;
  readonly name: string;
  readonly stationName: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly currentNodeId: string | null;
  readonly homeNodeId: string | null;
  readonly destinationNodeId: string | null;
  readonly destination: { readonly x: number; readonly y: number } | null;
  readonly route: readonly string[];
  readonly phase: VehiclePhase;
  readonly speed: number;
  readonly orientation: number;
  readonly assignedMission: string | null;
  readonly incidentId: string | null;
  readonly operationId: string | null;
  readonly status: VehicleStatus;
  readonly health: number;
  readonly available: boolean;
  readonly ownerKey: string;
  readonly doctrine: string | null;
  readonly action: string | null;
  readonly targetKey: string | null;
  readonly units: number;
  readonly departedAt: string | null;
  readonly travelDurationMs: number;
  readonly workStartedAt: string | null;
  readonly workDurationMs: number;
  readonly completedAt: string | null;
};

export type CityUnit = {
  readonly id: string;
  readonly type: UnitType;
  readonly missionId: string;
  readonly incidentId: string;
  readonly ownerKey: string;
  readonly route: readonly { readonly x: number; readonly y: number }[];
  readonly startedAt: string;
  readonly etaAt: string;
  readonly status: UnitStatus;
  readonly units: number;
  readonly doctrine: DispatchDoctrine;
};

export type OperationAction =
  | 'inspect'
  | 'deploy'
  | 'rescue'
  | 'fortify'
  | 'restore'
  | 'work'
  | 'repair'
  | 'survey'
  | 'repair-building'
  | 'evacuate'
  | 'close-road'
  | 'open-road'
  | 'repair-road'
  | 'role-tool'
  | 'cancel-assignment';

export type BuildingState = {
  health: number;
  condition: StructureCondition;
  surveyed: boolean;
  constructionStage?: ConstructionStage | undefined;
};

export type OperationInput = {
  readonly cycleId: string;
  readonly missionId: string;
  readonly action: OperationAction;
  readonly effort: number;
  readonly doctrine: DispatchDoctrine;
  readonly buildingId?: string | undefined;
  readonly roadKey?: string | undefined;
  readonly districtId?: DistrictId | undefined;
  /** Choose a specific authoritative vehicle to dispatch. */
  readonly vehicleId?: string | undefined;
  readonly idempotencyKey: string;
};

/** Four stages per incident across ten incidents: one player can fix the whole city in a shift. */
export const DAILY_ACTION_POINTS = 40;

export type PlayerRole =
  | 'Responder'
  | 'Rescue Specialist'
  | 'Engineer'
  | 'Medic'
  | 'Logistics Coordinator'
  | 'Emergency Commander';

export const roleForXp = (xp: number): PlayerRole => {
  if (xp >= 240) return 'Emergency Commander';
  if (xp >= 160) return 'Logistics Coordinator';
  if (xp >= 120) return 'Engineer';
  if (xp >= 80) return 'Medic';
  if (xp >= 40) return 'Rescue Specialist';
  return 'Responder';
};

export const ROLE_TOOL_LABELS: Record<PlayerRole, string> = {
  Responder: 'Field Assist: +1 work unit to the selected mission.',
  'Rescue Specialist': 'Rescue Push: +2 work units on a people-focused mission.',
  Medic: 'Triage Surge: +2 work units on a medical mission.',
  Engineer: 'Override: +2 repair units on a worksite.',
  'Logistics Coordinator': 'Resupply: +1 of each shared resource.',
  'Emergency Commander': 'Coordinate: +1 work unit to every active mission.',
};

export const ROLE_PERKS: Record<PlayerRole, string> = {
  Responder: 'Standard toolkit.',
  'Rescue Specialist': '+1 work capacity on rescue missions.',
  Medic: '+1 work capacity on medical missions and +3 score per stabilization.',
  Engineer: '+1 capacity on repairs and fortify missions.',
  'Logistics Coordinator': '+1 unit per deploy at no extra cost.',
  'Emergency Commander': '+1 action point per day and +2 score on every accepted operation.',
};

export const roleActionPoints = (role: string, cycleId: string, lastCycle: string | null): number => {
  const base = lastCycle === cycleId ? 0 : DAILY_ACTION_POINTS;
  return base + (role === 'Emergency Commander' ? 1 : 0);
};

/** Server-authoritative bonus for a player's role on a given incident. */
export const roleCapacityBonus = (role: string, category: IncidentCategory): number => {
  if (role === 'Rescue Specialist' && ['flood', 'fire', 'shelter'].includes(category)) return 1;
  if (role === 'Medic' && category === 'medical') return 1;
  if (role === 'Engineer' && ['power', 'water', 'infrastructure', 'weather'].includes(category)) return 1;
  return 0;
};

export type PresenceEntry = {
  readonly username: string;
  readonly role: PlayerRole | string;
  readonly lastSeen: string;
  readonly missionId: string | null;
};

export const PRESENCE_TIMEOUT_MS = 90_000;

export const missionUnitType = (category: IncidentCategory): UnitType => {
  if (category === 'medical' || category === 'shelter') return 'medical';
  if (category === 'power' || category === 'water' || category === 'infrastructure' || category === 'weather') return 'engineer';
  if (category === 'supply' || category === 'comms') return 'supply';
  return 'rescue';
};

/** Vehicle type a support operation sends: engineers fortify and restore; rescue sends the incident's own unit type. */
export const supportUnitType = (action: 'rescue' | 'fortify' | 'restore', category: IncidentCategory): UnitType =>
  action === 'fortify' || action === 'restore' ? 'engineer' : missionUnitType(category);

export type PlayerHistoryEntry = {
  readonly cycleId: string;
  readonly incidentId: string;
  readonly incidentTitle: string;
  readonly resource: ResourceType;
  readonly grade: OutcomeGrade | 'pending';
  readonly points: number;
};

export type PlayerRecord = {
  playerKey: string;
  username: string;
  /** Lifetime contribution points. */
  score: number;
  /** Validated score for the current daily challenge. */
  dailyScore?: number;
  /** Incidents resolved or contained by this player today. */
  dailyResolved?: number;
  /** Server-measured response time for today's shift in milliseconds. */
  dailyResponseMs?: number;
  cycleIdForShift?: string | null;
  shiftStartedAt?: string | null;
  streak: number;
  bestStreak: number;
  completed: number;
  lastCompletedCycle: string | null;
  actionPoints: number;
  /** The daily budget this player's current actionPoints were granted under (missing = the old budget of 3). */
  apGranted?: number;
  lastActionCycle: string | null;
  roleToolCycle: string | null;
  flairAwarded: boolean;
  xp: number;
  role: string;
  history: PlayerHistoryEntry[];
  achievements: string[];
  /** The crew this player competes for (see shared/crews.ts). */
  crew?: CrewId | null;
  /** Day the player joined their current crew. */
  crewJoinedCycle?: string | null;
  /** Last day the player picked or changed crew (one change per day). */
  crewChangedCycle?: string | null;
  /** Opted in to showing their crew on their Reddit flair. */
  crewFlair?: boolean;
  /** Flair text the game last set on Reddit (null: none set by the game). */
  crewFlairText?: string | null;
  /** Weekly seasons (see shared/season.ts). */
  division?: DivisionId;
  seasonId?: string | null;
  seasonPoints?: number;
  seasonHistory?: SeasonRecord[];
  /** Season whose streak shield was used (one per season). */
  shieldUsedSeason?: string | null;
};

export type GameSnapshot = {
  town: TownState;
  players: Record<string, PlayerRecord>;
  leaderboard: Record<string, number>;
};

export type TrustedIdentity = {
  readonly playerKey: string;
  readonly username: string;
};

export type DispatchInput = {
  readonly cycleId: string;
  readonly incidentId: string;
  readonly resource: ResourceType;
  readonly effort: number;
  readonly doctrine: DispatchDoctrine;
  readonly idempotencyKey: string;
};

export type VoteInput = {
  readonly cycleId: string;
  readonly directiveId: string;
  readonly idempotencyKey: string;
};
