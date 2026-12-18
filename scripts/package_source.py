#!/usr/bin/env python3
"""Prépare l'archive ZIP du code source complet de l'application Avylisten.

Crée /home/z/my-project/download/avylisten-code-source.zip contenant tout le

code source nécessaire pour installer et lancer l'application, en excluant

node_modules, .next, .git et les fichiers de build locaux.
"""
import os
import zipfile

ROOT = "/home/z/my-project"
OUT = os.path.join(ROOT, "download", "avylisten-code-source.zip")

# Répertoires/fichiers à exclure (dépendances, build, git, logs, sandbox)
EXCLUDE_DIRS = {
    "node_modules", ".next", ".git", "download", "upload", "skills",
    "examples", "mini-services", "tests", "test-assets", ".zscripts",
    ".claude", "coverage", "out", "build",
}
# Fichiers locaux/sandbox à exclure
EXCLUDE_FILES = {
    "dev.log", "server.log", "dev.out.log", "custom.db",
    "prompt", ".z-ai-config",
}
# Fichiers racine du projet à inclure
ROOT_FILES = [
    "package.json", "bun.lock", "tsconfig.json", "next.config.ts",
    "tailwind.config.ts", "postcss.config.mjs", "eslint.config.mjs",
    "components.json", ".gitignore", "Cad" + "yfile", "next-env.d.ts",
    "firestore.rules",
]

# Extension of .env : on fournit .env.example sans chemins locaux
ENV_EXAMPLE = (
    '# Base de données SQLite (Prisma)\n'
    '# Créez ce fichier ou ajustez le chemin selon votre installation\n'
    'DATABASE_URL="file:./db/custom.db"\n'
)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
if os.path.exists(OUT):
    os.remove(OUT)

count = 0
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    # 1. Fichiers de configuration racine
    for name in ROOT_FILES:
        p = os.path.join(ROOT, name)
        if os.path.isfile(p):
            z.write(p, f"avylisten/{name}")
            count += 1

    # 2. .env.example (remplace le .env qui contient un chemin local)
    z.writestr("avylisten/.env.example", ENV_EXAMPLE)
    count += 1

    # 2bis. README d'installation
    z.write(os.path.join(ROOT, "download", "_readme_archive.md"),
            "avylisten/README.md")
    count += 1

    # 3. Arborescence src/, public/, prisma/, scripts/, db/ (dossiers sources)
    for base in ("src", "public", "prisma", "scripts", "db"):
        base_path = os.path.join(ROOT, base)
        if not os.path.isdir(base_path):
            continue
        for dirpath, dirnames, filenames in os.walk(base_path):
            dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS]
            for fn in filenames:
                if fn in EXCLUDE_FILES or fn.startswith(".DS_Store"):
                    continue
                if fn.endswith((".log", ".db")):
                    continue
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, ROOT)
                z.write(full, f"avylisten/{rel}")
                count += 1

size = os.path.getsize(OUT)
print(f"Archive créée : {OUT}")
print(f"Fichiers inclus : {count}")
print(f"Taille : {size/1024:.1f} Ko")
