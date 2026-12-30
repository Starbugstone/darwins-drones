"""Tests for check_scrolling.py. Run: python3 -B -m unittest test_check_scrolling

Everything that looks like a study here is SYNTHETIC: invented pilots, invented outcomes
and invented seeds. No number below is a finding about the game. Temporary folders delete
themselves. The seeds of the real plan appear only in the comparison with its sealed lists.
"""

import copy
import functools
import hashlib
import io
import itertools
import json
import random
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from fractions import Fraction
from pathlib import Path
from unittest import mock

import check_scrolling as check

REAL_SEEDS, REAL_FRESH = check.SEEDS, check.FRESH
check.POPULATION = 16  # Small, but every contracted row is present.
check.SEEDS = list(range(11, 27))
check.FRESH = [[100 + 9 * i + j for j in range(9)] for i in range(16)]
check.GUARD_SEEDS, check.GUARD_OTHERS = [31, 32], [33]
SIZE, KEEP = 16, 1


# ------------------------------------------------------ synthetic evidence
# Written apart from the checker. It shares only the seeded draws, which
# SealedPlan compares with the sealed lists and earlier game values.

def rng(*key):
    return random.Random(hashlib.sha256(repr(key).encode()).digest())


def digest(*key, size=16):
    return hashlib.sha256(repr(key).encode()).hexdigest()[:size]


