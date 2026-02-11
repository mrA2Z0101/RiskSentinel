const $ = (id) => document.getElementById(id);

function setStaticLinks() {
  const gh = document.getElementById("githubLink");
  const li = document.getElementById("linkedinLink");

  if (gh) gh.href = "https://github.com/mrA2Z0101/RiskSentinel";
  if (li) li.href = "https://www.linkedin.com/in/aaronkeithzajicek/";
}

function getDomainFromUrl(urlString) {
  const u = new URL(urlString);
  const host = u.hostname.replace(/^www\./i, "");
  return { host, protocol: u.protocol, href: u.href, origin: u.origin };
}

function daysBetween(a, b) {
  const ms = Math.abs(b.getTime() - a.getTime());
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function riskLabel(score) {
  if (score >= 70) return { text: "High risk", cls: "bad" };
  if (score >= 40) return { text: "Medium risk", cls: "warn" };
  return { text: "Low risk", cls: "ok" };
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) throw new Error("No active tab URL found.");
  return tab;
}

async function runContentChecks(tabId) {
  return await chrome.tabs.sendMessage(tabId, { type: "ANALYZE_PAGE" });
}

async function backgroundCheck(type, payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (resp) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(err);
      resolve(resp);
    });
  });
}

function uniq(arr) {
  return Array.from(new Set(arr));
}

function setLinks({ domain, companyGuess }) {
  const q = encodeURIComponent(companyGuess || domain);
  const links = [
    { name: "RDAP details", url: `https://rdap.org/domain/${domain}` },
    { name: "crt.sh cert search", url: `https://crt.sh/?q=%25.${domain}` },
    { name: "BBB search", url: `https://www.bbb.org/search?find_text=${q}` },
    { name: "Trustpilot search", url: `https://www.trustpilot.com/search?query=${q}` },
    { name: "Glassdoor search", url: `https://www.glassdoor.com/Search/results.htm?keyword=${q}` },
    { name: "Google 'scam' search", url: `https://www.google.com/search?q=${encodeURIComponent(q + " scam")}` },
    { name: "Google 'reviews' search", url: `https://www.google.com/search?q=${encodeURIComponent(q + " reviews")}` }
  ];

  $("links").innerHTML = links
    .map(l => `<a href="${l.url}" target="_blank" rel="noreferrer noopener">${l.name}</a>`)
    .join("");
}

function topNRedFlags(flags, n = 3) {
  const sorted = [...flags].sort((a, b) => (b.weight || 0) - (a.weight || 0));
  return sorted.slice(0, n);
}

function renderTop3(flags) {
  $("top3").innerHTML = flags.length
    ? flags.map(f => `<li>${f.text}</li>`).join("")
    : `<li>No major red flags found from automated checks.</li>`;
}

function renderFindings(list) {
  $("findings").innerHTML = list.map(t => `<li>${t}</li>`).join("");
}

function renderLegitReasons(list) {
  $("legitReasons").innerHTML = list.length
    ? list.map(t => `<li>${t}</li>`).join("")
    : `<li>No strong legitimacy indicators detected.</li>`;
}

// Checkout debug into the new collapsible
function renderCheckoutDebug(checkout) {
  const chips = $("checkoutChips");
  const targetsEl = $("checkoutTargets");
  const checkoutDetails = $("checkoutDetails");

  if (!checkout || (!checkout.targets?.length && !checkout.offDomainHosts?.length && !checkout.shortenerHosts?.length)) {
    chips.innerHTML = "";
    targetsEl.innerHTML = `<div style="color:rgba(255,255,255,.62); font-size:12px;">No checkout targets detected on this page.</div>`;
    // keep section but don't auto-open
    return;
  }

  const chipItems = [];
  if (typeof checkout.offDomainUnknown === "number") chipItems.push(`unknown off-domain: ${checkout.offDomainUnknown}`);
  if (typeof checkout.offDomainKnown === "number") chipItems.push(`known processor off-domain: ${checkout.offDomainKnown}`);
  if (typeof checkout.shorteners === "number") chipItems.push(`shorteners: ${checkout.shorteners}`);
  if (checkout.offDomainHosts?.length) chipItems.push(`hosts: ${checkout.offDomainHosts.join(", ")}`);
  if (checkout.shortenerHosts?.length) chipItems.push(`shorteners: ${checkout.shortenerHosts.join(", ")}`);
  if (checkout.paymentHostsHit?.length) chipItems.push(`payment: ${checkout.paymentHostsHit.join(", ")}`);

  chips.innerHTML = chipItems.map(t => `<span class="chip">${t}</span>`).join("");

  const targets = (checkout.targets || []).slice(0, 20);
  targetsEl.innerHTML = targets.map(t => {
    const host = (t.host || "").replace(/^www\./i, "");
    const url = t.url || "";
    const kind = t.kind || "link";
    return `
      <div class="target">
        <div class="mono"><b>${host}</b> <span style="color:rgba(255,255,255,.62); font-size:11px;">(${kind})</span></div>
        <a href="${url}" target="_blank" rel="noreferrer noopener">${url}</a>
      </div>
    `;
  }).join("");

  // If something is actually suspicious, auto-open the section (feels “smart”)
  if (checkout.suspiciousCheckout) checkoutDetails.open = true;
}

