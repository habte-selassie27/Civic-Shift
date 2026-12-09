import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * First-run guided tour. It walks a new player across the whole screen in the
 * order they will use it, spotlighting each area and explaining every button
 * in it. Steps without a target (or whose target is hidden, for example in
 * focus mode) show as a centred card, so the tour never gets stuck.
 *
 * Targets are plain `data-tutorial` attributes so the component stays a
 * presentation concern and does not need to know the HUD's DOM structure.
 */
export type TutorialTarget =
  | 'status'
  | 'toolbar'
  | 'missions'
  | 'map'
  | 'mapcontrols'
  | 'viewbar'
  | 'inspector'
  | 'actionbar'
  | 'options'
  | 'directive';

export type TutorialItem = { readonly label: string; readonly text: string };

export type TutorialStep = {
  readonly id: string;
  readonly target: TutorialTarget | null;
  readonly title: string;
  readonly body: string;
  readonly items?: readonly TutorialItem[];
};

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'welcome',
    target: null,
    title: 'Welcome to Civic Shift',
    body: 'Ten emergencies hit the city today. Everyone on this subreddit shares the same city and the same crews. Your job: pick incidents, send the right crews and fix them before the daily reset. This tour shows what every part of the screen does. It takes about a minute.',
  },
  {
    id: 'status',
    target: 'status',
    title: 'Your status bar',
    body: 'Keep an eye on this line while you play.',
    items: [
      { label: '⏱ 00:00 · reset', text: 'How long you have played, and the time left until the city resets at UTC midnight.' },
      { label: 'Shift 3/10', text: 'Incidents fixed today, out of ten.' },
      { label: 'Daily pts', text: 'Your points today. Rank # is your place on today’s leaderboard.' },
      { label: '🥉 Bronze', text: 'Your weekly season division and points.' },
      { label: 'AP 28/40', text: 'Action points. Every step costs 1 AP. 40 a day is enough to fix all ten incidents.' },
      { label: 'Medic', text: 'Your role. It sets your special tool (see More options).' },
      { label: '⚠ Escalation', text: 'Incidents nobody works on get harder over time. Engage them to stop the clock.' },
    ],
  },
  {
    id: 'toolbar',
    target: 'toolbar',
    title: 'The toolbar',
    body: 'Panels and modes you can open at any time.',
    items: [
      { label: '🔊 − + %', text: 'Mute city sound, then turn the volume down or up.' },
      { label: 'Report', text: 'Today’s outcomes and what your actions changed.' },
      { label: 'History', text: 'Your past days and streak.' },
      { label: 'Standings', text: 'Today’s leaderboard.' },
      { label: 'Season', text: 'Weekly season and divisions.' },
      { label: 'Join a crew', text: 'Pick a crew. Your points also count for it; the top crew wins the day.' },
      { label: '⏱ Daily Rush', text: 'Your own private copy of today’s ten incidents. 30 minutes, ranked against everyone.' },
      { label: 'Help', text: 'Rules, scoring and a button to replay this tour.' },
    ],
  },
  {
    id: 'missions',
    target: 'missions',
    title: 'Step 1 · Pick an incident',
    body: 'Each card is a live incident. Tap one to select it; the map and the panels follow your choice.',
    items: [
      { label: 'High / Critical', text: 'Severity. Fix the worst ones first for bonus points.' },
      { label: 'Inspect the problem', text: 'The step this incident is on, and its current objective.' },
      { label: '▬▬▬▬', text: 'Four bars: inspect, send a unit, reinforce, repair.' },
      { label: 'work · people · capacity', text: 'Work done, players helping, and units committed against what it needs.' },
      { label: '🚚 2', text: 'Crews already driving there.' },
      { label: 'Jump to a district', text: 'Above the list: fly the camera to any district.' },
    ],
  },
  {
    id: 'map',
    target: 'map',
    title: 'The live city',
    body: 'Incidents glow with a beacon and a label. Crews drive along the real streets, so you can watch your units arrive.',
    items: [
      { label: 'Click', text: 'A beacon, building or road to see its details on the right.' },
      { label: 'Drag', text: 'Rotate the city. Right-drag pans (3D).' },
      { label: 'Scroll', text: 'Zoom in and out.' },
    ],
  },
  {
    id: 'mapcontrols',
    target: 'mapcontrols',
    title: 'Map buttons',
    body: 'The column of buttons on the map moves the camera.',
    items: [
      { label: '3D / 2D', text: 'Switch between the 3D city and the 2D map.' },
      { label: '□', text: '2D only: a flat, square top-down map. ◇ goes back.' },
      { label: '⤢', text: 'Fit the whole city in view.' },
      { label: '↔', text: 'Fill the panel width.' },
      { label: '⟲', text: 'Reset the camera and clear any focus.' },
      { label: '↺ ↻', text: 'Rotate the city 45° left or right.' },
      { label: '+ −', text: 'Zoom in or out.' },
    ],
  },
  {
    id: 'viewbar',
    target: 'viewbar',
    title: 'View buttons',
    body: 'Under the map you can change how you see the city.',
    items: [
      { label: 'Switch to 2D / 3D', text: 'The 2D map is lighter on slow phones.' },
      { label: 'Audio', text: 'Sound settings: ambience, alerts and volume.' },
      { label: 'Focus city', text: 'Hide the side panels for a bigger map. Exit focus brings them back.' },
      { label: 'View options', text: 'More camera tools. Less hides them again.' },
      { label: 'Preview incident', text: 'Look at how any incident appears, without playing it.' },
      { label: 'Reset view · Fit city · Fill width', text: 'The same as the map buttons.' },
      { label: 'Focus incident · Focus unit', text: 'Fly the camera to the selected incident or crew.' },
      { label: 'Lighting: Auto', text: 'The city follows your own clock. Tap to keep it always Day or always Night.' },
      { label: 'Wide map · Lock camera', text: 'Widen the map, or stop accidental dragging.' },
    ],
  },
  {
    id: 'inspector',
    target: 'inspector',
    title: 'The incident panel',
    body: 'Live details of whatever you selected: an incident, building, road or crew.',
    items: [
      { label: 'Required unit', text: 'The crew type this incident needs (team, kit, power, water).' },
      { label: 'Capacity 0/3', text: 'Units committed against the units it needs.' },
      { label: 'Landed · En-route', text: 'Crews already on scene, and crews still driving.' },
      { label: 'Fleet readiness', text: 'How many crews of each type are free right now.' },
    ],
  },
  {
    id: 'actionbar',
    target: 'actionbar',
    title: 'Step 2 · Press your next step',
    body: 'This big button always shows the one thing to do next. Press it once per step. Each press costs 1 AP.',
    items: [
      { label: '1. Inspect', text: 'Find out what is wrong.' },
      { label: '2. Send a unit', text: 'Dispatch a matching crew. Wait for it to arrive on the map.' },
      { label: '3. Reinforce / Finish', text: 'Send support, or finish the objective once the crew is on scene.' },
      { label: '4. Repair', text: 'Repair the damage. The incident turns ✓ Fixed.' },
      { label: 'Grey button', text: 'The reason shows underneath: no AP, no free crew, or the pool is used up.' },
    ],
  },
  {
    id: 'options',
    target: 'options',
    title: 'More options',
    body: 'Optional, for experienced players. Press More options to open these.',
    items: [
      { label: 'Rescue · Fortify · Restore', text: 'Your approach. A match earns +1: Rescue for fire, flood, medical and shelter; Fortify for power, water, roads and weather; Restore for supply and comms.' },
      { label: '1u 2u 3u', text: 'How many units to send. Sending more than the incident still needs costs you points.' },
      { label: 'Your Team today', text: 'Your share of the shared crews. Alone you can use them all; when others play it is split fairly. A reserve is kept for High and Critical incidents.' },
      { label: 'Cancel assignment', text: 'Recall the crew you selected on the map.' },
      { label: 'Role tool', text: 'Your role’s once-a-day boost, for example Triage Surge for a Medic.' },
    ],
  },
  {
    id: 'directive',
    target: 'directive',
    title: 'Step 3 · Vote on the city plan',
    body: 'Scroll to the bottom of the incident list. Vote Protect People, Restore Services or Secure the Future. The winning plan adds +2 units to matching incidents for everyone. You can change your vote any time.',
  },
  {
    id: 'done',
    target: null,
    title: 'You are ready',
    body: 'The loop is simple: pick an incident on the left, press the big orange button until it says ✓ Fixed, then pick the next one. Want the whole city to yourself? Try ⏱ Daily Rush. You can replay this tour from Help at any time.',
  },
];

