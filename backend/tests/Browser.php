<?php

namespace App\Tests;

use App\Email\LinkToken;
use Symfony\Component\Uid\Uuid;

/** One browser profile with its own cookies and its own network address. It talks to the running server. */
final class Browser
{
    public const BRAIN_KIND = 'motion 9, inputs 5, network 4';
    public const BRAIN_BYTES = 26456;

    public string $email;
    public string $password;
    public string $token = '';
    private \CurlHandle $curl;

    public function __construct(?string $network = null, string $server = 'localhost:80')
    {
        $this->email = 'pilot-'.bin2hex(random_bytes(8)).'@example.test';
        $this->password = bin2hex(random_bytes(12));
        $this->curl = curl_init();
        // Every address in 127.0.0.0/8 is this computer, so each visitor can have one.
        curl_setopt_array($this->curl, [\CURLOPT_COOKIEFILE => ''] + (str_starts_with($server, 'localhost:')
            ? [\CURLOPT_INTERFACE => $network ?? self::network()]
            : []));
        $this->visit($server);
        $this->session();
    }

    /** The site's address stays the same, so the cookies do too. Only the server behind it changes. */
    public function visit(string $server): void
    {
        curl_setopt($this->curl, \CURLOPT_CONNECT_TO, ["localhost:80:$server"]);
    }

    public static function network(): string
    {
        return \sprintf('127.%d.%d.%d', random_int(1, 254), random_int(1, 254), random_int(1, 254));
    }

    /** Signed up, confirmed and signed in. */
    public static function player(): self
    {
        $browser = new self();
        $browser->signUp();
        $browser->confirm();

        return $browser;
    }

    /** The link of the last sign-up, without waiting for its email. EmailsTest has the real ones. */
    public function confirm(string $database = 'drones'): Reply
    {
        $signUp = (new \PDO('mysql:host='.getenv('DATABASE_HOST'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD')))
            ->query("SELECT id FROM $database.sign_up WHERE email = '$this->email' ORDER BY created_at DESC LIMIT 1")->fetchColumn();

        return $this->confirmLink((new LinkToken(getenv('APP_SECRET')))->make(LinkToken::CONFIRM, Uuid::fromBinary($signUp)));
    }

    /** @return array{int, string} the exit code and what the command says */
    public static function command(string ...$words): array
    {
        exec('php bin/console '.implode(' ', array_map(escapeshellarg(...), $words)).' 2>&1', $output, $exit);

        return [$exit, implode("\n", $output)];
    }

    /** What the browser sends as its session cookie. */
    public function sessionId(): string
    {
        // Seven columns: site, subdomains, path, secure, expiry, name and value.
        foreach (curl_getinfo($this->curl, \CURLINFO_COOKIELIST) as $cookie) {
            $columns = explode("\t", $cookie);
            if ('__Host-dd_session' === $columns[5]) {
                return $columns[6];
            }
        }

        throw new \RuntimeException('This browser has no session.');
    }

    /** The same player on another device. */
    public function secondDevice(): self
    {
        $device = new self();
        [$device->email, $device->password] = [$this->email, $this->password];
        $device->signIn();

        return $device;
    }

    public function credentials(): array
    {
        return ['email' => $this->email, 'password' => $this->password];
    }

    public function newAccount(): array
    {
        return $this->credentials() + ['lang' => 'en'];
    }

    public function signUp(array $changes = []): Reply
    {
        return $this->send('POST', '/api/account', $changes + $this->newAccount());
    }

    /** What the page behind the link in the email sends. */
    public function confirmLink(string $token, ?string $password = null): Reply
    {
        return $this->remember($this->send('POST', '/api/account/confirmation', ['token' => $token, 'password' => $password ?? $this->password]));
    }

    /** For someone who has forgotten the password. */
    public function askNewPassword(array $changes = []): Reply
    {
        return $this->send('POST', '/api/password-reset', $changes + ['email' => $this->email, 'lang' => 'en']);
    }

    /** What the page behind the link in that email sends. */
    public function newPassword(string $token, string $password): Reply
    {
        return $this->send('PUT', '/api/password-reset', ['token' => $token, 'password' => $password, 'lang' => 'en']);
    }

    public function changePassword(string $new, ?string $current = null, string $lang = 'en'): Reply
    {
        return $this->remember($this->send('PUT', '/api/account/password', ['currentPassword' => $current ?? $this->password, 'newPassword' => $new, 'lang' => $lang]));
    }

    public function export(?string $password = null): Reply
    {
        return $this->send('POST', '/api/account/export', ['password' => $password ?? $this->password]);
    }

    public function deleteAccount(?string $password = null): Reply
    {
        return $this->remember($this->send('POST', '/api/account/deletion', ['password' => $password ?? $this->password]));
    }

    /** How the monthly challenge stands for this player. */
    public function challenge(): Reply
    {
        return $this->send('GET', '/api/challenge');
    }

    /** @param array<string, mixed> $changes to the fields of a good bot */
    public function sendBot(string $brain, array $changes = []): Reply
    {
        return $this->send('POST', '/api/challenge/attempts', $changes + ['brain' => base64_encode($brain), 'brainKind' => self::BRAIN_KIND, 'drone' => 'pip']);
    }

    /** @param string $keep "new" or "saved" */
    public function chooseRun(string $attempt, string $keep): Reply
    {
        return $this->send('POST', '/api/challenge/choice', ['attempt' => $attempt, 'keep' => $keep]);
    }

    public function signIn(array $changes = []): Reply
    {
        return $this->remember($this->send('POST', '/api/session', $changes + $this->credentials()));
    }

    public function signOut(): Reply
    {
        return $this->remember($this->send('DELETE', '/api/session'));
    }

    public function session(): Reply
    {
        return $this->remember($this->send('GET', '/api/session'));
    }

    /** @param list<string> $headers */
    public function send(string $method, string $address, ?array $body = null, array $headers = []): Reply
    {
        return Reply::from(...$this->request($method, $address, $body, $headers));
    }

    /** @return array{\CurlHandle, array<int, mixed>} */
    public function request(string $method, string $address, ?array $body = null, array $headers = []): array
    {
        return [$this->curl, [
            \CURLOPT_URL => 'http://localhost'.$address,
            \CURLOPT_CUSTOMREQUEST => $method,
            \CURLOPT_POSTFIELDS => null === $body ? '' : json_encode($body, \JSON_UNESCAPED_SLASHES), // As a real browser does. Otherwise a brain could be twice as long.
            \CURLOPT_HTTPHEADER => ['X-CSRF-Token: '.$this->token, 'Content-Type: application/json', ...$headers],
        ]];
    }

    private function remember(Reply $reply): Reply
    {
        $this->token = $reply->data['csrfToken'] ?? $this->token;

        return $reply;
    }
}