// ===== History storage (unchanged) =====
async function loadHistory(domain) {
  const key = `history:${domain}`;
  const data = await chrome.storage.local.get([key]);
  return data[key] || [];
}
async function saveHistory(domain, entry) {
  const key = `history:${domain}`;
  const history = await loadHistory(domain);
  history.unshift(entry);
  const trimmed = history.slice(0, 20);
  await chrome.storage.local.set({ [key]: trimmed });
  return trimmed;
}
async function clearHistory(domain) {
  const key = `history:${domain}`;
  await chrome.storage.local.remove([key]);
}
function renderHistory(list) {
  const el = $("history");
  if (!list.length) {
    el.innerHTML = `<div style="color:rgba(255,255,255,.62); font-size:12px;">No history yet.</div>`;
    return;
  }
  el.innerHTML = list.map(item => {
    const dt = new Date(item.ts);
    const top = (item.top3 || []).slice(0,3).map(x => `• ${x}`).join("<br/>");
    return `
      <div class="historyItem">
        <div class="t">${item.score} <span style="color:rgba(255,255,255,.62); font-weight:600; font-size:11px;">${dt.toLocaleString()}</span></div>
        <div class="s">${top || "No major red flags logged."}</div>
      </div>
    `;
  }).join("");
}

// ===== Feedback (unchanged from your FP version) =====
async function getFeedback(domain) {
  const key = `feedback:${domain}`;
  const data = await chrome.storage.local.get([key]);
  return data[key] || { legitBoost: 0 };
}

