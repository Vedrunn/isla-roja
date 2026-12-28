#!/bin/sh
# All the shells, side by side, then the stripped bodies into src/.
cd "$(dirname "$0")"; B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
for m in coupe sedan taxi cabrio muscle volga chevy; do "$B" -b --factory-startup --python shell.py -- $m 2>&1 | grep taken & done; wait
"$B" -b --factory-startup --python shell.py -- write 2>&1 | grep written
