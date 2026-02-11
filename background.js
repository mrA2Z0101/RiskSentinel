async function fetchJson(url, options = {}) {
  const r = await fetch(url, options);
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!r.ok) {
    const msg = data?.error?.message || data?.message || `HTTP ${r.status}`;
    throw new Error(msg);
  }
  return data;
}

function extractRegistrationDate(rdapJson) {
  const events = Array.isArray(rdapJson?.events) ? rdapJson.events : [];
  const regEvent =
    events.find(e => (e.eventAction || "").toLowerCase().includes("registration")) ||
    events.find(e => (e.eventAction || "").toLowerCase().includes("registered"));
  return regEvent?.eventDate || null;
}

async function rdap(domain) {
  const url = `https://rdap.org/domain/${encodeURIComponent(domain)}`;
  const data = await fetchJson(url);
  return { registrationDate: extractRegistrationDate(data) };
}

async function crtShCount(domain) {
  const q = `%25.${domain}`;
  const url = `https://crt.sh/?q=${q}&output=json`;
  const data = await fetchJson(url);
  const uniq = new Set();
  for (const row of data || []) {
    const key = `${row.issuer_ca_id}|${row.serial_number}`;
    uniq.add(key);
  }
  return { count: uniq.size };
}

// ===== NEW: load keys from extension storage (no hardcoding) =====
async function getKeys() {
  return new Promise(resolve => {
    chrome.storage.local.get(["SAFE_BROWSING_KEY", "VT_KEY"], (res) => resolve(res || {}));
  });
}

async function safeBrowsingCheck(urlToCheck) {
  // Safe Browsing v4 threatMatches
  const { SAFE_BROWSING_KEY } = await getKeys();
  const apiKey = (SAFE_BROWSING_KEY || "").trim();
  if (!apiKey) return { enabled: false };

  const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`;

  const body = {
    client: { clientId: "scam-check-extension", clientVersion: "0.2.1" },
    threatInfo: {
      threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
      platformTypes: ["ANY_PLATFORM"],
      threatEntryTypes: ["URL"],
      threatEntries: [{ url: urlToCheck }]
    }
  };

  try {
    const data = await fetchJson(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    const matchesFound = Array.isArray(data?.matches) && data.matches.length > 0;
    return { enabled: true, matchesFound };
  } catch (e) {
    return { enabled: true, error: e?.message || String(e), matchesFound: false };
  }
}

async function virusTotalCheckUrl(urlToCheck) {
  // VirusTotal v3
  const { VT_KEY } = await getKeys();
  const apiKey = (VT_KEY || "").trim();
  if (!apiKey) return { enabled: false };

  const headers = { "x-apikey": apiKey, "Content-Type": "application/x-www-form-urlencoded" };

  try {
    // Submit URL for analysis
    const submit = await fetchJson("https://www.virustotal.com/api/v3/urls", {
      method: "POST",
      headers,
      body: `url=${encodeURIComponent(urlToCheck)}`
    });

    const analysisId = submit?.data?.id;
    if (!analysisId) return { enabled: true, error: "VT submit failed: no analysis id." };

    // Retrieve analysis result
    const analysis = await fetchJson(`https://www.virustotal.com/api/v3/analyses/${encodeURIComponent(analysisId)}`, {
      method: "GET",
      headers: { "x-apikey": apiKey }
    });

    const stats = analysis?.data?.attributes?.stats;
    const malicious = typeof stats?.malicious === "number" ? stats.malicious : null;
    const suspicious = typeof stats?.suspicious === "number" ? stats.suspicious : null;

    return { enabled: true, malicious, suspicious };
  } catch (e) {
    return { enabled: true, error: e?.message || String(e) };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg?.type === "RDAP") {
        const out = await rdap(msg.payload.domain);
        return sendResponse(out);
      }

      if (msg?.type === "CRTSH") {
        const out = await crtShCount(msg.payload.domain);
        return sendResponse(out);
      }

      if (msg?.type === "REPUTATION") {
        const { SAFE_BROWSING_KEY, VT_KEY } = await getKeys();
        const sbEnabled = Boolean((SAFE_BROWSING_KEY || "").trim());
        const vtEnabled = Boolean((VT_KEY || "").trim());

        if (!sbEnabled && !vtEnabled) {
          return sendResponse({ enabled: false });
        }

        const safeBrowsing = sbEnabled
          ? await safeBrowsingCheck(msg.payload.url)
          : { enabled: false };

        const virusTotal = vtEnabled
          ? await virusTotalCheckUrl(msg.payload.url)
          : { enabled: false };

        return sendResponse({
          enabled: true,
          safeBrowsing,
          virusTotal
        });
      }

      return sendResponse({ error: "Unknown message type." });
    } catch (e) {
      return sendResponse({ error: e?.message || String(e) });
    }
  })();

  return true; // keep channel open
});