@functools.lru_cache(maxsize=None)
def fly(key, skill, cave, style):
    r = rng("flight", key, cave, style)
    single = lambda v: check.F32.unpack(check.F32.pack(v))[0]
    spin = single(r.random() * 3)
    if r.random() < skill:
        f = {"finished": 1, "checkpoint": 1, "progress": 1.0, "hp": r.randrange(20, 101)}
        tick, end = r.randrange(300, 1440), (123.25, 20.5)
    else:
        passed, tick = int(r.random() < 0.4), r.choice([1440, r.randrange(200, 1440)])
        f = {"finished": 0, "checkpoint": passed, "hp": r.randrange(1, 100) if tick == 1440 else 0,
             "progress": single(0.51 + r.random() * 0.4 if passed else r.random() * 0.48)}
        end = (70.5 if passed else 40.25, 20.5)
    return {**f, "ms": (tick * 1000 + 60) // 120, "spin": spin}, end


def score(flights, damage):
    n = len(flights)
    mean = lambda value: sum(map(value, flights)) / n
    terms = {
        "finish": 1000 * mean(lambda f: f["finished"]), "progress": 500 * mean(lambda f: f["progress"]),
        "checkpoint": 200 * mean(lambda f: f["checkpoint"]),
        "health": 0.5 * mean(lambda f: f["hp"] * f["finished"]), "time": -0.0005 * mean(lambda f: f["ms"]),
        "damage": damage * -0.5 * (100 - mean(lambda f: f["hp"])),
        "spin": -1.5 * mean(lambda f: max(f["spin"] - 1, 0)), "loss": -60 * mean(lambda f: f["hp"] == 0)}
    return {"total": sum(terms.values()), "terms": terms}


def middle(values):
    v = sorted(values)
    return (v[(len(v) - 1) // 2] + v[len(v) // 2]) / 2 if v else None


def summarise(flights):
    n = len(flights)
    return {"trials": n, "completion": sum(f["finished"] for f in flights) / n,
            "progress": sum(f["progress"] for f in flights) / n, "meanHp": sum(f["hp"] for f in flights) / n,
            "medianMs": middle([f["ms"] for f in flights if f["finished"]])}


def columns(flights):
    return {k: [f[k] for f in flights] for k in flights[0]}


def newcomer(seed, index):
    return ("new", seed, index), rng("skill", seed, index).random() * 0.4


@functools.lru_cache(maxsize=None)
def evolve(seed, style="chamber", damage=1.0, inherit=True, last=10):
    rounds, ranked = [], None
    training = check.caves(seed, 1, 30)
    for number in range(1, last + 1):
        pilots = []
        for slot in range(SIZE):
            draws = rng("breed", seed, number, slot)
            if ranked is None or not inherit:
                pilots.append(newcomer(seed, (number - 1) * SIZE + slot))
            elif slot < KEEP:
                pilots.append(ranked[slot])
            elif slot >= SIZE - KEEP:
                pilots.append(newcomer(seed, 10**6 + number * SIZE + slot))
            else:
                key, skill = ranked[min(draws.sample(range(SIZE), 5))]
                pilots.append((("child", digest(key), seed, number, slot),
                               min(0.95, skill + draws.uniform(-0.04, 0.12))))
        batch = training[(number - 1) * 3:number * 3]
        flights = [[fly(*p, c, style)[0] for c in batch] for p in pilots]
        scores = [score(f, damage) for f in flights]
        order = sorted(range(SIZE), key=lambda s: (-scores[s]["total"], s))
        ranked = [pilots[s] for s in order]
        rounds.append({"pilots": pilots, "ranked": ranked, "flights": flights, "scores": scores,
                       "order": order, "batch": batch})
    return rounds


def argbest(values):
    return values.index(max(values))


def training_summary(r):
    flat, best = sum(r["flights"], []), r["scores"][r["order"][0]]
    s = summarise(flat)
    return {"best": best["total"], "median": middle([x["total"] for x in r["scores"]]),
            **{m: s[m] for m in check.METRICS}, "terms": best["terms"],
            "simulatedMs": sum(f["ms"] for f in flat)}


def validation(seed, rounds, style):
    batch = check.caves(seed, 2, 3)
    group = lambda pilots: summarise([fly(*p, c, style)[0] for p in pilots for c in batch])
    return {"seeds": batch, "initial": group(rounds[0]["pilots"]), "champions": [
        {"generation": g, "stats": group([rounds[g - 1]["ranked"][0]])} for g in (1, 10)]}


def flips(d):
    seen, sums = abs(sum(d)) - 1e-9, [0.0]
    for x in d:
        sums = [s + v for s in sums for v in (x, -x)]
    return sum(abs(s) >= seen for s in sums) / 2 ** len(d)


def native_rows(study, evidence, seeds, others):
    rows = []
    a = lambda **row: rows.append({**row, "study": study, "protocolVersion": "1.0"})
    exam = [(s, c) for s in seeds for c in check.caves(s, 4, 8)]
    places = lambda who, style: [digest(style, s, i) for s in who for i in range(34)]
    a(row="protocol", evidence=evidence, revision=check.NATIVE.commit, planSha256=check.PLAN, seeds=seeds,
      wasmRandomSeeds=others, population=SIZE, generations=10, cavesPerRound=3, screens=2,
      routeSeed="the seed that drew the cave", examStyle="chamber", examCaves=[c for _, c in exam],
      examLayouts=[digest("exam", c) for c in exam], claims=check.CLAIMS, exploratory=check.EXPLORATORY,
      seenLayouts={"chamber": places(seeds, "chamber"), "gentle": places(seeds, "gentle"),
                   "wasmRandom": places(others, "chamber")},
      test="two-sided exact sign flip, one paired difference per seed",
      assumes="independent seeds, differences symmetric around zero without an effect", alpha=0.05 / 3,
      uninformative={"bothBelow": 0.05, "bothAbove": 0.95})
    chosen = []
    for position, seed in enumerate(seeds):
        reference, search = evolve(seed), evolve(seed, inherit=False)
        real = {("new", seed, n * SIZE + r["order"][0]): check.fresh_id(seed, n * SIZE + r["order"][0])
                for n, r in enumerate(search)}
        ident = lambda p: real.get(p[0]) or digest(p[0])
        runs = {"reference": reference, "reward": evolve(seed, damage=3.0), "style": evolve(seed, style="gentle"),
                "random": search, **({"label": reference} if position == 0 else {})}
        for cond, rounds in runs.items():
            preset, style, damage, inherit = check.CONDITIONS[cond]
            ones = dict.fromkeys(check.TERMS, 1.0)
            one, three = 4607182418800017408, 4613937818241073152
            a(row="condition", seed=seed, condition=cond, inherit=inherit, weights={**ones, "damage": damage},
              originalWeights=ones, engine={
                  "build": check.BUILD, "rules": check.RULES, "seed": seed, "generation": 1,
                  "random": (seed + SIZE * 2990 * check.GAMMA) % 2**64, "continued": False,
                  "population": SIZE, "generations": 10, "visible": 0, "style": style, "preset": preset,
                  "route": {"version": 4, "seed": seed, "screens": 2},
                  "weights": [three if t == "damage" and damage == 3 else one for t in check.TERMS]})
            apart, before = [], None
            for number, (r, ref) in enumerate(zip(rounds, reference), 1):
                ids, ranked = [ident(p) for p in r["pilots"]], [ident(p) for p in r["ranked"]]
                ref_ids, ref_ranked = [ident(p) for p in ref["pilots"]], [ident(p) for p in ref["ranked"]]
                flat, ref_flat = sum(r["flights"], []), sum(ref["flights"], [])
                same, first, same_style = sum(x == y for x, y in zip(flat, ref_flat)), number == 1, style == "chamber"
                controls = [n for n, on in (
                    ("random draws", first or inherit), ("initial pilots", first),
                    ("taped flights", first and same_style),
                    ("whole round", same_style and damage == 1 and (first or inherit))) if on]
                versus = None if cond == "reference" else {
                    "controls": controls, "sameFlights": same,
                    "sameRanks": sum(x == y for x, y in zip(ranked, ref_ranked)),
                    "sharedPilots": sum(i in ref_ids for i in ids)}
                apart.append((same != len(flat), ranked != ref_ranked, ids != ref_ids))
                a(row="generation", seed=seed, condition=cond, round=number, caves=r["batch"],
                  summary=training_summary(r), stats=summarise(flat),
                  validation=validation(seed, rounds, style) if number == 10 else None,
                  unscoredFlights=0 if number < 10 else SIZE * 3 + 6 + 18, versusReference=versus,
                  keptPilots=None if before is None else sum(i in before for i in ids),
                  winner={"slot": r["order"][0], "pilot": ranked[0], "training": r["scores"][r["order"][0]]},
                  pilots=ids, ranks=[r["order"].index(s) + 1 for s in range(SIZE)],
                  rewards=[s["total"] for s in r["scores"]], flights=columns(flat))
                before = ids
            if cond != "reference":
                firsts = [next((i for i, v in enumerate(apart, 1) if v[k]), None) for k in range(3)]
                a(row="divergence", seed=seed, condition=cond,
                  firstRoundWithOther=dict(zip(("flights", "ranks", "pilots"), firsts)),
                  ranksDifferOnSameFlights=not apart[0][0] and apart[0][1],
                  sameFinalWinner=ident(rounds[-1]["ranked"][0]) == ident(reference[-1]["ranked"][0]))
        training, finalists = check.caves(seed, 1, 30), []
        for number, r in enumerate(search, 1):
            flights = [fly(*r["ranked"][0], c, "chamber")[0] for c in training]
            finalists.append({"round": number, "pilot": ident(r["ranked"][0]), "rescored": score(flights, 1.0),
                              "ownRoundReward": r["scores"][r["order"][0]]["total"], "flights": columns(flights)})
        a(row="randomSearch", seed=seed, caves=training, extraFlights=300, finalists=finalists)
        picks = {"reference.first": 0, "random.best": argbest([f["ownRoundReward"] for f in finalists]),
                 "random.rescored": argbest([f["rescored"]["total"] for f in finalists])}
        for champion in check.CHAMPIONS:
            index = picks.get(champion, 9)
            r = runs[champion.split(".")[0]][index]
            chosen.append((seed, champion, index, r, ident(r["ranked"][0])))
    a(row="manifest", champions=[{"seed": s, "champion": c, "round": i + 1, "pilot": p}
                                 for s, c, i, _, p in chosen])
    exams = {c: [] for c in check.CHAMPIONS}
    for seed, champion, index, r, pilot in chosen:
        flown = [fly(*r["ranked"][0], c, "chamber") for _, c in exam]
        flights = [f for f, _ in flown]
        paths = [digest("path", pilot, c) for c in exam]
        exams[champion].append((flights, paths))
        a(row="champion", seed=seed, champion=champion, round=index + 1, pilot=pilot,
          training=r["scores"][r["order"][0]], stats=summarise(flights),
          checkpoints=sum(f["checkpoint"] for f in flights), crashes=sum(f["hp"] == 0 for f in flights),
          paths=paths, flights=columns(flights),
          ends={"x": [e[0] for _, e in flown], "y": [e[1] for _, e in flown], "cause": [
              "finish" if f["finished"] else "timeout" if f["hp"] else "crash" for f in flights]})
    count = len(seeds)
    for champion in sorted(exams):
        got = [summarise(f) for f, _ in exams[champion]]
        a(row="arm", champion=champion, **{m: {"bySeed": [g[m] for g in got], "mean": sum(g[m] for g in got) / count}
                                           for m in check.METRICS})

    def contrast(changed, baseline, main, role):
        x, y = exams[changed], exams[baseline]
        metrics, rates = {}, [sum(summarise(f)["completion"] for f, _ in side) / count for side in (x, y)]
        for m in check.METRICS:
            d = [summarise(p[0])[m] - summarise(q[0])[m] for p, q in zip(x, y)]
            metrics[m] = {"exploratory": role == "exploratory" or m != main, "bySeed": d, "mean": sum(d) / count,
                          "seedsHigher": [s for s, v in zip(seeds, d) if v > 0],
                          "seedsLower": [s for s, v in zip(seeds, d) if v < 0], "p": flips(d)}
        extreme = max(rates) < 0.05 or min(rates) > 0.95
        verdict = ("uninformative" if main == "completion" and extreme else
                   "notDetected" if metrics[main]["p"] > 0.05 / 3 else
                   "higher" if metrics[main]["mean"] > 0 else "lower")
        pairs = [list(zip(p[0], q[0])) for p, q in zip(x, y)]
        end = lambda f: (f["finished"], f["hp"] == 0)
        both = [[u["ms"] - v["ms"] for u, v in p if u["finished"] and v["finished"]] for p in pairs]
        a(row="contrast", role=role, changed=changed, baseline=baseline, mainMetric=main,
          verdict=None if role == "exploratory" else verdict, metrics=metrics,
          differentPaths=[sum(u != v for u, v in zip(p[1], q[1])) for p, q in zip(x, y)],
          differentEndings=[sum(end(u) != end(v) for u, v in p) for p in pairs],
          finishesGained=[sum(u["finished"] and not v["finished"] for u, v in p) for p in pairs],
          finishesLost=[sum(v["finished"] and not u["finished"] for u, v in p) for p in pairs],
          finishMs={"exploratory": True, "cavesBothFinished": [len(t) for t in both],
                    "bySeed": [sum(t) / len(t) if t else None for t in both]})
        return verdict

    for claim, role, contrasts in check.CLAIMS:
        got = {contrast(*c, role) for c in contrasts}
        a(row="claim", claim=claim, role=role, verdict="uninformative" if "uninformative" in got else
          got.pop() if len(got) == 1 else "notDetected")
    for c in check.EXPLORATORY:
        contrast(*c, "exploratory")
    return rows


def wasm_rows(mode, population, seeds, exams, fresh):
    counts = check.wasm_counts(population)
    rows = [{"type": "protocol", "version": "1.0", "mode": mode, "population": population, "seeds": seeds,
             "exams": exams, "fresh": fresh, "arms": check.ARMS, "rules": check.RULES, "protocolSha256": check.PLAN,
             "scriptBase": check.SCRIPT_BASE, "release": check.RELEASE, "node": "v24.19.0", "counts": counts,
             "sources": [[f, check.WASM_FILES[f]] for f in ("frozen.mjs", "study.mjs", "route.mjs")]}, None]
    save = lambda *key: digest("save", *key, size=64)
    selections, totals = [], {a: [] for a in check.ARMS}

    def with_counts(s, trials):
        n = round(s["completion"] * trials)
        return {**s, "trials": trials, "finishes": n, "failures": trials - n}

    def assess(pilot, session, style):
        f, (x, y) = fly(*pilot, check.caves(session, 3, 1)[0], style)
        return {"stats": with_counts(summarise([fly(*pilot, c, style)[0] for c in check.caves(session, 4, 8)]), 8),
                "replay": {"seed": check.caves(session, 3, 1)[0], "finished": bool(f["finished"]),
                           "checkpoint": bool(f["checkpoint"]), "passedCheckpoints": f["checkpoint"],
                           "checkpointCount": 1, "progress": f["progress"], "hp": f["hp"], "ms": f["ms"],
                           "cause": "finish" if f["finished"] else "timeout" if f["hp"] else "crash",
                           "x": x, "y": y, "start": [5.5, 9.25], "courseSha256": digest("course", session, style, size=64),
                           "sha256": digest("replay", pilot, session, style, size=64)}}

    pooled = lambda gs: {"trials": sum(g["trials"] for g in gs), "finishes": sum(g["finishes"] for g in gs),
                         "failures": sum(g["failures"] for g in gs),
                         "completion": sum(g["finishes"] for g in gs) / sum(g["trials"] for g in gs),
                         "progress": sum(g["progress"] for g in gs) / len(gs),
                         "meanHp": sum(g["meanHp"] for g in gs) / len(gs)}

    def differences(r, cohort=False):
        out = []
        for l, q in (("random.best", "first"), ("evolved", "first"), ("evolved", "random.best"),
                     ("damage", "evolved"), ("style", "evolved")):
            rates = r[l]["completion"], r[q]["completion"]
            hide = cohort and (max(rates) < 0.05 or min(rates) > 0.95)
            out.append({"left": l, "right": q, "completion": None if hide else rates[0] - rates[1],
                        "progress": r[l]["progress"] - r[q]["progress"], "meanHp": r[l]["meanHp"] - r[q]["meanHp"]})
        return out

    for seed, extra in zip(seeds, fresh):
        runs = {"evolved": evolve(seed), "damage": evolve(seed, damage=3.0), "style": evolve(seed, style="gentle")}
        entrants = [(seed, runs["evolved"])]
        for arm, session in [("evolved", seed), ("damage", seed), ("style", seed)] + [("fresh", s) for s in extra]:
            rounds = runs[arm] if arm != "fresh" else evolve(session, last=1)
            if arm == "fresh":
                entrants.append((session, rounds))
            style, weights = "gentle" if arm == "style" else "chamber", dict.fromkeys(check.TERMS, 1)
            row = {"type": "training", "seed": seed, "arm": arm, "sessionSeed": session, "settings": {
                "population": population, "generations": 10, "visible": 0, "preset": "balanced", "style": style,
                "route": {"version": 4, "screens": 2, "seed": session},
                "weights": {**weights, "damage": 3 if arm == "damage" else 1}},
                "initialSha256": save(arm if arm != "fresh" else "evolved", session, 1), "elapsedMs": [1.5] * len(rounds),
                "repliesSha256": digest("replies", arm, session, size=64)}
            if arm != "fresh":
                row["validation"] = validation(session, rounds, style)
                row["original"] = {"early": assess(rounds[0]["ranked"][0], session, style),
                                   "latest": assess(rounds[9]["ranked"][0], session, style)}
            row["summaries"] = [with_counts(training_summary(r), population * 3) for r in rounds]
            rows.append(row)
        bests = [training_summary(r[0])["best"] for _, r in entrants]
        winner, winning = entrants[argbest(bests)]
        selections.append({"seed": seed, "rounds": [{"sessionSeed": s, "best": b} for (s, _), b in zip(entrants, bests)],
                           "winner": winner, "checkpointSha256": {
                               "first": save("evolved", seed, 1), "evolved": save("evolved", seed, 10),
                               "random.best": save("evolved", winner, 1), "damage": save("damage", seed, 10),
                               "style": save("style", seed, 10)}})
        pilots = {"first": runs["evolved"][0], "evolved": runs["evolved"][9], "random.best": winning[0],
                  "damage": runs["damage"][9], "style": runs["style"][9]}
        results = {}
        for arm in check.ARMS:
            blocks = [assess(pilots[arm]["ranked"][0], e, "chamber") for e in exams]
            for e, block in zip(exams, blocks):
                own = e == seed and (arm in ("first", "evolved", "damage") or arm == "random.best" and winner == seed)
                rows.append({"type": "exam", "seed": seed, "arm": arm, "exam": e,
                             "originalMatch": True if own else None, **block})
            results[arm] = pooled([b["stats"] for b in blocks])
            totals[arm].append(results[arm])
        rows.append({"type": "paired", "seed": seed, "results": results, "differences": differences(results)})
    whole = {a: pooled(totals[a]) for a in check.ARMS}
    rows.append({"type": "complete", "pooled": whole, "differences": differences(whole, True)})
    rows[1] = {"type": "locked", "selections": selections}
    return relock(rows)


def compact(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def relock(rows):
    """What the runner does after choosing. A fault can call it to look consistent."""
    rows[1] = {"type": "locked", "selections": rows[1]["selections"]}
    rows[1]["sha256"] = hashlib.sha256(compact(rows[1]["selections"]).encode()).hexdigest()
    return rows


def seal(folder):
    (folder / "SHA256SUMS").write_text("".join(
        f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n"
        for f in sorted(folder.iterdir()) if f.name != "SHA256SUMS"))


def write_native(folder, rows, mode="study", spoil=lambda lines: lines):
    log = {"study": "study", "guard": "trial"}[mode]
    test = check.native_run(mode).test
    lines = spoil([compact(r) for r in rows])
    (folder / f"{log}.log").write_text(
        f"\nrunning 1 test\ntest {test} ... \n" + "".join(x + "\n" for x in lines)
        + "ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 9 filtered out\n")
    (folder / f"{log}.err").write_text("   Compiling dd-experiment v0.1.0\n")
    (folder / "revision").write_text(" ".join(check.NATIVE) + "\nrustc 1\n")
    (folder / "git-status").write_text("")
    seal(folder)


def write_wasm(folder, rows, mode="study", spoil=lambda lines: lines):
    log = {"study": "study", "guard": "smoke"}[mode]
    (folder / f"{log}.jsonl").write_text("".join(x + "\n" for x in spoil([compact(r) for r in rows])))
    (folder / f"{log}.err").write_text("")
    (folder / f"{log}.time").write_text("\tCommand being timed: \"node\"\n\tExit status: 0\n")
    (folder / "revision").write_text(" ".join(check.WASM) + "\nv24.19.0\n" + "".join(
        f"{h}  frontend/verification/parity/{f}\n" for f, h in check.WASM_FILES.items()))
    seal(folder)


@functools.lru_cache(maxsize=None)
def good(study, mode="study"):
    if study == "native":
        run = check.native_run(mode)
        return native_rows(run.study, run.evidence, run.seeds, run.others)
    return wasm_rows(*check.wasm_run(mode)[1:])


def pick(rows, **want):
    return next(r for r in rows if all(r.get(k) == v for k, v in want.items()))


def edit(path, value, **want):
    def apply(rows):
        target = pick(rows, **want)
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value(target[path[-1]]) if callable(value) else value
    return apply


def rewrite(file, old, new):
    def apply(folder):
        text = (folder / file).read_text()
        assert old in text, (file, old)
        (folder / file).write_text(text.replace(old, new, 1))
        seal(folder)
    return apply


class Evidence(unittest.TestCase):
    def refused(self, study, phrase, change=None, spoil=lambda lines: lines, after=None):
        """One fault in otherwise good evidence. Only that study is checked."""
        rows = good(study)
        if change:
            rows = copy.deepcopy(rows)
            change(rows)
        with self.subTest(study=study, phrase=phrase), tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            {"native": write_native, "wasm": write_wasm}[study](folder, rows, spoil=spoil)
            if after:
                after(folder)
            before = {f.name: f.read_bytes() for f in folder.iterdir()}
            checker = {"native": check.check_native, "wasm": check.check_wasm}[study]
            _, found = check.attempt(checker, folder, "study")
            self.assertIn(phrase, "\n".join(where for where, _ in found), found[:5])
            self.assertEqual(before, {f.name: f.read_bytes() for f in folder.iterdir()})


FLIP = lambda v: "0" * len(v) if v != "0" * len(v) else "1" * len(v)
NATIVE_FAULTS = [
    ("protocol.planSha256", edit(["planSha256"], "0" * 64, row="protocol")),
    ("protocol.revision", edit(["revision"], "c741a27eaeca0980c2325993a0f07b5dd90ca736", row="protocol")),
    ("protocol.examCaves[9]", edit(["examCaves", 9], 1, row="protocol")),
    ("an exam layout repeats", edit(["examLayouts", 0], digest("exam", (11, check.caves(11, 4, 8)[1])), row="protocol")),
    ("an exam layout is also in wasmRandom", edit(["seenLayouts", "wasmRandom", 7], digest(
        "exam", (11, check.caves(11, 4, 8)[1])), row="protocol")),
    ("layout digests are missing", lambda r: r[0]["seenLayouts"]["gentle"].pop()),
    ("missing row: champion 12 random.best", lambda r: r.remove(pick(r, row="champion", seed=12, champion="random.best"))),
    ("repeated row: arm", lambda r: r.append(pick(r, row="arm"))),
    ("out of order", lambda r: r.insert(1, r.pop())),
    ("out of order", lambda r: r.insert(-20, r.pop(r.index(pick(r, row="manifest"))))),  # Exams before the freeze.
    ("engine.route.seed", edit(["engine", "route", "seed"], 5, row="condition", seed=13)),
    ("missing field route", lambda r: pick(r, row="condition")["engine"].pop("route")),
    ("engine.rules.generator", edit(["engine", "rules"], {**check.RULES, "generator": 3}, row="condition")),
    ("weights.damage", edit(["weights", "damage"], 2.0, row="condition", condition="reward")),
    ("caves[0]", edit(["caves", 0], 1, row="generation")),
    ("rewards are wrong", edit(["rewards", 3], lambda v: v + 0.001, row="generation", round=4)),
    ("ranks[0]", edit(["ranks", 0], 99, row="generation")),
    ("impossible flight", edit(["flights", "checkpoint"], lambda v: [1 - x for x in v], row="generation")),
    ("impossible flight", edit(["flights", "ms"], lambda v: [10_000 if x == 12_000 else x for x in v], row="champion")),
    ("does not repeat the reference", edit(["pilots", 7], FLIP, row="generation", condition="label", round=3)),
    ("reused a pilot", lambda r: pick(r, row="generation", condition="random", round=2)["pilots"].__setitem__(
        0, pick(r, row="generation", condition="random", round=1)["pilots"][0])),
    ("leaders were not carried", edit(["pilots", 0], FLIP, row="generation", condition="reward", round=5)),
    ("newcomers differ", edit(["pilots", -1], FLIP, row="generation", condition="reward", round=5)),
    ("unscoredFlights", edit(["unscoredFlights"], 0, row="generation", round=10)),
    ("validation.seeds[1]", edit(["validation", "seeds", 1], 1, row="generation", round=10)),
    ("ranksDifferOnSameFlights", edit(["ranksDifferOnSameFlights"], lambda v: not v, row="divergence")),
    ("extraFlights", edit(["extraFlights"], 0, row="randomSearch")),
    ("random finalist 2 rescored.total", edit(["finalists", 1, "rescored", "total"], 9e3, row="randomSearch")),
    ("manifest.champions[4].pilot", edit(["champions", 4, "pilot"], FLIP, row="manifest")),
    ("manifest.champions[6].round", edit(["champions", 6, "round"], lambda v: v % 10 + 1, row="manifest")),
    ("random.rescored.pilot", edit(["pilot"], FLIP, row="champion", champion="random.rescored")),
    ("random.best.round", edit(["round"], lambda v: v % 10 + 1, row="champion", champion="random.best")),
    ("impossible ending", edit(["ends", "cause"], lambda v: ["timeout" if x == "crash" else x for x in v], row="champion")),
    ("impossible ending", edit(["ends", "x"], lambda v: [122.0 if x > 123 else x for x in v], row="champion")),
    ("crashes", edit(["crashes"], lambda v: v + 1, row="champion")),
    ("completion.bySeed[2]", edit(["completion", "bySeed", 2], 0.123, row="arm")),
    ("metrics.completion.p differs", edit(["metrics", "completion", "p"], 0.5, row="contrast")),
    ("seedsLower", edit(["metrics", "completion", "seedsLower"], [99], row="contrast")),
    ("finishesLost[0]", edit(["finishesLost", 0], 999, row="contrast")),
    ("verdict", edit(["verdict"], "lower", row="contrast", baseline="random.best")),
    ("claim inheritance.verdict", edit(["verdict"], "lower", row="claim", claim="inheritance")),
    ("unexpected field", lambda r: pick(r, row="champion").update(note=1)),
]


def both(*edits):
    return lambda rows: [e(rows) for e in edits]


WASM_FAULTS = [
    ("protocol.release.wasm", edit(["release", "wasm"], "0" * 64, type="protocol")),
    ("protocol.sources[0][1]", edit(["sources", 0, 1], "0" * 64, type="protocol")),
    ("protocol.protocolSha256", edit(["protocolSha256"], "0" * 64, type="protocol")),
    ("protocol.fresh[2][3]", edit(["fresh", 2, 3], 5, type="protocol")),
    ("not Node 24", edit(["node"], "v24.18.0", type="protocol")),
    ("digest does not cover", edit(["selections", 0, "rounds", 0, "best"], 9e3, type="locked")),
    ("seed 11 locked.winner", both(edit(["selections", 0, "winner"], lambda v: 11 if v != 11 else 100, type="locked"), relock)),
    ("locked.rounds[4].best", both(edit(["selections", 0, "rounds", 4, "best"], 9e3, type="locked"), relock)),
    ("locked.checkpointSha256.first", both(edit(["selections", 0, "checkpointSha256", "first"], FLIP, type="locked"), relock)),
    ("locked.checkpointSha256.random.best", both(edit(["selections", 0, "checkpointSha256", "random.best"], FLIP, type="locked"), relock)),
    ("two different saves share a hash", both(lambda r: r[1]["selections"][0]["checkpointSha256"].update(
        style=r[1]["selections"][1]["checkpointSha256"]["style"]), relock)),
    ("out of order", lambda r: r.insert(3, r.pop(1))),  # Results before the lock.
    ("missing row: exam 12 damage", lambda r: r.remove(pick(r, type="exam", seed=12, arm="damage", exam=15))),
    ("repeated row: paired", lambda r: r.append(pick(r, type="paired"))),
    ("settings.route.seed", edit(["settings", "route", "seed"], 5, type="training", arm="fresh")),
    ("wrong number of rounds", lambda r: pick(r, type="training", arm="style")["summaries"].pop()),
    ("round 3 best", edit(["summaries", 2, "best"], lambda v: v + 1, type="training")),
    ("round 2: impossible winner", edit(["summaries", 1, "simulatedMs"], 1, type="training")),
    ("round 2 counts", edit(["summaries", 1, "finishes"], lambda v: v + 1, type="training")),
    ("damage round 1 against the reference", edit(["summaries", 0, "simulatedMs"], lambda v: v + 1, type="training", arm="damage")),
    ("validation.seeds[0]", edit(["validation", "seeds", 0], 1, type="training")),
    ("exam 11: differs from the original winner", edit(["replay", "sha256"], FLIP, type="exam", arm="evolved", exam=11)),
    ("originalMatch", edit(["originalMatch"], True, type="exam", arm="style")),
    ("impossible summary", edit(["stats", "completion"], 0.3, type="exam", arm="style")),
    ("stats counts", edit(["stats", "failures"], 9, type="exam", arm="style")),
    ("replay seed", edit(["replay", "seed"], 1, type="exam", arm="style")),
    ("not the replay course", edit(["replay", "courseSha256"], FLIP, type="exam", arm="style")),
    ("replay: impossible flight", edit(["replay", "cause"], "explosion", type="exam", arm="style")),
    ("results.evolved.finishes", edit(["results", "evolved", "finishes"], 1, type="paired")),
    ("differences[2].completion", edit(["differences", 2, "completion"], 0.123, type="paired")),
    ("complete.pooled.damage.meanHp", edit(["pooled", "damage", "meanHp"], 1.5, type="complete")),
]


class NativeFaults(Evidence):
    def faults(self, part):
        for phrase, change in NATIVE_FAULTS[part::4]:
            self.refused("native", phrase, change)

    def test_1(self):
        self.faults(0)

    def test_2(self):
        self.faults(1)

    def test_3(self):
        self.faults(2)

    def test_4(self):
        self.faults(3)

    def test_the_same_pilot_must_fly_the_same_exam(self):
        def change(rows):
            """Seed 11's best and last random winners become one pilot on paper only."""
            for r in rows:
                if r["row"] == "champion" and r["champion"] == "random.last" and r["seed"] == 11:
                    r["paths"][0] = FLIP(r["paths"][0])
                    r["pilot"] = pick(rows, row="champion", seed=11, champion="random.best")["pilot"]
        self.refused("native", "same pilot flew a different exam", change)


class FileFaults(Evidence):
    def test_native(self):
        first = lambda change: lambda lines: [change(lines[0])] + lines[1:]
        old = "c741a27eaeca0980c2325993a0f07b5dd90ca736 63d4933884675921ca729f200bce8cf80c8de496"
        for phrase, fault in [
            ("invalid JSON row", {"spoil": first(lambda x: '{"row":"protocol",' + x[1:])}),
            ("invalid JSON row", {"spoil": first(lambda x: '{"extra":NaN,' + x[1:])}),
            ("invalid JSON row", {"spoil": lambda lines: lines[:-1] + [lines[-1][:-9]]}),
            ("does not start its own line", {"spoil": first(lambda x: "noise " + x)}),
            ("expected one passing test", {"after": rewrite("study.log", "ok. 1 passed", "FAILED. 0 passed")}),
            ("did not run exactly", {"after": rewrite("study.log", "two_screens::study", "two_screens::trial")}),
            ("not the bound native commit", {"after": rewrite("revision", " ".join(check.NATIVE[:2]), old)}),
            ("not the bound native commit", {"after": rewrite("revision", check.NATIVE.tree, check.RELEASE["tree"])}),
            ("not the bound native commit", {"after": rewrite("revision", " " + check.NATIVE.parent, "")}),
            ("checkout was not clean", {"after": lambda d: ((d / "git-status").write_text(" M x.rs\n"), seal(d))}),
            ("git-status is missing or changed", {"after": lambda d: (d / "git-status").unlink()}),
            ("study.log is missing or changed", {"after": lambda d: (d / "study.log").write_text("x")}),
            ("does not list study.err", {"after": lambda d: ((d / "study.err").unlink(), seal(d))}),
            ("study.log not supplied", {"after": lambda d: ((d / "study.log").unlink(), seal(d))}),
            ("SHA256SUMS not supplied", {"after": lambda d: (d / "SHA256SUMS").unlink()}),
        ]:
            self.refused("native", phrase, **fault)

    def test_wasm(self):
        for phrase, fault in [
            ("not the bound Wasm commit", {"after": rewrite("revision", check.WASM.commit, "f" * 40)}),
            ("not the bound Wasm commit", {"after": rewrite("revision", " ".join(check.WASM[:2]),
                "a65be8d004af34a66fa1b6122a4b6bf407ffc176 f4a33195a1399e17da8385d5d7b282497ff244fc")}),
            ("script hashes are missing", {"after": rewrite("revision", check.WASM_FILES["route.mjs"], "0" * 64)}),
            ("script hashes are missing", {"after": rewrite("revision", check.WASM_FILES["frozen.mjs"],
                "d75ddd0e2d4e75b4b579c57025a8dc91c7ee5c0ed8f7dfe838a8b3e2ec5b29cc")}),  # From a65be8d0.
            ("Node version is missing", {"after": rewrite("revision", "v24.19.0\n", "")}),
            ("not Node 24, or not the version", {"after": rewrite("revision", "v24.19.0", "v24.18.0")}),
            ("does not record exit status 0", {"after": rewrite("study.time", "status: 0", "status: 1")}),
            ("study.err is not empty", {"after": lambda d: ((d / "study.err").write_text("x"), seal(d))}),
            ("the last line is cut off", {"after": lambda d: (
                (d / "study.jsonl").write_text((d / "study.jsonl").read_text()[:-1]), seal(d))}),
            ("study.jsonl not supplied", {"after": lambda d: ((d / "study.jsonl").unlink(), seal(d))}),
        ]:
            self.refused("wasm", phrase, **fault)


class WasmFaults(Evidence):
    def test_1(self):
        for phrase, change in WASM_FAULTS[::2]:
            self.refused("wasm", phrase, change)

    def test_2(self):
        for phrase, change in WASM_FAULTS[1::2]:
            self.refused("wasm", phrase, change)


class GoodEvidence(unittest.TestCase):
    SECRETS = ("Inheritance finished", "Random search finished", "advantage", "pp", "higher", "lower", "Median",
               "recorded", "95%", "Finishes")

    def call(self, *args):
        with mock.patch("sys.argv", ["check", *map(str, args)]):
            with redirect_stdout(io.StringIO()) as out, redirect_stderr(io.StringIO()):
                try:
                    return check.main(), out.getvalue()
                except SystemExit as stop:
                    return stop.code, ""

    def test_row_counts_match_both_runners(self):
        self.assertEqual(len(check.native_sequence(check.SEEDS)), 912)
        self.assertEqual(len(check.native_sequence([1, 2])), 142)
        for seeds, place in ((check.SEEDS, 782), ([1, 2], 110)):
            self.assertEqual(check.native_sequence(seeds).index({"row": "manifest"}) + 1, place)
        self.assertEqual(len(check.wasm_sequence(check.wasm_run("study"))), 1491)
        self.assertEqual(len(check.wasm_sequence(check.wasm_run("guard"))), 18)
        self.assertEqual([len(good(s, m)) for s in ("native", "wasm") for m in ("study", "guard")],
                         [912, 142, 1491, 18])

    def test_command_line_blinding_and_report(self):
        with tempfile.TemporaryDirectory() as top:
            top = Path(top)
            native, wasm, target = top / "native", top / "wasm", top / "result.json"
            native.mkdir(), wasm.mkdir()
            write_native(native, good("native")), write_wasm(wasm, good("wasm"))
            pair = ("--native", native, "--wasm", wasm)

            code, text = self.call("study", *pair)
            self.assertEqual(code, 0, text)
            self.assertIn("Outcomes are hidden", text)
            for secret in self.SECRETS:
                self.assertNotIn(secret, text)

            code, text = self.call("study", *pair, "--unblind", "--json", target)
            self.assertEqual(code, 0, text)
            # The invented pilots improve quickly by design.
            self.assertIn("**Inheritance finished more unseen caves than random search**", text)
            self.assertIn("not a replication", text)
            summary = json.loads(target.read_text())
            self.assertEqual(summary["claims"]["inheritance"], "higher")
            main = summary["contrasts"][0]
            low, high = main["t95"]
            self.assertTrue(low < main["metrics"]["completion"]["mean"] < high)
            for c in summary["contrasts"]:
                self.assertEqual(c["seeds"], check.SEEDS)

            for bad in (("study", *pair, "--json", top / "new.json"), ("study", *pair, "--unblind", "--json", target),
                        ("study", *pair, "--unblind", "--json", native / "x.json"), ("study", "--native", native),
                        ("study", "--native", native, "--no-wasm", " "), ("study", *pair, "--no-wasm", "why"),
                        ("study", "--wasm", wasm), ("guard", *pair), ("guard", "--native", native, "--unblind"),
                        ("study", "--native", top / "absent", "--wasm", wasm)):
                self.assertEqual(self.call(*bad)[0], 2, bad)
            code, text = self.call("study", "--native", native, "--no-wasm", "The build was lost.", "--unblind")
            self.assertEqual(code, 0)
            self.assertIn("The build was lost.", text)

            # A fault names its place. It shows recorded values only after unblinding.
            rows = copy.deepcopy(good("native"))
            edit(["metrics", "completion", "p"], 0.4375, row="contrast")(rows)
            write_native(native, rows)
            code, text = self.call("study", *pair)
            self.assertEqual(code, 1)
            self.assertIn("metrics.completion.p differs", text)
            self.assertIn("**No conclusion.**", text)
            self.assertNotIn("0.4375", text)
            code, text = self.call("study", *pair, "--unblind", "--json", top / "none.json")
            self.assertEqual(code, 1)
            self.assertIn("0.4375", text)
            self.assertNotIn("Inheritance finished", text)
            self.assertFalse((top / "none.json").exists())

    def test_guards_pass_and_show_no_outcome(self):
        for study, write in (("native", write_native), ("wasm", write_wasm)):
            with self.subTest(study), tempfile.TemporaryDirectory() as folder:
                write(Path(folder), good(study, "guard"), "guard")
                code, text = self.call("guard", f"--{study}", folder)
                self.assertEqual(code, 0, text)
                for secret in self.SECRETS:
                    self.assertNotIn(secret, text)
                # A guard is not a study, and the reverse.
                self.assertEqual(self.call("study", "--native", folder, "--no-wasm", "x")[0], 1)


def exams(counts, hp=50, first=1):
    """Sixteen champions with these finishes out of 128. Every failure is a crash."""
    win, crash = check.Flight(1, 1, 1.0, hp, 5000, 0.0), check.Flight(0, 0, 0.25, 0, 5000, 0.0)
    return [check.Exam(first + i, [win] * k + [crash] * (128 - k), [digest(i, k, n) for n in range(128)],
                       "p", 10, {}) for i, k in enumerate(counts)]


class Statistics(unittest.TestCase):
    def test_exact_patterns(self):
        signs = lambda against: [1] * (16 - against) + [-1] * against
        self.assertEqual([check.extreme_patterns(signs(k)) for k in (0, 2, 3)], [2, 274, 1394])
        self.assertEqual(check.extreme_patterns([-1] * 16), 2)
        self.assertEqual(check.extreme_patterns([0] * 16), 65536)
        r = rng("patterns")
        for _ in range(30):
            d = [Fraction(r.randrange(-6, 7), 128) for _ in range(7)]
            brute = sum(abs(sum(s * x for s, x in zip(p, d))) >= abs(sum(d))
                        for p in itertools.product((1, -1), repeat=7))
            self.assertEqual(check.extreme_patterns(d), brute)

    def test_threshold_is_1092_patterns(self):
        at = lambda k, mean=1: check.verdict_of("completion", Fraction(k, 65536), mean, [Fraction(1, 2)] * 2)
        self.assertEqual([at(1092), at(1092, -1), at(1093), at(1094)], ["higher", "lower", "notDetected", "notDetected"])

    def test_uninformative_limits(self):
        at = lambda a, b, main="completion": check.verdict_of(
            main, Fraction(2, 65536), 1, [Fraction(a, 2048), Fraction(b, 2048)])
        self.assertEqual([at(102, 0), at(1946, 2048)], ["uninformative"] * 2)
        self.assertEqual([at(103, 0), at(1945, 2048), at(2048, 0)], ["higher"] * 3)
        self.assertEqual(at(0, 0, "meanHp"), "higher")

    def test_claims_need_every_contrast(self):
        up, down, no, void = "higher", "lower", "notDetected", "uninformative"
        for verdicts, want in [([up, up], up), ([down, down], down), ([up, no], no), ([no, up], no), ([up, down], no),
                               ([up, void], void), ([void, no], void), ([up], up), ([no], no)]:
            self.assertEqual(check.claim_of(verdicts), want)

    def test_verdicts_from_flights(self):
        def verdict(after, before, main="completion", hp=50):
            return check.contrast_of(exams(after, hp), exams(before), main, "primary")[1]["verdict"]
        base = [60] * 16
        self.assertEqual(verdict([68] * 16, base), "higher")
        self.assertEqual(verdict([52] * 16, base), "lower")
        self.assertEqual(verdict([68] * 14 + [52] * 2, base), "higher")
        self.assertEqual(verdict([68] * 13 + [52] * 3, base), "notDetected")
        self.assertEqual(verdict(base, base), "notDetected")
        self.assertEqual(verdict([5] * 16, [2] * 16), "uninformative")
        self.assertEqual(verdict([128] * 16, [123] * 16), "uninformative")
        self.assertEqual(verdict([5] * 16, [2] * 16, "meanHp"), "higher")
        self.assertEqual(verdict(base, base, "meanHp", hp=40), "lower")

    def test_counts_and_declines_by_seed(self):
        row, _ = check.contrast_of(exams([61, 58] + [60] * 14), exams([60] * 16), "completion", "exploratory")
        self.assertIsNone(row["verdict"])
        self.assertEqual((row["metrics"]["completion"]["seedsHigher"], row["metrics"]["completion"]["seedsLower"]), ([1], [2]))
        self.assertEqual((row["finishesGained"][:3], row["finishesLost"][:3]), ([1, 0, 0], [0, 2, 0]))
        self.assertEqual(row["finishMs"]["cavesBothFinished"][:2], [60, 58])

    def test_sign_test(self):
        self.assertEqual(check.sign_test([1] * 14 + [-1] * 2), (Fraction(274, 65536), 14, 2, 0))
        self.assertEqual(check.sign_test([1] * 5 + [0] * 11), (Fraction(2, 32), 5, 0, 11))
        self.assertEqual(check.sign_test([0] * 16), (1, 0, 0, 16))
        self.assertEqual(check.sign_test([1, -1])[0], 1)

    def test_t_interval(self):
        low, high = check.t_interval(range(1, 17))  # Mean 8.5, variance 68/3.
        margin = 2.131450 * (68 / 3) ** 0.5 / 4
        self.assertAlmostEqual(low, 8.5 - margin, places=12)
        self.assertAlmostEqual(high, 8.5 + margin, places=12)
        self.assertIsNone(check.t_interval([1, 2]))

    def test_every_verdict_has_a_careful_sentence(self):
        for claim, _, _ in check.CLAIMS:
            for verdict in ("higher", "lower", "notDetected"):
                self.assertTrue(check.CONCLUSION[claim, verdict])
            self.assertIn("does not show equality", check.CONCLUSION[claim, "notDetected"])
        self.assertIn("completion and progress", check.CONCLUSION["damage", "higher"])

    def test_wasm_report_says_when_native_does_not_carry_over(self):
        group = lambda k: {"trials": 128, "finishes": k, "failures": 128 - k, "completion": k / 128, "progress": 0.5,
                           "meanHp": 50.0}
        def report(evolved, native_mean):
            results = {a: [group(evolved if a == "evolved" else 60)] * 16 for a in check.ARMS}
            out = {"results": results, "seeds": check.SEEDS, "pooled": {a: check.pool(r) for a, r in results.items()}}
            native = {"contrasts": [{"baseline": "random.best", "exact": {"completion": {"mean": native_mean}}}]}
            return "\n".join(check.wasm_report(out, native))
        self.assertIn("did not carry over", report(50, Fraction(1, 8)))
        self.assertIn("**-10**", report(50, Fraction(1, 8)))
        self.assertNotIn("did not carry over", report(70, Fraction(1, 8)))
        few = {a: [group(2)] * 16 for a in check.ARMS}
        out = {"seeds": check.SEEDS, "results": few, "pooled": {a: check.pool(r) for a, r in few.items()}}
        native = {"contrasts": [{"baseline": "random.best", "exact": {"completion": {"mean": 0}}}]}
        self.assertIn("+0, uninformative", "\n".join(check.wasm_report(out, native)))


class SealedPlan(unittest.TestCase):
    def test_constants_match_the_sealed_plan(self):
        plan = Path(check.__file__).resolve().parent.parent / "Scrolling-Protocol"
        if not plan.is_dir():
            self.skipTest("the sealed plan is not beside this folder")
        self.assertEqual(hashlib.sha256((plan / "PROTOCOL.md").read_bytes()).hexdigest(), check.PLAN)
        seeds = [line.split("\t") for line in (plan / "seeds.tsv").read_text().splitlines()[1:]]
        self.assertEqual([int(r[3]) for r in seeds if r[0] == "confirmatory"], REAL_SEEDS)
        self.assertEqual([int(r[3]) for r in seeds if r[0] == "wasm-random"], sum(REAL_FRESH, []))
        rows = [line.split("\t") for line in (plan / "exam-caves.tsv").read_text().splitlines()[1:]]
        self.assertEqual([[int(v) for v in r] for r in rows], [
            [8 * i + k, s, s, c] for i, s in enumerate(REAL_SEEDS) for k, c in enumerate(check.caves(s, 4, 8))])

    def test_draws_match_values_the_game_recorded_earlier(self):
        self.assertEqual(check.caves(347, 1, 2), [381918375, 375065305])
        self.assertEqual(check.caves(1031, 2, 3), [610990541, 728099626, 655125189])
        self.assertEqual(check.caves(1031, 3, 1), [882967415])
        self.assertEqual(check.fnv1a(b"foobar"), "85944171f73967e8")
        values = b"".join(check.F32.pack(v) for v in (0.12, 1.0, -2.5, 0.0))
        self.assertEqual(check.fnv1a(values), "ddb714f79e417383")


if __name__ == "__main__":
    unittest.main()
