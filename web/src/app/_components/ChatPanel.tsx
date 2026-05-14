"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";

// ── Types ──────────────────────────────────────────────────────────────────────

export type ParsedRoute = {
  name: string;
  type: "subway" | "lrt" | "streetcar" | "bus";
  color: string;
  stops: { name: string; coords: [number, number] }[];
  prScore?: number; // /40
};

export type ToolCallEvent = {
  tool: "search_stops_near_point" | "snap_to_nearest_stop" | "check_transfer_at_location";
  agent: string;
  call_id: string;
  input: { lon: number; lat: number; radius_m?: number };
  result: unknown; // null = pending, array/object = completed
};

type AgentState = {
  agent: string;
  role: string;
  color: string;
  text: string;
  done: boolean;
  quote?: string;
  route?: ParsedRoute;
};

type ProposedRoute = { label: string; route: ParsedRoute };

type Session = {
  id: string;
  timestamp: Date;
  neighbourhoods: string[];
  stations: string[];
  agentStates: Record<string, AgentState>;
  statusMessages: string[];
  proposedRoutes: ProposedRoute[];
  finalRoute?: ParsedRoute;
};

type CouncilDecision = {
  member: string;
  role?: string;
  decision: string;
};

type CouncilQaResponse = {
  answer: string;
  decisionMakers: string[];
};

// ── Agent column order ─────────────────────────────────────────────────────────

const AGENT_ORDER = ["Alex Chen", "Jordan Park", "Margaret Thompson", "Devon Walsh", "Alex & Jordan"];

function orderedTopAgents(agentStates: Record<string, AgentState>): string[] {
  const preferred = AGENT_ORDER.filter((a) => agentStates[a]);
  const extras = Object.keys(agentStates).filter((a) => a !== "Planning Commission" && !AGENT_ORDER.includes(a));
  return [...preferred, ...extras];
}

// ── Helpers ────────────────────────────────────────────────────────────────────

// Vibrant, transit-map-inspired palette; cycles if more routes than entries
const ROUTE_PALETTE = [
  "#2563eb", // blue
  "#16a34a", // green
  "#dc2626", // red
  "#d97706", // amber
  "#7c3aed", // violet
  "#0891b2", // cyan
  "#db2777", // pink
  "#65a30d", // lime
];

function routeColor(index: number): string {
  return ROUTE_PALETTE[index % ROUTE_PALETTE.length]!;
}

function sanitizeRouteJson(raw: string): string {
  return raw
    .trim()
    .replace(/^[^{]*({[\s\S]*})[^}]*$/m, "$1")
    .replace(/,\s*([}\]])/g, "$1");
}

function extractRoute(text: string): ParsedRoute | null {
  const block = /```route\s*([\s\S]*?)```/i.exec(text)?.[1];
  const loose = /\{[\s\S]*"stops"[\s\S]*\}/i.exec(text)?.[0];
  const candidate = block ?? loose;
  if (!candidate) return null;
  try {
    return JSON.parse(sanitizeRouteJson(candidate)) as ParsedRoute;
  } catch {
    return null;
  }
}

function stripBlocks(text: string): string {
  return text.replace(/```(?:route|quote)\s*[\s\S]*?```/g, "").trim();
}

