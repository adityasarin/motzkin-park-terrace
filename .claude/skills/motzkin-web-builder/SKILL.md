---
name: motzkin-web-builder
description: Working method for the Motzkin Park Terrace landing page and related Motzkin web work in this repo. Use for any change to landing/ (copy, layout, media, forms, SEO), for working through client to-do lists, and for any visual asset made for the project. Lists the design skills to load and when each one applies.
---

# Motzkin web builder

The live page is `landing/index.html`, styled by `landing/assets/styles.css`, with behaviour in `landing/assets/app.js` and settings in `landing/config.js` (phone, WhatsApp, lead endpoint). Leads go through `apps-script/lead-sheet.gs`.

## Working through client to-do lists

The client sends tasks as rows in `To-do list.xlsx` (column A is a done checkbox, B the number, C the task). Screenshots are embedded images anchored to the row above the task they illustrate. Extract them with openpyxl (`ws._images`, `im.anchor._from.row`) and look at them before you interpret a task.

1. Read every open row in the requested range first and list the tasks with your reading of each.
2. Take one task at a time: explain what you understand, ask the open questions, and give a recommendation.
3. Make the change only after the user confirms, verify it in the browser, and report back.
4. Do not start the next task until the user confirms the current one.

## Skills to use

The user asked for these skills to be part of every piece of work on this project. Load the ones that apply to the task in front of you, and say which ones you used.

| Skill | Use it for |
|---|---|
| `elegant-web-design` | Any visual change to the page. Set the direction, then critique real screenshots at mobile and desktop widths before calling the work done. |
| `frontend-design` | New sections or reshaped layouts. Keep choices intentional, not template defaults. |
| `design-taste-frontend` | Layout, type and composition reviews. Use its anti-slop checks on every new section. |
| `web-design-guidelines` | Accessibility and interface checks after any HTML or CSS change (focus, labels, contrast, motion). |
| `chrome-browser` | Open the page and take screenshots to verify every change at phone (390px) and desktop widths. |
| `theme-factory` | Only when making a themed deliverable (deck, one-pager). Use the Motzkin palette, never a stock theme. |
| `web-artifacts-builder` | Interactive previews or mock-ups shared as artifacts. |
| `canvas-design` | Static visuals: posters, social creatives, PDF one-pagers. |
| `algorithmic-art` | Generative motifs or backgrounds, if the client asks for one. |
| `dataviz` | Any chart or figure (price tables, distance maps, progress timelines). |
| `brand-guidelines` | Read it for its method only. It carries Anthropic's own colours and fonts, which must **not** go on Motzkin work. The Motzkin brand is below. |
| `animate-expo` | Only if a React Native / Expo app is built. For motion on the web page use `animate` instead. |

## Motzkin brand on the page

- Palette tokens live in `:root` in `styles.css` (`--forest`, `--ivory`, `--gold`, `--gold-hi`, `--mist`). Reuse them; do not add new colours.
- Copy is sentence case, plain and factual. Never call the homes "villas"; they are leisure row houses.
- Facts follow the developer's brochure: 4 and 5 BHK, 48 homes, 2.15 acres, RERA PRM/KA/RERA/1251/308/PR/180120/001659, handover planned March 2027.
- Logos: the Park Terrace logo is in `landing/assets/logo/`; the Motzkin developer logo appears in the footer.

## Before you finish a change

- Check it at 390px and desktop widths, with no horizontal scroll.
- Preview over http (for example `npx serve landing`), not by opening the file. From `file://`, YouTube embeds fail with "Error 153" because no referrer is sent, so on disk the play buttons open YouTube instead.
- Browser checks with Claude in Chrome: serve `landing/` on 127.0.0.1 (the extension will not open file:// URLs). For phone and tablet views the window cannot shrink while the side panel is open, so write a page holding two iframes (390px and 720px wide) of `/index.html` and scroll each with `scrollTo({top, behavior:'instant'})`. The site uses smooth scrolling, so plain `scrollTo` captures mid-animation.
- The lead pop-up must fit the window with no scrollbar; its spacing scales with `vh`. Check it on short windows (about 700–870px tall).
- Search the page for every other copy of the text you changed: phone numbers, areas and RERA links appear in the meta tags, JSON-LD schema, FAQ and footer as well as in the visible section.
- Keep `prefers-reduced-motion` respected for anything that moves (GIFs and videos included).
