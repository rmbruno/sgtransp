import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function normalize(str = ""): string {
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function classifyPortaria(ementa = ""): "nomeacao" | "exoneracao" | "relotacao" | "comissao" | "sindicancia" | "outro" {
  const e = normalize(ementa);
  if (e.includes("sindicancia") || e.includes("processo administrativo")) return "sindicancia";
  if (e.includes("exoner") || e.includes("dispensa") || e.includes("deslig")) return "exoneracao";
  if (e.includes("nomeia") || e.includes("nomeac") || e.includes("admiss") || e.includes("contrata")) return "nomeacao";
  if (e.includes("lotac") || e.includes("relot") || e.includes("designa") || e.includes("gabinete") || e.includes("cedenc")) {
    return e.includes("comissao") ? "comissao" : "relotacao";
  }
  if (e.includes("comissao")) return "comissao";
  return "outro";
}

function parseNumberAndYear(titulo = "", dateStr = "") {
  const m = String(titulo).match(/N[º°]?\s*0*(\d+)\s*\/\s*(\d{4})/i);
  if (m) return { number: m[1].padStart(4, "0"), year: Number(m[2]) };
  const year = dateStr && /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : new Date().getFullYear();
  return { number: "S/N", year };
}

function extractExternalId(link = "", fallback = "") {
  const m = String(link).match(/\/(\d+)(?:#|$)/);
  return m ? `portaria-${m[1]}` : fallback;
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

const PORTARIA_SYSTEM = `Você é um auditor administrativo da Câmara Municipal de Vereadores de São Gabriel (RS).
Leia o texto oficial de uma Portaria de Pessoal e extraia os dados estruturados com precisão absoluta. NUNCA invente nomes ou vínculos que não estejam no texto.
Responda EXCLUSIVAMENTE com JSON válido no formato:
{
  "ordinance_number": "Portaria nº 0400/2026" ou null,
  "action": "nomeacao" | "exoneracao" | "relotacao" | "comissao" | "outro",
  "server_name": "Nome completo do servidor citado na portaria" ou null,
  "role_title": "Cargo exato (ex: Assessor Parlamentar, Assessor Legislativo, Chefe de Gabinete, Diretor...)" ou null,
  "councilor_name": "Nome do Vereador cujo gabinete/indicação é citado no texto" ou null,
  "department": "Setor ou Gabinete citado (ex: Gabinete Vereador Fulano, Presidência, Procuradoria, Diretoria Administrativa)" ou null,
  "assignment_type": "gabinete" | "orgao_presidido" | "indicacao_setor" | "setor_casa",
  "effective_date": "YYYY-MM-DD" ou null,
  "summary": "Resumo claro em 1 frase (máx. 140 caracteres)"
}
Regras para assignment_type:
- "gabinete": quando lotado diretamente no gabinete de um vereador.
- "orgao_presidido": quando lotado na Presidência ou Procuradoria da Mulher vinculada ao vereador titular.
- "indicacao_setor": quando o texto cita cargo em comissão em setor administrativo mas por indicação de vereador.
- "setor_casa": quando lotado em setor da Câmara sem vínculo a vereador específico.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const authHeader = req.headers.get("Authorization") || "";

    if (!authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ ok: false, error: "Autorização obrigatória." }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (!userData?.user) {
      return new Response(JSON.stringify({ ok: false, error: "Sessão inválida." }), {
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
      return new Response(JSON.stringify({ ok: false, error: "Permissão administrativa obrigatória." }), {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "sync");

    // =========================================================================
    // ACTION 1: SYNC — Vasculha Portarias na API oficial jsonweb da Câmara
    // =========================================================================
    if (action === "sync") {
      const targetYear = Number(body.year || new Date().getFullYear());
      const maxPages = Math.min(20, Math.max(1, Number(body.maxPages || 12)));

      const { data: cfgRow } = await adminClient
        .from("system_settings")
        .select("value")
        .eq("key", "camara_api")
        .maybeSingle();
      const cfg = (cfgRow?.value || {}) as Record<string, unknown>;
      const baseUrl = String(cfg.base_url || "https://www.camarasg.rs.gov.br/jsonweb/web-aplicativo.php");
      const token = String(cfg.token || Deno.env.get("CAMARA_API_TOKEN") || "").trim();

      if (!token) {
        return new Response(
          JSON.stringify({ ok: false, error: "Token keysoft da Câmara não configurado em Configurações." }),
          { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      // Carrega status existentes para não sobrescrever portarias já processadas/ignoradas
      const { data: existingRows } = await adminClient
        .from("portarias_registry")
        .select("external_id, status")
        .eq("year", targetYear);
      const existingStatus = new Map<string, string>(
        (existingRows || []).map((r: { external_id: string; status: string }) => [r.external_id, r.status])
      );

      const collected: Record<string, unknown>[] = [];
      let pagesScanned = 0;

      for (let page = 1; page <= maxPages; page++) {
        const url = `${baseUrl}?keysoft=${encodeURIComponent(token)}&call=legislacoes&tipo=Portarias&pagina=${page}`;
        const resp = await fetch(url, { headers: { Accept: "application/json" } });
        if (!resp.ok) break;
        const txt = await resp.text();
        let items: Record<string, unknown>[] = [];
        try {
          const parsed = JSON.parse(txt);
          items = Array.isArray(parsed) ? parsed : [];
        } catch {
          items = [];
        }
        if (items.length === 0) break;
        pagesScanned++;

        let oldestOnPage = 9999;
        for (const it of items) {
          const titulo = String(it.titulo || "").trim();
          const dataStr = String(it.data || "").trim();
          const ementa = String(it.ementa || "").replace(/\u00A0/g, " ").trim();
          const link = String(it.link || "").trim();
          const { number, year } = parseNumberAndYear(titulo, dataStr);
          if (year < oldestOnPage) oldestOnPage = year;
          if (year !== targetYear) continue;

          const externalId = extractExternalId(link, `portaria-${year}-${number}`);
          const category = classifyPortaria(ementa);
          const prevSt = existingStatus.get(externalId);

          collected.push({
            external_id: externalId,
            number,
            year,
            title: titulo || `PORTARIA Nº ${number}/${year}`,
            summary: ementa || null,
            published_at: dataStr ? new Date(dataStr.replace(" ", "T") + "-03:00").toISOString() : null,
            category,
            source_url: link || null,
            status: prevSt || "pendente",
          });
        }

        if (oldestOnPage < targetYear) break;
      }

      if (collected.length > 0) {
        // Deduplica por external_id antes do upsert
        const uniqueMap = new Map<string, Record<string, unknown>>();
        for (const row of collected) {
          uniqueMap.set(String(row.external_id), row);
        }
        const uniqueRows = Array.from(uniqueMap.values());
        const { error: upErr } = await adminClient
          .from("portarias_registry")
          .upsert(uniqueRows, { onConflict: "external_id" });
        if (upErr) throw upErr;

        const relevantCount = uniqueRows.filter((r) => r.category !== "outro").length;
        return new Response(
          JSON.stringify({
            ok: true,
            year: targetYear,
            pagesScanned,
            totalFound: uniqueRows.length,
            relevantFound: relevantCount,
          }),
          { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ ok: true, year: targetYear, pagesScanned, totalFound: 0, relevantFound: 0 }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // ACTION 2: PARSE — Lê texto extraído do PDF de uma Portaria via IA NVIDIA
    // =========================================================================
    if (action === "parse") {
      const text = String(body.text || "").trim();
      const filename = String(body.filename || "portaria.pdf");
      const councilorNames = Array.isArray(body.councilorNames)
        ? body.councilorNames.map((n: unknown) => String(n)).slice(0, 40)
        : [];

      if (text.length < 25) {
        return new Response(JSON.stringify({ ok: false, error: "Texto do PDF muito curto ou vazio." }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      const nvidiaKey = Deno.env.get("NVIDIA_API_KEY") || "";
      if (!nvidiaKey) {
        return new Response(JSON.stringify({ ok: false, error: "NVIDIA_API_KEY não configurada." }), {
          status: 500,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }

      const { data: aiCfg } = await adminClient
        .from("system_settings")
        .select("value")
        .eq("key", "ai_nvidia")
        .maybeSingle();
      const aiVal = (aiCfg?.value || {}) as Record<string, unknown>;
      const baseUrl = String(aiVal.base_url || "https://integrate.api.nvidia.com/v1");
      const model = String(aiVal.model || "qwen/qwen4-35b-a3b");

      const userPrompt = `Arquivo: ${filename}
Vereadores conhecidos da Câmara de São Gabriel: ${councilorNames.join(", ") || "N/A"}

Texto extraído do PDF da Portaria:
"""
${text.slice(0, 4500)}
"""`;

      const aiResp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${nvidiaKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 650,
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: "system", content: PORTARIA_SYSTEM },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!aiResp.ok) {
        const errTxt = await aiResp.text();
        throw new Error(`NVIDIA HTTP ${aiResp.status}: ${errTxt.slice(0, 180)}`);
      }
      const aiJson = await aiResp.json();
      const content = aiJson?.choices?.[0]?.message?.content || "";
      const parsed = extractJsonObject(content);

      return new Response(JSON.stringify({ ok: true, filename, parsed }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: false, error: `Ação desconhecida: ${action}` }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Erro interno" }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
