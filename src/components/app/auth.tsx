"use client";

// AVYLISTEN — Authentification : connexion, inscription (CGU obligatoires),
// Google Sign-In, mot de passe oublié + écran de vérification d'e-mail.
// Une adresse e-mail vérifiée est obligatoire pour accéder à l'application
// (l'écran « Vérifiez votre e-mail » bloque toute vue protégée).

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { useApp } from "@/lib/store";
import { CguAcceptance } from "./cgu";
import { AvyLogo, AvyWordmark, EqualizerBars } from "./logo";
import {
  fbSignIn,
  fbSignInGoogle,
  fbSignUp,
  fbSendReset,
  fbSendVerification,
  fbRefreshVerification,
  firebaseErrorMessage,
  type AvyUser,
} from "@/lib/firebase";
import { isAdminEmail } from "@/lib/admin-config";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Timer,
  UserRoundPlus,
} from "lucide-react";

/* ---------------------------------------------------------------- */
/* Écran « Vérifiez votre e-mail »                                    */
/* ---------------------------------------------------------------- */

export function VerifyEmailView() {
  const pending = useApp((s) => s.pendingVerification);
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const setPendingVerification = useApp((s) => s.setPendingVerification);
  const { toast } = useToast();

  const [cooldown, setCooldown] = useState(60);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);

  // compte à rebours du renvoi
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // re-vérifie l'état à chaque retour sur l'onglet (clic dans la boîte mail)
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== "visible" || checking) return;
      checkNow();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
    };
    // vérification automatique toutes les 30 s
    const interval = setInterval(() => {
      if (!document.hidden) checkNow(true);
    }, 30_000);
    return () => clearInterval(interval);
     
  }, []);

  const checkNow = useCallback(async (silent = false) => {
    if (checking) return;
    setChecking(true);
    try {
      const u = await fbRefreshVerification();
      if (u?.emailVerified) {
        toast({
          title: "Adresse vérifiée ✓",
          description: "Bienvenue sur AVYLISTEN ! Votre compte est maintenant actif.",
        });
      }
    } catch {
      if (!silent) {
        toast({
          title: "Vérification impossible",
          description: "Réessayez ou rouvrez l'application après avoir cliqué sur le lien reçu.",
        });
      }
    } finally {
      setChecking(false);
    }
  }, [checking, toast]);

  if (!pending) {
    navigate("auth");
    return null;
  }

  const resend = async () => {
    if (cooldown > 0 || sending) return;
    setSending(true);
    try {
      const ok = await fbSendVerification();
      if (ok) {
        setCooldown(60);
        toast({
          title: "E-mail renvoyé",
          description: `Un nouveau lien a été envoyé à ${pending.email}. Pensez à vérifier vos spams.`,
        });
      } else {
        toast({
          title: "Envoi impossible",
          description: "Patientez un instant avant de demander un nouvel e-mail.",
          variant: "destructive",
        });
      }
    } finally {
      setSending(false);
    }
  };

  const signOutAndRestart = () => {
    setPendingVerification(null);
    import("@/lib/firebase").then(({ fbSignOutUser }) => fbSignOutUser());
    useApp.getState().signOutUser();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-16 items-center gap-3 px-4 sm:px-6">
        <Button variant="ghost" size="icon" onClick={goBack} aria-label="Retour">
          <ArrowLeft className="size-5" />
        </Button>
        <div className="flex items-center gap-2.5">
          <AvyLogo size={32} animated />
          <AvyWordmark className="text-lg" />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-lg flex-1 items-center px-4 py-8 sm:px-6">
        <Card className="w-full border-border/80 shadow-lg">
          <CardContent className="p-6 text-center sm:p-10">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10">
              <MailCheck className="size-8 text-primary" />
            </div>
            <h1 className="mt-6 text-balance text-2xl font-bold">
              Vérifiez votre adresse e-mail
            </h1>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Pour activer votre compte, cliquez sur le lien que nous venons d&apos;envoyer à{" "}
              <strong className="text-foreground">{pending.email}</strong>.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <Button
                onClick={() => checkNow()}
                disabled={checking}
                className="gap-2"
              >
                {checking ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RefreshCw className="size-4" />
                )}
                J&apos;ai cliqué sur le lien — vérifier
              </Button>
              <Button
                variant="outline"
                onClick={resend}
                disabled={cooldown > 0 || sending}
                className="gap-2"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Mail className="size-4" />
                )}
                {cooldown > 0 ? (
                  <>
                    Renvoyer l&apos;e-mail ({cooldown} s) <Timer className="size-3.5 opacity-60" />
                  </>
                ) : (
                  "Renvoyer l'e-mail"
                )}
              </Button>
              <Button variant="ghost" onClick={signOutAndRestart} className="text-muted-foreground">
                Utiliser une autre adresse
              </Button>
            </div>

            <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
              L&apos;e-mail peut mettre quelques minutes à arriver. Vérifiez votre dossier
              « spam » ou « promotions ». La vérification protège votre compte et permet
              la synchronisation de votre bibliothèque.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Écran de connexion / inscription                                   */
