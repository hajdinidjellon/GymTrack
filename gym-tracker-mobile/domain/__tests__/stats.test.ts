import { describe, expect, it } from '@jest/globals';
import { monthWeeks, personalBests, sessionsInWeek, totals, weekDays, weeklyVolume, weekTrend } from '@/domain/stats';
import { lift, workout } from './fixtures';

// Jeudi 22 octobre 2026, midi
const now = new Date(2026, 9, 22, 12);
const at = (d: number, m = 9) => new Date(2026, m, d, 18).toISOString();

describe('weekDays', () => {
  it('lists Monday to Sunday with the days trained', () => {
    const days = weekDays([workout(at(19), 'Push', []), workout(at(22), 'Pull', [])], now);
    expect(days.map((d) => d.letter).join('')).toBe('LMMJVSD');
    expect(days.map((d) => d.done)).toEqual([true, false, false, true, false, false, false]);
    expect(days.findIndex((d) => d.today)).toBe(3);
    expect(days.map((d) => d.future)).toEqual([false, false, false, false, true, true, true]);
  });

  it('gives the sessions of each day, newest first, so a tap opens them', () => {
    const morning = new Date(2026, 9, 19, 8).toISOString();
    const days = weekDays([workout(morning, 'Push', [], 'a'), workout(at(19), 'Pull', [], 'b')], now);
    expect(days[0]!.workoutIds).toEqual(['b', 'a']);
    expect(days[1]!.workoutIds).toEqual([]);
  });

  it('goes back week by week', () => {
    const past = [workout(at(14), 'Push', [], 'w2'), workout(at(5), 'Pull', [], 'w3')];
    const last = weekDays(past, now, 1);
    expect(last[0]!.date.getDate()).toBe(12);
    expect(last.map((d) => d.done)).toEqual([false, false, true, false, false, false, false]);
    expect(last.some((d) => d.today || d.future)).toBe(false);
    expect(weekDays(past, now, 2)[0]!.date.getDate()).toBe(5);
    expect(sessionsInWeek(past, now, 1)).toBe(1);
    expect(sessionsInWeek(past, now, 0)).toBe(0);
  });
});

describe('monthWeeks', () => {
  it('lays the month out in weeks from Monday, with the days around it apart', () => {
    const weeks = monthWeeks([workout(at(19), 'Push', [], 'w'), workout(at(30, 8), 'Old', [], 'x')], now);
    // October 2026: Thursday 1st to Saturday 31st, five weeks
    expect(weeks).toHaveLength(5);
    expect(weeks[0]!.map((d) => d.date.getDate())).toEqual([28, 29, 30, 1, 2, 3, 4]);
    expect(weeks[0]!.map((d) => d.inMonth)).toEqual([false, false, false, true, true, true, true]);
    expect(weeks[0]![2]).toMatchObject({ done: true, workoutIds: ['x'], inMonth: false });
    expect(weeks[3]![0]).toMatchObject({ done: true, workoutIds: ['w'] });
    expect(weeks[4]!.map((d) => d.date.getDate())).toEqual([26, 27, 28, 29, 30, 31, 1]);
  });

  it('goes back month by month, across the new year', () => {
    const jan = new Date(2027, 0, 10, 12);
    const december = monthWeeks([], jan, 1);
    expect(december.flat().filter((d) => d.inMonth)).toHaveLength(31);
    expect(
      december
        .flat()
        .find((d) => d.inMonth)!
        .date.getMonth(),
    ).toBe(11);
    // February 2027 starts on a Monday: no day from January before it
    expect(monthWeeks([], new Date(2027, 1, 10))[0]![0]!.date.getDate()).toBe(1);
  });
});

describe('weeklyVolume', () => {
  it('sums the tonnage per week, oldest first, current week last', () => {
    const list = [
      workout(at(20), 'Legs', [lift('Squat', 100, [5, 5])], 'a'),
      workout(at(21), 'Legs', [lift('Squat', 100, [5])], 'b'),
      workout(at(13), 'Legs', [lift('Squat', 90, [5])], 'c'),
      workout(at(1), 'Legs', [lift('Squat', 50, [5])], 'old'),
    ];
    const weeks = weeklyVolume(list, 3, now);
    expect(weeks.map((w) => w.tonnage)).toEqual([0, 450, 1500]);
    expect(weeks.map((w) => w.sessions)).toEqual([0, 1, 2]);
    expect(weeks[2]!.start).toEqual(new Date(2026, 9, 19));
  });

  it('survives the daylight saving change', () => {
    const weeks = weeklyVolume([], 4, new Date(2026, 10, 4, 12));
    expect(weeks.map((w) => w.start.getDate())).toEqual([12, 19, 26, 2]);
  });
});

describe('personalBests', () => {
  it('keeps the heaviest set per exercise, latest record first', () => {
    const list = [
      workout(at(1), 'Push', [lift('Développé couché', 60, [8]), lift('Squat', 100, [5])], 'a'),
      workout(at(8), 'Push', [lift('Développé couché', 65, [6])], 'b'),
      workout(at(15), 'Push', [lift('Développé couché', 62.5, [10]), lift('Dips', 0, [12])], 'c'),
    ];
    expect(personalBests(list)).toEqual([{ name: 'Développé couché', weight: 65, reps: 6, date: at(8) }]);
  });

  it('counts no record on a first session, nor on a tie', () => {
    const list = [
      workout(at(1), 'x', [lift('Squat', 100, [5])], 'a'),
      workout(at(8), 'x', [lift('Squat', 100, [6])], 'b'),
    ];
    expect(personalBests(list.slice(0, 1))).toEqual([]);
    expect(personalBests(list)).toEqual([]);
  });
});

describe('weekTrend', () => {
  it('compares with last week at the same point, not with the full week', () => {
    const list = [
      workout(at(20), 'Legs', [lift('Squat', 100, [5])], 'this'),
      workout(at(13), 'Legs', [lift('Squat', 100, [5])], 'same-point'),
      workout(at(16), 'Legs', [lift('Squat', 100, [10])], 'later-last-week'),
    ];
    expect(weekTrend(list, now)).toBe(0);
    expect(weekTrend([list[0]!], now)).toBeNull();
  });

  it('counts twice what the factor doubles', () => {
    const list = [
      workout(at(20), 'x', [lift('Curl', 10, [10])], 'a'),
      workout(at(13), 'x', [lift('Squat', 100, [1])], 'b'),
    ];
    expect(weekTrend(list, now, (name) => (name === 'Curl' ? 2 : 1))).toBe(100);
  });
});

describe('totals', () => {
  it('counts sessions, tonnage and the first day', () => {
    const list = [
      workout(at(8), 'x', [lift('Squat', 100, [5])], 'a'),
      workout(at(1), 'x', [lift('Squat', 100, [5])], 'b'),
    ];
    expect(totals(list)).toEqual({ sessions: 2, tonnage: 1000, since: at(1) });
    expect(totals([])).toEqual({ sessions: 0, tonnage: 0, since: null });
    expect(totals(list, () => 2).tonnage).toBe(2000);
  });
});
