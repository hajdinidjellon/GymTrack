/**
 * ÉCHAUFFEMENT — the warm-up sets the app adds before the working sets.
 *
 * Ramp on the first working weight (not the 1RM), the way coaches do it:
 * empty bar, then about 40 / 60 / 80 %, fewer reps as it gets heavier.
 * Only the first exercise of a muscle gets the full ramp; a muscle already
 * the main one of an exercise earlier in the session gets one set, or none on
 * isolation work. Worked as a helper (the triceps on the bench) does not count.
 * Every load is rounded down to what the gym's plates (or the dumbbell /
 * stack step) can make. Warm-ups never count: workingSets() drops them.
 */

import { loadingOf, type Loading } from '@/domain/loading';
import { emptyBar, platesForSide, type Gym } from '@/domain/plates';
import { roundDownToIncrement } from '@/domain/progression';
import type { ActiveExercise, AppSettings, WorkoutSet } from '@/types';

type Step = readonly [percent: number, reps: number];

/** First exercise of a muscle, on the bar: after the empty bar. */
const BAR_RAMP: Step[] = [
  [0.4, 5],
  [0.6, 3],
  [0.8, 2],
];
/** Very heavy (7 bars and more, 140 kg on a 20 kg bar): one more, closer step. */
const HEAVY_STEP: Step = [0.9, 1];
/** First exercise of a muscle, dumbbells or machine. */
const SHORT_RAMP: Step[] = [
  [0.5, 6],
  [0.75, 3],
];
/** Isolation on a cold muscle. */
const LIGHT: Step[] = [[0.5, 8]];
/** Big movement on a muscle already warm. */
const REMINDER: Step[] = [[0.7, 3]];

const EMPTY_BAR_REPS = 10;
/** Rest after the last warm-up, before the first working set (capped by the exercise's own rest). */
export const WARMUP_REST = 90;

export const isWarmup = (set: Pick<WorkoutSet, 'setType'>): boolean => set.setType === 'warmup';

export type WarmupSettings = Gym & Pick<AppSettings, 'warmups' | 'warmupOverrides'>;

/** On for this exercise: its own choice, else the global one. */
export function warmupsOn(name: string, settings: Pick<AppSettings, 'warmups' | 'warmupOverrides'>): boolean {
  return settings.warmupOverrides[name] ?? settings.warmups;
}

/** The heaviest load at or under `raw` that the equipment can really make. */
export function roundWarmupLoad(loading: Loading, raw: number, gym: Gym, step: number): number {
  const sum = (plates: number[]) => plates.reduce((a, b) => a + b, 0);
  switch (loading) {
    case 'bar':
      if (raw <= emptyBar(gym)) return emptyBar(gym);
      return emptyBar(gym) + 2 * sum(platesForSide((raw - emptyBar(gym)) / 2, gym.plates));
    case 'perSide':
      return sum(platesForSide(raw, gym.plates));
    case 'perHand':
    case 'stack':
    case 'assist':
      return roundDownToIncrement(raw, step);
  }
}

function plan(exercise: ActiveExercise, warm: boolean, loading: Loading, working: number, gym: Gym): Step[] {
  const compound = exercise.category === 'compound';
  if (warm) return compound ? REMINDER : [];
  if (!compound) return LIGHT;
  if (loading !== 'bar') return SHORT_RAMP;
  return working >= emptyBar(gym) * 7 ? [...BAR_RAMP, HEAVY_STEP] : BAR_RAMP;
}

/**
 * The warm-up sets for this exercise, lightest first. `warm`: an exercise
 * before it in the session already worked its main muscle.
 */
export function warmupSets(exercise: ActiveExercise, warm: boolean, gym: Gym): WorkoutSet[] {
  const first = exercise.sets.find((s) => !isWarmup(s));
  const working = first?.weight ?? 0;
  // Less help is harder: an assisted machine has nothing lighter to warm up with
  const none = exercise.needsWeight || exercise.equipment === 'bodyweight' || exercise.timed || exercise.assisted;
  if (!first || none || working <= 0) return [];
  const loading = loadingOf(exercise);
  if (loading === 'bar' && working <= emptyBar(gym)) return [];
  const step = exercise.rule?.increment ?? 2.5;

  const loads: { weight: number; reps: number }[] = [];
  if (loading === 'bar' && !warm) loads.push({ weight: emptyBar(gym), reps: EMPTY_BAR_REPS });
  for (const [percent, reps] of plan(exercise, warm, loading, working, gym)) {
    const weight = roundWarmupLoad(loading, working * percent, gym, step);
    const previous = loads[loads.length - 1]?.weight ?? 0;
    // Each set heavier than the last one, always lighter than the working weight
    if (weight > previous && weight < working) loads.push({ weight, reps });
  }

  const lastRest = Math.min(WARMUP_REST, first.restTime ?? WARMUP_REST);
  return loads.map((load, i) => ({
    ...load,
    setType: 'warmup' as const,
    // Straight from one warm-up to the next; a real rest only before the working sets
    restTime: i === loads.length - 1 ? lastRest : 0,
    completed: false,
  }));
}

