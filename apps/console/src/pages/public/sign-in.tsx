import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@veristar/brand/cn";
import { Mark } from "@veristar/brand/mark";
import { KeyRound, LoaderCircle, Wallet } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, signInUrl } from "@/api/endpoints";
import { GitHubMark } from "@/components/github-mark";
import { Notice } from "@/components/notice";
import { PasskeyDialog } from "@/components/passkey-dialog";
import { BrandLink, PublicFooter } from "@/components/public-frame";
import { Button } from "@/components/ui/button";
import { WalletPicker } from "@/components/wallet-picker";
import { connectWallet, signTransaction } from "@/lib/stellar-wallet";

// failure codes of the oauth callback (contract 4.1.2)
const SIGN_IN_ERRORS: Record<string, string> = {
  state_mismatch:
    "The sign-in link expired or was opened in another browser. Start again from this page.",
  access_denied: "GitHub sign-in was canceled. Nothing was shared.",
  github_error: "GitHub refused the sign-in request. Try again in a moment.",
  rate_limited: "Too many sign-ins right now. Wait a few seconds and start again.",
  exchange_failed: "GitHub did not confirm the sign-in. Start again from this page.",
  github_unavailable: "GitHub could not be reached. Try again in a moment.",
  internal:
    "The service could not finish the sign-in. Try again. If it keeps failing, check the service status.",
};

