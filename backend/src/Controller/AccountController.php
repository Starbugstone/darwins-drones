<?php

namespace App\Controller;

use App\Account\SignUps;
use App\Email\LinkToken;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Problem;
use App\Http\SessionView;
use App\Http\Visitor;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Exception\RfcComplianceException;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\RateLimiter\RateLimit;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Validator\ValidatorInterface;

final class AccountController
{
    public function __construct(#[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret)
    {
    }

    #[Route('/api/session', 'api_session', methods: 'GET')]
    public function session(SessionView $view, #[CurrentUser] ?Player $player): Response
    {
        return $view->response($player);
    }

    /** The firewall answers every request that it can read before it gets here. */
    #[Route('/api/session', 'api_sign_in', methods: 'POST')]
    #[Route('/api/session', 'api_sign_out', methods: 'DELETE')]
    public function unreadable(): never
    {
        throw new ApiProblem(Problem::InvalidRequest);
    }

    /** The answer is the same whether or not the address has an account. It never signs anyone in. */
    #[Route('/api/account', 'api_sign_up', methods: 'POST')]
    public function signUp(
        Request $request,
        ValidatorInterface $validator,
        SignUps $signUps,
        #[Target('sign_up_visitor')] RateLimiterFactoryInterface $visitors,
        #[Target('sign_up_address_hour')] RateLimiterFactoryInterface $hour,
        #[Target('sign_up_address_day')] RateLimiterFactoryInterface $day,
    ): Response {
        $input = $request->toArray();
        $email = Player::normalizeEmail($input['email'] ?? '');
        $password = $input['password'] ?? '';
        if ($validator->validate($email, [new Assert\NotBlank(), new Assert\Length(max: 180), new Assert\Email(mode: 'html5')])->count() || !self::canGetEmail($email)) {
            throw new ApiProblem(Problem::InvalidEmail);
        }
        if (mb_strlen($password) < 12) {
            throw new ApiProblem(Problem::PasswordTooShort);
        }
        $lang = $input['lang'] ?? throw new ApiProblem(Problem::InvalidRequest);
        $this->refuseTooMany($visitors, Visitor::of($request));
        $mailbox = self::mailbox($email);
        // An error for the address would tell a stranger that somebody has just tried to sign up with it.
        $signUps->add($email, $password, $lang, keep: $this->count($hour, $mailbox)->isAccepted() && $this->count($day, $mailbox)->isAccepted());

        return new JsonResponse(['status' => 'unconfirmed'], 202);
    }

    /**
     * The page behind the link in the email sends this. Opening the link does nothing by itself, because mail scanners
     * open it too. The password must be the one of that same sign-up. Otherwise a stranger could sign up with
     * someone's address, and get in once its owner opens the link.
     */
    #[Route('/api/account/confirmation', 'api_confirm', methods: 'POST')]
    public function confirm(
        Request $request,
        LinkToken $tokens,
        SignUps $signUps,
        PasswordHasherFactoryInterface $hashers,
        Security $security,
        #[Target('link_visitor')] RateLimiterFactoryInterface $visitors,
        #[Target('link_password')] RateLimiterFactoryInterface $guesses,
    ): Response {
        $input = $request->toArray();
        $this->refuseTooMany($visitors, Visitor::of($request));
        $id = $tokens->read(LinkToken::CONFIRM, $input['token'] ?? '');
        $signUp = ($id ? $signUps->find($id) : null) ?? throw new ApiProblem(Problem::LinkExpired);
        $this->refuseTooMany($guesses, $id->toRfc4122());
        if (!$hashers->getPasswordHasher(Player::class)->verify($signUp->password, $input['password'] ?? '')) {
            throw new ApiProblem(Problem::WrongPassword);
        }
        try {
            $player = $signUps->confirm($signUp);
        } catch (UniqueConstraintViolationException|\DomainException) {
            // Another sign-up for this address was confirmed first, or the day ended while the password was checked.
            throw new ApiProblem(Problem::LinkExpired);
        }

        return $security->login($player, 'json_login', 'api');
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

    /**
     * Only for counting. Most mailboxes also get what is sent to pip+anything@example.com, and Gmail has two names and
     * ignores dots.
     */
    private static function mailbox(string $email): string
    {
        [$name, $host] = explode('@', preg_replace('/(?<=.)\+.*@/', '@', $email));

        return \in_array($host, ['gmail.com', 'googlemail.com'], true) ? str_replace('.', '', $name).'@gmail.com' : "$name@$host";
    }

    /** The counts are kept in files. Those hold neither the visitor nor the address in plain text. */
    private function count(RateLimiterFactoryInterface $limit, string $who): RateLimit
    {
        return $limit->create(hash_hmac('sha256', $who, $this->secret))->consume();
    }

    private function refuseTooMany(RateLimiterFactoryInterface $limit, string $who): void
    {
        $count = $this->count($limit, $who);
        if (!$count->isAccepted()) {
            throw new ApiProblem(Problem::TooManyAttempts, max(1, $count->getRetryAfter()->getTimestamp() - time()));
        }
    }
}
