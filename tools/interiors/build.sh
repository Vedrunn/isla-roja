#!/bin/bash
# Every cabin, side by side. build.sh [car ...] [-- fast | blend <folder>]
cd "$(dirname "$0")"
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; cars=(); while [ $# -gt 0 ] && [ "$1" != "--" ]; do cars+=("$1"); shift; done; shift
[ ${#cars[@]} -eq 0 ] && cars=(sedan coupe cabrio taxi muscle volga chevy police m715)
for c in "${cars[@]}"; do "$B" -b --factory-startup --python build.py -- "$c" "$@" 2>&1 | grep -v "^Blender\|^$\|Quit" & done; wait
