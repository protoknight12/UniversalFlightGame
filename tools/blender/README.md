# Blender model scripts

`build_models.py` rebuilds the placeholder jet, missile and drop tank from scratch and exports
Draco-compressed `.glb` files into `public/models/`.

Run it in Blender 4.2+ (tested on 5.3):

```
blender --background --python tools/blender/build_models.py -- public/models
```

Object names matter: the game animates `StabL`, `StabR`, `AileronL`, `AileronR` and `Rudder`
(their origins are the hinge points). Keep those names when replacing the model with a licensed one.
Axes: the nose points along Blender +Y, which becomes -Z (forward) in glTF/three.js.
