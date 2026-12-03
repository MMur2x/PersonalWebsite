/* The six songs (and a seventh, the bonus for finding everything in the room), transcribed by hand for this site (melody and harmony written out from the public-domain tunes; no
   downloaded MIDI or tabs). make-charts.mjs turns them into the chart files the game loads (assets/play/songs/*.json).
   Melody: "pitch:beats" (beats are quarter notes; .5 = eighth), "r" is a rest, "|" marks a bar (checked against the time
   signature). Chords: one per bar, or "X/Y" for two halves. Tempo: [bar, quarter-note bpm] changes. */
export const SONGS = [
  {
    id: 'ode', title: 'Ode to Joy', composer: 'Ludwig van Beethoven', year: 1824, level: 'Easiest', stars: 1, ts: [4, 4],
    tempo: [[0, 112]], drums: 'rock', bass: 'two', pad: false, easyLanes: 3, chordEvery: 2,
    parts: {
      A1: ['E4:1 E4:1 F4:1 G4:1 | G4:1 F4:1 E4:1 D4:1 | C4:1 C4:1 D4:1 E4:1 | E4:1.5 D4:.5 D4:2', 'C | G | C | G'],
      A2: ['E4:1 E4:1 F4:1 G4:1 | G4:1 F4:1 E4:1 D4:1 | C4:1 C4:1 D4:1 E4:1 | D4:1.5 C4:.5 C4:2', 'C | G | C | G/C'],
      B: ['D4:1 D4:1 E4:1 C4:1 | D4:1 E4:.5 F4:.5 E4:1 C4:1 | D4:1 E4:.5 F4:.5 E4:1 D4:1 | C4:1 D4:1 G3:2', 'G/C | G/C | G | C/G']
    },
    form: ['A1', 'A2', 'B', 'A2', 'A1', 'A2', 'B', 'A2']
  },
  {
    id: 'saints', title: 'When the Saints Go Marching In', composer: 'Traditional (American spiritual)', year: 1896, level: 'Easy', stars: 2, ts: [4, 4],
    tempo: [[0, 140]], drums: 'march', bass: 'walk', pad: false, easyLanes: 3, chordEvery: 2,
    parts: {
      A: ['r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:2 E4:2 | C4:2 E4:2 | D4:4 | ' +
          'r:1 E4:1 E4:1 D4:1 | C4:3 C4:1 | E4:2 G4:2 | G4:2 F4:2 | r:2 E4:1 F4:1 | G4:2 E4:2 | C4:2 D4:2 | C4:4',
          'C | C | C | C | C | C | C | G | C | C | C | F | C | C | G | C']
    },
    form: ['A', 'A', 'A']
  },
  {
    id: 'greensleeves', title: 'Greensleeves', composer: 'Traditional (English, 16th century)', year: 1580, level: 'Medium', stars: 3, ts: [6, 8],
    tempo: [[0, 96]], drums: 'six8', bass: 'six8', pad: true, easyLanes: 4, chordEvery: 2,
    parts: {
      P: ['r:2.5 A4:.5', 'Am'],
      V: ['C5:1 D5:.5 E5:.75 F5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:1 A4:.5 A4:.75 G#4:.25 A4:.5 | B4:1 G#4:.5 E4:1 A4:.5 | ' +
          'C5:1 D5:.5 E5:.75 F5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:.75 B4:.25 A4:.5 G#4:.75 F#4:.25 G#4:.5 | A4:3',
          'Am | G | Am | E | Am | G | Am/E | Am'],
      C1: ['G5:1.5 G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:1 A4:.5 A4:.75 G#4:.25 A4:.5 | B4:1 G#4:.5 E4:1.5 | ' +
           'G5:1.5 G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:.75 B4:.25 A4:.5 G#4:.75 F#4:.25 G#4:.5 | A4:2.5 A4:.5',
           'C | G | Am | E | C | G | Am/E | Am'],
      C2: ['G5:1.5 G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:1 A4:.5 A4:.75 G#4:.25 A4:.5 | B4:1 G#4:.5 E4:1.5 | ' +
           'G5:1.5 G5:.75 F#5:.25 E5:.5 | D5:1 B4:.5 G4:.75 A4:.25 B4:.5 | C5:.75 B4:.25 A4:.5 G#4:.75 F#4:.25 G#4:.5 | A4:3',
           'C | G | Am | E | C | G | Am/E | Am']
    },
    form: ['P', 'V', 'C1', 'V', 'C2']
  },
  {
    id: 'elise', title: 'Für Elise (opening)', composer: 'Ludwig van Beethoven', year: 1810, level: 'Medium', stars: 3, ts: [3, 8],
    tempo: [[0, 68]], drums: 'waltz38', bass: 'one', pad: true, easyLanes: 4, chordEvery: 2,
    parts: {
      P: ['r:1 E5:.25 D#5:.25', 'Am'],
      A1: ['E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 G#4:.25 B4:.25 | C5:.5 r:.25 E4:.25 E5:.25 D#5:.25 | ' +
           'E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 C5:.25 B4:.25 | A4:.5 r:.5 E5:.25 D#5:.25',
           'Am | Am | E | Am | Am | Am | E | Am'],
      A2: ['E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 G#4:.25 B4:.25 | C5:.5 r:.25 E4:.25 E5:.25 D#5:.25 | ' +
           'E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 C5:.25 B4:.25 | A4:.5 r:.25 B4:.25 C5:.25 D5:.25',
           'Am | Am | E | Am | Am | Am | E | Am'],
      B: ['E5:.75 G4:.25 F5:.25 E5:.25 | D5:.75 F4:.25 E5:.25 D5:.25 | C5:.75 E4:.25 D5:.25 C5:.25 | B4:.5 r:.25 E4:.25 E5:.25 D#5:.25', 'C | G | Am | E'],
      AF: ['E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 G#4:.25 B4:.25 | C5:.5 r:.25 E4:.25 E5:.25 D#5:.25 | ' +
           'E5:.25 D#5:.25 E5:.25 B4:.25 D5:.25 C5:.25 | A4:.5 r:.25 C4:.25 E4:.25 A4:.25 | B4:.5 r:.25 E4:.25 C5:.25 B4:.25 | A4:1.5',
           'Am | Am | E | Am | Am | Am | E | Am']
    },
    form: ['P', 'A1', 'A2', 'B', 'A1', 'B', 'AF']
  },
  {
    id: 'mountainking', title: 'In the Hall of the Mountain King', composer: 'Edvard Grieg', year: 1875, level: 'Hard', stars: 4, ts: [4, 4],
    tempo: [[0, 104], [4, 116], [8, 132], [12, 150], [16, 170], [20, 194]], drums: 'drive', bass: 'drive', pad: false, easyLanes: 4, chordEvery: 2,
    parts: {
      T: ['B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4:1 | F4:.5 C#4:.5 F4:1 E4:.5 C4:.5 E4:1 | B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4:.5 B4:.5 | A4:.5 F#4:.5 D4:.5 F#4:.5 A4:2',
          'Bm | F# | Bm | D'],
      END: ['B4:.5 F#4:.5 D4:.5 B3:.5 F#3:1 B3:1', 'Bm/F# ']
    },
    form: [['T', 0], ['T', 0], ['T', 7], ['T', 7], ['T', 12], ['T', 12], ['END', 0]]
  },
  {
    id: 'williamtell', title: 'William Tell Overture (finale galop)', composer: 'Gioachino Rossini', year: 1829, level: 'Hardest', stars: 5, ts: [2, 4],
    tempo: [[0, 150], [16, 160], [32, 170]], drums: 'galop', bass: 'galop', pad: false, easyLanes: 4, chordEvery: 2,
    parts: {
      G: ['D5:.25 D5:.25 D5:.5 D5:.25 D5:.25 D5:.5 | D5:.25 D5:.25 G5:.5 A5:.5 B5:.5 | D5:.25 D5:.25 D5:.5 D5:.25 D5:.25 D5:.5 | G5:.25 B5:.25 A5:.5 F#5:.5 D5:.5 | ' +
          'D5:.25 D5:.25 D5:.5 D5:.25 D5:.25 D5:.5 | D5:.25 D5:.25 G5:.5 A5:.5 B5:.5 | G5:.5 B5:.5 D6:1 | C6:.5 A5:.5 F#5:.5 D5:.5',
          'G | G | G | D | G | G | G | D'],
      END: ['G5:.25 G5:.25 G5:.5 B5:.5 G5:.5 | D6:1 G5:1', 'G | G']
    },
    form: [['G', -12], ['G', -12], ['G', -7], ['G', -7], ['G', -12], ['G', -12], ['END', -12]]
  },
  {
    // the bonus: unlocked by finding everything in the room (bonus: true keeps it off the song list until then)
    id: 'jinglebells', title: 'Jingle Bells', composer: 'James Lord Pierpont', year: 1857, level: 'Bonus', stars: 3, ts: [4, 4], bonus: true,
    tempo: [[0, 150]], drums: 'march', bass: 'two', pad: false, easyLanes: 4, chordEvery: 2,
    parts: {
      V1: ['D4:1 B4:1 A4:1 G4:1 | D4:3 D4:.5 D4:.5 | D4:1 B4:1 A4:1 G4:1 | E4:4 | E4:1 C5:1 B4:1 A4:1 | F#4:4 | D5:1 D5:1 C5:1 A4:1 | B4:4',
           'G | G | G | C | C | D | D | G'],
      V2: ['D4:1 B4:1 A4:1 G4:1 | D4:3 D4:.5 D4:.5 | D4:1 B4:1 A4:1 G4:1 | E4:3 E4:1 | E4:1 C5:1 B4:1 A4:1 | D5:1 D5:1 D5:1 D5:1 | E5:1 D5:1 C5:1 A4:1 | G4:3 r:1',
           'G | G | G | C | C | D | D | G'],
      C1: ['B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | B4:1 A4:1 A4:1 B4:1 | A4:2 D5:2',
           'G | G | G | G | C | G | A | D'],
      C2: ['B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 | C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | D5:1 D5:1 C5:1 A4:1 | G4:4',
           'G | G | G | G | C | G | D | G']
    },
    form: ['V1', 'V2', 'C1', 'C2', 'C1', 'C2']
  }
];
