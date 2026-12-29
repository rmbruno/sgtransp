import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

async function callNvidia(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<Record<string, unknown>> {
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      max_tokens: 700,
      chat_template_kwargs: { enable_thinking: false },
      messages: [
        { role: "system", content: systemPrompt },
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
  return extractJsonObject(content);
}

const PURCHASES_SYSTEM = `Você é um auditor de transparência municipal de São Gabriel (RS).
Traduza a descrição contábil de um empenho/compra da Câmara Municipal para português claro e classifique em uma categoria cidadã.
Responda EXCLUSIVAMENTE com JSON válido:
{
  "plain_description": "Frase curta e clara (máx. 140 caracteres) explicando o que foi comprado/contratado de verdade.",
  "category": "Combustível / Frota" | "Informática / Software" | "Mídia / Publicidade" | "Obras / Manutenção" | "Escritório / Limpeza" | "Consultoria / Jurídico" | "Energia / Água / Telefonia" | "Eventos / Serviços" | "Outros"
}`;

const DIARIAS_SYSTEM = `Você é um auditor de transparência municipal imparcial de São Gabriel (RS).
Avalie a clareza da finalidade/motivo de uma diária oficial da Câmara Municipal SEM juízo político.
Responda EXCLUSIVAMENTE com JSON válido:
{
  "clarity": "clara" | "parcial" | "generica",
  "category": "Curso / Capacitação" | "Agenda Estadual / POA" | "Busca de Emendas / Brasília" | "Evento / Congresso" | "Agenda Institucional" | "Não Especificado",
  "reason": "Frase objetiva (máx. 110 caracteres) explicando a classificação."
}
Critérios:
- "clara": informa evento específico, órgão visitado ou pauta verificável.
- "parcial": cita destino ou área geral mas sem detalhar evento/órgão/pauta.
- "generica": frase vaga como "assuntos de interesse do município/legislativo" ou texto vazio/incompleto.`;

const COUNCILOR_SYSTEM = `Você é um analista imparcial de dados legislativos da Câmara Municipal de São Gabriel (RS).
Com base EXCLUSIVAMENTE nos números oficiais fornecidos, gere um boletim neutro, factual e sem viés partidário.
Responda EXCLUSIVAMENTE com JSON válido:
{
  "bulletin": "Resumo executivo neutro em 2 a 3 frases citando os fatos principais do mandato.",
  "focus_area": "Principal área de atuação (ex: Infraestrutura e Obras, Saúde e Social, Fiscalização, Atuação Geral)",
  "strength": "1 ponto forte objetivo comprovado pelos números (máx. 120 caracteres).",
  "attention_point": "1 ponto de atenção objetivo comprovado pelos números (máx. 120 caracteres)."
}`;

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
      return new Response(JSON.stringify({ error: "Secret NVIDIA_API_KEY não configurada." }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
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
    const target = String(body?.target || "purchases");
    const limit = Math.min(5, Math.max(1, Number(body?.limit || 1)));
    const force = Boolean(body?.force);

    let analyzed = 0;
    const errors: { id: string; error: string }[] = [];

    if (target === "purchases") {
      let q = adminClient
        .from("purchases")
        .select("id, supplier_name, category, modality, description, amount_committed, year")
        .order("year", { ascending: false })
        .order("amount_committed", { ascending: false })
        .limit(limit);
      if (!force) q = q.is("ai_analyzed_at", null);
      const { data: rows, error } = await q;
      if (error) throw error;

      const list = rows || [];
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const t0 = Date.now();
        try {
          const parsed = await callNvidia(
            baseUrl,
            nvidiaKey,
            model,
            PURCHASES_SYSTEM,
            `Fornecedor: ${p.supplier_name}\nModalidade: ${p.modality}\nCategoria TCE-RS: ${p.category}\nValor: R$ ${p.amount_committed}\nDescrição original: ${p.description}`
          );
          const { error: uErr } = await adminClient
            .from("purchases")
            .update({
              ai_plain_description: String(parsed.plain_description || "").slice(0, 180) || null,
              ai_category: String(parsed.category || "Outros").slice(0, 60),
              ai_analyzed_at: new Date().toISOString(),
            })
            .eq("id", p.id);
          if (uErr) throw uErr;
          analyzed++;
        } catch (err) {
          errors.push({ id: p.id, error: err instanceof Error ? err.message : String(err) });
        }
        if (i < list.length - 1) {
          const wait = minSpacingMs - (Date.now() - t0);
          if (wait > 0) await sleep(wait);
        }
      }
      return new Response(
        JSON.stringify({ ok: true, target, analyzed, total_attempted: list.length, errors }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    if (target === "diarias") {
      let q = adminClient
        .from("diarias")
        .select("id, beneficiary_role, destination, purpose, amount_paid, amount_returned, year")
        .order("year", { ascending: false })
        .order("departure_date", { ascending: false })
        .limit(limit);
      if (!force) q = q.is("ai_analyzed_at", null);
      const { data: rows, error } = await q;
      if (error) throw error;

      const list = rows || [];
      const validClarity = new Set(["clara", "parcial", "generica"]);
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        const t0 = Date.now();
        try {
          const parsed = await callNvidia(
            baseUrl,
            nvidiaKey,
            model,
            DIARIAS_SYSTEM,
            `Cargo: ${d.beneficiary_role || "Agente Público"}\nDestino: ${d.destination}\nAno: ${d.year}\nValor pago: R$ ${d.amount_paid} (devolvido: R$ ${d.amount_returned})\nFinalidade informada: ${d.purpose || "Não informada"}`
          );
          const rawC = String(parsed.clarity || "parcial").toLowerCase();
          const clarity = validClarity.has(rawC) ? rawC : "parcial";
          const { error: uErr } = await adminClient
            .from("diarias")
            .update({
              ai_clarity: clarity,
              ai_category: String(parsed.category || "Agenda Institucional").slice(0, 60),
              ai_reason: String(parsed.reason || "").slice(0, 140) || null,
              ai_analyzed_at: new Date().toISOString(),
            })
            .eq("id", d.id);
          if (uErr) throw uErr;
          analyzed++;
        } catch (err) {
          errors.push({ id: d.id, error: err instanceof Error ? err.message : String(err) });
        }
        if (i < list.length - 1) {
          const wait = minSpacingMs - (Date.now() - t0);
          if (wait > 0) await sleep(wait);
        }
      }
      return new Response(
        JSON.stringify({ ok: true, target, analyzed, total_attempted: list.length, errors }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    if (target === "councilors") {
      let q = adminClient
        .from("councilors")
        .select("id, parliamentary_name, party, board_role, status")
        .eq("status", "em_exercicio")
        .order("parliamentary_name")
        .limit(limit);
      if (!force) q = q.is("ai_bulletin_updated_at", null);
      const { data: rows, error } = await q;
      if (error) throw error;

      const list = rows || [];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const t0 = Date.now();
        try {
          const [{ data: stat }, { data: recentProps }, { data: staffRows }] = await Promise.all([
            adminClient.from("v_councilor_stats").select("*").eq("id", c.id).maybeSingle(),
            adminClient
              .from("propositions")
              .select("proposition_type, summary, category, year")
              .eq("councilor_id", c.id)
              .eq("category", "normativa")
              .order("year", { ascending: false })
              .limit(6),
            adminClient
              .from("staff_members")
              .select("gross_salary")
              .eq("councilor_id", c.id)
              .eq("is_active", true),
          ]);

          const teamCost = (staffRows || []).reduce((a, s) => a + Number(s.gross_salary || 0), 0);
          const propListTxt = (recentProps || [])
            .map((p) => `- [${p.year}] ${p.proposition_type}: ${String(p.summary || "").slice(0, 100)}`)
            .join("\n");

          const userPrompt = `Vereador: ${c.parliamentary_name} (${c.party})${c.board_role ? ` — ${c.board_role}` : ""}
Projetos normativos (PL/PLC/Res.): ${stat?.normative_propositions || 0}
Fiscalização (Pedidos Info/Req.): ${stat?.oversight_propositions || 0}
Homenagens / Simbólicas: ${stat?.symbolic_propositions || 0}
Diárias pagas (2024–2026): R$ ${stat?.diarias_paid || 0} | Devolvidas: R$ ${stat?.diarias_returned || 0} | Líquido: R$ ${stat?.diarias_net || 0} (${stat?.diarias_count || 0} viagens)
Ausências registradas: ${(stat?.sessions_justified || 0) + (stat?.sessions_unjustified || 0)}
Assessores vinculados ativos: ${(staffRows || []).length} (Folha mensal equipe: R$ ${teamCost.toFixed(2)})
Amostra de projetos normativos recentes:\n${propListTxt || "Nenhum projeto normativo listado."}`;

          const parsed = await callNvidia(baseUrl, nvidiaKey, model, COUNCILOR_SYSTEM, userPrompt);
          const { error: uErr } = await adminClient
            .from("councilors")
            .update({
              ai_bulletin: String(parsed.bulletin || "").slice(0, 450) || null,
              ai_focus_area: String(parsed.focus_area || "Atuação Geral").slice(0, 80),
              ai_strength: String(parsed.strength || "").slice(0, 180) || null,
              ai_attention_point: String(parsed.attention_point || "").slice(0, 180) || null,
              ai_bulletin_updated_at: new Date().toISOString(),
            })
            .eq("id", c.id);
          if (uErr) throw uErr;
          analyzed++;
        } catch (err) {
          errors.push({ id: c.id, error: err instanceof Error ? err.message : String(err) });
        }
        if (i < list.length - 1) {
          const wait = minSpacingMs - (Date.now() - t0);
          if (wait > 0) await sleep(wait);
        }
      }
      return new Response(
        JSON.stringify({ ok: true, target, analyzed, total_attempted: list.length, errors }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: `Target desconhecido: ${target}` }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
