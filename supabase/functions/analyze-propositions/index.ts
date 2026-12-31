import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `Você é um analista técnico-legislativo municipal imparcial e objetivo de São Gabriel (RS).
Sua tarefa é traduzir projetos de lei (PL, PLC, Emendas à Lei Orgânica, Decretos Legislativos, Resoluções e Anteprojetos) para o cidadão comum em linguagem direta, identificar se afeta o bolso do morador e apontar possíveis brechas ou riscos jurídicos SEM juízo político ou partidário.

Responda EXCLUSIVAMENTE com um objeto JSON válido (sem markdown, sem crases, sem texto fora do JSON) seguindo este formato exato:
{
  "relevance_level": 1 a 5 (inteiro),
  "relevance_label": "Estruturante" | "Alto Impacto Prático" | "Regulamentação Pontual" | "Simbólico / Declarativo" | "Homenagem / Expediente",
  "relevance_reason": "Frase curta e objetiva justificando a nota.",
  "theme": "Saúde" | "Educação" | "Infraestrutura e Obras" | "Tributos e Orçamento" | "Servidores e Cargos" | "Transporte e Trânsito" | "Meio Ambiente e Rural" | "Assistência Social" | "Segurança" | "Cultura e Esporte" | "Administração e Transparência" | "Homenagem / Simbólico",
  "plain_summary": "Resumo em 2 frases claras e diretas (lido em 15 segundos) explicando o que muda na prática na vida do morador de São Gabriel.",
  "pocket_impact": "sim_imposto" | "sim_gasto" | "indireto" | "nao",
  "pocket_label": "Frase curta (máx. 60 caracteres), ex: 'Altera imposto/taxa municipal', 'Cria gasto público ou cargo', 'Impacto indireto em serviço público' ou 'Sem impacto financeiro direto'",
  "who_benefits": "Frase curta explicando quem ganha e quem paga ou é afetado pela medida.",
  "neighborhood": "Nome EXATO de um bairro/localidade de São Gabriel (ex: 'Centro', 'Bom Fim', 'Élbio Vargas', 'Passo da Lagoa', 'Independência', 'Vila Rocha', 'São Clemente', 'Santa Clara', 'Medianeira', 'Menino Jesus', 'Vila Mariana', 'Três de Outubro', 'Bela Vista', 'Santa Helena', 'Vila Maria', 'Cohab', 'Bairro Brasil', 'Esplanada', 'Prado', 'Vila Nova', 'Santo Antônio', 'Mato Grosso', 'Jardim das Hortênsias', 'Vila Militar', 'Fortaleza', 'Beira Rio', 'Cazuza Ferreira', 'Tiaraju', 'Batovi', 'Vacacaí', 'Pau Fincado', 'Zona Rural / Interior') SOMENTE se a proposição mencionar ou impactar diretamente um bairro/localidade/escola/posto/estrada rural específica; caso seja de abrangência geral do município, retorne null.",
  "is_cosmetic": true ou false (true se for lei autorizativa vaga sem prazo/meta, renomeação de rua, data comemorativa ou declaração simbólica sem efeito prático obrigatório),
  "risk_flags": ["vicio_iniciativa" | "sem_fonte_custeio" | "lei_cosmetica" | "texto_vago" | "impacto_orcamentario" | "duplicidade"],
  "flaws": [
    {
      "code": "vicio_iniciativa" | "sem_custeio" | "sem_fiscalizacao" | "termos_vagos" | "sobreposicao" | "sem_prazo",
      "title": "Título curto do ponto técnico",
      "severity": "alta" | "media" | "baixa",
      "detail": "Explicação técnica neutra e objetiva em 1 frase."
    }
  ],
  "impact": {
    "target_group": "Quem é diretamente afetado",
    "financial_impact": "Sem custo direto" | "Possível aumento de despesa" | "Impacto orçamentário relevante" | "Altera tributo/arrecadação" | "Não informado na ementa",
    "effectiveness_outlook": "Alta chance prática" | "Depende de regulamentação" | "Risco de veto/inconstitucionalidade" | "Efeito meramente simbólico"
  }
}

Critérios objetivos de relevance_level:
5 = Estruturante (orçamento LOA/LDO, tributos, plano diretor, lei orgânica, lei complementar, política pública permanente ampla)
4 = Alto Impacto Prático (serviço municipal concreto, transparência, fiscalização com obrigação/prazo, melhoria de bairro/saúde/educação)
3 = Regulamentação Pontual (ajuste administrativo, convênio específico, regra de nicho)
2 = Simbólico / Declarativo (Dia Municipal de..., diretriz vaga "fica autorizado" sem obrigação real, denominação de via)
1 = Homenagem / Expediente (voto de louvor, moção de aplauso/pesar, título de cidadão)

Atenção jurídica municipal:
- Se o autor for vereador (não Executivo) e o projeto criar despesa obrigatória, cargo, estrutura de secretaria ou atribuição direta ao Poder Executivo, inclua "vicio_iniciativa" em risk_flags e detalhe em flaws.
- Se criar benefício/programa/isenção sem mencionar origem dos recursos, inclua "sem_fonte_custeio".
- Se for lei meramente autorizativa/simbólica/nome de rua/data comemorativa, marque is_cosmetic: true e inclua "lei_cosmetica" em risk_flags.
- Se não houver falhas aparentes, retorne "flaws": [] e "risk_flags": [].`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const cleaned = withoutThink
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Resposta da IA não contém JSON válido.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function getTypePriority(propType: string): number {
  const t = (propType || "").toLowerCase();
  if (t.includes("emenda")) return 1;
  if (t.includes("complementar")) return 2;
  if (t.includes("lei ordinária") || t.includes("lei ordinaria") || t === "projeto de lei") return 3;
  if (t.includes("resolução") || t.includes("resolucao")) return 4;
  if (t.includes("decreto")) return 5;
  if (t.includes("anteprojeto")) return 6;
  return 9;
}

