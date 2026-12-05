(() => {
  const $ = id => document.getElementById(id);
  const versions = Array.isArray(window.StudioRevisions)
    ? window.StudioRevisions.filter(entry => entry && typeof entry.id === "string" && entry.id)
    : [];
  if (!versions.length) {
    $("empty").hidden = false;
    return;
  }

  const dimensions = {wide: [1600, 900], classic: [1024, 768]};
  const svgNamespace = "http://www.w3.org/2000/svg";
  const title = entry => typeof entry.title === "string" && entry.title ? entry.title : entry.id;
  const viewer = $("viewer");
  let state, sides = {}, enlarged = "", size = "fit";

  function localPath(value, folder, extension) {
    if (typeof value !== "string") return null;
    const parts = value.split("/");
    if (parts.length !== 2 || parts[0] !== folder || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(parts[1])) return null;
    return parts[1].toLowerCase().endsWith(extension) ? value : null;
  }

  function stateFromHash() {
    const params = new URLSearchParams(location.hash.slice(1));
    const selected = versions.findIndex(entry => entry.id === params.get("v"));
    return {
      index: selected < 0 ? versions.length - 1 : selected,
      missing: Boolean(params.get("v") && selected < 0),
      ratio: params.get("ratio") === "classic" ? "classic" : "wide",
      rings: params.get("marks") !== "off"
    };
  }

  function hashFor(value) {
    const params = new URLSearchParams({v: versions[value.index].id, ratio: value.ratio});
    if (!value.rings) params.set("marks", "off");
    return "#" + params;
  }

  function navigate(change) {
    const next = {...state, ...change};
    if (next.index < 0 || next.index >= versions.length) return;
    const hash = hashFor(next);
    if (hash !== location.hash) {
      history.pushState(null, "", hash);
      render();
    }
  }

  function overlay(marks, width, height) {
    const svg = document.createElementNS(svgNamespace, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    if (Array.isArray(marks)) {
      for (const mark of marks) {
        if (!mark || ![mark.cx,mark.cy,mark.rx,mark.ry].every(Number.isFinite) || mark.rx <= 0 || mark.ry <= 0) continue;
        const ellipse = document.createElementNS(svgNamespace, "ellipse");
        for (const key of ["cx","cy","rx","ry"]) ellipse.setAttribute(key, String(mark[key]));
        svg.append(ellipse);
      }
    }
    return svg;
  }

  function picture(side) {
    const [width,height] = dimensions[state.ratio];
    const frame = document.createElement("span");
    frame.className = "shot-frame";
    frame.style.setProperty("--ratio", String(width/height));
    frame.style.setProperty("--native-width", width + "px");
    const path = localPath(side.entry.shots?.[state.ratio], "shots", ".png");
    function unavailable() {
      const message = document.createElement("span");
      message.className = "shot-unavailable";
      message.textContent = "此版本的截圖暫時無法載入。";
      frame.replaceChildren(message);
      const button = frame.closest("button");
      if (button) button.disabled = true;
    }
    if (!path) {
      unavailable();
      return frame;
    }
    const image = document.createElement("img");
    image.alt = `${side.label} · ${title(side.entry)}，${width} × ${height}`;
    image.width = width;
    image.height = height;
    image.draggable = false;
    image.addEventListener("error", unavailable, {once: true});
    image.src = path;
    frame.append(image, overlay(side.marks, width, height));
    return frame;
  }

  function figure(key) {
    const side = sides[key];
    const panel = document.createElement("figure");
    const caption = document.createElement("figcaption");
    const label = document.createElement("span");
    label.className = "side-label";
    label.textContent = side.label;
    const name = document.createElement("strong");
    name.textContent = title(side.entry);
    caption.append(label, name);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shot-button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", `放大查看${side.label}：${title(side.entry)}`);
    const frame = picture(side);
    button.disabled = !frame.querySelector("img");
    button.append(frame);
    button.addEventListener("click", () => {
      enlarged = key;
      size = "fit";
      drawViewer();
      viewer.showModal();
      $("close").focus({preventScroll: true});
    });
    panel.append(caption, button);
    return panel;
  }

  function applySize() {
    const canvas = $("viewer-canvas");
    canvas.classList.toggle("native", size === "native");
    canvas.scrollTo(0,0);
    viewer.querySelectorAll("[data-size]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.size === size));
    });
  }

  function drawViewer() {
    const side = sides[enlarged];
    if (!side) {
      if (viewer.open) viewer.close();
      return;
    }
    $("viewer-title").textContent = side.label + " · " + title(side.entry);
    $("viewer-canvas").replaceChildren(picture(side));
    applySize();
  }

  function synchronizeRings() {
    document.body.dataset.ringsVisible = String(state.rings);
    const available = Boolean($("comparison").querySelector("ellipse"));
    document.querySelectorAll("[data-rings]").forEach(button => {
      button.setAttribute("aria-pressed", String(state.rings));
      button.disabled = !available;
    });
  }

  function render() {
    const next = stateFromHash();
    $("missing").hidden = !next.missing;
    $("link-fallback").hidden = true;
    $("share-status").textContent = "";
    if (state && next.index === state.index && next.ratio === state.ratio) {
      state = next;
      synchronizeRings();
      return;
    }
    state = next;
    const entry = versions[state.index], previous = versions[state.index-1];
    const marks = entry.marks?.[state.ratio];
    sides = {after: {entry, label: previous ? "修改後" : "基準版本", marks: previous ? marks?.after : []}};
    if (previous) sides.before = {entry: previous, label: "修改前", marks: marks?.before};
    const comparison = $("comparison");
    comparison.classList.toggle("baseline", !previous);
    comparison.replaceChildren(...(previous ? [figure("before"), figure("after")] : [figure("after")]));
    $("version").value = entry.id;
    $("prev").disabled = !previous;
    $("next").disabled = state.index === versions.length - 1;
    document.querySelectorAll("[data-ratio]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.ratio === state.ratio));
    });
    const date = typeof entry.date === "string" ? entry.date : "";
    $("date").dateTime = date;
    $("date").textContent = date.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}).*$/, "$1 · $2");
    $("notes-title").textContent = previous ? "本版修改" : "版本說明";
    const notes = Array.isArray(entry.notes) ? entry.notes.filter(note => typeof note === "string" && note.trim()) : [];
    $("notes-list").replaceChildren(...notes.map(note => {
      const item = document.createElement("li");
      item.textContent = note;
      return item;
    }));
    const archive = localPath(entry.archive, "archive", ".html");
    $("archive").hidden = !archive;
    if (archive) $("archive").href = archive;
    else $("archive").removeAttribute("href");
    const pair = previous && localPath(`pairs/${entry.id}-${state.ratio}.png`, "pairs", ".png");
    $("download").hidden = !pair;
    if (pair) {
      $("download").href = pair;
      $("download").download = pair.split("/").at(-1);
      $("download").textContent = location.protocol === "file:" ? "開啟紅圈整圖" : "下載紅圈對照圖";
    } else $("download").removeAttribute("href");
    $("announce").textContent = title(entry) + "，" + (state.ratio === "classic" ? "4 比 3" : "16 比 9");
    document.title = `${title(entry)} · 版本對照 · AgentKernel Studio`;
    synchronizeRings();
    if (viewer.open) drawViewer();
  }

  for (const entry of [...versions].reverse()) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = title(entry);
    $("version").append(option);
  }
  $("version").addEventListener("change", event => navigate({index: versions.findIndex(v => v.id === event.target.value)}));
  $("prev").addEventListener("click", () => navigate({index: state.index-1}));
  $("next").addEventListener("click", () => navigate({index: state.index+1}));
  document.querySelectorAll("[data-ratio]").forEach(button => button.addEventListener("click", () => navigate({ratio: button.dataset.ratio})));
  document.querySelectorAll("[data-rings]").forEach(button => button.addEventListener("click", () => navigate({rings: !state.rings})));
  viewer.querySelectorAll("[data-size]").forEach(button => button.addEventListener("click", () => {
    size = button.dataset.size;
    applySize();
  }));
  $("close").addEventListener("click", () => viewer.close());
  $("copy-link").addEventListener("click", async () => {
    const link = location.protocol === "file:"
      ? new URL("https://kelvinchoi0404-max.github.io/AgentKernel-preview/studio-history/")
      : new URL(location.href);
    link.hash = hashFor(state);
    try {
      await navigator.clipboard.writeText(link.href);
      $("share-status").textContent = "已複製";
    } catch {
      const input = $("link-fallback");
      input.value = link.href;
      input.hidden = false;
      input.focus();
      input.select();
      $("share-status").textContent = "已選取連結，可直接複製。";
    }
  });
  window.addEventListener("hashchange", render);
  render();
  if (!location.hash) history.replaceState(null, "", hashFor(state));
  $("gallery").hidden = false;
})();
