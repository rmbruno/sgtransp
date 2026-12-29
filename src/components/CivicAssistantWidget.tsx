import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, X, Send, ArrowRight, Loader2 } from 'lucide-react'

interface AssistantLink {
  label: string
  to: string
}

interface AssistantMessage {
  role: 'user' | 'assistant'
  text: string
  links?: AssistantLink[]
  cached?: boolean
}

const STARTER_QUESTIONS = [
  'Quanto custa a Câmara por morador em 2026?',
  'Quem mais apresentou projetos de lei?',
  'Quantos assessores (CC) a Câmara tem hoje?',
  'Quanto foi pago e devolvido em diárias?',
]

export function CivicAssistantWidget() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      role: 'assistant',
      text: 'Olá! Sou o Assistente do SG Transparente. Pergunte sobre gastos por morador, projetos de lei, vereadores, diárias ou compras da Câmara de São Gabriel.',
      links: [
        { label: 'Quanto Custa', to: '/quanto-custa' },
        { label: 'Projetos de Lei', to: '/proposicoes' },
      ],
    },
  ])

  async function askQuestion(questionText: string) {
    const q = questionText.trim()
    if (q.length < 4 || loading) return
    setMessages((prev) => [...prev, { role: 'user', text: q }])
    setInput('')
    setLoading(true)

    try {
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/civic-assistant`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ question: q }),
        }
      )
      const json = await resp.json().catch(() => null)
      if (!resp.ok || !json?.ok) {
        throw new Error(json?.error || 'Não foi possível consultar o assistente agora.')
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: json.answer,
          links: Array.isArray(json.links) ? json.links : [],
          cached: Boolean(json.cached),
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Erro temporário ao consultar a IA. Tente novamente em instantes.',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    askQuestion(input)
  }

  return (
    <>
      {/* Floating Trigger Button (positioned cleanly above mobile bottom bar) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Assistente IA do SG Transparente"
          className="fixed right-4 bottom-20 lg:bottom-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#0F2942] hover:bg-[#163a5c] text-white px-4 py-3 text-xs font-extrabold shadow-lg shadow-[#0F2942]/30 ring-2 ring-emerald-400/60 active:scale-95 transition-all"
        >
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <span>Pergunte à IA</span>
        </button>
      )}

      {/* Drawer / Popover Panel */}
      {open && (
        <div className="fixed inset-x-3 bottom-20 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-[400px] z-50 rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col max-h-[72vh] overflow-hidden">
          <div className="bg-[#0F2942] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">Pergunte ao SG Transparente</p>
                <p className="text-[10px] text-slate-300 truncate">
                  Respostas com dados reais da Câmara + TCE-RS
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Fechar assistente"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/60">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#0F2942] text-white rounded-br-sm'
                      : 'bg-white border border-slate-200/80 text-slate-800 rounded-bl-sm'
                  }`}
                >
                  <p className="whitespace-pre-line">{m.text}</p>
                  {m.links && m.links.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {m.links.map((l) => (
                        <Link
                          key={`${l.to}-${l.label}`}
                          to={l.to}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          {l.label}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                Consultando dados oficiais...
              </div>
            )}
          </div>

          {/* Starter Chips */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 py-2 border-t border-slate-100 bg-white flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askQuestion(q)}
                  className="shrink-0 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre gastos, projetos ou vereadores..."
              maxLength={240}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:border-[#0F2942] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 4}
              className="rounded-xl bg-emerald-600 p-2 text-white hover:bg-emerald-700 disabled:opacity-40"
              aria-label="Enviar pergunta"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  )
}
