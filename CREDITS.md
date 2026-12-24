# Credits

Third-party assets used in the 3D room (`assets/models/room.glb`). Everything else in the room (models, posters, screens, calendar, notes) was made for this site.

## Poly Haven (CC0 — free for any use, credit not required but given)

| Asset | Used for | Author(s) | Licence | Link |
| --- | --- | --- | --- | --- |
| Wood Floor | floorboards | Dimitrios Savva | CC0 | https://polyhaven.com/a/wood_floor |
| Beige Wall 001 | painted plaster on walls and ceiling (recoloured teal / off-white) | Dimitrios Savva, Rico Cilliers | CC0 | https://polyhaven.com/a/beige_wall_001 |
| Oak Veneer 01 | desk top and drawers, the coat hanger by the door | Jenelle van Heerden | CC0 | https://polyhaven.com/a/oak_veneer_01 |
| Rough Linen | desk chair upholstery, duvet, sheets, pillows, headboard, backpack, the navy jacket by the door (recoloured) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/rough_linen |
| Cotton Jersey | knit throw, accent pillow, the cap on the coat rack (recoloured) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/cotton_jersey |
| Weathered Plank Siding | siding on the houses outside the window (recoloured) | Dimitrios Savva | CC0 | https://polyhaven.com/a/weathered_plank_siding |
| Roof Slates 02 | roofs outside the window | Rob Tuytel | CC0 | https://polyhaven.com/a/roof_slates_02 |
| Asphalt 02 | street outside the window | Rob Tuytel | CC0 | https://polyhaven.com/a/asphalt_02 |
| Potted Plant 02 | plant by the left-wall bookshelf (simplified) | Rico Cilliers | CC0 | https://polyhaven.com/a/potted_plant_02 |
| Potted Plant 04 | succulent on the floating shelf | James Ray Cock | CC0 | https://polyhaven.com/a/potted_plant_04 |
| Decorative Book Set 01 | books on both bookcases (rearranged, simplified, baked into one texture per bookcase) | James Ray Cock | CC0 | https://polyhaven.com/a/decorative_book_set_01 |
| Wool Boucle | round rug weave (recoloured) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/wool_boucle |
| Poly Wool Herringbone | area rug weave, chair mesh, speaker grilles, desk mat (recoloured) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/poly_wool_herringbone |

## Surface detail layers (`assets/models/detail-512.ktx2`, `detail-256.ktx2`)

Small greyscale tiles laid over the room's surfaces at their real size (built by `tools/room-build/pipeline/detail_maps.mjs`
from each swatch's height and colour maps, filtered so only the weave or grain is left). All Poly Haven, CC0. Plaster,
paper, brushed metal, cork, pebbled plastic, the knit and the fine grain are drawn by the same script.

| Asset | Used for | Author(s) | Licence | Link |
| --- | --- | --- | --- | --- |
| Rough Linen | bedding, pillows, lampshade, chair seat, shirts in the closet, sheer curtains and tapestry (finer) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/rough_linen |
| Wool Boucle | the round rug, the accent pillow, the trees' leaves outside (much larger) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/wool_boucle |
| Velour Velvet | the navy rug's pile, the velvet hangers | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/velour_velvet |
| White Oak Veneer | grain on every wooden piece and the floorboards, the guitar | Jenelle van Heerden | CC0 | https://polyhaven.com/a/white_oak_veneer |
| Terlenka | the backpack's nylon, the bomber jacket | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/terlenka |
| Waffle Pique Cotton | the chair's mesh back, speaker and amp grilles, sneaker uppers (scaled down) | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/waffle_pique_cotton |
| Fabric Leather 02 | the beanbag, boots, the amp's tolex | Rob Tuytel | CC0 | https://polyhaven.com/a/fabric_leather_02 |
| Caban | the headboard's upholstery, the blazer, the desk mat | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/caban |
| Denim Fabric 03 | twill: the cap, jeans and chinos, the hamper's weave | Rico Cilliers, colormass | CC0 | https://polyhaven.com/a/denim_fabric_03 |

## Fonts

