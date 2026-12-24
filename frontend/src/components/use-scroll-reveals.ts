"use client";

import { useEffect } from "react";

/**
 * Observes elements marked with `[data-reveal]` or `[data-reveal-stagger]` and adds `.is-in` once when they enter (or are already past) the viewport.
 */
export function useScrollReveals(deps: readonly unknown[] = []) {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-in), [data-reveal-stagger]:not(.is-in), [data-reveal-wordmark]:not(.is-in)"));
    if (!nodes.length) return;

    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      nodes.forEach((node) => node.classList.add("is-in"));
      return;
    }

    const revealVisibleOrPassed = () => {
      for (const node of nodes) {
        if (node.classList.contains("is-in")) continue;
        const rect = node.getBoundingClientRect();
        if (rect.top <= window.innerHeight * 0.92) {
          node.classList.add("is-in");
        }
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting && entry.boundingClientRect.top > window.innerHeight * 0.92) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
    );

    revealVisibleOrPassed();
    for (const node of nodes) {
      if (!node.classList.contains("is-in")) observer.observe(node);
    }
    window.addEventListener("scroll", revealVisibleOrPassed, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", revealVisibleOrPassed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
