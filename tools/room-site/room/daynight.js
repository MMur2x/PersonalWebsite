  // room/daynight.js: the day/night switch on the window. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* The day/night switch, on the window's glass (lower middle, under the window's dot): a sliding switch, Day (sun) or Night
     (moon). It moves the time outside forward to midday or late evening, through the sunrise or the sunset, in ~2.5-3 s
     (at once with reduced motion), then holds it there: the day no longer passes on its own. Remembered for the visit
     (sessionStorage). A real button (role switch, aria-checked = daytime), Tab reaches it while it shows. Kept quiet in the
     room: small and a little see-through (the knob and its sun or moon only, 76 x 44 px to press); full size (104 x 44, with
     its Day / Night label) while the window's own dot is open, or with the keyboard on it. It shows like the chips (not on the landing page, while playing, dimmed or with a drawer open) when the window is on
     screen, and moves along the glass (the other pane, higher up), or waits, rather than sit on a chip, a dot, the pet tag,
     Try me or a panel. */
  var dnEl = null, dnBox = null, dnAnim = null, dnShown = false, dnTf = '', dnAria = null, DN_DAY = 12.5, DN_NIGHT = 22, DN_W = 76, DN_H = 44, dnBig = false, dnDrawer = null;
  // on the glass (x 3.84-5.26, y 1.35-2.50): low in the middle first, then low on either pane, then higher up
  var DN_AT = [[4.55, 1.5], [4.19, 1.5], [4.91, 1.5], [4.55, 1.72], [4.19, 1.72], [4.91, 1.72], [4.19, 2.3], [4.91, 2.3], [4.55, 2.3]];
  function dnIsDay() { return dnAnim ? dnAnim.to === DN_DAY : dayAmt >= .5; }
  function dnSet(day) {
    var to = day ? DN_DAY : DN_NIGHT, from = hourNow(), span = ((to - from) % 24 + 24) % 24;   // always forward: day comes through the sunrise, night through the sunset
    try { sessionStorage.setItem('mr-daynight', day ? 'day' : 'night'); } catch (e) { }
    if (calm || !ready || span < .01) { dnAnim = null; todFixed = to; } else dnAnim = { t0: performance.now(), from: from, span: span, to: to, dur: 1400 + span * 110 };
    dirty = true; kick();
  }
  function dnStep(now) {   // the clock while the switch moves it; true while it does (so frames keep coming)
    if (!dnAnim) return false;
    var p = clamp((now - dnAnim.t0) / dnAnim.dur, 0, 1), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    todFixed = ((dnAnim.from + dnAnim.span * e) % 24 + 24) % 24;
    if (p >= 1) { todFixed = dnAnim.to; dnAnim = null; }
    return true;
  }
  function buildDN() {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'daynight'; b.tabIndex = -1;
    b.setAttribute('role', 'switch'); b.setAttribute('aria-label', 'Daytime outside');
    b.innerHTML = '<span class="daynight__in" aria-hidden="true"><span class="daynight__track"><span class="daynight__txt daynight__txt--day">Day</span><span class="daynight__txt daynight__txt--night">Night</span>' +
      '<span class="daynight__knob"><svg class="daynight__sun" viewBox="0 0 16 16" focusable="false"><circle cx="8" cy="8" r="3.2"/><path d="M8 1.2v1.9M8 12.9v1.9M1.2 8h1.9M12.9 8h1.9M3.2 3.2l1.35 1.35M11.45 11.45l1.35 1.35M3.2 12.8l1.35-1.35M11.45 4.55l1.35-1.35"/></svg>' +
      '<svg class="daynight__moon" viewBox="0 0 16 16" focusable="false"><path d="M10.9 11.6A5.2 5.2 0 0 1 6.1 2.4a5.6 5.6 0 1 0 7.4 7.4 5.2 5.2 0 0 1-2.6 1.8Z"/></svg></span></span></span>';
    b.addEventListener('click', function (e) { e.stopPropagation(); dnSet(!dnIsDay()); });
    (chipBox || document.body).appendChild(b); dnEl = b;
    var saved = null; try { saved = sessionStorage.getItem('mr-daynight'); } catch (e) { }
    if (saved === 'day' || saved === 'night') todFixed = saved === 'day' ? DN_DAY : DN_NIGHT;
  }
  function placeDN() {
    if (!dnEl) return;
    var big = focus === 'window';   // the window's dot is open: the switch at full size, beside its drawer
    if (big !== dnBig) { dnBig = big; DN_W = big ? 104 : 76; dnEl.classList.toggle('is-big', big); }
    var show = ready && settled && !landing && !playing && (!focus || big) && !boardOpen && !document.body.classList.contains('dim') && (big || !root.classList.contains('drawer-open')) && !document.querySelector('dialog[open]'), x = 0, y = 0;
    if (show) {
      show = false;
      for (var a = 0; a < DN_AT.length && !show; a++) {
        var P = DN_AT[a]; tmp.set(P[0], P[1], -.03).project(camera); if (tmp.z >= 1 || tmp.z <= -1) break;
        x = (tmp.x * .5 + .5) * VW; y = (1 - (tmp.y * .5 + .5)) * VH;
        var x0 = x - DN_W / 2, x1 = x + DN_W / 2, y0 = y - DN_H / 2, y1 = y + DN_H / 2;
        if (x0 < 8 || x1 > VW - 8 || y0 < 72 || y1 > VH - 8) continue;
        if (tryHit(x0, y0, x1, y1, 'dn', 15) !== null) continue;   // a chip, a dot, the pet tag, a panel or a Try me there: higher up the glass
        if (big && dnDrawer && x1 > dnDrawer.left - 8 && x0 < dnDrawer.right + 8 && y1 > dnDrawer.top - 8 && y0 < dnDrawer.bottom + 8) continue;   // not under the window's drawer
        show = true;
      }
    }
    dnBox = show ? [x - DN_W / 2, y - DN_H / 2, x + DN_W / 2, y + DN_H / 2] : null;
    if (show) { var tf = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; if (dnTf !== tf) { dnTf = tf; dnEl.style.transform = tf; } }
    var day = dnIsDay(); if (dnAria !== day) { dnAria = day; dnEl.setAttribute('aria-checked', day ? 'true' : 'false'); }
    if (show !== dnShown) { dnShown = show; dnEl.classList.toggle('is-on', show); dnEl.tabIndex = show ? 0 : -1; if (!show && document.activeElement === dnEl) dnEl.blur(); }
  }
  function doorMid(d) { var t = doorTip(d, d.a); return tmp2.set((d.hinge[0] + t[0]) / 2, 1.05, (d.hinge[1] + t[1]) / 2); }
  var tmp2 = new Vector3();

