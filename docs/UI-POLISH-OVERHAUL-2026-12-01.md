# FleedAI — UI polish overhaul

**Date:** 1 December 2026  
**Branch:** `design/ui-polish-overhaul-2026`  
**Intended private host:** `code.fleed.app` (DNS, Tunnel and Access changes remain external)

## Product direction

FleedAI is a private, local-first multi-model workbench. Keep the task at the centre; keep navigation and controls quiet. This is not a clone of T3 Code, Claude, Raycast, Craft or Linear. Borrow interaction principles and visual restraint, not their branding or exact layouts.

- **T3 Code:** a three-pane workbench: task navigation and recent runs on the left, the active task thread in the centre, and a contextual workspace inspector on the right. The task thread presents the actual worker contributions followed by the final synthesis.
- **macOS / Apple:** keyboard-first controls, calm hierarchy, careful spacing, clear focus, and restrained materials on navigation and controls.
- **Craft / Linear / Raycast:** compact task navigation, crisp system typography, deliberate density, quiet borders, and low-noise surfaces.
- **Hamood / Fleed:** graphite palette, cool slate accent, precise Lucide icons, no lettermark, no decorative sparkle iconography, and no emoji-based interface icons.

## Interaction and truthfulness

The backend currently runs a synchronous bounded workflow: coordinator, up to two normal-mode workers or three deep-mode workers, optional single critic pass, and a synthesiser. It stores the completed run and its worker contributions.

It does **not** currently provide a persistent multi-turn thread, live token streaming, interactive side chats, or a live agent-to-agent group chat. This UI iteration makes the existing assignments, model labels, stage details and worker output easier to inspect. It does not simulate capabilities that the API has not implemented.

T3 Code is a free, open-source control plane, but its own documentation is explicit that users bring their agent subscriptions. The current T3 provider list includes **Grok Build**; that is an agent/harness integration, not a free Grok model entitlement. FleedAI currently speaks to an OpenAI-compatible model gateway, not directly to installed coding-agent harnesses or the Agent Client Protocol. Adding Grok Build as a genuine agent would require a dedicated backend adapter, session/event handling and permission model in a separate feature PR. Do not represent it as a model dropdown item or assume free inference. Any provider must be used within its own eligibility and service terms.

The gateway's advertised model list remains the source of truth for models currently available to FleedAI. No provider called Grok is hard-coded into this UI pass.

## Visual system

- Canvas: `#09090b`; raised content surfaces: `#111114` / `#19191d`.
- Main text: near-white; supporting copy: cool neutral grey; accent: muted slate `#aeb3ca`.
- Use the system font stack for a native macOS feel; reserve monospace for code and technical values.
- Use translucent material only for navigation, composer and floating menus. Keep reading surfaces opaque.
- Remove the background grid and star-shaped active navigation motif. Use one quiet active rail and clear text labels.
- Motion should clarify focus, opening and selection. Honour reduced-motion and reduced-transparency preferences.

## Review council and release gates

The review is split into six specialist lenses:

1. **Product fit:** every control supports a real FleedAI task.
2. **Visual craft:** type, spacing, alignment, colour, borders and material feel coherent.
3. **Interaction quality:** state changes are obvious, reversible and consistent.
4. **Platform fit:** desktop and mobile layouts are comfortable; keyboard navigation is preserved.
5. **Accessibility:** readable contrast, focus visibility, reduced-motion and reduced-transparency fallbacks.
6. **Engineering integrity:** no fake metrics, fake live states, dead controls, provider assumptions or privacy regressions.

Required acceptance thresholds, not claimed scores:

- Screenshot council: at least **9.0/10** on each agreed desktop and mobile capture.
- UX council: at least **9.5/10** after exercising the main flows.

Required screenshot set: 1440×900, 1280×800 and 390×844. Review empty chat, a completed run with multiple workers, expanded worker details, run history, memory review and settings.

Required interaction checks: gateway checking/ready/unreachable/unconfigured/API-unavailable states; search on/off; successful/failed runs; long worker output; source links; critic output; memory opt-in; import failure; collapsed and mobile navigation; keyboard search; reduced motion and reduced transparency.

**Preview review (1 December 2026):** the isolated local build has been captured at 1440×900 and 390×844. The three-pane composition and mobile inspector collapse were visually inspected. The production build and TypeScript check pass. This is a design-preview pass, not a claim that the full six-lens council gates or every interaction scenario have passed; completed-run, settings, knowledge-review and failure-state captures still need a wider QA pass.

## Domain and deployment boundary

The intended address is `code.fleed.app`. This pull request only updates the product's documented target. Cloudflare DNS, Tunnel routing and the Access application must be changed separately. Keep the existing Access protection active until the new hostname has been verified; do not publish a bypass or expose local service ports.

References: [T3 Code overview and supported agents](https://t3code.org/), [T3 Code FAQ and bring-your-own-subscription model](https://github.com/pingdotgg/t3code/blob/main/docs/user/faq.md), [Apple Human Interface Guidelines — Materials](https://developer.apple.com/design/human-interface-guidelines/materials), and [Apple Human Interface Guidelines — Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode).

No deployment, DNS change, provider-account setup or secret change is included.
