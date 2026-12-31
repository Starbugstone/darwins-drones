<?php

namespace App\Tests;

final readonly class Reply
{
    /** @param array<string, list<string>> $headers by lower-case name */
    private function __construct(public int $status, public array $headers, public string $body, public ?array $data)
    {
    }

    /**
     * Talks to the running server over HTTP.
     *
     * @param list<string> $sent headers
     */
    public static function to(string $method, string $address, string $server = 'http://localhost', array $sent = []): self
    {
        $curl = curl_init($server.$address);
        $headers = [];
        curl_setopt_array($curl, [
            \CURLOPT_CUSTOMREQUEST => $method,
            \CURLOPT_NOBODY => 'HEAD' === $method,
            \CURLOPT_HTTPHEADER => $sent,
            \CURLOPT_RETURNTRANSFER => true,
            \CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$headers): int {
                if (str_contains($line, ':')) {
                    [$name, $value] = explode(':', $line, 2);
                    $headers[strtolower($name)][] = trim($value);
                }

                return \strlen($line);
            },
        ]);
        $body = curl_exec($curl);
        if (!\is_string($body)) {
            throw new \RuntimeException(curl_error($curl));
        }

        return new self(curl_getinfo($curl, \CURLINFO_RESPONSE_CODE), $headers, $body, json_decode($body, true));
    }

    /** Status and error code together, so a failed assertion shows both. */
    public function outcome(): string
    {
        return trim($this->status.' '.($this->data['error']['code'] ?? ''));
    }
}
