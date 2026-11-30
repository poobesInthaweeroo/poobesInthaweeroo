// Generates themed SVG stat cards from the GitHub GraphQL API.
// Usage: GITHUB_TOKEN=... node scripts/generate-cards.mjs <username> <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , login = "poobesInthaweeroo", outDir = "dist"] = process.argv;
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required");

const T = {
  bg: "#0D1117",
  panel: "#161B22",
  border: "#30363D",
  text: "#E6EDF3",
  muted: "#8B949E",
  purple: "#A78BFA",
  violet: "#6E40C9",
  cyan: "#00D9FF",
  font: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  mono: "Consolas, 'Fira Code', 'Courier New', monospace",
};
const PALETTE = ["#00D9FF", "#A78BFA", "#F472B6", "#FBBF24", "#34D399", "#60A5FA", "#8B949E"];

const query = `query($login: String!) {
  user(login: $login) {
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors ?? json));
const u = json.data.user;

// ---------- data ----------
const cal = u.contributionsCollection.contributionCalendar;
const days = cal.weeks.flatMap((w) => w.contributionDays);
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++;
  else if (i === days.length - 1) continue; // today may still be empty
  else break;
}
const stars = u.repositories.nodes.reduce((s, r) => s + r.stargazerCount, 0);

const langSizes = {};
for (const r of u.repositories.nodes)
  for (const e of r.languages.edges) langSizes[e.node.name] = (langSizes[e.node.name] ?? 0) + e.size;
const totalSize = Object.values(langSizes).reduce((a, b) => a + b, 0) || 1;
let langs = Object.entries(langSizes).sort((a, b) => b[1] - a[1]);
if (langs.length > 6) {
  const rest = langs.slice(5).reduce((s, [, v]) => s + v, 0);
  langs = [...langs.slice(0, 5), ["Other", rest]];
}
langs = langs.map(([name, size], i) => ({ name, pct: (size / totalSize) * 100, color: PALETTE[i] }));

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const frame = (w, h, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${T.violet}"/><stop offset="1" stop-color="${T.cyan}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1">
      <stop offset="0" stop-color="${T.violet}" stop-opacity="0.22"/><stop offset="1" stop-color="${T.violet}" stop-opacity="0"/>
    </radialGradient>
    <style>
      .t{font:700 15px ${T.font};letter-spacing:3px;fill:${T.text}}
      .n{font:700 30px ${T.font};fill:${T.text}}
      .l{font:600 11px ${T.font};letter-spacing:1.5px;fill:${T.muted}}
      .m{font:500 13px ${T.font};fill:${T.text}}
      .p{font:500 12px ${T.mono};fill:${T.muted}}
    </style>
  </defs>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="${T.bg}" stroke="${T.border}"/>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="url(#glow)"/>
  <rect x="24" y="24" width="4" height="16" rx="2" fill="url(#accent)"/>
  <text x="38" y="38" class="t">${esc(title)}</text>
${body}
</svg>
`;

// ---------- stats card ----------
function statsCard() {
  const W = 495, H = 230;
  const tiles = [
    ["CONTRIBUTIONS", cal.totalContributions, "last year"],
    ["COMMITS", u.contributionsCollection.totalCommitContributions, "last year"],
    ["PUBLIC REPOS", u.repositories.totalCount, ""],
    ["CURRENT STREAK", current, current === 1 ? "day" : "days"],
    ["LONGEST STREAK", longest, longest === 1 ? "day" : "days"],
    ["STARS EARNED", stars, ""],
  ];
  const cw = (W - 48 - 2 * 12) / 3, ch = 70;
  const body = tiles.map(([label, val, unit], i) => {
    const x = 24 + (i % 3) * (cw + 12), y = 60 + Math.floor(i / 3) * (ch + 12);
    const color = i % 3 === 0 ? T.cyan : i % 3 === 1 ? T.purple : T.text;
    return `  <g>
    <rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="10" fill="${T.panel}" stroke="${T.border}"/>
    <text x="${x + 14}" y="${y + 38}" class="n" style="fill:${color}">${val}<tspan class="p" dx="6">${unit}</tspan></text>
    <text x="${x + 14}" y="${y + 57}" class="l">${label}</text>
  </g>`;
  }).join("\n");
  return frame(W, H, "OVERVIEW", body);
}

