import { describe, expect, it } from '@jest/globals';
import * as Session from '@/domain/session';
import { formatKg } from '@/domain/plates';
import { findCurrent } from '@/domain/sessionCursor';
import { active, session } from './fixtures';

const bench = () =>
  active('bench', [
    { weight: 60, reps: 10 },
    { weight: 60, reps: 10 },
  ]);

describe('adding and removing sets', () => {
  it('adds a set copying the last target', () => {
    const s = Session.addSet(Session.completeSet(session([bench()]), 'bench', 1), 'bench');
    expect(s.exercises[0]!.sets).toHaveLength(3);
    expect(s.exercises[0]!.sets[2]).toMatchObject({ weight: 60, reps: 10, completed: false });
  });

  it('ignores an exercise with no sets or unknown', () => {
    const empty = session([active('x', [])]);
    expect(Session.addSet(empty, 'x')).toEqual(empty);
    expect(Session.removeSet(empty, 'nope', 0)).toBe(empty);
  });

  it('removes a set still to do and shifts the last validated one', () => {
    const three = session([
      active('bench', [
        { weight: 50, reps: 5 },
        { weight: 60, reps: 5 },
        { weight: 70, reps: 5 },
      ]),
    ]);
    const s = Session.removeSet(Session.completeSet(three, 'bench', 2), 'bench', 0);
    expect(s.exercises[0]!.sets.map((set) => set.weight)).toEqual([60, 70]);
    expect(s.lastCompleted).toEqual({ exerciseId: 'bench', setIndex: 1 });
  });

  it('keeps validated sets and the last set', () => {
    const done = Session.completeSet(session([bench()]), 'bench', 0);
    expect(Session.removeSet(done, 'bench', 0)).toBe(done);
    const one = session([active('bench', [{ weight: 60, reps: 10 }])]);
    expect(Session.removeSet(one, 'bench', 0)).toBe(one);
  });
});

describe('createSession', () => {
  it('starts with no rest and nothing done', () => {
    const s = Session.createSession('id', 'Push', [bench()], new Date('2026-10-20T18:00:00Z'));
    expect(s).toMatchObject({ workoutId: 'id', name: 'Push', restEndsAt: null, lastCompleted: null });
    expect(s.startedAt).toBe('2026-10-20T18:00:00.000Z');
  });
});

