<?php

namespace App\Controller;

use App\Account\NewPasswords;
use App\Http\ApiProblem;
use App\Http\Limits;
use App\Http\Problem;
use App\Http\Typed;
use App\Http\Visitor;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;

final class PasswordController
{
    public function __construct(private readonly Limits $limits, private readonly NewPasswords $passwords)
    {
    }

    /** The answer is the same whether or not the address has an account. */
    #[Route('/api/password-reset', 'api_ask_new_password', methods: 'POST')]
    public function ask(
        Request $request,
        Typed $typed,
        #[Target('new_password_visitor')] RateLimiterFactoryInterface $visitors,
        #[Target('new_password_address_hour')] RateLimiterFactoryInterface $hour,
        #[Target('new_password_address_day')] RateLimiterFactoryInterface $day,
    ): Response {
        $input = $request->toArray();
        $email = $typed->email($input['email'] ?? '');
        $lang = $input['lang'] ?? throw new ApiProblem(Problem::InvalidRequest);
        $this->limits->refuseTooMany($visitors, Visitor::of($request));
        // Only the exact address counts, unlike for sign-ups. Nothing is sent to pip+1@example.com unless it has an
        // account, so a stranger could use up the tries of pip@example.com with it, and its owner would get nothing.
        $this->passwords->request($email, $lang, keep: $this->limits->accepts($hour, $email) && $this->limits->accepts($day, $email));

        return new JsonResponse(['status' => 'requested'], 202);
    }

    /** The page behind the link in the email sends this. It signs nobody in, but it signs the player out everywhere. */
    #[Route('/api/password-reset', 'api_new_password', methods: 'PUT')]
    public function change(Request $request, #[Target('link_visitor')] RateLimiterFactoryInterface $visitors): Response
    {
        $input = $request->toArray();
        $this->limits->refuseTooMany($visitors, Visitor::of($request));
        $player = $this->passwords->find($input['token'] ?? '') ?? throw new ApiProblem(Problem::LinkExpired);
        $password = Typed::password($input['password'] ?? '');
        $lang = $input['lang'] ?? throw new ApiProblem(Problem::InvalidRequest);
        if (!$this->passwords->change($player, $password, $lang)) {
            throw new ApiProblem(Problem::LinkExpired); // The same link was used at the same moment.
        }

        return new JsonResponse(['status' => 'changed']);
    }
}
