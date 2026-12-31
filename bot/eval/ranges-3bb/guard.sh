#!/bin/bash
# May a heavy flop start now? On the charger, lid open, no heat warning, no test of a release.
pmset -g batt | grep -q "AC Power" || exit 1
ioreg -r -k AppleClamshellState -d 4 | grep -q '"AppleClamshellState" = Yes' && exit 1
[ "$(notifyutil -g com.apple.system.thermalpressurelevel | awk '{print $2+0}')" -gt 0 ] && exit 1
[ -n "$HOLD" ] && [ -e "$HOLD" ] && exit 1
exit 0