describe('sets', () => {
  it('completes a set and remembers it as the last one', () => {
    const s = Session.completeSet(session([bench()]), 'bench', 0);
    expect(s.exercises[0]!.sets[0]!.completed).toBe(true);
    expect(s.exercises[0]!.sets[1]!.completed).toBe(false);
    expect(s.lastCompleted).toEqual({ exerciseId: 'bench', setIndex: 0 });
  });

  it('keeps the target reps after a missed set, but carries its weight', () => {
    const planned = active('bench', [
      { weight: 60, reps: 10 },
      { weight: 60, reps: 10 },
    ]);
    planned.sets = planned.sets.map((set) => ({ ...set, target: { weight: 60, reps: 10 } }));
    const missed = Session.updateSet(session([planned]), 'bench', 0, { weight: 62.5, reps: 6 });
    expect(Session.completeSet(missed, 'bench', 0).exercises[0]!.sets[1]).toMatchObject({ weight: 62.5, reps: 10 });
  });

  it('never carries a top set over to the back-off sets, nor onto a top set', () => {
    const plan = active('bench', [
      { weight: 120, reps: 3 },
      { weight: 100, reps: 8 },
    ]);
    plan.sets[0] = { ...plan.sets[0]!, setType: 'top' };
    const done = Session.completeSet(session([plan]), 'bench', 0);
    expect(done.exercises[0]!.sets[1]).toMatchObject({ weight: 100, reps: 8 });
    const back = active('bench', [
      { weight: 100, reps: 8 },
      { weight: 120, reps: 3 },
    ]);
    back.sets[1] = { ...back.sets[1]!, setType: 'top' };
    const changed = Session.updateSet(session([back]), 'bench', 0, { weight: 105 });
    expect(Session.completeSet(changed, 'bench', 0).exercises[0]!.sets[1]).toMatchObject({ weight: 120, reps: 3 });
  });

  it('carries the weight and reps really done over to the next sets', () => {
    const changed = Session.updateSet(session([bench()]), 'bench', 0, { weight: 100, reps: 8 });
    const s = Session.completeSet(changed, 'bench', 0);
    expect(s.exercises[0]!.sets[1]).toMatchObject({ weight: 100, reps: 8, completed: false });
    expect(Session.completeSet(changed, 'bench', 9).exercises).toEqual(changed.exercises);
  });

  it('leaves the back-offs of a top set at their own weight', () => {
    const planned = active('squat', [
      { weight: 200, reps: 1 },
      { weight: 180, reps: 5 },
      { weight: 180, reps: 5 },
    ]);
    planned.sets = planned.sets.map((set) => ({ ...set, target: { weight: set.weight, reps: set.reps } }));
    const s = Session.completeSet(session([planned]), 'squat', 0);
    expect(s.exercises[0]!.sets.slice(1)).toMatchObject([
      { weight: 180, reps: 5 },
      { weight: 180, reps: 5 },
    ]);
    // Between back-offs the weight done still carries over
    const heavier = Session.updateSet(s, 'squat', 1, { weight: 182.5 });
    expect(Session.completeSet(heavier, 'squat', 1).exercises[0]!.sets[2]).toMatchObject({ weight: 182.5 });
  });

  it('ignores an unknown set or exercise', () => {
    const s = session([bench()]);
    expect(Session.updateSet(s, 'bench', 9, { reps: 1 }).exercises).toEqual(s.exercises);
    expect(Session.updateSet(s, 'nope', 0, { reps: 1 }).exercises).toEqual(s.exercises);
    expect(Session.findSet(s, 'nope', 0)).toBeUndefined();
  });

  it('completes every remaining set at once', () => {
    const s = Session.completeRemaining(Session.completeSet(session([bench()]), 'bench', 0), 'bench');
    expect(s.exercises[0]!.sets.every((set) => set.completed)).toBe(true);
    expect(s.lastCompleted).toEqual({ exerciseId: 'bench', setIndex: 1, batch: [1] });
  });

  it('undoes everything "Tout comme prévu" validated, not just the last set', () => {
    const three = session([
      active('bench', [
        { weight: 60, reps: 10 },
        { weight: 60, reps: 10 },
        { weight: 60, reps: 10 },
      ]),
    ]);
    const s = Session.undoLastSet(Session.completeRemaining(Session.completeSet(three, 'bench', 0), 'bench'));
    expect(s.exercises[0]!.sets.map((set) => set.completed)).toEqual([true, false, false]);
  });

  it('leaves the session alone when nothing remains', () => {
    const done = Session.completeRemaining(session([bench()]), 'bench');
    expect(Session.completeRemaining(done, 'bench')).toBe(done);
    expect(Session.completeRemaining(done, 'nope')).toBe(done);
  });

  it('lists the sets still to do', () => {
    expect(Session.remainingSets(Session.completeSet(session([bench()]), 'bench', 0).exercises[0]!)).toEqual([1]);
  });

  it('knows when the session is done', () => {
    expect(Session.isDone(session([bench()]))).toBe(false);
    expect(Session.isDone(Session.completeRemaining(session([bench()]), 'bench'))).toBe(true);
  });
});

describe('nudge', () => {
  it('steps by the increment without float drift', () => {
    let w = 50;
    for (let i = 0; i < 3; i++) w = Session.nudge(w, 2.5);
    expect(w).toBe(57.5);
    expect(Session.nudge(0.1, 0.2)).toBe(0.3);
  });

  it('never goes below zero', () => {
    expect(Session.nudge(1, -2.5)).toBe(0);
  });
});

describe('setStartWeight', () => {
  it('sets weight and target on the sets still to do only', () => {
    const ex = active(
      'row',
      [
        { weight: 0, reps: 8, completed: true },
        { weight: 0, reps: 8 },
      ],
      { needsWeight: true },
    );
    const s = Session.setStartWeight(session([ex]), 'row', 40);
    const sets = s.exercises[0]!.sets;
    expect(s.exercises[0]!.needsWeight).toBe(false);
    expect(sets[0]!.weight).toBe(0);
    expect(sets[1]).toMatchObject({ weight: 40, target: { weight: 40, reps: 8 } });
  });
});

