# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

HTML, CSS, and JavaScript with Vite; video metadata and uploads are served through the existing API and MySQL-backed catalog.

## Users

Primary users are visitors who want to discover and watch videos about Master athletics. UCA athletes and associates are part of the community represented by the content.

## Product Purpose

The UCA brings together news, humor, and entertainment around Master athletics, friendship, and the team's achievements. The video section helps visitors explore those stories and watch the related videos.

## Operating Context

The video section is part of the public UCA website. Its catalog can include local MP4 content and videos registered through the existing site workflow.

## Capabilities and Constraints

- Preserve the real video sources and the existing playback capabilities.
- Slider animation must not start video playback or audio automatically.
- Keep changes to the video section; do not alter surrounding homepage sections or navigation.
- Support desktop, tablet, and mobile layouts, keyboard access, and reduced-motion preferences.
- Prefer the existing HTML/CSS/JavaScript architecture and installed dependencies.

## Brand Commitments

Use the established UCA identity and vocabulary for Atletismo Master. Keep the existing site's visual language rather than introducing an independent brand.

## Evidence on Hand

- Five locally referenced section videos are defined in `js/main.js`.
- The existing section and its controls are in `index.html`; its styles are in `css/style-modern.css`.
- The Editorial Image Slider reference is `Videos/Resultado da análise_Editorial Image Slider com Layered Parallax.png`.
- The image sequence under `Videos/Frames_Animação_Senha/` depicts an unrelated login animation and is not UCA video content.

## Product Principles

- Represent the UCA Master athletics community and its real stories.
- Keep video playback user-controlled and preserve the original media.
- Make the experience usable across screen sizes and motion preferences.
