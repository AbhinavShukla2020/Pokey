// Imported first by tests whose subject is a turn or river, or a flop after a raise by UTG, HJ or CO, with its grades: they look at them also while LATE_PARTS and FLOP_OPENERS in trust.js hold those back.
globalThis.pokeyLate ??= "on";
globalThis.pokeyOpeners ??= "on";
globalThis.pokeyThrees ??= "on"; // the button against a blind's 3-bet (BLIND_THREES)
globalThis.pokeyApart ??= "in"; // the single hands that are left out (apart.js)
