/**
 * Testing-only rule bypass.
 *
 * The published daily game keeps its one-dispatch/one-vote/daily-AP fairness rules.
 * Playtest installations (the QA subreddit and local installs) can enable
 * unlimited actions so a tester can exercise every operation repeatedly in one
 * session. The flag is derived from the trusted server-side installation scope,
 * never from client input.
 */

export const QA_SCOPES: readonly string[] = [
  'sub:civic_shift_dev',
  'install:local',
  'install:civic_shift_dev',
];

export const UNLIMITED_ACTION_POINTS = 99;

export const isUnlimitedTestingScope = (scope: string): boolean =>
  QA_SCOPES.includes(scope);

export const isUnlimitedTestingTown = (town: { readonly scope: string }): boolean =>
  isUnlimitedTestingScope(town.scope);
