# Before accounts open

This list is for the owner. You need cPanel, a phone and a browser, and no knowledge of programming. Use [one test mailbox](#test-with-one-mailbox) for a private trial. Steps 1 to 7 prepare for public registration.

Three things have to be there before step 8. Someone else builds the first and the last:

| What is missing | State on 1 January 2027 |
| --- | --- |
| The pages of the game to sign up, sign in, choose a new password and manage the account | Available in the [account test build](../frontend/verification/accounts/README.md). Preprod includes this build. |
| [The text about privacy](privacy-draft.md), complete, checked and approved, with a link to it on those pages | Linked in the test build. Public settings still have placeholders. |
| For production only: a release that takes the game and the server there | Not built. [Production](#production) says more. |

You can do steps 1 to 7 now, on any day. Keep to the order.

- **Decide and ask:** [1. Fill the gaps](#1-fill-the-gaps-in-the-text-about-privacy), [2. Ask the host](#2-ask-the-host), [3. Have the text checked](#3-have-the-text-checked)
- **Prepare preprod:** [4. Mail settings](#4-fill-in-the-mail-settings), [5. The domain's records](#5-look-at-the-domains-email-records), [6. Proxy](#6-find-out-whether-a-proxy-hides-your-visitors), [7. Requests](#7-see-whether-the-host-lets-every-request-through)
- **Open preprod:** [8. Open](#8-open-accounts-on-preprod), [9. Try everything](#9-try-everything-yourself), [10. Watch](#10-watch-it-for-a-while)
- **Later:** [Answer someone who can't do it alone](#answer-someone-who-cant-do-it-alone), [Production](#production), [If something goes wrong](#if-something-goes-wrong)

**Never send a password or the settings file to anyone**, and put neither on GitHub.

## Decide and ask

### 1. Fill the gaps in the text about privacy

1. Read [the table with the gaps](privacy-draft.md#what-only-the-owner-can-fill-in). The owner chose no minimum age. Decide who is named, how soon you delete returned emails and how soon you delete what people write to you. Put these details and the host’s answers in the [public privacy settings](../frontend/verification/accounts/README.md#public-privacy-settings).
2. For the public contact address, open **Email Accounts** in cPanel and select **Create**. Don't use your private address, because everyone will see this one.

**It worked if** you write to the new address from your private one, and can read that email under **Check Email**. If it doesn't arrive within an hour, ask the host.

**Way back:** delete the mailbox on the same page. You can change every answer until accounts open.

### 2. Ask the host

Open a ticket with your host and paste this. It asks how many emails you may send, whether the host blocks a mailbox after many returned emails, how long it keeps backups and logs, whether cPanel makes statistics about your visitors, in which country the data is, and where to find its contract on personal data.

```text
Bonjour,

Je prépare un petit jeu en ligne avec des comptes gratuits sur mon hébergement. Pour l'envoi des e-mails et pour le texte sur les données personnelles, j'ai besoin de quelques réponses :

1. Combien d'e-mails un compte e-mail peut-il envoyer par heure et par jour ? Y a-t-il aussi une limite pour tout le domaine ?
2. Bloquez-vous un compte e-mail si beaucoup d'e-mails reviennent ? À partir de combien, et comment le saurai-je ?
3. Combien de temps gardez-vous les sauvegardes des fichiers, des bases de données et des e-mails ?
4. Combien de temps gardez-vous les journaux des visites et ceux des e-mails envoyés ?
5. cPanel garde-t-il aussi des statistiques de visites ou des archives de ces journaux ? Si oui, combien de temps, et comment puis-je les désactiver ?
6. Dans quel pays se trouvent les données et les sauvegardes ?
7. Où puis-je trouver votre contrat sur le traitement des données personnelles (article 28 du RGPD) ?

Merci d'avance.
```

**It worked if** you have an answer to all seven. The first is for step 4, the second for steps 4 and 10, and the others are for the text. If cPanel makes statistics, turn them off, because the text says that there are none.

**If an answer is missing,** ask again before you go on to step 3.

**Way back:** none needed. A question changes nothing.

### 3. Have the text checked

Give [the draft](privacy-draft.md) with your answers to someone who knows the rules on personal data. [The notes at its end](privacy-draft.md#notes-for-the-person-who-checks-it) are for that person. Then read both languages yourself.

**It worked if** no gap is left, every question in the notes has an answer, and you agree with both texts. Then tell whoever builds the pages. If an answer changes what the server has to do, tell them that too, and keep accounts closed until it's built.

**Way back:** the text can change at any time. Once accounts are open, the players have to hear about it.

## Prepare preprod

Accounts stay closed during these steps. For each step that uses the **Terminal** in cPanel, on this day or later, start with this block. **A new Terminal knows nothing of the one before, so paste it again there.**

```bash
target=preprod
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
control() { "$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" "$@"; }
```

Nothing appears after it. If a later step says `command not found`, the block is missing.

### 4. Fill in the mail settings

**Most of this is done.** On 31 December 2026, the mail server accepted your settings, and the job ran. Once the host has answered step 2, only points 4 and 5 are left.

1. In cPanel, open **Email Accounts**. Choose the mailbox that sends the emails, or create one. Select **Connect Devices** beside it and look for the part with SSL/TLS.
2. In **File Manager**, open `apps/darwins-drones-preprod/shared/.env.local` with **Edit**. If you don't see the file, turn on **Show Hidden Files (dotfiles)** under **Settings**.
3. Before you change a line, note its old value. Then fill in `MAIL_FROM`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER` and `MAIL_PASSWORD`. The notes in the file explain each line.
4. Set `EMAILS_PER_HOUR` to the smaller of these two numbers. With 200 emails an hour and 2,400 a day, for example, that's 50.

   - What the host allows in an hour, divided by 2.
   - What the host allows in a day, divided by 48. If the host says that it has no limit for a day, leave this one out. If it didn't answer that, ask again first.

   If preprod and production will send from the same mailbox or domain, take half of that for each. If the line isn't there, the server takes 50.
5. Save, then paste this in the Terminal, after the block above:

   ```bash
   control server check
   ```

**It worked if** you see these four lines, with other lines between them. The first one shows that you're on preprod.

```text
Site: darwins-drones-preprod
Mail: ok. It accepted the sign-in and the sender, and no email was sent.
Job: ok. It ran less than five minutes ago.
Ready.
```

Otherwise, the check says what to change. If **Job** says "not there yet", follow [Update the controller](deployment.md#update-the-controller). If it says that another deployment command is running, wait a minute and run it again. If the first line names another site, paste the block again.

**Way back:** put the old values in again, save, and run the check once more. A typing mistake counts even while accounts are closed, because no new version of the game can then reach preprod. The check names the line.

### 5. Look at the domain's email records

Other mail companies look at these records to decide whether an email is spam. In cPanel, open **Email Deliverability** and find the domain that comes after the @ in `MAIL_FROM`.

**It worked if** it says **Valid** beside that domain.

If it says **Problems Exist**, or the domain isn't there, don't select **Repair** yet. It changes the records for every email of that domain, so ask whoever helps you first.

**Way back:** none needed, because looking changes nothing.

### 6. Find out whether a proxy hides your visitors

Some hosts pass visits on in a way that makes all visitors look like one. The limits against abuse would then lock everybody out together. Have your phone ready. In the Terminal, paste [the block for preprod](#prepare-preprod) if it's a new one, then this:

```bash
control server visitor
```

It gives you an address that begins with `https://preprod.`. Open it on your phone without Wi-Fi, and then on your computer when it asks for that. It waits three minutes for each.

**It worked if** the last line is `No proxy of the host hides your visitors. There is nothing to change.`

If it prints two lines to add, paste them on a new line at the end of `.env.local`, save, and run it again. It must then give the line above. If it says to run it again, do that. If it says anything else, keep accounts closed and ask whoever helps you.

**Way back:** delete the two lines again.

### 7. See whether the host lets every request through

Some hosts block kinds of requests that a simple website never needs. The account pages need two of them:

```bash
for kind in PUT DELETE; do
  curl --silent --request "$kind" https://preprod.darwins-drones.starbugstone.com/api/session; echo
done
```

**It worked if** it prints this line twice:

```text
{"error":{"code":"accounts_disabled","message":"Accounts are not open yet."}}
```

If you see something else, ask the host to let `PUT` and `DELETE` through for this site. `PUT` worked on 31 December 2026. A host can treat its own Terminal differently from a visitor, so step 9 tests both again from outside.

**Way back:** none needed. Both requests change nothing.

## Open preprod

### Test with one mailbox

After deployment, visit [the test panel](https://preprod.darwins-drones.starbugstone.com/#/profile?accounts=1) or choose **Profile → Open test accounts**. With the switch off, the page says that accounts are closed.

1. In cPanel File Manager edit `apps/darwins-drones-preprod/shared/.env.local`. Enable **Show Hidden Files** if needed. Set `ACCOUNT_TEST_EMAIL='tester@example.test'` with your own working address instead of the example. Add the line if missing. In the same edit set `ACCOUNTS_ENABLED=1` and leave `CHALLENGE_ENABLED=0`. Keep just one line for each setting. Save once.
2. Run `control server check` after the [Terminal setup](#prepare-preprod). If it does not end with `Ready.`, restore `ACCOUNTS_ENABLED=0` first. The mail settings and the job must work for confirmation links to arrive.
3. Reload the game. Check that you can sign in or play as a guest. Create an account with the exact address you configured and confirm it from the email. Other addresses see the same reply but cannot register. This restriction also covers direct sign-up requests. Existing accounts keep their access.
4. Train the first bot for two generations with 16 pilots. Wait for **Saved in garage**, then sign in on a second device. The most recently saved bot should open automatically. Verify its Brain and download the data. Test a full save including 513 KiB requests before public use.
5. To end the trial, restore `ACCOUNTS_ENABLED=0`. This preserves saved bots. Keep the mailbox restriction in place until the public opening checks pass.

### Public registration

**With accounts enabled and ACCOUNT_TEST_EMAIL empty, anyone who knows preprod's address can sign up.** So start only when whoever builds the pages tells you that they're online on preprod, with a link to the finished text about privacy.

### 8. Open accounts on preprod

1. In **File Manager**, open `apps/darwins-drones-preprod/shared/.env.local` with **Edit**.
2. Clear `ACCOUNT_TEST_EMAIL` for public registration, set `ACCOUNTS_ENABLED=1`, and save. It counts at once, without a new release.
3. In a new Terminal, first paste [the block for preprod](#prepare-preprod). Then run `control server check`.

**It worked if** the first line is `Site: darwins-drones-preprod`, the last line is `Ready.`, and the game lets you sign up.

**If not, change the line back to 0 first.** With a wrong setting, the server refuses every request, and no new version of the game can reach preprod. The game that is online goes on working. Then do what the check says, and tell whoever helps you, because a new version that failed meanwhile isn't tried again by itself.

**Way back:** change it to `ACCOUNTS_ENABLED=0` again. That also counts at once. Nobody can sign in then, and no email leaves. The accounts stay, and work again when you open them. Until then, players can't delete their account alone, so read the emails at the contact address and [answer them](#answer-someone-who-cant-do-it-alone).

### 9. Try everything yourself

Use two email addresses of your own from different companies, such as one from your internet provider. Use one on your phone without Wi-Fi, and the other on your computer.

**The game stops sending emails without saying so if you repeat a test too often.** For one address, only three sign-ups and three requests for a new password work in an hour, and ten of each in a day. After that, the game says the same as always, but no email arrives. Nothing is broken then. Wait an hour, or a day if it was ten, or use another address.

| Do this | This must happen |
| --- | --- |
| Sign up | An email arrives within about two minutes, and not in the spam folder. After you open its link and type your password, you're signed in. |
| Sign out, and say that you have forgotten the password | An email with a link arrives. The new password works, and the old one doesn't. A second email says that the password has changed. |
| Sign in with the same account on the phone and the computer, then change the password on the computer | The computer stays signed in. The phone is signed out as soon as you do something there. The email about the change arrives. |
| Ask for your data | You get a file with your email address, nickname and all private bots, with no password. |
| Delete the account | You're signed out, and can't sign in anymore. You can sign up again with the same address. |
| Look at the mailbox of `MAIL_FROM` | No email came back. |
| In the Terminal, after [the block for preprod](#prepare-preprod), run `tail "$project_root/logs/job.log"` | It prints nothing, or only lines from before today. |

From one internet connection, such as your Wi-Fi, only five sign-ups work in an hour, and five requests for a new password or changes of it, counted together. The game then asks you to wait. That's how it should be.

**It worked if** all of it happened, with both addresses. If an email is in the spam folder, go back to step 5. If none arrives, and you haven't repeated the test too often, see [If something goes wrong](#if-something-goes-wrong). If anything else is different, close accounts as in step 8 and tell whoever helps you.

**Way back:** delete your test accounts in the game, or close accounts as in step 8.

### 10. Watch it for a while

Do this every day in the first week, then once a week:

1. In a new Terminal, first paste [the block for preprod](#prepare-preprod). Then run `control server check`. The first line must be `Site: darwins-drones-preprod`, the last one `Ready.`, and no line may say **WARNING**. Otherwise, do what it says. If you can't, close accounts as in step 8.
2. Look at the mailbox of `MAIL_FROM`. Delete returned emails within the time that the text about privacy gives. Players may also have answered our emails there. Treat those like emails to the contact address.
3. Read the emails at the contact address, and delete old ones within the time that the text gives. Questions about personal data usually need an answer within a month.

You need no admin account yet. The section for the admin isn't built.

## Answer someone who can't do it alone

While accounts are open, players read and delete their data themselves. For someone who can't sign in, or while accounts are closed, you can do both.

1. In a new Terminal, first paste [the block for preprod](#prepare-preprod), then this:

   ```bash
   (cd "$project_root/current" && "$project_php" bin/console app:player:data)
   ```
2. **Look at the address.** If it holds anything other than letters, digits and `.` `_` `-` `+` `@`, stop, and ask whoever helps you. The Terminal can take some characters for a command. Otherwise, type the address when it asks for it. You then see everything that the player would get on the account page, except the brains of the bots that they sent to a race. Below it is a number of six digits. Note the number, then press Enter twice. Nothing has changed yet.
3. **Make sure that it's really them.** Anyone can write an email in someone else's name, even one that looks like an answer to yours. So write a new email to the address of the account, and never use "Reply". Ask them to answer with "yes" and the number if they want this. Tell the number to nobody else.
   - **Go on only if they say yes and wrote the right number themselves.** Many mail programs put a copy of your own email below the answer. The number in that copy doesn't count.
   - **If they say no, do nothing.** Someone else asked in their name, so don't answer that person either.
   - If they can't read that mailbox anymore, do nothing, and ask whoever helps you.
4. Do steps 1 and 2 again, but stop when you see the number. It's still the same.
5. **If they want to read it,** copy everything from the first `{` to the last `}` into another new email to the address of the account. Don't use "Reply" here either, because it could go to someone else. Then press Enter. If they also want the brains of their bots, only the download on the account page has those. Someone who can't sign in needs a new password first. If accounts are closed, ask whoever helps you.
6. **If they want it deleted,** type `delete` and the address, such as `delete pip@example.com`. This can't be undone.
7. It asks for the next address. Press Enter to stop.

**It worked if** it said `Nothing was deleted.` after a copy, or `The account is deleted` after a deletion. If it said anything else:

| What it says | What to do |
| --- | --- |
| `No account has this address` | Type the address by hand. A copied one can hold a space that nobody sees. If it still says so, there is no account. |
| `This is the only admin` | Nobody could look after the players without one, so it stays. Ask whoever helps you. |
| `Could not open input file: bin/console`, or that `app:player:data` is not defined | The version that is online has no server, or an older one that can't do this. Ask whoever helps you. |
| Anything else | It says why, and what to do. |

After a deletion, tell the player, because the server sends no email about it. Then delete their emails to you within the time that the text about privacy gives.

**Way back:** there is none after a deletion. The player can sign up again.

## Production

**This can't start yet.** Production shows only the holding page, and gets neither the game nor the server. Someone has to build that release first, and it needs your approval. Wait with it until preprod has worked well for some weeks.

After that, [check the production release](deployment.md#check-a-production-release) and follow the same list with these differences.

| Step | For production |
| --- | --- |
| Before step 4 | [Set up a new server](../backend/README.md#set-up-a-new-server) with a new database, a new user and a new `APP_SECRET`. **Never use preprod's database.** Then [update the controller](deployment.md#update-the-controller) and [turn the server on](deployment.md#turn-the-server-on-for-the-first-time), with accounts closed. That last list is written for preprod and has its address in it, so whoever builds the release has to adapt it first. |
| Each block for the Terminal | The first line is `target=production`. The check must then begin with `Site: darwins-drones-production`. |
| Steps 4 to 8 | The folder is `apps/darwins-drones-production/shared/`, and the address has no `preprod.` in front. |
| Step 9 | The same, with new accounts. Those from preprod don't come along. |

The ways back are the same. Preprod and production don't affect each other, except that they may share a mailbox and its limit.

## If something goes wrong

| What happened | What to do |
| --- | --- |
| Emails don't arrive | If it's one address that asked for several emails today, [it may have reached its limit](#9-try-everything-yourself). Otherwise paste [the block for preprod](#prepare-preprod) in a Terminal, then run `control server check` and `tail "$project_root/logs/job.log"`. Both usually say why, without an address or a password. If the mail server refuses everything, ask the host whether it has blocked the mailbox. |
| Someone may have seen the settings file or the players' data | Close accounts as in step 8. Delete nothing. Tell whoever helps you at once. You may have only 72 hours to report it, so ask the person who checks the text now whom you would have to tell. |
| The host puts an older copy of the database back | Players who had deleted their account are back. Passwords that were changed since then are the old ones again, and newer accounts are gone. Say all of this on the site, so that players can delete their account again, choose a new password or sign up once more. |
| Someone can't sign in and wants to see or delete their data | Ask them to choose a new password first, and to do it themselves. If that doesn't work, [do it for them](#answer-someone-who-cant-do-it-alone). |
| Accounts are closed, and someone wants to see or delete their data | [Do it for them](#answer-someone-who-cant-do-it-alone). |
