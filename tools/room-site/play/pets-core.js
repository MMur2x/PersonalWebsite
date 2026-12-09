/* The pet on the bed: what each animal can look like, and the rules for its name tag. No three.js here, so the tests can
   load it in Node. Every colour, pattern and eye colour comes from docs/pets-research.md (sources there); the colours are the
   sRGB values listed in that file.
   A pet is { species, age, color, pattern, coat, name }. One model per species and age (and coat, for dogs): the colours and
   patterns are drawn by the site's shader from each model's _BODY coordinates (along the body, round it, which part). */

// the shader's pattern codes (pets.js draws them)
export const PAT = { none: 0, spot: 1, stripes: 2, spots: 3, dogspots: 4, banded: 5, domspot: 6, roan: 7, snake: 8, cham: 9 };

const C = (id, name, base, dark, light, extra) => ({ id, name, base, dark, light: light || '#ece6dc', ...(extra || {}) });

export const SPECIES = {
  cat: {
    word: 'cat', label: 'Cat', ages: [['kitten', 'Kitten'], ['adult', 'Adult']], sleeps: true, eyelids: true, pupil: 'slit', eye: '#7fb53f', nose: '#6f6a6d',
    colors: [C('black', 'Black', '#1d1b1a', '#0e0d0d', '#ebe5da'), C('orange', 'Orange', '#c8742f', '#93501e', '#efe3cf'), C('grey', 'Grey', '#7d8288', '#565a60', '#e9e5de'),
      C('brown', 'Brown', '#6b4630', '#462c1d', '#ece3d4'), C('white', 'White', '#e9e4da', '#c9c1b4', '#8d9096')],   // light: the One-spot patch (white on a dark coat, grey on white)
    patterns: [['none', 'None'], ['spot', 'One spot'], ['stripes', 'Stripes'], ['spots', 'Spots']],
    model: o => (o.age === 'kitten' ? 'cat_kitten' : 'cat_adult'), sound: 'purr'
  },
  dog: {
    word: 'dog', label: 'Dog', ages: [['puppy', 'Puppy'], ['adult', 'Adult']], coats: [['short', 'Short hair'], ['long', 'Long hair']], sleeps: true, eyelids: true, pupil: 'round', eye: '#5a3a22', nose: '#1f1a18',
    colors: [C('black', 'Black', '#1c1a19', '#0f0e0d'), C('grey', 'Grey', '#8a8b8c', '#6a6b6d'), C('white', 'White', '#ebe6dc', '#cfc7ba'),
      C('blonde', 'Blonde', '#d9b27a', '#b98f58'), C('brown', 'Brown', '#5e3a26', '#432819')],
    patterns: [['none', 'None'], ['dogspots', 'All over']], patternLabel: 'Spots',
    model: o => 'dog_' + (o.age === 'puppy' ? 'puppy' : 'adult') + (o.coat === 'long' ? '_long' : ''), sound: 'sigh'
  },
  chameleon: {
    word: 'chameleon', label: 'Chameleon', sleeps: false, eyelids: false, pupil: 'pin', eye: null, nose: null,
    colors: [C('veiled', 'Veiled green', '#5f9a3a', '#d8c24a', '#c9a46a', { casque: 1 }), C('nosybe', 'Nosy Be blue', '#2f8fa4', '#2a6f86', '#a9d9d4', { casque: 0 }),
      C('ambilobe', 'Ambilobe red', '#c4452f', '#e08a3a', '#e3b07a', { casque: 0 })],
    patterns: [['cham', 'Natural']], fixedPattern: true,
    model: () => 'chameleon', sound: null
  },
  snake: {
    word: 'snake', label: 'Snake', sleeps: false, eyelids: false, pupil: 'round', eye: '#1d1a14', nose: null,
    colors: [C('green', 'Dark green', '#4a5a2c', '#1b1d14', '#c9b98a', { accent: '#c9902f', belly: '#c9b98a', eye: '#4a4526' }),
      C('corn', 'Corn orange-red', '#d9772f', '#b2341f', '#e8e0d0', { accent: '#1a1310', belly: '#e8e0d0', eye: '#b8562a' }),   // corn snakes: a round pupil in an orange-red iris
      C('ball', 'Ball python brown', '#3a2a1c', '#b8935a', '#e3d8bf', { accent: '#1c140d', belly: '#e3d8bf', eye: '#4b3527', pupil: 'slit' })],   // pythons: a vertical pupil
    patterns: [['snake', 'Spotted'], ['none', 'Plain']],
    model: () => 'snake', sound: null
  },
  hamster: {
    word: 'hamster', label: 'Hamster', sleeps: true, eyelids: true, pupil: 'none', eye: '#0d0b0b', nose: '#c98f8a',
    colors: [C('golden', 'Golden', '#c0823e', '#3b2a1c', '#efe4cf'), C('cream', 'Cream', '#e2c28f', '#c9a46e', '#f1e9da'), C('black', 'Black', '#1f1c1b', '#121010', '#e9e3d8')],
    patterns: [['none', 'None'], ['banded', 'Banded'], ['domspot', 'Dominant spot'], ['roan', 'Roan']],
    model: () => 'hamster', sound: 'squeak'
  }
};
export const ORDER = ['cat', 'dog', 'chameleon', 'snake', 'hamster'];
export const OSIRIS = Object.freeze({ species: 'cat', age: 'adult', color: 'grey', pattern: 'none', coat: 'short', name: 'Osiris' });

