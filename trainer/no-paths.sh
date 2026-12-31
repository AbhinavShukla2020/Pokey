#!/bin/sh
# Does a file name a folder on this computer? trainer/no-paths.sh FILE_OR_FOLDER ends with 1 if so. Used by build.sh and hosted.sh, tested in test/run/no-paths.test.mjs.
# "/home/" alone turns up by chance in packed data, so there a folder name in small letters and a slash have to follow.
LC_ALL=C grep -rlaE '/Users/|/private/tmp|/home/[a-z][a-z0-9._-]*/' "$1"
case $? in 1) exit 0;; *) exit 1;; esac
