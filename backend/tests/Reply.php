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
        return self::from(curl_init($server.$address), [\CURLOPT_CUSTOMREQUEST => $method, \CURLOPT_NOBODY => 'HEAD' === $method, \CURLOPT_HTTPHEADER => $sent]);
    }

    /** @param array<int, mixed> $options */
    public static function from(\CurlHandle $curl, array $options): self
    {
        $read = self::prepare($curl, $options);

        return $read(curl_exec($curl));
    }

    /**
     * Sends every request at the same moment.
     *
     * @param list<array{\CurlHandle, array<int, mixed>}> $requests
     *
     * @return list<self>
     */
    public static function together(array $requests): array
    {
        $multi = curl_multi_init();
        $reads = [];
        foreach ($requests as [$curl, $options]) {
            $reads[] = self::prepare($curl, $options);
            curl_multi_add_handle($multi, $curl);
        }
        do {
            curl_multi_exec($multi, $running);
            curl_multi_select($multi);
        } while ($running);

        return array_map(static fn (array $request, \Closure $read) => $read(curl_multi_getcontent($request[0])), $requests, $reads);
    }

    /** @return \Closure(string|bool|null): self */
    private static function prepare(\CurlHandle $curl, array $options): \Closure
    {
        $headers = [];
        curl_setopt_array($curl, $options + [
            \CURLOPT_RETURNTRANSFER => true,
            \CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$headers): int {
                if (str_contains($line, ':')) {
                    [$name, $value] = explode(':', $line, 2);
                    $headers[strtolower($name)][] = trim($value);
                }

                return \strlen($line);
            },
        ]);

        return static function (string|bool|null $body) use ($curl, &$headers): self {
            if (!\is_string($body)) {
                throw new \RuntimeException(curl_error($curl));
            }

            return new self(curl_getinfo($curl, \CURLINFO_RESPONSE_CODE), $headers, $body, json_decode($body, true));
        };
    }

    /** Status and error code together, so a failed assertion shows both. */
    public function outcome(): string
    {
        return trim($this->status.' '.($this->data['error']['code'] ?? ''));
    }
}
