// Busca e filtro por assunto da lista de posts (layouts/_partials/sg/lista-posts.html).
(() => {
  const raiz = document.querySelector(".sg-lista")
  if (!raiz) return

  const busca = raiz.querySelector("[data-busca]")
  const chips = raiz.querySelectorAll(".sg-chip")
  const posts = raiz.querySelectorAll("[data-post]")
  const meses = raiz.querySelectorAll("[data-mes]")
  const vazio = raiz.querySelector("[data-vazio]")
  if (!busca || !vazio) return
  let assunto = ""

  // Busca sem acento: "reflexao" encontra "Reflexão".
  const normalizar = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
  // data-assunto vem do urlize do Hugo ("pol%C3%ADtica"); na URL da página usamos "politica".
  const chaveAssunto = (s) => normalizar(decodeURIComponent(s || ""))

  const aplicar = () => {
    const termo = normalizar(busca.value || "")
    let visiveis = 0

    posts.forEach((post) => {
      const temAssunto = !assunto || post.dataset.assuntos.split(" ").includes(assunto)
      const temTermo = !termo || normalizar(post.dataset.texto).includes(termo)
      post.hidden = !(temAssunto && temTermo)
      if (!post.hidden) visiveis++
    })

    meses.forEach((mes) => {
      mes.hidden = !mes.querySelector("[data-post]:not([hidden])")
    })

    vazio.hidden = visiveis > 0
  }

  // O filtro e a busca ficam na URL (?assunto=reflexao&q=deus), para dar para compartilhar o link.
  const salvarNaUrl = () => {
    const url = new URL(location.href)
    const termo = busca.value.trim()
    assunto ? url.searchParams.set("assunto", chaveAssunto(assunto)) : url.searchParams.delete("assunto")
    termo ? url.searchParams.set("q", termo) : url.searchParams.delete("q")
    history.replaceState(null, "", url)
  }

  // Marca o chip do assunto e devolve o valor dele ("" se não achar)
  const marcarChip = (valor) => {
    let achou = ""
    chips.forEach((c) => {
      const ativo = chaveAssunto(c.dataset.assunto) === chaveAssunto(valor)
      if (ativo) achou = c.dataset.assunto
      c.classList.toggle("is-active", ativo)
      c.setAttribute("aria-pressed", String(ativo))
    })
    return achou
  }

  busca.addEventListener("input", () => {
    aplicar()
    salvarNaUrl()
  })

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      assunto = chip.dataset.assunto
      marcarChip(assunto)
      aplicar()
      salvarNaUrl()
    })
  })

  // Estado inicial vindo da URL
  const params = new URLSearchParams(location.search)
  assunto = marcarChip(params.get("assunto") || "")
  if (!assunto) marcarChip("")
  busca.value = params.get("q") || ""
  if (assunto || busca.value) aplicar()
})()
