# Third-party assets

## World

Photo-scanned PBR texture sets in `assets/tex/<name>/` (`color.jpg`, `normal.jpg` (OpenGL convention),
`rah.jpg` = R roughness, G ambient occlusion, B height). Downloaded from [ambientCG](https://ambientcg.com)
(1K-JPG packages), resized/re-encoded for the web. All are released under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) (public domain, no attribution required;
credited here anyway).

| Folder | Used for | Source asset | License |
|---|---|---|---|
| `tex/brick` | red-orange running-bond brick facades | [Bricks101](https://ambientcg.com/a/Bricks101) | CC0 1.0 |
| `tex/limestone` | Indiana limestone ashlar, trim, base courses | [Tiles143](https://ambientcg.com/a/Tiles143) | CC0 1.0 |
| `tex/concrete` | concrete walls, decks, sidewalk detail | [Concrete034](https://ambientcg.com/a/Concrete034) | CC0 1.0 |
| `tex/asphalt` | road asphalt | [Asphalt025C](https://ambientcg.com/a/Asphalt025C) | CC0 1.0 |
| `tex/pavers` | plaza / mall pavers | [PavingStones128](https://ambientcg.com/a/PavingStones128) | CC0 1.0 |
| `tex/rooftile` | red clay tile hip roofs | [RoofingTiles014A](https://ambientcg.com/a/RoofingTiles014A) | CC0 1.0 |
| `tex/slate` | slate / dark shingle pitched roofs | [RoofingTiles013A](https://ambientcg.com/a/RoofingTiles013A) | CC0 1.0 |
| `tex/gravel` | ballasted (gravel) flat roofs | [Gravel040](https://ambientcg.com/a/Gravel040) | CC0 1.0 |
| `tex/mulch` | mulch beds and tree rings | [WoodChips003](https://ambientcg.com/a/WoodChips003) | CC0 1.0 |

Downloaded via `https://ambientcg.com/get?file=<AssetId>_1K-JPG.zip`.

## Vegetation

Textures in `assets/veg/` built from photo-scanned sets downloaded from [ambientCG](https://ambientcg.com)
(`https://ambientcg.com/get?file=<AssetId>_2K-JPG.zip`, ScatteredLeaves001 at 1K). All are
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) (public domain); credited here anyway.
The leaf atlas (`leaves/atlas_c.jpg` colour + `leaves/atlas_a.jpg` alpha) is composited offline from individual
scanned leaves/sprigs placed on drawn twigs; bark normal maps carry AO in the blue channel (`*_n.jpg`).

| File(s) | Used for | Source asset | Author / site | License |
|---|---|---|---|---|
| `leaves/atlas_*` cell 0, litter | oak leaf clusters | [LeafSet016](https://ambientcg.com/a/LeafSet016) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 1, litter | maple leaf clusters | [LeafSet010](https://ambientcg.com/a/LeafSet010) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cells 2, 8 | honey locust fronds, boxwood hedge surface | [LeafSet002](https://ambientcg.com/a/LeafSet002) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 3, litter | crabapple leaf clusters | [LeafSet014](https://ambientcg.com/a/LeafSet014) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 10, litter | redbud (heart-shaped) leaves | [LeafSet004](https://ambientcg.com/a/LeafSet004) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 9 | shrub leaf clusters | [LeafSet024](https://ambientcg.com/a/LeafSet024) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cells 4, 6 | spruce and arborvitae sprays | [LeafSet019](https://ambientcg.com/a/LeafSet019) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 5 | white pine needle tufts (recoloured) | [PineNeedles001](https://ambientcg.com/a/PineNeedles001) | ambientCG | CC0 1.0 |
| `leaves/atlas_*` cell 7 | bare winter twigs | procedural (drawn by the build script) | — | CC0 1.0 |
| `bark/broadleaf_*` | oak / maple / locust bark | [Bark001](https://ambientcg.com/a/Bark001) | ambientCG | CC0 1.0 |
| `bark/conifer_*` | spruce / pine bark | [Bark014](https://ambientcg.com/a/Bark014) | ambientCG | CC0 1.0 |
| `lawn/grass_c.jpg` | far lawn, grass tuft tint | [Grass004](https://ambientcg.com/a/Grass004) | ambientCG | CC0 1.0 |
| `lawn/litter_*` | autumn leaf litter on lawns | [ScatteredLeaves001](https://ambientcg.com/a/ScatteredLeaves001) | ambientCG | CC0 1.0 |
