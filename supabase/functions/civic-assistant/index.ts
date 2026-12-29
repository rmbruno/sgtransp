import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SG_POPULATION = 58487;

function normalizeText(s = ""): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
  if (start === -1 || end === -1) {
    return { answer: withoutThink.slice(0, 600), links: [] };
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

const ASSISTANT_SYSTEM = `Você é o Assistente Cidadão oficial do portal SG Transparente (Câmara Municipal de Vereadores de São Gabriel - RS).
Regras OBRIGATÓRIAS:
1. Responda em português brasileiro claro, direto e imparcial (máximo 4 a 5 frases).
2. Use EXCLUSIVAMENTE os números e fatos oficiais fornecidos no CONTEXTO abaixo. Nunca invente valores, leis ou nomes.
3. Respeite a LGPD: NUNCA mencione nomes completos de servidores não-eletivos (apenas vereadores podem ser citados pelo nome completo).
4. Responda EXCLUSIVAMENTE em JSON válido:
{
  "answer": "Sua resposta clara e objetiva com os dados oficiais.",
  "links": [
    { "label": "Texto curto do botão", "to": "/quanto-custa" | "/proposicoes" | "/diarias" | "/compras" | "/vereadores" | "/estrutura" | "/comparar" | "/sessoes" | "/folha" }
  ]
}`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const nvidiaKey = Deno.env.get("NVIDIA_API_KEY") || Deno.env.get("NVIDIA_KEY") || "";

    if (!nvidiaKey) {
      return new Response(JSON.stringify({ error: "Assistente temporariamente indisponível." }), {
        status: 503,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const rawQuestion = String(body?.question || "").trim().slice(0, 260);
    if (rawQuestion.length < 4) {
      return new Response(JSON.stringify({ error: "Digite uma pergunta com pelo menos 4 caracteres." }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const normQ = normalizeText(rawQuestion);
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1. Check 24h cache first (zero NVIDIA quota used!)
    const { data: cached } = await adminClient
      .from("ai_assistant_cache")
      .select("answer, suggested_links, created_at")
      .eq("question_hash", normQ)
      .maybeSingle();

    if (cached) {
      const ageMs = Date.now() - new Date(cached.created_at).getTime();
      if (ageMs < 24 * 60 * 60 * 1000) {
        return new Response(
          JSON.stringify({
            ok: true,
            cached: true,
            answer: cached.answer,
            links: Array.isArray(cached.suggested_links) ? cached.suggested_links : [],
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
    }

    // 2. Fetch compact official context from Supabase (no non-elected servant names!)
    const [pay26Res, pur26Res, diRes, statsRes, staffRes, propsRes, aiSettingRes] = await Promise.all([
      adminClient.from("payroll_records").select("employment_type, gross_salary").eq("year", 2026).limit(1000),
      adminClient.from("purchases").select("supplier_name, modality, amount_committed, year").order("amount_committed", { ascending: false }).limit(200),
      adminClient.from("diarias").select("year, amount_paid, amount_returned, amount_net").limit(600),
      adminClient
        .from("v_councilor_stats")
        .select("parliamentary_name, party, status, board_role, normative_propositions, oversight_propositions, diarias_net, diarias_returned, diarias_count, active_advisors")
        .eq("status", "em_exercicio")
        .order("normative_propositions", { ascending: false }),
      adminClient.from("staff_members").select("employment_type, assignment_type, gross_salary").eq("is_active", true),
      adminClient
        .from("propositions")
        .select("id, proposition_type, number, year, author_name, summary, ai_plain_summary, neighborhood")
        .eq("category", "normativa")
        .order("year", { ascending: false })
        .order("presentation_date", { ascending: false })
        .limit(120),
      adminClient.from("system_settings").select("value").eq("key", "ai_nvidia").maybeSingle(),
    ]);

    const pay26 = (pay26Res.data || []).reduce((a, r) => a + Number(r.gross_salary || 0), 0);
    const purAll = pur26Res.data || [];
    const pur26 = purAll.filter((p) => Number(p.year) === 2026).reduce((a, p) => a + Number(p.amount_committed || 0), 0);
    const diAll = diRes.data || [];
    const di26Net = diAll.filter((d) => Number(d.year) === 2026).reduce((a, d) => a + Number(d.amount_net || 0), 0);
    const diTotalPaid = diAll.reduce((a, d) => a + Number(d.amount_paid || 0), 0);
    const diTotalRet = diAll.reduce((a, d) => a + Number(d.amount_returned || 0), 0);
    const spent2026 = pay26 + pur26 + di26Net;
    const perCapita2026 = spent2026 / SG_POPULATION;

    const staffActive = staffRes.data || [];
    const ccCount = staffActive.filter((s) => s.employment_type === "comissionado").length;
    const efCount = staffActive.filter((s) => s.employment_type === "efetivo").length;

    const qTokens = normQ.split(" ").filter((t) => t.length >= 3);
    const matchedProps = (propsRes.data || [])
      .filter((p) => {
        const hay = normalizeText(`${p.proposition_type} ${p.number} ${p.author_name} ${p.summary} ${p.ai_plain_summary || ""} ${p.neighborhood || ""}`);
        return qTokens.some((tok) => hay.includes(tok));
      })
      .slice(0, 5);

    const councilorLines = (statsRes.data || [])
      .map(
        (c) =>
          `${c.parliamentary_name} (${c.party}${c.board_role ? `, ${c.board_role}` : ""}): ${c.normative_propositions} PLs, ${c.oversight_propositions} fisc., diárias líq. R$ ${Number(c.diarias_net || 0).toFixed(2)} (${c.diarias_count}x), ${c.active_advisors} CCs vinculados`
      )
      .join("\n");

    const topSuppliers = purAll
      .slice(0, 5)
      .map((p) => `${p.supplier_name} (${p.modality}, ${p.year}): R$ ${Number(p.amount_committed || 0).toFixed(2)}`)
      .join("\n");

    const propSnippet = matchedProps
      .map((p) => `${p.proposition_type} ${p.number}/${p.year} (${p.author_name}): ${(p.ai_plain_summary || p.summary).slice(0, 140)}`)
      .join("\n");

    const context = `DADOS OFICIAIS DA CÂMARA DE SÃO GABRIEL (RS) — População IBGE: ${SG_POPULATION} hab.
- Gasto total apurado 2026 (Folha + Compras + Diárias): R$ ${spent2026.toFixed(2)} (Custo por morador em 2026: R$ ${perCapita2026.toFixed(2)})
- Folha 2026: R$ ${pay26.toFixed(2)} | Compras 2026: R$ ${pur26.toFixed(2)} | Diárias 2026: R$ ${di26Net.toFixed(2)}
- Diárias 2024–2026: ${diAll.length} viagens | Pago: R$ ${diTotalPaid.toFixed(2)} | Devolvido: R$ ${diTotalRet.toFixed(2)}
- Quadro ativo (Nov/2026): 17 vereadores (15 em exercício) + ${ccCount} cargos em comissão (CC) + ${efCount} efetivos = 109 servidores/agentes.
- Vereadores em exercício (dados acumulados 2024–2026):
${councilorLines}
- Maiores empenhos de compras:
${topSuppliers}
- Projetos de lei relacionados à pergunta:
${propSnippet || "Nenhum projeto específico encontrado pelos termos exatos."}`;

    const cfg = (aiSettingRes.data?.value || {}) as Record<string, unknown>;
    const baseUrl = String(cfg.base_url || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
    const model = String(cfg.model || "qwen/qwen4-35b-a3b");

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${nvidiaKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        max_tokens: 550,
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          { role: "system", content: ASSISTANT_SYSTEM },
          { role: "user", content: `CONTEXTO OFICIAL:\n${context}\n\nPERGUNTA DO CIDADÃO: ${rawQuestion}` },
        ],
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`NVIDIA HTTP ${resp.status}: ${errTxt.slice(0, 140)}`);
    }

    const aiResp = await resp.json();
    const content = aiResp?.choices?.[0]?.message?.content || "";
    const parsed = extractJsonObject(content);
    const answer = String(parsed.answer || "Não encontrei dados suficientes para responder com precisão.").trim();
    const allowedRoutes = new Set([
      "/quanto-custa",
      "/proposicoes",
      "/diarias",
      "/compras",
      "/vereadores",
      "/estrutura",
      "/comparar",
      "/sessoes",
      "/folha",
    ]);
    const links = Array.isArray(parsed.links)
      ? parsed.links
          .filter((l: any) => l && allowedRoutes.has(String(l.to)))
          .slice(0, 3)
          .map((l: any) => ({ label: String(l.label || "Ver detalhes").slice(0, 40), to: String(l.to) }))
      : [];

    // Save to 24h cache
    await adminClient
      .from("ai_assistant_cache")
      .upsert(
        {
          question_hash: normQ,
          question: rawQuestion,
          answer,
          suggested_links: links,
          created_at: new Date().toISOString(),
        },
        { onConflict: "question_hash" }
      );

    return new Response(
      JSON.stringify({ ok: true, cached: false, answer, links }),
      { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Erro ao consultar o assistente." }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
