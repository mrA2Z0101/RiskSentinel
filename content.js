function textFromDoc() {
  const title = (document.title || "").trim();
  const bodyText = (document.body?.innerText || "").slice(0, 250000);
  const html = document.documentElement?.innerHTML || "";
  return { title, bodyText, html };
}

function getDomain() {
  try {
    return location.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function normalize(s) {
  return (s || "")
    .toLowerCase()
    .replace(/[\s|–—-]+/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
}

function safeUrl(u) {
  try {
    return new URL(u, location.href);
  } catch {
    return null;
  }
}

function sameRegistrableDomain(aHost, bHost) {
  if (!aHost || !bHost) return false;
  const a = aHost.replace(/^www\./i, "");
  const b = bHost.replace(/^www\./i, "");
  if (a === b) return true;
  if (a.endsWith("." + b)) return true;
  if (b.endsWith("." + a)) return true;
  return false;
}

function findContactSignals(html, bodyText) {
  const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(bodyText);
  const hasPhone = /\+?\d[\d\s().-]{7,}\d/.test(bodyText);
  const hasAddressWord = /\b(address|suite|ste\.|road|rd\.|street|st\.|ave\.|avenue|blvd|boulevard|zip|postcode)\b/i.test(bodyText);
  const hasContactPageLink = /href=["'][^"']*(contact|support|help)["']/i.test(html);
  return { hasEmail, hasPhone, hasAddressWord, hasContactPageLink };
}

function findPolicySignals(bodyText, html) {
  const hasPrivacy = /\bprivacy policy\b/i.test(bodyText) || /href=["'][^"']*privacy/i.test(html);
  const hasReturns = /\breturns?\b|\brefunds?\b/i.test(bodyText) || /href=["'][^"']*(return|refund)/i.test(html);
  const hasTerms = /\bterms (of service|& conditions|and conditions)\b/i.test(bodyText) || /href=["'][^"']*terms/i.test(html);
  return { hasPrivacy, hasReturns, hasTerms };
}

function findFormSignals(html) {
  const hasPasswordField = /type=["']password["']/i.test(html);
  const hasPaymentKeywords = /\bcheckout\b|\bcard number\b|\bcvv\b|\bbilling\b|\bpayment\b|\bplace order\b|\bcomplete order\b/i.test(html);
  return { hasPasswordField, hasPaymentKeywords };
}

// (8) Scam language only counts if payment/account intent exists.
function findPressureSignals(bodyText, intent) {
  const patterns = [
    { re: /\bact now\b|\blimited time\b|\bonly today\b|\burgent\b/i, text: "High-pressure urgency language.", strength: "weak" },
    { re: /\bguaranteed\b|\b100%\s*guarantee\b|\brisk[-\s]*free\b/i, text: "Too-good-to-be-true promises.", strength: "weak" },
    { re: /\bno experience\b|\bearn \$?\d{3,}\/day\b|\bget rich\b/i, text: "Unrealistic income claims.", strength: "strong" },
    { re: /\bcrypto\b|\bbitcoin\b|\beth\b|\busdt\b|\bgift card\b|\bwire transfer\b|\bwestern union\b|\bmoneygram\b/i, text: "Risky payment language (crypto/gift card/wire).", strength: "strong" },
    { re: /\bverify your account\b|\breset (your )?password\b|\bsecurity alert\b|\blogin required\b/i, text: "Phishing-style account/credential language.", strength: "strong" }
  ];

  const hits = [];
  for (const p of patterns) {
    if (!p.re.test(bodyText)) continue;

    // Only score weak marketing pressure when there is checkout intent.
    if (p.strength === "weak" && !intent.hasCheckoutIntent) continue;

    hits.push({ text: p.text, strength: p.strength });
  }
  return hits;
}

// Advanced
function detectCountdownTimers(html, bodyText) {
  const timerSelectors = /(countdown|timer|deal[-_ ]ends|ends[-_ ]in|time[-_ ]left)/i;
  const timeFormat = /\b\d{1,2}:\d{2}(:\d{2})?\b/;
  const aggressive = /\b(hurry|ending soon|only \d+ left|limited stock)\b/i;
  const hasTimerMarkup = timerSelectors.test(html);
  const hasTimeText = timeFormat.test(bodyText);
  const hasAggressive = aggressive.test(bodyText);
  return hasTimerMarkup && (hasTimeText || hasAggressive);
}

function detectAsSeenOn(bodyText, html) {
  const seenOn = /\bas seen on\b|\bfeatured in\b|\btrusted by\b|\bin the press\b/i.test(bodyText);
  const logoArea = /(logo[-_ ]bar|press[-_ ]logos|featured[-_ ]logos)/i.test(html);
  return seenOn || logoArea;
}

function detectBrandMismatch(title, bodyText, domain) {
  const d = normalize(domain).split(" ").join("");
  const titleN = normalize(title);
  if (!titleN) return false;

  const words = titleN.split(" ").filter(w => w.length >= 4).slice(0, 4);
  if (!words.length) return false;

  const impliesOfficial =
    /\bofficial\b|\bauthorized\b|\bofficial store\b|\bauthorized retailer\b/i.test(titleN) ||
    /\bofficial\b|\bauthorized\b/i.test(bodyText.slice(0, 4000));

  if (!impliesOfficial) return false;

  const anyInDomain = words.some(w => d.includes(w));
  return !anyInDomain;
}

function detectCopyPastePolicy(bodyText) {
  const boilerplate = [
    /\bwe are not responsible for\b/i,
    /\bwe reserve the right to\b/i,
    /\ball sales are final\b/i,
    /\bshipping times are estimates\b/i,
    /\bnot liable for any damages\b/i
  ];
  let hits = 0;
  for (const re of boilerplate) if (re.test(bodyText)) hits++;
  return hits >= 2;
}

function detectSketchyPayments(bodyText) {
  const risky = /\b(gift card|wire transfer|western union|moneygram|crypto|bitcoin|usdt)\b/i.test(bodyText);
  const noRefund = /\bno refunds\b|\ball sales final\b/i.test(bodyText);
  return risky || (risky && noRefund);
}

// (Logo image analysis)
function analyzeLogoImages() {
  const pressWords = /\b(as seen on|featured in|press|media|trusted by|coverage)\b/i;
  const pressBrands = /(forbes|cnn|bbc|fox|cnbc|yahoo|usa[- ]today|new[- ]york[- ]times|nytimes|techcrunch|wired|bloomberg|wsj)/i;

  const sections = Array.from(document.querySelectorAll("section, div"));
  let best = { score: 0, imgCount: 0, brandHits: 0, hasPressText: false };

  for (const el of sections) {
    const txt = (el.innerText || "").slice(0, 2000);
    const hasPressText = pressWords.test(txt);
    if (!hasPressText) continue;

    const imgs = Array.from(el.querySelectorAll("img"));
    if (!imgs.length) continue;

    let brandHits = 0;
    for (const img of imgs) {
      const alt = (img.getAttribute("alt") || "");
      const src = (img.getAttribute("src") || "");
      const combined = `${alt} ${src}`.toLowerCase();
      if (pressBrands.test(combined)) brandHits++;
    }

    const score = imgs.length * 2 + brandHits * 4;
    if (score > best.score) best = { score, imgCount: imgs.length, brandHits, hasPressText: true };
  }

  const pageImgs = Array.from(document.querySelectorAll("img"));
  let globalBrandHits = 0;
  for (const img of pageImgs.slice(0, 120)) {
    const alt = (img.getAttribute("alt") || "");
    const src = (img.getAttribute("src") || "");
    if (pressBrands.test(`${alt} ${src}`)) globalBrandHits++;
  }

  const suspiciousPressWall =
    (best.hasPressText && best.imgCount >= 6 && best.brandHits >= 2) ||
    (best.hasPressText && best.imgCount >= 10) ||
    globalBrandHits >= 6;

  return {
    suspiciousPressWall,
    pressWallImgCount: best.imgCount,
    pressWallBrandHits: best.brandHits,
    globalBrandHits
  };
}

// (4) Checkout inspection with smart classification
function inspectCheckoutLinks() {
  const siteHost = location.hostname.replace(/^www\./i, "");
  const actionWords = /\b(checkout|pay now|payment|cart|buy now|place order|complete order)\b/i;

  const shorteners = new Set([
    "bit.ly", "tinyurl.com", "t.co", "rb.gy", "rebrand.ly", "cutt.ly", "shorturl.at"
  ]);

  const knownProcessors = [
    "paypal.com", "paypal.me",
    "stripe.com", "checkout.stripe.com",
    "shopify.com", "myshopify.com",
    "square.site", "squareup.com",
    "klarna.com", "afterpay.com",
    "pay.google.com", "apple.com"
  ];

  const anchors = Array.from(document.querySelectorAll("a[href]")).slice(0, 600);
  const forms = Array.from(document.querySelectorAll("form[action]")).slice(0, 200);

  const targetsRaw = [];

  for (const a of anchors) {
    const hay = `${(a.innerText || "").trim()} ${(a.getAttribute("aria-label") || "").trim()} ${(a.className || "").toString()}`.slice(0, 200);
    if (!actionWords.test(hay)) continue;

    const u = safeUrl(a.getAttribute("href"));
    if (!u) continue;
    targetsRaw.push({ kind: "link", url: u.href, host: u.hostname.replace(/^www\./i, "") });
  }

  for (const f of forms) {
    const u = safeUrl(f.getAttribute("action"));
    if (!u) continue;

    const idc = `${f.getAttribute("id") || ""} ${f.className || ""} ${(f.innerText || "").slice(0, 400)}`;
    if (!actionWords.test(idc)) continue;

    targetsRaw.push({ kind: "form", url: u.href, host: u.hostname.replace(/^www\./i, "") });
  }

  const uniq = new Map();
  for (const t of targetsRaw) {
    const key = `${t.kind}|${t.host}|${t.url}`;
    if (!uniq.has(key)) uniq.set(key, t);
  }
  const targets = Array.from(uniq.values()).slice(0, 25);

  let offDomainUnknown = 0;
  let offDomainKnown = 0;
  let shortenerHits = 0;

  const offDomainHosts = new Set();
  const shortenerHosts = new Set();
  const paymentHostsHit = new Set();

  function isKnownProcessorHost(h) {
    return knownProcessors.some(ph => h === ph || h.endsWith("." + ph));
  }

  for (const t of targets) {
    const h = (t.host || "").replace(/^www\./i, "");
    if (!h) continue;

    if (shorteners.has(h)) {
      shortenerHits++;
      shortenerHosts.add(h);
      continue;
    }

    const isKnown = isKnownProcessorHost(h);
    if (isKnown) paymentHostsHit.add(h);

    const isSame = sameRegistrableDomain(siteHost, h);

    if (!isSame) {
      offDomainHosts.add(h);
      if (isKnown) offDomainKnown++;
      else offDomainUnknown++;
    }
  }

  // Smarter suspiciousness: unknown off-domain checkout or shorteners are the big red flags.
  const suspiciousCheckout =
    shortenerHits > 0 ||
    offDomainUnknown >= 1 ||
    offDomainUnknown >= 2;

  return {
    suspiciousCheckout,
    targets,
    offDomainUnknown,
    offDomainKnown,
    shorteners: shortenerHits,
    offDomainHosts: Array.from(offDomainHosts),
    shortenerHosts: Array.from(shortenerHosts),
    paymentHostsHit: Array.from(paymentHostsHit)
  };
}

// (2) Rebalanced weights + (1) categories
function buildSignals(details) {
  const signals = [];
  const positives = [];

  // Category: identity (contact)
  const c = details.contact;
  if (!c.hasEmail && !c.hasPhone) signals.push({ category: "identity", strength: "weak", weight: 10, text: "No obvious email or phone number found on the page." });
  if (!c.hasContactPageLink) signals.push({ category: "identity", strength: "weak", weight: 6, text: "No obvious Contact/Support link detected." });
  if (!c.hasAddressWord) signals.push({ category: "identity", strength: "weak", weight: 4, text: "No obvious physical address indicators detected." });

  if (c.hasEmail || c.hasPhone) positives.push({ category: "identity", points: 6, text: "Contact method detected (email/phone)." });
  if (c.hasContactPageLink) positives.push({ category: "identity", points: 3, text: "Contact/Support link detected." });

  // Category: policy
  const p = details.policy;
  if (!p.hasPrivacy) signals.push({ category: "policy", strength: "weak", weight: 6, text: "No obvious Privacy Policy detected." });
  if (!p.hasTerms) signals.push({ category: "policy", strength: "weak", weight: 5, text: "No obvious Terms & Conditions detected." });
  if (!p.hasReturns && details.form.hasPaymentKeywords) signals.push({ category: "policy", strength: "strong", weight: 10, text: "Checkout/payment detected but no clear refund/returns policy." });

  if (p.hasPrivacy) positives.push({ category: "policy", points: 3, text: "Privacy policy detected." });
  if (p.hasTerms) positives.push({ category: "policy", points: 3, text: "Terms detected." });
  if (p.hasReturns) positives.push({ category: "policy", points: 4, text: "Refund/returns language detected." });

  // Category: intent (forms / credentials)
  if (details.form.hasPasswordField) signals.push({ category: "intent", strength: "strong", weight: 10, text: "Password field detected on this page. Be cautious entering credentials." });

  // Category: language (only if intent exists; handled earlier)
  for (const hit of details.pressureHits) {
    if (hit.strength === "strong") signals.push({ category: "language", strength: "strong", weight: 12, text: hit.text });
    else signals.push({ category: "language", strength: "weak", weight: 5, text: hit.text });
  }

  // Category: behavior (advanced)
  const a = details.advanced;
  if (a.hasCountdown) signals.push({ category: "behavior", strength: "weak", weight: 6, text: "Countdown/scarcity timer detected." });
  if (a.hasAsSeenOn) signals.push({ category: "behavior", strength: "weak", weight: 4, text: "\"As seen on\"/press section detected (verify authenticity)." });
  if (a.copyPastePolicy) signals.push({ category: "behavior", strength: "weak", weight: 6, text: "Policy text looks like boilerplate/copy-paste disclaimers." });
  if (a.brandMismatch) signals.push({ category: "brand", strength: "strong", weight: 14, text: "Possible brand/domain mismatch (page implies 'official' but domain doesn’t match)." });
  if (a.sketchyPayments) signals.push({ category: "payments", strength: "strong", weight: 16, text: "Sketchy payment indicators detected (crypto/gift cards/wire, etc.)." });

  // Category: logos
  if (details.logo?.suspiciousPressWall) {
    signals.push({
      category: "logos",
      strength: "weak",
      weight: 6,
      text: `Suspicious press-logo wall detected (images: ${details.logo.pressWallImgCount}, brand hits: ${details.logo.pressWallBrandHits}).`
    });
  }

  // Category: checkout (smart)
  const ch = details.checkout;
  if (ch?.suspiciousCheckout) {
    if (ch.shorteners > 0) {
      signals.push({ category: "checkout", strength: "strong", weight: 16, text: `Checkout uses URL shorteners: ${ch.shortenerHosts.join(", ") || "detected"}` });
    }
    if (ch.offDomainUnknown > 0) {
      signals.push({ category: "checkout", strength: "strong", weight: 16, text: `Checkout points off-site to unknown hosts: ${ch.offDomainHosts.join(", ") || "detected"}` });
    } else if (ch.offDomainKnown > 0) {
      // Known processors are NOT a red flag. Neutral-to-positive.
      positives.push({ category: "checkout", points: 4, text: `Checkout uses known payment processor(s): ${ch.paymentHostsHit.join(", ") || "detected"}` });
    }
  } else {
    // If checkout targets exist and are same-domain or known processor, slight trust.
    if (ch?.targets?.length && (ch.offDomainUnknown === 0)) {
      positives.push({ category: "checkout", points: 3, text: "Checkout routing looks normal (no unknown off-site targets detected)." });
    }
  }

  // (2) Cap weak-category noise: keep weak signals from dominating.
  // We do the capping in popup scoring, but keep signals raw here.

  return { signals, positives };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "ANALYZE_PAGE") return;

  try {
    const { title, bodyText, html } = textFromDoc();
    const domain = getDomain();

    const contact = findContactSignals(html, bodyText);
    const policy = findPolicySignals(bodyText, html);
    const form = findFormSignals(html);

    const intent = {
      hasCheckoutIntent: form.hasPaymentKeywords,
      hasAccountIntent: form.hasPasswordField
    };

    const pressureHits = findPressureSignals(bodyText, intent);

    const advanced = {
      hasCountdown: detectCountdownTimers(html, bodyText),
      hasAsSeenOn: detectAsSeenOn(bodyText, html),
      brandMismatch: detectBrandMismatch(title, bodyText, domain),
      copyPastePolicy: detectCopyPastePolicy(bodyText),
      sketchyPayments: detectSketchyPayments(bodyText)
    };

    const logo = analyzeLogoImages();
    const checkout = inspectCheckoutLinks();

    const details = { title, domain, contact, policy, form, intent, pressureHits, advanced, logo, checkout };
    const { signals, positives } = buildSignals(details);

    sendResponse({ signals, positives, details });
  } catch (e) {
    sendResponse({
      signals: [{ category: "other", strength: "weak", weight: 5, text: "On-page analysis failed." }],
      positives: [],
      details: {}
    });
  }
});