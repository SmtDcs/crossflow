import { useEffect, useRef } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { fmt, market, money, proof, receipt, txLink, venues } from "../shared";
import type { createBillets } from "./billets";

const row = market.rows[5];
const best = row.quotes.reduce((a, b) => (a.costBps < b.costBps ? a : b));
const difference = Number(BigInt(row.fair) - BigInt(best.out)) / 1e7;
const maximum = Math.max(...row.quotes.map((q) => q.costBps));
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function smooth(a: number, b: number, p: number) {
  const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export default function ChamberScene() {
  const track = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = track.current!;
    const landing = root.closest<HTMLElement>(".landing")!;
    const pin = root.querySelector<HTMLElement>(".chamber")!;
    const evidence = landing.querySelector<HTMLElement>("#evidence")!;
    const stage = root.querySelector<HTMLElement>(".machining")!;
    const amount = root.querySelector<HTMLElement>(".shortfall")!;
    const groups = Array.from(root.querySelectorAll<HTMLElement>(".caption"));
    const motion = matchMedia(
      "(prefers-reduced-motion: reduce), (max-height:499px)",
    );
    const theme = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    let lenis: Lenis | undefined,
      billets: ReturnType<typeof createBillets> | undefined;
    let active = true,
      frame = 0,
      x = 0,
      y = 0,
      disposed = false;
    let width = 0,
      height = 0,
      travel = 0,
      nav = 0;
    // The sticky frame occupies one viewport. Only the remaining distance
    // advances the timeline, including when scrolling backwards or by keyboard.
    function draw() {
      frame = 0;
      const still = motion.matches;
      const p = still ? 0 : Math.min(1, Math.max(0, scrollY / travel));
      const paper = still ? scrollY >= root.offsetHeight - nav : p >= 0.98;
      landing.classList.toggle("on-paper", paper);
      const color = paper ? "#EFECE4" : "#0C0E0D";
      if (theme && theme.content !== color) theme.content = color;
      if (still || !active) return;
      const mobile = width < 768;
      const pull = smooth(0.145, 0.365, p),
        cross = 1 - (1 - smooth(0.45, 0.705, p)) ** 2,
        lock = smooth(0.69, 0.765, p),
        wipe = smooth(0.88, 1, p);
      const scars = smooth(0.234, 0.398, p);
      pin.style.setProperty("--approach", String(cross));
      const opacity = [
        1 - smooth(0.14, 0.198, p),
        smooth(0.228, 0.275, p) * (1 - smooth(0.425, 0.46, p)),
        smooth(0.46, 0.52, p) * (1 - lock),
        lock,
      ];
      groups.forEach((g, i) => {
        g.style.opacity = String(opacity[i]);
        g.inert = opacity[i] < 0.05;
      });
      const display = dollars.format(difference * scars);
      if (amount.textContent !== display) amount.textContent = display;

      pin.style.setProperty("--scar", String(scars));
      pin.style.setProperty("--join", String(smooth(0.635, 0.725, p)));
      pin.style.clipPath = `inset(0 0 ${100 * wipe}% 0)`;
      // Compensate for native document travel so the ledger follows the wipe.
      const remaining = (1 - p) * travel;
      evidence.style.setProperty(
        "--reveal",
        Math.max(0, (1 - wipe) * height - remaining) + "px",
      );
      if (wipe > 0.05) groups[3].inert = true;
      if (wipe === 1) return;
      const unit = Math.min(width * (mobile ? 0.44 : 0.36), height * 0.64);
      const macro = Math.min(
        width * (mobile ? 1.43 : 1.01),
        height * (mobile ? 0.75 : 1.48),
      );
      const size = (unit + (macro - unit) * (1 - pull)) * (1 + 0.055 * wipe);
      const cx = width * 0.5 + x;
      const retreat = smooth(0.15, 0.255, p);
      const lift = smooth(0.69, 0.795, p);
      const cy =
        height *
          (mobile
            ? 0.635 + 0.172 * retreat - 0.27 * cross - 0.119 * lift
            : 0.826 - 0.256 * pull - 0.02 * cross - 0.135 * lift) +
        y;
      const startX = width * (mobile ? 0.46 : 0.351) + x;
      const endX = cx - size * 0.5;
      const left = mobile
        ? startX + (cx - startX) * pull - size * 0.5 * cross
        : startX +
          (endX - width * 0.06 - startX) * retreat +
          width * 0.06 * cross;
      const right = cx + size * 0.5 + width * (1.7 - pull) * (1 - cross);
      const angle = (mobile ? 0.145 : 0.135) * (1 - pull);
      stage.style.setProperty("--size", size + "px");
      stage.style.setProperty("--left", left + "px");
      stage.style.setProperty("--right", right + "px");
      stage.style.setProperty("--angle", -angle + "rad");
      stage.style.setProperty("--x", cx + "px");
      stage.style.setProperty("--y", cy + "px");
      billets?.render({
        width,
        height: height - nav,
        size,
        left,
        right,
        cy: cy - nav,
        angle,
        pull,
        cross,
        p,
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function resize() {
      nav = landing.querySelector("header")!.offsetHeight;
      width = pin.clientWidth;
      height = pin.clientHeight;
      travel = Math.max(1, root.offsetHeight - height);
      schedule();
    }
    function pointer(e: PointerEvent) {
      if (e.pointerType !== "mouse" || motion.matches) return;
      x = 6 * (e.clientX / width - 0.5);
      y = 6 * (e.clientY / height - 0.5);
      schedule();
    }
    function reset() {
      x = y = 0;
      schedule();
    }
    async function setup() {
      lenis?.destroy();
      resize();
      if (motion.matches) {
        evidence.style.removeProperty("--reveal");
        groups.forEach((g) => {
          g.inert = false;
          g.style.removeProperty("opacity");
        });
        amount.textContent = dollars.format(difference);
        return;
      }
      lenis = new Lenis({
        autoRaf: true,
        lerp: 0.13,
        anchors: true,
        allowNestedScroll: true,
      });
      try {
        const { createBillets } = await import("./billets");
        if (disposed || motion.matches || billets) return;
        billets = createBillets(stage.querySelector("canvas")!);
        schedule();
      } catch {
        stage.classList.remove("lit");
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      if (!active) {
        evidence.style.removeProperty("--reveal");
        groups[3].inert = !motion.matches;
      }
      schedule();
    });
    observer.observe(root);
    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(pin);
    window.addEventListener("scroll", schedule, { passive: true });
    motion.addEventListener("change", setup);
    pin.addEventListener("pointermove", pointer);
    pin.addEventListener("pointerleave", reset);
    setup();
    return () => {
      disposed = true;
      observer.disconnect();
      sizeObserver.disconnect();
      lenis?.destroy();
      billets?.dispose();
      window.removeEventListener("scroll", schedule);
      motion.removeEventListener("change", setup);
      pin.removeEventListener("pointermove", pointer);
      pin.removeEventListener("pointerleave", reset);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <section id="start" ref={track}>
      <div className="chamber">
        <div className="machining" aria-hidden="true">
          <div className="plate">EURC</div>
          <div className="plate second">USDC</div>
          <canvas />
          <svg viewBox="0 0 2 100" preserveAspectRatio="none">
            <path d="M1 0V100" pathLength="1" strokeDasharray="1" />
          </svg>
        </div>
        <div className="measure scene-copy">
          <div className="caption opening grid12">
            <div>
              <h1>
                One seam.
                <br />
                Zero user gas.
              </h1>
              <p>
                On Stellar Mainnet, the best quote for 50,000 EURC fell{" "}
                {fmt(best.costBps, 2)} bps short.
              </p>
            </div>
            <div className="imprint mono">
              <span>Testnet ledger {proof.ledger}</span>
              <span>10.65 USDC ↔ 10.00 EURC</span>
              <span>0.0000000 XLM</span>
            </div>
          </div>
          <div className="caption fracture">
            <h2>Best quote shortfall</h2>
            <div className="shortfall">{dollars.format(difference)}</div>
            <p>50,000 EURC → USDC · Mainnet</p>
            <ul>
              {row.quotes.map((q) => (
                <li key={q.venue}>
                  <span>{venues[q.venue].replace(" Aggregator", "")}</span>
                  <span className="mono">{fmt(q.costBps)} bps</span>
                  <div style={{ width: (q.costBps / maximum) * 100 + "%" }} />
                </li>
              ))}
            </ul>
          </div>
          <div className="caption crossing">
            <h2>
              Two wallets.
              <br />
              One agreed rate.
            </h2>
            <p className="mono">
              Testnet · {receipt.price_num} / {receipt.price_den}
              <br />
              {receipt.fee_bps} bps settlement fee
            </p>
          </div>
          <div className="caption settled">
            <h2>Settled on Testnet.</h2>
            <div>
              <p className="mono">
                Ledger {proof.ledger} · 10.65 USDC ↔ 10.00 EURC
                <br />
                User gas 0.0000000 XLM ·{" "}
                <span>Relayer {money(proof.fee)} XLM</span>
              </p>
              <div>
                <a href={txLink(proof.hash)}>Verify on Horizon ↗</a>
                <a href="/app#receipts">Inspect in Desk →</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
