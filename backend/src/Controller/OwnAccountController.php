<?php

namespace App\Controller;

use App\Account\NewPasswords;
use App\Account\OwnData;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Limits;
use App\Http\Problem;
use App\Http\Typed;
use App\Http\Visitor;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * What players do with their own account. Each of these asks for the password again, because someone else may be sitting
 * at a computer on which the player is still signed in.
 */
final class OwnAccountController
{
    public function __construct(
        private readonly Limits $limits,
        private readonly PasswordHasherFactoryInterface $hashers,
        private readonly OwnData $data,
        private readonly Security $security,
        #[Target('own_password')] private readonly RateLimiterFactoryInterface $guesses,
    ) {
    }

    /** Signs the player out everywhere else. */
    #[Route('/api/account/password', 'api_change_password', methods: 'PUT')]
    public function changePassword(
        Request $request,
        #[CurrentUser] ?Player $player,
        NewPasswords $passwords,
        EntityManagerInterface $entities,
        #[Target('new_password_visitor')] RateLimiterFactoryInterface $visitors,
    ): Response {
        $input = $request->toArray();
        $player = $this->confirmed($player, $input['currentPassword'] ?? '');
        $new = Typed::password($input['newPassword'] ?? '');
        $lang = $input['lang'] ?? throw new ApiProblem(Problem::InvalidRequest);
        // Each change sends an email, and those of players leave first. So it counts with the requests for a new password.
        // Otherwise one visitor with a few accounts could use up everybody's emails.
        $this->limits->refuseTooMany($visitors, Visitor::of($request));
        if (!$passwords->change($player, $new, $lang)) {
            throw new ApiProblem(Problem::WrongPassword); // Another request has just changed it.
        }
        $entities->refresh($player);
        // This browser gets a new session, in case someone has a copy of its cookie.
        $request->attributes->set('_remember_until', $request->getSession()->get('rememberUntil'));
        $request->getSession()->invalidate();

        return $this->security->login($player, 'json_login', 'api');
    }

    #[Route('/api/account/export', 'api_export_account', methods: 'POST')]
    public function export(Request $request, #[CurrentUser] ?Player $player): Response
    {
        return new JsonResponse($this->data->export($this->confirmed($player, $request->toArray()['password'] ?? '')));
    }

    #[Route('/api/account/deletion', 'api_delete_account', methods: 'POST')]
    public function delete(Request $request, #[CurrentUser] ?Player $player): Response
    {
        if (!$this->data->delete($this->confirmed($player, $request->toArray()['password'] ?? ''))) {
            throw new ApiProblem(Problem::LastAdmin);
        }

        return $this->security->logout(validateCsrfToken: false); // AccountGuard has checked ours.
    }

    private function confirmed(?Player $player, #[\SensitiveParameter] string $password): Player
    {
        $player ?? throw new ApiProblem(Problem::NotSignedIn);
        $this->limits->refuseTooMany($this->guesses, $player->getId()->toRfc4122());

        return $this->hashers->getPasswordHasher($player)->verify($player->getPassword(), $password) ? $player : throw new ApiProblem(Problem::WrongPassword);
    }
}