describe('rest', () => {
  it('stores an absolute end time and rounds the duration', () => {
    const s = Session.startRest(session([bench()]), 89.6, 1_000);
    expect(s.restDuration).toBe(90);
    expect(s.restEndsAt).toBe(91_000);
  });

  it('rests at least one second', () => {
    expect(Session.startRest(session([bench()]), 0, 0).restDuration).toBe(1);
  });

  it('counts the seconds left, rounded up, never negative', () => {
    const s = Session.startRest(session([bench()]), 90, 0);
    expect(Session.restLeft(s, 500)).toBe(90);
    expect(Session.restLeft(s, 89_001)).toBe(1);
    expect(Session.restLeft(s, 200_000)).toBe(0);
    expect(Session.restLeft(Session.endRest(s), 0)).toBe(0);
  });

  it('moves the end and the total together on −15 s / +15 s, so the gauge keeps its place', () => {
    const s = Session.startRest(session([bench()]), 90, 0);
    const less = Session.addToRest(s, -15, 30_000);
    expect(Session.restLeft(less, 30_000)).toBe(45);
    expect(less.restDuration).toBe(75);
    const more = Session.addToRest(s, 15, 30_000);
    expect(Session.restLeft(more, 30_000)).toBe(75);
    expect(more.restDuration).toBe(105);
  });

  it('never takes the rest under 1 s, and leaves a session at work alone', () => {
    const s = Session.startRest(session([bench()]), 90, 0);
    const end = Session.addToRest(s, -15, 80_000);
    expect(Session.restLeft(end, 80_000)).toBe(1);
    expect(end.restDuration).toBe(81);
    const working = Session.endRest(s);
    expect(Session.addToRest(working, 15, 0)).toBe(working);
  });

  it('keeps the total at least what is left, for a rest saved without one', () => {
    const s = { ...Session.startRest(session([bench()]), 90, 0), restDuration: null };
    const more = Session.addToRest(s, 15, 0);
    expect(more.restDuration).toBe(105);
  });
});

describe('timing the sets', () => {
  it('dates each validation, and only the sets left when all are done at once', () => {
    const one = Session.completeSet(session([bench()]), 'bench', 0, 1000);
    expect(one.exercises[0]!.sets[0]!.doneAt).toBe(1000);
    const all = Session.completeRemaining(one, 'bench', 5000);
    expect(all.exercises[0]!.sets.map((s) => s.doneAt)).toEqual([1000, 5000]);
  });

  it('saves the rest really taken, and when each set was validated', () => {
    const s = Session.completeSet(Session.completeSet(session([bench()]), 'bench', 0, 0), 'bench', 1, 150_000);
    const sets = Session.toWorkout(s, new Date('2026-10-20T19:00:00Z')).exercises[0]!.sets;
    expect(sets.map((x) => x.restTaken)).toEqual([undefined, 110]);
    // Kept for the timeline of the past session
    expect(sets[1]).toHaveProperty('doneAt');
  });
});

describe('replaceExercise', () => {
  const rows = active('row', [{ weight: 50, reps: 10 }]);

  it('takes the place of an exercise not started yet', () => {
    const s = Session.replaceExercise(session([bench(), active('ohp', [{ weight: 40, reps: 8 }])]), 'bench', rows);
    expect(s.exercises.map((e) => e.id)).toEqual(['row', 'ohp']);
  });

  it('keeps the sets already done and comes right after', () => {
    const started = Session.completeSet(session([bench(), active('ohp', [{ weight: 40, reps: 8 }])]), 'bench', 0);
    const s = Session.replaceExercise(started, 'bench', rows);
    expect(s.exercises.map((e) => e.id)).toEqual(['bench', 'row', 'ohp']);
    expect(s.exercises[0]!.sets).toHaveLength(1);
    expect(s.lastCompleted).toEqual({ exerciseId: 'bench', setIndex: 0 });
  });

  it('ignores an unknown exercise', () => {
    const s = session([bench()]);
    expect(Session.replaceExercise(s, 'nope', rows)).toBe(s);
  });
});

describe('addExercise', () => {
  it('adds an exercise at the end, once', () => {
    const rows = active('row', [{ weight: 50, reps: 10 }]);
    const s = Session.addExercise(session([bench()]), rows);
    expect(s.exercises.map((e) => e.id)).toEqual(['bench', 'row']);
    expect(Session.addExercise(s, { ...rows, id: 'row-2' })).toBe(s);
  });
});

