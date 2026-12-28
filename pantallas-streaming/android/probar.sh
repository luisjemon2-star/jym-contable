#!/usr/bin/env bash
# Prueba el APK en un teléfono Android simulado y guarda capturas.
set -eu
P=co.jym.pantallas; mkdir -p capturas
foto() { adb exec-out screencap -p > "capturas/$1.png"; }
textos() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 || true; adb exec-out cat /sdcard/u.xml 2>/dev/null || true; }
esperar() { for _ in $(seq 40); do textos | grep -q "$1" && return 0; sleep 2; done; echo "No apareció: $1"; foto error; textos > capturas/error.xml; adb logcat -d | grep -iE "$P|chromium|AndroidRuntime" | tail -60; exit 1; }
tocar() { C=$(textos | grep -oP "text=\"[^\"]*$1[^\"]*\"[^>]*bounds=\"\K\[[0-9,]+\]\[[0-9,]+\]" | head -1 | tr -c '0-9\n' ' '); set -- $C; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); }
adb install Pantallas-Streaming.apk
adb logcat -c
adb shell am start -W -n $P/.MainActivity
esperar "Iniciar sesi"; sleep 3; foto 1-inicio
adb shell input keyevent 111; sleep 1
tocar "Olvidaste"; esperar "Enviar PIN"; sleep 1; foto 2-recuperar
adb shell input keyevent 4; sleep 1; textos | grep -q "Enviar PIN" && adb shell input keyevent 4 || true
esperar "Olvidaste"; echo "Botón Atrás: vuelve al inicio"
adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity; esperar "Iniciar sesi"; echo "Reabre bien"
adb shell input keyevent 3; sleep 2
adb shell input swipe 500 1800 500 400 300; sleep 3; foto 3-icono
! adb logcat -d | grep -q "FATAL EXCEPTION.*" || { adb logcat -d | grep -A20 "FATAL EXCEPTION"; exit 1; }
echo "Todo bien"
