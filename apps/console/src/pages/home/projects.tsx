import { useQuery } from "@tanstack/react-query";
import { cn } from "@veristar/brand/cn";
import { ArrowUpRight, CircleAlert, Plus } from "lucide-react";
import { useState } from "react";
import { Link, redirect } from "react-router";
import { meQuery } from "@/api/queries";
import type { Me, MeTenant, RemovedTenant } from "@/api/schemas";
import { FilterBar } from "@/components/filter-bar";
import { Stagger, StaggerItem } from "@/components/motion";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo";
import { queryClient } from "@/query-client";

// an operator who is a member of no project starts on the operator review
// page; the project list would only offer to enroll one
export function homeRedirect(me: Me): string | null {
  return me.user.is_operator && me.tenants.length === 0 && me.removed_tenants.length === 0
    ? "/operator"
    : null;
}

export async function projectsLoader() {
  const to = homeRedirect(await queryClient.ensureQueryData(meQuery));
  if (to) throw redirect(to);
  return null;
}

// from this many projects the list gets a search field
export const SEARCH_FROM = 7;

// the projects whose name or address holds the search text, in any case
export function matchProjects(list: MeTenant[], q: string): MeTenant[] {
  const t = q.trim().toLowerCase();
  if (!t) return list;
  return list.filter((p) => p.name.toLowerCase().includes(t) || p.slug.includes(t));
}

function EnrollButton() {
  return (
    <Button asChild className="max-sm:h-(--vs-control-touch)">
      <Link to="/projects/new">
        <Plus aria-hidden />
        Enroll a project
      </Link>
    </Button>
  );
}

