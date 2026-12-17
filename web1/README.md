# Aryan Jethuri — Career Quest

An interactive 3D portfolio you play through instead of scrolling. Pilot a hover-drone across a tiny procedural planet, unlock five chapters, collect five hidden data shards and finish the quest.

**Live chapters:** About · Skills · Projects · Experience · Contact

## Run it

No build step and no dependencies to install — it is plain HTML, CSS and JavaScript.

- **Quickest:** open `index.html` in a modern browser (works straight from `file://`).
- **Local server (recommended for mobile testing on your network):**

  ```powershell
  python -m http.server 8080
  # then open http://localhost:8080
  ```

A WebGL-capable browser is needed for the full 3D world (Three.js). If WebGL is unavailable, the site automatically switches to a lightweight "Lite mode" (quest log, panels and all content still work).

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrow keys | Fly the hover-drone |
| `E` | Open the nearby station / chapter |
| Click / tap a station label | Travel to and open that chapter |
| `M` | Mission menu (quest log, sound toggle, reset save) |
| `Esc` | Close dialogs, modals, menu, finale |
| Mobile | On-screen joystick, `OPEN` action button and quest drawer |
| `Skip intro` / `Esc` | Skip the boot animation on the landing loader |

Progress (cleared chapters, shards, sound preference) is saved in `localStorage` under `aryan-quest-save-v2`. Use **Reset save** in the mission menu to start over.

## Features

- **ORBIT-7 boot loader** — cycling greetings in 17 languages, 17 progress dots, four system checks, a skip control and a locked "UPLINK ESTABLISHED" end state.
- **Procedural 3D world** — planet, five station structures, floating islands, crystals, drone, camera chase rig and a radar; every model is generated in code, with zero external 3D assets.
- **Quest system** — five chapters worth XP, five hidden data shards worth 30 XP each, five levels (ROOKIE → LEGEND), a mission menu and a completion finale with achievement badges.
- **Chapter content** — profile with pixel-art avatar and player stats, tabbed skill loadout, project vault with full case studies, experience timeline with side quests, and a contact "portal" with a validated form that opens a pre-filled email draft.
- **Procedural audio** — chiptune soundtrack and sound effects synthesized live with the Web Audio API; mutable from the HUD or mission menu.
- **Guide bot BYTE** — typewriter dialog that introduces the world and offers ambient tips on later visits.
- **Responsive & accessible** — desktop HUD, mobile joystick/quest drawer/bottom sheets, keyboard focus management, ARIA labelling, and a `prefers-reduced-motion` mode that skips animations, the intro dialog and confetti while keeping all content reachable.

## Project structure

```
web1/
├─ index.html          Markup: loader, HUD, start screen, modals, finale, SVG icon sprite
├─ css/
│  └─ style.css        All styling: tokens, loader, start, HUD, world UI, modals, responsive
├─ js/
│  ├─ data.js          All site content (edit this to change text, projects, skills, contacts)
│  ├─ audio.js         Web Audio synthesizer (music loop + sound effects)
│  ├─ world.js         Three.js world builder, renderer, input, camera, Lite-mode fallback
│  └─ app.js           App controller: loader, state/save, dialogs, chapters, modal, finale
├─ vendor/
│  └─ three.min.js     Three.js r158 (UMD build, vendored for offline/file:// use)
└─ assets/
   └─ fonts/           Self-hosted Space Grotesk, Press Start 2P, JetBrains Mono (WOFF2)
```

## Editing content

Everything textual lives in `js/data.js` (`window.AQ_DATA`):

- `owner` / `contacts` — name, role, tagline, email, GitHub, LinkedIn.
- `about` — heading, role, location, status, bio paragraphs, trait chips, player stats, "now" lines (format: `"Label — text"`).
- `skills.groups` — tab id, name, icon, color, blurb and skills (`name`, `level` 1–5, `note`), plus `leveling` chips.
- `projects` — each card/case study: `id`, `title`, `tagline`, `year`, `role`, `status`, `icon`, accent colors, `coverTag`, `tags`, `overview`, `mission`, `approach`, `impact`, `stats`.
- `experience.entries` / `experience.extras` — timeline entries (`period`, `title`, `org`, `summary`, `bullets`, `tags`, `icon`, optional `current: true`) and side quests.
- `contact` — heading, copy, availability, response time and social links.
- Station geometry (`stations`), shard positions (`shards`), XP levels (`levels`), guide lines and greeting list are also in the same file.

Icons referenced by `icon` names come from the inline SVG sprite in `index.html` (`#i-*` symbols). Colors, spacing and layout tokens are at the top of `css/style.css`.

## Content

Portfolio content is based on Aryan Jethuri's CV (November 2026), plus his current role as **AI-Assisted Full Stack Web Development Intern at TBI GEU** — Web Developer, BCA in Artificial Intelligence & Data Science at Graphic Era Hill University, Dehradun.

- Email: info.aryanjethuri3@gmail.com
- GitHub: [github.com/arrya06](https://github.com/arrya06)
- LinkedIn: [linkedin.com/in/aryanjethuri24](https://www.linkedin.com/in/aryanjethuri24/)

## Tech notes

- No frameworks, no bundler, no runtime dependencies beyond the vendored Three.js file.
- Fonts are bundled locally (SIL Open Font License).
- The pixel pilot avatar is drawn to canvas at runtime.
- Save data stays on the device (`localStorage`); the contact form never sends anything — it opens the visitor's email app with a pre-filled message.
