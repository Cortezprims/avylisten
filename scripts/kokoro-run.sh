#!/usr/bin/env bash
# AVYLISTEN — recherche Kokoro : déclenche un scénario dans la page de test et récupère le journal.
# Usage : kokoro-run.sh <nom-scenario> <fichier-trigger.js> [timeout_ms]
# Le fichier trigger contient du JS évalué dans la page (doit rendre la main immédiatement :
# il démarre un scénario via window.__k.scenario(...), qui poste lui-même son journal et un
# marqueur de fin sur le serveur local /log et /done — le fil principal peut rester bloqué
# pendant une synthèse WASM, on ne donc compte pas sur CDP pour attendre la fin).
set -u
ROOT=/home/z/my-project
DIR=$ROOT/.research/kokoro
mkdir -p "$DIR/out"
S=$(cat "$DIR/session.txt")
NAME=${1:?nom}
TRIGGER=${2:?fichier trigger}
TIMEOUT=${3:-300000}
SERVER=http://localhost:3200

ab() { agent-browser --session "$S" "$@"; }

rm -f "$DIR/out/$NAME.done" "$DIR/out/$NAME.log"
echo "--- trigger ($NAME) $(date +%T)"
ab eval --stdin < "$TRIGGER" 2>&1 | tail -2
START=$(date +%s)
DEADLINE=$((START + TIMEOUT / 1000))
while :; do
  if [ -f "$DIR/out/$NAME.done" ]; then
    echo "--- done $(date +%T) after $(( $(date +%s) - START )) s marker=$(cat "$DIR/out/$NAME.done")"
    break
  fi
  if [ "$(date +%s)" -ge "$DEADLINE" ]; then
    echo "--- TIMEOUT after ${TIMEOUT} ms $(date +%T)"
    break
  fi
  if [ -f "$DIR/out/$NAME.log" ]; then
    printf '%s lines=%s last=%s\n' "$(date +%T)" "$(wc -l < "$DIR/out/$NAME.log")" "$(tail -1 "$DIR/out/$NAME.log" | cut -c1-160)" > "$DIR/out/$NAME.status"
  fi
  sleep 2
done
if [ -s "$DIR/out/$NAME.log" ]; then
  cp "$DIR/out/$NAME.log" "$DIR/out/$NAME.page.log"
else
  timeout 30 agent-browser --session "$S" get text "#log" > "$DIR/out/$NAME.log" 2>&1
fi
timeout 30 agent-browser --session "$S" errors > "$DIR/out/$NAME.errors" 2>&1
timeout 30 agent-browser --session "$S" console > "$DIR/out/$NAME.console" 2>&1
echo "--- log lines: $(wc -l < "$DIR/out/$NAME.log")  errors: $(grep -c . "$DIR/out/$NAME.errors")  console: $(grep -c . "$DIR/out/$NAME.console")"
[ -f "$DIR/out/$NAME.done" ]
