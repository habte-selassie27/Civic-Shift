import type { CrewId } from './crews';
import type { DivisionId, SeasonRecord } from './season';
import type { EngineError } from './engine';
import type { EnvironmentView } from './world/environment';
import type {
  BuildingState,
  RushInfo,
  RushResult,
  ScoreEventKind,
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
  /** Units still needed after landed work and crews on the way (fair-use need cap). */
  readonly outstanding?: number;
  /** High/Critical or hardened: may draw on the emergency reserve. */
  readonly priority?: boolean;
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
  /** Opted in to showing their crew on their Reddit flair. */
  readonly crewFlair?: boolean;
  /** What crew flair would show right now (null without a crew). */
  readonly crewFlairPreview?: string | null;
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
  /** True while the shift is scoring live; false shows the last final standings. */
  readonly leaderboardLive?: boolean;
  readonly crews?: CrewsView;
  /** Weekly season and divisions (see shared/season.ts). */
  readonly season?: SeasonView;
  /** City view: today's Daily Rush at a glance. */
  readonly rushSummary?: { readonly entrants: number; readonly mine: RushResult | null; readonly rank: number | null };
  /** Present only in a Daily Rush view: your private timed run. */
  readonly rush?: (RushInfo & {
    readonly result: RushResult;
    /** Your place among today's rush entrants (null before you score). */
    readonly rank: number | null;
    readonly entrants: number;
  }) | null;
  readonly leaderboard: readonly {
    readonly username: string;
    readonly crew?: CrewId | null;
    readonly score: number;
    readonly resolved?: number;
    readonly responseMs?: number;
  }[];
  readonly community: {
    readonly participants: number;
    readonly dispatches: number;
    readonly committed: ResourcePool;
    readonly activity: readonly ActivityEntry[];
    /** Today's newest server-confirmed points, newest first. */
    readonly scoreFeed?: readonly ScoreFeedEntry[];
  };
  readonly resolutionAt: string;
  /** QA installations allow unlimited actions for repeated testing. */
  readonly unlimitedActions: boolean;
  /** Fair use of the shared pool (see shared/poolRules.ts). */
  readonly pool?: {
    /** Today's starting pool. */
    readonly start: ResourcePool;
    /** Held back for High and Critical incidents. */
    readonly reserve: ResourcePool;
    /** The most one player may spend of each resource today. */
    readonly share: ResourcePool;
    /** What you have spent today. */
    readonly spentByMe: ResourcePool;
    /** People responding today, you included: the share grows when fewer play. */
    readonly responders?: number | undefined;
  };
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

export type SeasonView = {
  readonly id: string;
  readonly endsAt: string;
  readonly division: DivisionId;
  /** Banked season points (finished days). */
  readonly points: number;
  /** Today's live points, added when the day is decided. */
  readonly today: number;
  readonly promoteAt: number | null;
  readonly keepAt: number | null;
  /** Your place in your division this season (null before you score). */
  readonly rank: number | null;
  readonly standings: readonly { readonly username: string; readonly points: number; readonly crew?: CrewId | null }[];
  readonly divisionSizes: Readonly<Record<DivisionId, number>>;
  readonly shieldAvailable: boolean;
  readonly history: readonly SeasonRecord[];
};

export type CrewsView = {
  /** True while today's points are coming in; false shows the last final day. */
  readonly live: boolean;
  /** Your crew, or null before you pick one. */
  readonly mine: CrewId | null;
  /** Which crews you may join right now (balancing and once-a-day switching). */
  readonly canJoin: Readonly<Record<CrewId, boolean>>;
  /** The crew that needs members most. */
  readonly suggested: CrewId;
  /** You already changed today or have scored today. */
  readonly switchLocked: boolean;
  readonly standings: readonly {
    readonly id: CrewId;
    readonly score: number;
    /** Active members (played in the last week). */
    readonly members: number;
    /** Days won in the last 30. */
    readonly wins: number;
    /** Open to new members (balancing). */
    readonly open: boolean;
  }[];
  readonly lastWinner: { readonly cycleId: string; readonly crew: CrewId | null } | null;
};

export type ScoreFeedEntry = {
  readonly id: string;
  readonly username: string;
  readonly crew?: CrewId | null;
  readonly text: string;
  readonly kind: ScoreEventKind;
  readonly points: number;
  readonly at: string;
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
