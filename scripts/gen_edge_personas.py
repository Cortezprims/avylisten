#!/usr/bin/env python3
"""AVYLISTEN — génère les personas Edge supplémentaires à partir des données vérifiées.

Entrées :
  .research/edge/edge_voices.json    (148 voix testées par synthèse réelle, aliases détectées)
  .research/edge/ms_voices_table.json (genres/locales officiels Microsoft)

Sortie : liste TypeScript de PersonaDef (engine "edge") prête à coller dans
src/lib/tts-engines.ts, + un résumé de contrôle.
"""
import json
import re
from pathlib import Path

ROOT = Path("/home/z/my-project")
LANGS = {"fr", "en", "es", "de", "it", "pt", "ar"}
REGIONS = {
    "fr-BE": "Belgique", "fr-CA": "Canada", "fr-CH": "Suisse", "fr-FR": "France",
    "en-AU": "Australie", "en-CA": "Canada", "en-GB": "Royaume-Uni", "en-IE": "Irlande",
    "en-IN": "Inde", "en-NZ": "Nouvelle-Zélande", "en-US": "États-Unis", "en-ZA": "Afrique du Sud",
    "es-AR": "Argentine", "es-CO": "Colombie", "es-CR": "Costa Rica", "es-CU": "Cuba",
    "es-DO": "République dominicaine", "es-EC": "Équateur", "es-ES": "Espagne",
    "es-MX": "Mexique", "es-PA": "Panama", "es-PE": "Pérou", "es-PR": "Porto Rico",
    "es-US": "États-Unis", "es-UY": "Uruguay", "es-VE": "Venezuela",
    "de-AT": "Autriche", "de-CH": "Suisse", "de-DE": "Allemagne",
    "it-IT": "Italie",
    "pt-BR": "Brésil", "pt-PT": "Portugal",
    "ar-AE": "Émirats arabes unis", "ar-BH": "Bahreïn", "ar-DZ": "Algérie", "ar-EG": "Égypte",
    "ar-IQ": "Irak", "ar-JO": "Jordanie", "ar-KW": "Koweït", "ar-LY": "Libye", "ar-MA": "Maroc",
    "ar-QA": "Qatar", "ar-SA": "Arabie saoudite", "ar-SY": "Syrie", "ar-TN": "Tunisie",
    "ar-YE": "Yémen",
}

probe = json.loads((ROOT / ".research/edge/edge_voices.json").read_text())
ms = json.loads((ROOT / ".research/edge/ms_voices_table.json").read_text())

# Voix Edge déjà présentes dans le catalogue applicatif
src = (ROOT / "src/lib/tts-engines.ts").read_text()
known = set(re.findall(r'voice:\s*"((?:fr|en|es|de|it|pt|ar)-[A-Z]{2}-\w+Neural)"', src))

# Carte des alias : toute voix listée dans « ALIASES of this voice: … » est écartée
# (audio strictement identique au canonique déjà testé).
aliases = set()
for name, entry in probe["voices"].items():
    note = entry.get("note") or ""
    m = re.match(r"ALIASES of this voice: (.+?) -> same audio", note)
    if m:
        for alias in re.findall(r"([a-z]{2}-[A-Z]{2}-\w+Neural)", m.group(1)):
            aliases.add(alias)

selected, skipped_alias, skipped_fail, skipped_lang = [], [], [], []
for name, entry in probe["voices"].items():
    if not entry.get("ok"):
        skipped_fail.append(name)
        continue
    if entry.get("control") or name in known:
        continue  # déjà dans l'application
    if name in aliases:
        skipped_alias.append(name)
        continue
    locale = name.split("-")[0] + "-" + name.split("-")[1]
    lang = locale.split("-")[0]
    if lang not in LANGS:
        skipped_lang.append(name)
        continue
    info = ms.get(name, {})
    gender = "F" if (info.get("gender") == "Female") else "M"
    region = REGIONS.get(locale, locale)
    raw = name[len(locale) + 1:]
    base = raw
    multi = "Multilingual" in base
    base = base.replace("Multilingual", "").replace("Neural", "").replace("DragonHD", "")
    label = base
    if label.lower() in ("female", "male"):
        label = "Amina" if gender == "F" else "Amine"
    lang_label = {"fr": "français", "en": "anglais", "es": "espagnol", "de": "allemand",
                  "it": "italien", "pt": "portugais", "ar": "arabe"}[lang]
    desc = f"Studio, {lang_label} ({region})"
    if multi:
        desc += ", multilingue"
    selected.append({
        "id": f"edge-{label.lower()}-{locale.lower().replace('-', '')}-{name}",
        "engine": "edge", "lang": lang, "voice": name, "label": label,
        "gender": gender, "desc": desc,
    })

order = {l: i for i, l in enumerate(LANGS)}
selected.sort(key=lambda p: (order[p["lang"]], p["voice"]))

out = ROOT / ".research/edge/new_personas.ts.txt"
with out.open("w") as f:
    f.write("/* Voix Edge supplémentaires — vérifiées par synthèse réelle le 2026-12-05 */\n")
    f.write("const EDGE_EXTRA_PERSONAS: PersonaDef[] = [\n")
    cur = None
    for p in selected:
        if p["lang"] != cur:
            cur = p["lang"]
            f.write(f"  // --- {cur.upper()} ---\n")
        f.write(
            '  {{ id: "{id}", engine: "edge", lang: "{lang}", voice: "{voice}", '
            'label: "{label}", gender: "{gender}", desc: "{desc}" }},\n'.format(**p)
        )
    f.write("];\n")

print("sélectionnées :", len(selected))
print("par langue    :", {l: sum(1 for p in selected if p["lang"] == l) for l in sorted(LANGS, key=list(LANGS).index)})
print("écartées alias:", len(skipped_alias), sorted(skipped_alias)[:20])
print("échecs synthèse:", len(skipped_fail))
print("hors langues  :", len(skipped_lang))
print("→ ", out)
