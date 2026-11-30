/**
 * SÉANCE EN COURS — les transitions d'état, sans effet de bord.
 * Le store (stores/sessionStore.ts) les appelle puis s'occupe des
 * vibrations, de la voix et des notifications.
 */

import { clampAmount, fitWorkout, WORKOUT_LIMITS } from '@/domain/limits';
import { moveItem } from '@/domain/reorder';
import { EFFORT_RPE, effortOf, type Effort } from '@/domain/effort';
import type { Gym } from '@/domain/plates';
import { withRestTaken } from '@/domain/rest';
import { findCurrent } from '@/domain/sessionCursor';
import {
  addWarmup as withOneMoreWarmup,
  isExtra,
  isWarmup,
  skipWarmups as withoutWarmups,
  withWarmups,
  type WarmupSettings,
} from '@/domain/warmup';
import { exerciseName, t } from '@/i18n';
import type { ActiveExercise, ActiveSession, Workout, WorkoutSet } from '@/types';

export function createSession(id: string, name: string, exercises: ActiveExercise[], now: Date): ActiveSession {
  return {
    workoutId: id,
    name,
    startedAt: now.toISOString(),
    exercises,
    planned: exercises.map((e) => e.name),
    restEndsAt: null,
    restDuration: null,
    lastCompleted: null,
  };
}

function mapExercise(
  session: ActiveSession,
  exerciseId: string,
  fn: (e: ActiveExercise) => ActiveExercise,
): ActiveSession {
  return { ...session, exercises: session.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) };
}

function patchSet(e: ActiveExercise, setIndex: number, patch: Partial<WorkoutSet>): ActiveExercise {
  const current = e.sets[setIndex];
  if (!current) return e;
  const sets = [...e.sets];
  sets[setIndex] = { ...current, ...patch };
  return { ...e, sets };
}

export function findSet(session: ActiveSession, exerciseId: string, setIndex: number): WorkoutSet | undefined {
  return session.exercises.find((e) => e.id === exerciseId)?.sets[setIndex];
}

/** A warm-up changed by hand is kept as the user set it: not computed again. */
export function updateSet(
  session: ActiveSession,
  exerciseId: string,
  setIndex: number,
  patch: Partial<WorkoutSet>,
): ActiveSession {
  const fitted = { ...patch };
  if (fitted.weight !== undefined) fitted.weight = clampAmount(fitted.weight);
  if (fitted.reps !== undefined) fitted.reps = Math.round(clampAmount(fitted.reps));
  return mapExercise(session, exerciseId, (e) => {
    const patched = patchSet(e, setIndex, fitted);
    const warmup = e.sets[setIndex] && isWarmup(e.sets[setIndex]) && !('completed' in patch);
    return warmup ? { ...patched, keepWarmups: true } : patched;
  });
}

/** Rounded to the hundredth so steps of 2.5 never drift to 52.4999. Never below zero, nor over what can be saved. */
export function nudge(value: number, delta: number): number {
  return clampAmount(Math.round((value + delta) * 100) / 100);
}

/** First time on an exercise: every set still to do gets the chosen weight as its target. */
export function setStartWeight(session: ActiveSession, exerciseId: string, weight: number): ActiveSession {
  return mapExercise(session, exerciseId, (e) => ({
    ...e,
    needsWeight: false,
    // "Choisis ta charge" is answered: the reason says what happens next
    reason: t('domain.plan.reasonCalibrated'),
    sets: e.sets.map((set) =>
      set.completed ? set : { ...set, weight, target: { weight, reps: set.target?.reps ?? set.reps } },
    ),
  }));
}

/**
 * Marks the set done. The sets after it start from what was really done:
 * 100 kg instead of the planned 70 on set 1 means 100 kg on set 2 too.
 * A missed set (fewer reps than its target) passes on its weight only:
 * the next sets still aim for their own reps.
 * `now` dates the validation: the gaps tell how long the user really rests.
 * A warm-up or a drop set passes nothing on, and a drop set takes nothing:
 * it stays lighter on purpose.
 */
