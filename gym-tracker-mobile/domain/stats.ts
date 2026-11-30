/**
 * CHIFFRES — ce que les écrans Aujourd'hui, Progrès et Profil résument
 * de l'historique. Logique pure.
 */

import { workingSets } from '@/domain/progression';
import { EXERCISES, type ExerciseDef } from '@/domain/programs';
import { exerciseHistory, tonnage, type LoadFactor } from '@/domain/sessionBuilder';
import { startOfWeek } from '@/domain/week';
import { translatedList } from '@/domain/format';
import type { Workout } from '@/types';

const DAY = 24 * 3600 * 1000;
const LETTERS = translatedList([
  'domain.weekdayLetters.mon',
  'domain.weekdayLetters.tue',
  'domain.weekdayLetters.wed',
  'domain.weekdayLetters.thu',
  'domain.weekdayLetters.fri',
  'domain.weekdayLetters.sat',
  'domain.weekdayLetters.sun',
]);

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export interface WeekDay {
  letter: string;
  date: Date;
  done: boolean;
  today: boolean;
  future: boolean;
  /** The sessions of that day, newest first: a tap opens them. */
  workoutIds: string[];
}

function dayOf(workouts: Workout[], date: Date, now: Date, letter: string): WeekDay {
  const that = workouts.filter((w) => sameDay(new Date(w.date), date));
  return {
    letter,
    date,
    done: that.length > 0,
    today: sameDay(date, now),
    future: date.getTime() > now.getTime() && !sameDay(date, now),
    workoutIds: that.sort((a, b) => b.date.localeCompare(a.date)).map((w) => w.id),
  };
}

/** Monday to Sunday of the current week, or of `weeksBack` weeks before it, with the days trained. */
export function weekDays(workouts: Workout[], now = new Date(), weeksBack = 0): WeekDay[] {
  const monday = startOfWeek(now);
  return LETTERS.map((letter, i) =>
    dayOf(
      workouts,
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i - 7 * weeksBack),
      now,
      letter,
    ),
  );
}

/** Sessions in the week `weeksBack` weeks before this one. */
export function sessionsInWeek(workouts: Workout[], now = new Date(), weeksBack = 0): number {
  return weekDays(workouts, now, weeksBack).reduce((n, d) => n + d.workoutIds.length, 0);
}

export interface MonthDay extends WeekDay {
  /** A day of the month shown, not one of the weeks around it. */
  inMonth: boolean;
}

/**
 * The month `monthsBack` months before this one, in weeks from Monday to Sunday: the first and
 * last weeks carry the days of the months around it (`inMonth` false).
 */
export function monthWeeks(workouts: Workout[], now = new Date(), monthsBack = 0): MonthDay[][] {
  const first = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  const month = first.getMonth();
  const weeks: MonthDay[][] = [];
  for (let monday = startOfWeek(first); ;) {
    weeks.push(
      LETTERS.map((letter, i) => {
        const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
        return { ...dayOf(workouts, date, now, letter), inMonth: date.getMonth() === month };
      }),
    );
    monday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
    if (monday.getMonth() !== month) break;
  }
  return weeks;
}

export interface WeekVolume {
  start: Date;
  tonnage: number;
  sessions: number;
}

/**
 * This week against last week at the same point (same day, same hour), in
 * %: comparing a week in progress with a full one always reads as a drop.
 * Nothing when last week had nothing by then.
 */
export function weekTrend(workouts: Workout[], now = new Date(), factor?: LoadFactor): number | null {
  const monday = startOfWeek(now).getTime();
  const lastMonday = startOfWeek(new Date(monday - DAY / 2)).getTime();
  const sumBetween = (from: number, to: number) =>
    workouts
      .filter((w) => {
        const t = new Date(w.date).getTime();
        return t >= from && t <= to;
      })
      .reduce((sum, w) => sum + tonnage(w, factor), 0);
  const before = sumBetween(lastMonday, lastMonday + (now.getTime() - monday));
  if (before === 0) return null;
  return Math.round(((sumBetween(monday, now.getTime()) - before) / before) * 100);
}

/** Weight lifted per week over the last `weeks` weeks, oldest first, current week last. */
export function weeklyVolume(workouts: Workout[], weeks: number, now = new Date(), factor?: LoadFactor): WeekVolume[] {
  const thisMonday = startOfWeek(now);
  const starts = Array.from({ length: weeks }, (_, i) =>
    startOfWeek(new Date(thisMonday.getTime() - (weeks - 1 - i) * 7 * DAY + DAY / 2)),
  );
  return starts.map((start) => {
    const inWeek = workouts.filter((w) => startOfWeek(new Date(w.date)).getTime() === start.getTime());
    return { start, tonnage: inWeek.reduce((sum, w) => sum + tonnage(w, factor), 0), sessions: inWeek.length };
  });
}

export interface PersonalBest {
  name: string;
  weight: number;
  reps: number;
  date: string;
}

/**
 * Records: the heaviest working set of each exercise, when it beat an
 * earlier session. A first session sets a starting point, not a record,
 * like on the summary. Most recent first; bodyweight lifts are left out.
 */
export function personalBests(workouts: Workout[], catalog: ExerciseDef[] = Object.values(EXERCISES)): PersonalBest[] {
  const bests = catalog.flatMap((def) => {
    let best: PersonalBest | null = null;
    let beaten = false;
    // Du plus ancien au plus récent : à égalité, le premier à l'avoir soulevé garde le record
    for (const session of [...exerciseHistory(def, workouts)].reverse()) {
      const before: PersonalBest | null = best;
      for (const set of workingSets(session.sets)) {
        if (set.weight > 0 && (!best || set.weight > best.weight)) {
          best = { name: def.name, weight: set.weight, reps: set.reps, date: session.date };
        }
      }
      if (before && best !== before) beaten = true;
    }
    return best && beaten ? [best] : [];
  });
  return bests.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export interface Totals {
  sessions: number;
  tonnage: number;
  since: string | null;
}

export function totals(workouts: Workout[], factor?: LoadFactor): Totals {
  const dates = workouts.map((w) => new Date(w.date).getTime());
  return {
    sessions: workouts.length,
    tonnage: workouts.reduce((sum, w) => sum + tonnage(w, factor), 0),
    since: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
  };
}
