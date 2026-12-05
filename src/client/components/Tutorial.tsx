import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * First-run walkthrough. It spotlights the three things a new player needs in
 * order: the mission list, the stage action bar and the directive vote.
 *
 * The target elements are plain data attributes so the component stays a
 * presentation concern and does not need to know the HUD's DOM structure.
 */
export type TutorialStep = {
  readonly target: 'missions' | 'actionbar' | 'directive';
  readonly title: string;
  readonly body: string;
};

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    target: 'missions',
    title: 'Pick one operation',
    body: 'Every card on the left is an incident in today’s crisis. Click one to select it — the action bar at the bottom switches to that mission. You do not have to fix everything; just push one incident.',
  },
  {
    target: 'actionbar',
    title: 'Follow the stage button',
    body: 'The action bar shows one big “YOUR NEXT STEP” button. Just press it: inspect, send a unit, finish the response, then repair. Optional boosts are hidden under “More options”.',
  },
  {
    target: 'directive',
    title: 'Cast your vote',
    body: 'Choose a community directive at the bottom of the mission board. You can change your vote any time, and the winning option adds +2 units when the shift resolves. That is your whole shift: pick a mission, work its stage, vote.',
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
const CARD_MAX_WIDTH = 360;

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

  const measure = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });
    const target = document.querySelector<HTMLElement>(`[data-tutorial="${current.target}"]`);
    if (!target) {
      setSpot(null);
      return;
    }
    // On narrow layouts the action bar or directive can sit below the fold.
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    const rect = target.getBoundingClientRect();
    setSpot({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
  }, [current.target]);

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
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finish]);

  const cardWidth = Math.min(CARD_MAX_WIDTH, Math.max(240, viewport.width - EDGE * 2));
  let cardTop = (viewport.height - cardSize.height) / 2;
  let cardLeft = (viewport.width - cardWidth) / 2;
  if (spot) {
    cardLeft = Math.min(
      Math.max(EDGE, spot.left + spot.width / 2 - cardWidth / 2),
      Math.max(EDGE, viewport.width - cardWidth - EDGE),
    );
    cardTop = spot.top + spot.height + GAP;
    if (cardTop + cardSize.height > viewport.height - EDGE) {
      cardTop = Math.max(EDGE, spot.top - cardSize.height - GAP);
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
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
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
        <div className="tutorial__progress" aria-hidden="true">
          {TUTORIAL_STEPS.map((item, index) => (
            <span key={item.target} className={index <= step ? 'is-done' : ''} />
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
