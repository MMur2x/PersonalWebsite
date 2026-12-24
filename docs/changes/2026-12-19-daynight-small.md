# Changes on daynight-small since `before-daynight-small`

"Undo change" resets daynight-small to tag `before-daynight-small` (room.js `?v=238`, site.css `?v=224`). Now room.js
`?v=239`, site.css `?v=225`.

## S1. The day/night switch kept quiet until the window is open

- In the room the switch is smaller and fainter: the track at 68% (about 71 x 24 px), a little see-through (72%, full on
  hover), its knob with the sun or moon only, no Day / Night label, a lighter shadow. It is still 76 x 44 px to press.
- With the window's green dot open (its "Out the window" drawer) it grows to full size (104 x 44, with its label) and stays
  on the glass beside the drawer, never under it; it hid while the drawer was open before. Closing the drawer makes it
  small again. With the keyboard on it (Tab), it is full size too.
- daynight-check: 18 checks (small in the room; full size with the window's dot open, clear of the drawer, and it flips
  there; small again once closed).
