/**
 * Deterministic mock catalog for SampleProvider. Everything here is invented.
 * The objects use the exact Title shape from ./schema.js, which is the same
 * shape a real provider (or an HttpProvider endpoint) must return.
 */

function mulberry32(seed) {
  return function rand() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rand = mulberry32(20261216);
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (min, max) => min + rand() * (max - min);
const int = (min, max) => Math.floor(between(min, max + 1));
const sample = (list, n) => {
  const copy = [...list];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  return out;
};

export const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama',
  'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western',
];

const FIRST = ['Mara', 'Jonah', 'Ines', 'Tobias', 'Leila', 'Arlo', 'Noor', 'Cyrus', 'Wren', 'Dmitri', 'Saoirse', 'Kenji', 'Amara', 'Felix', 'Yara', 'Rafael', 'Odette', 'Malik', 'Freya', 'Teodor', 'Zuri', 'Elias', 'Priya', 'Casimir', 'Hana', 'Otis'];
const LAST = ['Vance', 'Okafor', 'Lindqvist', 'Moreau', 'Haddad', 'Castellanos', 'Achterberg', 'Nakamura', 'Ferreira', 'Quill', 'Abernathy', 'Rosales', 'Kovač', 'Delacroix', 'Mbeki', 'Thorne', 'Ishikawa', 'Varga', 'Sorensen', 'Albright'];
const ROLES = ['The Captain', 'Detective Hale', 'Dr. Ines Mar', 'The Stranger', 'Agent Rook', 'Old Tom', 'The Archivist', 'Commander Vey', 'Juniper', 'The Narrator', 'Sheriff Doyle', 'Professor Lune'];

const ADJ = ['Silent', 'Crimson', 'Hollow', 'Last', 'Distant', 'Golden', 'Broken', 'Midnight', 'Northern', 'Glass', 'Paper', 'Iron', 'Velvet', 'Restless', 'Burning', 'Quiet', 'Lost', 'Electric', 'Salt', 'Winter', 'Wild', 'Hidden', 'Sunken', 'Copper'];
const NOUN = ['Harbor', 'Meridian', 'Orchard', 'Signal', 'Kingdom', 'Lantern', 'Frontier', 'Tide', 'Archive', 'Garden', 'Engine', 'Horizon', 'Echo', 'Atlas', 'River', 'Citadel', 'Compass', 'Veil', 'Summit', 'Parade', 'Station', 'Island', 'Mirror', 'Cartographer'];
const SHOW_NOUN = ['Precinct', 'Academy', 'Files', 'Chronicles', 'Diaries', 'House', 'Club', 'Hotel', 'Society', 'Line'];

const PLOT_BITS = {
  Action: 'a retired operative is pulled back for one last job that goes wrong in every possible way',
  Adventure: 'an unlikely crew chases a map that redraws itself every night',
  Animation: 'a lonely robot builds friends out of the scrap at the edge of town',
  Comedy: 'two rival caterers are booked for the same wedding on the same afternoon',
  Crime: 'a forger tries to buy back the one painting that could put her away for life',
  Documentary: 'filmmakers spend a year with the keepers of a remote lighthouse',
  Drama: 'three siblings return home to settle their father\'s debts and their own',
  Family: 'a family road trip detours through every roadside attraction in the state',
  Fantasy: 'a mapmaker discovers a country that exists only on her maps',
  Horror: 'the new tenants learn why the rent was so low',
  Mystery: 'a crossword setter finds clues to a real disappearance in her own puzzles',
  Romance: 'two strangers keep missing each other at the same train station',
  'Sci-Fi': 'a colony ship wakes its crew a century too early',
  Thriller: 'a night-shift radio host takes a call that predicts the next hour',
  War: 'a signals unit holds a mountain pass through the longest winter of the war',
  Western: 'a travelling dentist becomes the reluctant sheriff of a dying town',
};

const AWARDS = ['Best Picture', 'Best Director', 'Best Screenplay', 'Best Actress', 'Best Actor', 'Audience Award', 'Best Documentary', 'Best Animated Feature', 'Best Drama Series', 'Best Comedy Series'];
const MOVIE_RATINGS = ['G', 'PG', 'PG-13', 'R', '16+', '18+'];
const TV_RATINGS = ['TV-Y7', 'TV-PG', 'TV-14', 'TV-MA'];

const COLLECTIONS = [
  { id: 'ember-saga', name: 'Ember Saga', count: 8, genres: ['Fantasy', 'Adventure'], parts: ['The Ember Saga', 'The Ember Saga: Ashfall', 'The Ember Saga: The Cinder Crown', 'The Ember Saga: Smoke and Glass', 'The Ember Saga: Kindling', 'The Ember Saga: The Pyre Road', 'The Ember Saga: Last Light, Part 1', 'The Ember Saga: Last Light, Part 2'] },
  { id: 'northbound', name: 'Northbound', count: 4, genres: ['Action', 'Thriller'], parts: ['Northbound', 'Northbound 2', 'Northbound: Black Ice', 'Northbound: Whiteout'] },
  { id: 'clockwork-detective', name: 'Clockwork Detective', count: 5, genres: ['Mystery', 'Crime'], parts: ['The Clockwork Detective', 'The Clockwork Detective and the Brass Key', 'The Clockwork Detective Returns', 'The Clockwork Detective: Midnight Gears', 'The Clockwork Detective: Final Hour'] },
];

