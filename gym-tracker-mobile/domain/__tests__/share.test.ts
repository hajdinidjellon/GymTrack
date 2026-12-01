import { describe, expect, it } from '@jest/globals';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { applyShare, makeShare, parseShare, shareFileName, shareSummary, type SharedProgram } from '@/domain/share';
import type { AppSettings, UserProfile } from '@/types';
import { lift, workout } from './fixtures';

const NOW = new Date(2026, 11, 1, 18);
const djellon: UserProfile = {
  name: 'Djellon',
  goal: 'muscle',
  program: { split: 'ppl', perWeek: 6 },
  sessionMinutes: 75,
  prs: [{ exercise: 'Squat', weight: 140, reps: 1, oneRepMax: 140, date: '2026-09-01' }],
  bodyStats: [{ date: '2026-11-01', weight: 82 }],
  sex: 'male',
};
const panatta = {
  name: 'Presse Panatta',
  equipment: 'machine' as const,
  category: 'compound' as const,
  muscleGroups: ['chest' as const],
};
const djellonSettings: AppSettings = {
  ...DEFAULT_SETTINGS,
  barWeight: 15,
  voice: false,
  customDays: { 'ppl/Push': ['Développé couché', 'Presse Panatta'] },
  customExercises: [panatta],
  ruleOverrides: { 'Développé couché': { sets: 4, repMin: 6, repMax: 8 } },
  exerciseNotes: { 'Presse Panatta': 'siège cran 4' },
  programName: 'Push lourd',
};
const sessions = [
  workout('2026-11-28', 'Push', [lift('Développé couché', 100, [8, 7]), lift('Presse Panatta', 60, [10])]),
  workout('2026-11-20', 'Push', [lift('Développé couché', 95, [8])]),
];

const shared = () =>
  parseShare(makeShare({ profile: djellon, settings: djellonSettings, workouts: sessions }, NOW)) as SharedProgram;

describe('makeShare / parseShare', () => {
  it('sends the program, the settings per exercise and the weights, nothing else', () => {
    const text = makeShare({ profile: djellon, settings: djellonSettings, workouts: sessions }, NOW);
    expect(JSON.parse(text)).toMatchObject({ app: 'okilo', kind: 'program', version: 1, from: 'Djellon' });
    // Their gym, their phone, their body and their history stay home
    expect(text).not.toContain('barWeight');
    expect(text).not.toContain('"voice"');
    expect(text).not.toContain('bodyStats');
    expect(text).not.toContain('"sex"');
    expect(text).not.toContain('2026-11-20T');
    const share = shared();
    expect(share).toMatchObject({
      from: 'Djellon',
      goal: 'muscle',
      program: { split: 'ppl', perWeek: 6 },
      sessionMinutes: 75,
    });
    expect(share.settings).toMatchObject({ customDays: djellonSettings.customDays, programName: 'Push lourd' });
    expect(share.settings).not.toHaveProperty('barWeight');
  });

  it('turns their best sets into estimated 1RMs, the profile record when it is higher', () => {
    const prs = Object.fromEntries(shared().prs.map((p) => [p.exercise, p.oneRepMax]));
    // 100 × 8: 126,5 by Epley, rounded to the half
    expect(prs['Développé couché']).toBeCloseTo(126.5, 0);
    expect(prs['Presse Panatta']).toBe(80);
    expect(prs.Squat).toBe(140);
    expect(Object.keys(prs)).toHaveLength(3);
  });

  it('refuses what is not a shared program, and a newer one', () => {
    expect(parseShare('pas du json')).toBe('notJson');
    expect(parseShare(JSON.stringify({ app: 'okilo', version: 1, workouts: [] }))).toBe('notShare');
    const newer = JSON.parse(makeShare({ profile: djellon, settings: djellonSettings, workouts: [] }, NOW));
    expect(parseShare(JSON.stringify({ ...newer, version: 99 }))).toBe('newerVersion');
  });

  it('leaves a broken record or setting out, never the whole file', () => {
    const file = JSON.parse(makeShare({ profile: djellon, settings: djellonSettings, workouts: sessions }, NOW));
    file.prs.push({ exercise: '', oneRepMax: -4 });
    file.settings.restOverrides = 'n’importe quoi';
    const share = parseShare(JSON.stringify(file)) as SharedProgram;
    expect(share.prs).toHaveLength(3);
    expect(share.settings).not.toHaveProperty('restOverrides');
    expect(share.settings.customDays).toEqual(djellonSettings.customDays);
  });

  it('names the file after who sends it', () => {
    expect(shareFileName('Djellon Hajdini')).toBe('okilo-programme-djellon-hajdini.json');
    expect(shareFileName('Léo')).toBe('okilo-programme-leo.json');
    expect(shareFileName(undefined)).toBe('okilo-programme.json');
  });
});

describe('applyShare', () => {
  const leonard: UserProfile = {
    goal: 'forme',
    program: { split: 'fb', perWeek: 3 },
    prs: [{ exercise: 'Squat', weight: 80, reps: 5, oneRepMax: 93, date: '2026-10-01' }],
    bodyStats: [],
  };
  const leonardSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    barWeight: 20,
    exerciseNotes: { 'Curl biceps': 'barre EZ', 'Presse Panatta': 'cran 2' },
    customExercises: [{ ...panatta, name: 'Curl pupitre', muscleGroups: ['biceps'] }],
  };

  it('takes the program and its settings, keeps their own gym, notes and weights', () => {
    const next = applyShare({ profile: leonard, settings: leonardSettings }, shared());
    expect(next.profile).toMatchObject({ goal: 'muscle', program: { split: 'ppl', perWeek: 6 }, sessionMinutes: 75 });
    expect(next.settings.customDays).toEqual(djellonSettings.customDays);
    expect(next.settings.ruleOverrides).toEqual(djellonSettings.ruleOverrides);
    expect(next.settings.customExercises!.map((e) => e.name)).toEqual(['Curl pupitre', 'Presse Panatta']);
    expect(next.settings.exerciseNotes).toEqual({ 'Curl biceps': 'barre EZ', 'Presse Panatta': 'siège cran 4' });
    expect(next.settings.programName).toBe('Push lourd');
    expect(next.settings).not.toHaveProperty('barWeight');
    // Their own squat stays theirs; the bench comes from the friend
    const squat = next.profile.prs.filter((p) => p.exercise === 'Squat');
    expect(squat).toEqual([leonard.prs[0]]);
    expect(next.profile.prs.map((p) => p.exercise)).toContain('Développé couché');
  });

  it('says what will come before anything changes', () => {
    // Push, Pull, Legs, and three of their charges
    expect(shareSummary(shared())).toEqual({ sessions: 3, weights: 3 });
  });
});
