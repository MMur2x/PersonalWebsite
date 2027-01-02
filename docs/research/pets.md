# Pets on the bed: research notes

What each animal really looks like, and how it really sleeps or rests. Every model, colour and pattern in the pet picker
(`tools/room-site/play/pets-core.js`) comes from this page. Where the brief's starting values held up they are kept; where the
sources said something different, the change is noted under **Correction**. Sources are listed under each animal, preferring
breed clubs, zoos, university and encyclopedia pages over shops. A few points only have pet-care sites behind them, and they
are marked *(secondary)*.

Colours are given as the sRGB hex values the site uses, picked to match the descriptions under the room's warm light. They
are starting points for a believable coat, not measurements.


## Target proportions

The numbers the models are built to (`tools/room-build/pets/pets_species.py`). "Skull" is the radius of the skull, `hs` in the
script. Pictures looked at are on Wikimedia Commons; for the ones marked *(no picture)* the site could not be reached at the
time, and the proportions come from the breed and species notes below.

| | Head : body | Muzzle | Ears | Legs and tail |
|---|---|---|---|---|
| Dog, adult | skull 1/10 of the length from nose to tail | as long as the skull (1.0), boxy, flat on top, a clear stop | hang, folded at the top, wide above and pointed below, to the jaw line | front paws crossed under the chin, a hind foot by the muzzle, tail thick at the root and tapering |
| Dog, puppy | bigger: skull 1/8 of a shorter body, body 1.27 x as thick | .5 to .6 of the skull | the same, larger for its face | paws 1.25 x as big for the legs |
| Cat, adult *(no picture)* | skull about 1/8 | short: .55 of the skull, two whisker pads, a chin | upright triangles, 1/3 of the head high, set wide, turned out | paws under the chin, tail as thick as a front leg, round the front to the nose |
| Cat, kitten *(no picture)* | head 1 : 2.5 of the body | .8 of the adult's | 1.2 x the adult's for its face | as the adult |
| Hamster | head a third of the body, no neck | blunt | round, thin, 2/3 of the head wide | pear-shaped, widest at the rump; pink feet; a stub of a tail |
| Chameleon (veiled) | body a leaf: about 1/3 as wide as it is high | | the casque about as tall as the head | feet like mittens round the branch; tail a flat spiral of two turns |
| Snake | head 1.3 x the neck's width | a rounded spear | | three layers of coil, the head on top; the last 15% thins to a point |

