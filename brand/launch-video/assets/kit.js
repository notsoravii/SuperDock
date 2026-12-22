// Shared moves. Every one only adds tweens to a paused timeline, so any frame can be drawn on its own.
window.K = (() => {
  const spring = p => p >= 1 ? 1 : 1 - Math.exp(-7 * p) * (Math.cos(6.4 * p) + 1.09 * Math.sin(6.4 * p));
  const words = (tl, sel, t, o = {}) => tl.fromTo(sel + " span", { opacity: 0, y: o.y ?? 22, filter: "blur(10px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: o.d ?? .36, ease: "power3.out", stagger: o.each ?? .066 }, t);
  const leave = (tl, sel, t) => tl.to(sel + " span", { opacity: 0, filter: "blur(9px)", duration: .17, ease: "power2.in", stagger: .014 }, t);
  const size = (tl, isl, t, w, h, r, d = .55, ease = spring) => tl.to(isl, { "--w": w, "--h": h, "--r": r, duration: d, ease }, t);
  const swap = (tl, from, to, t, quick) => {
    if (from) tl.to(from, { opacity: 0, filter: "blur(10px)", duration: quick ? .07 : .15, ease: "power1.in" }, t);
    if (to) tl.fromTo(to, { opacity: 0, filter: `blur(${quick ? 3 : 12}px)`, scale: quick ? 1 : .97 }, { opacity: 1, filter: "blur(0px)", scale: 1, duration: quick ? .1 : .3, ease: "power2.out", transformOrigin: "50% 0%" }, t + (quick ? 0 : .1));
  };
  const cut = (tl, from, to, t) => { if (to) tl.set(to, { opacity: 1 }, t); if (from) tl.set(from, { opacity: 0 }, t); };
  const move = (tl, c, t, x, y, d = .55, ease = "power2.inOut") => tl.to(c, { x, y, duration: d, ease }, t);
  const press = (tl, c, t) => tl.to(c, { scale: .84, duration: .07, ease: "power2.in" }, t - .07).to(c, { scale: 1, duration: .16, ease: "power2.out" }, t);
  const blink = (tl, id, t) => tl.set(id, { opacity: 1 }, t).set(id, { opacity: 0 }, t + .13);
  const pan = (tl, p, t, x, d = .8) => { tl.to(`#${p}-cb`, { x: x * .16, duration: d, ease: "power2.inOut" }, t).to(`#${p}-cm`, { x: x * .28, duration: d, ease: "power2.inOut" }, t).to(`#${p}-cf`, { x: x * .42, duration: d, ease: "power2.inOut" }, t).to(`#${p}-isl`, { x, duration: d, ease: "power2.inOut" }, t); };
  const sink = (tl, p, t, y, d = .8) => { tl.to(`#${p}-cb`, { y: y * .8, duration: d, ease: "power2.inOut" }, t).to(`#${p}-cm`, { y: y * .9, duration: d, ease: "power2.inOut" }, t).to(`#${p}-cf`, { y, duration: d, ease: "power2.inOut" }, t); };
  return { spring, words, leave, size, swap, cut, move, press, blink, pan, sink };
})();