function oneLineSummary(text: string, fallback: string): string {
  const cleaned = stripBlocks(text)
    .replace(/\|/g, " ")
    .replace(/[*_`#~>-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[-*]\s*/g, "")
    .trim();
  if (!cleaned) return fallback;
  const firstSentence = cleaned.match(/.+?[.!?](?:\s|$)/)?.[0]?.trim() ?? cleaned;
  return firstSentence.length > 190 ? `${firstSentence.slice(0, 187)}...` : firstSentence;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function deriveDecisionTimeline(agentStates: Record<string, AgentState>, finalRoute: ParsedRoute): CouncilDecision[] {
  const decisions: CouncilDecision[] = [];

  const alex = agentStates["Alex Chen"];
  if (alex) {
    decisions.push({
      member: alex.agent,
      role: alex.role,
      decision: oneLineSummary(alex.text, "Proposed the initial corridor and station list."),
    });
  }

  const jordan = agentStates["Jordan Park"];
  if (jordan) {
    decisions.push({
      member: jordan.agent,
      role: jordan.role,
      decision: oneLineSummary(jordan.text, "Revised the corridor to reduce cost risk and improve spacing."),
    });
  }

  const nimby = agentStates["Margaret Thompson"];
  if (nimby) {
    decisions.push({
      member: nimby.agent,
      role: nimby.role,
      decision: oneLineSummary(nimby.text, "Raised resident disruption concerns and mitigation requests."),
    });
  }

  const pr = agentStates["Devon Walsh"];
  if (pr) {
    decisions.push({
      member: pr.agent,
      role: pr.role,
      decision: oneLineSummary(pr.text, "Assessed PR risk and highlighted the highest-impact change."),
    });
  }

  const rebuttal = agentStates["Alex & Jordan"];
  if (rebuttal) {
    decisions.push({
      member: rebuttal.agent,
      role: rebuttal.role,
      decision: oneLineSummary(rebuttal.text, "Issued compromise adjustments for contested stops."),
    });
  }

  const commission = agentStates["Planning Commission"];
  decisions.push({
    member: commission?.agent ?? "Planning Commission",
    role: commission?.role ?? "Final Decision",
    decision: commission
      ? oneLineSummary(commission.text, `Approved final route ${finalRoute.name}.`)
      : `Approved final route ${finalRoute.name}.`,
  });

  return decisions;
}

function buildAgentNotes(agentStates: Record<string, AgentState>) {
  const members = [...orderedTopAgents(agentStates), "Planning Commission"];
  return members
    .map((name) => agentStates[name])
    .filter((s): s is AgentState => Boolean(s))
    .map((s) => ({
      member: s.agent,
      role: s.role,
      note: stripBlocks(s.text).slice(0, 1200),
    }))
    .filter((n) => n.note.length > 0);
}

function fmtTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function routeLengthKm(stops: { coords: [number, number] }[]): number {
  if (stops.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    total += haversineKm(stops[i - 1]!.coords, stops[i]!.coords);
  }
  return total;
}

// ── Full-report blob ──────────────────────────────────────────────────────────

function openFullReport(
  agentStates: Record<string, AgentState>,
  finalRoute: ParsedRoute | null,
  neighbourhoods: string[],
  stations: string[],
  timestamp: Date,
) {
  const allAgents = [
    ...orderedTopAgents(agentStates),
    ...(agentStates["Planning Commission"] ? ["Planning Commission"] : []),
  ];

  const decisions = finalRoute ? deriveDecisionTimeline(agentStates, finalRoute) : [];

  const challengeContext = [
    neighbourhoods.length > 0 ? `Priority neighbourhoods reviewed: ${neighbourhoods.join(", ")}.` : "",
    stations.length > 0 ? `Anchor stations considered: ${stations.join(", ")}.` : "",
    finalRoute
      ? `The council had to balance feasibility, coverage, and public acceptance while designing ${finalRoute.name}.`
      : "The council had to balance feasibility, coverage, and public acceptance while refining route alternatives.",
  ].filter(Boolean).join(" ");

  const solutionBullets = decisions.length > 0
    ? decisions.slice(0, 5).map((d) => `${d.member}: ${d.decision}`)
    : [
      "Council members reviewed route feasibility, demand, and implementation constraints.",
      "The planning commission consolidated trade-offs into a final recommendation.",
    ];

  const benefitBullets = [
    finalRoute
      ? `A finalized ${finalRoute.type.toUpperCase()} proposal with ${finalRoute.stops.length} recommended stations.`
      : "A structured council record with documented trade-offs and planning rationale.",
    `${allAgents.length} planning perspectives were captured in one deliberation cycle.`,
    neighbourhoods.length > 0
      ? `Context alignment with ${neighbourhoods.length} selected neighbourhood${neighbourhoods.length === 1 ? "" : "s"}.`
      : "Route planning remained flexible for future area targeting.",
  ];
  const routeLenKm = finalRoute ? routeLengthKm(finalRoute.stops) : 0;
  const avgSpacingKm = finalRoute && finalRoute.stops.length > 1
    ? routeLenKm / (finalRoute.stops.length - 1)
    : 0;
  const avgTripKm = routeLenKm > 0 ? routeLenKm * 0.55 : 0;
  const kgSavedPerPkm = 0.09;
  const annualTonsPer10kRiders = avgTripKm > 0
    ? Math.round((10_000 * avgTripKm * 365 * kgSavedPerPkm) / 1000)
    : 0;
  const sustainabilityBullets = finalRoute
    ? [
      `Route length is ~${routeLenKm.toFixed(1)} km with average station spacing ~${Math.round(avgSpacingKm * 1000)} m, concentrating demand on a single spine instead of parallel car trips.`,
      `Estimated CO2 savings per 10k daily riders: ~${annualTonsPer10kRiders} t/yr (avg trip ~${avgTripKm.toFixed(1)} km, savings ~0.09 kg CO2 per passenger-km vs car).`,
      "Fewer stop-and-go vehicle kilometers along the corridor reduces local NOx/PM exposure near stations.",
    ]
    : [
      "Future route scenarios can be compared on carbon and air quality impact.",
      "Shifting trips to high-capacity transit reduces per-capita emissions.",
    ];

  const agentHTML = allAgents.map((name) => {
    const s = agentStates[name]!;
    const rawText = stripBlocks(s.text);
    return `
      <section style="margin-bottom:1.2rem;padding:0;">
        <div style="margin-bottom:.4rem;">
          <strong>${escapeHtml(s.agent)}</strong>
          <span style="margin-left:.35rem;">${escapeHtml(s.role)}</span>
        </div>
        <div class="md-body" data-md="${encodeURIComponent(rawText)}" style="line-height:1.7;margin:0;"></div>
        ${s.quote ? `<p style="margin:.65rem 0 0;font-style:italic;">"${escapeHtml(s.quote)}"</p>` : ""}
      </section>`;
  }).join("\n");

  const stopsList = finalRoute
    ? finalRoute.stops.map((s, i) =>
      `<li style="padding:.2rem 0;">${i + 1}. ${escapeHtml(s.name)} <span>(${s.coords[1].toFixed(4)}, ${s.coords[0].toFixed(4)})</span></li>`
    ).join("")
    : "";

  const neighbourhoodChips = neighbourhoods.map((n) => `<span class="chip">${escapeHtml(n)}</span>`).join("");
  const stationChips = stations.map((s) => `<span class="chip">${escapeHtml(s)}</span>`).join("");
  const solutionItems = solutionBullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const benefitItems = benefitBullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const sustainabilityItems = sustainabilityBullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(finalRoute?.name ?? "Transit Council")} — Final Council Report</title>
<style>
  :root { --body-size: 1.1rem; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    font-family: serif;
    -webkit-font-smoothing: antialiased;
  }
  .wrap {
    max-width: 1180px;
    margin: 0 auto;
    padding: 3rem 1.25rem;
    display: grid;
    grid-template-columns: 1fr;
    gap: 2.5rem;
  }
  .toc {
    display: none;
  }
  .toc nav {
    position: sticky;
    top: 2rem;
    display: flex;
    flex-direction: column;
    gap: .8rem;
  }
  .toc button {
    border: 0;
    padding: .15rem 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    font-family: serif;
    font-size: 1.35rem;
    transition: opacity .2s ease;
    opacity: .6;
  }
  .toc button.active,
  .toc button:hover {
    opacity: 1;
  }
  .main { max-width: 780px; }
  section {
    scroll-margin-top: 88px;
    margin-bottom: 3.3rem;
  }
  h1 {
    font-size: clamp(2rem, 3.4vw, 2.9rem);
    margin: 0 0 .5rem;
    letter-spacing: -.02em;
  }
  h2 {
    font-size: clamp(1.75rem, 3vw, 2.45rem);
    margin: 0 0 .95rem;
    letter-spacing: -.02em;
  }
  p.meta {
    margin: 0 0 1rem;
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  p.lead {
    margin: 0 0 1rem;
    font-size: var(--body-size);
    line-height: 1.78;
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
    margin: 1rem 0 1.35rem;
  }
  .chip {
    border-radius: 999px;
    padding: .3rem .7rem;
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  .points {
    margin: 1rem 0 1.35rem;
    padding-left: 1.2rem;
    list-style: disc;
    display: block;
  }
  .points li {
    display: list-item;
    margin-bottom: .55rem;
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
    line-height: 1.55;
  }
  .route-card {
    padding: .9rem 1rem;
    margin: 1rem 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .65rem;
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  .agent-grid {
    margin-top: 1.1rem;
    display: grid;
    gap: .9rem;
  }
  .stops {
    margin: .8rem 0 0;
    padding-left: 0;
    list-style: none;
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  .agent-grid strong,
  .agent-grid span,
  .md-body,
  .md-body p,
  .md-body li,
  .md-body td,
  .md-body th {
    font-size: var(--body-size);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  .md-body p { margin: .4rem 0; }
  .md-body ul, .md-body ol { margin: .4rem 0; padding-left: 1.2rem; }
  .md-body strong { font-weight: 700; }
  .md-body table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin: .6rem 0;
  }
  .md-body th,
  .md-body td {
    text-align: left;
    padding: .25rem .35rem;
    vertical-align: top;
    word-break: break-word;
  }
  @media (min-width: 980px) {
    .wrap {
      grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
      gap: 4rem;
      padding-top: 4rem;
    }
    .toc {
      display: block;
    }
  }
  @media print {
    .wrap { display: block; }
    .toc { display: none; }
    section { break-inside: avoid; }
  }
</style>
<script src="https://cdn.jsdelivr.net/npm/marked@9/marked.min.js"><\/script>
<script>
  window.addEventListener('DOMContentLoaded', function() {
    document.querySelectorAll('.md-body[data-md]').forEach(function(el) {
      el.innerHTML = marked.parse(decodeURIComponent(el.getAttribute('data-md') || ''), { gfm: true, breaks: true });
    });

    const sections = ['the-challenge', 'the-solution', 'the-benefits', 'the-sustainability'];
    const links = sections.reduce(function(acc, id) {
      const el = document.getElementById('toc-' + id);
      if (el) acc[id] = el;
      return acc;
    }, {});

    function setActive(id) {
      Object.keys(links).forEach(function(key) {
        if (key === id) links[key].classList.add('active');
        else links[key].classList.remove('active');
      });
    }

    const observer = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) setActive(entry.target.id);
      });
    }, { rootMargin: '-20% 0% -70% 0%', threshold: 0 });

    sections.forEach(function(id) {
      const sec = document.getElementById(id);
      if (sec) observer.observe(sec);
      const btn = links[id];
      if (btn) {
        btn.addEventListener('click', function() {
          const node = document.getElementById(id);
          if (!node) return;
          window.scrollTo({ top: node.offsetTop - 80, behavior: 'smooth' });
        });
      }
    });

    setActive('the-challenge');
  });
<\/script>
</head>
<body>
  <div class="wrap">
    <aside class="toc">
      <nav>
        <button id="toc-the-challenge" type="button">The Challenge</button>
        <button id="toc-the-solution" type="button">The Solution</button>
        <button id="toc-the-benefits" type="button">The Benefits</button>
        <button id="toc-the-sustainability" type="button">Sustainability Impact</button>
      </nav>
    </aside>

    <main class="main">
      <section id="the-challenge">
        <h1>${escapeHtml(finalRoute?.name ?? "Transit Council Final Report")}</h1>
        <p class="meta">Generated ${escapeHtml(timestamp.toLocaleString())}</p>
        <h2>The Challenge</h2>
        <p class="lead">${escapeHtml(challengeContext || "The council needed to identify a route that balanced technical feasibility, resident impact, and long-term network value.")}</p>
        ${(neighbourhoods.length > 0 || stations.length > 0) ? `<div class="chips">${neighbourhoodChips}${stationChips}</div>` : ""}
      </section>

      <section id="the-solution">
        <h2>The Solution</h2>
        <p class="lead">The council produced a structured recommendation by combining specialist critiques and final commission arbitration.</p>
        <ul class="points">${solutionItems}</ul>
        ${finalRoute ? `<div class="route-card">
          <strong>${escapeHtml(finalRoute.name)}</strong>
          <span style="text-transform:uppercase;letter-spacing:.08em;">${escapeHtml(finalRoute.type)}</span>
          <span style="margin-left:auto;">${finalRoute.stops.length} stations</span>
        </div>
        <ul class="stops">${stopsList}</ul>` : ""}
        <div class="agent-grid">${agentHTML}</div>
      </section>

      <section id="the-benefits">
        <h2>The Benefits</h2>
        <p class="lead">This final report captures what was decided, why it was chosen, and how each council voice influenced the recommendation.</p>
        <ul class="points">${benefitItems}</ul>
      </section>

      <section id="the-sustainability">
        <h2>Sustainability Impact</h2>
        <p class="lead">The proposed corridor prioritizes lower-emission mobility and cleaner air outcomes.</p>
        <ul class="points">${sustainabilityItems}</ul>
      </section>
    </main>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html" });
  window.open(URL.createObjectURL(blob), "_blank");
}

// ── Shared styles ─────────────────────────────────────────────────────────────

const PANEL_STYLE: React.CSSProperties = {
  border: "1px solid rgba(190,183,180,0.35)",
  background: "rgba(255,255,255,0.48)",
  backdropFilter: "blur(24px)",
  WebkitBackdropFilter: "blur(24px)",
};

const CARD_STYLE: React.CSSProperties = {
  background: "rgba(255,255,255,0.93)",
  border: "1px solid rgba(255,255,255,0.65)",
  boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
};

const MD: Components = {
  p: ({ children }) => <p className="mb-0.5 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-stone-700">{children}</strong>,
  li: ({ children }) => <li className="ml-3 list-disc">{children}</li>,
  ul: ({ children }) => <ul className="mb-0.5">{children}</ul>,
  h1: ({ children }) => <p className="font-semibold text-stone-700">{children}</p>,
  h2: ({ children }) => <p className="font-semibold text-stone-600">{children}</p>,
  h3: ({ children }) => <p className="font-medium text-stone-600">{children}</p>,
};

// ── Single agent card ─────────────────────────────────────────────────────────

function AgentCard({ state, isActive }: { state: AgentState; isActive: boolean }) {
  const contentRef = useRef<HTMLDivElement>(null);

  // Scroll card content to bottom as text streams in
  useEffect(() => {
    if (isActive && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [state.text, isActive]);

  return (
    <div className="flex flex-col min-w-0">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isActive ? "animate-pulse" : ""}`} style={{ background: state.color }} />
        <span className="text-[11px] font-semibold text-stone-700 truncate">{state.agent}</span>
      </div>
      <div
        ref={contentRef}
        className="flex-1 rounded-xl rounded-tl-none px-3 py-2 text-[13px] leading-snug text-stone-600 whitespace-pre-wrap overflow-y-auto"
        style={{ ...CARD_STYLE, borderLeft: `2px solid ${state.color}50`, minHeight: "60px", maxHeight: "180px" }}
      >
        {state.text
          ? <ReactMarkdown components={MD}>{stripBlocks(state.text)}</ReactMarkdown>
          : <span className="text-stone-300 italic">{isActive ? "thinking…" : "waiting"}</span>
        }
        {isActive && !state.done && (
          <span className="ml-0.5 inline-block h-3 w-0.5 animate-pulse bg-stone-400 align-middle" />
        )}
      </div>
      {state.quote && (
        <div className="mt-1 rounded-lg px-2.5 py-1 text-[11px] italic leading-snug"
          style={{ background: `${state.color}12`, color: state.color, borderLeft: `2px solid ${state.color}55` }}>
          "{state.quote}"
        </div>
      )}
      {state.done && state.route && (
        <div className="mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]" style={CARD_STYLE}>
          <span className="h-1.5 w-3 rounded-full shrink-0" style={{ background: state.route.color }} />
          <span className="font-medium text-stone-700 truncate">{state.route.name}</span>
          <span className="ml-auto text-stone-400 shrink-0">{state.route.stops.length}s</span>
        </div>
      )}
    </div>
  );
}

