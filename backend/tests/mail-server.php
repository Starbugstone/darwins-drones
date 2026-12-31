<?php

/**
 * A mail server for MailServer.php. It accepts one password, answers one connection at a time, and adds every email to
 * the file CERTIFICATE.box. As Exim does, it refuses a second MAIL until the first one has its email or a RSET.
 * The file CERTIFICATE.mode can make it misbehave. With several lines, each is for one connection, and the last one stays:
 *   no sign-in          it offers none
 *   another sign-in     it offers one that Symfony doesn't know
 *   454                 it refuses the sign-in with this number
 *   sender 550          it refuses emails from this account with this number
 *   late sender 550     the same, but it says so only at the recipient, as Exim does
 *   recipient 550       it refuses every address but the sender's own with this number
 *   only a@b.test       it refuses every address but this one and the sender's own with 550
 *   not a@b.test        it refuses only this address and the sender's own, with 550
 *   recipient ?         it refuses every address with 550, and closes the connection if it's asked for the sender's own
 *   break at DATA       it closes the connection instead of an answer to this command. MAIL and RCPT work too.
 *   hang at DATA        it gives no answer to this command, nor to any later one
 *   content 451         it takes the whole email, then refuses it with this number
 *   slow                it takes the whole email, then thinks for twelve seconds
 *   hang                it takes the whole email, then says nothing
 *   drip                it takes the whole email, then sends another piece of its answer every second, without end
 *   break               it takes the whole email, then closes the connection
 *   late break          the same, but its first word comes after two seconds
 */
[, $address, $certificate, $user, $password] = $argv;
$server = stream_socket_server($address, context: stream_context_create(['ssl' => ['local_cert' => $certificate]]));
while (true) {
    if (!$visitor = @stream_socket_accept($server, -1)) {
        continue; // It didn't trust the certificate.
    }
    [$mode, $next] = explode("\n", is_file("$certificate.mode") ? file_get_contents("$certificate.mode") : '', 2) + [1 => null];
    null === $next || file_put_contents("$certificate.mode", $next);
    [$refuses, $code] = preg_match('/^(sign-in|sender|late sender|recipient|content) (\d{3})$/', ctype_digit($mode) ? "sign-in $mode" : $mode, $words) ? [$words[1], $words[2]] : ['', ''];
    'late break' === $mode && sleep(2);
    @fwrite($visitor, "220 mail\r\n");
    $own = null; // The sender's own address, as RCPT would name it.
    while ($line = @fgets($visitor)) {
        [$command, $rest] = explode(' ', trim($line), 2) + [1 => ''];
        if ("hang at $command" === $mode) {
            while (fgets($visitor)); // Until the other side gives up.
        }
        $second = 'MAIL' === $command && null !== $own;
        $own = match ($command) {
            'MAIL' => $own ?? ('sender' === $refuses ? null : str_replace('FROM', 'TO', $rest)),
            'RSET', 'DATA' => null,
            default => $own,
        };
        if (\in_array($mode, ["hang at $command", "break at $command"], true) || 'recipient ?' === $mode && 'RCPT' === $command && $own === $rest) {
            break;
        }
        @fwrite($visitor, match ($command) {
            'EHLO' => match ($mode) {
                'no sign-in' => "250 mail\r\n",
                'another sign-in' => "250-mail\r\n250 AUTH GSSAPI\r\n",
                default => "250-mail\r\n250 AUTH PLAIN\r\n",
            },
            'AUTH' => 'sign-in' === $refuses || 'another sign-in' === $mode ? "$code $user can't sign in now\r\n" : ($rest === 'PLAIN '.base64_encode("$user\0$user\0$password") ? "235 ok\r\n" : "535 $user has another password\r\n"),
            'MAIL' => match (true) {
                $second => "503 there is a sender already\r\n",
                'sender' === $refuses => "$code not from $rest\r\n",
                default => "250 ok\r\n",
            },
            'RSET', 'NOOP' => "250 ok\r\n",
            'RCPT' => match (true) {
                'late sender' === $refuses, 'recipient' === $refuses && $own !== $rest => "$code no $rest here\r\n",
                'recipient ?' === $mode,
                str_starts_with($mode, 'only ') && !\in_array($rest, [$own, 'TO:<'.substr($mode, 5).'>'], true),
                str_starts_with($mode, 'not ') && \in_array($rest, [$own, 'TO:<'.substr($mode, 4).'>'], true) => "550 no $rest here\r\n",
                default => "250 ok\r\n",
            },
            'DATA' => "354 go on\r\n",
            'QUIT' => "221 bye\r\n",
            default => "500 unexpected\r\n",
        });
        if ('DATA' === $command) {
            $email = '';
            while (($line = fgets($visitor)) && ".\r\n" !== $line) {
                $email .= $line;
            }
            file_put_contents("$certificate.box", $email."\0", \FILE_APPEND);
            'slow' === $mode && sleep(12);
            while ('drip' === $mode && @fwrite($visitor, "250-not yet\r\n")) {
                sleep(1);
            }
            if ('hang' === $mode) {
                fgets($visitor); // Until the other side gives up.
            }
            if (\in_array($mode, ['hang', 'drip', 'break', 'late break'], true)) {
                break;
            }
            @fwrite($visitor, 'content' === $refuses ? "$code not this one: ".trim(explode("\r\n\r\n", $email)[1])."\r\n" : "250 ok\r\n");
        }
    }
    fclose($visitor);
}
