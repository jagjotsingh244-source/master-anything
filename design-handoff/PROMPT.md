# Prompt for the design tool

Paste the text below into the design tool, and attach `DESIGN.md` from this folder. If the tool takes images, also attach the current screenshots from `docs/screenshots/` (probe.png, plan.png, teach-story.png, teach-diagram.png, final.png, report.png), labelled as "the current design, to replace".

---

Redesign the complete UI of a desktop learning app called **Master Anything**. The attached DESIGN.md describes every screen, its real copy and its required functions. Keep all of those functions and states. Everything visual is yours to decide: colour, type, layout, texture, illustration and motion.

**What it is:** a calm, serious tutor. You set a goal ("Understand how LLMs work"). It probes what you know, plans a path, teaches one concept at a time (an everyday story first, then the real lesson with diagrams and formulas), and ends with a challenge. A "Second Brain" view maps everything you've learned across goals. People read and write in it for an hour at a time.

**The feel I want:** minimalist, premium, unique and creative. It should feel like an object made with care, closer to a beautiful book, an instrument or a gallery than to a SaaS dashboard or a chat app. One strong idea carried through every screen beats many effects. Restraint over decoration.

**Hard requirements:**
- Long tutor text must be a pleasure to read: about 18px, generous line height, strong contrast, a reading column about 760px wide.
- Tutor, learner and interface must look clearly different from each other at a glance.
- Every animation is calm and stops completely when reduced motion is on. Nothing moves behind text being read.
- Free fonts that can be bundled offline (Google Fonts or Fontshare), and no paid or copied textures, templates or images.
- It must be buildable in React, CSS and SVG, with canvas or WebGL allowed only for the Second Brain map.
- Contrast of 4.5:1 for body text, visible keyboard focus, and labels on icon buttons.
- Leave the top-left corner clear for the macOS window buttons.

**Already rejected, so don't repeat these:** warm paper with a terracotta accent (the current look); poster-style 3D clay renders, halftone field journals, chrome or reeded glass, glowing glass networks; silver film grain with ASCII-character birds.

**Deliver:**
1. Screens at 1440 × 900: new goal; a probe question with two answered questions above it; the plan in the chat; a lesson with a diagram, a formula and a pull-quote; the goal report; Second Brain with all goals, one goal open, and one subject open.
2. Design tokens: colours (hex), the type scale, spacing, radii, borders and shadows.
3. Components with their states: sidebar rows, buttons, composer, probe option cards (chosen, right, wrong), messages, chips, side sheet, menu, error.
4. Motion notes: what moves, timing and easing, and the reduced-motion version.
5. If you can, the HTML/CSS or React code for these screens.

Before the final screens, show me two or three clearly different directions side by side, each with one screen and a one-line idea, so I can pick one.
