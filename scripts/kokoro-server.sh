#!/usr/bin/env bash
# AVYLISTEN — recherche Kokoro : serveur statique de test (port 3200), démarré avec nohup + pid.
# Usage : kokoro-server.sh start | stop | status
set -u
ROOT=/home/z/my-project
DIR=$ROOT/.research/kokoro
PIDFILE=$DIR/server.pid
OUT=$DIR/out/server.out
PORT=3200

case "${1:-status}" in
  start)
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
      echo "already running pid=$(cat "$PIDFILE")"
      exit 0
    fi
    mkdir -p "$DIR/out"
    nohup python3 -I "$ROOT/scripts/kokoro-server.py" "$DIR" "$PORT" > "$OUT" 2>&1 &
    echo $! > "$PIDFILE"
    sleep 1
    if kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
      echo "started pid=$(cat "$PIDFILE") port=$PORT"
    else
      echo "FAILED to start"; cat "$OUT"; exit 1
    fi
    ;;
  stop)
    if [ -f "$PIDFILE" ]; then
      PID=$(cat "$PIDFILE")
      if kill -0 "$PID" 2>/dev/null; then
        kill "$PID" && sleep 0.5 && echo "stopped pid=$PID"
      else
        echo "not running (stale pid $PID)"
      fi
      rm -f "$PIDFILE"
    else
      echo "no pidfile"
    fi
    ;;
  status)
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
      echo "running pid=$(cat "$PIDFILE")"
    else
      echo "not running"
    fi
    ;;
  *)
    echo "usage: $0 start|stop|status"; exit 2
    ;;
esac
