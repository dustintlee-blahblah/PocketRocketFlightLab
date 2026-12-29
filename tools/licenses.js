#!/usr/bin/env node
/*
 * The Android app's and the iPhone web app's LICENSES.txt, made from THIRD_PARTY_NOTICES.md so the two can't differ.
 *
 *   node tools/licenses.js            write android/app/src/main/assets/LICENSES.txt
 *   node tools/licenses.js --check    fail if it isn't what THIRD_PARTY_NOTICES.md gives (npm run lint)
 */
"use strict";
const fs = require("fs"),
  path = require("path"),
  ROOT = path.join(__dirname, ".."),
  OUT = path.join(ROOT, "android", "app", "src", "main", "assets", "LICENSES.txt");
const HEAD = `Pocket Rocket Flight Lab by Dustin Lee
Copyright (C) 2026 Dustin Lee

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
General Public License for more details: https://www.gnu.org/licenses/gpl-3.0.html

The third-party components below remain under their own licenses.

`;
const notices = fs.readFileSync(path.join(ROOT, "THIRD_PARTY_NOTICES.md"), "utf8"),
  at = notices.indexOf("```\n");
if (at < 0) throw new Error("THIRD_PARTY_NOTICES.md has no notices block");
const text = HEAD + notices.slice(at + 4).replace(/^```\n/m, "");
if (process.argv.includes("--check")) {
  if (fs.readFileSync(OUT, "utf8") !== text) {
    console.error("LICENSES.txt isn't what THIRD_PARTY_NOTICES.md gives: run node tools/licenses.js");
    process.exit(1);
  }
} else fs.writeFileSync(OUT, text);
