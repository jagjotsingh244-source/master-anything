# Prompt: Silver Hound texture and Lumen-style birds for Master Anything

**Attach to the design tool:**
1. The Silver Hound texture image you downloaded (licensed through your HorizonX membership).
2. The Lumen animation video you downloaded (licensed the same way).
3. `design-handoff/DESIGN.md`, for every screen and its real text.
4. If it takes more images, the current screenshots from `docs/screenshots/`, labelled "current design, to replace".

Paste everything below the line.

---

Redesign the desktop app **Master Anything** (a calm tutor that teaches any topic; every screen and its text are in the attached DESIGN.md) around two licensed assets I've attached: the **Silver Hound texture image** and the **Lumen animation video**. Keep every function and state in DESIGN.md. The look comes from these two assets.

## 1. The texture covers the whole window

- Use the attached Silver Hound image as the material of the whole app: soft monochrome, deep blacks melting into pale silver, and fine irregular film grain that reads like silver in a print, never like digital noise or a pattern.
- **Left side (sidebar, about 232px): dark.** The texture's deep black with its grain still visible. The logo, **New goal**, **Second Brain**, the goals list and **Settings** sit on it in light text.
- **Right side (the main pane): the texture's grey-silver,** a little lighter towards the middle and darker towards the corners, as in the image.
- **Where dark meets silver is not a straight line.** It's an organic edge with gentle curves, a couple of wide swells and small imperfections. It dissolves softly into grain the way the dark shapes in the image fade into the silver: no hard edge, no border, no shadow. It should look photographed, not drawn.
- The grain must stay fine and sharp on a Retina screen (2×) and must not visibly repeat as a tile.

## 2. The animation plays all the time on the right side

- Take the motion from the attached Lumen video: creatures drawn live from characters that drift, gather, dart away now and then, and scatter from the pointer. Recreate that behaviour as **black birds**.
- Render the birds **in the same Silver Hound grain**, so they look like part of the same photograph, as if printed on the same silver, not stamped on top.
- They fly **continuously across the right side**, at the calm pace of the video and never frantic. There are a few birds at different depths: nearer ones larger and sharper, farther ones smaller and softer.
- They may pass **under the text**, because all text sits on frosted glass (section 3). They never fly over the glass.
- They stay on the right side and never appear over the dark sidebar, except softly at the dissolving edge if that looks natural.
- With **reduced motion** on, the birds freeze into a still composition. Show me that frame too.

## 3. All text sits on frosted glass

- Every block of text is a **frosted glass panel** over the textured silver: messages, probe questions and options, the plan, the composer, cards, side sheets and menus. A strong backdrop blur means the birds and grain behind show only as soft shapes.
- The glass must keep body text readable at 4.5:1 contrast while birds pass behind it. Give the tint, blur, border (a hairline highlight) and any inner light you use.
- Tutor messages are long reading text (about 18px, generous line height, column about 760px). Learner replies are short bubbles on the right. The interface is small and quiet. These three must stay clearly different.
- Glass on the dark sidebar, such as the selected goal row and menus, needs its own darker version.

## 4. Deliver

1. Screens at 1440 × 900, each with the texture, the dissolving edge, birds mid-flight and the glass:
   - new goal
   - a probe question with two answered questions above it
   - the plan in the chat
   - a lesson with a diagram, a formula and a pull-quote
   - the goal report
   - Settings open
   - Second Brain, which can keep its own night look or use the texture: show both and tell me which you'd pick
2. The reduced-motion frame of one screen.
3. **Tokens:** colours (hex), glass tint, blur and border, the type scale, spacing and radii.
4. **Motion spec** for the birds:
   - how many birds
   - their speed range
   - how they flap and glide
   - how they react to the pointer
   - how they move round the glass panels, if at all
   - depth
   - loop behaviour
5. **Edge spec:** how the curved, dissolving edge is made, so a developer can rebuild it. That could be an SVG path with a mask, a texture mask from the image, or a shader.
6. If the tool can produce code: HTML/CSS/JS (or React) for the new-goal screen, with the texture, edge, birds and glass working, using the attached image and the motion from the video.

**Fonts:** free and bundled offline (Google Fonts or Fontshare). Choose type that suits silver and black.

**Accessibility:** visible keyboard focus and labels on icon buttons. The top-left corner stays clear for the macOS window buttons.
