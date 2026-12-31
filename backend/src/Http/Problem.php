<?php

namespace App\Http;

/** Every error the server can report. The text depends on the code alone, so it can't give anything away. */
enum Problem: string
{
    case InvalidRequest = 'invalid_request';
    case UnexpectedInput = 'unexpected_input';
    case NotFound = 'not_found';
    case MethodNotAllowed = 'method_not_allowed';
    case ServerError = 'server_error';
    case Unavailable = 'unavailable';

    public function status(): int
    {
        return match ($this) {
            self::InvalidRequest, self::UnexpectedInput => 400,
            self::NotFound => 404,
            self::MethodNotAllowed => 405,
            self::ServerError => 500,
            self::Unavailable => 503,
        };
    }

    /** @return array{error: array{code: string, message: string}} */
    public function body(): array
    {
        return ['error' => ['code' => $this->value, 'message' => match ($this) {
            self::InvalidRequest => 'The server could not read this request.',
            self::UnexpectedInput => 'This request holds something that the server does not accept.',
            self::NotFound => 'There is nothing at this address.',
            self::MethodNotAllowed => 'This address does not support that method.',
            self::ServerError => 'Something went wrong. Your progress on this device is safe.',
            self::Unavailable => 'The server is unavailable. Your progress on this device is safe. Try again later.',
        }]];
    }

    /** Whether this is one of the errors above, word for word. */
    public static function describes(int $status, \stdClass $body): bool
    {
        foreach (self::cases() as $problem) {
            if ($problem->status() === $status && json_encode($problem->body()) === json_encode($body)) {
                return true;
            }
        }

        return false;
    }
}
