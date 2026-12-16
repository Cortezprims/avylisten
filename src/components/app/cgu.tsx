"use client";

// AVYLISTEN — Conditions Générales d'Utilisation (CGU)
// Texte complet + modale de consultation + case d'acceptation à l'inscription.

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useApp } from "@/lib/store";

function CguArticle({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-1.5 font-semibold text-foreground">
        Article {n} — {title}
      </h3>
      <div className="space-y-1.5 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export function CguContent() {
  return (
    <div className="text-justify">
      <p className="mb-4 rounded-lg border border-border bg-muted/50 p-3 text-sm">
        <strong className="text-foreground">Date de dernière mise à jour :</strong> 28 novembre 2026.
        L&apos;inscription à AVYLISTEN implique l&apos;acceptation pleine et entière des présentes
        Conditions Générales d&apos;Utilisation.
      </p>

      <CguArticle n="1" title="Objet">
        <p>
          Les présentes CGU définissent les conditions d&apos;accès et d&apos;utilisation de
          AVYLISTEN, une application web permettant de convertir des documents (PDF, Word, TXT,
          Markdown, HTML, RTF) en lecture audio grâce à la synthèse vocale, avec personnalisation
          des voix, langues, ton et vitesse de lecture.
        </p>
      </CguArticle>

      <CguArticle n="2" title="Définitions">
        <p>
          <strong className="text-foreground">« L&apos;Application »</strong> : le service AVYLISTEN,
          accessible depuis tout navigateur web et installable en application (PWA).
        </p>
        <p>
          <strong className="text-foreground">« L&apos;Utilisateur »</strong> : toute personne
          disposant d&apos;un compte actif (adresse e-mail vérifiée).
        </p>
        <p>
          <strong className="text-foreground">« Documents »</strong> : fichiers importés par
          l&apos;Utilisateur aux fins de lecture audio.
        </p>
        <p>
          <strong className="text-foreground">« Plan Gratuit / Plan Premium »</strong> : les deux
          niveaux de service décrits à l&apos;article 5.
        </p>
      </CguArticle>

      <CguArticle n="3" title="Accès au service et inscription">
        <p>
          La création d&apos;un compte nécessite une adresse e-mail valide et un mot de passe
          d&apos;au moins 6 caractères, ou une connexion via Google. L&apos;Utilisateur certifie
          être âgé d&apos;au moins 13 ans et disposer de la capacité juridique nécessaire. Les
          informations saisies doivent être exactes et tenues à jour.
        </p>
        <p>
          L&apos;accès à l&apos;Application nécessite la vérification de l&apos;adresse e-mail :
          un lien est envoyé à l&apos;inscription et le compte n&apos;est activé qu&apos;après le
          clic sur ce lien. La récupération du mot de passe s&apos;effectue par e-mail.
        </p>
      </CguArticle>

      <CguArticle n="4" title="Acceptation des CGU">
        <p>
          L&apos;acceptation des CGU est matérialisée par la case à cocher lors de l&apos;inscription.
          Cette acceptation ne peut être que pleine et sans réserve. Elle est conservée avec la date
          et l&apos;heure d&apos;enregistrement. Toute utilisation ultérieure de l&apos;Application
          vaut reconduction de cette acceptation.
        </p>
      </CguArticle>

      <CguArticle n="5" title="Description du service et modèle freemium">
        <p>
          <strong className="text-foreground">Plan Gratuit</strong> : 3 documents simultanés, taille
          maximale de 1 Mo et 50 000 caractères par document, moteurs vocaux standard (Google TTS et
          voix du navigateur), 15 minutes mensuelles d&apos;essai des voix PRO, vitesse de lecture
          de 0,75x à 1,5x, 3 marque-pages par document, 1 profil de voix (Voicestudio) et 5 règles
          de prononciation.
        </p>
        <p>
          <strong className="text-foreground">Plan Premium</strong> (1 399 FCFA/mois, 13 990 FCFA/an) :
          documents illimités, 20 Mo et 500 000 caractères par document, accès illimité à
          l&apos;ensemble des moteurs vocaux (dont les voix neuronales PRO et la voix IA locale),
          Voicestudio complet (profils illimités, mélangeur d&apos;IA, clonage natif de voix et
          option studio ElevenLabs), vitesse
          de 0,5x à 2x, export audio, marque-pages illimités, dictionnaire de prononciation
          étendu, statistiques d&apos;écoute 90 jours et synchronisation cloud de la bibliothèque.
        </p>
        <p>
          Les caractéristiques détaillées des plans peuvent évoluer ; les modifications sont
          annoncées dans l&apos;Application au moins 15 jours avant leur entrée en vigueur.
        </p>
      </CguArticle>

      <CguArticle n="6" title="Paiement et facturation">
        <p>
          L&apos;abonnement Premium est proposé au tarif affiché dans l&apos;Application (mensuel
          ou annuel). Le paiement s&apos;effectue par les moyens proposés à l&apos;écran de souscription.
          L&apos;abonnement est reconduit tacitement et résiliable à tout moment depuis les
          paramètres du compte ; la résiliation prend effet à la fin de la période payée.
        </p>
        <p>
          Le paiement s&apos;effectue par Mobile Money via les passerelles intégrées :
          FAPSHI (Cameroun, MTN MoMo / Orange Money, paiement en FCFA) et PAWAPAY
          (22 pays d&apos;Afrique, devise locale convertie à partir du tarif FCFA).
          La confirmation d&apos;un paiement est toujours revérifiée directement auprès
          de la passerelle avant l&apos;activation d&apos;un abonnement ou la livraison d&apos;un
          achat. Le montant exact est affiché avant validation (montant local et
          équivalent FCFA).
        </p>
      </CguArticle>

      <CguArticle n="7" title="Utilisation acceptable">
        <p>L&apos;Utilisateur s&apos;engage à ne pas :</p>
        <p>
          — importer des documents dont il ne détient pas les droits d&apos;usage ;
          utiliser l&apos;Application à des fins illícites, diffamatoires, injurieuses ou
          portant atteinte aux droits de tiers ; — procéder à des actions visant à saturer,
          contourner ou perturber les services (extraction automatisée abusive, contournement des
          limites du Plan Gratuit, ingénierie inverse) ; — revendre ou commercialiser
          l&apos;accès au service sans autorisation écrite préalable.
        </p>
      </CguArticle>

      <CguArticle n="8" title="Propriété intellectuelle">
        <p>
          L&apos;Application (structure, code, identité visuelle, marque AVYLISTEN) est protégée
          par le droit de la propriété intellectuelle. Aucun droit de reproduction ou de
          représentation n&apos;est concédé à l&apos;Utilisateur au-delà de l&apos;usage strictement
          personnel du service.
        </p>
        <p>
          Les Documents importés restent la propriété exclusive de l&apos;Utilisateur. Sauf
          activation de la synchronisation cloud, les Documents sont traités et stockés localement
          sur l&apos;appareil de l&apos;Utilisateur et ne sont jamais transmis à des serveurs tiers
          pour analyse.
        </p>
      </CguArticle>

      <CguArticle n="9" title="Données personnelles et confidentialité">
        <p>
          AVYLISTEN collecte le strict minimum : nom, adresse e-mail, préférences de lecture et
          statistiques d&apos;utilisation. L&apos;authentification et la synchronisation cloud sont
          opérées via les services Firebase (Google LLC). Les Documents synchronisés sont
          associés au seul compte de l&apos;Utilisateur.
        </p>
        <p>
          L&apos;Utilisateur dispose d&apos;un droit d&apos;accès, de rectification, d&apos;export et
          de suppression de ses données (fonctions disponibles dans Paramètres → Mes données, ou
          sur simple demande). Les données de compte sont conservées pendant la durée
          d&apos;utilisation du service puis supprimées dans un délai de 90 jours après la
          résiliation.
        </p>
      </CguArticle>

      <CguArticle n="10" title="Disponibilité et maintenance">
        <p>
          Le service est fourni « en l&apos;état », avec une disponibilité visée de 99 %, hors
          opérations de maintenance, cas de force majeure et indisponibilités des moteurs vocaux
          tiers. L&apos;Architecture multi-moteurs limite l&apos;impact d&apos;une panne d&apos;un
          fournisseur.
        </p>
      </CguArticle>

      <CguArticle n="11" title="Limitation de responsabilité">
        <p>
          AVYLISTEN ne saurait être tenu responsable des dommages indirects, notamment la perte de
          Documents due à une défaillance du stockage local du navigateur, ni du contenu des
          Documents importés par l&apos;Utilisateur. La responsabilité totale de l&apos;éditeur est
          plafonnée au montant des sommes versées par l&apos;Utilisateur au cours des douze derniers
          mois.
        </p>
      </CguArticle>

      <CguArticle n="12" title="Modifications des CGU">
        <p>
          Les CGU peuvent être modifiées à tout moment ; la version applicable est celle publiée en
          ligne à la date d&apos;utilisation. En cas de modification substantielle, les
          Utilisateurs Premium en sont informés par le canal de l&apos;Application.
        </p>
      </CguArticle>

      <CguArticle n="13" title="Résiliation">
        <p>
          Chaque partie peut mettre fin au service : l&apos;Utilisateur à tout moment via la
          suppression de son compte ou la désinstallation de l&apos;Application ; l&apos;éditeur en
          cas de manquement grave aux présentes CGU, après notification restée sans effet sous 8
          jours.
        </p>
      </CguArticle>

      <CguArticle n="14" title="Droit applicable et juridiction">
        <p>
          Les présentes CGU sont soumises au droit applicable dans le pays d&apos;établissement de
          l&apos;éditeur. À défaut de résolution amiable, tout litige relève de la compétence des
          tribunaux du ressort du siège de l&apos;éditeur.
        </p>
      </CguArticle>

      <CguArticle n="15" title="Contact">
        <p>
          Toute question relative aux CGU ou à la protection des données peut être adressée via la
          rubrique Contact de l&apos;Application.
        </p>
      </CguArticle>
    </div>
  );
}

/** Modale d'affichage des CGU. */
export function CguModal() {
  const cguOpen = useApp((s) => s.cguOpen);
  const setCguOpen = useApp((s) => s.setCguOpen);
  return (
    <Dialog open={cguOpen} onOpenChange={setCguOpen}>
      <DialogContent className="max-h-[85vh] max-w-2xl">
        <DialogHeader>
          <DialogTitle>Conditions Générales d&apos;Utilisation</DialogTitle>
          <DialogDescription>
            AVYLISTEN — service de lecture audio de documents
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh] pr-3">
          <CguContent />
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

/** Case à cocher d'acceptation des CGU (formulaire d'inscription). */
export function CguAcceptance({
  accepted,
  onCheckedChange,
}: {
  accepted: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  const setCguOpen = useApp((s) => s.setCguOpen);
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
      <Checkbox
        id="cgu"
        checked={accepted}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className="mt-0.5"
        aria-label="Accepter les conditions générales d'utilisation"
      />
      <Label htmlFor="cgu" className="cursor-pointer text-sm font-normal leading-relaxed">
        J&apos;ai lu et j&apos;accepte les{" "}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setCguOpen(true);
          }}
          className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
        >
          Conditions Générales d&apos;Utilisation
        </button>{" "}
        ainsi que le traitement de mes données tel que décrit à l&apos;article 9 (données
        personnelles).
      </Label>
    </div>
  );
}
