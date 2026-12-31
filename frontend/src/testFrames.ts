// For tests only. Node draws no frames, just like a page in the background. A test that needs some brings its own.
globalThis.requestAnimationFrame = () => 0
globalThis.cancelAnimationFrame = () => {}
