# Pip

Run this from the repository root with Blender 5.2.0 LTS on the command path.

```sh
blender --background --factory-startup --threads 4 --python-exit-code 1 --python arcade-source/pip/pip.py
```

The script builds the posed portrait from scratch and writes `arcade/art/pip.webp` as a transparent 1152 × 1152 WebP with quality 99 colour and lossless alpha. Cycles uses the CPU, 24 samples and a fixed seed. No external textures or add-ons are required.

For an editable scene and a quick proof, append `-- --blend pip.blend --out proof.png --size 512 --samples 5`. Run the script in a separate background process because it clears the current scene.

The head, body, scarf and two floating paw pods have separate parent objects. Each pod includes its own luminous halo. Use the portrait camera to check the gaps around the pods and the tiny stars, which are intentional parts of the silhouette.
