const sbInput = document.getElementById("sbKey");
const vtInput = document.getElementById("vtKey");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const toggleBtn = document.getElementById("toggleBtn");

function setStatus(msg, isWarn = false) {
  statusEl.textContent = msg || "";
  statusEl.style.color = isWarn ? "#c60" : "#0b6";
  if (msg) setTimeout(() => (statusEl.textContent = ""), 2500);
}

function setHint(msg) {
  hintEl.textContent = msg || "";
}

function loadKeys() {
  chrome.storage.local.get(["SAFE_BROWSING_KEY", "VT_KEY"], (res) => {
    sbInput.value = res.SAFE_BROWSING_KEY || "";
    vtInput.value = res.VT_KEY || "";

    if (!sbInput.value && !vtInput.value) {
      setHint("Reputation checks are currently OFF. Add one or both keys to enable them.");
    } else {
      setHint("");
    }
  });
}

document.getElementById("saveBtn").addEventListener("click", () => {
  const sb = sbInput.value.trim();
  const vt = vtInput.value.trim();

  chrome.storage.local.set(
    {
      SAFE_BROWSING_KEY: sb,
      VT_KEY: vt
    },
    () => {
      setStatus("Saved.");
      if (!sb && !vt) setHint("Reputation checks are OFF. Add one or both keys to enable them.");
      else setHint("");
    }
  );
});

document.getElementById("clearBtn").addEventListener("click", () => {
  chrome.storage.local.remove(["SAFE_BROWSING_KEY", "VT_KEY"], () => {
    sbInput.value = "";
    vtInput.value = "";
    setStatus("Cleared.");
    setHint("Reputation checks are OFF. Add one or both keys to enable them.");
  });
});

toggleBtn.addEventListener("click", () => {
  const showing = sbInput.type === "text";
  sbInput.type = showing ? "password" : "text";
  vtInput.type = showing ? "password" : "text";
  toggleBtn.textContent = showing ? "Show" : "Hide";
});

loadKeys();