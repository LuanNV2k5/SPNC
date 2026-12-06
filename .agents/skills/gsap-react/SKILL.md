---
name: gsap-react
description: Use when adding or reviewing GSAP motion in the SPNC React app. Covers scoped targets, cleanup, accessibility, and lightweight dashboard transitions.
---

# GSAP in SPNC React

Use the official [GSAP AI Skills](https://github.com/greensock/gsap-skills) as the API reference. The upstream skills are MIT licensed.

## SPNC rules

- Use GSAP only when motion improves orientation or feedback; keep dashboards, exams, and the code editor calm.
- Prefer opacity and transform properties such as `autoAlpha`, `x`, and `y`; avoid animating layout dimensions.
- In React, scope selectors to a component ref and always revert the GSAP context on unmount or when the route changes.
- Use `@gsap/react` and `useGSAP` for new component-level animations when it is installed. For the current lazy-loaded route transition, use `gsap.context()` and call `context.revert()` during cleanup.
- Honor `(prefers-reduced-motion: reduce)` by skipping nonessential motion. Ensure content is visible and usable when motion is skipped or the GSAP chunk has not loaded.
- Keep animations short and one-shot. Do not add perpetual loops, parallax, or scroll pinning to classroom and exam workflows.
- Keep GSAP dynamically imported where practical so static routes do not pay the cost in the initial JavaScript bundle.

## References

- [GSAP React patterns](https://github.com/greensock/gsap-skills/tree/main/skills/gsap-react)
- [GSAP core and reduced-motion patterns](https://github.com/greensock/gsap-skills/tree/main/skills/gsap-core)
- [GSAP performance guidance](https://github.com/greensock/gsap-skills/tree/main/skills/gsap-performance)