export function ProjectsPage() {
  const me = useQuery(meQuery);
  const [q, setQ] = useState("");
  const tenants = me.data?.tenants ?? [];
  // the demo's projects are samples; enrolling starts from the banner
  const demo = useDemo();
  const header = (
    <PageHeader
      title="My projects"
      primary={me.data && tenants.length > 0 && !demo ? <EnrollButton /> : null}
    />
  );

  // the loader has /api/me in the cache before the page renders, so this
  // only shows when it failed there
  if (me.error || !me.data)
    return (
      <section className="flex flex-col gap-8">
        {header}
        <ErrorState
          title="Your projects did not load"
          error={me.error}
          onRetry={() => me.refetch()}
        />
      </section>
    );

  const shown = matchProjects(tenants, q);
  return (
    <section className="flex flex-col gap-8">
      {header}
      <RemovedNotices removed={me.data.removed_tenants} />

      {tenants.length === 0 ? (
        <EmptyState title="No project yet" action={demo ? null : <EnrollButton />} />
      ) : (
        <div className="flex flex-col gap-4">
          {tenants.length >= SEARCH_FROM ? (
            <FilterBar
              search={q}
              onSearch={setQ}
              searchLabel="Search projects"
              placeholder="Search by name or address"
              onClearAll={() => setQ("")}
            />
          ) : null}
          {shown.length === 0 ? (
            <EmptyState
              compact
              title="No project matches"
              action={
                <Button variant="outline" size="sm" onClick={() => setQ("")}>
                  Clear the search
                </Button>
              }
            />
          ) : (
            <Stagger as="ul" className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {shown.map((t) => (
                <StaggerItem as="li" key={t.id} className="flex min-w-0">
                  <ProjectCard tenant={t} />
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </div>
      )}
    </section>
  );
}

// the one thing that waits for this project, or null when nothing does.
// `act` is true when the person must do it (amber); otherwise they wait.
export function nextStep(t: MeTenant): { text: string; act: boolean } | null {
  const owner = t.role === "owner";
  if (t.status === "rejected")
    return {
      text: owner ? "Change the answers and send them again." : "An owner can send it again.",
      act: owner,
    };
  if (!t.terms_current)
    return {
      text: owner ? "Accept the new terms." : "An owner must accept the new terms.",
      act: owner,
    };
  if (t.status === "pending") return { text: "Operators review the project.", act: false };
  if (t.status === "suspended") return { text: "New events are refused.", act: false };
  return null;
}

// a project's initial on a tint of its own, so cards tell apart at a glance
const TINTS = [
  "bg-series-1/20 text-series-1",
  "bg-series-3/20 text-series-3",
  "bg-series-4/20 text-series-4",
  "bg-series-2/20 text-series-2",
  "bg-series-5/20 text-series-5",
];
// fnv-1a with a final mix: ids made close together (same time prefix, one
// differing tail) still spread over every tint instead of landing on one
export function tintOf(id: string): string {
  let h = 0x811c9dc5;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return TINTS[(h >>> 0) % TINTS.length] as string;
}

// one project as a card, drawn from /api/me alone so it is complete on the
// first paint: who it is, its status and the person's role, what waits, and
// one link per page. the numbers live on the overview, one click away
function ProjectCard({ tenant: t }: { tenant: MeTenant }) {
  const demo = useDemo();
  // a reader has no next step to take
  const next = demo ? null : nextStep(t);
  // a project in review or rejected has no data pages yet
  const live = t.status === "active" || t.status === "suspended";
  const base = `/projects/${t.id}`;
  const links = live
    ? [
        { to: base, label: "Overview" },
        { to: `${base}/web`, label: "Web" },
        { to: `${base}/api`, label: "API" },
        { to: `${base}/onchain`, label: "On-chain" },
        { to: `${base}/scf`, label: "SCF review" },
      ]
    : [{ to: base, label: "Overview" }];

  return (
    <article
      data-tenant={t.id}
      className="group relative flex w-full min-w-0 flex-col rounded-2xl border border-line bg-raised transition-colors duration-(--vs-duration-press) ease-standard hover:border-line-strong has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-2 has-[[data-card-link]:focus-visible]:outline-accent-text"
    >
      <div className="flex items-center gap-4 px-5 py-5 max-sm:px-4">
        <span
          aria-hidden
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-xl text-section font-semibold uppercase leading-5",
            tintOf(t.id),
          )}
        >
          {t.name.slice(0, 1)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Link
            to={base}
            data-card-link=""
            className="truncate text-heading leading-7 font-semibold tracking-tight text-fg outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
            title={t.name}
          >
            {t.name}
          </Link>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-small text-fg-2">
            <StatusBadge kind="project" status={t.status} />
            <span>{t.role === "owner" ? "Owner" : "Member"}</span>
          </span>
        </span>
        <ArrowUpRight
          aria-hidden
          className="size-4.5 shrink-0 self-start text-fg-3 transition-colors duration-(--vs-duration-press) group-hover:text-fg"
        />
      </div>

      {next ? (
        <p
          className={cn(
            "mx-5 -mt-1 mb-4 flex min-w-0 items-center gap-2 text-small max-sm:mx-4",
            next.act ? "text-warning" : "text-fg-2",
          )}
        >
          {next.act ? <CircleAlert aria-hidden className="size-4 shrink-0" /> : null}
          <span className="min-w-0">{next.text}</span>
        </p>
      ) : null}

      <nav
        aria-label={`Pages of ${t.name}`}
        className="relative z-10 mt-auto flex flex-wrap gap-0.5 px-3 py-2 border-t border-line-subtle"
      >
        {links.map((l, i) => (
          <Link
            key={l.to}
            to={l.to}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-small transition-colors duration-(--vs-duration-press) hover:bg-hover hover:text-fg focus-ring max-sm:py-2.5",
              i === 0 ? "text-fg" : "text-fg-2",
            )}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </article>
  );
}

// contract 5.10: each removed project is shown once with the operator's
// reason. "once" is per browser: a dismissal is remembered locally, and a
// browser that cannot store it shows the notice again, which loses nothing.
const SEEN_KEY = "sa-console.removed-seen";

function seenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function markSeen(ids: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids]));
  } catch {
    // storage refused (private mode, blocked site data); the notice comes back next time
  }
}

export function RemovedNotices({ removed }: { removed: RemovedTenant[] }) {
  const [seen, setSeen] = useState(seenIds);
  const shown = removed.filter((r) => !seen.has(`${r.id}@${r.status_changed_at}`));
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3" aria-label="Removed projects">
      {shown.map((r) => (
        <li key={r.id}>
          <Notice
            tone="critical"
            title={`An operator removed ${r.name}`}
            actions={
              <Button
                variant="ghost"
                size="sm"
                className="max-sm:h-(--vs-control-touch)"
                onClick={() => {
                  const next = new Set(seen);
                  next.add(`${r.id}@${r.status_changed_at}`);
                  markSeen(next);
                  setSeen(next);
                }}
              >
                Dismiss
              </Button>
            }
          >
            Its sites no longer accept traffic. Its dashboards were deleted.
            {r.status_reason ? ` Reason: ${r.status_reason}` : null}
          </Notice>
        </li>
      ))}
    </ul>
  );
}
