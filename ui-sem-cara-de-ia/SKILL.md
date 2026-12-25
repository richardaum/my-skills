---
name: ui-sem-cara-de-ia
description: Use when creating, changing or reviewing any user interface (HTML, artifact, widget, app, WPF window, dashboard, form, list, landing page) or its texts, and when the user says a screen looks AI-generated, generic, cluttered or "slop" ("cara de IA", "tá poluído", "deixa mais limpo", "unslop", "deslop").
---

# UI sem cara de IA

Cada elemento da tela precisa ajudar a pessoa a entender ou a agir. O que está ali só para enfeitar, explicar o óbvio ou parecer importante sai.

Esta skill corta o excesso; a `frontend-design:frontend-design` dá a direção visual (tipografia, cor, composição). Use as duas: só cortar deixa a tela limpa, mas genérica. O pedido do usuário e o padrão visual do projeto vencem as regras daqui.

## Como usar

1. **Antes de desenhar:** veja como 2 ou 3 apps reais resolvem a mesma tela e copie a estrutura que se repete. Exemplo: no checkout, o total fica logo acima do botão de pagar.
2. **Ao construir:** siga as tabelas abaixo.
3. **Antes de entregar:** olhe a tela pronta (captura, se der) e passe por cada linha das tabelas. Depois corte em duas passadas, perguntando de cada elemento "alguém usa isto para decidir ou agir?":
   - primeiro os blocos: saudação, cartões de números, textos de apoio;
   - depois os detalhes que sobraram: metadado repetido em cada linha ("Reservado há 3 dias pelo site"), controle sem uso.
   - Apagou, feche o espaço que ficou.
4. **Se a tela muda sozinha** (carrega, abre, expande, rola): veja a sequência inteira, não só o estado final. Os sinais da tabela de comportamento só aparecem no meio do caminho.

## Texto

| Sinal de IA | Faça |
| --- | --- |
| Subtítulo, ajuda ou rodapé que repete o rótulo ("Escolha a conta da qual exportar") | Só o rótulo. Ajuda aparece quando evita um erro que o rótulo não evita |
| Slogan no lugar do nome ("Durma tranquilo", "Seus arquivos, enfim livres") | O nome da coisa: "Backups", "Arquivos" |
| Botão "Enviar", "OK", "Confirmar", "Vamos lá!" | Verbo e objeto: "Enviar convite", "Criar período", "Arquivar turma" |
| Etiqueta acima do título ("• CERÂMICA, REINVENTADA") | Só o título |
| `¶`, `§ 1`, travessão, reticências e aspas em volta de nome de botão | Título sem marcador e pontuação comum: vírgula, ponto |
| Número inventado ("10.000+ clientes", "99,9%", "10x mais rápido"), ainda mais com contador subindo do zero | Uma amostra do próprio produto ("Pão de centeio, restam 2") ou dado real, sem contador |

## Visual

| Sinal de IA | Faça |
| --- | --- |
| Borda colorida à esquerda de cartões e linhas | Fundo ou espaçamento para separar |
| Degradê roxo e rosa, brilho, sombra colorida | Cor sólida. Degradê só quando faz parte da marca |
| Emoji como ícone (💰 🚀 ⚙️) | Um único conjunto de ícones, com o mesmo traço |
| Bolinha pulsando em toda linha, mais um selo "Ao vivo" no topo | Bolinha só no item que está acontecendo agora, junto da ação ("Entrar"). Ela pode pulsar, respeitando `prefers-reduced-motion`. O selo do topo sai |
| Etiqueta de status em toda linha | Etiqueta só na exceção ("Atrasado"), e o texto da linha explica ("Chega 29/12, era 24/12"). O estado normal vai só no texto ("Entregue em 18/12") |
| Um tamanho de fonte para cada texto | Três tamanhos: título, informação (em negrito) e apoio (em cinza). O dado principal da tela mantém o destaque |
| Elemento torto, fora da margem, ou texto descentralizado dentro do botão | Tudo na mesma linha de margem; texto no centro exato do botão, na horizontal e na vertical |

## Comportamento

| Sinal de IA | Faça |
| --- | --- |
| Modal que abre outro modal ("Novo evento" → "Adicionar convidados" → "Criar grupo" → "Descartar?") | Resolva dentro do primeiro: um campo que sugere nomes enquanto a pessoa digita e guarda os escolhidos ali. Se não couber, seção que expande ou outra página |
| Só o link "Ver" é clicável na linha | A linha inteira clicável, com seta sempre visível e fundo ao passar o mouse. Se a linha tem outros botões, eles continuam separados |
| Imagem ou dado chega e empurra o botão para baixo na hora do clique | Um bloco neutro do tamanho final desde o início (`aspect-ratio`, altura mínima); o conteúdo aparece dentro dele e nada se move |
| Carregamento em etapas: blocos, depois "Nenhuma mensagem", depois barras, depois a lista | Um só esqueleto, com o mesmo desenho da linha final (foto, nome, texto, hora), trocado uma única vez. O estado vazio só aparece depois da resposta |
| A lista cresce, a barra grossa do sistema aparece e empurra a página | Barra fina e visível, que não muda a largura do conteúdo (`scrollbar-width: thin` com `scrollbar-gutter: stable`) |
| Interruptor, caixa de seleção e lista para o mesmo tipo de escolha | Um componente por tipo de escolha, reaproveitado do projeto |

## Onde não cortar

- **Filtro, busca e totais:** ficam quando a lista real passa de uma tela ou quando alguém decide por eles. Avalie com o volume real de dados, não com os 4 itens do exemplo.
- **Acessibilidade:** rótulo de campo, foco visível, contraste, texto alternativo e mensagem de erro sempre ficam.
- **Aviso de ação sem volta:** diga o que será perdido antes de apagar ou enviar.

## Exemplo

Antes:

```html
<div class="card" style="border-left:4px solid #8b5cf6">
  <span class="eyebrow">• SEGURANÇA</span>
  <h3>🔒 Durma tranquilo</h3>
  <p>O backup protege seus arquivos copiando tudo para um lugar seguro.</p>
  <span class="badge green">Em dia</span>
  <button>Confirmar</button>
</div>
```

Depois:

```html
<div class="row">
  <div>
    <h3>Backups</h3>
    <p>Último hoje, às 2h10</p>
  </div>
  <button>Fazer backup agora</button>
</div>
```

## Fonte

Vídeos "How to unslop your UI", de @gkurttech: [parte 1](https://x.com/gkurttech/status/2136014514784989589) e [parte 2](https://x.com/gkurttech/status/2136422260567314558). A seção "Onde não cortar" e as exceções nas tabelas são acréscimos, não estão nos vídeos.
