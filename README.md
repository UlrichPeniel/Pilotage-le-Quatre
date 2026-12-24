# Centre de pilotage Le Quatre

Logiciel de gestion de l'agence et espace client. Un serveur Node.js, une base SQLite dans un seul dossier, aucune dépendance à un service extérieur pour démarrer.

## Mettre en ligne sur Vercel

1. Dans Vercel, importez le dépôt GitHub `Pilotage-le-Quatre`. Avant de cliquer sur « Deploy », ajoutez la variable `APP_SECRET` : une longue phrase inventée par vous (16 caractères au minimum). Conservez-la : elle chiffre les mots de passe et jetons enregistrés, et sert de code pour la première installation. La changer plus tard rend ces réglages illisibles.
2. Dans l'onglet « Storage » du projet, créez une base Postgres **Neon** (région Frankfurt) puis un espace **Blob** en accès **Private**, et reliez les deux au projet.
3. Dans « Deployments », relancez le dernier déploiement (« Redeploy »).
4. Ouvrez l'adresse du site et créez le compte de direction. Le code d'installation est votre `APP_SECRET`.

À savoir :
- La formule gratuite de Vercel n'autorise qu'un passage automatique par jour. Les posts programmés et les relances partent aussi dès que quelqu'un a le logiciel ouvert. Pour un envoi à la minute, même quand personne n'est connecté, il faut la formule Pro et remplacer `0 6 * * *` par `* * * * *` dans `vercel.json`.
- Si la page annonce « Réglages Vercel à compléter », elle cite ce qui manque. Un élément déjà créé peut ne pas être relié au projet, ou le déploiement dater d’avant : reliez-le dans « Storage » (environnement Production coché), puis « Redeploy ».
- Domaine personnel : ajoutez-le dans Vercel, puis créez la variable `BASE_URL` avec l'adresse complète.
- Mode essai sans base de données : ouvrez `/essai/index.html` sur l'adresse du site. Données fictives, modifications gardées dans le navigateur de chacun, envois et publications simulés. N'y saisissez pas de vraies données.
- Données fictives avec une vraie base : variable `DEMO_DATA` à `1` avant la première ouverture (mot de passe « demonstration »). Ne l'utilisez pas sur l'adresse définitive.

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

## Créer les visuels

1. **Direction artistique** : dossier client, puis la marque. Couleurs, logos (dont une version pour fond foncé), polices, style, choses à éviter et jusqu'à huit images de référence. Elle guide les légendes, les images IA et les visuels.
2. **Modèles** : Documents, Modèles de visuels. Partez d'un modèle fourni ou ajoutez un calque PNG transparent exporté de Photoshop ou Illustrator, puis placez les zones photo, titre, texte et logo.
3. **Composer** : dans un contenu, « Composer ou créer avec l'IA ». L'IA crée la photo sans texte ni logo ; le logiciel pose ensuite le texte exact et le vrai logo. Rien ne part sans la validation habituelle.

## Connexions (Paramètres)

**Messagerie**
- **E-mails** : serveur SMTP pour les devis, factures et relances ; IMAP pour ranger les réponses des clients dans leur dossier. Utilisez un mot de passe d'application si votre messagerie en propose.
- **WhatsApp Business** : identifiant du numéro et jeton permanent du compte Meta Business. Une relance envoyée par l'agence exige un modèle approuvé par Meta avec quatre variables : client, numéro, montant, échéance. Adresse du webhook : `https://votre-domaine/webhooks/whatsapp`.

**IA et Canva**
- **Textes** : clé API Anthropic. Chaque génération est facturée sur ce compte.
- **Images** : clé API Google Gemini avec facturation activée, environ 0,07 $ par image. Google ajoute une marque invisible (SynthID) à chaque image.
- **Canva** : formule Canva payante, intégration créée sur canva.dev, adresse de retour `https://votre-domaine/api/oauth/retour`, puis bouton « Connecter Canva ». Les modèles doivent être publiés comme modèles de marque avec des champs à remplir.

**Applications et comptes sociaux**

| Réseau | Publie seul | Ce qu'il faut |
|---|---|---|
| Facebook | Texte, image, carrousel, vidéo, story | Application Meta validée, identifiant de la page et jeton |
| Instagram | Image, carrousel, vidéo (Reel), story | Compte professionnel, application Meta validée, identifiant et jeton |
| LinkedIn | Texte, image, carrousel d'images, vidéo | Accès « Community Management API », identifiant de la page et jeton |
| TikTok | Vidéo, image, carrousel | Application TikTok ; domaine vérifié chez TikTok pour les images ; avant l'audit de TikTok, les posts restent privés |
| X | Texte, image, 2 à 4 images, vidéo | Application X avec crédits prépayés (environ 0,015 $ par post, 0,20 $ avec un lien) |
| YouTube | Vidéo | Projet Google Cloud avec l'API YouTube Data v3 |

Pour TikTok, X et YouTube : remplissez d'abord l'application dans « Applications », déclarez l'adresse de retour affichée, puis ouvrez le compte dans « Comptes sociaux » et cliquez sur « Connecter ». L'accès se renouvelle ensuite tout seul.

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
- Les envois vers les réseaux, Google et Canva ont été vérifiés contre de faux services. Faites un premier essai réel par compte avant de programmer un client.
- Fichiers : 500 Mo au maximum. Un envoi de vidéo doit tenir en moins de cinq minutes sur Vercel.
- Les statistiques et les dépenses publicitaires se saisissent ou s'importent en fichier.
- Les résultats financiers sont des estimations de gestion. Ils ne remplacent pas la comptabilité.
- Un seul serveur à la fois sur un dossier de données.

## Vérifier

`npm test` lance le scénario de recette et les contrôles d'accès.
