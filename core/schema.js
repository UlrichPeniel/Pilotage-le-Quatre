// Description unique des données : sert à valider côté serveur ET à construire les formulaires.
// Types : text area num money date time sel bool ref refs tags file files json
import { COLORS, SIZES } from './designs.js';
const f = (l, t = 'text', x = {}) => ({ l, t, ...x });
const sel = (l, o, x) => f(l, 'sel', { o, ...x });
const ref = (l, r, x) => f(l, 'ref', { r, ...x });

export const ROLES = {
  direction: 'Direction',
  equipe: 'Équipe',
  prestataire: 'Prestataire',
  client_lecture: 'Client en consultation',
  client_approbateur: 'Client approbateur',
};
export const isClient = (u) => u.role.startsWith('client_');
export const POLES = ['Stratégie', 'Web et mobile', 'Campagnes', 'Contenus et social', 'Publicité digitale', 'Graphisme', 'Photo et vidéo', "Conseil d'activité", 'Agence'];
export const CHANNELS = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'X', 'YouTube', 'Site web'];
export const FORMATS = ['Image', 'Carrousel', 'Story', 'Vidéo', 'Texte', 'Article'];
export const STAGES = { contact: 'Prise de contact', qualification: 'Qualification', proposition: 'Proposition', negociation: 'Négociation', gagnee: 'Gagnée', perdue: 'Perdue' };
export const TASK = { a_faire: 'À faire', en_cours: 'En cours', en_attente: 'En attente', terminee: 'Terminée' };
export const CONTENT = { brouillon: 'Brouillon', en_validation: 'En validation', a_corriger: 'À corriger', approuve: 'Approuvé', programme: 'Programmé', en_envoi: 'Envoi en cours', publie: 'Publié', echec: 'En échec' };
export const NATURES = { honoraires: 'Honoraires', media: 'Budget publicitaire', production: 'Production et impression' };
export const KINDS = { fixe: 'Charge fixe', variable: 'Charge variable', directe: 'Dépense directe de mission', impot: 'Impôts et taxes' };
export const DOCTYPES = ['Charte graphique', 'Logo', 'Brief', 'Fichier source', 'Livrable', 'Compte rendu', 'Contrat', 'Bon de commande', 'Autorisation', "Droits d'utilisation", 'Pièce administrative', 'Procédure', 'Portfolio', 'Support de présentation', 'Positionnement', 'Autre'];
export const LEGAL = ['Contrat', 'Bon de commande', 'Autorisation', "Droits d'utilisation", 'Pièce administrative'];
export const LAUNCH = ['Positionnement et identité', 'Offres et tarifs', 'Création et finances', 'Organisation et production', 'Site et portfolio', 'Prospection', 'Plan de lancement'];
export const FAMILIES = ['Stratégie et formation', 'Développement web et mobile', 'Campagnes et achat d’espace', 'Contenus et réseaux sociaux', 'Publicité digitale', 'Graphisme et supports imprimés', 'Production photo et vidéo', 'Conseil en développement d’activité'];
export const STEPS = ['Démarrer la mission', 'Recueillir le brief', 'Rédiger la stratégie', 'Planifier les contenus', 'Produire et valider', 'Publier et mesurer'];

const dossier = { clientId: ref('Client', 'clients'), brandId: ref('Marque', 'brands'), missionId: ref('Mission', 'missions') };

