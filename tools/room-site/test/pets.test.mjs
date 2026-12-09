// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync, readFileSync } from 'node:fs';
import { SPECIES, ORDER, OSIRIS, PAT, MODELS, defaultsFor, switchSpecies, colorOf, modelOf, isOsiris, NAME_MAX, filterName, cleanName, tagText, hintText, looks, describe, arrowMove } from '../play/pets-core.js';

const MODEL_DIR = new URL('../../../assets/models/pets/', import.meta.url);

test('Osiris is the default: an adult grey short-haired male cat with green eyes, asleep', () => {
  assert.deepEqual({ ...OSIRIS }, { species: 'cat', age: 'adult', color: 'grey', pattern: 'none', coat: 'short', name: 'Osiris' });
  assert.ok(isOsiris(OSIRIS));
  assert.equal(modelOf(OSIRIS), 'cat_adult');
  assert.ok(SPECIES.cat.sleeps && SPECIES.cat.eyelids);
  assert.match(SPECIES.cat.eye, /^#[0-9a-f]{6}$/);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(SPECIES.cat.eye.slice(i, i + 2), 16)); assert.ok(g > r && g > b, 'green eyes');
  assert.equal(describe(OSIRIS), 'Grey adult cat, no pattern');
});

test('the tabs and the options the brief asks for', () => {
  assert.deepEqual(ORDER, ['cat', 'dog', 'chameleon', 'snake', 'hamster']);
  assert.deepEqual(ORDER.map(k => SPECIES[k].label), ['Cat', 'Dog', 'Chameleon', 'Snake', 'Hamster']);
  assert.deepEqual(SPECIES.cat.ages.map(a => a[0]), ['kitten', 'adult']);
  assert.deepEqual(SPECIES.cat.colors.map(c => c.id), ['black', 'orange', 'grey', 'brown', 'white']);
  assert.deepEqual(SPECIES.cat.patterns.map(p => p[0]), ['none', 'spot', 'stripes', 'spots']);
  assert.deepEqual(SPECIES.dog.ages.map(a => a[0]), ['puppy', 'adult']);
  assert.deepEqual(SPECIES.dog.coats.map(a => a[0]), ['short', 'long']);
  assert.deepEqual(SPECIES.dog.colors.map(c => c.id), ['black', 'grey', 'white', 'blonde', 'brown']);
  assert.deepEqual(SPECIES.chameleon.colors.map(c => c.id), ['veiled', 'nosybe', 'ambilobe']);
  assert.deepEqual(SPECIES.snake.colors.map(c => c.id), ['green', 'corn', 'ball']);
  assert.deepEqual(SPECIES.hamster.colors.map(c => c.id), ['golden', 'cream', 'black']);
  assert.deepEqual(SPECIES.hamster.patterns.map(p => p[0]), ['none', 'banded', 'domspot', 'roan']);
  for (const k of ORDER) for (const c of SPECIES[k].colors) for (const h of [c.base, c.dark, c.light]) assert.match(h, /^#[0-9a-f]{6}$/, k + ' ' + c.id);
  assert.ok(!SPECIES.snake.eyelids, 'snakes have no eyelids');
  assert.ok(!SPECIES.chameleon.sleeps && !SPECIES.snake.sleeps);
});

test('switching species keeps the name and takes that animal\'s defaults', () => {
  const named = { ...OSIRIS, name: 'Biscuit' };
  for (const k of ORDER) {
    const p = switchSpecies(named, k);
    assert.equal(p.name, 'Biscuit'); assert.equal(p.species, k);
    assert.equal(p.color, k === 'cat' ? 'grey' : SPECIES[k].colors[0].id);
    assert.ok(MODELS.includes(modelOf(p)), modelOf(p));
  }
  assert.deepEqual(switchSpecies(named, 'cat'), { ...OSIRIS, name: 'Biscuit' });
  assert.equal(switchSpecies(named, 'unicorn'), named);
  assert.equal(defaultsFor('unicorn'), null);
  assert.ok(!isOsiris({ ...OSIRIS, name: 'Biscuit' }));
});

test('one model per species and age (and coat, for dogs), all there and each under 400 KB', () => {
  const want = new Set();
  for (const k of ORDER) {
    const S = SPECIES[k];
    for (const age of (S.ages || [[null]]).map(a => a[0])) for (const coat of (S.coats || [[null]]).map(a => a[0])) want.add(modelOf({ ...defaultsFor(k), age, coat }));
  }
  assert.deepEqual([...want].sort(), [...MODELS].sort());
  for (const m of MODELS) {
    const f = new URL(m + '.glb', MODEL_DIR);
    assert.ok(existsSync(f), m + '.glb missing');
    const n = statSync(f).size; assert.ok(n < 400 * 1024, `${m}.glb is ${n} bytes`);
    assert.equal(readFileSync(f).subarray(0, 4).toString(), 'glTF');
  }
});

test('colours and patterns go to the shader as codes', () => {
  assert.equal(looks(OSIRIS).code, PAT.none);
  assert.equal(looks({ ...OSIRIS, pattern: 'stripes' }).code, PAT.stripes);
  assert.equal(looks({ ...defaultsFor('snake'), pattern: 'none' }).code, PAT.none);
  assert.equal(looks(defaultsFor('snake')).code, PAT.snake);
  assert.equal(looks(defaultsFor('chameleon')).code, PAT.cham);
  assert.equal(looks({ ...defaultsFor('hamster'), pattern: 'roan' }).code, PAT.roan);
  assert.equal(looks({ ...OSIRIS, color: 'white' }).white, true);
  assert.equal(colorOf({ species: 'dog', color: 'nope' }).id, 'black', 'an unknown colour falls back to the first');
  assert.equal(looks(defaultsFor('chameleon')).casque, 1);
  assert.equal(looks({ ...defaultsFor('chameleon'), color: 'ambilobe' }).casque, 0);
});

test('the summary reads naturally', () => {
  assert.equal(describe({ ...defaultsFor('dog'), age: 'puppy', color: 'brown' }), 'Brown short-haired puppy, no pattern');
  assert.equal(describe({ ...defaultsFor('dog'), coat: 'long', pattern: 'dogspots' }), 'Black long-haired adult dog, spots all over');
  assert.equal(describe({ ...OSIRIS, age: 'kitten', color: 'orange', pattern: 'stripes' }), 'Orange kitten, stripes');
  assert.equal(describe(defaultsFor('chameleon')), 'Veiled green chameleon');
  assert.equal(describe({ ...defaultsFor('snake'), color: 'corn' }), 'Corn orange-red snake, spotted');
  assert.equal(describe({ ...defaultsFor('hamster'), pattern: 'domspot' }), 'Golden hamster, dominant spot');
});

test('names: letters, numbers, spaces, hyphens and apostrophes, up to 20; empty puts the last one back', () => {
  assert.equal(NAME_MAX, 20);
  assert.equal(filterName('Mr. Whiskers!'), 'Mr Whiskers');
  assert.equal(filterName("D'Artagnan-Jr 2"), "D'Artagnan-Jr 2");
  assert.equal(filterName('Zoë Ñandú 猫'), 'Zoë Ñandú 猫');
  assert.equal(filterName('<img src=x onerror=alert(1)>'), 'img srcx onerroraler');
  assert.equal(filterName('a'.repeat(30)).length, 20);
  assert.equal(filterName(null), '');
  assert.equal(cleanName('  Sir   Pounce  ', 'Osiris'), 'Sir Pounce');
  assert.equal(cleanName('   ', 'Biscuit'), 'Biscuit');
  assert.equal(cleanName('!!!', undefined), 'Osiris');
});

test('the tag and the hint', () => {
  assert.equal(tagText(OSIRIS), 'My cat: ');
  assert.equal(tagText(defaultsFor('hamster')), 'My hamster: ');
  assert.equal(hintText(false), 'Click to change pets!');
  assert.equal(hintText(true), 'Tap to change pets!');
});

test('arrow keys move within a group and wrap', () => {
  assert.equal(arrowMove('ArrowRight', 4, 5), 0);
  assert.equal(arrowMove('ArrowLeft', 0, 5), 4);
  assert.equal(arrowMove('ArrowDown', 1, 3), 2);
  assert.equal(arrowMove('Home', 3, 5), 0);
  assert.equal(arrowMove('End', 0, 5), 4);
  assert.equal(arrowMove('Enter', 0, 5), -1);
});

test('the pet module never sends the name anywhere and sets it as text', () => {
  const src = readFileSync(new URL('../play/pets.js', import.meta.url), 'utf8');
  assert.ok(!/innerHTML[^;\n]*name/i.test(src), 'the name is never put into innerHTML');
  assert.ok(!/fetch\(|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|document\.cookie/.test(src), 'nothing is sent or stored');
  const ev = src.match(/room:pet[^;]*;/); assert.ok(ev, 'the pet-changed event'); assert.ok(!/name/.test(ev[0]), 'the event carries the species only');
});
