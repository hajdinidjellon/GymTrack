import type { Dictionary } from '@/i18n/fr';

export const data: Dictionary['data'] = {
  title: 'Your data',
  subtitle:
    'Everything stays on your phone. Here you keep a copy, share your program, or bring your sessions over from another app.',
  failTitle: 'That didn’t work',
  failText: 'The file could not be opened. Try again.',

  share: {
    title: 'With a friend',
    text: 'Send your program to a friend (WhatsApp, AirDrop…): your sessions, exercises, sets and reps, settings and weights. They make it their own afterwards.',
    send: 'Share my program',
    receive: 'Open a friend’s program',
    shareTitle: 'Okilo · my program',
    noProfile: 'Answer the first questions first: there is no program to share yet.',
    confirmTitle: 'Take {from}’s program?',
    confirmTitleNoName: 'Take this program?',
    confirmText: {
      one: '{count} session, with its exercises and settings. Your past sessions and your gym stay the same.',
      other: '{count} sessions, with their exercises and settings. Your past sessions and your gym stay the same.',
    },
    confirmWeights: 'Their weights are your start on the exercises you have never done.',
    confirm: 'Take this program',
    doneTitle: 'It’s your program now',
    doneText: 'Your next session follows it. Change anything in Profile → My sessions.',
    notShare: 'This file is not an Okilo program.',
    newerVersion: 'This program comes from a newer version of Okilo. Update the app, then try again.',
  },

  backup: {
    title: 'Backup',
    text: 'One file with everything: sessions, program, settings. Keep it in Files or email it to yourself.',
    create: 'Create a backup',
    restore: 'Restore a backup',
    shareTitle: 'Okilo · backup',
    confirmTitle: 'Restore this backup?',
    confirmText: {
      one: '{count} session inside. Your program and settings will be replaced by the file’s. Your current sessions stay.',
      other:
        '{count} sessions inside. Your program and settings will be replaced by the file’s. Your current sessions stay.',
    },
    confirm: 'Restore',
    doneTitle: 'Backup restored',
    added: { one: '{count} session added to your history.', other: '{count} sessions added to your history.' },
    rejected: { one: '{count} unreadable session was left out.', other: '{count} unreadable sessions were left out.' },
    notBackup: 'This file is not an Okilo backup.',
    newerVersion: 'This backup comes from a newer version of Okilo. Update the app, then try again.',
  },

  import: {
    title: 'Coming from Strong or Hevy',
    text: 'In Strong or Hevy, export your data as CSV (in the settings), then pick the file here. Progression picks up from your last weights.',
    button: 'Import a CSV file',
    doneTitle: 'Import done',
    added: { one: '{count} session added from {source}.', other: '{count} sessions added from {source}.' },
    nothingNew: 'These sessions are already in your history.',
    recognized: {
      one: '{count} exercise recognized: progression picks it up.',
      other: '{count} exercises recognized: progression picks them up.',
    },
    unknown: {
      one: '{count} exercise kept under its own name, in your history.',
      other: '{count} exercises kept under their own name, in your history.',
    },
    skipped: {
      one: '{count} line without reps or time skipped (cardio…).',
      other: '{count} lines without reps or time skipped (cardio…).',
    },
    strongKilos: 'Strong doesn’t say the unit: weights are read as kilos.',
    errorTitle: 'Import failed',
    empty: 'This file is empty.',
    unknownFormat: 'This file doesn’t look like a Strong or Hevy export.',
    noSets: 'No set with reps in this file.',
  },

  csv: {
    title: 'Spreadsheet',
    text: 'Every set in a CSV file, for Excel or Numbers.',
    button: 'Export as CSV',
    shareTitle: 'Okilo · my sessions',
    emptyTitle: 'Nothing to export',
    emptyText: 'Do your first session: it will show up in the file.',
  },
};
