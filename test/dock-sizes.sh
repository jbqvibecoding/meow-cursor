#!/bin/bash
# On a Mac that nobody uses (CI): the Dock in several sizes and at several edges, and how well its icons are worked out
# without asking for permission. Changes the Dock's settings!
[ -n "$CI" ] || { echo "This changes the Dock of this Mac; it is meant for CI."; exit 1; }
look() { # title
  killall Dock; sleep 4
  echo "---- $1"
  ./native/bin/mac-hook --selftest | grep "work \|says\|worked out\|should have"
}
defaults write com.apple.dock persistent-apps -array
for size in 32 48 64 96; do defaults write com.apple.dock tilesize -int $size; look "few icons, size $size"; done
defaults write com.apple.dock orientation left; defaults write com.apple.dock tilesize -int 48; look "left"
defaults write com.apple.dock orientation bottom; defaults delete com.apple.dock tilesize; defaults write com.apple.dock show-recents -bool false; look "without recent apps"
defaults delete com.apple.dock persistent-apps; defaults delete com.apple.dock show-recents; look "as it was"