function makeCast(n) {
  return sample(FIRST, n).map((first, i) => ({ name: `${first} ${pick(LAST)}`, character: ROLES[(i + int(0, ROLES.length)) % ROLES.length] }));
}

function rating() {
  // Skewed so most titles sit between 6 and 8, with a tail above 8.8.
  const r = rand();
  if (r < 0.1) return between(8.8, 9.5);
  if (r < 0.25) return between(8.0, 8.8);
  if (r < 0.85) return between(6.0, 8.0);
  return between(4.5, 6.0);
}

function date(year) {
  const month = int(1, 12);
  const day = int(1, 28);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function plotFor(genres) {
  const bit = PLOT_BITS[genres[0]] || PLOT_BITS.Drama;
  return bit.charAt(0).toUpperCase() + bit.slice(1) + '.';
}

function art(id) {
  return { poster: `/sample-art/poster/${id}.svg`, backdrop: `/sample-art/backdrop/${id}.svg` };
}

export function buildCatalog(now = new Date()) {
  rand = mulberry32(20261216);
  const titles = [];
  const usedNames = new Set();
  let n = 0;

  const add = (t) => {
    const id = `s${String(++n).padStart(4, '0')}`;
    const added = new Date(now.getTime() - int(0, 120) * 86_400_000 - int(0, 86_000) * 1000);
    titles.push({
      id,
      ...t,
      ...art(id),
      is4k: t.is4k ?? rand() < 0.25,
      awards: t.awards ?? (rand() < 0.15 ? sample(AWARDS, int(1, 2)) : []),
      addedAt: added.toISOString(),
      popularity: Math.round(between(1, 100) * 10) / 10,
      ids: { sample: id },
    });
  };

  for (const col of COLLECTIONS) {
    col.parts.forEach((name, i) => {
      usedNames.add(name);
      const year = 2001 + i * 2 + (col.id === 'northbound' ? 8 : col.id === 'clockwork-detective' ? 3 : 0);
      const genres = [...col.genres];
      add({
        type: 'movie',
        title: name,
        year,
        releaseDate: date(year),
        runtime: int(105, 165),
        rating: Math.round(between(7.0, 9.0) * 10) / 10,
        ageRating: pick(['PG', 'PG-13']),
        genres,
        plot: plotFor(genres),
        cast: makeCast(5),
        collection: { id: col.id, name: col.name },
      });
    });
  }

  // Movies: guarantee every genre gets a decent row.
  for (let i = 0; i < 130; i++) {
    let name;
    do {
      name = rand() < 0.5 ? `The ${pick(ADJ)} ${pick(NOUN)}` : `${pick(ADJ)} ${pick(NOUN)}`;
    } while (usedNames.has(name));
    usedNames.add(name);
    const main = GENRES[i % GENRES.length];
    const genres = [main, ...sample(GENRES.filter((g) => g !== main), int(0, 2))];
    const year = int(1972, 2026);
    add({
      type: 'movie',
      title: name,
      year,
      releaseDate: date(year),
      runtime: int(84, 172),
      rating: Math.round(rating() * 10) / 10,
      ageRating: pick(MOVIE_RATINGS),
      genres,
      plot: plotFor(genres),
      cast: makeCast(int(3, 6)),
      collection: null,
    });
  }

  // TV shows with seasons and episodes.
  for (let i = 0; i < 36; i++) {
    let name;
    do {
      name = `The ${pick(ADJ)} ${pick(SHOW_NOUN)}`;
    } while (usedNames.has(name));
    usedNames.add(name);
    const main = GENRES[(i * 5) % GENRES.length];
    const genres = [main, ...sample(GENRES.filter((g) => g !== main), int(0, 1))];
    const year = int(2008, 2026);
    const runtime = int(24, 58);
    const seasons = Array.from({ length: int(1, 4) }, (_, s) => ({
      season: s + 1,
      episodes: Array.from({ length: int(6, 10) }, (__, e) => ({
        episode: e + 1,
        title: `${pick(ADJ)} ${pick(NOUN)}`,
        runtime: runtime + int(-3, 4),
        plot: 'The stakes rise as old allies return with new secrets.',
      })),
    }));
    add({
      type: 'tv',
      title: name,
      year,
      releaseDate: date(year),
      runtime,
      rating: Math.round(rating() * 10) / 10,
      ageRating: pick(TV_RATINGS),
      genres,
      plot: plotFor(genres),
      cast: makeCast(int(4, 6)),
      collection: null,
      seasons,
    });
  }

  // Mock data only: make a handful of titles share today's month and day so
  // the "Released on this day" row always has something to show.
  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (const t of titles.filter((_, i) => i % 23 === 5)) {
    t.releaseDate = `${t.year}-${mmdd}`;
  }

  return titles;
}
