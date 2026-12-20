// Tests du module speech-normalize (exécution : node --experimental-strip-types scripts/test-speech-normalize.mjs)
import { frNumber, frOrdinal, normalizeForSpeech } from "../src/lib/speech-normalize.ts";

let pass = 0, fail = 0;
const eq = (label, got, want) => {
  if (got === want) pass++;
  else { fail++; console.log(`✗ ${label}\n   obtenu : ${got}\n   attendu: ${want}`); }
};

// nombres
const nums = {
  0: "zéro", 1: "un", 16: "seize", 17: "dix-sept", 21: "vingt et un", 22: "vingt-deux",
  70: "soixante-dix", 71: "soixante et onze", 72: "soixante-douze", 80: "quatre-vingts",
  81: "quatre-vingt-un", 91: "quatre-vingt-onze", 99: "quatre-vingt-dix-neuf",
  100: "cent", 101: "cent un", 200: "deux cents", 201: "deux cent un", 280: "deux cent quatre-vingts",
  1000: "mille", 1001: "mille un", 2000: "deux mille", 80000: "quatre-vingt mille",
  200000: "deux cent mille", 1399: "mille trois cent quatre-vingt-dix-neuf",
  2024: "deux mille vingt-quatre", 1_000_000: "un million", 2_000_000: "deux millions",
  200_000_000: "deux cents millions", 1_000_000_000: "un milliard",
  3_450_000: "trois millions quatre cent cinquante mille",
};
for (const [n, w] of Object.entries(nums)) eq(`frNumber(${n})`, frNumber(Number(n)), w);

eq("ordinal 1", frOrdinal(1), "premier");
eq("ordinal 2", frOrdinal(2), "deuxième");
eq("ordinal 5", frOrdinal(5), "cinquième");
eq("ordinal 9", frOrdinal(9), "neuvième");
eq("ordinal 21", frOrdinal(21), "vingt et unième");

const n = (s) => normalizeForSpeech(s, "fr");
eq("monnaie FCFA", n("Premium à 1 399 FCFA par mois"), "Premium à mille trois cent quatre-vingt-dix-neuf francs CFA par mois");
eq("monnaie espace insécable", n("29 000 FCFA"), "vingt-neuf mille francs CFA");
eq("euros décimaux", n("Il coûte 25,50 €"), "Il coûte vingt-cinq euros cinquante");
eq("1 franc", n("1 FCFA"), "un franc CFA");
eq("pourcent", n("Hausse de 12 %"), "Hausse de douze pour cent");
eq("pourcent décimal", n("3,5 %"), "trois virgule cinq pour cent");
eq("heure", n("RDV à 14h30"), "RDV à quatorze heures trente");
eq("heure pile", n("Départ à 9 h"), "Départ à neuf heures");
eq("heure 1", n("à 1h"), "à une heure");
eq("heure 21", n("à 21h15"), "à vingt et une heures quinze");
eq("date", n("Le 12/05/2024"), "Le douze mai deux mille vingt-quatre");
eq("date 1er", n("Le 01/03/2025"), "Le premier mars deux mille vingt-cinq");
eq("ordinal 1er", n("le 1er janvier"), "le premier janvier");
eq("ordinal 2e", n("la 2e fois"), "la deuxième fois");
eq("siècle", n("au XIXe siècle"), "au dix-neuvième siècle");
eq("unité", n("5 km"), "cinq kilomètres");
eq("unité décimale", n("2,5 kg"), "deux virgule cinq kilogrammes");
eq("unité singulier", n("1 m"), "un mètre");
eq("abréviation Dr", n("Dr Mballa"), "Docteur Mballa");
eq("abréviation M.", n("M. Dupont"), "Monsieur Dupont");
eq("Mme", n("Mme Ngo"), "Madame Ngo");
eq("etc", n("pommes, poires, etc. Enfin"), "pommes, poires, et cetera Enfin");
eq("URL", n("Voir https://exemple.com/page ici"), "Voir lien ici");
eq("mail", n("écrire à avy@gmail.com"), "écrire à adresse e-mail");
eq("entier simple", n("Il y a 3 chats"), "Il y a trois chats");
eq("décimal point", n("pi vaut 3.14"), "pi vaut trois virgule quatorze");
eq("zéro initial", n("3,05"), "trois virgule zéro cinq");
eq("pas de 'l' d'article", n("2 l'heure"), "deux l'heure");
eq("mois non touché", n("5 mois"), "cinq mois");
eq("ponctuation répétée", n("Quoi !!! Vraiment ???"), "Quoi! Vraiment?");
eq("anglais intact", normalizeForSpeech("It costs 1,399 dollars", "en"), "It costs 1,399 dollars");

console.log(`\n${pass} réussis, ${fail} échoués`);
process.exit(fail ? 1 : 0);
