#!/usr/bin/env bash
# events.sh — the app's analytics events from logcat (debug build that logs them under one tag). Name + feature only, no properties.
#   events.sh calls [HH:MM:SS]   today's events since a time as "time  message"; lines matching EVENTS_HIDE are left out (ALL=1 shows them)
#   events.sh grep <regex>       raw lines matching <regex>
#   events.sh start <name>       stream all events to capture/<name>/events.log in the background (the buffer holds ~1 MiB only)
#   events.sh stop <name>
# Env: EVENTS_TAG = the logcat tag your debug build logs analytics under (required, e.g. AnalyticsEvents) *(unit)*;
#      EVENTS_HIDE = regex for heartbeat events to hide in `calls` (optional). Logs stay under screenshots/ (gitignored).
source "$(dirname "$0")/_env.sh"
[ -n "${EVENTS_TAG:-}" ] || { echo "events.sh: set EVENTS_TAG (the logcat tag of the app's analytics events) in the shell or .env" >&2; exit 1; }
dump() { adb -s "$DEVICE" logcat -d -v time -s "$EVENTS_TAG:*"; }
case "$1" in
  calls) dump | { [ -n "$ALL" ] || [ -z "${EVENTS_HIDE:-}" ] && cat || grep -v -E -- "$EVENTS_HIDE"; } \
           | awk -v s="$(date +%m-%d) ${2:-00:00:00}" '($1" "$2) >= s' \
           | sed -E 's/^[^ ]+ ([^ ]+) [^:]+: (.*)$/\1  \2/' ;;
  grep)  dump | grep -E -- "$2" ;;
  start) N="$SHOTS/capture/$2"; mkdir -p "$N"
         ( adb -s "$DEVICE" logcat -v time -T 1 -s "$EVENTS_TAG:*" >> "$N/events.log" ) </dev/null >/dev/null 2>&1 &   # detach fully: an inherited stdout makes `events.sh start | …` hang
         echo $! > "$N/events.pid"; echo "streaming -> $N/events.log" ;;
  stop)  N="$SHOTS/capture/$2"; P="$(cat "$N/events.pid")"; pkill -P "$P" 2>/dev/null; kill "$P" 2>/dev/null; rm -f "$N/events.pid"; echo "stopped $N/events.log" ;;
  *)     sed -n '2,8p' "$0" ;;
esac
