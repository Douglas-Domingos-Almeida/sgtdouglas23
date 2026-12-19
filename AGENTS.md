# AGENTS.md - DMCTN Taste Gate R2

Trước khi code UI/frontend, agent phải chạy **Taste Gate R2** (`.cursor/rules/dmctn-taste-gate.mdc`).

Skills: `skills/taste-skill`, `skills/component-taste`, `skills/ui-review-skill` (sau khi có UI).

## 1. Design Read (bắt buộc)

Block: product type, target user, intent, primary action, hierarchy, constraints.

Một dòng tóm tắt:

> Đọc brief này là: `<loại trang/app>` cho `<người dùng>`, intent `<…>`, nghiêng về `<hệ/phong cách>`.

Không code trước khi có block + dòng tóm tắt.

## 2. Taste Direction + Ba nút chỉnh

- Chọn **một** Developer Preset từ `skills/taste-skill` (dev/SaaS/dashboard/devtool/docs/agent UI).
- `DESIGN_VARIANCE`, `MOTION_INTENSITY`, `VISUAL_DENSITY` (1-10).

Mặc định sản phẩm thực dụng:

```text
DESIGN_VARIANCE: 5-7
MOTION_INTENSITY: 2-4
VISUAL_DENSITY: 5-7
```

## 3. UI Plan + Pre-Flight Check Lite

- UI Plan: layout, components, responsive, a11y, states, edge cases.
- Pre-Flight: 10 câu YES/NO → chỉ `PASS_TO_CODE` mới được sửa UI.

## 4. Luật chống giao diện AI rập khuôn

FAIL nếu: generic SaaS hero, 3 card ngang, gradient AI, glass vô nghĩa, CTA glow, Inter/slate mặc định, emoji/icon lộn xộn, animation khoe, mobile khó dùng, thiếu loading/empty/error.

## 5. Luật sản phẩm thật

- mobile-first (360 / 768 / 1280)
- trạng thái loading/empty/error/success
- semantic heading, keyboard/focus, contrast
- không layout shift lớn; không che nội dung chính

## 6. Web public / auth (khi áp dụng)

- SEO/metadata/OG khi public
- validation, CSRF/session, không log secret/token, không key trên frontend

## 7. Output trước khi code

```text
DESIGN_READ: ...
TASTE_DIRECTION: ...
DIALS: ...
UI_PLAN: ...
PRE_FLIGHT_LITE: ...
ANTI_SLOP_RISKS: ...
VERDICT: PASS_TO_CODE | NEEDS_MORE_BRIEF
```

## 8. Sau khi có UI

Dùng `skills/ui-review-skill` — **Design QA Score** (100) + verdict READY / NEEDS_POLISH / NEEDS_REDESIGN / FAIL.


---

# Reversa

> Framework de Engenharia Reversa instalado neste projeto.

## Como usar

Use o fluxo adequado no chat:

- `reversa` — descobrir e documentar um sistema existente
- `reversa-new` — criar PRD e specs para um projeto novo
- `reversa-forward` — implementar ou evoluir código a partir das specs
- `reversa-migrate` — planejar a migração de um sistema legado
- `reversa-docs` — gerar o mini-site visual da documentação
- `impeccable` — design de front-end: criticar, auditar e polir interfaces (Impeccable, Apache 2.0)
- `reversa-agents-help` — consultar o catálogo completo de agentes

## Comportamento ao ativar

Quando o usuário digitar `reversa` sozinho em uma mensagem:

1. Ative o skill `reversa` disponível em `.agents/skills/reversa/SKILL.md`
2. Leia o SKILL.md na íntegra e siga exatamente as instruções do Reversa

## Regra não-negociável

Por padrão, nunca apague, modifique ou sobrescreva arquivos pré-existentes do projeto legado:
o Reversa escreve apenas em `.reversa/`, `_reversa_sdd/`, `_reversa_docs/`, `_reversa_forward/`, `_reversa_bugs/` e `_reversa_refactor/`.
A única exceção é a política configurável abaixo, controlada exclusivamente pelo usuário.

Antes de criar, modificar ou apagar qualquer arquivo fora das pastas próprias do Reversa, leia `.reversa/reversa-config.json` e obedeça ao resultado:

- Arquivo ausente, JSON inválido ou campo com tipo errado: trate como `allowLegacyEdits: false` (falha segura, nenhuma escrita fora das pastas do Reversa).
- `allowLegacyEdits: false`: recuse a escrita, informando o caminho recusado, o estado atual da config e o que o usuário deve editar para liberar.
- `allowLegacyEdits: true` com `allowedPaths` não vazio: escreva apenas em caminhos que casem com algum glob da lista (globs relativos à raiz do projeto, com `/`, suportando `*` e `**`).
- `allowLegacyEdits: true` com `allowedPaths` vazio ou ausente: projeto liberado; avise uma vez por sessão que a liberação é irrestrita.

Nunca crie nem edite `.reversa/reversa-config.json` por iniciativa própria: pedido na conversa não é liberação implícita, alterações nesse arquivo são ato exclusivo do usuário.
