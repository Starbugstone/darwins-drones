<?php

namespace App\Database;

/** The settings lead to a database that isn't this site's own. The message shows no setting. */
final class WrongDatabase extends \RuntimeException
{
}
