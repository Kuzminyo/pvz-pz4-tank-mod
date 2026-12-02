#!/bin/bash
# Exports all mod assets at in-game size into game/mods/pz4 (tank frames scaled to 380x182 ~ 3 lawn cells).
set -e
cd "$(dirname "$0")"
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=../mods/pz4; mkdir -p $OUT/tank $OUT/sounds
TMP=$(mktemp -d)
tank(){ "$C" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 --window-size=1000,480 --force-device-scale-factor=1 \
  --screenshot="$TMP/$1.png" "file://$PWD/render.html?$2" >/dev/null 2>&1 && sips -z 182 380 "$TMP/$1.png" --out "$OUT/tank/$1.png" >/dev/null; }
art(){ "$C" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 --window-size=$2,$3 --force-device-scale-factor=1 \
  --screenshot="$PWD/$OUT/$1.png" "file://$PWD/modrender.html?$4" >/dev/null 2>&1; }
for dmg in 0 1; do
  pre=""; [ $dmg = 1 ] && pre="dmg_"
  tank "${pre}idle" "damaged=$dmg" &
  for i in 0 1 2 3 4 5; do tank "${pre}drive_$i" "damaged=$dmg&wheel=$(echo "$i*7.5" | bc)&track=$(echo "scale=2;$i*2.5" | bc)" & done
  R=(0.3 0.22 0.1 0); F=(0 1 2 -1); MS=(-1 0 1 2)
  for i in 0 1 2 3; do f=""; [ "${F[$i]}" != "-1" ] && f="&flash=${F[$i]}"; tank "${pre}shoot_$i" "damaged=$dmg&recoil=${R[$i]}&msmoke=${MS[$i]}$f" & done
  wait
done
for b in 1 2 3; do tank "blood_$b" "only=blood&blood=$b" & tank "dmg_blood_$b" "only=blood&blood=$b&damaged=1" & done; wait
for i in 0 1 2 3 4 5 6 7; do tank "smoke_$i" "only=smoke&smoke=$i" & done
for i in 0 1 2 3; do tank "splash_$i" "only=splash&splash=$i" & done; wait
for i in 0 1 2 3 4 5 6 7; do art pump_$i 100 100 "name=pump&frame=$i" & done
art oil_drop 36 42 "name=drop" & art shell 26 12 "name=shell" &
artS(){ "$C" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 --window-size=$2,$3 --force-device-scale-factor=0.72 \
  --screenshot="$PWD/$OUT/$1.png" "file://$PWD/modrender.html?$4" >/dev/null 2>&1; }
artS oil_bank 72 86 "name=bank" &
for k in pump tank gas shells; do artS card_$k 50 70 "name=card&kind=$k" & done; wait
cp sounds/*.wav $OUT/sounds/
rm -rf "$TMP"
ls $OUT $OUT/tank | wc -l
