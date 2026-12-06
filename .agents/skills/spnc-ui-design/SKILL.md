---
name: spnc-ui-design
description: Improve or review SPNC web interfaces, including student, teacher, and admin dashboards. Use the existing React, TypeScript, Tailwind, and shadcn design system while applying deliberate art direction and checking the rendered interface.
---

# SPNC interface design

Use this skill when changing the visual design, layout, responsive behavior, or interaction details of the SPNC web app.

## Product fit

- Treat SPNC as an education and coding workspace, not a marketing landing page.
- Keep student, teacher, and administrator tasks easy to scan and complete. Preserve the information density and table behavior needed for real school data.
- Keep existing routes, permissions, trace behavior, and task outcomes intact unless the request explicitly changes them.
- Prefer the existing shadcn components, Tailwind tokens, Lucide icons, and Vietnamese labels. Extend shared components when a pattern should remain consistent across roles.
- Use a calm visual hierarchy: one clear page title, concise supporting text, restrained color, consistent spacing, and meaningful emphasis for important states.
- Do not add decorative imagery, large hero sections, shader effects, or motion to data-heavy screens just to make them look impressive.

## Interaction and accessibility

- Design loading, empty, error, success, disabled, and long-content states alongside the default state.
- Preserve keyboard use, visible focus, semantic labels, adequate contrast, and mobile reachability.
- Keep actions and their feedback close together. Avoid hover-only information.
- Respect `prefers-reduced-motion`; animations must be brief, non-blocking, and never hide task content or status.
- Keep exam-taking and code-editing views stable; do not animate editors, answer content, or changing trace data.

## Review loop

- Inspect the actual screen in the browser after meaningful visual changes.
- Check desktop and narrow mobile widths when layout changes; look for overflow, clipped dialogs, and unreadable tables.
- Verify that the visual change did not alter navigation, role access, form submission, or data presentation.
- Prefer small, coherent improvements over adding visual effects to every component.

## Design reference

This project-specific adaptation draws on the art-direction and browser-review approach in [Taste Skill](https://github.com/Leonxlnx/taste-skill), licensed under MIT. Its landing-page-specific rules and assets are intentionally not applied to SPNC dashboards.