export const TUTORIAL_STORAGE_KEY = 'civic-shift:tutorial-seen';

/** Only true for a browser that has never finished or skipped the walkthrough. */
export const shouldShowTutorial = (): boolean => {
  try {
    return window.localStorage.getItem(TUTORIAL_STORAGE_KEY) === null;
  } catch {
    // Storage can be blocked inside an iframe; showing it once per session is
    // better than never showing it.
    return true;
  }
};

export const markTutorialSeen = (): void => {
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
  } catch {
    // Persistence is a convenience; the tutorial still closes this session.
  }
};

type Box = { readonly top: number; readonly left: number; readonly width: number; readonly height: number };

const EDGE = 16;
const GAP = 14;
const CARD_MAX_WIDTH = 400;

export const FirstRunTutorial = ({ onDone }: { readonly onDone: () => void }) => {
  const [step, setStep] = useState(0);
  const [spot, setSpot] = useState<Box | null>(null);
  const [cardSize, setCardSize] = useState({ width: CARD_MAX_WIDTH, height: 220 });
  const [viewport, setViewport] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 800 }
      : { width: window.innerWidth, height: window.innerHeight },
  );
  const cardRef = useRef<HTMLDivElement | null>(null);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const current = TUTORIAL_STEPS[step] ?? TUTORIAL_STEPS[0]!;

  const finish = useCallback(() => {
    markTutorialSeen();
    onDone();
  }, [onDone]);

  const findTarget = useCallback((): HTMLElement | null => {
    if (!current.target) return null;
    // Several renderers can carry the same target (2D and 3D map controls):
    // use the first one that is actually on screen.
    return [...document.querySelectorAll<HTMLElement>(`[data-tutorial="${current.target}"]`)]
      .find((element) => element.getClientRects().length > 0 && element.offsetWidth > 0) ?? null;
  }, [current.target]);

  const measure = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });
    const target = findTarget();
    if (!target) {
      setSpot(null);
      return;
    }
    const rect = target.getBoundingClientRect();
    setSpot({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
  }, [findTarget]);

  // Bring the step's target on screen once per step (scrolling only re-measures).
  useEffect(() => {
    findTarget()?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (cardRef.current) cardRef.current.scrollTop = 0;
  }, [findTarget]);

  useEffect(() => {
    measure();
    const onChange = () => measure();
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, true);
    const frame = window.requestAnimationFrame(measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
    };
  }, [measure]);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    setCardSize((previous) =>
      previous.width === width && previous.height === height ? previous : { width, height },
    );
  }, [step, viewport.width]);

  useEffect(() => {
    primaryRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
      else if (event.key === 'ArrowRight') setStep((value) => Math.min(TUTORIAL_STEPS.length - 1, value + 1));
      else if (event.key === 'ArrowLeft') setStep((value) => Math.max(0, value - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finish]);

  const cardWidth = Math.min(CARD_MAX_WIDTH, Math.max(240, viewport.width - EDGE * 2));
  const cardHeight = Math.min(cardSize.height, viewport.height - EDGE * 2);
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
  let cardTop = (viewport.height - cardHeight) / 2;
  let cardLeft = (viewport.width - cardWidth) / 2;
  if (spot) {
    const centredLeft = clamp(spot.left + spot.width / 2 - cardWidth / 2, EDGE, viewport.width - cardWidth - EDGE);
    const sideTop = clamp(spot.top + spot.height / 2 - cardHeight / 2, EDGE, viewport.height - cardHeight - EDGE);
    if (spot.top + spot.height + GAP + cardHeight <= viewport.height - EDGE) {
      cardTop = spot.top + spot.height + GAP;
      cardLeft = centredLeft;
    } else if (spot.top - GAP - cardHeight >= EDGE) {
      cardTop = spot.top - GAP - cardHeight;
      cardLeft = centredLeft;
    } else if (spot.left + spot.width + GAP + cardWidth <= viewport.width - EDGE) {
      cardLeft = spot.left + spot.width + GAP;
      cardTop = sideTop;
    } else if (spot.left - GAP - cardWidth >= EDGE) {
      cardLeft = spot.left - GAP - cardWidth;
      cardTop = sideTop;
    } else {
      // Large targets (the map): sit inside them, near the bottom.
      cardLeft = centredLeft;
      cardTop = clamp(spot.top + spot.height - cardHeight - GAP, EDGE, viewport.height - cardHeight - EDGE);
    }
  }

  return (
    <div
      className="tutorial"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
      aria-describedby="tutorial-body"
    >
      <div className="tutorial__blocker" />
      {spot && (
        <div
          className="tutorial__spot"
          aria-hidden="true"
          style={{
            top: spot.top - 4,
            left: spot.left - 4,
            width: spot.width + 8,
            height: spot.height + 8,
          }}
        />
      )}
      <div
        ref={cardRef}
        className="tutorial__card"
        style={{ top: cardTop, left: cardLeft, width: cardWidth, maxHeight: viewport.height - EDGE * 2 }}
      >
        <div className="tutorial__meta">
          <span className="tutorial__count">
            Step {step + 1} of {TUTORIAL_STEPS.length}
          </span>
          <button type="button" className="tutorial__skip" onClick={finish}>
            Skip tutorial
          </button>
        </div>
        <h2 id="tutorial-title">{current.title}</h2>
        <p id="tutorial-body">{current.body}</p>
        {current.items && current.items.length > 0 && (
          <dl className="tutorial__legend">
            {current.items.map((item) => (
              <div key={item.label} className="tutorial__legend-row">
                <dt>{item.label}</dt>
                <dd>{item.text}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="tutorial__progress" aria-hidden="true">
          {TUTORIAL_STEPS.map((item, index) => (
            <span key={item.id} className={index <= step ? 'is-done' : ''} />
          ))}
        </div>
        <div className="tutorial__actions">
          {step > 0 && (
            <button type="button" className="btn btn--small" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            className="btn btn--primary btn--small"
            onClick={() => {
              if (step === TUTORIAL_STEPS.length - 1) finish();
              else setStep(step + 1);
            }}
          >
            {step === TUTORIAL_STEPS.length - 1 ? 'Got it' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};