// same rule as the control plane (contract 4.1.1): a console path, never a
// scheme-relative or backslash path that a browser would read as another host
export function safeReturnTo(v: string | null): string {
  if (!v || v.length > 512 || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\"))
    return "/";
  return v;
}

// wallet sign-in (contract 4.1.7): the wallet signs the control plane's sep-10
// challenge for its account, and the control plane checks it and starts the
// session. it returns the console path to open.
export async function walletSignIn(walletId: string, returnTo: string): Promise<string> {
  const address = await connectWallet(walletId);
  const c = await api.walletChallenge(address, returnTo);
  const signed = await signTransaction(walletId, c.transaction, {
    address,
    networkPassphrase: c.network_passphrase,
  });
  const v = await api.walletVerify(signed);
  return safeReturnTo(v.return_to);
}

export function SignInPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [picker, setPicker] = useState(false);
  const [passkey, setPasskey] = useState(false);
  // the github sign-in is a full page navigation that can take seconds
  const [leaving, setLeaving] = useState(false);
  const qc = useQueryClient();
  const code = params.get("error");
  const message = code ? (SIGN_IN_ERRORS[code] ?? SIGN_IN_ERRORS.internal) : null;
  const returnTo = safeReturnTo(params.get("return_to"));
  // set by the account page after DELETE /api/me (contract 4.1.6)
  const deleted = !message && params.get("deleted") === "1";

  return (
    // two halves: the darker left half runs the full height with the brand at
    // its top, the footer sits under the right half only
    <div className="flex min-h-dvh flex-col bg-ground text-fg lg:flex-row">
      <SignedProof />
      <div className="flex flex-1 flex-col">
        <main id="main" className="flex flex-1 animate-rise-in px-4 py-10 sm:px-8">
          <section
            aria-labelledby="sign-in-h"
            className="m-auto flex w-full max-w-90 flex-col gap-6"
          >
            <div className="flex flex-col gap-2">
              <h1 id="sign-in-h" className="text-heading text-fg">
                Sign in
              </h1>
              <p className="text-body text-fg-2">Free for every Stellar project</p>
            </div>

            {message ? (
              <Notice tone="critical" role="alert">
                {message}
              </Notice>
            ) : null}
            {deleted ? (
              <Notice tone="success">
                Your account is deleted. A new sign-in makes a new, empty account.
              </Notice>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <Button asChild size="lg" className="h-11.5 w-full" pending={leaving}>
                <a href={signInUrl(returnTo)} onClick={() => setLeaving(true)}>
                  {leaving ? <LoaderCircle aria-hidden className="animate-spin" /> : <GitHubMark />}
                  Continue with GitHub
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-11.5 w-full"
                onClick={() => setPicker(true)}
              >
                <Wallet aria-hidden className="size-4.5" />
                Continue with a Stellar wallet
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-11.5 w-full"
                onClick={() => setPasskey(true)}
              >
                <KeyRound aria-hidden className="size-4.5" />
                Continue with a passkey
              </Button>
            </div>

            <WalletPicker
              open={picker}
              onOpenChange={setPicker}
              title="Continue with a Stellar wallet"
              description="Your wallet signs a sign-in challenge for this console on the public network. It moves no funds and sends nothing to the network."
              purpose="transaction"
              onPick={async (wallet) => {
                const dest = await walletSignIn(wallet.id, returnTo);
                // the session changed; nothing cached before it applies
                qc.clear();
                setPicker(false);
                navigate(dest, { replace: true });
              }}
            />

            <PasskeyDialog
              open={passkey}
              onOpenChange={setPasskey}
              mode="sign_in"
              title="Continue with a passkey"
              description="A passkey signs you in with Face ID, Touch ID, Windows Hello or a security key. The passkey also controls a Stellar smart account. Its address is the name of your account."
              userName="Veristar account"
              challenge={() => api.passkeyChallenge(returnTo)}
              verify={async (answer) => {
                const v = await api.passkeyVerify(answer);
                qc.clear();
                setPasskey(false);
                navigate(safeReturnTo(v.return_to), { replace: true });
              }}
            />

            <p className="text-small text-fg-2">
              GitHub shares your username and id, a wallet its public address, a passkey a public
              key. Nothing else. Enrolling a project means accepting the{" "}
              <Link
                to="/terms"
                className="rounded-sm text-fg-2 underline decoration-line-strong underline-offset-3 transition-colors duration-(--vs-duration-press) hover:text-fg hover:decoration-fg focus-ring"
              >
                terms
              </Link>
              .
            </p>
          </section>
        </main>
        <PublicFooter tagline="No fees, no ads, no cookies" />
      </div>
    </div>
  );
}

// the left half: the three kinds of usage Veristar measures, each word with
// its own daily bars, the way the project's video thumbnail draws them. an
// illustration, so the bars are hidden from assistive technology
const ROWS: { word: string; label: string; tone: string; bar: string; days: number[] }[] = [
  {
    word: "Visited.",
    label: "Web",
    tone: "text-fg",
    bar: "bg-series-1",
    days: [
      45, 59, 63, 56, 45, 41, 45, 56, 68, 71, 66, 56, 52, 55, 66, 78, 81, 75, 66, 62, 66, 76, 88,
      92, 86, 78, 74, 76, 88, 100,
    ],
  },
  {
    word: "Called.",
    label: "API",
    tone: "text-fg-2",
    bar: "bg-series-3",
    days: [
      59, 66, 70, 70, 67, 61, 58, 58, 62, 69, 77, 80, 80, 77, 72, 70, 70, 74, 81, 87, 89, 89, 85,
      81, 79, 79, 84, 90, 96, 100,
    ],
  },
  {
    word: "Settled.",
    label: "On-chain",
    tone: "text-fg-3",
    bar: "bg-series-4",
    days: [
      90, 100, 96, 85, 83, 92, 98, 94, 83, 83, 92, 96, 92, 81, 83, 92, 96, 88, 79, 85, 94, 94, 85,
      79, 83, 94, 90, 81, 77, 85,
    ],
  },
];

function SignedProof() {
  return (
    <aside
      aria-label="What Veristar measures"
      className="relative flex flex-col overflow-hidden bg-sunken px-4 pt-0 pb-10 border-r border-line-subtle sm:px-14 lg:w-[54%] lg:pb-12"
    >
      <Mark
        aria-hidden
        className="pointer-events-none absolute -right-[12%] top-1/2 size-[78%] max-w-180 -translate-y-1/2 text-fg opacity-[0.035]"
      />
      <div className="relative flex h-16 items-center">
        <BrandLink />
      </div>
      <div className="relative my-auto flex flex-col gap-8 pt-10 lg:gap-10 lg:pt-0">
        <div className="flex flex-col gap-3 text-h1 sm:text-display lg:gap-4 2xl:text-grade-lg">
          {ROWS.map((r) => (
            <div
              key={r.word}
              className="grid grid-cols-[4.3em_minmax(0,1fr)_auto] items-baseline gap-x-4 lg:gap-x-5 max-sm:grid-cols-[4.3em_auto]"
            >
              <span className={cn("leading-none font-bold tracking-tighter", r.tone)}>
                {r.word}
              </span>
              <span aria-hidden className="flex h-[0.72em] items-end gap-0.5 max-sm:hidden">
                {r.days.map((d, i) => (
                  <span
                    key={`${r.label}-${i}`}
                    className={cn("min-w-0 flex-1 rounded-t-bar", r.bar)}
                    style={{ height: `${d}%` }}
                  />
                ))}
              </span>
              <span className="flex min-w-[4.75rem] items-center gap-1.5 self-center whitespace-nowrap text-small text-fg-2">
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", r.bar)} />
                {r.label}
              </span>
            </div>
          ))}
        </div>
        <p className="max-w-120 text-body text-fg-2 lg:text-section lg:leading-7">
          Web, API and on-chain usage of a Stellar project, in one report signed by Veristar and
          verifiable anywhere.
        </p>
      </div>
    </aside>
  );
}
