<?php

namespace App\Http;

/** What ProxyFinder can tell from the visits so far. */
enum ProxyAnswer
{
    case NoVisit;
    /** Only another device can tell more. */
    case OneDevice;
    case None;
    /** Both visits came through the same proxy, and the server can trust it. */
    case Found;
    /** The same, but it doesn't name the visitor in the way that the settings can use. */
    case Unusable;
    /** Each visit came through another proxy. So these are the devices' own, or the host has several. */
    case Several;
}
