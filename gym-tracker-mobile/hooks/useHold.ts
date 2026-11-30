import { useEffect, useRef, useState } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { holdPhase, reachesCue, type HoldPhase } from '@/domain/hold';

const KEEP_AWAKE_TAG = 'hold';

interface Hold {
  /** Null until "Lancer". */
  state: HoldPhase | null;
  start: () => void;
  /** During the countdown: cancels. During the hold: ends it with the seconds held. */
  stop: () => void;
}

type Callbacks = {
  onGo: () => void;
  onEnd: (held: number, reached: boolean) => void;
  /** "Encore 10 secondes", on a hold of 20 s and more. */
  onCue?: (left: number) => void;
};

/**
 * The timer of a held set. `onGo` when the hold starts, `onEnd` with the
 * seconds held and whether the target was reached, `onCue` 10 s before the end.
 * The screen stays on while it runs: locked, the timer would stop and the bell never ring.
 */
export function useHold(
  target: number,
  onGo: Callbacks['onGo'],
  onEnd: Callbacks['onEnd'],
  onCue?: Callbacks['onCue'],
): Hold {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const callbacks = useRef<Callbacks>({ onGo, onEnd });
  useEffect(() => {
    callbacks.current = { onGo, onEnd, onCue };
  });

  // The transitions happen in the tick: no state set from an effect body
  useEffect(() => {
    if (startedAt === null) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => null);
    let last = holdPhase(startedAt, Date.now(), target);
    const id = setInterval(() => {
      const time = Date.now();
      const next = holdPhase(startedAt, time, target);
      if (next.phase === 'hold' && last.phase === 'prep') callbacks.current.onGo();
      if (reachesCue(last, next, target) && next.phase === 'hold') callbacks.current.onCue?.(next.left);
      last = next;
      if (next.phase === 'done') {
        clearInterval(id);
        setStartedAt(null);
        callbacks.current.onEnd(next.held, true);
        return;
      }
      setNow(time);
    }, 200);
    return () => {
      clearInterval(id);
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => null);
    };
  }, [startedAt, target]);

  const state = startedAt === null ? null : holdPhase(startedAt, now, target);
  return {
    state,
    start: () => {
      const time = Date.now();
      setNow(time);
      setStartedAt(time);
    },
    stop: () => {
      setStartedAt(null);
      if (state?.phase === 'hold' && state.held > 0) onEnd(state.held, false);
    },
  };
}