// ===== Your FP scoring function stays as-is =====
// NOTE: Use the scoreAll from your current FP version (the one you already have).
// Paste it here unchanged.
function computeCategoryDiversity({ signals, infra, rep }) {
  const cats = new Set();
  for (const s of (signals || [])) cats.add(s.category || "other");
  if (infra?.hasInfraSignals) cats.add("infra");
  if (rep?.hasRepSignals) cats.add("reputation");
  return cats;
}
function confidenceFrom({ strongCatsCount, repHit }) {
  if (repHit) return "High confidence";
  if (strongCatsCount >= 2) return "Medium confidence";
  return "Low confidence";
}
function scoreAll({ https, ageDays, certCount, contentSignals, contentPositives, rep, historyCount, feedback }) {
  let score = 0;
  const findings = [];
  const legit = [];
  const redFlags = [];

  let infraStrong = false;
  let infraWeak = false;

  if (!https) {
    score += 25;
    infraStrong = true;
    redFlags.push({ text: "No HTTPS (danger for logins/payments).", weight: 90 });
    findings.push("Infra: No HTTPS. High risk if the site asks for login or payments.");
  } else {
    legit.push("HTTPS is present.");
  }

  if (ageDays == null) {
    score += 8;
    infraWeak = true;
    findings.push("Infra: Could not determine domain registration date.");
  } else if (ageDays < 30) {
    score += 22;
    infraStrong = true;
    redFlags.push({ text: `Very new domain (~${ageDays} days).`, weight: 80 });
    findings.push(`Infra: Domain is very new (~${ageDays} days).`);
  } else if (ageDays < 90) {
    score += 14;
    infraWeak = true;
    redFlags.push({ text: `New domain (~${ageDays} days).`, weight: 60 });
    findings.push(`Infra: Domain is new (~${ageDays} days).`);
  } else if (ageDays < 365) {
    score += 6;
    findings.push(`Infra: Domain is under 1 year old (~${ageDays} days).`);
  } else if (ageDays >= 730) {
    score -= 12;
    legit.push(`Domain age looks established (~${ageDays} days).`);
  } else {
    legit.push(`Domain age looks established (~${ageDays} days).`);
    score -= 6;
  }

  if (certCount == null) {
    score += 3;
    infraWeak = true;
    findings.push("Infra: Could not check certificate transparency history.");
  } else if (certCount >= 6) {
    score -= 4;
    legit.push("Certificate history exists over time.");
  } else if (certCount >= 2) {
    score -= 2;
    legit.push("Some certificate history exists.");
  } else {
    score += 3;
    infraWeak = true;
    findings.push("Infra: Very limited certificate history.");
  }

  const infra = { hasInfraSignals: infraStrong || infraWeak };

  const sigs = contentSignals || [];
  const pos = contentPositives || [];

  const weakCaps = { identity: 12, policy: 12, language: 10, behavior: 10, logos: 8 };
  const catWeakSum = {};
  let strongSum = 0;

  for (const s of sigs) {
    const w = s.weight || 0;
    const cat = s.category || "other";
    const isStrong = (s.strength === "strong");

    if (isStrong) strongSum += w;
    else catWeakSum[cat] = (catWeakSum[cat] || 0) + w;

    findings.push(`On-page: ${s.text}`);
    if (w >= 14 || isStrong) redFlags.push({ text: s.text, weight: w });
  }

  let weakCappedSum = 0;
  for (const [cat, sum] of Object.entries(catWeakSum)) {
    const cap = (weakCaps[cat] ?? 12);
    weakCappedSum += Math.min(sum, cap);
  }

  score += clamp(strongSum, 0, 50);
  score += clamp(weakCappedSum, 0, 25);

  const posPoints = pos.reduce((acc, p) => acc + (p.points || 0), 0);
  if (posPoints > 0) {
    score -= clamp(posPoints, 0, 18);
    for (const p of pos) legit.push(p.text);
  }

  let repHit = false;
  const repOut = { enabled: false, hasRepSignals: false };

  if (rep?.enabled) {
    repOut.enabled = true;

    if (rep.safeBrowsing?.matchesFound) {
      repHit = true;
      repOut.hasRepSignals = true;
      score += 35;
      redFlags.push({ text: "Google Safe Browsing flagged this URL/domain.", weight: 95 });
      findings.push("Reputation: Google Safe Browsing indicates this may be dangerous.");
    } else if (rep.safeBrowsing?.error) {
      findings.push(`Reputation: Safe Browsing error (${rep.safeBrowsing.error}).`);
    } else {
      legit.push("Reputation: Safe Browsing found no matches.");
      score -= 4;
    }

    if (typeof rep.virusTotal?.malicious === "number") {
      const m = rep.virusTotal.malicious || 0;
      const s = rep.virusTotal.suspicious || 0;
      if (m > 0 || s > 0) {
        repHit = true;
        repOut.hasRepSignals = true;
        const add = clamp(m * 14 + s * 7, 0, 35);
        score += add;
        redFlags.push({ text: `VirusTotal detections (malicious: ${m}, suspicious: ${s}).`, weight: 85 });
        findings.push(`Reputation: VirusTotal detections: malicious=${m}, suspicious=${s}.`);
      } else {
        legit.push("Reputation: VirusTotal shows no detections.");
        score -= 3;
      }
    } else if (rep.virusTotal?.error) {
      findings.push(`Reputation: VirusTotal error (${rep.virusTotal.error}).`);
    }
  } else {
    findings.push("Reputation: checks are OFF (no API keys set).");
  }

  if (!repHit && strongSum < 18 && historyCount >= 2) {
    const dampen = clamp(historyCount * 2, 0, 10);
    score -= dampen;
    legit.push(`Repeat scans with no strong indicators reduced risk by ${dampen}.`);
  }

  const legitBoost = feedback?.legitBoost || 0;
  if (legitBoost < 0) {
    score += legitBoost;
    legit.push("User feedback: marked as legit (local).");
  }

  score = clamp(score, 0, 100);

  const cats = computeCategoryDiversity({ signals: sigs, infra, rep: repOut });

  const strongCats = new Set();
  for (const s of sigs) if (s.strength === "strong") strongCats.add(s.category || "other");
  if (infraStrong) strongCats.add("infra");
  if (repOut.hasRepSignals) strongCats.add("reputation");

  const strongCatsCount = strongCats.size;
  const confidence = confidenceFrom({ strongCatsCount, repHit });

  const diversityCount = cats.size;
  const shouldBlockHigh = (diversityCount < 2) || (strongCatsCount < 2 && !repHit);

  let label = riskLabel(score);
  if (label.text === "High risk" && shouldBlockHigh) label = { text: "Medium risk", cls: "warn" };

  return {
    score,
    label,
    confidence,
    diversityCount,
    findings: uniq(findings),
    legit: uniq(legit),
    redFlags: topNRedFlags(redFlags, 3),
    repHit
  };
}

