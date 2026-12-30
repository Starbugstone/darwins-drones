#!/usr/bin/env python3
"""Independent checker for the sealed two-screen protocol, version 1.0.

    python3 check_scrolling.py guard (--native DIR | --wasm DIR)
    python3 check_scrolling.py study --native DIR (--wasm DIR | --no-wasm REASON)
                                     [--unblind] [--json NEW_FILE]

Recomputes every summary, choice, statistic and verdict from the raw rows. It runs
no game code, never writes to an evidence folder and needs only the standard library.

It is BLIND unless you pass --unblind: it then names what failed and where, and prints no
outcome. `guard` checks the format trials on known seeds. Those are never evidence, so
guard has no result to show.

Exit status: 0 = complete and consistent, whatever was found. 1 = something is missing or
wrong, so no conclusion is given. 2 = wrong usage.
"""

import argparse
import hashlib
import json
import math
import re
import struct
import sys
from collections import Counter, namedtuple
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

# -------------------------------------------------------------- identities

PLAN = "71b04c00d51f966431a6d664555cb295ef06e8585861c88a0b90faa331d19dab"
Commit = namedtuple("Commit", "commit tree parent")
# Exact revisions. A new commit needs a new identity sheet and an edit here.
NATIVE = Commit("5e68a83bc850786a9cb11698b7acade16a837bcb",
                "e87e3b8dc616fbff4fbfcab1c0f004f93500b5ed",
                "c741a27eaeca0980c2325993a0f07b5dd90ca736")
WASM = Commit("acd454ddd689ade94ee3a905239478c7566a646c",
              "907dccd466a7956f0638e6d14066bf4575ade186",
              "a65be8d004af34a66fa1b6122a4b6bf407ffc176")
SCRIPT_BASE = "a1746780aa43fb32ff9c23e76fc2843c160b37ad"  # Named in the Wasm log.
WASM_FILES = {
    "frozen.mjs": "ccdb00a5fe850feaad3ab8f5fd1a086f8180ad98311f32b80c8cf83dbc5d119e",
    "study.mjs": "2007900779157f8ebe3b5daaca3fe3719da61827077b10e662b86e39e61ff855",
    "route.mjs": "6d82723f670302c3f3e370afbfdf18e101f55008ccaae39a3e8c505b936520e2",
    "frozen.node.mjs": "d181dcbfb043b9cf8a065a6f47dda38dd133f65da7639a49e1308ee0cac366cb",
    "frozen.md": "0d075500c64a9c1f530c76ab07ca1ad25349b6989326ddbcb667a299177746f5",
}
RELEASE = {
    "commit": "049e35ec7026635af797f870275f78edff6576b6",
    "tree": "0380c992f21d7e07756b794dd7afc88c9b774eab",
    "wasm": "0e656c89ee1b73673e45040b0d8009ccce860bb9ab9a63563d77fd954c9ba2e6",
    "glue": "0e281edd74a69bd69a94c78326b94760bb258804518605f63f29a7db8c505789",
}
BUILD = "dd-experiment@0.1.0"
RULES = {
    "motion": 3, "input_order": 1, "generator": 4, "seed_schedule": 1, "evolution": 1,
    "rewards": 3, "layout": 1, "dimensions": [32, 24, 16, 12, 2], "parameters": 2990,
}

# ---------------------------------------------------------------- contract

POPULATION = 256  # The tests shrink this and replace the seeds.
SEEDS = [90_000_001 + 1_111_111 * i for i in range(16)]
FRESH = [[200_000_000 + 9 * i + j for j in range(1, 10)] for i in range(16)]
GENERATIONS, COURSES, OWN, WEIGHTS = 10, 3, 8, 2990
LIMIT_MS, GATE, FINISH, LENGTH = 12_000, 64.0, 123.0, 128.0
TERMS = ("finish", "progress", "checkpoint", "health", "time", "damage", "spin", "loss")
METRICS = ("completion", "progress", "meanHp")
STATS = ("trials", "completion", "progress", "meanHp", "medianMs")

# name: (preset, style, damage multiplier, inherits)
CONDITIONS = {
    "reference": ("balanced", "chamber", 1.0, True),
    "reward": ("balanced", "chamber", 3.0, True),
    "style": ("balanced", "gentle", 1.0, True),
    "random": ("balanced", "chamber", 1.0, False),
    "label": ("safety", "chamber", 1.0, True),  # First seed only.
}
CHAMPIONS = ("reference.first", "reference.final", "reward.final", "style.final",
             "random.best", "random.last", "random.rescored")
CLAIMS = [
    ["inheritance", "primary", [["reference.final", "random.rescored", "completion"],
                                ["reference.final", "random.best", "completion"]]],
    ["damage", "secondary", [["reward.final", "reference.final", "meanHp"]]],
    ["style", "secondary", [["style.final", "reference.final", "completion"]]],
]
EXPLORATORY = [["reference.final", "random.last", "completion"],
               ["reference.final", "reference.first", "completion"],
               ["random.best", "reference.first", "completion"],
               ["random.rescored", "reference.first", "completion"]]
ALPHA = Fraction(1, 60)  # p <= 0.05 / 3
FLOOR, CEILING = Fraction(1, 20), Fraction(19, 20)
T_975_15 = 2.131450

ARMS = ("first", "evolved", "random.best", "damage", "style")
WASM_PAIRS = [("random.best", "first"), ("evolved", "first"), ("evolved", "random.best"),
              ("damage", "evolved"), ("style", "evolved")]


class Malformed(Exception):
    """This log cannot be analysed further. Holds (where, detail)."""


class Problems:
    """`where` must never hold an outcome, because a blind report prints it."""

    def __init__(self):
        self.found = []

    def add(self, where, detail=""):
        self.found.append((where, detail))

    def need(self, ok, where, detail=""):
        if not ok:
            self.add(where, detail)

    def same(self, actual, expected, where, tol=1e-9):
        """Deep comparison. Integers, text, nulls and field names are exact."""
        if actual is expected:
            return
        if isinstance(expected, dict) and isinstance(actual, dict):
            for key in expected.keys() - actual.keys():
                self.add(f"{where}: missing field {key}")
            for key in actual.keys() - expected.keys():
                self.add(f"{where}: unexpected field")
            for key in expected.keys() & actual.keys():
                self.same(actual[key], expected[key], f"{where}.{key}", tol)
        elif isinstance(expected, (list, tuple)) and isinstance(actual, list):
            if len(actual) != len(expected):
                self.add(f"{where}: wrong number of entries", f"{len(actual)}, not {len(expected)}")
                return
            for i, (a, e) in enumerate(zip(actual, expected)):
                self.same(a, e, f"{where}[{i}]", tol)
        elif isinstance(expected, float) and type(actual) in (int, float):
            if not abs(actual - expected) <= tol * max(1.0, abs(expected)):
                self.add(f"{where} differs", f"recorded {actual!r}, recomputed {expected!r}")
        elif type(actual) is not type(expected) or actual != expected:
            self.add(f"{where} differs", f"recorded {actual!r}, expected {expected!r}"[:200])


# ------------------------------------------- seeded draws and fingerprints

MASK = 2**64 - 1
GAMMA = 0x9E3779B97F4A7C15
F32 = struct.Struct("<f")
POINT_SEVEN = F32.unpack(F32.pack(0.7))[0]
HEX16, HEX64 = re.compile(r"[0-9a-f]{16}"), re.compile(r"[0-9a-f]{64}")


def splitmix(start, index):
    """Draw `index`, counted from 1, of the generator started at `start`."""
    x = (start + index * GAMMA) & MASK
    x = ((x ^ (x >> 30)) * 0xBF58476D1CE4E5B9) & MASK
    x = ((x ^ (x >> 27)) * 0x94D049BB133111EB) & MASK
    return (x ^ (x >> 31)) >> 32


def caves(seed, tag, count):
    """Tags: 1 training, 2 validation, 3 replay, 4 test."""
    used, result = set(), []
    for index in range(1, count + 1):
        low = splitmix((tag << 32) | seed, index) & 0x0FFFFFFF
        while low in used:
            low = (low + 1) & 0x0FFFFFFF
        used.add(low)
        result.append((tag << 28) | low)
    return result


def fnv1a(data):
    value = 0xCBF29CE484222325
    for byte in data:
        value = ((value ^ byte) * 0x100000001B3) & MASK
    return f"{value:016x}"


