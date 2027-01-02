/* Mayne's Room: the fixed 3D scene behind the page (three.js).
   You stand INSIDE a photoreal bedroom baked in Blender (assets/models/room.glb) and never leave it.
   Scrolling walks you from the doorway to the desk, the shelf, the wall of frames and the bed;
   clicking an object walks you up to it. All lighting is baked into four lightmap layers
   (night, lamps, desk lamp, day) that are blended live, so a frame is cheap and is only drawn
   when something actually changes.
   Build: tools/room-site -> npm run build -> assets/js/room.js. Public API (window.Room) is the same
   as the old hand-written renderer, so site.js does not care which one is running. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector3, Vector4, Box3, Color, DataTexture, RGBAFormat,
  UnsignedByteType, LinearFilter, NoColorSpace, RGBFormat, MeshBasicMaterial, FrontSide, OrthographicCamera, WebGLRenderTarget, HalfFloatType, PlaneGeometry, AgXToneMapping, SRGBColorSpace, ShaderChunk, Mesh, SphereGeometry,
  ShaderMaterial, BackSide, Object3D, MathUtils, CustomBlending, OneFactor, OneMinusSrcAlphaFactor,
  Raycaster, Vector2, Quaternion, Matrix4, Group, BufferGeometry, BufferAttribute, MeshMatcapMaterial, CanvasTexture, SrcAlphaFactor, AdditiveBlending,
  MeshStandardMaterial, AnimationMixer, LoopOnce, LoopRepeat, DataArrayTexture, Data3DTexture, RedFormat, RGFormat, RepeatWrapping, LinearMipmapLinearFilter
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { progressMeter, soundMaster, MusicLock } from './lib/core.js';
import { makeSfx } from './lib/sfx.js';

(function () {
  'use strict';
  var canvas = document.getElementById('stage'), root = document.documentElement;
  if (!canvas) return;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  var settled = false;
  function settle() { root.classList.remove('room-wait'); if (settled) return; settled = true; root.classList.remove('room-loading'); document.dispatchEvent(new CustomEvent('room:settled')); }
  function noWebGL(why) {
    if (why && window.console) console.warn('Mayne\'s Room:', why);
    root.classList.remove('has-webgl', 'room-loading'); root.classList.add('no-webgl'); settle();
  }

  // the rest of the room is in room/*.js, joined in here at build time (build-room.mjs): one scope, as if one file
  //#include room/renderer.js
  //#include room/layout.js
  //#include room/baked-light.js
  //#include room/detail.js
  //#include room/sky.js
  //#include room/light-at.js
  //#include room/load.js
  //#include room/use.js
  //#include room/sound.js
  //#include room/pointing.js
  //#include room/chips.js
  //#include room/tryme.js
  //#include room/daynight.js
  //#include room/board.js
  //#include room/games.js
  //#include room/pet.js
  //#include room/sneakers.js
  //#include room/frame.js
  //#include room/boot.js
})();
