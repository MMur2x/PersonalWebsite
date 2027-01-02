  // room/pet.js: the pet on the bed, loaded after the first view. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* the pet on the bed (play/pets.js -> assets/js/play-pets.js): loaded once the room's first view is on, after everything the
     first view needs. It is a use target (kind 'pets') that the pointer can light up and click like a toy, but it is not a
     hotspot and does not count as found; clicking it opens its picker the way a toy opens (startPlay), so the picker has the
     toys' camera view, dim layer and keyboard. Its per-frame hook runs only while it is on screen. */
  var petPlace = null, petsAsked = false;
  function startPets() {
    if (petsAsked || !ready) return; petsAsked = true;
    loadPlay('pets').then(function (mod) {
      mod.init({
        T: { Group: Group, Mesh: Mesh, SphereGeometry: SphereGeometry, PlaneGeometry: PlaneGeometry, MeshBasicMaterial: MeshBasicMaterial, MeshStandardMaterial: MeshStandardMaterial,
             CanvasTexture: CanvasTexture, Data3DTexture: Data3DTexture, RedFormat: RedFormat, UnsignedByteType: UnsignedByteType, LinearFilter: LinearFilter, LinearMipmapLinearFilter: LinearMipmapLinearFilter, RepeatWrapping: RepeatWrapping, SRGBColorSpace: SRGBColorSpace, Color: Color, Vector2: Vector2, Vector3: Vector3, Quaternion: Quaternion, Box3: Box3,
             AnimationMixer: AnimationMixer, LoopOnce: LoopOnce, LoopRepeat: LoopRepeat },
        scene: scene, camera: camera, calm: calm, gltf: gltfLoader, kick: function () { dirty = true; kick(); },
        audio: audio, out: function () { return SND.output(); }, sound: function () { return SND.on; }, sfx: SFX,
        light: function () { return lightLevel(DAYL[0]); },
        lightAt: function (P) { return lightAt(P); },
        register: function (U) { uses[U.key] = U; useList.push(U); return U; },
        use: function () { return use(uses.pet); },
        usable: function () { return !!uses.pet && canUse(uses.pet); },
        scale: function (d) { return labelScale(d); },   // the tag's size: the same rule as the "Try me" labels
        inSight: function (P) { return inSight(eye, P); },
        hook: function (f) { hooks.petIdle = f; kick(); },
        onPlace: function (f) { petPlace = f; },
        state: function () { return { visible: visible, settled: settled, dim: document.body.classList.contains('dim') || root.classList.contains('drawer-open'), playing: playing, focus: focus, free: free, VW: VW, VH: VH, hot: hoverU === uses.pet }; }
      });
    }, function (e) { if (window.console) console.warn('Mayne\'s Room:', e.message); });
  }
  document.addEventListener('room:settled', function () { setTimeout(startPets, 400); });
  var playCam = 0;   // camera easing towards / away from a game's view
  function playMoving() { return Math.abs(playCam - (playView ? 1 : 0)) > .002; }