async function run() {
  $("error").textContent = "";
  $("status").textContent = "Scanning…";
  $("runBtn").disabled = true;

  try {
    const tab = await getActiveTab();
    const { host, protocol, href, origin } = getDomainFromUrl(tab.url);

    $("domain").textContent = host;
    $("url").textContent = href;

    const existingHistory = await loadHistory(host);
    renderHistory(existingHistory);

    const feedback = await getFeedback(host);

    const https = protocol === "https:";
    $("https").textContent = https ? "Yes" : "No";

    let content = { signals: [], positives: [], details: {} };
    try {
      content = await runContentChecks(tab.id);
    } catch {
      content = { signals: [{ category: "other", strength: "weak", weight: 5, text: "Could not run on-page checks." }], positives: [], details: {} };
    }
    $("contentChecks").textContent = content.signals?.length ? `${content.signals.length}` : "0";

    renderCheckoutDebug(content.details?.checkout);

    const companyGuess = content.details?.title ? content.details.title : host;
    setLinks({ domain: host, companyGuess });

    const rdapRes = await backgroundCheck("RDAP", { domain: host });
    const crtRes = await backgroundCheck("CRTSH", { domain: host });

    let ageDays = null;
    if (rdapRes?.registrationDate) {
      const regDate = new Date(rdapRes.registrationDate);
      if (!Number.isNaN(regDate.getTime())) ageDays = daysBetween(regDate, new Date());
    }
    $("age").textContent = (ageDays == null) ? "Unknown" : `${ageDays} days`;

    const certCount = (typeof crtRes?.count === "number") ? crtRes.count : null;
    $("certs").textContent = (certCount == null) ? "Unknown" : `${certCount}`;

    const repRes = await backgroundCheck("REPUTATION", { url: href, origin, domain: host });
    if (!repRes?.enabled) {
      $("reputation").textContent = "Off";
    } else {
      const sb = repRes.safeBrowsing?.matchesFound ? "Flagged" : "OK";
      const vt = (typeof repRes.virusTotal?.malicious === "number")
        ? `m=${repRes.virusTotal.malicious}, s=${repRes.virusTotal.suspicious || 0}`
        : "Unknown";
      $("reputation").textContent = `SB:${sb} VT:${vt}`;
    }

    const out = scoreAll({
      https,
      ageDays,
      certCount,
      contentSignals: content.signals || [],
      contentPositives: content.positives || [],
      rep: repRes,
      historyCount: existingHistory.length,
      feedback
    });

    $("score").textContent = String(out.score);

    // Label pill: inject dot + text, and apply cls
    $("label").className = `pill ${out.label.cls}`;
    $("label").innerHTML = `<span class="dot"></span><span>${out.label.text}</span>`;

    // Confidence pill: red dot for low confidence, teal for higher
    const confDotClass = (out.confidence === "Low confidence") ? "dot red" : "dot";
    $("confidence").className = "pill";
    $("confidence").innerHTML = `<span class="${confDotClass}"></span><span>${out.confidence}</span>`;

    $("diversity").textContent = `${out.diversityCount} categories`;

    renderTop3(out.redFlags);
    renderLegitReasons(out.legit);
    renderFindings(out.findings);

    const saved = await saveHistory(host, {
      ts: Date.now(),
      score: out.score,
      top3: out.redFlags.map(r => r.text)
    });
    renderHistory(saved);

    $("status").textContent = "Done.";
  } catch (err) {
    $("error").textContent = err?.message || String(err);
    $("status").textContent = "Failed.";
  } finally {
    $("runBtn").disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  // NEW: wire GitHub + LinkedIn links
  setStaticLinks();

  $("runBtn").addEventListener("click", run);

  $("clearHistoryBtn").addEventListener("click", async () => {
    try {
      const tab = await getActiveTab();
      const { host } = getDomainFromUrl(tab.url);
      await clearHistory(host);
      renderHistory([]);
    } catch (e) {
      $("error").textContent = e?.message || String(e);
    }
  });

  $("optionsBtn").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  await run();
});