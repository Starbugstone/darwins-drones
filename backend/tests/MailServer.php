<?php

namespace App\Tests;

/** A mail server on this computer that can refuse, hang and break. See mail-server.php. */
final class MailServer
{
    public const USER = 'marmalade@example.test';
    /** With this in SSL_CERT_FILE, PHP trusts the server. */
    public readonly string $certificate;
    public readonly string $password;
    /** @var list<resource> */
    private array $servers = [];

    /** @param array<int, string> $ports ssl or tcp for each */
    public function __construct(array $ports)
    {
        $this->password = 'marmalade '.bin2hex(random_bytes(8));
        $key = openssl_pkey_new();
        $signed = openssl_csr_sign(openssl_csr_new(['commonName' => 'localhost'], $key), null, $key, 1);
        openssl_x509_export($signed, $public);
        openssl_pkey_export($key, $private);
        $this->certificate = tempnam(sys_get_temp_dir(), 'mail');
        file_put_contents($this->certificate, $public.$private);
        foreach ($ports as $port => $protocol) {
            $this->servers[] = proc_open(['php', __DIR__.'/mail-server.php', "$protocol://localhost:$port", $this->certificate, self::USER, $this->password], [2 => ['file', '/dev/null', 'w']], $pipes);
            for ($i = 0; $i < 100 && !@fsockopen('localhost', $port); ++$i) {
                usleep(50_000);
            }
        }
    }

    /** From the next connection on. */
    public function behave(string $mode = ''): void
    {
        file_put_contents($this->certificate.'.mode', $mode);
    }

    /** @return list<string> every email that it took, whatever it answered, in the order in which they came */
    public function emails(): array
    {
        return is_file($this->certificate.'.box') ? \array_slice(explode("\0", str_replace("\r\n", "\n", file_get_contents($this->certificate.'.box'))), 0, -1) : [];
    }

    public function stop(): void
    {
        foreach ($this->servers as $server) {
            proc_terminate($server);
            proc_close($server);
        }
        array_map(unlink(...), glob($this->certificate.'*'));
    }
}
