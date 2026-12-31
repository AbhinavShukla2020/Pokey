#!/bin/bash
# May a heavy flop start or go on now? Lid open, no heat warning, no test of a release; on battery (allowed by the user on 30 December) only with 10% or more left.
b=$(pmset -g batt)
if ! grep -q "AC Power" <<< "$b"; then
  [ "$(grep -oE '[0-9]+%' <<< "$b" | head -1 | tr -d %)" -ge 10 ] 2>/dev/null || exit 1
fi
ioreg -r -k AppleClamshellState -d 4 | grep -q '"AppleClamshellState" = Yes' && exit 1
[ "$(notifyutil -g com.apple.system.thermalpressurelevel | awk '{print $2+0}')" -gt 0 ] && exit 1
[ -n "$HOLD" ] && [ -e "$HOLD" ] && exit 1
exit 0
