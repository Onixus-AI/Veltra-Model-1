"use client";

import { Fragment, FormEvent, ReactNode, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { browserSupabase } from "@/lib/supabase";
import { onixusSignInUrl } from "@/lib/onixus-signin";

export default function AuthGate({ children, redirectToOnixusLogin = (url) => window.location.assign(url) }: { children: ReactNode; redirectToOnixusLogin?: (url: string) => void }) {
  const pathname = usePathname();
  const publicPage = ["/book", "/eula", "/privacy", "/docs", "/support", "/revenue/paid", "/revenue/preview", "/onixus/handoff", "/design/system"].includes(pathname);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState("");
  const [openClientLogin, setOpenClientLogin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Workspace client identity is owned by the Onixus client portal.

  useEffect(() => {
    const recoveryPending = window.location.hash.includes("type=recovery") || sessionStorage.getItem("veltra-password-recovery") === "1";
    setRecovering(recoveryPending);
    const supabase = browserSupabase();
    if (!supabase) {
      setError("Sign-in is not configured. Set the Supabase URL and public key on the web server.");
      setReady(true);
      return;
    }
    let active = true, sessionRevision = 0;
    const initialRevision = sessionRevision;
    const sessionCheckTimer = window.setTimeout(() => {
      if (active && initialRevision === sessionRevision) {
        setError("We couldn’t check your Workspace session. Continue with your Onixus account to sign in.");
        setOpenClientLogin(true);
        setReady(true);
      }
    }, 8000);
    if (!publicPage) void fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" } })
      .then(response => response.ok ? response.json() : null)
      .then(settings => { if (active) setGoogleEnabled(settings?.external?.google === true); })
      .catch(() => {});
    void supabase.auth.getSession().then(({ data, error }) => {
      window.clearTimeout(sessionCheckTimer);
      if (!active || initialRevision !== sessionRevision) return;
      setUserId(error ? "" : data.session?.user.id ?? "");
      setOpenClientLogin(!error && !data.session && !recoveryPending);
      if (error) setError("Your session could not be verified. Sign in again.");
      setReady(true);
    }).catch(() => {
      window.clearTimeout(sessionCheckTimer);
      if (!active || initialRevision !== sessionRevision) return;
      setUserId("");
      setOpenClientLogin(false);
      setError("Your session could not be verified. Sign in again.");
      setReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      window.clearTimeout(sessionCheckTimer);
      sessionRevision++;
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem("veltra-password-recovery", "1");
        setRecovering(true);
        setPassword("");
        setError("");
      }
      setUserId(session?.user.id ?? "");
      setOpenClientLogin(!session && event === "SIGNED_OUT");
      setReady(true);
    });
    return () => { active = false; window.clearTimeout(sessionCheckTimer); subscription.unsubscribe(); };
  }, [publicPage]);

  function continueWithOnixus() {
    setBusy(true); setError("");
    redirectToOnixusLogin(onixusSignInUrl(window.location.origin, window.sessionStorage));
  }

  // Workspace uses the client portal's actual sign-in screen so Google,
  // email/password, reset, and account routing all use the same identity.
  // The portal returns here through the one-time, origin-checked handoff.
  useEffect(() => {
    if (!ready || !openClientLogin || userId || publicPage || pathname === "/workspace/join" || recovering || resetMode || !browserSupabase()) return;
    continueWithOnixus();
  }, [ready, openClientLogin, userId, publicPage, pathname, recovering, resetMode]);

  async function signInWithGoogle() {
    const supabase = browserSupabase(); if (!supabase) return;
    setBusy(true); setError("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + (pathname === "/workspace/join" ? window.location.pathname + window.location.search : "/"), queryParams: { prompt: "select_account" } } });
    if (error) { setError(error.message); setBusy(false); }
  }

  async function invitationSignIn() {
    const supabase = browserSupabase(); if (process.env.NEXT_PUBLIC_CLIENT_EMAIL_SIGNIN_ENABLED !== "true") { setError("Use Continue with Google with your invited email. Email-link sign-in is not configured yet."); return; }
    if (!supabase || !email.trim()) { setError("Enter the email that received the invitation."); return; }
    setBusy(true); setError("");
    try {
      const {error} = await supabase.auth.signInWithOtp({email: email.trim(), options: {emailRedirectTo: window.location.origin + window.location.pathname + window.location.search}});
      if (error) throw error;
      setNotice("Check your email for a sign-in link, then return to accept the invitation. No password is needed.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not request sign-in link."); } finally { setBusy(false); }
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    const supabase = browserSupabase();
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      if (recovering) {
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        sessionStorage.removeItem("veltra-password-recovery");
        setRecovering(false);
        setConfirmPassword("");
      } else if (resetMode) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/" });
        if (error) throw error;
        setNotice("Reset link requested. Check your email and spam folder, then open the link to choose a new password.");
        return;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      setPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in. Please try again.");
    } finally { setBusy(false); }
  }

  if (publicPage) return <>{children}</>;
  if (!ready) return <main className="auth-page"><p role="status">Opening your workspace…</p></main>;
  if (userId && !recovering) return <Fragment key={userId}>{children}</Fragment>;
  const invitedRoute = pathname === "/workspace/join";
  const useClientPortalLogin = !invitedRoute && !recovering && !resetMode;
  const logo = "/brands/onixus-core-lockup-workspace-dark-v1.svg";
  return (
    <div className="onixus-login">
      <header className="login-header">
        <a className="login-brand" href="https://www.onixus.xyz" aria-label="Onixus home"><img src={logo} alt="Onixus" /></a>
        <nav className="login-header-actions" aria-label="Login navigation"><a href="https://www.onixus.xyz">← &nbsp;Home</a></nav>
      </header>
      <main className="login-layout">
        <section className="login-intro" aria-label="Your Onixus workspace">
          <p className="login-eyebrow">WE BUILD · WE GROW · WE AUTOMATE</p>
          <h2>Your business.<br />All connected.</h2>
          <p className="login-intro-copy">Your projects, content and services. One place to see progress and keep moving.</p>
          <div className="login-products">
            {[["Build", "Onixus Labs", "/brands/onixus-websites-icon-v1.png"], ["Grow", "Signal", "/brands/onixus-signal-icon-v2.png"], ["Automate", "Command", "/brands/onixus-tms-gold.png"]].map(([name, product, image]) => <div key={name} className="login-product"><img src={image} alt="" /><span>{name}</span><small>{product}</small></div>)}
          </div>
        </section>
        <div className="login-form-column">
          <form className="auth-card login-card" onSubmit={signIn}>
            <h1 id="login-title">{recovering ? "Choose a new password." : resetMode ? "Reset your password." : invitedRoute ? "Accept your invitation." : "Sign in to Onixus Workspace"}</h1>
            <p>{recovering ? "Enter and confirm your new Onixus Workspace password." : resetMode ? "We’ll email you a link to reset your Onixus Workspace password." : invitedRoute ? "Sign in with the email address that received your Workspace invitation." : "Use the same Onixus client login. After sign-in, we’ll return you to Workspace."}</p>
            {useClientPortalLogin && <button type="button" className="auth-primary login-submit" disabled={busy} onClick={continueWithOnixus}>{busy ? "Opening Onixus sign-in…" : "Continue with Onixus"}</button>}
            {!recovering && !resetMode && !useClientPortalLogin && googleEnabled && <button type="button" className="workspace-google" disabled={busy} onClick={() => void signInWithGoogle()}><span className="workspace-google-mark" aria-hidden="true">G</span>Continue with Google</button>}
            {!recovering && !resetMode && !useClientPortalLogin && googleEnabled && <div className="workspace-login-divider" aria-hidden="true"><span />OR<span /></div>}
            {!recovering && !useClientPortalLogin && <label htmlFor="login-email">Email</label>}
            {!recovering && !useClientPortalLogin && <input id="login-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />}
            {(!resetMode || recovering) && !useClientPortalLogin && <>
              <label htmlFor="login-password">{recovering ? "New password" : "Password"}</label>
              <div className="workspace-password-field">
                <input id="login-password" type={showPassword ? "text" : "password"} minLength={recovering ? 8 : undefined} autoComplete={recovering ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} required />
                <button type="button" className="workspace-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
              {recovering && <>
                <label htmlFor="confirm-password">Confirm new password</label>
                <input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </>}
            </>}
            {!useClientPortalLogin && <button type="submit" className="auth-primary login-submit" disabled={busy || !browserSupabase()}>{busy ? "Please wait…" : recovering ? "Save new password" : resetMode ? "Send reset link" : "Sign in"}</button>}
            {pathname === "/workspace/join" && process.env.NEXT_PUBLIC_CLIENT_EMAIL_SIGNIN_ENABLED === "true" && !recovering && !resetMode && <button type="button" disabled={busy} onClick={() => void invitationSignIn()}>Email me a sign-in link</button>}
            {pathname === "/workspace/join" && !recovering && !resetMode && process.env.NEXT_PUBLIC_CLIENT_EMAIL_SIGNIN_ENABLED !== "true" && <p>{googleEnabled ? "Use Continue with Google with the email your agency invited. You do not need an existing Workspace password." : "Client sign-in is not configured yet. Ask your agency to enable a verified sign-in provider."}</p>}
            {!recovering && !resetMode && <div className="workspace-login-links">{useClientPortalLogin ? <span /> : <button type="button" className="workspace-reset" disabled={busy} onClick={() => { setResetMode(true); setError(""); setNotice(""); setPassword(""); }}>Reset password</button>}<a href="https://www.onixus.xyz/portal">New client? Start here</a></div>}
            {resetMode && <button type="button" className="workspace-reset" disabled={busy} onClick={() => { setResetMode(false); setError(""); setNotice(""); setPassword(""); }}>Back to sign in</button>}
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
          </form>
          <p className="login-switch">Part of the Onixus team? <a href="https://www.onixus.xyz/team/login">Sign in here</a></p>
          <nav className="auth-legal login-footer-links" aria-label="Legal and help"><Link href="/eula">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/docs">Docs</Link><Link href="/support">Support</Link></nav>
        </div>
      </main>
      <footer className="login-footer"><span>© {new Date().getFullYear()} Onixus Inc.</span><a href="https://www.onixus.xyz/team/login">Team Login</a></footer>
    </div>
  );
}
