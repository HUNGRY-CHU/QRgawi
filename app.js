(function () {
  "use strict";

  const state = {
    mode: "text",
    latestQr: null,
  };

  const els = {
    tabs: document.querySelectorAll(".mode-tab"),
    panes: document.querySelectorAll(".mode-pane"),
    inputText: document.getElementById("input-text"),
    chips: document.querySelectorAll(".chip"),
    wifiSsid: document.getElementById("wifi-ssid"),
    wifiAuth: document.getElementById("wifi-auth"),
    wifiPass: document.getElementById("wifi-pass"),
    wifiHidden: document.getElementById("wifi-hidden"),
    emailTo: document.getElementById("email-to"),
    emailSubject: document.getElementById("email-subject"),
    emailBody: document.getElementById("email-body"),
    telType: document.getElementById("tel-type"),
    telNumber: document.getElementById("tel-number"),
    smsBodyWrap: document.getElementById("sms-body-wrap"),
    smsBody: document.getElementById("sms-body"),
    paletteBtns: document.querySelectorAll(".palette-btn"),
    fg: document.getElementById("opt-fg"),
    fgHex: document.getElementById("opt-fg-hex"),
    bg: document.getElementById("opt-bg"),
    bgHex: document.getElementById("opt-bg-hex"),
    shape: document.getElementById("opt-shape"),
    ecl: document.getElementById("opt-ecl"),
    margin: document.getElementById("opt-margin"),
    marginVal: document.getElementById("opt-margin-val"),
    size: document.getElementById("opt-size"),
    transparent: document.getElementById("opt-transparent"),
    qrContainer: document.getElementById("qr-container"),
    qrEmpty: document.getElementById("qr-empty"),
    qrError: document.getElementById("qr-error"),
    metaVersion: document.getElementById("meta-version"),
    metaModules: document.getElementById("meta-modules"),
    metaBytes: document.getElementById("meta-bytes"),
    payloadText: document.getElementById("payload-text"),
    btnDownloadPng: document.getElementById("btn-download-png"),
    btnDownloadSvg: document.getElementById("btn-download-svg"),
    btnCopyPng: document.getElementById("btn-copy-png"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.textContent = "";
    }, 2600);
  }

  function escapeWifiField(val) {
    return val.replace(/([\\;,:"])/g, "\\$1");
  }

  function buildPayload() {
    if (state.mode === "text") {
      return els.inputText.value;
    }

    if (state.mode === "wifi") {
      const ssid = els.wifiSsid.value.trim();
      if (!ssid) return "";
      const auth = els.wifiAuth.value;
      const pass = auth === "nopass" ? "" : els.wifiPass.value;
      const hidden = els.wifiHidden.checked ? "true" : "false";
      return `WIFI:T:${auth};S:${escapeWifiField(ssid)};P:${escapeWifiField(pass)};H:${hidden};;`;
    }

    if (state.mode === "email") {
      const to = els.emailTo.value.trim();
      if (!to) return "";
      const params = new URLSearchParams();
      if (els.emailSubject.value.trim()) params.set("subject", els.emailSubject.value.trim());
      if (els.emailBody.value.trim()) params.set("body", els.emailBody.value.trim());
      const qs = params.toString();
      return qs ? `mailto:${to}?${qs}` : `mailto:${to}`;
    }

    if (state.mode === "tel") {
      const num = els.telNumber.value.trim();
      if (!num) return "";
      if (els.telType.value === "sms") {
        const body = els.smsBody.value.trim();
        return body ? `SMSTO:${num}:${body}` : `SMSTO:${num}`;
      }
      return `tel:${num}`;
    }

    return "";
  }

  function getRenderOptions() {
    return {
      fg: els.fg.value,
      bg: els.bg.value,
      transparent: els.transparent.checked,
      shape: els.shape.value,
      ecl: els.ecl.value,
      margin: Number(els.margin.value),
      pxSize: Number(els.size.value),
    };
  }

  function buildSvgString(qr, opts) {
    const total = qr.size + opts.margin * 2;
    const parts = [];
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision">`
    );
    if (!opts.transparent) {
      parts.push(`<rect width="${total}" height="${total}" fill="${opts.bg}"/>`);
    }

    if (opts.shape === "square") {
      let d = "";
      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            d += `M${c + opts.margin},${r + opts.margin}h1v1h-1z`;
          }
        }
      }
      parts.push(`<path d="${d}" fill="${opts.fg}"/>`);
    } else if (opts.shape === "rounded") {
      const rects = [];
      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            const x = c + opts.margin + 0.04;
            const y = r + opts.margin + 0.04;
            rects.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="0.92" height="0.92" rx="0.24"/>`);
          }
        }
      }
      parts.push(`<g fill="${opts.fg}">${rects.join("")}</g>`);
    } else {
      // dots
      const circles = [];
      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            const cx = (c + opts.margin + 0.5).toFixed(2);
            const cy = (r + opts.margin + 0.5).toFixed(2);
            circles.push(`<circle cx="${cx}" cy="${cy}" r="0.44"/>`);
          }
        }
      }
      parts.push(`<g fill="${opts.fg}">${circles.join("")}</g>`);
    }

    parts.push("</svg>");
    return parts.join("");
  }

  function render() {
    const payload = buildPayload();
    const opts = getRenderOptions();

    els.fgHex.textContent = opts.fg.toUpperCase();
    els.bgHex.textContent = opts.bg.toUpperCase();
    els.marginVal.textContent = String(opts.margin);
    els.payloadText.textContent = payload || "(비어 있음)";

    if (!payload) {
      state.latestQr = null;
      els.qrContainer.innerHTML = "";
      els.qrContainer.hidden = true;
      els.qrEmpty.hidden = false;
      els.qrError.hidden = true;
      els.metaVersion.textContent = "Version -";
      els.metaModules.textContent = "- × -";
      els.metaBytes.textContent = "0 bytes";
      setActionDisabled(true);
      return;
    }

    try {
      const qr = window.QRgawiEngine.generate(payload, opts.ecl);
      state.latestQr = qr;
      const svg = buildSvgString(qr, opts);
      els.qrContainer.innerHTML = svg;
      els.qrContainer.hidden = false;
      els.qrEmpty.hidden = true;
      els.qrError.hidden = true;
      els.metaVersion.textContent = `Version ${qr.version}`;
      els.metaModules.textContent = `${qr.size} × ${qr.size}`;
      els.metaBytes.textContent = `${qr.byteLength} bytes`;
      setActionDisabled(false);
    } catch (err) {
      state.latestQr = null;
      els.qrContainer.innerHTML = "";
      els.qrContainer.hidden = true;
      els.qrEmpty.hidden = true;
      els.qrError.hidden = false;
      els.qrError.textContent = err.message || "QR 코드를 생성할 수 없습니다.";
      setActionDisabled(true);
    }
  }

  function setActionDisabled(disabled) {
    els.btnDownloadPng.disabled = disabled;
    els.btnDownloadSvg.disabled = disabled;
    els.btnCopyPng.disabled = disabled;
  }

  function renderToCanvasBlob(qr, opts) {
    return new Promise((resolve, reject) => {
      const svgStr = buildSvgString(qr, opts);
      const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = opts.pxSize;
        canvas.height = opts.pxSize;
        const ctx = canvas.getContext("2d");
        if (!opts.transparent) {
          ctx.fillStyle = opts.bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("PNG 변환에 실패했습니다."));
        }, "image/png");
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("SVG 이미지 렌더링에 실패했습니다."));
      };
      img.src = url;
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Tab switching
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const mode = tab.dataset.mode;
      state.mode = mode;
      els.tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });
      els.panes.forEach((pane) => {
        pane.classList.toggle("is-active", pane.dataset.pane === mode);
      });
      render();
    });
  });

  // Sample chips
  els.chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      els.inputText.value = chip.dataset.sample;
      render();
    });
  });

  // Wi-Fi auth toggle
  els.wifiAuth.addEventListener("change", () => {
    els.wifiPass.disabled = els.wifiAuth.value === "nopass";
    render();
  });

  // Tel/SMS toggle
  els.telType.addEventListener("change", () => {
    els.smsBodyWrap.hidden = els.telType.value !== "sms";
    render();
  });

  // Palette presets
  els.paletteBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      els.fg.value = btn.dataset.fg;
      els.bg.value = btn.dataset.bg;
      els.transparent.checked = false;
      render();
    });
  });

  // Live input listeners
  [
    els.inputText,
    els.wifiSsid,
    els.wifiAuth,
    els.wifiPass,
    els.wifiHidden,
    els.emailTo,
    els.emailSubject,
    els.emailBody,
    els.telType,
    els.telNumber,
    els.smsBody,
    els.fg,
    els.bg,
    els.shape,
    els.ecl,
    els.margin,
    els.size,
    els.transparent,
  ].forEach((el) => {
    el.addEventListener("input", render);
    el.addEventListener("change", render);
  });

  // Downloads & Copy
  els.btnDownloadSvg.addEventListener("click", () => {
    if (!state.latestQr) return;
    const svg = buildSvgString(state.latestQr, getRenderOptions());
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    triggerDownload(blob, "qrgawi.svg");
    showToast("SVG 파일을 다운로드했습니다.");
  });

  els.btnDownloadPng.addEventListener("click", async () => {
    if (!state.latestQr) return;
    try {
      const blob = await renderToCanvasBlob(state.latestQr, getRenderOptions());
      triggerDownload(blob, "qrgawi.png");
      showToast("PNG 파일을 다운로드했습니다.");
    } catch (err) {
      showToast(err.message);
    }
  });

  els.btnCopyPng.addEventListener("click", async () => {
    if (!state.latestQr) return;
    if (!navigator.clipboard || !window.ClipboardItem) {
      showToast("이 브라우저는 이미지 클립보드 복사를 지원하지 않습니다.");
      return;
    }
    try {
      const blob = await renderToCanvasBlob(state.latestQr, getRenderOptions());
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("QR 이미지를 클립보드에 복사했습니다.");
    } catch (err) {
      showToast("복사에 실패했습니다. PNG 다운로드를 이용해 주세요.");
    }
  });

  render();
})();
