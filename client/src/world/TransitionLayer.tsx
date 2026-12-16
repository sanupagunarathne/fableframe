import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { restoreScroll, useTransition, type ActiveTransition, type Rect } from './world.ts';

/**
 * Full-screen transitions between the entrance and the two environments.
 * The destination is navigated to while the screen is covered, so its data
 * loads underneath; any click or key skips straight to it.
 * Uses the Web Animations API (built into browsers, no library needed).
 */
export function TransitionLayer() {
  const active = useTransition((s) => s.active);
  if (!active) return null;
  return <Run key={active.id} t={active} />;
}

type Animate = (sel: string, frames: Keyframe[], opts: KeyframeAnimationOptions) => Promise<unknown>;

const EASE = 'cubic-bezier(.65,0,.25,1)';
const FULL = 'inset(0px 0px 0px 0px round 0px)';
const clipFrom = (r?: Rect) =>
  r
    ? `inset(${r.y}px ${Math.max(0, window.innerWidth - r.x - r.w)}px ${Math.max(0, window.innerHeight - r.y - r.h)}px ${r.x}px round 18px)`
    : 'inset(45% 45% 45% 45% round 18px)';
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function openCurtains(a: Animate, duration: number) {
  await Promise.all([
    a('.ff-t-curtain.left', [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0.06)', opacity: 0.6 }], {
      duration,
      easing: EASE,
    }),
    a('.ff-t-curtain.right', [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0.06)', opacity: 0.6 }], {
      duration,
      easing: EASE,
    }),
    a('.ff-t-valance', [{ transform: 'translateY(0)' }, { transform: 'translateY(-105%)' }], {
      duration: duration * 0.7,
      delay: duration * 0.4,
      easing: EASE,
    }),
    a('.ff-t-spot', [{ opacity: 0 }, { opacity: 0.85, offset: 0.35 }, { opacity: 0 }], {
      duration: duration * 1.1,
    }),
    a('.ff-t-stage', [{ backgroundColor: 'rgb(4 4 7 / 1)' }, { backgroundColor: 'rgb(4 4 7 / 0)' }], {
      duration: duration * 0.6,
      delay: duration * 0.45,
      easing: 'ease-out',
    }),
  ]);
}

async function turnPageAway(a: Animate, duration: number) {
  await Promise.all([
    a(
      '.ff-t-leaf',
      [
        { transform: 'perspective(2400px) rotateY(0deg)', opacity: 1, filter: 'brightness(1)' },
        { transform: 'perspective(2400px) rotateY(-95deg)', opacity: 0.25, filter: 'brightness(.75)' },
      ],
      { duration, easing: 'cubic-bezier(.5,0,.3,1)' },
    ),
    a('.ff-t-glow', [{ opacity: 0.6 }, { opacity: 0 }], { duration: duration * 1.2, easing: 'ease-out' }),
  ]);
}

