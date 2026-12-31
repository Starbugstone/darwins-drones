<?php

/**
 * A mail server for MailServer.php. It accepts one password, answers one connection at a time, and adds every email to
 * the file CERTIFICATE.box. The file CERTIFICATE.mode can make it misbehave:
 *   no sign-in          it offers none
 *   another sign-in     it offers one that Symfony doesn't know
 *   454                 it refuses the sign-in with this number
 *   recipient 550       it refuses every address with this number
 *   content 451         it takes the whole email, then refuses it with this number
 *   hang                it takes the whole email, then says nothing
 *   break               it takes the whole email, then closes the connection
 *   late break          the same, but its first word comes after two seconds
 */
[, $address, $certificate, $user, $password] = $argv;
$server = stream_socket_server($address, context: stream_context_create(['ssl' => ['local_cert' => $certificate]]));
while (true) {
    if (!$visitor = @stream_socket_accept($server, -1)) {
        continue; // It didn't trust the certificate.
    }
    $mode = is_file("$certificate.mode") ? file_get_contents("$certificate.mode") : '';
    [$refuses, $code] = preg_match('/^(sign-in|recipient|content) (\d{3})$/', ctype_digit($mode) ? "sign-in $mode" : $mode, $words) ? [$words[1], $words[2]] : ['', ''];
    'late break' === $mode && sleep(2);
    @fwrite($visitor, "220 mail\r\n");
    while ($line = @fgets($visitor)) {
        [$command, $rest] = explode(' ', trim($line), 2) + [1 => ''];
        @fwrite($visitor, match ($command) {
            'EHLO' => match ($mode) {
                'no sign-in' => "250 mail\r\n",
                'another sign-in' => "250-mail\r\n250 AUTH GSSAPI\r\n",
                default => "250-mail\r\n250 AUTH PLAIN\r\n",
            },
            'AUTH' => 'sign-in' === $refuses || 'another sign-in' === $mode ? "$code $user can't sign in now\r\n" : ($rest === 'PLAIN '.base64_encode("$user\0$user\0$password") ? "235 ok\r\n" : "535 $user has another password\r\n"),
            'MAIL', 'RSET', 'NOOP' => "250 ok\r\n",
            'RCPT' => 'recipient' === $refuses ? "$code no $rest here\r\n" : "250 ok\r\n",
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
            if ('hang' === $mode) {
                fgets($visitor); // Until the other side gives up.
            }
            if (\in_array($mode, ['hang', 'break', 'late break'], true)) {
                break;
            }
            @fwrite($visitor, 'content' === $refuses ? "$code not this one: ".trim(explode("\r\n\r\n", $email)[1])."\r\n" : "250 ok\r\n");
        }
    }
    fclose($visitor);
}
