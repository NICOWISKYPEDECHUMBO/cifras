# Modal Guias • Remessas • Status • Totais (Vite)

Aplicação web (SPA) para:
- Colar tabelas de GUIAS e SADT/status em modais
- Carimbar automaticamente o status (Pago/Em Auditoria/Devolvida...) por Nº Guia
- Calcular totais: bruto, pago e saldo, incluindo total por remessa
- Editar tudo inline
- Filtro geral por qualquer campo
- Persistência em LocalStorage
- Export/Import JSON

## Rodar local

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Deploy na Vercel

- Importe este repositório no painel da Vercel.
- Framework: **Vite**
- Build Command: `npm run build`
- Output Directory: `dist`

## Deploy no GitHub Pages (opcional)

Se for publicar em um subcaminho (ex.: `https://usuario.github.io/REPO/`), ajuste o `base`:
- Edite `vite.config.js` (crie se quiser) e defina `base: '/REPO/'`.

