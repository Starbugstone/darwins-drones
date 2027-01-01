<?php

namespace App\Controller;

use App\Account\SignUps;
use App\Email\LinkToken;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Limits;
use App\Http\Problem;
use App\Http\SessionView;
use App\Http\Typed;
use App\Http\Visitor;
use App\Settings;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class AccountController
{
    public function __construct(private readonly Limits $limits, private readonly Settings $settings)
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
        Typed $typed,
        SignUps $signUps,
        #[Target('sign_up_visitor')] RateLimiterFactoryInterface $visitors,
        #[Target('sign_up_address_hour')] RateLimiterFactoryInterface $hour,
        #[Target('sign_up_address_day')] RateLimiterFactoryInterface $day,
    ): Response {
        $input = $request->toArray();
        $email = $typed->email($input['email'] ?? '');
        $password = Typed::password($input['password'] ?? '');
        $lang = $input['lang'] ?? throw new ApiProblem(Problem::InvalidRequest);
        $this->limits->refuseTooMany($visitors, Visitor::of($request));
        $mailbox = Typed::mailbox($email);
        // An error for the address would tell a stranger that somebody has just tried to sign up with it.
        $signUps->add($email, $password, $lang, keep: $this->limits->accepts($hour, $mailbox) && $this->limits->accepts($day, $mailbox) && $this->settings->acceptsRegistration($email));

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
        $this->limits->refuseTooMany($visitors, Visitor::of($request));
        $id = $tokens->read(LinkToken::CONFIRM, $input['token'] ?? '');
        $signUp = ($id ? $signUps->find($id) : null) ?? throw new ApiProblem(Problem::LinkExpired);
        if (!$this->settings->acceptsRegistration($signUp->email)) {
            throw new ApiProblem(Problem::LinkExpired);
        }
        $this->limits->refuseTooMany($guesses, $id->toRfc4122());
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
}