describe('changing the order', () => {
  const ohp = () => active('ohp', [{ weight: 40, reps: 8 }]);
  const dips = () => active('dips', [{ weight: 0, reps: 12 }]);
  const three = () => session([bench(), ohp(), dips()]);
  const ids = (s: ReturnType<typeof session>) => s.exercises.map((e) => e.id);

  describe('doNow', () => {
    it('brings a later exercise in front of the current one', () => {
      expect(ids(Session.doNow(three(), 'dips'))).toEqual(['dips', 'bench', 'ohp']);
    });

    it('puts a started exercise on hold, keeping its validated sets', () => {
      const started = Session.completeSet(three(), 'bench', 0);
      const s = Session.doNow(started, 'dips');
      expect(ids(s)).toEqual(['dips', 'bench', 'ohp']);
      expect(s.exercises[1]!.sets[0]!.completed).toBe(true);
      expect(s.lastCompleted).toEqual({ exerciseId: 'bench', setIndex: 0 });
    });

    it('lands after the exercises already finished', () => {
      const finished = Session.completeRemaining(three(), 'bench');
      expect(ids(Session.doNow(finished, 'dips'))).toEqual(['bench', 'dips', 'ohp']);
    });

    it.each([
      ['the current exercise', three(), 'bench'],
      ['a finished exercise', Session.completeRemaining(three(), 'ohp'), 'ohp'],
      ['an unknown exercise', three(), 'nope'],
      ['a finished session', Session.completeRemaining(session([bench()]), 'bench'), 'bench'],
    ])('leaves the session untouched for %s', (_, s, id) => {
      expect(Session.doNow(s, id)).toBe(s);
    });
  });

  describe('doLater', () => {
    it('sends the exercise to the end of the session', () => {
      expect(ids(Session.doLater(three(), 'bench'))).toEqual(['ohp', 'dips', 'bench']);
    });

    it('keeps the sets already validated on a started exercise', () => {
      const s = Session.doLater(Session.completeSet(three(), 'bench', 0), 'bench');
      expect(ids(s)).toEqual(['ohp', 'dips', 'bench']);
      expect(s.exercises[2]!.sets.map((x) => x.completed)).toEqual([true, false]);
    });

    it('makes the next exercise the current one', () => {
      const s = Session.doLater(three(), 'bench');
      expect(findCurrent(s.exercises)?.exercise.id).toBe('ohp');
    });

    it.each([
      ['the last exercise left', Session.completeRemaining(Session.completeRemaining(three(), 'ohp'), 'dips'), 'bench'],
      ['the last exercise of the list', three(), 'dips'],
      ['a finished exercise', Session.completeRemaining(three(), 'bench'), 'bench'],
      ['an unknown exercise', three(), 'nope'],
    ])('leaves the session untouched for %s', (_, s, id) => {
      expect(Session.doLater(s, id)).toBe(s);
    });
  });
});

describe('rateLastSetRpe', () => {
  const done = () => Session.completeSet(session([bench()]), 'bench', 0);
  const rpe = (s: ReturnType<typeof session>) => s.exercises[0]!.sets[0]!.rpe;

  it('stores the precise RPE, and takes it back on a second tap', () => {
    const rated = Session.rateLastSetRpe(done(), 8.5);
    expect(rpe(rated)).toBe(8.5);
    expect(rpe(Session.rateLastSetRpe(rated, 9))).toBe(9);
    expect(rpe(Session.rateLastSetRpe(rated, 8.5))).toBeUndefined();
  });

  it('does nothing before a set is validated', () => {
    const fresh = session([bench()]);
    expect(Session.rateLastSetRpe(fresh, 8)).toBe(fresh);
  });
});

describe('rateLastSet', () => {
  const done = () => Session.completeSet(session([bench()]), 'bench', 0);
  const rpe = (s: ReturnType<typeof session>) => s.exercises[0]!.sets[0]!.rpe;

  it('stores how the last validated set felt', () => {
    expect(rpe(Session.rateLastSet(done(), 'easy'))).toBe(6);
    expect(rpe(Session.rateLastSet(done(), 'max'))).toBe(10);
  });

  it('changes the rating, and takes it back on a second tap', () => {
    const rated = Session.rateLastSet(done(), 'easy');
    expect(rpe(Session.rateLastSet(rated, 'good'))).toBe(8);
    expect(rpe(Session.rateLastSet(rated, 'easy'))).toBeUndefined();
  });

  it('does nothing before a set is validated, or after an undo', () => {
    const fresh = session([bench()]);
    expect(Session.rateLastSet(fresh, 'easy')).toBe(fresh);
    const undone = Session.undoLastSet(done());
    expect(Session.rateLastSet(undone, 'easy')).toBe(undone);
  });

  it('does not copy a rating onto an added set', () => {
    const rated = Session.rateLastSet(done(), 'max');
    const added = Session.addSet(rated, 'bench').exercises[0]!.sets[2]!;
    expect(added).not.toHaveProperty('rpe');
    expect(added).not.toHaveProperty('doneAt');
    expect(added.completed).toBe(false);
  });
});

