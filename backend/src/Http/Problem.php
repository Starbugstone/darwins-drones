<?php

namespace App\Http;

/** Every error the server can report. The text depends on the code alone, so it can't give anything away. */
enum Problem: string
{
    case InvalidRequest = 'invalid_request';
    case UnexpectedInput = 'unexpected_input';
    case NotFound = 'not_found';
    case MethodNotAllowed = 'method_not_allowed';
    case InvalidCredentials = 'invalid_credentials';
    case NotSignedIn = 'not_signed_in';
    case InvalidCsrf = 'invalid_csrf';
    case InvalidEmail = 'invalid_email';
    case SaveConflict = 'save_conflict';
    case StorageFull = 'storage_full';
    case LastAdmin = 'last_admin';
    case LinkExpired = 'link_expired';
    case PasswordTooShort = 'password_too_short';
    case TooManyAttempts = 'too_many_attempts';
    case WrongPassword = 'wrong_password';
    case NoRace = 'no_race';
    case AdminsCannotEnter = 'admins_cannot_enter';
    case OtherBrainKind = 'other_brain_kind';
    case SameBot = 'same_bot';
    case StillFlying = 'still_flying';
    case AnswerFirst = 'answer_first';
    case NoTriesLeft = 'no_tries_left';
    case NothingToChoose = 'nothing_to_choose';
    case ServerError = 'server_error';
    case AccountsDisabled = 'accounts_disabled';
    case ChallengeClosed = 'challenge_closed';
    case Unavailable = 'unavailable';

    public function status(): int
    {
        return match ($this) {
            self::InvalidRequest, self::UnexpectedInput => 400,
            self::InvalidCredentials, self::NotSignedIn => 401,
            self::InvalidCsrf, self::WrongPassword, self::AdminsCannotEnter => 403,
            self::NotFound => 404,
            self::MethodNotAllowed => 405,
            self::SaveConflict, self::StorageFull => 409,
            self::LastAdmin, self::NoRace, self::OtherBrainKind, self::SameBot, self::StillFlying, self::AnswerFirst, self::NoTriesLeft, self::NothingToChoose => 409,
            self::LinkExpired => 410,
            self::InvalidEmail, self::PasswordTooShort => 422,
            self::TooManyAttempts => 429,
            self::ServerError => 500,
            self::AccountsDisabled, self::ChallengeClosed, self::Unavailable => 503,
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
            self::InvalidCredentials => 'That email and password do not match.',
            self::NotSignedIn => 'You are not signed in anymore.',
            self::InvalidCsrf => 'Your session changed. Check who is signed in, then try again.',
            self::InvalidEmail => 'Enter a valid email address.',
            self::SaveConflict => 'The save changed or the upload expired. Check your garage before trying again.',
            self::StorageFull => 'This save would take your garage over 100 MB.',
            self::LastAdmin => 'This is the only admin account. Someone else has to become an admin first.',
            self::LinkExpired => 'This link no longer works. It was already used, or it is too old.',
            self::PasswordTooShort => 'Use at least 12 characters.',
            self::TooManyAttempts => 'Too many attempts. Wait a while, then try again.',
            self::WrongPassword => 'That is not the right password.',
            self::NoRace => 'No race is open at the moment.',
            self::AdminsCannotEnter => 'Admins can see the cave, so they cannot enter.',
            self::OtherBrainKind => 'This bot has another kind of brain than this race. It can fly in the next one.',
            self::SameBot => 'You have already sent this bot.',
            self::StillFlying => 'Your last bot is still flying.',
            self::AnswerFirst => 'First choose which run to keep.',
            self::NoTriesLeft => 'You have no tries left today.',
            self::NothingToChoose => 'There is nothing to choose anymore.',
            self::ServerError => 'Something went wrong. Your progress on this device is safe.',
            self::AccountsDisabled => 'Accounts are not open yet.',
            self::ChallengeClosed => 'The monthly challenge is not open yet.',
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
