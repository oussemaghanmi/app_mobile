#!/usr/bin/env bash
# Installe l'APK, lance l'application, attend 25 s et échoue si elle a planté (journal dans $2).
set -u
APK="$1"; OUT="${2:-logcat.txt}"; PKG=tn.croncare.app
adb install -r "$APK"
adb logcat -c
adb shell am start -W -n "$PKG/.MainActivity"
sleep 25
adb logcat -d > "$OUT"
echo "----- Plantages -----"
grep -n -A40 -E "FATAL EXCEPTION|AndroidRuntime: Process: $PKG" "$OUT" | head -150 || true
if grep -q -E "FATAL EXCEPTION" "$OUT" || [ -z "$(adb shell pidof $PKG | tr -d '\r')" ]; then
  echo "L'application a planté ou s'est arrêtée."
  exit 1
fi
echo "L'application tourne (pid $(adb shell pidof $PKG))."