export function completeSet(session: ActiveSession, exerciseId: string, setIndex: number, now?: number): ActiveSession {
  return {
    ...mapExercise(session, exerciseId, (e) => {
      const done = e.sets[setIndex];
      if (!done) return e;
      // A top set is heavier on purpose: the back-off sets keep their own weight
      const passOn = !isWarmup(done) && done.setType !== 'drop' && done.setType !== 'top';
      return {
        ...e,
        sets: e.sets.map((set, i) => {
          if (i === setIndex) return { ...set, completed: true, doneAt: now };
          // A set planned at another weight (back-offs after a top set) keeps its own
          const sameTarget = !done.target || !set.target || set.target.weight === done.target.weight;
          const own = isWarmup(set) || set.setType === 'drop' || set.setType === 'top';
          if (passOn && sameTarget && i > setIndex && !set.completed && !own) {
            const missed = done.target != null && done.reps < done.target.reps;
            return { ...set, weight: done.weight, reps: missed ? set.reps : done.reps };
          }
          return set;
        }),
      };
    }),
    lastCompleted: { exerciseId, setIndex },
  };
}

/**
 * Takes back the last validated set (a mis-tap). The rest it started is
 * cancelled too. Nothing to undo: the session is returned as is.
 */
export function undoLastSet(session: ActiveSession): ActiveSession {
  const last = session.lastCompleted;
  if (!last || !findSet(session, last.exerciseId, last.setIndex)?.completed) return session;
  // "Tout comme prévu" is undone as a whole, like it was done
  const undone = (last.batch ?? [last.setIndex]).reduce(
    (s, i) => updateSet(s, last.exerciseId, i, { completed: false }),
    session,
  );
  return { ...endRest(undone), lastCompleted: null };
}

/** One more set at the end, a copy of the last one, still to do: no rating, no time. */
export function addSet(session: ActiveSession, exerciseId: string): ActiveSession {
  return mapExercise(session, exerciseId, (e) => {
    const last = e.sets[e.sets.length - 1];
    if (!last || e.sets.length >= WORKOUT_LIMITS.sets) return e;
    const { rpe: _rpe, doneAt: _doneAt, ...copy } = last;
    const target = last.target ?? { weight: last.weight, reps: last.reps };
    return { ...e, sets: [...e.sets, { ...copy, completed: false, target }] };
  });
}

/** How the last validated set felt. The same effort a second time takes the rating back. */
export function rateLastSet(session: ActiveSession, effort: Effort): ActiveSession {
  const last = session.lastCompleted;
  const set = last && findSet(session, last.exerciseId, last.setIndex);
  if (!last || !set?.completed) return session;
  const rpe = effortOf(set.rpe) === effort ? undefined : EFFORT_RPE[effort];
  return updateSet(session, last.exerciseId, last.setIndex, { rpe });
}

/** The precise RPE of the last validated set. The same value a second time takes it back. */
export function rateLastSetRpe(session: ActiveSession, rpe: number): ActiveSession {
  const last = session.lastCompleted;
  const set = last && findSet(session, last.exerciseId, last.setIndex);
  if (!last || !set?.completed) return session;
  return updateSet(session, last.exerciseId, last.setIndex, { rpe: set.rpe === rpe ? undefined : rpe });
}

/**
 * Removes a set still to do. A validated set stays (undo it first), and an
 * exercise always keeps one working set. A warm-up removed by hand is not
 * computed again.
 */
export function removeSet(session: ActiveSession, exerciseId: string, setIndex: number): ActiveSession {
  const exercise = session.exercises.find((e) => e.id === exerciseId);
  const set = exercise?.sets[setIndex];
  if (!exercise || !set || set.completed) return session;
  const warmup = isWarmup(set);
  if (!isExtra(set) && exercise.sets.filter((s) => !isExtra(s)).length <= 1) return session;
  const last = session.lastCompleted;
  const shifted =
    last && last.exerciseId === exerciseId && last.setIndex > setIndex
      ? { ...last, setIndex: last.setIndex - 1 }
      : last;
  return {
    ...mapExercise(session, exerciseId, (e) => ({
      ...e,
      sets: e.sets.filter((_, i) => i !== setIndex),
      ...(warmup ? { keepWarmups: true } : {}),
    })),
    lastCompleted: shifted,
  };
}

