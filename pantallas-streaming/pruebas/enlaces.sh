#!/usr/bin/env bash
# Comprueba que WhatsApp y los enlaces se abran fuera de la app de Android.
set -u
adb install p.apk; F=0
for b in AVISARUNO:573000000000 ENLACEDOS:573000000001; do
  adb shell am force-stop co.jym.pantallas; adb shell am start -W -n co.jym.pantallas/.MainActivity >/dev/null; sleep 8; adb logcat -c
  C=""
  for _ in $(seq 30); do
    adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1
    C=$(adb exec-out cat /sdcard/u.xml 2>/dev/null | grep -oP "(text|content-desc)=\"${b%%:*}\"[^>]*bounds=\"\K\[[0-9,]+\]\[[0-9,]+\]" | head -1 | tr -c '0-9\n' ' ')
    [ -n "$C" ] && break; sleep 2
  done
  [ -n "$C" ] || { echo "OK? ${b%%:*} -> no apareció el botón"; adb exec-out cat /sdcard/u.xml | cut -c1-1500; F=1; continue; }
  set -- $C
  adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 4
  L=$(adb logcat -d | grep -E "START u0.*VIEW.*dat=https://wa.me" | head -1); echo "OK? ${b%%:*} -> $L"; [ -n "$L" ] || F=1
done
exit $F