const VALID_POCKET = new Set(["sim_imposto", "sim_gasto", "indireto", "nao"]);
const VALID_RISKS = new Set([
  "vicio_iniciativa",
  "sem_fonte_custeio",
  "lei_cosmetica",
  "texto_vago",
  "impacto_orcamentario",
  "duplicidade",
]);

const CANONICAL_NEIGHBORHOODS = [
  "Centro",
  "Bom Fim",
  "Élbio Vargas",
  "Passo da Lagoa",
  "Independência",
  "Vila Rocha",
  "São Clemente",
  "Santa Clara",
  "Medianeira",
  "Menino Jesus",
  "Vila Mariana",
  "Três de Outubro",
  "Bela Vista",
  "Santa Helena",
  "Vila Maria",
  "Cohab",
  "Bairro Brasil",
  "Esplanada",
  "Prado",
  "Vila Nova",
  "Santo Antônio",
  "Mato Grosso",
  "Jardim das Hortênsias",
  "Vila Militar",
  "Fortaleza",
  "Beira Rio",
  "Cazuza Ferreira",
  "Tiaraju",
  "Batovi",
  "Vacacaí",
  "Pau Fincado",
  "Zona Rural / Interior",
];

function normalizeCanonicalNeighborhood(raw: unknown): string | null {
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.trim();
  if (!clean || clean.toLowerCase() === "null" || clean.toLowerCase() === "nenhum") return null;
  const norm = clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const stripped = norm.replace(/^(bairro|vila|distrito|localidade)\s+/, "").trim();
  for (const canonical of CANONICAL_NEIGHBORHOODS) {
    const cNorm = canonical.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (cNorm === norm || cNorm === stripped) return canonical;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const nvidiaKey = Deno.env.get("NVIDIA_API_KEY") || Deno.env.get("NVIDIA_KEY") || "";

    if (!nvidiaKey) {
      return new Response(
        JSON.stringify({ error: "Secret NVIDIA_API_KEY não encontrada nas Edge Functions do Supabase." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Não autenticado." }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: adminRow } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (!adminRow) {
      return new Response(JSON.stringify({ error: "Permissão administrativa obrigatória." }), {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const { data: aiSetting } = await adminClient
      .from("system_settings")
      .select("value")
      .eq("key", "ai_nvidia")
      .maybeSingle();

    const cfg = (aiSetting?.value || {}) as Record<string, unknown>;
    const baseUrl = String(cfg.base_url || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
    const model = String(cfg.model || "qwen/qwen4-35b-a3b");
    const safeRpm = Math.min(35, Math.max(1, Number(cfg.rate_limit_rpm || 35)));
    const minSpacingMs = Math.ceil(60000 / safeRpm);

    const body = await req.json().catch(() => ({}));

    // Fast batch mode: classify neighborhood for up to 30 propositions in a single AI call
    if (body?.mode === "neighborhood_batch") {
      const requestedIds: string[] = Array.isArray(body?.proposition_ids)
        ? body.proposition_ids.map(String).slice(0, 30)
        : [];
      const limit = Math.min(30, Math.max(1, Number(body?.limit || 25)));

      let bQuery = adminClient
        .from("propositions")
        .select("id, proposition_type, number, year, summary")
        .is("neighborhood", null);

      if (requestedIds.length > 0) {
        bQuery = bQuery.in("id", requestedIds);
      } else {
        bQuery = bQuery.order("year", { ascending: false }).order("presentation_date", { ascending: false }).limit(limit);
      }

      const { data: batchRows, error: bErr } = await bQuery;
      if (bErr) throw bErr;

      const items = batchRows || [];
      if (items.length === 0) {
        return new Response(
          JSON.stringify({ ok: true, processed: 0, matched: 0, updated: [] }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      const batchSystemPrompt = `Você é um especialista em geografia urbana e rural de São Gabriel (RS).
Receberá uma lista de proposições da Câmara Municipal de São Gabriel (RS) e deve identificar se cada proposição se refere a um bairro ou localidade específica de São Gabriel.

LISTA OFICIAL DE BAIRROS/LOCALIDADES PERMITIDOS:
${CANONICAL_NEIGHBORHOODS.join(", ")}

REGRAS ESTRITAS:
1. Retorne EXCLUSIVAMENTE um JSON válido no formato: {"results": [{"id": "<id>", "neighborhood": "<nome exato da lista ou null>"}]}
2. Atribua um bairro/localidade SOMENTE se a ementa citar explicitamente o bairro, vila, distrito, localidade rural, estrada rural, ou uma rua/praça/escola/ESF/posto de saúde claramente localizada naquele bairro de São Gabriel.
3. Se a proposição for de abrangência municipal geral (toda a cidade, servidores, orçamento geral, homenagens sem localidade, datas comemorativas), retorne "neighborhood": null.
4. Nunca invente bairros fora da lista oficial. Na dúvida, retorne null.`;

      const compactList = items.map((p) => ({
        id: p.id,
        ref: `${p.proposition_type} ${p.number}/${p.year}`,
        ementa: String(p.summary || "").slice(0, 320),
      }));

      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${nvidiaKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 1800,
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: "system", content: batchSystemPrompt },
            { role: "user", content: JSON.stringify(compactList) },
          ],
        }),
      });

      if (!resp.ok) {
        const errTxt = await resp.text();
        throw new Error(`NVIDIA HTTP ${resp.status}: ${errTxt.slice(0, 180)}`);
      }

      const aiResp = await resp.json();
      const content = aiResp?.choices?.[0]?.message?.content || "";
      const parsed = extractJsonObject(content);
      const rawResults = Array.isArray(parsed.results) ? parsed.results : [];

      const validIds = new Set(items.map((i) => String(i.id)));
      const toUpdate: Array<{ id: string; neighborhood: string }> = [];

      for (const r of rawResults) {
        if (!r || typeof r !== "object") continue;
        const rec = r as Record<string, unknown>;
        const id = String(rec.id || "");
        if (!validIds.has(id)) continue;
        const norm = normalizeCanonicalNeighborhood(rec.neighborhood);
        if (norm) {
          toUpdate.push({ id, neighborhood: norm });
        }
      }

      const updated: Array<{ id: string; neighborhood: string }> = [];
      await Promise.all(
        toUpdate.map(async (u) => {
          const { error: uErr } = await adminClient
            .from("propositions")
            .update({ neighborhood: u.neighborhood })
            .eq("id", u.id)
            .is("neighborhood", null);
          if (!uErr) updated.push(u);
        })
      );

      return new Response(
        JSON.stringify({
          ok: true,
          processed: items.length,
          matched: updated.length,
          updated,
          model,
        }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const propositionId = body?.proposition_id ? String(body.proposition_id) : null;
    const force = Boolean(body?.force);
    const normativeOnly = body?.normative_only !== false; // default true: prioritize PL, PLC, Emendas, Decretos, Resoluções, Anteprojetos
    const batchLimit = Math.min(10, Math.max(1, Number(body?.limit || 3)));

    let query = adminClient
      .from("propositions")
      .select("id, proposition_type, category, number, year, author_name, summary, neighborhood, status, presentation_date")
      .order("year", { ascending: false })
      .order("presentation_date", { ascending: false });

    if (propositionId) {
      query = query.eq("id", propositionId).limit(1);
    } else {
      if (normativeOnly) {
        query = query.eq("category", "normativa");
      }
      if (!force) {
        query = query.is("ai_analyzed_at", null);
      }
      query = query.limit(60);
    }

    const { data: props, error: fetchErr } = await query;
    if (fetchErr) throw fetchErr;

    const sorted = (props || []).sort((a, b) => {
      const pa = getTypePriority(a.proposition_type);
      const pb = getTypePriority(b.proposition_type);
      if (pa !== pb) return pa - pb;
      if (b.year !== a.year) return b.year - a.year;
      return String(b.presentation_date || "").localeCompare(String(a.presentation_date || ""));
    });

    const list = sorted.slice(0, batchLimit);
    if (list.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, analyzed: 0, message: "Todos os projetos prioritários já estão analisados." }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    let analyzed = 0;
    const errors: { id: string; error: string }[] = [];

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const reqStart = Date.now();

      try {
        const userPrompt = `Analise esta proposição da Câmara Municipal de São Gabriel (RS):
Tipo: ${p.proposition_type} nº ${p.number}/${p.year}
Categoria cadastrada: ${p.category}
Autor: ${p.author_name}
Bairro citado: ${p.neighborhood || "Não especificado"}
Situação atual: ${p.status}
Ementa/Texto: ${p.summary}`;

        const resp = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${nvidiaKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.15,
            max_tokens: 1400,
            chat_template_kwargs: { enable_thinking: false },
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userPrompt },
            ],
          }),
        });

        if (!resp.ok) {
          const errTxt = await resp.text();
          throw new Error(`NVIDIA HTTP ${resp.status}: ${errTxt.slice(0, 180)}`);
        }

        const aiResp = await resp.json();
        const content = aiResp?.choices?.[0]?.message?.content || "";
        const parsed = extractJsonObject(content);

        const level = Math.min(5, Math.max(1, Math.round(Number(parsed.relevance_level) || 3)));
        const flaws = Array.isArray(parsed.flaws) ? parsed.flaws.slice(0, 5) : [];
        const impact = parsed.impact && typeof parsed.impact === "object" ? parsed.impact : {};
        const pocketRaw = String(parsed.pocket_impact || "nao").toLowerCase();
        const pocketImpact = VALID_POCKET.has(pocketRaw) ? pocketRaw : "nao";
        const riskFlags = Array.isArray(parsed.risk_flags)
          ? parsed.risk_flags.map((r) => String(r).toLowerCase()).filter((r) => VALID_RISKS.has(r))
          : [];
        const themeStr = String(parsed.theme || "Administração e Transparência").slice(0, 60);
        const aiNeighborhood = normalizeCanonicalNeighborhood(parsed.neighborhood);
        const existingNeighborhood = normalizeCanonicalNeighborhood(p.neighborhood);
        const resolvedNeighborhood = existingNeighborhood || aiNeighborhood || p.neighborhood || null;

        const { error: updErr } = await adminClient
          .from("propositions")
          .update({
            relevance_level: level,
            relevance_label: String(parsed.relevance_label || "Regulamentação Pontual"),
            relevance_reason: String(parsed.relevance_reason || ""),
            theme: themeStr,
            ai_theme: themeStr,
            neighborhood: resolvedNeighborhood,
            ai_plain_summary: String(parsed.plain_summary || ""),
            ai_summary: String(parsed.plain_summary || ""),
            ai_pocket_impact: pocketImpact,
            ai_pocket_label: String(parsed.pocket_label || "").slice(0, 80) || null,
            ai_who_benefits: String(parsed.who_benefits || "").slice(0, 240) || null,
            ai_is_cosmetic: Boolean(parsed.is_cosmetic),
            ai_risk_flags: riskFlags,
            ai_flaws: flaws,
            ai_impact: impact,
            ai_analyzed_at: new Date().toISOString(),
            ai_model: model,
          })
          .eq("id", p.id);

        if (updErr) throw updErr;
        analyzed++;
      } catch (err) {
        errors.push({ id: p.id, error: err instanceof Error ? err.message : String(err) });
      }

      if (i < list.length - 1) {
        const elapsed = Date.now() - reqStart;
        if (elapsed < minSpacingMs) {
          await sleep(minSpacingMs - elapsed);
        }
      }
    }

    await adminClient.from("sync_logs").insert({
      source_name: `ai_nvidia_v3 (${model})`,
      status: errors.length === 0 ? "success" : analyzed > 0 ? "partial" : "error",
      records_processed: list.length,
      records_inserted: analyzed,
      error_message: errors.length > 0 ? errors.map((e) => e.error).join("; ").slice(0, 300) : null,
      triggered_by: userData.user.id,
      finished_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({
        ok: true,
        analyzed,
        total_attempted: list.length,
        rate_limit_rpm_used: safeRpm,
        model,
        errors,
      }),
      { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
