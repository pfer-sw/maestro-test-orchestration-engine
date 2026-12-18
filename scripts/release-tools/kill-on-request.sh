#!/usr/bin/env bash
# kill-on-request.sh <run> <regex> [delay_s] — wait until a request matching <regex> appears in capture/<run>/net.log
# (net.sh start <run> must be streaming), wait <delay_s> (default 6), then force-stop the app ($APP_ID).
# For "kill N seconds after X happens" checks without human timing, e.g.
#   kill-on-request.sh onboarding_retest 'PATCH.*/onboarding/viewed' 6      (run it in the background, then drive the flow)
# No screenshot by default: during a camera session it would capture the user's camera. SHOT=1 saves
# capture/<run>_before_kill.png for local use only — never as evidence.
source "$(dirname "$0")/_env.sh"
L="$SHOTS/capture/$1/net.log"; RE="$2"; D="${3:-6}"
[ -f "$L" ] || { echo "no $L — start net.sh first"; exit 1; }
n0=$(grep -c -E "$RE" "$L")
until [ "$(grep -c -E "$RE" "$L")" -gt "$n0" ]; do sleep 1; done
date +"matched %H:%M:%S"; sleep "$D"
[ "${SHOT:-0}" = 1 ] && adb -s "$DEVICE" exec-out screencap -p > "$SHOTS/capture/$1_before_kill.png"
adb -s "$DEVICE" shell am force-stop "$APP_ID"; date +"killed %H:%M:%S"
