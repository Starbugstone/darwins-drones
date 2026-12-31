<?php

namespace App\Email;

use Symfony\Component\Mime\Email;

/**
 * What players read in their mailbox. The owner approves every text. Plain text only, and nothing in it can tell whether
 * it was opened. In French, \u{A0} keeps a colon or a question mark on the line of the word before it.
 */
final class Letters
{
    /** @param string $link It holds the token, so it must never get into a log. */
    public static function confirm(string $lang, #[\SensitiveParameter] string $link): Email
    {
        return 'fr' === $lang ? self::letter("Confirmez votre adresse e-mail pour Darwin's Drones", <<<TEXT
            Bonjour,

            Une inscription à Darwin's Drones a été faite avec cette adresse e-mail. Pour la confirmer, ouvrez ce lien et saisissez le mot de passe choisi à l'inscription\u{A0}:

            $link

            Le lien fonctionne pendant 24 heures après l'inscription.

            Si ce n'était pas vous, ignorez simplement cet e-mail.

            À bientôt dans les grottes,
            Pip et Darwin's Drones
            TEXT) : self::letter("Confirm your email address for Darwin's Drones", <<<TEXT
            Hello,

            Someone signed up for Darwin's Drones with this email address. To confirm it, open this link and type the password you chose when you signed up:

            $link

            The link works for 24 hours after you signed up.

            If it wasn't you, just ignore this email.

            See you in the caves,
            Pip and Darwin's Drones
            TEXT);
    }

    /** For an address that already has an account. Nobody but its owner learns that. */
    public static function known(string $lang, string $site): Email
    {
        return 'fr' === $lang ? self::letter("Vous avez déjà un compte Darwin's Drones", <<<TEXT
            Bonjour,

            Une inscription à Darwin's Drones a été faite avec cette adresse e-mail. Mais vous avez déjà un compte, et rien n'a changé.

            Si c'était vous, connectez-vous avec votre mot de passe habituel\u{A0}:

            $site

            Mot de passe oublié\u{A0}? Vous pourrez en choisir un nouveau au même endroit.

            Si ce n'était pas vous, ignorez simplement cet e-mail.

            À bientôt dans les grottes,
            Pip et Darwin's Drones
            TEXT) : self::letter("You already have a Darwin's Drones account", <<<TEXT
            Hello,

            Someone signed up for Darwin's Drones with this email address. But you already have an account, and nothing about it has changed.

            If it was you, sign in with your usual password:

            $site

            Forgotten it? You can choose a new one there.

            If it wasn't you, just ignore this email.

            See you in the caves,
            Pip and Darwin's Drones
            TEXT);
    }

    private static function letter(string $subject, string $text): Email
    {
        $letter = (new Email())->subject($subject)->text($text."\n");
        // Otherwise an "I'm away" answer could come back for each one.
        $letter->getHeaders()->addTextHeader('Auto-Submitted', 'auto-generated');

        return $letter;
    }
}
