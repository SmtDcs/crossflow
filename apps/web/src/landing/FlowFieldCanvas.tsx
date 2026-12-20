import { useEffect, useRef } from "react";

const tau = 2 * Math.PI;
const jade = "#00634e",
  paper = "#fbfaf7";

// Render the engraved plate once per resize. All distances use a 500-unit die.
function engrave(diameter: number) {
  const plate = document.createElement("canvas");
  plate.width = plate.height = Math.ceil(diameter);
  const c = plate.getContext("2d")!;
  c.scale(diameter / 500, diameter / 500);
  c.translate(250, 250);
  c.strokeStyle = jade;
  function ring(r: number, weight: number, fill?: string) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.lineWidth = weight;
    c.stroke();
  }
  // Each layer is a family of phase-shifted polar curves.
  function lace(
    radius: number,
    depth: number,
    petals: number,
    lines: number,
    twist: number,
    weight: number,
  ) {
    c.lineWidth = weight;
    for (let i = 0; i < lines; i++) {
      const phase = (tau * i) / lines;
      c.beginPath();
      for (let n = 0; n <= 720; n++) {
        const a = (tau * n) / 720;
        const t = petals * a + phase;
        const r =
          radius + depth * (0.63 * Math.cos(t) + 0.37 * Math.cos(phase));
        const theta = a + twist * Math.sin(t - phase * 2);
        c.lineTo(r * Math.cos(theta), r * Math.sin(theta));
      }
      c.closePath();
      c.stroke();
    }
  }
  c.globalAlpha = 0.55;
  ring(247, 0.65);
  for (let i = 0; i < 180; i++) {
    c.rotate(tau / 180);
    c.fillStyle = jade;
    c.fillRect(-0.4, 238, 0.8, i % 5 ? 3 : 8);
  }
  c.globalAlpha = 1;
  ring(233, 0.7, paper);
  ring(230, 1.4);
  lace(191, 37, 18, 48, 0.033, 0.66);
  ring(152, 1);
  ring(149, 0.7);
  lace(130, 17, 36, 22, 0.015, 0.76);
  ring(111, 2);
  ring(107, 0.85, paper);
  c.fillStyle = jade;
  for (let j = 0; j < 2; j++) {
    c.save();
    const letters = j ? "U S D C   /   E U R C" : "C R O S S F L O W";
    c.font = "bold 12px monospace";
    c.textAlign = "center";
    for (let k = 0; k < letters.length; k++) {
      c.save();
      c.rotate((k - (letters.length - 1) / 2) * (j ? -0.116 : 0.14));
      c.fillText(letters[k], 0, j ? 97 : -89);
      c.restore();
    }
    c.restore();
  }
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * 94, 0);
    c.rotate(Math.PI / 4);
    c.fillRect(-3, -3, 6, 6);
    c.restore();
  }
  ring(81, 0.8);
  ring(78, 1);
  lace(68, 9, 24, 18, 0.024, 0.48);
  ring(58, 0.9, jade);
  c.strokeStyle = paper;
  ring(55, 0.6);
  for (const dir of [-1, 1]) {
    c.save();
    c.scale(1, dir);
    c.lineWidth = 4;
    for (let n = -1; n <= 1; n++) {
      c.beginPath();
      c.moveTo(-36, -17 + 7 * n);
      c.bezierCurveTo(-5, -17 + 7 * n, 5, 17 + 7 * n, 36, 17 + 7 * n);
      c.stroke();
    }
    c.restore();
  }
  return plate;
}

export default function FlowFieldCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const c = ctx;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let pendingPlate = 0,
      frame = 0,
      visible = true,
      x = 0,
      y = 0,
      px = 0,
      py = 0,
      w = 0,
      h = 0,
      d = 0,
      plate: HTMLCanvasElement;
    function draw(time: number) {
      const t = still.matches ? 0 : time * 0.0004;
      const mobile = w < 760;
      px += (x - px) * 0.045;
      py += (y - py) * 0.045;
      const cx = w * (mobile ? 0.5 : 0.732) + (still.matches ? 0 : px * 9);
      const cy =
        h * (mobile ? (h < 790 ? 0.562 : 0.592) : h < 800 ? 0.45 : 0.466) +
        (still.matches ? 0 : py * 9 + scrollY * 0.085);
      c.clearRect(0, 0, w, h);
      c.save();
      c.translate(cx, cy);
      // Opposing currents pass under the same register, with a finer counter-wave.
      for (const dir of [-1, 1]) {
        const length = dir < 0 ? cx : w - cx;
        const amp = d * (mobile ? 0.45 : 0.52);
        c.save();
        c.scale(dir, dir);
        c.strokeStyle = dir < 0 ? jade : "#d34a2b";
        for (let i = 0; i < 88; i++) {
          const u = i / 87,
            phase = t * dir + u * 3.7;
          const spread = amp * (u - 0.5);
          const wave = amp * Math.sin(phase) * 0.115;
          c.globalAlpha = i < 62 ? 0.52 : 0.23;
          c.lineWidth = i % 6 === 0 ? 1 : 0.7;
          c.beginPath();
          c.moveTo(0, spread * 0.1);
          if (dir < 0 && !mobile) {
            c.bezierCurveTo(
              length * 0.24,
              spread * 1.2 + wave,
              length * 0.22,
              -amp * 1.17 + spread * 0.35 + wave,
              length * 0.47,
              -amp * 0.98 + wave + spread * 0.35,
            );
            c.bezierCurveTo(
              length * 0.72,
              -amp * 0.75 + spread * 0.6,
              length * 0.83,
              -amp * 1.32 + spread + wave,
              length + 5,
              -amp * 0.55 + spread * 0.88 + wave,
            );
          } else {
            c.bezierCurveTo(
              length * 0.42,
              spread - wave,
              length * 0.6,
              amp * 1.22 + spread * 0.85 + wave,
              length + 4,
              -amp * 0.14 + spread * 1.35 + wave,
            );
          }
          c.stroke();
        }
        c.restore();
      }
      c.drawImage(plate, -d / 2, -d / 2, d, d);
      c.restore();
      if (!still.matches && visible) frame = requestAnimationFrame(draw);
    }
    function render() {
      cancelAnimationFrame(frame);
      if (visible && plate) draw(performance.now());
    }
    const resize = new ResizeObserver(() => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      const scale = Math.min(1.5, devicePixelRatio);
      canvas.width = w * scale;
      canvas.height = h * scale;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      d =
        w < 760
          ? Math.min(w * 0.65, h * (h < 790 ? 0.28 : 0.31))
          : Math.min(w * 0.377, h * (h < 800 ? 0.575 : 0.61), 650);
      // Give the heading its first paint before rasterizing the engraving.
      cancelAnimationFrame(pendingPlate);
      pendingPlate = requestAnimationFrame(() => {
        plate = engrave(d * scale);
        render();
      });
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (plate) render();
    });
    const pointer = (e: PointerEvent) => {
      if (!w || !h) return;
      x = e.clientX / w - 0.5;
      y = e.clientY / h - 0.5;
    };
    resize.observe(canvas);
    intersection.observe(canvas);
    addEventListener("pointermove", pointer);
    still.addEventListener("change", render);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pendingPlate);
      resize.disconnect();
      intersection.disconnect();
      removeEventListener("pointermove", pointer);
      still.removeEventListener("change", render);
    };
  }, []);
  return <canvas aria-hidden="true" ref={ref} />;
}