export const S = {
  users: { n: 'Utilisateur', f: {
    name: f('Nom', 'text', { req: 1 }), email: f('E-mail', 'text', { req: 1 }), role: sel('Rôle', ROLES, { req: 1 }), pole: sel('Pôle', POLES),
    brandIds: f('Marques autorisées (clients)', 'refs', { r: 'brands' }), perms: f('Accès supplémentaires (équipe)', 'tags', { o: { crm: 'CRM et devis', finance: 'Finances' } }),
    weeklyHours: f('Heures disponibles par semaine', 'num'), active: f('Compte actif', 'bool') } },
  clients: { n: 'Client', f: {
    name: f('Raison sociale', 'text', { req: 1 }), type: sel('Statut', { prospect: 'Prospect', client: 'Client', ancien: 'Ancien client' }, { req: 1 }), sector: f('Secteur'),
    email: f('E-mail de facturation'), phone: f('Téléphone'), whatsapp: f('Numéro WhatsApp (format international)'), address: f('Adresse', 'area'), taxId: f('N° de compte contribuable (NCC)'),
    source: f('Origine du contact'), reminderChannel: sel('Canal des relances', { email: 'E-mail', whatsapp: 'WhatsApp', les_deux: 'Les deux', aucun: 'Aucune relance automatique' }),
    remindersPaused: f('Suspendre les relances', 'bool'), reminderDelays: f('Cadence propre (jours de retard, ex. 3, 10, 20)'), whatsappConsent: f('A accepté d’être contacté sur WhatsApp', 'bool'),
    showBilling: f('Montrer devis et factures dans l’espace client', 'bool'), notes: f('Notes internes', 'area') } },
  contacts: { n: 'Contact', f: { clientId: ref('Client', 'clients', { req: 1 }), name: f('Nom', 'text', { req: 1 }), job: f('Fonction'), email: f('E-mail'), phone: f('Téléphone') } },
  brands: { n: 'Marque', f: { clientId: ref('Client', 'clients', { req: 1 }), name: f('Nom', 'text', { req: 1 }), tone: f('Ton de la marque', 'area'), guidelines: f('Résumé de la charte', 'area'), audience: f('Audiences', 'area'), color1: f('Couleur principale (#hex)'), color2: f('Couleur secondaire (#hex)'), color3: f('Couleur d’accent (#hex)'), logoFileId: f('Logo', 'file'), logoLightId: f('Logo pour fond foncé', 'file'),
    fontTitleId: f('Police des titres', 'file'), fontTextId: f('Police des textes', 'file'), style: f('Style visuel', 'area'), avoid: f('À éviter', 'area'), refIds: f('Images de référence', 'files') } },
  designs: { n: 'Modèle de visuel', f: { name: f('Nom', 'text', { req: 1 }), brandId: ref('Marque', 'brands'), size: sel('Format', Object.fromEntries(Object.entries(SIZES).map(([k, x]) => [k, x.l])), { req: 1 }), bg: sel('Fond', COLORS), overlayId: f('Calque transparent (PNG)', 'file'), zones: f('Zones', 'json') } },
  offers: { n: 'Offre', f: {
    name: f('Nom', 'text', { req: 1 }), family: sel('Famille', FAMILIES, { req: 1 }), pole: sel('Pôle', POLES), scope: f('Périmètre', 'area'), deliverables: f('Livrables', 'area'), tools: f('Outils habituels'),
    billing: sel('Mode de facturation', ['Forfait', 'Mensuel', 'Jour', 'Heure', 'Commission']), price: f('Tarif HT', 'money'), active: f('Proposée à la vente', 'bool'),
    tasks: f('Tâches du modèle', 'json'), checklist: f('Liste de contrôle', 'json') } },
  opportunities: { n: 'Opportunité', f: {
    title: f('Intitulé', 'text', { req: 1 }), clientId: ref('Prospect ou client', 'clients', { req: 1 }), brandId: ref('Marque', 'brands'), stage: sel('Étape', STAGES, { req: 1 }), source: f('Source'),
    amount: f('Montant estimé HT', 'money'), offerIds: f('Offres', 'refs', { r: 'offers' }), nextAction: f('Prochaine action'), nextDate: f('Date de relance', 'date'), ownerId: ref('Responsable', 'users'), lostReason: f('Motif de perte'), notes: f('Notes', 'area') } },
  missions: { n: 'Mission', f: {
    name: f('Nom', 'text', { req: 1 }), clientId: ref('Client', 'clients'), brandId: ref('Marque', 'brands'), offerIds: f('Offres', 'refs', { r: 'offers' }), pole: sel('Pôle', POLES),
    status: sel('Statut', { preparation: 'En préparation', en_cours: 'En cours', en_pause: 'En pause', terminee: 'Terminée' }, { req: 1 }), start: f('Début', 'date'), end: f('Fin', 'date'),
    managerId: ref('Responsable', 'users'), memberIds: f('Équipe et prestataires', 'refs', { r: 'users' }), validation: sel('Validation des contenus', { client: 'Par le client', interne: 'En interne' }, { req: 1 }), reportRule: sel('Dépôt des rapports', { validation: 'Après validation interne', auto: 'Automatique dans l’espace client' }),
    price: f('Montant vendu HT', 'money'), budgetHours: f('Budget d’heures', 'num'), budgetExpenses: f('Budget de dépenses', 'money'), marginThreshold: f('Alerte si marge sous (%)', 'num'), remainingHours: f('Reste à faire en heures (vide : calculé)', 'num'),
    brief: f('Brief', 'json'), steps: f('Étapes', 'json') } },
  tasks: { n: 'Tâche', f: {
    title: f('Tâche', 'text', { req: 1 }), missionId: ref('Mission', 'missions', { req: 1 }), priority: sel('Priorité', { haute: 'Haute', normale: 'Normale', basse: 'Basse' }, { req: 1 }), due: f('Échéance', 'date'), assigneeId: ref('Responsable', 'users'),
    status: sel('Statut', TASK, { req: 1 }), hours: f('Heures estimées', 'num'), section: sel('Rubrique (lancement)', LAUNCH), notes: f('Détails', 'area') } },
  times: { n: 'Temps', f: { userId: ref('Personne', 'users', { req: 1 }), missionId: ref('Mission', 'missions', { req: 1 }), taskId: ref('Tâche', 'tasks'), date: f('Date', 'date', { req: 1 }), hours: f('Heures', 'num', { req: 1 }), kind: sel('Type', { client: 'Temps client', interne: 'Temps interne' }, { req: 1 }), note: f('Note') } },
  events: { n: 'Événement', f: { title: f('Titre', 'text', { req: 1 }), type: sel('Type', { reunion: 'Réunion', jalon: 'Jalon', decision: 'Décision à prendre' }, { req: 1 }), date: f('Date', 'date', { req: 1 }), time: f('Heure', 'time'), missionId: ref('Mission', 'missions'), ownerId: ref('Responsable', 'users'), notes: f('Compte rendu', 'area'), decisions: f('Décisions', 'area'), done: f('Terminé', 'bool'), shared: f('Visible par le client', 'bool') } },
  checklists: { n: 'Liste de contrôle', f: { name: f('Nom', 'text', { req: 1 }), missionId: ref('Mission', 'missions'), family: sel('Prestation', FAMILIES), items: f('Points', 'json') } },
  quotes: { n: 'Devis', f: { clientId: ref('Client', 'clients', { req: 1 }), brandId: ref('Marque', 'brands'), opportunityId: ref('Opportunité', 'opportunities'), title: f('Objet', 'text', { req: 1 }), date: f('Date', 'date', { req: 1 }), validUntil: f('Valable jusqu’au', 'date'), taxRate: f('TVA (%)', 'num'), lines: f('Lignes', 'json'), terms: f('Conditions', 'area') } },
  invoices: { n: 'Facture', f: { clientId: ref('Client', 'clients', { req: 1 }), brandId: ref('Marque', 'brands'), missionId: ref('Mission', 'missions'), title: f('Objet', 'text', { req: 1 }), date: f('Date de facture', 'date', { req: 1 }), due: f('Échéance', 'date', { req: 1 }), taxRate: f('TVA (%)', 'num'), lines: f('Lignes', 'json'), terms: f('Mentions', 'area'), fne: f('Référence de certification FNE'), fneFileId: f('Facture certifiée (PDF)', 'file') } },
  payments: { n: 'Paiement', f: { invoiceId: ref('Facture', 'invoices'), expenseId: ref('Dépense', 'expenses'), date: f('Date', 'date', { req: 1 }), amount: f('Montant', 'money', { req: 1 }), method: sel('Moyen', ['Virement', 'Wave', 'Orange Money', 'MTN MoMo', 'Moov Money', 'Chèque', 'Espèces', 'Carte']), reference: f('Référence bancaire'), reconciled: f('Rapproché du relevé', 'bool'), fileId: f('Justificatif', 'file') } },
  expenses: { n: 'Dépense', f: {
    label: f('Libellé', 'text', { req: 1 }), date: f('Date de la charge', 'date', { req: 1 }), amount: f('Montant HT', 'money', { req: 1 }), tax: f('TVA', 'money'), supplier: f('Fournisseur'), kind: sel('Nature de charge', KINDS, { req: 1 }), category: f('Catégorie comptable'),
    nature: sel('Type d’achat', { general: 'Fonctionnement', media: 'Budget publicitaire', production: 'Production ou impression' }), missionId: ref('Mission (dépense directe)', 'missions'), due: f('À payer avant le', 'date'), status: sel('État', { estimee: 'Estimée', a_valider: 'À valider', validee: 'Validée' }, { req: 1 }),
    recurring: sel('Récurrence', { aucune: 'Ponctuelle', mensuel: 'Tous les mois', trimestriel: 'Tous les trimestres', annuel: 'Tous les ans' }), section: sel('Rubrique (lancement)', LAUNCH), fileId: f('Justificatif', 'file') } },
  objectives: { n: 'Objectif', f: { title: f('Objectif', 'text', { req: 1 }), year: f('Année', 'num', { req: 1 }), quarter: sel('Trimestre', { 1: 'T1', 2: 'T2', 3: 'T3', 4: 'T4' }, { req: 1 }), source: sel('Indicateur', { manuel: 'Saisie manuelle', ca: 'Chiffre d’affaires facturé HT', encaissements: 'Encaissements', opportunites: 'Opportunités gagnées', missions: 'Missions démarrées', taches: 'Tâches terminées' }, { req: 1 }), unit: f('Unité'), start: f('Valeur de départ', 'num'), target: f('Cible', 'num', { req: 1 }), value: f('Valeur atteinte (si manuelle)', 'num'), due: f('Échéance', 'date'), ownerId: ref('Responsable', 'users'), weight: f('Pondération (facultative)', 'num'), launch: f('Objectif de lancement', 'bool') } },
  documents: { n: 'Document', f: { name: f('Nom', 'text', { req: 1 }), type: sel('Type', DOCTYPES, { req: 1 }), ...dossier, section: sel('Rubrique (lancement)', LAUNCH), text: f('Texte', 'area'), shared: f('Visible par le client', 'bool'), approval: sel('Validation', { aucune: 'Sans validation', demandee: 'Demandée', approuve: 'Approuvé', a_corriger: 'À corriger' }), signature: sel('Signature', { sans_objet: 'Sans objet', a_signer: 'À signer', signe: 'Signé' }), expires: f('Échéance du document', 'date') } },
  templates: { n: 'Modèle', f: { name: f('Nom', 'text', { req: 1 }), type: sel('Type', { audit: 'Audit', strategie: 'Stratégie digitale', brief: 'Brief', calendrier: 'Calendrier éditorial', rapport: 'Rapport', procedure: 'Procédure' }, { req: 1 }), sections: f('Rubriques', 'json'), fileId: f('Fichier joint', 'file') } },
  strategies: { n: 'Stratégie', f: { missionId: ref('Mission', 'missions', { req: 1 }), title: f('Titre', 'text', { req: 1 }), sections: f('Rubriques', 'json') } },
  highlights: { n: 'Temps fort', f: { title: f('Temps fort', 'text', { req: 1 }), date: f('Date', 'date', { req: 1 }), category: f('Catégorie') } },
  accounts: { n: 'Compte social', f: { brandId: ref('Marque', 'brands', { req: 1 }), channel: sel('Réseau', CHANNELS, { req: 1 }), handle: f('Nom du compte', 'text', { req: 1 }), mode: sel('Publication', { manuel: 'Manuelle, avec rappel à l’heure prévue', api: 'Automatique par connexion' }, { req: 1 }), externalId: f('Identifiant de page ou de compte'), token: f('Jeton d’accès', 'text', { secret: 1 }), formats: f('Formats autorisés (vide : tous)', 'tags', { o: Object.fromEntries(FORMATS.map((x) => [x, x])) }) } },
  contents: { n: 'Contenu', f: { missionId: ref('Mission', 'missions', { req: 1 }), theme: f('Thème ou brief', 'text', { req: 1 }), channel: sel('Canal', CHANNELS, { req: 1 }), format: sel('Format', FORMATS, { req: 1 }), date: f('Date', 'date'), time: f('Heure', 'time'), caption: f('Légende', 'area'), brief: f('Consignes', 'area'), visualFileId: f('Visuel', 'file'), mediaIds: f('Autres médias', 'files'), options: f('Réglages du réseau', 'json'), compose: f('Composition', 'json'), assigneeId: ref('Responsable', 'users'), accountId: ref('Compte de publication', 'accounts') } },
  campaigns: { n: 'Campagne', f: { name: f('Nom', 'text', { req: 1 }), missionId: ref('Mission', 'missions', { req: 1 }), platform: sel('Régie', ['Meta Ads', 'Google Ads', 'LinkedIn Ads', 'TikTok Ads', 'Affichage', 'Presse', 'Autre'], { req: 1 }), objective: f('Objectif'), start: f('Début', 'date'), end: f('Fin', 'date'), budget: f('Budget prévu', 'money'), spend: f('Dépense réelle', 'money'), resultLabel: f('Résultat mesuré (ex. leads)'), result: f('Résultat obtenu', 'num'), targetResult: f('Résultat visé', 'num'), shared: f('Visible par le client', 'bool') } },
  metrics: { n: 'Statistiques', f: { brandId: ref('Marque', 'brands', { req: 1 }), channel: sel('Canal', CHANNELS, { req: 1 }), period: f('Mois (AAAA-MM)', 'text', { req: 1 }), reach: f('Portée', 'num'), impressions: f('Impressions', 'num'), interactions: f('Interactions', 'num'), clicks: f('Clics', 'num'), spend: f('Dépenses', 'money'), conversions: f('Conversions', 'num'), source: f('Source') } },
  reports: { n: 'Rapport', f: { brandId: ref('Marque', 'brands', { req: 1 }), missionId: ref('Mission', 'missions'), period: f('Mois (AAAA-MM)', 'text', { req: 1 }), comment: f('Commentaire', 'area'), nextActions: f('Prochaines actions', 'area') } },
  messages: { n: 'Message', f: { clientId: ref('Client', 'clients', { req: 1 }), brandId: ref('Marque', 'brands'), missionId: ref('Mission', 'missions'), contentId: ref('Contenu', 'contents'), campaignId: ref('Campagne', 'campaigns'), documentId: ref('Livrable', 'documents'), text: f('Message', 'area', { req: 1 }), fileIds: f('Fichiers', 'files'), internal: f('Note interne', 'bool') } },
  reminders: { n: 'Relance', f: {} }, notifications: { n: 'Notification', f: {} }, audit: { n: 'Journal', f: {} }, files: { n: 'Fichier', f: {} }, settings: { n: 'Paramètres', f: {} },
};
export const COLLS = Object.keys(S);
export const optionLabel = (o, v) => (Array.isArray(o) ? v : o?.[v]) ?? v ?? '';