Inter by Rasmus Andersson and the Inter Project Authors (SIL Open Font License 1.1, https://github.com/rsms/inter), self-hosted in `assets/fonts/` for the whole interface; licence in `assets/fonts/Inter-OFL.txt`.

Bricolage Grotesque and Hanken Grotesk (SIL Open Font License) letter the in-room artwork (monitor screens, posters, notes). They are baked into those images; the site itself no longer loads them.

## Music

The guitar game in the room plays seven tunes, all in the public domain (the seventh, Jingle Bells, unlocks once everything in the room is found). Each was transcribed by hand for this site (melody, chords and rhythm written out from the tune itself; no MIDI files or tabs were downloaded), and every sound is synthesized in the browser with Web Audio. The transcriptions are in `tools/room-site/play/songs.src.js`.

| Title | Composer | Status |
|---|---|---|
| Ode to Joy (from Symphony No. 9) | Ludwig van Beethoven, 1824 | Public domain |
| When the Saints Go Marching In | Traditional, American spiritual | Public domain |
| Greensleeves | Traditional, English, 16th century | Public domain |
| Für Elise (opening theme) | Ludwig van Beethoven, 1810 | Public domain |
| In the Hall of the Mountain King (from Peer Gynt) | Edvard Grieg, 1875 | Public domain |
| William Tell Overture (finale galop) | Gioachino Rossini, 1829 | Public domain |
| Jingle Bells (bonus song) | James Lord Pierpont, 1857 | Public domain |

### The record player's records

The record player by the bed plays seven real recordings (the seventh, The Entertainer, unlocks once everything in the room is found). For every one, **both the composition and the recording** are free to use: each file page on Wikimedia Commons was read for the licence of the recording itself, not just the music. Recordings under CC BY, CC BY-SA, non-commercial terms, historical recordings still protected in the US (anything before 1923 that isn't clearly released, or later commercial pressings) and Internet Archive 78s were left out. The files were trimmed, levelled to the same loudness and encoded to MP3 for this site by `tools/room-build/records_audio.py` (in `assets/audio/records/`). Musopen asks for a link to musopen.org where its recordings are used: https://musopen.org/

| File | Piece | Composer | Performer | Recording licence | Source |
|---|---|---|---|---|---|
| `clairdelune.mp3` | Clair de lune (Suite bergamasque), arranged for brass | Claude Debussy (c. 1890, public domain) | Wright Brass, United States Air Force Band of Flight (from *Blue Skies*, 1993) | Public domain: a work of the US Air Force (PD-USGov-Military-Air Force) | https://commons.wikimedia.org/wiki/File:Clair_de_Lune_-_Wright_Brass_-_United_States_Air_Force_Band_of_Flight.mp3 (originally https://www.music.af.mil/Multimedia/Music/Public-Domain-Music/) |
| `gymnopedie.mp3` | Gymnopédie No. 1 | Erik Satie (1888, public domain) | Robin Alciatore, piano, for Musopen | Public domain (released by the performer through Musopen, PD-author) | https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg |
| `nocturne.mp3` | Nocturne in E-flat major, Op. 9 No. 2 | Frédéric Chopin (1832, public domain) | Frank Lévy, piano, for Musopen's "Set Chopin Free" | Public domain (Musopen, PD-author) | https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac |
| `cello.mp3` | Cello Suite No. 1 in G major, BWV 1007: Prélude | Johann Sebastian Bach (c. 1720, public domain) | "Chris" (Wikimedia Commons user Fopseh), cello, 2024 | CC0 1.0 (released into the public domain by the performer) | https://commons.wikimedia.org/wiki/File:Bach_Cello_Suite_1_Prelude_(BWV_1007)_Played_by_Chris.ogg |
| `moonlight.mp3` | Piano Sonata No. 14 "Moonlight", Op. 27 No. 2: I. Adagio sostenuto | Ludwig van Beethoven (1801, public domain) | Paul Pitman, piano, for Musopen | Public domain (Musopen, PD-author; OTRS ticket 2008012110017088) | https://commons.wikimedia.org/wiki/File:Ludwig_van_Beethoven_-_sonata_no._14_in_c_sharp_minor_%27moonlight%27,_op._27_no._2_-_i._adagio_sostenuto.ogg |
| `aria.mp3` | Goldberg Variations, BWV 988: Aria | Johann Sebastian Bach (1741, public domain) | Kimiko Ishizaka, piano (the Open Goldberg Variations, 2012) | CC0 1.0 | https://commons.wikimedia.org/wiki/File:Kimiko_Ishizaka_-_01_-_Aria.ogg |
| `entertainer.mp3` (bonus) | The Entertainer | Scott Joplin (1902, public domain) | Piano roll, from *Frog Legs: Ragtime Era Favorites* (Free Music Archive) | CC0 1.0 (the performance); composition PD | https://commons.wikimedia.org/wiki/File:Scott_Joplin_-_04_-_The_Entertainer_1902_piano_roll.mp3 |

No piece here is one of the guitar game's tunes. Clair de lune is a brass arrangement because no solo-piano recording of it on Commons is public domain or CC0 as a recording (the ones checked are CC BY or CC BY-SA).

## The pets

The pets on the bed (models, rigs, animations, fur and scale textures) are made from scratch by the scripts in
`tools/room-build/` (`pets_build.py`, `pets_species.py`): no downloaded models, textures or scans. Their colours and markings
follow the sources listed in `docs/pets-research.md`. The purr, sigh and squeak are synthesised in the browser.

## Closet clothes and shoes

Modelled by script for this site (`tools/room-build/closet_parts.py`). Their fabric and leather textures are procedural (made in Blender and baked), so no third-party textures or models are used. The sizes follow the sources listed in `docs/closet-research.md`.

## Privacy

The site sets no cookies and stores nothing in your browser. Optional visit counting uses GoatCounter (no cookies, no personal data, respects Do Not Track); it is switched off. See README.md, "Privacy".
