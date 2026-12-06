#!/usr/bin/env bash
# Checks RecordTrials.tla with TLC, one rule at a time, and compares each
# result with expected.txt. With --mutants it also checks that each rule
# fails, on a path other than the expected one, when the code it guards is
# broken (the Mutation constant in RecordTrials.tla).
#
# Exit: 0 every result is as expected, 1 a result differs, 3 a tool is missing.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
version=1.7.4
sha256=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88

jar="${TLA2TOOLS_JAR:-}"
if [ -z "$jar" ]; then
  if dir="$(mise where "http:tla2tools@$version" 2>/dev/null)"; then
    jar="$dir/tla2tools.jar"
  else
    jar="${MISE_DATA_DIR:-$HOME/.local/share/mise}/installs/http-tla2tools/$version/tla2tools.jar"
  fi
fi
if [ ! -f "$jar" ]; then
  echo "tla2tools.jar $version not found: run 'mise install' in the repo (.mise.toml pins it), or set TLA2TOOLS_JAR." >&2
  exit 3
fi
if command -v sha256sum >/dev/null; then
  actual="$(sha256sum "$jar" | cut -d' ' -f1)"
else
  actual="$(shasum -a 256 "$jar" | cut -d' ' -f1)"
fi
if [ "$actual" != "$sha256" ]; then
  echo "$jar is not tla2tools $version (sha256 $actual)." >&2
  exit 3
fi
major="$(java -version 2>&1 | sed -n 's/.*version "\([0-9]*\).*/\1/p' | head -n 1)"
if [ -z "$major" ] || [ "$major" -lt 11 ]; then
  echo "TLC needs Java 11 or later on PATH (found: ${major:-none})." >&2
  exit 3
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp "$here/RecordTrials.tla" "$work/"

# check RULE MUTATION: prints "PASS" or "VIOLATED <action> <action> ...".
check() {
  local cfg="$work/$1-$2.cfg" out="$work/$1-$2.out"
  sed -n '/^CONSTANTS/,/^$/p' "$here/RecordTrials.cfg" |
    sed "s/Mutation = \"none\"/Mutation = \"$2\"/" >"$cfg"
  printf 'SPECIFICATION Spec\nINVARIANTS TypeOK %s\nCHECK_DEADLOCK FALSE\n' "$1" >>"$cfg"
  # One worker: the breadth-first search, and so the trace, is the same every run.
  (cd "$work" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers 1 \
    -metadir "$work/states-$1-$2" -config "$cfg" RecordTrials.tla >"$out" 2>&1) || true
  if grep -q "No error has been found" "$out"; then
    echo "PASS"
  elif grep -q "Invariant $1 is violated" "$out"; then
    echo "VIOLATED $(sed -n 's/^State [0-9]*: <\([A-Za-z]*\).*/\1/p' "$out" | tr '\n' ' ' | sed 's/ $//')"
  else
    echo "ERROR (TLC output kept in $here/tlc-$1-$2.out)"
    cp "$out" "$here/tlc-$1-$2.out"
  fi
}

status=0
start=$SECONDS
echo "Rules (expected.txt):"
while read -r rule want; do
  case "$rule" in '' | '#'*) continue ;; esac
  got="$(check "$rule" none)"
  if [ "$got" = "$want" ]; then
    echo "  ok    $rule: $got"
  else
    echo "  DIFF  $rule"
    echo "        expected: $want"
    echo "        got:      $got"
    status=1
  fi
done <"$here/expected.txt"

mutants=false large=false
for arg in "$@"; do
  case "$arg" in
    --mutants) mutants=true ;;
    --large) large=true ;;
    *) echo "usage: $0 [--mutants] [--large]" >&2; exit 2 ;;
  esac
done

if $mutants; then
  echo "Mutants (each must break its rule on a path other than the expected one):"
  for pair in forget_skip:NotSavedWhileWaiting forget_skip:NotRecordedWhileWaiting \
    no_skip:NotSavedWhileWaiting no_skip:NotRecordedWhileWaiting \
    save_unrecorded:NotSavedWhileWaiting record_untracked:RecordingOnlyWhileOn \
    off_keeps_recording:RecordingOnlyWhileOn route_drops_trial:StartsAtTheReset \
    no_wait_after_route:StartsAtTheReset no_wait_after_dropout:StartsAtTheReset \
    no_wait_at_launch:StartsAtTheReset reset_on_fresh_start:StartsAtTheReset \
    reset_on_fresh_start:NotSavedWhileWaiting; do
    mutation="${pair%%:*}" rule="${pair#*:}"
    got="$(check "$rule" "$mutation")"
    want="$(sed -n "s/^$rule //p" "$here/expected.txt")"
    if [ "${got%% *}" = "VIOLATED" ] && [ "$got" != "$want" ]; then
      echo "  ok    $mutation breaks $rule: $got"
    else
      echo "  MISS  $mutation does not break $rule: $got"
      status=1
    fi
  done
