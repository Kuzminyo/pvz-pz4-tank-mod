#!/bin/bash
# Renders all sprite frames + overlay layers to sprites/*.png (transparent, 2000x960 = 2x of the 1000x480 frame).
# Usage: ./export.sh [scale]
set -e
cd "$(dirname "$0")"
SCALE="${1:-2}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
mkdir -p sprites
shot() { "$CHROME" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 \
  --window-size=1000,480 --force-device-scale-factor="$SCALE" \
  --screenshot="$PWD/sprites/$1.png" "file://$PWD/render.html?$2" >/dev/null 2>&1; echo "sprites/$1.png"; }
# tank frames (clean / damaged)
for dmg in 0 1; do
  pre="pz4"; [ $dmg = 1 ] && pre="pz4_damaged"
  shot "${pre}_idle" "damaged=$dmg" &
  for i in 0 1 2 3 4 5; do shot "${pre}_drive_$i" "damaged=$dmg&wheel=$(echo "$i*7.5" | bc)&track=$(echo "scale=2;$i*2.5" | bc)" & done
  R=(0.3 0.22 0.1 0); F=(0 1 2 -1); MS=(-1 0 1 2)
  for i in 0 1 2 3; do
    f=""; [ "${F[$i]}" != "-1" ] && f="&flash=${F[$i]}"
    shot "${pre}_shoot_$i" "damaged=$dmg&recoil=${R[$i]}&msmoke=${MS[$i]}$f" &
  done
  wait
done
# overlay layers (same frame, draw on top of the tank frame)
for b in 1 2 3; do shot "pz4_blood_$b" "only=blood&blood=$b" & shot "pz4_damaged_blood_$b" "only=blood&blood=$b&damaged=1" & done
wait
for i in 0 1 2 3 4 5 6 7; do shot "pz4_smoke_$i" "only=smoke&smoke=$i" & done
for i in 0 1 2 3; do shot "pz4_splash_$i" "only=splash&splash=$i" & done
wait
echo "{\"frame\":[1000,480],\"scale\":$SCALE,\"muzzle\":[822,194]}" > sprites/anchors.json
