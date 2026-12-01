/**
 * PARTAGE — a friend's program in one file: their sessions, sets and reps,
 * own exercises, settings per exercise and the weights they lift, sent from
 * the share sheet (WhatsApp, AirDrop…) and opened in Profil → Tes données.
 * The weights travel as estimated 1RMs: an exercise the receiver never did
 * starts from them (`planLift`), their own history takes over from the
 * first session. Their gym (bar, plates) and their history are never sent.
 */

import { z } from 'zod';
import { allExercises, programDays } from '@/domain/programs';
import {
  goalSchema,
  parseSettingsPatch,
  programSchema,
  prSchema,
  sessionMinutesSchema,
  SETTINGS_LIMITS,
} from '@/domain/schemas';
import { exerciseHistory } from '@/domain/sessionBuilder';
import { bestE1rm } from '@/domain/strength';
import type { AppSettings, CustomExercise, Goal, PersonalRecord, Program, UserProfile, Workout } from '@/types';

export const SHARE_APP = 'okilo';
export const SHARE_KIND = 'program';
export const SHARE_VERSION = 1;

/** What a program is made of, setting by setting. The gym, the phone's choices and the account stay home. */
export const SHARED_SETTINGS = [
  'customDays',
  'ownDays',
  'supersets',
  'ruleOverrides',
  'restOverrides',
  'increments',
  'customExercises',
  'exerciseNotes',
  'exerciseNicknames',
  'plateLoaded',
  'manualProgression',
  'warmups',
  'warmupOverrides',
  'programName',
] as const satisfies readonly (keyof AppSettings)[];

type SharedSettings = Partial<Pick<AppSettings, (typeof SHARED_SETTINGS)[number]>>;

export interface SharedProgram {
  /** Who sends it ("Djellon"), when they gave a name. */
  from?: string;
  goal: Goal;
  program: Program;
  sessionMinutes?: number;
  settings: SharedSettings;
  /** Their best estimated 1RM per exercise: the receiver's starting weights. */
  prs: PersonalRecord[];
}

function pickShared(settings: Partial<AppSettings>): SharedSettings {
  const out: Record<string, unknown> = {};
  for (const key of SHARED_SETTINGS) if (settings[key] !== undefined) out[key] = settings[key];
  return out as SharedSettings;
}

/** Their best lift per exercise: from their sessions (Epley, 12 reps and under), else from their profile's records. */
export function strengthOf(profile: UserProfile, workouts: Workout[], own: CustomExercise[]): PersonalRecord[] {
  const out: PersonalRecord[] = [];
  for (const def of allExercises(own)) {
    const best = bestE1rm(exerciseHistory(def, workouts), def.assisted);
    const pr = profile.prs.find((p) => p.exercise === def.name);
    if (best && (!pr || best.value >= pr.oneRepMax)) {
      out.push({ exercise: def.name, weight: best.weight, reps: best.reps, oneRepMax: best.value, date: best.date });
    } else if (pr) {
      out.push({ exercise: pr.exercise, weight: pr.weight, reps: pr.reps, oneRepMax: pr.oneRepMax, date: pr.date });
    }
  }
  // Records under names the catalog no longer knows stay out: nothing would read them
  return out;
}

/** The file's content. */
export function makeShare(
  data: { profile: UserProfile; settings: AppSettings; workouts: Workout[]; from?: string },
  now: Date,
): string {
  const from = data.from?.trim() || data.profile.name?.trim() || undefined;
  return JSON.stringify(
    {
      app: SHARE_APP,
      kind: SHARE_KIND,
      version: SHARE_VERSION,
      sharedAt: now.toISOString(),
      from,
      goal: data.profile.goal,
      program: data.profile.program,
      sessionMinutes: data.profile.sessionMinutes,
      settings: pickShared(data.settings),
      prs: strengthOf(data.profile, data.workouts, data.settings.customExercises),
    },
    null,
    2,
  );
}

/** "okilo-programme-djellon.json": who it comes from, readable in the chat it is sent in. */
export function shareFileName(from: string | undefined): string {
  const slug = (from ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30);
  return `${SHARE_APP}-programme${slug ? `-${slug}` : ''}.json`;
}

