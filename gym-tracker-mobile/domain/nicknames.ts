/**
 * The user's own name for a catalog exercise ("DC lourd" for "Développé couché"). Only the
 * name shown changes: the exercise, its history and its progression stay the same.
 */

import { cleanName } from '@/domain/customProgram';
import { allExercises } from '@/domain/programs';
import { catalogDayName, catalogName, dayName, exerciseName, t } from '@/i18n';
import type { AppSettings } from '@/types';

type Settings = Pick<AppSettings, 'exerciseNicknames' | 'customExercises'>;

/**
 * The nicknames once `typed` is given to `name`. Empty, or the exercise's own name: back to
 * it. Another exercise already shown under that name: the error to show.
 */
export function withNickname(
  settings: Settings,
  name: string,
  typed: string,
): { nicknames: Record<string, string> } | { error: string } {
  const clean = cleanName(typed);
  const { [name]: _old, ...others } = settings.exerciseNicknames;
  if (!clean || clean === name || clean === catalogName(name)) return { nicknames: others };
  const taken = allExercises(settings.customExercises).some(
    (def) =>
      def.name !== name && [def.name, exerciseName(def.name)].some((n) => n.toLowerCase() === clean.toLowerCase()),
  );
  return taken ? { error: t('domain.nicknames.taken') } : { nicknames: { ...others, [name]: clean } };
}

/**
 * The same for a program day ("Push" → "Push lourd"). `others`: the other days the user can
 * pick, by stored name; one of them already shown under that name is the error to show.
 */
export function withDayNickname(
  nicknames: Record<string, string>,
  name: string,
  typed: string,
  others: readonly string[],
): { nicknames: Record<string, string> } | { error: string } {
  const clean = cleanName(typed);
  const { [name]: _old, ...rest } = nicknames;
  const same = (n: string) => n.toLowerCase() === clean.toLowerCase();
  if (!clean || same(name) || same(catalogDayName(name))) return { nicknames: rest };
  const taken = others.some((other) => other !== name && [other, dayName(other)].some(same));
  return taken ? { error: t('domain.nicknames.dayTaken') } : { nicknames: { ...rest, [name]: clean } };
}