// ── History session detail ────────────────────────────────────────────────────

function SessionDetail({ session }: { session: Session }) {
  const topAgents = orderedTopAgents(session.agentStates);
  const commission = session.agentStates["Planning Commission"];

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {session.statusMessages.length > 0 && (
        <div className="px-4 pt-3 pb-1">
          {session.statusMessages.slice(0, 2).map((s, i) => (
            <p key={i} className="text-center text-[11px] text-stone-400 italic">{s}</p>
          ))}
        </div>
      )}
      {topAgents.length > 0 && (
        <div className="grid gap-2.5 px-4 pt-2" style={{ gridTemplateColumns: `repeat(${Math.min(topAgents.length, 3)}, 1fr)` }}>
          {topAgents.map((name) => (
            <AgentCard key={name} state={session.agentStates[name]!} isActive={false} />
          ))}
        </div>
      )}
      {commission && (
        <div className="px-4 pt-2.5">
          <div className="flex items-center gap-1.5 mb-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: commission.color }} />
            <span className="text-[11px] font-semibold text-stone-700">{commission.agent}</span>
            <span className="text-[10px] text-stone-400 ml-1">{commission.role}</span>
          </div>
          <div
            className="rounded-xl rounded-tl-none px-3 py-2 text-[13px] leading-snug text-stone-600 whitespace-pre-wrap overflow-y-auto mb-2.5"
            style={{ ...CARD_STYLE, borderLeft: `2px solid ${commission.color}50`, maxHeight: "100px" }}
          >
            {commission.text
              ? <ReactMarkdown components={MD}>{stripBlocks(commission.text)}</ReactMarkdown>
              : <span className="text-stone-300 italic">—</span>}
          </div>
        </div>
      )}
      {session.finalRoute && (
        <FinalRecommendationCard
          route={session.finalRoute}
          commissionQuote={commission?.quote}
          agentStates={session.agentStates}
          neighbourhoods={session.neighbourhoods}
          stations={session.stations}
          timestamp={session.timestamp}
        />
      )}
    </div>
  );
}