describe('toWorkout', () => {
  it('keeps only exercises with a validated set and drops session-only fields', () => {
    const ex = { ...bench(), lastTime: '60 kg × 10', reason: 'x', plateLoaded: true };
    const s = Session.completeSet(session([ex, active('ohp', [{ weight: 40, reps: 8 }])]), 'bench', 0);
    const w = Session.toWorkout(s, new Date('2026-10-20T18:52:00Z'));
    expect(w.exercises.map((e) => e.name)).toEqual(['bench']);
    expect(w.exercises[0]).not.toHaveProperty('equipment');
    expect(w.exercises[0]).not.toHaveProperty('lastTime');
    expect(w.exercises[0]).not.toHaveProperty('plateLoaded');
    expect(w).toMatchObject({ id: 'w1', name: 'Push', duration: 52, completed: true });
  });
});

describe('nextSetSummary', () => {
  it('describes the next set for the rest notification', () => {
    expect(Session.nextSetSummary(session([bench()]), formatKg)).toBe('bench · 60 kg × 10');
    const pullups = active('pullup', [{ weight: 0, reps: 8 }]);
    expect(Session.nextSetSummary(session([pullups]), formatKg)).toBe('pullup · poids du corps × 8');
    expect(Session.nextSetSummary(Session.completeRemaining(session([bench()]), 'bench'), formatKg)).toBe(
      'Lance ta prochaine série.',
    );
  });
});

describe('undoLastSet', () => {
  it('takes back the last set and its rest', () => {
    const done = Session.startRest(Session.completeSet(session([bench()]), 'bench', 0), 90, 0);
    const undone = Session.undoLastSet(done);
    expect(undone.exercises[0]!.sets[0]!.completed).toBe(false);
    expect(undone).toMatchObject({ lastCompleted: null, restEndsAt: null });
  });

  it('does nothing when there is nothing to undo', () => {
    const fresh = session([bench()]);
    expect(Session.undoLastSet(fresh)).toBe(fresh);
  });
});

describe('warm-ups in the session', () => {
  const gym = { barWeight: 20, plates: [20, 15, 10, 5, 2.5, 1.25], warmups: true, warmupOverrides: {} };
  const warmed = () =>
    Session.refreshWarmups(
      session([
        active('bench', [
          { weight: 100, reps: 8 },
          { weight: 100, reps: 8 },
        ]),
      ]),
      gym,
    );

  it('puts the warm-ups first, and gives back the same session when nothing changes', () => {
    const s = warmed();
    expect(s.exercises[0]!.sets.map((set) => set.setType)).toEqual([
      'warmup',
      'warmup',
      'warmup',
      'warmup',
      'normal',
      'normal',
    ]);
    expect(Session.refreshWarmups(s, gym)).toBe(s);
  });

  it('passes nothing on from a warm-up to the working sets', () => {
    const s = Session.completeSet(warmed(), 'bench', 0);
    expect(s.exercises[0]!.sets.slice(4).map((set) => set.weight)).toEqual([100, 100]);
    expect(s.exercises[0]!.sets[1]!.weight).toBe(40);
  });

  it('a working set passes its weight to the working sets after it only', () => {
    let s = warmed();
    s = Session.updateSet(s, 'bench', 4, { weight: 105 });
    s = Session.completeSet(s, 'bench', 4);
    expect(s.exercises[0]!.sets[5]!.weight).toBe(105);
  });

  it('removes a warm-up by hand for good, but keeps the last working set', () => {
    const one = Session.refreshWarmups(session([active('bench', [{ weight: 100, reps: 8 }])]), gym);
    const removed = Session.removeSet(one, 'bench', 0);
    expect(removed.exercises[0]!.keepWarmups).toBe(true);
    expect(removed.exercises[0]!.sets).toHaveLength(4);
    expect(Session.removeSet(removed, 'bench', 3)).toBe(removed);
  });

  it('keeps a warm-up changed by hand', () => {
    const s = Session.updateSet(warmed(), 'bench', 1, { weight: 45 });
    expect(s.exercises[0]!.keepWarmups).toBe(true);
    expect(Session.refreshWarmups(s, gym)).toBe(s);
    expect(Session.updateSet(warmed(), 'bench', 4, { weight: 105 }).exercises[0]!.keepWarmups).toBeUndefined();
  });

  it('skips the warm-ups left', () => {
    const s = Session.skipWarmups(warmed(), 'bench');
    expect(s.exercises[0]!.sets.map((set) => set.setType)).toEqual(['normal', 'normal']);
    expect(Session.refreshWarmups(s, gym)).toBe(s);
  });

  it('saves the warm-ups done in the history, without the session-only flag', () => {
    let s = Session.skipWarmups(Session.completeSet(warmed(), 'bench', 0), 'bench');
    s = Session.completeSet(s, 'bench', 1);
    const w = Session.toWorkout(s, new Date('2026-10-20T19:00:00Z'));
    expect(w.exercises[0]).not.toHaveProperty('keepWarmups');
    expect(w.exercises[0]!.sets.map((set) => set.setType)).toEqual(['warmup', 'normal', 'normal']);
  });
});