// the defaults when you switch species (the name stays)
export function defaultsFor(species) {
  const S = SPECIES[species]; if (!S) return null;
  if (species === 'cat') return { species, age: 'adult', color: 'grey', pattern: 'none', coat: 'short' };
  return { species, age: S.ages ? 'adult' : null, color: S.colors[0].id, pattern: S.patterns[0][0], coat: S.coats ? 'short' : null };
}
export function switchSpecies(pet, species) { const d = defaultsFor(species); return d ? { ...d, name: pet.name } : pet; }
export function colorOf(pet) { const S = SPECIES[pet.species]; return S.colors.find(c => c.id === pet.color) || S.colors[0]; }
export function modelOf(pet) { return SPECIES[pet.species].model(pet); }
export const MODELS = ['cat_adult', 'cat_kitten', 'dog_adult', 'dog_adult_long', 'dog_puppy', 'dog_puppy_long', 'chameleon', 'snake', 'hamster'];
export function isOsiris(pet) { return ['species', 'age', 'color', 'pattern'].every(k => pet[k] === OSIRIS[k]) && pet.name === OSIRIS.name; }

/* the name: up to 20 letters, numbers, spaces, hyphens and apostrophes (any alphabet). Anything else is dropped as you type;
   spaces are tidied when you save; an empty name puts the last one back. It is only ever set as text (textContent), and it is
   never sent anywhere: not to analytics, not stored. */
export const NAME_MAX = 20;
const NOT_ALLOWED = /[^\p{L}\p{M}\p{N} '’-]/gu;
export function filterName(s) { return String(s == null ? '' : s).replace(NOT_ALLOWED, '').slice(0, NAME_MAX); }
export function cleanName(s, prev) {
  const v = filterName(s).replace(/\s+/g, ' ').trim();
  return v ? v : (prev || OSIRIS.name);
}
export const tagText = pet => 'My ' + SPECIES[pet.species].word + ': ';
export const hintText = touch => (touch ? 'Tap' : 'Click') + ' to change pets!';

/* the shader's inputs for a pet: colours (sRGB hex) and the pattern code */
export function looks(pet) {
  const S = SPECIES[pet.species], c = colorOf(pet), p = pet.pattern;
  let code = PAT[p] ?? 0;
  if (pet.species === 'snake') code = p === 'snake' ? PAT.snake : PAT.none;
  if (pet.species === 'chameleon') code = PAT.cham;
  return { code, base: c.base, dark: c.dark, light: c.light, accent: c.accent || c.dark, belly: c.belly || null, variant: S.colors.indexOf(c),
    eye: c.eye || S.eye, pupil: c.pupil || S.pupil, nose: S.nose, casque: c.casque ?? 0, white: pet.species === 'cat' && pet.color === 'white' };
}

// the picker's live summary, for screen readers ("Grey adult cat, no pattern")
export function describe(pet) {
  const S = SPECIES[pet.species], c = colorOf(pet), bits = [c.name];
  if (S.coats) bits.push(pet.coat === 'long' ? 'long-haired' : 'short-haired');
  const young = S.ages && pet.age === S.ages[0][0];   // a kitten, a puppy: the word says it all
  bits.push(young ? S.ages[0][1].toLowerCase() : (S.ages ? 'adult ' : '') + S.word);
  const pat = S.patterns.find(x => x[0] === pet.pattern);
  if (!S.fixedPattern && pat) bits.push(pat[0] === 'none' ? 'no pattern' : (S.patternLabel ? S.patternLabel.toLowerCase() + ' ' : '') + pat[1].toLowerCase());
  return bits.join(' ').replace(/^(\w)/, m => m.toUpperCase()).replace(/ (no pattern|spots all over|one spot|stripes|spots|banded|dominant spot|roan|spotted|plain)$/, ', $1');
}

/* arrow keys within a group of buttons (tabs, swatches): returns the index to move to, or -1 */
export function arrowMove(key, i, n) {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (i + 1) % n;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return -1;
}
