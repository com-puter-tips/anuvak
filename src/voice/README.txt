Anuvak built-in voice (test build)

svoxpico.js, svoxpico.wasm
  The SVOX Pico speech synthesizer compiled to WebAssembly.
  From the npm package @echogarden/svoxpico-wasm, version 0.2.0, unmodified.
  Source of the build: https://github.com/echogarden-project/svoxpico-wasm
  License: Apache License 2.0 (LICENSE-apache-2.0.txt).

en-US_ta.bin, en-US_lh0_sg.bin
  SVOX Pico language data for US English, unmodified.
  From https://github.com/naggety/picotts (commit 21089d2, folder pico/lang),
  which carries the files of the Android Open Source Project.
  Copyright 2008-2009 SVOX AG. Distributed under the Apache License 2.0 (see the NOTICE files).
  These two files exist only in binary form: SVOX never published their source. For that reason
  Debian keeps them in its non-free section, while noting that they may be redistributed.

NOTICE-svox-pico.txt, NOTICE-svox-pico-language-en-US.txt
  The notice files that come with the engine and with the US English language data.

picovoice.mjs, player.mjs, offscreen.mjs, voice.html
  Written for Anuvak (MIT License, like the rest of the extension).
