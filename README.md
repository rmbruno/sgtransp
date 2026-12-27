# SG Transparência — Observatório Legislativo de São Gabriel (RS)

Plataforma pública e mobile-first de transparência simplificada para a **Câmara Municipal de Vereadores de São Gabriel (RS)** (`camarasg.rs.gov.br` + **TCE-RS Órgão `58301`**).

## Funcionalidades Principais
- **Painel Geral (`/painel`):** resumo anual (2024–2026) de diárias, compras/empenhos, proposições e vereadores.
- **Vereadores (`/vereadores` e `/vereadores/:slug`):** filtro por ano e situação (*Em exercício*, *Afastados/Licenciados*, *18ª Leg. 2024*), fotos oficiais, custo estimado de gabinete (TCE-RS), projetos, presenças e diárias.
- **Radar de Diárias (`/diarias`):** valores pagos, devolvidos/anulados e custo líquido direto do TCE-RS.
- **Sessões e Presenças (`/sessoes`):** justificativas oficiais de ausência, indicador de motivo genérico, ranking por vereador e **Radar Falta × Diária**.
- **Projetos de Lei (`/proposicoes`):** classificação de relevância (1–5), resumo em português simples e possíveis pontos técnicos de atenção via **IA NVIDIA (< 40 RPM)** + **Termômetro Cidadão**.
- **Compras e Fornecedores (`/compras`)**, **Folha de Pagamento (`/folha`)** e **Comissões/Estrutura (`/estrutura`)**.
- **Comparador de Desempenho (`/comparar`):** Gráfico Radar de 5 eixos, Índice de Relevância Municipal (0–100), comparação com a Média da Câmara e resumo compartilhável para WhatsApp.
- **Área Administrativa (`/admin`):** acesso restrito por Supabase Auth + RLS, sincronização autônoma (TCE-RS e API `jsonweb` da Câmara), Leitor de Atas em PDF por IA NVIDIA e importador CSV.

## Deploy na Vercel

1. Importe o repositório `rmbruno/sgtransp` na Vercel (framework **Vite** detectado automaticamente).
2. Configure as variáveis de ambiente em **Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL` — URL do projeto Supabase
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — chave publishable (`sb_publishable_...`)
   - `SUPABASE_SERVICE_ROLE_KEY` — chave `service_role` do Supabase (usada apenas nas Serverless Functions `/api/*`, **nunca** com prefixo `VITE_`)
   - `CRON_SECRET` *(opcional)* — segredo para autenticar o Cron diário (`/api/sync-tcers` às 06:00)
3. Faça o deploy! O arquivo `vercel.json` já fixa a região **São Paulo (`gru1`)** (compatível com o WAF do TCE-RS), o Cron diário e os rewrites de SPA.

## Desenvolvimento Local

```bash
npm install
npm run dev
```

### Scripts de Sincronização Autônoma
- `node scripts/sync-tcers.mjs` — sincroniza diárias oficiais do TCE-RS (2024–2026) (`--all` inclui compras)
- `node scripts/sync-camara-api.mjs` — sincroniza vereadores, proposições e justificativas de ausência via API oficial `jsonweb`
- `node scripts/sync-tcers-structure.mjs` — sincroniza folha (TCE-RS), cargos em comissão identificados e comissões especiais