const sameLoads = (a: WorkoutSet[], b: WorkoutSet[]) =>
  a.length === b.length &&
  a.every((s, i) => s.weight === b[i]!.weight && s.reps === b[i]!.reps && s.restTime === b[i]!.restTime);

/**
 * Its main muscle was the main one of an exercise before it. The shoulders
 * after the bench press, the triceps after dips: still cold, a full warm-up.
 */
function isWarm(exercises: ActiveExercise[], index: number): boolean {
  const main = exercises[index]?.muscleGroups[0];
  return !!main && exercises.slice(0, index).some((e) => e.muscleGroups[0] === main);
}

/**
 * Puts the right warm-ups in front of every exercise not started yet.
 * Started exercises, and those whose warm-ups the user changed by hand
 * (skipped, swiped), keep theirs. Called when the session starts and
 * whenever its order or its exercises change.
 */
export function withWarmups(exercises: ActiveExercise[], settings: WarmupSettings): ActiveExercise[] {
  return exercises.map((exercise, i) => {
    if (exercise.keepWarmups || exercise.sets.some((s) => s.completed)) return exercise;
    const working = exercise.sets.filter((s) => !isWarmup(s));
    const warmups = warmupsOn(exercise.name, settings) ? warmupSets(exercise, isWarm(exercises, i), settings) : [];
    // Same warm-ups as before: the same exercise, so a no-op stays a no-op
    if (sameLoads(warmups, exercise.sets.filter(isWarmup))) return exercise;
    return { ...exercise, sets: [...warmups, ...working] };
  });
}

/** Reps of a warm-up added by hand: a first light one, or a closer one after another. */
const ADDED_FIRST_REPS = 8;
const ADDED_CLOSER_REPS = 3;

/**
 * "+ Échauffement": one more warm-up, right before the working sets. Halfway
 * between the last warm-up and the working weight (half of it when there is
 * none), rounded down to what the gym can make. Kept as is afterwards.
 */
export function addWarmup(exercise: ActiveExercise, gym: Gym): ActiveExercise {
  const at = exercise.sets.findIndex((s) => !isWarmup(s));
  const first = exercise.sets[at];
  if (!first || first.completed) return exercise;
  const previous = exercise.sets.slice(0, at).filter(isWarmup).at(-1);
  const working = first.weight;
  const loading = loadingOf(exercise);
  const step = exercise.rule?.increment ?? 2.5;
  const raw = previous ? (previous.weight + working) / 2 : working / 2;
  const rounded = working > 0 ? roundWarmupLoad(loading, raw, gym, step) : 0;
  // Never lighter than the warm-up before it, never as heavy as the working weight
  const weight = Math.max(previous?.weight ?? 0, Math.min(rounded, working));
  const set: WorkoutSet = {
    weight,
    reps: previous ? Math.min(previous.reps, ADDED_CLOSER_REPS) : ADDED_FIRST_REPS,
    setType: 'warmup',
    restTime: Math.min(WARMUP_REST, first.restTime ?? WARMUP_REST),
    completed: false,
  };
  const sets = [...exercise.sets.slice(0, at), set, ...exercise.sets.slice(at)];
  return { ...exercise, keepWarmups: true, sets };
}

/** "Passer l'échauffement": the warm-ups left go, and stay gone for this session. */
export function skipWarmups(exercise: ActiveExercise): ActiveExercise {
  return { ...exercise, keepWarmups: true, sets: exercise.sets.filter((s) => s.completed || !isWarmup(s)) };
}

export interface SetNumber {
  warmup: boolean;
  /** A drop set: named, not numbered. */
  drop: boolean;
  /** 1-based, counted among the sets of the same kind. */
  n: number;
  /** How many sets of that kind. */
  total: number;
}

type Kind = 'warmup' | 'drop' | 'work';
const kindOf = (s: Pick<WorkoutSet, 'setType'>): Kind =>
  isWarmup(s) ? 'warmup' : s.setType === 'drop' ? 'drop' : 'work';

/** "Échauffement 2 sur 3" or "Série 1 sur 4": warm-ups, drop sets and working sets are numbered apart. */
export function setNumber(sets: Pick<WorkoutSet, 'setType'>[], index: number): SetNumber {
  const kind = sets[index] ? kindOf(sets[index]) : 'work';
  const same = sets.filter((s) => kindOf(s) === kind);
  const n = sets.slice(0, index + 1).filter((s) => kindOf(s) === kind).length;
  return { warmup: kind === 'warmup', drop: kind === 'drop', n, total: same.length };
}

/** A set that can go at any time: a warm-up or a drop set. The last of the others stays. */
export const isExtra = (set: Pick<WorkoutSet, 'setType'>): boolean => isWarmup(set) || set.setType === 'drop';

/** Working sets only, what "3 séries" means to the user: all of them, the ones done or the ones left. */
export function workingCount(sets: Pick<WorkoutSet, 'setType' | 'completed'>[], state?: 'done' | 'left'): number {
  return sets.filter((s) => !isWarmup(s) && (state === undefined || !!s.completed === (state === 'done'))).length;
}
