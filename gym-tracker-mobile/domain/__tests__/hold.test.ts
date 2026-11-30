import { describe, expect, it } from '@jest/globals';
import { HOLD_CUE, HOLD_PREP, holdPhase, reachesCue } from '@/domain/hold';

const START = 1_000_000;
const at = (seconds: number) => START + seconds * 1000;

describe('holdPhase', () => {
  it('counts down to get in position first', () => {
    expect(holdPhase(START, at(0), 45)).toEqual({ phase: 'prep', left: HOLD_PREP });
    expect(holdPhase(START, at(2.2), 45)).toEqual({ phase: 'prep', left: 1 });
    expect(holdPhase(START, at(-5), 45)).toEqual({ phase: 'prep', left: HOLD_PREP });
  });

  it('then counts the hold down to zero', () => {
    expect(holdPhase(START, at(HOLD_PREP), 45)).toEqual({ phase: 'hold', left: 45, held: 0 });
    expect(holdPhase(START, at(HOLD_PREP + 10.6), 45)).toEqual({ phase: 'hold', left: 35, held: 10 });
  });

  it('is done once the target is held, never more', () => {
    expect(holdPhase(START, at(HOLD_PREP + 45), 45)).toEqual({ phase: 'done', held: 45 });
    expect(holdPhase(START, at(HOLD_PREP + 300), 45)).toEqual({ phase: 'done', held: 45 });
  });
});

describe('reachesCue', () => {
  const phase = (s: number, target = 45) => holdPhase(START, at(s), target);

  it('fires once, when the hold goes under 10 s left', () => {
    const cue = HOLD_PREP + 45 - HOLD_CUE;
    expect(reachesCue(phase(cue - 0.2), phase(cue), 45)).toBe(true);
    expect(reachesCue(phase(cue), phase(cue + 0.2), 45)).toBe(false);
    expect(reachesCue(phase(cue - 5), phase(cue - 4.8), 45)).toBe(false);
  });

  it('stays quiet on a short hold, during the countdown and once done', () => {
    expect(reachesCue(phase(HOLD_PREP - 0.2, 15), phase(HOLD_PREP, 15), 15)).toBe(false);
    expect(reachesCue(phase(0), phase(1), 45)).toBe(false);
    expect(reachesCue(phase(HOLD_PREP + 44.8), phase(HOLD_PREP + 46), 45)).toBe(false);
  });

  it('fires on a hold of exactly 20 s, right from the start', () => {
    expect(reachesCue(phase(HOLD_PREP - 0.2, 20), phase(HOLD_PREP + 10, 20), 20)).toBe(true);
  });
});
