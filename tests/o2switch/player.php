<?php
/**
 * A player who comes back after a release. Run it on the test host, in the folder of a release:
 *   php player.php sign-up HOST:PORT                      prints the email address and the password
 *   php player.php confirm HOST:PORT EMAIL PASSWORD BOX   opens the link in the player's newest email
 *   php player.php ask HOST:PORT EMAIL PASSWORD           has forgotten the password, and asks for a new one
 *   php player.php new-password HOST:PORT EMAIL PASSWORD BOX   opens that link, and chooses this password
 *   php player.php sign-in HOST:PORT EMAIL PASSWORD
 *   php player.php export HOST:PORT EMAIL PASSWORD        prints everything about the account
 *   php player.php leave HOST:PORT EMAIL PASSWORD         changes the password, reads everything about the account, and deletes it
 *   php player.php look HOST:PORT EMAIL PASSWORD          prints what the player sees of the monthly challenge, or the error
 *   php player.php send HOST:PORT EMAIL PASSWORD BRAIN KIND    sends the hexadecimal bot and its engine's brain kind.
 *   php player.php choose HOST:PORT EMAIL PASSWORD KEEP   keeps the run that is new, or the one that was saved. It prints the same.
 * BOX is the file with all emails. Exim starts each with a line "From …", and mail-server.php ends each with a zero byte.
 */
declare(strict_types=1);
use App\Tests\Browser;
require __DIR__.'/../../backend/tests/Reply.php';
require __DIR__.'/../../backend/tests/Browser.php';

[, $action, $server] = $argv;
$browser = new Browser(server: $server);
if ($action === 'sign-up') {
    $reply = $browser->signUp();
    // The first release can be the server that preprod has. One from before the emails doesn't know lang.
    if ($reply->outcome() === '400 unexpected_input') $reply = $browser->send('POST', '/api/account', $browser->credentials());
    if ($reply->status !== 202) throw new RuntimeException('Signing up gave '.$reply->outcome().'.');
    exit("$browser->email $browser->password\n");
}
[, , , $browser->email, $browser->password] = $argv;
if ($action === 'confirm' && is_file('src/Command/ConfirmSignUpCommand.php')) {
    // That same old server has only this command.
    [$exit, $text] = Browser::command('app:sign-up:confirm', $browser->email);
    if ($exit !== 0) throw new RuntimeException($text);
} elseif ($action === 'ask') {
    $reply = $browser->askNewPassword();
    if ($reply->status !== 202) throw new RuntimeException('Asking gave '.$reply->outcome().'.');
    exit;
} elseif ($action === 'leave') {
    $new = "$browser->password again";
    $email = fn (string $of, App\Tests\Reply $reply): string => $reply->outcome().' '.($reply->data[$of]['email'] ?? 'nobody');
    $went = [$browser->signIn()->outcome(), $email('user', $browser->changePassword($new)), $email('account', $browser->export($new)), $email('user', $browser->deleteAccount($new)), $browser->signIn(['password' => $new])->outcome()];
    if ($went !== ['200', "200 $browser->email", "200 $browser->email", '200 nobody', '401 invalid_credentials']) throw new RuntimeException('Leaving gave '.implode(', ', $went).'.');
    exit;
} elseif ($action === 'export') {
    $browser->signIn();
    exit($browser->export()->body);
} elseif (in_array($action, ['look', 'send', 'choose'], true)) {
    $browser->signIn();
    $reply = match ($action) {
        'look' => $browser->challenge(),
        'send' => $browser->sendBot(hex2bin($argv[5]), ['brainKind' => $argv[6]]),
        'choose' => $browser->chooseRun($browser->challenge()->data['race']['latest']['id'] ?? 'none', $argv[5]),
    };
    exit(($reply->status === 200 ? $reply->body : $reply->outcome())."\n");
} elseif ($action !== 'sign-in') {
    $emails = array_filter(preg_split('/\0|^From /m', file_get_contents($argv[5])), fn (string $email) => str_contains($email, "\r\nTo: $browser->email\r\n"));
    if (!preg_match("~^https://preprod\\.darwins-drones\\.starbugstone\\.com/#/$action/(\\S+)\r$~m", quoted_printable_decode((string) end($emails)), $link)) throw new RuntimeException('No email with a link has arrived.');
    $reply = $action === 'confirm' ? $browser->confirmLink($link[1]) : $browser->newPassword($link[1], $browser->password);
    if ($reply->status !== 200) throw new RuntimeException('The link gave '.$reply->outcome().'.');
}
$reply = $browser->signIn();
if (($reply->data['user']['email'] ?? null) !== $browser->email) throw new RuntimeException('Signing in gave '.$reply->outcome().'.');