async function sequence(t: ActiveTransition, a: Animate, go: () => void) {
  switch (t.kind) {
    case 'enter-cinema': {
      // Camera moves into the stage, the curtains open on the cinema.
      await Promise.all([
        a('.ff-t-stage', [{ clipPath: clipFrom(t.from) }, { clipPath: FULL }], {
          duration: 650,
          easing: EASE,
        }),
        a('.ff-t-curtains', [{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], {
          duration: 650,
          easing: EASE,
        }),
      ]);
      go();
      await pause(120);
      await openCurtains(a, 1050);
      return;
    }
    case 'to-cinema': {
      await Promise.all([
        a('.ff-t-curtain.left', [{ transform: 'scaleX(0.06)' }, { transform: 'scaleX(1)' }], {
          duration: 420,
          easing: EASE,
        }),
        a('.ff-t-curtain.right', [{ transform: 'scaleX(0.06)' }, { transform: 'scaleX(1)' }], {
          duration: 420,
          easing: EASE,
        }),
        a('.ff-t-valance', [{ transform: 'translateY(-105%)' }, { transform: 'translateY(0)' }], {
          duration: 380,
          easing: EASE,
        }),
        a('.ff-t-stage', [{ backgroundColor: 'rgb(4 4 7 / 0)' }, { backgroundColor: 'rgb(4 4 7 / 1)' }], {
          duration: 360,
        }),
      ]);
      go();
      await pause(80);
      await openCurtains(a, 800);
      return;
    }
    case 'enter-library': {
      // A hardcover book comes forward, its cover opens, we move into the page and turn it.
      await Promise.all([
        a('.ff-t-desk', [{ clipPath: clipFrom(t.from) }, { clipPath: FULL }], {
          duration: 550,
          easing: EASE,
        }),
        a('.ff-t-book', [{ transform: 'scale(.72)' }, { transform: 'scale(1)' }], {
          duration: 550,
          easing: EASE,
        }),
      ]);
      await Promise.all([
        a('.ff-t-cover', [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-168deg)' }], {
          duration: 750,
          easing: 'cubic-bezier(.45,0,.2,1)',
        }),
        a('.ff-t-glow', [{ opacity: 0 }, { opacity: 0.6 }], { duration: 750, easing: 'ease-in' }),
      ]);
      await Promise.all([
        a('.ff-t-book', [{ transform: 'scale(1)' }, { transform: 'scale(2.6) translateX(18%)' }], {
          duration: 420,
          easing: 'cubic-bezier(.6,0,.9,.6)',
        }),
        a('.ff-t-leaf', [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-in' }),
      ]);
      go();
      a('.ff-t-desk', [{ visibility: 'hidden' }, { visibility: 'hidden' }], { duration: 1 });
      await pause(60);
      await turnPageAway(a, 700);
      return;
    }
    case 'to-library': {
      await Promise.all([
        a(
          '.ff-t-leaf',
          [
            { transform: 'perspective(2400px) rotateY(100deg)', opacity: 0.2 },
            { transform: 'perspective(2400px) rotateY(0deg)', opacity: 1 },
          ],
          { duration: 480, easing: 'cubic-bezier(.3,0,.4,1)' },
        ),
        a('.ff-t-glow', [{ opacity: 0 }, { opacity: 0.6 }], { duration: 480 }),
      ]);
      go();
      await pause(80);
      await turnPageAway(a, 700);
      return;
    }
  }
}

function Run({ t }: { t: ActiveTransition }) {
  const navigate = useNavigate();
  const clear = useTransition((s) => s.clear);
  const root = useRef<HTMLDivElement>(null);
  // navigate() changes identity when the location changes (mid-transition): keep the latest in a ref
  // so the sequence is not restarted.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    const el = root.current!;
    const anims: Animation[] = [];
    let navigated = false;
    let finished = false;
    let disposed = false;
    const go = () => {
      if (navigated) return;
      navigated = true;
      navigateRef.current(t.to);
      restoreScroll(t.to);
    };
    const finish = () => {
      if (finished || disposed) return;
      finished = true;
      go();
      clear(t.id);
    };
    const a: Animate = (sel, frames, opts) => {
      const node = el.querySelector<HTMLElement>(sel);
      if (!node) return Promise.resolve();
      const anim = node.animate(frames, { fill: 'both', ...opts });
      anims.push(anim);
      return anim.finished;
    };
    const skip = (e: Event) => {
      e.preventDefault();
      anims.forEach((x) => x.cancel());
      finish();
    };
    window.addEventListener('keydown', skip, true);
    el.addEventListener('pointerdown', skip);
    sequence(t, a, go)
      .catch(() => {})
      .finally(finish);
    return () => {
      disposed = true; // StrictMode re-runs effects: the second run takes over.
      window.removeEventListener('keydown', skip, true);
      el.removeEventListener('pointerdown', skip);
      anims.forEach((x) => x.cancel());
    };
  }, [t, clear]);

  const cinema = t.kind === 'enter-cinema' || t.kind === 'to-cinema';
  return (
    <div ref={root} className="ff-transition" data-kind={t.kind} role="presentation" aria-hidden>
      {cinema ? (
        <div
          className="ff-t-stage"
          style={{
            clipPath: t.kind === 'enter-cinema' ? clipFrom(t.from) : FULL,
            backgroundColor: t.kind === 'enter-cinema' ? 'rgb(4 4 7)' : 'transparent',
          }}
        >
          <div className="ff-t-spot" />
          <div className="ff-t-curtains">
            <div className="ff-t-curtain ff-velvet left" />
            <div className="ff-t-curtain ff-velvet right" />
            <div className="ff-t-valance ff-valance" />
          </div>
        </div>
      ) : (
        <>
          {t.kind === 'enter-library' && (
            <div className="ff-t-desk" style={{ clipPath: clipFrom(t.from) }}>
              <div className="ff-t-book">
                <div className="ff-t-pages" />
                <div className="ff-t-cover">
                  <div className="ff-t-cover-front ff-leather">
                    <span className="ff-t-cover-title">
                      Library
                      <small>Fableframe</small>
                    </span>
                  </div>
                  <div className="ff-t-cover-inside" />
                </div>
              </div>
            </div>
          )}
          <div className="ff-t-leaf library-env" style={{ opacity: 0 }} />
          <div className="ff-t-glow" style={{ opacity: 0 }} />
        </>
      )}
      <p className="ff-t-skip">Click or press any key to skip</p>
    </div>
  );
}
