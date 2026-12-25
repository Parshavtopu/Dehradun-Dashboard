#!/bin/sh
# Compiles the flood solver to WebAssembly (needs clang and lld).
cd "$(dirname "$0")/.." && clang --target=wasm32 -O3 -ffast-math -fno-finite-math-only -msimd128 -mbulk-memory -nostdlib -fno-builtin-memset -Wl,--no-entry -Wl,-z,stack-size=65536 -o js/flood.wasm tools/flood.c && ls -l js/flood.wasm
