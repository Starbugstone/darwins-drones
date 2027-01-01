"""Summarise the matched flights in docs/training/checkpoint-reward.md."""

import csv
import itertools
import random
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

POPULATIONS = range(16)
BASES = range(4)
CARDS = ("explorer", "armour-hands", "explorer-finish", "explorer-gates")
FRESH = ("chamber", 2, "explorer")
CONTINUED = list(itertools.product(["gentle"], [2, 6], CARDS))


def load(directory):
    flights = defaultdict(list)
    for i in POPULATIONS:
        with (directory / f"{i:02}.csv").open(newline="") as file:
            for row in csv.DictReader(file):
                plan = (row["style"], int(row["screens"]), row["cards"])
                if int(row["population"]) != i or plan not in [FRESH, *CONTINUED]:
                    raise ValueError(f"Unexpected population or plan in {file.name}")
                key = (i, plan, int(row["tenths"]), int(row["generation"]))
                flights[key].append(row)

        # Every champion for this population must fly the same 16 practice seeds.
        caves = [r["cave"] for r in flights[i, FRESH, 0, 1]]
        if len(set(caves)) != 16 or len(caves) != 16:
            raise ValueError(f"Expected 16 distinct caves for population {i}")
        for key in itertools.product([i], [FRESH, *CONTINUED], BASES, [1, 6]):
            if [r["cave"] for r in flights[key]] != caves:
                raise ValueError(f"Unmatched flights at {key}")
    if len(flights) != len(POPULATIONS) * (1 + len(CONTINUED)) * len(BASES) * 2:
        raise ValueError("Unexpected baseline or generation")
    return flights


def sign_flip_p(deltas):
    """Two-sided test under independent, sign-symmetric population differences."""
    observed = abs(sum(deltas))
    totals = [0]
    for delta in deltas:
        if delta:
            totals = [total + change for total in totals for change in (delta, -delta)]
    return sum(abs(total) >= observed for total in totals) / len(totals)


def paired(deltas, attempts):
    """Resample whole populations, keeping every plan and cave together."""
    rng = random.Random(731)
    draws = sorted(
        100 * sum(rng.choices(deltas, k=len(deltas))) / attempts for _ in range(10000)
    )
    up = sum(d > 0 for d in deltas)
    down = sum(d < 0 for d in deltas)
    return (f"{100 * sum(deltas) / attempts:+.2f} [{draws[249]:+.2f}, {draws[9749]:+.2f}] "
            f"{up}/{len(deltas) - up - down}/{down}")


def report(flights, name, plans):
    def group(base, generation, population):
        return [r for p in plans for r in flights[population, p, base, generation]]

    def finishes(rows):
        return sum(int(r["finished"]) for r in rows)

    print(f"\n{name}  |  attempts per generation = {len(plans) * 16 * 16}")
    print("base  G1   G6   gates% progress% HP  median_s  jet_changes  "
          "finish difference vs 0 in pp [95% interval] up/tie/down")
    counts = []
    gate_counts = []
    for base in BASES:
        early = sum(finishes(group(base, 1, i)) for i in POPULATIONS)
        groups = [group(base, 6, i) for i in POPULATIONS]
        counts.append([finishes(g) for g in groups])
        rows = list(itertools.chain.from_iterable(groups))
        # Fifths of a course keep ties exact on both one- and five-gate routes.
        gate_counts.append([
            sum(5 * int(r["passed"]) // (int(r["screens"]) - 1) for r in g)
            for g in groups
        ])
        gates = sum(gate_counts[base]) / (5 * len(rows))
        progress = statistics.mean(float(r["progress"]) for r in rows)
        hp = statistics.mean(int(r["hp"]) for r in rows)
        changes = statistics.mean(float(r["jumpy"]) for r in rows)
        times = [int(r["ms"]) for r in rows if r["finished"] == "1"]
        seconds = f"{statistics.median(times) / 1000:.2f}" if times else "—"
        delta = [a - b for a, b in zip(counts[base], counts[0])]
        print(f"{base / 10:.1f} {early:4} {len(times):4} {100 * gates:7.2f} "
              f"{100 * progress:8.2f} {hp:5.1f} {seconds:>7} {changes:10.3f}   "
              f"{paired(delta, len(rows)) if base else ''}")
        if base:
            print(f"  G6 finish differences vs 0 by population {delta}, "
                  f"sign-flip p = {sign_flip_p(delta):.4f}")
            gate_delta = [a - b for a, b in zip(gate_counts[base], gate_counts[0])]
            print("  Gate share vs 0 in pp", paired(gate_delta, 5 * len(rows)))
        if len(plans) == 1:
            failures = [r for r in rows if r["finished"] == "0"]
            timeouts = sum(int(r["hp"]) > 0 for r in failures)
            stops = Counter(int(r["passed"]) for r in failures)
            damaged = sum(int(r["hp"]) < 100 for r in rows)
            print(f"  {damaged} flights with damage, {timeouts} timeouts, "
                  f"{len(failures) - timeouts} crashes. "
                  f"Failures by gates passed {dict(sorted(stops.items()))}")


def main(directory):
    flights = load(directory)
    report(flights, "Fresh Open chamber", [FRESH])
    report(flights, "All continued plans", CONTINUED)
    report(flights, "Continued with Explorer", [p for p in CONTINUED if p[2] != "armour-hands"])
    for screens in (2, 6):
        plans = [p for p in CONTINUED if p[1] == screens]
        report(flights, f"{screens} screens", plans)
        for plan in plans:
            report(flights, f"{screens} screens, {plan[2]}", [plan])


if __name__ == "__main__":
    main(Path(sys.argv[1]))
