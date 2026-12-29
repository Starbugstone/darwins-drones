# Optional Rust scratch container

From `local-arcade/rust/`, use Bash, `sha256sum` and Docker with Compose v2 or later.
Docker downloads the official Rust 1.85.1 slim image on first use. No host Rust installation is needed.

```sh
./toolchain config       # Inspect the Compose settings without starting anything
./toolchain smoke        # Create and run Cargo's offline Hello, world! example
./toolchain rustc --version
./toolchain cargo --version
./toolchain sh           # Run several commands in the same scratch directory
```

Each run gets an empty `/scratch`, no network or ports, and no mounts or shared caches.
Cargo runs offline. Exiting removes the container and its files. The image stays local.

Each checkout has its own Compose project and allows one Rust session at a time.
Use Ctrl+C to interrupt a command or `exit` to leave the shell. If a launch or cleanup
is interrupted, `./toolchain stop` forcibly removes this checkout's scratch container,
even if it never started.