Pictures: dog, [curled up on a blanket](https://commons.wikimedia.org/wiki/File:Dog_sleeping_curled_up_on_his_blanket_during_the_day_at_his_master%27s_workplace_in_a_shop.jpg)
(hind foot at the nose, tail round the front) and [asleep in Syria](https://commons.wikimedia.org/wiki/File:Sleeping_dog_in_Syria.jpg); puppy,
[a grey Labrador](https://commons.wikimedia.org/wiki/File:Sleeping_grey_labrador_puppy.jpg) (head between the paws); chameleon,
[a Yemen chameleon](https://commons.wikimedia.org/wiki/File:Yemen_Chameleon.jpg); hamster,
[a golden hamster from the front](https://commons.wikimedia.org/wiki/File:Golden_hamster_front_1.jpg); snake, [a corn snake](https://commons.wikimedia.org/wiki/File:CornSnake.jpg).
Nothing from them is used on the site.

**Colours changed in this round** (the first ones came out washed out): blonde dog `#c9923f` with a paler belly `#e0b878` and a
darker back `#a8742e`; grey cat `#6f757c`, belly `#9aa0a6`, stripes `#3f444a`; golden hamster `#b5742f`, ticking `#8a5424`, belly
`#f1e6d2`; veiled chameleon `#4f9a2e` with `#e0b02c` bands; corn snake `#e0772a`. The green snake is now an even bright green
(`#4fb52c`) with a yellow belly, not the anaconda described below.

---

## Cat (Osiris, and the cat options)

**Osiris.** An adult male, grey ("blue" in cat-fancy terms), short-haired, green-eyed: the look the Cat Fanciers' Association
describes for the Russian Blue, a bright blue-grey short, plush coat with silver-tipped guard hairs and vivid green eyes.
He is not meant to be a show cat. The soft silver tipping is what the fur texture imitates.

- Grey coat: base `#7d8288`, tips lighter (`#a9adb2`), the undercoat darker (`#5b5f65`).
- Eyes: vivid green (`#6fae3c` iris ring, `#9ccc4e` toward the pupil).

**Eyes for the other cat colours.** The sources cover the Russian Blue's green eyes; none tie an eye colour to the other
coats in the picker, so every cat option keeps Osiris's green eyes (a normal adult cat eye colour) with the cat's vertical
slit pupil.

**Kitten vs adult.** Kittens have a head that is large for the body, big ears, and short, stubby legs. The long-leg growth
comes at about 6 to 9 months, and a cat is fully grown at about 12 months (later in big breeds). Kittens are born with blue eyes. The adult
colour starts to come in at about 7 weeks and is complete by about 3 months, so the picker's kitten (a few months old) has its adult eye
colour. The kitten model is built to those proportions (head about 1.35x the adult's relative to the body, legs about
0.75x, body smaller), not scaled down.

**How cats sleep.** The common resting curl ("crescent"): curled into a tight ball, the tail wrapped round and often over
the nose, paws tucked under. It keeps heat in. Osiris lies in this curl, head resting on his front paws and tail across
them. Twitching ears and small tail-tip flicks while asleep are normal *(secondary)*.

**Colours (picker).** Black, Orange, Grey, Brown, White, as asked. "Orange" is the cat-fancy *red*, and "Grey" is *blue*.
For "Brown" the coat is a warm chocolate brown (the sources found did not cover base-colour genetics, so this one is a choice, not a finding).

| Name | Base | Darker shade (stripes, spots) |
|---|---|---|
| Black | `#1d1b1a` | `#0e0d0d` |
| Orange | `#c8742f` | `#93501e` |
| Grey | `#7d8288` | `#565a60` |
| Brown | `#6b4630` | `#462c1d` |
| White | `#e9e4da` | `#c9c1b4` |

**Patterns.**
- *Stripes*: the mackerel tabby, the original and most common tabby pattern: narrow parallel stripes running down the
  sides. Drawn in the darker shade of the coat.
- *Spots*: the spotted tabby, which is a mackerel tabby whose stripes are broken into spots by a modifier gene. Spots run
  in lines along the sides, in the darker shade.
- *One spot*: white spotting. A single patch of contrasting colour: white on a dark coat (a chest and belly patch),
  or a dark patch on a white cat. Black, brown, grey and orange cats get a white patch; a white cat gets a grey patch.
- *None*: a solid (self) coat.

**Correction.** None. A white cat with stripes or spots would really be a pale cream tabby. The picker uses a light warm grey as the
darker shade on white, which reads as that.

Sources:
- [CFA: Russian Blue](https://cfa.org/breed/russian-blue/) (coat, silver tipping, vivid green eyes)
- [Russian Blue, Wikipedia](https://en.wikipedia.org/wiki/Russian_Blue)
- [Hill's Pet: Russian Blue](https://www.hillspet.com/cat-care/cat-breeds/russian-blue)
- [CFA: Patterns in the domesticated cat, tabby patterns](https://cfa.org/cat-talk/domestic-cat-patterns-2-tabby/)
- [Tabby cat, Wikipedia](https://en.wikipedia.org/wiki/Tabby_cat) (mackerel, classic, spotted, ticked; spotted as a modified mackerel)
- [Royal Canin: kitten development from birth to adulthood](https://www.royalcanin.com/au/cats/kitten/kitten-development-from-birth-to-adulthood)
- [Catster: when do cats stop growing](https://www.catster.com/cat-health-care/when-do-cats-stop-growing/) *(secondary)*
- [Chewy: do kittens' eyes change colour](https://www.chewy.com/education/cat/general/do-kittens-eyes-change-color) *(secondary)*
- [VCA Hospitals: cat sleeping positions decoded](https://vcahospitals.com/resources/behavior-cat/cat-sleeping-positions-decoded)
- [PetMD: cat sleeping positions and what they mean](https://www.petmd.com/cat/general-health/cat-sleeping-positions-and-what-they-mean)

## Dog

**Puppy vs adult.** A puppy has a rounder, larger head for its body, a shorter muzzle and larger eyes. These are the same
"juvenile" features that some adult companion breeds keep (neoteny). Puppies also have big paws for their legs. No source
gave a measure for this, but it shows in every growth photo; the brief asks for it. The puppy model has a head about 1.3x
relative to the body, a muzzle about 0.65x as long, and paws about 1.2x.

**Coats.**
- *Short hair*: a short, dense, flat coat like the Labrador Retriever's. Labradors come in black, yellow (fox-red to light
  cream) and chocolate.
- *Long hair*: a flat or wavy coat with "good feathering", like the Golden Retriever's (Royal Kennel Club standard): long
  fringes on the backs of the legs, the underside of the tail (a plume), the ears and the chest. The long-coat model is a
  different mesh, fuller round the neck and chest, with feathering on the ears, the backs of the legs and the tail, not just a
  different texture.

**Colours (picker).** Black, Grey, White, Blonde, Brown, as asked: black and chocolate brown as in the Labrador, "Blonde"
the yellow-to-gold range of the Labrador and the Golden Retriever, plus grey and white.

| Name | Base | Spots (slightly darker) |
|---|---|---|
| Black | `#1c1a19` | `#0f0e0d` |
| Grey | `#8a8b8c` | `#6a6b6d` |
| White | `#ebe6dc` | `#cfc7ba` |
| Blonde | `#d9b27a` | `#b98f58` |
| Brown | `#5e3a26` | `#432819` |

Spots are scattered over the whole coat, a little darker than the base, as asked.

**Eyes.** Brown: the Labrador standard asks for "brown or hazel", the Golden Retriever's "dark brown". The picker's dogs have
brown eyes (`#5a3a22`), round pupils.

**Correction.** The two breed standards behind the coats only allow black, yellow and chocolate (Labrador) or gold to cream
(Golden), and no spots. Grey, white and spotted dogs come from other breeds and mixes; they are kept because the brief asks
for them, in plain colours close to the listed ones, and the spots are small, a little darker than the coat.

**How dogs sleep.** The "donut": curled into a tight ball with all four legs tucked close and the nose resting on the hind
legs or tucked under the tail. It keeps heat in and covers the belly. Every dog option sleeps like this.

Sources:
- [Royal Kennel Club: Golden Retriever breed standard](https://www.royalkennelclub.com/breed-standards/gundog/retriever-golden/) (coat, feathering, colours; eyes "dark brown")
- [Royal Kennel Club: Labrador Retriever breed standard](https://www.royalkennelclub.com/breed-standards/gundog/retriever-labrador) (colours; eyes "brown or hazel")
- [Outdoor Life: Labrador Retriever colours](https://www.outdoorlife.com/hunting/labrador-retriever-colors/) (AKC's black, yellow, chocolate)
- [University of Illinois ANSC 207: body structure (neoteny in dogs)](https://cdn.citl.illinois.edu/courses/ANSC207/week2/body_structure/web_data/file9.htm)
- [PMC: muzzle length and infant-like facial proportions in 42 breeds](https://pmc.ncbi.nlm.nih.gov/articles/PMC10936394/)
- [PetMD: dog sleeping positions](https://petmd.com/dog/wellness/5-dog-sleeping-positions-and-what-they-mean)
- [Purina: dog sleeping positions](https://www.purina.com/articles/dog/behavior/understanding-dogs/dog-sleeping-positions)

## Chameleon

**Colours.** The three in the brief hold up:
- *Veiled green* (veiled chameleon, *Chamaeleo calyptratus*): green, with bands of yellow (or blue) across the flanks
  and some mottling; females are green with tan, orange or white mottling. The tall casque on the head is the species' mark.
  Base `#5f9a3a`, bands `#d8c24a`, mottling `#c9a46a`.
- *Nosy Be blue* (panther chameleon, *Furcifer pardalis*, from Nosy Be, Ankify and Ambanja): blue to blue-green or turquoise.
  Base `#2f8fa4`, a lighter lateral stripe `#a9d9d4`, bars `#2a6f86`.
- *Ambilobe red* (panther chameleon from Ambilobe, Antsiranana and Sambava): red, green or orange; the picker's is the red
  form. Base `#c4452f`, bars `#e08a3a`.
  The veiled chameleon's tall casque is part of its look; the model has it as a shape key that the two panther colours turn
  down.

**How they rest.** Chameleons rest and sleep clutching a branch with all four feet, often with the tail curled into a
tight spiral, in the same area they feed. Asleep they turn pale, so the picker's chameleon is *resting* (awake, eyes
open), showing its normal colours, with the slow independent eye swivel chameleons are known for.

**Correction.** None to the colours. Females and juveniles are mostly tan-brown; the picker's colours are the males' (the
brief's choice).

Sources:
- [Veiled chameleon, Wikipedia](https://en.wikipedia.org/wiki/Veiled_chameleon)
- [Animal Diversity Web: *Chamaeleo calyptratus*](https://animaldiversity.org/accounts/Chamaeleo_calyptratus/)
- [National Geographic: veiled chameleon](https://www.nationalgeographic.com/animals/reptiles/facts/veiled-chameleon)
- [Panther chameleon, Wikipedia](https://en.wikipedia.org/wiki/Panther_chameleon) (locales: Nosy Be blue; Ambilobe red, green or orange)
- [Animal Diversity Web: *Furcifer pardalis*](https://animaldiversity.org/accounts/Furcifer_pardalis/)
- [The Conversation: can chameleons change colour when they sleep?](https://theconversation.com/curious-kids-can-chameleons-change-colour-when-they-sleep-135703) (pale when asleep)
- [Science News: these colors don't run](https://www.sciencenews.org/article/these-colors-dont-run)
- [National Geographic: chameleons](https://www.nationalgeographic.com/animals/reptiles/facts/chameleon) (tails wrapped round branches)

## Snake

**Colours.**
- *Dark green*: the green anaconda's colouring, olive green with black blotches along the body and an orange-yellow
  stripe on each side of the head. Base `#4a5a2c`, blotches `#1b1d14`, head stripe `#c9902f`.
- *Corn orange-red* (corn snake, *Pantherophis guttatus*): an orange or brown body with large red blotches (saddles)
  outlined in black down the back, and a black-and-white checkered belly. Base `#d9772f`, saddles `#b2341f`, outlines `#1a1310`,
  belly `#e8e0d0` with `#1a1714` checks.
- *Ball-python brown* (*Python regius*): a dark brown to black body with tan to golden blotches on the back and sides
  (the "alien head" shapes, often with dark centres), a white-to-cream belly, and a dark brown head with stripes on each side. Base
  `#3a2a1c`, blotches `#b8935a`, belly `#e3d8bf`.

**Patterns.** *Spotted* draws each species' own markings: blotches for the green one, saddles for the corn snake, alien-head blotches for
the ball python. *Plain* is the base colour alone (the belly stays as it is).

**Eyes.** Snakes have no movable eyelids: a clear scale (the brille) covers each eye, so the snake's eyes are always open.

**How they rest.** Loosely coiled, the head resting on the top coil. They spend much of their time coiled. The tongue
flicks out and in now and then, bringing scent to the Jacobson's (vomeronasal) organ in the roof of the mouth. The forked
tip picks up scent from two points at once.

**Correction.** The brief's "dark green" had no species behind it; the green anaconda's look (olive with black blotches)
is the researched one, and "Plain" gives the plain dark green.

Sources:
- [Corn snake, Wikipedia](https://en.wikipedia.org/wiki/Corn_snake)
- [A-Z Animals: corn snake morphs](https://a-z-animals.com/blog/corn-snake-morphs-the-complete-list/) *(secondary; wild type: red blotches outlined in black on orange, checkered belly)*
- [Florida Museum / UF Wildlife: ball python](https://ufwildlife.ifas.ufl.edu/snakes/ballpython.shtml)
- [Animal Diversity Web: *Python regius*](https://animaldiversity.org/site/accounts/information/Python_regius.html)
- [DesertUSA: the royal python (ball python)](https://www.desertusa.com/reptiles/ball-python.html) (blotches with light borders, cream belly)
- [Green anaconda, Wikipedia](https://en.wikipedia.org/wiki/Green_anaconda)
- [Brille, Wikipedia](https://en.wikipedia.org/wiki/Brille) (no eyelids; the eye cap)
- [Britannica: reptile chemoreception](https://www.Britannica.Com/animal/reptile/Chemoreception) (tongue flick and Jacobson's organ)
- [Britannica: smelling in stereo, why snakes have forked tongues](https://www.britannica.com/story/smelling-in-stereo--the-real-reason-snakes-have-flicking-forkedtongues)

## Hamster (Syrian)

**Colours.**
- *Golden*: the wild-type, a reddish-brown coat with black ticking, each hair grey at the base and gold at the tip; an
  ivory belly, black eyes and grey ears. Base `#c0823e`, ticking `#3b2a1c`, belly `#efe4cf`.
- *Cream* (black-eyed cream): a sandy to orange-cream self colour, black eyes, usually dark grey ears. Base `#e2c28f`.
- *Black*: an even, very dark black, with some white on the paws and belly. Base `#1f1c1b`, paws and belly `#e9e3d8`.

**Patterns.**
- *Banded*: a white band round the middle of the body, from a narrow strip to most of the body.
- *Dominant spot*: a white body with coloured spots scattered over it.
- *Roan*: white, ticked with colour that is heaviest round the head and gives an even marbled look over the rest of
  the top coat. The white is white to the roots.
- *None*: the colour alone.

**How they sleep.** By day, in the nest, curled into a round ball with the head tucked down to the belly. The whiskers
move a great deal (up to 30 times a second while active); asleep they twitch now and then.

**Correction.** One source says roan only occurs in cream-based hamsters, another that it is white ticked with any colour.
The picker allows roan with all three colours (the colour is only the ticking), noting the disagreement here. The brief's
"roan" (colour on the head fading down the body) matches Wikipedia's description.

Sources:
- [Syrian hamster variations, Wikipedia](https://en.wikipedia.org/wiki/Syrian_hamster_variations) (golden, black-eyed cream, black; banded, dominant spot, roan)
- [Omlet: hamster varieties](https://www.omlet.co.uk/guide/hamsters/getting_a_hamster/hamster_varieties) *(secondary)*
- [RSPCA: understanding hamster behaviour](https://rspca.org.uk/adviceandwelfare/pets/rodents/hamsters/behaviour) (nocturnal; sleep by day)
- [RSPCA: hamster care](https://rspca.org.uk/adviceandwelfare/pets/rodents/hamsters) (whiskers)
- [A-Z Animals: are hamsters nocturnal](https://a-z-animals.com/blog/are-hamsters-nocturnal-or-diurnal-their-sleep-behavior-explained/) *(secondary; curled in a ball in the nest)*