describe('nextSetSummary on a hold', () => {
  it('names the seconds', () => {
    const plank = active('Gainage', [{ weight: 0, reps: 45 }], { equipment: 'bodyweight', timed: true });
    expect(Session.nextSetSummary(session([plank]), formatKg)).toBe('Gainage · 45 s');
  });
});

describe('drop sets and sets to failure', () => {
  const press = () =>
    session([
      active(
        'press',
        [
          { weight: 50, reps: 10 },
          { weight: 50, reps: 10 },
        ],
        { rule: { kind: 'double', sets: 2, repMin: 8, repMax: 12, increment: 2.5 } },
      ),
    ]);
  const sets = (s: ReturnType<typeof press>) => s.exercises[0]!.sets;

  it('adds a lighter drop right after, with no rest in between', () => {
    const s = Session.addDropSet(press(), 'press', 1);
    expect(sets(s)[2]).toMatchObject({ weight: 40, reps: 10, setType: 'drop', restTime: 90, completed: false });
    expect(sets(s)[1]!.restTime).toBe(0);
  });

  it('keeps the rest of a set already done, and the last validated set in place', () => {
    let s = Session.completeSet(press(), 'press', 1);
    s = Session.addDropSet(Session.completeSet(s, 'press', 0), 'press', 0);
    expect(sets(s)[0]!.restTime).toBe(90);
    expect(sets(s)[1]!.setType).toBe('drop');
    expect(s.lastCompleted).toEqual({ exerciseId: 'press', setIndex: 0 });
    const later = Session.addDropSet(Session.completeSet(press(), 'press', 1), 'press', 0);
    expect(later.lastCompleted).toEqual({ exerciseId: 'press', setIndex: 2 });
  });

  it('never goes under one step, and refuses warm-ups and bodyweight', () => {
    const light = session([
      active('curl', [{ weight: 2, reps: 10 }], {
        rule: { kind: 'double', sets: 1, repMin: 8, repMax: 12, increment: 2 },
      }),
    ]);
    expect(Session.addDropSet(light, 'curl', 0).exercises[0]!.sets[1]!.weight).toBe(2);
    const dips = session([active('dips', [{ weight: 0, reps: 10 }])]);
    expect(Session.addDropSet(dips, 'dips', 0)).toBe(dips);
    const warm = press();
    warm.exercises[0]!.sets[0] = { ...warm.exercises[0]!.sets[0]!, setType: 'warmup' };
    expect(Session.addDropSet(warm, 'press', 0)).toBe(warm);
    expect(Session.addDropSet(warm, 'press', 9)).toBe(warm);
  });

  it('does not pass the working weight on to a drop set', () => {
    let s = Session.addDropSet(press(), 'press', 1);
    s = Session.updateSet(s, 'press', 0, { weight: 55 });
    s = Session.completeSet(s, 'press', 0);
    expect(sets(s).map((x) => x.weight)).toEqual([55, 55, 40]);
    s = Session.completeSet(Session.completeSet(s, 'press', 1), 'press', 2);
    expect(sets(s)[2]!.weight).toBe(40);
  });

  it('lets a drop set go, but keeps the last working set', () => {
    const s = Session.addDropSet(session([active('press', [{ weight: 50, reps: 10 }])]), 'press', 0);
    expect(Session.removeSet(s, 'press', 0)).toBe(s);
    expect(Session.removeSet(s, 'press', 1).exercises[0]!.sets).toHaveLength(1);
  });

  it('marks a set to failure and back', () => {
    const s = Session.toggleFailure(press(), 'press', 0);
    expect(sets(s)[0]!.setType).toBe('failure');
    expect(sets(Session.toggleFailure(s, 'press', 0))[0]!.setType).toBe('normal');
    const dropped = Session.addDropSet(press(), 'press', 0);
    expect(Session.toggleFailure(dropped, 'press', 1)).toBe(dropped);
    expect(Session.toggleFailure(press(), 'press', 7).exercises).toEqual(press().exercises);
  });
});

