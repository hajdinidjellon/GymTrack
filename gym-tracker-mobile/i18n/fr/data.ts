/** Your data: backup, restore, import from another app, spreadsheet export. */
export const data = {
  title: 'Tes données',
  subtitle:
    'Tout reste sur ton téléphone. Ici, tu en gardes une copie, tu partages ton programme ou tu ramènes tes séances d’une autre app.',
  failTitle: 'Ça n’a pas marché',
  failText: 'Le fichier n’a pas pu être ouvert. Réessaie.',

  share: {
    title: 'Avec un pote',
    text: 'Envoie ton programme à un ami (WhatsApp, AirDrop…) : tes séances, tes exercices, tes séries et reps, tes réglages et tes charges. Il en fait ce qu’il veut ensuite.',
    send: 'Partager mon programme',
    receive: 'Ouvrir le programme d’un pote',
    shareTitle: 'Okilo · mon programme',
    noProfile: 'Termine d’abord tes premières questions : il n’y a pas encore de programme à partager.',
    confirmTitle: 'Prendre le programme de {from} ?',
    confirmTitleNoName: 'Prendre ce programme ?',
    confirmText: {
      one: '{count} séance, avec ses exercices et ses réglages. Tes séances déjà faites et ta salle ne changent pas.',
      other:
        '{count} séances, avec leurs exercices et leurs réglages. Tes séances déjà faites et ta salle ne changent pas.',
    },
    confirmWeights: 'Ses charges te servent de départ sur les exercices que tu n’as jamais faits.',
    confirm: 'Prendre ce programme',
    doneTitle: 'C’est ton programme maintenant',
    doneText: 'Ta prochaine séance le suit. Tu peux tout changer dans Profil → Mes séances.',
    notShare: 'Ce fichier n’est pas un programme Okilo.',
    newerVersion: 'Ce programme vient d’une version plus récente de Okilo. Mets l’app à jour, puis réessaie.',
  },

  backup: {
    title: 'Sauvegarde',
    text: 'Un fichier avec tout : séances, programme, réglages. Range-le dans Fichiers ou envoie-le toi par mail.',
    create: 'Créer une sauvegarde',
    restore: 'Restaurer une sauvegarde',
    shareTitle: 'Okilo · sauvegarde',
    confirmTitle: 'Restaurer cette sauvegarde ?',
    confirmText: {
      one: '{count} séance dedans. Ton programme et tes réglages seront remplacés par ceux du fichier. Tes séances actuelles restent.',
      other:
        '{count} séances dedans. Ton programme et tes réglages seront remplacés par ceux du fichier. Tes séances actuelles restent.',
    },
    confirm: 'Restaurer',
    doneTitle: 'Sauvegarde restaurée',
    added: { one: '{count} séance ajoutée à ton historique.', other: '{count} séances ajoutées à ton historique.' },
    rejected: {
      one: '{count} séance illisible a été laissée de côté.',
      other: '{count} séances illisibles ont été laissées de côté.',
    },
    notBackup: 'Ce fichier n’est pas une sauvegarde Okilo.',
    newerVersion: 'Cette sauvegarde vient d’une version plus récente de Okilo. Mets l’app à jour, puis réessaie.',
  },

  import: {
    title: 'Venir de Strong ou Hevy',
    text: 'Dans Strong ou Hevy, exporte tes données en CSV (dans les réglages), puis choisis le fichier ici. La progression repart de tes dernières charges.',
    button: 'Importer un fichier CSV',
    doneTitle: 'Import terminé',
    added: { one: '{count} séance ajoutée depuis {source}.', other: '{count} séances ajoutées depuis {source}.' },
    nothingNew: 'Ces séances sont déjà dans ton historique.',
    recognized: {
      one: '{count} exercice reconnu : la progression le reprend.',
      other: '{count} exercices reconnus : la progression les reprend.',
    },
    unknown: {
      one: '{count} exercice gardé sous son nom, visible dans l’historique.',
      other: '{count} exercices gardés sous leur nom, visibles dans l’historique.',
    },
    skipped: {
      one: '{count} ligne sans reps ni durée ignorée (cardio…).',
      other: '{count} lignes sans reps ni durée ignorées (cardio…).',
    },
    strongKilos: 'Strong n’indique pas l’unité : les poids sont lus en kilos.',
    errorTitle: 'Import impossible',
    empty: 'Ce fichier est vide.',
    unknownFormat: 'Ce fichier ne ressemble pas à un export Strong ou Hevy.',
    noSets: 'Aucune série avec des reps dans ce fichier.',
  },

  csv: {
    title: 'Tableur',
    text: 'Toutes tes séries dans un fichier CSV, pour Excel ou Numbers.',
    button: 'Exporter en CSV',
    shareTitle: 'Okilo · mes séances',
    emptyTitle: 'Rien à exporter',
    emptyText: 'Fais ta première séance : elle apparaîtra dans le fichier.',
  },
};
