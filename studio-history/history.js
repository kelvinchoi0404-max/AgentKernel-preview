(() => {
  const $ = id => document.getElementById(id);
  const versions = Array.isArray(window.StudioRevisions)
    ? window.StudioRevisions.filter(entry => entry && typeof entry.id === "string" && entry.id)
    : [];
  if (!versions.length) {
    $("empty").hidden = false;
    return;
  }

  const dimensions = {wide: [1600,900], classic: [1024,768]};
  const title = entry => typeof entry.title === "string" && entry.title ? entry.title : entry.id;
  const sections = new Map();
  const viewer = $("viewer");
  let ratio, rings, size = "fit";

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function localPath(value, folder, extension) {
    if (typeof value !== "string") return null;
    const parts = value.split("/");
    if (parts.length !== 2 || parts[0] !== folder || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(parts[1])) return null;
    return parts[1].toLowerCase().endsWith(extension) ? value : null;
  }

  function versionHash(id) {
    const params = new URLSearchParams({v: id, ratio});
    if (!rings) params.set("marks","off");
    return "#" + params;
  }

  function overlay(marks, width, height) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns,"svg");
    svg.setAttribute("aria-hidden","true");
    svg.setAttribute("viewBox",`0 0 ${width} ${height}`);
    for (const mark of Array.isArray(marks) ? marks : []) {
      if (!mark || ![mark.cx,mark.cy,mark.rx,mark.ry].every(Number.isFinite) || mark.rx <= 0 || mark.ry <= 0) continue;
      const ellipse = document.createElementNS(ns,"ellipse");
      for (const key of ["cx","cy","rx","ry"]) ellipse.setAttribute(key,String(mark[key]));
      svg.append(ellipse);
    }
    return svg;
  }

  function shot(source, lazy) {
    const {width,height,path,alt,marks} = source;
    const frame = el("span","shot-frame");
    frame.style.setProperty("--ratio",String(width/height));
    frame.style.setProperty("--native-width",width + "px");
    function unavailable() {
      frame.replaceChildren(el("span","shot-unavailable","此版本的截圖暫時無法載入。"));
      const opener = frame.closest("button");
      if (opener) opener.disabled = true;
    }
    if (path) {
      const image = el("img");
      image.alt = alt;
      image.width = width;
      image.height = height;
      image.loading = lazy ? "lazy" : "eager";
      image.draggable = false;
      image.addEventListener("error",unavailable,{once:true});
      image.src = path;
      frame.append(image,overlay(marks,width,height));
    } else unavailable();
    return frame;
  }

  function applySize() {
    const canvas = $("viewer-canvas");
    canvas.classList.toggle("native",size === "native");
    canvas.scrollTo(0,0);
    viewer.querySelectorAll("[data-size]").forEach(button => {
      button.setAttribute("aria-pressed",String(button.dataset.size === size));
    });
  }

  function shotButton(source, heading, label) {
    const button = el("button","shot-button");
    button.type = "button";
    button.setAttribute("aria-haspopup","dialog");
    button.setAttribute("aria-label",label);
    const frame = shot(source,true);
    button.disabled = !frame.querySelector("img");
    button.append(frame);
    button.addEventListener("click",() => {
      size = "fit";
      $("viewer-title").textContent = heading;
      $("viewer-canvas").replaceChildren(shot(source,false));
      applySize();
      button.focus({preventScroll:true});
      viewer.showModal();
      $("close").focus({preventScroll:true});
    });
    return button;
  }

  function figure(side) {
    const panel = el("figure");
    const caption = el("figcaption");
    caption.append(el("span","side-label",side.label));
    if (side.label === "修改前") caption.append(el("span","side-title",title(side.entry)));
    const [width,height] = dimensions[ratio];
    const heading = side.label + " · " + title(side.entry);
    const source = {
      path:side.path, width,height,marks:side.marks,
      alt:`${heading}，${width} × ${height}`
    };
    panel.append(caption,shotButton(source,heading,`放大${side.label}截圖，${title(side.entry)}`));
    return panel;
  }

  function fillScreens(part) {
    const {entry,previous,comparison,download} = part;
    const marks = entry.marks?.[ratio];
    const shotPath = (revision, side) => entry.comparisonShots === undefined
      ? localPath(revision.shots?.[ratio],"shots",".png")
      : localPath(entry.comparisonShots?.[ratio]?.[side],"cases",".png");
    const panels = [];
    if (previous) panels.push(figure({entry:previous,label:"修改前",marks:marks?.before,path:shotPath(previous,"before")}));
    panels.push(figure({entry,label:previous ? "修改後" : "基準截圖",marks:previous ? marks?.after : [],path:shotPath(entry,"after")}));
    comparison.replaceChildren(...panels);
    if (part.example) {
      const detail = entry.example[ratio];
      part.example.hidden = !detail;
      if (detail) {
        const source = {
          path:localPath(detail.image,"examples",".png"), width:detail.width,height:detail.height,
          marks:detail.marks,alt:entry.example.alt
        };
        const heading = entry.example.title;
        part.example.replaceChildren(el("figcaption","side-label",heading),shotButton(source,heading,`放大${heading}`));
      }
    }
    if (part.video) {
      part.video.poster = localPath(entry.shots[ratio],"shots",".png");
      part.video.src = localPath(entry.demo[ratio],"clips",".mp4");
      [part.video.width,part.video.height] = dimensions[ratio];
    }
    const file = previous
      ? localPath(`pairs/${entry.id}-${ratio}.png`,"pairs",".png")
      : localPath(entry.shots?.[ratio],"shots",".png");
    download.hidden = !file;
    if (file) {
      download.href = file;
      download.download = file.split("/").at(-1);
    } else download.removeAttribute("href");
  }

  async function share(part) {
    const link = location.protocol === "file:"
      ? new URL("https://kelvinchoi0404-max.github.io/AgentKernel-preview/studio-history/")
      : new URL(location.href);
    link.hash = versionHash(part.entry.id);
    try {
      await navigator.clipboard.writeText(link.href);
      part.status.textContent = "已複製";
    } catch {
      part.fallback.value = link.href;
      part.fallback.hidden = false;
      part.fallback.focus();
      part.fallback.select();
      part.status.textContent = "已選取連結，可直接複製。";
    }
  }

  function section(entry,index) {
    const node = el("section","revision");
    node.id = "revision-" + entry.id;
    const head = el("header","revision-head");
    const metadata = el("div","revision-meta");
    const heading = el("h2");
    heading.id = "heading-" + entry.id;
    node.setAttribute("aria-labelledby",heading.id);
    const permalink = el("a","version-anchor",title(entry));
    heading.append(permalink);
    const date = el("time");
    if (typeof entry.date === "string") {
      date.dateTime = entry.date;
      date.textContent = entry.date.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}).*$/,"$1 · $2");
    }
    metadata.append(heading,date);
    const actions = el("div","revision-actions");
    const archive = localPath(entry.archive,"archive",".html");
    if (archive) {
      const link = el("a","archive-link","開啟此版工作台");
      link.href = archive;
      actions.append(link);
    }
    const downloadText = index ? ["開啟紅圈整圖","下載紅圈對照圖"] : ["開啟原稿截圖","下載原稿截圖"];
    const download = el("a","download",downloadText[location.protocol === "file:" ? 0 : 1]);
    const copy = el("button","copy-link","複製此版連結");
    copy.type = "button";
    const status = el("span","share-status");
    status.setAttribute("role","status");
    const fallback = el("input","share-fallback");
    fallback.setAttribute("aria-label","版本連結");
    fallback.hidden = true;
    fallback.readOnly = true;
    actions.append(download,copy,status,fallback);
    head.append(metadata,actions);
    const notes = el("ul","revision-notes");
    const actual = Array.isArray(entry.notes) ? entry.notes.filter(note => typeof note === "string" && note.trim()) : [];
    for (const note of actual.length ? actual : ["此版本尚未附上修改說明。"]) notes.append(el("li","",note));
    const comparison = el("div",index ? "comparison" : "comparison baseline");
    node.append(head,notes,comparison);
    if (Array.isArray(entry.sources)) {
      const sources = el("p","revision-sources");
      sources.append(el("span","","館藏來源"));
      for (const source of entry.sources) {
        if (!source || typeof source.label !== "string" || !source.label.trim() || typeof source.href !== "string") continue;
        const href = localPath(source.href,"documents",".jpg") || (source.href.startsWith("https://") && source.href);
        if (!href) continue;
        const link = el("a","",source.label);
        link.href = href;
        sources.append(link);
      }
      if (sources.childElementCount > 1) notes.after(sources);
    }
    const example = entry.example && el("figure","detail-example");
    if (example) node.append(example);
    let video;
    if (entry.demo) {
      const demo = el("figure","motion-demo");
      video = el("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "none";
      video.setAttribute("aria-label",entry.demo.caption);
      demo.append(el("figcaption","side-label",entry.demo.caption),video);
      node.append(demo);
    }
    const part = {entry,previous:versions[index-1],node,comparison,example,video,permalink,download,status,fallback};
    sections.set(entry.id,part);
    copy.addEventListener("click",() => share(part));
    return node;
  }

  function applyOptions(nextRatio,nextRings) {
    const redraw = ratio !== nextRatio;
    ratio = nextRatio;
    rings = nextRings;
    document.body.dataset.ringsVisible = String(rings);
    for (const part of sections.values()) {
      if (redraw) fillScreens(part);
      part.permalink.href = versionHash(part.entry.id);
      part.status.textContent = "";
      part.fallback.hidden = true;
    }
    document.querySelectorAll("[data-ratio]").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.ratio === ratio)));
    document.querySelectorAll("[data-rings]").forEach(b => {
      b.setAttribute("aria-pressed",String(rings));
      b.disabled = !document.querySelector(".revision ellipse");
    });
  }

  function readingPosition() {
    const guide = document.querySelector(".mast").getBoundingClientRect().height + 16;
    const part = [...sections.values()].find(item => item.node.getBoundingClientRect().bottom > guide) || sections.get(versions.at(-1).id);
    const rect = part.node.getBoundingClientRect();
    return {part,guide,fraction:(guide-rect.top)/Math.max(1,rect.height),top:scrollY === 0};
  }

  function changeOptions(nextRatio,nextRings) {
    if (nextRatio === ratio && nextRings === rings) return;
    const place = readingPosition();
    applyOptions(nextRatio,nextRings);
    const rect = place.part.node.getBoundingClientRect();
    window.scrollTo(0,place.top ? 0 : scrollY + rect.top + place.fraction*rect.height - place.guide);
    history.replaceState(history.state,"",versionHash(place.part.entry.id));
  }

  function openHash() {
    const visited = history.state?.studioHistoryVisited;
    const params = new URLSearchParams(location.hash.slice(1));
    const id = params.get("v"), part = sections.get(id);
    $("missing").hidden = !id || Boolean(part);
    if (viewer.open) viewer.close();
    applyOptions(params.get("ratio") === "classic" ? "classic" : "wide",params.get("marks") !== "off");
    // On Back and Forward the browser restores the previous reading position after popstate.
    if (visited) return;
    history.replaceState({...history.state,studioHistoryVisited:true},"");
    if (part) {
      const top = scrollY + part.node.getBoundingClientRect().top - document.querySelector(".mast").getBoundingClientRect().height;
      window.scrollTo(0,Math.max(0,top));
    } else window.scrollTo(0,0);
  }

  $("timeline").append(...versions.map(section));
  $("controls").hidden = false;
  document.querySelectorAll("[data-ratio]").forEach(b => b.addEventListener("click",() => changeOptions(b.dataset.ratio,rings)));
  document.querySelectorAll("[data-rings]").forEach(b => b.addEventListener("click",() => changeOptions(ratio,!rings)));
  viewer.querySelectorAll("[data-size]").forEach(b => b.addEventListener("click",() => {
    size = b.dataset.size;
    applySize();
  }));
  $("close").addEventListener("click",() => viewer.close());
  window.addEventListener("popstate",openHash);
  openHash();
})();