// ---------- languages card ----------
function langsCard() {
  const W = 495, H = 230, barX = 24, barW = W - 48, barY = 62;
  let x = barX;
  const segs = langs.map((l) => {
    const w = (l.pct / 100) * barW;
    const s = `<rect x="${x.toFixed(2)}" y="${barY}" width="${Math.max(w, 0).toFixed(2)}" height="10" fill="${l.color}"/>`;
    x += w;
    return s;
  }).join("");
  const rows = langs.map((l, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const lx = 24 + col * ((W - 48) / 2), ly = 108 + row * 36;
    return `  <g>
    <circle cx="${lx + 6}" cy="${ly - 4}" r="6" fill="${l.color}"/>
    <text x="${lx + 20}" y="${ly}" class="m">${esc(l.name)}</text>
    <text x="${lx + (W - 48) / 2 - 20}" y="${ly}" class="p" text-anchor="end">${l.pct.toFixed(1)}%</text>
  </g>`;
  }).join("\n");
  const body = `  <clipPath id="bar"><rect x="${barX}" y="${barY}" width="${barW}" height="10" rx="5"/></clipPath>
  <rect x="${barX}" y="${barY}" width="${barW}" height="10" rx="5" fill="${T.panel}"/>
  <g clip-path="url(#bar)">${segs}</g>
${rows || `  <text x="24" y="110" class="m">No public code yet</text>`}`;
  return frame(W, H, "TOP LANGUAGES", body);
}

// ---------- contribution chart ----------
function activityCard() {
  const W = 1000, H = 260, px = 48, top = 70, bottom = H - 40;
  const weeks = cal.weeks.map((w) => ({
    total: w.contributionDays.reduce((s, d) => s + d.contributionCount, 0),
    date: w.contributionDays[0].date,
  }));
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const step = (W - 2 * px) / Math.max(1, weeks.length - 1);
  const pts = weeks.map((w, i) => [px + i * step, bottom - (w.total / max) * (bottom - top)]);
  // smooth path (Catmull-Rom -> Bezier)
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(bottom, p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(bottom, p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const area = `${d} L${pts.at(-1)[0]},${bottom} L${pts[0][0]},${bottom} Z`;
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  let lastM = -1;
  const labels = weeks.map((w, i) => {
    const m = new Date(w.date + "T00:00:00Z").getUTCMonth();
    if (m === lastM) return "";
    lastM = m;
    if (i < 2 || i > weeks.length - 3) return "";
    return `<text x="${pts[i][0].toFixed(1)}" y="${bottom + 22}" class="l" text-anchor="middle">${months[m]}</text>`;
  }).join("");
  const grid = [0.25, 0.5, 0.75, 1].map((f) => {
    const y = bottom - f * (bottom - top);
    return `<line x1="${px}" y1="${y}" x2="${W - px}" y2="${y}" stroke="${T.border}" stroke-dasharray="3 5"/>`;
  }).join("");
  const peak = pts.reduce((a, p, i) => (weeks[i].total > weeks[a].total ? i : a), 0);
  const body = `  <defs>
    <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${T.violet}" stop-opacity="0.55"/><stop offset="1" stop-color="${T.violet}" stop-opacity="0"/>
    </linearGradient>
    <filter id="neon"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <text x="${W - 24}" y="38" class="p" text-anchor="end"><tspan style="fill:${T.cyan}">${cal.totalContributions}</tspan> contributions in the last year</text>
  ${grid}
  <line x1="${px}" y1="${bottom}" x2="${W - px}" y2="${bottom}" stroke="${T.border}"/>
  <path d="${area}" fill="url(#area)"/>
  <path d="${d}" fill="none" stroke="url(#accent)" stroke-width="3" stroke-linecap="round" filter="url(#neon)"/>
  <circle cx="${pts[peak][0].toFixed(1)}" cy="${pts[peak][1].toFixed(1)}" r="5" fill="${T.cyan}" filter="url(#neon)"/>
  <text x="${pts[peak][0].toFixed(1)}" y="${(pts[peak][1] - 14).toFixed(1)}" class="p" text-anchor="middle" style="fill:${T.text}">peak ${weeks[peak].total}/wk</text>
  ${labels}`;
  return frame(W, H, "ACTIVITY", body);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "stats.svg"), statsCard());
writeFileSync(join(outDir, "languages.svg"), langsCard());
writeFileSync(join(outDir, "activity.svg"), activityCard());
console.log(`Generated cards for ${login} in ${outDir}`);