@lru_cache(maxsize=None)
def fresh_id(seed, index):
    """Fingerprint of new pilot `index` (from 0) in an unbroken run of new pilots."""
    first = index * WEIGHTS + 1
    weights = (((splitmix(seed, first + i) >> 8) / 16777216.0 - 0.5) * POINT_SEVEN
               for i in range(WEIGHTS))
    return fnv1a(F32.pack(0.12) + b"".join(map(F32.pack, weights)))


# ------------------------------------------------------- outcomes and tests

Flight = namedtuple("Flight", "finished checkpoint progress hp ms spin")
TICK_MS = frozenset((tick * 1000 + 60) // 120 for tick in range(1, 1441))
# Pip starts at x = 4 to 7, so the join lies at this share of the route.
JOIN_LOW, JOIN_HIGH = 57 / 116 - 1e-6, 60 / 119 + 1e-6


def crashed(f):
    return f.hp == 0


def timed_out(f):
    return not f.finished and f.hp > 0


def cause(f):
    return "finish" if f.finished else "crash" if crashed(f) else "timeout"


def possible(f):
    number = (int, float)
    return (type(f.finished) is int and f.finished in (0, 1)
            and type(f.checkpoint) is int and f.checkpoint in (0, 1) and f.checkpoint >= f.finished
            and type(f.hp) is int and 0 <= f.hp <= 100 and type(f.ms) is int and f.ms in TICK_MS
            and type(f.progress) in number and 0 <= f.progress <= 1
            and type(f.spin) in number and 0 <= f.spin < math.inf
            and (f.progress >= JOIN_LOW if f.checkpoint else f.progress <= JOIN_HIGH)
            and (not f.finished or (f.hp > 0 and f.progress == 1 and f.ms < LIMIT_MS))
            and (not timed_out(f) or f.ms == LIMIT_MS))


def read_columns(columns, count, where):
    if type(columns) is not dict or columns.keys() != set(Flight._fields):
        raise Malformed(f"{where}: wrong columns", "")
    values = [columns[name] for name in Flight._fields]
    if any(type(v) is not list or len(v) != count for v in values):
        raise Malformed(f"{where}: every column needs {count} entries", "")
    flights = [Flight(*row) for row in zip(*values)]
    for i, flight in enumerate(flights):
        if not possible(flight):
            raise Malformed(f"{where}[{i}]: impossible flight", str(tuple(flight)))
    return flights


def median(ordered):
    k = len(ordered)
    return (ordered[(k - 1) // 2] + ordered[k // 2]) / 2 if k else None


def stats(flights):
    times, n = sorted(f.ms for f in flights if f.finished), len(flights)
    return {"trials": n, "completion": len(times) / n,
            "progress": math.fsum(f.progress for f in flights) / n,
            "meanHp": sum(f.hp for f in flights) / n, "medianMs": median(times)}


def reward(flights, damage=1.0):
    """Rewards from the sealed plan's prose. Two screens have one checkpoint."""
    n = len(flights)
    terms = {
        "finish": 1000.0 * sum(f.finished for f in flights) / n,
        "progress": 500.0 * math.fsum(f.progress for f in flights) / n,
        "checkpoint": 200.0 * sum(f.checkpoint for f in flights) / n,
        "health": 0.5 * sum(f.hp for f in flights if f.finished) / n,
        "time": -0.5 * sum(f.ms for f in flights) / 1000.0 / n,
        "damage": -0.5 * damage * sum(100 - f.hp for f in flights) / n,
        "spin": -1.5 * math.fsum(max(0.0, f.spin - 1.0) for f in flights) / n,
        "loss": -60.0 * sum(crashed(f) for f in flights) / n,
    }
    return {"total": math.fsum(terms.values()), "terms": terms}


def exact_means(flights):
    n = len(flights)
    return {"completion": Fraction(sum(f.finished for f in flights), n),
            "progress": sum((Fraction(f.progress) for f in flights), Fraction()) / n,
            "meanHp": Fraction(sum(f.hp for f in flights), n)}


def extreme_patterns(differences, slack=Fraction(0)):
    """Sign patterns at least as extreme as the observed one, ties included."""
    differences = [Fraction(d) for d in differences]
    scale = math.lcm(*(d.denominator for d in differences))
    sums = [0]
    for d in differences:
        whole = int(d * scale)
        sums = [s + whole for s in sums] + [s - whole for s in sums]
    limit = math.ceil(abs(sums[0]) - slack * scale)
    return sum(abs(s) >= limit for s in sums)


def sign_test(differences):
    """Exact two-sided sign test. Returns p, seeds up, seeds down and ties."""
    up, down = sum(d > 0 for d in differences), sum(d < 0 for d in differences)
    n = up + down
    tail = sum(math.comb(n, k) for k in range(min(up, down) + 1))
    return min(Fraction(1), Fraction(2 * tail, 2**n)), up, down, len(differences) - n


def t_interval(differences):
    """95% interval for the mean. Only the sealed 16 seeds have a t value here."""
    n = len(differences)
    if n != 16:
        return None
    values = [float(d) for d in differences]
    mean = math.fsum(values) / n
    deviation = math.sqrt(math.fsum((v - mean) ** 2 for v in values) / (n - 1))
    return [mean - T_975_15 * deviation / 4, mean + T_975_15 * deviation / 4]


def verdict_of(main, p, mean, completions):
    """Verdict of one contrast. `completions` are the two champions' overall rates."""
    if main == "completion" and (all(c < FLOOR for c in completions)
                                 or all(c > CEILING for c in completions)):
        return "uninformative"
    if p > ALPHA:
        return "notDetected"
    return "higher" if mean > 0 else "lower"


def claim_of(verdicts):
    """Every contrast of the claim must agree. One uninformative contrast decides it."""
    if "uninformative" in verdicts:
        return "uninformative"
    return verdicts[0] if len(set(verdicts)) == 1 else "notDetected"


def first_best(values):
    return max(range(len(values)), key=lambda i: (values[i], -i))


# ------------------------------------------------------------ reading files

def strict_json(line, kind):
    def pairs(items):
        if len({key for key, _ in items}) != len(items):
            raise ValueError("duplicate field")
        return dict(items)

    def constant(name):
        raise ValueError(f"{name} is not JSON")

    value = json.loads(line, object_pairs_hook=pairs, parse_constant=constant)
    if type(value) is not dict or type(value.get(kind)) is not str:
        raise ValueError("not a study row")
    return value


def read_text(folder, name):
    path = folder / name
    if not path.is_file():
        raise Malformed(f"{name} not supplied", "")
    try:
        return path.read_bytes().decode("utf-8")
    except UnicodeDecodeError as error:
        raise Malformed(f"{name} is not UTF-8", str(error)) from None


def read_rows(problems, lines, kind):
    rows = []
    for number, line in enumerate(lines, 1):
        try:
            rows.append(strict_json(line, kind))
        except (ValueError, RecursionError) as error:
            problems.add(f"row {number}: invalid JSON row", str(error))
    if len(rows) != len(lines):
        raise Malformed("some rows are unreadable, so nothing was analysed", "")
    return rows


def check_sequence(problems, rows, expected, fields):
    """Exactly the contracted rows, once each and in order."""
    def key(row):
        return tuple(repr(row[f]) if f in row else None for f in fields)

    def name(k):
        return " ".join(v.strip("'") for v in k if v is not None)[:120]

    actual, wanted = [key(r) for r in rows], [key(r) for r in expected]
    have, need = Counter(actual), Counter(wanted)
    for k, count in (need - have).items():
        problems.add(f"missing row: {name(k)}" + (f" x{count}" if count > 1 else ""))
    for k, count in (have - need).items():
        kind = "repeated" if k in need else "unexpected"
        problems.add(f"{kind} row: {name(k)}" + (f" x{count}" if count > 1 else ""))
    if have != need:
        raise Malformed("rows are incomplete or repeated, so nothing was analysed", "")
    if actual != wanted:
        raise Malformed("rows are out of order, so nothing was analysed", "")


def check_revision(problems, folder, bound, label):
    """First line of `revision`: git log -1 --format='%H %T %P'."""
    lines = read_text(folder, "revision").splitlines()
    problems.need(bool(lines) and lines[0] == " ".join(bound),
                  f"revision: not the bound {label} commit, tree and parent",
                  lines[0] if lines else "empty")
    return lines[1:]


def check_sums(problems, folder, needed):
    listed = {}
    for line in read_text(folder, "SHA256SUMS").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64}) [ *]([^/\\]+)", line)
        if not match or match[2] in listed:
            problems.add("SHA256SUMS: unreadable or repeated line", line[:120])
            continue
        listed[match[2]] = match[1]
        path = folder / match[2]
        problems.need(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == match[1],
                      f"SHA256SUMS: {match[2]} is missing or changed")
    for name in needed:
        problems.need(name in listed, f"SHA256SUMS does not list {name}")


# ------------------------------------------------------------ native study

NativeRun = namedtuple("NativeRun", "log test study evidence seeds others")


def native_run(mode):
    if mode == "guard":
        return NativeRun("trial", "tests::two_screens::trial", "twoScreensTrial",
                         "code check on known seeds, never evidence", GUARD_SEEDS, GUARD_OTHERS)
    return NativeRun("study", "tests::two_screens::study", "twoScreens",
                     "confirmatory, new seeds", SEEDS, sum(FRESH, []))


GUARD_SEEDS, GUARD_OTHERS = [1031, 2027], [3041]


def elites():
    return max(1, (POPULATION + 10) // 20)


def conditions_for(seeds, seed):
    return [name for name in CONDITIONS if name != "label" or seed == seeds[0]]


def native_sequence(seeds):
    rows = [{"row": "protocol"}]
    for seed in seeds:
        for name in conditions_for(seeds, seed):
            rows.append({"row": "condition", "seed": seed, "condition": name})
            rows += [{"row": "generation", "seed": seed, "condition": name, "round": r}
                     for r in range(1, GENERATIONS + 1)]
            if name != "reference":
                rows.append({"row": "divergence", "seed": seed, "condition": name})
        rows.append({"row": "randomSearch", "seed": seed})
    rows.append({"row": "manifest"})  # Every choice, before the first exam.
    rows += [{"row": "champion", "seed": s, "champion": c} for s in seeds for c in CHAMPIONS]
    rows += [{"row": "arm", "champion": c} for c in sorted(CHAMPIONS)]
    for claim, _, contrasts in CLAIMS:
        rows += [{"row": "contrast", "changed": a, "baseline": b} for a, b, _ in contrasts]
        rows.append({"row": "claim", "claim": claim})
    return rows + [{"row": "contrast", "changed": a, "baseline": b} for a, b, _ in EXPLORATORY]


Round = namedtuple("Round", "pilots ranked rewards flights winner training taped_same")


def check_group(problems, group, trials, where):
    """A summary whose flights are not in the log. Only its limits can be checked."""
    ok = type(group) is dict and group.keys() == set(STATS) and group["trials"] == trials
    if ok:
        finishes, health = group["completion"] * trials, group["meanHp"] * trials
        ok = (0 <= group["completion"] <= group["progress"] + 1e-9 and group["progress"] <= 1 + 1e-9
              and 0 <= group["meanHp"] <= 100 and abs(finishes - round(finishes)) < 1e-6
              and abs(health - round(health)) < 1e-6 and round(health) >= round(finishes)
              and (group["medianMs"] is None) == (round(finishes) == 0)
              and (group["medianMs"] is None or 0 < group["medianMs"] < LIMIT_MS))
    problems.need(ok, f"{where}: impossible summary", str(group)[:200])


def check_validation(problems, value, seed, where):
    problems.same(value["seeds"], caves(seed, 2, COURSES), f"{where}.seeds")
    problems.same([c["generation"] for c in value["champions"]], [1, GENERATIONS], where)
    problems.need(value.keys() == {"seeds", "initial", "champions"}, f"{where}: wrong fields")
    check_group(problems, value["initial"], POPULATION * COURSES, f"{where} initial")
    for c in value["champions"]:
        check_group(problems, c["stats"], COURSES, f"{where} champion {c['generation']}")


def check_round(problems, row, common, seed, name, number, training, before, reference):
    where = f"seed {seed} {name} round {number}"
    _, style, damage, inherit = CONDITIONS[name]
    flights = read_columns(row["flights"], POPULATION * COURSES, f"{where} flights")
    attempts = [tuple(flights[i:i + COURSES]) for i in range(0, len(flights), COURSES)]
    pilots = row["pilots"]
    if len(pilots) != POPULATION or not all(HEX16.fullmatch(p) for p in pilots):
        raise Malformed(f"{where}: bad pilot list", "")
    problems.need(len(set(pilots)) == POPULATION, f"{where}: repeated pilot")

    scores = [reward(a, damage) for a in attempts]
    rewards = [s["total"] for s in scores]
    before_rewards = len(problems.found)
    problems.same(row["rewards"], rewards, f"{where} rewards")
    if len(problems.found) != before_rewards:
        raise Malformed(f"{where}: rewards are wrong, so the choices cannot be checked", "")
    # Rank by the recorded values, now verified, to keep exact ties exact.
    order = sorted(range(POPULATION), key=lambda slot: (-row["rewards"][slot], slot))
    ranked, ranks = [pilots[slot] for slot in order], [0] * POPULATION
    for place, slot in enumerate(order, 1):
        ranks[slot] = place
    best, whole = scores[order[0]], stats(flights)

    # Breeding: elites first, newcomers last, matched across conditions.
    keep, kept = elites(), None
    if before:
        kept = len(set(pilots) & set(before[-1].pilots))
        if inherit:
            problems.need(pilots[:keep] == before[-1].ranked[:keep],
                          f"{where}: the leaders were not carried over unchanged")
            problems.need(kept == keep, f"{where}: wrong number of pilots carried over")
            if reference:
                problems.need(pilots[-keep:] == reference[number - 1].pilots[-keep:],
                              f"{where}: newcomers differ from the reference")
        else:
            earlier = {p for r in before for p in r.pilots}
            problems.need(not earlier & set(pilots), f"{where}: random search reused a pilot")

    versus, taped_same = None, None
    if reference:
        other, first = reference[number - 1], number == 1
        same_style = style == CONDITIONS["reference"][1]
        repeats = same_style and damage == 1.0 and (first or inherit)
        if first:
            problems.need(pilots == other.pilots, f"{where}: different starting pilots")
        if same_style:
            theirs = dict(zip(other.pilots, other.flights))
            problems.need(all(theirs.get(p, a) == a for p, a in zip(pilots, attempts)),
                          f"{where}: one pilot flew the same caves differently")
        if repeats:
            problems.need((pilots, ranked, attempts) == (other.pilots, other.ranked, other.flights),
                          f"{where}: does not repeat the reference")
        same = sum(a == b for x, y in zip(attempts, other.flights) for a, b in zip(x, y))
        taped_same = same
        if first and not same_style:
            # Round 1 digests also cover the path, which the rows leave out.
            taped_same = row["versusReference"]["sameFlights"]
            problems.need(type(taped_same) is int and 0 <= taped_same <= same,
                          f"{where}: sameFlights exceeds the flights with equal outcomes")
        controls = ["random draws"] * (first or inherit) + ["initial pilots"] * first
        controls += ["taped flights"] * (first and same_style) + ["whole round"] * repeats
        versus = {"controls": controls, "sameFlights": taped_same,
                  "sameRanks": sum(a == b for a, b in zip(ranked, other.ranked)),
                  "sharedPilots": len(set(pilots) & set(other.pilots))}

    final = number == GENERATIONS
    if final:
        check_validation(problems, row["validation"], seed, f"{where} validation")
    ordered = sorted(rewards)
    problems.same(row, {
        **common, "row": "generation", "seed": seed, "condition": name, "round": number,
        "caves": training[(number - 1) * COURSES:number * COURSES],
        "summary": {"best": best["total"], "median": median(ordered),
                    **{m: whole[m] for m in METRICS}, "terms": best["terms"],
                    "simulatedMs": sum(f.ms for f in flights)},
        "stats": whole, "validation": row["validation"] if final else None,
        # Validation of the first population and two winners, then two closing comparisons.
        "unscoredFlights": (POPULATION + 2) * COURSES + 2 * (1 + OWN) if final else 0,
        "versusReference": versus, "keptPilots": kept,
        "winner": {"slot": order[0], "pilot": ranked[0], "training": best},
        "pilots": pilots, "ranks": ranks, "rewards": row["rewards"], "flights": row["flights"],
    }, where)
    return Round(pilots, ranked, row["rewards"], attempts, order[0], best, taped_same)


def check_condition(problems, row, common, seed, name):
    preset, style, damage, inherit = CONDITIONS[name]
    ones = dict.fromkeys(TERMS, 1.0)
    bits = [struct.unpack("<Q", struct.pack("<d", damage if t == "damage" else 1.0))[0]
            for t in TERMS]
    problems.same(row, {
        **common, "row": "condition", "seed": seed, "condition": name, "inherit": inherit,
        "weights": {**ones, "damage": damage}, "originalWeights": ones,
        "engine": {
            "build": BUILD, "rules": RULES, "seed": seed,
            "random": (seed + POPULATION * WEIGHTS * GAMMA) & MASK, "generation": 1,
            "continued": False, "population": POPULATION, "generations": GENERATIONS,
            "visible": 0, "style": style, "route": {"version": 4, "seed": seed, "screens": 2},
            "preset": preset, "weights": bits,
        },
    }, f"seed {seed} {name} condition")


def check_divergence(problems, row, common, seed, name, run, reference):
    total = POPULATION * COURSES

    def first_other(part):
        return next((i for i, (a, b) in enumerate(zip(run, reference), 1) if part(a) != part(b)),
                    None)

    result = {
        "firstRoundWithOther": {
            "flights": next((i for i, r in enumerate(run, 1) if r.taped_same != total), None),
            "ranks": first_other(lambda r: r.ranked), "pilots": first_other(lambda r: r.pilots)},
        "ranksDifferOnSameFlights":
            run[0].taped_same == total and run[0].ranked != reference[0].ranked,
        "sameFinalWinner": run[-1].ranked[0] == reference[-1].ranked[0],
    }
    problems.same(row, {**common, "row": "divergence", "seed": seed, "condition": name, **result},
                  f"seed {seed} {name} divergence")
    return result


def check_random_search(problems, row, common, seed, run, training):
    """Returns the rounds, from 0, chosen by own reward and by all training caves."""
    finalists, rescored = [], []
    if len(row["finalists"]) != GENERATIONS:
        raise Malformed(f"seed {seed} randomSearch: wrong number of finalists", "")
    for number, (entry, now) in enumerate(zip(row["finalists"], run), 1):
        where = f"seed {seed} random finalist {number}"
        flights = read_columns(entry["flights"], len(training), f"{where} flights")
        pilot, own = now.ranked[0], (number - 1) * COURSES
        problems.need(tuple(flights[own:own + COURSES]) == now.flights[now.winner],
                      f"{where}: its own three caves went differently the second time")
        redrawn = fresh_id(seed, (number - 1) * POPULATION + now.winner)
        problems.need(redrawn == pilot, f"{where}: not the new network that the seed draws")
        again = reward(flights)
        problems.same(entry["rescored"], again, f"{where} rescored")
        rescored.append(entry["rescored"]["total"])
        finalists.append({"round": number, "pilot": pilot, "ownRoundReward": now.training["total"],
                          "rescored": again, "flights": entry["flights"]})
    problems.same(row, {**common, "row": "randomSearch", "seed": seed, "caves": training,
                        "extraFlights": GENERATIONS * len(training), "finalists": finalists},
                  f"seed {seed} randomSearch")
    return first_best([r.rewards[r.winner] for r in run]), first_best(rescored)


Exam = namedtuple("Exam", "seed flights paths pilot round ends")


def check_layouts(problems, row, seeds, others):
    """The log can only show that the runner's own layout digests never repeat."""
    exam = row["examLayouts"]
    seen = row["seenLayouts"]
    each = GENERATIONS * COURSES + COURSES + 1
    sizes = {"chamber": len(seeds) * each, "gentle": len(seeds) * each,
             "wasmRandom": len(others) * each}
    ok = (type(exam) is list and len(exam) == len(seeds) * OWN and type(seen) is dict
          and {k: len(v) for k, v in seen.items()} == sizes
          and all(type(d) is str and HEX16.fullmatch(d) for part in (exam, *seen.values())
                  for d in part))
    if not ok:
        problems.add("protocol: layout digests are missing or malformed")
        return
    problems.need(len(set(exam)) == len(exam), "protocol: an exam layout repeats")
    for name, digests in seen.items():
        problems.need(not set(exam) & set(digests), f"protocol: an exam layout is also in {name}")


def contrast_of(after, before, main, role):
    """The expected row and the exact values behind it. Champion lists are in seed order."""
    seeds, metrics, exact = [e.seed for e in after], {}, {}
    means = [[exact_means(e.flights) for e in side] for side in (after, before)]
    for metric in METRICS:
        values = [[m[metric] for m in side] for side in means]
        differences = [a - b for a, b in zip(*values)]
        patterns = extreme_patterns(differences, Fraction(1, 10**9) if metric == "progress"
                                    else Fraction(0))
        exact[metric] = {"differences": differences, "patterns": patterns,
                         "p": Fraction(patterns, 2 ** len(seeds)),
                         "mean": sum(differences) / len(seeds)}
        metrics[metric] = {
            "exploratory": role == "exploratory" or metric != main,
            "bySeed": [float(d) for d in differences], "mean": float(exact[metric]["mean"]),
            "seedsHigher": [s for s, d in zip(seeds, differences) if d > 0],
            "seedsLower": [s for s, d in zip(seeds, differences) if d < 0],
            "p": float(exact[metric]["p"])}
    rates = [sum(m["completion"] for m in side) / len(side) for side in means]
    verdict = None if role == "exploratory" else verdict_of(
        main, exact[main]["p"], exact[main]["mean"], rates)

    pairs = [list(zip(a.flights, b.flights)) for a, b in zip(after, before)]
    times = [[a.ms - b.ms for a, b in p if a.finished and b.finished] for p in pairs]
    row = {
        "row": "contrast", "role": role, "mainMetric": main, "verdict": verdict,
        "metrics": metrics,
        "differentPaths": [sum(x != y for x, y in zip(a.paths, b.paths))
                           for a, b in zip(after, before)],
        "differentEndings": [sum(cause(a) != cause(b) for a, b in p) for p in pairs],
        "finishesGained": [sum(a.finished > b.finished for a, b in p) for p in pairs],
        "finishesLost": [sum(a.finished < b.finished for a, b in p) for p in pairs],
        "finishMs": {"exploratory": True, "cavesBothFinished": [len(t) for t in times],
                     "bySeed": [sum(t) / len(t) if t else None for t in times]}}
    return row, {"seeds": seeds, "main": main, "role": role, "verdict": verdict, "exact": exact,
                 "rates": rates}


def check_champion(problems, row, common, seed, champion, winner, index, exam):
    where = f"seed {seed} {champion}"
    flights = read_columns(row["flights"], len(exam), f"{where} flights")
    paths, ends = row["paths"], row["ends"]
    if len(paths) != len(exam) or not all(HEX16.fullmatch(p) for p in paths):
        raise Malformed(f"{where}: bad path list", "")
    if ends.keys() != {"x", "y", "cause"} or any(len(v) != len(exam) for v in ends.values()):
        raise Malformed(f"{where}: bad ends", "")
    for i, (f, x, y, why) in enumerate(zip(flights, ends["x"], ends["y"], ends["cause"])):
        ok = (why == cause(f) and all(type(v) in (int, float) for v in (x, y))
              and 1.2 <= x <= LENGTH - 1.2 and 0 <= y <= 44 and (not f.finished or x >= FINISH))
        problems.need(ok, f"{where} ends[{i}]: impossible ending", f"{x}, {y}, {why}, {tuple(f)}")
    problems.same(row, {
        **common, "row": "champion", "seed": seed, "champion": champion, "round": index + 1,
        "pilot": winner.ranked[0], "training": winner.training, "stats": stats(flights),
        "checkpoints": sum(f.checkpoint for f in flights), "crashes": sum(map(crashed, flights)),
        "paths": paths, "flights": row["flights"], "ends": ends,
    }, where)
    return Exam(seed, flights, paths, row["pilot"], index + 1, ends)


def check_native_rows(problems, rows, run):
    seeds = run.seeds
    # The manifest and champion rows carry a chosen round. Check it later, by value.
    check_sequence(problems, [{k: v for k, v in r.items() if r["row"] == "generation" or k != "round"}
                              for r in rows], native_sequence(seeds),
                   ("row", "seed", "condition", "round", "champion", "changed", "baseline", "claim"))
    common = {"study": run.study, "protocolVersion": "1.0"}
    exam = [c for s in seeds for c in caves(s, 4, OWN)]
    source = iter(rows)
    head = next(source)
    problems.same(head, {
        **common, "row": "protocol", "evidence": run.evidence,
        "revision": NATIVE.commit, "planSha256": PLAN,
        "seeds": seeds, "wasmRandomSeeds": run.others, "population": POPULATION,
        "generations": GENERATIONS, "cavesPerRound": COURSES, "screens": 2,
        "routeSeed": "the seed that drew the cave", "examStyle": "chamber", "examCaves": exam,
        "examLayouts": head["examLayouts"], "seenLayouts": head["seenLayouts"],
        "claims": CLAIMS, "exploratory": EXPLORATORY,
        "test": "two-sided exact sign flip, one paired difference per seed",
        "assumes": "independent seeds, differences symmetric around zero without an effect",
        "alpha": 0.05 / 3, "uninformative": {"bothBelow": 0.05, "bothAbove": 0.95},
    }, "protocol")
    check_layouts(problems, head, seeds, run.others)

    out = {"exams": {c: [] for c in CHAMPIONS}, "divergence": {}, "contrasts": [], "claims": {}}
    chosen = []
    for seed in seeds:
        training, runs = caves(seed, 1, GENERATIONS * COURSES), {}
        for name in conditions_for(seeds, seed):
            check_condition(problems, next(source), common, seed, name)
            rounds = runs[name] = []
            for number in range(1, GENERATIONS + 1):
                rounds.append(check_round(problems, next(source), common, seed, name, number,
                                          training, rounds, runs["reference"] if name != "reference"
                                          else None))
            if name != "reference":
                out["divergence"][seed, name] = check_divergence(
                    problems, next(source), common, seed, name, rounds, runs["reference"])
        best, rescored = check_random_search(problems, next(source), common, seed,
                                             runs["random"], training)
        picks = {"reference.first": 0, "random.best": best, "random.rescored": rescored}
        for champion in CHAMPIONS:
            index = picks.get(champion, GENERATIONS - 1)
            # Keep only what the exam needs. The training flights can be freed.
            winner = runs[champion.split(".")[0]][index]._replace(flights=None, rewards=None)
            chosen.append((seed, champion, winner, index))

    problems.same(next(source), {**common, "row": "manifest", "champions": [
        {"seed": s, "champion": c, "round": i + 1, "pilot": w.ranked[0]} for s, c, w, i in chosen]},
        "manifest")
    same_pilot, same_path = {}, {}
    for seed, champion, winner, index in chosen:
        e = check_champion(problems, next(source), common, seed, champion, winner, index, exam)
        where = f"seed {seed} {champion}"
        if e.pilot in same_pilot:
            problems.need(same_pilot[e.pilot] == (e.flights, e.paths, e.ends),
                          f"{where}: the same pilot flew a different exam elsewhere")
        same_pilot[e.pilot] = (e.flights, e.paths, e.ends)
        for i, (path, flight) in enumerate(zip(e.paths, e.flights)):
            problems.need(same_path.setdefault((i, path), flight) == flight,
                          f"{where}: equal path digests with different outcomes")
        out["exams"][champion].append(e)

    for champion in sorted(CHAMPIONS):
        values = [stats(e.flights) for e in out["exams"][champion]]
        problems.same(next(source), {**common, "row": "arm", "champion": champion, **{
            m: {"bySeed": [v[m] for v in values], "mean": math.fsum(v[m] for v in values) / len(values)}
            for m in METRICS}}, f"arm {champion}")

    def contrast(changed, baseline, main, role):
        row, result = contrast_of(out["exams"][changed], out["exams"][baseline], main, role)
        problems.same(next(source), {**common, **row, "changed": changed, "baseline": baseline},
                      f"contrast {changed} - {baseline}")
        out["contrasts"].append({"changed": changed, "baseline": baseline, **result, "row": row})
        return result["verdict"]

    for claim, role, contrasts in CLAIMS:
        verdict = claim_of([contrast(*names, role) for names in contrasts])
        out["claims"][claim] = verdict
        problems.same(next(source), {**common, "row": "claim", "claim": claim, "role": role,
                                     "verdict": verdict}, f"claim {claim}")
    for names in EXPLORATORY:
        contrast(*names, "exploratory")
    return out


def check_native(problems, folder, mode):
    run = native_run(mode)
    check_revision(problems, folder, NATIVE, "native")
    if mode == "study":
        check_sums(problems, folder, ("revision", "git-status", "study.log", "study.err"))
        problems.need(read_text(folder, "git-status") == "", "git-status: the checkout was not clean")
    read_text(folder, f"{run.log}.err")
    lines = read_text(folder, f"{run.log}.log").split("\n")
    ran = [m[1] for line in lines if (m := re.match(r"test (\S+) \.\.\.", line))]
    problems.need(ran == [run.test], f"{run.log}.log: did not run exactly {run.test}")
    results = [line for line in lines if line.startswith("test result:")]
    problems.need(len(results) == 1 and results[0].startswith("test result: ok. 1 passed; 0 failed;"),
                  f"{run.log}.log: expected one passing test")
    problems.need(not any('"row":' in line and not line.startswith("{") for line in lines),
                  f"{run.log}.log: a row does not start its own line")
    rows = read_rows(problems, [line for line in lines if line.startswith("{")], "row")
    return check_native_rows(problems, rows, run)


# -------------------------------------------------------------- Wasm check

WasmRun = namedtuple("WasmRun", "log mode population seeds exams fresh")


def wasm_run(mode):
    if mode == "guard":
        return WasmRun("smoke", "--smoke", 16, [1031], [1031, 2027], [[2027]])
    return WasmRun("study", "--study", POPULATION, SEEDS, SEEDS, FRESH)


def wasm_counts(population):
    return {
        "contract": 1, "finishes": "inferred as round(completion * trials)",
        "training": {"trials": population * 3, "trialsFrom": "assumed"},
        "validationInitial": {"trials": population * 3, "trialsFrom": "reported"},
        "validationChampion": {"trials": 3, "trialsFrom": "reported"},
        "unseen": {"trials": 8, "trialsFrom": "reported"},
        "limits": [
            "A whole count is necessary, not proof. A ratio over another number of trials can "
            "also be whole.",
            "Training replies omit their trial count. It is the reported population times three "
            "caves by protocol.",
            "Replies omit the eight test cave seeds. Only the number of test trials is checked."],
    }


def wasm_sequence(run):
    rows = [{"type": "protocol"}, {"type": "locked"}]
    for seed, fresh in zip(run.seeds, run.fresh):
        rows += [{"type": "training", "seed": seed, "arm": a, "sessionSeed": seed}
                 for a in ("evolved", "damage", "style")]
        rows += [{"type": "training", "seed": seed, "arm": "fresh", "sessionSeed": f} for f in fresh]
        rows += [{"type": "exam", "seed": seed, "arm": a, "exam": e} for a in ARMS for e in run.exams]
        rows.append({"type": "paired", "seed": seed})
    return rows + [{"type": "complete"}]


def counted(problems, value, trials, where):
    """A summary with the finish and failure counts that the runner adds."""
    extra = {"finishes", "failures"}
    if type(value) is not dict or not extra < value.keys():
        raise Malformed(f"{where}: missing counts", "")
    check_group(problems, {k: v for k, v in value.items() if k in STATS}, trials, where)
    finishes = round(value["completion"] * trials)
    problems.same([value["finishes"], value["failures"]], [finishes, trials - finishes],
                  f"{where} counts")
    return finishes


def check_summary(problems, s, population, damage, where):
    """One training round. Its winner's terms must describe three possible flights."""
    trials = population * COURSES
    fields = {"best", "median", "terms", "simulatedMs", "trials", "finishes", "failures", *METRICS}
    if type(s) is not dict or s.keys() != fields or s["terms"].keys() != set(TERMS):
        raise Malformed(f"{where}: wrong summary fields", "")
    # The runner reports no training median of times.
    finished = round(s["completion"] * trials)
    counted(problems, {**s, "medianMs": 1.0 if finished else None}, trials, where)
    t = s["terms"]
    problems.same(s["best"], math.fsum(t.values()), f"{where} best")
    finishes, passes, losses = t["finish"] * 3 / 1000, t["checkpoint"] * 3 / 200, t["loss"] * -3 / 60
    health = 300 + t["damage"] * 6 / damage
    whole = all(abs(v - round(v)) < 1e-6 for v in (finishes, passes, losses, health))
    ok = (whole and 0 <= round(finishes) <= round(passes) <= 3
          and 0 <= round(losses) <= 3 - round(finishes)
          and 0 <= round(health) <= 100 * (3 - round(losses))
          and 0 <= t["health"] * 6 <= health + 1e-6
          and t["finish"] / 2 - 1e-9 <= t["progress"] <= 500 + 1e-9
          and -0.5 * LIMIT_MS / 1000 - 1e-9 <= t["time"] < 0 and t["spin"] <= 0
          and s["median"] <= s["best"]
          and type(s["simulatedMs"]) is int and trials * 8 <= s["simulatedMs"] <= trials * LIMIT_MS)
    problems.need(ok, f"{where}: impossible winner or totals", str(s)[:200])


def check_assessment(problems, value, session, where):
    """Eight exam flights and one replay of a frozen winner."""
    counted(problems, value["stats"], OWN, f"{where} stats")
    problems.need(value["stats"].keys() == {*STATS, "finishes", "failures"}, f"{where} stats: wrong fields")
    r = value["replay"]
    fields = {"seed", "finished", "checkpoint", "passedCheckpoints", "checkpointCount", "progress",
              "hp", "ms", "cause", "x", "y", "start", "courseSha256", "sha256"}
    if r.keys() != fields:
        raise Malformed(f"{where} replay: wrong fields", "")
    problems.same(r["seed"], caves(session, 3, 1)[0], f"{where} replay seed")
    f = Flight(int(r["finished"]), int(r["checkpoint"]), r["progress"], r["hp"], r["ms"], 0.0)
    x, y = r["start"]
    ok = (type(r["finished"]) is bool and type(r["checkpoint"]) is bool and possible(f)
          and r["checkpointCount"] == 1 and r["passedCheckpoints"] == int(r["checkpoint"])
          and r["cause"] == cause(f) and 4 <= x <= 7 and 0 <= y <= 44
          and 1.2 <= r["x"] <= LENGTH - 1.2 and 0 <= r["y"] <= 44
          and (not r["finished"] or r["x"] >= FINISH)
          and HEX64.fullmatch(r["courseSha256"]) and HEX64.fullmatch(r["sha256"]))
    problems.need(ok, f"{where} replay: impossible flight", str(r)[:200])


def pool(groups):
    trials, finishes = sum(g["trials"] for g in groups), sum(g["finishes"] for g in groups)
    return {"trials": trials, "finishes": finishes, "failures": trials - finishes,
            "completion": finishes / trials,
            **{m: math.fsum(g[m] for g in groups) / len(groups) for m in METRICS[1:]}}


def wasm_differences(results, cohort=False):
    rows = []
    for left, right in WASM_PAIRS:
        a, b = results[left], results[right]
        rates = [Fraction(v["finishes"], v["trials"]) for v in (a, b)]
        silent = cohort and verdict_of("completion", 1, 0, rates) == "uninformative"
        rows.append({"left": left, "right": right,
                     "completion": None if silent else a["completion"] - b["completion"],
                     "progress": a["progress"] - b["progress"], "meanHp": a["meanHp"] - b["meanHp"]})
    return rows


def check_wasm_training(problems, row, run, seed, arm, session):
    where = f"seed {seed} {arm} session {session}"
    rounds = 1 if arm == "fresh" else GENERATIONS
    damage = 3 if arm == "damage" else 1
    if len(row["summaries"]) != rounds:
        raise Malformed(f"{where}: wrong number of rounds", "")
    for i, s in enumerate(row["summaries"], 1):
        check_summary(problems, s, run.population, damage, f"{where} round {i}")
    expected = {
        "type": "training", "seed": seed, "arm": arm, "sessionSeed": session,
        "settings": {"population": run.population, "generations": GENERATIONS, "visible": 0,
                     "preset": "balanced", "style": "gentle" if arm == "style" else "chamber",
                     "route": {"version": 4, "screens": 2, "seed": session},
                     "weights": {**dict.fromkeys(TERMS, 1), "damage": damage}},
        "initialSha256": row["initialSha256"], "elapsedMs": row["elapsedMs"],
        "repliesSha256": row["repliesSha256"], "summaries": row["summaries"]}
    ok = (HEX64.fullmatch(row["initialSha256"]) and HEX64.fullmatch(row["repliesSha256"])
          and len(row["elapsedMs"]) == rounds
          and all(type(v) in (int, float) and v >= 0 for v in row["elapsedMs"]))
    problems.need(ok, f"{where}: bad hashes or timings")
    if arm != "fresh":
        expected |= {"validation": row["validation"], "original": row["original"]}
        v = row["validation"]
        problems.same(v["seeds"], caves(session, 2, COURSES), f"{where} validation.seeds")
        problems.same([c["generation"] for c in v["champions"]], [1, GENERATIONS], f"{where} validation")
        check_group(problems, v["initial"], run.population * COURSES, f"{where} validation initial")
        for c in v["champions"]:
            check_group(problems, c["stats"], COURSES, f"{where} validation champion")
        for side in ("early", "latest"):
            check_assessment(problems, row["original"][side], session, f"{where} original {side}")
        problems.need(row["original"]["early"]["replay"]["courseSha256"]
                      == row["original"]["latest"]["replay"]["courseSha256"],
                      f"{where}: the original replays used different courses")
    problems.same(row, expected, where)


def check_wasm_rows(problems, rows, lines, run, node):
    check_sequence(problems, rows, wasm_sequence(run), ("type", "seed", "arm", "sessionSeed", "exam"))
    source = iter(rows)
    head = next(source)
    problems.need(re.fullmatch(r"v24\.\d+\.\d+", head["node"]) and node in (None, head["node"]),
                  "protocol.node: not Node 24, or not the version in revision")
    problems.same(head, {
        "type": "protocol", "version": "1.0", "mode": run.mode, "population": run.population,
        "seeds": run.seeds, "exams": run.exams, "fresh": run.fresh, "arms": ARMS, "rules": RULES,
        "protocolSha256": PLAN, "scriptBase": SCRIPT_BASE, "release": RELEASE,
        "sources": [[f, WASM_FILES[f]] for f in ("frozen.mjs", "study.mjs", "route.mjs")],
        "node": head["node"], "counts": wasm_counts(run.population)}, "protocol")

    lock = next(source)
    # Hash the exact text, since number formats differ between languages.
    text = re.fullmatch(r'\{"type":"locked","selections":(\[.*\]),"sha256":"([0-9a-f]{64})"\}', lines[1])
    problems.need(text and hashlib.sha256(text[1].encode()).hexdigest() == text[2],
                  "locked: its digest does not cover the selections")
    problems.same([s["seed"] for s in lock["selections"]], run.seeds, "locked seeds")
    if len(lock["selections"]) != len(run.seeds):
        raise Malformed("locked: wrong number of selections", "")

    out = {"results": {a: [] for a in ARMS}, "seeds": run.seeds, "winners": {}}
    every_save, courses = Counter(), {}
    for seed, fresh, chosen in zip(run.seeds, run.fresh, lock["selections"]):
        where = f"seed {seed}"
        training = {}
        for arm in ("evolved", "damage", "style"):
            training[arm] = next(source)
            check_wasm_training(problems, training[arm], run, seed, arm, seed)
        for session in fresh:
            training[session] = next(source)
            check_wasm_training(problems, training[session], run, seed, "fresh", session)

        # The first round of reference and damage is the same pilots in the same caves.
        first, damage = (training[a]["summaries"][0] for a in ("evolved", "damage"))
        problems.same({k: damage[k] for k in (*METRICS, "simulatedMs")},
                      {k: first[k] for k in (*METRICS, "simulatedMs")},
                      f"{where} damage round 1 against the reference")
        problems.same(training["damage"]["validation"]["initial"],
                      training["evolved"]["validation"]["initial"],
                      f"{where} damage validation of the first pilots against the reference")

        # Join the lock to the training rows and repeat the choice.
        entrants = [(seed, training["evolved"])] + [(s, training[s]) for s in fresh]
        bests = [row["summaries"][0]["best"] for _, row in entrants]
        winner, winning = entrants[first_best(bests)]
        saves = chosen["checkpointSha256"]
        problems.same(chosen, {
            "seed": seed, "winner": winner,
            "rounds": [{"sessionSeed": s, "best": b} for (s, _), b in zip(entrants, bests)],
            "checkpointSha256": {**{a: saves.get(a) for a in ARMS},
                                 "first": training["evolved"]["initialSha256"],
                                 "random.best": winning["initialSha256"]}}, f"{where} locked")
        problems.need(all(type(v) is str and HEX64.fullmatch(v) for v in saves.values()),
                      f"{where} locked: a save hash is malformed")
        shared = winner == seed
        every_save.update(v for a, v in saves.items() if not (shared and a == "random.best"))
        out["winners"][seed] = winner

        originals = {"first": training["evolved"]["original"]["early"],
                     "evolved": training["evolved"]["original"]["latest"],
                     "damage": training["damage"]["original"]["latest"]}
        if shared:
            originals["random.best"] = originals["first"]
        results, blocks = {}, {}
        for arm in ARMS:
            blocks[arm] = []
            for exam in run.exams:
                row, at = next(source), f"{where} {arm} exam {exam}"
                own = exam == seed and arm in originals
                check_assessment(problems, row, exam, at)
                result = {"stats": row["stats"], "replay": row["replay"]}
                problems.same(row, {"type": "exam", "seed": seed, "arm": arm, "exam": exam,
                                    "originalMatch": True if own else None, **result}, at)
                if own:
                    problems.need(result == originals[arm], f"{at}: differs from the original winner")
                course = [row["replay"]["courseSha256"], row["replay"]["start"]]
                problems.need(courses.setdefault(exam, course) == course,
                              f"{at}: not the replay course that the others flew")
                blocks[arm].append(result)
            results[arm] = pool([b["stats"] for b in blocks[arm]])
            out["results"][arm].append(results[arm])
        if shared:
            problems.need(blocks["random.best"] == blocks["first"],
                          f"{where}: one save gave two different exams")
        problems.same(next(source), {"type": "paired", "seed": seed, "results": results,
                                     "differences": wasm_differences(results)}, f"{where} paired")
    problems.need(all(n == 1 for n in every_save.values()), "locked: two different saves share a hash")
    out["pooled"] = {a: pool(out["results"][a]) for a in ARMS}
    problems.same(next(source), {"type": "complete", "pooled": out["pooled"],
                                 "differences": wasm_differences(out["pooled"], True)}, "complete")
    return out


def check_wasm(problems, folder, mode):
    run = wasm_run(mode)
    rest = check_revision(problems, folder, WASM, "Wasm")
    hashes = {Path(m[2]).name: m[1] for line in rest
              if (m := re.fullmatch(r"([0-9a-f]{64}) [ *](.+)", line))}
    problems.need(hashes == WASM_FILES, "revision: the five script hashes are missing or different")
    node = rest[0] if rest and rest[0].startswith("v") else None
    problems.need(node is not None, "revision: the Node version is missing")
    if mode == "study":
        check_sums(problems, folder, ("revision", "study.jsonl", "study.err", "study.time"))
    problems.need(read_text(folder, f"{run.log}.err") == "", f"{run.log}.err is not empty")
    problems.need(re.search(r"^\s*Exit status: 0$", read_text(folder, f"{run.log}.time"), re.M),
                  f"{run.log}.time does not record exit status 0")
    text = read_text(folder, f"{run.log}.jsonl")
    problems.need(text.endswith("\n"), f"{run.log}.jsonl: the last line is cut off")
    lines = text.split("\n")[:-1] if text.endswith("\n") else text.split("\n")
    return check_wasm_rows(problems, read_rows(problems, lines, "type"), lines, run, node)


# ------------------------------------------------------------------ report

LABEL = {"completion": "completion", "progress": "progress", "meanHp": "mean HP"}
WORDS = {"higher": "higher", "lower": "lower", "notDetected": "not detected",
         "uninformative": "uninformative", None: "none, exploratory"}
CONCLUSION = {
    ("inheritance", "higher"): "**Inheritance finished more unseen caves than random search**, against "
                               "both opponents.",
    ("inheritance", "lower"): "**Random search finished more unseen caves than inheritance**, with both "
                              "ways of choosing its winner.",
    ("inheritance", "notDetected"): "**No advantage detected.** This does not show equality.",
    ("damage", "higher"): "**Damage ×3 left more HP on unseen caves.** Call it less damage, not better "
                          "flying, and read completion and progress beside it.",
    ("damage", "lower"): "**Damage ×3 left less HP on unseen caves.**",
    ("damage", "notDetected"): "**No change in HP detected.** This does not show equality.",
    ("style", "higher"): "**Training on Gentle turns finished more Open chamber caves.** This is "
                         "transfer to Open chamber, not the quality of Gentle turns.",
    ("style", "lower"): "**Training on Gentle turns finished fewer Open chamber caves.** This is "
                        "transfer to Open chamber, not the quality of Gentle turns.",
    ("style", "notDetected"): "**No change in completion detected.** This does not show equality.",
}
UNINFORMATIVE = ("**Uninformative.** Both champions of a contrast finished below 5% or above 95%, so "
                 "completion cannot separate them. No other outcome may replace it.")


def table(head, rows):
    lines = [head, ["---"] * len(head), *rows]
    return ["| " + " | ".join(map(str, line)) + " |" for line in lines] + [""]


def signed(metric, value):
    if metric == "meanHp":
        return f"{float(value):+.2f}"
    return f"{100 * float(value):+.2f} pp"


def seconds(value):
    return "" if value is None else f"{value / 1000:.2f} s"


def native_report(out):
    text = ["## Confirmatory native study", ""]
    for claim, role, _ in CLAIMS:
        verdict = out["claims"][claim]
        said = UNINFORMATIVE if verdict == "uninformative" else CONCLUSION[claim, verdict]
        text.append(f"- {claim.capitalize()}, {role}: {said}")
    text += ["", "Each seed is one sample. A contrast passes at p ≤ 0.05/3, at most 1,092 of 65,536 sign "
             "patterns. The sign test and the interval are sensitivity checks and change no verdict.", ""]
    rows = []
    for c in out["contrasts"]:
        e = c["exact"][c["main"]]
        p, up, down, ties = sign_test(e["differences"])
        interval = t_interval(e["differences"])
        rows.append([f"{c['changed']} − {c['baseline']}", LABEL[c["main"]], signed(c["main"], e["mean"]),
                     f"{e['patterns']:,}", f"{float(e['p']):.5f}", WORDS[c["verdict"]],
                     f"{up} up, {down} down, {ties} tied, p {float(p):.5f}",
                     " to ".join(signed(c["main"], v) for v in interval) if interval else ""])
    text += table(["Contrast", "Outcome", "Mean difference", "Patterns", "p", "Verdict", "Sign test",
                   "95% t interval"], rows)

    text += ["### Every champion on the same unseen caves", ""]
    rows = []
    for name in CHAMPIONS:
        exams = out["exams"][name]
        flights = [f for e in exams for f in e.flights]
        s, n = stats(flights), len(flights)
        rows.append([name, f"{sum(f.finished for f in flights)} / {n}", f"{100 * s['completion']:.2f}%",
                     f"{100 * s['progress']:.2f}%", f"{s['meanHp']:.2f}",
                     sum(map(crashed, flights)), sum(map(timed_out, flights)),
                     sum(f.checkpoint for f in flights), seconds(s["medianMs"])])
    text += table(["Champion", "Finishes", "Completion", "Progress", "Mean HP", "Crashes", "Timeouts",
                   "Checkpoints", "Median finish, finishers only"], rows)

    text += ["### Where failed flights ended", ""]
    rows = []
    for name in CHAMPIONS:
        for why in ("crash", "timeout"):
            xs = sorted(x for e in out["exams"][name] for x, c in zip(e.ends["x"], e.ends["cause"])
                        if c == why)
            rows.append([name, why, sum(x < GATE for x in xs), sum(GATE <= x < FINISH for x in xs),
                         sum(x >= FINISH for x in xs), f"{median(xs):.1f}" if xs else ""])
    text += table(["Champion", "Ending", "Before the join", "Second screen", "Past the finish line",
                   "Median x"], rows)

    text += ["### Differences by seed", "", "Declines are in bold.", ""]
    for c in out["contrasts"]:
        text += [f"**{c['changed']} − {c['baseline']}**", ""]
        rows = []
        for m in METRICS:
            e = c["exact"][m]
            shown = [f"**{signed(m, d)}**" if d < 0 else signed(m, d) for d in e["differences"]]
            rows.append([LABEL[m], *shown, signed(m, e["mean"]),
                         f"{float(e['p']):.5f}" + ("" if m == c["main"] and c["verdict"] else ", exploratory")])
        text += table(["Outcome", *c["seeds"], "Mean", "p"], rows)
        fell = c["row"]["metrics"][c["main"]]["seedsLower"]
        text += [f"Fell in {LABEL[c['main']]}: {', '.join(map(str, fell)) or 'no seed'}. Finishes gained "
                 f"{sum(c['row']['finishesGained'])}, lost {sum(c['row']['finishesLost'])}.", ""]

    changed = {name: [d for (_, n), d in out["divergence"].items() if n == name]
               for name in ("reward", "style")}
    text += ["### Did the setting change training?", "",
             "This is a separate question from the exam. Draws are matched within a seed.", ""]
    text += table(["Setting", "Seeds with another final winner", "Ranks changed on identical first flights"], [
        [name, f"{sum(not d['sameFinalWinner'] for d in ds)} of {len(ds)}",
         f"{sum(d['ranksDifferOnSameFlights'] for d in ds)} of {len(ds)}"] for name, ds in changed.items()])
    return text


def wasm_report(out, native):
    text = ["## Stock Wasm check, descriptive only", "",
            "No p value, interval or verdict applies here. It shares seeds, exam layouts and starting "
            "pilots with the native study, so it is not a replication and is never pooled with it. "
            "`random.rescored` cannot be run through the public API.", ""]
    text += table(["Champion", "Finishes", "Completion", "Progress", "Mean HP"], [
        [a, f"{p['finishes']} / {p['trials']}", f"{100 * p['completion']:.2f}%",
         f"{100 * p['progress']:.2f}%", f"{p['meanHp']:.2f}"] for a, p in out["pooled"].items()])
    text += ["Finish differences by seed, out of 128. Declines are in bold.", ""]
    rows = []
    for left, right in WASM_PAIRS:
        ds = [a["finishes"] - b["finishes"] for a, b in zip(out["results"][left], out["results"][right])]
        note = ""
        rates = [Fraction(out["pooled"][v]["finishes"], out["pooled"][v]["trials"]) for v in (left, right)]
        if verdict_of("completion", 1, 0, rates) == "uninformative":
            note = ", uninformative"
        rows.append([f"{left} − {right}", *(f"**{d}**" if d < 0 else f"{d:+d}" for d in ds),
                     f"{sum(ds):+d}{note}"])
    text += table(["Pair", *out["seeds"], "Total"], rows)
    for metric in METRICS[1:]:
        text += [f"{LABEL[metric].capitalize()} differences by seed.", ""]
        rows = []
        for left, right in WASM_PAIRS:
            ds = [a[metric] - b[metric] for a, b in zip(out["results"][left], out["results"][right])]
            rows.append([f"{left} − {right}", *(f"**{signed(metric, d)}**" if d < 0 else signed(metric, d)
                                               for d in ds), signed(metric, math.fsum(ds) / len(ds))])
        text += table(["Pair", *out["seeds"], "Mean"], rows)
    total = out["pooled"]["evolved"]["finishes"] - out["pooled"]["random.best"]["finishes"]
    ours = next(c for c in native["contrasts"] if c["baseline"] == "random.best")["exact"]["completion"]["mean"]
    if total * ours < 0:
        text += ["**Wasm points the other way from native against `random.best`. The native result did not "
                 "carry over to the shipped build.**", ""]
    return text


LIMITS = """## Limits

- The confirmatory result is for native Rust, this budget and these 128 layouts. Players use the Wasm.
- "Learning" here means inheritance and repeated selection. Weights never change during a flight, and
  nothing here tests whether memory helps.
- The p values assume independent seeds and differences symmetric around zero without an effect. Matching
  cannot guarantee that against random search. Exploratory p values are unadjusted.
- `random.rescored` had 300 extra flights per seed. Budgets match in scored flights, not in game time.
- Checked only as the runners report them: layout digests, path digests, validation, save hashes, and the
  reply and replay hashes. The logs lack the data to recompute those.
- Revisions rest on the `revision` file. The checker does not rerun the game or show its physics is right.
"""


def plain(value):
    if isinstance(value, Fraction):
        return float(value)
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    return [plain(v) for v in value] if isinstance(value, (list, tuple)) else value


def attempt(check, folder, mode):
    problems = Problems()
    try:
        return check(problems, folder, mode), problems.found
    except Malformed as error:
        problems.add(*error.args)
    except (KeyError, TypeError, ValueError, IndexError, AttributeError, StopIteration) as error:
        problems.add(f"cannot be analysed, {type(error).__name__}", str(error)[:200])
    return None, problems.found


def run(mode, native=None, wasm=None, no_wasm=None, unblind=False):
    """Returns the report, the JSON-ready results or None, and all problems by study."""
    found, results = {}, {}
    for name, check, folder in (("native", check_native, native), ("Wasm", check_wasm, wasm)):
        if folder is not None:
            results[name], found[name] = attempt(check, folder, mode)
    failed = any(found.values())
    text = [f"# Two-screen protocol 1.0, {'format trial' if mode == 'guard' else 'study'} check", ""]
    text += table(["Study", "Files and consistency"], [
        [name, f"{len(p)} problem(s)" if p else "passed"] for name, p in found.items()])
    for name, problems in found.items():
        if problems:
            text += [f"**{name}**", ""]
            text += [f"- {where}" + (f" ({detail})" if detail and unblind else "")
                     for where, detail in problems[:25]]
            text += [f"- and {len(problems) - 25} more"] * (len(problems) > 25) + [""]
    if mode == "guard":
        return "\n".join(text + ["Known seeds, never evidence. Outcomes are not shown.", ""]), None, found
    if no_wasm:
        text += [f"**No Wasm evidence.** Reason given: {no_wasm} Label any later Wasm run as unblinded.", ""]
    if failed:
        return "\n".join(text + ["**No conclusion.** The plan needs 16 complete seeds and a passing "
                                 "check.", ""]), None, found
    if not unblind:
        return "\n".join(text + ["Outcomes are hidden. Pass --unblind only after both raw logs are "
                                 "sealed.", ""]), None, found
    out = results["native"]
    text += native_report(out)
    if results.get("Wasm"):
        text += wasm_report(results["Wasm"], out)
    text.append(LIMITS)
    summary = {
        "planSha256": PLAN, "claims": out["claims"],
        "contrasts": [{
            **{k: c[k] for k in ("changed", "baseline", "main", "role", "verdict", "seeds", "rates")},
            "metrics": {m: {"bySeed": e["differences"], "mean": e["mean"], "patterns": e["patterns"],
                            "p": e["p"]} for m, e in c["exact"].items()},
            "signTestP": sign_test(c["exact"][c["main"]]["differences"])[0],
            "t95": t_interval(c["exact"][c["main"]]["differences"])} for c in out["contrasts"]],
        "champions": {name: [{"seed": e.seed, "round": e.round, "pilot": e.pilot, **stats(e.flights),
                              "crashes": sum(map(crashed, e.flights)),
                              "timeouts": sum(map(timed_out, e.flights))} for e in exams]
                      for name, exams in out["exams"].items()},
        "wasm": {"seeds": SEEDS, "results": results["Wasm"]["results"], "pooled": results["Wasm"]["pooled"],
                 "differences": wasm_differences(results["Wasm"]["pooled"])} if results.get("Wasm") else no_wasm}
    return "\n".join(text), plain(summary), found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("mode", choices=("guard", "study"))
    parser.add_argument("--native", type=Path, metavar="DIR")
    parser.add_argument("--wasm", type=Path, metavar="DIR")
    parser.add_argument("--no-wasm", metavar="REASON", help="why there is no Wasm evidence")
    parser.add_argument("--unblind", action="store_true", help="show outcomes and recorded values")
    parser.add_argument("--json", type=Path, metavar="NEW_FILE", help="needs --unblind, never overwrites")
    o = parser.parse_args()
    folders = [f for f in (o.native, o.wasm) if f]
    if o.mode == "guard" and (len(folders) != 1 or o.no_wasm or o.unblind or o.json):
        parser.error("guard takes one folder and shows no outcomes")
    if o.mode == "study" and (not o.native or bool(o.wasm) == bool((o.no_wasm or "").strip())):
        parser.error("study needs --native and either --wasm or --no-wasm with a reason")
    if not all(f.is_dir() for f in folders):
        parser.error("an evidence folder does not exist")
    if o.json:
        if not o.unblind:
            parser.error("--json needs --unblind")
        if o.json.exists() or any(o.json.resolve().is_relative_to(f.resolve()) for f in folders):
            parser.error("--json must be a new file outside the evidence folders")
    text, summary, found = run(o.mode, o.native, o.wasm, o.no_wasm, o.unblind)
    print(text)
    if o.json and summary:
        with o.json.open("x", encoding="utf-8") as file:
            json.dump(summary, file, indent=1, allow_nan=False)
            file.write("\n")
    return 1 if any(found.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
