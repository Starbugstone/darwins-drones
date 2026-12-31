<?php

/**
 * A mail server for CheckTest. It accepts one password and answers one connection at a time. The file CERTIFICATE.mode
 * can hold "no sign-in", "another sign-in" for one that Symfony doesn't know, or the number with which it refuses one.
 */
[, $address, $certificate, $user, $password] = $argv;
$server = stream_socket_server($address, context: stream_context_create(['ssl' => ['local_cert' => $certificate]]));
while (true) {
    if (!$visitor = @stream_socket_accept($server, -1)) {
        continue; // It didn't trust the certificate.
    }
    $mode = is_file("$certificate.mode") ? file_get_contents("$certificate.mode") : '';
    fwrite($visitor, "220 mail\r\n");
    while ($line = fgets($visitor)) {
        [$command, $rest] = explode(' ', trim($line), 2) + [1 => ''];
        fwrite($visitor, match ($command) {
            'EHLO' => match ($mode) {
                'no sign-in' => "250 mail\r\n",
                'another sign-in' => "250-mail\r\n250 AUTH GSSAPI\r\n",
                default => "250-mail\r\n250 AUTH PLAIN\r\n",
            },
            'AUTH' => '' !== $mode ? "$mode $user can't sign in now\r\n" : ($rest === 'PLAIN '.base64_encode("$user\0$user\0$password") ? "235 ok\r\n" : "535 $user has another password\r\n"),
            'QUIT' => "221 bye\r\n",
            'RSET' => "250 ok\r\n",
            default => "500 unexpected\r\n", // Such as MAIL. The check must send nothing.
        });
    }
}