/* ---------------------------------------------------------------- */

export function AuthView() {
  const navigate = useApp((s) => s.navigate);
  const goBack = useApp((s) => s.goBack);
  const setOnboardingOpen = useApp((s) => s.setOnboardingOpen);
  const { toast } = useToast();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [cguAccepted, setCguAccepted] = useState(false);
  const [busy, setBusy] = useState<"none" | "email" | "google" | "reset">("none");
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const handleSuccess = (u: AvyUser, isNew: boolean) => {
    const isAdmin = isAdminEmail(u.email);
    toast({
      title: isAdmin
        ? `Bienvenue, Administrateur 👑`
        : `Bienvenue, ${u.name.split(" ")[0]} !`,
      description: isAdmin
        ? "Toutes les fonctionnalités Premium sont débloquées sur ce compte."
        : isNew
          ? "Votre compte AVYLISTEN est prêt."
          : "Ravi de vous revoir.",
    });
    if (isAdmin) {
      // le compte administrateur accède directement à son espace
      navigate("admin");
    } else {
      navigate("library");
      if (isNew) setTimeout(() => setOnboardingOpen(true), 400);
    }
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Renseignez votre adresse e-mail et votre mot de passe.");
      return;
    }
    if (mode === "signup") {
      if (password.length < 6) {
        setError("Le mot de passe doit contenir au moins 6 caractères.");
        return;
      }
      if (!cguAccepted) {
        setError("Vous devez accepter les Conditions Générales d'Utilisation pour créer un compte.");
        return;
      }
    }
    setBusy("email");
    try {
      if (mode === "signup") {
        const u = await fbSignUp(name.trim() || email.split("@")[0], email.trim(), password);
        // si l'adresse n'est pas encore vérifiée, l'écran dédié prend le relais
        // (géré par le watcher fbWatchAuth -> pendingVerification)
        handleSuccess(u, true);
      } else {
        const u = await fbSignIn(email.trim(), password);
        handleSuccess(u, false);
      }
    } catch (err) {
      setError(firebaseErrorMessage(err));
    } finally {
      setBusy("none");
    }
  };

  const submitGoogle = async () => {
    setError(null);
    setBusy("google");
    try {
      const u = await fbSignInGoogle();
      handleSuccess(u, false);
    } catch (err) {
      setError(firebaseErrorMessage(err));
    } finally {
      setBusy("none");
    }
  };

  const sendReset = async () => {
    if (!email.trim()) {
      setError("Renseignez votre adresse e-mail ci-dessus, puis cliquez sur « Mot de passe oublié ».");
      return;
    }
    setBusy("reset");
    setError(null);
    setResetSent(false);
    const ok = await fbSendReset(email.trim());
    if (ok) {
      setResetSent(true);
      toast({
        title: "Lien de réinitialisation envoyé",
        description: `Vérifiez ${email.trim()} : un lien pour changer votre mot de passe vous a été envoyé.`,
      });
    } else {
      setError("Impossible d'envoyer le lien. Vérifiez l'adresse saisie et votre connexion.");
    }
    setBusy("none");
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-16 items-center gap-3 px-4 sm:px-6">
        <Button variant="ghost" size="icon" onClick={goBack} aria-label="Retour">
          <ArrowLeft className="size-5" />
        </Button>
        <div className="flex items-center gap-2.5">
          <AvyLogo size={32} animated />
          <AvyWordmark className="text-lg" />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2">
        {/* colonne marketing */}
        <div className="hidden lg:block">
          <EqualizerBars count={7} className="h-16" />
          <h1 className="mt-6 text-balance text-3xl font-bold leading-tight">
            Vos lectures vous attendent — <span className="avy-text-gradient">à l&apos;oral.</span>
          </h1>
          <p className="mt-4 max-w-md leading-relaxed text-muted-foreground">
            Un compte suffit pour retrouver votre bibliothèque, vos marque-pages et vos préférences
            vocales sur tous vos appareils.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            <li className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" /> CGU transparentes, données minimales
            </li>
            <li className="flex items-center gap-2">
              <Mail className="size-4 text-primary" /> Connexion par e-mail ou Google
            </li>
            <li className="flex items-center gap-2">
              <MailCheck className="size-4 text-primary" /> Adresse vérifiée = compte sécurisé
            </li>
          </ul>
        </div>

        {/* colonne formulaire */}
        <Card className="w-full max-w-md justify-self-center border-border/80 shadow-lg lg:justify-self-end">
          <CardContent className="p-6 sm:p-8">
            <Tabs value={mode} onValueChange={(v) => { setMode(v as "signin" | "signup"); setError(null); setResetSent(false); }}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin" className="gap-1.5">
                  <LogIn className="size-4" /> Connexion
                </TabsTrigger>
                <TabsTrigger value="signup" className="gap-1.5">
                  <UserRoundPlus className="size-4" /> Inscription
                </TabsTrigger>
              </TabsList>

              <TabsContent value="signin" className="mt-5 space-y-4">
                <form onSubmit={submitEmail} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="email-in">Adresse e-mail</Label>
                    <Input
                      id="email-in"
                      type="email"
                      autoComplete="email"
                      placeholder="vous@exemple.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="password-in">Mot de passe</Label>
                    <div className="relative">
                      <Input
                        id="password-in"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={busy !== "none"}>
                    {busy === "email" && <Loader2 className="mr-2 size-4 animate-spin" />}
                    Se connecter
                  </Button>
                </form>
                <Button
                  variant="link"
                  size="sm"
                  className="w-full text-muted-foreground"
                  onClick={sendReset}
                  disabled={busy !== "none"}
                >
                  {busy === "reset" ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                  Mot de passe oublié ?
                </Button>
                {resetSent && (
                  <Alert className="border-primary/40 bg-primary/5">
                    <MailCheck className="size-4 text-primary" />
                    <AlertDescription>
                      Si un compte existe pour cette adresse, un lien de réinitialisation vient
                      d&apos;être envoyé.
                    </AlertDescription>
                  </Alert>
                )}
              </TabsContent>

              <TabsContent value="signup" className="mt-5 space-y-4">
                <form onSubmit={submitEmail} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="name-up">Nom complet</Label>
                    <Input
                      id="name-up"
                      placeholder="Ex : Alvin Yinkou"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email-up">Adresse e-mail</Label>
                    <Input
                      id="email-up"
                      type="email"
                      autoComplete="email"
                      placeholder="vous@exemple.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="password-up">Mot de passe</Label>
                    <div className="relative">
                      <Input
                        id="password-up"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="6 caractères minimum"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                  <CguAcceptance accepted={cguAccepted} onCheckedChange={setCguAccepted} />
                  <Button type="submit" className="w-full" disabled={busy !== "none"}>
                    {busy === "email" && <Loader2 className="mr-2 size-4 animate-spin" />}
                    Créer mon compte gratuit
                  </Button>
                </form>
              </TabsContent>
            </Tabs>

            {error && (
              <Alert variant="destructive" className="mt-4">
                <AlertTriangle className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs uppercase tracking-wide text-muted-foreground">ou</span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <Button
              variant="outline"
              className="w-full gap-2"
              onClick={submitGoogle}
              disabled={busy !== "none"}
            >
              {busy === "google" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
                  />
                </svg>
              )}
              Continuer avec Google
            </Button>

            <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
              L&apos;inscription vaut acceptation des CGU. Un lien de vérification vous sera
              envoyé par e-mail : cliquez dessus pour activer votre compte.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
