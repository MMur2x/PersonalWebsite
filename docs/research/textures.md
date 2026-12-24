# Realistic textures: research notes (December 2026)

Why: every surface in the room should read as its real material up close and from across the room, by day and at night,
without making a frame slower. The room draws unlit (colour atlas x baked light, `patchBasic` in the renderer), so the
fine detail has to come from something cheap on top of the atlas.

The Claude in Chrome connector was not available in the session that did this research, so it was done with the web
search and page-reading tools. Nothing was signed into or bought.

## 1. The real materials: scale, direction, sheen

Measurements from product pages and fabric guides where they were found. The rest are typical values, marked *est.*,
checked against the Poly Haven scans used below (each scan lists the real size it covers).

| Material | Scale of the detail | Runs | Shine | What makes it read as real |
|---|---|---|---|---|
| Stonewashed linen bedding | ~10 threads per cm (50 per inch) in a thick stonewashed linen ([Woolsome](https://www.woolsome.shop/product-category/linen-fabrics/linen-fabric-thick-stonewashed/)); linen bedding is 140-220 g/m² ([Cultiver guide](https://cdn.shopify.com/s/files/1/0894/5382/files/US_CULTIVER_Guide_to_Linen_2020.pdf?12788)) and low in thread count because flax fibres are thick ([Linenbeauty](https://www.linenbeauty.com/node/2566)) | plain weave, warp and weft square to the edges | matte | uneven (slubby) threads, soft crinkle from washing at 1-3 cm |
| Chunky wool or cotton knit throw | stitches 5-15 mm (*est.*) | columns of V stitches along the length | matte, faint sheen at grazing light | stitches visible from 2-3 m; fuzzy edges |
| Low-pile rug | low pile is roughly 2-10 mm; example listings at about 2 mm, 9.5 mm and 6-13 mm ([Houzz](https://www.houzz.com/products/modern--southwestern/area-rugs/material_fabric--Chenille), [AllModern](https://www.allmodern.com/rugs/sb2/jute-sisal-loomed-rugs-c1875721-a1244~129672-a1245~432858.html), [Overstock](https://www.overstock.com/Home-Garden/SAFAVIEH-Handmade-Natura-Dessie-Wool-Rug/43179650/product.html)) | pile leans one way: one direction looks lighter | matte | pattern edges soft over 1-2 mm; fringe of loose twisted yarn |
| Boucle rug | thick yarns in chunky loops, pile 10-11 mm in one listing ([CB2](https://lt-www.cb2.ca/tama-sand-boucle-handwoven-merino-wool-area-rug/f37414)); loops 2-5 mm (*est.*) | none (random loops) | matte | each loop catches light on its top |
| Eggshell wall paint | roller stipple from a 3/8-1/2 in nap on interior walls ([Benjamin Moore](https://www.benjaminmoore.com/en-us/interior-exterior-paints-stains/how-to-advice/painting-101/choosing-paint-roller-covers), [Purdy](https://www.purdy.com/en/painting-resources/painting-faqs/how-to-choose-a-roller-cover)); features 0.5-2 mm (*est.*) | none | low sheen: shows only near a lamp or at grazing angles; shiny paint shows roller marks more ([Angi](https://www.angi.com/articles/best-paint-rollers.htm)) | faint orange-peel near lights, flat elsewhere |
| Oak veneer furniture | grain lines 1-3 mm apart; pores; rays in quarter-sawn oak (*est.*, matches the Oak Veneer 01 scan, 1.83 m square) | along each board's length; end grain on the cut edges | satin lacquer | each board a slightly different tone; grain never runs across a door |
| Engineered oak floor | boards 120-190 mm wide, 1-2 m long, small bevel gaps (*est.*) | along the boards | satin: a soft sheen towards windows and lamps | board-to-board tone changes, thin dark gaps |
| Nylon backpack (420-600D) | weave 0.3-0.6 mm (*est.*); ripstop grids about 3-6 mm where used ([Tom Bihn](https://tombihn.com/pages/materials), [EcoPak](https://static1.squarespace.com/static/62018e9b29f2cd0fc23c3a0c/t/63d8117224b90b2859f159a4/1675104626522/2023_EcoPak-Guide_v3.pdf)); denier is yarn thickness ([Carryology](https://www.carryology.com/liking/industry/carry-materials-i/)) | square weave | semi-gloss | folds keep their shape in the dark navy; seams and tape edges |
| Mesh desk chair | open mesh holes 1-3 mm (*est.*) | woven diamonds | low | see-through holes read as a fine dark grid |
| Wool blazer, cotton twill cap | fine twill about 0.5 mm, diagonal lines (*est.*) | diagonal | matte (wool), low sheen (twill) | folds stay visible in dark navy |

## 2. Technique

- **Shared detail maps over unique baked maps.** Engines keep the unique baked texture for layout and light and add a
  small tiling detail map for the surface finish; a tiled detail normal often looks sharper up close than a bigger
  unique map ([CRYENGINE detail maps](https://www.cryengine.com/docs/static/engines/cryengine-3/categories/1114113/pages/21266436),
  [BeamNG common detail maps](https://documentation.beamng.com/modding/materials/vehicle/common-detail/),
  [Unity detail maps](https://docs.unity3d.com/Manual/StandardShaderMaterialParameterDetail.html)). The detail is a
  separate tiling texture, never packed into the atlas (tiling inside an atlas pixelates: [VRChat report](https://feedback.vrchat.com/sdk-bug-reports/p/toon-standard-detail-maps-pixelated)).
  Tiling ratio: 1 / the real size the tile covers ([CRYENGINE UDM](https://www.cryengine.com/docs/static/engines/cryengine-3/categories/1114113/pages/1048715)).
- **Relief without tangents.** Bump mapping from a height value and screen-space derivatives works on any surface
  without a UV frame or vertex normals ([Mikkelsen 2010, "Bump Mapping Unparametrized Surfaces on the GPU"](https://docs.unrealengine.com/4.27/Attachments/RenderingAndGraphics/Materials/BumpMappingWithoutTangentSpace/mm_sfgrad_bump.pdf);
  [surface gradient framework](https://jcgt.org/published/0009/03/04/paper.pdf), which also covers triplanar projection).
  The room's meshes carry no normals, and the renderer already rebuilds a face normal per pixel for the sun patch, so
  this fits: one height channel per material gives both a brightness change and a bumped normal.
  Derivatives work on 2x2 pixel blocks and turn blocky with very fine input ([Unreal notes](https://docs.unrealengine.com/4.26/RenderingAndGraphics/Materials/BumpMappingWithoutTangentSpace)),
  so the detail is faded out before it gets finer than a few pixels.
- **One texture for all layers.** three.js loads a KTX2 file with several layers as a `CompressedArrayTexture`
  ([KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html); [forum on arrays of transcoded KTX2](https://discourse.threejs.org/t/how-to-create-a-3d-texture-with-depth-from-slices-for-ktx2-in-three-js/75439)).
  An array means one more texture to bind and no new draw calls.
- **ETC1S or UASTC.** ETC1S makes very small files and suits colour and greyscale; it handles RGB normal maps badly.
  UASTC is near BC7 quality and right for normal maps, at about 4-6 bits per pixel after RDO and Zstandard
  ([Basis Universal README](https://skia.googlesource.com/external/github.com/BinomialLLC/basis_universal/+show/HEAD/README.md),
  [Khronos KTX artist guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md)).
  A single greyscale height channel per layer is what ETC1S does best, and costs a fraction of a UASTC normal map.
- **Anisotropic filtering.** Low cost for a large gain on surfaces seen at an angle (the floor, the bed); 8x to 16x adds
  little, and x4 is the suggested step down on weak GPUs ([Intel](https://www.intel.com/content/www/us/en/gaming/resources/what-is-anisotropic-filtering.html)).
  No Iris Xe numbers were found, so it is measured on this PC.

## 3. Textures

Poly Haven ([licence: "Our assets are all licensed as CC0"](https://polyhaven.com/license)) and ambientCG
([licence: CC0 1.0](https://docs.ambientcg.com/license/)) only. Poly Haven lists the real size each scan covers, which
sets the tiling at true size. The ones chosen, with their use, are in `CREDITS.md`.
