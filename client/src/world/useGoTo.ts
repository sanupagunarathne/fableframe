import { useNavigate } from 'react-router-dom';
import {
  animationsOn,
  restoreScroll,
  useMotionPref,
  useTransition,
  type Rect,
  type TransitionKind,
} from './world.ts';

/** Navigate to another environment, with its transition when animations are on. */
export function useGoTo() {
  const navigate = useNavigate();
  const motion = useMotionPref((s) => s.motion);
  const start = useTransition((s) => s.start);
  return (kind: TransitionKind, to: string, from?: Rect) => {
    if (!animationsOn(motion)) {
      navigate(to);
      restoreScroll(to);
      return;
    }
    start({ kind, to, from });
  };
}