/**
 * Warm-ups computed again for the exercises not started yet: after the
 * session starts, a reorder, a swap. Nothing changed: the same session.
 */
export function refreshWarmups(session: ActiveSession, settings: WarmupSettings): ActiveSession {
  const exercises = withWarmups(session.exercises, settings);
  return exercises.every((e, i) => e === session.exercises[i]) ? session : { ...session, exercises };
}

/**
 * The first weight chosen and the set done in one tap: the set it would validate, once the
 * weight is set and the warm-ups computed from it. None when that set is a warm-up (its own,
 * lighter weight) or the exercise is gone: the weight is then only set.
 */
export function firstSetAfterStart(
  session: ActiveSession,
  exerciseId: string,
  weight: number,
  settings: WarmupSettings,
): { setIndex: number; set: WorkoutSet } | null {
  const started = refreshWarmups(setStartWeight(session, exerciseId, weight), settings);
  const sets = started.exercises.find((e) => e.id === exerciseId)?.sets ?? [];
  const setIndex = sets.findIndex((s) => !s.completed);
  const set = sets[setIndex];
  return set && !isWarmup(set) ? { setIndex, set } : null;
}

/** A drop set takes about 20 % off, rounded down to the exercise's step. */
export const DROP_FACTOR = 0.8;

/**
 * A drop set right after this one: lighter, same reps, no rest in between.
 * The rest planned after the set moves after the drop.
 */
export function addDropSet(session: ActiveSession, exerciseId: string, setIndex: number): ActiveSession {
  const exercise = session.exercises.find((e) => e.id === exerciseId);
  const source = exercise?.sets[setIndex];
  if (!exercise || !source || isWarmup(source) || source.weight <= 0) return session;
  if (exercise.sets.length >= WORKOUT_LIMITS.sets) return session;
  const step = exercise.rule?.increment ?? 2.5;
  const weight = Math.max(step, Math.floor((source.weight * DROP_FACTOR) / step + 1e-6) * step);
  const drop: WorkoutSet = {
    weight: Math.round(weight * 100) / 100,
    reps: source.reps,
    setType: 'drop',
    restTime: source.restTime,
    completed: false,
    target: { weight: Math.round(weight * 100) / 100, reps: source.reps },
  };
  const last = session.lastCompleted;
  const shifted =
    last && last.exerciseId === exerciseId && last.setIndex > setIndex
      ? { ...last, setIndex: last.setIndex + 1 }
      : last;
  return {
    ...mapExercise(session, exerciseId, (e) => {
      const sets = [...e.sets];
      // Not done yet: straight from the set to its drop
      if (!source.completed) sets[setIndex] = { ...source, restTime: 0 };
      sets.splice(setIndex + 1, 0, drop);
      return { ...e, sets };
    }),
    lastCompleted: shifted,
  };
}

/** Marks a working set "jusqu'à l'échec", or back to a normal set. */
export function toggleFailure(session: ActiveSession, exerciseId: string, setIndex: number): ActiveSession {
  const set = findSet(session, exerciseId, setIndex);
  if (!set || isWarmup(set) || set.setType === 'drop') return session;
  return updateSet(session, exerciseId, setIndex, { setType: set.setType === 'failure' ? 'normal' : 'failure' });
}

/**
 * Out of its superset (the machine is taken, it is done now or replaced).
 * A partner left alone is out too.
 */
export function leaveSuperset(session: ActiveSession, exerciseId: string): ActiveSession {
  const group = session.exercises.find((e) => e.id === exerciseId)?.superset;
  if (!group) return session;
  const left = session.exercises.filter((e) => e.superset === group && e.id !== exerciseId);
  const alone = left.length < 2;
  return {
    ...session,
    exercises: session.exercises.map((e) =>
      e.superset === group && (e.id === exerciseId || alone) ? { ...e, superset: undefined } : e,
    ),
  };
}

