# The text about privacy (draft)

**Draft for review. The account test build shows the two player sections with public settings from `frontend/.env` ([example](../frontend/.env.example)).** Before [accounts open](opening-accounts.md), on preprod too, someone who knows the rules on personal data has to check both languages, and the owner has to approve them. Use only test data until the remaining details have been checked.

It says only what [the server](../backend/README.md#a-players-own-data) does now. Whoever changes what the server keeps also changes this text, in the same pull request.

- [What only the owner can fill in](#what-only-the-owner-can-fill-in)
- [English](#english)
- [Français](#français)
- [Notes for the person who checks it](#notes-for-the-person-who-checks-it)

## What only the owner can fill in

Each gap has the same name in both languages. The game publishes these values when it is built, so use a public contact address. Keep the actual settings out of Git.

| Gap | What belongs there |
| --- | --- |
| **[DOMAIN]** | The public game domain |
| **[WHO]** | Who runs the game. The person who checks the text can say whether that has to be your full name. |
| **[CONTACT]** | A public email address for questions about data |
| **[AGE]** | Age sentence. The owner chose no minimum age (0), pending review |
| **[HOST]** | The name of the hosting company |
| **[HOST ADDRESS]** | The hosting company’s postal address |
| **[COUNTRY]**, **[BACKUP COUNTRY]** | Where the host stores active data and backups, respectively |
| **[VISIT LOGS]**, **[EMAIL LOGS]**, **[BACKUPS]** | How long the host keeps each of them, such as "30 days". [The message to the host](opening-accounts.md#2-ask-the-host) asks for this. |
| **[RETURNED EMAILS]** | How soon you delete emails that come back to the mailbox, such as "30 days" |
| **[CONTACT EMAILS]** | How soon you delete what people write to you, such as "one year" |
| **[AUTHORITY]** | The data protection authority of your country. In France, it's the CNIL. |
| **[DATE]** | The day on which you approved the text |

## English

### Your data in Darwin's Drones

**[WHO]** runs Darwin's Drones at **[DOMAIN]**. If you have a question about your data, write to **[CONTACT]**.

#### If you play without an account

When accounts are enabled, the game checks for an existing session on entry. Even as a guest you receive the cookie described below. The server keeps a session record and counts requests using a scrambled network address.

Your bot, its training and your settings stay in your browser. So does the profile with your nickname, if you save one. We never get any of it, but anyone who uses the same browser can see it. To delete it, clear this site's data in your browser.

#### If you have an account

You need an email address and a password for an account. You can also play without one. We keep only what the account needs:

| What we keep | Why | How long |
| --- | --- | --- |
| Your email address | To sign you in, and to write to you about your account | Until you delete your account |
| Your optional private nickname | To identify your profile | Until you change or remove it or delete the account |
| Up to five private bots, with names, outfits, training settings, history and the full brains of all their pilots | To continue training on another device | Until replaced, or until you delete the bot or account |
| Parts of a save still arriving | To check the whole save before replacing the previous one | Until committed, replaced, deleted with the account, or cleaned up after an hour |
| Your password, scrambled so that nobody can read it, not even us | To check that it's you | Until you delete your account |
| A random number for your account, when it began, whether you play or manage the game, and when that last changed | To run the account | Until you delete your account |
| A sign-up that isn't confirmed yet: the email address, the scrambled password and the time | So that the link in our email works | At most 25 hours |
| An email that hasn't left yet: your address, the language and what it's about | To send it | Usually a minute, at most 25 hours |
| A note that you opened a page for accounts, and whether you're signed in. If you are, it also holds your account's number, times and role. | So that you don't have to type your password on every page, and to protect you as the cookie below does | Up to 14 hours after your last visit, or up to 30 days and 14 hours after a remembered sign-in |
| Counts of attempts, such as wrong passwords. Your email address, your account and your network address are scrambled in them. | So that nobody can guess passwords or flood a mailbox | At most 50 hours after the last attempt |

These times are for our server. Our host's backups can hold the same data for longer, as described below.

We keep the counts to protect the game and its players, and the rest because you asked us for an account, or opened a page for one.

**One cookie.** You get it when you open the game with test accounts enabled, even before you sign in. It keeps you signed in, and helps us refuse what another site sends in your name. With Remember me checked, it lasts up to 30 days from sign-in. Clear the box on a shared device. Otherwise it expires after 12 hours without use and most browsers delete it when you close them. The game has no ads, no visitor statistics and nothing from other companies.

**Our emails.** We only write to you about your account: to confirm your address, to tell you that you already have an account, to let you choose a new password, or to say that your password has changed.

**When you write to us.** We keep your message and your address to answer you. We delete both within **[CONTACT EMAILS]** of your last message.

**Did you get an email from us without signing up?** Someone typed your address, perhaps by mistake. You can ignore the email. Our server deletes your address at most 25 hours later. Only the counts of attempts, where it's scrambled, stay longer: at most 50 hours after the last attempt. Our host can hold your address for longer, in its backups and in its notes about emails, as described below.

#### Who else gets your data

- **Our host, [HOST] ([HOST ADDRESS]),** stores the data and sends our emails, in **[COUNTRY]**. As with any website, it can note each visit to the game, with the network address (IP address) of your device, and keeps these notes for **[VISIT LOGS]**. That also happens if you play without an account. It can note the address of each email that leaves, and keeps those notes for **[EMAIL LOGS]**.
- **Our host's backups** in **[BACKUP COUNTRY]** can hold everything that we keep, emails to us included, for up to **[BACKUPS]** longer. That's also true if you never confirmed a sign-up.
- **An email that can't be delivered** comes back to our mailbox. We delete it within **[RETURNED EMAILS]**.
- **Nobody else.** We don't sell or share your data.

#### What you can do

On your account page, you can do this at any time. The game asks for your password again each time.

- **Read what we keep about your account.** You get a file including your saved bots and all their brains. It leaves out your scrambled password, the note about your sign-in and the counts of attempts.
- **Change your password.**
- **Delete your account.** This works at once and can't be undone. Your private garage and nickname are deleted too. Your local guest bot and guest profile stay.

After that, the scrambled counts, the note about a sign-in in another browser, our host's notes, your emails to us and emails that came back to us go within the times given above. Our host's backups can still hold your data for up to **[BACKUPS]**. If we ever have to go back to a backup, your account could come back with it, with the password that it had then. We would then say so on this site, so that you can delete it again.

You can't change your email address yet. To use another one, delete your account and sign up again.

For anything else, write to **[CONTACT]**. For example, you can ask us to correct your data, or tell us that you disagree with how we use it. You can also complain to **[AUTHORITY]**.

#### Your age

**[AGE]** You can also play without an account.

#### What can change

The monthly challenge isn't open yet. To enter it, a player would have to give us more data, such as official flights and a name that others can see. Your garage stays private. This text will list that data before anyone can enter.

Last changed on **[DATE]**.

## Français

### Vos données dans Darwin's Drones

**[WHO]** gère Darwin's Drones sur **[DOMAIN]**. Si vous avez une question sur vos données, écrivez à **[CONTACT]**.

#### Si vous jouez sans compte

Lorsque les comptes sont activés, le jeu vérifie votre connexion au démarrage. Même en invité, vous recevez le cookie décrit ci-dessous. Le serveur conserve une note de session et compte les demandes à l’aide de votre adresse réseau brouillée.

Votre bot, son entraînement et vos réglages restent dans votre navigateur. Le profil avec votre pseudo aussi, si vous l'enregistrez. Nous ne recevons rien de tout cela, mais toute personne qui utilise le même navigateur peut le voir. Pour tout supprimer, effacez les données de ce site dans votre navigateur.

#### Si vous avez un compte

Pour créer un compte, il faut une adresse e-mail et un mot de passe. Vous pouvez aussi jouer sans compte. Nous gardons seulement ce dont le compte a besoin :

| Ce que nous gardons | Pourquoi | Combien de temps |
| --- | --- | --- |
| Votre adresse e-mail | Pour vous connecter et pour vous écrire au sujet de votre compte | Jusqu'à la suppression de votre compte |
| Votre pseudo privé, si vous en choisissez un | Pour reconnaître votre profil | Jusqu’à sa modification ou sa suppression, ou celle du compte |
| Jusqu’à cinq bots privés, avec leurs noms, styles, réglages, historique et cerveaux complets de tous leurs pilotes | Pour poursuivre l’entraînement sur un autre appareil | Jusqu’au remplacement de la sauvegarde ou à la suppression du bot ou du compte |
| Les parties d’une sauvegarde en cours d’envoi | Pour vérifier la sauvegarde complète avant de remplacer la précédente | Jusqu’à la validation, au remplacement, à la suppression du compte ou au nettoyage après une heure |
| Votre mot de passe, brouillé pour que personne ne puisse le lire, pas même nous | Pour vérifier que c'est bien vous | Jusqu'à la suppression de votre compte |
| Un numéro aléatoire pour votre compte, la date et l'heure de sa création, si vous jouez ou gérez le jeu, et quand cela a changé pour la dernière fois | Pour faire fonctionner le compte | Jusqu'à la suppression de votre compte |
| Une inscription qui n'est pas encore confirmée : l'adresse e-mail, le mot de passe brouillé et l'heure | Pour que le lien dans notre e-mail fonctionne | Au plus 25 heures |
| Un e-mail qui n'est pas encore parti : votre adresse, la langue et son sujet | Pour l'envoyer | En général une minute, au plus 25 heures |
| Une note qui indique que vous avez ouvert une page de compte, et si votre connexion est ouverte. Dans ce cas, elle contient aussi le numéro, les dates et le rôle de votre compte. | Pour ne pas vous demander votre mot de passe à chaque page, et pour vous protéger comme le cookie ci-dessous | Au plus 14 heures après votre dernière visite, ou 30 jours et 14 heures après une connexion mémorisée |
| Le nombre de tentatives, par exemple avec un mauvais mot de passe. Votre adresse e-mail, votre compte et votre adresse réseau y sont brouillés. | Pour que personne ne puisse deviner un mot de passe ni inonder une boîte de réception | Au plus 50 heures après la dernière tentative |

Ces délais valent pour notre serveur. Les sauvegardes de notre hébergeur peuvent contenir les mêmes données plus longtemps, comme indiqué ci-dessous.

Nous gardons le nombre de tentatives pour protéger le jeu et ses joueurs, et le reste parce que vous nous avez demandé un compte, ou ouvert une page de compte.

**Un seul cookie.** Vous le recevez en ouvrant le jeu avec les comptes de test activés, même avant de vous connecter. Il garde votre connexion ouverte et nous aide à refuser ce qu'un autre site enverrait en votre nom. Si vous mémorisez votre connexion, il reste valable pendant 30 jours au maximum. Décochez cette option sur un appareil partagé. Sinon, il expire après 12 heures sans activité et la plupart des navigateurs le suppriment à la fermeture. Le jeu ne contient ni publicité, ni statistiques de visite, ni rien qui vienne d'autres entreprises.

**Nos e-mails.** Nous vous écrivons uniquement au sujet de votre compte : pour confirmer votre adresse, pour vous dire que vous avez déjà un compte, pour vous laisser choisir un nouveau mot de passe, ou pour vous dire que votre mot de passe a changé.

**Quand vous nous écrivez.** Nous gardons votre message et votre adresse pour vous répondre. Nous supprimons les deux dans ce délai après votre dernier message : **[CONTACT EMAILS]**.

**Vous avez reçu un e-mail de notre part sans avoir demandé de compte ?** Quelqu'un a saisi votre adresse, peut-être par erreur. Vous pouvez ignorer cet e-mail. Notre serveur supprime votre adresse au plus tard 25 heures après. Seul le décompte des tentatives, où elle est brouillée, reste plus longtemps : au plus 50 heures après la dernière tentative. Notre hébergeur peut garder votre adresse plus longtemps, dans ses sauvegardes et dans ses notes sur les e-mails, comme indiqué ci-dessous.

#### Qui d'autre reçoit vos données

- **Notre hébergeur, [HOST] ([HOST ADDRESS]),** stocke les données et envoie nos e-mails, dans ce pays : **[COUNTRY]**. Comme pour tout site web, il peut noter chaque visite du jeu, avec l'adresse réseau (adresse IP) de votre appareil, et garde ces notes pendant **[VISIT LOGS]**. C'est aussi le cas si vous jouez sans compte. Il peut noter l'adresse de chaque e-mail envoyé, et garde ces notes-là pendant **[EMAIL LOGS]**.
- **Les sauvegardes de notre hébergeur** en **[BACKUP COUNTRY]** peuvent contenir tout ce que nous gardons, y compris les e-mails que vous nous avez envoyés, jusqu'à **[BACKUPS]** de plus. C'est aussi le cas si vous n'avez jamais confirmé d'inscription.
- **Un e-mail qui ne peut pas être distribué** revient dans notre boîte. Nous le supprimons dans ce délai : **[RETURNED EMAILS]**.
- **Personne d'autre.** Nous ne vendons pas vos données et ne les partageons pas.

#### Ce que vous pouvez faire

Sur la page de votre compte, vous pouvez à tout moment faire ce qui suit. Le jeu vous redemande chaque fois votre mot de passe.

- **Lire ce que nous gardons sur votre compte.** Le fichier contient aussi vos bots enregistrés et tous leurs cerveaux. Il ne contient ni votre mot de passe brouillé, ni la note sur votre connexion, ni le nombre de tentatives.
- **Changer votre mot de passe.**
- **Supprimer votre compte.** C'est immédiat et définitif. Votre garage privé et votre pseudo sont aussi supprimés. Votre bot et votre profil invités restent dans le navigateur.

Ensuite, le nombre de tentatives, la note sur une connexion dans un autre navigateur, les notes de notre hébergeur, les e-mails que vous nous avez envoyés et ceux qui nous sont revenus disparaissent dans les délais indiqués ci-dessus. Les sauvegardes de notre hébergeur peuvent encore contenir vos données pendant **[BACKUPS]** au plus. Si nous devons un jour revenir à une sauvegarde, votre compte pourrait revenir avec elle, avec son mot de passe de l'époque. Nous le dirions alors sur ce site, pour que vous puissiez le supprimer de nouveau.

Vous ne pouvez pas encore changer d'adresse e-mail. Pour en utiliser une autre, supprimez votre compte et inscrivez-vous de nouveau.

Pour toute autre demande, écrivez à **[CONTACT]**. Par exemple, vous pouvez nous demander de corriger vos données, ou nous dire que vous n'êtes pas d'accord avec leur utilisation. Vous pouvez aussi déposer une réclamation auprès de cette autorité : **[AUTHORITY]**.

#### Votre âge

**[AGE]** Vous pouvez aussi jouer sans compte.

#### Ce qui peut changer

Le défi mensuel n'est pas encore ouvert. Pour y participer, il faudrait nous donner d'autres données, comme les vols officiels et un nom que les autres peuvent voir. Votre garage reste privé. Ce texte indiquera ces données avant que quiconque puisse participer.

Dernière modification : **[DATE]**.

## Notes for the person who checks it

These notes assume French rules, because the host is a French company. The owner should tell you where they live.

### Questions that need an answer

1. **What allows us to keep the data?** Proposed: the contract for the account, and for the counts and the host's notes, our legitimate interest in keeping the game safe. The text says this in plain words. Does it have to name the legal terms?
2. **From what age?** In France, someone of 15 can agree alone to some uses of their data online. A sign-up is different, because the CNIL sees it as a contract, and minors normally can't make one. But [the CNIL also says](https://cnil.fr/fr/recommandation-1-encadrer-la-capacite-dagir-des-mineurs-en-ligne) that they could be considered able to sign up alone, for example to a site with online games. That depends on how mature they are, and holds in any case from 15, but only if all of this is true:

   - The service suits the minors who use it.
   - It strictly follows the rules on personal data.
   - It tells them clearly, in a way that suits them, how it uses their data and what rights they have.
   - Parents have a way to ask for their child's account to be deleted, if they think it's necessary.

   The courts have the last word. On 31 December 2026, the page also said that it was being updated. **Our text doesn't mention parents yet.** Does this game meet the four conditions, which age should the text name, and what should it tell parents? The server doesn't ask for an age.
3. **May a deletion be at once?** [A French law](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000051741279) makes telecom companies keep some data after an account is closed: what identifies a person for five years, and other sign-up data for one. [A court decision of 2023](https://www.conseil-etat.fr/fr/arianeweb/CE/decision/2023-06-30/459724) quotes it, and names a decree with similar duties for whoever hosts other people's content. Which period would cover an email address? Does any of this cover this site, now or once others can see players' bots and names? If it does, both this text and the deletion have to change.
4. **What about accounts that nobody uses?** The server keeps them for good, and doesn't note the last visit. If they have to go after some years, the server has to change first.
5. **Does the site need a notice that says who publishes it?** It has none today. A private person may be able to name only the host.
6. **Is the host's contract on personal data enough?** The message to the host asks where to find it.
7. **Does the export have to hold more?** It leaves out the scrambled password, the note about the sign-in and the counts, and the text says so. Whoever wants to know more can write to the contact address. The owner answers those who can't sign in, but doesn't see the brains of their bots. Only the download has them.
8. **What does the text have to say once the monthly challenge opens?** The challenge is closed and the server keeps no entry yet, so the text above is right. The owner has decided how long most of it stays. If a run is worse than the saved one, its recorded flight goes at once. If it's better, the other run's flight goes as soon as the player has chosen. **The server deletes the bot's brain at the same moment, but the owner hasn't confirmed that yet.** The results go one month after the race. The server also counts the tries of a day for each email address, scrambled like the other counts. That count stays after the account is deleted, for at most 48 hours after the last try, so that nobody gets new tries with a new account. **How long a saved run stays is still open.** Today, it's until the player deletes the account. The export leaves out the recorded flight, and how far a failed one got, because both would show the secret cave. Other players will see the bot's flights and the name on the board. When an account is deleted, the others keep their places, and the gap says "deleted account". Do rules on keeping data cover players' bots?
9. **Are the two periods in [the owner's list](opening-accounts.md) right?** It says that a question about data usually needs an answer within a month, and that a leak may have to be reported within 72 hours.

The finished French page also needs a non-breaking space before each `:` and `?`. The draft has ordinary ones.

The CNIL lists [what such a text has to say](https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence) and has [examples](https://www.cnil.fr/fr/rgpd-exemples-de-mentions-dinformation).

### What each statement relies on

| Statement | Why it's true | What would make it false |
| --- | --- | --- |
| Guest saves stay local | [The guest game makes no request](deployment.md#what-reaches-the-host) after it has loaded. **Remember me in this browser** saves [the profile](../profile-preview/README.md) there, and nowhere else. | Uploading a guest save or guest profile. |
| What we keep, and for how long | [The server's own list](../backend/README.md#a-players-own-data). A test fails if a new table or column is missing from the export or the deletion. | A new table, column, log or setting. Also a job that has stopped, a wrong setting, or `control server off`: what is too old then stays until the job works again. |
| One cookie, from the first page for accounts on | [The settings of the session](../backend/config/packages/framework.yaml). The account build calls `GET /api/session` on entry. The guest build sets none. | A second cookie or a session request in the standalone guest game |
| No statistics, and nothing from other companies | The game brings its own fonts and artwork. | Ads, or sign-in through another company. Also statistics that cPanel makes from the host's notes. The message to the host asks about them. |
| Read, change and delete on the account page | The server can do all three. The account build offers all three. | Accounts that are open without this page, or closed again. Nobody can then do it alone, so the owner has to answer at the contact address. [A command](opening-accounts.md#answer-someone-who-cant-do-it-alone) reads and deletes the data for them. |
| No place besides those that the text names | The server's own error log has no address or password. After a fault, it can hold the name of a session, which leads to nobody once that session is over. | Another log, or more in this one |
| Session, registration and rate-limit retention | A session ends after 12 hours of inactivity or 30 days from a remembered login, a sign-up and the email about a changed password after 24, a request for a new password after one, and a count at most 48 after the last attempt. The job then deletes sign-ups and emails within minutes, and the other two about once an hour. The text leaves some room above that. | Other periods in the code, a job that has stopped, a wrong setting, or `control server off` |
| Four kinds of emails | [Letters.php](../backend/src/Email/Letters.php) has no other. | A new email |
