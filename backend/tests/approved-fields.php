<?php

/*
 * Every field that may enter or leave the server. GateTest fails for a field that isn't here.
 *
 * Add a line only after you have checked the field against the two rules of the monthly challenge,
 * and name the new line in the pull request. The field's name doesn't matter. What counts is what a
 * player could claim or learn with it.
 *
 *  1. Official attempts run on the server only. So nothing that comes in may say how a flight went:
 *     no time, HP, gate, finish, distance or replay.
 *  2. The cave stays secret. So nothing that goes out may help to rebuild it: no seed, shape, size,
 *     position, distance, direction or picture.
 *
 * docs/monthly-championship.md#what-reaches-the-browser has the full list.
 */
return [
    'api_health accepts check',
    'api_health sends status',
];