const shareSchema = z.object({
  app: z.literal(SHARE_APP),
  kind: z.literal(SHARE_KIND),
  version: z.number().int(),
  from: z.string().trim().min(1).max(40).optional(),
  goal: goalSchema,
  program: programSchema,
  sessionMinutes: sessionMinutesSchema.optional(),
  settings: z.unknown(),
  prs: z.array(z.unknown()).max(500).default([]),
});

export type ShareError = 'notJson' | 'notShare' | 'newerVersion';

/** A friend's program, validated. Anything else: why it was refused. */
export function parseShare(text: string): SharedProgram | ShareError {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return 'notJson';
  }
  const parsed = shareSchema.safeParse(json);
  if (!parsed.success) return 'notShare';
  const data = parsed.data;
  if (data.version > SHARE_VERSION) return 'newerVersion';
  // Setting by setting, record by record: a broken one is left out, never the whole file
  const prs = data.prs.flatMap((p) => {
    const pr = prSchema.safeParse(p);
    return pr.success ? [pr.data] : [];
  });
  return {
    ...(data.from ? { from: data.from } : {}),
    goal: data.goal,
    program: data.program,
    ...(data.sessionMinutes ? { sessionMinutes: data.sessionMinutes } : {}),
    settings: pickShared(parseSettingsPatch(data.settings)),
    prs,
  };
}

/** What the confirmation says before anything changes. */
export function shareSummary(share: SharedProgram): { sessions: number; weights: number } {
  const { customDays = {}, customExercises = [], ownDays = {} } = share.settings;
  const days = programDays(share.program.split, customDays, customExercises, ownDays);
  return { sessions: days.length, weights: share.prs.length };
}

/**
 * The receiver's profile and settings once the friend's program is taken: same program and goal,
 * the friend's settings over theirs exercise by exercise, the friend's weights where they have
 * none of their own. Their history, gym and phone settings stay as they are.
 */
export function applyShare(
  current: { profile: UserProfile; settings: AppSettings },
  share: SharedProgram,
): { profile: UserProfile; settings: Partial<AppSettings> } {
  const mine = current.settings;
  const theirs = share.settings;
  const merge = <T>(a: Record<string, T>, b: Record<string, T> | undefined) => ({ ...a, ...b });
  const own = new Map(mine.customExercises.map((e) => [e.name, e]));
  for (const e of theirs.customExercises ?? []) own.set(e.name, e);

  const settings: Partial<AppSettings> = {
    customDays: merge(mine.customDays, theirs.customDays),
    ownDays: merge(mine.ownDays, theirs.ownDays),
    supersets: merge(mine.supersets, theirs.supersets),
    ruleOverrides: merge(mine.ruleOverrides, theirs.ruleOverrides),
    restOverrides: merge(mine.restOverrides, theirs.restOverrides),
    increments: merge(mine.increments, theirs.increments),
    exerciseNotes: merge(mine.exerciseNotes, theirs.exerciseNotes),
    exerciseNicknames: merge(mine.exerciseNicknames, theirs.exerciseNicknames),
    plateLoaded: merge(mine.plateLoaded, theirs.plateLoaded),
    manualProgression: merge(mine.manualProgression, theirs.manualProgression),
    warmupOverrides: merge(mine.warmupOverrides, theirs.warmupOverrides),
    customExercises: [...own.values()].slice(0, SETTINGS_LIMITS.customExercises),
    ...(theirs.warmups !== undefined ? { warmups: theirs.warmups } : {}),
    ...(theirs.programName !== undefined ? { programName: theirs.programName } : {}),
  };

  const known = new Set(current.profile.prs.map((p) => p.exercise));
  const prs = [...current.profile.prs, ...share.prs.filter((p) => !known.has(p.exercise))].slice(0, 500);
  return {
    profile: {
      ...current.profile,
      goal: share.goal,
      program: share.program,
      ...(share.sessionMinutes ? { sessionMinutes: share.sessionMinutes } : {}),
      prs,
    },
    settings,
  };
}