const workDone = (e: ActiveExercise) => e.sets.filter((s) => s.completed && !isWarmup(s)).length;

/**
 * The next set is a superset partner's in the same round: no rest, straight
 * to it. The round is over (every partner did as many sets): the rest comes.
 */
export function supersetHandoff(session: ActiveSession, exerciseId: string): boolean {
  const done = session.exercises.find((e) => e.id === exerciseId);
  const next = findCurrent(session.exercises);
  return (
    !!done?.superset &&
    !!next &&
    next.exercise.superset === done.superset &&
    next.exercise.id !== exerciseId &&
    workDone(next.exercise) < workDone(done)
  );
}

/** The rest after a set (on the session where it is done): none when a superset partner goes next. */
export function restAfterSet(
  session: ActiveSession,
  exerciseId: string,
  planned: number | undefined,
  defaultRest: number,
): number {
  if (supersetHandoff(session, exerciseId)) return 0;
  return planned ?? defaultRest;
}

/** "+ Échauffement": one more warm-up before the working sets, until the first of them is done. */
export function addWarmup(session: ActiveSession, exerciseId: string, gym: Gym): ActiveSession {
  return mapExercise(session, exerciseId, (e) =>
    e.sets.length >= WORKOUT_LIMITS.sets ? e : withOneMoreWarmup(e, gym),
  );
}

/** A warm-up can still be added: no working set done yet, and something to warm up with. */
export function canAddWarmup(exercise: ActiveExercise): boolean {
  if (exercise.timed || exercise.needsWeight || exercise.sets.length >= WORKOUT_LIMITS.sets) return false;
  const first = exercise.sets.find((s) => !isWarmup(s));
  return !!first && !first.completed;
}

/** "Passer l'échauffement": the warm-ups left on this exercise go. */
export function skipWarmups(session: ActiveSession, exerciseId: string): ActiveSession {
  return mapExercise(session, exerciseId, withoutWarmups);
}

/** Indexes of the sets still to do on this exercise. */
export function remainingSets(exercise: ActiveExercise): number[] {
  return exercise.sets.flatMap((s, i) => (s.completed ? [] : [i]));
}

export function completeRemaining(session: ActiveSession, exerciseId: string, now?: number): ActiveSession {
  const exercise = session.exercises.find((e) => e.id === exerciseId);
  const indexes = exercise ? remainingSets(exercise) : [];
  const lastIndex = indexes[indexes.length - 1];
  if (lastIndex === undefined) return session;
  return {
    ...mapExercise(session, exerciseId, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.completed ? s : { ...s, completed: true, doneAt: now })),
    })),
    lastCompleted: { exerciseId, setIndex: lastIndex, batch: indexes },
  };
}

/**
 * "Comment c'était ?" only counts on the last working set of an exercise
 * (it steers the next targets): asked there, not after every set.
 */
export function isRateable(session: ActiveSession): boolean {
  const last = session.lastCompleted;
  const exercise = last && session.exercises.find((e) => e.id === last.exerciseId);
  const set = exercise?.sets[last!.setIndex];
  if (!exercise || !set?.completed || isExtra(set)) return false;
  return exercise.sets.filter((s) => !isExtra(s)).every((s) => s.completed);
}

export function isDone(session: ActiveSession): boolean {
  return findCurrent(session.exercises) === null;
}

export function startRest(session: ActiveSession, seconds: number, now: number): ActiveSession {
  const duration = Math.max(1, Math.round(seconds));
  return { ...session, restEndsAt: now + duration * 1000, restDuration: duration };
}

export function endRest(session: ActiveSession): ActiveSession {
  return { ...session, restEndsAt: null, restDuration: null };
}

/** Seconds left on the rest, rounded up. Zero once it is over. */
export function restLeft(session: ActiveSession, now: number): number {
  return session.restEndsAt == null ? 0 : Math.max(0, Math.ceil((session.restEndsAt - now) / 1000));
}

/**
 * Swaps an exercise for another one (machine taken, sore shoulder…). Not
 * started yet: it takes its place. Started: the sets done stay, the ones
 * left are dropped and the new exercise comes right after.
 */
