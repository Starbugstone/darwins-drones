<?php
/**
 * A player who comes back after a release. Run it on the test host, in the folder of a release:
 *   php player.php sign-up HOST:PORT              prints the email address and the password
 *   php player.php sign-in HOST:PORT EMAIL PASSWORD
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
    [$exit, $text] = Browser::confirm($browser->email);
    if ($exit !== 0) throw new RuntimeException($text);
} else {
    [, , , $browser->email, $browser->password] = $argv;
}
$reply = $browser->signIn();
if (($reply->data['user']['email'] ?? null) !== $browser->email) throw new RuntimeException('Signing in gave '.$reply->outcome().'.');
echo "$browser->email $browser->password\n";
