#!/usr/bin/env python3
"""Prépare la poussée GitHub (Cortezprims/avylisten) via le MCP GitHub.

Exclusions (fichiers régénérés par postinstall, infra sandbox, binaires,
fichiers à lignes trop longues pour un transfert texte) + plan de lots
(batchs) pour les appels push_files du MCP GitHub.
"""
import json
import pathlib
import subprocess

ROOT = pathlib.Path('/home/z/my-project')

# Répertoires/infra locale : non destinés au dépôt GitHub
EXCLUDE_PREFIXES = (
    '.zscripts/',
    'tests/',
    'mini-services/',
    'test-assets/',
    'upload/',
)
# Binaires régénérés par postinstall + fichiers non poussables en texte
EXCLUDE_EXACT = {
    'Caddyfile',                       # config reverse-proxy locale
    'bun.lock',                        # lignes > 2000 car. -> corrompu via push texte
    'public/pdf.worker.min.mjs',       # régénéré par scripts/copy-pdf-worker.mjs
    'public/icons/apple-touch-icon.png',
    'public/icons/icon-192.png',
    'public/icons/icon-512.png',
    'public/icons/maskable-512.png',
    'src/app/icon.png',                # régénérés par scripts/generate-icons.mjs
    'src/app/apple-icon.png',
}

MAX_LINE = 1900          # au-delà : Read tronque -> corruption
MAX_BATCH_BYTES = 110_000  # taille max d'un lot push_files


def file_stats(path: pathlib.Path) -> tuple[int, int]:
    """Retourne (taille, longueur_max_ligne) ; -1 si binaire/non-UTF-8."""
    max_len = 0
    size = 0
    with open(path, 'rb') as fh:
        for raw in fh:
            size += len(raw)
            try:
                line_len = len(raw.decode('utf-8').rstrip('\r\n'))
            except UnicodeDecodeError:
                return size, -1
            if line_len > max_len:
                max_len = line_len
    return size, max_len


def main() -> None:
    files = subprocess.run(
        ['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout.splitlines()

    push, flagged = [], []
    total = 0
    for f in files:
        if f in EXCLUDE_EXACT or any(f.startswith(p) for p in EXCLUDE_PREFIXES):
            continue
        p = ROOT / f
        if not p.is_file():
            print(f'AVERTISSEMENT: suivi mais introuvable: {f}')
            continue
        size, max_line = file_stats(p)
        if max_line < 0:
            flagged.append({'path': f, 'raison': 'binaire / non-UTF-8', 'bytes': size})
            continue
        if max_line > MAX_LINE:
            flagged.append({'path': f, 'raison': f'ligne max {max_line} car.', 'bytes': size})
            continue
        push.append({'path': f, 'bytes': size})
        total += size

    (ROOT / 'scripts' / 'github-push-list.txt').write_text(
        '\n'.join(i['path'] for i in push) + '\n'
    )

    batches, current, cur_bytes = [], [], 0
    for item in push:
        if current and cur_bytes + item['bytes'] > MAX_BATCH_BYTES:
            batches.append(current)
            current, cur_bytes = [], 0
        current.append(item['path'])
        cur_bytes += item['bytes']
    if current:
        batches.append(current)

    plan = {
        'total_files': len(push),
        'total_ko': round(total / 1024),
        'num_batches': len(batches),
        'batches': batches,
        'exclus_flagge': flagged,
    }
    (ROOT / 'scripts' / 'github-push-batches.json').write_text(
        json.dumps(plan, indent=1, ensure_ascii=False)
    )
    print(f"OK: {len(push)} fichiers poussables, {total/1024:.0f} Ko, {len(batches)} lots")
    for fl in flagged:
        print(f"EXCLU: {fl['path']} ({fl['raison']})")


if __name__ == '__main__':
    main()
