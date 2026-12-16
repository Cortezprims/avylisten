#!/usr/bin/env python3
"""AVYLISTEN — recherche Kokoro : surveille la mémoire des processus Chrome pendant un scénario.

Usage : python3 -I /home/z/my-project/scripts/kokoro-memmon.py <durée_s> <fichier_sortie> [intervalle_s]

Écrit une ligne par échantillon : elapsed_s, renderer_max_MB, chrome_total_MB, mem_available_MB,
puis un résumé (pics) en fin de fichier.
"""

import os
import sys
import time

PAGE = os.sysconf("SC_PAGE_SIZE")


def chrome_rss() -> tuple[int, int]:
    """(RSS max d'un renderer, somme RSS de tous les processus chrome), en octets."""
    total = 0
    best = 0
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as fh:
                cmd = fh.read().replace(b"\0", b" ").decode("utf-8", "replace")
            if "chrome" not in cmd:
                continue
            with open(f"/proc/{pid}/statm") as fh:
                rss = int(fh.read().split()[1]) * PAGE
        except OSError:
            continue
        total += rss
        if "--type=renderer" in cmd and rss > best:
            best = rss
    return best, total


def mem_available() -> int:
    with open("/proc/meminfo", "rb") as fh:
        for line in fh:
            if line.startswith(b"MemAvailable:"):
                return int(line.split()[1]) * 1024
    return 0


def main() -> None:
    dur = float(sys.argv[1])
    out = sys.argv[2]
    interval = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
    t0 = time.time()
    peak_r = peak_t = 0
    min_avail = 1 << 62
    with open(out, "w", encoding="utf-8") as fh:
        fh.write("elapsed_s renderer_max_MB chrome_total_MB mem_available_MB\n")
        while time.time() - t0 < dur:
            r, t = chrome_rss()
            av = mem_available()
            peak_r = max(peak_r, r)
            peak_t = max(peak_t, t)
            min_avail = min(min_avail, av)
            fh.write(f"{time.time() - t0:.1f} {r / 1048576:.0f} {t / 1048576:.0f} {av / 1048576:.0f}\n")
            fh.flush()
            time.sleep(interval)
        fh.write(f"# peak renderer {peak_r / 1048576:.0f} MB, peak chrome total {peak_t / 1048576:.0f} MB, min available {min_avail / 1048576:.0f} MB\n")


if __name__ == "__main__":
    main()
