import React, { useEffect, useRef, useState } from "react";
import RelayLogo from "./RelayLogo";
import "./relayMark.css";

export const MOTION_KEY = "rc:login:motion-paused";
export const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// The same palette and outlines as public/rc-relay-v1*.svg.
const palettes = {
  horizon: ["#143F34", "#FAF0DA", "#E1E9C6", "#C9AEDD"],
  index: ["#E8ECD9", "#304734", "#526944", "#79578D"],
  aperture: ["#17354B", "#F1F5E9", "#9AD2D0", "#CDADE0"],
  suture: ["#E7EEED", "#2D3D42", "#50666A", "#815B89"],
  fold: ["#503B5D", "#FFF2E5", "#EEDCF3", "#C9A4D6"],
};

function createArtwork() {
  return {
    r: new Path2D("M34 72 H85 C112 72 130 85 130 106 C130 125 119 139 103 144 L138 185 H111 L71 137 L74 126 H85 C100 126 107 120 107 108 C107 98 100 92 86 92 H57 V185 H34 Z"),
    pen: new Path2D("M45 191 V82 H86 C132 82 132 136 85 136 H80 L126 191"),
    c: new Path2D("M222 88 L208 104 C201 97 191 92 179 92 C158 92 143 108 143 129 C143 149 157 164 177 164 C190 164 200 157 209 148 L225 163 C214 177 198 187 177 187 C143 187 119 163 119 130 C119 96 143 69 177 69 C196 69 210 76 222 88 Z"),
    tip: new Path2D("M222 88 L208 104 L198 96 L207 77 Q215 81 222 88 Z"),
    seam: new Path2D("M103 143 L131 177"),
    leg: new Path2D("M88 144 L104 144 L138 185 H111 L80 147 Z"),
  };
}

const ramp = (t, start, duration) => Math.max(0, Math.min(1, (t - start) / duration));
function smooth(t, start, duration) {
  const p = ramp(t, start, duration);
  return p * p * (3 - 2 * p);
}

// Original RC Relay loop, 110 frames at 25 fps. Render in the SVG viewBox.
function paint(g, art, [ink, cream, sage, lilac], frame) {
  const t = frame * 0.04;
  const writing = t >= 1.6;
  const progress = writing ? ramp(t, 1.58, 1.39) : 1 - ramp(t, 0.41, 1.1);
  const r = 1 - (1 - ramp(progress, 0.01, 0.87)) ** 4;
  const c = smooth(progress, 0.16, 0.81);
  g.fillStyle = ink;
  g.fillRect(0, 0, 256, 256);
  g.save();
  g.translate(128, 128);
  const scale = writing ? 1 + Math.sin(Math.PI * progress) * 0.03 : 1;
  g.scale(scale, scale);
  g.translate(-1, 4);
  g.scale(0.99, 0.99);
  g.translate(-128, -128);
  g.lineJoin = "round";
  if (r > 0 && r < 0.999) {
    g.save();
    g.clip(art.r);
    g.strokeStyle = cream;
    g.lineWidth = 33;
    g.setLineDash([380 * r, 440]);
    g.stroke(art.pen);
    g.restore();
  } else if (r >= 0.999) {
    g.fillStyle = cream;
    g.fill(art.r);
  }
  if (c > 0) {
    g.save();
    const end = 0.41 + 5.22 * c;
    if (c < 0.999) {
      g.beginPath();
      g.moveTo(177, 128);
      g.arc(177, 128, 105, 0.41, end);
      g.clip();
    }
    g.lineWidth = 8;
    g.strokeStyle = ink;
    g.stroke(art.c);
    g.fillStyle = sage;
    g.fill(art.c);
    g.fillStyle = lilac;
    g.fill(art.tip);
    if (c < 0.931) {
      g.clip(art.c);
      g.beginPath();
      g.arc(177, 128, 47, end - 0.28, end);
      g.strokeStyle = lilac;
      g.lineWidth = 36;
      g.stroke();
    }
    g.restore();
  }
  if (progress > 0.56) {
    g.globalAlpha = smooth(progress, 0.56, 0.25);
    g.lineWidth = 7;
    g.strokeStyle = ink;
    g.stroke(art.seam);
    g.fillStyle = cream;
    g.fill(art.leg);
  }
  g.restore();

  // The tip detaches from C and traces a cubic arc back to the foot of R.
  if (t > 0.57 && !writing) {
    g.save();
    g.fillStyle = lilac;
    const opacity = smooth(t, 0.57, 0.14) * (1 - smooth(t, 1.46, 0.2));
    for (let i = 23; i >= 0; i--) {
      const k = smooth(t - i * 0.008, 0.61, 0.92);
      const j = 1 - k;
      const x = 215 * j ** 3 + 3 * 169 * j * j * k + 3 * 62 * j * k * k + 46 * k ** 3;
      const y = 166 * j ** 3 + 3 * 223 * j * j * k + 3 * 227 * j * k * k + 188 * k ** 3;
      g.globalAlpha = (1 - i / 24) ** 1.48 * opacity;
      g.beginPath();
      g.arc(x, y, 9.6 * (1 - 0.68 * i / 24), 0, 2 * Math.PI);
      g.fill();
    }
    g.restore();
  }
}

// Preserve the static image, accessible name and hit area. Only the visible
// copy gets a canvas and a clock, and neither can restart on a theme change.
export default function RelayMark({ play = false, theme, ...props }) {
  const [active, setActive] = useState(play);
  const overlay = useRef(null);
  const initialTheme = useRef(theme);
  useEffect(() => {
    if (!active) return;
    const stop = () => setActive(false);
    if (!play || document.hidden || !window.Path2D) return stop();
    if (!theme) return; // First visit may still be resolving a colour.
    initialTheme.current ??= theme;
    if (initialTheme.current !== theme) return stop();
    const media = window.matchMedia(MOTION_QUERY);
    if (media.matches) return stop();
    try {
      if (window.localStorage.getItem(MOTION_KEY) === "1") return stop();
    } catch { return stop(); }
    const canvas = overlay.current;
    const image = canvas.previousElementSibling;
    const style = getComputedStyle(image);
    if (!image.offsetWidth || style.visibility !== "visible") return stop();
    const g = canvas.getContext("2d");
    if (!g) return stop();
    canvas.style.borderRadius = style.borderRadius;
    canvas.style.outline = style.outline;
    canvas.style.outlineOffset = style.outlineOffset;
    const art = createArtwork();
    const colors = palettes[image.dataset.relayTheme];
    let previous = -1;
    let id;
    const start = performance.now();
    function draw(now) {
      const frame = Math.floor((now - start) / 40);
      if (frame !== previous && frame >= 11 && frame < 75) {
        paint(g, art, colors, frame);
        previous = frame;
      }
      // The final 35 frames hold the full mark. Use the underlying SVG.
      if (frame >= 75) return stop();
      id = requestAnimationFrame(draw);
    }
    function sync(event) {
      if (event.key === MOTION_KEY && event.newValue === "1") stop();
    }
    media.addEventListener("change", stop);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", stop);
    id = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(id);
      media.removeEventListener("change", stop);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [active, play, theme]);

  return <span className="relay-mark">
    <RelayLogo {...props} theme={theme} />
    {active && play && <canvas ref={overlay} width="256" height="256" aria-hidden="true" />}
  </span>;
}