describe('supersets', () => {
  const pair = () =>
    session([
      active(
        'bench',
        [
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
        ],
        { superset: 'bench' },
      ),
      active(
        'row',
        [
          { weight: 60, reps: 10 },
          { weight: 60, reps: 10 },
        ],
        { superset: 'bench', muscleGroups: ['back'] },
      ),
      active('curl', [{ weight: 14, reps: 12 }], { muscleGroups: ['biceps'] }),
    ]);
  const cursorName = (s: ReturnType<typeof pair>) => findCurrent(s.exercises)!.exercise.id;

  it('takes turns between partners, then moves on', () => {
    let s = pair();
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      const c = findCurrent(s.exercises)!;
      order.push(c.exercise.id);
      s = Session.completeSet(s, c.exercise.id, c.setIndex);
    }
    expect(order).toEqual(['bench', 'row', 'bench', 'row', 'curl']);
  });

  it('hands over to the partner with no rest, but rests after the round', () => {
    let s = Session.completeSet(pair(), 'bench', 0);
    expect(Session.supersetHandoff(s, 'bench')).toBe(true);
    s = Session.completeSet(s, 'row', 0);
    expect(Session.supersetHandoff(s, 'row')).toBe(false);
    expect(Session.supersetHandoff(s, 'curl')).toBe(false);
  });

  it('breaks the superset when an exercise is moved or replaced', () => {
    expect(Session.doLater(pair(), 'bench').exercises.map((e) => e.superset)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const s = Session.doNow(Session.completeSet(pair(), 'bench', 0), 'curl');
    expect(s.exercises.find((e) => e.id === 'curl')!.superset).toBeUndefined();
    expect(s.exercises.find((e) => e.id === 'bench')!.superset).toBe('bench');
    const replaced = Session.replaceExercise(pair(), 'row', active('cable', [{ weight: 40, reps: 10 }]));
    expect(replaced.exercises.map((e) => e.superset)).toEqual([undefined, undefined, undefined]);
    expect(cursorName(replaced)).toBe('bench');
  });

  it('keeps the others together when one of three leaves', () => {
    const tri = pair();
    tri.exercises[2] = { ...tri.exercises[2]!, superset: 'bench' };
    const s = Session.leaveSuperset(tri, 'row');
    expect(s.exercises.map((e) => e.superset)).toEqual(['bench', undefined, 'bench']);
    expect(Session.leaveSuperset(s, 'row')).toBe(s);
  });

  it('saves the session without the superset group', () => {
    const w = Session.toWorkout(Session.completeSet(pair(), 'bench', 0), new Date('2026-10-20T19:00:00Z'));
    expect(w.exercises[0]).not.toHaveProperty('superset');
  });
});

describe('isRateable', () => {
  it('asks how it felt only after the last working set of an exercise', () => {
    const two = session([bench()]);
    expect(Session.isRateable(two)).toBe(false);
    const first = Session.completeSet(two, 'bench', 0);
    expect(Session.isRateable(first)).toBe(false);
    expect(Session.isRateable(Session.completeSet(first, 'bench', 1))).toBe(true);
    const dropped = Session.addDropSet(Session.completeSet(first, 'bench', 1), 'bench', 1);
    expect(Session.isRateable(Session.completeSet(dropped, 'bench', 2))).toBe(false);
  });

  it('answers the calibration once the weight is picked', () => {
    const s = Session.setStartWeight(
      session([active('row', [{ weight: 0, reps: 8 }], { needsWeight: true })]),
      'row',
      50,
    );
    expect(s.exercises[0]!.reason).toBe('Ta charge de départ : on ajuste dès la prochaine fois.');
  });
});
