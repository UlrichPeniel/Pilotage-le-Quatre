# Centre de pilotage Le Quatre

Logiciel de gestion de l'agence et espace client. Un serveur Node.js, une base SQLite dans un seul dossier, aucune dépendance à un service extérieur pour démarrer.

## Mettre en ligne sur Vercel

1. Dans Vercel, importez le dépôt GitHub `Pilotage-le-Quatre`. Avant de cliquer sur « Deploy », ajoutez la variable `APP_SECRET` : une longue phrase inventée par vous (16 caractères au minimum). Conservez-la : elle chiffre les mots de passe et jetons enregistrés, et sert de code pour la première installation. La changer plus tard rend ces réglages illisibles.
2. Dans l'onglet « Storage » du projet, créez une base Postgres **Neon** (région Frankfurt) puis un espace **Blob** en accès **Private**, et reliez les deux au projet.
3. Dans « Deployments », relancez le dernier déploiement (« Redeploy »).
4. Ouvrez l'adresse du site et créez le compte de direction. Le code d'installation est votre `APP_SECRET`.

À savoir :
- La formule gratuite de Vercel n'autorise qu'un passage automatique par jour. Les posts programmés et les relances partent aussi dès que quelqu'un a le logiciel ouvert. Pour un envoi à la minute, même quand personne n'est connecté, il faut la formule Pro et remplacer `0 6 * * *` par `* * * * *` dans `vercel.json`.
- Domaine personnel : ajoutez-le dans Vercel, puis créez la variable `BASE_URL` avec l'adresse complète.
- Données fictives pour essayer : variable `DEMO_DATA` à `1` avant la première ouverture (mot de passe « demonstration »). Ne l'utilisez pas sur l'adresse définitive.

## Essayer sur un ordinateur

Il faut Node.js 22.13 ou plus récent.

```
npm ci
npm run build
npm start
```

Ouvrez http://localhost:3000. La fenêtre du serveur affiche un code d'installation : il sert à créer le premier compte de direction.

Pour partir de données fictives dans un dossier séparé (macOS et Linux) :

```
DEMO_DATA=1 DATA_DIR=./data-demo npm start
```

Connexion : `direction@exemple.test`, mot de passe `demonstration`. N'utilisez jamais ce mode en ligne.

## Mettre en ligne

Il faut un serveur (VPS) avec Docker et un nom de domaine pointant dessus, par exemple `pilotage.votre-domaine.ci`.

1. Copiez ce dossier sur le serveur.
2. Créez un fichier `.env` contenant `DOMAINE=pilotage.votre-domaine.ci`.
3. Lancez `docker compose up -d --build`. Le certificat HTTPS est obtenu automatiquement.
4. Lisez le code d'installation avec `docker compose logs pilotage`, puis ouvrez le site et créez votre compte.

Le serveur doit rester allumé : relances, publications programmées et réception des e-mails partent de lui.

| Variable | Rôle |
|---|---|
| `BASE_URL` | Adresse publique exacte, en https |
| `DATA_DIR` | Dossier des données (`./data` par défaut) |
| `PORT` | Port d'écoute (3000 par défaut) |
| `TRUST_PROXY` | `1` derrière un seul proxy HTTPS, comme dans le fichier fourni |
| `SETUP_CODE` | Code d'installation choisi, sinon tiré au hasard |

## Premiers réglages

Dans **Paramètres** : identité de l'agence (RCCM, NCC, coordonnées de règlement), formats de numéro, TVA, cible annuelle, trésorerie d'ouverture, coût horaire. Fixez les tarifs du catalogue dans **Commercial, Offres**. Créez les utilisateurs dans **Accès** et envoyez à chacun son lien personnel, valable 7 jours.

| Rôle | Accès |
|---|---|
| Direction | Tout |
| Équipe | Missions affectées ; CRM et finances en option |
| Prestataire | Missions affectées, sans montants |
| Client approbateur | Ses marques, validation et dépôt de fichiers |
| Client en consultation | Ses marques, sans validation |

## Connexions (Paramètres, Connexions)

- **E-mails** : serveur SMTP pour les devis, factures et relances ; IMAP pour ranger les réponses des clients dans leur dossier. Utilisez un mot de passe d'application si votre messagerie en propose.
- **WhatsApp Business** : identifiant du numéro et jeton permanent du compte Meta Business. Une relance envoyée par l'agence exige un modèle approuvé par Meta avec quatre variables : client, numéro, montant, échéance. Adresse du webhook : `https://votre-domaine/webhooks/whatsapp`.
- **IA** : clé API Anthropic. Le modèle est appelé seulement quand quelqu'un demande un texte, et chaque appel est facturé sur ce compte.
- **Comptes sociaux** : Facebook, Instagram et LinkedIn publient images et textes automatiquement avec un jeton par compte. Les applications Meta et LinkedIn doivent obtenir leurs autorisations de publication auprès de ces plateformes.

Tant qu'une connexion n'est pas réglée, le reste fonctionne ; l'envoi concerné affiche une erreur claire.

## Sauvegarder et restaurer

Une copie de la base est faite chaque jour dans `backups/` et gardée 30 jours. Elle est sur le même disque : **copiez régulièrement tout le dossier de données ailleurs**, avec `files/` et `secret.key`. Sans `secret.key`, les jetons et mots de passe de connexion enregistrés sont illisibles.

```
docker compose stop pilotage
docker compose cp pilotage:/data ./sauvegarde-$(date +%F)
docker compose start pilotage
```

Pour restaurer : arrêtez le service, remettez le dossier complet à sa place, redémarrez. Pour revenir à une copie quotidienne, remplacez `le-quatre.db` par le fichier choisi et supprimez les fichiers `-wal` et `-shm` voisins.

La direction peut aussi tout exporter depuis **Paramètres, Journal**.

## Limites connues

- **Facture normalisée (FNE)** : le logiciel n'est pas relié à la plateforme de la DGI. La facture se certifie là-bas, puis sa référence et son PDF se rattachent ici. Le PDF du logiciel porte la mention « non certifié FNE » tant que la référence manque.
- TikTok, X, YouTube, les vidéos, les stories et les carrousels se publient à la main, avec un rappel à l'heure prévue.
- Les statistiques et les dépenses publicitaires se saisissent ou s'importent en fichier.
- Les résultats financiers sont des estimations de gestion. Ils ne remplacent pas la comptabilité.
- Un seul serveur à la fois sur un dossier de données.

## Vérifier

`npm test` lance le scénario de recette et les contrôles d'accès.
