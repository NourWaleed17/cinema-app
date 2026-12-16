"""Deterministic mock catalog for SampleProvider. Everything here is invented.

The dicts use exactly the Title shape from reelhouse/schema.py: the same
shape a real provider (or an "http" provider endpoint) must return. The seed
is fixed, so every serverless instance generates identical ids and data.
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone

GENRES = [
    "Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama",
    "Family", "Fantasy", "Horror", "Mystery", "Romance", "Sci-Fi", "Thriller", "War", "Western",
]

FIRST = ["Mara", "Jonah", "Ines", "Tobias", "Leila", "Arlo", "Noor", "Cyrus", "Wren", "Dmitri", "Saoirse", "Kenji", "Amara",
         "Felix", "Yara", "Rafael", "Odette", "Malik", "Freya", "Teodor", "Zuri", "Elias", "Priya", "Casimir", "Hana", "Otis"]
LAST = ["Vance", "Okafor", "Lindqvist", "Moreau", "Haddad", "Castellanos", "Achterberg", "Nakamura", "Ferreira", "Quill",
        "Abernathy", "Rosales", "Kovač", "Delacroix", "Mbeki", "Thorne", "Ishikawa", "Varga", "Sorensen", "Albright"]
ROLES = ["The Captain", "Detective Hale", "Dr. Ines Mar", "The Stranger", "Agent Rook", "Old Tom", "The Archivist",
         "Commander Vey", "Juniper", "The Narrator", "Sheriff Doyle", "Professor Lune"]
ADJ = ["Silent", "Crimson", "Hollow", "Last", "Distant", "Golden", "Broken", "Midnight", "Northern", "Glass", "Paper", "Iron",
       "Velvet", "Restless", "Burning", "Quiet", "Lost", "Electric", "Salt", "Winter", "Wild", "Hidden", "Sunken", "Copper"]
NOUN = ["Harbor", "Meridian", "Orchard", "Signal", "Kingdom", "Lantern", "Frontier", "Tide", "Archive", "Garden", "Engine",
        "Horizon", "Echo", "Atlas", "River", "Citadel", "Compass", "Veil", "Summit", "Parade", "Station", "Island", "Mirror", "Cartographer"]
SHOW_NOUN = ["Precinct", "Academy", "Files", "Chronicles", "Diaries", "House", "Club", "Hotel", "Society", "Line"]

PLOTS = {
    "Action": "a retired operative is pulled back for one last job that goes wrong in every possible way",
    "Adventure": "an unlikely crew chases a map that redraws itself every night",
    "Animation": "a lonely robot builds friends out of the scrap at the edge of town",
    "Comedy": "two rival caterers are booked for the same wedding on the same afternoon",
    "Crime": "a forger tries to buy back the one painting that could put her away for life",
    "Documentary": "filmmakers spend a year with the keepers of a remote lighthouse",
    "Drama": "three siblings return home to settle their father's debts and their own",
    "Family": "a family road trip detours through every roadside attraction in the state",
    "Fantasy": "a mapmaker discovers a country that exists only on her maps",
    "Horror": "the new tenants learn why the rent was so low",
    "Mystery": "a crossword setter finds clues to a real disappearance in her own puzzles",
    "Romance": "two strangers keep missing each other at the same train station",
    "Sci-Fi": "a colony ship wakes its crew a century too early",
    "Thriller": "a night-shift radio host takes a call that predicts the next hour",
    "War": "a signals unit holds a mountain pass through the longest winter of the war",
    "Western": "a travelling dentist becomes the reluctant sheriff of a dying town",
}

AWARDS = ["Best Picture", "Best Director", "Best Screenplay", "Best Actress", "Best Actor", "Audience Award",
          "Best Documentary", "Best Animated Feature", "Best Drama Series", "Best Comedy Series"]
MOVIE_RATINGS = ["G", "PG", "PG-13", "R", "16+", "18+"]
TV_RATINGS = ["TV-Y7", "TV-PG", "TV-14", "TV-MA"]

COLLECTIONS = [
    {"id": "ember-saga", "name": "Ember Saga", "genres": ["Fantasy", "Adventure"], "first_year": 2001, "parts": [
        "The Ember Saga", "The Ember Saga: Ashfall", "The Ember Saga: The Cinder Crown", "The Ember Saga: Smoke and Glass",
        "The Ember Saga: Kindling", "The Ember Saga: The Pyre Road", "The Ember Saga: Last Light, Part 1", "The Ember Saga: Last Light, Part 2"]},
    {"id": "northbound", "name": "Northbound", "genres": ["Action", "Thriller"], "first_year": 2009, "parts": [
        "Northbound", "Northbound 2", "Northbound: Black Ice", "Northbound: Whiteout"]},
    {"id": "clockwork-detective", "name": "Clockwork Detective", "genres": ["Mystery", "Crime"], "first_year": 2004, "parts": [
        "The Clockwork Detective", "The Clockwork Detective and the Brass Key", "The Clockwork Detective Returns",
        "The Clockwork Detective: Midnight Gears", "The Clockwork Detective: Final Hour"]},
]


def build_catalog(now: datetime | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    rng = random.Random(20261216)
    pick = rng.choice

    def uniform(a: float, b: float) -> float:
        return a + rng.random() * (b - a)

    def sample(items: list, n: int) -> list:
        return rng.sample(items, min(n, len(items)))

    def cast(n: int) -> list[dict]:
        return [{"name": f"{first} {pick(LAST)}", "character": ROLES[(i + rng.randint(0, len(ROLES))) % len(ROLES)]}
                for i, first in enumerate(sample(FIRST, n))]

    def rating() -> float:
        r = rng.random()
        if r < 0.1:
            return uniform(8.8, 9.5)
        if r < 0.25:
            return uniform(8.0, 8.8)
        if r < 0.85:
            return uniform(6.0, 8.0)
        return uniform(4.5, 6.0)

    def date(year: int) -> str:
        return f"{year}-{rng.randint(1, 12):02d}-{rng.randint(1, 28):02d}"

    def plot(genres: list[str]) -> str:
        text = PLOTS.get(genres[0], PLOTS["Drama"])
        return text[0].upper() + text[1:] + "."

    titles: list[dict] = []
    used: set[str] = set()

    def add(**t) -> None:
        tid = f"s{len(titles) + 1:04d}"
        added = now - timedelta(days=rng.randint(0, 120), seconds=rng.randint(0, 86_000))
        is4k = t.pop("is4k", None)
        titles.append({
            "id": tid,
            **t,
            "poster": f"/api/sample-art/poster/{tid}.svg",
            "backdrop": f"/api/sample-art/backdrop/{tid}.svg",
            "is4k": rng.random() < 0.25 if is4k is None else is4k,
            "awards": sample(AWARDS, rng.randint(1, 2)) if rng.random() < 0.15 else [],
            "addedAt": added.isoformat().replace("+00:00", "Z"),
            "popularity": round(uniform(1, 100), 1),
            "ids": {"sample": tid},
        })

    for col in COLLECTIONS:
        for i, name in enumerate(col["parts"]):
            used.add(name)
            year = col["first_year"] + i * 2
            add(type="movie", title=name, year=year, releaseDate=date(year), runtime=rng.randint(105, 165),
                rating=round(uniform(7.0, 9.0), 1), ageRating=pick(["PG", "PG-13"]), genres=list(col["genres"]),
                plot=plot(col["genres"]), cast=cast(5), collection={"id": col["id"], "name": col["name"]})

    for i in range(130):
        while True:
            name = f"The {pick(ADJ)} {pick(NOUN)}" if rng.random() < 0.5 else f"{pick(ADJ)} {pick(NOUN)}"
            if name not in used:
                break
        used.add(name)
        main = GENRES[i % len(GENRES)]
        genres = [main, *sample([g for g in GENRES if g != main], rng.randint(0, 2))]
        year = rng.randint(1972, 2026)
        add(type="movie", title=name, year=year, releaseDate=date(year), runtime=rng.randint(84, 172),
            rating=round(rating(), 1), ageRating=pick(MOVIE_RATINGS), genres=genres, plot=plot(genres),
            cast=cast(rng.randint(3, 6)), collection=None)

    for i in range(36):
        while True:
            name = f"The {pick(ADJ)} {pick(SHOW_NOUN)}"
            if name not in used:
                break
        used.add(name)
        main = GENRES[(i * 5) % len(GENRES)]
        genres = [main, *sample([g for g in GENRES if g != main], rng.randint(0, 1))]
        year = rng.randint(2008, 2026)
        runtime = rng.randint(24, 58)
        seasons = [
            {"season": s + 1, "episodes": [
                {"episode": e + 1, "title": f"{pick(ADJ)} {pick(NOUN)}", "runtime": runtime + rng.randint(-3, 4),
                 "plot": "The stakes rise as old allies return with new secrets."}
                for e in range(rng.randint(6, 10))
            ]}
            for s in range(rng.randint(1, 4))
        ]
        add(type="tv", title=name, year=year, releaseDate=date(year), runtime=runtime, rating=round(rating(), 1),
            ageRating=pick(TV_RATINGS), genres=genres, plot=plot(genres), cast=cast(rng.randint(4, 6)),
            collection=None, seasons=seasons)

    # Mock data only: a handful of titles share today's month-day so the
    # "Released on this day" row always has something to show.
    mmdd = now.strftime("%m-%d")
    for t in titles[5::23]:
        t["releaseDate"] = f"{t['year']}-{mmdd}"
    return titles