export function replaceExercise(session: ActiveSession, exerciseId: string, next: ActiveExercise): ActiveSession {
  session = leaveSuperset(session, exerciseId);
  const index = session.exercises.findIndex((e) => e.id === exerciseId);
  const current = session.exercises[index];
  if (!current) return session;
  const done = current.sets.filter((s) => s.completed);
  const exercises = [...session.exercises];
  if (done.length === 0) exercises.splice(index, 1, next);
  else exercises.splice(index, 1, { ...current, sets: done }, next);
  return { ...session, exercises };
}

/** One more exercise at the end of the session. Already in it: nothing changes. */
export function addExercise(session: ActiveSession, next: ActiveExercise): ActiveSession {
  if (session.exercises.some((e) => e.name === next.name)) return session;
  if (session.exercises.length >= WORKOUT_LIMITS.exercises) return session;
  return { ...session, exercises: [...session.exercises, next] };
}

const isFinished = (e: ActiveExercise) => e.sets.every((s) => s.completed);

/**
 * The machine just freed up: this exercise becomes the current one. It moves
 * in front of the exercise in progress, which simply waits its turn. The
 * cursor stays "the first exercise not finished", so nothing else changes.
 */
export function doNow(session: ActiveSession, exerciseId: string): ActiveSession {
  const from = session.exercises.findIndex((e) => e.id === exerciseId);
  const target = session.exercises[from];
  const current = findCurrent(session.exercises);
  if (!target || !current || isFinished(target) || current.exercise.id === exerciseId) return session;
  const moved = { ...session, exercises: moveItem(session.exercises, from, current.exerciseIndex) };
  return leaveSuperset(moved, exerciseId);
}

/**
 * The machine is taken: this exercise goes to the end of the session. Already
 * the last one left to do: the session is returned as is.
 */
export function doLater(session: ActiveSession, exerciseId: string): ActiveSession {
  const from = session.exercises.findIndex((e) => e.id === exerciseId);
  const target = session.exercises[from];
  const waitingAfter = session.exercises.slice(from + 1).some((e) => !isFinished(e));
  if (!target || isFinished(target) || !waitingAfter) return session;
  const moved = { ...session, exercises: moveItem(session.exercises, from, session.exercises.length - 1) };
  return leaveSuperset(moved, exerciseId);
}

/**
 * What goes into the history: only exercises with at least one validated set.
 * `end`: when the session ended (see `sessionEnd`, a session left open ends at its last set).
 */
export function toWorkout(session: ActiveSession, end: Date): Workout {
  // Within the bounds the schema checks: a session that is saved always reads back
  return fitWorkout({
    id: session.workoutId,
    date: session.startedAt,
    name: session.name,
    type: 'strength',
    exercises: session.exercises
      .filter((e) => e.sets.some((s) => s.completed))
      .map(
        ({
          equipment: _e,
          needsWeight: _n,
          plateLoaded: _p,
          lastTime: _l,
          reason: _r,
          restNote: _rn,
          keepWarmups: _k,
          superset: _s,
          ...exercise
        }) => ({
          ...exercise,
          sets: withRestTaken(exercise.sets),
        }),
      ),
    duration: Math.max(0, Math.round((end.getTime() - new Date(session.startedAt).getTime()) / 60000)),
    feeling: 3,
    completed: true,
  } satisfies Workout) as Workout;
}

/** Left open, then resumed on purpose: the question waits for a new long break. */
export function keepOpen(session: ActiveSession, now: number): ActiveSession {
  return { ...session, keptOpenAt: now };
}

/** Body of the "rest over" notification: what to do next. */
export function nextSetSummary(session: ActiveSession, formatKg: (n: number) => string): string {
  const next = findCurrent(session.exercises);
  if (!next) return t('domain.session.startNext');
  const name = exerciseName(next.exercise.name);
  return next.set.weight > 0
    ? t('domain.session.nextLoad', { name, kg: formatKg(next.set.weight), reps: next.set.reps })
    : t(next.exercise.timed ? 'domain.session.nextSeconds' : 'domain.session.nextReps', { name, reps: next.set.reps });
}
