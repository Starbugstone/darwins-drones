<?php

namespace App\Http;

use App\Entity\Player;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Exception\RfcComplianceException;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/** Checks what a visitor has typed. */
final class Typed
{
    public function __construct(private readonly ValidatorInterface $validator)
    {
    }

    /** @return string the address as the database keeps it */
    public function email(string $typed): string
    {
        $email = Player::normalizeEmail($typed);
        if ($this->validator->validate($email, [new Assert\NotBlank(), new Assert\Length(max: 180), new Assert\Email(mode: 'html5')])->count() || !self::canGetEmail($email)) {
            throw new ApiProblem(Problem::InvalidEmail);
        }

        return $email;
    }

    /** @return string the same password, if it's long enough */
    public static function password(#[\SensitiveParameter] string $typed): string
    {
        return mb_strlen($typed) < 12 ? throw new ApiProblem(Problem::PasswordTooShort) : $typed;
    }

    /**
     * Only for counting. Most mailboxes also get what is sent to pip+anything@example.com, and Gmail has two names and
     * ignores dots.
     */
    public static function mailbox(string $email): string
    {
        [$name, $host] = explode('@', preg_replace('/(?<=.)\+.*@/', '@', $email));

        return \in_array($host, ['gmail.com', 'googlemail.com'], true) ? str_replace('.', '', $name).'@gmail.com' : "$name@$host";
    }

    /** Some addresses pass every other check, such as a..b@example.com, and then no email can go there. */
    private static function canGetEmail(string $email): bool
    {
        try {
            new Address($email);
        } catch (RfcComplianceException) {
            return false;
        }

        return true;
    }
}