// ── Final recommendation card ─────────────────────────────────────────────────

function FinalRecommendationCard({
  route,
  commissionQuote,
  agentStates,
  neighbourhoods,
  stations,
  timestamp,
}: {
  route: ParsedRoute;
  commissionQuote?: string;
  agentStates: Record<string, AgentState>;
  neighbourhoods: string[];
  stations: string[];
  timestamp: Date;
}) {
  const [question, setQuestion] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaResponse, setQaResponse] = useState<CouncilQaResponse | null>(null);
  const decisions = deriveDecisionTimeline(agentStates, route);

  async function askCouncilQuestion() {
    const q = question.trim();
    if (!q || qaLoading) return;

    setQaLoading(true);
    setQaError(null);

    try {
      const resp = await fetch("/api/council/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          route,
          decisions,
          agentNotes: buildAgentNotes(agentStates),
        }),
      });

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as CouncilQaResponse;
      setQaResponse(json);
    } catch (err) {
      setQaError(`Unable to get council answer right now (${String(err)}).`);
    } finally {
      setQaLoading(false);
    }
  }

  return (
    <div className="mx-4 mb-4 rounded-xl overflow-hidden"
      style={{ border: "1.5px solid #1c1917", background: "rgba(255,255,255,0.97)", boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
      <div className="px-4 pt-3 pb-2.5">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-400">Final Recommendation</p>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="h-2.5 w-5 rounded-full shrink-0" style={{ background: route.color }} />
          <span className="text-[14px] font-bold text-stone-800">{route.name}</span>
          <span className="ml-auto text-[11px] capitalize text-stone-400">{route.type} · {route.stops.length} stations</span>
        </div>
        {commissionQuote && (
          <p className="text-[12px] text-stone-600 leading-snug italic mb-2">"{commissionQuote}"</p>
        )}
        <div className="flex items-center justify-between pt-1.5 border-t border-stone-100">
          <p className="text-[11px] text-stone-400">✓ Added to map</p>
          <button
            onClick={() => openFullReport(agentStates, route, neighbourhoods, stations, timestamp)}
            className="flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800 transition-colors"
          >
            Full report
            <svg viewBox="0 0 10 10" fill="none" className="h-2.5 w-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 8L8 2M4.5 2H8v3.5" />
            </svg>
          </button>
        </div>

        <div className="mt-3 border-t border-stone-100 pt-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Who Decided What</p>
          <div className="space-y-1.5">
            {decisions.map((d) => (
              <div key={`${d.member}-${d.decision}`} className="rounded-lg px-2.5 py-1.5 text-[11px]" style={CARD_STYLE}>
                <p className="font-semibold text-stone-700">{d.member}</p>
                <p className="text-stone-500 leading-snug">{d.decision}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-3 border-t border-stone-100 pt-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Ask Council About This Route</p>
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void askCouncilQuestion();
                }
              }}
              placeholder="Why was this station chosen instead of another one?"
              className="flex-1 rounded-lg border border-stone-200 px-2.5 py-2 text-[12px] text-stone-700 outline-none focus:border-stone-400"
              disabled={qaLoading}
            />
            <button
              onClick={() => { void askCouncilQuestion(); }}
              disabled={qaLoading || question.trim().length === 0}
              className="rounded-lg px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-50"
              style={{ background: "#1f2937" }}
            >
              {qaLoading ? "Asking…" : "Ask"}
            </button>
          </div>

          {qaError && <p className="mt-1.5 text-[11px] text-red-600">{qaError}</p>}

          {qaResponse && (
            <div className="mt-2 rounded-lg px-2.5 py-2 text-[12px]" style={{ ...CARD_STYLE, borderLeft: "2px solid #11182755" }}>
              <p className="text-stone-700 leading-snug">{qaResponse.answer}</p>
              {qaResponse.decisionMakers.length > 0 && (
                <p className="mt-1 text-[11px] text-stone-500">
                  Decision maker{qaResponse.decisionMakers.length > 1 ? "s" : ""}: {qaResponse.decisionMakers.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function ChatPanel({
  open,
  onClose,
  startNew,
  neighbourhoodNames,
  stationNames,
  existingLineStops,
  onAddRoute,
  onRoutePreview,
  onToolCall,
  routePanelOpen,
  onStreamingChange,
}: {
  open: boolean;
  onClose: () => void;
  startNew: number;
  neighbourhoodNames: string[];
  stationNames: string[];
  existingLineStops: { name: string; coords: [number, number]; route: string }[];
  onAddRoute: (route: ParsedRoute) => void;
  onRoutePreview?: (routes: ParsedRoute[] | null) => void;
  onToolCall?: (evt: ToolCallEvent) => void;
  routePanelOpen?: boolean;
  onStreamingChange?: (streaming: boolean) => void;
}) {
  const [agentStates, setAgentStates] = useState<Record<string, AgentState>>({});
  const [statusMessages, setStatusMessages] = useState<string[]>([]);
  const [proposedRoutes, setProposedRoutes] = useState<ProposedRoute[]>([]);
  const [finalRoute, setFinalRoute] = useState<ParsedRoute | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [sessions, setSessions] = useState<Session[]>(() => {
    try {
      const raw = localStorage.getItem("council-sessions");
      if (!raw) return [];
      const parsed = JSON.parse(raw) as (Omit<Session, "timestamp"> & { timestamp: string })[];
      return parsed.map((s) => ({ ...s, timestamp: new Date(s.timestamp) }));
    } catch { return []; }
  });
  const [view, setView] = useState<"live" | "history" | { sessionId: string }>("live");

  const [panelSize, setPanelSize] = useState({ width: 620, height: 780 });
  const [panelPosition, setPanelPosition] = useState<{ left: number; top: number } | null>(null);

  const hasStarted = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const agentStatesRef = useRef<Record<string, AgentState>>({});
  const statusRef = useRef<string[]>([]);
  const proposedRoutesRef = useRef<ProposedRoute[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sessionTimestamp = useRef<Date>(new Date());

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = panelSize.width;
    const startH = panelSize.height;
    const onMove = (ev: MouseEvent) => {
      const newW = Math.max(400, Math.min(900, startW + (ev.clientX - startX)));
      const newH = Math.max(320, Math.min(window.innerHeight - 80, startH + (ev.clientY - startY)));
      setPanelSize({ width: newW, height: newH });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = rect.left;
    const startTop = rect.top;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const maxLeft = Math.max(8, window.innerWidth - panelSize.width - 8);
      const maxTop = Math.max(8, window.innerHeight - panelSize.height - 8);
      const nextLeft = Math.max(8, Math.min(maxLeft, startLeft + dx));
      const nextTop = Math.max(8, Math.min(maxTop, startTop + dy));
      setPanelPosition({ left: nextLeft, top: nextTop });
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => { agentStatesRef.current = agentStates; }, [agentStates]);

  useEffect(() => {
    try { localStorage.setItem("council-sessions", JSON.stringify(sessions)); } catch { /* quota exceeded */ }
  }, [sessions]);

  // Scroll outer container to bottom only if user is already near the bottom
  useEffect(() => {
    requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (nearBottom) el.scrollTop = el.scrollHeight;
    });
  }, [agentStates, statusMessages, finalRoute]);

  useEffect(() => {
    if (!open) return;
    if (!startNew) return; // 0 = not triggered yet
    // Always start a fresh session for each new startNew token
    hasStarted.current = true;
    sessionTimestamp.current = new Date();
    setView("live");
    void startCouncil();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startNew]);

  useEffect(() => {
    if (!open) {
      hasStarted.current = false;
      setAgentStates({});
      agentStatesRef.current = {};
      setStatusMessages([]);
      statusRef.current = [];
      setProposedRoutes([]);
      proposedRoutesRef.current = [];
      setFinalRoute(null);
      setStreaming(false);
      onRoutePreview?.(null);
    }
  }, [open, onRoutePreview]);

  useEffect(() => {
    onStreamingChange?.(open && streaming);
  }, [open, streaming, onStreamingChange]);

  function upsertProposedRoute(label: string, updatedRoute: ParsedRoute, forceColor?: string) {
    const existing = proposedRoutesRef.current.findIndex((r) => r.label === label);
    if (existing >= 0) {
      const color = forceColor ?? proposedRoutesRef.current[existing]!.route.color;
      proposedRoutesRef.current = proposedRoutesRef.current.map((r, i) =>
        i === existing ? { label, route: { ...updatedRoute, color } } : r,
      );
    } else {
      const color = forceColor ?? routeColor(proposedRoutesRef.current.length);
      proposedRoutesRef.current = [...proposedRoutesRef.current, { label, route: { ...updatedRoute, color } }];
    }
    setProposedRoutes([...proposedRoutesRef.current]);
    onRoutePreview?.(proposedRoutesRef.current.map((p) => p.route));
  }

  async function startCouncil() {
    setStreaming(true);
    setAgentStates({});
    setStatusMessages([]);
    setProposedRoutes([]);
    setFinalRoute(null);
    agentStatesRef.current = {};
    statusRef.current = [];
    proposedRoutesRef.current = [];

    try {
      const resp = await fetch("/api/council", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          neighbourhoods: neighbourhoodNames,
          stations: stationNames,
          line_type: null,
          context: null,
          existing_lines: existingLineStops,
        }),
      });

      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });

        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          try {
            const evt = JSON.parse(payload) as Record<string, unknown>;
            const evtAgent = evt.agent as string | undefined;

            if (evt.type === "status") {
              statusRef.current = [...statusRef.current, evt.text as string];
              setStatusMessages([...statusRef.current]);

            } else if (evt.type === "agent_start" && evtAgent) {
              const newState: AgentState = {
                agent: evtAgent,
                role: evt.role as string,
                color: evt.color as string,
                text: "",
                done: false,
              };
              agentStatesRef.current = { ...agentStatesRef.current, [evtAgent]: newState };
              setAgentStates({ ...agentStatesRef.current });

            } else if (evt.type === "agent_text" && evtAgent) {
              const prev = agentStatesRef.current[evtAgent];
              if (prev) {
                const updated = { ...prev, text: prev.text + (evt.text as string) };
                agentStatesRef.current = { ...agentStatesRef.current, [evtAgent]: updated };
                setAgentStates({ ...agentStatesRef.current });
              }

            } else if (evt.type === "agent_quote" && evtAgent) {
              const quote = evt.text as string;
              const prev = agentStatesRef.current[evtAgent];
              if (prev) {
                agentStatesRef.current = { ...agentStatesRef.current, [evtAgent]: { ...prev, quote } };
                setAgentStates({ ...agentStatesRef.current });
              }

            } else if (evt.type === "agent_end" && evtAgent) {
              const prev = agentStatesRef.current[evtAgent];
              if (prev) {
                const route = extractRoute(prev.text) ?? undefined;
                agentStatesRef.current = { ...agentStatesRef.current, [evtAgent]: { ...prev, done: true, route } };
                setAgentStates({ ...agentStatesRef.current });

                if (route) {
                  const byAgent: Record<string, string> = {
                    "Alex Chen": "Alex Initial",
                    "Jordan Park": "Jordan Revision",
                    "Alex & Jordan": "Rebuttal Compromise",
                    "Planning Commission": "Commission Decision",
                  };
                  const label = byAgent[evtAgent];
                  if (label) upsertProposedRoute(label, route, evtAgent === "Planning Commission" ? route.color : undefined);
                }
              }

            } else if (evt.type === "tool_call") {
              onToolCall?.(evt as unknown as ToolCallEvent);

            } else if (evt.type === "route_update") {
              const updatedRoute = evt.route as ParsedRoute;
              const round = evt.round as number | undefined;
              const labelByRound: Record<number, string> = {
                1: "Alex Initial",
                2: "Jordan Revision",
                5: "Rebuttal Compromise",
              };
              const label = round ? (labelByRound[round] ?? `Round ${round} Revision`) : "Council Revision";
              upsertProposedRoute(label, updatedRoute);

            } else if (evt.type === "route_final") {
              const route = { ...(evt.route as ParsedRoute), prScore: evt.pr_score as number | undefined };
              setFinalRoute(route);
              upsertProposedRoute("Commission Final", route, route.color);
              onRoutePreview?.(null);
              onAddRoute(route);

            } else if (evt.type === "done") {
              setStreaming(false);
              onRoutePreview?.(null);
              setSessions((prev) => [...prev, {
                id: Date.now().toString(),
                timestamp: sessionTimestamp.current,
                neighbourhoods: neighbourhoodNames,
                stations: stationNames,
                agentStates: agentStatesRef.current,
                statusMessages: statusRef.current,
                proposedRoutes: proposedRoutesRef.current,
                finalRoute: agentStatesRef.current["Planning Commission"]?.route,
              }]);
            }
          } catch {
            // ignore malformed chunk
          }
        }
      }
    } catch (err) {
      setStatusMessages((prev) => [...prev, "Something went wrong. Please try again."]);
      console.error("Council error:", err);
    } finally {
      setStreaming(false);
      onRoutePreview?.(null);
    }
  }

  if (!open) return null;

  const topAgents = orderedTopAgents(agentStates);
  const commission = agentStates["Planning Commission"];
  const activeAgent = Object.values(agentStates).find((a) => !a.done)?.agent;
  const rightOffset = routePanelOpen ? "376px" : "56px";
  const panelStyle: React.CSSProperties = {
    ...PANEL_STYLE,
    width: panelSize.width,
    height: panelSize.height,
    maxHeight: "calc(100vh - 44px)",
    transition: panelPosition ? undefined : "right 0.3s ease",
    ...(panelPosition
      ? { left: panelPosition.left, top: panelPosition.top }
      : { bottom: "22px", right: `calc(${rightOffset} + 30px)` }),
  };

  // ── History list ─────────────────────────────────────────────────────────────
  const resizeHandle = (
    <div
      onMouseDown={startResize}
      className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize z-10 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
      title="Drag to resize"
    >
      <svg viewBox="0 0 8 8" className="w-2.5 h-2.5 text-stone-400" fill="currentColor">
        <circle cx="1.5" cy="6.5" r="1" /><circle cx="4" cy="6.5" r="1" /><circle cx="4" cy="4" r="1" /><circle cx="6.5" cy="6.5" r="1" /><circle cx="6.5" cy="4" r="1" /><circle cx="6.5" cy="1.5" r="1" />
      </svg>
    </div>
  );

  const dragHandle = (
    <button
      onMouseDown={startDrag}
      className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-md bg-white/90 px-1.5 py-1 text-stone-400 shadow-sm hover:bg-stone-100 hover:text-stone-600"
      title="Drag window"
      aria-label="Drag window"
      type="button"
    >
      <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="currentColor" aria-hidden="true">
        <circle cx="2" cy="2" r="1" /><circle cx="5" cy="2" r="1" /><circle cx="8" cy="2" r="1" />
        <circle cx="2" cy="5" r="1" /><circle cx="5" cy="5" r="1" /><circle cx="8" cy="5" r="1" />
        <circle cx="2" cy="8" r="1" /><circle cx="5" cy="8" r="1" /><circle cx="8" cy="8" r="1" />
      </svg>
      <span className="text-[10px] font-medium uppercase tracking-wide">Move</span>
    </button>
  );

  if (view === "history") {
    return (
      <div ref={panelRef} className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl shadow-xl" style={panelStyle}>
        {resizeHandle}
        {dragHandle}
        <div className="flex items-center gap-2 border-b border-stone-200/40 px-4 py-3">
          <button onClick={() => setView("live")} className="text-stone-400 hover:text-stone-700">
            <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3L5 8l5 5" /></svg>
          </button>
          <p className="text-sm font-semibold text-stone-800">Session History</p>
          <p className="ml-auto text-xs text-stone-400">{sessions.length} session{sessions.length !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5" style={{ minHeight: 0 }}>
          {sessions.length === 0 && <p className="text-center text-sm text-stone-400 py-8">No past sessions yet</p>}
          {[...sessions].reverse().map((s) => (
            <button key={s.id} onClick={() => setView({ sessionId: s.id })}
              className="w-full text-left rounded-xl px-3.5 py-2.5 transition-colors hover:brightness-95"
              style={{ ...CARD_STYLE, display: "block" }}>
              <div className="flex items-center gap-2 mb-0.5">
                {s.finalRoute && <span className="h-2 w-4 rounded-full shrink-0" style={{ background: s.finalRoute.color }} />}
                <span className="text-xs font-semibold text-stone-700 truncate">{s.finalRoute?.name ?? "No route generated"}</span>
                <span className="ml-auto text-[10px] text-stone-400 shrink-0">{fmtTime(s.timestamp)}</span>
                {s.finalRoute && (
                  <button
                    onClick={(e) => { e.stopPropagation(); openFullReport(s.agentStates, s.finalRoute ?? null, s.neighbourhoods, s.stations, s.timestamp); }}
                    className="text-[10px] text-stone-400 hover:text-stone-700 transition-colors shrink-0 ml-1"
                    title="Full report"
                  >
                    <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 1h5.5L10 3.5V11H2V1z" /><path d="M7 1v3h3" /></svg>
                  </button>
                )}
              </div>
              {s.neighbourhoods.length > 0 && <p className="text-[11px] text-stone-400 truncate">{s.neighbourhoods.join(", ")}</p>}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Past session detail ───────────────────────────────────────────────────────
  if (typeof view === "object") {
    const session = sessions.find((s) => s.id === view.sessionId);
    if (!session) { setView("live"); return null; }
    return (
      <div ref={panelRef} className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl shadow-xl" style={panelStyle}>
        {resizeHandle}
        {dragHandle}
        <div className="flex items-center gap-2 border-b border-stone-200/40 px-4 py-3">
          <button onClick={() => setView("history")} className="text-stone-400 hover:text-stone-700">
            <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3L5 8l5 5" /></svg>
          </button>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-stone-800 truncate">{session.finalRoute?.name ?? "Council Session"}</p>
            <p className="text-xs text-stone-400">{fmtTime(session.timestamp)}</p>
          </div>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {session.finalRoute && (
              <button
                onClick={() => openFullReport(session.agentStates, session.finalRoute ?? null, session.neighbourhoods, session.stations, session.timestamp)}
                className="flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800 transition-colors"
              >
                <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 1h5.5L10 3.5V11H2V1z" /><path d="M7 1v3h3" /><path d="M4 6h4M4 8h3" /></svg>
                Full report
              </button>
            )}
            <button onClick={onClose} className="text-stone-400 hover:text-stone-600">
              <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M1 1l10 10M11 1L1 11" /></svg>
            </button>
          </div>
        </div>
        <div className="overflow-y-auto" style={{ minHeight: 0 }}>
          <SessionDetail session={session} />
        </div>
      </div>
    );
  }

  // ── Live view ─────────────────────────────────────────────────────────────────
  return (
    <div ref={panelRef} className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl shadow-xl" style={panelStyle}>
      {resizeHandle}
      {dragHandle}
      {/* Header */}
      <div className="flex items-center justify-between border-b border-stone-200/40 px-4 py-3 shrink-0">
        <div>
          <p className="text-sm font-semibold text-stone-800">Transit Council</p>
          <p className="text-xs text-stone-400">{streaming ? "Deliberation in progress…" : "Deliberation complete"}</p>
          <p className="text-[10px] text-amber-500 font-medium mt-0.5">Experimental feature</p>
        </div>
        <div className="flex items-center gap-2">
          {sessions.length > 0 && (
            <button onClick={() => setView("history")}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-stone-500 hover:brightness-95 transition-all"
              style={CARD_STYLE}>
              <svg viewBox="0 0 16 16" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="8" cy="8" r="6.5" /><path d="M8 4.5V8l2.5 2" />
              </svg>
              {sessions.length}
            </button>
          )}
          <button onClick={onClose} className="text-stone-400 hover:text-stone-600">
            <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M1 1l10 10M11 1L1 11" /></svg>
          </button>
        </div>
      </div>

      {/* Requirements chips */}
      {(neighbourhoodNames.length > 0 || stationNames.length > 0) && (
        <div className="flex flex-wrap gap-1 border-b border-stone-200/30 px-4 py-2 shrink-0">
          {neighbourhoodNames.map((n) => <span key={n} className="rounded-full bg-indigo-50/80 px-2 py-0.5 text-[11px] font-medium text-indigo-600">{n}</span>)}
          {stationNames.map((s) => <span key={s} className="rounded-full bg-white/70 border border-stone-200/50 px-2 py-0.5 text-[11px] font-medium text-stone-500">{s}</span>)}
        </div>
      )}

      {/* Status — latest only */}
      {statusMessages.length > 0 && (
        <div className="px-4 pt-2 shrink-0">
          <p className="text-center text-[11px] text-stone-400 italic">{statusMessages[statusMessages.length - 1]}</p>
        </div>
      )}

      {/* Scrollable content — always sticks to bottom */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>

        {/* Agent grid — max 3 columns, wraps to 2 rows for 4-5 agents */}
        {topAgents.length > 0 && (
          <div className="grid gap-2.5 px-4 pt-3" style={{ gridTemplateColumns: `repeat(${Math.min(topAgents.length, 3)}, 1fr)` }}>
            {topAgents.map((name) => (
              <AgentCard key={name} state={agentStates[name]!} isActive={activeAgent === name} />
            ))}
          </div>
        )}

        {/* Assembling placeholder */}
        {topAgents.length === 0 && streaming && (
          <div className="flex items-center gap-2 px-4 py-6 justify-center">
            <span className="flex gap-0.5">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 rounded-full bg-stone-300 animate-bounce" style={{ animationDelay: `${d * 0.15}s` }} />
              ))}
            </span>
            <span className="text-[11px] text-stone-400">Assembling council…</span>
          </div>
        )}

        {/* Commission: pulse while running */}
        {streaming && !finalRoute && topAgents.length > 0 && topAgents.every((n) => agentStates[n]?.done) && (
          <div className="px-4 pt-3 pb-1">
            <div className="flex items-center gap-2">
              <span className="flex gap-0.5">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="h-1 w-1 rounded-full bg-stone-400 animate-bounce" style={{ animationDelay: `${d * 0.15}s` }} />
                ))}
              </span>
              <span className="text-[11px] text-stone-400 italic">
                {commission && !commission.done ? "Generating documentation…" : "Planning Commission deliberating…"}
              </span>
            </div>
          </div>
        )}

        {/* Proposed routes comparison */}
        {proposedRoutes.length > 0 && (
          <div className="px-4 pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Proposals</p>
            <div className="flex gap-2 flex-wrap">
              {proposedRoutes.map(({ label, route }) => {
                const isFinal = finalRoute && route.name === finalRoute.name && route.color === finalRoute.color;
                return (
                  <div key={label} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px]"
                    style={{ ...CARD_STYLE, opacity: finalRoute && !isFinal ? 0.5 : 1, outline: isFinal ? `1.5px solid #1c1917` : "none" }}>
                    <span className="h-1.5 w-3 rounded-full shrink-0" style={{ background: route.color }} />
                    <span className="font-medium text-stone-700">{route.name}</span>
                    <span className="text-stone-400">·</span>
                    <span className="text-stone-400">{label}</span>
                    {isFinal && <span className="text-[10px] font-semibold text-stone-600 ml-0.5">✓</span>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Final recommendation */}
        {finalRoute && (
          <div className="mt-2.5">
            <FinalRecommendationCard
              route={finalRoute}
              commissionQuote={commission?.quote}
              agentStates={agentStates}
              neighbourhoods={neighbourhoodNames}
              stations={stationNames}
              timestamp={sessionTimestamp.current}
            />
          </div>
        )}

        <div className="h-2" />
      </div>
    </div>
  );
}
