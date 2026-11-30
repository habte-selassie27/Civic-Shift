import type { EngineError } from './engine';
import type { EnvironmentView } from './world/environment';
import type {
  BuildingState,
  CityUnit,
  DistrictCivilianState,
  Vehicle,
  DispatchDoctrine,
  Mission,
  PresenceEntry,
  CycleSummary,
  DailyChallenge,
  DailyReport,
  DirectiveOption,
  DistrictId,
  IncidentCategory,
  OutcomeGrade,
  PlayerHistoryEntry,
  ResourcePool,
  ResourceType,
  Severity,
  TownMetrics,
} from './types';

export type ApiError = {
  readonly ok: false;
  readonly error: EngineError;
  readonly message: string;
};

export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiError;

export type ViewIncident = {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  /** Runtime severity (scenario severity reduced by real work; see mission). */
  readonly severity: Severity;
  readonly category: IncidentCategory;
  readonly district: DistrictId;
  readonly tile: { readonly x: number; readonly y: number };
  readonly resource: ResourceType;
  readonly demand: number;
  readonly partialThreshold: number;
  readonly consequence: string;
  readonly accessibleLabel: string;
  readonly requires: string | null;
  /** Total capacity counted for the HUD: landed + en-route. */
  readonly committed: number;
  /** Capacity already on the ground: completed mission work plus arrived crews. */
  readonly landedCapacity: number;
  /** Capacity from crews still travelling or working, not yet landed. */
  readonly enRouteCapacity: number;
  readonly remainingCapacity: number;
};

export type PlayerView = {
  readonly username: string;
  readonly signedIn: boolean;
  readonly score: number;
  readonly dailyScore?: number;
  readonly dailyResolved?: number;
  readonly dailyResponseMs?: number;
  readonly shiftStartedAt?: string | null;
  readonly xp: number;
  readonly level: number;
  readonly role: string;
  readonly actionPoints: number;
  readonly roleToolCycle: string | null;
  readonly flairAwarded: boolean;
  readonly streak: number;
  readonly bestStreak: number;
  readonly completed: number;
  readonly achievements: readonly string[];
  readonly history: readonly PlayerHistoryEntry[];
};

export type GameView = {
  readonly cycleId: string;
  readonly dayNumber: number;
  readonly status: 'open' | 'resolved';
  readonly challenge?: DailyChallenge | null;
  readonly shiftElapsedMs?: number;
  readonly serverNow: string;
  readonly scenario: {
    readonly id: string;
    readonly title: string;
    readonly tagline: string;
    readonly briefing: string;
    readonly severity: Severity;
    readonly focusDistrict: DistrictId;
    readonly weather: string;
  };
  readonly resources: ResourcePool;
  readonly metrics: TownMetrics;
  readonly incidents: readonly ViewIncident[];
  readonly missions: readonly Mission[];
  readonly units: readonly CityUnit[];
  readonly vehicles: readonly Vehicle[];
  readonly buildingStates: Readonly<Record<string, BuildingState>>;
  readonly civilianState: Readonly<Record<string, DistrictCivilianState>>;
  readonly roadStates: Readonly<Record<string, { health: number; blocked: boolean }>>;
  readonly presence: readonly PresenceEntry[];
  readonly viewerKey: string | null;
  readonly escalationLevel: number;
  readonly evolutionLevel: number;
  readonly evolutionLog: readonly string[];
  readonly directives: {
    readonly options: readonly DirectiveOption[];
    readonly votes: Readonly<Record<string, number>>;
    readonly myVote: string | null;
    readonly totalVotes: number;
  };
  readonly myDispatch: { readonly incidentId: string; readonly resource: ResourceType } | null;
  readonly player: PlayerView;
  readonly report: DailyReport | null;
  readonly milestones: readonly string[];
  readonly history: readonly CycleSummary[];
  readonly myRank?: number | null;
  readonly leaderboard: readonly {
    readonly username: string;
    readonly score: number;
    readonly resolved?: number;
    readonly responseMs?: number;
  }[];
  readonly community: {
    readonly participants: number;
    readonly dispatches: number;
    readonly committed: ResourcePool;
    readonly activity: readonly ActivityEntry[];
  };
  readonly resolutionAt: string;
  /** QA installations allow unlimited actions for repeated testing. */
  readonly unlimitedActions: boolean;
  /** Derived, deterministic living-world state (river, weather, time of day). */
  readonly environment: EnvironmentView;
  readonly simulationVersion: string;
};

export type DispatchRequest = {
  readonly cycleId: string;
  readonly incidentId: string;
  readonly resource: ResourceType;
  readonly effort: number;
  readonly doctrine: DispatchDoctrine;
  readonly idempotencyKey: string;
};

export type ActivityEntry = {
  readonly username: string;
  readonly incidentTitle: string;
  readonly resource: ResourceType;
  readonly units: number;
  readonly doctrine: DispatchDoctrine;
  readonly at: string;
};

export type OperationRequest = {
  readonly cycleId: string;
  readonly missionId: string;
  readonly action:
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
  readonly effort: number;
  readonly doctrine: DispatchDoctrine;
  readonly buildingId?: string | undefined;
  readonly roadKey?: string | undefined;
  readonly vehicleId?: string | undefined;
  readonly idempotencyKey: string;
};

export type VoteRequest = {
  readonly cycleId: string;
  readonly directiveId: string;
  readonly idempotencyKey: string;
};

export const gradeLabel: Record<OutcomeGrade, string> = {
  full: 'Stabilized',
  partial: 'Contained',
  unresolved: 'Unresolved',
};
