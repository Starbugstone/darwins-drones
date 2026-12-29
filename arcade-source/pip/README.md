# Pip

Run this from the repository root with Blender 5.2.0 LTS on the command path.

```sh
blender --background --factory-startup --threads 4 --python-exit-code 1 --python arcade-source/pip/pip.py
```

The script builds the posed portrait from scratch and writes `arcade/art/pip.webp` as a transparent, lossless 1152 × 1152 WebP. Cycles uses the CPU, 24 samples and a fixed seed. No external textures or add-ons are required.

For an editable scene and a quick proof, append `-- --blend pip.blend --out proof.png --size 512 --samples 5`. The head, paws and scarf have separate parent objects. Keep the portrait camera for the intended silhouette. Run the script in a separate background process because it clears the current scene.
