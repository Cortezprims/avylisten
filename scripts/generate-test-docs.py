# Génération de documents de test pour AVYLISTEN
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import subprocess

# Police avec support français
FONT = "/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf"
try:
    pdfmetrics.registerFont(TTFont("Noto", FONT))
    BASE_FONT = "Noto"
except Exception:
    BASE_FONT = "Helvetica"

styles = getSampleStyleSheet()
body = ParagraphStyle("Body", parent=styles["Normal"], fontName=BASE_FONT, fontSize=11, leading=16, spaceAfter=10)
title_style = ParagraphStyle("TitleFr", parent=styles["Title"], fontName=BASE_FONT, fontSize=20, spaceAfter=20)

paras = [
    ("Chapitre 1 — Les débuts de la lecture audio", True),
    ("La lecture audio de documents n'est pas une idée nouvelle. Dès les années 1930, les bibliothèques sonores enregistraient des livres sur disques vinyle pour les personnes empêchées de lire. Les cahiers de charge des académies nationales prévoyaient déjà la numérisation progressive des ouvrages.", False),
    ("La révolution est arrivée avec la synthèse vocale numérique. Un moteur de synthèse vocale transforme un texte écrit en signal sonore, sans intervention humaine. Les premières voix étaient robotiques et monocordes ; elles sont aujourd'hui naturelles et expressives.", False),
    ("Chapitre 2 — Comment fonctionne la synthèse vocale", True),
    ("Un moteur de synthèse vocale moderne analyse la structure du texte : il découpe les phrases en unités sonores, détecte la ponctuation pour moduler l'intonation, et applique des modèles statistiques appris sur des heures d'enregistrements humains.", False),
    ("Les moteurs les plus récents utilisent des réseaux de neurones profonds. Ces modèles capturent le rythme, les liaisons entre les mots et même l'émotion. Ils permettent de générer des voix indiscernables de voix humaines, en plusieurs langues.", False),
    ("Chapitre 3 — L'importance du rythme et du ton", True),
    ("Un étudiant qui révise un cours complexe choisira une voix posée et une vitesse modérée. Un auditeur pressé préfère une lecture rapide. Le ton grave inspire le calme ; un ton plus aigu dynamise l'écoute. La personnalisation de la voix est donc essentielle pour une expérience réussie.", False),
    ("AVYLISTEN intègre quatre moteurs différents avec bascule automatique : si un moteur est indisponible, la lecture se poursuit sur un autre, sans interruption. Cette architecture garantit une fiabilité maximale, quel que soit l'état des services en ligne.", False),
    ("Conclusion", True),
    ("La lecture audio est devenue un outil d'apprentissage, de productivité et d'accessibilité. Les documents du quotidien — mémoires, rapports, articles, livres — peuvent enfin nous accompagner partout. Il ne reste qu'à appuyer sur lecture.", False),
]

doc = SimpleDocTemplate("/home/z/my-project/test-assets/test-memoire.pdf", pagesize=A4,
                        leftMargin=2.2*cm, rightMargin=2.2*cm, topMargin=2*cm, bottomMargin=2*cm)
story = [Paragraph("Mémoire de Master — La synthèse vocale", title_style), Spacer(1, 0.4*cm)]
for text, is_title in paras:
    if is_title:
        style = ParagraphStyle("H2", parent=body, fontName=BASE_FONT, fontSize=14, spaceBefore=16, spaceAfter=8)
        story.append(Paragraph(text, style))
    else:
        story.append(Paragraph(text, body))
doc.build(story)
print("PDF OK")

# DOCX
from docx import Document
d = Document()
d.add_heading("Cours d'économie — Fiche de révision', 0", 1) if False else None
d.add_heading("Cours d'économie — Fiche de révision", 0)
d.add_paragraph("L'offre et la demande déterminent le prix d'équilibre sur un marché concurrentiel. Lorsque la demande augmente, la courbe se déplace vers la droite et le prix d'équilibre monte.")
d.add_paragraph("L'élasticité-prix mesure la sensibilité de la quantité demandée au prix. Un bien essentiel a une demande peu élastique : même si son prix augmente, les ménages continuent de l'acheter.")
d.add_heading("Les marchés", 1)
d.add_paragraph("Un marché est concurrentiel lorsque de nombreux acheteurs et vendeurs s'y rencontrent. Aucun acteur ne peut alors imposer son prix ; le prix résulte de la confrontation de l'offre et de la demande.")
d.add_paragraph("Les externalités sont des effets d'une activité économique sur des tiers. Une usine qui pollue impose un coût à la société : l'État peut taxer cette pollution pour réinternaliser le coût.")
d.add_paragraph("Bon courage pour vos révisions, et n'oubliez pas de réécouter cette fiche en mode audio.")
d.save("/home/z/my-project/test-assets/test-cours-economie.docx")
print("DOCX OK")

# TXT
with open("/home/z/my-project/test-assets/test-notes.txt", "w") as f:
    f.write("""Notes de lecture — Le pouvoir des habitudes

Les habitudes se forment par une boucle en trois étapes : le signal, la routine et la récompense. Pour changer une habitude, il faut conserver le signal et la récompense, mais remplacer la routine.

Les petites victoires créent une dynamique. Une seule habitude nouvelle, tenue dans le temps, restructure peu à peu l'ensemble des comportements.

Application pratique : pour lire davantage sans y consacrer du temps, écoutez vos documents pendant les trajets ou les tâches ménagères. Vingt minutes par jour représentent plus de cent heures par an.""")
print("TXT OK")