fi

# ReviewScreen.tla: the window against the app. The window's two parts
# (main.ts and review.ts) are checked one at a time; see `Windows`.
cp "$here/ReviewScreen.tla" "$work/"

# screen PART MUTATION WORKERS INVARIANT...: prints "PASS", or "VIOLATED
# <invariant>" and the actions of TLC's counterexample.
screen() {
  local part="$1" mutation="$2" workers="$3"
  shift 3
  local name="screen-$part-$mutation-$*"
  name="${name// /_}"
  local cfg="$work/$name.cfg" out="$work/$name.out"
  sed -n '/^CONSTANTS/,/^$/p' "$here/ReviewScreen.cfg" |
    sed -e "s/Mutation = \"none\"/Mutation = \"$mutation\"/" \
      -e "s/Windows = {\"main\", \"review\"}/Windows = {\"$part\"}/" >"$cfg"
  if $large; then
    sed -i.bak -e 's/Trials = {1}/Trials = {1, 2}/' -e 's/Recs = {1}/Recs = {1, 2}/' \
      -e 's/MaxUser = 1/MaxUser = 2/' -e 's/QuietRefresh = TRUE/QuietRefresh = FALSE/' "$cfg"
  fi
  printf 'SPECIFICATION Spec\nINVARIANTS %s\nCHECK_DEADLOCK FALSE\n' "$*" >>"$cfg"
  (cd "$work" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers "$workers" \
    -metadir "$work/states-$name" -config "$cfg" ReviewScreen.tla >"$out" 2>&1) || true
  if grep -q "No error has been found" "$out"; then
    echo "PASS"
  elif grep -q "Invariant [A-Za-z]* is violated" "$out"; then
    echo "VIOLATED $(sed -n 's/^Error: Invariant \([A-Za-z]*\) is violated.*/\1/p' "$out" | head -n 1):" \
      "$(sed -n 's/^State [0-9]*: <\([A-Za-z]*\).*/\1/p' "$out" | tr '\n' ' ' | sed 's/ $//')"
  else
    echo "ERROR (TLC output kept in $here/tlc-$name.out)"
    cp "$out" "$here/tlc-$name.out"
  fi
}

rules="LinkOnly PlaysOnlyClosed SettlesToMatch InTrial KeepsPlace"
echo "Screen ($($large && echo large || echo small)):"
for part in main review; do
  got="$(screen "$part" none auto $rules)"
  if [ "$got" = "PASS" ]; then
    echo "  ok    $part: $got"
  else
    echo "  DIFF  $part: $got"
    status=1
  fi
done

if $mutants; then
  echo "Screen mutants (each must break its rule):"
  # mutation:part:rule. The first two are the 2026-12-06 bugs in their old form.
  for triple in bug_1206_list:main:SettlesToMatch bug_1206_play:review:PlaysOnlyClosed \
    bug_1206_play:review:ClosedPlays \
    ask_on_trials_only:main:SettlesToMatch recorded_any_order:main:SettlesToMatch \
    open_any_order:review:SettlesToMatch state_any_open:review:SettlesToMatch \
    listen_after_load:review:SettlesToMatch no_live:review:PlaysOnlyClosed \
    same_url:review:SettlesToMatch reload_anywhere:review:InTrial \
    reload_to_start:review:KeepsPlace; do
    mutation="${triple%%:*}" rest="${triple#*:}"
    part="${rest%%:*}" rule="${rest#*:}"
    # One worker: the breadth-first search, and so the trace, is the same every run.
    got="$(screen "$part" "$mutation" 1 "$rule")"
    if [ "${got%% *}" = "VIOLATED" ]; then
      echo "  ok    $mutation breaks $rule ($part): ${got#VIOLATED $rule: }"
    else
      echo "  MISS  $mutation does not break $rule ($part): $got"
      status=1
    fi
  done
  # With the events, a recording unreadable while being made (#31's cause)
  # only delays "録画で見る" until it closes: the window still settles.
  got="$(screen main timeline_at_finish auto SettlesToMatch)"
  if [ "$got" = "PASS" ]; then
    echo "  ok    timeline_at_finish alone still settles (main): PASS"
  else
    echo "  DIFF  timeline_at_finish alone should settle (main): $got"
    status=1
  fi
fi

echo "Done in $((SECONDS - start)) s."
exit "$status"
