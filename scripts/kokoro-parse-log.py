#!/usr/bin/env python3
"""AVYLISTEN — recherche Kokoro : affiche de façon compacte un journal de scénario (une ligne JSON par ligne).

Usage : python3 -I /home/z/my-project/scripts/kokoro-parse-log.py <fichier.log>
"""
import json
import sys

path = sys.argv[1]
KEYS = ["voice", "lang", "chars", "phonemeLen", "tokens", "wallMs", "synthMs", "rtf", "seconds", "rms", "peak", "clipped", "nan"]


def main() -> None:
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except Exception:  # noqa: BLE001
            print("RAW", line[:300])
            continue
        s = d.get("step")
        if s == "voice-result":
            print({k: d.get(k) for k in KEYS})
            print("   phonemes:", d.get("phonemes"))
        elif s == "model-loaded":
            print("model-loaded ms=", d.get("ms"), "class=", d.get("modelClass"), "type=", d.get("modelType"),
                  "inputs=", d.get("inputNames"), "outputs=", d.get("outputNames"), "statuses=", d.get("statuses"))
            for f, v in (d.get("files") or {}).items():
                if isinstance(v, dict) and v.get("total"):
                    print("   file", f, v.get("total"))
        elif s == "import":
            print("import ok=", d.get("ok"), d.get("form"), "ms=", d.get("ms"))
        elif s == "resources-after-reload":
            print(s, "count=", d.get("count"))
            for row in d.get("net") or []:
                print("   net", row)
        else:
            print(line[:1100])


if __name__ == "__main__":
    main()
