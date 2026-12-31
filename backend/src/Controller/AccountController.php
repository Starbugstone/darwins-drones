<?php

namespace App\Controller;

use App\Account\SignUps;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Problem;
use App\Http\SessionView;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Validator\ValidatorInterface;

final class AccountController
{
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
        #[Target('sign_up_address')] RateLimiterFactoryInterface $addresses,
        #[Autowire('%kernel.secret%')] string $secret,
    ): Response {
        $input = $request->toArray();
        $email = Player::normalizeEmail($input['email'] ?? '');
        $password = $input['password'] ?? '';
        if ($validator->validate($email, [new Assert\NotBlank(), new Assert\Length(max: 180), new Assert\Email(mode: 'html5')])->count()) {
            throw new ApiProblem(Problem::InvalidEmail);
        }
        if (mb_strlen($password) < 12) {
            throw new ApiProblem(Problem::PasswordTooShort);
        }
        // One visitor can have a whole /64 network of IPv6 addresses.
        $visitor = IpUtils::anonymize((string) $request->getClientIp(), 0, 8);
        // The counts are kept in files. Those hold neither the visitor nor the address in plain text.
        foreach ([[$visitors, $visitor], [$addresses, $email]] as [$limit, $who]) {
            $count = $limit->create(hash_hmac('sha256', $who, $secret))->consume();
            if (!$count->isAccepted()) {
                throw new ApiProblem(Problem::TooManyAttempts, max(1, $count->getRetryAfter()->getTimestamp() - time()));
            }
        }
        $signUps->add($email, $password);

        return new JsonResponse(['status' => 'unconfirmed'], 202);
    }
}
